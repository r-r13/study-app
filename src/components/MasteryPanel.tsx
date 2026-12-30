import { useMemo, useState } from "react";
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileText,
  FileUp,
  Target,
  X,
} from "lucide-react";
import { getNotesCoverage, MAX_NOTES_CHARS } from "../lib/notes";
import { ACCEPTED_NOTE_FILES } from "../lib/pdf";
import { useNotesFile, type ReadNotesFile } from "../lib/useNotesFile";
import type { StudySession } from "../types";

interface MasteryPanelProps {
  session: StudySession;
  isOpen: boolean;
  /** True while the tutor is replying; its save would overwrite new notes. */
  isBusy?: boolean;
  onClose: () => void;
  /** Leave out both of these to show the notes without editing. */
  onReadFile?: ReadNotesFile;
  onUpdateNotes?: (notes: string, title: string | null) => void;
}

const DIFFICULTY_LABELS: Record<string, string> = {
  foundational: "Foundational",
  intermediate: "Intermediate",
  advanced: "Advanced",
  challenge: "Final Challenge",
};

const noReader: ReadNotesFile = () =>
  Promise.reject(new Error("Notes can't be changed here."));

export function MasteryPanel({
  session,
  isOpen,
  isBusy = false,
  onReadFile = noReader,
  onClose,
  onUpdateNotes,
}: MasteryPanelProps) {
  const [notesExpanded, setNotesExpanded] = useState(false);
  const [editingNotes, setEditingNotes] = useState(false);
  const [draftNotes, setDraftNotes] = useState(session.studyGuideText);

  const notesFile = useNotesFile(onReadFile, (text) =>
    setDraftNotes((prev) =>
      prev.trim() ? `${prev.trimEnd()}\n\n${text}` : text
    )
  );
  const readingFile = notesFile.progress !== null;

  const notesCoverage = useMemo(() => getNotesCoverage(session), [session]);

  const topics = session.coverFirst?.topics ?? [];

  const handleSaveNotes = () => {
    onUpdateNotes?.(draftNotes, session.studyGuideTitle || "Custom Notes");
    setEditingNotes(false);
  };

  return (
    <>
      {isOpen && <div className="drawer-backdrop" onClick={onClose} />}
      <aside className={`mastery-panel ${isOpen ? "open" : ""}`}>
        <div className="panel-header">
          <div className="panel-title-row">
            <Target size={17} />
            <h2>Mastery Tracker</h2>
          </div>
          <button
            type="button"
            className="icon-btn mobile-only"
            onClick={onClose}
            aria-label="Close tracker"
          >
            <X size={18} />
          </button>
        </div>

        <div className="panel-scroll">
          <div className="stat-card">
            <div className="stat-row">
              <span className="stat-label">Difficulty</span>
              <span className={`diff-badge diff-${session.difficulty}`}>
                {DIFFICULTY_LABELS[session.difficulty] || session.difficulty}
              </span>
            </div>
            <div className="stat-row">
              <span className="stat-label">Advanced Streak</span>
              <span className="stat-value">
                {Math.min(session.consecutiveAdvancedCorrect, 3)} / 3
              </span>
            </div>
            <div className="streak-bar">
              <div
                className="streak-fill"
                style={{
                  width: `${Math.min(
                    100,
                    (session.consecutiveAdvancedCorrect / 3) * 100
                  )}%`,
                }}
              />
            </div>
            {notesCoverage.total > 1 && (
              <div
                className="stat-row"
                title="Your notes are quizzed in sections. Mastery needs at least one answer from each."
              >
                <span className="stat-label">Notes Covered</span>
                <span className="stat-value">
                  {notesCoverage.covered} / {notesCoverage.total} sections
                </span>
              </div>
            )}
            {topics.length > 0 && (
              <div className="stat-row">
                <span className="stat-label">Topics Covered</span>
                <span className="stat-value">
                  {topics.filter((t) => t.covered).length} / {topics.length}
                </span>
              </div>
            )}
            {session.masteryAchieved && (
              <div className="mastery-banner">
                <Award size={16} />
                <span>Mastery Declared</span>
              </div>
            )}
          </div>

          <div className="panel-section">
            <div className="panel-section-header">
              <AlertTriangle size={15} className="warn-icon" />
              <span>Weak Spots ({session.weakSpots.length})</span>
            </div>
            <p className="panel-hint">
              {session.coverFirst?.active
                ? "Time crunch is on: these return after every topic is covered."
                : "Missed concepts return until answered right twice in a row."}
            </p>
            {session.weakSpots.length === 0 ? (
              <div className="empty-pill">No active weak spots</div>
            ) : (
              <ul className="concept-list">
                {session.weakSpots.map((spot) => (
                  <li key={spot.concept} className="weak-item">
                    <div className="weak-item-top">
                      <span className="weak-name">{spot.concept}</span>
                      <span className="weak-streak">{spot.streak}/2</span>
                    </div>
                    <div className="weak-dots">
                      <span className={`dot ${spot.streak >= 1 ? "filled" : ""}`} />
                      <span className={`dot ${spot.streak >= 2 ? "filled" : ""}`} />
                      <span className="miss-count">
                        {spot.missCount} {spot.missCount === 1 ? "miss" : "misses"}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="panel-section">
            <div className="panel-section-header">
              <CheckCircle2 size={15} className="ok-icon" />
              <span>Solid Concepts ({session.solidConcepts.length})</span>
            </div>
            {session.solidConcepts.length === 0 ? (
              <div className="empty-pill">None verified yet</div>
            ) : (
              <div className="solid-tags">
                {session.solidConcepts.map((c) => (
                  <span key={c} className="solid-tag">
                    {c}
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="panel-section">
            <button
              type="button"
              className="notes-toggle"
              onClick={() => setNotesExpanded(!notesExpanded)}
            >
              <span className="panel-section-header">
                <FileText size={15} />
                <span>
                  Study Notes{" "}
                  {session.studyGuideText ? "(Attached)" : "(None)"}
                </span>
              </span>
              {notesExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
            </button>

            {notesExpanded && (
              <div className="notes-box">
                {editingNotes ? (
                  <>
                    <textarea
                      className="notes-textarea"
                      rows={7}
                      value={draftNotes}
                      onChange={(e) => setDraftNotes(e.target.value)}
                      placeholder="Paste study notes or key concepts..."
                    />
                    {draftNotes.length > MAX_NOTES_CHARS && (
                      <div className="error-text" role="status">
                        These notes are too long. Only the first{" "}
                        {MAX_NOTES_CHARS.toLocaleString()} of{" "}
                        {draftNotes.length.toLocaleString()} characters will be used, so
                        consider splitting them into separate sessions.
                      </div>
                    )}
                    {notesFile.error && (
                      <div className="error-text" role="alert">
                        {notesFile.error}
                      </div>
                    )}
                    <button
                      type="button"
                      className="secondary-btn small full-width"
                      disabled={readingFile}
                      onClick={() => notesFile.inputRef.current?.click()}
                    >
                      <FileUp size={14} />
                      <span>
                        {notesFile.progress ?? "Add PDF / DOCX / PPTX / Photo"}
                      </span>
                    </button>
                    <input
                      ref={notesFile.inputRef}
                      type="file"
                      accept={ACCEPTED_NOTE_FILES}
                      hidden
                      onChange={notesFile.handleChange}
                    />
                    <div className="notes-actions">
                      <button
                        type="button"
                        className="secondary-btn small"
                        onClick={() => setEditingNotes(false)}
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        className="primary-btn small"
                        disabled={isBusy || readingFile}
                        onClick={handleSaveNotes}
                      >
                        Save Notes
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="notes-preview">
                      {session.studyGuideText
                        ? session.studyGuideText.slice(0, 1200) +
                          (session.studyGuideText.length > 1200 ? "..." : "")
                        : "No notes attached to this session."}
                    </div>
                    {onUpdateNotes && (
                      <button
                        type="button"
                        className="secondary-btn small full-width"
                        onClick={() => {
                          setDraftNotes(session.studyGuideText);
                          notesFile.setError(null);
                          setEditingNotes(true);
                        }}
                      >
                        {session.studyGuideText ? "Edit or Add Notes" : "Attach Notes"}
                      </button>
                    )}
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </aside>
    </>
  );
}
