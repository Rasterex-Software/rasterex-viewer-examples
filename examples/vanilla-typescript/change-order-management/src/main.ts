import { createViewer, DEFAULT_VIEWER_URL, type AnnotationCreatedWithDetailEvent, type ComparisonResult, type MeasurementScale } from "@rasterex/viewer";
import "./style.css";

type EstimateLine = { code: string; description: string; baseline: number; unit: string; rate: number };
type Evidence = { guid: string; tool: string; value: string; file: string };
type RevisionId = "A" | "B";
type Route = "dashboard" | "projects" | "drawings" | "workflow" | "changes" | "reports" | "settings";
type ChangeOrder = { id: string; code: string; description: string; delta: number; unit: string; value: number; guid: string; submittedAt: Date };

const REVISIONS: Record<RevisionId, { label: string; url: string; displayName: string }> = {
  A: {
    label: "IFC-A",
    url: "https://res.cloudinary.com/dvgeew3bj/image/upload/v1779169700/Main_version_1.pdf_1_ifrgjq.pdf",
    displayName: "Mechanical scope · IFC-A.pdf"
  },
  B: {
    label: "IFC-B",
    url: "https://res.cloudinary.com/dvgeew3bj/image/upload/v1779169696/Version_3_changes_-2bc5b8-5785a235.pdf_1_v2uimm.pdf",
    displayName: "Mechanical scope · IFC-B.pdf"
  }
};

const estimates: Record<string, EstimateLine> = {
  "MEP-221": { code: "MEP-221", description: "HVAC ductwork", baseline: 184, unit: "m", rate: 92 },
  "ARC-104": { code: "ARC-104", description: "Internal partitions", baseline: 640, unit: "m²", rate: 74 },
  "ELE-310": { code: "ELE-310", description: "Lighting fixtures", baseline: 38, unit: "each", rate: 185 }
};

const BREADCRUMBS: Record<Route, string> = {
  dashboard: "Dashboard",
  projects: "Projects",
  drawings: "Riverside Tower — Phase 2 › Drawings",
  workflow: "Riverside Tower — Phase 2 › Drawings › Mechanical scope",
  changes: "Change orders",
  reports: "Reports",
  settings: "Settings"
};

const need = <T extends HTMLElement>(id: string): T => {
  const element = document.getElementById(id) as T | null;
  if (!element) throw new Error(`Missing element #${id}`);
  return element;
};

/* --- chrome ---------------------------------------------------------------- */

const connection = need("connection");
const breadcrumb = need("breadcrumb");
const navItems = Array.from(document.querySelectorAll<HTMLAnchorElement>("[data-route]"));

/* --- workflow page elements -------------------------------------------------- */

const nextStep = need("next-step");
const status = need("status");
const statusbar = document.querySelector<HTMLElement>(".statusbar")!;
const loading = need("loading");
const loadingText = need("loading-text");
const loadingRetry = need("loading-retry");
const loadingError = need("loading-error");
const btnRetry = need<HTMLButtonElement>("btn-retry");
const btnSettingsRetry = need<HTMLButtonElement>("btn-settings-retry");
const compareOverlay = need("compare-overlay");

const costCode = need<HTMLSelectElement>("cost-code");
const estimateLine = need("estimate-line");
const revisionButtons = Array.from(document.querySelectorAll<HTMLButtonElement>(".toggle"));
const btnOpen = need<HTMLButtonElement>("btn-open");
const btnCompare = need<HTMLButtonElement>("btn-compare");
const scaleSelect = need<HTMLSelectElement>("scale-select");
const btnScale = need<HTMLButtonElement>("btn-scale");
const btnLength = need<HTMLButtonElement>("btn-measure-length");
const btnArea = need<HTMLButtonElement>("btn-measure-area");
const btnRead = need<HTMLButtonElement>("btn-read-measurements");
const btnClear = need<HTMLButtonElement>("btn-clear");
const evidence = need("evidence");
const impactSummary = need("impact-summary");
const deltaQuantity = need<HTMLInputElement>("delta-quantity");
const btnSubmit = need<HTMLButtonElement>("btn-submit");
const submittedLink = need<HTMLAnchorElement>("submitted-link");

