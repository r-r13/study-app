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

export type TurnAction = "start" | "answer" | "hint" | "report" | "stop";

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
    conceptsTested?: string[];
    notes?: NotesProgress | null;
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
  consecutiveAdvancedCorrect: number;
  masteryAchieved: boolean;
  notes: NotesProgress | null;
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
  dailyLimit: number;
}
