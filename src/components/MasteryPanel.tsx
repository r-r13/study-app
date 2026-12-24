import { useState } from "react";
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileText,
  Target,
  X,
} from "lucide-react";
import type { StudySession } from "../types";

interface MasteryPanelProps {
  session: StudySession;
  isOpen: boolean;
  onClose: () => void;
  onUpdateNotes: (notes: string, title: string | null) => void;
}

const DIFFICULTY_LABELS: Record<string, string> = {
  foundational: "Foundational",
  intermediate: "Intermediate",
  advanced: "Advanced",
  challenge: "Final Challenge",
};

export function MasteryPanel({
  session,
  isOpen,
  onClose,
  onUpdateNotes,
}: MasteryPanelProps) {
  const [notesExpanded, setNotesExpanded] = useState(false);
  const [editingNotes, setEditingNotes] = useState(false);
  const [draftNotes, setDraftNotes] = useState(session.studyGuideText);

  const handleSaveNotes = () => {
    onUpdateNotes(draftNotes, session.studyGuideTitle || "Custom Notes");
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
              Missed concepts return until answered right twice in a row.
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
              onClick={() => {
                setNotesExpanded(!notesExpanded);
                setDraftNotes(session.studyGuideText);
              }}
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
                    <button
                      type="button"
                      className="secondary-btn small full-width"
                      onClick={() => {
                        setDraftNotes(session.studyGuideText);
                        setEditingNotes(true);
                      }}
                    >
                      {session.studyGuideText ? "Edit Notes" : "Attach Notes"}
                    </button>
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
