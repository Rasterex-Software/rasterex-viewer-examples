import { useState, useEffect, useRef } from "react";
import { createViewer, type AnnotationDataItem } from "@rasterex/viewer";
import "./App.css";

const DEFAULT_PDF_1_PRESET = "https://res.cloudinary.com/dvgeew3bj/image/upload/v1779169700/Main_version_1.pdf_1_ifrgjq.pdf";
const DEFAULT_PDF_2_PRESET = "https://ontheline.trincoll.edu/images/bookdown/sample-local-pdf.pdf";

interface NormalizedAnnotation {
  guid: string;
  tool: string;
  type?: number;
  isMeasure: boolean;
  dimText: string;
  author: string;
  timestamp: number;
  visible: boolean;
}

function App() {
  const containerRef = useRef<HTMLDivElement>(null);
  const viewerRef = useRef<any>(null);

  // Shell States
  const [status, setStatus] = useState<"disconnected" | "mounting" | "handshaking" | "ready" | "error">("disconnected");
  const [logText, setLogText] = useState("Waiting for connection...");
  const [isLogError, setIsLogError] = useState(false);
  const [isSidebarVisible, setIsSidebarVisible] = useState(true);
  const [isHandshakeLoading, setIsHandshakeLoading] = useState(true);
  const [isDocLoading, setIsDocLoading] = useState(false);
  const [docLoadingText, setDocLoadingText] = useState("Loading blueprint files...");
  const [inputUrl, setInputUrl] = useState(DEFAULT_PDF_1_PRESET);
  const [pageLabel, setPageLabel] = useState("Page: -- / --");

  // Active Tool state
  const [activeTool, setActiveTool] = useState<"select" | "note" | "rect" | "arrow" | "text" | "ink" | "erase">("select");

  // Tab navigation state
  const [activeTab, setActiveTab] = useState<"globals" | "overrides">("globals");

  // Search & List states
  const [annotations, setAnnotations] = useState<AnnotationDataItem[]>([]);
  const [searchQuery, setSearchQuery] = useState("");

  // Global defaults states
  const [globalStrokeColor, setGlobalStrokeColor] = useState("#ff0000");
  const [globalFillColor, setGlobalFillColor] = useState("transparent");
  const [globalLineWidth, setGlobalLineWidth] = useState(3);
  const [globalLineStyle, setGlobalLineStyle] = useState(0); // 0 = Solid, 1 = Dash, 2 = Dot
  const [globalTransparency, setGlobalTransparency] = useState(0);

  // Selected markup override states
  const [selectedGuid, setSelectedGuid] = useState<string | null>(null);
  const [selectedType, setSelectedType] = useState("MARKUP");
  const [overrideStrokeColor, setOverrideStrokeColor] = useState("#ff0000");
  const [overrideFillColor, setOverrideFillColor] = useState("transparent");
  const [overrideLineWidth, setOverrideLineWidth] = useState(3);
  const [overrideLineStyle, setOverrideLineStyle] = useState(0);
  const [overrideTransparency, setOverrideTransparency] = useState(0);
  const [overrideLocked, setOverrideLocked] = useState(false);
  const [overrideText, setOverrideText] = useState("");
  const [showTextOverride, setShowTextOverride] = useState(false);

  // Ref to prevent stale selectedGuid evaluations in listeners
  const selectedGuidRef = useRef(selectedGuid);
  useEffect(() => {
    selectedGuidRef.current = selectedGuid;
  }, [selectedGuid]);

  // Color normalization: Convert rgba(...) to #hex for input[type=color]
  const rgbaToHex = (rgba: string): string => {
    if (!rgba || rgba === "transparent") return "#000000";
    if (rgba.startsWith("#")) return rgba;
    const parts = rgba.match(/\d+/g);
    if (!parts || parts.length < 3) return "#000000";
    const r = parseInt(parts[0], 10).toString(16).padStart(2, '0');
    const g = parseInt(parts[1], 10).toString(16).padStart(2, '0');
    const b = parseInt(parts[2], 10).toString(16).padStart(2, '0');
    return `#${r}${g}${b}`;
  };

  // Logger helper
  const logMessage = (message: string, isError = false) => {
    const timestamp = new Date().toLocaleTimeString();
    setLogText(`[${timestamp}] ${message}`);
    setIsLogError(isError);
  };

  // Normalize raw item to standard format
  const normalizeAnnotationItem = (item: any): NormalizedAnnotation => {
    let dataObj = item.data;
    if (typeof dataObj === "string" && dataObj.trim().startsWith("{")) {
      try {
        dataObj = JSON.parse(dataObj);
      } catch (e) {
        dataObj = null;
      }
    }
    
    const isNested = !!dataObj && typeof dataObj === "object";
    const hasEntity = !!item.Entity && typeof item.Entity === "object";
    const source = isNested ? dataObj : (hasEntity ? item.Entity : item);
    
    const rawGuid = item.guid || 
                    source.UniqueID || 
                    source.uniqueId || 
                    item.UniqueID || 
                    item.uniqueId || 
                    source.ID || 
                    item.ID || 
                    item.markupnumber || 
                    source.markupnumber;
                    
    const guidStr = String(rawGuid || "").trim();
    const finalGuid = guidStr !== "" ? guidStr : `temp-markup-${item.markupnumber || item.ID || Math.floor(Math.random() * 100000)}`;

    const tool = source.Tool || item.Tool || "";
    const type = source.Type !== undefined ? Number(source.Type) : (item.type !== undefined ? Number(item.type) : (source.type !== undefined ? Number(source.type) : undefined));
    const isMeasure = !!(item.isMeasure || (tool && tool.toLowerCase().includes("dimension")) || type === 7);
    const dimText = source.DimText || item.DimText || "";
    const author = source.Author || item.Author || source.Name || item.Name || "Guest";
    const timestamp = source.TimeStamp || item.TimeStamp || source.timestamp || item.timestamp || Date.now();
    const visible = source.Visible !== false && item.Visible !== false && source.visible !== false && item.visible !== false;
    
    return {
      guid: finalGuid,
      tool: String(tool || ""),
      type,
      isMeasure,
      dimText: String(dimText || ""),
      author: String(author || ""),
      timestamp: Number(timestamp || 0),
      visible
    };
  };

  const getAnnotationTypeName = (normalized: NormalizedAnnotation): string => {
    if (normalized.isMeasure) return "MEASUREMENT";
    if (normalized.tool) return normalized.tool.toUpperCase();
    if (normalized.type !== undefined) {
      switch (normalized.type) {
        case 1: return "NOTE";
        case 2: return "ARROW";
        case 3: return "RECTANGLE";
        case 5: return "FREEHAND";
        case 6: return "TEXT";
        default: return `ANNOTATION (TYPE ${normalized.type})`;
      }
    }
    return "MARKUP";
  };

  const refreshAnnotationsList = async () => {
    if (!viewerRef.current || status !== "ready") return;
    try {
      const result = await viewerRef.current.annotations.getData();
      setAnnotations(result.items || []);
    } catch (err: any) {
      logMessage(`Failed to read markups: ${err.message}`, true);
    }
  };

  const loadSelectedProperties = async (guid: string) => {
    if (!viewerRef.current || status !== "ready") return;
    try {
      logMessage(`Loading styling properties for selected markup: ${guid.slice(0, 8)}...`);
      const result = await viewerRef.current.styles.getAnnotationProperties({ guid });

      if (result.success && result.props) {
        const props = result.props;
        setSelectedGuid(guid);
        setActiveTab("overrides");
        setSelectedType((result.type || "MARKUP").toUpperCase());

        // Check if text override input is supported
        const typeUpper = (result.type || "").toUpperCase();
        if (typeUpper === "NOTE" || typeUpper === "TEXT" || typeUpper === "CALLOUT" || props.text !== undefined) {
          setShowTextOverride(true);
          setOverrideText(props.text || "");
        } else {
          setShowTextOverride(false);
          setOverrideText("");
        }

        setOverrideStrokeColor(props.strokeColor || "#ff0000");
        setOverrideFillColor(props.fillColor || "transparent");
        setOverrideLineWidth(props.lineWidth || 3);
        setOverrideLineStyle(props.lineStyle !== undefined ? props.lineStyle : 0);
        setOverrideTransparency(props.transparency !== undefined ? props.transparency : 0);
        setOverrideLocked(!!props.locked);
      }
    } catch (err: any) {
      logMessage(`Failed to read selected properties: ${err.message}`, true);
    }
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

          // Apply initial global defaults
          viewerInstance.styles.setGlobalAppearance({
            strokeColor: globalStrokeColor,
            fillColor: globalFillColor,
            textColor: globalStrokeColor,
            lineWidth: globalLineWidth,
            lineStyle: globalLineStyle,
            transparency: globalTransparency,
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
        viewerInstance.documents.on("opening", () => {
          logMessage("Opening file...");
          setDocLoadingText("Processing and rendering document pages...");
          setIsDocLoading(true);

          setSelectedGuid(null);
          setAnnotations([]);
          setPageLabel("Page: -- / --");

          if (window.innerWidth < 900) {
            setIsSidebarVisible(false);
          }
        });

        viewerInstance.documents.on("opened", (event: any) => {
          logMessage("Document loaded successfully.");
          setIsDocLoading(false);
          setPageLabel(`Page: 1 / ${event.pageList?.pageCount ?? 1}`);

          refreshAnnotationsList();
        });

        viewerInstance.documents.on("failed", (event: any) => {
          logMessage(`Failed to open document: ${event.error.message}`, true);
          setIsDocLoading(false);
          setPageLabel("Page: -- / --");
        });

        // Annotation API Events
        viewerInstance.annotations.on("created", async (event: any) => {
          const guid = typeof event.data === "string" ? event.data : (event.data?.UniqueID || event.guid);
          logMessage(`Annotation Created [GUID: ${guid.slice(0, 8)}...]`);

          setSelectedGuid(guid);
          await refreshAnnotationsList();
          loadSelectedProperties(guid);
        });

        viewerInstance.annotations.on("selected", async (event: any) => {
          if (!event.guid) return;
          const guid = String(event.guid);
          setSelectedGuid(guid);
          logMessage(`Annotation Selected [GUID: ${guid.slice(0, 8)}...]`);

          refreshAnnotationsList();
          loadSelectedProperties(guid);
        });

        viewerInstance.annotations.on("deleted", (event: any) => {
          const guid = typeof event.data === "string" ? event.data : (event.data?.UniqueID || event.guid);
          logMessage(`Annotation Deleted [GUID: ${guid.slice(0, 8)}...]`);

          if (selectedGuidRef.current === guid) {
            setSelectedGuid(null);
            setActiveTab("globals");
          }

          refreshAnnotationsList();
        });

        viewerInstance.annotations.on("visibilityChanged", () => {
          refreshAnnotationsList();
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

  // Update global styles in the viewer whenever state changes
  useEffect(() => {
    if (!viewerRef.current || status !== "ready") return;

    logMessage(`Setting Global defaults: Stroke=${globalStrokeColor}, Fill=${globalFillColor}, Width=${globalLineWidth}px`);
    viewerRef.current.styles.setGlobalAppearance({
      strokeColor: globalStrokeColor,
      fillColor: globalFillColor,
      textColor: globalStrokeColor,
      lineWidth: globalLineWidth,
      lineStyle: globalLineStyle,
      transparency: globalTransparency,
    });
  }, [globalStrokeColor, globalFillColor, globalLineWidth, globalLineStyle, globalTransparency, status]);

  // Synchronize Active drawing tool style parameters
  useEffect(() => {
    if (!viewerRef.current || status !== "ready") return;

    if (activeTool === "select") {
      viewerRef.current.tools.clear();
      logMessage("Pointer Navigation Mode enabled.");
    } else {
      let action = "";
      if (activeTool === "note") action = "NOTE";
      else if (activeTool === "rect") action = "SHAPE_RECTANGLE";
      else if (activeTool === "arrow") action = "ARROW";
      else if (activeTool === "text") action = "TEXT";
      else if (activeTool === "ink") action = "PAINT_FREEHAND";
      else if (activeTool === "erase") action = "ERASE";

      if (action) {
        viewerRef.current.tools.set({
          group: "markup",
          action,
          enabled: true,
        });
        logMessage(`${activeTool.toUpperCase()} Tool active.`);
      }
    }
  }, [activeTool, status]);

  // Document actions
  const handleOpenUrl = async () => {
    const url = inputUrl.trim();
    if (!url) return;
    openDocument(url);
  };

  const openDocument = async (url: string) => {
    if (!viewerRef.current || status !== "ready") return;
    setIsDocLoading(true);

    const isPreset1 = url === DEFAULT_PDF_1_PRESET;
    const isPreset2 = url === DEFAULT_PDF_2_PRESET;
    const displayName = isPreset1 ? "sample.pdf" : (isPreset2 ? "sample-local-pdf.pdf" : url.split("/").pop() || "drawing.pdf");
    const cacheId = isPreset1 ? "preset_sample_pdf_1" : (isPreset2 ? "preset_sample_pdf_2" : undefined);

    try {
      await viewerRef.current.documents.open({
        url,
        displayName,
        cacheId,
      });
    } catch (err: any) {
      logMessage(`Load Error: ${err.message}`, true);
      setIsDocLoading(false);
    }
  };

  // Override Styling properties and overrides to selected markups
  const applyAnnotationOverride = (props: any) => {
    if (!viewerRef.current || !selectedGuid || status !== "ready") return;
    logMessage(`Applying style override to markup: ${selectedGuid.slice(0, 8)}...`);

    viewerRef.current.styles.setAnnotationProperties({
      guid: selectedGuid,
      props,
    });

    setTimeout(() => {
      refreshAnnotationsList();
    }, 200);
  };

  // Row selection handler
  const handleSelectAnnotationRow = (guid: string) => {
    setActiveTool("select");
    setTimeout(() => {
      if (viewerRef.current && status === "ready") {
        logMessage(`Selecting annotation: ${guid.slice(0, 8)}...`);
        viewerRef.current.annotations.select({ guid });
      }
    }, 100);
  };

  const handleHideAnnotation = async (guid: string, isHidden: boolean) => {
    if (!viewerRef.current || status !== "ready") return;
    try {
      if (isHidden) {
        await viewerRef.current.annotations.show({ annotationIds: [guid] });
      } else {
        await viewerRef.current.annotations.hide({ annotationIds: [guid] });
      }
      refreshAnnotationsList();
    } catch (err: any) {
      logMessage(`Visibility Error: ${err.message}`, true);
    }
  };

  const handleDeleteSelected = () => {
    if (!selectedGuid || !viewerRef.current || status !== "ready") return;
    try {
      logMessage(`Deleting selected markup: ${selectedGuid.slice(0, 8)}...`);
      viewerRef.current.annotations.delete({ guid: selectedGuid });
    } catch (err: any) {
      logMessage(`Delete Error: ${err.message}`, true);
    }
  };

  // Filtering lists calculations
  const filteredAnnotations = annotations.map(normalizeAnnotationItem).filter((item) => {
    if (!item.guid) return false;
    const query = searchQuery.trim().toLowerCase();
    if (!query) return true;

    const typeStr = getAnnotationTypeName(item).toLowerCase();
    const guidStr = item.guid.toLowerCase();
    const authorStr = item.author.toLowerCase();
    const dimStr = item.dimText.toLowerCase();

    return (
      typeStr.includes(query) ||
      guidStr.includes(query) ||
      authorStr.includes(query) ||
      dimStr.includes(query)
    );
  });

  const colorPresets = ["#ff0000", "#0000ff", "#22b14c", "#eab308", "#ffffff", "#000000"];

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
            <p>07 - Styling & Properties (React)</p>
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
                placeholder="Enter remote document URL..."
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

      {/* Ribbon Bar (Top) */}
      <section className="ribbon-bar">
        <div className="tool-group">
          <span className="group-label">Navigation</span>
          <div className="tool-buttons">
            <button
              type="button"
              className={`ribbon-btn ${activeTool === "select" ? "active" : ""}`}
              onClick={() => setActiveTool("select")}
              disabled={status !== "ready"}
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M15 3h6v6"></path>
                <path d="M9 21H3v-6"></path>
                <path d="M21 3l-7 7"></path>
                <path d="M3 21l7-7"></path>
              </svg>
              <span>Select</span>
            </button>
          </div>
        </div>

        <div className="tool-group">
          <span className="group-label">Markup shapes</span>
          <div className="tool-buttons">
            <button
              type="button"
              className={`ribbon-btn ${activeTool === "note" ? "active" : ""}`}
              onClick={() => setActiveTool("note")}
              disabled={status !== "ready"}
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>
              </svg>
              <span>Note</span>
            </button>

            <button
              type="button"
              className={`ribbon-btn ${activeTool === "rect" ? "active" : ""}`}
              onClick={() => setActiveTool("rect")}
              disabled={status !== "ready"}
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect>
              </svg>
              <span>Rectangle</span>
            </button>

            <button
              type="button"
              className={`ribbon-btn ${activeTool === "arrow" ? "active" : ""}`}
              onClick={() => setActiveTool("arrow")}
              disabled={status !== "ready"}
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <line x1="5" y1="12" x2="19" y2="12"></line>
                <polyline points="12 5 19 12 12 19"></polyline>
              </svg>
              <span>Arrow</span>
            </button>

            <button
              type="button"
              className={`ribbon-btn ${activeTool === "text" ? "active" : ""}`}
              onClick={() => setActiveTool("text")}
              disabled={status !== "ready"}
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <polyline points="4 7 4 4 20 4 20 7"></polyline>
                <line x1="9" y1="20" x2="15" y2="20"></line>
                <line x1="12" y1="4" x2="12" y2="20"></line>
              </svg>
              <span>Text</span>
            </button>

            <button
              type="button"
              className={`ribbon-btn ${activeTool === "ink" ? "active" : ""}`}
              onClick={() => setActiveTool("ink")}
              disabled={status !== "ready"}
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M12 20h9"></path>
                <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path>
              </svg>
              <span>Freehand</span>
            </button>
          </div>
        </div>

        <div className="tool-group">
          <span className="group-label">Erase</span>
          <div className="tool-buttons">
            <button
              type="button"
              className={`ribbon-btn ${activeTool === "erase" ? "active" : ""}`}
              onClick={() => setActiveTool("erase")}
              disabled={status !== "ready"}
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M20 20H4"></path>
                <path d="M20 20H4L12 12M20 20H4L14 4h4l2 4-8 8"></path>
              </svg>
              <span>Eraser</span>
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
          {/* Tab switcher */}
          <div className="tab-switcher">
            <button
              type="button"
              className={`tab-btn ${activeTab === "globals" ? "active" : ""}`}
              onClick={() => setActiveTab("globals")}
            >
              Global Defaults
            </button>
            <button
              type="button"
              className={`tab-btn ${activeTab === "overrides" ? "active" : ""}`}
              onClick={() => setActiveTab("overrides")}
              disabled={!selectedGuid}
            >
              Style Overrides
            </button>
          </div>

          {/* Tab Panel 1: Globals */}
          <div className={`tab-panel ${activeTab === "globals" ? "active" : ""}`}>
            <div className="sidebar-section">
              <h2>Stroke Settings</h2>
              {/* Stroke color presets */}
              <div className="form-row">
                <span className="form-label" style={{ marginBottom: "6px" }}>Border Color:</span>
                <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
                  {colorPresets.map((c) => (
                    <button
                      key={c}
                      type="button"
                      className={`color-dot ${globalStrokeColor.toLowerCase() === c.toLowerCase() ? "active" : ""}`}
                      style={{ backgroundColor: c }}
                      onClick={() => setGlobalStrokeColor(c)}
                    />
                  ))}
                  <input
                    type="color"
                    id="global-stroke-custom"
                    value={globalStrokeColor}
                    onChange={(e) => setGlobalStrokeColor(e.target.value)}
                    style={{ background: "transparent", border: "none", width: "24px", height: "24px", cursor: "pointer" }}
                  />
                </div>
              </div>

              {/* Line thickness */}
              <div className="form-row">
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "6px" }}>
                  <span className="form-label">Line Thickness:</span>
                  <span className="monospace" style={{ fontSize: "0.78rem", color: "#58d67c" }} id="val-global-line-width">{globalLineWidth}px</span>
                </div>
                <input
                  type="range"
                  className="slider-input"
                  min="1"
                  max="15"
                  value={globalLineWidth}
                  onChange={(e) => setGlobalLineWidth(parseInt(e.target.value, 10))}
                />
              </div>

              {/* Line style */}
              <div className="form-row">
                <span className="form-label" style={{ marginBottom: "6px" }}>Line Style:</span>
                <select
                  className="form-select"
                  value={globalLineStyle}
                  onChange={(e) => setGlobalLineStyle(parseInt(e.target.value, 10))}
                >
                  <option value="0">Solid Line</option>
                  <option value="1">Dashed Line</option>
                  <option value="2">Dotted Line</option>
                </select>
              </div>
            </div>

            <div className="sidebar-section border-top-divider">
              <h2>Fill & Opacity</h2>
              {/* Fill color presets */}
              <div className="form-row">
                <span className="form-label" style={{ marginBottom: "6px" }}>Fill Color:</span>
                <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
                  <button
                    type="button"
                    className={`color-dot ${globalFillColor === "transparent" ? "active" : ""}`}
                    style={{ background: "linear-gradient(45deg, #ef4444 25%, transparent 25%), linear-gradient(-45deg, #ef4444 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #ef4444 75%), linear-gradient(-45deg, transparent 75%, #ef4444 75%)", backgroundSize: "6px 6px", backgroundColor: "#334155" }}
                    onClick={() => setGlobalFillColor("transparent")}
                    title="Transparent"
                  />
                  {colorPresets.map((c) => (
                    <button
                      key={c}
                      type="button"
                      className={`color-dot ${globalFillColor.toLowerCase() === c.toLowerCase() ? "active" : ""}`}
                      style={{ backgroundColor: c }}
                      onClick={() => setGlobalFillColor(c)}
                    />
                  ))}
                  <input
                    type="color"
                    id="global-fill-custom"
                    value={globalFillColor === "transparent" ? "#000000" : globalFillColor}
                    onChange={(e) => setGlobalFillColor(e.target.value)}
                    style={{ background: "transparent", border: "none", width: "24px", height: "24px", cursor: "pointer" }}
                  />
                </div>
              </div>

              {/* Transparency */}
              <div className="form-row">
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "6px" }}>
                  <span className="form-label">Transparency:</span>
                  <span className="monospace" style={{ fontSize: "0.78rem", color: "#58d67c" }} id="val-global-transparency">{globalTransparency}%</span>
                </div>
                <input
                  type="range"
                  className="slider-input"
                  min="0"
                  max="100"
                  value={globalTransparency}
                  onChange={(e) => setGlobalTransparency(parseInt(e.target.value, 10))}
                />
              </div>
            </div>
          </div>

          {/* Tab Panel 2: Overrides */}
          {selectedGuid && (
            <div className={`tab-panel ${activeTab === "overrides" ? "active" : ""}`} id="panel-overrides">
              {/* Properties Meta Header */}
              <div className="sidebar-section">
                <h2>Inspected Markup</h2>
                <div className="scale-details" style={{ marginTop: "0" }}>
                  <div className="scale-detail-row">
                    <span>Type:</span>
                    <span style={{ color: "#60a5fa", fontWeight: "700" }} id="detail-type">{selectedType}</span>
                  </div>
                  <div className="scale-detail-row">
                    <span>GUID:</span>
                    <span className="monospace" style={{ fontSize: "0.65rem", overflow: "hidden", textOverflow: "ellipsis" }} id="detail-guid">{selectedGuid}</span>
                  </div>
                </div>
              </div>

              {/* Text Area Override */}
              {showTextOverride && (
                <div className="sidebar-section border-top-divider" id="override-text-container">
                  <h2>Edit Text Content</h2>
                  <textarea
                    className="form-input"
                    id="override-text-value"
                    rows={3}
                    style={{ width: "100%", height: "70px", resize: "none", fontFamily: "inherit" }}
                    value={overrideText}
                    onChange={(e) => {
                      setOverrideText(e.target.value);
                      applyAnnotationOverride({ text: e.target.value });
                    }}
                  />
                </div>
              )}

              {/* Overrides border colors */}
              <div className="sidebar-section border-top-divider">
                <h2>Stroke Overrides</h2>
                <div className="form-row">
                  <span className="form-label" style={{ marginBottom: "6px" }}>Border Color:</span>
                  <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
                    {colorPresets.map((c) => (
                      <button
                        key={c}
                        type="button"
                        className={`color-dot override-stroke-dot ${overrideStrokeColor.toLowerCase() === c.toLowerCase() ? "active" : ""}`}
                        style={{ backgroundColor: c }}
                        onClick={() => {
                          setOverrideStrokeColor(c);
                          applyAnnotationOverride({ strokeColor: c, textColor: c });
                        }}
                      />
                    ))}
                    <input
                      type="color"
                      id="override-stroke-custom"
                      value={rgbaToHex(overrideStrokeColor)}
                      onChange={(e) => {
                        setOverrideStrokeColor(e.target.value);
                        applyAnnotationOverride({ strokeColor: e.target.value, textColor: e.target.value });
                      }}
                      style={{ background: "transparent", border: "none", width: "24px", height: "24px", cursor: "pointer" }}
                    />
                  </div>
                </div>

                <div className="form-row">
                  <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "6px" }}>
                    <span className="form-label">Line Thickness:</span>
                    <span className="monospace" style={{ fontSize: "0.78rem", color: "#60a5fa" }} id="val-override-line-width">{overrideLineWidth}px</span>
                  </div>
                  <input
                    type="range"
                    className="slider-input"
                    min="1"
                    max="15"
                    value={overrideLineWidth}
                    onChange={(e) => {
                      const width = parseInt(e.target.value, 10);
                      setOverrideLineWidth(width);
                      applyAnnotationOverride({ lineWidth: width });
                    }}
                  />
                </div>

                <div className="form-row">
                  <span className="form-label" style={{ marginBottom: "6px" }}>Line Style:</span>
                  <select
                    className="form-select"
                    value={overrideLineStyle}
                    onChange={(e) => {
                      const styleVal = parseInt(e.target.value, 10);
                      setOverrideLineStyle(styleVal);
                      applyAnnotationOverride({ lineStyle: styleVal });
                    }}
                  >
                    <option value="0">Solid Line</option>
                    <option value="1">Dashed Line</option>
                    <option value="2">Dotted Line</option>
                  </select>
                </div>
              </div>

              {/* Overrides fill colors */}
              <div className="sidebar-section border-top-divider">
                <h2>Fill & Properties</h2>
                <div className="form-row">
                  <span className="form-label" style={{ marginBottom: "6px" }}>Fill Color:</span>
                  <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
                    <button
                      type="button"
                      className={`color-dot override-fill-dot ${overrideFillColor === "transparent" ? "active" : ""}`}
                      style={{ background: "linear-gradient(45deg, #ef4444 25%, transparent 25%), linear-gradient(-45deg, #ef4444 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #ef4444 75%), linear-gradient(-45deg, transparent 75%, #ef4444 75%)", backgroundSize: "6px 6px", backgroundColor: "#334155" }}
                      onClick={() => {
                        setOverrideFillColor("transparent");
                        applyAnnotationOverride({ fillColor: "transparent" });
                      }}
                      title="Transparent"
                    />
                    {colorPresets.map((c) => (
                      <button
                        key={c}
                        type="button"
                        className={`color-dot override-fill-dot ${overrideFillColor.toLowerCase() === c.toLowerCase() ? "active" : ""}`}
                        style={{ backgroundColor: c }}
                        onClick={() => {
                          setOverrideFillColor(c);
                          applyAnnotationOverride({ fillColor: c });
                        }}
                      />
                    ))}
                    <input
                      type="color"
                      id="override-fill-custom"
                      value={overrideFillColor === "transparent" ? "#000000" : rgbaToHex(overrideFillColor)}
                      onChange={(e) => {
                        setOverrideFillColor(e.target.value);
                        applyAnnotationOverride({ fillColor: e.target.value });
                      }}
                      style={{ background: "transparent", border: "none", width: "24px", height: "24px", cursor: "pointer" }}
                    />
                  </div>
                </div>

                <div className="form-row">
                  <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "6px" }}>
                    <span className="form-label">Transparency:</span>
                    <span className="monospace" style={{ fontSize: "0.78rem", color: "#60a5fa" }} id="val-override-transparency">{overrideTransparency}%</span>
                  </div>
                  <input
                    type="range"
                    className="slider-input"
                    min="0"
                    max="100"
                    value={overrideTransparency}
                    onChange={(e) => {
                      const transVal = parseInt(e.target.value, 10);
                      setOverrideTransparency(transVal);
                      applyAnnotationOverride({ transparency: transVal });
                    }}
                  />
                </div>

                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "6px 2px", borderTop: "1px dashed var(--border-color)", marginTop: "6px" }}>
                  <span className="form-label" style={{ letterSpacing: "0.2px", fontSize: "0.8rem" }}>Lock Position</span>
                  <label className="switch-toggle">
                    <input
                      type="checkbox"
                      id="override-locked"
                      checked={overrideLocked}
                      onChange={(e) => {
                        setOverrideLocked(e.target.checked);
                        applyAnnotationOverride({ locked: e.target.checked });
                      }}
                    />
                    <span className="slider-round"></span>
                  </label>
                </div>

                <button
                  type="button"
                  className="btn btn-danger"
                  id="btn-delete-selected"
                  onClick={handleDeleteSelected}
                  style={{ width: "100%", justifyContent: "center", marginTop: "10px" }}
                >
                  <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <polyline points="3 6 5 6 21 6"></polyline>
                    <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
                  </svg>
                  <span>Delete Selected</span>
                </button>
              </div>
            </div>
          )}

          {/* Section 3: Markup list tree */}
          <div className="sidebar-section border-top-divider">
            <h2>Markups List</h2>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 40px", gap: "8px" }}>
              <input
                type="text"
                className="ribbon-text-input"
                placeholder="Search description, author..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                style={{ height: "34px", padding: "8px 12px" }}
              />
              <button
                type="button"
                className="ribbon-action-btn"
                id="btn-refresh-list"
                onClick={refreshAnnotationsList}
                style={{ width: "34px", height: "34px" }}
                title="Refresh list"
              >
                <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <polyline points="23 4 23 10 17 10"></polyline>
                  <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"></path>
                </svg>
              </button>
            </div>

            <div className="scroll-list-container" id="annotations-list">
              {filteredAnnotations.length === 0 ? (
                <div className="empty-state-text">
                  {annotations.length === 0 ? "No annotations found." : "No matching items."}
                </div>
              ) : (
                filteredAnnotations.map((item) => {
                  const isHidden = !item.visible;
                  const isSelected = item.guid === selectedGuid;
                  const typeName = getAnnotationTypeName(item);
                  
                  let desc = item.tool || (item.guid !== "no-id" ? `${item.guid.slice(0, 8)}...` : "Unknown ID");
                  if (item.dimText && item.dimText.trim() !== "" && item.dimText !== ".") {
                    desc = item.dimText;
                  }

                  return (
                    <div
                      key={item.guid}
                      className={`annotation-list-item ${isHidden ? "is-hidden" : ""} ${isSelected ? "active-selected" : ""}`}
                      onClick={() => handleSelectAnnotationRow(item.guid)}
                    >
                      <div className="annotation-item-left">
                        <div className="annotation-item-icon-wrapper">
                          <svg className="scale-item-ruler-svg" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" style={{ width: "16px", height: "16px" }}>
                            <path stroke-linecap="round" stroke-linejoin="round" d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
                          </svg>
                        </div>
                        <div className="annotation-item-info">
                          <span className="annotation-item-label">{typeName}</span>
                          <span className="annotation-item-valmonospace monospace" style={{ fontSize: "0.7rem", color: "var(--text-secondary)" }}>{desc}</span>
                        </div>
                      </div>

                      <div className="annotation-item-actions">
                        <button
                          type="button"
                          className={`btn-item-hide ${isHidden ? "is-hidden" : ""}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleHideAnnotation(item.guid, isHidden);
                          }}
                          title={isHidden ? "Show markup" : "Hide markup"}
                        >
                          {isHidden ? (
                            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
                              <path stroke-linecap="round" stroke-linejoin="round" d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l18 18" />
                            </svg>
                          ) : (
                            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
                              <path stroke-linecap="round" stroke-linejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                              <path stroke-linecap="round" stroke-linejoin="round" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                            </svg>
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Section 4: Blueprint presets */}
          <div className="sidebar-section border-top-divider">
            <h2>Blueprint Presets</h2>
            <div className="preset-grid">
              <div
                className="preset-card"
                onClick={() => openDocument(DEFAULT_PDF_1_PRESET)}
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
                <span>Sample PDF 1</span>
              </div>
              <div
                className="preset-card"
                onClick={() => openDocument(DEFAULT_PDF_2_PRESET)}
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
                <span>Sample PDF 2</span>
              </div>
            </div>
          </div>
        </aside>

        {/* Viewer Viewport */}
        <main className="viewer-viewport" onClick={() => setIsSidebarVisible(false)}>
          {/* Active drawing tool notification banner */}
          <div className={`calibration-active-banner ${activeTool !== "select" && activeTool !== "erase" ? "visible" : ""}`}>
            <div className="spinner" style={{ width: "16px", height: "16px", borderWidth: "2px" }}></div>
            <span>Drawing Mode: Drag on viewport or click to place markup. Press Esc to end.</span>
          </div>

          <div className="viewport-card">
            {isHandshakeLoading && (
              <div className="loading-overlay">
                <div className="spinner-container">
                  <div className="spinner-ring"></div>
                  <div className="spinner-core"></div>
                </div>
                <p>Initializing Rasterex Engine...</p>
              </div>
            )}

            {isDocLoading && (
              <div className="loading-overlay" style={{ background: "rgba(8, 12, 20, 0.6)" }}>
                <div className="spinner-container">
                  <div className="spinner-ring green"></div>
                  <div className="spinner-core green"></div>
                </div>
                <p>{docLoadingText}</p>
              </div>
            )}

            <div ref={containerRef} className="rx-viewer-container"></div>
          </div>
        </main>
      </div>

      {/* Footer Status Log Bar */}
      <footer className="app-footer">
        <div className="footer-left">
          <div className={`status-indicator ${status === 'ready' ? 'ready' : status === 'mounting' || status === 'handshaking' ? 'loading' : status === 'error' ? 'error' : ''}`}></div>
          <span className="status-label">STATUS:</span>
          <span id="status-text">{status.toUpperCase()}</span>
        </div>
        <div className="footer-center" style={{ color: isLogError ? "var(--error)" : "var(--text-secondary)" }}>
          {logText}
        </div>
        <div className="footer-right">
          <span className="sdk-badge">{pageLabel}</span>
        </div>
      </footer>
    </div>
  );
}

export default App;
