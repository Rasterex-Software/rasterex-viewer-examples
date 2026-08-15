"use client";

import { useEffect, useRef, useState } from "react";
import { createViewer, type RasterexViewer, type ToolAction } from "@rasterex/viewer";
import styles from "./page.module.css";

const SAMPLE_PDF = "https://ontheline.trincoll.edu/images/bookdown/sample-local-pdf.pdf";
const COLORS = ["#ef4444", "#3b82f6", "#22c55e", "#eab308", "#f8fafc"];
type Tool = "select" | "rectangle" | "arrow" | "text" | "erase";
type Status = "disconnected" | "mounting" | "handshaking" | "ready" | "error";

const toolActions: Record<Exclude<Tool, "select" | "erase">, ToolAction> = {
  rectangle: "SHAPE_RECTANGLE", arrow: "ARROW_SINGLE_END", text: "TEXT",
};

function Icon({ name }: { name: "menu" | "link" | "pointer" | "rectangle" | "arrow" | "text" | "erase" | "save" | "trash" }) {
  const paths = {
    menu: <><path d="M4 6h16M4 12h16M4 18h16" /></>,
    link: <><path d="M10 13a5 5 0 0 0 7.1.1l2-2a5 5 0 0 0-7.1-7.1l-1.1 1.1M14 11a5 5 0 0 0-7.1-.1l-2 2a5 5 0 0 0 7.1 7.1l1.1-1.1" /></>,
    pointer: <path d="m5 3 14 8-7 2-2 7L5 3Z" />,
    rectangle: <rect x="4" y="5" width="16" height="14" rx="2" />,
    arrow: <><path d="M5 19 19 5M10 5h9v9" /></>,
    text: <><path d="M5 5h14M12 5v14M8 19h8" /></>,
    erase: <path d="m7 18 8-12 5 5-8 8H7v-1Z" />,
    save: <><path d="M5 4h12l3 3v13H4V4h1Z" /><path d="M8 4v6h8V4M8 20v-6h8v6" /></>,
    trash: <><path d="M4 7h16M10 11v5M14 11v5M6 7l1 13h10l1-13M9 7V4h6v3" /></>,
  };
  return <svg viewBox="0 0 24 24" aria-hidden="true">{paths[name]}</svg>;
}

