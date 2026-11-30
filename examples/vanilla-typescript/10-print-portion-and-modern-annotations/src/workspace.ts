import { createViewer, type MeasurementAppearanceMode } from "@rasterex/viewer";

export interface WorkspaceState {
  phase: "loading" | "ready" | "failed";
  mode: MeasurementAppearanceMode;
  countActive: boolean;
  pending: boolean;
  appearanceAvailable: boolean;
  countAvailable: boolean;
  printAvailable: boolean;
  message: string;
}

export const initialState: WorkspaceState = {
  phase: "loading",
  mode: "legacy",
  countActive: false,
  pending: false,
  appearanceAvailable: false,
  countAvailable: false,
  printAvailable: false,
  message: "Connecting to Canvas…",
};

export function createWorkspace(container: HTMLElement, onChange: (state: WorkspaceState) => void) {
  const viewerUrl = new URLSearchParams(window.location.search).get("canvas")?.trim();
  const viewer = createViewer({ container, viewerUrl: viewerUrl || undefined });
  let state = { ...initialState };
  let disposed = false;
  let stopCountFinished: (() => void) | undefined;

  function update(change: Partial<WorkspaceState>) {
    if (disposed) return;
    state = { ...state, ...change };
    onChange(state);
  }

  function errorMessage(error: unknown) {
    return error instanceof Error ? error.message : "Canvas could not complete the request.";
  }

  async function start() {
    update(initialState);
    try {
      await viewer.mount();
      await viewer.ready();
      if (disposed) return;

      update({ message: "Opening the workshop plan…" });
      await viewer.documents.open({
        url: "https://demo.rasterex.com/annotation-appearance/sample.pdf",
        displayName: "Workshop floor plan.pdf",
        cacheId: "rxview360-annotation-workshop-plan-v2",
        mime: "application/pdf",
      });
      if (disposed) return;

      const capabilities = viewer.getInfo().capabilities ?? [];
      const countAvailable = capabilities.includes("countWorkflow");
      if (countAvailable) {
        stopCountFinished = viewer.annotations.count.onFinished(() => {
          update({ countActive: false, message: "Count group finished." });
        });
      }
      const appearanceAvailable = capabilities.includes("measurementAppearance");
      const printAvailable = capabilities.includes("printPortion");
      const missing = [
        ...(!appearanceAvailable ? ["Modern appearance"] : []),
        ...(!countAvailable ? ["Count"] : []),
        ...(!printAvailable ? ["Print Portion"] : []),
      ];
      update({
        phase: "ready",
        appearanceAvailable,
        countAvailable,
        printAvailable,
        message: missing.length ? `Unavailable on this Canvas: ${missing.join(", ")}.` : "Workshop plan ready.",
      });
    } catch (error) {
      update({ phase: "failed", message: errorMessage(error) });
    }
  }

  async function run(command: () => Promise<void>) {
    if (disposed || state.phase !== "ready" || state.pending) return;
    update({ pending: true, message: "Waiting for Canvas…" });
    try {
      await command();
    } catch (error) {
      update({ message: errorMessage(error) });
    } finally {
      update({ pending: false });
    }
  }

  function setMode(mode: MeasurementAppearanceMode) {
    if (!state.appearanceAvailable || state.countActive || mode === state.mode) return;
    return run(async () => {
      const result = await viewer.styles.setMeasurementAppearance({ mode });
      update({
        mode: result.mode,
        message: result.mode === "modern" ? "Modern annotations enabled." : "Legacy annotations enabled.",
      });
    });
  }

  function toggleCount() {
    if (!state.countAvailable) return;
    return run(async () => {
      const count = viewer.annotations.count;
      if (state.countActive) {
        await count.finish();
        update({ countActive: false, message: "Count group finished. Switch modes to compare it." });
        return;
      }

      await count.configure({
        name: "Workstations",
        content: "nameValue",
        visibility: "always",
        numbered: true,
      });
      await viewer.tools.set({ group: "measurement", action: "COUNT", enabled: true });
      update({ countActive: true, message: "Click the drawing to place markers, then choose Finish Count." });
    });
  }

  function printPortion() {
    if (!state.printAvailable || state.countActive) return;
    return run(async () => {
      await viewer.tools.startPrintPortion();
      update({ message: "Drag an area in Canvas, then choose a print size or cancel." });
    });
  }

  function destroy() {
    disposed = true;
    stopCountFinished?.();
    viewer.destroy();
  }

  return { start, setMode, toggleCount, printPortion, destroy };
}
