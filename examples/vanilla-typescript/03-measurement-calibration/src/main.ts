import { createViewer, type MeasurementScaleMetricUnit, type MeasurementScale } from "@rasterex/viewer";
import "./style.css";

// Local Custom Scales persistence helper
interface CustomScaleItem {
  label: string;
  value: string;
  preciseValue?: number;
  metric: any;
  metricUnit: string;
  dimPrecision: number;
  isCustom: boolean;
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

// presets
const DEFAULT_PDF_1_PRESET = "https://pdfobject.com/pdf/sample.pdf";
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

// Calibration buttons
const btnStartCalibration = document.getElementById("btn-start-calibration") as HTMLButtonElement;
const btnCancelCalibration = document.getElementById("btn-cancel-calibration") as HTMLButtonElement;

// Sidebar Scale displays
const scaleBadge = document.getElementById("scale-badge") as HTMLSpanElement;
const scaleDisplay = document.getElementById("scale-display") as HTMLDivElement;
const lblUnitSystem = document.getElementById("lbl-unit-system") as HTMLSpanElement;
const lblPrecision = document.getElementById("lbl-precision") as HTMLSpanElement;

// Sidebar Calibration Form
const calibrationFormSection = document.getElementById("calibration-form-section") as HTMLDivElement;
const lblMeasuredPixels = document.getElementById("lbl-measured-pixels") as HTMLSpanElement;
const calibrationForm = document.getElementById("calibration-form") as HTMLFormElement;
const selectSystem = document.getElementById("select-system") as HTMLSelectElement;
const metricInputsGroup = document.getElementById("metric-inputs-group") as HTMLDivElement;
const imperialInputsGroup = document.getElementById("imperial-inputs-group") as HTMLDivElement;

const inputMetricValue = document.getElementById("input-metric-value") as HTMLInputElement;
const selectMetricUnit = document.getElementById("select-metric-unit") as HTMLSelectElement;
const inputImperialFeet = document.getElementById("input-imperial-feet") as HTMLInputElement;
const inputImperialInches = document.getElementById("input-imperial-inches") as HTMLInputElement;

// Tab switcher elements
const tabBtnCalibrate = document.getElementById("tab-btn-calibrate") as HTMLButtonElement;
const tabBtnCalculator = document.getElementById("tab-btn-calculator") as HTMLButtonElement;
const panelCalibrate = document.getElementById("panel-calibrate") as HTMLDivElement;
const panelCalculator = document.getElementById("panel-calculator") as HTMLDivElement;

// Scale calculator elements
const scalesList = document.getElementById("scales-list") as HTMLDivElement;
const scaleCalcForm = document.getElementById("scale-calc-form") as HTMLFormElement;
const btnToggleMetric = document.getElementById("btn-toggle-metric") as HTMLButtonElement;
const btnToggleImperial = document.getElementById("btn-toggle-imperial") as HTMLButtonElement;
const scaleCalcSheet = document.getElementById("scale-calc-sheet") as HTMLInputElement;
const scaleCalcActual = document.getElementById("scale-calc-actual") as HTMLInputElement;
const scaleCalcUnit = document.getElementById("scale-calc-unit") as HTMLSelectElement;
const scaleCalcPrecision = document.getElementById("scale-calc-precision") as HTMLSelectElement;
const btnScaleCalcRefresh = document.getElementById("btn-scale-calc-refresh") as HTMLButtonElement;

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

async function initializeViewer() {
  updateStatus("mounting", "Mounting iframe in container...");

  // Create viewer instance (with scrolling=no to prevent resize scrollbar blinking)
  const viewer = createViewer({
    container: "#rx-viewer",
    viewerUrl: "https://beta.viewer.viewsoft.com",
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

    // Enable remote control UI elements once handshake resolves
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
      
      // Reset scale state when loading a new document
      resetScaleState();
      
      // Auto-collapse sidebar on mobile screen once loading starts
      if (window.innerWidth < 900) {
        closeSidebar();
      }
    });

    viewer.documents.on("opened", (event) => {
      logMessage(`Document loaded successfully: ${event.activeId}`);
      hideDocLoader();
      
      // Request active scales after document opens to update display
      viewer.measurements.scale.request();
    });

    viewer.documents.on("failed", (event) => {
      logMessage(`Document load failed: ${event.error.message}`, true);
      hideDocLoader();
    });

    // Helper to reset scale displays
    function resetScaleState() {
      scaleBadge.textContent = "Uncalibrated";
      scaleBadge.className = "scale-status-badge uncalibrated";
      scaleDisplay.textContent = "1 px = 1 px";
      lblUnitSystem.textContent = "Metric";
      lblPrecision.textContent = "0.00";
      calibrationFormSection.style.display = "none";
      latestMeasuredPixels = null;
    }

    // Subscribe to Calibration V2 events (finished, scaleCalculated)
    viewer.measurements.calibration.on("finished", (event) => {
      logMessage(`Calibration line drawn. Measured pixels: ${event.measuredLength}`);
      
      latestMeasuredPixels = typeof event.measuredLength === "number" 
        ? event.measuredLength 
        : parseFloat(String(event.measuredLength || "0"));
      
      lblMeasuredPixels.textContent = `${latestMeasuredPixels.toFixed(2)} px`;
      
      // Hide active banner
      calibrationActiveBanner.classList.remove("visible");
      
      // Automatically open sidebar to show Step 2 Calibration Form
      appShell.classList.add("sidebar-visible");
      
      // Show form configuration
      calibrationFormSection.style.display = "flex";
      
      // Trigger card visual highlight animation
      const card = document.querySelector(".calibration-card") as HTMLElement;
      if (card) {
        card.classList.remove("highlight");
        void card.offsetWidth; // Trigger reflow
        card.classList.add("highlight");
      }
      
      // Stop Amber pulsing on topbar calibration button
      btnStartCalibration.classList.remove("calibrating");
      btnCancelCalibration.style.display = "none";
      
      // Select select tool automatically in UI
      setToolButtonActive(btnToolSelect);
    });

    viewer.measurements.calibration.on("scaleCalculated", (event) => {
      logMessage(`Calibration scale calculated internally: ${event.scale.label}`);
    });

    // Render scales library list
    function renderScalesLibrary(scales: MeasurementScale[]) {
      scalesList.innerHTML = "";
      
      // Get locally saved custom scales
      const localCustom = getLocalCustomScales();
      
      // Merge local scales that are not already present in viewer list
      const merged: Array<MeasurementScale & { isCustom?: boolean }> = [...scales];
      localCustom.forEach(local => {
        const exists = scales.some(s => s.label === local.label);
        if (!exists) {
          merged.push({
            label: local.label,
            value: local.value,
            metric: local.metric,
            metricUnit: local.metricUnit as any,
            dimPrecision: local.dimPrecision,
            isSelected: false,
            isCustom: true
          });
        }
      });
      
      if (merged.length === 0) {
        scalesList.innerHTML = `<div class="empty-state-text">No scales loaded.</div>`;
        return;
      }
      
      merged.forEach(scale => {
        const itemEl = document.createElement("div");
        itemEl.className = "scale-item";
        if (scale.isSelected) {
          itemEl.classList.add("active-selected");
        }
        
        itemEl.innerHTML = `
          <div class="scale-item-left">
            <div class="scale-item-icon-wrapper">
              <svg class="scale-item-ruler-svg" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
                <path stroke-linecap="round" stroke-linejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
              </svg>
            </div>
            <div class="scale-item-info">
              <span class="scale-item-label">${scale.label}</span>
              <span class="scale-item-val">${scale.value} (${scale.metricUnit})</span>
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
        
        // Click item to select it
        itemEl.addEventListener("click", (e) => {
          // Prevent selection when clicking delete
          if ((e.target as HTMLElement).closest(".btn-scale-delete")) return;
          
          try {
            logMessage(`Selecting scale: ${scale.label}...`);
            viewer.measurements.scale.add({
              scale: {
                ...scale,
                isSelected: true
              }
            });
          } catch (err: any) {
            logMessage(`Error selecting scale: ${err.message}`, true);
          }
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
              logMessage(`Deleted custom scale presets for '${label}'.`);
              renderScalesLibrary(scales);
            }
          });
        }
        
        scalesList.appendChild(itemEl);
      });
    }

    // Subscribe to active scale snapshot updates
    viewer.measurements.scale.on("snapshot", (snapshot) => {
      console.log("Scales snapshot:", snapshot);
      const selectedScale = snapshot.scales.find(s => s.isSelected);
      if (selectedScale) {
        scaleBadge.textContent = "Calibrated";
        scaleBadge.className = "scale-status-badge calibrated";
        scaleDisplay.textContent = `${selectedScale.label} = ${selectedScale.value}`;
        lblUnitSystem.textContent = selectedScale.metric as any === "IMPERIAL" || selectedScale.metric as any === 2 || selectedScale.metric as any === "2" ? "Imperial" : "Metric";
        lblPrecision.textContent = selectedScale.dimPrecision.toString();
      } else {
        resetScaleState();
      }

      // Render scales list using merged view
      renderScalesLibrary(snapshot.scales);
    });

    // Tool Button toggles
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

    // Calibration Triggers
    btnStartCalibration.addEventListener("click", () => {
      // Set UI state to calibrating
      btnStartCalibration.classList.add("calibrating");
      btnCancelCalibration.style.display = "inline-flex";
      
      // Show floating calibration banner
      calibrationActiveBanner.classList.add("visible");
      
      // Reset details
      calibrationFormSection.style.display = "none";
      
      // Start V2 Calibration process
      activeCalibrationId = viewer.measurements.calibration.start();
      logMessage("Calibration started: Draw a reference line of known length on the blueprint.");
    });

    btnCancelCalibration.addEventListener("click", () => {
      btnStartCalibration.classList.remove("calibrating");
      btnCancelCalibration.style.display = "none";
      
      // Hide floating banner
      calibrationActiveBanner.classList.remove("visible");
      
      if (activeCalibrationId) {
        viewer.measurements.calibration.cancel({ requestId: activeCalibrationId });
        activeCalibrationId = null;
      }
      
      viewer.tools.clear();
      setToolButtonActive(btnToolSelect);
      logMessage("Calibration process cancelled.");
    });

    // Switch between Metric/Imperial in calibration form
    selectSystem.addEventListener("change", () => {
      if (selectSystem.value === "METRIC") {
        metricInputsGroup.style.display = "block";
        imperialInputsGroup.style.display = "none";
      } else {
        metricInputsGroup.style.display = "none";
        imperialInputsGroup.style.display = "block";
      }
    });

    // Handle Form Submit (Calculate and Apply scale)
    calibrationForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      
      if (!activeCalibrationId) {
        logMessage("No active calibration session found.", true);
        return;
      }
      
      try {
        logMessage("Calculating scale values...");
        const isMetric = selectSystem.value === "METRIC";
        
        let calculatedResult;
        
        if (isMetric) {
          calculatedResult = await viewer.measurements.calibration.calculate({
            requestId: activeCalibrationId,
            measurementSystem: 1, // Metric
            metricUnit: selectMetricUnit.value as MeasurementScaleMetricUnit,
            calibrateCorrectionMetricValue: parseFloat(inputMetricValue.value),
            dimPrecision: 2
          });
        } else {
          calculatedResult = await viewer.measurements.calibration.calculate({
            requestId: activeCalibrationId,
            measurementSystem: 2, // Imperial
            calibrateCorrectionFeetValue: parseInt(inputImperialFeet.value, 10),
            calibrateCorrectionInchValue: parseFloat(inputImperialInches.value),
            dimPrecision: 2
          });
        }
        
        if (calculatedResult && calculatedResult.scale) {
          logMessage(`Scale calculated. Applying: ${calculatedResult.scale.label} = ${calculatedResult.scale.value}`);
          
          // Apply scale to document
          const snapshot = await viewer.measurements.calibration.apply({
            requestId: activeCalibrationId || undefined,
            scale: calculatedResult.scale
          });
          
          logMessage("Calibration applied successfully.");
          
          // Update Sidebar scale displays using applied values
          const selectedScale = snapshot.scales.find(s => s.isSelected);
          if (selectedScale) {
            scaleBadge.textContent = "Calibrated";
            scaleBadge.className = "scale-status-badge calibrated";
            scaleDisplay.textContent = `${selectedScale.label} = ${selectedScale.value}`;
            lblUnitSystem.textContent = selectedScale.metric as any === "IMPERIAL" || selectedScale.metric as any === 2 || selectedScale.metric as any === "2" ? "Imperial" : "Metric";
            lblPrecision.textContent = selectedScale.dimPrecision.toString();
          }
          
          // Close Form
          calibrationFormSection.style.display = "none";
          activeCalibrationId = null;
        }
      } catch (err: any) {
        logMessage(`Calibration Error: ${err.message}`, true);
      }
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

    // TAB SWITCHER FUNCTIONALITY
    tabBtnCalibrate.addEventListener("click", () => {
      tabBtnCalibrate.classList.add("active");
      tabBtnCalculator.classList.remove("active");
      panelCalibrate.classList.add("active");
      panelCalculator.classList.remove("active");
    });

    tabBtnCalculator.addEventListener("click", () => {
      tabBtnCalculator.classList.add("active");
      tabBtnCalibrate.classList.remove("active");
      panelCalculator.classList.add("active");
      panelCalibrate.classList.remove("active");
    });

    // SEGMENTED METRIC/IMPERIAL TOGGLE
    let activeCalculatorSystem: "METRIC" | "IMPERIAL" = "METRIC";

    btnToggleMetric.addEventListener("click", () => {
      btnToggleMetric.classList.add("active");
      btnToggleImperial.classList.remove("active");
      activeCalculatorSystem = "METRIC";
      
      // Update unit dropdown
      scaleCalcUnit.innerHTML = `
        <option value="Meter" selected>Meter</option>
        <option value="Centimeter">Centimeter</option>
        <option value="Millimeter">Millimeter</option>
        <option value="Decimeter">Decimeter</option>
        <option value="Kilometer">Kilometer</option>
      `;
    });

    btnToggleImperial.addEventListener("click", () => {
      btnToggleImperial.classList.add("active");
      btnToggleMetric.classList.remove("active");
      activeCalculatorSystem = "IMPERIAL";
      
      // Update unit dropdown
      scaleCalcUnit.innerHTML = `
        <option value="Feet" selected>Feet</option>
        <option value="Inch">Inch</option>
        <option value="Yard">Yard</option>
        <option value="Mile">Mile</option>
      `;
    });

    // PRESET PILLS LOGIC
    const pillButtons = panelCalculator.querySelectorAll(".pill-btn");
    pillButtons.forEach(btn => {
      btn.addEventListener("click", () => {
        // Clear active states
        pillButtons.forEach(b => b.classList.remove("active"));
        btn.classList.add("active");
        
        const ratio = btn.getAttribute("data-ratio") || "1";
        scaleCalcSheet.value = "1";
        scaleCalcActual.value = ratio;
      });
    });

    // Reset preset active when typing custom values
    scaleCalcSheet.addEventListener("input", () => pillButtons.forEach(b => b.classList.remove("active")));
    scaleCalcActual.addEventListener("input", () => pillButtons.forEach(b => b.classList.remove("active")));

    // REFRESH BUTTON
    btnScaleCalcRefresh.addEventListener("click", () => {
      logMessage("Re-requesting scales snapshot...");
      viewer.measurements.scale.request();
    });

    // CALCULATOR FORM SUBMIT (Save & Apply Scale)
    scaleCalcForm.addEventListener("submit", (e) => {
      e.preventDefault();
      
      const sheetVal = parseFloat(scaleCalcSheet.value);
      const actualVal = parseFloat(scaleCalcActual.value);
      const unit = scaleCalcUnit.value;
      const precision = parseInt(scaleCalcPrecision.value, 10);
      
      if (isNaN(sheetVal) || isNaN(actualVal) || sheetVal <= 0 || actualVal <= 0) {
        logMessage("Please enter valid positive numbers for Sheet and Actual.", true);
        return;
      }
      
      const label = `1:${(actualVal / sheetVal).toFixed(1).replace(/\.0$/, '')}`;
      const value = (actualVal / sheetVal).toString();
      const preciseValue = actualVal / sheetVal;
      const numSystem = activeCalculatorSystem === "METRIC" ? 1 : 2;
      
      try {
        logMessage(`Registering calculated scale: ${label}...`);
        
        // Add to local custom scales history list
        const localCustom = getLocalCustomScales();
        const exists = localCustom.some(s => s.label === label);
        if (!exists) {
          localCustom.push({
            label,
            value,
            preciseValue,
            metric: numSystem,
            metricUnit: unit,
            dimPrecision: precision,
            isCustom: true
          });
          saveLocalCustomScales(localCustom);
        }
        
        // Apply via SDK
        viewer.measurements.scale.add({
          scale: {
            label,
            value,
            preciseValue,
            metric: numSystem,
            metricUnit: unit as any,
            dimPrecision: precision,
            isSelected: true
          }
        });
        
        logMessage(`Calculated scale '${label}' applied.`);
      } catch (err: any) {
        logMessage(`Scale Apply Error: ${err.message}`, true);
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
    document.documentElement.style.setProperty('--window-width', window.innerWidth.toString());
  };
  window.addEventListener("resize", updateWindowWidth);
  updateWindowWidth();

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
