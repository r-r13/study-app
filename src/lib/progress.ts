import { conceptKey, updateConcepts } from "./concepts";
import { advanceCover, hasTopicsLeft } from "./cover";
import { getNotesCoverage, isEvaluated, planNotes } from "./notes";
import type {
  ChatMessage,
  StudySession,
  TutorTurnResponse,
} from "../types";

// The tutor only judges each answer. The app keeps the counts and decides
// mastery, using what it recorded about the question that was asked.

export const MASTERY_STREAK = 3;
// Limits from firestore.rules; going over would make the save fail.
const MAX_WEAK_SPOTS = 100;
const MAX_SOLID_CONCEPTS = 200;
const MAX_STREAK = 100;

function openQuestion(session: Pick<StudySession, "messages">) {
  return session.messages.findLast((m) => m.role === "tutor")?.meta;
}

function isAdvanced(difficulty: string | undefined): boolean {
  return difficulty === "advanced" || difficulty === "challenge";
}

/** Whether a right answer to the open question would complete the session. */
export function canReachMastery(session: StudySession): boolean {
  const streak =
    session.consecutiveAdvancedCorrect +
    (isAdvanced(openQuestion(session)?.difficulty) ? 1 : 0);
  const [spot, ...others] = session.weakSpots;
  const cover = session.coverFirst;
  const topicsLeft = cover?.active
    ? cover.topics.some((t, i) => !t.covered && i !== cover.pending)
    : false;
  return (
    streak >= MASTERY_STREAK &&
    others.length === 0 &&
    (!spot || spot.streak >= 1) &&
    !topicsLeft &&
    (planNotes(session)?.remaining ?? 0) === 0
  );
}

/** Applies a tutor reply to the session it was generated for. */
export function applyTutorTurn(
  session: StudySession,
  res: TutorTurnResponse,
  reply: Pick<ChatMessage, "id" | "createdAt">
): StudySession {
  const question = openQuestion(session);
  const evaluated = isEvaluated(res.outcome);
  const keptQuestion = res.outcome === "hint";

  let { weakSpots, solidConcepts } = session;
  let streak = session.consecutiveAdvancedCorrect;
  if (evaluated) {
    const missed = [...(res.missedConcepts ?? [])];
    const cleared = [...(res.clearedConcepts ?? [])];
    const right =
      (res.outcome === "correct" || res.outcome === "mastered") &&
      missed.length === 0;
    const asked = question?.questionConcept?.trim();
    if (asked && right) {
      cleared.push(asked);
    } else if (asked && res.outcome !== "correct") {
      const isWeak = weakSpots.some(
        (w) => conceptKey(w.concept) === conceptKey(asked)
      );
      if (isWeak || missed.length === 0) missed.push(asked);
    }
    ({ weakSpots, solidConcepts } = updateConcepts(session, {
      clearedConcepts: cleared,
      missedConcepts: missed,
      // A wrong answer can't make anything solid.
      newlySolidConcepts: right ? res.newlySolidConcepts : [],
    }));
    if (!right) streak = 0;
    else if (isAdvanced(question?.difficulty)) streak += 1;
  }
  streak = Math.min(streak, MAX_STREAK);

  const difficulty =
    (keptQuestion ? question?.difficulty : res.nextDifficulty) ??
    session.difficulty;
  const questionConcept =
    (keptQuestion ? question?.questionConcept : res.questionConcept) ?? "";

  const message: ChatMessage = {
    ...reply,
    role: "tutor",
    content: res.reply,
    meta: {
      outcome: res.outcome,
      difficulty,
      questionType: res.questionType,
      questionConcept,
      conceptsTested: res.conceptsTested ?? [],
      notes: res.notes,
      model: res.model,
    },
  };
  const messages = [...session.messages, message];
  const coverFirst =
    session.coverFirst &&
    advanceCover(session.coverFirst, res.outcome, questionConcept);
  const coverage = getNotesCoverage({
    studyGuideText: session.studyGuideText,
    messages,
  });
  const masteryAchieved =
    streak >= MASTERY_STREAK &&
    weakSpots.length === 0 &&
    coverage.covered === coverage.total &&
    !(coverFirst?.active && hasTopicsLeft(coverFirst));
  if (masteryAchieved && !session.masteryAchieved) {
    message.meta = { ...message.meta, outcome: "mastered" };
  }

  return {
    ...session,
    difficulty,
    consecutiveAdvancedCorrect: streak,
    masteryAchieved,
    weakSpots: weakSpots.slice(-MAX_WEAK_SPOTS),
    solidConcepts: solidConcepts.slice(-MAX_SOLID_CONCEPTS),
    messages,
    ...(coverFirst ? { coverFirst } : {}),
    updatedAt: Date.now(),
  };
}
