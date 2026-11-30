import { createWorkspace, type WorkspaceState } from "./workspace";
import "./style.css";

const legacy = document.querySelector<HTMLButtonElement>("#legacy")!;
const modern = document.querySelector<HTMLButtonElement>("#modern")!;
const count = document.querySelector<HTMLButtonElement>("#count")!;
const print = document.querySelector<HTMLButtonElement>("#print")!;
const container = document.querySelector<HTMLElement>("#viewer")!;
const status = document.querySelector<HTMLElement>("#status")!;
const loading = document.querySelector<HTMLElement>("#loading")!;

function render(state: WorkspaceState) {
  const unavailable = state.phase !== "ready" || state.pending;
  legacy.disabled = modern.disabled = unavailable || state.countActive || !state.appearanceAvailable;
  count.disabled = unavailable || !state.countAvailable;
  print.disabled = unavailable || state.countActive || !state.printAvailable;
  legacy.setAttribute("aria-pressed", String(state.mode === "legacy"));
  modern.setAttribute("aria-pressed", String(state.mode === "modern"));
  count.textContent = state.countActive ? "Finish Count" : "Start Count";
  status.textContent = state.message;
  loading.hidden = state.phase !== "loading";
}

const workspace = createWorkspace(container, render);
legacy.addEventListener("click", () => void workspace.setMode("legacy"));
modern.addEventListener("click", () => void workspace.setMode("modern"));
count.addEventListener("click", () => void workspace.toggleCount());
print.addEventListener("click", () => void workspace.printPortion());
window.addEventListener("pagehide", (event) => {
  if (!event.persisted) workspace.destroy();
});
void workspace.start();
