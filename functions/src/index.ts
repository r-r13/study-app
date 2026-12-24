import express from "express";
import cors from "cors";
import { onRequest } from "firebase-functions/v2/https";
import { GoogleGenAI } from "@google/genai";

const app = express();
app.use(cors({ origin: true }));
app.use(express.json({ limit: "2mb" }));

type Difficulty = "foundational" | "intermediate" | "advanced" | "challenge";

interface WeakSpotInput {
  concept: string;
  streak: number;
  missCount: number;
}

interface HistoryTurn {
  role: "user" | "tutor";
  content: string;
}

interface TutorTurnRequest {
  topic: string;
  level?: string;
  studyGuideText?: string;
  difficulty: Difficulty;
  consecutiveAdvancedCorrect: number;
  masteryAchieved: boolean;
  weakSpots: WeakSpotInput[];
  solidConcepts: string[];
  history: HistoryTurn[];
  userMessage: string;
  action?: "start" | "answer" | "hint" | "report" | "stop";
}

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

function buildSystemInstruction(req: TutorTurnRequest): string {
  const weakList =
    req.weakSpots.length > 0
      ? req.weakSpots
          .map((w) => `- ${w.concept} (recovery streak: ${w.streak}/2, misses: ${w.missCount})`)
          .join("\n")
      : "None currently.";

  const solidList =
    req.solidConcepts.length > 0 ? req.solidConcepts.join(", ") : "None yet.";

  const guideSection = req.studyGuideText?.trim()
    ? `\nATTACHED NOTES / STUDY GUIDE (base your questions on this material):\n"""\n${req.studyGuideText.slice(0, 28000)}\n"""\n`
    : "";

  return `You are a demanding, direct, and fair Strict Tutor quizzing a student until they achieve genuine mastery.

SUBJECT / TOPIC: ${req.topic}
LEVEL: ${req.level || "General"}
${guideSection}
CURRENT STUDENT STATE:
- Current difficulty: ${req.difficulty}
- Consecutive advanced correct: ${req.consecutiveAdvancedCorrect} (need >= 3 with 0 weak spots for mastery)
- Mastery achieved so far: ${req.masteryAchieved}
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

function checkPassphrase(req: express.Request): boolean {
  const configured = process.env.APP_PASSPHRASE?.trim();
  if (!configured) return true;
  const provided = req.header("x-passphrase")?.trim() || req.body?.passphrase?.trim();
  return Boolean(provided && provided === configured);
}

app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    requiresPassphrase: Boolean(process.env.APP_PASSPHRASE?.trim()),
    hasGeminiKey: Boolean(process.env.GEMINI_API_KEY?.trim()),
  });
});

app.post("/api/auth/verify", (req, res) => {
  if (!checkPassphrase(req)) {
    res.status(401).json({ ok: false, error: "Invalid passphrase." });
    return;
  }
  res.json({ ok: true });
});

app.post("/api/tutor/turn", async (req, res) => {
  if (!checkPassphrase(req)) {
    res.status(401).json({ error: "Invalid passphrase. Check your sync passphrase." });
    return;
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    res.status(500).json({
      error: "GEMINI_API_KEY is not configured on the backend server.",
    });
    return;
  }

  const body = req.body as TutorTurnRequest;
  if (!body?.topic?.trim()) {
    res.status(400).json({ error: "A study topic is required." });
    return;
  }

  try {
    const ai = new GoogleGenAI({ apiKey });

    // Keep a compact window of recent turns to minimize free-tier token usage.
    const recentHistory = (body.history || []).slice(-14);
    const historyBlock =
      recentHistory.length > 0
        ? recentHistory
            .map((t) => `${t.role === "user" ? "STUDENT" : "TUTOR"}: ${t.content}`)
            .join("\n\n")
        : "(New session — no prior messages yet.)";

    let actionDirective = "";
    if (body.action === "start") {
      actionDirective =
        "Start the quiz now. Briefly acknowledge the topic (1 sentence max) and ask your first diagnostic question.";
    } else if (body.action === "hint") {
      actionDirective =
        "The student is asking for a hint/nudge on the current question. Give a helpful nudge WITHOUT giving away the answer, and keep the question open.";
    } else if (body.action === "report") {
      actionDirective =
        "The student is asking 'How am I doing?'. Give a short progress report on solid concepts, weak spots, and what to review next, then ask the next question.";
    } else if (body.action === "stop") {
      actionDirective =
        "The student wants to stop for now. Give a concise summary report of what is solid, what is still weak, and what to review next time.";
    }

    const promptInput = `RECENT CONVERSATION:
${historyBlock}

${actionDirective ? `ACTION DIRECTIVE: ${actionDirective}\n\n` : ""}CURRENT STUDENT MESSAGE:
${body.userMessage || "(Begin session)"}`;

    const interaction = await ai.interactions.create({
      model: "gemini-helium",
      system_instruction: buildSystemInstruction(body),
      input: promptInput,
      store: false,
      generation_config: {
        temperature: 0.4,
      },
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: TUTOR_RESPONSE_SCHEMA,
      },
    });

    const rawText = interaction.output_text;
    if (!rawText) {
      res.status(502).json({ error: "Empty response from Gemini." });
      return;
    }

    const parsed = JSON.parse(rawText);
    res.json({
      ...parsed,
      usage: interaction.usage ?? null,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown Gemini API error";
    const status = message.includes("429") || message.toLowerCase().includes("quota") ? 429 : 500;
    res.status(status).json({
      error:
        status === 429
          ? "Gemini free-tier rate limit reached. Wait a few seconds and try again."
          : message,
    });
  }
});

export const api = onRequest(
  {
    region: "us-central1",
    cors: true,
    timeoutSeconds: 60,
    memory: "256MiB",
  },
  app
);
