import { createViewer } from "@rasterex/viewer";
import "./style.css";

// Preset comparison PDF URLs
const PRESET_BG_URL = "https://res.cloudinary.com/dvgeew3bj/image/upload/v1779169700/Main_version_1.pdf_1_ifrgjq.pdf";
const PRESET_OVERLAY_URL = "https://res.cloudinary.com/dvgeew3bj/image/upload/v1779169700/Main_version_1.pdf_1_ifrgjq.pdf";
const COMPARE_EQUAL_COLOR = "rgb(128,128,128)";

// Get DOM elements
const loadingSpinner = document.getElementById("loading-spinner") as HTMLDivElement;
const compareLoadingOverlay = document.getElementById("compare-loading-overlay") as HTMLDivElement;
const compareLoaderText = document.getElementById("compare-loader-text") as HTMLParagraphElement;
const statusIndicator = document.getElementById("status-indicator") as HTMLDivElement;
const statusText = document.getElementById("status-text") as HTMLSpanElement;
const logText = document.getElementById("log-text") as HTMLDivElement;

// Toolbar buttons
const btnCompareRun = document.getElementById("btn-compare-run") as HTMLButtonElement;
const btnCompareAlign = document.getElementById("btn-compare-align") as HTMLButtonElement;
const btnCompareSave = document.getElementById("btn-compare-save") as HTMLButtonElement;
const compareStatusBadge = document.getElementById("compare-status-badge") as HTMLSpanElement;

// Sidebar Form Inputs
const bgUrlInput = document.getElementById("bg-url") as HTMLInputElement;
const overlayUrlInput = document.getElementById("overlay-url") as HTMLInputElement;
const colorBgSelect = document.getElementById("color-bg") as HTMLSelectElement;
const colorOverlaySelect = document.getElementById("color-overlay") as HTMLSelectElement;
const dpiInput = document.getElementById("input-dpi") as HTMLInputElement;

const presetLoadPair = document.getElementById("preset-load-pair") as HTMLDivElement;

// Metadata sheet displays
const compareMetadataSection = document.getElementById("compare-metadata-section") as HTMLDivElement;
const lblCompareMode = document.getElementById("lbl-compare-mode") as HTMLSpanElement;
const lblCompareDpi = document.getElementById("lbl-compare-dpi") as HTMLSpanElement;
const lblCompareBg = document.getElementById("lbl-compare-bg") as HTMLSpanElement;
const lblCompareOverlay = document.getElementById("lbl-compare-overlay") as HTMLSpanElement;

// Layout responsive controls
const sidebarToggle = document.getElementById("sidebar-toggle") as HTMLButtonElement;
const appShell = document.querySelector(".app-shell") as HTMLElement;
const viewerViewport = document.querySelector(".viewer-viewport") as HTMLElement;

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

function updateCompareStatus(text: string, type: "idle" | "loading" | "complete" | "error") {
  compareStatusBadge.textContent = text;
  compareStatusBadge.className = "sdk-badge";
  
  if (type === "loading") {
    compareStatusBadge.style.background = "rgba(245, 158, 11, 0.1)";
    compareStatusBadge.style.borderColor = "rgba(245, 158, 11, 0.2)";
    compareStatusBadge.style.color = "#f59e0b";
  } else if (type === "complete") {
    compareStatusBadge.style.background = "rgba(34, 177, 76, 0.1)";
    compareStatusBadge.style.borderColor = "rgba(34, 177, 76, 0.2)";
    compareStatusBadge.style.color = "#58d67c";
  } else if (type === "error") {
    compareStatusBadge.style.background = "rgba(239, 68, 68, 0.1)";
    compareStatusBadge.style.borderColor = "rgba(239, 68, 68, 0.2)";
    compareStatusBadge.style.color = "#ef4444";
  } else {
    compareStatusBadge.style.background = "rgba(148, 163, 184, 0.1)";
    compareStatusBadge.style.borderColor = "rgba(148, 163, 184, 0.2)";
    compareStatusBadge.style.color = "var(--text-secondary)";
  }
}

function logPayload(label: string, payload: Record<string, unknown>) {
  console.log(label, JSON.stringify(payload, null, 2));
}

function toggleSidebar() {
  appShell.classList.toggle("sidebar-visible");
}

function closeSidebar() {
  appShell.classList.remove("sidebar-visible");
}

// Helpers to show/hide comparison spinner overlay
function showCompareOverlay(text: string) {
  compareLoaderText.textContent = text;
  compareLoadingOverlay.style.display = "flex";
  compareLoadingOverlay.style.opacity = "1";
}

