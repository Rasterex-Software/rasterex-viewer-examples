import { useState, useEffect, useRef } from "react";
import { createViewer } from "@rasterex/viewer";
import "./App.css";

const DEFAULT_PDF_1_PRESET = "https://res.cloudinary.com/dvgeew3bj/image/upload/v1779169700/Main_version_1.pdf_1_ifrgjq.pdf";
const DEFAULT_PDF_2_PRESET = "https://ontheline.trincoll.edu/images/bookdown/sample-local-pdf.pdf";

interface SelectedMetadata {
  type: string;
  guid: string;
  author: string;
  date: string;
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
  const [inputUrl, setInputUrl] = useState("https://res.cloudinary.com/dvgeew3bj/image/upload/v1779169700/Main_version_1.pdf_1_ifrgjq.pdf");

  // Annotations & Tools States
  const [activeTool, setActiveTool] = useState<"select" | "rect" | "arrow" | "text" | "erase">("select");
  const [isAutoSave, setIsAutoSave] = useState(false);
  const [strokeColor, setStrokeColor] = useState("#ff0000");
  const [lineWidth, setLineWidth] = useState(3);
  const [opacity, setOpacity] = useState(100);

  // Selection Info States
  const [selectedGuid, setSelectedGuid] = useState<string | null>(null);
  const [selectedMeta, setSelectedMeta] = useState<SelectedMetadata | null>(null);

  // Logger helper
  const logMessage = (message: string, isError = false) => {
    const timestamp = new Date().toLocaleTimeString();
    setLogText(`[${timestamp}] ${message}`);
    setIsLogError(isError);
  };

  // Ref to hold the auto-save status so the event listener can read it without stale closures
  const isAutoSaveRef = useRef(isAutoSave);
  useEffect(() => {
    isAutoSaveRef.current = isAutoSave;
  }, [isAutoSave]);

  useEffect(() => {
    // 1. Set up window width CSS variable
    const updateWindowWidth = () => {
      document.documentElement.style.setProperty("--window-width", window.innerWidth.toString());
    };
    window.addEventListener("resize", updateWindowWidth);
    updateWindowWidth();

    // 2. Initialize viewer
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
          
          // Set initial global styling defaults
          viewerInstance.styles.setGlobalAppearance({
            strokeColor: "#ff0000",
            lineWidth: 3,
            transparency: 0,
          });
        });

        viewerInstance.diagnostics.on("transport.error", (event: any) => {
          const errorMsg = event.error instanceof Error ? event.error.message : String(event.error);
          logMessage(`Transport Error: ${errorMsg}`, true);
        });

        // Mount & Handshake
        await viewerInstance.mount();
        await viewerInstance.ready();

        // Documents API Events
        viewerInstance.documents.on("opening", (event: any) => {
          const fileName = event.displayName || "document";
          logMessage(`Opening file: ${fileName}...`);
          setDocLoadingText(`Opening file: ${fileName}...`);
          setIsDocLoading(true);
          
          if (window.innerWidth < 900) {
            setIsSidebarVisible(false);
          }
        });

        viewerInstance.documents.on("opened", (event: any) => {
          logMessage(`Document loaded successfully: ${event.activeId}`);
          setIsDocLoading(false);
        });

        viewerInstance.documents.on("failed", (event: any) => {
          logMessage(`Document load failed: ${event.error.message}`, true);
          setIsDocLoading(false);
        });

        // Annotations API Events
        viewerInstance.annotations.on("created", async (event: any) => {
          const guid = typeof event.data === "string" ? event.data : (event.data?.UniqueID as string || event.guid);
          logMessage(`Annotation Created [GUID: ${guid.slice(0, 8)}...]`);
          
          if (isAutoSaveRef.current) {
            try {
              logMessage("Auto-saving markups...");
              await viewerInstance.annotations.save();
              logMessage("Markups saved successfully (Auto-Save).");
            } catch (err: any) {
              logMessage(`Auto-Save Error: ${err.message}`, true);
            }
          }
        });

