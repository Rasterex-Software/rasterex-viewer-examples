import { createViewer, type AnnotationDataItem } from "@rasterex/viewer";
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
const lblPageCount = document.getElementById("lbl-page-count") as HTMLSpanElement;

// Document controls
const btnOpenUrl = document.getElementById("btn-open-url") as HTMLButtonElement;
const docUrlInput = document.getElementById("doc-url") as HTMLInputElement;
const presetPdf1 = document.getElementById("preset-pdf-1") as HTMLDivElement;
const presetPdf2 = document.getElementById("preset-pdf-2") as HTMLDivElement;

// Toolbar Elements
const btnToolSelect = document.getElementById("btn-tool-select") as HTMLButtonElement;
const btnToolNote = document.getElementById("btn-tool-note") as HTMLButtonElement;
const btnToolRect = document.getElementById("btn-tool-rect") as HTMLButtonElement;
const btnToolArrow = document.getElementById("btn-tool-arrow") as HTMLButtonElement;
const btnToolText = document.getElementById("btn-tool-text") as HTMLButtonElement;
const btnToolInk = document.getElementById("btn-tool-ink") as HTMLButtonElement;
const btnToolErase = document.getElementById("btn-tool-erase") as HTMLButtonElement;

// Sidebar Tabs & Panels
const tabBtnActions = document.getElementById("tab-btn-actions") as HTMLButtonElement;
const tabBtnList = document.getElementById("tab-btn-list") as HTMLButtonElement;
const panelActions = document.getElementById("panel-actions") as HTMLDivElement;
const panelList = document.getElementById("panel-list") as HTMLDivElement;
const badgeAnnotationCount = document.getElementById("badge-annotation-count") as HTMLSpanElement;

// Global control buttons
const btnToggleAllVisibility = document.getElementById("btn-toggle-all-visibility") as HTMLButtonElement;
const btnClearAll = document.getElementById("btn-clear-all") as HTMLButtonElement;
const btnSaveMarkups = document.getElementById("btn-save-markups") as HTMLButtonElement;
const toggleAutoSave = document.getElementById("toggle-auto-save") as HTMLInputElement;

// Annotation list controls
const annotationSearch = document.getElementById("annotation-search") as HTMLInputElement;
const btnRefreshList = document.getElementById("btn-refresh-list") as HTMLButtonElement;
const selectListFilter = document.getElementById("select-list-filter") as HTMLSelectElement;
const annotationsListContainer = document.getElementById("annotations-list") as HTMLDivElement;

// Selected properties inspector
const detailsSection = document.getElementById("details-section") as HTMLDivElement;
const detailType = document.getElementById("detail-type") as HTMLSpanElement;
const detailGuid = document.getElementById("detail-guid") as HTMLSpanElement;
const detailAuthor = document.getElementById("detail-author") as HTMLSpanElement;
const detailDate = document.getElementById("detail-date") as HTMLSpanElement;
const colorDots = document.querySelectorAll(".color-dot") as NodeListOf<HTMLButtonElement>;
const colorPickerCustom = document.getElementById("color-picker-custom") as HTMLInputElement;
const sliderLineWidth = document.getElementById("slider-line-width") as HTMLInputElement;
const valLineWidth = document.getElementById("val-line-width") as HTMLSpanElement;
const sliderOpacity = document.getElementById("slider-opacity") as HTMLInputElement;
const valOpacity = document.getElementById("val-opacity") as HTMLSpanElement;
const btnDeleteSelected = document.getElementById("btn-delete-selected") as HTMLButtonElement;

// Notification banner
const drawingActiveBanner = document.getElementById("drawing-active-banner") as HTMLDivElement;

// Layout responsive toggle
const sidebarToggle = document.getElementById("sidebar-toggle") as HTMLButtonElement;
const appShell = document.querySelector(".app-shell") as HTMLElement;
const viewerViewport = document.querySelector(".viewer-viewport") as HTMLElement;

// Application State Variables
let selectedAnnotationGuid: string | null = null;
let activeToolButton: HTMLButtonElement = btnToolSelect;
let allAnnotationsCache: AnnotationDataItem[] = [];
let isAllVisible = true;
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

// Toggle Responsive Sidebar Drawer
function toggleSidebar() {
  appShell.classList.toggle("sidebar-visible");
}

function closeSidebar() {
  appShell.classList.remove("sidebar-visible");
}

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

// Normalize raw object to unified shape
function normalizeAnnotationItem(item: any): NormalizedAnnotation {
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

  const tool = source.Tool || item.Tool || item.Tool || "";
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
}

