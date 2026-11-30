"use client";

import { useEffect, useRef, useState } from "react";
import { createWorkspace, initialState } from "./workspace";

export default function WorkspacePage() {
  const container = useRef<HTMLDivElement>(null);
  const controls = useRef<ReturnType<typeof createWorkspace> | null>(null);
  const [state, setState] = useState(initialState);

  useEffect(() => {
    if (!container.current) return;
    const workspace = createWorkspace(container.current, setState);
    controls.current = workspace;
    void workspace.start();
    return () => {
      controls.current = null;
      workspace.destroy();
    };
  }, []);

  const unavailable = state.phase !== "ready" || state.pending;

  return (
    <main className="workspace">
      <header>
        <h1>Print Portion &amp; Modern Annotations</h1>
        <span>Workshop floor plan</span>
      </header>
      <nav className="tools" aria-label="Viewer tools">
        <div className="tool-group" role="group" aria-label="Annotation appearance">
          <span className="group-label">Appearance</span>
          <button type="button" aria-pressed={state.mode === "legacy"}
            disabled={unavailable || state.countActive || !state.appearanceAvailable}
            onClick={() => void controls.current?.setMode("legacy")}>Legacy</button>
          <button type="button" aria-pressed={state.mode === "modern"}
            disabled={unavailable || state.countActive || !state.appearanceAvailable}
            onClick={() => void controls.current?.setMode("modern")}>Modern</button>
        </div>
        <div className="tool-group" role="group" aria-label="Count">
          <button type="button" disabled={unavailable || !state.countAvailable}
            onClick={() => void controls.current?.toggleCount()}>
            {state.countActive ? "Finish Count" : "Start Count"}
          </button>
        </div>
        <div className="tool-group" role="group" aria-label="Print">
          <button type="button" disabled={unavailable || state.countActive || !state.printAvailable}
            onClick={() => void controls.current?.printPortion()}>Print Portion</button>
        </div>
      </nav>
      <section className="stage" aria-label="Drawing workspace">
        <div className="viewer" ref={container} />
        <div className="loading" hidden={state.phase !== "loading"} aria-hidden="true">Loading workshop plan…</div>
      </section>
      <footer>
        <p role="status">{state.message}</p>
        <a href="https://demo.rasterex.com/annotation-appearance">Compare appearances</a>
        <a href="https://demo.rasterex.com/print-portion">Try Print Portion</a>
      </footer>
    </main>
  );
}
