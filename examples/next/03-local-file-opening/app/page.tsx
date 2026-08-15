"use client";

import { ChangeEvent, DragEvent, useEffect, useRef, useState } from "react";
import { createViewer, type RasterexViewer } from "@rasterex/viewer";
import styles from "./page.module.css";

type ConnectionState =
  | "disconnected"
  | "mounting"
  | "handshaking"
  | "ready"
  | "error";

function Icon({
  name,
}: {
  name: "menu" | "upload" | "file" | "check" | "warning";
}) {
  const paths = {
    menu: <path d="M4 6h16M4 12h16M4 18h16" />,
    upload: (
      <>
        <path d="M12 16V4M7 9l5-5 5 5M5 15v4h14v-4" />
      </>
    ),
    file: (
      <>
        <path d="M6 3h8l4 4v14H6V3Z" />
        <path d="M14 3v5h5" />
      </>
    ),
    check: <path d="m5 12 4 4L19 6" />,
    warning: (
      <>
        <path d="M12 3 2.8 20h18.4L12 3Z" />
        <path d="M12 9v4M12 17h.01" />
      </>
    ),
  };
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      {paths[name]}
    </svg>
  );
}

function formatBytes(size: number) {
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

export default function Page() {
  const containerRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const viewerRef = useRef<RasterexViewer | null>(null);
  const localFileLifecycleObservedRef = useRef(false);
  const pendingFileRef = useRef<File | null>(null);
  const [connection, setConnection] = useState<ConnectionState>("disconnected");
  const [message, setMessage] = useState("Waiting for viewer connection…");
  const [file, setFile] = useState<File | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(true);
  const [handshakeLoading, setHandshakeLoading] = useState(true);
  const [documentLoading, setDocumentLoading] = useState(false);
  const [documentLoadingText, setDocumentLoadingText] = useState(
    "Uploading local file…",
  );
  const [isDragging, setIsDragging] = useState(false);
  const [isQueued, setIsQueued] = useState(false);

  const log = (text: string) =>
    setMessage(`${new Date().toLocaleTimeString()}  ${text}`);

  useEffect(() => {
    if (!containerRef.current) return;
    const viewer = createViewer({
      container: containerRef.current,
      viewerUrl: "https://sandbox.rasterex.com",
      iframeAttributes: { scrolling: "no" },
    });
    viewerRef.current = viewer;
    let destroyed = false;
    const initialize = async () => {
      try {
        setConnection("mounting");
        log("Mounting viewer iframe…");
        viewer.diagnostics.on("iframe.mount.resolved", () => {
          setConnection("handshaking");
          setHandshakeLoading(false);
          log("Canvas surface mounted; completing control handshake…");
        });
        viewer.diagnostics.on("transport.error", ({ error }) =>
          log(`Transport error: ${String(error)}`),
        );
        viewer.diagnostics.on("canvas.command.sent", ({ type }) => {
          if (type === "viewFile") log("viewFile command sent to Canvas.");
        });
        viewer.documents.on("opening", ({ displayName }) => {
          localFileLifecycleObservedRef.current = false;
          setDocumentLoadingText(`Opening ${displayName ?? "local file"}…`);
          setDocumentLoading(true);
          log(`Opening local file: ${displayName ?? "file"}…`);
          if (window.innerWidth < 900) setDrawerOpen(false);
        });
        viewer.documents.on("fileReady", ({ fileName }) => {
          setDocumentLoading(false);
          log(`Local file ready: ${fileName ?? "file"}.`);
        });
        viewer.documents.on("opened", () => setDocumentLoading(false));
        // Some Canvas versions complete `viewFile` via this metadata sequence
        // rather than emitting `fileReady`; treat the first signal as loaded UI.
        const handleLocalFileLifecycle = (source: string) => {
          localFileLifecycleObservedRef.current = true;
          setDocumentLoading(false);
          log(`Local file opened (${source} received).`);
        };
        viewer.documents.on("fileInfo", () =>
          handleLocalFileLifecycle("file info"),
        );
        viewer.documents.on("fileTabs", () =>
          handleLocalFileLifecycle("file tabs"),
        );
        viewer.documents.on("pageList", () =>
          handleLocalFileLifecycle("page list"),
        );
        viewer.documents.on("fileLoadFailed", ({ reason }) => {
          setDocumentLoading(false);
          log(`Canvas could not open the local file: ${reason}.`);
        });
        viewer.documents.on("failed", ({ error }) => {
          setDocumentLoading(false);
          log(`Open failed: ${error.message}`);
        });
        await viewer.mount();
        await viewer.ready();
        if (destroyed) return;
        setConnection("ready");
        setHandshakeLoading(false);
        log("Viewer ready for a local file.");
      } catch (error) {
        if (!destroyed) {
          setConnection("error");
          setHandshakeLoading(false);
          log(`Initialization failed: ${String(error)}`);
        }
      }
    };
    void initialize();
    return () => {
      destroyed = true;
      viewer.destroy();
      viewerRef.current = null;
    };
  }, []);

  const selectFile = (candidate: File | undefined) => {
    if (!candidate) return;
    setFile(candidate);
    log(`Selected ${candidate.name}. Ready to open when the viewer is ready.`);
  };
  const onInputChange = (event: ChangeEvent<HTMLInputElement>) =>
    selectFile(event.target.files?.[0]);
  const onDrop = (event: DragEvent<HTMLButtonElement>) => {
    event.preventDefault();
    setIsDragging(false);
    selectFile(event.dataTransfer.files[0]);
  };
  const dispatchLocalFile = async (selectedFile: File) => {
    const viewer = viewerRef.current;
    if (!viewer) return;
    try {
      setIsQueued(false);
      setDocumentLoadingText(`Uploading ${selectedFile.name}…`);
      setDocumentLoading(true);
      log(`Calling documents.openFile() for ${selectedFile.name}…`);
      // Emit the raw File as the `viewFile` payload, matching the low-level
      // postMessage form used by the working direct integration.
      await viewer.documents.openFile(selectedFile);
    } catch (error) {
      if (localFileLifecycleObservedRef.current) {
        log(
          "Canvas opened the local file; no fileReady confirmation was emitted.",
        );
      } else {
        setDocumentLoading(false);
        log(`Open request failed: ${String(error)}`);
      }
    }
  };
  const openLocalFile = () => {
    if (!file) {
      log("Choose a local file first.");
      return;
    }
    if (connection !== "ready") {
      pendingFileRef.current = file;
      setIsQueued(true);
      log(
        "File queued. documents.openFile() will run as soon as the viewer is ready.",
      );
      return;
    }
    void dispatchLocalFile(file);
  };
  useEffect(() => {
    if (connection !== "ready" || !pendingFileRef.current) return;
    const queuedFile = pendingFileRef.current;
    pendingFileRef.current = null;
    void dispatchLocalFile(queuedFile);
  }, [connection]);

  return (
    <div className={styles.shell}>
      <header className={styles.header}>
        <button
          className={styles.iconButton}
          onClick={() => setDrawerOpen((open) => !open)}
          aria-label="Toggle file controls"
        >
          <Icon name="menu" />
        </button>
        <div className={styles.brand}>
          <strong>RASTEREX</strong>
          <span>Next.js · Local File Opening</span>
        </div>
        <span className={`${styles.status} ${styles[connection]}`}>
          <Icon
            name={
              connection === "error"
                ? "warning"
                : connection === "ready"
                  ? "check"
                  : "file"
            }
          />
          {connection}
        </span>
      </header>
      <main className={styles.workspace}>
        {drawerOpen && (
          <button
            className={styles.backdrop}
            onClick={() => setDrawerOpen(false)}
            aria-label="Close file controls"
          />
        )}
        <aside
          className={`${styles.sidebar} ${drawerOpen ? styles.sidebarOpen : ""}`}
        >
          <section>
            <h1>Open a local file</h1>
            <p>
              Choose a file on this device. It is sent to Canvas through the
              viewer connection and does not require a public URL.
            </p>
            <button
              className={`${styles.dropZone} ${isDragging ? styles.dragging : ""}`}
              onClick={() => fileInputRef.current?.click()}
              onDrop={onDrop}
              onDragOver={(event) => {
                event.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
            >
              <Icon name="upload" />
              <strong>Choose or drop a file</strong>
              <span>PDF, CAD, and other Canvas-supported formats</span>
            </button>
            <input
              ref={fileInputRef}
              className={styles.fileInput}
              type="file"
              onChange={onInputChange}
            />
            {file && (
              <div className={styles.fileCard}>
                <Icon name="file" />
                <div>
                  <strong>{file.name}</strong>
                  <span>
                    {formatBytes(file.size)} · {file.type || "Unknown type"}
                  </span>
                </div>
              </div>
            )}
            <button
              className={styles.openButton}
              disabled={!file}
              onClick={openLocalFile}
            >
              <Icon name="upload" />
              {connection === "ready" ? "Open in viewer" : "Queue for viewer"}
            </button>
            {isQueued && (
              <p className={styles.queued}>
                File queued; waiting for the Rasterex handshake.
              </p>
            )}
          </section>
          <section>
            <h2>Protocol notes</h2>
            <ul>
              <li>The viewer is fully mounted and ready before opening.</li>
              <li>
                The SDK sends the native <code>File</code> directly, without a
                wrapper or extra payload properties.
              </li>
              <li>
                Loading stops on <code>fileReady</code>,{" "}
                <code>fileLoadFailed</code>, <code>failed</code>, or local-file
                metadata events.
              </li>
            </ul>
          </section>
        </aside>
        <section className={styles.viewport}>
          <div className={styles.viewer} ref={containerRef} />
          {(handshakeLoading || documentLoading) && (
            <div className={styles.loading}>
              {handshakeLoading
                ? "Connecting to Rasterex Canvas…"
                : documentLoadingText}
            </div>
          )}
        </section>
      </main>
      <footer className={styles.footer}>
        <span>Rasterex Viewer SDK</span>
        <code>{message}</code>
      </footer>
    </div>
  );
}