// Map annotation type properties to readable names
function getAnnotationTypeName(normalized: NormalizedAnnotation): string {
  if (normalized.isMeasure) {
    return "MEASUREMENT";
  }
  
  if (normalized.tool) {
    return normalized.tool.replace("SHAPE_", "").replace("ARROW_", "ARROW ").replace("_", " ").toUpperCase();
  }
  
  // Map typical Rasterex numeric type codes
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
}


// Initialize Web Viewer SDK
async function initializeViewer() {
  updateStatus("mounting", "Mounting iframe in container...");

  // STEP 2: Create viewer instance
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

    // Set initial global appearance default styles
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
      
      // Reset selected states
      selectedAnnotationGuid = null;
      detailsSection.style.display = "none";
      allAnnotationsCache = [];
      badgeAnnotationCount.textContent = "0";
      renderListHTML();
      
      if (window.innerWidth < 900) {
        closeSidebar();
      }
    });

    viewer.documents.on("opened", (event) => {
      logMessage(`Document loaded successfully: ${event.activeId}`);
      hideDocLoader();
      lblPageCount.textContent = `Page: 1 / ${event.pageList?.pageCount ?? 1}`;
      
      // Load initial annotations
      refreshAnnotationsList();
    });

    viewer.documents.on("failed", (event) => {
      logMessage(`Document load failed: ${event.error.message}`, true);
      hideDocLoader();
      lblPageCount.textContent = "Page: -- / --";
    });

    // Load annotations data list from viewer SDK
    async function refreshAnnotationsList() {
      try {
        const filterVal = selectListFilter.value;
        const result = await viewer.annotations.getData({ filter: filterVal });
        allAnnotationsCache = result.items || [];
        
        // Log first item details to console/logs for live debugging
        if (allAnnotationsCache.length > 0) {
          const first = allAnnotationsCache[0];
          console.log("REFRESH: First annotation item data structure:", first);
          logMessage(`Loaded ${allAnnotationsCache.length} markups. First item keys: [${Object.keys(first).join(", ")}]`);
        } else {
          logMessage("Loaded 0 markups from viewer.");
        }
        
        // Update count badges
        badgeAnnotationCount.textContent = allAnnotationsCache.length.toString();
        
        // Re-render
        renderListHTML();
      } catch (err: any) {
        logMessage(`Failed to retrieve annotations: ${err.message}`, true);
      }
    }

    // Render list HTML with client-side filters
    function renderListHTML() {
      annotationsListContainer.innerHTML = "";
      
      const searchWord = annotationSearch.value.trim().toLowerCase();
      const normalizedItems = allAnnotationsCache.map(normalizeAnnotationItem);
      
      const filtered = normalizedItems.filter(item => {
        if (!item.guid) return false;
        if (!searchWord) return true;
        
        const typeStr = getAnnotationTypeName(item).toLowerCase();
        const guidStr = item.guid.toLowerCase();
        const authorStr = item.author.toLowerCase();
        const dimStr = item.dimText.toLowerCase();
        
        return typeStr.includes(searchWord) || 
               guidStr.includes(searchWord) || 
               authorStr.includes(searchWord) || 
               dimStr.includes(searchWord);
      });
      
      if (filtered.length === 0) {
        annotationsListContainer.innerHTML = `<div class="empty-state-text">${allAnnotationsCache.length === 0 ? 'No annotations found.' : 'No matching items.'}</div>`;
        return;
      }
      
      filtered.forEach(item => {
        const itemEl = document.createElement("div");
        itemEl.className = "annotation-list-item";
        
        const isHidden = !item.visible;
        if (isHidden) {
          itemEl.classList.add("is-hidden");
        }
        
        if (item.guid === selectedAnnotationGuid) {
          itemEl.classList.add("active-selected");
        }
        
        const typeName = getAnnotationTypeName(item);
        
        // Define simple text tags for type values
        let desc = item.tool || (item.guid !== "no-id" ? `${item.guid.slice(0, 8)}...` : "Unknown ID");
        if (item.dimText && item.dimText.trim() !== "" && item.dimText !== ".") {
          desc = item.dimText;
        }
        
        itemEl.innerHTML = `
          <div class="annotation-item-left">
            <div class="annotation-item-icon-wrapper">
              <svg class="scale-item-ruler-svg" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
                <path stroke-linecap="round" stroke-linejoin="round" d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
              </svg>
            </div>
            <div class="annotation-item-info">
              <span class="annotation-item-label">${typeName}</span>
              <span class="annotation-item-valmonospace monospace">${desc}</span>
            </div>
          </div>
          <div class="annotation-item-actions">
            <button class="btn-item-hide ${isHidden ? 'is-hidden' : ''}" title="${isHidden ? 'Show markup' : 'Hide markup'}" data-guid="${item.guid}">
              ${isHidden ? `
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l18 18" />
                </svg>
              ` : `
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                  <path stroke-linecap="round" stroke-linejoin="round" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                </svg>
              `}
            </button>
            <button class="btn-item-delete" title="Delete markup" data-guid="${item.guid}">
              <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
                <path stroke-linecap="round" stroke-linejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
              </svg>
            </button>
          </div>
        `;
        
        // Select Row handler
        itemEl.addEventListener("click", (e) => {
          if ((e.target as HTMLElement).closest(".annotation-item-actions")) return;
          
          // Clear active drawing tools so we are back in Pointer navigation/inspection mode
          btnToolSelect.click();
          
          // Small timeout to allow active drawing tools to clear in the Canvas engine
          setTimeout(() => {
            logMessage(`Selecting annotation: ${item.guid.slice(0, 8)}...`);
            viewer.annotations.select({ guid: item.guid });
          }, 100);
        });
        
        // Hide/Show Toggle Action
        const btnHide = itemEl.querySelector(".btn-item-hide") as HTMLButtonElement;
        btnHide.addEventListener("click", async (e) => {
          e.stopPropagation();
          const guid = btnHide.getAttribute("data-guid");
          if (!guid) return;
          
          try {
            if (isHidden) {
              logMessage(`Showing markup: ${guid.slice(0, 8)}...`);
              await viewer.annotations.show({ annotationIds: [guid] });
            } else {
              logMessage(`Hiding markup: ${guid.slice(0, 8)}...`);
              await viewer.annotations.hide({ annotationIds: [guid] });
            }
            refreshAnnotationsList();
          } catch (err: any) {
            logMessage(`Visibility Error: ${err.message}`, true);
          }
        });
        
        // Delete Action
        const btnDel = itemEl.querySelector(".btn-item-delete") as HTMLButtonElement;
        btnDel.addEventListener("click", async (e) => {
          e.stopPropagation();
          const guid = btnDel.getAttribute("data-guid");
          if (!guid) return;
          
          try {
            logMessage(`Deleting markup: ${guid.slice(0, 8)}...`);
            viewer.annotations.delete({ guid });
          } catch (err: any) {
            logMessage(`Delete Error: ${err.message}`, true);
          }
        });
        
        annotationsListContainer.appendChild(itemEl);
      });
    }

    // Refresh button click
    btnRefreshList.addEventListener("click", () => {
      logMessage("Refreshing annotations list...");
      refreshAnnotationsList();
    });

    // List filter select change
    selectListFilter.addEventListener("change", () => {
      refreshAnnotationsList();
    });

    // Client-side search typing
    annotationSearch.addEventListener("input", () => {
      renderListHTML();
    });

    // STEP 5: Subscribe to Annotation API events (created, selected, deleted)
    viewer.annotations.on("created", async (event) => {
      const guid = typeof event.data === "string" ? event.data : (event.data?.UniqueID as string || event.guid);
      logMessage(`Annotation Created [GUID: ${guid.slice(0, 8)}...]`);
      
      // Auto-save logic
      if (toggleAutoSave.checked) {
        try {
          await viewer.annotations.save();
          logMessage("Markups auto-saved successfully.");
        } catch (err: any) {
          logMessage(`Auto-Save Error: ${err.message}`, true);
        }
      }
      
      // Update sidebar list
      refreshAnnotationsList();
    });

    viewer.annotations.on("selected", async (event) => {
      selectedAnnotationGuid = event.guid;
      logMessage(`Annotation Selected [GUID: ${selectedAnnotationGuid.slice(0, 8)}...]`);
      
      // Active item highlighting refresh
      renderListHTML();
      
      // Show properties panel
      detailsSection.style.display = "flex";
      detailGuid.textContent = selectedAnnotationGuid;
      
      try {
        logMessage(`Retrieving properties for ${selectedAnnotationGuid.slice(0, 8)}...`);
        const result = await viewer.styles.getAnnotationProperties({ guid: selectedAnnotationGuid });
        
        if (result.success && result.props) {
          const props = result.props;
          
          detailType.textContent = String(result.type || "Unknown").toUpperCase();
          detailAuthor.textContent = String(result.author || "Guest");
          detailDate.textContent = typeof result.timestamp === "number" || typeof result.timestamp === "string" || typeof result.timestamp === "bigint" ? new Date(Number(result.timestamp)).toLocaleString() : "N/A";
          
          // Style controls values synchronization
          if (props.strokeColor) {
            updateColorSelection(props.strokeColor);
            currentStyle.strokeColor = props.strokeColor;
          }
          
          if (props.lineWidth) {
            sliderLineWidth.value = props.lineWidth.toString();
            valLineWidth.textContent = `${props.lineWidth}px`;
            currentStyle.lineWidth = props.lineWidth;
          }
          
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
      
      if (selectedAnnotationGuid === guid) {
        selectedAnnotationGuid = null;
        detailsSection.style.display = "none";
        
        detailGuid.textContent = "N/A";
        detailType.textContent = "N/A";
        detailAuthor.textContent = "N/A";
        detailDate.textContent = "N/A";
      }
      
      // Reload annotations list
      refreshAnnotationsList();
    });

    // STEP 6: Tool Binding Handlers
    function setToolButtonActive(button: HTMLButtonElement, isDrawingTool = false) {
      activeToolButton.classList.remove("active");
      button.classList.add("active");
      activeToolButton = button;
      
      if (isDrawingTool) {
        drawingActiveBanner.classList.add("visible");
      } else {
        drawingActiveBanner.classList.remove("visible");
      }
    }

    btnToolSelect.addEventListener("click", () => {
      setToolButtonActive(btnToolSelect);
      viewer.tools.clear();
      logMessage("Pointer Navigation Mode enabled.");
    });

    btnToolNote.addEventListener("click", () => {
      setToolButtonActive(btnToolNote, true);
      viewer.tools.set({
        action: "NOTE",
        group: "annotation",
        style: {
          strokeColor: currentStyle.strokeColor,
          strokeWidth: currentStyle.lineWidth,
          strokeOpacity: (100 - currentStyle.transparency) / 100
        }
      });
      logMessage("Callout Stick Note Tool active. Click on viewport to place.");
    });

    btnToolRect.addEventListener("click", () => {
      setToolButtonActive(btnToolRect, true);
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
      setToolButtonActive(btnToolArrow, true);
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
      setToolButtonActive(btnToolText, true);
      viewer.tools.set({
        action: "TEXT",
        group: "annotation",
        style: {
          strokeColor: currentStyle.strokeColor,
          strokeWidth: currentStyle.lineWidth,
          strokeOpacity: (100 - currentStyle.transparency) / 100
        }
      });
      logMessage("Text Tool active. Drag a text area to type.");
    });

    btnToolInk.addEventListener("click", () => {
      setToolButtonActive(btnToolInk, true);
      viewer.tools.set({
        action: "PAINT_FREEHAND",
        group: "annotation",
        style: {
          strokeColor: currentStyle.strokeColor,
          strokeWidth: currentStyle.lineWidth,
          strokeOpacity: (100 - currentStyle.transparency) / 100
        }
      });
      logMessage("Ink Freehand Draw Tool active. Click & drag to draw.");
    });

    btnToolErase.addEventListener("click", () => {
      setToolButtonActive(btnToolErase);
      viewer.tools.set({
        action: "ERASE",
        group: "annotation"
      });
      logMessage("Erase Tool active. Click annotations to delete them.");
    });

    // STEP 7: Style Selection Updates
    function updateColorSelection(color: string) {
      colorDots.forEach(dot => {
        if (dot.getAttribute("data-color") === color) {
          dot.classList.add("active");
        } else {
          dot.classList.remove("active");
        }
      });
      colorPickerCustom.value = color;
    }

    function updateGlobalStyles(viewerInstance: any) {
      viewerInstance.styles.setGlobalAppearance({
        strokeColor: currentStyle.strokeColor,
        lineWidth: currentStyle.lineWidth,
        transparency: currentStyle.transparency
      });
    }

    // Color preset dots event listeners
    colorDots.forEach(dot => {
      dot.addEventListener("click", () => {
        const color = dot.getAttribute("data-color");
        if (!color) return;
        
        updateColorSelection(color);
        currentStyle.strokeColor = color;
        
        if (selectedAnnotationGuid) {
          logMessage(`Updating stroke color for ${selectedAnnotationGuid.slice(0, 8)}...`);
          viewer.styles.setAnnotationProperties({
            guid: selectedAnnotationGuid,
            props: { strokeColor: color }
          });
        } else {
          updateGlobalStyles(viewer);
        }
      });
    });

    // Custom Color picker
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

    // Line Width Slider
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

    // Opacity Slider
    sliderOpacity.addEventListener("input", (e) => {
      const opacityVal = parseInt((e.target as HTMLInputElement).value, 10);
      valOpacity.textContent = `${opacityVal}%`;
      
      const transparency = 100 - opacityVal;
      currentStyle.transparency = transparency;
      
      if (selectedAnnotationGuid) {
        viewer.styles.setAnnotationProperties({
          guid: selectedAnnotationGuid,
          props: { transparency }
        });
      } else {
        updateGlobalStyles(viewer);
      }
    });

    // STEP 8: Global Actions
    // Save Markups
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

    // Delete Selected Annotation
    btnDeleteSelected.addEventListener("click", () => {
      if (!selectedAnnotationGuid) return;
      try {
        logMessage(`Deleting selected annotation: ${selectedAnnotationGuid.slice(0, 8)}...`);
        viewer.annotations.delete({ guid: selectedAnnotationGuid });
      } catch (err: any) {
        logMessage(`Delete selected error: ${err.message}`, true);
      }
    });

    // Toggle All Visibility
    btnToggleAllVisibility.addEventListener("click", async () => {
      if (allAnnotationsCache.length === 0) {
        logMessage("No markups in the document to toggle visibility.", true);
        return;
      }
      
      const ids = allAnnotationsCache.map(item => item.guid).filter((guid): guid is string => !!guid);
      try {
        btnToggleAllVisibility.disabled = true;
        if (isAllVisible) {
          logMessage("Hiding all markups...");
          await viewer.annotations.hide({ annotationIds: ids });
          btnToggleAllVisibility.innerHTML = `
            <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 19c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path><line x1="1" y1="1" x2="23" y2="23"></line></svg>
            <span>Show All Annotations</span>
          `;
          isAllVisible = false;
        } else {
          logMessage("Showing all markups...");
          await viewer.annotations.show({ annotationIds: ids });
          btnToggleAllVisibility.innerHTML = `
            <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>
            <span>Hide All Annotations</span>
          `;
          isAllVisible = true;
        }
        refreshAnnotationsList();
      } catch (err: any) {
        logMessage(`Global visibility toggle error: ${err.message}`, true);
      } finally {
        btnToggleAllVisibility.disabled = false;
      }
    });

    // Delete All Markups
    btnClearAll.addEventListener("click", async () => {
      if (allAnnotationsCache.length === 0) {
        logMessage("No markups to delete.", true);
        return;
      }
      
      const confirmDel = confirm("Are you sure you want to delete all markups in this drawing? This cannot be undone.");
      if (!confirmDel) return;
      
      try {
        logMessage("Deleting all markup entries...");
        // Delete one by one
        for (const item of allAnnotationsCache) {
          if (item.guid) {
            viewer.annotations.delete({ guid: item.guid });
          }
        }
      } catch (err: any) {
        logMessage(`Failed to clear all: ${err.message}`, true);
      }
    });

    // TAB PANEL SWITCHES
    tabBtnActions.addEventListener("click", () => {
      tabBtnActions.classList.add("active");
      tabBtnList.classList.remove("active");
      panelActions.classList.add("active");
      panelList.classList.remove("active");
    });

    tabBtnList.addEventListener("click", () => {
      tabBtnList.classList.add("active");
      tabBtnActions.classList.remove("active");
      panelList.classList.add("active");
      panelActions.classList.remove("active");
      // Pull fresh data on list tab click
      refreshAnnotationsList();
    });

    // Preset loading listeners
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

    btnOpenUrl.addEventListener("click", async () => {
      const url = docUrlInput.value.trim();
      if (!url) return;
      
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

    // Keyboard ESC key handler to cancel active drawings
    window.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        btnToolSelect.click();
      }
    });

    // Unmount cleanup
    window.addEventListener("beforeunload", () => {
      viewer.destroy();
    });

  } catch (error: any) {
    updateStatus("error", `Initialization failed: ${error.message}`);
  }
}

// Run integration once DOM loaded
window.addEventListener("DOMContentLoaded", () => {
  const updateWindowWidth = () => {
    document.documentElement.style.setProperty('--window-width', window.innerWidth.toString());
  };
  window.addEventListener("resize", updateWindowWidth);
  updateWindowWidth();

  btnOpenUrl.disabled = true;
  presetPdf1.style.pointerEvents = "none";
  presetPdf2.style.pointerEvents = "none";
  
  sidebarToggle.addEventListener("click", (e) => {
    e.stopPropagation();
    toggleSidebar();
  });
  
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
