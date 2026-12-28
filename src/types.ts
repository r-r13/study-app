export type Difficulty = "foundational" | "intermediate" | "advanced" | "challenge";

export type QuestionType = "recall" | "why" | "application" | "comparison" | "challenge";

export type TurnOutcome =
  | "intro"
  | "correct"
  | "partial"
  | "wrong"
  | "hint"
  | "report"
  | "mastered";

export interface WeakSpot {
  concept: string;
  streak: number;
  missCount: number;
  lastMissedAt: number;
}

/** Which section of long notes a tutor turn graded and asked about. */
export interface NotesProgress {
  id: string;
  answered: number | null;
  pending: number | null;
  /** Sections already covered before the notes were last edited. */
  carried?: number[];
}

export type TurnAction =
  | "start"
  | "answer"
  | "hint"
  | "report"
  | "stop"
  | "cover";

export interface CoverTopic {
  name: string;
  /** Index of the notes section it comes from. */
  section: number;
  covered: boolean;
}

/** Time-crunch mode: cover every topic once before retesting any. */
export interface CoverFirst {
  active: boolean;
  /** Version of the notes the topics were listed from. */
  notesId: string;
  topics: CoverTopic[];
  /** Index of the topic the open question is on. */
  pending: number | null;
}

export interface ChatMessage {
  id: string;
  role: "user" | "tutor";
  content: string;
  createdAt: number;
  meta?: {
    /** On student messages: what was asked for, so a failed turn can be retried. */
    action?: TurnAction;
    outcome?: TurnOutcome;
    difficulty?: Difficulty;
    questionType?: QuestionType;
    /** What the question in this message tests. */
    questionConcept?: string;
    conceptsTested?: string[];
    notes?: NotesProgress | null;
    /** Which AI model replied. */
    model?: string;
  };
}

export interface StudySession {
  id: string;
  topic: string;
  level: string;
  studyGuideTitle: string | null;
  studyGuideText: string;
  difficulty: Difficulty;
  consecutiveAdvancedCorrect: number;
  masteryAchieved: boolean;
  weakSpots: WeakSpot[];
  solidConcepts: string[];
  messages: ChatMessage[];
  coverFirst?: CoverFirst;
  createdAt: number;
  updatedAt: number;
}

export interface TutorTurnResponse {
  reply: string;
  outcome: TurnOutcome;
  nextDifficulty: Difficulty;
  questionType: QuestionType;
  conceptsTested: string[];
  clearedConcepts: string[];
  missedConcepts: string[];
  newlySolidConcepts: string[];
  questionConcept: string;
  /** Set when the student asks in chat to change the pace. */
  paceRequest?: "none" | "cover_all_first" | "normal";
  notes: NotesProgress | null;
  model: string;
  usage?: {
    requests: number;
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
  };
}

export interface DailyUsage {
  date: string;
  requests: number;
  totalTokens: number;
}

export type ModelProvider = "openrouter" | "gemini" | "custom";

export interface TutorModel {
  id: string;
  provider: ModelProvider;
  model: string;
  /** API address, for "custom" only. Otherwise empty. */
  baseUrl: string;
  apiKey: string;
  /** Whether to use it for handwritten pages and photos. */
  readsImages: boolean;
}
