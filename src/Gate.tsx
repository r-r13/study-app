import { useEffect, useState } from "react";
import { BookOpen } from "lucide-react";
import App from "./App";
import {
  loadAccount,
  MIN_PASSWORD_LENGTH,
  redeemInvite,
  resendVerification,
  resetPassword,
  signInWithEmail,
  signInWithGoogle,
  signOutUser,
  signUpWithEmail,
  subscribeToAccount,
  type AccountState,
} from "./lib/auth";
import { clearLegacySecrets } from "./lib/legacy";
import { loadTheme } from "./lib/theme";

function Card({ children }: { children: React.ReactNode }) {
  return (
    <div className="lock-screen">
      <div className="lock-card">
        <div className="lock-brand">
          <BookOpen size={24} className="brand-icon" />
          <h1>Strict Tutor</h1>
        </div>
        {children}
      </div>
    </div>
  );
}

function ErrorText({ children }: { children: string | null }) {
  if (!children) return null;
  return (
    <div className="error-text" role="alert">
      {children}
    </div>
  );
}

function GoogleLogo() {
  return (
    <svg width="16" height="16" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  );
}

function SignIn() {
  const [mode, setMode] = useState<"in" | "up" | "reset">("in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resetSent, setResetSent] = useState(false);

  const switchTo = (next: typeof mode) => {
    setMode(next);
    setError(null);
    setResetSent(false);
  };

  const run = async (action: () => Promise<string | null>) => {
    setBusy(true);
    setError(null);
    const problem = await action();
    setError(problem);
    setBusy(false);
    return !problem;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const address = email.trim();
    if (mode === "reset") {
      setResetSent(await run(() => resetPassword(address)));
    } else if (mode === "in") {
      await run(() => signInWithEmail(address, password));
    } else if (password.length < MIN_PASSWORD_LENGTH) {
      setError(`Use at least ${MIN_PASSWORD_LENGTH} characters for your password.`);
    } else {
      await run(() => signUpWithEmail(address, password));
    }
  };

  const submitLabel =
    mode === "in" ? "Sign In" : mode === "up" ? "Create Account" : "Send Reset Link";

  return (
    <Card>
      <p className="lock-desc">
        {mode === "in" && "Sign in to open your study workspace."}
        {mode === "up" && "Create an account. You'll need an invite code to finish."}
        {mode === "reset" && "Enter your email and we'll send a link to set a new password."}
      </p>
      {mode !== "reset" && (
        <>
          <button
            type="button"
            id="google-btn"
            className="secondary-btn large full-width"
            disabled={busy}
            onClick={() => run(signInWithGoogle)}
          >
            <GoogleLogo />
            <span>Continue with Google</span>
          </button>
          <div className="or-divider">or</div>
        </>
      )}
      <form onSubmit={handleSubmit} className="modal-form">
        <input
          id="email-input"
          type="email"
          placeholder="Email"
          aria-label="Email"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        {mode !== "reset" && (
          <input
            id="password-input"
            type="password"
            placeholder={mode === "up" ? "Choose a password" : "Password"}
            aria-label="Password"
            autoComplete={mode === "up" ? "new-password" : "current-password"}
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        )}
        <ErrorText>{error}</ErrorText>
        {resetSent && (
          <div className="lock-note" role="status">
            If that email has an account, a reset link is on its way.
          </div>
        )}
        <button
          type="submit"
          id="submit-btn"
          className="primary-btn large full-width"
          disabled={busy}
        >
          {busy ? "One moment..." : submitLabel}
        </button>
      </form>
      <div className="lock-links">
        {mode === "in" ? (
          <>
            <button type="button" className="link-btn" onClick={() => switchTo("up")}>
              Create an account
            </button>
            <button type="button" className="link-btn" onClick={() => switchTo("reset")}>
              Forgot password?
            </button>
          </>
        ) : (
          <button type="button" className="link-btn" onClick={() => switchTo("in")}>
            Back to sign in
          </button>
        )}
      </div>
      <a className="demo-link" href="/demo">
        Just looking? Try the demo
      </a>
    </Card>
  );
}

interface StepProps {
  email: string;
  onRefresh: () => Promise<void>;
}

function SignOutLink({ email }: { email: string }) {
  return (
    <div className="lock-links">
      <span className="lock-note">{email}</span>
      <button type="button" className="link-btn" onClick={() => signOutUser()}>
        Sign out
      </button>
    </div>
  );
}

function VerifyEmail({ email, onRefresh }: StepProps) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // They usually come back here from the link in the email.
  useEffect(() => {
    window.addEventListener("focus", onRefresh);
    return () => window.removeEventListener("focus", onRefresh);
  }, [onRefresh]);

  const check = async () => {
    setBusy(true);
    setNote(null);
    setError(null);
    await onRefresh();
    // Only seen if the address still isn't verified.
    setNote("Not verified yet. Open the link in the email first.");
    setBusy(false);
  };

  const resend = async () => {
    setBusy(true);
    setNote(null);
    const problem = await resendVerification();
    setError(problem);
    if (!problem) setNote("Sent. Check your spam folder if you don't see it.");
    setBusy(false);
  };

  return (
    <Card>
      <p className="lock-desc">
        We sent a link to <strong>{email}</strong>. Open it to confirm your
        email, then come back here.
      </p>
      <div className="modal-form">
        <ErrorText>{error}</ErrorText>
        {note && (
          <div className="lock-note" role="status">
            {note}
          </div>
        )}
        <button type="button" className="primary-btn large full-width" disabled={busy} onClick={check}>
          I've confirmed it
        </button>
        <button type="button" className="secondary-btn full-width" disabled={busy} onClick={resend}>
          Send it again
        </button>
      </div>
      <SignOutLink email={email} />
    </Card>
  );
}

