import { createViewer } from "@rasterex/viewer";
import "./style.css";

// STEP 1: Define URL Presets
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

// Toolbar Elements
const btnToolSelect = document.getElementById("btn-tool-select") as HTMLButtonElement;
const btnToolRect = document.getElementById("btn-tool-rect") as HTMLButtonElement;
const btnToolArrow = document.getElementById("btn-tool-arrow") as HTMLButtonElement;
const btnToolText = document.getElementById("btn-tool-text") as HTMLButtonElement;
const btnToolErase = document.getElementById("btn-tool-erase") as HTMLButtonElement;

// Persistence Elements
const btnSaveMarkups = document.getElementById("btn-save-markups") as HTMLButtonElement;
const toggleAutoSave = document.getElementById("toggle-auto-save") as HTMLInputElement;

// Sidebar Panels
const detailsSection = document.getElementById("details-section") as HTMLDivElement;

// Properties Controls
const colorDots = document.querySelectorAll(".color-dot") as NodeListOf<HTMLButtonElement>;
const colorPickerCustom = document.getElementById("color-picker-custom") as HTMLInputElement;
const sliderLineWidth = document.getElementById("slider-line-width") as HTMLInputElement;
const valLineWidth = document.getElementById("val-line-width") as HTMLSpanElement;
const sliderOpacity = document.getElementById("slider-opacity") as HTMLInputElement;
const valOpacity = document.getElementById("val-opacity") as HTMLSpanElement;

// Selection Info Controls
const detailType = document.getElementById("detail-type") as HTMLSpanElement;
const detailGuid = document.getElementById("detail-guid") as HTMLSpanElement;
const detailAuthor = document.getElementById("detail-author") as HTMLSpanElement;
const detailDate = document.getElementById("detail-date") as HTMLSpanElement;
const btnDeleteSelected = document.getElementById("btn-delete-selected") as HTMLButtonElement;

// Layout responsive toggle
const sidebarToggle = document.getElementById("sidebar-toggle") as HTMLButtonElement;
const appShell = document.querySelector(".app-shell") as HTMLElement;
const viewerViewport = document.querySelector(".viewer-viewport") as HTMLElement;

// State Variables
let activeToolButton: HTMLButtonElement = btnToolSelect;
let selectedAnnotationGuid: string | null = null;
let currentStyle = {
  strokeColor: "#ff0000",
  lineWidth: 3,
  transparency: 0 // 0 transparency = 100% opacity
};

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

// Toggle Responsive Sidebar
function toggleSidebar() {
  appShell.classList.toggle("sidebar-visible");
}

function closeSidebar() {
  appShell.classList.remove("sidebar-visible");
}

