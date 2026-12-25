import { useRef, useState } from "react";
import { FileUp, Play, Sparkles } from "lucide-react";
import { extractTextFromFile } from "../lib/pdf";

interface NewSessionFormProps {
  isLoading: boolean;
  onStart: (data: {
    topic: string;
    level: string;
    studyGuideTitle: string | null;
    studyGuideText: string;
  }) => void;
}

const EXAMPLE_TOPICS = [
  { topic: "AP Biology, Unit 3: Cellular Energetics", level: "AP / High School" },
  { topic: "Linear Algebra: Eigenvalues & Eigenvectors", level: "College" },
  { topic: "Organic Chemistry: SN1 vs SN2 Reactions", level: "Undergraduate" },
  { topic: "US History: Reconstruction Era", level: "APUSH" },
];

export function NewSessionForm({ isLoading, onStart }: NewSessionFormProps) {
  const [topic, setTopic] = useState("");
  const [level, setLevel] = useState("");
  const [studyGuideText, setStudyGuideText] = useState("");
  const [studyGuideTitle, setStudyGuideTitle] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [extracting, setExtracting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileError(null);
    setExtracting(true);
    try {
      const text = await extractTextFromFile(file);
      if (!text) {
        setFileError("Could not extract readable text from that file.");
      } else {
        setStudyGuideTitle(file.name);
        setStudyGuideText(text.slice(0, 60000));
      }
    } catch (err) {
      setFileError(
        err instanceof Error ? err.message : "Failed to read file."
      );
    } finally {
      setExtracting(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!topic.trim() || isLoading) return;
    onStart({
      topic: topic.trim(),
      level: level.trim() || "General",
      studyGuideTitle,
      studyGuideText: studyGuideText.trim(),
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
                onClick={() => fileInputRef.current?.click()}
                disabled={extracting}
              >
                <FileUp size={14} />
                <span>
                  {extracting
                    ? "Reading file..."
                    : studyGuideTitle
                    ? `Loaded: ${studyGuideTitle}`
                    : "Upload PDF / PPTX / DOCX / TXT"}
                </span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.pptx,.docx,.txt,.md,.markdown,.csv,.tsv,.json,.html,.htm,.rtf,.xml,.py,.js,.ts"
                hidden
                onChange={handleFileChange}
              />
            </div>
            <textarea
              id="notes-input"
              rows={5}
              placeholder="Paste your lecture notes, syllabus, or study guide here. Questions will be grounded in your material."
              value={studyGuideText}
              onChange={(e) => setStudyGuideText(e.target.value)}
            />
            {fileError && <div className="error-text">{fileError}</div>}
          </div>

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
