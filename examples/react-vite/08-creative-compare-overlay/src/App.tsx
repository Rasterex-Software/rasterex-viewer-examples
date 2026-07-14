import { useState, useEffect, useRef } from "react";
import { createViewer, type LayerItem, type RasterexViewer, type ToolAction } from "@rasterex/viewer";
import "./App.css";

// Shared Types
import { type ColorTheme, type RevisionPreset, type LogEntry, type ReviewStatus } from "./types";

// Shared Components
import { Header } from "./components/Header";
import { Ribbon } from "./components/Ribbon";
import { Sidebar } from "./components/Sidebar";
import { ViewportContainer } from "./components/ViewportContainer";
import { LogsFooter } from "./components/LogsFooter";

// Cloudinary PDF URL Constants
const SAMPLE_PDF_A = "https://res.cloudinary.com/dvgeew3bj/image/upload/v1779169700/Main_version_1.pdf_1_ifrgjq.pdf";
const SAMPLE_PDF_B = "https://res.cloudinary.com/dvgeew3bj/image/upload/v1779169696/Version_3_changes_-2bc5b8-5785a235.pdf_1_v2uimm.pdf";
const SAMPLE_DXF_A = "https://raw.githubusercontent.com/jscad/sample-files/master/dxf/dxf-parser/floorplan.dxf";
const SAMPLE_DXF_B = "https://raw.githubusercontent.com/jscad/sample-files/master/dxf/dxf-parser/splines.dxf";

// Color Palette Themes
const COLOR_THEMES: ColorTheme[] = [
  {
    name: "Cyberpunk Neon",
    id: "cyberpunk",
    bg: "#ff0055", // Neon Crimson
    overlay: "#00f0ff", // Neon Cyan
    equal: "#475569", // Slate Grey
    desc: "High contrast neon red/blue differences"
  },
  {
    name: "Bluebeam Standard",
    id: "bluebeam",
    bg: "#ff0000", // Red
    overlay: "#0000ff", // Blue
    equal: "#808080", // Classic grey
    desc: "Classic engineering overlay standard"
  },
  {
    name: "Eco Green & Gold",
    id: "ecogreen",
    bg: "#10b981", // Emerald Green
    overlay: "#f59e0b", // Amber Gold
    equal: "#1e293b", // Deep slate
    desc: "Softer palette for light & dark drawings"
  },
  {
    name: "Classic Monochrome",
    id: "monochrome",
    bg: "#ffffff", // White
    overlay: "#000000", // Black
    equal: "#808080",
    desc: "Strict outline subtraction display"
  }
];

const REVISION_HISTORY: RevisionPreset[] = [
  {
    version: "REV 01",
    title: "Cloudinary Revision Check",
    date: "Jul 2026",
    urlA: SAMPLE_PDF_A,
    urlB: SAMPLE_PDF_B,
    dpi: 150,
    themeId: "cyberpunk"
  },
  {
    version: "REV 02",
    title: "CAD Layout Differences",
    date: "Aug 2026",
    urlA: SAMPLE_DXF_A,
    urlB: SAMPLE_DXF_B,
    dpi: 96,
    themeId: "ecogreen"
  }
];

