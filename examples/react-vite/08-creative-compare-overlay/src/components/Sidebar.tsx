import React, { useState } from "react";
import { type LayerItem } from "@rasterex/viewer";
import { type ColorTheme, type RevisionPreset, type ReviewStatus } from "../types";

interface SidebarProps {
  isVisible: boolean;
  status: "disconnected" | "mounting" | "handshaking" | "ready" | "error";
  operationInFlight: boolean;

  // Sidebar tab controls
  sidebarTab: "sources" | "palette" | "analysis";
  setSidebarTab: (tab: "sources" | "palette" | "analysis") => void;

  // Presets and drawing sources
  revisionPresets: RevisionPreset[];
  onLoadPreset: (preset: RevisionPreset) => void;
  bgUrl: string;
  setBgUrl: (url: string) => void;
  overlayUrl: string;
  setOverlayUrl: (url: string) => void;
  onSwapSources: () => void;

  // Opacity & colors
  colorBg: string;
  colorOverlay: string;
  colorEqual: string;
  overlayOpacity: number;
  setOverlayOpacity: (op: number) => void;
  colorThemes: ColorTheme[];
  selectedTheme: ColorTheme;
  onSelectTheme: (theme: ColorTheme) => void;
  triggerColorPicker: (ref: React.RefObject<HTMLInputElement | null>) => void;
  colorBgRef: React.RefObject<HTMLInputElement | null>;
  colorOverlayRef: React.RefObject<HTMLInputElement | null>;
  colorEqualRef: React.RefObject<HTMLInputElement | null>;

  // Resolution
  dpi: number;
  setDpi: (dpi: number) => void;

  // Analysis
  isBlinking: boolean;
  blinkIntervalHz: number;
  setBlinkIntervalHz: (hz: number) => void;
  onStartBlink: () => void;
  onStopBlink: () => void;
  tabsCount: number;

  // CAD layers
  layers: LayerItem[];
  onToggleLayer: (layer: LayerItem, checked: boolean) => void;

  // Comparison metadata
  metadata: { mode: string; dpi: number; background: string; overlay: string } | null;
  annotationCount: number;
  reviewStatus: ReviewStatus;
  onReviewStatusChange: (status: ReviewStatus) => void;
}

// Detect file type from URL
const getFileTypeBadge = (url: string) => {
  const ext = url.split(".").pop()?.toLowerCase().split("?")[0] || "";
  if (["pdf"].includes(ext)) return { label: "PDF", color: "#ef4444" };
  if (["dxf", "dwg"].includes(ext)) return { label: "CAD", color: "#3b82f6" };
  if (["tif", "tiff", "png", "jpg", "jpeg"].includes(ext)) return { label: "IMG", color: "#10b981" };
  return { label: "DOC", color: "#64748b" };
};

// URL Source Card with edit toggle
const SourceCard: React.FC<{
  label: string;
  url: string;
  setUrl: (url: string) => void;
  accentColor: string;
  id: string;
}> = ({ label, url, setUrl, accentColor, id }) => {
  const [editing, setEditing] = useState(false);
  const fileName = url.split("/").pop()?.split("?")[0] || url || "No file selected";
  const badge = getFileTypeBadge(url);

  return (
    <div className="source-card-creative" style={{ "--card-accent": accentColor } as React.CSSProperties}>
      <div className="source-card-inner">
        <div className="source-card-topbar">
          <span className="source-card-label">{label}</span>
          <div className="source-card-badges">
            <span className="source-file-type-badge" style={{ background: `${badge.color}22`, color: badge.color, borderColor: `${badge.color}44` }}>
              {badge.label}
            </span>
            <button
              type="button"
              className={`source-edit-toggle ${editing ? "active" : ""}`}
              onClick={() => setEditing(!editing)}
              title={editing ? "Close edit mode" : "Edit URL"}
            >
              {editing ? (
                <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                  <polyline points="20 6 9 17 4 12" />
                </svg>
              ) : (
                <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                  <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4Z" />
                </svg>
              )}
            </button>
          </div>
        </div>

        {editing ? (
          <div className="source-url-edit-wrap">
            <label htmlFor={`${id}-url-input`} className="sr-only">Document URL</label>
            <input
              id={`${id}-url-input`}
              type="url"
              className="source-url-edit-input"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://..."
              autoFocus
              spellCheck={false}
            />
          </div>
        ) : (
          <div className="source-filename-display">
            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="source-file-icon">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
              <polyline points="14 2 14 8 20 8" />
            </svg>
            <span className="source-filename-text" title={url}>{fileName}</span>
          </div>
        )}

        {/* Color accent glow bar at bottom */}
        <div className="source-card-glow-bar" style={{ background: `linear-gradient(90deg, ${accentColor}55, transparent)` }} />
      </div>
    </div>
  );
};

