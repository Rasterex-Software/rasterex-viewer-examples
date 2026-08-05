import { createViewer, type MeasurementScale } from "@rasterex/viewer";
import "./style.css";

// Local Custom Scales persistence helper
interface CustomScaleItem {
  label: string;
  value: string;
  preciseValue?: number;
  metric: any; // 1 for Metric, 2 for Imperial
  metricUnit: string;
  dimPrecision: number;
  isCustom: boolean;
  source: string;
  pageRanges?: Array<[number, number]>;
}

function getLocalCustomScales(): CustomScaleItem[] {
  try {
    const raw = localStorage.getItem("rx_custom_scales");
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveLocalCustomScales(scales: CustomScaleItem[]) {
  localStorage.setItem("rx_custom_scales", JSON.stringify(scales));
}

// Preset blueprint documents
const DEFAULT_PDF_1_PRESET = "https://res.cloudinary.com/dvgeew3bj/image/upload/v1779169700/Main_version_1.pdf_1_ifrgjq.pdf";
const DEFAULT_PDF_2_PRESET = "https://ontheline.trincoll.edu/images/bookdown/sample-local-pdf.pdf";

// Get DOM elements
const loadingSpinner = document.getElementById("loading-spinner") as HTMLDivElement;
const docLoadingSpinner = document.getElementById("doc-loading-spinner") as HTMLDivElement;
const docLoadingText = document.getElementById("doc-loading-text") as HTMLParagraphElement;
const statusIndicator = document.getElementById("status-indicator") as HTMLDivElement;
const statusText = document.getElementById("status-text") as HTMLSpanElement;
const logText = document.getElementById("log-text") as HTMLDivElement;

const btnOpenUrl = document.getElementById("btn-open-url") as HTMLButtonElement;
const docUrlInput = document.getElementById("doc-url") as HTMLInputElement;
const calibrationActiveBanner = document.getElementById("calibration-active-banner") as HTMLDivElement;

const presetPdf1 = document.getElementById("preset-pdf-1") as HTMLDivElement;
const presetPdf2 = document.getElementById("preset-pdf-2") as HTMLDivElement;

// Toolbar buttons
const btnToolSelect = document.getElementById("btn-tool-select") as HTMLButtonElement;
const btnToolMeasureLength = document.getElementById("btn-tool-measure-length") as HTMLButtonElement;
const btnToolMeasureArea = document.getElementById("btn-tool-measure-area") as HTMLButtonElement;
const btnToolMeasurePath = document.getElementById("btn-tool-measure-path") as HTMLButtonElement;

// Original Toolbar Calibration buttons (synced with sidebar)
const btnStartCalibration = document.getElementById("btn-start-calibration") as HTMLButtonElement;
const btnCancelCalibration = document.getElementById("btn-cancel-calibration") as HTMLButtonElement;

// Custom Dropdown Elements
const activeScaleDropdown = document.getElementById("active-scale-dropdown") as HTMLDivElement;
const activeScaleTrigger = document.getElementById("active-scale-trigger") as HTMLButtonElement;
const activeScaleText = document.getElementById("active-scale-text") as HTMLSpanElement;
const activeScaleMenu = document.getElementById("active-scale-menu") as HTMLDivElement;
const dropdownScalesList = document.getElementById("dropdown-scales-list") as HTMLDivElement;

// Sidebar main actions
const btnAddScale = document.getElementById("btn-add-scale") as HTMLButtonElement;
const btnCalibrateStart = document.getElementById("btn-calibrate-start") as HTMLButtonElement;

// Form containers
const manualScaleSection = document.getElementById("manual-scale-section") as HTMLDivElement;
const calibrationFlowSection = document.getElementById("calibration-flow-section") as HTMLDivElement;

// Manual Scale Form Elements
const manualScaleForm = document.getElementById("manual-scale-form") as HTMLFormElement;
const manualSystemRadios = document.getElementsByName("manual-system");
const manualImperialFields = document.getElementById("manual-imperial-fields") as HTMLDivElement;
const manualMetricFields = document.getElementById("manual-metric-fields") as HTMLDivElement;
const btnManualScaleCancel = document.getElementById("btn-manual-scale-cancel") as HTMLButtonElement;

const manualImpNum = document.getElementById("manual-imp-num") as HTMLInputElement;
const manualImpDen = document.getElementById("manual-imp-den") as HTMLInputElement;
const manualImpRealVal = document.getElementById("manual-imp-real-val") as HTMLInputElement;
const manualImpRealUnit = document.getElementById("manual-imp-real-unit") as HTMLSelectElement;
const manualImpPrecision = document.getElementById("manual-imp-precision") as HTMLSelectElement;

const manualMetPageVal = document.getElementById("manual-met-page-val") as HTMLInputElement;
const manualMetPageUnit = document.getElementById("manual-met-page-unit") as HTMLSelectElement;
const manualMetRealVal = document.getElementById("manual-met-real-val") as HTMLInputElement;
const manualMetRealUnit = document.getElementById("manual-met-real-unit") as HTMLSelectElement;
const manualMetPrecision = document.getElementById("manual-met-precision") as HTMLSelectElement;

// Calibration Flow Elements
const calibStep1 = document.getElementById("calib-step-1") as HTMLDivElement;
const btnCalibStartAction = document.getElementById("btn-calib-start-action") as HTMLButtonElement;
const btnCalibCancelAction = document.getElementById("btn-calib-cancel-action") as HTMLButtonElement;

const calibStep2 = document.getElementById("calib-step-2") as HTMLDivElement;
const calibMeasuredDisplay = document.getElementById("calib-measured-display") as HTMLSpanElement;
const calibConfigureForm = document.getElementById("calib-configure-form") as HTMLFormElement;
const calibSystemRadios = document.getElementsByName("calib-system");
const calibImperialFields = document.getElementById("calib-imperial-fields") as HTMLDivElement;
const calibMetricFields = document.getElementById("calib-metric-fields") as HTMLDivElement;
const btnCalibStep2Cancel = document.getElementById("btn-calib-step2-cancel") as HTMLButtonElement;

const calibImpFeet = document.getElementById("calib-imp-feet") as HTMLInputElement;
const calibImpInches = document.getElementById("calib-imp-inches") as HTMLInputElement;
const calibImpPrecision = document.getElementById("calib-imp-precision") as HTMLSelectElement;

const calibMetRealVal = document.getElementById("calib-met-real-val") as HTMLInputElement;
const calibMetRealUnit = document.getElementById("calib-met-real-unit") as HTMLSelectElement;
const calibMetPrecision = document.getElementById("calib-met-precision") as HTMLSelectElement;

// Saved Scales Bottom List
const scalesList = document.getElementById("scales-list") as HTMLDivElement;

// Layout elements
const sidebarToggle = document.getElementById("sidebar-toggle") as HTMLButtonElement;
const appShell = document.querySelector(".app-shell") as HTMLElement;
const viewerViewport = document.querySelector(".viewer-viewport") as HTMLElement;

// State Variables
let activeToolButton: HTMLButtonElement = btnToolSelect;
let activeCalibrationId: string | null = null;
let latestMeasuredPixels: number | null = null;

// Helper to write to console log area
function logMessage(message: string, isError = false) {
  const timestamp = new Date().toLocaleTimeString();
  logText.textContent = `[${timestamp}] ${message}`;
  if (isError) {
    logText.style.color = "var(--error)";
  } else {
    logText.style.color = "var(--text-secondary)";
  }
}

// Helper to update status bar
function updateStatus(state: "disconnected" | "mounting" | "handshaking" | "ready" | "error", message: string) {
  statusIndicator.className = "status-indicator";
  statusText.textContent = state.toUpperCase();

  if (state === "ready") {
    statusIndicator.classList.add("ready");
    statusText.style.color = "var(--success)";
  } else if (state === "mounting" || state === "handshaking") {
    statusIndicator.classList.add("loading");
    statusText.style.color = "var(--warning)";
  } else {
    statusIndicator.classList.add("error");
    statusText.style.color = "var(--error)";
  }

  logMessage(message, state === "error");
}

function toggleSidebar() {
  appShell.classList.toggle("sidebar-visible");
}

function closeSidebar() {
  appShell.classList.remove("sidebar-visible");
}

// Unit Helpers
function getUnitSymbol(unit: string): string {
  switch (unit) {
    case "Feet": return "'";
    case "Inch": return '"';
    case "Yard": return "yd";
    case "Mile": return "mi";
    default: return "";
  }
}

function convertImperialToInches(val: number, unit: string): number {
  switch (unit) {
    case "Feet": return val * 12;
    case "Inch": return val;
    case "Yard": return val * 36;
    case "Mile": return val * 63360;
    default: return val;
  }
}

function convertMetricToMM(val: number, unit: string): number {
  switch (unit) {
    case "Meter": return val * 1000;
    case "Centimeter": return val * 10;
    case "Millimeter": return val;
    case "Kilometer": return val * 1000000;
    default: return val;
  }
}

function decimalToFraction(val: number, denominator: number): string {
  const whole = Math.floor(val);
  const frac = val - whole;
  const num = Math.round(frac * denominator);
  if (num === 0) {
    return whole > 0 ? `${whole}"` : `0"`;
  }
  if (num === denominator) {
    return `${whole + 1}"`;
  }
  
  // Reduce fraction if possible
  let n = num;
  let d = denominator;
  const gcd = (a: number, b: number): number => b ? gcd(b, a % b) : a;
  const g = gcd(n, d);
  n = n / g;
  d = d / g;
  
  if (whole > 0) {
    return `${whole} ${n}/${d}"`;
  }
  return `${n}/${d}"`;
}

function formatPageRange(ranges?: Array<[number, number]>): string {
  if (!ranges || ranges.length === 0) return "";
  return "Page " + ranges.map(([start, end]) => start === end ? `${start}` : `${start}-${end}`).join(", ");
}

async function initializeViewer() {
  updateStatus("mounting", "Mounting iframe in container...");

  // Create viewer instance
  const viewer = createViewer({
    container: "#rx-viewer",
    viewerUrl: "https://sandbox.rasterex.com",
    debug: true,
    iframeAttributes: {
      scrolling: "no"
    }
  });

  // Setup diagnostics listeners
  viewer.diagnostics.on("iframe.mount.resolved", () => {
    updateStatus("handshaking", "Iframe mounted. Initiating handshake...");
  });

  viewer.diagnostics.on("handshake.complete", (event) => {
    updateStatus("ready", `Viewer connection ready! Canvas v${event.canvasVersion}`);
    loadingSpinner.style.opacity = "0";
    setTimeout(() => {
      loadingSpinner.style.display = "none";
    }, 300);
  });

  viewer.diagnostics.on("transport.error", (event) => {
    const errorMsg = event.error instanceof Error ? event.error.message : String(event.error);
    logMessage(`Transport Error: ${errorMsg}`, true);
  });

  try {
    await viewer.mount();
    await viewer.ready();

    // Enable control UI elements once handshake resolves
    btnOpenUrl.disabled = false;
    presetPdf1.style.pointerEvents = "auto";
    presetPdf2.style.pointerEvents = "auto";

    // Helpers to show/hide loading states
    function showDocLoader(text: string) {
      docLoadingText.textContent = text;
      docLoadingSpinner.style.display = "flex";
      docLoadingSpinner.style.opacity = "1";
    }

    function hideDocLoader() {
      docLoadingSpinner.style.opacity = "0";
      setTimeout(() => {
        docLoadingSpinner.style.display = "none";
      }, 200);
    }

    // Subscribe to Document API events
    viewer.documents.on("opening", (event) => {
      showDocLoader(`Opening file: ${event.displayName}...`);
      resetScaleState();
      
      // Auto-collapse sidebar on mobile screen once loading starts
      if (window.innerWidth < 900) {
        closeSidebar();
      }
    });

    viewer.documents.on("opened", (event) => {
      logMessage(`Document loaded successfully: ${event.activeId}`);
      hideDocLoader();
      viewer.measurements.scale.request();
    });

    viewer.documents.on("failed", (event) => {
      logMessage(`Document load failed: ${event.error.message}`, true);
      hideDocLoader();
    });

    // Reset Scale State
    function resetScaleState() {
      activeScaleText.textContent = "Uncalibrated";
      latestMeasuredPixels = null;
      scalesList.innerHTML = `<div class="empty-state-text">No scales loaded.</div>`;
      dropdownScalesList.innerHTML = `<div class="empty-state-text">No scales loaded.</div>`;
    }

    // Custom Scale applier & saver
    function applyAndSaveScale(scale: any) {
      try {
        logMessage(`Applying scale: ${scale.label}...`);
        
        // Save to local custom scales list
        const localCustom = getLocalCustomScales();
        // Remove if already exists with same label
        const filtered = localCustom.filter(s => s.label !== scale.label);
        filtered.push(scale);
        saveLocalCustomScales(filtered);
        
        console.log("[Calibration] Applying scale:", scale);
        
        // Apply via SDK
        viewer.measurements.scale.add({
          scale: {
            ...scale,
            isSelected: true
          }
        });
      } catch (err: any) {
        console.error("[Calibration] Error applying scale:", err);
        logMessage(`Error applying scale: ${err.message}`, true);
      }
    }

    // Subscribe to Calibration V2 events (finished, scaleCalculated)
    viewer.measurements.calibration.on("finished", (event) => {
      console.log("[Calibration] Event 'finished' received:", event);
      
      latestMeasuredPixels = typeof event.measuredLength === "number" 
        ? event.measuredLength 
        : parseFloat(String(event.measuredLength || "0"));
      
      logMessage(`Calibration line drawn. Measured pixels: ${latestMeasuredPixels}`);
      
      // Convert to inches
      const measuredInches = latestMeasuredPixels / 96;
      
      // Update display in step 2
      calibMeasuredDisplay.textContent = `${measuredInches.toFixed(6)} inches`;
      
      // Transition from Step 1 to Step 2
      calibStep1.style.display = "none";
      calibStep2.style.display = "flex";
      
      // Auto-collapse banners
      calibrationActiveBanner.classList.remove("visible");
      
      // Highlight the calibration step 2 card
      const card = calibStep2.closest(".calibration-card") as HTMLElement;
      if (card) {
        card.classList.remove("highlight");
        void card.offsetWidth; // Trigger reflow
        card.classList.add("highlight");
      }
      
      // Ensure sidebar drawer is open to let user see step 2
      appShell.classList.add("sidebar-visible");
      
      // Clear status indicator styling
      btnCalibStartAction.classList.remove("calibrating");
      btnCalibCancelAction.style.display = "none";
      btnCalibStartAction.style.display = "inline-flex";
      
      // Select standard pointer tool
      setToolButtonActive(btnToolSelect);
    });

    viewer.measurements.calibration.on("scaleCalculated", (event) => {
      console.log("[Calibration] Event 'scaleCalculated' received:", event);
      logMessage(`Calibration scale calculated internally: ${event.scale.label}`);
    });

    // Render Scales UI (both bottom list and dropdown menu)
    function renderScalesUI(scales: MeasurementScale[]) {
      // Clear previous
      scalesList.innerHTML = "";
      dropdownScalesList.innerHTML = "";
      
      const localCustom = getLocalCustomScales();
      const merged: Array<MeasurementScale & { isCustom?: boolean, source?: string }> = [...scales];
      
      localCustom.forEach(local => {
        const exists = scales.some(s => s.label === local.label);
        if (!exists) {
          merged.push({
            label: local.label,
            value: local.value,
            preciseValue: local.preciseValue,
            metric: local.metric,
            metricUnit: local.metricUnit as any,
            dimPrecision: local.dimPrecision,
            isSelected: false,
            isCustom: true,
            source: local.source
          });
        }
      });
      
      const selectedScale = merged.find(s => s.isSelected);
      if (selectedScale) {
        activeScaleText.textContent = selectedScale.label;
      } else {
        activeScaleText.textContent = "Uncalibrated";
      }
      
      if (merged.length === 0) {
        const emptyState = `<div class="empty-state-text">No scales loaded.</div>`;
        scalesList.innerHTML = emptyState;
        dropdownScalesList.innerHTML = emptyState;
        return;
      }
      
      merged.forEach(scale => {
        // Build items for Saved Scales list at the bottom
        const itemEl = document.createElement("div");
        itemEl.className = "scale-item";
        if (scale.isSelected) {
          itemEl.classList.add("active-selected");
        }
        
        const sourceText = scale.source || (scale.isCustom ? "custom" : "document");
        
        // Format Precision description
        let precisionText = "";
        const isImperial = (scale.metric as any) === "IMPERIAL" || (scale.metric as any) === 2 || (scale.metric as any) === "2" || (scale.metric as any) === "1";
        if (isImperial) {
          precisionText = scale.dimPrecision === 1 ? '1"' : `1/${scale.dimPrecision}"`;
        } else {
          precisionText = `0.${"0".repeat(scale.dimPrecision || 0)}`;
          if (precisionText === "0.") precisionText = "0";
        }
        
        const pageRangeText = formatPageRange(scale.pageRanges);
        
        itemEl.innerHTML = `
          <div class="scale-item-left">
            <div class="scale-item-icon-wrapper">
              <svg class="scale-item-ruler-svg" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
                <path stroke-linecap="round" stroke-linejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
              </svg>
            </div>
            <div class="scale-item-info">
              <span class="scale-item-label">${scale.label}</span>
              <span class="scale-item-val" style="font-size: 0.68rem; color: var(--text-secondary); margin-top: 1px;">
                ${sourceText} • ${precisionText} ${pageRangeText ? `• ${pageRangeText}` : ""}
              </span>
            </div>
          </div>
          <div style="display: flex; align-items: center; gap: 8px;">
            ${scale.isSelected ? `
              <div class="scale-item-badge-wrapper">
                <svg class="scale-active-check-svg" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="#58d67c" stroke-width="3">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7" />
                </svg>
              </div>
            ` : ''}
            ${scale.isCustom ? `
              <button class="btn-scale-delete" title="Delete custom scale" data-label="${scale.label}">
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                </svg>
              </button>
            ` : ''}
          </div>
        `;
        
        // Add click to select handler
        itemEl.addEventListener("click", (e) => {
          if ((e.target as HTMLElement).closest(".btn-scale-delete")) return;
          selectScaleItem(scale);
        });
        
        // Delete custom scale button handler
        if (scale.isCustom) {
          const btnDel = itemEl.querySelector(".btn-scale-delete") as HTMLButtonElement;
          btnDel.addEventListener("click", () => {
            const label = btnDel.getAttribute("data-label");
            if (label) {
              const current = getLocalCustomScales();
              const filtered = current.filter(s => s.label !== label);
              saveLocalCustomScales(filtered);
              logMessage(`Deleted custom scale '${label}'.`);
              viewer.measurements.scale.request();
            }
          });
        }
        
        scalesList.appendChild(itemEl);
        
        // Build items for Custom Dropdown Menu list
        const dropItemEl = document.createElement("div");
        dropItemEl.className = "dropdown-item";
        if (scale.isSelected) {
          dropItemEl.classList.add("active");
        }
        
        dropItemEl.innerHTML = `
          <div class="checkmark">${scale.isSelected ? "✓" : ""}</div>
          <div class="label" style="display: flex; flex-direction: column;">
            <span>${scale.label}</span>
            <span style="font-size: 0.65rem; color: var(--text-secondary);">${sourceText} • ${precisionText}</span>
          </div>
        `;
        
        dropItemEl.addEventListener("click", () => {
          selectScaleItem(scale);
          activeScaleMenu.style.display = "none";
        });
        
        dropdownScalesList.appendChild(dropItemEl);
      });
    }

    function selectScaleItem(scale: any) {
      try {
        logMessage(`Selecting scale: ${scale.label}...`);
        
        // Set metrics carefully (spread the properties so internal values aren't lost)
        viewer.measurements.scale.add({
          scale: {
            ...scale,
            isSelected: true
          }
        });
      } catch (err: any) {
        logMessage(`Error selecting scale: ${err.message}`, true);
      }
    }

    // Subscribe to active scale snapshot updates
    viewer.measurements.scale.on("snapshot", (snapshot) => {
      console.log("[Calibration] Scale snapshot received:", snapshot);
      renderScalesUI(snapshot.scales);
    });

    // Tool toggling behavior
    function setToolButtonActive(button: HTMLButtonElement) {
      activeToolButton.classList.remove("active");
      button.classList.add("active");
      activeToolButton = button;
    }

    btnToolSelect.addEventListener("click", () => {
      setToolButtonActive(btnToolSelect);
      viewer.tools.clear();
      logMessage("Pointer Navigation Mode enabled.");
    });

    btnToolMeasureLength.addEventListener("click", () => {
      setToolButtonActive(btnToolMeasureLength);
      viewer.tools.set({
        action: "MEASURE_LENGTH",
        group: "measurement"
      });
      logMessage("Length Measurement Tool active. Drag on canvas to measure lengths.");
    });

    btnToolMeasureArea.addEventListener("click", () => {
      setToolButtonActive(btnToolMeasureArea);
      viewer.tools.set({
        action: "MEASURE_AREA",
        group: "measurement"
      });
      logMessage("Area Measurement Tool active. Draw polygons on canvas to measure areas.");
    });

    btnToolMeasurePath.addEventListener("click", () => {
      setToolButtonActive(btnToolMeasurePath);
      viewer.tools.set({
        action: "MEASURE_PATH",
        group: "measurement"
      });
      logMessage("Cumulative Path Measurement Tool active. Click points on canvas to measure total lengths.");
    });

    // Sidebar panel toggle displays
    btnAddScale.addEventListener("click", () => {
      manualScaleSection.style.display = "block";
      calibrationFlowSection.style.display = "none";
      manualScaleSection.scrollIntoView({ behavior: "smooth" });
    });

    btnCalibrateStart.addEventListener("click", () => {
      calibrationFlowSection.style.display = "block";
      manualScaleSection.style.display = "none";
      calibrationFlowSection.scrollIntoView({ behavior: "smooth" });
    });

    btnManualScaleCancel.addEventListener("click", () => {
      manualScaleSection.style.display = "none";
    });

    btnCalibStep2Cancel.addEventListener("click", () => {
      if (activeCalibrationId) {
        viewer.measurements.calibration.cancel({ requestId: activeCalibrationId });
        activeCalibrationId = null;
      }
      calibrationFlowSection.style.display = "none";
      calibStep1.style.display = "flex";
      calibStep2.style.display = "none";
      btnCalibStartAction.classList.remove("calibrating");
      btnCalibCancelAction.style.display = "none";
      btnCalibStartAction.style.display = "inline-flex";
      calibrationActiveBanner.classList.remove("visible");
    });

    // Manual Form System radio toggling
    manualSystemRadios.forEach(radio => {
      radio.addEventListener("change", (e) => {
        const val = (e.target as HTMLInputElement).value;
        if (val === "IMPERIAL") {
          manualImperialFields.style.display = "flex";
          manualMetricFields.style.display = "none";
        } else {
          manualImperialFields.style.display = "none";
          manualMetricFields.style.display = "flex";
        }
      });
    });

    // Calibration Form System radio toggling
    calibSystemRadios.forEach(radio => {
      radio.addEventListener("change", (e) => {
        const val = (e.target as HTMLInputElement).value;
        if (val === "IMPERIAL") {
          calibImperialFields.style.display = "flex";
          calibMetricFields.style.display = "none";
        } else {
          calibImperialFields.style.display = "none";
          calibMetricFields.style.display = "flex";
        }
      });
    });

    // Manual Scale Form Submission
    manualScaleForm.addEventListener("submit", (e) => {
      e.preventDefault();
      
      const system = (document.querySelector('input[name="manual-system"]:checked') as HTMLInputElement).value;
      let scale: any;

      if (system === "IMPERIAL") {
        const num = parseFloat(manualImpNum.value);
        const den = parseFloat(manualImpDen.value);
        const realVal = parseFloat(manualImpRealVal.value);
        const realUnit = manualImpRealUnit.value;
        const precision = parseInt(manualImpPrecision.value, 10);

        if (isNaN(num) || isNaN(den) || isNaN(realVal) || num <= 0 || den <= 0 || realVal <= 0) {
          logMessage("Please enter valid positive numbers.", true);
          return;
        }

        const D = num / den;
        const realInches = convertImperialToInches(realVal, realUnit);
        const preciseValue = realInches / D;

        const label = `${num}/${den}" = ${realVal}${getUnitSymbol(realUnit)}`;
        const value = `1:${preciseValue.toFixed(6).replace(/\.0+$/, "")}`;

        scale = {
          label,
          value,
          preciseValue,
          metric: 2, // 2 for Imperial
          metricUnit: realUnit,
          dimPrecision: precision,
          isSelected: true,
          source: "manual"
        };
      } else {
        const pageVal = parseFloat(manualMetPageVal.value);
        const pageUnit = manualMetPageUnit.value;
        const realVal = parseFloat(manualMetRealVal.value);
        const realUnit = manualMetRealUnit.value;
        const precision = parseInt(manualMetPrecision.value, 10);

        if (isNaN(pageVal) || isNaN(realVal) || pageVal <= 0 || realVal <= 0) {
          logMessage("Please enter valid positive numbers.", true);
          return;
        }

        const pageMM = convertMetricToMM(pageVal, pageUnit);
        const realMM = convertMetricToMM(realVal, realUnit);
        const preciseValue = realMM / pageMM;

        const label = `1:${preciseValue.toFixed(precision).replace(/\.0+$/, "")}`;
        const value = `1:${preciseValue.toFixed(6).replace(/\.0+$/, "")}`;

        scale = {
          label,
          value,
          preciseValue,
          metric: 1, // 1 for Metric
          metricUnit: realUnit,
          dimPrecision: precision,
          isSelected: true,
          source: "manual"
        };
      }

      applyAndSaveScale(scale);
      manualScaleSection.style.display = "none";
    });

    // Step 1: Start Calibration Logic
    btnCalibStartAction.addEventListener("click", () => {
      btnCalibStartAction.classList.add("calibrating");
      btnCalibCancelAction.style.display = "inline-flex";
      btnCalibStartAction.style.display = "none";
      calibrationActiveBanner.classList.add("visible");
      
      activeCalibrationId = viewer.measurements.calibration.start();
      logMessage(`Calibration flow started (Session ID: ${activeCalibrationId}). Draw a line in the viewport.`);
    });

    btnCalibCancelAction.addEventListener("click", () => {
      btnCalibStartAction.classList.remove("calibrating");
      btnCalibCancelAction.style.display = "none";
      btnCalibStartAction.style.display = "inline-flex";
      calibrationActiveBanner.classList.remove("visible");

      if (activeCalibrationId) {
        viewer.measurements.calibration.cancel({ requestId: activeCalibrationId });
        activeCalibrationId = null;
      }
      
      viewer.tools.clear();
      setToolButtonActive(btnToolSelect);
      logMessage("Calibration flow cancelled.");
    });

    // Original toolbar Calibration Buttons (linked to Sidebar)
    btnStartCalibration.addEventListener("click", () => {
      calibrationFlowSection.style.display = "block";
      manualScaleSection.style.display = "none";
      calibrationFlowSection.scrollIntoView({ behavior: "smooth" });
      
      if (!activeCalibrationId) {
        btnCalibStartAction.click();
      }
    });

    btnCancelCalibration.addEventListener("click", () => {
      btnCalibCancelAction.click();
    });

    // Step 2: Calibration Calculate Logic
    calibConfigureForm.addEventListener("submit", (e) => {
      e.preventDefault();
      
      if (latestMeasuredPixels === null) {
        logMessage("No line measured length captured. Draw reference line first.", true);
        return;
      }

      const system = (document.querySelector('input[name="calib-system"]:checked') as HTMLInputElement).value;
      let scale: any;
      const measuredInches = latestMeasuredPixels / 96;

      if (system === "IMPERIAL") {
        const feet = parseFloat(calibImpFeet.value) || 0;
        const inches = parseFloat(calibImpInches.value) || 0;
        const precision = parseInt(calibImpPrecision.value, 10);

        const realInches = (feet * 12) + inches;
        if (realInches <= 0) {
          logMessage("Please enter a positive actual length.", true);
          return;
        }

        const preciseValue = realInches / measuredInches;
        const pageInchesForOneFoot = 12 / preciseValue;
        const fractionString = decimalToFraction(pageInchesForOneFoot, precision);
        
        const label = `${fractionString} = 1'`;
        const value = `1:${preciseValue.toFixed(6).replace(/\.0+$/, "")}`;

        scale = {
          label,
          value,
          preciseValue,
          metric: 2, // 2 for Imperial
          metricUnit: "Feet",
          dimPrecision: precision,
          isSelected: true,
          source: "calibrate"
        };
      } else {
        const realVal = parseFloat(calibMetRealVal.value);
        const realUnit = calibMetRealUnit.value;
        const precision = parseInt(calibMetPrecision.value, 10);

        if (isNaN(realVal) || realVal <= 0) {
          logMessage("Please enter a positive actual length.", true);
          return;
        }

        const measuredMM = measuredInches * 25.4;
        const realMM = convertMetricToMM(realVal, realUnit);
        const preciseValue = realMM / measuredMM;

        const label = `1:${preciseValue.toFixed(precision).replace(/\.0+$/, "")}`;
        const value = `1:${preciseValue.toFixed(6).replace(/\.0+$/, "")}`;

        scale = {
          label,
          value,
          preciseValue,
          metric: 1, // 1 for Metric
          metricUnit: realUnit,
          dimPrecision: precision,
          isSelected: true,
          source: "calibrate"
        };
      }

      applyAndSaveScale(scale);

      // Clean up calibration tool state on backend
      if (activeCalibrationId) {
        viewer.measurements.calibration.cancel({ requestId: activeCalibrationId });
        activeCalibrationId = null;
      }

      // Hide flow forms and reset to step 1
      calibrationFlowSection.style.display = "none";
      calibStep1.style.display = "flex";
      calibStep2.style.display = "none";
      btnCalibStartAction.classList.remove("calibrating");
      btnCalibCancelAction.style.display = "none";
      btnCalibStartAction.style.display = "inline-flex";
      calibrationActiveBanner.classList.remove("visible");
    });

    // Preset document load actions
    presetPdf1.addEventListener("click", async () => {
      docUrlInput.value = DEFAULT_PDF_1_PRESET;
      try {
        await viewer.documents.open({
          url: DEFAULT_PDF_1_PRESET,
          displayName: "sample.pdf",
          cacheId: "preset_sample_pdf_1"
        });
      } catch (err: any) {
        logMessage(`Preset PDF 1 Error: ${err.message}`, true);
      }
    });

    presetPdf2.addEventListener("click", async () => {
      docUrlInput.value = DEFAULT_PDF_2_PRESET;
      try {
        await viewer.documents.open({
          url: DEFAULT_PDF_2_PRESET,
          displayName: "sample-local-pdf.pdf",
          cacheId: "preset_sample_pdf_2"
        });
      } catch (err: any) {
        logMessage(`Preset PDF 2 Error: ${err.message}`, true);
      }
    });

    // Remote URL load action
    btnOpenUrl.addEventListener("click", async () => {
      const url = docUrlInput.value.trim();
      if (!url) {
        logMessage("Please enter a valid document URL first.", true);
        return;
      }
      
      const fileName = url.split("/").pop() || "document.pdf";
      try {
        await viewer.documents.open({
          url,
          displayName: fileName,
          cacheId: `cache_${fileName}`
        });
      } catch (err: any) {
        logMessage(`Open URL Error: ${err.message}`, true);
      }
    });

    // Cleanup logic on unmount
    window.addEventListener("beforeunload", () => {
      viewer.destroy();
    });

  } catch (error: any) {
    updateStatus("error", `Initialization failed: ${error.message}`);
  }
}

// Run integration once DOMContentLoaded fires
window.addEventListener("DOMContentLoaded", () => {
  // Set up window width CSS variable
  const updateWindowWidth = () => {
    document.documentElement.style.setProperty("--window-width", window.innerWidth.toString());
  };
  window.addEventListener("resize", updateWindowWidth);
  updateWindowWidth();

  // Custom Dropdown Open/Close
  activeScaleTrigger.addEventListener("click", (e) => {
    e.stopPropagation();
    const isOpen = activeScaleMenu.style.display === "block";
    activeScaleMenu.style.display = isOpen ? "none" : "block";
  });

  document.addEventListener("click", (e) => {
    if (!activeScaleDropdown.contains(e.target as Node)) {
      activeScaleMenu.style.display = "none";
    }
  });

  // Disable UI buttons before handshake completes
  btnOpenUrl.disabled = true;
  presetPdf1.style.pointerEvents = "none";
  presetPdf2.style.pointerEvents = "none";
  
  // Set up responsive sidebar toggling events
  sidebarToggle.addEventListener("click", (e) => {
    e.stopPropagation();
    toggleSidebar();
  });
  
  // Close drawer if clicking viewport or backdrop overlay
  viewerViewport.addEventListener("click", () => {
    closeSidebar();
  });

  const sidebarBackdrop = document.getElementById("sidebar-backdrop");
  if (sidebarBackdrop) {
    sidebarBackdrop.addEventListener("click", () => {
      closeSidebar();
    });
  }

  initializeViewer();
});
