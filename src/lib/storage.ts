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
import type { StudySession } from "../types";

const LOCAL_SESSIONS_PREFIX = "strict_tutor_sessions_v1_";

export async function hashPassphrase(passphrase: string): Promise<string> {
  const normalized = passphrase.trim() || "strict-tutor-default-workspace";
  const encoder = new TextEncoder();
  const data = encoder.encode(normalized);
  const hashBuffer = await crypto.subtle.digest("SHA-256", data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
}

function loadLocalSessions(workspaceId: string): StudySession[] {
  try {
    const raw = localStorage.getItem(LOCAL_SESSIONS_PREFIX + workspaceId);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveLocalSessions(workspaceId: string, sessions: StudySession[]) {
  try {
    localStorage.setItem(
      LOCAL_SESSIONS_PREFIX + workspaceId,
      JSON.stringify(sessions)
    );
  } catch {
    // Ignore storage quota errors
  }
}

export async function subscribeToSessions(
  workspaceId: string,
  onUpdate: (sessions: StudySession[], mode: "cloud" | "local") => void,
  onError?: (err: Error) => void
): Promise<() => void> {
  const db = await getDb();

  if (!db) {
    onUpdate(loadLocalSessions(workspaceId), "local");
    const handleStorage = (e: StorageEvent) => {
      if (e.key === LOCAL_SESSIONS_PREFIX + workspaceId) {
        onUpdate(loadLocalSessions(workspaceId), "local");
      }
    };
    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }

  const sessionsRef = collection(db, "workspaces", workspaceId, "sessions");
  const q = query(sessionsRef, orderBy("updatedAt", "desc"));

  const unsubscribe = onSnapshot(
    q,
    (snapshot) => {
      const items: StudySession[] = snapshot.docs.map(
        (d) => d.data() as StudySession
      );
      saveLocalSessions(workspaceId, items);
      onUpdate(items, "cloud");
    },
    (error) => {
      onUpdate(loadLocalSessions(workspaceId), "local");
      if (onError) onError(error);
    }
  );

  return unsubscribe;
}

export async function persistSession(
  workspaceId: string,
  session: StudySession
): Promise<void> {
  const existing = loadLocalSessions(workspaceId).filter(
    (s) => s.id !== session.id
  );
  saveLocalSessions(workspaceId, [session, ...existing]);

  const db = await getDb();
  if (!db) return;

  const ref = doc(db, "workspaces", workspaceId, "sessions", session.id);
  await setDoc(ref, session);
}

export async function removeSession(
  workspaceId: string,
  sessionId: string
): Promise<void> {
  const existing = loadLocalSessions(workspaceId).filter(
    (s) => s.id !== sessionId
  );
  saveLocalSessions(workspaceId, existing);

  const db = await getDb();
  if (!db) return;

  const ref = doc(db, "workspaces", workspaceId, "sessions", sessionId);
  await deleteDoc(ref);
}
