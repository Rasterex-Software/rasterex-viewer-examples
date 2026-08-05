import { createViewer } from "@rasterex/viewer";

document.addEventListener("DOMContentLoaded", () => {
  // --- UI Elements ---
  const viewerContainer = document.querySelector("#rx-viewer") as HTMLDivElement;
  const loadingSpinner = document.querySelector("#loading-spinner") as HTMLDivElement;
  const docLoadingSpinner = document.querySelector("#doc-loading-spinner") as HTMLDivElement;
  const docLoadingText = document.querySelector("#doc-loading-text") as HTMLParagraphElement;
  const drawingBanner = document.querySelector("#drawing-active-banner") as HTMLDivElement;
  const drawingBannerText = document.querySelector("#drawing-banner-text") as HTMLSpanElement;

  const btnOpenUrl = document.querySelector("#btn-open-url") as HTMLButtonElement;
  const docUrlInput = document.querySelector("#doc-url") as HTMLInputElement;

  const btnToolSelect = document.querySelector("#btn-tool-select") as HTMLButtonElement;
  const btnToolNote = document.querySelector("#btn-tool-note") as HTMLButtonElement;
  const btnToolRect = document.querySelector("#btn-tool-rect") as HTMLButtonElement;
  const btnToolArrow = document.querySelector("#btn-tool-arrow") as HTMLButtonElement;
  const btnToolText = document.querySelector("#btn-tool-text") as HTMLButtonElement;
  const btnToolInk = document.querySelector("#btn-tool-ink") as HTMLButtonElement;
  const btnToolErase = document.querySelector("#btn-tool-erase") as HTMLButtonElement;

  const statusIndicator = document.querySelector("#status-indicator") as HTMLSpanElement;
  const statusText = document.querySelector("#status-text") as HTMLSpanElement;
  const logText = document.querySelector("#log-text") as HTMLSpanElement;
  const lblPageCount = document.querySelector("#lbl-page-count") as HTMLSpanElement;

  // Sidebar Tabs
  const tabBtnGlobals = document.querySelector("#tab-btn-globals") as HTMLButtonElement;
  const tabBtnOverrides = document.querySelector("#tab-btn-overrides") as HTMLButtonElement;
  const panelGlobals = document.querySelector("#panel-globals") as HTMLDivElement;
  const panelOverrides = document.querySelector("#panel-overrides") as HTMLDivElement;
  const badgeSelectedStatus = document.querySelector("#badge-selected-status") as HTMLSpanElement;

  // Blueprint Presets
  const presetPdf1 = document.querySelector("#preset-pdf-1") as HTMLDivElement;
  const presetPdf2 = document.querySelector("#preset-pdf-2") as HTMLDivElement;

  // Search and List
  const annotationSearch = document.querySelector("#annotation-search") as HTMLInputElement;
  const btnRefreshList = document.querySelector("#btn-refresh-list") as HTMLButtonElement;
  const annotationsListContainer = document.querySelector("#annotations-list") as HTMLDivElement;

  // Global Default Style Inputs
  const globalStrokeDots = document.querySelectorAll(".global-stroke-dot") as NodeListOf<HTMLButtonElement>;
  const globalStrokeCustom = document.querySelector("#global-stroke-custom") as HTMLInputElement;
  const globalFillDots = document.querySelectorAll(".global-fill-dot") as NodeListOf<HTMLButtonElement>;
  const globalFillCustom = document.querySelector("#global-fill-custom") as HTMLInputElement;
  const globalLineWidth = document.querySelector("#global-line-width") as HTMLInputElement;
  const valGlobalLineWidth = document.querySelector("#val-global-line-width") as HTMLSpanElement;
  const globalLineStyle = document.querySelector("#global-line-style") as HTMLSelectElement;
  const globalTransparency = document.querySelector("#global-transparency") as HTMLInputElement;
  const valGlobalTransparency = document.querySelector("#val-global-transparency") as HTMLSpanElement;

  // Override Overrides Inputs
  const detailsSection = document.querySelector("#details-section") as HTMLDivElement;
  const detailType = document.querySelector("#detail-type") as HTMLSpanElement;
  const detailGuid = document.querySelector("#detail-guid") as HTMLSpanElement;
  const overrideTextContainer = document.querySelector("#override-text-container") as HTMLDivElement;
  const overrideTextValue = document.querySelector("#override-text-value") as HTMLTextAreaElement;

  const overrideStrokeDots = document.querySelectorAll(".override-stroke-dot") as NodeListOf<HTMLButtonElement>;
  const overrideStrokeCustom = document.querySelector("#override-stroke-custom") as HTMLInputElement;
  const overrideFillDots = document.querySelectorAll(".override-fill-dot") as NodeListOf<HTMLButtonElement>;
  const overrideFillCustom = document.querySelector("#override-fill-custom") as HTMLInputElement;
  const overrideLineWidth = document.querySelector("#override-line-width") as HTMLInputElement;
  const valOverrideLineWidth = document.querySelector("#val-override-line-width") as HTMLSpanElement;
  const overrideLineStyle = document.querySelector("#override-line-style") as HTMLSelectElement;
  const overrideTransparency = document.querySelector("#override-transparency") as HTMLInputElement;
  const valOverrideTransparency = document.querySelector("#val-override-transparency") as HTMLSpanElement;
  const overrideLocked = document.querySelector("#override-locked") as HTMLInputElement;
  const btnDeleteSelected = document.querySelector("#btn-delete-selected") as HTMLButtonElement;

  const sidebarToggle = document.querySelector("#sidebar-toggle") as HTMLButtonElement;
  const sidebarBackdrop = document.querySelector("#sidebar-backdrop") as HTMLDivElement;

  // --- SDK Variables ---
  let viewer: any = null;
  let allAnnotationsCache: any[] = [];
  let selectedAnnotationGuid: string | null = null;

  // --- Local Styles States ---
  const globalAppearanceState = {
    strokeColor: "#ff0000",
    fillColor: "transparent",
    textColor: "#ff0000",
    lineWidth: 3,
    lineStyle: 0,
    transparency: 0
  };

  // --- Normalization Helpers ---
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

    const tool = source.Tool || item.Tool || "";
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

  function getAnnotationTypeName(normalized: NormalizedAnnotation): string {
    if (normalized.isMeasure) return "MEASUREMENT";
    if (normalized.tool) return normalized.tool.toUpperCase();
    if (normalized.type !== undefined) {
      switch (normalized.type) {
        case 1: return "NOTE";
        case 2: return "ARROW";
        case 3: return "RECTANGLE";
        case 5: return "FREEHAND";
        case 6: return "TEXT";
        default: return `ANNOTATION (TYPE ${normalized.type})`;
      }
    }
    return "MARKUP";
  }

  // Logger helper
  function logMessage(msg: string, isError: boolean = false) {
    console.log(msg);
    logText.textContent = msg;
    if (isError) {
      logText.style.color = "#ef4444";
      statusIndicator.className = "status-indicator error";
    } else {
      logText.style.color = "";
      statusIndicator.className = "status-indicator ready";
    }
  }

  // --- Step 1: Handshake and Initialization ---
  async function initializeSDK() {
    logMessage("Initializing Canvas handshake...");
    statusIndicator.className = "status-indicator loading";
    statusText.textContent = "HANDSHAKE";

    try {
      viewer = createViewer({ container: viewerContainer });
      await viewer.mount();
      await viewer.ready();

      logMessage("Handshake completed successfully.");
      statusIndicator.className = "status-indicator ready";
      statusText.textContent = "CONNECTED";
      loadingSpinner.style.opacity = "0";
      setTimeout(() => {
        loadingSpinner.style.display = "none";
      }, 300);

      // Apply initial global styles
      applyGlobalStyles();

      // Listen to events
      setupEventListeners();

      // Load initial document
      openDocument(docUrlInput.value);
    } catch (err: any) {
      logMessage(`Handshake failed: ${err.message}`, true);
      statusText.textContent = "ERROR";
    }
  }

  // --- Step 2: Load blueprint methods ---
  async function openDocument(url: string) {
    if (!viewer) return;
    if (!url.trim()) {
      logMessage("Document URL input cannot be empty.", true);
      return;
    }

    docLoadingText.textContent = "Loading remote document...";
    docLoadingSpinner.style.display = "flex";
    docLoadingSpinner.style.opacity = "1";
    logMessage(`Opening: ${url}`);

    const isPreset1 = url === "https://res.cloudinary.com/dvgeew3bj/image/upload/v1779169700/Main_version_1.pdf_1_ifrgjq.pdf";
    const isPreset2 = url === "https://ontheline.trincoll.edu/images/bookdown/sample-local-pdf.pdf";
    const displayName = isPreset1 ? "sample.pdf" : (isPreset2 ? "sample-local-pdf.pdf" : url.split("/").pop() || "drawing.pdf");
    const cacheId = isPreset1 ? "preset_sample_pdf_1" : (isPreset2 ? "preset_sample_pdf_2" : undefined);

    try {
      await viewer.documents.open({
        url,
        displayName,
        cacheId
      });
    } catch (err: any) {
      logMessage(`Load Error: ${err.message}`, true);
      docLoadingSpinner.style.display = "none";
    }
  }

  // --- Step 3: Global styling management ---
  function applyGlobalStyles() {
    if (!viewer) return;
    logMessage(`Setting Global defaults: Stroke=${globalAppearanceState.strokeColor}, Width=${globalAppearanceState.lineWidth}px, Style=${globalAppearanceState.lineStyle}`);
    
    viewer.styles.setGlobalAppearance({
      strokeColor: globalAppearanceState.strokeColor,
      fillColor: globalAppearanceState.fillColor,
      textColor: globalAppearanceState.strokeColor, // Text inherits border
      lineWidth: globalAppearanceState.lineWidth,
      lineStyle: globalAppearanceState.lineStyle,
      transparency: globalAppearanceState.transparency
    });
  }

  // --- Step 4: Active drawing states & Ribbon Toolbar buttons ---
  function setToolButtonActive(activeBtn: HTMLButtonElement) {
    [btnToolSelect, btnToolNote, btnToolRect, btnToolArrow, btnToolText, btnToolInk, btnToolErase].forEach(btn => {
      btn.classList.remove("active");
    });
    activeBtn.classList.add("active");
  }

  btnToolSelect.addEventListener("click", () => {
    setToolButtonActive(btnToolSelect);
    viewer.tools.clear();
    drawingBanner.classList.remove("visible");
    logMessage("Pointer Navigation Mode enabled.");
  });

  btnToolNote.addEventListener("click", () => {
    setToolButtonActive(btnToolNote);
    viewer.tools.set({ group: "markup", action: "NOTE", enabled: true });
    drawingBannerText.textContent = "Sticky Note Callout tool active. Click drawing workspace to place.";
    drawingBanner.classList.add("visible");
    logMessage("Sticky Note Tool activated.");
  });

  btnToolRect.addEventListener("click", () => {
    setToolButtonActive(btnToolRect);
    viewer.tools.set({ group: "markup", action: "SHAPE_RECTANGLE", enabled: true });
    drawingBannerText.textContent = "Rectangle tool active. Drag bounding box to draw shape.";
    drawingBanner.classList.add("visible");
    logMessage("Rectangle Tool activated.");
  });

  btnToolArrow.addEventListener("click", () => {
    setToolButtonActive(btnToolArrow);
    viewer.tools.set({ group: "markup", action: "ARROW", enabled: true });
    drawingBannerText.textContent = "Arrow indicator active. Click twice to position head and tail.";
    drawingBanner.classList.add("visible");
    logMessage("Arrow Tool activated.");
  });

  btnToolText.addEventListener("click", () => {
    setToolButtonActive(btnToolText);
    viewer.tools.set({ group: "markup", action: "TEXT", enabled: true });
    drawingBannerText.textContent = "Text Box tool active. Drag bounding box, then type text.";
    drawingBanner.classList.add("visible");
    logMessage("Text Box Tool activated.");
  });

  btnToolInk.addEventListener("click", () => {
    setToolButtonActive(btnToolInk);
    viewer.tools.set({ group: "markup", action: "PAINT_FREEHAND", enabled: true });
    drawingBannerText.textContent = "Freehand sketch active. Drag cursor to draw shapes.";
    drawingBanner.classList.add("visible");
    logMessage("Freehand Ink Tool activated.");
  });

  btnToolErase.addEventListener("click", () => {
    setToolButtonActive(btnToolErase);
    viewer.tools.set({ group: "markup", action: "ERASE", enabled: true });
    drawingBannerText.textContent = "Erase tool active. Click any markup element to delete it.";
    drawingBanner.classList.add("visible");
    logMessage("Erase tool active.");
  });

  // --- Step 5: Side panel Tabs navigation ---
  tabBtnGlobals.addEventListener("click", () => {
    tabBtnGlobals.classList.add("active");
    tabBtnOverrides.classList.remove("active");
    panelGlobals.classList.add("active");
    panelOverrides.classList.remove("active");
  });

  tabBtnOverrides.addEventListener("click", () => {
    tabBtnOverrides.classList.add("active");
    tabBtnGlobals.classList.remove("active");
    panelOverrides.classList.add("active");
    panelGlobals.classList.remove("active");
  });

  // Toggle Sidebar Drawer (Mobile)
  function toggleSidebar() {
    const shell = document.querySelector(".app-shell") as HTMLDivElement;
    if (shell.classList.contains("sidebar-visible")) {
      shell.classList.remove("sidebar-visible");
    } else {
      shell.classList.add("sidebar-visible");
    }
  }

  sidebarToggle.addEventListener("click", toggleSidebar);
  sidebarBackdrop.addEventListener("click", toggleSidebar);

  // Load URL buttons
  btnOpenUrl.addEventListener("click", () => {
    openDocument(docUrlInput.value);
  });

  docUrlInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      openDocument(docUrlInput.value);
    }
  });

  // Blueprint presets trigger
  presetPdf1.addEventListener("click", () => {
    const url = "https://res.cloudinary.com/dvgeew3bj/image/upload/v1779169700/Main_version_1.pdf_1_ifrgjq.pdf";
    docUrlInput.value = url;
    openDocument(url);
  });

  presetPdf2.addEventListener("click", () => {
    const url = "https://ontheline.trincoll.edu/images/bookdown/sample-local-pdf.pdf";
    docUrlInput.value = url;
    openDocument(url);
  });

  // --- Step 6: Query and list markup list ---
  async function refreshAnnotationsList() {
    if (!viewer) return;

    try {
      const result = await viewer.annotations.getData();
      allAnnotationsCache = result.items || [];
      badgeSelectedStatus.textContent = String(allAnnotationsCache.length);
      renderListHTML();
    } catch (err: any) {
      logMessage(`Failed to read markups: ${err.message}`, true);
    }
  }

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
        </div>
      `;

      itemEl.addEventListener("click", (e) => {
        if ((e.target as HTMLElement).closest(".annotation-item-actions")) return;
        
        btnToolSelect.click();
        setTimeout(() => {
          logMessage(`Selecting annotation: ${item.guid.slice(0, 8)}...`);
          viewer.annotations.select({ guid: item.guid });
        }, 100);
      });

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

      annotationsListContainer.appendChild(itemEl);
    });
  }

  btnRefreshList.addEventListener("click", refreshAnnotationsList);
  annotationSearch.addEventListener("input", renderListHTML);

  // --- Step 7: Load individual selected annotation overrides ---
  async function loadSelectedAnnotationProperties(guid: string) {
    if (!viewer) return;

    try {
      logMessage(`Loading styling properties for selected markup: ${guid.slice(0, 8)}...`);
      const result = await viewer.styles.getAnnotationProperties({ guid });

      if (result.success && result.props) {
        const props = result.props;
        
        // Show properties card and switch to overrides tab
        detailsSection.style.display = "flex";
        tabBtnOverrides.click();

        detailType.textContent = (result.type || "MARKUP").toUpperCase();
        detailGuid.textContent = guid;

        // Check if Text override is supported (Note/Text sub-objects)
        const typeUpper = (result.type || "").toUpperCase();
        if (typeUpper === "NOTE" || typeUpper === "TEXT" || typeUpper === "CALLOUT" || props.text !== undefined) {
          overrideTextContainer.style.display = "flex";
          overrideTextValue.value = props.text || "";
        } else {
          overrideTextContainer.style.display = "none";
        }

        // Map Border Color selection
        if (props.strokeColor) {
          updateOverrideColorDots(overrideStrokeDots, props.strokeColor);
          overrideStrokeCustom.value = rgbaToHex(props.strokeColor);
        }

        // Map Fill Color selection
        if (props.fillColor) {
          updateOverrideColorDots(overrideFillDots, props.fillColor);
          overrideFillCustom.value = rgbaToHex(props.fillColor);
        }

        // Map line width
        if (props.lineWidth) {
          overrideLineWidth.value = props.lineWidth.toString();
          valOverrideLineWidth.textContent = `${props.lineWidth}px`;
        }

        // Map line style
        if (props.lineStyle !== undefined) {
          overrideLineStyle.value = props.lineStyle.toString();
        }

        // Map transparency
        if (props.transparency !== undefined) {
          overrideTransparency.value = props.transparency.toString();
          valOverrideTransparency.textContent = `${props.transparency}%`;
        }

        // Map locked state
        overrideLocked.checked = !!props.locked;
      }
    } catch (err: any) {
      logMessage(`Failed to read selected properties: ${err.message}`, true);
    }
  }

  // --- Color Dot helper update ---
  function updateOverrideColorDots(dots: NodeListOf<HTMLButtonElement>, activeColor: string) {
    dots.forEach(dot => {
      const colorVal = dot.getAttribute("data-color") || "";
      if (colorVal === activeColor) {
        dot.classList.add("active");
        dot.style.boxShadow = `0 0 4px ${colorVal === "transparent" ? "#ffffff" : colorVal}`;
      } else {
        dot.classList.remove("active");
        dot.style.boxShadow = "";
      }
    });
  }

  // Convert rgba(...) to #hex color for custom input picker compatibility
  function rgbaToHex(rgba: string): string {
    if (!rgba || rgba === "transparent") return "#000000";
    if (rgba.startsWith("#")) return rgba;
    const parts = rgba.match(/\d+/g);
    if (!parts || parts.length < 3) return "#000000";
    const r = parseInt(parts[0], 10).toString(16).padStart(2, '0');
    const g = parseInt(parts[1], 10).toString(16).padStart(2, '0');
    const b = parseInt(parts[2], 10).toString(16).padStart(2, '0');
    return `#${r}${g}${b}`;
  }

  // --- Step 8: Apply styling properties and overrides to selected markups ---
  function applyAnnotationOverride(props: any) {
    if (!viewer || !selectedAnnotationGuid) return;
    
    logMessage(`Applying style override to markup: ${selectedAnnotationGuid.slice(0, 8)}...`);
    viewer.styles.setAnnotationProperties({
      guid: selectedAnnotationGuid,
      props
    });

    // Refresh local list snapshot after delay
    setTimeout(() => {
      refreshAnnotationsList();
    }, 200);
  }

  // --- Step 9: Bind input controls event triggers ---
  
  // A. Global default changes
  globalStrokeDots.forEach(dot => {
    dot.addEventListener("click", () => {
      globalStrokeDots.forEach(d => d.classList.remove("active"));
      dot.classList.add("active");
      const color = dot.getAttribute("data-color") || "#ff0000";
      globalAppearanceState.strokeColor = color;
      applyGlobalStyles();
    });
  });

  globalStrokeCustom.addEventListener("input", () => {
    globalStrokeDots.forEach(d => d.classList.remove("active"));
    globalAppearanceState.strokeColor = globalStrokeCustom.value;
    applyGlobalStyles();
  });

  globalFillDots.forEach(dot => {
    dot.addEventListener("click", () => {
      globalFillDots.forEach(d => d.classList.remove("active"));
      dot.classList.add("active");
      const color = dot.getAttribute("data-color") || "transparent";
      globalAppearanceState.fillColor = color;
      applyGlobalStyles();
    });
  });

  globalFillCustom.addEventListener("input", () => {
    globalFillDots.forEach(d => d.classList.remove("active"));
    globalAppearanceState.fillColor = globalFillCustom.value;
    applyGlobalStyles();
  });

  globalLineWidth.addEventListener("input", () => {
    const val = Number(globalLineWidth.value);
    valGlobalLineWidth.textContent = `${val}px`;
    globalAppearanceState.lineWidth = val;
    applyGlobalStyles();
  });

  globalLineStyle.addEventListener("change", () => {
    const val = Number(globalLineStyle.value);
    globalAppearanceState.lineStyle = val;
    applyGlobalStyles();
  });

  globalTransparency.addEventListener("input", () => {
    const val = Number(globalTransparency.value);
    valGlobalTransparency.textContent = `${val}%`;
    globalAppearanceState.transparency = val;
    applyGlobalStyles();
  });

  // B. Selected override changes
  overrideStrokeDots.forEach(dot => {
    dot.addEventListener("click", () => {
      overrideStrokeDots.forEach(d => d.classList.remove("active"));
      dot.classList.add("active");
      const color = dot.getAttribute("data-color") || "#ff0000";
      applyAnnotationOverride({ strokeColor: color, textColor: color });
    });
  });

  overrideStrokeCustom.addEventListener("change", () => {
    overrideStrokeDots.forEach(d => d.classList.remove("active"));
    applyAnnotationOverride({ strokeColor: overrideStrokeCustom.value, textColor: overrideStrokeCustom.value });
  });

  overrideFillDots.forEach(dot => {
    dot.addEventListener("click", () => {
      overrideFillDots.forEach(d => d.classList.remove("active"));
      dot.classList.add("active");
      const color = dot.getAttribute("data-color") || "transparent";
      applyAnnotationOverride({ fillColor: color });
    });
  });

  overrideFillCustom.addEventListener("change", () => {
    overrideFillDots.forEach(d => d.classList.remove("active"));
    applyAnnotationOverride({ fillColor: overrideFillCustom.value });
  });

  overrideLineWidth.addEventListener("input", () => {
    const val = Number(overrideLineWidth.value);
    valOverrideLineWidth.textContent = `${val}px`;
  });

  overrideLineWidth.addEventListener("change", () => {
    const val = Number(overrideLineWidth.value);
    applyAnnotationOverride({ lineWidth: val });
  });

  overrideLineStyle.addEventListener("change", () => {
    const val = Number(overrideLineStyle.value);
    applyAnnotationOverride({ lineStyle: val });
  });

  overrideTransparency.addEventListener("input", () => {
    const val = Number(overrideTransparency.value);
    valOverrideTransparency.textContent = `${val}%`;
  });

  overrideTransparency.addEventListener("change", () => {
    const val = Number(overrideTransparency.value);
    applyAnnotationOverride({ transparency: val });
  });

  overrideLocked.addEventListener("change", () => {
    const val = overrideLocked.checked;
    applyAnnotationOverride({ locked: val });
  });

  overrideTextValue.addEventListener("change", () => {
    const val = overrideTextValue.value;
    applyAnnotationOverride({ text: val });
  });

  // Selected Delete Action
  btnDeleteSelected.addEventListener("click", () => {
    if (!viewer || !selectedAnnotationGuid) return;
    
    try {
      logMessage(`Deleting selected markup: ${selectedAnnotationGuid.slice(0, 8)}...`);
      viewer.annotations.delete({ guid: selectedAnnotationGuid });
    } catch (err: any) {
      logMessage(`Delete Error: ${err.message}`, true);
    }
  });

  // --- Step 10: Event listeners subscriptions ---
  function setupEventListeners() {
    if (!viewer) return;

    // A. Document lifecycle events
    viewer.documents.on("opening", () => {
      logMessage("Opening file...");
      docLoadingText.textContent = "Processing and rendering document pages...";
      docLoadingSpinner.style.display = "flex";
      docLoadingSpinner.style.opacity = "1";
      
      // Auto collapse sidebar drawer on mobile to maximize viewport
      if (window.innerWidth < 900) {
        document.querySelector(".app-shell")?.classList.remove("sidebar-visible");
      }
    });

    viewer.documents.on("opened", async (event: any) => {
      logMessage("Document loaded successfully.");
      docLoadingSpinner.style.opacity = "0";
      setTimeout(() => {
        docLoadingSpinner.style.display = "none";
      }, 300);

      // Reset selected item
      selectedAnnotationGuid = null;
      detailsSection.style.display = "none";
      badgeSelectedStatus.textContent = "0";

      // Refresh list
      refreshAnnotationsList();

      // Show page counts
      if (event && event.pageList) {
        lblPageCount.textContent = `Page: 1 / ${event.pageList.pageCount}`;
      } else {
        lblPageCount.textContent = "Page: 1 / 1";
      }
    });

    viewer.documents.on("failed", (event: any) => {
      const errorMsg = event.error instanceof Error ? event.error.message : String(event.error);
      logMessage(`Failed to open document: ${errorMsg}`, true);
      docLoadingSpinner.style.opacity = "0";
      setTimeout(() => {
        docLoadingSpinner.style.display = "none";
      }, 300);
      lblPageCount.textContent = "Page: -- / --";
    });

    // B. Annotations updates notifications
    viewer.annotations.on("created", async (event: any) => {
      const guid = typeof event.data === "string" ? event.data : (event.data?.UniqueID || event.guid);
      logMessage(`Annotation Created [GUID: ${guid.slice(0, 8)}...]`);
      
      // Select the newly created markup automatically
      selectedAnnotationGuid = guid;
      
      // Refresh list and focus overrides properties
      await refreshAnnotationsList();
      loadSelectedAnnotationProperties(guid);
    });

    viewer.annotations.on("selected", async (event: any) => {
      if (!event.guid) return;
      const guid = String(event.guid);
      selectedAnnotationGuid = guid;
      logMessage(`Annotation Selected [GUID: ${guid.slice(0, 8)}...]`);

      // Highlight in list
      renderListHTML();

      // Load into inspector overrides fields
      loadSelectedAnnotationProperties(guid);
    });

    viewer.annotations.on("deleted", (event: any) => {
      const guid = typeof event.data === "string" ? event.data : (event.data?.UniqueID || event.guid);
      logMessage(`Annotation Deleted [GUID: ${guid.slice(0, 8)}...]`);
      
      if (selectedAnnotationGuid === guid) {
        selectedAnnotationGuid = null;
        detailsSection.style.display = "none";
        tabBtnGlobals.click();
      }

      refreshAnnotationsList();
    });

    viewer.annotations.on("visibilityChanged", () => {
      refreshAnnotationsList();
    });
  }

  // --- Auto bootstrap Handshake on window load ---
  initializeSDK();
});