export default function Page() {
  const containerRef = useRef<HTMLDivElement>(null);
  const viewerRef = useRef<RasterexViewer | null>(null);
  const autosaveRef = useRef(false);
  const [status, setStatus] = useState<Status>("disconnected");
  const [log, setLog] = useState("Waiting for connection…");
  const [drawerOpen, setDrawerOpen] = useState(true);
  const [handshakeLoading, setHandshakeLoading] = useState(true);
  const [documentLoading, setDocumentLoading] = useState(false);
  const [url, setUrl] = useState(SAMPLE_PDF);
  const [tool, setTool] = useState<Tool>("select");
  const [color, setColor] = useState(COLORS[0]);
  const [lineWidth, setLineWidth] = useState(3);
  const [opacity, setOpacity] = useState(100);
  const [autosave, setAutosave] = useState(false);
  const [selectedGuid, setSelectedGuid] = useState<string | null>(null);

  const writeLog = (message: string) => setLog(`${new Date().toLocaleTimeString()}  ${message}`);

  useEffect(() => { autosaveRef.current = autosave; }, [autosave]);

  useEffect(() => {
    if (!containerRef.current) return;
    const viewer = createViewer({ container: containerRef.current, viewerUrl: "https://sandbox.rasterex.com", iframeAttributes: { scrolling: "no" } });
    viewerRef.current = viewer;
    let destroyed = false;

    const initialize = async () => {
      try {
        setStatus("mounting"); writeLog("Mounting viewer iframe…");
        viewer.diagnostics.on("iframe.mount.resolved", () => { setStatus("handshaking"); writeLog("Iframe mounted; completing handshake…"); });
        viewer.diagnostics.on("transport.error", ({ error }) => writeLog(`Transport error: ${String(error)}`));
        viewer.documents.on("opening", ({ displayName }) => {
          setDocumentLoading(true); writeLog(`Opening ${displayName ?? "document"}…`);
          if (window.innerWidth < 900) setDrawerOpen(false);
        });
        viewer.documents.on("opened", ({ activeId }) => { setDocumentLoading(false); writeLog(`Document ready${activeId ? `: ${activeId}` : ""}.`); });
        viewer.documents.on("failed", ({ error }) => { setDocumentLoading(false); writeLog(`Document load failed: ${error.message}`); });
        viewer.annotations.on("created", async ({ guid }) => {
          writeLog(`Markup created: ${guid.slice(0, 8)}…`);
          if (autosaveRef.current) {
            try { await viewer.annotations.save(); writeLog("Markups auto-saved."); }
            catch (error) { writeLog(`Autosave failed: ${String(error)}`); }
          }
        });
        viewer.annotations.on("selected", async ({ guid }) => {
          setSelectedGuid(guid); writeLog(`Markup selected: ${guid.slice(0, 8)}…`);
          try {
            const result = await viewer.styles.getAnnotationProperties({ guid });
            if (!result.success || !result.props) return;
            if (result.props.strokeColor) setColor(result.props.strokeColor);
            if (result.props.lineWidth !== undefined) setLineWidth(result.props.lineWidth);
            if (result.props.transparency !== undefined) setOpacity(100 - result.props.transparency);
          } catch (error) { writeLog(`Could not read markup properties: ${String(error)}`); }
        });
        viewer.annotations.on("deleted", ({ guid }) => setSelectedGuid((selected) => selected === guid ? null : selected));
        await viewer.mount();
        await viewer.ready();
        if (destroyed) return;
        viewer.styles.setGlobalAppearance({ strokeColor: color, lineWidth, transparency: 100 - opacity });
        setStatus("ready"); setHandshakeLoading(false); writeLog("Viewer ready.");
      } catch (error) {
        if (!destroyed) { setStatus("error"); setHandshakeLoading(false); writeLog(`Initialization failed: ${String(error)}`); }
      }
    };
    void initialize();
    return () => { destroyed = true; viewer.destroy(); viewerRef.current = null; };
  // Viewer is intentionally created once; control effects below use viewerRef.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const viewer = viewerRef.current;
    if (!viewer || status !== "ready") return;
    const style = { strokeColor: color, strokeWidth: lineWidth, strokeOpacity: opacity / 100 };
    if (tool === "select") { void viewer.tools.clear(); return; }
    if (tool === "erase") { void viewer.tools.set({ action: "ERASE", group: "annotation" }); return; }
    void viewer.tools.set({ action: toolActions[tool], group: "annotation", style });
  }, [tool, color, lineWidth, opacity, status]);

  const updateStyle = (next: Partial<{ color: string; lineWidth: number; opacity: number }>) => {
    const viewer = viewerRef.current;
    const nextColor = next.color ?? color, nextWidth = next.lineWidth ?? lineWidth, nextOpacity = next.opacity ?? opacity;
    if (!viewer || status !== "ready") return;
    if (selectedGuid) viewer.styles.setAnnotationProperties({ guid: selectedGuid, props: { strokeColor: nextColor, lineWidth: nextWidth, transparency: 100 - nextOpacity } });
    else viewer.styles.setGlobalAppearance({ strokeColor: nextColor, lineWidth: nextWidth, transparency: 100 - nextOpacity });
  };

  const openDocument = async () => {
    const viewer = viewerRef.current;
    if (!viewer || status !== "ready" || !url.trim()) return writeLog("Enter a URL after the viewer is ready.");
    try { await viewer.documents.open({ url: url.trim(), displayName: url.split("/").pop() ?? "document.pdf" }); }
    catch (error) { writeLog(`Open failed: ${String(error)}`); }
  };
  const save = async () => { try { await viewerRef.current?.annotations.save(); writeLog("Markups saved."); } catch (error) { writeLog(`Save failed: ${String(error)}`); } };
  const deleteSelected = () => { if (selectedGuid) viewerRef.current?.annotations.delete({ guid: selectedGuid }); };
  const tools: Array<[Tool, string, Parameters<typeof Icon>[0]["name"]]> = [["select", "Select", "pointer"], ["rectangle", "Rectangle", "rectangle"], ["arrow", "Arrow", "arrow"], ["text", "Text", "text"], ["erase", "Erase", "erase"]];

  return <div className={styles.shell}>
    <header className={styles.header}>
      <button className={styles.iconButton} onClick={() => setDrawerOpen((open) => !open)} aria-label="Toggle controls"><Icon name="menu" /></button>
      <div className={styles.brand}><strong>RASTEREX</strong><span>Next.js · Annotations & Styling</span></div>
      <div className={styles.urlBar}><Icon name="link" /><input value={url} onChange={(event) => setUrl(event.target.value)} aria-label="Document URL" /><button onClick={openDocument}>Open</button></div>
      <span className={styles.badge}>{status}</span>
    </header>
    <nav className={styles.ribbon} aria-label="Annotation tools">{tools.map(([id, label, icon]) => <button key={id} className={tool === id ? styles.activeTool : ""} onClick={() => setTool(id)}><Icon name={icon} />{label}</button>)}<span className={styles.spacer} /><button onClick={save}><Icon name="save" />Save</button></nav>
    <main className={styles.workspace}>
      {drawerOpen && <button className={styles.backdrop} onClick={() => setDrawerOpen(false)} aria-label="Close controls" />}
      <aside className={`${styles.sidebar} ${drawerOpen ? styles.sidebarOpen : ""}`}>
        <section><h2>Appearance</h2><label>Stroke color</label><div className={styles.colors}>{COLORS.map((value) => <button key={value} onClick={() => { setColor(value); updateStyle({ color: value }); }} className={color === value ? styles.selectedColor : ""} style={{ backgroundColor: value }} aria-label={`Use ${value}`} />)}</div>
          <label>Line width <output>{lineWidth}px</output><input type="range" min="1" max="12" value={lineWidth} onChange={(event) => { const value = Number(event.target.value); setLineWidth(value); updateStyle({ lineWidth: value }); }} /></label>
          <label>Opacity <output>{opacity}%</output><input type="range" min="10" max="100" value={opacity} onChange={(event) => { const value = Number(event.target.value); setOpacity(value); updateStyle({ opacity: value }); }} /></label></section>
        <section><h2>Persistence</h2><label className={styles.checkbox}><input type="checkbox" checked={autosave} onChange={(event) => setAutosave(event.target.checked)} />Auto-save created markups</label></section>
        <section><h2>Selection</h2><p>{selectedGuid ? <code>{selectedGuid}</code> : "Select a markup to edit its appearance."}</p><button className={styles.danger} disabled={!selectedGuid} onClick={deleteSelected}><Icon name="trash" />Delete selected</button></section>
      </aside>
      <section className={styles.viewport}><div className={styles.viewer} ref={containerRef} />{(handshakeLoading || documentLoading) && <div className={styles.loading}>{handshakeLoading ? "Connecting to viewer…" : "Opening document…"}</div>}</section>
    </main>
    <footer className={styles.footer}><span>Rasterex Viewer SDK</span><code>{log}</code></footer>
  </div>;
}
