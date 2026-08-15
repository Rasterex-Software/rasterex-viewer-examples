import { useEffect, useRef, useState } from "react";
import {
  createViewer,
  type CalibrationFinishedEvent,
  type CalibrationScaleCalculatedEvent,
  type MeasurementScale,
  type RasterexViewer,
  type ToolAction,
} from "@rasterex/viewer";

/**
 * SCALE AND CALIBRATION WORKFLOW
 * =================================
 *
 * This component deliberately keeps the complete workflow in one file so the
 * relationship between the Rasterex SDK, UI state, and rendered controls is
 * easy to follow in product documentation.
 *
 * Shared setup:
 *   1. Mount the viewer and open a drawing.
 *   2. Wait for `fileReady`, then request that file's scale snapshot.
 *   3. Treat the snapshot's selected scale as the source of truth.
 *   4. Enable measurement tools only after Canvas confirms an active scale.
 *
 * Manual scale flow (`mode === "add"`):
 *   1. Choose automatic or custom labeling.
 *   2. Choose Metric or Imperial; the choice reveals system-specific inputs.
 *   3. Optionally scope the scale to page ranges.
 *   4. Validate, add the scale, and read it back from Canvas for confirmation.
 *
 * Calibration flow (`mode === "calibrate"`):
 *   1. Start calibration and ask the user to pick a known line in the viewer.
 *   2. After `finished`, reveal inputs for its known real-world length.
 *   3. Calculate and show a read-only candidate scale for review.
 *   4. Apply the candidate, then use the returned snapshot as the new truth.
 *
 * UX rules:
 *   - Visible field labels stay adjacent to their controls; compact builders
 *     use explicit `aria-label` text for each otherwise-unlabeled input.
 *   - Progressive disclosure keeps irrelevant inputs out of the current step.
 *   - Status uses `aria-live`; errors use `role="alert"`.
 *   - Pending SDK work disables controls that could create competing requests.
 *   - Preview/review content appears before a scale can be committed.
 */

// -------------------------------------------------------------------------------------------------
// Configuration
// -------------------------------------------------------------------------------------------------

const DRAWING_URL = import.meta.env.VITE_DRAWING_URL ?? "https://res.cloudinary.com/dvgeew3bj/image/upload/v1779169700/Main_version_1.pdf_1_ifrgjq.pdf";
const DRAWING_DISPLAY_NAME = "Floor Plan.pdf";
const VIEWER_URL = import.meta.env.VITE_RASTEREX_VIEWER_URL;

// -------------------------------------------------------------------------------------------------
// UI model and display options
// -------------------------------------------------------------------------------------------------

type ScaleUiState =
  | "loading"
  | "ready"
  | "reading"
  | "editing"
  | "saving"
  | "calibrating"
  | "calculated"
  | "error";

type ScaleSystem = "METRIC" | "IMPERIAL";
type LabelMode = "automatic" | "custom";
type PageRangeMode = "all" | "specific";

const METRIC_UNITS = ["Millimeter", "Centimeter", "Decimeter", "Meter", "Kilometer"] as const;
const IMPERIAL_UNITS = ["Inch", "Feet"] as const;
const TOOL_ACTIONS: ToolAction[] = ["MEASURE_LENGTH", "MEASURE_AREA", "MEASURE_PATH"];
const METRIC_RATIO_PRESETS = ["1:1", "1:10", "1:20", "1:50", "1:64", "1:100", "1:200", "1:500"];
const IMPERIAL_RATIO_PRESETS = ["1/8\" = 1'-0\"", "1/16\" = 1'-0\"", "1/32\" = 1'-0\"", "1/64\" = 1'-0\"", "1/128\" = 1'-0\""];
const PRECISION_OPTIONS = [0, 1, 2, 3, 4, 8, 16, 32, 64, 128];
const UNIT_ABBREVIATIONS: Record<string, string> = {
  Millimeter: "mm",
  Centimeter: "cm",
  Decimeter: "dm",
  Meter: "m",
  Kilometer: "km",
  Inch: "in",
  Feet: "ft",
};

// -------------------------------------------------------------------------------------------------
// Pure parsing, validation, and display helpers
// -------------------------------------------------------------------------------------------------

function formatError(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

function parsePositiveNumber(value: string) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : null;
}

function parsePageRanges(value: string): [number, number][] | undefined {
  if (!value.trim()) return undefined;
  const ranges = value.split(",").map((part) => {
    const pieces = part.trim().split("-").map((item) => item.trim());
    const start = Number(pieces[0]);
    const end = Number(pieces[1] ?? pieces[0]);
    return [start, end] as [number, number];
  });
  if (ranges.some(([start, end]) => !Number.isInteger(start) || !Number.isInteger(end) || start < 1 || end < start)) {
    throw new Error("Page ranges must be positive, 1-based inclusive ranges such as 1-5, 9.");
  }
  return ranges;
}

function formatScaleLabel(left: string, right: string, unit: string) {
  const abbreviation = UNIT_ABBREVIATIONS[unit] ?? unit;
  return `${left} ${abbreviation} : ${right} ${abbreviation}`;
}

function formatScaleOption(scale: MeasurementScale) {
  return `${scale.label} · ${scale.metricUnit}`;
}

function formatPageRanges(pageRanges?: number[][]) {
  if (!pageRanges?.length) return "All pages";
  return pageRanges.map(([start, end]) => start === end ? `${start}` : `${start}–${end}`).join(", ");
}

function scaleMatches(scale: MeasurementScale, candidate: MeasurementScale) {
  return scale.label === candidate.label && scale.value === candidate.value && scale.metricUnit === candidate.metricUnit;
}

