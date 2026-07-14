import React from "react";
import { type ToolAction } from "@rasterex/viewer";

interface ViewportContainerProps {
  containerRef: React.RefObject<HTMLDivElement | null>;
  tabsCount: number;
  hasComparisonResult: boolean;
  operationInFlight: boolean;
  
  // Viewport Tab states
  activeViewportTab: "raw" | "compare";
  
  // Raw blueprints eye toggler
  viewingOverlayB: boolean;

  bgUrl: string;
  overlayUrl: string;
  colorBg: string;
  colorOverlay: string;
  colorEqual: string;
  
  // Viewport indicators
  isBlinking: boolean;
  blinkIntervalHz: number;
  isHandshakeLoading: boolean;
  loadingOverlayVisible: boolean;
  loadingOverlayText: string;
  alignmentStep: number | null;
  onCancelAlignment: () => void;
  activeReviewTool: ToolAction | null;
  isGrayscale: boolean;
  onActivateReviewTool: (tool: ToolAction) => void;
  onClearReviewTool: () => void;
  onFitView: () => void;
  onToggleGrayscale: () => void;
  onExportReview: () => void;
  onPrintReview: () => void;
  isPresenterMode: boolean;
  presenterControlsVisible: boolean;
  markupsVisible: boolean;
  onShowPresenterView: (view: "base" | "revised" | "compare") => void;
  onTogglePresenterFlicker: () => void;
  onToggleMarkups: () => void;
  onExitPresenter: () => void;
}