function EnterInvite({ email, onRefresh }: StepProps) {
  const [code, setCode] = useState("");
  const [isAdult, setIsAdult] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const problem = await redeemInvite(code.trim());
    setError(problem);
    if (!problem) await onRefresh();
    setBusy(false);
  };

  return (
    <Card>
      <p className="lock-desc">
        Strict Tutor is invite-only for now. Enter your code to finish setting
        up your account.
      </p>
      <form onSubmit={handleSubmit} className="modal-form">
        <input
          id="invite-input"
          type="text"
          placeholder="Invite code"
          aria-label="Invite code"
          autoComplete="off"
          required
          value={code}
          onChange={(e) => setCode(e.target.value)}
        />
        <label className="check-row">
          <input
            type="checkbox"
            checked={isAdult}
            onChange={(e) => setIsAdult(e.target.checked)}
          />
          <span>I'm 18 or older</span>
        </label>
        <p className="lock-note">
          Your sessions, notes and API keys are saved to your account. Other
          users can't see them, but the person who runs this site could. Your
          notes and answers also go to the AI services you add.
        </p>
        <ErrorText>{error}</ErrorText>
        <button
          type="submit"
          className="primary-btn large full-width"
          disabled={busy || !isAdult || !code.trim()}
        >
          {busy ? "Checking..." : "Join"}
        </button>
      </form>
      <SignOutLink email={email} />
    </Card>
  );
}

export default function Gate() {
  const [state, setState] = useState<AccountState>({ status: "loading" });

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", loadTheme());
    clearLegacySecrets();
    let unsub: (() => void) | undefined;
    let cancelled = false;
    subscribeToAccount((next) => {
      if (!cancelled) setState(next);
    }).then((fn) => {
      if (cancelled) fn();
      else unsub = fn;
    });
    return () => {
      cancelled = true;
      unsub?.();
    };
  }, []);

  // Stable, since VerifyEmail listens with it.
  const [refresh] = useState(() => async () => setState(await loadAccount()));

  switch (state.status) {
    case "loading":
      return <div className="lock-screen" />;
    case "signedOut":
      return <SignIn />;
    case "unavailable":
      return (
        <Card>
          <p className="lock-desc">
            Couldn't reach your account. Check your internet and try again.
          </p>
          <button
            type="button"
            className="primary-btn large full-width"
            onClick={() => window.location.reload()}
          >
            Try Again
          </button>
        </Card>
      );
    case "unverified":
      return <VerifyEmail email={state.account.email} onRefresh={refresh} />;
    case "needsInvite":
      return <EnterInvite email={state.account.email} onRefresh={refresh} />;
    case "ready":
      // Remounts for each account, so nothing carries over between them.
      return <App key={state.account.uid} account={state.account} onAccountChange={refresh} />;
  }
}