function App() {
  const containerRef = useRef<HTMLDivElement>(null);
  const viewerRef = useRef<RasterexViewer | null>(null);

  // Hidden Color Input refs
  const colorBgRef = useRef<HTMLInputElement>(null);
  const colorOverlayRef = useRef<HTMLInputElement>(null);
  const colorEqualRef = useRef<HTMLInputElement>(null);

  // Shell & Layout States
  const [status, setStatus] = useState<"disconnected" | "mounting" | "handshaking" | "ready" | "error">("disconnected");
  const [isSidebarVisible, setIsSidebarVisible] = useState(true);
  const [isHandshakeLoading, setIsHandshakeLoading] = useState(true);
  const [isLogPanelVisible, setIsLogPanelVisible] = useState(false); // Collapsed by default
  const [logs, setLogs] = useState<LogEntry[]>([
    { timestamp: new Date().toLocaleTimeString(), message: "System initializing...", type: "info" }
  ]);
  const [logFilter, setLogFilter] = useState<"all" | "info" | "success" | "warning" | "error" | "event">("all");

  // Comparison inputs
  const [bgUrl, setBgUrl] = useState(SAMPLE_PDF_A);
  const [overlayUrl, setOverlayUrl] = useState(SAMPLE_PDF_B);
  const [selectedTheme, setSelectedTheme] = useState<ColorTheme>(COLOR_THEMES[0]);
  const [dpi, setDpi] = useState(150);
  const [overlayOpacity, setOverlayOpacity] = useState(1.0); // 1.0 = 100% opacity

  // Live custom color values
  const [colorBg, setColorBg] = useState(COLOR_THEMES[0].bg);
  const [colorOverlay, setColorOverlay] = useState(COLOR_THEMES[0].overlay);
  const [colorEqual, setColorEqual] = useState(COLOR_THEMES[0].equal);

  // Viewport Tab states: "raw" (individual blueprint files), "compare" (merged overlays)
  const [activeViewportTab, setActiveViewportTab] = useState<"raw" | "compare">("raw");
  const [viewingOverlayB, setViewingOverlayB] = useState(false); // toggler state for raw file layer peek
  
  // Viewer open tabs tracking
  const [tabs, setTabs] = useState<any[]>([]);

  // Sidebar Inner Tabs
  const [sidebarTab, setSidebarTab] = useState<"sources" | "palette" | "analysis">("sources");

  // Drawing Layers List
  const [layers, setLayers] = useState<LayerItem[]>([]);

  // Compare API statuses
  const [compareStatus, setCompareStatus] = useState<"idle" | "loading" | "complete" | "error">("idle");
  const [compareStatusText, setCompareStatusText] = useState("Idle");
  const [operationInFlight, setOperationInFlight] = useState(true); // Locked until handshake resolves
  const [hasComparisonResult, setHasComparisonResult] = useState(false);
  const [metadata, setMetadata] = useState<{ mode: string; dpi: number; background: string; overlay: string } | null>(null);
  const [annotationCount, setAnnotationCount] = useState(0);
  const [reviewStatus, setReviewStatus] = useState<ReviewStatus>("draft");
  const [activeReviewTool, setActiveReviewTool] = useState<ToolAction | null>(null);
  const [isGrayscale, setIsGrayscale] = useState(false);

  // Caching last comparison parameters
  const [lastComparedParams, setLastComparedParams] = useState<{
    bgUrl: string;
    overlayUrl: string;
    colorBg: string;
    colorOverlay: string;
    colorEqual: string;
    dpi: number;
  } | null>(null);

  // Flicker / Blink Comparator States
  const [isBlinking, setIsBlinking] = useState(false);
  const [blinkIntervalHz, setBlinkIntervalHz] = useState(2); // 2Hz = 500ms
  const blinkIntervalRef = useRef<any>(null);
  const presenterIdleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const presenterActionsRef = useRef<{
    showView: (view: "base" | "revised" | "compare") => void;
    toggleFlicker: () => void;
    toggleGrayscale: () => void;
    toggleMarkups: () => void;
    exit: () => void;
    reveal: () => void;
  } | null>(null);

  // Viewport Overlay states
  const [loadingOverlayVisible, setLoadingOverlayVisible] = useState(false);
  const [loadingOverlayText, setLoadingOverlayText] = useState("Analysing drawing differences...");
  const [alignmentStep, setAlignmentStep] = useState<number | null>(null); // null, 1, 2 for alignment HUD
  const [isPresenterMode, setIsPresenterMode] = useState(false);
  const [presenterControlsVisible, setPresenterControlsVisible] = useState(true);
  const [markupsVisible, setMarkupsVisible] = useState(true);

  // Logger helper
  const addLog = (message: string, type: "info" | "success" | "warning" | "error" | "event" = "info") => {
    const timestamp = new Date().toLocaleTimeString();
    setLogs((prev) => [{ timestamp, message, type }, ...prev.slice(0, 49)]);
  };

  const updateCompareStatus = (text: string, type: "idle" | "loading" | "complete" | "error") => {
    setCompareStatusText(text);
    setCompareStatus(type);
  };

  // Trigger hidden color input clicks
  const triggerColorPicker = (ref: React.RefObject<HTMLInputElement | null>) => {
    if (ref.current) {
      ref.current.click();
    }
  };

  // Sync color changes when a theme is picked
  const handleSelectTheme = (theme: ColorTheme) => {
    setSelectedTheme(theme);
    setColorBg(theme.bg);
    setColorOverlay(theme.overlay);
    setColorEqual(theme.equal);
    addLog(`Applied comparison palette: ${theme.name}`, "info");
  };

  // Workaround: Blend color Hex with white background to generate valid solid Hex color.
  const blendHexColor = (hex: string, opacity: number, blendWithHex: string = "#ffffff") => {
    let cleanHex = hex.replace("#", "");
    if (cleanHex.length === 3) {
      cleanHex = cleanHex.split("").map((c) => c + c).join("");
    }
    const r1 = parseInt(cleanHex.substring(0, 2), 16);
    const g1 = parseInt(cleanHex.substring(2, 4), 16);
    const b1 = parseInt(cleanHex.substring(4, 6), 16);

    let cleanBlend = blendWithHex.replace("#", "");
    if (cleanBlend.length === 3) {
      cleanBlend = cleanBlend.split("").map((c) => c + c).join("");
    }
    const r2 = parseInt(cleanBlend.substring(0, 2), 16);
    const g2 = parseInt(cleanBlend.substring(2, 4), 16);
    const b2 = parseInt(cleanBlend.substring(4, 6), 16);

    const r = Math.round(r1 * opacity + r2 * (1 - opacity));
    const g = Math.round(g1 * opacity + g2 * (1 - opacity));
    const b = Math.round(b1 * opacity + b2 * (1 - opacity));

    const toHex = (c: number) => {
      const h = Math.max(0, Math.min(255, c)).toString(16);
      return h.length === 1 ? "0" + h : h;
    };
    return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
  };

  // Initialize Rasterex Web Viewer
  useEffect(() => {
    const updateWindowWidth = () => {
      document.documentElement.style.setProperty("--window-width", window.innerWidth.toString());
    };
    window.addEventListener("resize", updateWindowWidth);
    updateWindowWidth();

    let viewerInstance: RasterexViewer | null = null;

    const initViewer = async () => {
      if (!containerRef.current) return;

      setStatus("mounting");
      addLog("Mounting iframe element...", "info");

      try {
        const viewer = createViewer({
          container: containerRef.current,
          viewerUrl: "https://beta.viewer.viewsoft.com",
          debug: true,
          iframeAttributes: {
            scrolling: "no",
          },
        });
        viewerInstance = viewer;
        viewerRef.current = viewer;

        const refreshAnnotationCount = async () => {
          try {
            const result = await viewer.annotations.getData({ filter: "annotations" });
            setAnnotationCount(result.count ?? result.items.length);
          } catch {
            // Annotation data is unavailable until a document tab is active.
          }
        };

        // SDK Handshake diagnostics
        viewer.diagnostics.on("iframe.mount.resolved", () => {
          setStatus("handshaking");
          addLog("Iframe mounted. Starting API handshake protocol...", "info");
        });

        viewer.diagnostics.on("handshake.complete", (event) => {
          setStatus("ready");
          addLog(`Handshake complete! Connected to Canvas engine version: ${event.canvasVersion}`, "success");
          setIsHandshakeLoading(false);
          setOperationInFlight(false);
        });

        viewer.diagnostics.on("transport.error", (err) => {
          const errorMsg = err.error instanceof Error ? err.error.message : String(err.error);
          addLog(`SDK Transport Error: ${errorMsg}`, "error");
        });

        // Register tab change listener to support instant toggling & bidirectional sync
        viewer.documents.on("fileTabs", async (event) => {
          console.log("SDK File Tabs Event:", event);
          if (event && event.tabs) {
            setTabs(event.tabs);
            
            // Sync Viewport Tabs and Eye highlights based on active tab ID inside the viewer
            const activeTab = event.tabs.find((t: any) => t.id === event.activeId);
            if (activeTab) {
              if (activeTab.title === "Background A" || activeTab.index === 0) {
                setActiveViewportTab("raw");
                setViewingOverlayB(false);
              } else if (activeTab.title === "Overlay B" || activeTab.index === 1) {
                setActiveViewportTab("raw");
                setViewingOverlayB(true);
              } else if (activeTab.title === "Comparison" || activeTab.title.toLowerCase().includes("compare")) {
                setActiveViewportTab("compare");
              }
            }

            // Sync drawing layers for the active tab document
            try {
              const layersSnapshot = await viewer.layers.getLayers();
              setLayers(layersSnapshot?.layers || []);
            } catch {
              setLayers([]);
            }
          }
        });

        viewer.annotations.on("created", () => void refreshAnnotationCount());
        viewer.annotations.on("deleted", () => void refreshAnnotationCount());

        // Register Compare domain events
        viewer.compare.on("progressStart", (event) => {
          const progressMsg = event?.message || "Running drawing alignment comparison...";
          addLog(`Compare Progress: ${progressMsg}`, "event");
          setLoadingOverlayText(progressMsg);
          setLoadingOverlayVisible(true);
          updateCompareStatus("Analyzing...", "loading");

          if (window.innerWidth < 900) {
            setIsSidebarVisible(false);
          }
        });

        viewer.compare.on("progressEnd", () => {
          addLog("Canvas rendering overlay calculations...", "info");
          setLoadingOverlayVisible(false);
        });

        viewer.compare.on("comparisonComplete", async (result) => {
          console.log("SDK Comparison Complete Event:", result);

          if (!result) {
            // Stage 1 of Align: ready for point picking
            setLoadingOverlayVisible(false);
            addLog("Drawing Align Mode active: Select first point in viewport", "warning");
            updateCompareStatus("Pick Point 1", "loading");
            setAlignmentStep(1);
            return;
          }

          // Complete comparison / alignment
          setHasComparisonResult(true);
          setOperationInFlight(false);
          setLoadingOverlayVisible(false);
          setAlignmentStep(null);
          setActiveViewportTab("compare"); // Automatically select Comparison Tab upon completion
          addLog(`Drawing overlay analysis complete! Mode: ${result.mode || "compare"}`, "success");
          updateCompareStatus(result.mode === "align" ? "Aligned" : "Compared", "complete");

          if (window.innerWidth < 900) {
            setIsSidebarVisible(false);
          }

          // Attempt to query CAD/Vector layers
          try {
              const layersSnapshot = await viewer.layers.getLayers();
            setLayers(layersSnapshot?.layers || []);
            if (layersSnapshot?.layers?.length > 0) {
              addLog(`Discovered ${layersSnapshot.layers.length} vector drawing layers.`, "info");
            }
          } catch {
            setLayers([]);
          }

          // Extract names for visual details
          const bgFile = result.backgroundUrl ?? result.activeFileUrl ?? "";
          const overlayFile = result.overlayUrl ?? result.otherFileUrl ?? "";
          const bgName = bgFile.split("/").pop() || "Background (A)";
          const overlayName = overlayFile.split("/").pop() || "Overlay (B)";

          setMetadata({
            mode: result.mode || "compare",
            dpi: result.dpi || 96,
            background: bgName,
            overlay: overlayName
          });
          setReviewStatus("in-review");
          void refreshAnnotationCount();
        });

        viewer.compare.on("comparisonError", (event) => {
          setOperationInFlight(false);
          setLoadingOverlayVisible(false);
          setAlignmentStep(null);
          addLog(`Comparison failed: ${event.message}`, "error");
          updateCompareStatus("Error", "error");
        });

        viewer.compare.on("compareSaveComplete", (fileName) => {
          addLog(`Saved composite PDF exported: ${fileName || "drawing_comparison.pdf"}`, "success");
          updateCompareStatus("Exported", "complete");
        });

        // Initialize handshake
        await viewer.mount();
        await viewer.ready();

      } catch (error: any) {
        setStatus("error");
        addLog(`Initialization failed: ${error.message}`, "error");
        setIsHandshakeLoading(false);
        setOperationInFlight(true);
        setLoadingOverlayVisible(false);
        updateCompareStatus("Error", "error");

        if (viewerInstance) {
          viewerInstance.destroy();
        }
      }
    };

    initViewer();

    return () => {
      window.removeEventListener("resize", updateWindowWidth);
      if (blinkIntervalRef.current) {
        clearInterval(blinkIntervalRef.current);
      }
      if (viewerInstance) {
        viewerInstance.destroy();
        console.log("Rasterex Viewer destroyed on unmount.");
      }
    };
  }, []);

  // Manage Blink Comparator Timer React-style
  useEffect(() => {
    if (!isBlinking || !viewerRef.current || tabs.length < 2) {
      if (blinkIntervalRef.current) {
        clearInterval(blinkIntervalRef.current);
        blinkIntervalRef.current = null;
      }
      return;
    }

    const bgTab = tabs.find((t) => t.title === "Background A" || t.title === bgUrl.split("/").pop() || t.index === 0);
    const overlayTab = tabs.find((t) => t.title === "Overlay B" || t.title === overlayUrl.split("/").pop() || t.index === 1);

    if (!bgTab || !overlayTab || bgTab.index === undefined || overlayTab.index === undefined) {
      addLog("Flicker test: Unable to locate source tabs. Please load both drawings first.", "error");
      setIsBlinking(false);
      return;
    }

    let showA = true;
    const intervalMs = 1000 / blinkIntervalHz;

    if (blinkIntervalRef.current) {
      clearInterval(blinkIntervalRef.current);
    }

    blinkIntervalRef.current = setInterval(() => {
      if (!viewerRef.current) return;
      if (showA) {
        viewerRef.current.documents.setActiveFileByIndex(bgTab.index);
      } else {
        viewerRef.current.documents.setActiveFileByIndex(overlayTab.index);
      }
      showA = !showA;
    }, intervalMs);

    return () => {
      if (blinkIntervalRef.current) {
        clearInterval(blinkIntervalRef.current);
        blinkIntervalRef.current = null;
      }
    };
  }, [isBlinking, blinkIntervalHz, tabs, bgUrl, overlayUrl]);

  // Action: Trigger Compare
  const executeComparison = () => {
    if (operationInFlight || !viewerRef.current || status !== "ready") return;

    const backgroundUrlVal = bgUrl.trim();
    const overlayUrlVal = overlayUrl.trim();

    if (!backgroundUrlVal || !overlayUrlVal) {
      addLog("Failed: Valid URL endpoints are required for both drawings.", "error");
      return;
    }

    const compareTab = tabs.find((t) => 
      t.title === "Comparison" || 
      t.title === "Compare" || 
      (!t.title.includes("Background A") && !t.title.includes("Overlay B") && t.title.toLowerCase().includes("compare"))
    );

    if (
      compareTab && 
      compareTab.index !== undefined &&
      lastComparedParams &&
      lastComparedParams.bgUrl === backgroundUrlVal &&
      lastComparedParams.overlayUrl === overlayUrlVal &&
      lastComparedParams.colorBg === colorBg &&
      lastComparedParams.colorOverlay === colorOverlay &&
      lastComparedParams.colorEqual === colorEqual &&
      lastComparedParams.dpi === dpi
    ) {
      addLog("Comparison drawing already calculated in session. Switching to view instantly...", "success");
      setActiveViewportTab("compare");
      viewerRef.current.documents.setActiveFileByIndex(compareTab.index);
      return;
    }

    const blendedBgColor = overlayOpacity < 1.0 ? blendHexColor(colorBg, overlayOpacity, "#ffffff") : colorBg;
    const blendedOverlayColor = overlayOpacity < 1.0 ? blendHexColor(colorOverlay, overlayOpacity, "#ffffff") : colorOverlay;

    const payload = {
      backgroundUrl: backgroundUrlVal,
      overlayUrl: overlayUrlVal,
      backgroundColor: blendedBgColor,
      overlayColor: blendedOverlayColor,
      equalColor: colorEqual,
      dpi: dpi
    };

    try {
      addLog(`Sending compare request: [DPI: ${dpi}, Theme: ${selectedTheme.name}, Opacity Blend: ${Math.round(overlayOpacity * 100)}%]`, "info");
      setOperationInFlight(true);
      setActiveViewportTab("compare");
      
      setLastComparedParams({
        bgUrl: backgroundUrlVal,
        overlayUrl: overlayUrlVal,
        colorBg,
        colorOverlay,
        colorEqual,
        dpi
      });

      viewerRef.current.compare.compare(payload);
    } catch (err: any) {
      setOperationInFlight(false);
      addLog(`Compare invocation error: ${err.message}`, "error");
    }
  };

  // Action: Trigger Alignment
  const executeAlignment = () => {
    if (operationInFlight || !viewerRef.current || status !== "ready") return;

    const backgroundUrlVal = bgUrl.trim();
    const overlayUrlVal = overlayUrl.trim();

    if (!backgroundUrlVal || !overlayUrlVal) {
      addLog("Failed: Valid URL endpoints are required for both drawings.", "error");
      return;
    }

    const blendedBgColor = overlayOpacity < 1.0 ? blendHexColor(colorBg, overlayOpacity, "#ffffff") : colorBg;
    const blendedOverlayColor = overlayOpacity < 1.0 ? blendHexColor(colorOverlay, overlayOpacity, "#ffffff") : colorOverlay;

    const payload = {
      backgroundUrl: backgroundUrlVal,
      overlayUrl: overlayUrlVal,
      backgroundColor: blendedBgColor,
      overlayColor: blendedOverlayColor,
      equalColor: colorEqual,
      dpi: dpi
    };

    try {
      addLog("Initializing 2-point blueprint alignment utility...", "warning");
      setOperationInFlight(true);
      viewerRef.current.compare.align(payload);
    } catch (err: any) {
      setOperationInFlight(false);
      addLog(`Alignment invocation error: ${err.message}`, "error");
    }
  };

  // Action: Save Composite
  const saveComposite = () => {
    if (!hasComparisonResult || !viewerRef.current || status !== "ready") return;

    try {
      const outputName = `revision-analysis-${Date.now()}.pdf`;
      addLog(`Requesting composite compilation as PDF: ${outputName}`, "info");
      viewerRef.current.compare.save({ outputName });
    } catch (err: any) {
      addLog(`Export Error: ${err.message}`, "error");
    }
  };

  // Action: Swap sources URL and colors, then re-run compare
  const swapSources = () => {
    const tempUrl = bgUrl;
    setBgUrl(overlayUrl);
    setOverlayUrl(tempUrl);

    const tempBgColor = colorBg;
    setColorBg(colorOverlay);
    setColorOverlay(tempBgColor);

    addLog("Swapped Background (A) and Overlay (B) inputs.", "warning");

    if (status === "ready" && !operationInFlight) {
      setTimeout(() => {
        executeComparison();
      }, 50);
    }
  };

  // Action: Start Blink Test
  const startBlink = () => {
    if (!viewerRef.current || tabs.length < 2) {
      addLog("Blink test requires both Base A and Overlay B drawings to be loaded.", "error");
      return;
    }
    setIsBlinking(true);
    addLog(`Flicker analysis activated at ${blinkIntervalHz} Hz. Spotting differences...`, "warning");
  };

  // Action: Stop Blink Test
  const stopBlink = () => {
    setIsBlinking(false);
    addLog("Flicker analysis stopped. Reverting to Compare Overlay.", "info");
    setActiveViewportTab("compare");
    
    const compareTab = tabs.find(t => t.title === "Comparison" || t.title.toLowerCase().includes("compare") || t.index === 2);
    if (compareTab && compareTab.index !== undefined && viewerRef.current) {
      viewerRef.current.documents.setActiveFileByIndex(compareTab.index);
    }
  };

  // Action: Toggle layer visibility in vector/CAD sheets
  const handleToggleLayerVisibility = async (layer: LayerItem, checked: boolean) => {
    if (!viewerRef.current || status !== "ready") return;
    try {
      addLog(`Toggling layer '${layer.name}' to ${checked ? "visible" : "hidden"}...`, "info");
      
      const updateOptions: any = { visible: checked };
      if (layer.id !== undefined) {
        updateOptions.id = layer.id;
      } else if (layer.index !== undefined) {
        updateOptions.index = layer.index;
      } else {
        updateOptions.name = layer.name;
      }

      const snapshot = await viewerRef.current.layers.setVisibility(updateOptions);
      setLayers(snapshot.layers);
      addLog(`Layer '${layer.name}' visibility updated.`, "success");
    } catch (err: any) {
      addLog(`Layer Visibility Error: ${err.message}`, "error");
    }
  };

  // Action: Load Revision Preset
  const loadRevision = (rev: RevisionPreset) => {
    if (status !== "ready") return;
    setBgUrl(rev.urlA);
    setOverlayUrl(rev.urlB);
    setDpi(rev.dpi);

    const theme = COLOR_THEMES.find((t) => t.id === rev.themeId) || COLOR_THEMES[0];
    handleSelectTheme(theme);

    addLog(`Loaded preset ${rev.version}: ${rev.title}`, "info");
  };

  const activateReviewTool = async (action: ToolAction) => {
    const viewer = viewerRef.current;
    if (!viewer || status !== "ready" || !hasComparisonResult) return;
    try {
      await viewer.tools.set({ group: "annotation", action, enabled: true });
      setActiveReviewTool(action);
      addLog(`Review markup tool activated: ${action}`, "info");
    } catch (error) {
      addLog(`Markup tool failed: ${error instanceof Error ? error.message : String(error)}`, "error");
    }
  };

  const clearReviewTool = () => {
    viewerRef.current?.tools.clear();
    setActiveReviewTool(null);
    addLog("Review markup tool cleared.", "info");
  };

  const fitComparison = async () => {
    try {
      await viewerRef.current?.tools.navigation.set({ action: "FIT_TO_WINDOW", enabled: true });
    } catch (error) {
      addLog(`Fit view failed: ${error instanceof Error ? error.message : String(error)}`, "error");
    }
  };

  const toggleGrayscale = async () => {
    const next = !isGrayscale;
    setIsGrayscale(next);
    try {
      await viewerRef.current?.tools.navigation.set({ action: "GRAYSCALE", enabled: next });
      addLog(`Client view grayscale ${next ? "enabled" : "disabled"}.`, "info");
    } catch (error) {
      addLog(`Canvas grayscale unavailable; using display filter. ${error instanceof Error ? error.message : String(error)}`, "warning");
    }
  };

  const exportReviewFile = async () => {
    const viewer = viewerRef.current;
    if (!viewer || !hasComparisonResult) return;
    setOperationInFlight(true);
    updateCompareStatus("Exporting review...", "loading");
    try {
      const result = await viewer.documents.export({ timeoutMs: 60000 });
      const link = document.createElement("a");
      link.href = result.fileUrl;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.click();
      updateCompareStatus("Review ready", "complete");
      addLog(`Annotated review exported with ${annotationCount} markup(s).`, "success");
    } catch (error) {
      updateCompareStatus("Export error", "error");
      addLog(`Review export failed: ${error instanceof Error ? error.message : String(error)}`, "error");
    } finally {
      setOperationInFlight(false);
    }
  };

  const printReview = () => {
    viewerRef.current?.documents.print();
    addLog("Opened browser print preview for the active comparison.", "info");
  };

  const showPresenterView = (view: "base" | "revised" | "compare") => {
    const viewer = viewerRef.current;
    if (!viewer || operationInFlight || tabs.length === 0) return;
    if (isBlinking) setIsBlinking(false);

    if (view === "compare") {
      const tab = tabs.find((item) => item.title === "Comparison" || item.title.toLowerCase().includes("compare") || item.index === 2);
      if (tab?.index !== undefined) {
        viewer.documents.setActiveFileByIndex(tab.index);
        setActiveViewportTab("compare");
      }
      return;
    }

    const revised = view === "revised";
    const tab = tabs.find((item) => item.title === (revised ? "Overlay B" : "Background A") || item.index === (revised ? 1 : 0));
    if (tab?.index !== undefined) {
      viewer.documents.setActiveFileByIndex(tab.index);
      setViewingOverlayB(revised);
      setActiveViewportTab("raw");
    }
  };

  const togglePresenterFlicker = () => {
    if (isBlinking) stopBlink();
    else startBlink();
  };

  const toggleMarkups = async () => {
    const next = !markupsVisible;
    try {
      await viewerRef.current?.tools.navigation.set({ action: "HIDE_MARKUPS", enabled: !next });
      setMarkupsVisible(next);
      addLog(`Review markups ${next ? "shown" : "hidden"}.`, "info");
    } catch (error) {
      addLog(`Markup visibility failed: ${error instanceof Error ? error.message : String(error)}`, "error");
    }
  };

  const exitPresenterMode = async () => {
    setIsPresenterMode(false);
    setPresenterControlsVisible(true);
    if (presenterIdleTimerRef.current) clearTimeout(presenterIdleTimerRef.current);
    if (document.fullscreenElement) {
      try {
        await document.exitFullscreen();
      } catch {
        // The workspace still exits presentation mode if browser fullscreen is unavailable.
      }
    }
  };

  const enterPresenterMode = async () => {
    if (!hasComparisonResult) return;
    setIsPresenterMode(true);
    setPresenterControlsVisible(true);
    setIsSidebarVisible(false);
    setIsLogPanelVisible(false);
    showPresenterView("compare");
    try {
      await document.documentElement.requestFullscreen();
    } catch {
      addLog("Browser fullscreen was unavailable; using edge-to-edge Review Stage mode.", "warning");
    }
  };

  const revealPresenterControls = () => {
    if (!isPresenterMode) return;
    setPresenterControlsVisible(true);
    if (presenterIdleTimerRef.current) clearTimeout(presenterIdleTimerRef.current);
    presenterIdleTimerRef.current = setTimeout(() => setPresenterControlsVisible(false), 3000);
  };

  presenterActionsRef.current = {
    showView: showPresenterView,
    toggleFlicker: togglePresenterFlicker,
    toggleGrayscale: () => void toggleGrayscale(),
    toggleMarkups: () => void toggleMarkups(),
    exit: () => void exitPresenterMode(),
    reveal: revealPresenterControls,
  };

  useEffect(() => {
    if (!isPresenterMode) return;

    const onFullscreenChange = () => {
      if (!document.fullscreenElement) setIsPresenterMode(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement) return;
      const actions = presenterActionsRef.current;
      if (event.key === "1") actions?.showView("base");
      if (event.key === "2") actions?.showView("revised");
      if (event.key === "3") actions?.showView("compare");
      if (event.key.toLowerCase() === "f") actions?.toggleFlicker();
      if (event.key.toLowerCase() === "g") actions?.toggleGrayscale();
      if (event.key.toLowerCase() === "m") actions?.toggleMarkups();
      if (event.key === "Escape" && !document.fullscreenElement) actions?.exit();
      actions?.reveal();
    };

    document.addEventListener("fullscreenchange", onFullscreenChange);
    window.addEventListener("keydown", onKeyDown);
    presenterActionsRef.current?.reveal();
    return () => {
      document.removeEventListener("fullscreenchange", onFullscreenChange);
      window.removeEventListener("keydown", onKeyDown);
      if (presenterIdleTimerRef.current) clearTimeout(presenterIdleTimerRef.current);
    };
  }, [isPresenterMode]);

  return (
    <div
      className={`app-shell ${isLogPanelVisible ? "logs-expanded" : "logs-collapsed"} ${isPresenterMode ? "presenter-mode" : ""}`}
      onPointerMove={revealPresenterControls}
    >
      
      {/* 1. Header Panel (Docked, 48px height) */}
      <Header
        status={status}
        isSidebarVisible={isSidebarVisible}
        setIsSidebarVisible={setIsSidebarVisible}
        hasComparisonResult={hasComparisonResult}
        onEnterPresenter={() => void enterPresenterMode()}
      />

      {/* 2. Top Ribbon Toolbar (Docked, 52px height) */}
      <Ribbon
        status={status}
        operationInFlight={operationInFlight}
        hasComparisonResult={hasComparisonResult}
        compareStatus={compareStatus}
        compareStatusText={compareStatusText}
        onCompare={executeComparison}
        onAlign={executeAlignment}
        onExport={saveComposite}
      />

      {/* 3. Main Workspace Area */}
      <div className="workspace-area">
        
        {/* Collapsible Left Sidebar Column */}
        <Sidebar
          isVisible={isSidebarVisible}
          status={status}
          operationInFlight={operationInFlight}
          sidebarTab={sidebarTab}
          setSidebarTab={setSidebarTab}
          revisionPresets={REVISION_HISTORY}
          onLoadPreset={loadRevision}
          bgUrl={bgUrl}
          setBgUrl={setBgUrl}
          overlayUrl={overlayUrl}
          setOverlayUrl={setOverlayUrl}
          onSwapSources={swapSources}
          colorBg={colorBg}
          colorOverlay={colorOverlay}
          colorEqual={colorEqual}
          overlayOpacity={overlayOpacity}
          setOverlayOpacity={setOverlayOpacity}
          colorThemes={COLOR_THEMES}
          selectedTheme={selectedTheme}
          onSelectTheme={handleSelectTheme}
          triggerColorPicker={triggerColorPicker}
          colorBgRef={colorBgRef}
          colorOverlayRef={colorOverlayRef}
          colorEqualRef={colorEqualRef}
          dpi={dpi}
          setDpi={setDpi}
          isBlinking={isBlinking}
          blinkIntervalHz={blinkIntervalHz}
          setBlinkIntervalHz={setBlinkIntervalHz}
          onStartBlink={startBlink}
          onStopBlink={stopBlink}
          tabsCount={tabs.length}
          layers={layers}
          onToggleLayer={handleToggleLayerVisibility}
          metadata={metadata}
          annotationCount={annotationCount}
          reviewStatus={reviewStatus}
          onReviewStatusChange={setReviewStatus}
        />

        {/* 4. Main Viewport Area (Dedicated column) */}
        <ViewportContainer
          containerRef={containerRef}
          tabsCount={tabs.length}
          hasComparisonResult={hasComparisonResult}
          operationInFlight={operationInFlight}
          activeViewportTab={activeViewportTab}
          viewingOverlayB={viewingOverlayB}
          bgUrl={bgUrl}
          overlayUrl={overlayUrl}
          colorBg={colorBg}
          colorOverlay={colorOverlay}
          colorEqual={colorEqual}
          isBlinking={isBlinking}
          blinkIntervalHz={blinkIntervalHz}
          isHandshakeLoading={isHandshakeLoading}
          loadingOverlayVisible={loadingOverlayVisible}
          loadingOverlayText={loadingOverlayText}
          alignmentStep={alignmentStep}
          onCancelAlignment={() => {
            setAlignmentStep(null);
            setOperationInFlight(false);
            updateCompareStatus("Idle", "idle");
            addLog("Drawing alignment cancelled by user.", "warning");
            if (viewerRef.current) {
              executeComparison();
            }
          }}
          activeReviewTool={activeReviewTool}
          isGrayscale={isGrayscale}
          onActivateReviewTool={(tool) => void activateReviewTool(tool)}
          onClearReviewTool={clearReviewTool}
          onFitView={() => void fitComparison()}
          onToggleGrayscale={() => void toggleGrayscale()}
          onExportReview={() => void exportReviewFile()}
          onPrintReview={printReview}
          isPresenterMode={isPresenterMode}
          presenterControlsVisible={presenterControlsVisible}
          markupsVisible={markupsVisible}
          onShowPresenterView={showPresenterView}
          onTogglePresenterFlicker={togglePresenterFlicker}
          onToggleMarkups={() => void toggleMarkups()}
          onExitPresenter={() => void exitPresenterMode()}
        />
      </div>

      {/* 5. Docked Monospace Status Bar & Scrolling Logs Footer */}
      <LogsFooter
        isLogPanelVisible={isLogPanelVisible}
        setIsLogPanelVisible={setIsLogPanelVisible}
        logs={logs}
        logFilter={logFilter}
        setLogFilter={setLogFilter}
      />

      {/* Hidden native color inputs — triggered by custom Venn swatch buttons in Sidebar palette tab */}
      <input type="color" ref={colorBgRef} value={colorBg} onChange={(e) => { setColorBg(e.target.value); addLog(`Updated background color to: ${e.target.value}`, "info"); }} style={{ position: "absolute", opacity: 0, pointerEvents: "none", width: 0, height: 0 }} />
      <input type="color" ref={colorOverlayRef} value={colorOverlay} onChange={(e) => { setColorOverlay(e.target.value); addLog(`Updated overlay color to: ${e.target.value}`, "info"); }} style={{ position: "absolute", opacity: 0, pointerEvents: "none", width: 0, height: 0 }} />
      <input type="color" ref={colorEqualRef} value={colorEqual} onChange={(e) => { setColorEqual(e.target.value); addLog(`Updated equal pixels color to: ${e.target.value}`, "info"); }} style={{ position: "absolute", opacity: 0, pointerEvents: "none", width: 0, height: 0 }} />

    </div>
  );
}

export default App;