function hideCompareOverlay() {
  compareLoadingOverlay.style.opacity = "0";
  setTimeout(() => {
    compareLoadingOverlay.style.display = "none";
  }, 200);
}

async function initializeViewer() {
  updateStatus("mounting", "Mounting iframe in container...");

  // Create viewer instance
  const viewer = createViewer({
    container: "#rx-viewer",
    // viewerUrl: "https://sandbox.rasterex.com",
    viewerUrl: "https://sandbox.rasterex.com",
    debug: true,
    iframeAttributes: {
      scrolling: "no"
    }
  });

  const cleanups: Array<() => void> = [];
  let operationInFlight = false;
  let hasComparisonResult = false;

  function setCompareOperationInFlight(isRunning: boolean) {
    operationInFlight = isRunning;
    btnCompareRun.disabled = isRunning;
    btnCompareAlign.disabled = isRunning;
    btnCompareSave.disabled = isRunning || !hasComparisonResult;
  }

  function cleanupViewer() {
    for (const unsub of cleanups) {
      unsub();
    }
    viewer.destroy();
  }

  // Setup diagnostics listeners
  cleanups.push(
    viewer.diagnostics.on("iframe.mount.resolved", () => {
      updateStatus("handshaking", "Iframe mounted. Initiating handshake...");
    }),

    viewer.diagnostics.on("handshake.complete", (event) => {
      updateStatus("ready", `Viewer connection ready! Canvas v${event.canvasVersion}`);
      loadingSpinner.style.opacity = "0";
      setTimeout(() => {
        loadingSpinner.style.display = "none";
      }, 300);
    }),

    viewer.diagnostics.on("transport.error", (event) => {
      const errorMsg = event.error instanceof Error ? event.error.message : String(event.error);
      logMessage(`Transport Error: ${errorMsg}`, true);
    })
  );

  try {
    await viewer.mount();
    await viewer.ready();

    // Enable UI elements once ready
    setCompareOperationInFlight(false);
    presetLoadPair.style.pointerEvents = "auto";

    // Subscribe to Comparison Events (Global message channel events)
    cleanups.push(
      viewer.canvas.on("comparisonComplete", (message) => {
        console.log("COMPARISON COMPLETE RAW", message);
        console.log("COMPARISON RESULT", message.payload);
      }),

      viewer.canvas.on("comparisonError", (message) => {
        console.error("COMPARISON ERROR RAW", message);
      }),

      viewer.compare.on("progressStart", (event) => {
        const msg = event?.message || "Analyzing documents...";
        logMessage(`Comparison Progress: ${msg}`);
        showCompareOverlay(msg);
        updateCompareStatus("Analyzing...", "loading");

        // Auto-collapse sidebar on mobile screen immediately to maximize workspace visibility
        if (window.innerWidth < 900) {
          closeSidebar();
        }
      }),

      viewer.compare.on("progressEnd", () => {
        logMessage("Comparison calculations complete, rendering results...");
        hideCompareOverlay();
      }),

      viewer.compare.on("comparisonComplete", (result) => {
        console.log("COMPARISON COMPLETE EVENT", result);

        if (!result) {
          // Stage 1 of interactive align: ready for point selection
          hideCompareOverlay();
          logMessage("Ready for point selection. Click two alignment points in the viewport.");
          updateCompareStatus("Pick Points", "loading");
          return;
        }

        // Stage 2 of interactive align, or normal compare complete
        hasComparisonResult = true;
        setCompareOperationInFlight(false);
        hideCompareOverlay();
        logMessage("Comparison / Alignment completed successfully.");
        updateCompareStatus(result.mode === "align" ? "Aligned" : "Compared", "complete");

        // Auto-collapse sidebar on mobile screen to maximize workspace visibility
        if (window.innerWidth < 900) {
          closeSidebar();
        }

        // Populate metadata card
        compareMetadataSection.style.display = "flex";
        lblCompareMode.textContent = result.mode || "compare";
        lblCompareDpi.textContent = String(result.dpi || 96);

        const backgroundSource = result.backgroundUrl ?? result.activeFileUrl;
        const overlaySource = result.overlayUrl ?? result.otherFileUrl;
        const bgName = backgroundSource?.split("/").pop() || "Background (A)";
        const overlayName = overlaySource?.split("/").pop() || "Overlay (B)";
        
        lblCompareBg.textContent = bgName;
        lblCompareBg.title = backgroundSource || "";
        
        lblCompareOverlay.textContent = overlayName;
        lblCompareOverlay.title = overlaySource || "";
        
        // Highlight metadata card
        const card = compareMetadataSection.querySelector(".details-card") as HTMLElement;
        if (card) {
          card.classList.remove("highlight");
          void card.offsetWidth; // trigger reflow
          card.classList.add("highlight");
        }
      }),

      viewer.compare.on("comparisonError", (event) => {
        console.error("COMPARISON ERROR EVENT", event);
        setCompareOperationInFlight(false);
        hideCompareOverlay();
        logMessage(`Comparison Error: ${event.message}`, true);
        updateCompareStatus("Error", "error");
      }),

      viewer.compare.on("compareSaveComplete", (outputName) => {
        logMessage(`Comparison file saved successfully: ${outputName || "comparison_output.pdf"}`);
        updateCompareStatus("Saved", "complete");
      })
    );

    // Run Comparison Trigger
    btnCompareRun.addEventListener("click", () => {
      if (operationInFlight) {
        logMessage("A compare or align operation is already running.", true);
        return;
      }

      const backgroundUrl = bgUrlInput.value.trim();
      const overlayUrl = overlayUrlInput.value.trim();
      const backgroundColor = colorBgSelect.value;
      const overlayColor = colorOverlaySelect.value;
      const dpi = parseInt(dpiInput.value, 10) || 96;
      const payload = {
        backgroundUrl,
        overlayUrl,
        backgroundColor,
        overlayColor,
        equalColor: COMPARE_EQUAL_COLOR,
        dpi
      };

      if (!backgroundUrl || !overlayUrl) {
        logMessage("Please enter valid Background and Overlay document URLs.", true);
        return;
      }

      try {
        logMessage(`Starting comparison between A and B...`);
        logPayload("COMPARE PAYLOAD", payload);
        setCompareOperationInFlight(true);
        viewer.canvas.send("compare", payload);
      } catch (err: any) {
        setCompareOperationInFlight(false);
        logMessage(`Compare Command Error: ${err.message}`, true);
      }
    });

    // Run Alignment Trigger
    btnCompareAlign.addEventListener("click", () => {
      if (operationInFlight) {
        logMessage("A compare or align operation is already running.", true);
        return;
      }

      const backgroundUrl = bgUrlInput.value.trim();
      const overlayUrl = overlayUrlInput.value.trim();
      const backgroundColor = colorBgSelect.value;
      const overlayColor = colorOverlaySelect.value;
      const dpi = parseInt(dpiInput.value, 10) || 96;
      const payload = {
        backgroundUrl,
        overlayUrl,
        backgroundColor,
        overlayColor,
        equalColor: COMPARE_EQUAL_COLOR,
        dpi
      };

      if (!backgroundUrl || !overlayUrl) {
        logMessage("Please enter valid Background and Overlay document URLs.", true);
        return;
      }

      try {
        logMessage(`Opening comparison alignment helper view...`);
        logPayload("ALIGN PAYLOAD", payload);
        setCompareOperationInFlight(true);
        viewer.canvas.send("align", payload);
      } catch (err: any) {
        setCompareOperationInFlight(false);
        logMessage(`Align Command Error: ${err.message}`, true);
      }
    });

    // Save Comparison Output
    btnCompareSave.addEventListener("click", () => {
      if (!hasComparisonResult) {
        logMessage("Run a comparison or alignment before saving.", true);
        return;
      }

      try {
        const outputName = `compared-output-${Date.now()}.pdf`;
        logMessage("Requesting server-side print to save compared file...");
        logPayload("COMPARE SAVE PAYLOAD", { outputName });
        viewer.compare.save({ outputName });
      } catch (err: any) {
        logMessage(`Save Error: ${err.message}`, true);
      }
    });

    // Populate preset inputs click handler
    presetLoadPair.addEventListener("click", () => {
      bgUrlInput.value = PRESET_BG_URL;
      overlayUrlInput.value = PRESET_OVERLAY_URL;
      logMessage("Populated sample document URLs into inputs.");
    });

    // Cleanup logic on unmount
    window.addEventListener("beforeunload", () => {
      cleanupViewer();
    });

  } catch (error: any) {
    cleanupViewer();
    loadingSpinner.style.display = "none";
    hideCompareOverlay();
    btnCompareRun.disabled = true;
    btnCompareAlign.disabled = true;
    btnCompareSave.disabled = true;
    presetLoadPair.style.pointerEvents = "none";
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
  btnCompareRun.disabled = true;
  btnCompareAlign.disabled = true;
  btnCompareSave.disabled = true;
  presetLoadPair.style.pointerEvents = "none";
  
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
