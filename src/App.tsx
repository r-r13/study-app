import { useEffect, useMemo, useRef, useState } from "react";
import {
  BarChart3,
  HelpCircle,
  KeyRound,
  Menu,
  Send,
  Sparkles,
  Square,
  Target,
} from "lucide-react";
import { Sidebar } from "./components/Sidebar";
import { MasteryPanel } from "./components/MasteryPanel";
import { NewSessionForm } from "./components/NewSessionForm";
import { MarkdownMessage } from "./components/MarkdownMessage";
import { sendTutorTurn } from "./lib/api";
import {
  hashPassphrase,
  persistSession,
  removeSession,
  subscribeToSessions,
} from "./lib/storage";
import type {
  ChatMessage,
  StudySession,
  TutorTurnResponse,
  WeakSpot,
} from "./types";

const PASSPHRASE_KEY = "strict_tutor_passphrase_v1";
const GEMINI_KEY_STORAGE = "strict_tutor_gemini_key_v1";
const THEME_KEY = "strict_tutor_theme_v1";

function createId(): string {
  return crypto.randomUUID
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function applyTutorTurnToSession(
  session: StudySession,
  res: TutorTurnResponse,
  tutorMessage: ChatMessage
): StudySession {
  const weakSpots: WeakSpot[] = session.weakSpots.map((w) => ({ ...w }));
  let solidConcepts = [...session.solidConcepts];

  for (const cleared of res.clearedConcepts || []) {
    const idx = weakSpots.findIndex(
      (w) => w.concept.toLowerCase() === cleared.toLowerCase()
    );
    if (idx !== -1) {
      weakSpots[idx].streak += 1;
      if (weakSpots[idx].streak >= 2) {
        const name = weakSpots[idx].concept;
        weakSpots.splice(idx, 1);
        if (!solidConcepts.some((s) => s.toLowerCase() === name.toLowerCase())) {
          solidConcepts.push(name);
        }
      }
    }
  }

  for (const missed of res.missedConcepts || []) {
    const idx = weakSpots.findIndex(
      (w) => w.concept.toLowerCase() === missed.toLowerCase()
    );
    if (idx !== -1) {
      weakSpots[idx].streak = 0;
      weakSpots[idx].missCount += 1;
      weakSpots[idx].lastMissedAt = Date.now();
    } else {
      weakSpots.push({
        concept: missed,
        streak: 0,
        missCount: 1,
        lastMissedAt: Date.now(),
      });
    }
    solidConcepts = solidConcepts.filter(
      (s) => s.toLowerCase() !== missed.toLowerCase()
    );
  }

  for (const solid of res.newlySolidConcepts || []) {
    const isWeak = weakSpots.some(
      (w) => w.concept.toLowerCase() === solid.toLowerCase()
    );
    const alreadySolid = solidConcepts.some(
      (s) => s.toLowerCase() === solid.toLowerCase()
    );
    if (!isWeak && !alreadySolid) {
      solidConcepts.push(solid);
    }
  }

  return {
    ...session,
    difficulty: res.nextDifficulty || session.difficulty,
    consecutiveAdvancedCorrect:
      typeof res.consecutiveAdvancedCorrect === "number"
        ? res.consecutiveAdvancedCorrect
        : session.consecutiveAdvancedCorrect,
    masteryAchieved: Boolean(res.masteryAchieved) && weakSpots.length === 0,
    weakSpots,
    solidConcepts,
    messages: [...session.messages, tutorMessage],
    updatedAt: Date.now(),
  };
}

export default function App() {
  const [theme, setTheme] = useState<"light" | "dark">(() => {
    const saved = localStorage.getItem(THEME_KEY);
    return saved === "dark" ? "dark" : "light";
  });

  const [passphrase, setPassphrase] = useState<string>(
    () => localStorage.getItem(PASSPHRASE_KEY) || ""
  );
  const [apiKey, setApiKey] = useState<string>(
    () => localStorage.getItem(GEMINI_KEY_STORAGE) || ""
  );
  const [workspaceId, setWorkspaceId] = useState<string>("");
  const [sessions, setSessions] = useState<StudySession[]>([]);
  const [syncMode, setSyncMode] = useState<"cloud" | "local">("local");
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);

  const [inputText, setInputText] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [trackerOpen, setTrackerOpen] = useState(false);

  const [passphraseModalOpen, setPassphraseModalOpen] = useState(false);
  const [draftPassphrase, setDraftPassphrase] = useState(passphrase);

  const [apiKeyModalOpen, setApiKeyModalOpen] = useState(false);
  const [draftApiKey, setDraftApiKey] = useState(apiKey);

  const chatEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem(THEME_KEY, theme);
  }, [theme]);

  useEffect(() => {
    let active = true;
    hashPassphrase(passphrase).then((id) => {
      if (active) setWorkspaceId(id);
    });
    return () => {
      active = false;
    };
  }, [passphrase]);

  useEffect(() => {
    if (!workspaceId) return;
    let unsub: (() => void) | undefined;
    let cancelled = false;

    subscribeToSessions(
      workspaceId,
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
      if (cancelled) {
        fn();
      } else {
        unsub = fn;
      }
    });

    return () => {
      cancelled = true;
      if (unsub) unsub();
    };
  }, [workspaceId]);

  const activeSession = useMemo(
    () => sessions.find((s) => s.id === activeSessionId) ?? null,
    [sessions, activeSessionId]
  );

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [activeSession?.messages.length, isSending]);

  const ensureApiKey = (): boolean => {
    if (apiKey.trim()) return true;
    setDraftApiKey("");
    setApiKeyModalOpen(true);
    return false;
  };

  const handleStartSession = async (data: {
    topic: string;
    level: string;
    studyGuideTitle: string | null;
    studyGuideText: string;
  }) => {
    if (!workspaceId || isSending) return;
    if (!ensureApiKey()) return;

    setErrorBanner(null);
    setIsSending(true);

    const now = Date.now();
    const newSession: StudySession = {
      id: createId(),
      topic: data.topic,
      level: data.level,
      studyGuideTitle: data.studyGuideTitle,
      studyGuideText: data.studyGuideText,
      difficulty: "foundational",
      consecutiveAdvancedCorrect: 0,
      masteryAchieved: false,
      weakSpots: [],
      solidConcepts: [],
      messages: [],
      createdAt: now,
      updatedAt: now,
    };

    try {
      await persistSession(workspaceId, newSession);
      setActiveSessionId(newSession.id);

      const res = await sendTutorTurn({
        session: newSession,
        userMessage: `Start quizzing me on ${data.topic} (${data.level}).`,
        action: "start",
        apiKey,
      });

      const tutorMsg: ChatMessage = {
        id: createId(),
        role: "tutor",
        content: res.reply,
        createdAt: Date.now(),
        meta: {
          outcome: res.outcome,
          difficulty: res.nextDifficulty,
          questionType: res.questionType,
          conceptsTested: res.conceptsTested,
        },
      };

      const updated = applyTutorTurnToSession(newSession, res, tutorMsg);
      await persistSession(workspaceId, updated);
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : "Failed to start tutor session."
      );
    } finally {
      setIsSending(false);
    }
  };

  const handleSendTurn = async (
    text: string,
    action: "answer" | "hint" | "report" | "stop" = "answer"
  ) => {
    if (!activeSession || !workspaceId || isSending) return;
    if (!ensureApiKey()) return;

    const trimmed = text.trim();
    if (!trimmed && action === "answer") return;

    setErrorBanner(null);
    setIsSending(true);
    if (action === "answer") setInputText("");

    const displayUserText =
      action === "hint"
        ? "Give me a hint."
        : action === "report"
        ? "How am I doing?"
        : action === "stop"
        ? "I want to stop and review my progress."
        : trimmed;

    const userMsg: ChatMessage = {
      id: createId(),
      role: "user",
      content: displayUserText,
      createdAt: Date.now(),
    };

    const sessionWithUser: StudySession = {
      ...activeSession,
      messages: [...activeSession.messages, userMsg],
      updatedAt: Date.now(),
    };

    try {
      await persistSession(workspaceId, sessionWithUser);

      const res = await sendTutorTurn({
        session: activeSession,
        userMessage: displayUserText,
        action,
        apiKey,
      });

      const tutorMsg: ChatMessage = {
        id: createId(),
        role: "tutor",
        content: res.reply,
        createdAt: Date.now(),
        meta: {
          outcome: res.outcome,
          difficulty: res.nextDifficulty,
          questionType: res.questionType,
          conceptsTested: res.conceptsTested,
        },
      };

      const finalSession = applyTutorTurnToSession(
        sessionWithUser,
        res,
        tutorMsg
      );
      await persistSession(workspaceId, finalSession);
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : "Failed to get response from tutor."
      );
    } finally {
      setIsSending(false);
    }
  };

  const handleDeleteSession = async (id: string) => {
    if (!workspaceId) return;
    if (activeSessionId === id) {
      setActiveSessionId(null);
    }
    await removeSession(workspaceId, id);
  };

  const handleUpdateNotes = async (notes: string, title: string | null) => {
    if (!activeSession || !workspaceId) return;
    const updated: StudySession = {
      ...activeSession,
      studyGuideText: notes.slice(0, 60000),
      studyGuideTitle: title,
      updatedAt: Date.now(),
    };
    await persistSession(workspaceId, updated);
  };

  const handleSavePassphrase = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draftPassphrase.trim();
    localStorage.setItem(PASSPHRASE_KEY, trimmed);
    setPassphrase(trimmed);
    setActiveSessionId(null);
    setPassphraseModalOpen(false);
  };

  const handleSaveApiKey = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draftApiKey.trim();
    localStorage.setItem(GEMINI_KEY_STORAGE, trimmed);
    setApiKey(trimmed);
    setApiKeyModalOpen(false);
    setErrorBanner(null);
  };

  return (
    <div className="app-shell">
      <Sidebar
        sessions={sessions}
        activeSessionId={activeSessionId}
        syncMode={syncMode}
        hasPassphrase={Boolean(passphrase)}
        hasApiKey={Boolean(apiKey)}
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
        onOpenPassphraseModal={() => {
          setDraftPassphrase(passphrase);
          setPassphraseModalOpen(true);
        }}
        onOpenApiKeyModal={() => {
          setDraftApiKey(apiKey);
          setApiKeyModalOpen(true);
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
          <NewSessionForm isLoading={isSending} onStart={handleStartSession} />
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
          session={activeSession}
          isOpen={trackerOpen}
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
              Stored locally in your browser (never uploaded to any server). Get
              a free key at{" "}
              <a
                href="https://aistudio.google.com/apikey"
                target="_blank"
                rel="noreferrer"
              >
                aistudio.google.com/apikey
              </a>
              .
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
                  Save Key
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {passphraseModalOpen && (
        <div
          className="modal-backdrop"
          onClick={() => setPassphraseModalOpen(false)}
        >
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <KeyRound size={18} />
              <h3>Sync Passphrase</h3>
            </div>
            <p className="modal-desc">
              Enter the same passphrase on any computer or phone to sync your
              study history live across devices.
            </p>
            <form onSubmit={handleSavePassphrase} className="modal-form">
              <input
                type="password"
                placeholder="Enter passphrase (leave blank for default)"
                value={draftPassphrase}
                onChange={(e) => setDraftPassphrase(e.target.value)}
                autoFocus
              />
              <div className="modal-actions">
                <button
                  type="button"
                  className="secondary-btn"
                  onClick={() => setPassphraseModalOpen(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="primary-btn">
                  Save &amp; Sync
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
