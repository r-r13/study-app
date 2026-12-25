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
import { decryptSecret, encryptSecret, sha256Hex } from "./crypto";
import type { StudySession } from "../types";

const LOCAL_SESSIONS_PREFIX = "strict_tutor_sessions_v1_";
const LOCAL_KEY_PREFIX = "strict_tutor_gemini_key_v1_";

export async function hashPassphrase(passphrase: string): Promise<string> {
  return sha256Hex(passphrase.trim() || "strict-tutor-default-workspace");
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

export async function subscribeToEncryptedApiKey(
  workspaceId: string,
  pin: string,
  onKey: (apiKey: string) => void
): Promise<() => void> {
  const local = localStorage.getItem(LOCAL_KEY_PREFIX + workspaceId) || "";
  if (local) onKey(local);

  const db = await getDb();
  if (!db) return () => {};

  const configRef = doc(db, "workspaces", workspaceId, "settings", "config");
  return onSnapshot(
    configRef,
    async (snap) => {
      if (!snap.exists()) return;
      const data = snap.data() as {
        encryptedKey?: string;
        iv?: string;
      };
      if (!data?.encryptedKey || !data?.iv) return;
      try {
        const plain = await decryptSecret(pin, data.encryptedKey, data.iv);
        if (plain) {
          localStorage.setItem(LOCAL_KEY_PREFIX + workspaceId, plain);
          onKey(plain);
        }
      } catch {
        // Ignore decryption failures
      }
    },
    () => {
      // Ignore permission/offline errors and rely on localStorage
    }
  );
}

export async function persistEncryptedApiKey(
  workspaceId: string,
  pin: string,
  apiKey: string
): Promise<void> {
  const trimmed = apiKey.trim();
  localStorage.setItem(LOCAL_KEY_PREFIX + workspaceId, trimmed);

  const db = await getDb();
  if (!db || !trimmed) return;

  const { encryptedKey, iv } = await encryptSecret(pin, trimmed);
  const configRef = doc(db, "workspaces", workspaceId, "settings", "config");
  await setDoc(configRef, {
    encryptedKey,
    iv,
    updatedAt: Date.now(),
  });
}
