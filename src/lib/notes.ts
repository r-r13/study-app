import type {
  ChatMessage,
  NotesProgress,
  StudySession,
  TurnOutcome,
} from "../types";

/** Longest notes a session can store. Must match firestore.rules. */
export const MAX_NOTES_CHARS = 200000;

// Notes up to WHOLE_NOTES_CHARS are sent in full every turn. Longer notes are
// split into sections, and each turn sends at most two: the one the pending
// question came from (for grading) and the one the next question should use.
const WHOLE_NOTES_CHARS = 12000;
const SECTION_CHARS = 6000;

const EVALUATED: TurnOutcome[] = ["correct", "partial", "wrong", "mastered"];

/** Whether a turn graded an answer, rather than giving a hint or report. */
export function isEvaluated(outcome: TurnOutcome): boolean {
  return EVALUATED.includes(outcome);
}

export interface NotesPlan {
  id: string;
  sections: string[];
  /** Section the unanswered question came from, if any. */
  pending: number | null;
  /** Section the next question should come from. */
  next: number;
  /** Sections still unanswered once the pending question is answered. */
  remaining: number;
}

/**
 * Splits text without losing any of it, preferring natural break points.
 * Works front to back, so adding notes at the end leaves earlier sections as
 * they were.
 */
export function splitNotes(text: string): string[] {
  if (!text.trim()) return [];
  if (text.length <= WHOLE_NOTES_CHARS) return [text];

  const slack = SECTION_CHARS / 5;
  const sections: string[] = [];
  let start = 0;
  while (text.length - start > SECTION_CHARS + slack) {
    const target = start + SECTION_CHARS;
    let end = target;
    for (const mark of ["\n\n", "\n", ". ", " "]) {
      const at = text.lastIndexOf(mark, target - mark.length);
      if (at >= target - slack) {
        end = at + mark.length;
        break;
      }
    }
    sections.push(text.slice(start, end));
    start = end;
  }
  sections.push(text.slice(start));
  return sections;
}

// Identifies one version of the notes, so section numbers are never
// applied to different text. carryOverNotes moves progress between versions.
export function notesId(text: string): string {
  let hash = 0;
  for (let i = 0; i < text.length; i++) {
    hash = (hash * 31 + text.charCodeAt(i)) | 0;
  }
  return `${text.length}-${hash >>> 0}`;
}

function countAnswers(
  messages: ChatMessage[],
  id: string,
  total: number
): number[] {
  const counts = new Array<number>(total).fill(0);
  for (const { meta } of messages) {
    if (meta?.notes?.id !== id) continue;
    const { answered, carried = [] } = meta.notes;
    for (const i of answered === null ? carried : [...carried, answered]) {
      if (i < total) counts[i] += 1;
    }
  }
  return counts;
}

export function getNotesCoverage(
  session: Pick<StudySession, "studyGuideText" | "messages">
): { covered: number; total: number } {
  const total = splitNotes(session.studyGuideText).length;
  const counts = countAnswers(
    session.messages,
    notesId(session.studyGuideText),
    total
  );
  return { covered: counts.filter((n) => n > 0).length, total };
}

/** `nextSection` overrides the usual least-answered-first order. */
export function planNotes(
  session: StudySession,
  nextSection?: number
): NotesPlan | null {
  const sections = splitNotes(session.studyGuideText);
  if (sections.length === 0) return null;

  const id = notesId(session.studyGuideText);
  const counts = countAnswers(session.messages, id, sections.length);
  const last = session.messages.filter((m) => m.role === "tutor").at(-1);
  const pending =
    last?.meta?.notes?.id === id ? last.meta.notes.pending : null;

  // Least-answered section first, in reading order.
  let next = 0;
  let fewest = Infinity;
  counts.forEach((n, i) => {
    if (n < fewest && (i !== pending || sections.length === 1)) {
      next = i;
      fewest = n;
    }
  });

  if (nextSection !== undefined && nextSection < sections.length) {
    next = nextSection;
  }

  return {
    id,
    sections,
    pending,
    next,
    remaining: counts.filter((n, i) => n === 0 && i !== pending).length,
  };
}