/* --- other page elements -------------------------------------------------- */

const statChangeCount = need("stat-change-count");
const statImpactValue = need("stat-impact-value");
const continueCard = need<HTMLAnchorElement>("continue-card");
const continueTitle = need("continue-title");
const continueHint = need("continue-hint");
const dashboardRecent = need("dashboard-recent");
const navChangesBadge = need("nav-changes-badge");
const changesList = need("changes-list");
const reportsBody = need("reports-body");
const settingsConnection = need("settings-connection");
const settingsViewerUrl = need("settings-viewer-url");

/* --- state -------------------------------------------------------------
   Every flag is set by a real user action or a real SDK event. Nothing
   completes on its own. Change orders live in memory for the session; a
   real host would persist them server-side. */
let viewer: ReturnType<typeof createViewer> | null = null;
let viewerReady = false;
let currentLine: EstimateLine | null = null;
let selectedRevision: RevisionId | null = null;
let activeFileIndex: number | null = null;
let activeScale: MeasurementScale | null = null;
let compareResult: ComparisonResult | null = null;
let latestEvidence: Evidence | null = null;
let documentOpen = false;
let opening = false;
let comparing = false;
let changeSubmitted = false;
const changeOrders: ChangeOrder[] = [];

// Every value interpolated into innerHTML below is currently internal
// (the fixed `estimates` config, or IDs Rasterex generates) rather than
// user input, but this is reference code other teams will copy — a host
// that later loads estimate lines from an API shouldn't inherit an XSS hole
// by pattern-matching this file, so escape defensively regardless.
function escapeHtml(value: unknown): string {
  return String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char] as string);
}

function money(value: number): string {
  return new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP", maximumFractionDigits: 0 }).format(value);
}

function quantityDelta(): number | null {
  const value = Number(deltaQuantity.value);
  return Number.isFinite(value) && value > 0 ? value : null;
}

/* --- router --------------------------------------------------------------
   Hash-based so back/forward and deep links work. Pages are always in the
   DOM and only hidden with CSS — the workflow page holds the Rasterex
   iframe, and hiding it must not unmount or reconnect it. */

