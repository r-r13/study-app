import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  setDoc,
} from "firebase/firestore";
import { getDb } from "./firebase";
import { PROVIDERS } from "./models";
import type { StudySession, TutorModel } from "../types";

const LOCAL_SESSIONS_PREFIX = "strict_tutor_sessions_v1_";
const LOCAL_USAGE_PREFIX = "strict_tutor_usage_v1_";

/** Removes cached data from the device when the app is locked. */
export function clearLocalData(userId: string): void {
  localStorage.removeItem(LOCAL_SESSIONS_PREFIX + userId);
  localStorage.removeItem(LOCAL_USAGE_PREFIX + userId);
}

function loadLocalSessions(userId: string): StudySession[] {
  try {
    const raw = localStorage.getItem(LOCAL_SESSIONS_PREFIX + userId);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveLocalSessions(userId: string, sessions: StudySession[]) {
  try {
    localStorage.setItem(
      LOCAL_SESSIONS_PREFIX + userId,
      JSON.stringify(sessions)
    );
  } catch {
    // Ignore storage quota errors
  }
}

export async function subscribeToSessions(
  userId: string,
  onUpdate: (sessions: StudySession[], mode: "cloud" | "local") => void,
  onError?: (err: Error) => void
): Promise<() => void> {
  const db = await getDb();

  if (!db) {
    onUpdate(loadLocalSessions(userId), "local");
    const handleStorage = (e: StorageEvent) => {
      if (e.key === LOCAL_SESSIONS_PREFIX + userId) {
        onUpdate(loadLocalSessions(userId), "local");
      }
    };
    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }

  const sessionsRef = collection(db, "users", userId, "sessions");
  const q = query(sessionsRef, orderBy("updatedAt", "desc"));

  const unsubscribe = onSnapshot(
    q,
    (snapshot) => {
      const items: StudySession[] = snapshot.docs.map(
        (d) => d.data() as StudySession
      );
      saveLocalSessions(userId, items);
      onUpdate(items, "cloud");
    },
    (error) => {
      onUpdate(loadLocalSessions(userId), "local");
      if (onError) onError(error);
    }
  );

  return unsubscribe;
}

export async function persistSession(
  userId: string,
  session: StudySession
): Promise<void> {
  const existing = loadLocalSessions(userId).filter(
    (s) => s.id !== session.id
  );
  saveLocalSessions(userId, [session, ...existing]);

  const db = await getDb();
  if (!db) return;

  const ref = doc(db, "users", userId, "sessions", session.id);
  await setDoc(ref, session);
}

export async function removeSession(
  userId: string,
  sessionId: string
): Promise<void> {
  const existing = loadLocalSessions(userId).filter(
    (s) => s.id !== sessionId
  );
  saveLocalSessions(userId, existing);

  const db = await getDb();
  if (!db) return;

  const ref = doc(db, "users", userId, "sessions", sessionId);
  await deleteDoc(ref);
}

// Models and their keys are kept only in the private settings document,
// never in localStorage.
export async function subscribeToModels(
  userId: string,
  onModels: (models: TutorModel[]) => void,
  onError: (err: Error) => void
): Promise<() => void> {
  const db = await getDb();
  if (!db) return () => {};

  return onSnapshot(
    doc(db, "users", userId, "settings", "config"),
    (snap) => {
      const data = snap.data();
      if (Array.isArray(data?.models)) {
        onModels(data.models as TutorModel[]);
      } else if (typeof data?.geminiApiKey === "string") {
        // Saved before the app supported more than one model.
        onModels([
          {
            id: "gemini",
            provider: "gemini",
            model: PROVIDERS.gemini.defaultModel,
            baseUrl: "",
            apiKey: data.geminiApiKey,
            readsImages: true,
          },
        ]);
      } else {
        onModels([]);
      }
    },
    onError
  );
}

export async function persistModels(
  userId: string,
  models: TutorModel[]
): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Couldn't connect to Firebase, so your models weren't saved.");
  await setDoc(doc(db, "users", userId, "settings", "config"), {
    models,
    updatedAt: Date.now(),
  });
}
