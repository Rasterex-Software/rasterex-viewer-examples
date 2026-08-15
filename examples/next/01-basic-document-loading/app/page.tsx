"use client";

import { useEffect, useRef, useState } from "react";
import { createViewer } from "@rasterex/viewer";
import styles from "./page.module.css";

const DEFAULT_PDF_1_PRESET = "https://res.cloudinary.com/dvgeew3bj/image/upload/v1779169700/Main_version_1.pdf_1_ifrgjq.pdf";
const DEFAULT_PDF_2_PRESET = "https://ontheline.trincoll.edu/images/bookdown/sample-local-pdf.pdf";

interface DocumentMetadata {
  name: string;
  format: string;
  pages: string;
}

export default function Page() {
  const containerRef = useRef<HTMLDivElement>(null);
  const viewerRef = useRef<any>(null);

  const [status, setStatus] = useState<"disconnected" | "mounting" | "handshaking" | "ready" | "error">("disconnected");
  const [logText, setLogText] = useState("Waiting for connection...");
  const [isLogError, setIsLogError] = useState(false);
  const [isSidebarVisible, setIsSidebarVisible] = useState(true);
  const [isHandshakeLoading, setIsHandshakeLoading] = useState(true);
  const [isDocLoading, setIsDocLoading] = useState(false);
  const [docLoadingText, setDocLoadingText] = useState("Loading document files...");
  const [inputUrl, setInputUrl] = useState("");
  const [metadata, setMetadata] = useState<DocumentMetadata | null>(null);

  const logMessage = (message: string, isError = false) => {
    const timestamp = new Date().toLocaleTimeString();
    setLogText(`[${timestamp}] ${message}`);
    setIsLogError(isError);
  };

  useEffect(() => {
    const updateWindowWidth = () => {
      document.documentElement.style.setProperty("--window-width", window.innerWidth.toString());
    };
    window.addEventListener("resize", updateWindowWidth);
    updateWindowWidth();

    let viewerInstance: any = null;

    const initialize = async () => {
      if (!containerRef.current) return;

      setStatus("mounting");
      logMessage("Mounting iframe in container...");

      try {
        viewerInstance = createViewer({
          container: containerRef.current,
          viewerUrl: "https://sandbox.rasterex.com",
          debug: true,
          iframeAttributes: {
            scrolling: "no",
          },
        });
        viewerRef.current = viewerInstance;

        viewerInstance.diagnostics.on("iframe.mount.resolved", (event: any) => {
          logMessage(`IFrame mounted: ${event.sdkInstanceId}`);
        });

        viewerInstance.diagnostics.on("handshake.complete", (event: any) => {
          logMessage(`Protocol Handshake established. Canvas version: ${event.canvasVersion}`);
        });

        viewerInstance.diagnostics.on("transport.error", (event: any) => {
          const errorMsg = event.error instanceof Error ? event.error.message : String(event.error);
          logMessage(`Transport error encountered: ${errorMsg}`, true);
        });

        await viewerInstance.mount();
        setStatus("handshaking");
        logMessage("Viewer mounted. Waiting for ready handshake...");

        await viewerInstance.ready();
        setStatus("ready");
        logMessage("Viewer ready to load documents.");
        setIsHandshakeLoading(false);

        viewerInstance.documents.on("opening", (event: any) => {
          const fileName = event.displayName || "document";
          logMessage(`Opening file: ${fileName}`);
          setDocLoadingText(`Loading ${fileName}...`);
          setIsDocLoading(true);
          setMetadata(null);
          setIsSidebarVisible(false);
        });

        viewerInstance.documents.on("fileInfo", (event: any) => {
          if (event.fileInfo) {
            setMetadata((prev) => ({
              name: event.fileInfo.name || "Unknown Document",
              format: event.fileInfo.url ? event.fileInfo.url.split(".").pop()?.toUpperCase() || "N/A" : "N/A",
              pages: prev?.pages || "1 / 1",
            }));
          }
        });

        viewerInstance.documents.on("pageList", (event: any) => {
          setMetadata((prev) => ({
            name: prev?.name || "Unknown Document",
            format: prev?.format || "N/A",
            pages: `${event.currentPage} / ${event.pageCount}`,
          }));
        });

        viewerInstance.documents.on("opened", (event: any) => {
          logMessage(`Document loaded successfully! Active file ID: ${event.activeId}`);
          setIsDocLoading(false);
        });

        viewerInstance.documents.on("failed", (event: any) => {
          logMessage(`Document load failed: ${event.error?.message || "Unknown error"}`, true);
          setMetadata(null);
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

  const handleOpenUrl = async () => {
    const url = inputUrl.trim();
    if (!url) {
      logMessage("Please enter a valid document URL first.", true);
      return;
    }
    if (!viewerRef.current || status !== "ready") {
      logMessage("Viewer is not ready to open files.", true);
      return;
    }
    const fileName = url.split("/").pop() || "document.pdf";
    try {
      await viewerRef.current.documents.open({
        url,
        displayName: fileName,
        cacheId: `cache_${fileName}`,
      });
    } catch (err: any) {
      logMessage(`Open Error: ${err.message}`, true);
    }
  };

  const handlePresetClick = async (url: string, name: string, cacheId: string) => {
    setInputUrl(url);
    if (!viewerRef.current || status !== "ready") {
      logMessage("Viewer is not ready to open files.", true);
      return;
    }

    const fileName = url.split("/").pop() || `${name}.pdf`;

    try {
      await viewerRef.current.documents.open({
        url,
        displayName: fileName,
        cacheId,
      });
    } catch (err: any) {
      logMessage(`Preset Error: ${err.message}`, true);
    }
  };

  return (
    <div className={`${styles.appShell} ${isSidebarVisible ? styles.sidebarVisible : ""}`}>
      <header className={styles.appHeader}>
        <div className={styles.brandSection}>
          <button
            type="button"
            className={styles.toggleBtn}
            onClick={() => setIsSidebarVisible(!isSidebarVisible)}
            aria-label="Toggle Side Panel"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16" /></svg>
          </button>
          <div className={styles.logoBadge}>RX</div>
          <div className={styles.brandInfo}>
            <h1>Rasterex Next</h1>
            <p>Basic Document Loading</p>
          </div>
        </div>

        <div className={styles.headerCenter}>
          <div className={styles.ribbonInputGroup}>
            <div className={styles.urlInputContainer}>
              <span className={styles.inputPrefixIcon} aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M10 13a5 5 0 0 0 7.1.1l2-2a5 5 0 0 0-7.1-7.1l-1.1 1.1M14 11a5 5 0 0 0-7.1-.1l-2 2a5 5 0 0 0 7.1 7.1l1.1-1.1" /></svg></span>
              <input
                className={styles.ribbonTextInput}
                type="text"
                value={inputUrl}
                onChange={(event) => setInputUrl(event.target.value)}
                placeholder="Paste a document URL to load"
              />
            </div>
            <button className={styles.ribbonActionBtn} type="button" onClick={handleOpenUrl}>
              Open
            </button>
          </div>
        </div>

        <div className={styles.headerRight}>
          <div className={styles.sdkBadge}>Next.js</div>
        </div>
      </header>

      <main className={styles.mainContent}>
        <aside className={`${styles.sidebar} ${isSidebarVisible ? styles.sidebarOpen : ""}`}>
          <div className={styles.sidebarSection}>
            <h2>Document Presets</h2>
            <button type="button" className={styles.presetBtn} onClick={() => handlePresetClick(DEFAULT_PDF_1_PRESET, "Sample PDF 1", "preset_1")}>Open Preset 1</button>
            <button type="button" className={styles.presetBtn} onClick={() => handlePresetClick(DEFAULT_PDF_2_PRESET, "Sample PDF 2", "preset_2")}>Open Preset 2</button>
          </div>

          <div className={styles.sidebarSection}>
            <h2>Viewer Status</h2>
            <div className={styles.statusItem}><strong>Connection:</strong> {status}</div>
            <div className={styles.statusItem}><strong>Log:</strong> <span className={isLogError ? styles.errorText : styles.logText}>{logText}</span></div>
            <div className={styles.statusItem}><strong>Metadata:</strong></div>
            <div>{metadata ? `${metadata.name} • ${metadata.format} • ${metadata.pages}` : "No document metadata yet."}</div>
          </div>
        </aside>

        <section className={styles.viewerSection}>
          <div className={styles.viewerContainer} ref={containerRef} />
          {isHandshakeLoading && <div className={styles.loadingOverlay}>Initializing viewer...</div>}
          {isDocLoading && <div className={styles.loadingOverlay}>{docLoadingText}</div>}
        </section>
      </main>

      <footer className={styles.footerBar}>
        <span>Rasterex Viewer · Next.js Example</span>
        <span>{new Date().toLocaleTimeString()}</span>
      </footer>
    </div>
  );
}