        viewerInstance.annotations.on("selected", async (event: any) => {
          const guid = event.guid;
          setSelectedGuid(guid);
          logMessage(`Annotation Selected [GUID: ${guid.slice(0, 8)}...]`);

          try {
            logMessage(`Retrieving properties for ${guid.slice(0, 8)}...`);
            const result = await viewerInstance.styles.getAnnotationProperties({ guid });

            if (result.success && result.props) {
              const props = result.props;
              setSelectedMeta({
                type: typeof result.type === "string" ? result.type : "Unknown",
                guid,
                author: typeof result.author === "string" ? result.author : "Guest",
                date: typeof result.timestamp === "number" || typeof result.timestamp === "string" || typeof result.timestamp === "bigint"
                  ? new Date(Number(result.timestamp)).toLocaleString()
                  : "N/A"
              });

              if (props.strokeColor) {
                setStrokeColor(props.strokeColor);
              }
              if (props.lineWidth) {
                setLineWidth(props.lineWidth);
              }
              if (props.transparency !== undefined) {
                setOpacity(100 - props.transparency);
              }
            }
          } catch (err: any) {
            logMessage(`Properties Fetch Error: ${err.message}`, true);
          }
        });

        viewerInstance.annotations.on("deleted", (event: any) => {
          const guid = event.guid;
          logMessage(`Annotation Deleted [GUID: ${guid.slice(0, 8)}...]`);

          setSelectedGuid((prev) => {
            if (prev === guid) {
              setSelectedMeta(null);
              return null;
            }
            return prev;
          });
        });

      } catch (error: any) {
        setStatus("error");
        logMessage(`Initialization failed: ${error.message}`, true);
        setIsHandshakeLoading(false);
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

  // Update active tool styling when tool or styling options change
  useEffect(() => {
    if (!viewerRef.current || status !== "ready") return;

    if (activeTool === "select") {
      viewerRef.current.tools.clear();
      logMessage("Pointer Navigation Mode enabled.");
    } else if (activeTool === "erase") {
      viewerRef.current.tools.set({
        action: "ERASE",
        group: "annotation"
      });
      logMessage("Eraser Mode active. Click on any markup element to delete it.");
    } else {
      let action = "";
      if (activeTool === "rect") action = "SHAPE_RECTANGLE";
      else if (activeTool === "arrow") action = "ARROW_SINGLE_END";
      else if (activeTool === "text") action = "TEXT";

      if (action) {
        viewerRef.current.tools.set({
          action,
          group: "annotation",
          style: {
            strokeColor,
            strokeWidth: lineWidth,
            strokeOpacity: opacity / 100
          }
        });
        logMessage(`${activeTool.toUpperCase()} Tool active. Drag on canvas to draw.`);
      }
    }
  }, [activeTool, strokeColor, lineWidth, opacity, status]);

  // Actions
  const handleColorChange = (color: string) => {
    setStrokeColor(color);
    if (!viewerRef.current || status !== "ready") return;

    if (selectedGuid) {
      viewerRef.current.styles.setAnnotationProperties({
        guid: selectedGuid,
        props: { strokeColor: color }
      });
      logMessage("Stroke color updated for selected annotation.");
    } else {
      viewerRef.current.styles.setGlobalAppearance({
        strokeColor: color,
        lineWidth,
        transparency: 100 - opacity
      });
    }
  };

  const handleLineWidthChange = (width: number) => {
    setLineWidth(width);
    if (!viewerRef.current || status !== "ready") return;

    if (selectedGuid) {
      viewerRef.current.styles.setAnnotationProperties({
        guid: selectedGuid,
        props: { lineWidth: width }
      });
      logMessage("Line width updated for selected annotation.");
    } else {
      viewerRef.current.styles.setGlobalAppearance({
        strokeColor,
        lineWidth: width,
        transparency: 100 - opacity
      });
    }
  };

  const handleOpacityChange = (opacityVal: number) => {
    setOpacity(opacityVal);
    if (!viewerRef.current || status !== "ready") return;

    const transparency = 100 - opacityVal;
    if (selectedGuid) {
      viewerRef.current.styles.setAnnotationProperties({
        guid: selectedGuid,
        props: { transparency }
      });
      logMessage("Opacity updated for selected annotation.");
    } else {
      viewerRef.current.styles.setGlobalAppearance({
        strokeColor,
        lineWidth,
        transparency
      });
    }
  };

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
      logMessage(`Open URL Error: ${err.message}`, true);
    }
  };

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

  const handleSaveMarkups = async () => {
    if (!viewerRef.current || status !== "ready") return;
    try {
      logMessage("Saving markup changes to document...");
      await viewerRef.current.annotations.save();
      logMessage("Markups saved successfully.");
    } catch (err: any) {
      logMessage(`Save Error: ${err.message}`, true);
    }
  };

  const handleDeleteSelected = () => {
    if (selectedGuid && viewerRef.current && status === "ready") {
      logMessage(`Deleting markup ${selectedGuid.slice(0, 8)}...`);
      viewerRef.current.annotations.delete({ guid: selectedGuid });
    }
  };

  const colorPresets = ["#ff0000", "#3b82f6", "#22b14c", "#eab308", "#000000"];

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
            <p>02 - Annotations & Styling (React)</p>
          </div>
        </div>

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

        <div className="header-right">
          <div className="sdk-badge">SDK v1.0.0</div>
        </div>
      </header>

      {/* Engineering Ribbon Toolbar */}
      <section className="ribbon-bar">
        <div className="tool-group">
          <span className="group-label">Tools</span>
          <div className="tool-buttons">
            <button
              type="button"
              className={`ribbon-btn tool-btn ${activeTool === "select" ? "active" : ""}`}
              onClick={() => setActiveTool("select")}
              disabled={status !== "ready"}
              title="Select / Pan"
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M15 3h6v6"></path>
                <path d="M9 21H3v-6"></path>
                <path d="M21 3l-7 7"></path>
                <path d="M3 21l7-7"></path>
              </svg>
              <span>Select</span>
            </button>

            <button
              type="button"
              className={`ribbon-btn tool-btn ${activeTool === "rect" ? "active" : ""}`}
              onClick={() => setActiveTool("rect")}
              disabled={status !== "ready"}
              title="Rectangle Shape"
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect>
              </svg>
              <span>Rectangle</span>
            </button>

            <button
              type="button"
              className={`ribbon-btn tool-btn ${activeTool === "arrow" ? "active" : ""}`}
              onClick={() => setActiveTool("arrow")}
              disabled={status !== "ready"}
              title="Arrow Pointer"
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <line x1="5" y1="19" x2="19" y2="5"></line>
                <polyline points="12 5 19 5 19 12"></polyline>
              </svg>
              <span>Arrow</span>
            </button>

            <button
              type="button"
              className={`ribbon-btn tool-btn ${activeTool === "text" ? "active" : ""}`}
              onClick={() => setActiveTool("text")}
              disabled={status !== "ready"}
              title="Text Box"
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <polyline points="4 7 4 4 20 4 20 7"></polyline>
                <line x1="9" y1="20" x2="15" y2="20"></line>
                <line x1="12" y1="4" x2="12" y2="20"></line>
              </svg>
              <span>Text</span>
            </button>

            <button
              type="button"
              className={`ribbon-btn tool-btn ${activeTool === "erase" ? "active" : ""}`}
              onClick={() => setActiveTool("erase")}
              disabled={status !== "ready"}
              title="Eraser Mode"
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M20 20H7L3 16c-1-1-1-3 0-4l9-9c1-1 3-1 4 0l4 4c1 1 1 3 0 4L13 20"></path>
                <line x1="12" y1="11" x2="17" y2="16"></line>
              </svg>
              <span>Erase</span>
            </button>
          </div>
        </div>

        <div className="ribbon-spacer"></div>

        <div className="tool-group">
          <span className="group-label">Persistence</span>
          <div className="persistence-controls">
            <label className="auto-save-switch" title="Auto-Save after every creation">
              <input
                type="checkbox"
                checked={isAutoSave}
                onChange={(e) => setIsAutoSave(e.target.checked)}
              />
              <span className="switch-slider"></span>
              <span className="switch-label">Auto-Save</span>
            </label>
            <button
              type="button"
              className="btn ribbon-action-btn-large"
              onClick={handleSaveMarkups}
              disabled={status !== "ready"}
              title="Save markup modifications"
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"></path>
                <polyline points="17 21 17 13 7 13 7 21"></polyline>
                <polyline points="7 3 7 8 15 8"></polyline>
              </svg>
              <span>Save Markups</span>
            </button>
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
          {/* Section 1: Annotation Styling Properties */}
          <div className="sidebar-section">
            <h2>Active Styling</h2>
            <div className="properties-card">
              <div className="property-row">
                <span className="prop-label">Color:</span>
                <div className="color-picker-grid">
                  {colorPresets.map((color) => (
                    <button
                      key={color}
                      type="button"
                      className={`color-dot ${strokeColor === color ? "active" : ""}`}
                      onClick={() => handleColorChange(color)}
                      style={{ backgroundColor: color }}
                    ></button>
                  ))}
                  <input
                    type="color"
                    className={`color-input-custom ${!colorPresets.includes(strokeColor) ? "active" : ""}`}
                    value={strokeColor}
                    onChange={(e) => handleColorChange(e.target.value)}
                    title="Custom Hex Color"
                  />
                </div>
              </div>

              <div className="property-row">
                <div className="slider-header">
                  <span className="prop-label">Line Width:</span>
                  <span className="slider-value">{lineWidth}px</span>
                </div>
                <input
                  type="range"
                  min="1"
                  max="15"
                  value={lineWidth}
                  onChange={(e) => handleLineWidthChange(parseInt(e.target.value, 10))}
                  className="property-slider"
                />
              </div>

              <div className="property-row">
                <div className="slider-header">
                  <span className="prop-label">Opacity:</span>
                  <span className="slider-value">{opacity}%</span>
                </div>
                <input
                  type="range"
                  min="10"
                  max="100"
                  value={opacity}
                  onChange={(e) => handleOpacityChange(parseInt(e.target.value, 10))}
                  className="property-slider"
                />
              </div>
            </div>
          </div>

          {/* Section 2: Selected Annotation Details */}
          {selectedMeta && (
            <div className="sidebar-section">
              <h2>Selection Info</h2>
              <div className="details-card">
                <div className="details-row">
                  <span className="detail-label">Type:</span>
                  <span className="detail-value badge">{selectedMeta.type}</span>
                </div>
                <div className="details-row">
                  <span className="detail-label">GUID:</span>
                  <span className="detail-value monospace">{selectedMeta.guid}</span>
                </div>
                <div className="details-row">
                  <span className="detail-label">Author:</span>
                  <span className="detail-value">{selectedMeta.author}</span>
                </div>
                <div className="details-row">
                  <span className="detail-label">Date:</span>
                  <span className="detail-value">{selectedMeta.date}</span>
                </div>
                <button
                  type="button"
                  className="btn btn-danger"
                  onClick={handleDeleteSelected}
                >
                  <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <polyline points="3 6 5 6 21 6"></polyline>
                    <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
                    <line x1="10" y1="11" x2="10" y2="17"></line>
                    <line x1="14" y1="11" x2="14" y2="17"></line>
                  </svg>
                  <span>Delete Selected</span>
                </button>
              </div>
            </div>
          )}

          {/* Section 3: Document Presets */}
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
        </aside>

        {/* Viewer Viewport */}
        <main className="viewer-viewport" onClick={() => setIsSidebarVisible(false)}>
          {isHandshakeLoading && (
            <div className="iframe-fallback-spinner">
              <div className="spinner"></div>
              <p>Initializing Rasterex Engine...</p>
            </div>
          )}
          
          {isDocLoading && (
            <div className="iframe-fallback-spinner" style={{ background: "rgba(8, 12, 20, 0.6)", backdropFilter: "blur(6px)", width: "100%", height: "100%" }}>
              <div className="spinner"></div>
              <p>{docLoadingText}</p>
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