export default function MeasurementRasterexViewer({ onExit }: { onExit?: () => void }) {
  // SDK instances and request correlation values live in refs because event
  // callbacks must always see their latest values without causing rerenders.
  const hostRef = useRef<HTMLDivElement | null>(null);
  const viewerRef = useRef<RasterexViewer | null>(null);
  const activeFileIndexRef = useRef<number | null>(null);
  const calibrationRequestIdRef = useRef<string | null>(null);

  // Document, SDK lifecycle, and top-level feedback.
  const [scaleUiState, setScaleUiState] = useState<ScaleUiState>("loading");
  const [activeFileIndex, setActiveFileIndex] = useState<number | null>(null);
  const [scales, setScales] = useState<MeasurementScale[]>([]);
  const [selectedLabel, setSelectedLabel] = useState<string | null>(null);
  const [status, setStatus] = useState("Loading viewer");
  const [error, setError] = useState<string | null>(null);
  const [documentUrl, setDocumentUrl] = useState(DRAWING_URL);
  const [selectedTool, setSelectedTool] = useState<ToolAction | null>(null);

  // Sidebar navigation and progressive-disclosure controls.
  const [mode, setMode] = useState<"add" | "calibrate">("add");
  const [pageRangesOpen, setPageRangesOpen] = useState(false);
  const [scaleSelectorOpen, setScaleSelectorOpen] = useState(false);
  const [labelMode, setLabelMode] = useState<LabelMode>("automatic");
  const [customLabel, setCustomLabel] = useState("");
  const [pageRangeMode, setPageRangeMode] = useState<PageRangeMode>("all");

  // Manual scale form. Metric and Imperial values remain separate so switching
  // systems does not destroy values the user already entered.
  const [ratioLeft, setRatioLeft] = useState("1");
  const [ratioRight, setRatioRight] = useState("10");
  const [system, setSystem] = useState<ScaleSystem>("METRIC");
  const [metricUnit, setMetricUnit] = useState<string>("Meter");
  const [dimPrecision, setDimPrecision] = useState(2);
  const [pageRangesText, setPageRangesText] = useState("");
  const [imperialNumerator, setImperialNumerator] = useState("1");
  const [imperialDenominator, setImperialDenominator] = useState("8");
  const [imperialRealDistance, setImperialRealDistance] = useState("1");
  const [imperialPrecision, setImperialPrecision] = useState(32);

  // Calibration is staged: request -> measured line -> candidate -> applied.
  const [calibrationRequestId, setCalibrationRequestId] = useState<string | null>(null);
  const [calibrationMeasuredLength, setCalibrationMeasuredLength] = useState<string | number | null>(null);
  const [calibrationCandidate, setCalibrationCandidate] = useState<MeasurementScale | null>(null);
  const [calibrationSystem, setCalibrationSystem] = useState<ScaleSystem>("METRIC");
  const [calibrationUnit, setCalibrationUnit] = useState("Meter");
  const [calibrationKnownMetric, setCalibrationKnownMetric] = useState("10");
  const [calibrationFeet, setCalibrationFeet] = useState("0");
  const [calibrationInches, setCalibrationInches] = useState("0");
  const [calibrationPrecision, setCalibrationPrecision] = useState(2);

  // -------------------------------------------------------------------------------------------------
  // Viewer lifecycle and SDK event bridge
  // -------------------------------------------------------------------------------------------------

  useEffect(() => {
    let disposed = false;
    const host = hostRef.current;
    if (!host) {
      setScaleUiState("error");
      setError("Viewer container is unavailable.");
      return;
    }

    const viewer = createViewer({ container: host, ...(VIEWER_URL ? { viewerUrl: VIEWER_URL } : {}) });
    viewerRef.current = viewer;

    const unsubscribeSnapshot = viewer.measurements.scale.on("snapshot", (snapshot) => {
      if (disposed) return;
      if (typeof snapshot.fileIndex === "number" && activeFileIndexRef.current !== null && snapshot.fileIndex !== activeFileIndexRef.current) return;
      setScales(snapshot.scales);
      const selectedScale = snapshot.scales.find((scale) => scale.isSelected);
      const nextSelectedLabel = snapshot.selectedLabel ?? selectedScale?.label ?? null;
      setSelectedLabel(nextSelectedLabel);
      setError(null);
      setScaleUiState("ready");
      setStatus(nextSelectedLabel ? "Scale available" : "No scale configured");
    });

    const unsubscribeFileReady = viewer.documents.on("fileReady", (event) => {
      if (disposed) return;
      const fileIndex = event.fileIndex ?? 0;
      if (calibrationRequestIdRef.current) {
        viewer.measurements.calibration.cancel({ requestId: calibrationRequestIdRef.current });
        calibrationRequestIdRef.current = null;
      }
      setCalibrationRequestId(null);
      setCalibrationCandidate(null);
      setCalibrationMeasuredLength(null);
      activeFileIndexRef.current = fileIndex;
      setActiveFileIndex(fileIndex);
      setScales([]);
      setSelectedLabel(null);
      setError(null);
      setScaleUiState("reading");
      setStatus("Reading current scale…");
      viewer.measurements.scale.request({ fileIndex });
    });

    const unsubscribeFileFailed = viewer.documents.on("fileLoadFailed", (event) => {
      if (disposed) return;
      calibrationRequestIdRef.current = null;
      setCalibrationRequestId(null);
      setCalibrationCandidate(null);
      setCalibrationMeasuredLength(null);
      activeFileIndexRef.current = null;
      setActiveFileIndex(null);
      setScales([]);
      setSelectedLabel(null);
      setScaleUiState("error");
      setError(`Document failed to load (${event.reason}).`);
      setStatus("Document unavailable");
    });

    const unsubscribeCalibrationFinished = viewer.measurements.calibration.on("finished", (event: CalibrationFinishedEvent) => {
      if (disposed || !event.isFinished) return;
      setCalibrationRequestId((current) => event.requestId ?? current);
      if (event.requestId) calibrationRequestIdRef.current = event.requestId;
      setCalibrationMeasuredLength(event.measuredLength ?? null);
      setScaleUiState("calibrating");
      setStatus("Reference picked. Enter the known real-world length.");
    });

    const unsubscribeCalibrationCalculated = viewer.measurements.calibration.on("scaleCalculated", (event: CalibrationScaleCalculatedEvent) => {
      if (disposed) return;
      setCalibrationCandidate(event.scale);
      setScaleUiState("calculated");
      setStatus(`Candidate scale: ${event.scale.label}`);
    });

    async function initialize() {
      try {
        await viewer.mount();
        await viewer.ready();
        if (disposed) return;
        if (!DRAWING_URL) {
          setScaleUiState("error");
          setError("Configure VITE_DRAWING_URL or enter a drawing URL.");
          setStatus("Viewer ready");
          return;
        }
        await viewer.documents.open({ url: DRAWING_URL, displayName: DRAWING_DISPLAY_NAME });
      } catch (initializationError) {
        if (disposed) return;
        setScaleUiState("error");
        setError(formatError(initializationError, "Viewer initialization failed."));
        setStatus("Viewer error");
      }
    }

    void initialize();

    return () => {
      disposed = true;
      unsubscribeSnapshot();
      unsubscribeFileReady();
      unsubscribeFileFailed();
      unsubscribeCalibrationFinished();
      unsubscribeCalibrationCalculated();
      activeFileIndexRef.current = null;
      calibrationRequestIdRef.current = null;
      viewer.destroy();
      viewerRef.current = null;
    };
  }, []);

  // -------------------------------------------------------------------------------------------------
  // Document and scale synchronization actions
  // -------------------------------------------------------------------------------------------------

  const openDocument = async () => {
    const viewer = viewerRef.current;
    const url = documentUrl.trim();
    if (!viewer || !url) {
      setScaleUiState("error");
      setError("Enter a drawing URL before opening a document.");
      return;
    }
    setError(null);
    setScaleUiState("loading");
    setStatus("Opening document…");
    try {
      await viewer.documents.open({ url, displayName: DRAWING_DISPLAY_NAME });
    } catch (openError) {
      setScaleUiState("error");
      setError(formatError(openError, "Document open failed."));
      setStatus("Document error");
    }
  };

  const readCurrentScale = async () => {
    const viewer = viewerRef.current;
    if (!viewer || activeFileIndex === null) return;
    setError(null);
    setScaleUiState("reading");
    setStatus("Reading current scale…");
    try {
      const snapshot = await viewer.measurements.scale.get({ fileIndex: activeFileIndex, timeoutMs: 10000 });
      setScales(snapshot.scales);
      const nextSelectedLabel = snapshot.selectedLabel ?? snapshot.scales.find((scale) => scale.isSelected)?.label ?? null;
      setSelectedLabel(nextSelectedLabel);
      setScaleUiState("ready");
      setStatus(nextSelectedLabel ? "Scale available" : "No scale configured");
    } catch (readError) {
      setScaleUiState("error");
      setError(formatError(readError, "Scale request timed out."));
      setStatus("Scale read failed");
    }
  };

  const enableTool = async (action: ToolAction | null) => {
    const viewer = viewerRef.current;
    if (!viewer || activeFileIndex === null || !selectedLabel) {
      setError("A confirmed active scale is required before using measurement tools.");
      setScaleUiState("error");
      return;
    }
    try {
      viewer.tools.clear();
      if (!action) {
        setSelectedTool(null);
        setStatus("Measurement tool cleared");
        return;
      }
      const result = await viewer.tools.set({ group: "measurement", action, enabled: true });
      if (!result.success) throw new Error(result.error ?? "Measurement tool failed.");
      setSelectedTool(action);
      setStatus(`Tool enabled: ${action}`);
    } catch (toolError) {
      setScaleUiState("error");
      setError(formatError(toolError, "Measurement tool failed."));
    }
  };

  // -------------------------------------------------------------------------------------------------
  // Manual scale flow: validate -> add -> confirm returned snapshot
  // -------------------------------------------------------------------------------------------------

  const validateManualScale = (): MeasurementScale => {
    const left = parsePositiveNumber(ratioLeft);
    const right = parsePositiveNumber(ratioRight);
    if (left === null || right === null) throw new Error("Ratio values must be valid finite numbers greater than zero.");
    if (!Number.isInteger(dimPrecision) || dimPrecision < 0) throw new Error("Precision must be a non-negative integer.");
    const pageRanges = pageRangeMode === "specific" ? parsePageRanges(pageRangesText) : undefined;
    const makeLabel = (automaticLabel: string) => {
      if (labelMode === "custom") return customLabel.trim() || automaticLabel;
      return automaticLabel;
    };
    if (system === "METRIC") {
      const label = makeLabel(formatScaleLabel(ratioLeft, ratioRight, metricUnit));
      if (!label.trim()) throw new Error("A valid scale label could not be generated.");
      return {
        label,
        value: `${ratioLeft}:${ratioRight}`,
        metric: "METRIC",
        metricUnit,
        dimPrecision,
        isSelected: true,
        ...(pageRanges ? { pageRanges } : {}),
      };
    }
    const numerator = parsePositiveNumber(imperialNumerator);
    const denominator = parsePositiveNumber(imperialDenominator);
    if (numerator === null || denominator === null) throw new Error("Imperial numerator and denominator must be positive numbers.");
    if (denominator === 0) throw new Error("Imperial denominator must not be zero.");
    const realDistance = parsePositiveNumber(imperialRealDistance);
    if (realDistance === null) throw new Error("Real-world distance must be greater than zero.");
    if (!Number.isInteger(imperialPrecision) || imperialPrecision < 0) throw new Error("Fractional precision must be a non-negative integer.");
    const realInches = metricUnit === "Feet" ? realDistance * 12 : realDistance;
    const denominatorValue = realInches * denominator / numerator;
    const displayValue = `1:${Number.isInteger(denominatorValue) ? denominatorValue : denominatorValue.toFixed(imperialPrecision)}`;
    const label = makeLabel(`${numerator}/${denominator} inch = ${realDistance} ${metricUnit.toLowerCase()}`);
    return {
      label,
      value: displayValue,
      metric: "IMPERIAL",
      metricUnit,
      dimPrecision: imperialPrecision,
      isSelected: true,
      imperialNumerator: numerator,
      imperialDenominator: denominator,
      ...(pageRanges ? { pageRanges } : {}),
    };
  };

  const addScale = async () => {
    const viewer = viewerRef.current;
    if (!viewer || activeFileIndex === null) return;
    try {
      const scale = validateManualScale();
      setError(null);
      setScaleUiState("saving");
      setStatus("Saving scale…");
      viewer.measurements.scale.add({ fileIndex: activeFileIndex, scale });
      const snapshot = await viewer.measurements.scale.get({ fileIndex: activeFileIndex, timeoutMs: 10000 });
      if (!snapshot.scales.some((item) => scaleMatches(item, scale))) {
        throw new Error("Scale was sent, but Canvas did not confirm it in the returned snapshot.");
      }
      setScales(snapshot.scales);
      setSelectedLabel(snapshot.selectedLabel ?? snapshot.scales.find((scale) => scale.isSelected)?.label ?? null);
      setScaleUiState("ready");
      setStatus("Scale saved");
    } catch (saveError) {
      setScaleUiState("error");
      setError(formatError(saveError, "Scale could not be saved."));
      setStatus("Scale save failed");
    }
  };

  const activateScale = async (scale: MeasurementScale) => {
    const viewer = viewerRef.current;
    if (!viewer || activeFileIndex === null || scale.isSelected) {
      setScaleSelectorOpen(false);
      return;
    }
    try {
      setScaleSelectorOpen(false);
      setScaleUiState("saving");
      setStatus("Applying scale…");
      viewer.measurements.scale.add({ fileIndex: activeFileIndex, scale: { ...scale, isSelected: true } });
      const snapshot = await viewer.measurements.scale.get({ fileIndex: activeFileIndex, timeoutMs: 10000 });
      const confirmed = snapshot.selectedLabel === scale.label || snapshot.scales.some((item) => item.label === scale.label && item.isSelected);
      if (!confirmed) throw new Error("Canvas did not confirm the selected scale.");
      setScales(snapshot.scales);
      setSelectedLabel(snapshot.selectedLabel ?? scale.label);
      setScaleUiState("ready");
      setStatus(`Active scale: ${snapshot.selectedLabel ?? scale.label}`);
    } catch (activationError) {
      setScaleUiState("error");
      setError(formatError(activationError, "Scale could not be activated."));
      setStatus("Scale activation failed");
    }
  };

  // -------------------------------------------------------------------------------------------------
  // Calibration flow: pick reference -> calculate candidate -> review -> apply
  // -------------------------------------------------------------------------------------------------

  const startCalibration = () => {
    const viewer = viewerRef.current;
    if (!viewer || activeFileIndex === null) {
      setError("Open a document before starting calibration.");
      return;
    }
    try {
      const requestId = viewer.measurements.calibration.start({ fileIndex: activeFileIndex });
      calibrationRequestIdRef.current = requestId;
      setCalibrationRequestId(requestId);
      setCalibrationMeasuredLength(null);
      setCalibrationCandidate(null);
      setScaleUiState("calibrating");
      setStatus("Pick a reference line in the viewer");
      setError(null);
    } catch (calibrationError) {
      setScaleUiState("error");
      setError(formatError(calibrationError, "Calibration could not start."));
    }
  };

  const calculateCalibration = async () => {
    const viewer = viewerRef.current;
    if (!viewer || activeFileIndex === null || !calibrationRequestId || calibrationMeasuredLength === null) return;
    try {
      setScaleUiState("calibrating");
      setStatus("Calculating candidate scale…");
      const knownMetric = parsePositiveNumber(calibrationKnownMetric);
      const feet = Number(calibrationFeet || 0);
      const inches = Number(calibrationInches || 0);
      if (!Number.isInteger(calibrationPrecision) || calibrationPrecision < 0) throw new Error("Precision must be a whole number.");
      if (calibrationSystem === "METRIC" && knownMetric === null) throw new Error("Enter a positive known real-world length.");
      if (calibrationSystem === "IMPERIAL" && (!Number.isFinite(feet) || !Number.isFinite(inches) || feet < 0 || inches < 0 || (feet === 0 && inches === 0))) {
        throw new Error("Enter a positive imperial length using feet or inches.");
      }
      const metricLength = knownMetric;
      const candidate = calibrationSystem === "METRIC"
        ? await viewer.measurements.calibration.calculate({
          requestId: calibrationRequestId,
          fileIndex: activeFileIndex,
          measurementSystem: 1,
          metricUnit: calibrationUnit,
          calibrateCorrectionMetricValue: metricLength ?? 0,
          dimPrecision: calibrationPrecision,
          timeoutMs: 10000,
        })
        : await viewer.measurements.calibration.calculate({
          requestId: calibrationRequestId,
          fileIndex: activeFileIndex,
          measurementSystem: 2,
          metricUnit: calibrationUnit,
          feet,
          inches,
          dimPrecision: calibrationPrecision,
          timeoutMs: 10000,
        });
      setCalibrationCandidate(candidate.scale);
      setScaleUiState("calculated");
      setStatus(`Candidate scale: ${candidate.scale.label}`);
    } catch (calculationError) {
      setScaleUiState("error");
      setError(formatError(calculationError, "Calibration calculation failed."));
      setStatus("Calibration failed");
    }
  };

  const applyCalibration = async () => {
    const viewer = viewerRef.current;
    if (!viewer || activeFileIndex === null || !calibrationRequestId || !calibrationCandidate) return;
    try {
      setScaleUiState("saving");
      setStatus("Applying calibrated scale…");
      // The installed SDK's CalibrationApplyOptions correlates via requestId;
      // fileIndex is intentionally not sent because the SDK does not accept it.
      const snapshot = await viewer.measurements.calibration.apply({ requestId: calibrationRequestId, timeoutMs: 10000 });
      setScales(snapshot.scales);
      setSelectedLabel(snapshot.selectedLabel ?? snapshot.scales.find((scale) => scale.isSelected)?.label ?? null);
      setCalibrationRequestId(null);
      calibrationRequestIdRef.current = null;
      setCalibrationCandidate(null);
      setCalibrationMeasuredLength(null);
      setScaleUiState("ready");
      setStatus("Calibrated scale applied");
    } catch (applyError) {
      setScaleUiState("error");
      setError(formatError(applyError, "Calibrated scale could not be applied."));
      setStatus("Calibration apply failed");
    }
  };

  const cancelCalibration = () => {
    const viewer = viewerRef.current;
    if (viewer && calibrationRequestId) viewer.measurements.calibration.cancel({ requestId: calibrationRequestId });
    calibrationRequestIdRef.current = null;
    setCalibrationRequestId(null);
    setCalibrationCandidate(null);
    setCalibrationMeasuredLength(null);
    setScaleUiState("ready");
    setStatus("Calibration cancelled");
    setError(null);
  };

  // -------------------------------------------------------------------------------------------------
  // Derived UI permissions and form reset
  // -------------------------------------------------------------------------------------------------

  const hasActiveScale = activeFileIndex !== null && selectedLabel !== null;
  const isPending = ["loading", "reading", "saving", "calibrating"].includes(scaleUiState);
  const isScaleFormEnabled = activeFileIndex !== null && !isPending;
  const markEditing = () => {
    if (activeFileIndex !== null && !isPending) {
      setScaleUiState("editing");
      setError(null);
    }
  };

  const resetScaleForm = () => {
    setLabelMode("automatic");
    setCustomLabel("");
    setSystem("METRIC");
    setMetricUnit("Meter");
    setRatioLeft("1");
    setRatioRight("10");
    setDimPrecision(2);
    setImperialNumerator("1");
    setImperialDenominator("8");
    setImperialRealDistance("1");
    setImperialPrecision(32);
    setPageRangeMode("all");
    setPageRangesText("");
    setPageRangesOpen(false);
    setError(null);
    setScaleUiState(activeFileIndex === null ? "loading" : "ready");
    setStatus("Scale form reset");
  };

  // -------------------------------------------------------------------------------------------------
  // UI composition
  //   Header: document, active scale, and measurement tool controls.
  //   Sidebar: manual scale form or the four-step calibration workflow.
  //   Main: Rasterex viewer host where the drawing and picked line are shown.
  // -------------------------------------------------------------------------------------------------

  return (
    <div className="measurement-shell">
      {/* Global context: document controls, selected scale, and measurement tools. */}
      <header className="measurement-topbar">
        <div className="topbar-main-row">
          <button className="measurement-back-button" type="button" onClick={onExit} disabled={!onExit} aria-label="Back to demo selector">← Back</button>
          <div className="measurement-header">
            <p className="measurement-eyebrow">Document review</p>
            <h2>Scale &amp; Calibration</h2>
          </div>
          <details className="topbar-document">
            <summary>File</summary>
            <div>
              <label htmlFor="doc-url">Drawing URL</label>
              <input id="doc-url" type="url" value={documentUrl} onChange={(event) => setDocumentUrl(event.currentTarget.value)} placeholder="Drawing URL" />
              <button className="button-secondary" type="button" onClick={() => void openDocument()} disabled={isPending || !documentUrl.trim()}>Reload</button>
            </div>
          </details>
          <div className="topbar-file-name" title={DRAWING_DISPLAY_NAME}>{DRAWING_DISPLAY_NAME}</div>
          <div className="topbar-status-dot" data-ready={activeFileIndex !== null} aria-label={activeFileIndex !== null ? "Document ready" : "Document not ready"} />
          <div className="topbar-main-actions">
            <button type="button" onClick={() => void readCurrentScale()} disabled={activeFileIndex === null || isPending}>Refresh scales</button>
          </div>
        </div>
        <div className="topbar-command-row">
          <div className="topbar-group-label">Scale</div>
          <div className="topbar-scale">
            <button id="active-scale-selector" type="button" aria-haspopup="listbox" aria-expanded={scaleSelectorOpen} onClick={() => setScaleSelectorOpen((open) => !open)} disabled={activeFileIndex === null}>
              {selectedLabel ?? "No scale configured"} <span aria-hidden="true">▾</span>
            </button>
            {scaleSelectorOpen && <div className="scales-list topbar-scale-list" role="listbox" aria-label="Available measurement scales">
              {scales.length === 0 && <p className="muted">No scale configured</p>}
              {scales.map((scale, index) => (
                <div key={`${scale.label}-${index}`} role="option" tabIndex={0} aria-selected={scale.isSelected} className={`scale-row ${scale.isSelected ? "selected" : ""}`} onClick={() => void activateScale(scale)} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") void activateScale(scale); }}>
                  <div className="scale-info"><div className="scale-label">{scale.isSelected ? "✓ " : ""}{scale.label}</div><div className="scale-value muted">{formatScaleOption(scale)} · Precision {scale.dimPrecision}</div><div className="scale-value muted">{scale.isGlobal ? "Global" : `Pages ${formatPageRanges(scale.pageRanges)}`}</div></div>
                  {scale.isSelected && <span className="scale-badge">Selected</span>}
                </div>
              ))}
            </div>}
          </div>
          <div className="topbar-divider" />
          <div className="topbar-group-label">Measure</div>
          <div className="topbar-tools" aria-label="Measurement tools">
            {TOOL_ACTIONS.map((action) => <button key={action} type="button" className={selectedTool === action ? "active" : ""} onClick={() => void enableTool(action)} disabled={!hasActiveScale || isPending}>{action.replace("MEASURE_", "")}</button>)}
            <button type="button" onClick={() => void enableTool(null)} disabled={!hasActiveScale || isPending}>Clear</button>
          </div>
        </div>
      </header>

      <div className="measurement-workspace">
        {/*
         * The sidebar is the workflow controller. Its status and error regions
         * remain visible while the tab panel progressively reveals each step.
         */}
        <aside className="measurement-sidebar panel panel-controls">
          <div className="sidebar-heading"><div><p className="measurement-eyebrow">Scale settings</p><h3>{mode === "add" ? "Create a scale" : "Calibrate a scale"}</h3></div><button className="icon-button" type="button" onClick={() => void readCurrentScale()} disabled={activeFileIndex === null || isPending} aria-label="Refresh scales">↻</button></div>
          <p aria-live="polite" className="sidebar-status">{status}</p>
          {error && <p role="alert" className="error">{error}</p>}
          <div className="scale-panel">
            {/* Primary decision: enter a known scale or derive one from the drawing. */}
            <div className="scale-tabs" role="tablist" aria-label="Scale operation">
              <button type="button" role="tab" aria-selected={mode === "add"} className={mode === "add" ? "active" : ""} onClick={() => { setMode("add"); markEditing(); }}>Add scale</button>
              <button type="button" role="tab" aria-selected={mode === "calibrate"} className={mode === "calibrate" ? "active" : ""} onClick={() => setMode("calibrate")}>Calibrate</button>
            </div>

            {mode === "add" ? (
              <div role="tabpanel">
                {/* Label choice is first because this is how users identify a saved scale later. */}
              <div className="generated-label-field">
                <label htmlFor="generated-scale-label">Scale label</label>
                <select id="label-mode" value={labelMode} onChange={(event) => { setLabelMode(event.currentTarget.value as LabelMode); markEditing(); }} disabled={!isScaleFormEnabled}>
                  <option value="automatic">Automatic label</option>
                  <option value="custom">Custom label</option>
                </select>
                {labelMode === "custom" && <>
                  <input id="custom-scale-label" type="text" value={customLabel} onChange={(event) => { setCustomLabel(event.currentTarget.value); markEditing(); }} placeholder="e.g. Site plan 1:100" disabled={!isScaleFormEnabled} />
                  <div className="custom-label-builder" aria-label="Custom scale label builder">
                    <input aria-label="Custom label left value" inputMode="decimal" value={ratioLeft} onChange={(event) => { setRatioLeft(event.currentTarget.value); markEditing(); }} disabled={!isScaleFormEnabled} />
                    <span className="scale-unit-token">{UNIT_ABBREVIATIONS[metricUnit] ?? metricUnit}</span>
                    <span>:</span>
                    <input aria-label="Custom label right value" inputMode="decimal" value={ratioRight} onChange={(event) => { setRatioRight(event.currentTarget.value); markEditing(); }} disabled={!isScaleFormEnabled} />
                    <span className="scale-unit-token">{UNIT_ABBREVIATIONS[metricUnit] ?? metricUnit}</span>
                  </div>
                  <p className="muted">Custom label format: <strong>[value] [unit] : [value] [unit]</strong></p>
                </>}
                <output id="generated-scale-label" aria-live="polite">
                  {labelMode === "custom" && customLabel.trim()
                    ? customLabel.trim()
                    : system === "METRIC"
                      ? formatScaleLabel(ratioLeft, ratioRight, metricUnit)
                      : `${imperialNumerator}/${imperialDenominator} inch = ${imperialRealDistance} ${metricUnit.toLowerCase()}`}
                </output>
                <p className="muted">Use automatic labeling for a generated ratio, or enter a label that is easy to recognize later.</p>
              </div>
              {/* Measurement system controls which ratio fields and units are relevant. */}
              <div className="scale-setting-row">
                <span>Measurement system</span>
                <div className="segmented-control" role="group" aria-label="Measurement system">
                  <button type="button" className={system === "METRIC" ? "active" : ""} aria-pressed={system === "METRIC"} onClick={() => { setSystem("METRIC"); setMetricUnit("Meter"); markEditing(); }} disabled={!isScaleFormEnabled}>Metric</button>
                  <button type="button" className={system === "IMPERIAL" ? "active" : ""} aria-pressed={system === "IMPERIAL"} onClick={() => { setSystem("IMPERIAL"); setMetricUnit("Feet"); markEditing(); }} disabled={!isScaleFormEnabled}>Imperial</button>
                </div>
              </div>
              {system === "METRIC" ? (
                <>
                  <p className="muted">Use a metric drawing ratio such as 1 m : 10 m.</p>
                  <div className="preset-strip" aria-label="Metric scale presets">
                    {METRIC_RATIO_PRESETS.map((preset) => <button key={preset} type="button" className="button-quiet" onClick={() => { const [left, right] = preset.split(":"); setRatioLeft(left); setRatioRight(right); markEditing(); }} disabled={!isScaleFormEnabled}>{preset}</button>)}
                  </div>
                  <label htmlFor="metric-unit">Unit</label>
                  <select id="metric-unit" value={metricUnit} onChange={(event) => { setMetricUnit(event.currentTarget.value); markEditing(); }} disabled={!isScaleFormEnabled}>
                    {METRIC_UNITS.map((unit) => <option key={unit}>{unit}</option>)}
                  </select>
                  <label htmlFor="dim-precision">Decimal precision</label>
                  <select id="dim-precision" value={dimPrecision} onChange={(event) => { setDimPrecision(Number(event.currentTarget.value)); markEditing(); }} disabled={!isScaleFormEnabled}>
                    {PRECISION_OPTIONS.map((precision) => <option key={precision} value={precision}>{precision}</option>)}
                  </select>
                  <p>Preview: {formatScaleLabel(ratioLeft, ratioRight, metricUnit)}</p>
                </>
              ) : (
                <>
                  <p className="muted">Use architectural notation such as 1/8&quot; = 1&apos;-0&quot;.</p>
                  <p className="muted">Numerator is the top of the drawing fraction; denominator is the bottom.</p>
                  <div className="preset-strip" aria-label="Imperial scale presets">
                    {IMPERIAL_RATIO_PRESETS.map((preset) => <button key={preset} type="button" className="button-quiet" onClick={() => { const match = preset.match(/1\/(\d+)/); if (match) { setImperialNumerator("1"); setImperialDenominator(match[1]); setImperialRealDistance("1"); setMetricUnit("Feet"); setLabelMode("automatic"); markEditing(); } }} disabled={!isScaleFormEnabled}>{preset}</button>)}
                  </div>
                  <label htmlFor="imperial-numerator">Numerator</label>
                  <input id="imperial-numerator" type="number" min="1" step="1" value={imperialNumerator} onChange={(event) => { setImperialNumerator(event.currentTarget.value); markEditing(); }} disabled={!isScaleFormEnabled} />
                  <label htmlFor="imperial-denominator">Denominator</label>
                  <input id="imperial-denominator" type="number" min="1" step="1" value={imperialDenominator} onChange={(event) => { setImperialDenominator(event.currentTarget.value); markEditing(); }} disabled={!isScaleFormEnabled} />
                  <label htmlFor="imperial-distance">Real-world distance</label>
                  <input id="imperial-distance" type="number" min="0" step="any" value={imperialRealDistance} onChange={(event) => { setImperialRealDistance(event.currentTarget.value); markEditing(); }} disabled={!isScaleFormEnabled} />
                  <label htmlFor="imperial-unit">Unit</label>
                  <select id="imperial-unit" value={metricUnit} onChange={(event) => { setMetricUnit(event.currentTarget.value); markEditing(); }} disabled={!isScaleFormEnabled}>
                    {IMPERIAL_UNITS.map((unit) => <option key={unit}>{unit}</option>)}
                  </select>
                  <label htmlFor="imperial-precision">Fractional precision</label>
                  <select id="imperial-precision" value={imperialPrecision} onChange={(event) => { setImperialPrecision(Number(event.currentTarget.value)); markEditing(); }} disabled={!isScaleFormEnabled}>
                    {PRECISION_OPTIONS.map((precision) => <option key={precision} value={precision}>{precision}</option>)}
                  </select>
                  <p>Preview: {imperialNumerator}/{imperialDenominator}&quot; = {imperialRealDistance} {metricUnit === "Feet" ? "ft" : "in"}</p>
                </>
              )}
              {/* Page scope is optional, so it stays behind an advanced-options disclosure. */}
              <button type="button" aria-expanded={pageRangesOpen} aria-controls="page-ranges-panel" onClick={() => setPageRangesOpen((open) => !open)} disabled={!isScaleFormEnabled}>Advanced options · Page ranges</button>
              {pageRangesOpen && <div id="page-ranges-panel">
                <label htmlFor="page-range-mode">Apply this scale to</label>
                <select id="page-range-mode" value={pageRangeMode} onChange={(event) => { setPageRangeMode(event.currentTarget.value as PageRangeMode); markEditing(); }} disabled={!isScaleFormEnabled}>
                  <option value="all">All pages</option>
                  <option value="specific">Specific pages</option>
                </select>
                {pageRangeMode === "specific" && <>
                <label htmlFor="page-ranges">1-based inclusive ranges</label>
                <input id="page-ranges" placeholder="1-5, 9" value={pageRangesText} onChange={(event) => { setPageRangesText(event.currentTarget.value); markEditing(); }} disabled={!isScaleFormEnabled} />
                <p className="muted">Ranges are 1-based and inclusive. Example: 1-5, 9.</p>
                </>}
              </div>}
              <div className="scale-actions">
                <button className="button-primary" type="button" onClick={() => void addScale()} disabled={!isScaleFormEnabled}>Add scale</button>
                <button className="button-secondary" type="button" onClick={resetScaleForm} disabled={!isScaleFormEnabled}>Reset form</button>
              </div>
              </div>
            ) : (
              <div className="calibration-panel" role="tabpanel">
                {/* The stepper keeps the full journey visible as individual stages unlock. */}
                <p className="calibration-stepper" aria-label="Calibration steps">
                  ① Pick line → ② Enter real length → ③ Review → ④ Apply
                </p>

                {/* Step 1a: no request exists yet, so explain and start line picking. */}
                {!calibrationRequestId && calibrationMeasuredLength === null && !calibrationCandidate && (
                  <>
                    <p>Pick a line in the drawing whose real-world length is known.</p>
                    <button
                      type="button"
                      onClick={startCalibration}
                      disabled={activeFileIndex === null || !!calibrationRequestId || isPending}
                    >
                      1. Start calibration
                    </button>
                  </>
                )}

                {/* Step 1b: the SDK tool is active; direct attention to the viewer canvas. */}
                {calibrationRequestId && calibrationMeasuredLength === null && (
                  <>
                    <p>Pick a reference line in the drawing. Click its start and end points.</p>
                    <p className="muted">Calibration tool active…</p>
                  </>
                )}

                {calibrationRequestId && (
                  <button type="button" onClick={cancelCalibration}>Cancel</button>
                )}

                {calibrationMeasuredLength !== null && (
                  <p>Measured length: <strong>{calibrationMeasuredLength}</strong></p>
                )}

                {/* Step 2: line picking succeeded, so collect its known real-world length. */}
                {calibrationMeasuredLength !== null && (
                  <>
                    <p><strong>Reference line selected</strong></p>

                    <label htmlFor="calibration-system">System</label>
                    <select
                      id="calibration-system"
                      value={calibrationSystem}
                      onChange={(event) => {
                        const next = event.currentTarget.value as ScaleSystem;
                        setCalibrationSystem(next);
                        setCalibrationUnit(next === "METRIC" ? "Meter" : "Feet");
                      }}
                      disabled={!!calibrationCandidate}
                    >
                      <option value="METRIC">Metric</option>
                      <option value="IMPERIAL">Imperial</option>
                    </select>

                    <label htmlFor="calibration-unit">Unit</label>
                    <select
                      id="calibration-unit"
                      value={calibrationUnit}
                      onChange={(event) => setCalibrationUnit(event.currentTarget.value)}
                      disabled={!!calibrationCandidate}
                    >
                      {(calibrationSystem === "METRIC" ? METRIC_UNITS : IMPERIAL_UNITS).map((unit) => (
                        <option key={unit}>{unit}</option>
                      ))}
                    </select>

                    {/* Only show inputs meaningful to the selected measurement system. */}
                    {calibrationSystem === "METRIC" ? (
                      <>
                        <label htmlFor="known-metric-length">Known real-world length</label>
                        <input
                          id="known-metric-length"
                          type="number"
                          min="0"
                          step="any"
                          value={calibrationKnownMetric}
                          onChange={(event) => setCalibrationKnownMetric(event.currentTarget.value)}
                          disabled={!!calibrationCandidate}
                        />
                        <label htmlFor="calibration-precision">Decimal precision</label>
                        <input
                          id="calibration-precision"
                          type="number"
                          min="0"
                          step="1"
                          value={calibrationPrecision}
                          onChange={(event) => setCalibrationPrecision(Number(event.currentTarget.value))}
                          disabled={!!calibrationCandidate}
                        />
                      </>
                    ) : (
                      <div className="scale-input-row">
                        <label htmlFor="calibration-feet">Feet</label>
                        <input
                          id="calibration-feet"
                          type="number"
                          min="0"
                          step="any"
                          value={calibrationFeet}
                          onChange={(event) => setCalibrationFeet(event.currentTarget.value)}
                          disabled={!!calibrationCandidate}
                        />
                        <label htmlFor="calibration-inches">Inches</label>
                        <input
                          id="calibration-inches"
                          type="number"
                          min="0"
                          step="any"
                          value={calibrationInches}
                          onChange={(event) => setCalibrationInches(event.currentTarget.value)}
                          disabled={!!calibrationCandidate}
                        />
                        <label htmlFor="calibration-imperial-precision">Fraction precision</label>
                        <input
                          id="calibration-imperial-precision"
                          type="number"
                          min="0"
                          step="1"
                          value={calibrationPrecision}
                          onChange={(event) => setCalibrationPrecision(Number(event.currentTarget.value))}
                          disabled={!!calibrationCandidate}
                        />
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => void calculateCalibration()}
                      disabled={!!calibrationCandidate || scaleUiState === "calibrating" && calibrationMeasuredLength === null}
                    >
                      2. Calculate scale
                    </button>
                  </>
                )}

                {/* Step 3: freeze inputs and let the user verify the calculated candidate. */}
                {calibrationCandidate && (
                  <div className="calibration-review">
                    <p><strong>3. Review calculated scale</strong></p>
                    <p>{calibrationCandidate.label}</p>
                    <p className="muted">
                      Drawing length: {calibrationMeasuredLength} · Known length:{" "}
                      {calibrationSystem === "METRIC"
                        ? `${calibrationKnownMetric} ${calibrationUnit}`
                        : `${calibrationFeet} ft ${calibrationInches} in`} · Precision: {calibrationPrecision}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setCalibrationCandidate(null);
                        setScaleUiState("calibrating");
                        setStatus("Enter the known real-world length again");
                      }}
                    >
                      Recalculate
                    </button>
                  </div>
                )}

                {/* Step 4 stays visible but disabled until a reviewed candidate exists. */}
                <button
                  type="button"
                  onClick={() => void applyCalibration()}
                  disabled={!calibrationCandidate}
                >
                  4. Apply scale
                </button>
              </div>
            )}
          </div>
        </aside>

        {/* Rasterex owns this host after mount; React owns the surrounding workflow UI. */}
        <main className="measurement-main">
          <div ref={hostRef} className="viewer-container" style={{ minHeight: 420 }} />
        </main>
      </div>
    </div>
  );
}
