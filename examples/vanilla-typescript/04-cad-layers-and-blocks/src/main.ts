import { createViewer, type LayerItem, type BlockItem, type BlockAttribute } from "@rasterex/viewer";
import "./style.css";

// Preset CAD DXF drawing URLs
const DEFAULT_CAD_1_PRESET = "https://raw.githubusercontent.com/jscad/sample-files/master/dxf/dxf-parser/floorplan.dxf";
const DEFAULT_CAD_2_PRESET = "https://raw.githubusercontent.com/jscad/sample-files/master/dxf/dxf-parser/splines.dxf";

// Get DOM elements
const loadingSpinner = document.getElementById("loading-spinner") as HTMLDivElement;
const docLoadingSpinner = document.getElementById("doc-loading-spinner") as HTMLDivElement;
const docLoadingText = document.getElementById("doc-loading-text") as HTMLParagraphElement;
const statusIndicator = document.getElementById("status-indicator") as HTMLDivElement;
const statusText = document.getElementById("status-text") as HTMLSpanElement;
const logText = document.getElementById("log-text") as HTMLDivElement;

const btnOpenUrl = document.getElementById("btn-open-url") as HTMLButtonElement;
const docUrlInput = document.getElementById("doc-url") as HTMLInputElement;

const presetDxf1 = document.getElementById("preset-dxf-1") as HTMLDivElement;
const presetDxf2 = document.getElementById("preset-dxf-2") as HTMLDivElement;

// CAD Ribbon Controls
const btnLayersRefresh = document.getElementById("btn-layers-refresh") as HTMLButtonElement;

// Sidebar Tab Switcher Controls
const tabBtnLayers = document.getElementById("tab-btn-layers") as HTMLButtonElement;
const tabBtnBlocks = document.getElementById("tab-btn-blocks") as HTMLButtonElement;
const layersPanel = document.getElementById("layers-panel") as HTMLDivElement;
const blocksPanel = document.getElementById("blocks-panel") as HTMLDivElement;

// Sidebar Lists & Searches
const layersSearchInput = document.getElementById("layers-search") as HTMLInputElement;
const toggleAllLayersCheckbox = document.getElementById("toggle-all-layers") as HTMLInputElement;
const layersListContainer = document.getElementById("layers-list") as HTMLDivElement;

const blocksSearchInput = document.getElementById("blocks-search") as HTMLInputElement;
const blocksListContainer = document.getElementById("blocks-list") as HTMLDivElement;

// Block Inspection details panels
const blockDetailsSection = document.getElementById("block-details-section") as HTMLDivElement;
const detailBlockName = document.getElementById("detail-block-name") as HTMLSpanElement;
const detailBlockIndex = document.getElementById("detail-block-index") as HTMLSpanElement;
const blockAttributesList = document.getElementById("block-attributes-list") as HTMLDivElement;
const blockBoundsList = document.getElementById("block-bounds-list") as HTMLDivElement;

// Layout responsive controls
const sidebarToggle = document.getElementById("sidebar-toggle") as HTMLButtonElement;
const appShell = document.querySelector(".app-shell") as HTMLElement;
const viewerViewport = document.querySelector(".viewer-viewport") as HTMLElement;

// State Variables
let currentLayers: LayerItem[] = [];
let currentBlocks: BlockItem[] = [];
let activeInspectedBlockIndex: number | null = null;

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

// Render the layers list in the sidebar panel
function renderLayersList(layers: LayerItem[], viewer: any) {
  layersListContainer.innerHTML = "";
  
  if (layers.length === 0) {
    layersListContainer.innerHTML = `<div class="empty-state-text">No layers found in this document.</div>`;
    return;
  }
  
  // Track if all layers are checked
  let allChecked = true;
  
  layers.forEach(layer => {
    const itemEl = document.createElement("div");
    itemEl.className = "layer-item";
    if (!layer.visible) {
      itemEl.classList.add("hidden-state");
      allChecked = false;
    }
    
    // Default color to text secondary if missing
    const layerColor = layer.color || "#94a3b8";
    const layerIndex = layer.index !== undefined ? layer.index : -1;
    const layerId = layer.id !== undefined ? String(layer.id) : "";
    const layerName = layer.name || `Layer ${layerIndex}`;
    
    itemEl.innerHTML = `
      <label class="visibility-checkbox-label" title="Toggle Layer Visibility">
        <input type="checkbox" class="layer-visible-checkbox" data-index="${layerIndex}" data-id="${layerId}" ${layer.visible ? "checked" : ""} />
        <svg class="eye-icon" xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path>
          <circle cx="12" cy="12" r="3"></circle>
        </svg>
      </label>
      <div class="layer-color-swatch" style="background-color: ${layerColor};"></div>
      <span class="layer-name" title="${layerName}">${layerName}</span>
    `;
    
    // Bind toggle visibility event
    const checkbox = itemEl.querySelector(".layer-visible-checkbox") as HTMLInputElement;
    checkbox.addEventListener("change", async () => {
      try {
        logMessage(`Toggling layer visibility: ${layerName}...`);
        
        let updateOptions: any = { visible: checkbox.checked };
        if (layer.id !== undefined) {
          updateOptions.id = layer.id;
        } else if (layer.index !== undefined) {
          updateOptions.index = layer.index;
        } else {
          updateOptions.name = layer.name;
        }
        
        const snapshot = await viewer.layers.setVisibility(updateOptions);
        currentLayers = snapshot.layers;
        renderLayersList(currentLayers, viewer);
        logMessage(`Layer '${layerName}' visibility updated.`);
      } catch (err: any) {
        logMessage(`Layer Toggle Error: ${err.message}`, true);
        checkbox.checked = !checkbox.checked; // Revert state
      }
    });
    
    layersListContainer.appendChild(itemEl);
  });
  
  toggleAllLayersCheckbox.checked = allChecked;
}

