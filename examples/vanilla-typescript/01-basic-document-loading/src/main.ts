import { createViewer } from "@rasterex/viewer";
import "./style.css";

// STEP 1: Define viewer options and target URL presets
const DEFAULT_PDF_1_PRESET = "https://res.cloudinary.com/dvgeew3bj/image/upload/v1779169700/Main_version_1.pdf_1_ifrgjq.pdf";
const DEFAULT_PDF_2_PRESET = "https://ontheline.trincoll.edu/images/bookdown/sample-local-pdf.pdf";

// Get DOM Elements
const loadingSpinner = document.getElementById("loading-spinner") as HTMLDivElement;
const docLoadingSpinner = document.getElementById("doc-loading-spinner") as HTMLDivElement;
const docLoadingText = document.getElementById("doc-loading-text") as HTMLParagraphElement;
const statusIndicator = document.getElementById("status-indicator") as HTMLDivElement;
const statusText = document.getElementById("status-text") as HTMLSpanElement;
const logText = document.getElementById("log-text") as HTMLDivElement;

const btnOpenUrl = document.getElementById("btn-open-url") as HTMLButtonElement;
const docUrlInput = document.getElementById("doc-url") as HTMLInputElement;

const presetPdf1 = document.getElementById("preset-pdf-1") as HTMLDivElement;
const presetPdf2 = document.getElementById("preset-pdf-2") as HTMLDivElement;

const metaSection = document.getElementById("meta-section") as HTMLDivElement;
const metaName = document.getElementById("meta-name") as HTMLElement;
const metaMime = document.getElementById("meta-mime") as HTMLElement;
const metaPages = document.getElementById("meta-pages") as HTMLElement;

// Responsive UI elements
const sidebarToggle = document.getElementById("sidebar-toggle") as HTMLButtonElement;
const appShell = document.querySelector(".app-shell") as HTMLElement;
const viewerViewport = document.querySelector(".viewer-viewport") as HTMLElement;

// Local upload tracking removed

// Helper to write to the console log area
function logMessage(message: string, isError = false) {
  const timestamp = new Date().toLocaleTimeString();
  logText.textContent = `[${timestamp}] ${message}`;
  if (isError) {
    logText.style.color = "var(--error)";
  } else {
    logText.style.color = "var(--text-secondary)";
  }
}

// Helper to update status bar states
function updateStatus(state: "disconnected" | "mounting" | "handshaking" | "ready" | "error", message: string) {
  statusIndicator.className = "status-indicator";
  statusText.textContent = state.toUpperCase();

  if (state === "ready") {
    statusIndicator.classList.add("ready");
    statusText.style.color = "var(--success)";
  } else if (state === "mounting" || state === "handshaking") {
    statusIndicator.classList.add("loading");
    statusText.style.color = "var(--warning)";
  } else if (state === "error") {
    statusIndicator.classList.add("error");
    statusText.style.color = "var(--error)";
  } else {
    statusText.style.color = "var(--text-secondary)";
  }

  logMessage(message, state === "error");
}

// Toggle Responsive Sidebar
function toggleSidebar() {
  appShell.classList.toggle("sidebar-visible");
}

// Close Responsive Sidebar
function closeSidebar() {
  appShell.classList.remove("sidebar-visible");
}

