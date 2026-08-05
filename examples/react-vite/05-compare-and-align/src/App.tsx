import { useState, useEffect, useRef } from "react";
import { createViewer } from "@rasterex/viewer";
import "./App.css";

const PRESET_BG_URL = "https://res.cloudinary.com/dvgeew3bj/image/upload/v1779169700/Main_version_1.pdf_1_ifrgjq.pdf";
const PRESET_OVERLAY_URL = "https://res.cloudinary.com/dvgeew3bj/image/upload/v1779169700/Main_version_1.pdf_1_ifrgjq.pdf";
const COMPARE_EQUAL_COLOR = "rgb(128,128,128)";

interface CompareMetadata {
  mode: string;
  dpi: number;
  backgroundUrl: string;
  overlayUrl: string;
}

function App() {
  const containerRef = useRef<HTMLDivElement>(null);
  const viewerRef = useRef<any>(null);

  // General States
  const [status, setStatus] = useState<"disconnected" | "mounting" | "handshaking" | "ready" | "error">("disconnected");
  const [logText, setLogText] = useState("Waiting for connection...");
  const [isLogError, setIsLogError] = useState(false);
  const [isSidebarVisible, setIsSidebarVisible] = useState(true);
  const [isHandshakeLoading, setIsHandshakeLoading] = useState(true);

  // Compare & Align States
  const [bgUrl, setBgUrl] = useState("https://res.cloudinary.com/dvgeew3bj/image/upload/v1779169700/Main_version_1.pdf_1_ifrgjq.pdf");
  const [overlayUrl, setOverlayUrl] = useState("https://res.cloudinary.com/dvgeew3bj/image/upload/v1779169700/Main_version_1.pdf_1_ifrgjq.pdf");
  const [colorBg, setColorBg] = useState("#ff0000");
  const [colorOverlay, setColorOverlay] = useState("#0000ff");
  const [dpi, setDpi] = useState("96");

  const [compareStatus, setCompareStatus] = useState<"idle" | "loading" | "complete" | "error">("idle");
  const [compareStatusText, setCompareStatusText] = useState("Idle");
  
  const [operationInFlight, setOperationInFlight] = useState(true); // Locked until handshake complete
  const [hasComparisonResult, setHasComparisonResult] = useState(false);
  const [compareMetadata, setCompareMetadata] = useState<CompareMetadata | null>(null);
  const [metadataHighlight, setMetadataHighlight] = useState(false);

  // Loading Overlay States
  const [compareLoadingOverlayVisible, setCompareLoadingOverlayVisible] = useState(false);
  const [compareLoadingOverlayText, setCompareLoadingOverlayText] = useState("Performing overlay comparison analysis...");

  // Logger helper
  const logMessage = (message: string, isError = false) => {
    const timestamp = new Date().toLocaleTimeString();
    setLogText(`[${timestamp}] ${message}`);
    setIsLogError(isError);
  };

  const updateCompareStatus = (text: string, type: "idle" | "loading" | "complete" | "error") => {
    setCompareStatusText(text);
    setCompareStatus(type);
  };

  useEffect(() => {
    // 1. Track window resize for CSS variable --window-width
    const updateWindowWidth = () => {
      document.documentElement.style.setProperty("--window-width", window.innerWidth.toString());
    };
    window.addEventListener("resize", updateWindowWidth);
    updateWindowWidth();

    // 2. Initialize the SDK viewer
    let viewerInstance: any = null;

    const initialize = async () => {
      if (!containerRef.current) return;

      setStatus("mounting");
      logMessage("Mounting iframe in container...");

      try {
        viewerInstance = createViewer({
          container: containerRef.current,
          viewerUrl: "https://sandbox.rasterex.com",
          debug: true,
          iframeAttributes: {
            scrolling: "no",
          },
        });
        viewerRef.current = viewerInstance;

        // Diagnostics
        viewerInstance.diagnostics.on("iframe.mount.resolved", () => {
          setStatus("handshaking");
          logMessage("Iframe mounted. Initiating ready handshake...");
        });

        viewerInstance.diagnostics.on("handshake.complete", (event: any) => {
          setStatus("ready");
          logMessage(`Viewer connection ready! Canvas v${event.canvasVersion}`);
          setIsHandshakeLoading(false);
          setOperationInFlight(false);
        });

        viewerInstance.diagnostics.on("transport.error", (event: any) => {
          const errorMsg = event.error instanceof Error ? event.error.message : String(event.error);
          logMessage(`Transport Error: ${errorMsg}`, true);
        });

        // Mount & Handshake
        await viewerInstance.mount();
        await viewerInstance.ready();

        // Subscribe to Canvas global comparison events
        viewerInstance.canvas.on("comparisonComplete", (message: any) => {
          console.log("COMPARISON COMPLETE RAW", message);
          console.log("COMPARISON RESULT", message.payload);
        });

        viewerInstance.canvas.on("comparisonError", (message: any) => {
          console.error("COMPARISON ERROR RAW", message);
        });

        // Domain-level comparison events
        viewerInstance.compare.on("progressStart", (event: any) => {
          const msg = event?.message || "Analyzing documents...";
          logMessage(`Comparison Progress: ${msg}`);
          setCompareLoadingOverlayText(msg);
          setCompareLoadingOverlayVisible(true);
          updateCompareStatus("Analyzing...", "loading");

          if (window.innerWidth < 900) {
            setIsSidebarVisible(false);
          }
        });

        viewerInstance.compare.on("progressEnd", () => {
          logMessage("Comparison calculations complete, rendering results...");
          setCompareLoadingOverlayVisible(false);
        });

        viewerInstance.compare.on("comparisonComplete", (result: any) => {
          console.log("COMPARISON COMPLETE EVENT", result);

          if (!result) {
            // Stage 1 of interactive align: ready for point selection
            setCompareLoadingOverlayVisible(false);
            logMessage("Ready for point selection. Click two alignment points in the viewport.");
            updateCompareStatus("Pick Points", "loading");
            return;
          }

          // Stage 2 of interactive align, or normal compare complete
          setHasComparisonResult(true);
          setOperationInFlight(false);
          setCompareLoadingOverlayVisible(false);
          logMessage("Comparison / Alignment completed successfully.");
          updateCompareStatus(result.mode === "align" ? "Aligned" : "Compared", "complete");

          if (window.innerWidth < 900) {
            setIsSidebarVisible(false);
          }

          // Populate metadata
          const backgroundSource = result.backgroundUrl ?? result.activeFileUrl ?? "";
          const overlaySource = result.overlayUrl ?? result.otherFileUrl ?? "";
          const bgName = backgroundSource.split("/").pop() || "Background (A)";
          const overlayName = overlaySource.split("/").pop() || "Overlay (B)";

          setCompareMetadata({
            mode: result.mode || "compare",
            dpi: result.dpi || 96,
            backgroundUrl: bgName,
            overlayUrl: overlayName,
          });

          // Highlight card animation trigger
          setMetadataHighlight(true);
        });

        viewerInstance.compare.on("comparisonError", (event: any) => {
          console.error("COMPARISON ERROR EVENT", event);
          setOperationInFlight(false);
          setCompareLoadingOverlayVisible(false);
          logMessage(`Comparison Error: ${event.message}`, true);
          updateCompareStatus("Error", "error");
        });

        viewerInstance.compare.on("compareSaveComplete", (outputName: string) => {
          logMessage(`Comparison file saved successfully: ${outputName || "comparison_output.pdf"}`);
          updateCompareStatus("Saved", "complete");
        });

      } catch (error: any) {
        setStatus("error");
        logMessage(`Initialization failed: ${error.message}`, true);
        setIsHandshakeLoading(false);
        setOperationInFlight(true);
        setCompareLoadingOverlayVisible(false);
        updateCompareStatus("Error", "error");
        
        if (viewerInstance) {
          viewerInstance.destroy();
        }
      }
    };

    initialize();

    return () => {
      window.removeEventListener("resize", updateWindowWidth);
      if (viewerInstance) {
        viewerInstance.destroy();
        logMessage("Viewer instance destroyed.");
      }
    };
  }, []);

  // Handle flash animation reset
  useEffect(() => {
    if (metadataHighlight) {
      const timer = setTimeout(() => setMetadataHighlight(false), 1500);
      return () => clearTimeout(timer);
    }
  }, [metadataHighlight]);

  // Operations
  const handleRunComparison = () => {
    if (operationInFlight || !viewerRef.current || status !== "ready") return;

    const backgroundUrlVal = bgUrl.trim();
    const overlayUrlVal = overlayUrl.trim();
    const dpiVal = parseInt(dpi, 10) || 96;

    if (!backgroundUrlVal || !overlayUrlVal) {
      logMessage("Please enter valid Background and Overlay document URLs.", true);
      return;
    }

    const payload = {
      backgroundUrl: backgroundUrlVal,
      overlayUrl: overlayUrlVal,
      backgroundColor: colorBg,
      overlayColor: colorOverlay,
      equalColor: COMPARE_EQUAL_COLOR,
      dpi: dpiVal,
    };

    try {
      logMessage("Starting comparison between A and B...");
      console.log("COMPARE PAYLOAD", payload);
      setOperationInFlight(true);
      viewerRef.current.canvas.send("compare", payload);
    } catch (err: any) {
      setOperationInFlight(false);
      logMessage(`Compare Command Error: ${err.message}`, true);
    }
  };

  const handleRunAlignment = () => {
    if (operationInFlight || !viewerRef.current || status !== "ready") return;

    const backgroundUrlVal = bgUrl.trim();
    const overlayUrlVal = overlayUrl.trim();
    const dpiVal = parseInt(dpi, 10) || 96;

    if (!backgroundUrlVal || !overlayUrlVal) {
      logMessage("Please enter valid Background and Overlay document URLs.", true);
      return;
    }

    const payload = {
      backgroundUrl: backgroundUrlVal,
      overlayUrl: overlayUrlVal,
      backgroundColor: colorBg,
      overlayColor: colorOverlay,
      equalColor: COMPARE_EQUAL_COLOR,
      dpi: dpiVal,
    };

    try {
      logMessage("Opening comparison alignment helper view...");
      console.log("ALIGN PAYLOAD", payload);
      setOperationInFlight(true);
      viewerRef.current.canvas.send("align", payload);
    } catch (err: any) {
      setOperationInFlight(false);
      logMessage(`Align Command Error: ${err.message}`, true);
    }
  };

  const handleSaveComparison = () => {
    if (!hasComparisonResult || !viewerRef.current || status !== "ready") return;

    try {
      const outputName = `compared-output-${Date.now()}.pdf`;
      logMessage("Requesting server-side print to save compared file...");
      console.log("COMPARE SAVE PAYLOAD", { outputName });
      viewerRef.current.compare.save({ outputName });
    } catch (err: any) {
      logMessage(`Save Error: ${err.message}`, true);
    }
  };

  const handlePresetClick = () => {
    setBgUrl(PRESET_BG_URL);
    setOverlayUrl(PRESET_OVERLAY_URL);
    logMessage("Populated sample document URLs into inputs.");
  };

  return (
    <div className={`app-shell ${isSidebarVisible ? "sidebar-visible" : ""}`}>
      {/* Combined Header & Toolbar */}
      <header className="app-header">
        <div className="brand-section">
          <button
            type="button"
            className="ribbon-btn toggle-btn"
            onClick={() => setIsSidebarVisible(!isSidebarVisible)}
            aria-label="Toggle Side Panel"
          >
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect>
              <line x1="9" y1="3" x2="9" y2="21"></line>
            </svg>
          </button>
          
          <div className="logo-badge">
            <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
              <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path>
              <polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline>
              <line x1="12" y1="22.08" x2="12" y2="12"></line>
            </svg>
          </div>
          <div className="brand-info">
            <h1>Rasterex Web Viewer</h1>
            <p>05 - Compare & Align (React)</p>
          </div>
        </div>

        <div className="header-center"></div>

        <div className="header-right">
          <div className="sdk-badge">SDK v1.0.0</div>
        </div>
      </header>

      {/* AutoCAD Style Workspace ribbon (Top) */}
      <section className="ribbon-bar">
        <div className="tool-group">
          <span className="group-label">Compare actions</span>
          <div className="tool-buttons">
            <button
              type="button"
              className="ribbon-btn ribbon-btn-primary"
              onClick={handleRunComparison}
              disabled={operationInFlight || status !== "ready"}
              title="Run overlay comparison"
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect>
                <line x1="9" y1="3" x2="9" y2="21"></line>
              </svg>
              <span>Compare Documents</span>
            </button>

            <button
              type="button"
              className="ribbon-btn ribbon-btn-accent"
              onClick={handleRunAlignment}
              disabled={operationInFlight || status !== "ready"}
              title="Align drawings using 2 points"
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M12 20h9"></path>
                <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path>
              </svg>
              <span>Align Drawings</span>
            </button>

            <button
              type="button"
              className="ribbon-btn"
              onClick={handleSaveComparison}
              disabled={operationInFlight || !hasComparisonResult || status !== "ready"}
              title="Save comparison output PDF"
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"></path>
                <polyline points="17 21 17 13 7 13 7 21"></polyline>
                <polyline points="7 3 7 8 15 8"></polyline>
              </svg>
              <span>Save Comparison</span>
            </button>
          </div>
        </div>
        <div className="ribbon-spacer"></div>
        <div className="tool-group">
          <span className="group-label">Status</span>
          <div
            className="sdk-badge"
            style={{
              background:
                compareStatus === "loading"
                  ? "rgba(245, 158, 11, 0.1)"
                  : compareStatus === "complete"
                  ? "rgba(34, 177, 76, 0.1)"
                  : compareStatus === "error"
                  ? "rgba(239, 68, 68, 0.1)"
                  : "rgba(148, 163, 184, 0.1)",
              borderColor:
                compareStatus === "loading"
                  ? "rgba(245, 158, 11, 0.2)"
                  : compareStatus === "complete"
                  ? "rgba(34, 177, 76, 0.2)"
                  : compareStatus === "error"
                  ? "rgba(239, 68, 68, 0.2)"
                  : "rgba(148, 163, 184, 0.2)",
              color:
                compareStatus === "loading"
                  ? "#f59e0b"
                  : compareStatus === "complete"
                  ? "#58d67c"
                  : compareStatus === "error"
                  ? "#ef4444"
                  : "var(--text-secondary)",
            }}
          >
            {compareStatusText}
          </div>
        </div>
      </section>

      {/* Main Body */}
      <div className="app-body">
        <div
          className="sidebar-overlay-backdrop"
          onClick={() => setIsSidebarVisible(false)}
        ></div>

        <aside className="sidebar">
          {/* Section 1: Comparison Setup Form */}
          <div className="sidebar-section">
            <h2>Comparison Documents</h2>
            <div className="compare-form-card">
              <form className="compare-form" onSubmit={(e) => e.preventDefault()}>
                {/* Background Document (Base) */}
                <div className="form-row">
                  <span className="form-label">Background Document (A):</span>
                  <input
                    type="url"
                    className="form-input"
                    placeholder="Enter remote URL A..."
                    value={bgUrl}
                    onChange={(e) => setBgUrl(e.target.value)}
                    required
                  />
                </div>

                {/* Overlay Document (Diff) */}
                <div className="form-row">
                  <span className="form-label">Overlay Document (B):</span>
                  <input
                    type="url"
                    className="form-input"
                    placeholder="Enter remote URL B..."
                    value={overlayUrl}
                    onChange={(e) => setOverlayUrl(e.target.value)}
                    required
                  />
                </div>

                {/* Comparison Color Customizers */}
                <div className="color-selections-grid">
                  <div className="form-row">
                    <span className="form-label">Color (A):</span>
                    <select
                      className="form-select"
                      value={colorBg}
                      onChange={(e) => setColorBg(e.target.value)}
                    >
                      <option value="#ff0000">Red (Default)</option>
                      <option value="#0000ff">Blue</option>
                      <option value="#22b14c">Green</option>
                      <option value="#eab308">Yellow</option>
                    </select>
                  </div>
                  <div className="form-row">
                    <span className="form-label">Color (B):</span>
                    <select
                      className="form-select"
                      value={colorOverlay}
                      onChange={(e) => setColorOverlay(e.target.value)}
                    >
                      <option value="#0000ff">Blue (Default)</option>
                      <option value="#ff0000">Red</option>
                      <option value="#22b14c">Green</option>
                      <option value="#eab308">Yellow</option>
                    </select>
                  </div>
                </div>

                {/* Resolution (DPI) */}
                <div className="form-row">
                  <span className="form-label">Resolution (DPI):</span>
                  <input
                    type="number"
                    className="form-input"
                    min="30"
                    max="600"
                    value={dpi}
                    onChange={(e) => setDpi(e.target.value)}
                  />
                </div>
              </form>
            </div>
          </div>

          {/* Section 2: Comparison Metadata Sheet */}
          {compareMetadata && (
            <div className="sidebar-section" id="compare-metadata-section">
              <h2>Comparison Details</h2>
              <div className={`details-card ${metadataHighlight ? "highlight" : ""}`}>
                <div className="details-row">
                  <span className="detail-label">Active Mode:</span>
                  <span className="detail-value badge">{compareMetadata.mode}</span>
                </div>
                <div className="details-row">
                  <span className="detail-label">DPI:</span>
                  <span className="detail-value monospace">{compareMetadata.dpi}</span>
                </div>
                <div className="details-row">
                  <span className="detail-label">Background (A):</span>
                  <span className="detail-value text-truncate" title={bgUrl}>
                    {compareMetadata.backgroundUrl}
                  </span>
                </div>
                <div className="details-row">
                  <span className="detail-label">Overlay (B):</span>
                  <span className="detail-value text-truncate" title={overlayUrl}>
                    {compareMetadata.overlayUrl}
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* Section 3: Blueprint Presets */}
          <div className="sidebar-section border-top-divider">
            <h2>Blueprint Presets</h2>
            <div className="preset-grid">
              <div
                className="preset-card"
                onClick={handlePresetClick}
                style={{ pointerEvents: status === "ready" ? "auto" : "none" }}
              >
                <div className="preset-icon">
                  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
                    <polyline points="14 2 14 8 20 8"></polyline>
                    <line x1="16" y1="13" x2="8" y2="13"></line>
                    <line x1="16" y1="17" x2="8" y2="17"></line>
                    <polyline points="10 9 9 9 8 9"></polyline>
                  </svg>
                </div>
                <div className="preset-info">
                  <span className="preset-name">Standard PDF Pair</span>
                  <span className="preset-meta">Populate sample documents</span>
                </div>
              </div>
            </div>
          </div>
        </aside>

        {/* Viewer Viewport */}
        <main className="viewer-viewport" onClick={() => setIsSidebarVisible(false)}>
          {isHandshakeLoading && (
            <div className="iframe-fallback-spinner">
              <div className="spinner"></div>
              <p>Initializing Rasterex Engine...</p>
            </div>
          )}

          {compareLoadingOverlayVisible && (
            <div className="iframe-fallback-spinner" style={{ background: "rgba(8, 12, 20, 0.7)", backdropFilter: "blur(8px)", width: "100%", height: "100%" }}>
              <div className="spinner" style={{ borderLeftColor: "var(--warning)" }}></div>
              <p>{compareLoadingOverlayText}</p>
            </div>
          )}

          <div ref={containerRef} className="rx-viewer-container"></div>
        </main>
      </div>

      {/* Footer Logs */}
      <footer className="app-footer">
        <div className="status-badge">
          <div className={`status-indicator ${status === 'ready' ? 'ready' : status === 'mounting' || status === 'handshaking' ? 'loading' : status === 'error' ? 'error' : ''}`}></div>
          <span style={{ color: status === 'ready' ? 'var(--success)' : status === 'mounting' || status === 'handshaking' ? 'var(--warning)' : status === 'error' ? 'var(--error)' : 'var(--text-secondary)' }}>
            {status.toUpperCase()}
          </span>
        </div>
        <div className="console-log" style={{ color: isLogError ? "var(--error)" : "var(--text-secondary)" }}>
          {logText}
        </div>
      </footer>
    </div>
  );
}

export default App;
