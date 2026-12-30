import {
  createUserWithEmailAndPassword,
  deleteUser,
  EmailAuthProvider,
  GoogleAuthProvider,
  onAuthStateChanged,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updatePassword,
  type User,
} from "firebase/auth";
import { doc, getDoc, setDoc } from "firebase/firestore";
import { getFirebase, type FirebaseServices } from "./firebase";
import { deleteAllUserData } from "./storage";

export const MIN_PASSWORD_LENGTH = 8;

export interface Account {
  uid: string;
  email: string;
  /** False for accounts that only use Google. */
  hasPassword: boolean;
}

export type AccountState =
  | { status: "loading" | "signedOut" | "unavailable" }
  | { status: "unverified" | "needsInvite" | "ready"; account: Account };

async function readState(
  { db }: FirebaseServices,
  user: User | null
): Promise<AccountState> {
  if (!user) return { status: "signedOut" };
  const account: Account = {
    uid: user.uid,
    email: user.email ?? "",
    hasPassword: user.providerData.some((p) => p.providerId === "password"),
  };
  if (!user.emailVerified) return { status: "unverified", account };
  try {
    // The database checks the token, which can predate the verification.
    const { claims } = await user.getIdTokenResult();
    if (!claims.email_verified) await user.getIdToken(true);
    const profile = await getDoc(doc(db, "users", user.uid));
    return { status: profile.exists() ? "ready" : "needsInvite", account };
  } catch {
    return { status: "unavailable" };
  }
}

export async function loadAccount(): Promise<AccountState> {
  const services = await getFirebase();
  if (!services) return { status: "unavailable" };
  const user = services.auth.currentUser;
  // Picks up an email address that was verified in another tab.
  if (user && !user.emailVerified) await user.reload().catch(() => {});
  return readState(services, user);
}

export async function subscribeToAccount(
  onChange: (state: AccountState) => void
): Promise<() => void> {
  const services = await getFirebase();
  if (!services) {
    onChange({ status: "unavailable" });
    return () => {};
  }
  return onAuthStateChanged(services.auth, async (user) => {
    const state = await readState(services, user);
    // Ignore the answer if someone else signed in while it was loading.
    if (services.auth.currentUser?.uid === user?.uid) onChange(state);
  });
}

function describeError(err: unknown): string | null {
  const code = (err as { code?: string } | null)?.code ?? "";
  switch (code) {
    case "auth/popup-closed-by-user":
    case "auth/cancelled-popup-request":
      return null;
    case "auth/popup-blocked":
      return "Your browser blocked the Google window. Allow pop-ups for this site and try again.";
    case "auth/invalid-credential":
    case "auth/wrong-password":
    case "auth/user-not-found":
      return "Incorrect email or password.";
    case "auth/user-mismatch":
      return "That's a different Google account. Choose the one you signed in with.";
    case "auth/user-disabled":
      return "This account has been turned off.";
    case "auth/email-already-in-use":
      return "That email already has an account. Sign in instead.";
    case "auth/account-exists-with-different-credential":
      return "That email already has an account. Sign in with your password.";
    case "auth/invalid-email":
      return "Enter a valid email address.";
    case "auth/weak-password":
    case "auth/password-does-not-meet-requirements":
      return "Choose a longer, harder-to-guess password.";
    case "auth/too-many-requests":
      return "Too many attempts. Wait a few minutes and try again.";
    case "auth/admin-restricted-operation":
      return "New sign-ups are turned off right now.";
    case "auth/operation-not-allowed":
    case "auth/configuration-not-found":
      return "This way of signing in isn't turned on yet.";
    case "auth/network-request-failed":
      return "Couldn't connect. Check your internet and try again.";
    default:
      return "Something went wrong. Please try again.";
  }
}

/** Runs an action and resolves to an error to show, or null if there's none. */
async function attempt(
  action: (services: FirebaseServices) => Promise<unknown>
): Promise<string | null> {
  const services = await getFirebase();
  if (!services) return "Couldn't connect to Firebase. Reload and try again.";
  try {
    await action(services);
    return null;
  } catch (err) {
    return describeError(err);
  }
}

export const signInWithEmail = (email: string, password: string) =>
  attempt(({ auth }) => signInWithEmailAndPassword(auth, email, password));

export const signInWithGoogle = () =>
  attempt(({ auth }) => signInWithPopup(auth, new GoogleAuthProvider()));

export const signUpWithEmail = (email: string, password: string) =>
  attempt(async ({ auth }) => {
    const { user } = await createUserWithEmailAndPassword(auth, email, password);
    // If this email fails to send, the next screen can send another.
    await sendEmailVerification(user).catch(() => {});
  });

export const resendVerification = () =>
  attempt(async ({ auth }) => {
    if (auth.currentUser) await sendEmailVerification(auth.currentUser);
  });

export const resetPassword = (email: string) =>
  attempt(({ auth }) =>
    sendPasswordResetEmail(auth, email).catch((err) => {
      // Don't reveal which emails have accounts.
      if (err?.code !== "auth/user-not-found") throw err;
    })
  );

/** Joining creates the profile that lets this account save data. */
export async function redeemInvite(code: string): Promise<string | null> {
  const services = await getFirebase();
  const user = services?.auth.currentUser;
  if (!services || !user) return "You're signed out. Reload and sign in again.";
  // Must match firestore.rules.
  if (!/^[A-Za-z0-9-]{8,64}$/.test(code)) return "That invite code isn't valid.";
  try {
    await setDoc(doc(services.db, "users", user.uid), {
      invite: code,
      createdAt: Date.now(),
    });
    return null;
  } catch (err) {
    return (err as { code?: string }).code === "permission-denied"
      ? "That invite code isn't valid."
      : "Couldn't check the code. Please try again.";
  }
}

export async function signOutUser(): Promise<void> {
  const services = await getFirebase();
  if (services) await signOut(services.auth);
}

/**
 * Adds a password to an account made with Google, so either one opens it.
 * Google confirms who they are first, in case the device was left signed in.
 */
export const addPassword = (password: string) =>
  attempt(async ({ auth }) => {
    const user = auth.currentUser;
    if (!user) throw new Error("Signed out");
    await reauthenticateWithPopup(user, new GoogleAuthProvider());
    await updatePassword(user, password);
  });

/** Deletes the account and all of its data. Asks who they are first. */
export const deleteAccount = (password: string) =>
  attempt(async ({ auth }) => {
    const user = auth.currentUser;
    if (!user) throw new Error("Signed out");
    if (user.providerData.some((p) => p.providerId === "password")) {
      await reauthenticateWithCredential(
        user,
        EmailAuthProvider.credential(user.email ?? "", password)
      );
    } else {
      await reauthenticateWithPopup(user, new GoogleAuthProvider());
    }
    await deleteAllUserData(user.uid);
    await deleteUser(user);
  });
