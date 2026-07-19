import { useState, useEffect, useRef } from "react";
import { createViewer, type LayerItem, type BlockItem, type BlockAttribute } from "@rasterex/viewer";
import "./App.css";

const DEFAULT_CAD_1_PRESET = "https://raw.githubusercontent.com/jscad/sample-files/master/dxf/dxf-parser/floorplan.dxf";
const DEFAULT_CAD_2_PRESET = "https://raw.githubusercontent.com/jscad/sample-files/master/dxf/dxf-parser/splines.dxf";

function App() {
  const containerRef = useRef<HTMLDivElement>(null);
  const viewerRef = useRef<any>(null);

  // States
  const [status, setStatus] = useState<"disconnected" | "mounting" | "handshaking" | "ready" | "error">("disconnected");
  const [logText, setLogText] = useState("Waiting for connection...");
  const [isLogError, setIsLogError] = useState(false);
  const [isSidebarVisible, setIsSidebarVisible] = useState(true);
  const [isHandshakeLoading, setIsHandshakeLoading] = useState(true);
  const [isDocLoading, setIsDocLoading] = useState(false);
  const [docLoadingText, setDocLoadingText] = useState("Loading blueprint files...");
  const [inputUrl, setInputUrl] = useState(DEFAULT_CAD_1_PRESET);

  // Sidebar Tab Switcher Controls
  const [activeTab, setActiveTab] = useState<"layers" | "blocks">("layers");

  // CAD Data States
  const [layers, setLayers] = useState<LayerItem[]>([]);
  const [blocks, setBlocks] = useState<BlockItem[]>([]);
  const [layersSearch, setLayersSearch] = useState("");
  const [blocksSearch, setBlocksSearch] = useState("");

  // Block Inspector States
  const [activeInspectedIndex, setActiveInspectedIndex] = useState<number | null>(null);
  const [isDetailsLoading, setIsDetailsLoading] = useState(false);
  const [inspectedDetails, setInspectedDetails] = useState<any | null>(null);
  const [inspectedAttributes, setInspectedAttributes] = useState<BlockAttribute[] | null>(null);

  // Logger helper
  const logMessage = (message: string, isError = false) => {
    const timestamp = new Date().toLocaleTimeString();
    setLogText(`[${timestamp}] ${message}`);
    setIsLogError(isError);
  };

  useEffect(() => {
    // 1. Track window resize for CSS variable --window-width
    const updateWindowWidth = () => {
      document.documentElement.style.setProperty("--window-width", window.innerWidth.toString());
    };
    window.addEventListener("resize", updateWindowWidth);
    updateWindowWidth();

    // 2. Initialize the SDK viewer
    let viewerInstance: any = null;

    const initialize = async () => {
      if (!containerRef.current) return;

      setStatus("mounting");
      logMessage("Mounting iframe in container...");

      try {
        viewerInstance = createViewer({
          container: containerRef.current,
          viewerUrl: "https://beta.viewer.viewsoft.com",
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
        await viewerInstance.ready();

        // Documents API Events
        viewerInstance.documents.on("opening", (event: any) => {
          const fileName = event.displayName || "document";
          logMessage(`Opening file: ${fileName}...`);
          setDocLoadingText(`Opening file: ${fileName}...`);
          setIsDocLoading(true);

          // Reset lists and inspection card
          setLayers([]);
          setBlocks([]);
          setActiveInspectedIndex(null);
          setInspectedDetails(null);
          setInspectedAttributes(null);

          if (window.innerWidth < 900) {
            setIsSidebarVisible(false);
          }
        });

        viewerInstance.documents.on("opened", async (event: any) => {
          logMessage(`Document loaded successfully: ${event.activeId}`);
          setIsDocLoading(false);

          // Fetch layers and blocks snapshot on load
          try {
            logMessage("Querying layers and blocks metadata...");
            const [layersSnapshot, blocksSnapshot] = await Promise.all([
              viewerInstance.layers.getLayers(),
              viewerInstance.blocks.getBlocks(),
            ]);

            setLayers(layersSnapshot.layers);
            setBlocks(blocksSnapshot.blocks);

            logMessage(`Loaded ${layersSnapshot.layers.length} layers and ${blocksSnapshot.blocks.length} blocks.`);
          } catch (err: any) {
            logMessage(`CAD Meta Load Error: ${err.message}`, true);
          }
        });

        viewerInstance.documents.on("failed", (event: any) => {
          logMessage(`Document load failed: ${event.error.message}`, true);
          setIsDocLoading(false);
        });

      } catch (error: any) {
        setStatus("error");
        logMessage(`Initialization failed: ${error.message}`, true);
        setIsHandshakeLoading(false);
      }
    };

    initialize();

    return () => {
      window.removeEventListener("resize", updateWindowWidth);
      if (viewerInstance) {
        viewerInstance.destroy();
        logMessage("Viewer instance destroyed.");
      }
    };
  }, []);

  // Open Document Actions
  const handleOpenUrl = async () => {
    const url = inputUrl.trim();
    if (!url) {
      logMessage("Please enter a valid drawing URL first.", true);
      return;
    }
    if (!viewerRef.current || status !== "ready") {
      logMessage("Viewer is not ready to open files.", true);
      return;
    }

    const fileName = url.split("/").pop() || "drawing.dxf";
    try {
      await viewerRef.current.documents.open({
        url,
        displayName: fileName,
        cacheId: `cache_${fileName}`,
      });
    } catch (err: any) {
      logMessage(`Open URL Error: ${err.message}`, true);
    }
  };

  const handlePresetClick = async (url: string, name: string, cacheId: string) => {
    setInputUrl(url);
    if (!viewerRef.current || status !== "ready") {
      logMessage("Viewer is not ready to open files.", true);
      return;
    }
    try {
      await viewerRef.current.documents.open({
        url,
        displayName: name,
        cacheId,
      });
    } catch (err: any) {
      logMessage(`Preset Error: ${err.message}`, true);
    }
  };

  const handleRefreshCadData = async () => {
    if (!viewerRef.current || status !== "ready") return;
    try {
      logMessage("Re-fetching layers and blocks snapshot...");
      const [layersSnapshot, blocksSnapshot] = await Promise.all([
        viewerRef.current.layers.getLayers(),
        viewerRef.current.blocks.getBlocks(),
      ]);

      setLayers(layersSnapshot.layers);
      setBlocks(blocksSnapshot.blocks);

      if (activeInspectedIndex !== null) {
        const block = blocksSnapshot.blocks.find((b: any) => b.index === activeInspectedIndex);
        if (block) {
          handleInspectBlock(block);
        }
      }
      logMessage("CAD metadata refreshed successfully.");
    } catch (err: any) {
      logMessage(`Refresh Error: ${err.message}`, true);
    }
  };

  // Toggle All Layers Checkbox handler
  const handleToggleAllLayers = async (checked: boolean) => {
    if (!viewerRef.current || status !== "ready") return;
    try {
      logMessage(`${checked ? "Showing" : "Hiding"} all CAD layers...`);
      const snapshot = await viewerRef.current.layers.setVisibility({
        all: true,
        visible: checked,
      });
      setLayers(snapshot.layers);
      logMessage(`All layers visibility set to ${checked}.`);
    } catch (err: any) {
      logMessage(`Toggle All Layers Error: ${err.message}`, true);
    }
  };

  // Toggle Single Layer visibility
  const handleToggleLayer = async (layer: LayerItem, checked: boolean) => {
    if (!viewerRef.current || status !== "ready") return;
    try {
      logMessage(`Toggling layer visibility: ${layer.name}...`);
      const updateOptions: any = { visible: checked };
      if (layer.id !== undefined) {
        updateOptions.id = layer.id;
      } else if (layer.index !== undefined) {
        updateOptions.index = layer.index;
      } else {
        updateOptions.name = layer.name;
      }

      const snapshot = await viewerRef.current.layers.setVisibility(updateOptions);
      setLayers(snapshot.layers);
      logMessage(`Layer '${layer.name}' visibility updated.`);
    } catch (err: any) {
      logMessage(`Layer Toggle Error: ${err.message}`, true);
    }
  };

  // Toggle Single Block visibility (Reflect state change instantly locally due to void return in setBlockVisibility)
  const handleToggleBlock = (blockIndex: number, checked: boolean) => {
    if (!viewerRef.current || status !== "ready") return;
    try {
      const blockName = blocks.find((b) => b.index === blockIndex)?.name || blockIndex;
      logMessage(`Toggling block visibility: ${blockName}...`);

      viewerRef.current.blocks.setBlockVisibility({
        index: blockIndex,
        visible: checked,
      });

      // Update React state instantly
      setBlocks((prev) =>
        prev.map((b) => (b.index === blockIndex ? { ...b, visible: checked } : b))
      );
      logMessage(`Block '${blockName}' visibility set to ${checked ? "visible" : "hidden"}.`);
    } catch (err: any) {
      logMessage(`Block Toggle Error: ${err.message}`, true);
    }
  };

  // Inspect Block Details and attributes lazily
  const handleInspectBlock = async (block: BlockItem) => {
    const blockIndex = block.index !== undefined ? block.index : -1;
    const blockName = block.name || `Block ${blockIndex}`;

    setActiveInspectedIndex(blockIndex);
    setIsDetailsLoading(true);
    setInspectedDetails(null);
    setInspectedAttributes(null);

    try {
      logMessage(`Fetching details for Block '${blockName}' (index: ${blockIndex})...`);
      const [detailsSnapshot, attributesSnapshot] = await Promise.all([
        viewerRef.current.blocks.getDetails({ index: blockIndex }),
        viewerRef.current.blocks.getAttributes({ index: blockIndex }),
      ]);

      const detailsItem = detailsSnapshot.blocks[0];
      const attrsItem = attributesSnapshot.blocks[0];

      setInspectedDetails(detailsItem?.details || null);
      setInspectedAttributes(attrsItem?.attributes || []);
      logMessage(`Inspection complete for Block '${blockName}'.`);
    } catch (err: any) {
      logMessage(`Inspect Error: ${err.message}`, true);
    } finally {
      setIsDetailsLoading(false);
    }
  };

  // Filtering calculations
  const filteredLayers = layers.filter((layer) => {
    const query = layersSearch.toLowerCase().trim();
    if (!query) return true;
    return (layer.name || "").toLowerCase().includes(query);
  });

  const filteredBlocks = blocks.filter((block) => {
    const query = blocksSearch.toLowerCase().trim();
    if (!query) return true;
    return (block.name || "").toLowerCase().includes(query);
  });

  const allLayersChecked = layers.length > 0 && layers.every((l) => l.visible);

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
            <p>04 - CAD Layers & Blocks (React)</p>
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
                placeholder="Enter remote DXF/DWG URL..."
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
          <div className="sdk-badge">SDK v1.0.0</div>
        </div>
      </header>

      {/* AutoCAD Style Workspace ribbon (Top) */}
      <section className="ribbon-bar">
        <div className="tool-group">
          <span className="group-label">CAD Controls</span>
          <div className="tool-buttons">
            <button
              type="button"
              className="ribbon-btn"
              onClick={handleRefreshCadData}
              disabled={status !== "ready"}
              title="Reload Layers & Blocks metadata"
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <polyline points="23 4 23 10 17 10"></polyline>
                <polyline points="1 20 1 14 7 14"></polyline>
                <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"></path>
              </svg>
              <span>Refresh CAD Data</span>
            </button>
          </div>
        </div>
        <div className="ribbon-spacer"></div>
        <div className="tool-group">
          <span className="group-label">Loaded CAD Info</span>
          <div className="sdk-badge" style={{ background: "rgba(59, 130, 246, 0.1)", borderColor: "rgba(59, 130, 246, 0.2)", color: "#60a5fa" }}>
            Vector Mode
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
          {/* Tabs Switcher */}
          <div className="tab-switcher">
            <button
              type="button"
              className={`tab-btn ${activeTab === "layers" ? "active" : ""}`}
              onClick={() => setActiveTab("layers")}
            >
              Layers
            </button>
            <button
              type="button"
              className={`tab-btn ${activeTab === "blocks" ? "active" : ""}`}
              onClick={() => setActiveTab("blocks")}
            >
              Blocks
            </button>
          </div>

          {/* TAB Panel 1: Layers list */}
          <div className={`tab-panel ${activeTab === "layers" ? "active" : ""}`}>
            <div className="sidebar-section">
              <div className="search-row">
                <input
                  type="text"
                  className="form-input"
                  placeholder="Search layers..."
                  value={layersSearch}
                  onChange={(e) => setLayersSearch(e.target.value)}
                  disabled={layers.length === 0}
                />
              </div>
              <div className="list-controls">
                <label className="toggle-all-label">
                  <input
                    type="checkbox"
                    checked={allLayersChecked}
                    onChange={(e) => handleToggleAllLayers(e.target.checked)}
                    disabled={layers.length === 0}
                  />
                  <span>Toggle All Layers</span>
                </label>
              </div>
              <div className="scroll-list-container">
                {layers.length === 0 ? (
                  <div className="empty-state-text">
                    No document loaded. Load a CAD file to view layers.
                  </div>
                ) : filteredLayers.length === 0 ? (
                  <div className="empty-state-text">No matching layers found.</div>
                ) : (
                  filteredLayers.map((layer) => {
                    const layerColor = layer.color || "#94a3b8";
                    const layerIndex = layer.index !== undefined ? layer.index : -1;
                    const layerName = layer.name || `Layer ${layerIndex}`;
                    return (
                      <div key={layerName} className={`layer-item ${!layer.visible ? "hidden-state" : ""}`}>
                        <label className="visibility-checkbox-label" title="Toggle Layer Visibility">
                          <input
                            type="checkbox"
                            checked={!!layer.visible}
                            onChange={(e) => handleToggleLayer(layer, e.target.checked)}
                          />
                          <svg className="eye-icon" xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                            <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path>
                            <circle cx="12" cy="12" r="3"></circle>
                          </svg>
                        </label>
                        <div className="layer-color-swatch" style={{ backgroundColor: layerColor }}></div>
                        <span className="layer-name" title={layerName}>
                          {layerName}
                        </span>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>

          {/* TAB Panel 2: Blocks list */}
          <div className={`tab-panel ${activeTab === "blocks" ? "active" : ""}`}>
            <div className="sidebar-section">
              <div className="search-row">
                <input
                  type="text"
                  className="form-input"
                  placeholder="Search blocks..."
                  value={blocksSearch}
                  onChange={(e) => setBlocksSearch(e.target.value)}
                  disabled={blocks.length === 0}
                />
              </div>
              <div className="scroll-list-container">
                {blocks.length === 0 ? (
                  <div className="empty-state-text">
                    No document loaded. Load a CAD file to view blocks.
                  </div>
                ) : filteredBlocks.length === 0 ? (
                  <div className="empty-state-text">No matching blocks found.</div>
                ) : (
                  filteredBlocks.map((block) => {
                    const blockIndex = block.index !== undefined ? block.index : -1;
                    const blockName = block.name || `Block ${blockIndex}`;
                    const isInspecting = activeInspectedIndex === blockIndex;
                    return (
                      <div key={blockIndex} className={`block-item ${!block.visible ? "hidden-state" : ""} ${isInspecting ? "active-inspect" : ""}`}>
                        <label className="visibility-checkbox-label" title="Toggle Block Visibility">
                          <input
                            type="checkbox"
                            checked={!!block.visible}
                            onChange={(e) => handleToggleBlock(blockIndex, e.target.checked)}
                          />
                          <svg className="eye-icon" xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                            <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path>
                            <circle cx="12" cy="12" r="3"></circle>
                          </svg>
                        </label>
                        <span className="block-name" title={blockName}>
                          {blockName}
                        </span>
                        <button
                          type="button"
                          className="btn-block-inspect"
                          onClick={() => handleInspectBlock(block)}
                        >
                          Inspect
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* Selected Block Details Expandable Card */}
            {activeInspectedIndex !== null && (
              <div className="sidebar-section" id="block-details-section">
                <h2>Selected Block Details</h2>
                <div className="details-card">
                  <div className="details-row">
                    <span className="detail-label">Name:</span>
                    <span className="detail-value badge">
                      {blocks.find((b) => b.index === activeInspectedIndex)?.name || "N/A"}
                    </span>
                  </div>
                  <div className="details-row">
                    <span className="detail-label">Index:</span>
                    <span className="detail-value monospace">{activeInspectedIndex}</span>
                  </div>

                  {isDetailsLoading ? (
                    <div className="empty-state-text">Loading details...</div>
                  ) : (
                    <>
                      {/* Attributes list */}
                      <div className="attributes-sheet">
                        <h3>Block Attributes</h3>
                        <div className="attributes-table">
                          {!inspectedAttributes || inspectedAttributes.length === 0 ? (
                            <div className="empty-state-text">No attributes available.</div>
                          ) : (
                            inspectedAttributes.map((attr) => (
                              <div key={attr.name} className="attr-row">
                                <span className="attr-key" title={attr.name}>
                                  {attr.name}
                                </span>
                                <span className="attr-val" title={String(attr.value)}>
                                  {String(attr.value)}
                                </span>
                              </div>
                            ))
                          )}
                        </div>
                      </div>

                      {/* Bounds details */}
                      <div className="attributes-sheet">
                        <h3>Reference Bounds</h3>
                        <div className="attributes-table">
                          {!inspectedDetails?.bounds ? (
                            <div className="empty-state-text">No boundary coordinates available.</div>
                          ) : (
                            [
                              { label: "Width", val: inspectedDetails.bounds.width },
                              { label: "Height", val: inspectedDetails.bounds.height },
                              { label: "Min X", val: inspectedDetails.bounds.minX },
                              { label: "Min Y", val: inspectedDetails.bounds.minY },
                              { label: "Max X", val: inspectedDetails.bounds.maxX },
                              { label: "Max Y", val: inspectedDetails.bounds.maxY },
                              { label: "Area", val: inspectedDetails.bounds.area },
                            ].map(
                              (field) =>
                                field.val !== undefined &&
                                field.val !== null && (
                                  <div key={field.label} className="attr-row">
                                    <span className="attr-key">{field.label}</span>
                                    <span className="attr-val" style={{ color: "#60a5fa" }}>
                                      {typeof field.val === "number" ? field.val.toFixed(2) : String(field.val)}
                                    </span>
                                  </div>
                                )
                            )
                          )}
                        </div>
                      </div>
                    </>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Section 3: Presets */}
          <div className="sidebar-section border-top-divider">
            <h2>Blueprint Presets</h2>
            <div className="preset-grid">
              <div
                className="preset-card"
                onClick={() => handlePresetClick(DEFAULT_CAD_1_PRESET, "floorplan.dxf", "preset_floorplan_dxf")}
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
                  <span className="preset-name">Floorplan DXF</span>
                  <span className="preset-meta">Standard CAD Floorplan</span>
                </div>
              </div>
              <div
                className="preset-card"
                onClick={() => handlePresetClick(DEFAULT_CAD_2_PRESET, "splines.dxf", "preset_splines_dxf")}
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
                  <span className="preset-name">Splines DXF</span>
                  <span className="preset-meta">Complex Curves CAD Draw</span>
                </div>
              </div>
            </div>
          </div>
        </aside>

        {/* Viewer Viewport */}
        <main className="viewer-viewport" onClick={() => setIsSidebarVisible(false)}>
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