// Render the CAD blocks list in the sidebar panel
function renderBlocksList(blocks: BlockItem[], viewer: any) {
  blocksListContainer.innerHTML = "";
  
  if (blocks.length === 0) {
    blocksListContainer.innerHTML = `<div class="empty-state-text">No blocks found in this document.</div>`;
    return;
  }
  
  blocks.forEach(block => {
    const itemEl = document.createElement("div");
    itemEl.className = "block-item";
    const blockIndex = block.index !== undefined ? block.index : -1;
    const blockName = block.name || `Block ${blockIndex}`;
    
    if (!block.visible) {
      itemEl.classList.add("hidden-state");
    }
    if (activeInspectedBlockIndex === blockIndex) {
      itemEl.classList.add("active-inspect");
    }
    
    itemEl.innerHTML = `
      <label class="visibility-checkbox-label" title="Toggle Block Visibility">
        <input type="checkbox" class="block-visible-checkbox" data-index="${blockIndex}" ${block.visible ? "checked" : ""} />
        <svg class="eye-icon" xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path>
          <circle cx="12" cy="12" r="3"></circle>
        </svg>
      </label>
      <span class="block-name" title="${blockName}">${blockName}</span>
      <button type="button" class="btn-block-inspect" data-index="${blockIndex}">Inspect</button>
    `;
    
    // Bind toggle visibility event
    const checkbox = itemEl.querySelector(".block-visible-checkbox") as HTMLInputElement;
    checkbox.addEventListener("change", () => {
      try {
        logMessage(`Toggling block visibility: ${blockName}...`);
        
        // Note: setBlockVisibility returns void, so we reflect local visual changes instantly
        viewer.blocks.setBlockVisibility({
          index: blockIndex,
          visible: checkbox.checked
        });
        
        block.visible = checkbox.checked;
        if (checkbox.checked) {
          itemEl.classList.remove("hidden-state");
        } else {
          itemEl.classList.add("hidden-state");
        }
        logMessage(`Block '${blockName}' visibility set to ${checkbox.checked ? "visible" : "hidden"}.`);
      } catch (err: any) {
        logMessage(`Block Toggle Error: ${err.message}`, true);
        checkbox.checked = !checkbox.checked;
      }
    });
    
    // Bind inspection event
    const btnInspect = itemEl.querySelector(".btn-block-inspect") as HTMLButtonElement;
    btnInspect.addEventListener("click", () => {
      inspectBlock(block, viewer);
    });
    
    blocksListContainer.appendChild(itemEl);
  });
}

