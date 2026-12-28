import { conceptKey } from "./concepts";
import { isEvaluated, notesId } from "./notes";
import type { CoverFirst, CoverTopic, StudySession, TurnOutcome } from "../types";

// Time-crunch mode: every topic gets one question before any weak spot is
// retested. The app keeps the checklist and picks each topic, so it doesn't
// depend on the tutor remembering what has been covered.

export interface CoverStep {
  /** Topic of the unanswered question, if it came from the checklist. */
  pending: CoverTopic | null;
  /** Topic to ask about next. Null when the open question is the last one. */
  next: CoverTopic | null;
}

/** An empty checklist; the tutor fills it in before the next turn. */
export function newCoverFirst(): CoverFirst {
  return { active: true, notesId: "", topics: [], pending: null };
}

export function hasTopicsLeft(cover: CoverFirst | undefined): boolean {
  return Boolean(cover?.topics.some((t) => !t.covered));
}

/** True once every topic in the current notes has been covered. */
export function isCoverDone(session: StudySession): boolean {
  const cover = session.coverFirst;
  return (
    Boolean(cover?.topics.length) &&
    cover?.notesId === notesId(session.studyGuideText) &&
    !hasTopicsLeft(cover)
  );
}

/** True if the checklist is missing or was made for different notes. */
export function needsTopicPlan(session: StudySession): boolean {
  const cover = session.coverFirst;
  return (
    Boolean(cover?.active) &&
    (cover?.topics.length === 0 ||
      cover?.notesId !== notesId(session.studyGuideText))
  );
}

/** Builds the checklist, keeping progress from an earlier one. */
export function mergeTopicPlan(
  session: StudySession,
  planned: CoverTopic[],
  sectionCount: number
): CoverFirst {
  const old = session.coverFirst ?? newCoverFirst();
  const done = new Map(
    old.topics.filter((t) => t.covered).map((t) => [conceptKey(t.name), t])
  );

  const topics: CoverTopic[] = [];
  const seen = new Set<string>();
  const add = (topic: CoverTopic) => {
    const key = conceptKey(topic.name);
    if (!key || seen.has(key)) return;
    seen.add(key);
    topics.push(topic);
  };
  for (const t of planned) {
    add({
      name: t.name.trim(),
      section: Math.min(Math.max(Math.trunc(t.section) || 0, 0), Math.max(sectionCount - 1, 0)),
      covered: t.covered || done.has(conceptKey(t.name)),
    });
  }
  // A long section the plan skipped still gets a question.
  if (sectionCount > 1) {
    for (let i = 0; i < sectionCount; i++) {
      if (!topics.some((t) => t.section === i)) {
        add({ name: `More from your notes, part ${i + 1}`, section: i, covered: false });
      }
    }
    topics.sort((a, b) => a.section - b.section);
  }

  const oldPending = old.pending === null ? null : old.topics[old.pending];
  const at = oldPending
    ? topics.findIndex((t) => conceptKey(t.name) === conceptKey(oldPending.name))
    : -1;
  return {
    active: topics.some((t) => !t.covered),
    notesId: notesId(session.studyGuideText),
    topics,
    pending: at === -1 ? null : at,
  };
}

function nextIndex(cover: CoverFirst): number {
  return cover.topics.findIndex((t, i) => !t.covered && i !== cover.pending);
}

export function getCoverStep(session: StudySession): CoverStep | null {
  const cover = session.coverFirst;
  if (!cover?.active || !hasTopicsLeft(cover)) return null;
  return {
    pending: cover.pending === null ? null : (cover.topics[cover.pending] ?? null),
    next: cover.topics[nextIndex(cover)] ?? null,
  };
}

/** Ticks off the answered topic and records which one was asked next. */
export function advanceCover(
  cover: CoverFirst,
  outcome: TurnOutcome,
  questionConcept: string
): CoverFirst {
  if (!cover.active) return cover;
  const evaluated = isEvaluated(outcome);
  const next = nextIndex(cover);
  const topics = cover.topics.map((t, i) =>
    evaluated && i === cover.pending ? { ...t, covered: true } : t
  );
  // Without a graded answer, the same question may still be open.
  const movedOn =
    evaluated ||
    cover.pending === null ||
    (next !== -1 &&
      outcome !== "hint" &&
      conceptKey(questionConcept) === conceptKey(cover.topics[next].name));
  return {
    ...cover,
    topics,
    pending: movedOn ? (next === -1 ? null : next) : cover.pending,
    active: topics.some((t) => !t.covered),
  };
}

export function buildCoverPrompt(step: CoverStep): string {
  const { pending, next } = step;
  if (!next) {
    return `
TIME-CRUNCH MODE, LAST TOPIC: The student wanted every topic covered before any retesting. The open question ("${pending?.name}") is on the last one.
- If their message answers it, grade it, say in one short sentence that all the material is now covered, then ask your next question: retest a weak spot if there are any (including one missed just now).
- If they want a hint, keep the same question open.
`;
  }
  return `
TIME-CRUNCH MODE (overrides rules 2, 3 and 4 where they conflict): The student is short on time and wants every topic covered once before anything is retested.
${pending ? `- OPEN QUESTION'S TOPIC: ${pending.name}\n` : ""}- NEXT TOPIC: ${next.name}
- Grade answers as strictly as usual and record misses in missedConcepts, but keep the correction to 1-2 sentences and move on. Do NOT retest weak spots or ask again about anything already answered, right or wrong.
- Your next question MUST be on the NEXT TOPIC. Ask about its most important idea, and set questionConcept to exactly "${next.name}".
- Only for a hint, stay on the open question.
`;
}
