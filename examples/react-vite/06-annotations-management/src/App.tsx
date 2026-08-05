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
  const [inputUrl, setInputUrl] = useState("");
  const [pageLabel, setPageLabel] = useState("Page: -- / --");

  // Tab state
  const [activeTab, setActiveTab] = useState<"actions" | "list">("actions");

  // Toolbar Drawing Tools
  const [activeTool, setActiveTool] = useState<"select" | "note" | "rect" | "arrow" | "text" | "ink" | "erase">("select");

  // Annotations list & search
  const [annotations, setAnnotations] = useState<AnnotationDataItem[]>([]);
  const [selectedGuid, setSelectedGuid] = useState<string | null>(null);
  const [selectedMeta, setSelectedMeta] = useState<any | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [listFilter, setListFilter] = useState("all");
  const [isAutoSave, setIsAutoSave] = useState(true);
  const [isAllVisible, setIsAllVisible] = useState(true);

  // Active Style Inspector States
  const [currentStyle, setCurrentStyle] = useState({
    strokeColor: "#ff0000",
    lineWidth: 3,
    opacity: 100, // Opacity is represented as 100 - transparency
  });

  // Refs to avoid stale closures in event listener callbacks
  const isAutoSaveRef = useRef(isAutoSave);
  const listFilterRef = useRef(listFilter);
  const currentStyleRef = useRef(currentStyle);
  const selectedGuidRef = useRef(selectedGuid);

  useEffect(() => {
    isAutoSaveRef.current = isAutoSave;
  }, [isAutoSave]);

  useEffect(() => {
    listFilterRef.current = listFilter;
  }, [listFilter]);

  useEffect(() => {
    currentStyleRef.current = currentStyle;
  }, [currentStyle]);

  useEffect(() => {
    selectedGuidRef.current = selectedGuid;
  }, [selectedGuid]);

  // Logger helper
  const logMessage = (message: string, isError = false) => {
    const timestamp = new Date().toLocaleTimeString();
    setLogText(`[${timestamp}] ${message}`);
    setIsLogError(isError);
  };

  // Normalize raw object to unified shape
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

  // Map annotation type properties to readable names
  const getAnnotationTypeName = (normalized: NormalizedAnnotation): string => {
    if (normalized.isMeasure) {
      return "MEASUREMENT";
    }
    
    if (normalized.tool) {
      return normalized.tool.replace("SHAPE_", "").replace("ARROW_", "ARROW ").replace("_", " ").toUpperCase();
    }
    
    switch (normalized.type) {
      case 1: return "NOTE";
      case 2: return "HIGHLIGHT";
      case 3: return "RECTANGLE";
      case 4: return "ARROW";
      case 5: return "TEXT";
      case 6: return "INK FREEHAND";
      case 7: return "POLYGON";
      case 8: return "CIRCLE";
      default: return `MARKUP (${normalized.type ?? 'UNKNOWN'})`;
    }
  };

  const refreshAnnotationsList = async () => {
    if (!viewerRef.current || status !== "ready") return;
    try {
      const filterVal = listFilterRef.current;
      const result = await viewerRef.current.annotations.getData({ filter: filterVal });
      const items = result.items || [];
      setAnnotations(items);

      if (items.length > 0) {
        logMessage(`Loaded ${items.length} markups from viewer.`);
      } else {
        logMessage("Loaded 0 markups from viewer.");
      }
    } catch (err: any) {
      logMessage(`Failed to retrieve annotations: ${err.message}`, true);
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

          // Apply initial global styles
          viewerInstance.styles.setGlobalAppearance({
            strokeColor: currentStyleRef.current.strokeColor,
            lineWidth: currentStyleRef.current.lineWidth,
            transparency: 100 - currentStyleRef.current.opacity,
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

          setSelectedGuid(null);
          setSelectedMeta(null);
          setAnnotations([]);
          setPageLabel("Page: -- / --");

          if (window.innerWidth < 900) {
            setIsSidebarVisible(false);
          }
        });

        viewerInstance.documents.on("opened", (event: any) => {
          logMessage(`Document loaded successfully: ${event.activeId}`);
          setIsDocLoading(false);
          setPageLabel(`Page: 1 / ${event.pageList?.pageCount ?? 1}`);

          refreshAnnotationsList();
        });

        viewerInstance.documents.on("failed", (event: any) => {
          logMessage(`Document load failed: ${event.error.message}`, true);
          setIsDocLoading(false);
          setPageLabel("Page: -- / --");
        });

        // Annotation API Event Listeners
        viewerInstance.annotations.on("created", async (event: any) => {
          const guid = typeof event.data === "string" ? event.data : (event.data?.UniqueID as string || event.guid);
          logMessage(`Annotation Created [GUID: ${guid.slice(0, 8)}...]`);

          if (isAutoSaveRef.current) {
            try {
              await viewerInstance.annotations.save();
              logMessage("Markups auto-saved successfully.");
            } catch (err: any) {
              logMessage(`Auto-Save Error: ${err.message}`, true);
            }
          }

          refreshAnnotationsList();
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
                type: String(result.type || "Unknown").toUpperCase(),
                author: String(result.author || "Guest"),
                timestamp: typeof result.timestamp === "number" || typeof result.timestamp === "string" || typeof result.timestamp === "bigint"
                  ? new Date(Number(result.timestamp)).toLocaleString()
                  : "N/A",
              });

              setCurrentStyle({
                strokeColor: props.strokeColor || "#ff0000",
                lineWidth: props.lineWidth || 3,
                opacity: props.transparency !== undefined ? 100 - props.transparency : 100,
              });
            }
          } catch (err: any) {
            logMessage(`Properties Fetch Error: ${err.message}`, true);
          }
        });

        viewerInstance.annotations.on("deleted", (event: any) => {
          const guid = event.guid;
          logMessage(`Annotation Deleted [GUID: ${guid.slice(0, 8)}...]`);

          if (selectedGuidRef.current === guid) {
            setSelectedGuid(null);
            setSelectedMeta(null);
          }

          refreshAnnotationsRef();
        });

        const refreshAnnotationsRef = () => {
          refreshAnnotationsList();
        };

      } catch (error: any) {
        setStatus("error");
        logMessage(`Initialization failed: ${error.message}`, true);
        setIsHandshakeLoading(false);
      }
    };

    initialize();

    // ESC key binder to clear tools
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setActiveTool("select");
      }
    };
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.removeEventListener("resize", updateWindowWidth);
      window.removeEventListener("keydown", handleKeyDown);
      if (viewerInstance) {
        viewerInstance.destroy();
        logMessage("Viewer instance destroyed.");
      }
    };
  }, []);

  // Update lists whenever filter state triggers
  useEffect(() => {
    refreshAnnotationsList();
  }, [listFilter, status]);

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
      else if (activeTool === "arrow") action = "ARROW_SINGLE_END";
      else if (activeTool === "text") action = "TEXT";
      else if (activeTool === "ink") action = "PAINT_FREEHAND";
      else if (activeTool === "erase") action = "ERASE";

      if (action) {
        viewerRef.current.tools.set({
          action,
          group: "annotation",
          style: {
            strokeColor: currentStyle.strokeColor,
            strokeWidth: currentStyle.lineWidth,
            strokeOpacity: currentStyle.opacity / 100,
          },
        });
        logMessage(`${activeTool.toUpperCase()} Tool active.`);
      }
    }
  }, [activeTool, currentStyle.strokeColor, currentStyle.lineWidth, currentStyle.opacity, status]);

  // Document Operations
  const handleOpenUrl = async () => {
    const url = inputUrl.trim();
    if (!url) return;
    if (!viewerRef.current || status !== "ready") return;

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
    if (!viewerRef.current || status !== "ready") return;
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

  // Property Customizers Handlers
  const handleColorChange = (color: string) => {
    setCurrentStyle((prev) => ({ ...prev, strokeColor: color }));

    if (selectedGuid && viewerRef.current && status === "ready") {
      logMessage(`Updating stroke color for ${selectedGuid.slice(0, 8)}...`);
      viewerRef.current.styles.setAnnotationProperties({
        guid: selectedGuid,
        props: { strokeColor: color },
      });
    } else if (viewerRef.current && status === "ready") {
      viewerRef.current.styles.setGlobalAppearance({
        strokeColor: color,
        lineWidth: currentStyle.lineWidth,
        transparency: 100 - currentStyle.opacity,
      });
    }
  };

  const handleLineWidthChange = (width: number) => {
    setCurrentStyle((prev) => ({ ...prev, lineWidth: width }));

    if (selectedGuid && viewerRef.current && status === "ready") {
      logMessage(`Updating line width for ${selectedGuid.slice(0, 8)}...`);
      viewerRef.current.styles.setAnnotationProperties({
        guid: selectedGuid,
        props: { lineWidth: width },
      });
    } else if (viewerRef.current && status === "ready") {
      viewerRef.current.styles.setGlobalAppearance({
        strokeColor: currentStyle.strokeColor,
        lineWidth: width,
        transparency: 100 - currentStyle.opacity,
      });
    }
  };

  const handleOpacityChange = (opacity: number) => {
    setCurrentStyle((prev) => ({ ...prev, opacity }));
    const transparency = 100 - opacity;

    if (selectedGuid && viewerRef.current && status === "ready") {
      logMessage(`Updating opacity for ${selectedGuid.slice(0, 8)}...`);
      viewerRef.current.styles.setAnnotationProperties({
        guid: selectedGuid,
        props: { transparency },
      });
    } else if (viewerRef.current && status === "ready") {
      viewerRef.current.styles.setGlobalAppearance({
        strokeColor: currentStyle.strokeColor,
        lineWidth: currentStyle.lineWidth,
        transparency,
      });
    }
  };

  // Global actions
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

  const handleClearAll = async () => {
    if (annotations.length === 0 || !viewerRef.current || status !== "ready") {
      logMessage("No markups to delete.", true);
      return;
    }

    const confirmDel = window.confirm("Are you sure you want to delete all markups in this drawing? This cannot be undone.");
    if (!confirmDel) return;

    try {
      logMessage("Deleting all markup entries...");
      for (const item of annotations) {
        if (item.guid) {
          viewerRef.current.annotations.delete({ guid: item.guid });
        }
      }
    } catch (err: any) {
      logMessage(`Failed to clear all: ${err.message}`, true);
    }
  };

  const handleToggleAllVisibility = async () => {
    if (annotations.length === 0 || !viewerRef.current || status !== "ready") {
      logMessage("No markups in the document to toggle visibility.", true);
      return;
    }

    const ids = annotations.map((item) => item.guid).filter((guid): guid is string => !!guid);
    try {
      if (isAllVisible) {
        logMessage("Hiding all markups...");
        await viewerRef.current.annotations.hide({ annotationIds: ids });
        setIsAllVisible(false);
      } else {
        logMessage("Showing all markups...");
        await viewerRef.current.annotations.show({ annotationIds: ids });
        setIsAllVisible(true);
      }
      refreshAnnotationsList();
    } catch (err: any) {
      logMessage(`Global visibility toggle error: ${err.message}`, true);
    }
  };

  const handleHideAnnotation = async (guid: string, isHidden: boolean) => {
    if (!viewerRef.current || status !== "ready") return;
    try {
      if (isHidden) {
        logMessage(`Showing markup: ${guid.slice(0, 8)}...`);
        await viewerRef.current.annotations.show({ annotationIds: [guid] });
      } else {
        logMessage(`Hiding markup: ${guid.slice(0, 8)}...`);
        await viewerRef.current.annotations.hide({ annotationIds: [guid] });
      }
      refreshAnnotationsList();
    } catch (err: any) {
      logMessage(`Visibility Error: ${err.message}`, true);
    }
  };

  const handleDeleteAnnotation = async (guid: string) => {
    if (!viewerRef.current || status !== "ready") return;
    try {
      logMessage(`Deleting markup: ${guid.slice(0, 8)}...`);
      viewerRef.current.annotations.delete({ guid });
    } catch (err: any) {
      logMessage(`Delete Error: ${err.message}`, true);
    }
  };

  const handleSelectAnnotationRow = (guid: string) => {
    setActiveTool("select");
    setTimeout(() => {
      if (viewerRef.current && status === "ready") {
        logMessage(`Selecting annotation: ${guid.slice(0, 8)}...`);
        viewerRef.current.annotations.select({ guid });
      }
    }, 100);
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
            <p>06 - Annotations Management (React)</p>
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

      {/* Engineering Ribbon Toolbar (Top) */}
      <section className="ribbon-bar">
        <div className="tool-group">
          <span className="group-label">Navigation</span>
          <div className="tool-buttons">
            <button
              type="button"
              className={`ribbon-btn ${activeTool === "select" ? "active" : ""}`}
              onClick={() => setActiveTool("select")}
              disabled={status !== "ready"}
              title="Select Mode"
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
              title="Sticky Callout Note"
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
              title="Draw Rectangle"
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
              title="Draw Arrow Line"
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
              title="Insert Textbox"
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
              title="Ink Freehand Drawing"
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
              title="Click Markups to Erase"
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M20 20H4"></path>
                <path d="M20 20H4L12 12M20 20H4L14 4h4l2 4-8 8"></path>
              </svg>
              <span>Eraser</span>
            </button>
          </div>
        </div>

        <div className="ribbon-spacer"></div>

        <div className="tool-group">
          <span className="group-label">Save actions</span>
          <div className="tool-buttons">
            <button
              type="button"
              className="ribbon-btn"
              onClick={handleSaveMarkups}
              disabled={status !== "ready" || annotations.length === 0}
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"></path>
                <polyline points="17 21 17 13 7 13 7 21"></polyline>
                <polyline points="7 3 7 8 15 8"></polyline>
              </svg>
              <span>Save Markups</span>
            </button>
          </div>
        </div>
      </section>

      {/* Main Body Layout */}
      <div className="app-body">
        <div
          className="sidebar-overlay-backdrop"
          onClick={() => setIsSidebarVisible(false)}
        ></div>

        <aside className="sidebar">
          {/* Tab Switcher */}
          <div className="tab-switcher">
            <button
              type="button"
              className={`tab-btn ${activeTab === "actions" ? "active" : ""}`}
              onClick={() => setActiveTab("actions")}
            >
              Markup Options
            </button>
            <button
              type="button"
              className={`tab-btn ${activeTab === "list" ? "active" : ""}`}
              onClick={() => {
                setActiveTab("list");
                refreshAnnotationsList();
              }}
            >
              Markups List
              <span className="tab-badge-num">{annotations.length}</span>
            </button>
          </div>

          {/* TAB PANEL 1: Markup Options */}
          <div className={`tab-panel ${activeTab === "actions" ? "active" : ""}`}>
            {/* Global Settings */}
            <div className="sidebar-section">
              <h2>Global Controls</h2>
              <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                <button
                  type="button"
                  className="btn btn-secondary-outline"
                  onClick={handleToggleAllVisibility}
                  disabled={annotations.length === 0}
                >
                  <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path>
                    <circle cx="12" cy="12" r="3"></circle>
                  </svg>
                  <span>{isAllVisible ? "Hide All Markups" : "Show All Markups"}</span>
                </button>
                
                <button
                  type="button"
                  className="btn btn-danger"
                  onClick={handleClearAll}
                  disabled={annotations.length === 0}
                >
                  <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <polyline points="3 6 5 6 21 6"></polyline>
                    <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
                  </svg>
                  <span>Delete All Markups</span>
                </button>

                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "6px 2px", borderTop: "1px dashed var(--border-color)", marginTop: "6px" }}>
                  <span className="form-label" style={{ letterSpacing: "0.2px", fontSize: "0.8rem" }}>Enable Auto-Save</span>
                  <label className="switch-toggle">
                    <input
                      type="checkbox"
                      checked={isAutoSave}
                      onChange={(e) => setIsAutoSave(e.target.checked)}
                    />
                    <span className="slider-round"></span>
                  </label>
                </div>
              </div>
            </div>

            {/* Styling properties (Applies globally or to selected markup) */}
            <div className="sidebar-section border-top-divider">
              <h2>{selectedGuid ? "Selected Markup Style" : "Default Markup Style"}</h2>
              
              {/* Color presets dots */}
              <div className="form-row">
                <span className="form-label" style={{ marginBottom: "6px" }}>Stroke Color:</span>
                <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
                  {colorPresets.map((c) => (
                    <button
                      key={c}
                      type="button"
                      className={`color-dot ${currentStyle.strokeColor.toLowerCase() === c.toLowerCase() ? "active" : ""}`}
                      style={{ backgroundColor: c }}
                      onClick={() => handleColorChange(c)}
                    />
                  ))}
                  <input
                    type="color"
                    id="color-picker-custom"
                    value={currentStyle.strokeColor}
                    onChange={(e) => handleColorChange(e.target.value)}
                    style={{ background: "transparent", border: "none", width: "24px", height: "24px", cursor: "pointer" }}
                  />
                </div>
              </div>

              {/* Line Width Slider */}
              <div className="form-row">
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "6px" }}>
                  <span className="form-label">Line Thickness:</span>
                  <span className="monospace" style={{ fontSize: "0.78rem", color: "#58d67c" }}>{currentStyle.lineWidth}px</span>
                </div>
                <input
                  type="range"
                  className="slider-input"
                  min="1"
                  max="15"
                  value={currentStyle.lineWidth}
                  onChange={(e) => handleLineWidthChange(parseInt(e.target.value, 10))}
                />
              </div>

              {/* Opacity Slider */}
              <div className="form-row">
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "6px" }}>
                  <span className="form-label">Stroke Opacity:</span>
                  <span className="monospace" style={{ fontSize: "0.78rem", color: "#58d67c" }}>{currentStyle.opacity}%</span>
                </div>
                <input
                  type="range"
                  className="slider-input"
                  min="10"
                  max="100"
                  value={currentStyle.opacity}
                  onChange={(e) => handleOpacityChange(parseInt(e.target.value, 10))}
                />
              </div>
            </div>

            {/* Selected Properties Inspection Sheet */}
            {selectedGuid && selectedMeta && (
              <div className="sidebar-section border-top-divider" id="details-section">
                <h2>Markup Properties</h2>
                <div className="scale-details">
                  <div className="scale-detail-row">
                    <span>Type:</span>
                    <span style={{ color: "#60a5fa", fontWeight: "700" }}>{selectedMeta.type}</span>
                  </div>
                  <div className="scale-detail-row">
                    <span>Author:</span>
                    <span>{selectedMeta.author}</span>
                  </div>
                  <div className="scale-detail-row">
                    <span>Timestamp:</span>
                    <span>{selectedMeta.timestamp}</span>
                  </div>
                  <div className="scale-detail-row" style={{ wordBreak: "break-all" }}>
                    <span>GUID:</span>
                    <span className="monospace" style={{ fontSize: "0.68rem" }}>{selectedGuid}</span>
                  </div>

                  <button
                    type="button"
                    className="btn btn-danger"
                    onClick={() => handleDeleteAnnotation(selectedGuid)}
                    style={{ marginTop: "8px", width: "100%", height: "30px", fontSize: "0.75rem", padding: "0" }}
                  >
                    Delete Selected
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* TAB PANEL 2: Markups List */}
          <div className={`tab-panel ${activeTab === "list" ? "active" : ""}`}>
            <div className="sidebar-section">
              <div style={{ display: "grid", gridTemplateColumns: "1fr 90px", gap: "8px" }}>
                <input
                  type="text"
                  className="ribbon-text-input"
                  placeholder="Search guid, author..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  style={{ height: "34px", padding: "8px 12px" }}
                />
                
                <select
                  className="form-select"
                  value={listFilter}
                  onChange={(e) => setListFilter(e.target.value)}
                  style={{ height: "34px", padding: "0 28px 0 10px", fontSize: "0.76rem" }}
                >
                  <option value="all">All</option>
                  <option value="measurement">Measures</option>
                  <option value="text">Texts</option>
                  <option value="shape">Shapes</option>
                </select>
              </div>

              <div className="scroll-list-container" id="annotations-list">
                {filteredAnnotations.length === 0 ? (
                  <div className="empty-state-text">
                    {annotations.length === 0 ? "No markups found." : "No matching items."}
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
                          <button
                            type="button"
                            className="btn-item-delete"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteAnnotation(item.guid);
                            }}
                            title="Delete markup"
                          >
                            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
                              <path stroke-linecap="round" stroke-linejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                            </svg>
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              <button
                type="button"
                className="btn btn-secondary-outline"
                id="btn-refresh-list"
                onClick={refreshAnnotationsList}
                style={{ width: "100%", justifyContent: "center" }}
              >
                <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <polyline points="23 4 23 10 17 10"></polyline>
                  <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"></path>
                </svg>
                <span>Refresh List</span>
              </button>
            </div>
          </div>

          {/* Section 3: Presets */}
          <div className="sidebar-section border-top-divider">
            <h2>Blueprint Presets</h2>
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
                <span>Sample PDF 1</span>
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
                <span>Sample PDF 2</span>
              </div>
            </div>
          </div>
        </aside>

        {/* Viewer Viewport */}
        <main className="viewer-viewport" onClick={() => setIsSidebarVisible(false)}>
          {/* Drawing Active Notification Banner */}
          <div className={`calibration-active-banner ${activeTool !== "select" && activeTool !== "erase" ? "visible" : ""}`}>
            <div className="spinner" style={{ width: "16px", height: "16px", borderWidth: "2px" }}></div>
            <span>Drawing Mode: Drag on viewport or click to place markup. Esc to navigation.</span>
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

      {/* Footer Logs */}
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