function currentRoute(): Route {
  const hash = location.hash.replace(/^#\/?/, "") as Route;
  return (Object.keys(BREADCRUMBS) as Route[]).includes(hash) ? hash : "dashboard";
}

// The Rasterex iframe connects lazily, the first time the workflow page is
// actually shown — not eagerly on load. A hidden ancestor (visibility:hidden
// or display:none) throttles the Canvas app's WebGL/handshake work in
// Chrome even though the container has real dimensions, so connecting
// before the operator ever opens Drawings would leave it stuck mid-handshake
// indefinitely. Connecting only once the page is genuinely on screen avoids
// that entirely.
let started = false;

function ensureStarted(): void {
  if (started) return;
  started = true;
  void start().catch(reportStartFailure);
}

function renderRoute(): void {
  const route = currentRoute();
  document.querySelectorAll<HTMLElement>(".page").forEach((page) => {
    page.classList.toggle("is-visible", page.id === `page-${route}`);
  });
  navItems.forEach((item) => {
    if (!item.classList.contains("nav-item")) return;
    const isActive = item.dataset.route === route;
    item.classList.toggle("active", isActive);
    if (isActive) item.setAttribute("aria-current", "page");
    else item.removeAttribute("aria-current");
  });
  breadcrumb.textContent = BREADCRUMBS[route];
  if (route === "workflow") ensureStarted();
}

window.addEventListener("hashchange", renderRoute);

/* --- one function drives every derived workflow UI state ------------------- */

function refresh(): void {
  const canOpen = viewerReady && currentLine !== null && selectedRevision !== null && !opening;
  const canCompare = viewerReady && documentOpen && compareResult === null && !comparing;
  const canSubmit = latestEvidence !== null && quantityDelta() !== null && !changeSubmitted;

  // Scale/measurement only make sense once the comparison has revealed what
  // changed — otherwise the host would just be measuring a static drawing,
  // not the impact of the revision. This also keeps the guidance below
  // honest: it always names compare before measure.
  const canMeasure = compareResult !== null;

  btnOpen.disabled = !canOpen;
  btnCompare.disabled = !canCompare;
  btnScale.disabled = !canMeasure;
  scaleSelect.disabled = !canMeasure;
  [btnLength, btnArea, btnRead, btnClear].forEach((button) => { button.disabled = activeScale === null; });
  deltaQuantity.disabled = latestEvidence === null || changeSubmitted;
  btnSubmit.disabled = !canSubmit;

  btnOpen.classList.toggle("done", documentOpen);
  btnCompare.classList.toggle("done", compareResult !== null);
  btnScale.classList.toggle("done", activeScale !== null);

  const next = !currentLine || !selectedRevision ? null
    : !documentOpen && canOpen ? btnOpen
      : !compareResult && canCompare ? btnCompare
        : canSubmit ? btnSubmit
          : null;
  [btnOpen, btnCompare, btnSubmit].forEach((button) => { button.classList.toggle("is-next", button === next); });

  continueHint.textContent = nextHint();
  continueTitle.textContent = started ? "Continue the change workflow" : "Open the drawing register";
  continueCard.href = started ? "#/workflow" : "#/drawings";
  continueCard.dataset.route = started ? "workflow" : "drawings";
}

function nextHint(): string {
  if (!started) return "Open Drawings to connect to Rasterex";
  if (!viewerReady) return "Connecting to Rasterex…";
  if (!currentLine) return "Step 1 · link an estimate line";
  if (!selectedRevision) return "Step 2 · choose a revision";
  if (!documentOpen) return `Step 2 · open ${REVISIONS[selectedRevision].label} in Rasterex`;
  if (!compareResult) return "Step 3 · compare IFC-A with IFC-B";
  if (!activeScale) return "Step 3 · confirm the project scale before measuring";
  if (!latestEvidence) return "Step 3 · measure the affected scope on the drawing";
  if (quantityDelta() === null) return "Step 4 · enter the approved quantity delta";
  if (!changeSubmitted) return "Step 4 · submit the variation";
  return "Variation submitted";
}

function setIdleStatus(): void {
  const hint = nextHint();
  status.textContent = hint;
  nextStep.textContent = hint;
  nextStep.classList.toggle("is-done", changeSubmitted);
  nextStep.classList.remove("is-error");
  statusbar.classList.toggle("is-ready", changeSubmitted);
  statusbar.classList.remove("is-error");
}

function setBannerError(message: string): void {
  status.textContent = message;
  nextStep.textContent = message;
  nextStep.classList.add("is-error");
  nextStep.classList.remove("is-done");
  statusbar.classList.add("is-error");
}

function setConnection(label: string, state: "pending" | "ready" | "error"): void {
  connection.textContent = label;
  connection.className = `pill ${state}`;
  settingsConnection.textContent = state === "ready" ? "Connected" : state === "error" ? "Connection failed" : "Connecting…";
  // Retrying a working connection would tear it down for nothing — only
  // offer it once there's actually something to retry.
  btnSettingsRetry.disabled = state !== "error";
}

function setActiveTool(button: HTMLButtonElement | null): void {
  [btnLength, btnArea].forEach((candidate) => { candidate.classList.toggle("active", candidate === button); });
}

/* --- host-side rendering: workflow page -------------------------------------- */

function renderEstimate(): void {
  if (!currentLine) {
    estimateLine.textContent = "No estimate line linked yet.";
    estimateLine.classList.add("empty");
  } else {
    estimateLine.classList.remove("empty");
    estimateLine.textContent = `${currentLine.code} · ${currentLine.description} — ${currentLine.baseline} ${currentLine.unit} at ${money(currentLine.rate)}/${currentLine.unit}`;
  }
  renderImpact();
}

function renderImpact(): void {
  const delta = latestEvidence ? quantityDelta() : null;
  if (delta === null || !currentLine) {
    impactSummary.textContent = latestEvidence ? "Enter the approved quantity delta above." : "Awaiting a measurement.";
    impactSummary.classList.add("empty");
  } else {
    impactSummary.classList.remove("empty");
    const value = delta * currentLine.rate;
    impactSummary.textContent = `+${delta} ${currentLine.unit} → ${money(value)} estimated impact${changeSubmitted ? " · submitted" : ""}`;
  }
}

function renderEvidence(): void {
  if (!latestEvidence) {
    evidence.textContent = "Nothing measured yet.";
    evidence.classList.add("empty");
    return;
  }
  evidence.classList.remove("empty");
  evidence.textContent = `${latestEvidence.tool} · ${latestEvidence.value} on ${latestEvidence.file}`;
}

function readMeasurementText(event: AnnotationCreatedWithDetailEvent): string {
  const entity = event.data?.Entity;
  const dim = entity?.DimText ?? entity?.DimLength ?? entity?.DimRadius;
  return typeof dim === "string" || typeof dim === "number" ? String(dim) : "measurement created";
}

// Rasterex reports the raw measurement as a string like "13.96 m" — pull the
// leading number out so the host has a starting figure to approve, rather
// than an empty box with no relationship to what was just measured.
// Canvas does not reliably return the measurement in the unit the confirmed
// scale requested (observed: a "Meter" scale still yielding a value in
// millimetres — see the registry entry in CLAUDE.md). Blindly taking the
// leading number and treating it as the estimate line's unit can be wrong by
// a factor of 1000, so this only fills the field when the reported unit is
// one we can safely convert; otherwise it leaves the field for the host to
// fill in by hand rather than guess.
const LENGTH_TO_METRES: Record<string, number> = { mm: 0.001, cm: 0.01, m: 1 };
const AREA_TO_SQM: Record<string, number> = { "mm²": 1e-6, "mm2": 1e-6, "cm²": 1e-4, "cm2": 1e-4, "m²": 1, m2: 1 };

function suggestedDelta(measurement: string, estimateUnit: string): string {
  const match = measurement.match(/(-?\d+(?:\.\d+)?)\s*([a-zA-Z²2]+)?/);
  if (!match) return "";
  const value = Number(match[1]);
  if (!Number.isFinite(value)) return "";
  const reportedUnit = (match[2] ?? "").toLowerCase();

  if (estimateUnit === "m" && reportedUnit in LENGTH_TO_METRES) {
    return (value * LENGTH_TO_METRES[reportedUnit]).toFixed(2);
  }
  if (estimateUnit === "m²" && reportedUnit in AREA_TO_SQM) {
    return (value * AREA_TO_SQM[reportedUnit]).toFixed(2);
  }
  // Unrecognised or mismatched unit (e.g. "each") — don't guess.
  return "";
}

/* --- rendering: dashboard / change orders / reports -------------------------
   These three pages all derive from the same `changeOrders` array, so
   submitting a variation in the workflow visibly updates all of them. */

function renderChangeOrders(): void {
  navChangesBadge.hidden = changeOrders.length === 0;
  navChangesBadge.textContent = String(changeOrders.length);

  if (changeOrders.length === 0) {
    changesList.innerHTML = 'No change orders submitted yet. <a href="#/drawings" data-route="drawings">Go measure a drawing →</a>';
    changesList.className = "line empty";
  } else {
    changesList.className = "";
    changesList.innerHTML = "";
    [...changeOrders].reverse().forEach((order) => {
      const row = document.createElement("div");
      row.className = "change-row";
      row.innerHTML = `
        <span class="code">${escapeHtml(order.code)}</span>
        <span class="desc"><strong>${escapeHtml(order.description)}</strong><small>+${order.delta} ${escapeHtml(order.unit)} · markup ${escapeHtml(order.guid.slice(0, 10))}… · ${order.submittedAt.toLocaleTimeString()}</small></span>
        <span class="value">${money(order.value)}<small>impact</small></span>
        <a href="#/workflow" data-route="workflow">View drawing →</a>`;
      changesList.appendChild(row);
    });
  }

  renderReports();
  renderDashboard();
}

function renderReports(): void {
  if (changeOrders.length === 0) {
    reportsBody.innerHTML = 'Nothing to report yet. <a href="#/drawings" data-route="drawings">Go measure a drawing →</a>';
    reportsBody.className = "line empty";
    return;
  }
  reportsBody.className = "";
  const total = changeOrders.reduce((sum, order) => sum + order.value, 0);
  const byCode = new Map<string, { count: number; value: number }>();
  changeOrders.forEach((order) => {
    const entry = byCode.get(order.code) ?? { count: 0, value: 0 };
    entry.count += 1;
    entry.value += order.value;
    byCode.set(order.code, entry);
  });

  const grid = document.createElement("div");
  grid.className = "report-grid";
  grid.innerHTML = `
    <div class="stat-card"><span>Total approved impact</span><strong>${money(total)}</strong></div>
    <div class="stat-card"><span>Change orders</span><strong>${changeOrders.length}</strong></div>
    <div class="stat-card"><span>Cost codes affected</span><strong>${byCode.size}</strong></div>`;

  const breakdown = document.createElement("div");
  breakdown.className = "report-breakdown";
  byCode.forEach((entry, code) => {
    const row = document.createElement("div");
    row.className = "report-breakdown-row";
    row.innerHTML = `<span>${escapeHtml(code)} · ${entry.count} change${entry.count === 1 ? "" : "s"}</span><span>${money(entry.value)}</span>`;
    breakdown.appendChild(row);
  });

  reportsBody.replaceChildren(grid, breakdown);
}

function renderDashboard(): void {
  statChangeCount.textContent = String(changeOrders.length);
  statImpactValue.textContent = money(changeOrders.reduce((sum, order) => sum + order.value, 0));

  if (changeOrders.length === 0) {
    dashboardRecent.textContent = "No change orders submitted yet.";
    dashboardRecent.className = "line empty";
    return;
  }
  dashboardRecent.className = "card-list";
  dashboardRecent.innerHTML = "";
  [...changeOrders].reverse().slice(0, 3).forEach((order) => {
    const row = document.createElement("a");
    row.href = "#/changes";
    row.dataset.route = "changes";
    row.className = "project-card";
    row.innerHTML = `<strong>${escapeHtml(order.code)}</strong><span>${escapeHtml(order.description)} · +${order.delta} ${escapeHtml(order.unit)}</span><em class="tag ok">${money(order.value)}</em>`;
    dashboardRecent.appendChild(row);
  });
}

/* --- viewer lifecycle ------------------------------------------------------
   The handshake only connects the engine. No document opens until the
   operator asks for one. */

let connectReassuranceTimers: number[] = [];

function clearConnectReassurance(): void {
  connectReassuranceTimers.forEach((id) => window.clearTimeout(id));
  connectReassuranceTimers = [];
}

function scheduleConnectReassurance(): void {
  clearConnectReassurance();
  connectReassuranceTimers.push(
    window.setTimeout(() => { loadingText.textContent = "Still connecting… first load can take a few seconds"; }, 4000),
    window.setTimeout(() => { loadingText.textContent = "Still waiting on Rasterex… this is taking longer than usual"; }, 12000)
  );
}

function showConnectFailure(message: string): void {
  clearConnectReassurance();
  loadingText.textContent = "Connection failed";
  loadingError.textContent = message;
  loadingRetry.hidden = false;
  setConnection("Error", "error");
  setBannerError("Rasterex did not connect. Retry below.");
}

async function start(): Promise<void> {
  loadingRetry.hidden = true;
  loadingText.textContent = "Connecting…";
  setConnection("Connecting", "pending");
  scheduleConnectReassurance();

  viewer = createViewer({ container: "#viewer", viewerUrl: DEFAULT_VIEWER_URL, debug: true });
  settingsViewerUrl.textContent = DEFAULT_VIEWER_URL;

  viewer.diagnostics.on("transport.error", () => {
    setConnection("Error", "error");
    setBannerError("Transport error · the Canvas iframe is unreachable");
  });
  viewer.diagnostics.on("iframe.mount.failed", () => showConnectFailure("The Rasterex Canvas iframe failed to load."));
  viewer.diagnostics.on("iframe.mount.slow", () => { loadingText.textContent = "Still connecting… the Canvas iframe is slow to respond"; });
  viewer.diagnostics.on("handshake.slow", () => { loadingText.textContent = "Still connecting… the Canvas handshake is slow to respond"; });

  viewer.documents.on("opening", () => {
    // A fresh document invalidates whatever scale/measurement/comparison was
    // confirmed against the previous one — Confirm scale is per-document.
    opening = true;
    documentOpen = false;
    activeScale = null;
    compareResult = null;
    latestEvidence = null;
    changeSubmitted = false;
    submittedLink.hidden = true;
    btnSubmit.textContent = "Submit variation";
    loading.hidden = false;
    renderEstimate();
    renderEvidence();
    setIdleStatus();
    refresh();
  });

  viewer.documents.on("fileReady", (event) => {
    opening = false;
    loading.hidden = true;
    if (typeof event.fileIndex !== "number") return;
    activeFileIndex = event.fileIndex;
    documentOpen = true;
    refresh();
    setIdleStatus();
  });

  viewer.documents.on("fileLoadFailed", (event) => {
    opening = false;
    loading.hidden = true;
    activeFileIndex = null;
    documentOpen = false;
    activeScale = null;
    setBannerError(`Drawing failed to load · ${event.reason}`);
    refresh();
  });

  viewer.compare.on("progressStart", () => { compareOverlay.hidden = false; });
  viewer.compare.on("progressEnd", () => { compareOverlay.hidden = true; });

  viewer.compare.on("comparisonComplete", (result) => {
    compareOverlay.hidden = true;
    comparing = false;
    if (!result) { refresh(); return; }
    compareResult = result;
    refresh();
    setIdleStatus();
  });

  viewer.compare.on("comparisonError", (event) => {
    compareOverlay.hidden = true;
    comparing = false;
    setBannerError(`Comparison failed · ${event.message}`);
    refresh();
  });

  viewer.annotations.on("createdWithDetail", (event) => {
    // Each new markup is a fresh, unsubmitted variation — re-arm the submit
    // flow even if an earlier measurement on this drawing was already
    // submitted, so one drawing can raise more than one change order.
    const measurement = readMeasurementText(event);
    latestEvidence = {
      guid: event.guid,
      tool: event.data?.Tool ?? "measurement",
      value: measurement,
      file: event.data?.Entity?.FileName ?? "active drawing"
    };
    changeSubmitted = false;
    submittedLink.hidden = true;
    btnSubmit.textContent = "Submit variation";
    deltaQuantity.value = currentLine ? suggestedDelta(measurement, currentLine.unit) : "";
    renderEvidence();
    renderImpact();
    refresh();
    setIdleStatus();
  });

  await viewer.mount();
  await viewer.ready();

  clearConnectReassurance();
  viewerReady = true;
  setConnection("Ready", "ready");
  loading.hidden = true;
  refresh();
  setIdleStatus();
}

function reportStartFailure(error: unknown): void {
  viewerReady = false;
  showConnectFailure(error instanceof Error ? error.message : "Viewer failed to start");
  refresh();
}

function retryConnection(): void {
  viewer?.destroy();
  viewer = null;
  viewerReady = false;
  loadingRetry.hidden = true;
  loading.hidden = false;
  void start().catch(reportStartFailure);
}

/* --- interactions ----------------------------------------------------- */

costCode.addEventListener("change", () => {
  currentLine = estimates[costCode.value] ?? null;
  latestEvidence = null;
  changeSubmitted = false;
  deltaQuantity.value = "";
  submittedLink.hidden = true;
  renderEstimate();
  renderEvidence();
  refresh();
  setIdleStatus();
});

revisionButtons.forEach((button) => {
  button.addEventListener("click", () => {
    selectedRevision = (button.dataset.revision as RevisionId | undefined) ?? null;
    revisionButtons.forEach((candidate) => { candidate.classList.toggle("active", candidate === button); });
    refresh();
    setIdleStatus();
  });
});

btnOpen.addEventListener("click", async () => {
  if (!viewer || !selectedRevision) return;
  const revision = REVISIONS[selectedRevision];
  opening = true;
  refresh();
  try {
    await viewer.documents.open({ url: revision.url, displayName: revision.displayName });
  } catch (error: unknown) {
    opening = false;
    loading.hidden = true;
    setBannerError(`Open failed · ${error instanceof Error ? error.message : "unknown error"}`);
    refresh();
  }
});

btnCompare.addEventListener("click", () => {
  if (!viewer || compareResult) return;
  comparing = true;
  refresh();
  viewer.compare.compare({
    backgroundUrl: REVISIONS.A.url,
    overlayUrl: REVISIONS.B.url,
    outputName: "drawing-revision-comparison.pdf",
    dpi: 96,
    backgroundColor: "rgb(255,0,0)",
    overlayColor: "rgb(0,255,0)",
    equalColor: "rgb(128,128,128)"
  });
});

scaleSelect.addEventListener("change", () => {
  // Changing the ratio invalidates whatever was last confirmed with Canvas.
  activeScale = null;
  btnScale.textContent = `Confirm scale · 1:${scaleSelect.value}`;
  btnScale.classList.remove("done");
  refresh();
  setIdleStatus();
});

btnScale.addEventListener("click", async () => {
  if (!viewer || activeFileIndex === null) return;
  // 1:N drawing scale — sheetVal is always 1 here, so preciseValue is just N.
  const actualVal = Number(scaleSelect.value);
  await viewer.measurements.scale.add({
    fileIndex: activeFileIndex,
    scale: { label: `1:${actualVal}`, value: String(actualVal), preciseValue: actualVal, metric: 1, metricUnit: "Meter", dimPrecision: 2, isSelected: true, isGlobal: true }
  });
  const snapshot = await viewer.measurements.scale.get({ fileIndex: activeFileIndex });
  activeScale = snapshot.scales.find((scale) => scale.isSelected && typeof scale.preciseValue === "number" && Number.isFinite(scale.preciseValue) && scale.preciseValue > 0) ?? null;
  refresh();
  if (activeScale) setIdleStatus();
  else setBannerError("Canvas did not confirm a usable project scale");
});

btnLength.addEventListener("click", () => {
  void viewer?.tools.set({ group: "measurement", action: "MEASURE_LENGTH", enabled: true });
  setActiveTool(btnLength);
});

btnArea.addEventListener("click", () => {
  void viewer?.tools.set({ group: "measurement", action: "MEASURE_AREA", enabled: true });
  setActiveTool(btnArea);
});

btnRead.addEventListener("click", async () => {
  if (!viewer) return;
  const result = await viewer.annotations.getData({ filter: "measurements" });
  status.textContent = `Canvas returned ${result.items.length} measurement item(s)`;
});

btnClear.addEventListener("click", () => {
  viewer?.tools.clear();
  setActiveTool(null);
  setIdleStatus();
});

deltaQuantity.addEventListener("input", () => {
  renderImpact();
  refresh();
  setIdleStatus();
});

btnSubmit.addEventListener("click", () => {
  if (!currentLine || !latestEvidence) return;
  const delta = quantityDelta();
  if (delta === null) return;

  changeSubmitted = true;
  btnSubmit.textContent = "Variation submitted";
  submittedLink.hidden = false;
  changeOrders.push({
    id: crypto.randomUUID(),
    code: currentLine.code,
    description: currentLine.description,
    delta,
    unit: currentLine.unit,
    value: delta * currentLine.rate,
    guid: latestEvidence.guid,
    submittedAt: new Date()
  });

  renderImpact();
  renderChangeOrders();
  refresh();
  setIdleStatus();
});

btnRetry.addEventListener("click", retryConnection);
btnSettingsRetry.addEventListener("click", retryConnection);

document.body.addEventListener("click", (event) => {
  const link = (event.target as HTMLElement).closest<HTMLElement>("[data-route]");
  if (!link) return;
  event.preventDefault();
  location.hash = `#/${link.dataset.route}`;
  renderRoute();
});

/* --- boot --------------------------------------------------------------- */

renderEstimate();
renderEvidence();
renderChangeOrders();
refresh();
setIdleStatus();
renderRoute();
