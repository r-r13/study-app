import { useEffect, useRef, useState } from "react";
import {
  BarChart3,
  BookOpen,
  HelpCircle,
  Moon,
  RotateCcw,
  Sun,
  Target,
} from "lucide-react";
import { MasteryPanel } from "./components/MasteryPanel";
import { MessageBubble } from "./components/MessageBubble";
import {
  answerDemo,
  hintDemo,
  newDemo,
  openDemoQuestion,
  reportDemo,
  sayInDemo,
  type DemoState,
} from "./lib/demo";

const REPLY_DELAY_MS = 700;

export default function Demo() {
  const [state, setState] = useState<DemoState>(newDemo);
  const [isReplying, setIsReplying] = useState(false);
  const [trackerOpen, setTrackerOpen] = useState(false);
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const timer = useRef<number | undefined>(undefined);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  const { session, done } = state;
  const question = openDemoQuestion(state);
  const hintUsed = session.messages.at(-1)?.meta?.outcome === "hint";

  useEffect(() => {
    document.title = "Strict Tutor demo";
    return () => window.clearTimeout(timer.current);
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [session.messages.length, isReplying]);

  const send = (text: string, respond: (s: DemoState) => DemoState) => {
    if (isReplying) return;
    const said = sayInDemo(state, text);
    setState(said);
    setIsReplying(true);
    timer.current = window.setTimeout(() => {
      setState(respond(said));
      setIsReplying(false);
    }, REPLY_DELAY_MS);
  };

  const restart = () => {
    window.clearTimeout(timer.current);
    setIsReplying(false);
    setState(newDemo());
  };

  return (
    <div className="app-shell">
      <main className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <BookOpen size={20} className="brand-icon" />
            <div className="topbar-title-wrap">
              <div className="topbar-title">{session.topic}</div>
              <div className="topbar-sub">Strict Tutor demo</div>
            </div>
          </div>
          <div className="topbar-actions">
            <button
              type="button"
              className="icon-btn"
              onClick={restart}
              aria-label="Restart demo"
              title="Restart demo"
            >
              <RotateCcw size={16} />
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={() => setTheme((t) => (t === "light" ? "dark" : "light"))}
              aria-label={`Switch to ${theme === "light" ? "dark" : "light"} mode`}
              title={`Switch to ${theme === "light" ? "dark" : "light"} mode`}
            >
              {theme === "light" ? <Moon size={16} /> : <Sun size={16} />}
            </button>
            <button
              type="button"
              className="icon-btn mobile-only"
              onClick={() => setTrackerOpen(true)}
              aria-label="Open mastery tracker"
            >
              <Target size={19} />
            </button>
            <a className="secondary-btn small" href="/">
              Sign in
            </a>
          </div>
        </header>

        <div className="demo-banner">
          This is a scripted example. No AI is used and nothing is saved. Pick an
          answer, right or wrong, and watch the Mastery Tracker change.
        </div>

        <div className="chat-container">
          <div className="messages-scroll">
            {session.messages.map((msg) => (
              <MessageBubble key={msg.id} message={msg} />
            ))}
            {isReplying && (
              <div className="message-row tutor-row">
                <div className="message-bubble tutor-bubble thinking-bubble">
                  Evaluating your answer...
                </div>
              </div>
            )}
            <div ref={chatEndRef} />
          </div>

          <div className="composer-wrap">
            {done ? (
              <div className="demo-answers">
                <p className="demo-label">
                  You mastered the topic: three advanced answers right in a row,
                  with no weak spots left. In the real app, the tutor writes the
                  questions from your own topic or notes and grades what you type.
                </p>
                <button type="button" className="primary-btn" onClick={restart}>
                  <RotateCcw size={16} />
                  <span>Start the demo again</span>
                </button>
              </div>
            ) : (
              <>
                <div className="quick-actions">
                  <button
                    type="button"
                    className="quick-chip"
                    disabled={isReplying || hintUsed}
                    onClick={() => send("Give me a hint.", hintDemo)}
                  >
                    <HelpCircle size={14} />
                    <span>Hint</span>
                  </button>
                  <button
                    type="button"
                    className="quick-chip"
                    disabled={isReplying}
                    onClick={() => send("How am I doing?", reportDemo)}
                  >
                    <BarChart3 size={14} />
                    <span>How am I doing?</span>
                  </button>
                </div>
                <div className="demo-answers">
                  <p className="demo-label">
                    Pick a sample answer. In the real app, you type your own.
                  </p>
                  {question.answers.map((answer) => (
                    <button
                      key={answer.text}
                      type="button"
                      className="demo-answer"
                      disabled={isReplying}
                      onClick={() => send(answer.text, (s) => answerDemo(s, answer))}
                    >
                      {answer.text}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      </main>

      <MasteryPanel
        session={session}
        isOpen={trackerOpen}
        onClose={() => setTrackerOpen(false)}
      />
    </div>
  );
}
