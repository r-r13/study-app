import { GoogleGenAI } from "@google/genai";
import type { StudySession, TutorTurnResponse } from "../types";

const TUTOR_RESPONSE_SCHEMA = {
  type: "object",
  properties: {
    reply: {
      type: "string",
      description:
        "The tutor's direct Markdown/LaTeX response. Must follow all strict tutor rules and end with a single clear question (unless stopping/reporting without continuing).",
    },
    outcome: {
      type: "string",
      enum: ["intro", "correct", "partial", "wrong", "hint", "report", "mastered"],
    },
    nextDifficulty: {
      type: "string",
      enum: ["foundational", "intermediate", "advanced", "challenge"],
    },
    questionType: {
      type: "string",
      enum: ["recall", "why", "application", "comparison", "challenge"],
    },
    conceptsTested: {
      type: "array",
      items: { type: "string" },
      description: "1 to 3 concise concept names evaluated or introduced in this turn.",
    },
    clearedConcepts: {
      type: "array",
      items: { type: "string" },
      description:
        "Concepts from weakSpots that the student answered correctly this turn (to increment their recovery streak).",
    },
    missedConcepts: {
      type: "array",
      items: { type: "string" },
      description:
        "Concepts the student got wrong, partially right, or said 'I don't know' to this turn.",
    },
    newlySolidConcepts: {
      type: "array",
      items: { type: "string" },
      description: "Concepts the student demonstrated solid mastery of this turn.",
    },
    consecutiveAdvancedCorrect: {
      type: "integer",
      description:
        "Updated count of consecutive advanced-level questions answered completely correctly.",
    },
    masteryAchieved: {
      type: "boolean",
      description:
        "True only when all weakSpots are cleared AND consecutiveAdvancedCorrect >= 3.",
    },
  },
  required: [
    "reply",
    "outcome",
    "nextDifficulty",
    "questionType",
    "conceptsTested",
    "clearedConcepts",
    "missedConcepts",
    "newlySolidConcepts",
    "consecutiveAdvancedCorrect",
    "masteryAchieved",
  ],
};

function buildSystemInstruction(session: StudySession): string {
  const weakList =
    session.weakSpots.length > 0
      ? session.weakSpots
          .map((w) => `- ${w.concept} (recovery streak: ${w.streak}/2, misses: ${w.missCount})`)
          .join("\n")
      : "None currently.";

  const solidList =
    session.solidConcepts.length > 0 ? session.solidConcepts.join(", ") : "None yet.";

  const guideSection = session.studyGuideText?.trim()
    ? `\nATTACHED NOTES / STUDY GUIDE (base your questions on this material):\n"""\n${session.studyGuideText.slice(0, 12000)}\n"""\n`
    : "";

  return `You are a demanding, direct, and fair Strict Tutor quizzing a student until they achieve genuine mastery.

SUBJECT / TOPIC: ${session.topic}
LEVEL: ${session.level || "General"}
${guideSection}
CURRENT STUDENT STATE:
- Current difficulty: ${session.difficulty}
- Consecutive advanced correct: ${session.consecutiveAdvancedCorrect} (need >= 3 with 0 weak spots for mastery)
- Mastery achieved so far: ${session.masteryAchieved}
- Weak spots (must be answered right at least TWICE in a row to clear):
${weakList}
- Solid concepts: ${solidList}

STRICT TUTOR RULES:
1. ONE QUESTION AT A TIME: Wait for the student's answer before moving on. Every reply MUST end with a single clear question (unless the student explicitly asked to stop).
2. ADAPTIVE DIFFICULTY: Increase difficulty ("foundational" -> "intermediate" -> "advanced") when the student is right and confident. Lower it when they are shaky.
3. WRONG & PARTIAL ANSWERS: If an answer is wrong, only partly correct, or "I don't know", count it as WRONG. State plainly that it is wrong (never sugarcoat, never be mean), briefly explain the core concept (2-4 sentences max), add the concept to missedConcepts, and retest it later in a different form.
4. WEAK SPOTS: Actively bring back concepts from the weak spots list in new forms until the student gets each one right at least twice in a row (streak 2/2). When they get a weak-spot question right, include that exact concept name in clearedConcepts.
5. HINTS: If the student asks for a hint/nudge (or action is "hint"), give a small nudge without revealing the answer, and re-ask the same question.
6. QUESTION VARIETY: Mix recall, "why" questions, new application problems, and comparisons between concepts. Use Markdown and LaTeX ($...$ for inline math, $$...$$ for display math) when helpful.
7. TONE: Direct, concise, and sparing with praise ("Correct." or "Right." is enough). Never condescending or mean.
8. PROGRESS REPORT / STOPPING: If the student asks "how am I doing?" or wants to stop (or action is "report"/"stop"), give a crisp report of what is solid, what is still weak, and what to review. If they asked to stop, do not force another question; if they asked for a progress check, end with the next question unless they asked to stop.
9. MASTERY: Declare mastery ONLY when weakSpots is empty AND consecutiveAdvancedCorrect >= 3. When mastery is first achieved, state it clearly and offer one final "challenge" question.

Respond ONLY with valid JSON matching the schema.`;
}

