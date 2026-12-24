import type { StudySession, TutorTurnResponse } from "../types";

export interface HealthResponse {
  ok: boolean;
  requiresPassphrase: boolean;
  hasGeminiKey: boolean;
}

export async function checkBackendHealth(): Promise<HealthResponse | null> {
  try {
    const res = await fetch("/api/health");
    if (!res.ok) return null;
    return (await res.json()) as HealthResponse;
  } catch {
    return null;
  }
}

export async function verifyPassphrase(passphrase: string): Promise<boolean> {
  try {
    const res = await fetch("/api/auth/verify", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-passphrase": passphrase,
      },
      body: JSON.stringify({ passphrase }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function sendTutorTurn(params: {
  session: StudySession;
  userMessage: string;
  action: "start" | "answer" | "hint" | "report" | "stop";
  passphrase: string;
}): Promise<TutorTurnResponse> {
  const { session, userMessage, action, passphrase } = params;

  const res = await fetch("/api/tutor/turn", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-passphrase": passphrase,
    },
    body: JSON.stringify({
      topic: session.topic,
      level: session.level,
      studyGuideText: session.studyGuideText,
      difficulty: session.difficulty,
      consecutiveAdvancedCorrect: session.consecutiveAdvancedCorrect,
      masteryAchieved: session.masteryAchieved,
      weakSpots: session.weakSpots.map((w) => ({
        concept: w.concept,
        streak: w.streak,
        missCount: w.missCount,
      })),
      solidConcepts: session.solidConcepts,
      history: session.messages.slice(-14).map((m) => ({
        role: m.role,
        content: m.content,
      })),
      userMessage,
      action,
    }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `Request failed (${res.status})`);
  }

  return data as TutorTurnResponse;
}