// Lazily fetch and inspect block details & attributes
async function inspectBlock(block: BlockItem, viewer: any) {
  const blockIndex = block.index !== undefined ? block.index : -1;
  const blockName = block.name || `Block ${blockIndex}`;
  
  activeInspectedBlockIndex = blockIndex;
  
  // Highlight currently active inspect row
  const activeRows = blocksListContainer.querySelectorAll(".block-item");
  activeRows.forEach(row => {
    const btn = row.querySelector(".btn-block-inspect") as HTMLButtonElement;
    if (btn && parseInt(btn.getAttribute("data-index") || "", 10) === blockIndex) {
      row.classList.add("active-inspect");
    } else {
      row.classList.remove("active-inspect");
    }
  });

  // Open details panel
  blockDetailsSection.style.display = "flex";
  detailBlockName.textContent = blockName;
  detailBlockIndex.textContent = blockIndex.toString();
  
  blockAttributesList.innerHTML = `<div class="empty-state-text">Loading attributes...</div>`;
  blockBoundsList.innerHTML = `<div class="empty-state-text">Loading bounds...</div>`;
  
  try {
    logMessage(`Fetching details for Block '${blockName}' (index: ${blockIndex})...`);
    
    // Fetch attributes & details concurrently
    const [detailsSnapshot, attributesSnapshot] = await Promise.all([
      viewer.blocks.getDetails({ index: blockIndex }),
      viewer.blocks.getAttributes({ index: blockIndex })
    ]);
    
    const detailsItem = detailsSnapshot.blocks[0];
    const attrsItem = attributesSnapshot.blocks[0];
    
    // 1. Render attributes
    blockAttributesList.innerHTML = "";
    const attributes = attrsItem?.attributes || [];
    if (attributes.length === 0) {
      blockAttributesList.innerHTML = `<div class="empty-state-text">No attributes available.</div>`;
    } else {
      attributes.forEach((attr: BlockAttribute) => {
        const row = document.createElement("div");
        row.className = "attr-row";
        row.innerHTML = `
          <span class="attr-key" title="${attr.name}">${attr.name}</span>
          <span class="attr-val" title="${String(attr.value)}">${String(attr.value)}</span>
        `;
        blockAttributesList.appendChild(row);
      });
    }
    
    // 2. Render bounds
    blockBoundsList.innerHTML = "";
    const bounds = detailsItem?.details?.bounds;
    if (!bounds) {
      blockBoundsList.innerHTML = `<div class="empty-state-text">No boundary coordinates available.</div>`;
    } else {
      const boundsFields = [
        { label: "Width", val: bounds.width },
        { label: "Height", val: bounds.height },
        { label: "Min X", val: bounds.minX },
        { label: "Min Y", val: bounds.minY },
        { label: "Max X", val: bounds.maxX },
        { label: "Max Y", val: bounds.maxY },
        { label: "Area", val: bounds.area }
      ];
      
      boundsFields.forEach(field => {
        if (field.val !== undefined && field.val !== null) {
          const row = document.createElement("div");
          row.className = "attr-row";
          const valNum = typeof field.val === "number" ? field.val.toFixed(2) : String(field.val);
          row.innerHTML = `
            <span class="attr-key">${field.label}</span>
            <span class="attr-val" style="color: #60a5fa;">${valNum}</span>
          `;
          blockBoundsList.appendChild(row);
        }
      });
    }
    
    logMessage(`Inspection complete for Block '${blockName}'.`);
  } catch (err: any) {
    logMessage(`Inspect Error: ${err.message}`, true);
    blockAttributesList.innerHTML = `<div class="empty-state-text" style="color: var(--error);">Failed to load attributes.</div>`;
    blockBoundsList.innerHTML = `<div class="empty-state-text" style="color: var(--error);">Failed to load bounds.</div>`;
  }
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

    // Enable UI elements once ready
    btnOpenUrl.disabled = false;
    presetDxf1.style.pointerEvents = "auto";
    presetDxf2.style.pointerEvents = "auto";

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
      
      // Reset sidebar lists
      layersListContainer.innerHTML = `<div class="empty-state-text">Loading layers...</div>`;
      blocksListContainer.innerHTML = `<div class="empty-state-text">Loading blocks...</div>`;
      blockDetailsSection.style.display = "none";
      activeInspectedBlockIndex = null;
      currentLayers = [];
      currentBlocks = [];
      
      // Auto-collapse sidebar on mobile screen once loading starts
      if (window.innerWidth < 900) {
        closeSidebar();
      }
    });

    viewer.documents.on("opened", async (event) => {
      logMessage(`Document loaded successfully: ${event.activeId}`);
      hideDocLoader();
      
      // Fetch layers and blocks snapshot on load
      try {
        logMessage("Querying layers and blocks metadata...");
        const [layersSnapshot, blocksSnapshot] = await Promise.all([
          viewer.layers.getLayers(),
          viewer.blocks.getBlocks()
        ]);
        
        currentLayers = layersSnapshot.layers;
        currentBlocks = blocksSnapshot.blocks;
        
        renderLayersList(currentLayers, viewer);
        renderBlocksList(currentBlocks, viewer);
        
        logMessage(`Loaded ${currentLayers.length} layers and ${currentBlocks.length} blocks.`);
      } catch (err: any) {
        logMessage(`CAD Meta Load Error: ${err.message}`, true);
        layersListContainer.innerHTML = `<div class="empty-state-text" style="color: var(--error);">Failed to load layers.</div>`;
        blocksListContainer.innerHTML = `<div class="empty-state-text" style="color: var(--error);">Failed to load blocks.</div>`;
      }
    });

    viewer.documents.on("failed", (event) => {
      logMessage(`Document load failed: ${event.error.message}`, true);
      hideDocLoader();
    });

    // Refresh CAD Data button
    btnLayersRefresh.addEventListener("click", async () => {
      try {
        logMessage("Re-fetching layers and blocks snapshot...");
        const [layersSnapshot, blocksSnapshot] = await Promise.all([
          viewer.layers.getLayers(),
          viewer.blocks.getBlocks()
        ]);
        
        currentLayers = layersSnapshot.layers;
        currentBlocks = blocksSnapshot.blocks;
        
        renderLayersList(currentLayers, viewer);
        renderBlocksList(currentBlocks, viewer);
        
        // If we are currently inspecting a block, re-trigger inspection to refresh attributes
        if (activeInspectedBlockIndex !== null) {
          const block = currentBlocks.find(b => b.index === activeInspectedBlockIndex);
          if (block) {
            inspectBlock(block, viewer);
          }
        }
        
        logMessage("CAD metadata refreshed successfully.");
      } catch (err: any) {
        logMessage(`Refresh Error: ${err.message}`, true);
      }
    });

    // Toggle All Layers checkbox
    toggleAllLayersCheckbox.addEventListener("change", async () => {
      try {
        const visible = toggleAllLayersCheckbox.checked;
        logMessage(`${visible ? "Showing" : "Hiding"} all CAD layers...`);
        
        const snapshot = await viewer.layers.setVisibility({
          all: true,
          visible
        });
        
        currentLayers = snapshot.layers;
        renderLayersList(currentLayers, viewer);
        logMessage(`All layers visibility set to ${visible}.`);
      } catch (err: any) {
        logMessage(`Toggle All Layers Error: ${err.message}`, true);
        toggleAllLayersCheckbox.checked = !toggleAllLayersCheckbox.checked;
      }
    });

    // Tab Switcher click handlers
    tabBtnLayers.addEventListener("click", () => {
      tabBtnLayers.classList.add("active");
      tabBtnBlocks.classList.remove("active");
      layersPanel.classList.add("active");
      blocksPanel.classList.remove("active");
    });

    tabBtnBlocks.addEventListener("click", () => {
      tabBtnBlocks.classList.add("active");
      tabBtnLayers.classList.remove("active");
      blocksPanel.classList.add("active");
      layersPanel.classList.remove("active");
    });

    // Layer name search filter
    layersSearchInput.addEventListener("input", () => {
      const query = layersSearchInput.value.toLowerCase().trim();
      const items = layersListContainer.querySelectorAll(".layer-item");
      items.forEach(item => {
        const nameText = item.querySelector(".layer-name")?.textContent?.toLowerCase() || "";
        if (nameText.includes(query)) {
          (item as HTMLElement).style.display = "flex";
        } else {
          (item as HTMLElement).style.display = "none";
        }
      });
    });

    // Block name search filter
    blocksSearchInput.addEventListener("input", () => {
      const query = blocksSearchInput.value.toLowerCase().trim();
      const items = blocksListContainer.querySelectorAll(".block-item");
      items.forEach(item => {
        const nameText = item.querySelector(".block-name")?.textContent?.toLowerCase() || "";
        if (nameText.includes(query)) {
          (item as HTMLElement).style.display = "flex";
        } else {
          (item as HTMLElement).style.display = "none";
        }
      });
    });

    // Preset document load actions
    presetDxf1.addEventListener("click", async () => {
      docUrlInput.value = DEFAULT_CAD_1_PRESET;
      try {
        await viewer.documents.open({
          url: DEFAULT_CAD_1_PRESET,
          displayName: "floorplan.dxf",
          cacheId: "preset_floorplan_dxf"
        });
      } catch (err: any) {
        logMessage(`Preset DXF 1 Error: ${err.message}`, true);
      }
    });

    presetDxf2.addEventListener("click", async () => {
      docUrlInput.value = DEFAULT_CAD_2_PRESET;
      try {
        await viewer.documents.open({
          url: DEFAULT_CAD_2_PRESET,
          displayName: "splines.dxf",
          cacheId: "preset_splines_dxf"
        });
      } catch (err: any) {
        logMessage(`Preset DXF 2 Error: ${err.message}`, true);
      }
    });

    // Remote URL load action
    btnOpenUrl.addEventListener("click", async () => {
      const url = docUrlInput.value.trim();
      if (!url) {
        logMessage("Please enter a valid drawing URL first.", true);
        return;
      }
      
      const fileName = url.split("/").pop() || "drawing.dxf";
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
  presetDxf1.style.pointerEvents = "none";
  presetDxf2.style.pointerEvents = "none";
  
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
