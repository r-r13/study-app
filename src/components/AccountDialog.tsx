import { useState } from "react";
import { UserRound } from "lucide-react";
import {
  addPassword,
  deleteAccount,
  MIN_PASSWORD_LENGTH,
  type Account,
} from "../lib/auth";

interface AccountDialogProps {
  account: Account;
  onAccountChange: () => Promise<void>;
  onClose: () => void;
}

type View = "main" | "password" | "delete";

export function AccountDialog({
  account,
  onAccountChange,
  onClose,
}: AccountDialogProps) {
  const [view, setView] = useState<View>("main");
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const show = (next: View) => {
    setView(next);
    setPassword("");
    setRepeat("");
    setError(null);
    setNote(null);
  };

  const handleAddPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < MIN_PASSWORD_LENGTH) {
      return setError(`Use at least ${MIN_PASSWORD_LENGTH} characters.`);
    }
    if (password !== repeat) return setError("The passwords don't match.");
    setBusy(true);
    setError(null);
    const problem = await addPassword(password);
    if (problem) {
      setError(problem);
    } else {
      await onAccountChange();
      show("main");
      setNote("Password set. You can now sign in with Google or your password.");
    }
    setBusy(false);
  };

  const handleDelete = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    // On success the app returns to the sign-in screen by itself.
    setError(await deleteAccount(password));
    setBusy(false);
  };

  const errorText = error && (
    <div className="error-text" role="alert">
      {error}
    </div>
  );
  const cancelButton = (
    <button
      type="button"
      className="secondary-btn"
      disabled={busy}
      onClick={() => show("main")}
    >
      Cancel
    </button>
  );

  return (
    <div className="modal-backdrop" onClick={busy ? undefined : onClose}>
      <div
        className="modal-card"
        role="dialog"
        aria-label="Account"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <UserRound size={18} />
          <h3>Account</h3>
        </div>
        <p className="modal-desc">
          Signed in as <strong>{account.email}</strong>
        </p>

        {view === "password" && (
          <form onSubmit={handleAddPassword} className="modal-form">
            <p className="modal-desc">
              You'll be able to sign in with this email and password, or keep
              using Google. Google will ask you to confirm first.
            </p>
            {/* Lets password managers save the right email. */}
            <input type="hidden" name="email" autoComplete="username" value={account.email} />
            <input
              type="password"
              placeholder="New password"
              aria-label="New password"
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <input
              type="password"
              placeholder="Repeat password"
              aria-label="Repeat password"
              autoComplete="new-password"
              value={repeat}
              onChange={(e) => setRepeat(e.target.value)}
            />
            {errorText}
            <div className="modal-actions">
              {cancelButton}
              <button
                type="submit"
                className="primary-btn"
                disabled={busy || !password || !repeat}
              >
                {busy ? "Saving..." : "Set Password"}
              </button>
            </div>
          </form>
        )}

        {view === "delete" && (
          <form onSubmit={handleDelete} className="modal-form">
            <p className="modal-desc">
              This permanently deletes your account, study sessions, notes and
              saved API keys. It can't be undone.{" "}
              {account.hasPassword
                ? "Enter your password to confirm."
                : "You'll confirm with Google first."}
            </p>
            {account.hasPassword && (
              <input
                type="password"
                placeholder="Password"
                aria-label="Password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            )}
            {errorText}
            <div className="modal-actions">
              {cancelButton}
              <button
                type="submit"
                className="primary-btn danger"
                disabled={busy || (account.hasPassword && !password)}
              >
                {busy ? "Deleting..." : "Delete everything"}
              </button>
            </div>
          </form>
        )}

        {view === "main" && (
          <>
            {note && (
              <p className="modal-desc" role="status">
                {note}
              </p>
            )}
            <div className="account-options">
              {!account.hasPassword && (
                <button
                  type="button"
                  className="secondary-btn full-width"
                  onClick={() => show("password")}
                >
                  Set a Password
                </button>
              )}
              <button
                type="button"
                className="secondary-btn full-width"
                onClick={() => show("delete")}
              >
                Delete Account
              </button>
            </div>
            <div className="modal-actions">
              <button type="button" className="primary-btn" onClick={onClose}>
                Done
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
