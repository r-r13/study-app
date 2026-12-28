import { useState } from "react";
import { FileUp, Play, Sparkles } from "lucide-react";
import { MAX_NOTES_CHARS } from "../lib/notes";
import { ACCEPTED_NOTE_FILES } from "../lib/pdf";
import { useNotesFile, type ReadNotesFile } from "../lib/useNotesFile";

interface NewSessionFormProps {
  isLoading: boolean;
  onReadFile: ReadNotesFile;
  onStart: (data: {
    topic: string;
    level: string;
    studyGuideTitle: string | null;
    studyGuideText: string;
    timeCrunch: boolean;
  }) => void;
}

const EXAMPLE_TOPICS = [
  { topic: "AP Biology, Unit 3: Cellular Energetics", level: "AP / High School" },
  { topic: "Linear Algebra: Eigenvalues & Eigenvectors", level: "College" },
  { topic: "Organic Chemistry: SN1 vs SN2 Reactions", level: "Undergraduate" },
  { topic: "US History: Reconstruction Era", level: "APUSH" },
];

export function NewSessionForm({
  isLoading,
  onReadFile,
  onStart,
}: NewSessionFormProps) {
  const [topic, setTopic] = useState("");
  const [level, setLevel] = useState("");
  const [studyGuideText, setStudyGuideText] = useState("");
  const [studyGuideTitle, setStudyGuideTitle] = useState<string | null>(null);
  const [timeCrunch, setTimeCrunch] = useState(false);
  const notesFile = useNotesFile(onReadFile, (text, fileName) => {
    setStudyGuideTitle(fileName);
    setStudyGuideText(text);
  });
  const extracting = notesFile.progress !== null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!topic.trim() || isLoading) return;
    onStart({
      topic: topic.trim(),
      level: level.trim() || "General",
      studyGuideTitle,
      studyGuideText: studyGuideText.trim(),
      timeCrunch,
    });
  };

  return (
    <div className="onboarding-wrap">
      <div className="onboarding-card">
        <div className="onboarding-header">
          <h1>Start a Strict Study Session</h1>
          <p>
            One question at a time. Difficulty adapts to your answers. Missed
            concepts return until you get them right twice in a row.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="onboarding-form">
          <div className="field-group">
            <label htmlFor="topic-input">Subject &amp; Topic</label>
            <input
              id="topic-input"
              type="text"
              required
              placeholder="e.g., AP Bio, Unit 3 — Photosynthesis & Cellular Respiration"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
            />
          </div>

          <div className="field-group">
            <label htmlFor="level-input">Level (optional)</label>
            <input
              id="level-input"
              type="text"
              placeholder="e.g., AP, College Intro, MCAT, Self-Study"
              value={level}
              onChange={(e) => setLevel(e.target.value)}
            />
          </div>

          <div className="field-group">
            <div className="field-label-row">
              <label htmlFor="notes-input">
                Notes or Study Guide (optional)
              </label>
              <button
                type="button"
                className="upload-chip"
                onClick={() => notesFile.inputRef.current?.click()}
                disabled={extracting}
              >
                <FileUp size={14} />
                <span>
                  {notesFile.progress
                    ? notesFile.progress
                    : studyGuideTitle
                    ? `Loaded: ${studyGuideTitle}`
                    : "Upload PDF / DOCX / PPTX / Photo"}
                </span>
              </button>
              <input
                ref={notesFile.inputRef}
                type="file"
                accept={ACCEPTED_NOTE_FILES}
                hidden
                onChange={notesFile.handleChange}
              />
            </div>
            <textarea
              id="notes-input"
              rows={5}
              placeholder="Paste your lecture notes, syllabus, or study guide here. Questions will be grounded in your material."
              value={studyGuideText}
              onChange={(e) => setStudyGuideText(e.target.value)}
            />
            {studyGuideText.length > MAX_NOTES_CHARS && (
              <div className="error-text" role="status">
                These notes are too long. Only the first{" "}
                {MAX_NOTES_CHARS.toLocaleString()} of{" "}
                {studyGuideText.length.toLocaleString()} characters will be used, so
                consider splitting them into separate sessions.
              </div>
            )}
            {notesFile.error && (
              <div className="error-text" role="alert">
                {notesFile.error}
              </div>
            )}
          </div>

          <label className="check-row">
            <input
              type="checkbox"
              checked={timeCrunch}
              onChange={(e) => setTimeCrunch(e.target.checked)}
            />
            <span>
              Time crunch: cover every topic once before retesting anything
            </span>
          </label>

          <button
            type="submit"
            id="start-quiz-btn"
            className="primary-btn large full-width"
            disabled={!topic.trim() || isLoading || extracting}
          >
            <Play size={16} />
            <span>{isLoading ? "Starting Quiz..." : "Begin Quiz"}</span>
          </button>
        </form>

        <div className="examples-section">
          <div className="examples-label">
            <Sparkles size={13} />
            <span>Quick examples</span>
          </div>
          <div className="examples-grid">
            {EXAMPLE_TOPICS.map((ex) => (
              <button
                key={ex.topic}
                type="button"
                className="example-chip"
                onClick={() => {
                  setTopic(ex.topic);
                  setLevel(ex.level);
                }}
              >
                {ex.topic}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
