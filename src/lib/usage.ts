import { doc, onSnapshot, runTransaction, setDoc } from "firebase/firestore";
import { getDb } from "./firebase";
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
      return {
        date: today,
        requests: 0,
        totalTokens: 0,
        dailyLimit: DEFAULT_DAILY_LIMIT,
      };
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
    return {
      date: today,
      requests: 0,
      totalTokens: 0,
      dailyLimit: DEFAULT_DAILY_LIMIT,
    };
  }
}

function saveLocalUsage(workspaceId: string, usage: DailyUsage) {
  try {
    localStorage.setItem(USAGE_PREFIX + workspaceId, JSON.stringify(usage));
  } catch {
    // Ignore storage errors
  }
}

export async function subscribeToUsage(
  workspaceId: string,
  onUpdate: (usage: DailyUsage) => void
): Promise<() => void> {
  onUpdate(loadTodayUsage(workspaceId));

  const db = await getDb();
  if (!db) return () => {};

  const usageRef = doc(db, "workspaces", workspaceId, "settings", "usage");
  return onSnapshot(
    usageRef,
    (snap) => {
      if (!snap.exists()) return;
      const data = snap.data() as Partial<DailyUsage>;
      const today = getTodayKey();
      const limit =
        typeof data.dailyLimit === "number" && data.dailyLimit >= 10
          ? data.dailyLimit
          : DEFAULT_DAILY_LIMIT;

      const normalized: DailyUsage =
        data.date === today
          ? {
              date: today,
              requests: typeof data.requests === "number" ? data.requests : 0,
              totalTokens:
                typeof data.totalTokens === "number" ? data.totalTokens : 0,
              dailyLimit: limit,
            }
          : {
              date: today,
              requests: 0,
              totalTokens: 0,
              dailyLimit: limit,
            };

      saveLocalUsage(workspaceId, normalized);
      onUpdate(normalized);
    },
    () => {
      // Fall back silently to localStorage if Firestore isn't enabled yet
    }
  );
}

export async function recordUsage(
  workspaceId: string,
  tokens: number
): Promise<DailyUsage> {
  const today = getTodayKey();
  const safeTokens = Math.max(0, Math.round(tokens));

  const localCurrent = loadTodayUsage(workspaceId);
  const localNext: DailyUsage = {
    ...localCurrent,
    date: today,
    requests: localCurrent.requests + 1,
    totalTokens: localCurrent.totalTokens + safeTokens,
  };
  saveLocalUsage(workspaceId, localNext);

  const db = await getDb();
  if (!db) return localNext;

  try {
    const usageRef = doc(db, "workspaces", workspaceId, "settings", "usage");
    const synced = await runTransaction(db, async (tx) => {
      const snap = await tx.get(usageRef);
      let next: DailyUsage;
      if (!snap.exists()) {
        next = localNext;
      } else {
        const data = snap.data() as Partial<DailyUsage>;
        const limit =
          typeof data.dailyLimit === "number" && data.dailyLimit >= 10
            ? data.dailyLimit
            : localCurrent.dailyLimit;
        if (data.date === today) {
          next = {
            date: today,
            requests: (typeof data.requests === "number" ? data.requests : 0) + 1,
            totalTokens:
              (typeof data.totalTokens === "number" ? data.totalTokens : 0) +
              safeTokens,
            dailyLimit: limit,
          };
        } else {
          next = {
            date: today,
            requests: 1,
            totalTokens: safeTokens,
            dailyLimit: limit,
          };
        }
      }
      tx.set(usageRef, next);
      return next;
    });
    saveLocalUsage(workspaceId, synced);
    return synced;
  } catch {
    return localNext;
  }
}

export async function updateDailyLimit(
  workspaceId: string,
  dailyLimit: number
): Promise<DailyUsage> {
  const current = loadTodayUsage(workspaceId);
  const clamped = Math.max(10, Math.min(10000, Math.round(dailyLimit)));
  const next: DailyUsage = { ...current, dailyLimit: clamped };
  saveLocalUsage(workspaceId, next);

  const db = await getDb();
  if (!db) return next;

  try {
    const usageRef = doc(db, "workspaces", workspaceId, "settings", "usage");
    await setDoc(usageRef, next);
  } catch {
    // Ignore if Firestore not enabled yet
  }
  return next;
}
