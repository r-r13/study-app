import { useEffect, useMemo, useRef, useState } from "react";
import {
  BarChart3,
  BookOpen,
  HelpCircle,
  Lock,
  Menu,
  RotateCcw,
  Send,
  Sparkles,
  Square,
  Target,
  Timer,
} from "lucide-react";
import { Sidebar } from "./components/Sidebar";
import { MasteryPanel } from "./components/MasteryPanel";
import { NewSessionForm } from "./components/NewSessionForm";
import { MarkdownMessage } from "./components/MarkdownMessage";
import { planTopics, sendTutorTurn, transcribePages } from "./lib/api";
import { extractNotesFromFile } from "./lib/pdf";
import type { ReadNotesFile } from "./lib/useNotesFile";
import {
  OWNER_ID,
  signInWithPassword,
  signOutUser,
  subscribeToSignIn,
} from "./lib/auth";
import { isCoverDone, needsTopicPlan, newCoverFirst } from "./lib/cover";
import { clearLegacySecrets } from "./lib/legacy";
import { carryOverNotes, getNotesCoverage, MAX_NOTES_CHARS } from "./lib/notes";
import { applyTutorTurn } from "./lib/progress";
import {
  loadTodayUsage,
  recordUsage,
  subscribeToUsage,
  updateDailyLimit,
} from "./lib/usage";
import {
  clearLocalData,
  persistApiKey,
  persistSession,
  removeSession,
  subscribeToApiKey,
  subscribeToSessions,
} from "./lib/storage";
import type {
  ChatMessage,
  DailyUsage,
  StudySession,
  TurnAction,
} from "./types";

const THEME_KEY = "strict_tutor_theme_v1";

