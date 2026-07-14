import React from "react";

interface HeaderProps {
  status: "disconnected" | "mounting" | "handshaking" | "ready" | "error";
  isSidebarVisible: boolean;
  setIsSidebarVisible: (visible: boolean) => void;
  hasComparisonResult: boolean;
  onEnterPresenter: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  status,
  isSidebarVisible,
  setIsSidebarVisible,
  hasComparisonResult,
  onEnterPresenter,
}) => {
  return (
    <header className={`app-header ${status === "ready" ? "header-ready" : ""}`}>
      <div className="brand-section">
        <button
          type="button"
          className="menu-toggle-btn"
          onClick={() => setIsSidebarVisible(!isSidebarVisible)}
          title="Toggle Sidebar"
          aria-label="Toggle Sidebar"
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
          >
            <line x1="3" y1="12" x2="21" y2="12"></line>
            <line x1="3" y1="6" x2="21" y2="6"></line>
            <line x1="3" y1="18" x2="21" y2="18"></line>
          </svg>
        </button>

        <div className="logo-badge-capsule">
          <div className="logo-icon-wrap">
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              className="logo-svg"
            >
              <polygon points="12 2 2 7 12 12 22 7 12 2"></polygon>
              <polyline points="2 17 12 22 22 17"></polyline>
              <polyline points="2 12 12 17 22 12"></polyline>
            </svg>
          </div>
          <span className="brand-lbl-text monospace">DIFF LAB</span>
          <span className="brand-version-tag">v2</span>
        </div>
      </div>

      <div className="header-actions">
        <button
          type="button"
          className="presenter-launch-btn"
          onClick={onEnterPresenter}
          disabled={!hasComparisonResult || status !== "ready"}
          title={hasComparisonResult ? "Open full-screen Review Stage" : "Run a comparison first"}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M8 3H3v5M16 3h5v5M8 21H3v-5M16 21h5v-5" />
          </svg>
          <span>Review Stage</span>
        </button>

        <div className="header-status-badge">
          {/* Radar-ping status indicator */}
          <div className={`status-radar-wrap ${status}`}>
            <span className={`status-indicator-dot ${status}`}></span>
            {(status === "ready") && <span className="radar-ring ring-1"></span>}
            {(status === "ready") && <span className="radar-ring ring-2"></span>}
          </div>
          <span className="status-label-text">{status.toUpperCase()}</span>
        </div>
      </div>
    </header>
  );
};
