import {
  BookOpen,
  CheckCircle2,
  Cloud,
  HardDrive,
  LogOut,
  Moon,
  Plus,
  Sparkles,
  Sun,
  Trash2,
  UserRound,
  X,
} from "lucide-react";
import type { DailyUsage, StudySession } from "../types";

interface SidebarProps {
  sessions: StudySession[];
  activeSessionId: string | null;
  syncMode: "cloud" | "local";
  modelCount: number;
  usage: DailyUsage;
  theme: "light" | "dark";
  isOpen: boolean;
  onClose: () => void;
  onSelectSession: (id: string) => void;
  onNewSession: () => void;
  onDeleteSession: (id: string) => void;
  onSignOut: () => void;
  onOpenAccount: () => void;
  onOpenModels: () => void;
  onToggleTheme: () => void;
}

function formatRelativeDate(ts: number): string {
  const diffMs = Date.now() - ts;
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(ts).toLocaleDateString();
}

export function Sidebar({
  sessions,
  activeSessionId,
  syncMode,
  modelCount,
  usage,
  theme,
  isOpen,
  onClose,
  onSelectSession,
  onNewSession,
  onDeleteSession,
  onSignOut,
  onOpenAccount,
  onOpenModels,
  onToggleTheme,
}: SidebarProps) {
  return (
    <>
      {isOpen && <div className="drawer-backdrop" onClick={onClose} />}
      <aside className={`sidebar ${isOpen ? "open" : ""}`}>
        <div className="sidebar-header">
          <div className="brand">
            <BookOpen size={20} className="brand-icon" />
            <div>
              <div className="brand-title">Strict Tutor</div>
              <div className="brand-sub">Adaptive Mastery</div>
            </div>
          </div>
          <button
            type="button"
            className="icon-btn mobile-only"
            onClick={onClose}
            aria-label="Close sidebar"
          >
            <X size={18} />
          </button>
        </div>

        <button
          type="button"
          id="new-session-btn"
          className="primary-btn full-width"
          onClick={() => {
            onNewSession();
            onClose();
          }}
        >
          <Plus size={16} />
          <span>New Study Session</span>
        </button>

        <div className="sidebar-section-label">
          <span>Study History</span>
          <span className="count-pill">{sessions.length}</span>
        </div>

        <div className="session-list">
          {sessions.length === 0 ? (
            <div className="empty-history">
              No saved sessions yet. Start a topic to begin building your study
              history.
            </div>
          ) : (
            sessions.map((session) => {
              const isActive = session.id === activeSessionId;
              return (
                <div
                  key={session.id}
                  className={`session-item ${isActive ? "active" : ""}`}
                  onClick={() => {
                    onSelectSession(session.id);
                    onClose();
                  }}
                >
                  <div className="session-item-main">
                    <div className="session-item-title">
                      {session.masteryAchieved && (
                        <CheckCircle2
                          size={14}
                          className="mastery-check"
                          aria-label="Mastered"
                        />
                      )}
                      <span>{session.topic}</span>
                    </div>
                    <div className="session-item-meta">
                      <span>{session.level || "General"}</span>
                      <span>·</span>
                      <span>{formatRelativeDate(session.updatedAt)}</span>
                    </div>
                    {session.weakSpots.length > 0 && (
                      <div className="session-weak-pill">
                        {session.weakSpots.length} weak{" "}
                        {session.weakSpots.length === 1 ? "spot" : "spots"}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    className="delete-session-btn"
                    title="Delete session"
                    aria-label={`Delete ${session.topic}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteSession(session.id);
                    }}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              );
            })
          )}
        </div>

        <div className="sidebar-footer">
          <div
            className="usage-card"
            title="Requests sent to your AI models today. Browsing history uses none."
          >
            <div className="usage-top">
              <span className="usage-title">AI Requests Today</span>
              <span className="usage-count">{usage.requests}</span>
            </div>
            <div className="usage-sub">
              <span>{usage.totalTokens.toLocaleString()} tokens</span>
            </div>
          </div>

          <button
            type="button"
            id="models-btn"
            className="footer-btn"
            onClick={onOpenModels}
          >
            <Sparkles size={15} />
            <span>{modelCount > 0 ? `AI Models (${modelCount})` : "Add an AI Model"}</span>
          </button>

          <button
            type="button"
            id="account-btn"
            className="footer-btn"
            onClick={onOpenAccount}
          >
            <UserRound size={15} />
            <span>Account</span>
          </button>

          <button
            type="button"
            id="sign-out-btn"
            className="footer-btn"
            onClick={onSignOut}
          >
            <LogOut size={15} />
            <span>Sign Out</span>
          </button>

          <div className="footer-row">
            <div
              className="sync-status"
              title={
                syncMode === "cloud"
                  ? "Live-synced via Firestore across devices"
                  : "Saved locally in this browser"
              }
            >
              {syncMode === "cloud" ? (
                <>
                  <Cloud size={14} className="sync-cloud-icon" />
                  <span>Cloud Live Sync</span>
                </>
              ) : (
                <>
                  <HardDrive size={14} />
                  <span>Local Storage</span>
                </>
              )}
            </div>

            <button
              type="button"
              id="theme-toggle-btn"
              className="icon-btn"
              onClick={onToggleTheme}
              aria-label={`Switch to ${theme === "light" ? "dark" : "light"} mode`}
              title={`Switch to ${theme === "light" ? "dark" : "light"} mode`}
            >
              {theme === "light" ? <Moon size={16} /> : <Sun size={16} />}
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}