function createId(): string {
  return crypto.randomUUID
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

/** Resumes the topic checklist if there is one, or starts a new one. */
function turnOnCoverFirst(session: StudySession): StudySession {
  return {
    ...session,
    coverFirst: { ...(session.coverFirst ?? newCoverFirst()), active: true },
  };
}

export default function App() {
  const [theme, setTheme] = useState<"light" | "dark">(() => {
    const saved = localStorage.getItem(THEME_KEY);
    return saved === "dark" ? "dark" : "light";
  });

  const [userId, setUserId] = useState<string>("");
  const [passwordInput, setPasswordInput] = useState<string>("");
  const [authChecked, setAuthChecked] = useState<boolean>(false);
  const [isSigningIn, setIsSigningIn] = useState<boolean>(false);
  const [signInError, setSignInError] = useState<string | null>(null);

  const [apiKey, setApiKey] = useState<string>("");
  const [usage, setUsage] = useState<DailyUsage>(() => loadTodayUsage("default"));
  const [sessions, setSessions] = useState<StudySession[]>([]);
  const [syncMode, setSyncMode] = useState<"cloud" | "local">("local");
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);

  const [inputText, setInputText] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [trackerOpen, setTrackerOpen] = useState(false);

  const [apiKeyModalOpen, setApiKeyModalOpen] = useState(false);
  const [draftApiKey, setDraftApiKey] = useState("");

  const chatEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem(THEME_KEY, theme);
  }, [theme]);

  useEffect(() => {
    clearLegacySecrets();
    let unsub: (() => void) | undefined;
    let cancelled = false;
    subscribeToSignIn((signedIn) => {
      if (cancelled) return;
      // Start clean whenever the app is locked or unlocked.
      setSessions([]);
      setActiveSessionId(null);
      setApiKey("");
      setDraftApiKey("");
      setApiKeyModalOpen(false);
      setInputText("");
      setErrorBanner(null);
      setSyncMode("local");
      setUserId(signedIn ? OWNER_ID : "");
      setAuthChecked(true);
    }).then((fn) => {
      if (cancelled) fn();
      else unsub = fn;
    });
    return () => {
      cancelled = true;
      if (unsub) unsub();
    };
  }, []);

  useEffect(() => {
    if (!userId) return;
    setUsage(loadTodayUsage(userId));
    let unsubSessions: (() => void) | undefined;
    let unsubKey: (() => void) | undefined;
    let unsubUsage: (() => void) | undefined;
    let cancelled = false;

    subscribeToSessions(
      userId,
      (items, mode) => {
        if (cancelled) return;
        setSessions(items);
        setSyncMode(mode);
      },
      (err) => {
        if (!cancelled) {
          setErrorBanner(`Sync warning: ${err.message}`);
        }
      }
    ).then((fn) => {
      if (cancelled) fn();
      else unsubSessions = fn;
    });

    subscribeToApiKey(
      userId,
      (key) => {
        if (!cancelled) setApiKey(key);
      },
      (err) => {
        if (!cancelled) {
          setErrorBanner(`Couldn't load your Gemini key: ${err.message}`);
        }
      }
    ).then((fn) => {
      if (cancelled) fn();
      else unsubKey = fn;
    });

    subscribeToUsage(userId, (nextUsage) => {
      if (!cancelled) {
        setUsage(nextUsage);
      }
    }).then((fn) => {
      if (cancelled) fn();
      else unsubUsage = fn;
    });

    return () => {
      cancelled = true;
      if (unsubSessions) unsubSessions();
      if (unsubKey) unsubKey();
      if (unsubUsage) unsubUsage();
    };
  }, [userId]);

  const activeSession = useMemo(
    () => sessions.find((s) => s.id === activeSessionId) ?? null,
    [sessions, activeSessionId]
  );

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [activeSession?.messages.length, isSending]);

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setSignInError(null);
    setIsSigningIn(true);
    const error = await signInWithPassword(passwordInput);
    setSignInError(error);
    if (!error) setPasswordInput("");
    setIsSigningIn(false);
  };

  const handleSignOut = async () => {
    if (isSending) {
      setErrorBanner("Wait for the tutor to finish replying, then lock the app.");
      return;
    }
    if (
      syncMode === "local" &&
      !window.confirm(
        "Cloud sync isn't active, so recent work on this device may not be saved to the cloud. Lock anyway?"
      )
    ) {
      return;
    }
    const signedOutUser = userId;
    try {
      await signOutUser();
      clearLocalData(signedOutUser);
      setSidebarOpen(false);
    } catch {
      setErrorBanner("Couldn't lock the app. Please try again.");
    }
  };

  const ensureApiKey = (): boolean => {
    if (apiKey.trim()) return true;
    setDraftApiKey("");
    setApiKeyModalOpen(true);
    return false;
  };

  // Typed text is read on this device. Handwritten or scanned pages have no
  // text to read, so pictures of them go to Gemini.
  const readNotesFile: ReadNotesFile = (file, onProgress) =>
    extractNotesFromFile(file, {
      onProgress,
      transcribe: async (images, onWait) => {
        if (!apiKey.trim()) {
          throw new Error(
            "Reading handwriting or scans needs Gemini. Add your Gemini API key, then upload the file again."
          );
        }
        const res = await transcribePages({ images, apiKey, onWait });
        setUsage(await recordUsage(userId, res.totalTokens));
        return res.pages;
      },
    });

  /** Lists the topics for time-crunch mode if that's still to be done. */
  const withTopicPlan = async (session: StudySession) => {
    if (!needsTopicPlan(session)) return session;
    const { coverFirst, totalTokens } = await planTopics({ session, apiKey });
    setUsage(await recordUsage(userId, totalTokens));
    return { ...session, coverFirst };
  };

  /** Sends one turn. `session` must not include `userMsg` yet. */
  const runTurn = async (
    session: StudySession,
    userMsg: ChatMessage | null,
    action: TurnAction
  ) => {
    setErrorBanner(null);
    setIsSending(true);

    const save = (s: StudySession) =>
      persistSession(userId, {
        ...s,
        messages: userMsg ? [...s.messages, userMsg] : s.messages,
        updatedAt: Date.now(),
      });
    const send = async (s: StudySession, sendAs: TurnAction) => {
      const res = await sendTutorTurn({
        session: s,
        userMessage:
          userMsg?.content ??
          `Start quizzing me on ${s.topic} (${s.level}).`,
        action: sendAs,
        apiKey,
      });
      setUsage(
        await recordUsage(
          userId,
          res.usage?.totalTokens ?? 0,
          res.usage?.requests
        )
      );
      return res;
    };

    try {
      await save(session);
      let current = await withTopicPlan(session);
      if (current !== session) await save(current);

      let res = await send(current, action);
      if (
        res.paceRequest === "cover_all_first" &&
        !current.coverFirst?.active &&
        !isCoverDone(current)
      ) {
        // They asked for time-crunch mode in chat, so redo the turn with it on.
        current = await withTopicPlan(turnOnCoverFirst(current));
        await save(current);
        if (current.coverFirst?.active) res = await send(current, action);
      } else if (res.paceRequest === "normal" && current.coverFirst?.active) {
        current = {
          ...current,
          coverFirst: { ...current.coverFirst, active: false, pending: null },
        };
      }

      await persistSession(
        userId,
        applyTutorTurn(
          {
            ...current,
            messages: userMsg
              ? [...current.messages, userMsg]
              : current.messages,
          },
          res,
          { id: createId(), createdAt: Date.now() }
        )
      );
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : "Failed to get response from tutor."
      );
    } finally {
      setIsSending(false);
    }
  };

  const handleStartSession = async (data: {
    topic: string;
    level: string;
    studyGuideTitle: string | null;
    studyGuideText: string;
    timeCrunch: boolean;
  }) => {
    if (!userId || isSending) return;
    if (!ensureApiKey()) return;

    const now = Date.now();
    const newSession: StudySession = {
      id: createId(),
      topic: data.topic,
      level: data.level,
      studyGuideTitle: data.studyGuideTitle,
      studyGuideText: data.studyGuideText.slice(0, MAX_NOTES_CHARS),
      difficulty: "foundational",
      consecutiveAdvancedCorrect: 0,
      masteryAchieved: false,
      weakSpots: [],
      solidConcepts: [],
      messages: [],
      ...(data.timeCrunch ? { coverFirst: newCoverFirst() } : {}),
      createdAt: now,
      updatedAt: now,
    };

    setActiveSessionId(newSession.id);
    await runTurn(newSession, null, "start");
  };

  const handleSendTurn = async (
    text: string,
    action: Exclude<TurnAction, "start"> = "answer"
  ) => {
    if (!activeSession || !userId || isSending) return;
    if (!ensureApiKey()) return;

    const trimmed = text.trim();
    if (!trimmed && action === "answer") return;

    if (action === "answer") setInputText("");

    const displayUserText =
      action === "hint"
        ? "Give me a hint."
        : action === "report"
        ? "How am I doing?"
        : action === "stop"
        ? "I want to stop and review my progress."
        : action === "cover"
        ? "I'm on a time crunch. Let's cover all the material before retesting anything."
        : trimmed;

    const userMsg: ChatMessage = {
      id: createId(),
      role: "user",
      content: displayUserText,
      createdAt: Date.now(),
      meta: { action },
    };

    await runTurn(
      action === "cover" ? turnOnCoverFirst(activeSession) : activeSession,
      userMsg,
      action
    );
  };

  const handleToggleCoverFirst = async () => {
    const cover = activeSession?.coverFirst;
    if (!activeSession || isSending) return;
    if (!cover?.active) {
      await handleSendTurn("", "cover");
      return;
    }
    try {
      await persistSession(userId, {
        ...activeSession,
        coverFirst: { ...cover, active: false, pending: null },
        updatedAt: Date.now(),
      });
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : "Couldn't turn off time crunch."
      );
    }
  };

  // A session with no messages, or ending in a student message, is waiting on
  // a reply that never came.
  const lastMessage = activeSession?.messages.at(-1);
  const needsRetry =
    Boolean(activeSession) && !isSending && lastMessage?.role !== "tutor";

  const handleRetry = async () => {
    if (!activeSession || !needsRetry || !ensureApiKey()) return;
    if (!lastMessage) {
      await runTurn(activeSession, null, "start");
      return;
    }
    await runTurn(
      { ...activeSession, messages: activeSession.messages.slice(0, -1) },
      lastMessage,
      lastMessage.meta?.action ?? "answer"
    );
  };

  const handleDeleteSession = async (id: string) => {
    if (!userId) return;
    if (activeSessionId === id) {
      setActiveSessionId(null);
    }
    await removeSession(userId, id);
  };

  const handleUpdateNotes = async (notes: string, title: string | null) => {
    if (!activeSession || !userId) return;
    const studyGuideText = notes.slice(0, MAX_NOTES_CHARS);
    const messages = carryOverNotes(activeSession, studyGuideText);
    const coverage = getNotesCoverage({ studyGuideText, messages });
    const updated: StudySession = {
      ...activeSession,
      studyGuideText,
      messages,
      // New material has to be covered before the session counts as mastered.
      masteryAchieved:
        activeSession.masteryAchieved && coverage.covered === coverage.total,
      studyGuideTitle: title,
      updatedAt: Date.now(),
    };
    await persistSession(userId, updated);
  };

  const handleSaveApiKey = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draftApiKey.trim();
    if (!userId) return;
    setApiKey(trimmed);
    setApiKeyModalOpen(false);
    setErrorBanner(null);
    try {
      await persistApiKey(userId, trimmed);
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : "Your key works for now but couldn't be saved."
      );
    }
  };

  if (!authChecked) {
    return <div className="lock-screen" />;
  }

  if (!userId) {
    return (
      <div className="lock-screen">
        <div className="lock-card">
          <div className="lock-brand">
            <BookOpen size={24} className="brand-icon" />
            <h1>Strict Tutor</h1>
          </div>
          <p className="lock-desc">
            Enter your password to open your study workspace. This device will
            stay unlocked until you lock it.
          </p>
          <form onSubmit={handleSignIn} className="modal-form">
            <div className="password-input-wrap">
              <Lock size={16} className="password-icon" />
              <input
                id="password-input"
                type="password"
                placeholder="Enter password"
                aria-label="Password"
                autoComplete="current-password"
                value={passwordInput}
                onChange={(e) => setPasswordInput(e.target.value)}
                autoFocus
              />
            </div>
            {signInError && (
              <div className="error-text" role="alert">
                {signInError}
              </div>
            )}
            <button
              type="submit"
              id="unlock-btn"
              className="primary-btn large full-width"
              disabled={isSigningIn || !passwordInput}
            >
              {isSigningIn ? "Unlocking..." : "Unlock"}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="app-shell">
      <Sidebar
        sessions={sessions}
        activeSessionId={activeSessionId}
        syncMode={syncMode}
        hasApiKey={Boolean(apiKey)}
        usage={usage}
        theme={theme}
        isOpen={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        onSelectSession={(id) => {
          setActiveSessionId(id);
          setErrorBanner(null);
        }}
        onNewSession={() => {
          setActiveSessionId(null);
          setErrorBanner(null);
        }}
        onDeleteSession={handleDeleteSession}
        onLockApp={handleSignOut}
        onOpenApiKeyModal={() => {
          setDraftApiKey(apiKey);
          setApiKeyModalOpen(true);
        }}
        onChangeDailyLimit={async (limit) => {
          if (userId) {
            setUsage(await updateDailyLimit(userId, limit));
          }
        }}
        onToggleTheme={() => setTheme((t) => (t === "light" ? "dark" : "light"))}
      />

      <main className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="icon-btn mobile-only"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open study history"
            >
              <Menu size={19} />
            </button>
            <div className="topbar-title-wrap">
              <div className="topbar-title">
                {activeSession ? activeSession.topic : "New Study Session"}
              </div>
              {activeSession && (
                <div className="topbar-sub">
                  {activeSession.level} · {activeSession.messages.length} turns
                </div>
              )}
            </div>
          </div>

          {activeSession && (
            <button
              type="button"
              className="icon-btn mobile-only"
              onClick={() => setTrackerOpen(true)}
              aria-label="Open mastery tracker"
            >
              <Target size={19} />
            </button>
          )}
        </header>

        {errorBanner && (
          <div className="error-banner" role="alert">
            <span>{errorBanner}</span>
            <button
              type="button"
              className="dismiss-btn"
              onClick={() => setErrorBanner(null)}
            >
              Dismiss
            </button>
          </div>
        )}

        {!activeSession ? (
          <NewSessionForm
            isLoading={isSending}
            onReadFile={readNotesFile}
            onStart={handleStartSession}
          />
        ) : (
          <div className="chat-container">
            <div className="messages-scroll">
              {activeSession.messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`message-row ${
                    msg.role === "user" ? "user-row" : "tutor-row"
                  }`}
                >
                  <div
                    className={`message-bubble ${
                      msg.role === "user" ? "user-bubble" : "tutor-bubble"
                    }`}
                  >
                    {msg.role === "tutor" && msg.meta && (
                      <div className="msg-meta-bar">
                        {msg.meta.difficulty && (
                          <span className={`meta-pill diff-${msg.meta.difficulty}`}>
                            {msg.meta.difficulty}
                          </span>
                        )}
                        {msg.meta.questionType && (
                          <span className="meta-pill type-pill">
                            {msg.meta.questionType}
                          </span>
                        )}
                        {msg.meta.outcome && msg.meta.outcome !== "intro" && (
                          <span
                            className={`meta-pill outcome-${msg.meta.outcome}`}
                          >
                            {msg.meta.outcome}
                          </span>
                        )}
                      </div>
                    )}
                    <MarkdownMessage content={msg.content} />
                  </div>
                </div>
              ))}

              {isSending && (
                <div className="message-row tutor-row">
                  <div className="message-bubble tutor-bubble thinking-bubble">
                    Evaluating your answer...
                  </div>
                </div>
              )}
              {needsRetry && (
                <div className="retry-row">
                  <span>
                    {lastMessage
                      ? "The tutor hasn't replied to this."
                      : "The quiz hasn't started yet."}
                  </span>
                  <button
                    type="button"
                    className="secondary-btn small"
                    onClick={handleRetry}
                  >
                    <RotateCcw size={13} />
                    <span>Try again</span>
                  </button>
                </div>
              )}
              <div ref={chatEndRef} />
            </div>

            <div className="composer-wrap">
              <div className="quick-actions">
                <button
                  type="button"
                  className="quick-chip"
                  disabled={isSending}
                  onClick={() => handleSendTurn("", "hint")}
                >
                  <HelpCircle size={14} />
                  <span>Hint</span>
                </button>
                <button
                  type="button"
                  className="quick-chip"
                  disabled={isSending}
                  onClick={() => handleSendTurn("", "report")}
                >
                  <BarChart3 size={14} />
                  <span>How am I doing?</span>
                </button>
                <button
                  type="button"
                  className="quick-chip"
                  disabled={isSending}
                  onClick={() => handleSendTurn("", "stop")}
                >
                  <Square size={13} />
                  <span>Stop &amp; Report</span>
                </button>
                <button
                  type="button"
                  className={`quick-chip ${
                    activeSession.coverFirst?.active ? "active" : ""
                  }`}
                  aria-pressed={activeSession.coverFirst?.active ?? false}
                  title="Cover every topic once before retesting any weak spots"
                  disabled={isSending || isCoverDone(activeSession)}
                  onClick={handleToggleCoverFirst}
                >
                  <Timer size={14} />
                  <span>
                    {isCoverDone(activeSession)
                      ? "All topics covered"
                      : activeSession.coverFirst?.active
                      ? "Time crunch: on"
                      : "Time crunch"}
                  </span>
                </button>
              </div>

              <form
                className="composer-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSendTurn(inputText, "answer");
                }}
              >
                <textarea
                  id="answer-input"
                  rows={2}
                  placeholder="Type your answer (Enter to send, Shift+Enter for new line)..."
                  value={inputText}
                  disabled={isSending}
                  onChange={(e) => setInputText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      handleSendTurn(inputText, "answer");
                    }
                  }}
                />
                <button
                  type="submit"
                  id="send-answer-btn"
                  className="send-btn"
                  disabled={isSending || !inputText.trim()}
                  aria-label="Send answer"
                >
                  <Send size={17} />
                </button>
              </form>
            </div>
          </div>
        )}
      </main>

      {activeSession && (
        <MasteryPanel
          // Remount per session so a notes draft can't be saved to another one.
          key={activeSession.id}
          session={activeSession}
          isOpen={trackerOpen}
          isBusy={isSending}
          onReadFile={readNotesFile}
          onClose={() => setTrackerOpen(false)}
          onUpdateNotes={handleUpdateNotes}
        />
      )}

      {apiKeyModalOpen && (
        <div
          className="modal-backdrop"
          onClick={() => setApiKeyModalOpen(false)}
        >
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <Sparkles size={18} />
              <h3>Gemini API Key</h3>
            </div>
            <p className="modal-desc">
              Enter your free key from{" "}
              <a
                href="https://aistudio.google.com/apikey"
                target="_blank"
                rel="noreferrer"
              >
                aistudio.google.com/apikey
              </a>
              . It is saved in your private database and synced across your
              devices, so you only have to enter it once.
            </p>
            <form onSubmit={handleSaveApiKey} className="modal-form">
              <input
                type="password"
                placeholder="AIza..."
                value={draftApiKey}
                onChange={(e) => setDraftApiKey(e.target.value)}
                autoFocus
              />
              <div className="modal-actions">
                <button
                  type="button"
                  className="secondary-btn"
                  onClick={() => setApiKeyModalOpen(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="primary-btn">
                  Save &amp; Sync Key
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
