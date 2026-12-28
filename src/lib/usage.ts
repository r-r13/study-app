import { doc, onSnapshot, runTransaction } from "firebase/firestore";
import { getDb } from "./firebase";
import type { DailyUsage } from "../types";

const USAGE_PREFIX = "strict_tutor_usage_v1_";

function getTodayKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** Counts from an earlier day, or that are missing, become zero. */
function normalize(data: Partial<DailyUsage> | null | undefined): DailyUsage {
  const date = getTodayKey();
  if (data?.date !== date) return { date, requests: 0, totalTokens: 0 };
  return {
    date,
    requests: typeof data.requests === "number" ? data.requests : 0,
    totalTokens: typeof data.totalTokens === "number" ? data.totalTokens : 0,
  };
}

export function loadTodayUsage(userId: string): DailyUsage {
  try {
    return normalize(
      JSON.parse(localStorage.getItem(USAGE_PREFIX + userId) ?? "null")
    );
  } catch {
    return normalize(null);
  }
}

function saveLocalUsage(userId: string, usage: DailyUsage) {
  try {
    localStorage.setItem(USAGE_PREFIX + userId, JSON.stringify(usage));
  } catch {
    // Ignore storage errors
  }
}

export async function subscribeToUsage(
  userId: string,
  onUpdate: (usage: DailyUsage) => void
): Promise<() => void> {
  onUpdate(loadTodayUsage(userId));

  const db = await getDb();
  if (!db) return () => {};

  return onSnapshot(
    doc(db, "users", userId, "settings", "usage"),
    (snap) => {
      if (!snap.exists()) return;
      const usage = normalize(snap.data());
      saveLocalUsage(userId, usage);
      onUpdate(usage);
    },
    () => {
      // Keep using the local count if the database can't be reached
    }
  );
}

export async function recordUsage(
  userId: string,
  tokens: number,
  requests = 1
): Promise<DailyUsage> {
  const add = (usage: DailyUsage): DailyUsage => ({
    ...usage,
    requests: usage.requests + requests,
    totalTokens: usage.totalTokens + Math.max(0, Math.round(tokens)),
  });
  const localNext = add(loadTodayUsage(userId));
  saveLocalUsage(userId, localNext);

  const db = await getDb();
  if (!db) return localNext;

  try {
    const ref = doc(db, "users", userId, "settings", "usage");
    const synced = await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      const next = snap.exists() ? add(normalize(snap.data())) : localNext;
      tx.set(ref, next);
      return next;
    });
    saveLocalUsage(userId, synced);
    return synced;
  } catch {
    return localNext;
  }
}