// Custom range slider (CSS-only, fully custom)
const CustomSlider: React.FC<{
  id: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (v: number) => void;
  accentColor?: string;
  isFloat?: boolean;
}> = ({ id, min, max, step, value, onChange, accentColor = "var(--accent-cyan)", isFloat = false }) => {
  const pct = ((value - min) / (max - min)) * 100;
  return (
    <div className="custom-slider-track-wrap">
      <label htmlFor={id} className="sr-only">Slider</label>
      <div className="custom-slider-track" style={{ "--slider-pct": `${pct}%`, "--slider-accent": accentColor } as React.CSSProperties}>
        <input
          id={id}
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(e) => onChange(isFloat ? parseFloat(e.target.value) : parseInt(e.target.value, 10))}
          className="custom-slider-input"
        />
        <div className="custom-slider-fill" />
        <div className="custom-slider-thumb-dot" style={{ left: `${pct}%`, background: accentColor, boxShadow: `0 0 8px ${accentColor}80` }} />
      </div>
    </div>
  );
};

// Custom toggle switch (replaces checkbox)
const LayerToggleSwitch: React.FC<{
  checked: boolean;
  onChange: (checked: boolean) => void;
  id: string;
}> = ({ checked, onChange, id }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    id={id}
    className={`layer-toggle-switch ${checked ? "on" : "off"}`}
    onClick={() => onChange(!checked)}
  >
    <span className="layer-toggle-knob" />
  </button>
);

// Swatch color selector (replaces native color input trigger)
const ColorSwatchRow: React.FC<{
  colorBg: string;
  colorOverlay: string;
  colorEqual: string;
  colorBgRef: React.RefObject<HTMLInputElement | null>;
  colorOverlayRef: React.RefObject<HTMLInputElement | null>;
  colorEqualRef: React.RefObject<HTMLInputElement | null>;
  triggerColorPicker: (ref: React.RefObject<HTMLInputElement | null>) => void;
}> = ({ colorBg, colorOverlay, colorEqual, colorBgRef, colorOverlayRef, colorEqualRef, triggerColorPicker }) => (
  <div className="swatch-picker-row">
    <button type="button" className="swatch-picker-btn" onClick={() => triggerColorPicker(colorBgRef)} title="Pick Base (A) color" style={{ "--swatch-color": colorBg } as React.CSSProperties}>
      <span className="swatch-circle" style={{ background: colorBg, boxShadow: `0 0 10px ${colorBg}90` }} />
      <span className="swatch-label">A</span>
    </button>
    <div className="swatch-connector-line" />
    <button type="button" className="swatch-picker-btn" onClick={() => triggerColorPicker(colorEqualRef)} title="Pick Equal pixels color" style={{ "--swatch-color": colorEqual } as React.CSSProperties}>
      <span className="swatch-circle swatch-equal" style={{ background: colorEqual, boxShadow: `0 0 8px ${colorEqual}60` }} />
      <span className="swatch-label">≡</span>
    </button>
    <div className="swatch-connector-line" />
    <button type="button" className="swatch-picker-btn" onClick={() => triggerColorPicker(colorOverlayRef)} title="Pick Overlay (B) color" style={{ "--swatch-color": colorOverlay } as React.CSSProperties}>
      <span className="swatch-circle" style={{ background: colorOverlay, boxShadow: `0 0 10px ${colorOverlay}90` }} />
      <span className="swatch-label">B</span>
    </button>
    {/* Live blend preview strip */}
    <div className="swatch-blend-strip" style={{ background: `linear-gradient(90deg, ${colorBg}, ${colorEqual}, ${colorOverlay})` }} />
  </div>
);