async function initializeViewer() {
  updateStatus("mounting", "Mounting iframe in container...");

  // STEP 2: Create viewer instance (with scrolling=no to prevent resize scrollbar blinking)
  const viewer = createViewer({
    container: "#rx-viewer",
    viewerUrl: "https://sandbox.rasterex.com",
    debug: true,
    iframeAttributes: {
      scrolling: "no"
    }
  });

  // STEP 3: Setup diagnostics listeners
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
    // Mount & wait for ready handshake
    await viewer.mount();
    await viewer.ready();

    // Enable remote control UI elements once handshake resolves
    btnOpenUrl.disabled = false;
    presetPdf1.style.pointerEvents = "auto";
    presetPdf2.style.pointerEvents = "auto";

    // Set initial global styles
    updateGlobalStyles(viewer);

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

    // STEP 4: Subscribe to Document API events
    viewer.documents.on("opening", (event) => {
      showDocLoader(`Opening file: ${event.displayName}...`);
      
      // Auto-collapse sidebar on mobile screen once loading starts
      if (window.innerWidth < 900) {
        closeSidebar();
      }
    });

    viewer.documents.on("opened", (event) => {
      logMessage(`Document loaded successfully: ${event.activeId}`);
      hideDocLoader();
    });

    viewer.documents.on("failed", (event) => {
      logMessage(`Document load failed: ${event.error.message}`, true);
      hideDocLoader();
    });

    // STEP 5: Subscribe to Annotation API events (created, selected, deleted)
    viewer.annotations.on("created", async (event) => {
      const guid = typeof event.data === "string" ? event.data : (event.data?.UniqueID as string || event.guid);
      logMessage(`Annotation Created [GUID: ${guid.slice(0, 8)}...]`);
      
      // Trigger Auto-Save if enabled
      if (toggleAutoSave.checked) {
        try {
          logMessage("Auto-saving markups...");
          await viewer.annotations.save();
          logMessage("Markups saved successfully (Auto-Save).");
        } catch (err: any) {
          logMessage(`Auto-Save Error: ${err.message}`, true);
        }
      }
    });

    viewer.annotations.on("selected", async (event) => {
      selectedAnnotationGuid = event.guid;
      logMessage(`Annotation Selected [GUID: ${selectedAnnotationGuid.slice(0, 8)}...]`);
      
      // Show details panel
      detailsSection.style.display = "flex";
      detailGuid.textContent = selectedAnnotationGuid;
      
      try {
        // Query styles for selected markup
        logMessage(`Retrieving properties for ${selectedAnnotationGuid.slice(0, 8)}...`);
        const result = await viewer.styles.getAnnotationProperties({ guid: selectedAnnotationGuid });
        
        if (result.success && result.props) {
          const props = result.props;
          
          // Show properties metadata in sidebar
          detailType.textContent = typeof result.type === "string" ? result.type : "Unknown";
          detailAuthor.textContent = typeof result.author === "string" ? result.author : "Guest";
          detailDate.textContent = typeof result.timestamp === "number" || typeof result.timestamp === "string" || typeof result.timestamp === "bigint" ? new Date(Number(result.timestamp)).toLocaleString() : "N/A";
          
          // Update color picker dots in sidebar to match selected annotation
          if (props.strokeColor) {
            updateColorSelection(props.strokeColor);
            currentStyle.strokeColor = props.strokeColor;
          }
          
          // Update line width slider to match selected annotation
          if (props.lineWidth) {
            sliderLineWidth.value = props.lineWidth.toString();
            valLineWidth.textContent = `${props.lineWidth}px`;
            currentStyle.lineWidth = props.lineWidth;
          }
          
          // Update transparency/opacity slider to match selected annotation
          if (props.transparency !== undefined) {
            const opacity = 100 - props.transparency;
            sliderOpacity.value = opacity.toString();
            valOpacity.textContent = `${opacity}%`;
            currentStyle.transparency = props.transparency;
          }
        }
      } catch (err: any) {
        logMessage(`Properties Fetch Error: ${err.message}`, true);
      }
    });

    viewer.annotations.on("deleted", (event) => {
      const guid = event.guid;
      logMessage(`Annotation Deleted [GUID: ${guid.slice(0, 8)}...]`);
      
      // If deleted item matches selected, hide details pane
      if (selectedAnnotationGuid === guid) {
        selectedAnnotationGuid = null;
        detailsSection.style.display = "none";
        
        detailGuid.textContent = "N/A";
        detailType.textContent = "N/A";
        detailAuthor.textContent = "N/A";
        detailDate.textContent = "N/A";
      }
    });

    // STEP 6: Tool Binding Handlers
    function setToolButtonActive(button: HTMLButtonElement) {
      activeToolButton.classList.remove("active");
      button.classList.add("active");
      activeToolButton = button;
    }

    btnToolSelect.addEventListener("click", () => {
      setToolButtonActive(btnToolSelect);
      viewer.tools.clear(); // Clear active markup tools, back to select/navigation mode
      logMessage("Pointer Navigation Mode enabled.");
    });



    btnToolRect.addEventListener("click", () => {
      setToolButtonActive(btnToolRect);
      viewer.tools.set({
        action: "SHAPE_RECTANGLE",
        group: "annotation",
        style: {
          strokeColor: currentStyle.strokeColor,
          strokeWidth: currentStyle.lineWidth,
          strokeOpacity: (100 - currentStyle.transparency) / 100
        }
      });
      logMessage("Rectangle Tool active. Drag on canvas to draw.");
    });

    btnToolArrow.addEventListener("click", () => {
      setToolButtonActive(btnToolArrow);
      viewer.tools.set({
        action: "ARROW_SINGLE_END",
        group: "annotation",
        style: {
          strokeColor: currentStyle.strokeColor,
          strokeWidth: currentStyle.lineWidth,
          strokeOpacity: (100 - currentStyle.transparency) / 100
        }
      });
      logMessage("Arrow Tool active. Drag on canvas to draw.");
    });

    btnToolText.addEventListener("click", () => {
      setToolButtonActive(btnToolText);
      viewer.tools.set({
        action: "TEXT",
        group: "annotation",
        style: {
          strokeColor: currentStyle.strokeColor,
          strokeWidth: currentStyle.lineWidth,
          strokeOpacity: (100 - currentStyle.transparency) / 100
        }
      });
      logMessage("Text Tool active. Drag on canvas to create text box.");
    });

    btnToolErase.addEventListener("click", () => {
      setToolButtonActive(btnToolErase);
      viewer.tools.set({
        action: "ERASE",
        group: "annotation"
      });
      logMessage("Eraser Mode active. Click on any markup element to delete it.");
    });

    // STEP 7: Color & Property Customizations
    function updateGlobalStyles(v: typeof viewer) {
      v.styles.setGlobalAppearance({
        strokeColor: currentStyle.strokeColor,
        lineWidth: currentStyle.lineWidth,
        transparency: currentStyle.transparency
      });
    }

    function updateColorSelection(hexColor: string) {
      let isPreset = false;
      colorDots.forEach(dot => {
        const dotColor = dot.getAttribute("data-color");
        if (dotColor === hexColor) {
          dot.classList.add("active");
          isPreset = true;
        } else {
          dot.classList.remove("active");
        }
      });
      
      if (isPreset) {
        colorPickerCustom.classList.remove("active");
      } else {
        colorPickerCustom.classList.add("active");
        colorPickerCustom.value = hexColor;
      }
    }

    // Color dot presets click listener
    colorDots.forEach(dot => {
      dot.addEventListener("click", () => {
        const color = dot.getAttribute("data-color");
        if (color) {
          updateColorSelection(color);
          currentStyle.strokeColor = color;
          
          // Apply changes instantly
          if (selectedAnnotationGuid) {
            viewer.styles.setAnnotationProperties({
              guid: selectedAnnotationGuid,
              props: { strokeColor: color }
            });
            logMessage(`Stroke color updated for selected annotation.`);
          } else {
            updateGlobalStyles(viewer);
          }
        }
      });
    });

    // Custom Hex Color Picker listener
    colorPickerCustom.addEventListener("input", (e) => {
      const color = (e.target as HTMLInputElement).value;
      updateColorSelection(color);
      currentStyle.strokeColor = color;
      
      if (selectedAnnotationGuid) {
        viewer.styles.setAnnotationProperties({
          guid: selectedAnnotationGuid,
          props: { strokeColor: color }
        });
      } else {
        updateGlobalStyles(viewer);
      }
    });

    // Line Width Slider listener
    sliderLineWidth.addEventListener("input", (e) => {
      const width = parseInt((e.target as HTMLInputElement).value, 10);
      valLineWidth.textContent = `${width}px`;
      currentStyle.lineWidth = width;
      
      if (selectedAnnotationGuid) {
        viewer.styles.setAnnotationProperties({
          guid: selectedAnnotationGuid,
          props: { lineWidth: width }
        });
      } else {
        updateGlobalStyles(viewer);
      }
    });

    // Opacity / Transparency Slider listener
    sliderOpacity.addEventListener("input", (e) => {
      const opacityVal = parseInt((e.target as HTMLInputElement).value, 10);
      valOpacity.textContent = `${opacityVal}%`;
      
      // Transparency is the inverse of opacity in CAD systems
      const transparency = 100 - opacityVal;
      currentStyle.transparency = transparency;
      
      if (selectedAnnotationGuid) {
        viewer.styles.setAnnotationProperties({
          guid: selectedAnnotationGuid,
          props: { transparency: transparency }
        });
      } else {
        updateGlobalStyles(viewer);
      }
    });

    // STEP 8: Save & Delete Actions
    btnSaveMarkups.addEventListener("click", async () => {
      try {
        logMessage("Saving markup changes to document...");
        btnSaveMarkups.disabled = true;
        await viewer.annotations.save();
        logMessage("Markups saved successfully.");
      } catch (err: any) {
        logMessage(`Save Error: ${err.message}`, true);
      } finally {
        btnSaveMarkups.disabled = false;
      }
    });

    btnDeleteSelected.addEventListener("click", () => {
      if (selectedAnnotationGuid) {
        logMessage(`Deleting markup ${selectedAnnotationGuid.slice(0, 8)}...`);
        viewer.annotations.delete({ guid: selectedAnnotationGuid });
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
