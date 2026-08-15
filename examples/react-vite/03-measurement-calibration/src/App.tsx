import React, { useState, useEffect, useRef } from "react";
import { createViewer, type MeasurementScale, type RasterexViewer } from "@rasterex/viewer";
import "./App.css";

const DEFAULT_PDF_1_PRESET = "https://res.cloudinary.com/dvgeew3bj/image/upload/v1779169700/Main_version_1.pdf_1_ifrgjq.pdf";
const DEFAULT_PDF_2_PRESET = "https://ontheline.trincoll.edu/images/bookdown/sample-local-pdf.pdf";

function scalesMatch(scale: MeasurementScale, candidate: MeasurementScale) {
  return scale.label === candidate.label
    && scale.value === candidate.value
    && scale.preciseValue === candidate.preciseValue
    && scale.metric === candidate.metric
    && scale.metricUnit === candidate.metricUnit;
}

function normalizeScaleForCanvas(scale: MeasurementScale): MeasurementScale {
  const imperialUnits = new Set(["Inch", "Feet", "Yard", "Mile", "Nautical Miles"]);
  return { ...scale, metric: imperialUnits.has(scale.metricUnit) ? "1" : "0" };
}

function convertImperialToInches(value: number, unit: string): number {
  switch (unit) {
    case "Feet": return value * 12;
    case "Yard": return value * 36;
    case "Mile": return value * 63_360;
    default: return value;
  }
}

interface CustomScaleItem extends MeasurementScale {
  label: string;
  value: string;
  isCustom: boolean;
}