export const Sidebar: React.FC<SidebarProps> = ({
  isVisible,
  status,
  operationInFlight,
  sidebarTab,
  setSidebarTab,
  revisionPresets,
  onLoadPreset,
  bgUrl,
  setBgUrl,
  overlayUrl,
  setOverlayUrl,
  onSwapSources,
  colorBg,
  colorOverlay,
  colorEqual,
  overlayOpacity,
  setOverlayOpacity,
  colorThemes,
  selectedTheme,
  onSelectTheme,
  triggerColorPicker,
  colorBgRef,
  colorOverlayRef,
  colorEqualRef,
  dpi,
  setDpi,
  isBlinking,
  blinkIntervalHz,
  setBlinkIntervalHz,
  onStartBlink,
  onStopBlink,
  tabsCount,
  layers,
  onToggleLayer,
  metadata,
  annotationCount,
  reviewStatus,
  onReviewStatusChange,
}) => {
  const tabs: Array<{ id: "sources" | "palette" | "analysis"; label: string }> = [
    { id: "sources", label: "Sources" },
    { id: "palette", label: "Palette" },
    { id: "analysis", label: "Analysis" },
  ];
  const activeTabIndex = tabs.findIndex((t) => t.id === sidebarTab);

  const dpiSegments = [50, 100, 200, 300, 450];
  const dpiFilledCount = dpiSegments.filter((v) => dpi >= v).length;

  return (
    <aside className={`sidebar ${isVisible ? "visible" : "hidden"}`}>
      {/* Animated Tab Header */}
      <div className="sidebar-tabs-header">
        <div className="sidebar-tab-indicator" style={{ left: `${(activeTabIndex / tabs.length) * 100}%`, width: `${100 / tabs.length}%` }} />
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            className={`sidebar-tab-btn ${sidebarTab === t.id ? "active" : ""}`}
            onClick={() => setSidebarTab(t.id)}
            title={t.label}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="sidebar-tab-content">
        {/* TAB 1: Sources & presets */}
        {sidebarTab === "sources" && (
          <div className="tab-pane fade-in-panel">
            {/* Section A: Revision presets */}
            <div className="sidebar-section">
              <h2 className="section-title section-title-decorated">REVISION PRESETS</h2>
              <div className="revision-presets-stack">
                {revisionPresets.map((rev, index) => {
                  const bg = getFileTypeBadge(rev.urlA);
                  return (
                    <button
                      key={index}
                      type="button"
                      className="rev-preset-card-btn"
                      onClick={() => onLoadPreset(rev)}
                      disabled={status !== "ready"}
                    >
                      <div className="rev-badge-tag">{rev.version}</div>
                      <div className="rev-details">
                        <span className="rev-title-text">{rev.title}</span>
                        <div className="rev-meta">
                          <span className="rev-date monospace">{rev.date}</span>
                          <span className="rev-dpi monospace">{rev.dpi} DPI</span>
                          <span className="rev-filetype-badge" style={{ color: bg.color }}>{bg.label}</span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Section B: Active drawing sources */}
            <div className="sidebar-section border-top-divider">
              <div className="section-title-row">
                <h2 className="section-title section-title-decorated">DRAWING SOURCES</h2>
                <button
                  type="button"
                  className="action-link-btn"
                  onClick={onSwapSources}
                  disabled={status !== "ready" || operationInFlight}
                  title="Swap background A and overlay B"
                >
                  <svg xmlns="http://www.w3.org/2000/svg" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                    <polyline points="17 1 21 5 17 9"></polyline>
                    <path d="M3 11V9a4 4 0 0 1 4-4h14"></path>
                    <polyline points="7 23 3 19 7 15"></polyline>
                    <path d="M21 13v2a4 4 0 0 1-4 4H3"></path>
                  </svg>
                  <span>Swap A / B</span>
                </button>
              </div>

              <div className="source-cards-deck">
                <SourceCard label="BACKGROUND (A)" url={bgUrl} setUrl={setBgUrl} accentColor={colorBg} id="bg" />
                <SourceCard label="OVERLAY DIFF (B)" url={overlayUrl} setUrl={setOverlayUrl} accentColor={colorOverlay} id="overlay" />
              </div>
            </div>

            {/* Section C: Resolution fine-tuning */}
            <div className="sidebar-section border-top-divider">
              <h2 className="section-title section-title-decorated">RESOLUTION FINE-TUNING</h2>
              <div className="dpi-gauge-container">
                <div className="dpi-gauge-header">
                  <span className="dpi-val monospace">{dpi} DPI</span>
                  <span className="dpi-quality-lbl">
                    {dpi < 100 ? "FAST DRAFT" : dpi < 200 ? "BALANCED" : "HD RENDER"}
                  </span>
                </div>

                {/* Segmented gauge bar */}
                <div className="dpi-segment-gauge">
                  {[1, 2, 3, 4, 5].map((i) => (
                    <div key={i} className={`dpi-segment ${i <= dpiFilledCount ? "filled" : ""}`} />
                  ))}
                </div>

                <div className="range-slider-wrapper">
                  <CustomSlider
                    id="dpi-slider-sidebar"
                    min={50}
                    max={450}
                    step={5}
                    value={dpi}
                    onChange={setDpi}
                    accentColor="var(--accent-cyan)"
                  />
                </div>
                <div className="dpi-preset-chips">
                  {[72, 150, 300].map((v) => (
                    <button key={v} type="button" className={`chip ${dpi === v ? "active" : ""}`} onClick={() => setDpi(v)}>
                      {v === 72 ? "72 Draft" : v === 150 ? "150 Std" : "300 HD"}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: Palette and Opacity */}
        {sidebarTab === "palette" && (
          <div className="tab-pane fade-in-panel">
            <div className="sidebar-section">
              <h2 className="section-title section-title-decorated">PALETTE INTERACTION</h2>

              {/* Creative swatch row replacing Venn diagram */}
              <div className="venn-diagram-deck">
                <div className="venn-diagram-visual">
                  <button
                    type="button"
                    className="venn-circle circle-a"
                    style={{ backgroundColor: colorBg }}
                    onClick={() => triggerColorPicker(colorBgRef)}
                    title="Base Color A (Click to Pick)"
                  ></button>
                  <button
                    type="button"
                    className="venn-circle circle-equal"
                    style={{ backgroundColor: colorEqual }}
                    onClick={() => triggerColorPicker(colorEqualRef)}
                    title="Equal Pixel Color (Click to Pick)"
                  ></button>
                  <button
                    type="button"
                    className="venn-circle circle-b"
                    style={{ backgroundColor: colorOverlay }}
                    onClick={() => triggerColorPicker(colorOverlayRef)}
                    title="Overlay Color B (Click to Pick)"
                  ></button>
                </div>
                <p className="venn-diagram-lbl">Interactive Venn Palette (A + Equal + B)</p>

                {/* Live blend preview strip */}
                <div className="palette-blend-strip" style={{ background: `linear-gradient(90deg, ${colorBg}, ${colorEqual} 50%, ${colorOverlay})` }}>
                  <span className="blend-strip-label">Base A</span>
                  <span className="blend-strip-label">Diff B</span>
                </div>
              </div>

              {/* Swatch quick-access row */}
              <ColorSwatchRow
                colorBg={colorBg}
                colorOverlay={colorOverlay}
                colorEqual={colorEqual}
                colorBgRef={colorBgRef}
                colorOverlayRef={colorOverlayRef}
                colorEqualRef={colorEqualRef}
                triggerColorPicker={triggerColorPicker}
              />

              <div className="themes-grid">
                {colorThemes.map((theme) => (
                  <button
                    key={theme.id}
                    type="button"
                    className={`theme-node-card ${selectedTheme.id === theme.id ? "active" : ""}`}
                    onClick={() => onSelectTheme(theme)}
                    style={{ "--theme-primary": theme.bg, "--theme-secondary": theme.overlay } as React.CSSProperties}
                  >
                    <div className="theme-meta-header">
                      <span className="theme-node-name">{theme.name}</span>
                      {/* Split swatch bar */}
                      <div className="theme-split-swatch">
                        <span style={{ background: theme.bg }} />
                        <span style={{ background: theme.overlay }} />
                      </div>
                    </div>
                    <p className="theme-node-desc">{theme.desc}</p>
                    {/* Colored bottom stripe on active */}
                    {selectedTheme.id === theme.id && (
                      <div className="theme-active-stripe" style={{ background: `linear-gradient(90deg, ${theme.bg}, ${theme.overlay})` }} />
                    )}
                  </button>
                ))}
              </div>

              <div className="opacity-slider-deck">
                <div className="opacity-header-row">
                  <span className="opacity-lbl font-semibold text-xs">DIFF OPACITY BLENDER</span>
                  <span className="opacity-value-txt monospace">{Math.round(overlayOpacity * 100)}%</span>
                </div>
                <CustomSlider
                  id="opacity-slider-sidebar"
                  min={0.1}
                  max={1.0}
                  step={0.05}
                  value={overlayOpacity}
                  onChange={setOverlayOpacity}
                  accentColor="var(--accent-magenta)"
                  isFloat
                />
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: Analysis Results, layers explorer, metadata */}
        {sidebarTab === "analysis" && (
          <div className="tab-pane fade-in-panel">
            <div className="sidebar-section">
              <h2 className="section-title section-title-decorated text-success-glow">DIFF METRICS & ANALYSIS</h2>
              <div className="diff-metrics-card">
                <div className="review-summary-grid">
                  <div className="review-summary-metric">
                    {/* Ring gauge for markup count */}
                    <div className="markup-ring-gauge">
                      <svg viewBox="0 0 36 36" className="markup-ring-svg">
                        <circle className="markup-ring-bg" cx="18" cy="18" r="15.9" />
                        <circle
                          className="markup-ring-fill"
                          cx="18"
                          cy="18"
                          r="15.9"
                          strokeDasharray={`${Math.min(annotationCount * 10, 100)} 100`}
                          strokeDashoffset="25"
                        />
                      </svg>
                      <span className="markup-ring-value monospace">{annotationCount}</span>
                    </div>
                    <span className="metric-score-lbl">REVIEW MARKUPS</span>
                  </div>
                  <div className="review-status-field">
                    <span className="metric-score-lbl">REVIEW GATE</span>
                    {/* 3-step animated progress track */}
                    <div className="review-gate-track">
                      {([
                        ["draft", "Draft"],
                        ["in-review", "Review"],
                        ["approved", "Approved"],
                      ] as const).map(([value, label], i) => {
                        const currentIdx = ["draft", "in-review", "approved"].indexOf(reviewStatus);
                        const thisIdx = i;
                        const isPast = thisIdx <= currentIdx;
                        return (
                          <button
                            key={value}
                            type="button"
                            className={`gate-step ${isPast ? "active" : ""} ${value === reviewStatus ? "current" : ""} ${value}`}
                            onClick={() => onReviewStatusChange(value as ReviewStatus)}
                            aria-pressed={reviewStatus === value}
                          >
                            <span className="gate-step-dot" />
                            <span className="gate-step-label">{label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                <div className="flicker-tool-section">
                  <span className="tool-lbl text-xs font-semibold">FLICKER BLINK COMPARATOR</span>
                  {isBlinking ? (
                    <div className="flicker-active-panel">
                      <div className="flicker-pulse-badge">
                        <span className="pulse-circle"></span>
                        <span className="monospace text-xs">{blinkIntervalHz} Hz SCANNING</span>
                      </div>
                      <div className="hz-tuning-deck">
                        {[1, 2, 4].map((hz) => (
                          <button key={hz} type="button" className={`hz-chip ${blinkIntervalHz === hz ? "active" : ""}`} onClick={() => setBlinkIntervalHz(hz)}>
                            {hz}Hz
                          </button>
                        ))}
                      </div>
                      <button type="button" className="action-btn stop-flicker-btn" onClick={onStopBlink}>
                        STOP FLICKER TEST
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="action-btn start-flicker-btn"
                      onClick={onStartBlink}
                      disabled={tabsCount < 2 || operationInFlight}
                      title="Rapidly cycles drawings to spot edits"
                    >
                      <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ marginRight: "6px" }}>
                        <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path>
                        <circle cx="12" cy="12" r="3"></circle>
                      </svg>
                      RUN FLICKER TEST
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Drawing CAD layers */}
            {layers.length > 0 && (
              <div className="sidebar-section border-top-divider fade-in-panel">
                <h2 className="section-title section-title-decorated">DRAWING LAYERS</h2>
                <div className="layers-explorer-deck">
                  {layers.map((layer, idx) => (
                    <div key={layer.id ?? idx} className="layer-item-row">
                      <LayerToggleSwitch
                        id={`layer-toggle-${layer.id ?? idx}`}
                        checked={layer.visible}
                        onChange={(checked) => onToggleLayer(layer, checked)}
                      />
                      <span
                        className="layer-color-tag"
                        style={{ backgroundColor: layer.color || "#3b82f6" }}
                      ></span>
                      <span className="layer-name-lbl text-ellipsis" title={layer.name}>
                        {layer.name || `Layer ${layer.index ?? idx}`}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Metadata Sheet */}
            {metadata && (
              <div className="sidebar-section border-top-divider fade-in-panel">
                <h2 className="section-title section-title-decorated text-success-glow">COMPARISON METADATA</h2>
                <div className="metadata-metrics-sheet monospace">
                  <div className="meta-metric-row">
                    <span className="meta-lbl">Mode:</span>
                    <span className="meta-val tag-cyan">{metadata.mode.toUpperCase()}</span>
                  </div>
                  <div className="meta-metric-row">
                    <span className="meta-lbl">Resolution:</span>
                    <span className="meta-val">{metadata.dpi} DPI</span>
                  </div>
                  <div className="meta-metric-row">
                    <span className="meta-lbl">Base Sheet:</span>
                    <span className="meta-val text-truncate-val" title={metadata.background}>
                      {metadata.background}
                    </span>
                  </div>
                  <div className="meta-metric-row">
                    <span className="meta-lbl">Overlay Diff:</span>
                    <span className="meta-val text-truncate-val" title={metadata.overlay}>
                      {metadata.overlay}
                    </span>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
};