export async function sendTutorTurn(params: {
  session: StudySession;
  userMessage: string;
  action: "start" | "answer" | "hint" | "report" | "stop";
  apiKey: string;
}): Promise<TutorTurnResponse> {
  const { session, userMessage, action, apiKey } = params;
  const trimmedKey = apiKey.trim();
  if (!trimmedKey) {
    throw new Error("Please add your Gemini API key first.");
  }

  const ai = new GoogleGenAI({ apiKey: trimmedKey });

  // Low-usage mode: keep a compact 8-turn window since weak/solid state is tracked separately.
  const recentHistory = session.messages.slice(-8);
  const historyBlock =
    recentHistory.length > 0
      ? recentHistory
          .map((t) => `${t.role === "user" ? "STUDENT" : "TUTOR"}: ${t.content}`)
          .join("\n\n")
      : "(New session — no prior messages yet.)";

  let actionDirective = "";
  if (action === "start") {
    actionDirective =
      "Start the quiz now. Briefly acknowledge the topic (1 sentence max) and ask your first diagnostic question.";
  } else if (action === "hint") {
    actionDirective =
      "The student is asking for a hint/nudge on the current question. Give a helpful nudge WITHOUT giving away the answer, and keep the question open.";
  } else if (action === "report") {
    actionDirective =
      "The student is asking 'How am I doing?'. Give a short progress report on solid concepts, weak spots, and what to review next, then ask the next question.";
  } else if (action === "stop") {
    actionDirective =
      "The student wants to stop for now. Give a concise summary report of what is solid, what is still weak, and what to review next time.";
  }

  const promptInput = `RECENT CONVERSATION:
${historyBlock}

${actionDirective ? `ACTION DIRECTIVE: ${actionDirective}\n\n` : ""}CURRENT STUDENT MESSAGE:
${userMessage || "(Begin session)"}`;

  try {
    const interaction = await ai.interactions.create({
      model: "gemini-helium",
      system_instruction: buildSystemInstruction(session),
      input: promptInput,
      store: false,
      generation_config: {
        temperature: 0.4,
        thinking_level: "minimal",
        max_output_tokens: 700,
      },
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: TUTOR_RESPONSE_SCHEMA,
      },
    });

    const rawText = interaction.output_text;
    if (!rawText) {
      throw new Error("Empty response from Gemini.");
    }

    const parsed = JSON.parse(rawText) as TutorTurnResponse;
    const u = interaction.usage as
      | {
          total_input_tokens?: number;
          total_output_tokens?: number;
          total_tokens?: number;
        }
      | undefined;

    return {
      ...parsed,
      usage: {
        inputTokens: u?.total_input_tokens ?? 0,
        outputTokens: u?.total_output_tokens ?? 0,
        totalTokens: u?.total_tokens ?? 0,
      },
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Gemini API error";
    if (msg.includes("429") || msg.toLowerCase().includes("quota")) {
      throw new Error(
        "Gemini free-tier rate limit reached. Wait a few seconds and try again."
      );
    }
    if (msg.includes("401") || msg.includes("403") || msg.toLowerCase().includes("api key")) {
      throw new Error("Invalid Gemini API key. Check your key in Settings.");
    }
    throw new Error(msg);
  }
}