function App() {
  const containerRef = useRef<HTMLDivElement>(null);
  const viewerRef = useRef<RasterexViewer | null>(null);
  const activeFileIndexRef = useRef<number | null>(null);
  const activeCalibrationIdRef = useRef<string | null>(null);

  // States
  const [status, setStatus] = useState<"disconnected" | "mounting" | "handshaking" | "ready" | "error">("disconnected");
  const [logText, setLogText] = useState("Waiting for connection...");
  const [isLogError, setIsLogError] = useState(false);
  const [isSidebarVisible, setIsSidebarVisible] = useState(true);
  const [isHandshakeLoading, setIsHandshakeLoading] = useState(true);
  const [isDocLoading, setIsDocLoading] = useState(false);
  const [docLoadingText, setDocLoadingText] = useState("Loading document files...");
  const [inputUrl, setInputUrl] = useState("");

  // Toolbar & Measurement States
  const [activeTool, setActiveTool] = useState<"select" | "length" | "area" | "path">("select");
  const [isCalibrating, setIsCalibrating] = useState(false);
  const [activeCalibrationId, setActiveCalibrationId] = useState<string | null>(null);
  const [activeFileIndex, setActiveFileIndex] = useState<number | null>(null);
  const [latestMeasuredLength, setLatestMeasuredLength] = useState<string | number | null>(null);
  const [calibrationCandidate, setCalibrationCandidate] = useState<MeasurementScale | null>(null);

  // Sidebar scale views
  const [scaleStatus, setScaleStatus] = useState<"Calibrated" | "Uncalibrated">("Uncalibrated");
  const [scaleText, setScaleText] = useState("Uncalibrated");
  const [scaleUnitSystem, setScaleUnitSystem] = useState("Metric");
  const [scalePrecision, setScalePrecision] = useState("0.00");
  const [scalesList, setScalesList] = useState<CustomScaleItem[]>([]);

  // Navigation Panel Tab State
  const [activeTab, setActiveTab] = useState<"calibrate" | "calculator">("calibrate");

  // Step 2 Calibration Form States
  const [showCalibrationForm, setShowCalibrationForm] = useState(false);
  const [calibSystem, setCalibSystem] = useState<"METRIC" | "IMPERIAL">("METRIC");
  const [metricVal, setMetricVal] = useState("1.0");
  const [metricUnit, setMetricUnit] = useState("Meter");
  const [imperialFeet, setImperialFeet] = useState("0");
  const [imperialInches, setImperialInches] = useState("0");

  // Scale Calculator States
  const [calcSystem, setCalcSystem] = useState<"METRIC" | "IMPERIAL">("METRIC");
  const [calcSheet, setCalcSheet] = useState("1");
  const [calcActual, setCalcActual] = useState("1");
  const [calcUnit, setCalcUnit] = useState("Meter");
  const [calcPrecision, setCalcPrecision] = useState("2");
  const [calcSelectedPill, setCalcSelectedPill] = useState<string | null>(null);

  // Logger helper
  const logMessage = (message: string, isError = false) => {
    const timestamp = new Date().toLocaleTimeString();
    setLogText(`[${timestamp}] ${message}`);
    setIsLogError(isError);
  };

  // Local Storage Custom Scales Handlers
  const getLocalCustomScales = (): CustomScaleItem[] => {
    try {
      const raw = localStorage.getItem("rx_custom_scales");
      const parsed: unknown = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(parsed)) return [];
      return parsed.filter((scale): scale is CustomScaleItem => (
        !!scale
        && typeof scale === "object"
        && typeof (scale as MeasurementScale).label === "string"
        && typeof (scale as MeasurementScale).value === "string"
        && typeof (scale as MeasurementScale).preciseValue === "number"
        && Number.isFinite((scale as MeasurementScale).preciseValue)
        && (scale as MeasurementScale).preciseValue! > 0
        && typeof (scale as MeasurementScale).metric === "string"
        && typeof (scale as MeasurementScale).metricUnit === "string"
        && typeof (scale as MeasurementScale).dimPrecision === "number"
      ));
    } catch {
      return [];
    }
  };

  const saveLocalCustomScales = (scales: CustomScaleItem[]) => {
    localStorage.setItem("rx_custom_scales", JSON.stringify(scales));
  };

  // Merge API scales with local custom presets
  const getMergedScales = (apiScales: MeasurementScale[]): CustomScaleItem[] => {
    const localCustom = getLocalCustomScales();
    const merged: CustomScaleItem[] = apiScales.map((s) => ({
      label: s.label,
      value: s.value,
      preciseValue: s.preciseValue,
      metric: s.metric,
      metricUnit: s.metricUnit,
      dimPrecision: s.dimPrecision,
      isCustom: false,
      isSelected: s.isSelected,
    }));

    localCustom.forEach((local) => {
      const exists = merged.some((s) => s.label === local.label);
      if (!exists) {
        merged.push({
          ...local,
          isSelected: false,
        });
      }
    });

    return merged;
  };

  useEffect(() => {
    // 1. Track window resize for CSS variable --window-width
    const updateWindowWidth = () => {
      document.documentElement.style.setProperty("--window-width", window.innerWidth.toString());
    };
    window.addEventListener("resize", updateWindowWidth);
    updateWindowWidth();

    // 2. Initialize the SDK viewer
    let viewerInstance: RasterexViewer | null = null;
    let disposed = false;

    const resetCalibrationUi = () => {
      activeCalibrationIdRef.current = null;
      setActiveCalibrationId(null);
      setIsCalibrating(false);
      setLatestMeasuredLength(null);
      setCalibrationCandidate(null);
      setShowCalibrationForm(false);
    };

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
        });

        viewerInstance.diagnostics.on("transport.error", (event: any) => {
          const errorMsg = event.error instanceof Error ? event.error.message : String(event.error);
          logMessage(`Transport Error: ${errorMsg}`, true);
        });

        // Mount & Handshake
        await viewerInstance.mount();
        if (disposed) return;
        await viewerInstance.ready();
        if (disposed) return;

        // `ready()` is the lifecycle authority. Diagnostics are useful for
        // observability, but a missed diagnostic event must not leave every
        // control disabled after a successful handshake.
        setStatus("ready");
        setIsHandshakeLoading(false);
        logMessage("Viewer connection ready.");

        // Documents API Events
        viewerInstance.documents.on("opening", (event) => {
          const fileName = event.displayName || "document";
          logMessage(`Opening file: ${fileName}...`);
          setDocLoadingText(`Opening file: ${fileName}...`);
          setIsDocLoading(true);

          if (activeCalibrationIdRef.current) {
            viewerInstance?.measurements.calibration.cancel({ requestId: activeCalibrationIdRef.current });
          }
          resetCalibrationUi();
          activeFileIndexRef.current = null;
          setActiveFileIndex(null);
          
          // Reset displays
          setScaleStatus("Uncalibrated");
          setScaleText("Uncalibrated");
          setScaleUnitSystem("Metric");
          setScalePrecision("0.00");

          if (window.innerWidth < 900) {
            setIsSidebarVisible(false);
          }
        });

        viewerInstance.documents.on("fileReady", (event) => {
          if (typeof event.fileIndex !== "number") {
            logMessage("Document is ready but did not provide a file index; scale controls remain unavailable.", true);
            setIsDocLoading(false);
            return;
          }
          activeFileIndexRef.current = event.fileIndex;
          setActiveFileIndex(event.fileIndex);
          logMessage(`Document loaded successfully: ${event.fileName ?? "active document"}. Requesting scales.`);
          setIsDocLoading(false);
          viewerInstance?.measurements.scale.request({ fileIndex: event.fileIndex });
        });

        viewerInstance.documents.on("fileLoadFailed", (event) => {
          if (activeCalibrationIdRef.current) {
            viewerInstance?.measurements.calibration.cancel({ requestId: activeCalibrationIdRef.current });
          }
          resetCalibrationUi();
          activeFileIndexRef.current = null;
          setActiveFileIndex(null);
          logMessage(`Document load failed: ${event.reason}`, true);
          setIsDocLoading(false);
        });

        // Calibration V2 events
        viewerInstance.measurements.calibration.on("finished", (event) => {
          const requestId = activeCalibrationIdRef.current;
          if (!event.isFinished || !requestId) return;
          if (event.requestId && event.requestId !== requestId) return;
          if (typeof event.fileIndex === "number" && event.fileIndex !== activeFileIndexRef.current) return;

          setLatestMeasuredLength(event.measuredLength ?? null);
          logMessage("Calibration reference line selected. Enter its known real-world length.");
          setIsCalibrating(false);
          
          // Expand panels
          setIsSidebarVisible(true);
          setShowCalibrationForm(true);
          setActiveTool("select");
        });

        viewerInstance.measurements.calibration.on("scaleCalculated", (event) => {
          const requestId = activeCalibrationIdRef.current;
          if (!requestId) return;
          if (event.requestId && event.requestId !== requestId) return;
          if (typeof event.fileIndex === "number" && event.fileIndex !== activeFileIndexRef.current) return;
          setCalibrationCandidate(event.scale);
          logMessage(`Scale calculated: ${event.scale.label}. Review and apply when ready.`);
        });

        // Scale snapshot updates
        viewerInstance.measurements.scale.on("snapshot", (snapshot) => {
          if (typeof snapshot.fileIndex === "number" && snapshot.fileIndex !== activeFileIndexRef.current) return;
          const selectedScale = snapshot.scales.find((s) => s.isSelected);
          if (selectedScale) {
            setScaleStatus("Calibrated");
            setScaleText(`${selectedScale.label} = ${selectedScale.value}`);
            setScaleUnitSystem(selectedScale.metric === "1" ? "Imperial" : "Metric");
            setScalePrecision(selectedScale.dimPrecision.toString());
          } else {
            setScaleStatus("Uncalibrated");
            setScaleText("Uncalibrated");
            setScaleUnitSystem("Metric");
            setScalePrecision("0.00");
          }

          // Merge and update active scales lists
          setScalesList(getMergedScales(snapshot.scales));
        });

      } catch (error: any) {
        if (disposed) return;
        setStatus("error");
        logMessage(`Initialization failed: ${error.message}`, true);
        setIsHandshakeLoading(false);
      }
    };

    initialize();

    return () => {
      disposed = true;
      window.removeEventListener("resize", updateWindowWidth);
      if (viewerInstance) {
        viewerInstance.destroy();
        logMessage("Viewer instance destroyed.");
      }
    };
  }, []);

  // Update measurement tool on change
  useEffect(() => {
    if (!viewerRef.current || status !== "ready") return;

    if (activeTool === "select") {
      viewerRef.current.tools.clear();
      logMessage("Pointer Navigation Mode enabled.");
    } else {
      let action: "MEASURE_LENGTH" | "MEASURE_AREA" | "MEASURE_PATH" | null = null;
      if (activeTool === "length") action = "MEASURE_LENGTH";
      else if (activeTool === "area") action = "MEASURE_AREA";
      else if (activeTool === "path") action = "MEASURE_PATH";

      if (action) {
        viewerRef.current.tools.set({
          action,
          group: "measurement",
        });
        logMessage(`${activeTool.toUpperCase()} Measurement Tool active.`);
      }
    }
  }, [activeTool, status]);

  // Actions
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
      const result = await viewerRef.current.documents.open({
        url,
        displayName: fileName,
        cacheId: `cache_${fileName}`,
      });
      activateOpenedDocument(result.fileReady.fileIndex, result.fileReady.fileName);
    } catch (err: any) {
      logMessage(`Open URL Error: ${err.message}`, true);
    } finally {
      setIsDocLoading(false);
    }
  };

  const handlePresetClick = async (url: string, name: string, cacheId: string) => {
    setInputUrl(url);
    if (!viewerRef.current || status !== "ready") {
      logMessage("Viewer is not ready to open files.", true);
      return;
    }
    try {
      const result = await viewerRef.current.documents.open({
        url,
        displayName: name,
        cacheId,
      });
      activateOpenedDocument(result.fileReady.fileIndex, result.fileReady.fileName);
    } catch (err: any) {
      logMessage(`Preset Error: ${err.message}`, true);
    } finally {
      setIsDocLoading(false);
    }
  };

  // `documents.open()` resolves only after the SDK has received a verified
  // fileReady lifecycle event. Use that result as a second, deterministic
  // path to initialise controls; the global listener remains in place for
  // document changes initiated inside the Canvas UI.
  const activateOpenedDocument = (fileIndex: number | undefined, fileName?: string) => {
    if (typeof fileIndex !== "number" || !Number.isInteger(fileIndex)) {
      logMessage("Document opened without a valid file index; scale controls remain unavailable.", true);
      return;
    }
    activeFileIndexRef.current = fileIndex;
    setActiveFileIndex(fileIndex);
    setIsDocLoading(false);
    logMessage(`Document loaded successfully: ${fileName ?? "active document"}. Requesting scales.`);
    viewerRef.current?.measurements.scale.request({ fileIndex });
  };

  const handleStartCalibration = () => {
    if (!viewerRef.current || status !== "ready" || activeFileIndex === null) {
      logMessage("Open a document with a valid file index before starting calibration.", true);
      return;
    }
    if (activeCalibrationIdRef.current) return;

    setIsCalibrating(true);
    setLatestMeasuredLength(null);
    setCalibrationCandidate(null);
    setShowCalibrationForm(false);

    try {
      const calibId = viewerRef.current.measurements.calibration.start({ fileIndex: activeFileIndex });
      activeCalibrationIdRef.current = calibId;
      setActiveCalibrationId(calibId);
      logMessage("Calibration started: Draw a reference line of known length on the blueprint.");
    } catch (err) {
      setIsCalibrating(false);
      logMessage(err instanceof Error ? err.message : "Unable to start calibration.", true);
    }
  };

  const handleCancelCalibration = () => {
    setIsCalibrating(false);
    if (activeCalibrationIdRef.current && viewerRef.current && status === "ready") {
      viewerRef.current.measurements.calibration.cancel({ requestId: activeCalibrationIdRef.current });
    }
    activeCalibrationIdRef.current = null;
    setActiveCalibrationId(null);
    setCalibrationCandidate(null);
    setLatestMeasuredLength(null);
    setShowCalibrationForm(false);
    if (viewerRef.current && status === "ready") {
      viewerRef.current.tools.clear();
    }
    setActiveTool("select");
    logMessage("Calibration process cancelled.");
  };

  const handleCalibrationFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCalibrationId || activeFileIndex === null || !viewerRef.current || status !== "ready") {
      logMessage("No active calibration session found.", true);
      return;
    }

    try {
      if (calibrationCandidate) {
        const snapshot = await viewerRef.current.measurements.calibration.apply({
          requestId: activeCalibrationId,
          scale: calibrationCandidate,
          timeoutMs: 10_000,
        });
        if (typeof snapshot.fileIndex === "number" && snapshot.fileIndex !== activeFileIndex) {
          throw new Error("Canvas returned a scale snapshot for a different file.");
        }
        if (!snapshot.scales.some((scale) => scalesMatch(scale, calibrationCandidate) && scale.isSelected)) {
          throw new Error("Canvas did not confirm the calibrated scale as selected.");
        }
        setScalesList(getMergedScales(snapshot.scales));
        activeCalibrationIdRef.current = null;
        setActiveCalibrationId(null);
        setCalibrationCandidate(null);
        setLatestMeasuredLength(null);
        setShowCalibrationForm(false);
        logMessage("Calibrated scale applied and selected.");
        return;
      }

      logMessage("Calculating scale values...");
      const isMetric = calibSystem === "METRIC";
      let calculatedResult;

      if (isMetric) {
        const realValue = Number(metricVal);
        if (!Number.isFinite(realValue) || realValue <= 0) throw new Error("Enter a positive actual length.");
        calculatedResult = await viewerRef.current.measurements.calibration.calculate({
          requestId: activeCalibrationId,
          fileIndex: activeFileIndex,
          measurementSystem: 1, // Metric
          metricUnit,
          calibrateCorrectionMetricValue: realValue,
          dimPrecision: 2,
          timeoutMs: 10_000,
        });
      } else {
        const feet = Number(imperialFeet || 0);
        const inches = Number(imperialInches || 0);
        if (!Number.isFinite(feet) || !Number.isFinite(inches) || feet < 0 || inches < 0 || feet + inches <= 0) {
          throw new Error("Enter a positive actual length.");
        }
        calculatedResult = await viewerRef.current.measurements.calibration.calculate({
          requestId: activeCalibrationId,
          fileIndex: activeFileIndex,
          measurementSystem: 2, // Imperial
          feet,
          inches,
          dimPrecision: 32,
          timeoutMs: 10_000,
        });
      }

      setCalibrationCandidate(calculatedResult.scale);
      logMessage(`Scale calculated: ${calculatedResult.scale.label}. Review and apply when ready.`);
    } catch (err: any) {
      logMessage(`Calibration Error: ${err.message}`, true);
    }
  };

  const handleSelectScale = async (scale: CustomScaleItem) => {
    if (!viewerRef.current || status !== "ready" || activeFileIndex === null) return;
    try {
      const scaleForCanvas = normalizeScaleForCanvas(scale);
      logMessage(`Selecting scale: ${scaleForCanvas.label}...`);
      viewerRef.current.measurements.scale.add({
        fileIndex: activeFileIndex,
        scale: {
          ...scaleForCanvas,
          isSelected: true,
        },
      });
      const snapshot = await viewerRef.current.measurements.scale.get({ fileIndex: activeFileIndex, timeoutMs: 10_000 });
      if (!snapshot.scales.some((item) => scalesMatch(item, scaleForCanvas) && item.isSelected)) {
        throw new Error("Canvas did not confirm the selected scale.");
      }
      setScalesList(getMergedScales(snapshot.scales));
    } catch (err: any) {
      logMessage(`Error selecting scale: ${err.message}`, true);
    }
  };

  const handleDeleteCustomScale = (label: string) => {
    const current = getLocalCustomScales();
    const filtered = current.filter((s) => s.label !== label);
    saveLocalCustomScales(filtered);
    logMessage(`Deleted custom scale presets for '${label}'.`);
    
    if (viewerRef.current && status === "ready") {
      viewerRef.current.measurements.scale.request({ fileIndex: activeFileIndex ?? undefined });
    }
  };

  const handleCalculatorSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!viewerRef.current || status !== "ready" || activeFileIndex === null) return;

    const sheetVal = parseFloat(calcSheet);
    const actualVal = parseFloat(calcActual);
    
    if (isNaN(sheetVal) || isNaN(actualVal) || sheetVal <= 0 || actualVal <= 0) {
      logMessage("Please enter valid positive numbers for Sheet and Actual.", true);
      return;
    }

    const preciseValue = calcSystem === "IMPERIAL"
      ? convertImperialToInches(actualVal, calcUnit) / sheetVal
      : actualVal / sheetVal;
    const formattedRatio = preciseValue.toFixed(6).replace(/\.0+$/, "");
    const label = `1:${formattedRatio}`;
    const value = `1:${formattedRatio}`;
    const canvasMetric = calcSystem === "METRIC" ? "0" : "1";

    try {
      logMessage(`Registering calculated scale: ${label}...`);
      
      const scale: CustomScaleItem = {
        label,
        value,
        preciseValue,
        metric: canvasMetric,
        metricUnit: calcUnit,
        dimPrecision: parseInt(calcPrecision, 10),
        isCustom: true,
        isSelected: true,
      };
      viewerRef.current.measurements.scale.add({
        fileIndex: activeFileIndex,
        scale,
      });
      const snapshot = await viewerRef.current.measurements.scale.get({ fileIndex: activeFileIndex, timeoutMs: 10_000 });
      if (!snapshot.scales.some((item) => scalesMatch(item, scale) && item.isSelected)) {
        throw new Error("Canvas did not confirm the new scale as selected.");
      }
      const localCustom = getLocalCustomScales().filter((item) => item.label !== scale.label);
      localCustom.push(scale);
      saveLocalCustomScales(localCustom);
      setScalesList(getMergedScales(snapshot.scales));
      logMessage(`Calculated scale '${label}' applied and selected.`);
    } catch (err: any) {
      logMessage(`Scale Apply Error: ${err.message}`, true);
    }
  };

  const handleCalculatorSystemChange = (system: "METRIC" | "IMPERIAL") => {
    setCalcSystem(system);
    setCalcSelectedPill(null);
    if (system === "METRIC") {
      setCalcUnit("Meter");
    } else {
      setCalcUnit("Feet");
    }
  };

  const handlePillClick = (ratio: string) => {
    setCalcSelectedPill(ratio);
    if (calcSystem === "IMPERIAL") {
      setCalcSheet((12 / Number(ratio)).toString());
      setCalcActual("1");
      return;
    }
    setCalcSheet("1");
    setCalcActual(ratio);
  };

  const handleRefreshScales = () => {
    if (viewerRef.current && status === "ready" && activeFileIndex !== null) {
      logMessage("Re-requesting scales snapshot...");
      viewerRef.current.measurements.scale.request({ fileIndex: activeFileIndex });
    }
  };

  const metricPills = [
    { label: "1:10", ratio: "10" },
    { label: "1:20", ratio: "20" },
    { label: "1:50", ratio: "50" },
    { label: "1:100", ratio: "100" },
  ];

  const imperialPills = [
    { label: "1/8\" = 1'", ratio: "96" },
    { label: "1/4\" = 1'", ratio: "48" },
    { label: "1/2\" = 1'", ratio: "24" },
    { label: "1\" = 1'", ratio: "12" },
  ];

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
            <p>03 - Measurements & Calibration (React)</p>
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
          <div className="sdk-badge">SDK v2.0.1</div>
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
              className={`ribbon-btn tool-btn ${activeTool === "length" ? "active" : ""}`}
              onClick={() => setActiveTool("length")}
              disabled={status !== "ready" || activeFileIndex === null || activeCalibrationId !== null}
              title="Measure Length"
            >
              <svg className="scale-item-ruler-svg" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" style={{ width: "16px", height: "16px" }}>
                <path stroke-linecap="round" stroke-linejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
              </svg>
              <span>Length</span>
            </button>

            <button
              type="button"
              className={`ribbon-btn tool-btn ${activeTool === "area" ? "active" : ""}`}
              onClick={() => setActiveTool("area")}
              disabled={status !== "ready" || isCalibrating}
              title="Measure Area"
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <polygon points="12 2 2 22 22 22"></polygon>
              </svg>
              <span>Area</span>
            </button>

            <button
              type="button"
              className={`ribbon-btn tool-btn ${activeTool === "path" ? "active" : ""}`}
              onClick={() => setActiveTool("path")}
              disabled={status !== "ready" || isCalibrating}
              title="Measure Cumulative Path"
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <polyline points="4 19 8 10 12 15 16 6 20 12"></polyline>
              </svg>
              <span>Path</span>
            </button>
          </div>
        </div>

        <div className="ribbon-spacer"></div>

        <div className="tool-group">
          <span className="group-label">Calibration</span>
          <div className="calibration-buttons">
            <button
              type="button"
              id="btn-start-calibration"
              className={`btn ribbon-action-btn-large ${isCalibrating ? "calibrating" : ""}`}
              onClick={handleStartCalibration}
              disabled={status !== "ready" || isCalibrating}
              title="Start calibration"
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                <path d="M12 20h9"></path>
                <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path>
              </svg>
              <span>Calibrate</span>
            </button>

            {activeCalibrationId && (
              <button
                type="button"
                className="btn btn-danger"
                onClick={handleCancelCalibration}
                style={{ height: "32px", padding: "0 16px" }}
              >
                <span>Cancel</span>
              </button>
            )}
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
          {/* Section 1: Scale & Calibration */}
          <div className="sidebar-section">
            <h2>Scale &amp; Calibration</h2>
            <div className="scale-calibration-top-card">
              <div className="form-row">
                <span className="form-label">Current scale</span>
                <button
                  type="button"
                  className="dropdown-trigger"
                  onClick={() => setActiveTab("calibrate")}
                  title="Open saved scales"
                >
                  <span>{scaleText}</span>
                  <span className={`scale-status-badge ${scaleStatus === "Calibrated" ? "calibrated" : "uncalibrated"}`}>
                    {scaleUnitSystem} · {scalePrecision}
                  </span>
                </button>
              </div>
              <div className="form-actions-grid" style={{ marginTop: "8px" }}>
                <button
                  type="button"
                  className="btn btn-secondary-outline"
                  onClick={() => setActiveTab("calculator")}
                  disabled={status !== "ready" || activeFileIndex === null}
                >
                  Add scale
                </button>
                <button
                  type="button"
                  className="btn btn-primary-blue"
                  onClick={handleStartCalibration}
                  disabled={status !== "ready" || activeFileIndex === null || activeCalibrationId !== null}
                >
                  Calibrate
                </button>
              </div>
            </div>
          </div>

          {/* Section 2: Calibration Form (Step 2 configuration) */}
          {showCalibrationForm && (
            <div className="sidebar-section" id="calibration-form-section">
              <h2>Calibration Setup</h2>
              <div className="calibration-card">
                <div className="calibration-instruction">
                  <span className="step-num">Step 2</span>
                  Specify the real physical dimension of the reference line you just picked:
                </div>

                <div className="measured-length-info">
                  <span>Reference line:</span>
                  <span>{latestMeasuredLength === null ? "Selected" : String(latestMeasuredLength)}</span>
                </div>

                <form className="calibration-form" onSubmit={handleCalibrationFormSubmit}>
                  <div className="form-row">
                    <span className="form-label">System Type:</span>
                    <select
                      className="form-select"
                      value={calibSystem}
                      onChange={(e) => setCalibSystem(e.target.value as any)}
                    >
                      <option value="METRIC">Metric System</option>
                      <option value="IMPERIAL">Imperial System</option>
                    </select>
                  </div>

                  {calibSystem === "METRIC" ? (
                    <div className="form-grid-2">
                      <div className="form-row">
                        <span className="form-label">Value:</span>
                        <input
                          type="number"
                          step="any"
                          className="form-input"
                          value={metricVal}
                          onChange={(e) => setMetricVal(e.target.value)}
                          required
                        />
                      </div>
                      <div className="form-row">
                        <span className="form-label">Unit:</span>
                        <select
                          className="form-select"
                          value={metricUnit}
                          onChange={(e) => setMetricUnit(e.target.value)}
                        >
                          <option value="Meter">Meter</option>
                          <option value="Centimeter">Centimeter</option>
                          <option value="Millimeter">Millimeter</option>
                          <option value="Kilometer">Kilometer</option>
                        </select>
                      </div>
                    </div>
                  ) : (
                    <div className="form-grid-2">
                      <div className="form-row">
                        <span className="form-label">Feet:</span>
                        <input
                          type="number"
                          className="form-input"
                          value={imperialFeet}
                          onChange={(e) => setImperialFeet(e.target.value)}
                          required
                        />
                      </div>
                      <div className="form-row">
                        <span className="form-label">Inches:</span>
                        <div className="input-unit-wrapper">
                          <input
                            type="number"
                            step="any"
                            className="form-input"
                            value={imperialInches}
                            onChange={(e) => setImperialInches(e.target.value)}
                            required
                          />
                          <span className="unit-tag">in</span>
                        </div>
                      </div>
                    </div>
                  )}

                  {calibrationCandidate && (
                    <div className="calibration-instruction">
                      <strong>Calculated scale</strong>
                      <span>{calibrationCandidate.label}</span>
                      <span>Review the result, then apply it.</span>
                    </div>
                  )}

                  <button type="submit" className="btn btn-primary-blue" style={{ marginTop: "6px" }}>
                    {calibrationCandidate ? "Apply scale" : "Calculate scale"}
                  </button>
                </form>
              </div>
            </div>
          )}

          {/* Section 3: Tabs & Library Panel */}
          <div className="sidebar-section border-top-divider">
            <div className="tab-switcher">
              <button
                type="button"
                className={`tab-btn ${activeTab === "calibrate" ? "active" : ""}`}
                onClick={() => setActiveTab("calibrate")}
              >
                Scales Library
              </button>
              <button
                type="button"
                className={`tab-btn ${activeTab === "calculator" ? "active" : ""}`}
                onClick={() => setActiveTab("calculator")}
              >
                Scale Calculator
              </button>
            </div>

            {/* Tab Panel 1: Scales Library */}
            <div className={`tab-panel ${activeTab === "calibrate" ? "active" : ""}`}>
              <div className="scroll-list-container">
                {scalesList.length === 0 ? (
                  <div className="empty-state-text">No scales loaded.</div>
                ) : (
                  scalesList.map((scale) => (
                    <div
                      key={scale.label}
                      className={`scale-item ${scale.isSelected ? "active-selected" : ""}`}
                      onClick={() => handleSelectScale(scale)}
                    >
                      <div className="scale-item-left">
                        <div className="scale-item-icon-wrapper">
                          <svg className="scale-item-ruler-svg" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
                            <path stroke-linecap="round" stroke-linejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                          </svg>
                        </div>
                        <div className="scale-item-info">
                          <span className="scale-item-label">{scale.label}</span>
                          <span className="scale-item-val">{scale.value} ({scale.metricUnit})</span>
                        </div>
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                        {scale.isSelected && (
                          <div className="scale-item-badge-wrapper">
                            <svg className="scale-active-check-svg" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="#58d67c" stroke-width="3">
                              <path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7" />
                            </svg>
                          </div>
                        )}
                        {scale.isCustom && (
                          <button
                            type="button"
                            className="btn-scale-delete"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteCustomScale(scale.label);
                            }}
                            title="Delete custom scale"
                          >
                            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
                              <path stroke-linecap="round" stroke-linejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                            </svg>
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Tab Panel 2: Scale Calculator */}
            <div className={`tab-panel ${activeTab === "calculator" ? "active" : ""}`}>
              <form className="calibration-form" onSubmit={handleCalculatorSubmit}>
                <div className="form-row">
                  <span className="form-label">System Type:</span>
                  <div className="segment-toggle">
                    <button
                      type="button"
                      className={`segment-btn ${calcSystem === "METRIC" ? "active" : ""}`}
                      onClick={() => handleCalculatorSystemChange("METRIC")}
                    >
                      Metric
                    </button>
                    <button
                      type="button"
                      className={`segment-btn ${calcSystem === "IMPERIAL" ? "active" : ""}`}
                      onClick={() => handleCalculatorSystemChange("IMPERIAL")}
                    >
                      Imperial
                    </button>
                  </div>
                </div>

                <div className="form-row">
                  <span className="form-label">Quick Ratios:</span>
                  <div className="preset-pills">
                    {(calcSystem === "METRIC" ? metricPills : imperialPills).map((pill) => (
                      <button
                        key={pill.label}
                        type="button"
                        className={`pill-btn ${calcSelectedPill === pill.ratio ? "active" : ""}`}
                        onClick={() => handlePillClick(pill.ratio)}
                      >
                        {pill.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="form-grid-2">
                  <div className="form-row">
                    <span className="form-label">Sheet:</span>
                    <input
                      type="number"
                      step="any"
                      className="form-input"
                      value={calcSheet}
                      onChange={(e) => {
                        setCalcSheet(e.target.value);
                        setCalcSelectedPill(null);
                      }}
                      required
                    />
                    <span className="form-subtext">Value on paper</span>
                  </div>
                  <div className="form-row">
                    <span className="form-label">Actual:</span>
                    <input
                      type="number"
                      step="any"
                      className="form-input"
                      value={calcActual}
                      onChange={(e) => {
                        setCalcActual(e.target.value);
                        setCalcSelectedPill(null);
                      }}
                      required
                    />
                    <span className="form-subtext">Real world size</span>
                  </div>
                </div>

                <div className="form-grid-2">
                  <div className="form-row">
                    <span className="form-label">Target Unit:</span>
                    <select
                      className="form-select"
                      value={calcUnit}
                      onChange={(e) => setCalcUnit(e.target.value)}
                    >
                      {calcSystem === "METRIC" ? (
                        <>
                          <option value="Meter">Meter</option>
                          <option value="Centimeter">Centimeter</option>
                          <option value="Millimeter">Millimeter</option>
                          <option value="Decimeter">Decimeter</option>
                          <option value="Kilometer">Kilometer</option>
                        </>
                      ) : (
                        <>
                          <option value="Feet">Feet</option>
                          <option value="Inch">Inch</option>
                          <option value="Yard">Yard</option>
                          <option value="Mile">Mile</option>
                        </>
                      )}
                    </select>
                  </div>
                  <div className="form-row">
                    <span className="form-label">Precision:</span>
                    <select
                      className="form-select"
                      value={calcPrecision}
                      onChange={(e) => setCalcPrecision(e.target.value)}
                    >
                      <option value="0">0</option>
                      <option value="1">0.0</option>
                      <option value="2">0.00</option>
                      <option value="3">0.000</option>
                    </select>
                  </div>
                </div>

                <div className="form-actions-grid">
                  <button
                    type="button"
                    className="btn-secondary-outline"
                    onClick={handleRefreshScales}
                    title="Refresh scales snapshot"
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                      <polyline points="23 4 23 10 17 10"></polyline>
                      <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"></path>
                    </svg>
                    <span>Refresh</span>
                  </button>
                  <button type="submit" className="btn btn-primary-blue">
                    Apply Scale Ratio
                  </button>
                </div>
              </form>
            </div>
          </div>

          {/* Section 4: Document Presets */}
          <div className="sidebar-section border-top-divider">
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
          {/* Active Calibration Floating Info Banner */}
          <div className={`calibration-active-banner ${isCalibrating ? "visible" : ""}`}>
            <div className="spinner" style={{ width: "16px", height: "16px", borderWidth: "2px" }}></div>
            <span>Calibration Active: Pick 2 points of reference on viewport...</span>
          </div>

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
