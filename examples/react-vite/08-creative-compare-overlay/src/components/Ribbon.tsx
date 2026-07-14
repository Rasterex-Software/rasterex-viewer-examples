import React from "react";

interface RibbonProps {
  status: "disconnected" | "mounting" | "handshaking" | "ready" | "error";
  operationInFlight: boolean;
  hasComparisonResult: boolean;
  compareStatus: "idle" | "loading" | "complete" | "error";
  compareStatusText: string;
  onCompare: () => void;
  onAlign: () => void;
  onExport: () => void;
}

export const Ribbon: React.FC<RibbonProps> = ({
  status,
  operationInFlight,
  hasComparisonResult,
  compareStatus,
  compareStatusText,
  onCompare,
  onAlign,
  onExport,
}) => {
  return (
    <section className="ribbon-bar">
      <div className="ribbon-inner">
        <div className="control-group">
          <span className="group-header">ANALYSIS COMMANDS</span>
          <div className="action-button-deck">

            {/* Primary CTA - gradient sweep button */}
            <button
              type="button"
              className="action-btn action-btn-compare ribbon-cta-btn"
              onClick={onCompare}
              disabled={operationInFlight || status !== "ready"}
              title="Execute drawing comparison"
            >
              <span className="ribbon-cta-sweep" />
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path d="M16 16v1a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h1"></path>
                <rect x="8" y="2" width="14" height="14" rx="2" ry="2"></rect>
              </svg>
              <span>Run Pixel Compare</span>
            </button>

            {/* Pill group for secondary ribbon actions */}
            <div className="ribbon-pill-group">
              <button
                type="button"
                className="ribbon-pill-btn"
                onClick={onAlign}
                disabled={operationInFlight || status !== "ready"}
                title="Calibrate offset drawing anchors"
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="13"
                  height="13"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <path d="M5 3v18"></path>
                  <path d="M19 3v18"></path>
                  <path d="M5 12h14"></path>
                  <circle cx="12" cy="12" r="3"></circle>
                </svg>
                <span>Interactive Align</span>
              </button>

              <div className="ribbon-pill-divider" />

              <button
                type="button"
                className="ribbon-pill-btn ribbon-pill-btn-export"
                onClick={onExport}
                disabled={operationInFlight || !hasComparisonResult || status !== "ready"}
                title="Compile and download compared drawing as PDF"
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="13"
                  height="13"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                  <polyline points="7 10 12 15 17 10"></polyline>
                  <line x1="12" y1="15" x2="12" y2="3"></line>
                </svg>
                <span>Export PDF</span>
              </button>
            </div>
          </div>
        </div>

        <div className="ribbon-spacer"></div>

        <div className="control-group">
          <span className="group-header">DIFFERENCE RATIO</span>
          {/* Color-coded status badge pill */}
          <div className={`ribbon-status-pill ${compareStatus}`}>
            {compareStatus === "loading" && <span className="ribbon-status-pulse-dot" />}
            {compareStatus === "complete" && (
              <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round">
                <polyline points="20 6 9 17 4 12" />
              </svg>
            )}
            {compareStatus === "error" && (
              <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round">
                <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            )}
            <span className="ribbon-status-text">{compareStatusText.toUpperCase()}</span>
          </div>
        </div>
      </div>
    </section>
  );
};