export const ViewportContainer: React.FC<ViewportContainerProps> = ({
  containerRef,
  tabsCount,
  hasComparisonResult,
  operationInFlight,
  activeViewportTab,
  viewingOverlayB,
  bgUrl,
  overlayUrl,
  colorBg,
  colorOverlay,
  colorEqual,
  isBlinking,
  blinkIntervalHz,
  isHandshakeLoading,
  loadingOverlayVisible,
  loadingOverlayText,
  alignmentStep,
  onCancelAlignment,
  activeReviewTool,
  isGrayscale,
  onActivateReviewTool,
  onClearReviewTool,
  onFitView,
  onToggleGrayscale,
  onExportReview,
  onPrintReview,
  isPresenterMode,
  presenterControlsVisible,
  markupsVisible,
  onShowPresenterView,
  onTogglePresenterFlicker,
  onToggleMarkups,
  onExitPresenter,
}) => {
  const stageView = activeViewportTab === "compare" ? "compare" : viewingOverlayB ? "revised" : "base";
  const baseName = bgUrl.split("/").pop()?.split("?")[0] || "Background A";
  const revisedName = overlayUrl.split("/").pop()?.split("?")[0] || "Overlay B";

  const stageLabel = stageView === "compare" ? "COMPARISON" : stageView === "revised" ? "REVISED B" : "BASE A";
  const stageFileName = stageView === "compare" ? "Combined Differences" : stageView === "revised" ? revisedName : baseName;

  return (
    <main className="viewport-container">
      {/* Viewport Control Bar */}
      <div className="nextgen-control-bar">
        {tabsCount === 0 ? (
          <div className="nextgen-tab-placeholder">
            <span className="placeholder-dot"></span>
            <span className="placeholder-txt">
              NO SHEETS LOADED. RUN PIXEL COMPARE TO COMMENCE ANALYSIS.
            </span>
          </div>
        ) : (
          <div className="viewport-control-inner">
            
            <div className="view-visibility-controls" role="group" aria-label="Visible drawing">
              <button
                type="button"
                className={`visibility-toggle base ${stageView === "base" ? "active" : ""}`}
                onClick={() => onShowPresenterView("base")}
                disabled={operationInFlight}
                aria-pressed={stageView === "base"}
                title="Show Base A"
              >
                <svg viewBox="0 0 24 24">
                  <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
                  {stageView === "base" ? <circle cx="12" cy="12" r="3" /> : <path d="m4 4 16 16" />}
                </svg>
                <span>Base A</span>
              </button>
              <button
                type="button"
                className={`visibility-toggle revised ${stageView === "revised" ? "active" : ""}`}
                onClick={() => onShowPresenterView("revised")}
                disabled={operationInFlight}
                aria-pressed={stageView === "revised"}
                title="Show Revised B"
              >
                <svg viewBox="0 0 24 24">
                  <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
                  {stageView === "revised" ? <circle cx="12" cy="12" r="3" /> : <path d="m4 4 16 16" />}
                </svg>
                <span>Revised B</span>
              </button>
              <button
                type="button"
                className={`visibility-toggle compare ${stageView === "compare" ? "active" : ""}`}
                onClick={() => onShowPresenterView("compare")}
                disabled={operationInFlight || !hasComparisonResult}
                aria-pressed={stageView === "compare"}
                title={hasComparisonResult ? "Show combined differences" : "Run a comparison first"}
              >
                <svg viewBox="0 0 24 24">
                  <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
                  {stageView === "compare" ? <circle cx="12" cy="12" r="3" /> : <path d="m4 4 16 16" />}
                </svg>
                <span>Changes</span>
              </button>
            </div>

            {hasComparisonResult && (
              <div className="review-action-deck" aria-label="Comparison review tools">
                <button
                  type="button"
                  className={`viewport-icon-btn ${activeReviewTool === "SHAPE_CLOUD" ? "active" : ""}`}
                  onClick={() => onActivateReviewTool("SHAPE_CLOUD")}
                  disabled={operationInFlight}
                  title="Cloud a changed area"
                  aria-label="Cloud a changed area"
                >
                  <svg viewBox="0 0 24 24"><path d="M17.5 19H7a5 5 0 0 1-.8-9.9A7 7 0 0 1 19.6 11 4 4 0 0 1 17.5 19Z" /></svg>
                </button>
                <button
                  type="button"
                  className={`viewport-icon-btn ${activeReviewTool === "CALLOUT" ? "active" : ""}`}
                  onClick={() => onActivateReviewTool("CALLOUT")}
                  disabled={operationInFlight}
                  title="Add review callout"
                  aria-label="Add review callout"
                >
                  <svg viewBox="0 0 24 24"><path d="M21 15a4 4 0 0 1-4 4H8l-5 3V7a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4Z" /><path d="M8 9h8M8 13h5" /></svg>
                </button>
                <button type="button" className="viewport-icon-btn" onClick={onClearReviewTool} title="Return to navigation" aria-label="Return to navigation">
                  <svg viewBox="0 0 24 24"><path d="m3 3 7.1 17 2.6-7.3L20 10.1Z" /></svg>
                </button>
                <span className="review-action-divider" />
                <button type="button" className="viewport-icon-btn" onClick={onFitView} title="Fit drawing to window" aria-label="Fit drawing to window">
                  <svg viewBox="0 0 24 24"><path d="M8 3H3v5M16 3h5v5M8 21H3v-5M16 21h5v-5" /></svg>
                </button>
                <button type="button" className={`viewport-icon-btn ${isGrayscale ? "active" : ""}`} onClick={onToggleGrayscale} title="Toggle grayscale presentation" aria-label="Toggle grayscale presentation">
                  <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" /><path d="M12 3a9 9 0 0 0 0 18Z" /></svg>
                </button>
                <button type="button" className="viewport-icon-btn" onClick={onExportReview} disabled={operationInFlight} title="Export active view with markups" aria-label="Export active view with markups">
                  <svg viewBox="0 0 24 24"><path d="M12 3v12M7 10l5 5 5-5M5 21h14" /></svg>
                </button>
                <button type="button" className="viewport-icon-btn" onClick={onPrintReview} disabled={operationInFlight} title="Print client review" aria-label="Print client review">
                  <svg viewBox="0 0 24 24"><path d="M6 9V3h12v6M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2M6 14h12v7H6Z" /></svg>
                </button>
              </div>
            )}

            {/* Minimalist File label display */}
            <div className="active-sheet-info-tag">
              <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="text-secondary" style={{ marginRight: "6px" }}>
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
                <polyline points="14 2 14 8 20 8"></polyline>
              </svg>
              <span className="sheet-label-text monospace">
                {activeViewportTab === "compare"
                  ? "COMPOSITE_DIFFERENCES.pdf"
                  : viewingOverlayB
                  ? overlayUrl.split("/").pop()?.split("?")[0] || "Overlay_B.pdf"
                  : bgUrl.split("/").pop()?.split("?")[0] || "Background_A.pdf"}
              </span>
            </div>

          </div>
        )}
      </div>

      {/* Visual warnings & spinners sit safely inside viewport area */}
      {isBlinking && (
        <div className="blink-overlay-banner">
          <span className="blink-banner-dot"></span>
          <span className="blink-banner-txt monospace">
            A/B FLICKER TEST ACTIVE ({blinkIntervalHz} Hz)
          </span>
        </div>
      )}

      {isHandshakeLoading && (
        <div className="loading-hud-overlay">
          <div className="cyber-spinner-outer">
            <div className="cyber-spinner-inner"></div>
          </div>
          <p className="loading-hud-text monospace">INITIALISING DIFF ENGINE LAB...</p>
        </div>
      )}

      {loadingOverlayVisible && (
        <div className="loading-hud-overlay overlay-opaque">
          <div className="scanner-line"></div>
          <div className="cyber-spinner-outer spin-warning">
            <div className="cyber-spinner-inner"></div>
          </div>
          <p className="loading-hud-text monospace text-warning">
            {loadingOverlayText.toUpperCase()}
          </p>
        </div>
      )}

      {alignmentStep !== null && (
        <div className="alignment-hud-guide">
          <div className="hud-title-bar">
            <div className="hud-pulse-dot"></div>
            <span className="hud-title-txt">ALIGNMENT RADAR ACTIVE</span>
          </div>
          <div className="hud-content-deck">
            <p className="hud-step-desc">
              {alignmentStep === 1
                ? "Click on your FIRST alignment target reference point on Document A (Base)."
                : "Now click on your SECOND alignment target point on Document B (Overlay) that corresponds to the first point."}
            </p>
            <div className="hud-progress-indicator">
              <div className={`progress-bar-step ${alignmentStep >= 1 ? "filled" : ""}`}></div>
              <div className={`progress-bar-step ${alignmentStep >= 2 ? "filled" : ""}`}></div>
            </div>
            <button type="button" className="hud-cancel-btn" onClick={onCancelAlignment}>
              ABORT ALIGNMENT
            </button>
          </div>
        </div>
      )}

      {/* =====================================================
          FULL-SCREEN PRESENTER MODE OVERLAY
          ===================================================== */}
      {isPresenterMode && (
        <>
          {/* Cinematic vignette frame */}
          <div className="presenter-vignette" />

          {/* Top-left stage identity chip */}
          <div className={`stage-identity ${stageView}`}>
            <div className="stage-identity-icon">
              {stageView === "compare" ? (
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                  <path d="M16 16v1a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h1" />
                  <rect x="8" y="2" width="14" height="14" rx="2" />
                </svg>
              ) : stageView === "revised" ? (
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                  <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                  <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4Z" />
                </svg>
              ) : (
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                  <polyline points="14 2 14 8 20 8" />
                </svg>
              )}
            </div>
            <div className="stage-identity-content">
              <span className="stage-mode-kicker">{stageLabel}</span>
              <strong className="stage-file-name">{stageFileName}</strong>
            </div>
          </div>

          {/* Top-right color legend (only on compare view) */}
          {stageView === "compare" && (
            <div className="stage-legend" aria-label="Comparison color legend">
              <span>
                <i className="legend-swatch" style={{ backgroundColor: colorBg }} />
                Base only
              </span>
              <span>
                <i className="legend-swatch" style={{ backgroundColor: colorOverlay }} />
                Revised only
              </span>
              <span>
                <i className="legend-swatch" style={{ backgroundColor: colorEqual }} />
                Unchanged
              </span>
            </div>
          )}

          {/* Keyboard shortcut hint strip (top-center, fades after idle) */}
          <div className={`presenter-keyboard-hints ${presenterControlsVisible ? "visible" : "hidden"}`}>
            {[
              { key: "1", label: "Base" },
              { key: "2", label: "Revised" },
              { key: "3", label: "Changes" },
              { key: "F", label: "Flicker" },
              { key: "G", label: "Gray" },
              { key: "M", label: "Markups" },
            ].map(({ key, label }) => (
              <span key={key} className="kbd-hint">
                <kbd>{key}</kbd>
                <span>{label}</span>
              </span>
            ))}
          </div>

          {/* Bottom floating dock — cinematic glassmorphism */}
          <div className={`presenter-dock-wrap ${presenterControlsVisible ? "visible" : "hidden"}`}>
            <div className="presenter-dock" role="toolbar" aria-label="Review Stage controls">

              {/* View Switch Group */}
              <div className="presenter-view-switch presenter-visibility-switch" role="group" aria-label="Visible drawing">
                <button type="button" className={stageView === "base" ? "active base" : ""} onClick={() => onShowPresenterView("base")}>
                  <svg viewBox="0 0 24 24"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />{stageView === "base" ? <circle cx="12" cy="12" r="3" /> : <path d="m4 4 16 16" />}</svg>
                  <span>Base</span>
                </button>
                <button type="button" className={stageView === "revised" ? "active revised" : ""} onClick={() => onShowPresenterView("revised")}>
                  <svg viewBox="0 0 24 24"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />{stageView === "revised" ? <circle cx="12" cy="12" r="3" /> : <path d="m4 4 16 16" />}</svg>
                  <span>Revised</span>
                </button>
                <button type="button" className={stageView === "compare" ? "active compare" : ""} onClick={() => onShowPresenterView("compare")}>
                  <svg viewBox="0 0 24 24"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />{stageView === "compare" ? <circle cx="12" cy="12" r="3" /> : <path d="m4 4 16 16" />}</svg>
                  <span>Changes</span>
                </button>
              </div>

              <span className="presenter-divider" />

              {/* Hold-to-peek button */}
              <button
                type="button"
                className="presenter-tool-btn peek-btn"
                onPointerDown={() => onShowPresenterView("revised")}
                onPointerUp={() => onShowPresenterView("compare")}
                onPointerCancel={() => onShowPresenterView("compare")}
                onPointerLeave={() => onShowPresenterView("compare")}
                title="Press and hold to peek at Revised B"
              >
                <svg viewBox="0 0 24 24"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" /></svg>
                <span>Hold to peek</span>
              </button>

              {/* Flicker toggle */}
              <button type="button" className={`presenter-tool-btn ${isBlinking ? "active amber" : ""}`} onClick={onTogglePresenterFlicker} title="Toggle A/B flicker">
                <svg viewBox="0 0 24 24"><path d="m7 7-4 4 4 4M3 11h9M17 17l4-4-4-4M21 13h-9" /></svg>
                <span>Flicker</span>
                {isBlinking && <span className="presenter-active-dot" />}
              </button>

              <span className="presenter-divider" />

              {/* Icon actions */}
              <button type="button" className="presenter-icon-btn" onClick={onFitView} title="Fit drawing to stage" aria-label="Fit drawing to stage">
                <svg viewBox="0 0 24 24"><path d="M8 3H3v5M16 3h5v5M8 21H3v-5M16 21h5v-5" /></svg>
              </button>
              <button type="button" className={`presenter-icon-btn ${isGrayscale ? "active" : ""}`} onClick={onToggleGrayscale} title="Toggle grayscale" aria-label="Toggle grayscale">
                <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" /><path d="M12 3a9 9 0 0 0 0 18Z" /></svg>
              </button>
              <button type="button" className={`presenter-icon-btn ${markupsVisible ? "active" : ""}`} onClick={onToggleMarkups} title="Toggle review markups" aria-label="Toggle review markups">
                <svg viewBox="0 0 24 24"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z" /></svg>
              </button>
              <button type="button" className="presenter-icon-btn" onClick={onPrintReview} title="Print review" aria-label="Print review">
                <svg viewBox="0 0 24 24"><path d="M6 9V3h12v6M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2M6 14h12v7H6Z" /></svg>
              </button>
              <button type="button" className="presenter-icon-btn" onClick={onExportReview} title="Export review" aria-label="Export review">
                <svg viewBox="0 0 24 24"><path d="M12 3v12M7 10l5 5 5-5M5 21h14" /></svg>
              </button>

              <span className="presenter-divider" />

              {/* Exit */}
              <button type="button" className="presenter-icon-btn exit" onClick={onExitPresenter} title="Exit Review Stage" aria-label="Exit Review Stage">
                <svg viewBox="0 0 24 24"><path d="M9 3H4v5M15 3h5v5M9 21H4v-5M15 21h5v-5" /><path d="m9 9 6 6M15 9l-6 6" /></svg>
              </button>
            </div>
          </div>
        </>
      )}

      {/* Primary Viewport Iframe Container */}
      <div ref={containerRef} className={`rx-viewer-container ${isGrayscale ? "grayscale-view" : ""}`}></div>
    </main>
  );
};
