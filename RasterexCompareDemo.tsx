import { useEffect, useRef, useState } from "react";
import {
  createViewer,
  type ComparisonErrorPayload,
  type CompareProgressStartEvent,
} from "@rasterex/viewer";

const DEFAULT_VIEWER_URL = "https://sandbox.rasterex.com";
const DEFAULT_BACKGROUND_URL = "https://res.cloudinary.com/dvgeew3bj/image/upload/v1779169696/Version_3_changes_-2bc5b8-5785a235.pdf_1_v2uimm.pdf";
const DEFAULT_OVERLAY_URL = "https://res.cloudinary.com/dvgeew3bj/image/upload/v1779169700/Main_version_1.pdf_1_ifrgjq.pdf";
const DEFAULT_OUTPUT_NAME = "compare-result.pdf";

function RasterexCompareDemo() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const viewerRef = useRef<ReturnType<typeof createViewer> | null>(null);
  const [viewerReady, setViewerReady] = useState(false);
  const [statusMessage, setStatusMessage] = useState("Initializing viewer...");
  const [backgroundUrl, setBackgroundUrl] = useState(DEFAULT_BACKGROUND_URL);
  const [overlayUrl, setOverlayUrl] = useState(DEFAULT_OVERLAY_URL);
  const [outputName, setOutputName] = useState(DEFAULT_OUTPUT_NAME);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) {
      setStatusMessage("Viewer container not found.");
      setErrorMessage("Viewer container not available.");
      return;
    }

    // Initialize the rasterex viewer and mount it into the viewer container.
    const viewer = createViewer({ container, viewerUrl: DEFAULT_VIEWER_URL });
    viewerRef.current = viewer;
    setStatusMessage("Mounting viewer...");
    setErrorMessage(null);

    const unsubscribes: Array<() => void> = [];

    // Listen for compare lifecycle events and update the UI state.
    unsubscribes.push(
      viewer.compare.on("progressStart", (event: CompareProgressStartEvent) => {
        const message = event.message || "Compare in progress...";
        setStatusMessage(message);
        setIsBusy(true);
        setErrorMessage(null);
      }),
    );
    unsubscribes.push(
      viewer.compare.on("progressEnd", () => {
        const message = "Compare finished.";
        setStatusMessage(message);
        setIsBusy(false);
      }),
    );
    unsubscribes.push(
      viewer.compare.on("comparisonComplete", () => {
        setStatusMessage("Comparison complete.");
        setIsBusy(false);
      }),
    );
    unsubscribes.push(
      viewer.compare.on("comparisonError", (error: ComparisonErrorPayload) => {
        const message = error.message || "Compare failed.";
        setErrorMessage(message);
        setStatusMessage("Compare failed.");
        setIsBusy(false);
      }),
    );

    let isActive = true;

    // Mount the viewer and wait for the SDK to become ready.
    viewer
      .mount()
      .then(() => viewer.ready())
      .then(() => {
        if (!isActive) return;
        setViewerReady(true);
        setStatusMessage("Viewer ready. Enter compare source URLs.");
      })
      .catch((error) => {
        if (!isActive) return;
        const message = error instanceof Error ? error.message : String(error);
        setErrorMessage(message);
        setStatusMessage("Failed to initialize viewer.");
        setIsBusy(false);
      });

    return () => {
      isActive = false;
      unsubscribes.forEach((unsubscribe) => unsubscribe());
      viewer.destroy();
      viewerRef.current = null;
    };
  }, []);

  const runCompare = () => {
    const viewer = viewerRef.current;
    if (!viewer || !viewerReady) {
      setErrorMessage("Viewer is not ready yet.");
      return;
    }

    // Verify both document sources are set before comparing.

    if (!backgroundUrl || !overlayUrl) {
      setErrorMessage("Both background and overlay URLs are required.");
      return;
    }

    if (backgroundUrl === overlayUrl) {
      setErrorMessage("Background and overlay sources must be different.");
      return;
    }

    setErrorMessage(null);
    setStatusMessage("Starting compare...");
    setIsBusy(true);
    viewer.compare.compare({
      backgroundUrl,
      overlayUrl,
      outputName,
      backgroundColor: "#E86767",
      overlayColor: "#0E3BD8",
      equalColor: "rgb(128, 128, 128)",
    });
  };

  const runAlign = () => {
    const viewer = viewerRef.current;
    if (!viewer || !viewerReady) {
      setErrorMessage("Viewer is not ready yet.");
      return;
    }

    // Verify both document sources are set before starting interactive align.
    if (!backgroundUrl || !overlayUrl) {
      setErrorMessage("Both background and overlay URLs are required.");
      return;
    }

    if (backgroundUrl === overlayUrl) {
      setErrorMessage("Background and overlay sources must be different.");
      return;
    }

    setErrorMessage(null);
    setStatusMessage("Starting interactive align...");
    setIsBusy(true);
    viewer.compare.align({
      backgroundUrl,
      overlayUrl,
      outputName,
      dpi: 200,
    });
  };

  const isDisabled = isBusy || !viewerReady;

  return (
    <div className="viewer-shell">
      <aside className="viewer-sidebar panel panel-controls">
        <div className="viewer-sidebar-header">
          <h2>Compare documents</h2>
          <p className="viewer-sidebar-note">
            Paste two source URLs and run compare or align.
          </p>
        </div>

        <label htmlFor="background-url">Background URL</label>
        <input
          id="background-url"
          type="url"
          value={backgroundUrl}
          onChange={(event) => setBackgroundUrl(event.target.value)}
        />

        <label htmlFor="overlay-url">Overlay URL</label>
        <input
          id="overlay-url"
          type="url"
          value={overlayUrl}
          onChange={(event) => setOverlayUrl(event.target.value)}
        />

        <label htmlFor="output-name">Output name</label>
        <input
          id="output-name"
          type="text"
          value={outputName}
          onChange={(event) => setOutputName(event.target.value)}
        />

        <div className="viewer-actions">
          <button type="button" onClick={runCompare} disabled={isDisabled}>
            Compare
          </button>
          <button type="button" onClick={runAlign} disabled={isDisabled}>
            Align
          </button>
        </div>

        <p className="viewer-subtitle">Status: {statusMessage}</p>
        {errorMessage ? <p className="error-message">{errorMessage}</p> : null}
      </aside>

      <main className="viewer-main">
        <div ref={containerRef} className="viewer-container" data-testid="viewer-container">
          {isBusy ? (
            <div className="compare-loading-overlay">
              <div className="viewer-loading-spinner" aria-hidden="true" />
              <span>Running comparison…</span>
            </div>
          ) : null}
        </div>
      </main>
    </div>
  );
}

export default RasterexCompareDemo;