// Lists each section's sentences (or 200-character pieces of longer runs).
function sectionPieces(text: string, sections: string[]): string[][] {
  const pieces: string[][] = sections.map(() => []);
  let section = 0;
  let sectionEnd = sections[0]?.length ?? 0;
  for (const match of text.matchAll(/[^\n.!?]{1,200}[\n.!?]*|[\n.!?]+/g)) {
    const middle = match.index + match[0].length / 2;
    while (middle >= sectionEnd && section < sections.length - 1) {
      section += 1;
      sectionEnd += sections[section].length;
    }
    const piece = match[0].trim();
    if (/[^\s.!?]/.test(piece)) pieces[section]?.push(piece);
  }
  return pieces;
}

/**
 * Returns the session's messages with notes progress moved to the edited
 * notes. A section stays covered only if all of its text was already covered,
 * so anything added or changed is still quizzed.
 */
export function carryOverNotes(
  session: Pick<StudySession, "studyGuideText" | "messages">,
  newText: string
): ChatMessage[] {
  const { studyGuideText: oldText, messages } = session;
  const lastTutor = messages.map((m) => m.role).lastIndexOf("tutor");
  if (lastTutor === -1 || newText === oldText) return messages;

  const oldId = notesId(oldText);
  const oldSections = splitNotes(oldText);
  const counts = countAnswers(messages, oldId, oldSections.length);
  const oldPieces = sectionPieces(oldText, oldSections);
  // Short notes are one section, but can be worth more than one question.
  const isCovered = (i: number) =>
    counts[i] > 0 &&
    (oldSections.length > 1 ||
      counts[i] >= Math.ceil(oldText.length / SECTION_CHARS));
  const known = new Set(oldPieces.filter((_, i) => isCovered(i)).flat());

  const newPieces = sectionPieces(newText, splitNotes(newText));
  const carried = newPieces.flatMap((pieces, i) =>
    pieces.every((piece) => known.has(piece)) ? [i] : []
  );

  // Keep the open question tied to its section unless that section now has
  // other text in it, which one answer shouldn't mark as covered.
  const last = messages[lastTutor];
  const oldPending =
    last.meta?.notes?.id === oldId ? last.meta.notes.pending : null;
  let pending: number | null = null;
  if (oldPending !== null && oldPieces[oldPending]) {
    const asked = new Set(oldPieces[oldPending]);
    const at = newPieces.findIndex(
      (pieces) => pieces.length > 0 && pieces.every((piece) => asked.has(piece))
    );
    if (at !== -1) pending = at;
  }

  const updated = [...messages];
  updated[lastTutor] = {
    ...last,
    meta: {
      ...last.meta,
      notes: { id: notesId(newText), answered: null, pending, carried },
    },
  };
  return updated;
}

export function recordNotesTurn(
  plan: NotesPlan,
  outcome: TurnOutcome,
  askedFromNext: boolean
): NotesProgress {
  const evaluated = isEvaluated(outcome);
  return {
    id: plan.id,
    answered: evaluated ? plan.pending : null,
    // A hint or a stop leaves the same question open.
    pending: askedFromNext ? plan.next : evaluated ? null : plan.pending,
  };
}

export function buildNotesPrompt(plan: NotesPlan, canRetest: boolean): string {
  const { sections, pending, next, remaining } = plan;
  if (sections.length === 1) {
    return `\nATTACHED NOTES / STUDY GUIDE (base your questions on this material):\n"""\n${sections[0]}\n"""\n`;
  }

  const label = (i: number) => `SECTION ${i + 1} OF ${sections.length}`;
  const mayRetest = canRetest && pending !== null;
  return `
ATTACHED NOTES / STUDY GUIDE: The notes are long, so you see only the sections needed this turn. The app rotates through all of them.
${
  pending !== null && pending !== next
    ? `\nCURRENT QUESTION'S ${label(pending)} (use it to grade the student's answer or give a hint):\n"""\n${sections[pending]}\n"""\n`
    : ""
}
NEXT QUESTION'S ${label(next)}:
"""
${sections[next]}
"""

NOTES RULES:
- When you ask a new question, ${
    mayRetest
      ? "either base it on the NEXT QUESTION'S section or retest a weak spot"
      : "you MUST base it on the NEXT QUESTION'S section, even if there are weak spots to retest"
  }. Do not mention section numbers to the student.
- Set askedFromNextSection to true only if this reply asks a new question based on the NEXT QUESTION'S section. Set it to false for hints, repeated questions, weak-spot retests and replies with no question.
${
  remaining > 0
    ? `- ${remaining} section(s) have not been covered yet, so do NOT declare mastery this turn, whatever the other rules say.\n`
    : ""
}`;
}
