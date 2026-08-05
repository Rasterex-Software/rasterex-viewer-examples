import { useState, useEffect, useRef } from "react";
import { createViewer } from "@rasterex/viewer";
import "./App.css";

const DEFAULT_PDF_1_PRESET = "https://res.cloudinary.com/dvgeew3bj/image/upload/v1779169700/Main_version_1.pdf_1_ifrgjq.pdf";
const DEFAULT_PDF_2_PRESET = "https://ontheline.trincoll.edu/images/bookdown/sample-local-pdf.pdf";

interface DocumentMetadata {
  name: string;
  format: string;
  pages: string;
}

function App() {
  const containerRef = useRef<HTMLDivElement>(null);
  const viewerRef = useRef<any>(null);

  // States
  const [status, setStatus] = useState<"disconnected" | "mounting" | "handshaking" | "ready" | "error">("disconnected");
  const [logText, setLogText] = useState("Waiting for connection...");
  const [isLogError, setIsLogError] = useState(false);
  const [isSidebarVisible, setIsSidebarVisible] = useState(true);
  const [isHandshakeLoading, setIsHandshakeLoading] = useState(true);
  const [isDocLoading, setIsDocLoading] = useState(false);
  const [docLoadingText, setDocLoadingText] = useState("Loading document files...");
  const [inputUrl, setInputUrl] = useState("");
  const [metadata, setMetadata] = useState<DocumentMetadata | null>(null);

  // Logger helper
  const logMessage = (message: string, isError = false) => {
    const timestamp = new Date().toLocaleTimeString();
    setLogText(`[${timestamp}] ${message}`);
    setIsLogError(isError);
  };

  useEffect(() => {
    // 1. Set up window width CSS variable for iframe scaling calculations
    const updateWindowWidth = () => {
      document.documentElement.style.setProperty("--window-width", window.innerWidth.toString());
    };
    window.addEventListener("resize", updateWindowWidth);
    updateWindowWidth();

    // 2. Initialize the SDK Viewer
    let viewerInstance: any = null;

    const initialize = async () => {
      if (!containerRef.current) return;

      setStatus("mounting");
      logMessage("Mounting iframe in container...");

      try {
        // STEP 1: Create the viewer instance passing the ref container
        viewerInstance = createViewer({
          container: containerRef.current,
          viewerUrl: "https://sandbox.rasterex.com",
          debug: true,
          iframeAttributes: {
            scrolling: "no",
          },
        });
        viewerRef.current = viewerInstance;

        // STEP 2: Bind diagnostics listeners
        viewerInstance.diagnostics.on("iframe.mount.resolved", (event: any) => {
          logMessage(`IFrame mounted: ${event.sdkInstanceId}`);
        });

        viewerInstance.diagnostics.on("handshake.complete", (event: any) => {
          logMessage(`Protocol Handshake established. Canvas version: ${event.canvasVersion}`);
        });

        viewerInstance.diagnostics.on("transport.error", (event: any) => {
          const errorMsg = event.error instanceof Error ? event.error.message : String(event.error);
          logMessage(`Transport error encountered: ${errorMsg}`, true);
        });

        // STEP 3: Mount the iframe element
        await viewerInstance.mount();
        setStatus("handshaking");
        logMessage("Viewer mounted. Waiting for ready handshake...");

        // STEP 4: Resolve version/capability handshake protocol
        await viewerInstance.ready();
        setStatus("ready");
        logMessage("Viewer ready to load documents.");
        setIsHandshakeLoading(false);

        // STEP 5: Register document/file state events
        viewerInstance.documents.on("opening", (event: any) => {
          const fileName = event.displayName || "document";
          logMessage(`Opening file: ${fileName}`);
          setDocLoadingText(`Loading ${fileName}...`);
          setIsDocLoading(true);
          setMetadata(null);
          setIsSidebarVisible(false); // Mobile standard: auto-collapse sidebar drawer once load starts
        });

        viewerInstance.documents.on("fileInfo", (event: any) => {
          if (event.fileInfo) {
            setMetadata((prev) => ({
              name: event.fileInfo.name || "Unknown Document",
              format: event.fileInfo.url ? event.fileInfo.url.split(".").pop()?.toUpperCase() || "N/A" : "N/A",
              pages: prev?.pages || "1 / 1",
            }));
          }
        });

        viewerInstance.documents.on("pageList", (event: any) => {
          setMetadata((prev) => ({
            name: prev?.name || "Unknown Document",
            format: prev?.format || "N/A",
            pages: `${event.currentPage} / ${event.pageCount}`,
          }));
        });

        viewerInstance.documents.on("opened", (event: any) => {
          logMessage(`Document loaded successfully! Active file ID: ${event.activeId}`);
          setIsDocLoading(false);
        });

        viewerInstance.documents.on("failed", (event: any) => {
          logMessage(`Document load failed: ${event.error.message}`, true);
          setMetadata(null);
          setIsDocLoading(false);
        });

      } catch (error: any) {
        setStatus("error");
        logMessage(`Initialization failed: ${error.message}`, true);
        setIsHandshakeLoading(false);
      }
    };

    initialize();

    // STEP 6: Component unmount cleanup pattern
    return () => {
      window.removeEventListener("resize", updateWindowWidth);
      if (viewerInstance) {
        viewerInstance.destroy();
        logMessage("Viewer instance destroyed.");
      }
    };
  }, []);

  // Action: Open custom URL
  const handleOpenUrl = async () => {
    const url = inputUrl.trim();
    if (!url) {
      logMessage("Please enter a valid document URL first.", true);
      return;
    }
    if (!viewerRef.current || status !== "ready") {
      logMessage("Viewer is not ready to open files.", true);
      return;
    }

    const fileName = url.split("/").pop() || "document.pdf";
    try {
      await viewerRef.current.documents.open({
        url,
        displayName: fileName,
        cacheId: `cache_${fileName}`,
      });
    } catch (err: any) {
      logMessage(`Open Error: ${err.message}`, true);
    }
  };

  // Action: Open Preset
  const handlePresetClick = async (url: string, name: string, cacheId: string) => {
    setInputUrl(url);
    if (!viewerRef.current || status !== "ready") {
      logMessage("Viewer is not ready to open files.", true);
      return;
    }
    try {
      await viewerRef.current.documents.open({
        url,
        displayName: name,
        cacheId,
      });
    } catch (err: any) {
      logMessage(`Preset Error: ${err.message}`, true);
    }
  };

  return (
    <div className={`app-shell ${isSidebarVisible ? "sidebar-visible" : ""}`}>
      {/* Combined Header & Toolbar (Compact AutoCAD/Bluebeam Design) */}
      <header className="app-header">
        {/* Left: Branding & Toggle Button */}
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
            <p>01 - Basic Loading (React)</p>
          </div>
        </div>

        {/* Center: Inline URL Input Control */}
        <div className="header-center">
          <div className="ribbon-input-group">
            <div className="url-input-container">
              <div className="input-prefix-icon">
                <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"></path>
                  <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"></path>
                </svg>
              </div>
              <input
                type="url"
                className="ribbon-text-input"
                placeholder="Enter remote document URL (PDF/CAD)..."
                value={inputUrl}
                onChange={(e) => setInputUrl(e.target.value)}
                disabled={status !== "ready"}
              />
            </div>
            <button
              type="button"
              className="btn ribbon-action-btn"
              onClick={handleOpenUrl}
              disabled={status !== "ready"}
              aria-label="Open URL"
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path>
                <polyline points="15 3 21 3 21 9"></polyline>
                <line x1="10" y1="14" x2="21" y2="3"></line>
              </svg>
            </button>
          </div>
        </div>

        {/* Right: SDK Info */}
        <div className="header-right">
          <div className="sdk-badge">SDK v1.0.0</div>
        </div>
      </header>

      {/* Main Body */}
      <div className="app-body">
        {/* Backdrop overlay for mobile drawer */}
        <div
          className="sidebar-overlay-backdrop"
          onClick={() => setIsSidebarVisible(false)}
        ></div>

        {/* Sidebar Controls */}
        <aside className="sidebar">
          {/* Section 1: Presets */}
          <div className="sidebar-section">
            <h2>Document Presets</h2>
            <div className="preset-grid">
              <div
                className="preset-card"
                onClick={() => handlePresetClick(DEFAULT_PDF_1_PRESET, "sample.pdf", "preset_sample_pdf_1")}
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
                  <span className="preset-name">Sample PDF 1</span>
                  <span className="preset-meta">Standard PDF Document</span>
                </div>
              </div>
              <div
                className="preset-card"
                onClick={() => handlePresetClick(DEFAULT_PDF_2_PRESET, "sample-local-pdf.pdf", "preset_sample_pdf_2")}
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
                  <span className="preset-name">Sample PDF 2</span>
                  <span className="preset-meta">Alternative PDF Document</span>
                </div>
              </div>
            </div>
          </div>

          {/* Section 2: Document Metadata */}
          {metadata && (
            <div className="sidebar-section">
              <h2>Active Document</h2>
              <div className="metadata-card">
                <div className="metadata-row">
                  <span className="meta-label">Name:</span>
                  <span className="meta-value">{metadata.name}</span>
                </div>
                <div className="metadata-row">
                  <span className="meta-label">Format:</span>
                  <span className="meta-value badge">{metadata.format}</span>
                </div>
                <div className="metadata-row">
                  <span className="meta-label">Pages:</span>
                  <span className="meta-value">{metadata.pages}</span>
                </div>
              </div>
            </div>
          )}
        </aside>

        {/* Viewer Viewport */}
        <main className="viewer-viewport" onClick={() => setIsSidebarVisible(false)}>
          {/* Fallback Spinner (hidden when ready) */}
          {isHandshakeLoading && (
            <div className="iframe-fallback-spinner">
              <div className="spinner"></div>
              <p>Initializing Rasterex Engine...</p>
            </div>
          )}
          
          {/* Document Load Spinner (shown during file loads) */}
          {isDocLoading && (
            <div className="iframe-fallback-spinner" style={{ background: "rgba(8, 12, 20, 0.6)", backdropFilter: "blur(6px)", width: "100%", height: "100%" }}>
              <div className="spinner"></div>
              <p>{docLoadingText}</p>
            </div>
          )}
          
          {/* Target container for iframe */}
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
