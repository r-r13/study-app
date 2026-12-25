import type { DailyUsage } from "../types";

const USAGE_PREFIX = "strict_tutor_usage_v1_";
const DEFAULT_DAILY_LIMIT = 250;

export function getTodayKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function loadTodayUsage(workspaceId: string): DailyUsage {
  const today = getTodayKey();
  try {
    const raw = localStorage.getItem(USAGE_PREFIX + workspaceId);
    if (!raw) {
      return { date: today, requests: 0, totalTokens: 0, dailyLimit: DEFAULT_DAILY_LIMIT };
    }
    const parsed = JSON.parse(raw) as Partial<DailyUsage>;
    const limit =
      typeof parsed.dailyLimit === "number" && parsed.dailyLimit > 0
        ? parsed.dailyLimit
        : DEFAULT_DAILY_LIMIT;
    if (parsed.date !== today) {
      const reset: DailyUsage = {
        date: today,
        requests: 0,
        totalTokens: 0,
        dailyLimit: limit,
      };
      localStorage.setItem(USAGE_PREFIX + workspaceId, JSON.stringify(reset));
      return reset;
    }
    return {
      date: today,
      requests: parsed.requests ?? 0,
      totalTokens: parsed.totalTokens ?? 0,
      dailyLimit: limit,
    };
  } catch {
    return { date: today, requests: 0, totalTokens: 0, dailyLimit: DEFAULT_DAILY_LIMIT };
  }
}

export function recordUsage(
  workspaceId: string,
  tokens: number
): DailyUsage {
  const current = loadTodayUsage(workspaceId);
  const next: DailyUsage = {
    ...current,
    requests: current.requests + 1,
    totalTokens: current.totalTokens + Math.max(0, tokens),
  };
  try {
    localStorage.setItem(USAGE_PREFIX + workspaceId, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
  return next;
}

export function updateDailyLimit(
  workspaceId: string,
  dailyLimit: number
): DailyUsage {
  const current = loadTodayUsage(workspaceId);
  const clamped = Math.max(10, Math.min(10000, Math.round(dailyLimit)));
  const next: DailyUsage = { ...current, dailyLimit: clamped };
  try {
    localStorage.setItem(USAGE_PREFIX + workspaceId, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
  return next;
}
