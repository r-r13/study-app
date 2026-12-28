import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
} from "firebase/auth";
import { getFirebase } from "./firebase";

// This app has exactly one login. Firebase requires an email, so it uses this
// fixed placeholder; only the password is secret. It must match firestore.rules.
const OWNER_EMAIL = "owner@example.com";

// Data lives under a fixed id, not the Firebase uid, so it survives deleting
// and re-creating the login (the way to reset a forgotten password).
export const OWNER_ID = "owner";

export async function subscribeToSignIn(
  onChange: (signedIn: boolean) => void
): Promise<() => void> {
  const services = await getFirebase();
  if (!services) {
    onChange(false);
    return () => {};
  }
  return onAuthStateChanged(services.auth, (user) =>
    onChange(user?.email === OWNER_EMAIL)
  );
}

function describeSignInError(err: unknown): string {
  const code = (err as { code?: string } | null)?.code ?? "";
  switch (code) {
    case "auth/invalid-credential":
    case "auth/wrong-password":
    case "auth/user-not-found":
      return "Incorrect password. Try again.";
    case "auth/too-many-requests":
      return "Too many attempts. Wait a few minutes and try again.";
    case "auth/operation-not-allowed":
    case "auth/configuration-not-found":
      return "Password sign-in isn't enabled in Firebase yet.";
    case "auth/network-request-failed":
      return "Couldn't connect. Check your internet and try again.";
    default:
      return "Couldn't unlock. Please try again.";
  }
}

/** Resolves to an error message to show, or null once unlocked. */
export async function signInWithPassword(
  password: string
): Promise<string | null> {
  const services = await getFirebase();
  if (!services) return "Couldn't connect to Firebase. Reload and try again.";
  try {
    await signInWithEmailAndPassword(services.auth, OWNER_EMAIL, password);
    return null;
  } catch (err) {
    return describeSignInError(err);
  }
}

export async function signOutUser(): Promise<void> {
  const services = await getFirebase();
  if (services) await signOut(services.auth);
}