async function initializeViewer() {
  updateStatus("mounting", "Mounting iframe in container...");

  // STEP 2: Create viewer instance
  // Note: The container element (#rx-viewer) has CSS height/width rules defined in style.css.
  const viewer = createViewer({
    container: "#rx-viewer",
    viewerUrl: "https://sandbox.rasterex.com", // Target server/rendering engine
    debug: true, // Emits verbose messages to developers console
    iframeAttributes: {
      scrolling: "no"
    }
  });

  // STEP 3: Setup diagnostics listeners
  viewer.diagnostics.on("iframe.mount.resolved", (event) => {
    logMessage(`IFrame mounted: ${event.sdkInstanceId}`);
  });

  viewer.diagnostics.on("handshake.complete", (event) => {
    logMessage(`Protocol Handshake established. Canvas version: ${event.canvasVersion}`);
  });

  viewer.diagnostics.on("transport.error", (event) => {
    const errorMsg = event.error instanceof Error ? event.error.message : String(event.error);
    logMessage(`Transport error encountered: ${errorMsg}`, true);
  });

  try {
    // STEP 4: Mount the IFrame
    await viewer.mount();
    updateStatus("handshaking", "Viewer mounted. Waiting for ready handshake...");

    // STEP 5: Run ready handshake protocol
    await viewer.ready();
    updateStatus("ready", "Viewer ready to load documents.");
    
    // Hide the loader layout
    if (loadingSpinner) {
      loadingSpinner.style.opacity = "0";
      setTimeout(() => {
        loadingSpinner.style.display = "none";
      }, 300);
    }

    // Enable remote control UI elements
    btnOpenUrl.disabled = false;
    presetPdf1.style.pointerEvents = "auto";
    presetPdf2.style.pointerEvents = "auto";

    // Helper function to show/hide the document loading spinner
    function showDocLoader(text: string) {
      if (docLoadingSpinner && docLoadingText) {
        docLoadingText.textContent = text;
        docLoadingSpinner.style.display = "flex";
        // Force reflow for CSS opacity transitions
        docLoadingSpinner.offsetHeight; 
        docLoadingSpinner.style.opacity = "1";
      }
    }

    function hideDocLoader() {
      if (docLoadingSpinner) {
        docLoadingSpinner.style.opacity = "0";
        setTimeout(() => {
          docLoadingSpinner.style.display = "none";
        }, 200); // match transition duration
      }
    }

    // STEP 6: Register file state events
    viewer.documents.on("opening", (event) => {
      const fileName = event.displayName || "document";
      logMessage(`Opening file: ${fileName}`);
      showDocLoader(`Loading ${fileName}...`);
      metaSection.style.display = "none";
      closeSidebar(); // Automatically collapse controls overlay on mobile once load starts
    });

    viewer.documents.on("fileInfo", (event) => {
      if (event.fileInfo) {
        metaSection.style.display = "flex";
        metaName.textContent = event.fileInfo.name || "Unknown Document";
        metaMime.textContent = event.fileInfo.url ? event.fileInfo.url.split(".").pop()?.toUpperCase() || "N/A" : "N/A";
      }
    });

    viewer.documents.on("pageList", (event) => {
      metaPages.textContent = `${event.currentPage} / ${event.pageCount}`;
    });

    viewer.documents.on("opened", (event) => {
      logMessage(`Document loaded successfully! Active file ID: ${event.activeId}`);
      hideDocLoader();
    });

    viewer.documents.on("failed", (event) => {
      logMessage(`Document load failed: ${event.error.message}`, true);
      metaSection.style.display = "none";
      hideDocLoader();
    });

    // STEP 7: Bind Action Button Handlers
    // Action 1: Open remote URL
    btnOpenUrl.addEventListener("click", async () => {
      const url = docUrlInput.value.trim();
      if (!url) {
        logMessage("Please enter a valid document URL first.", true);
        return;
      }
      
      const fileName = url.split("/").pop() || "drawing.dwg";
      try {
        await viewer.documents.open({
          url,
          displayName: fileName,
          cacheId: `cache_${fileName}`
        });
      } catch (err: any) {
        logMessage(`Open Error: ${err.message}`, true);
      }
    });

    // Action 3: Preset Buttons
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

    // Cleanup logic on browser window unload
    window.addEventListener("beforeunload", () => {
      viewer.destroy();
    });

  } catch (error: any) {
    updateStatus("error", `Initialization failed: ${error.message}`);
  }
}

// Run integration once DOM elements are rendered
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
  
  // Close drawer if clicking viewport or background overlay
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
