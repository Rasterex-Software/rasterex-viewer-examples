/* ============================================================================
 * main.ts — application wiring
 *
 * The contract this file keeps:
 *   nothing reaches the screen unless it came from `engine.ts` (marked ENGINE)
 *   or from the `HostAdapter` (marked HOST). There is no third source.
 *
 * Consequently there is no sample drawing, no pre-computed count and no
 * fallback rendering. When the Canvas is unreachable the page says so.
 * ========================================================================== */

import "./styles.css";
import * as rx from "./engine";
import {
  LocalDemoHost, assetsFromCsv,
  type Asset, type ChangeRecord, type HostAdapter, type IsolationAction,
  type IsolationPoint, type MaintenanceEntry, type WorkOrder, type WorkOrderStatus
} from "./host";
import { runMatch, type Candidate, type MatchResult, type Rule } from "./link";
import { sampleDrawing } from "./sample";
import {
  isolationCertificate, renderChanges, renderIsolationPanel, renderReconciliation,
  TRACKS, type Reconciliation, type TrackId
} from "./tracks";
import { completionPanel, Tour } from "./tour";
import {
  renderMaintenance, renderWorkOrders,
  VIEW_TITLES, type HostData, type ViewName
} from "./views";
import {
  $, bindFastTabs, chip, clearNotify, emptyPart, esc, fastTab, field, notify,
  resetFastTabs, TraceLog
} from "./ui";

/* ----------------------------------------------------------------- config */

const CONFIG = {
  /** Point this at your own Canvas deployment for a self-hosted demo. */
  viewerUrl: rx.DEFAULT_VIEWER_URL,
  /** Only used by the evaluation sandbox; ignored when self-hosted. */
  evaluation: { company: "Rasterex Software AS", email: "evaluation@rasterex.com" }
};

/**
 * Deliberately shorter than the SDK defaults (60 s / 300 s). A demo that hangs
 * for five minutes without saying why is the failure mode this build exists to
 * avoid: the page must state what went wrong while somebody is still watching.
 */
/** Size of src/engine.ts — the only file in the project that touches the SDK. */
const ENGINE_SURFACE_LINES = 636;

const CONNECT_MS = 15_000;
const READY_MS = 25_000;

/* ------------------------------------------------------------------ state */

const host: HostAdapter = new LocalDemoHost();
const trace = new TraceLog();

let engine: rx.Engine | null = null;
let connecting = false;
let lastError: string | null = null;

let assets: Asset[] = [];
let workOrders: WorkOrder[] = [];
let maintenance: MaintenanceEntry[] = [];
let registerSource = "sample register shipped with this project";

/* which host page is showing */
let view: ViewName = "assets";
let woStatusFilter: "all" | WorkOrderStatus = "all";
let woSearch = "";
let maintenanceAsset = "all";

let openFile: string | null = null;
let read: rx.BlockRead | null = null;
let match: MatchResult | null = null;
let selected: string | null = null;

const rule: Rule = { attribute: "TAG", field: "tag" };
const outOfScope = new Set<string>();
/** tag -> markup guid, as reported by the engine and stored on the host side */
const anchors = new Map<string, string>();
let pendingAnchorTag: string | null = null;
/** set when a markup is being drawn to anchor an EXISTING work order */
let pendingAnchorWorkOrder: string | null = null;
/** the markup drawn most recently, so the action bar can act on it */
let lastMarkupGuid: string | null = null;
let lastMarkupTool: string | undefined;
/** the markup the user clicked inside the Canvas — drives the FactBox */
let selectedMarkupGuid: string | null = null;
let selectedMarkupTool: string | undefined;

/* which of the three jobs the visitor picked, and the state each needs */
let track: TrackId | null = null;
let changes: ChangeRecord[] = [];
let isolationWo: string | null = null;
let isolationPoints: IsolationPoint[] = [];
let capturingIsolation = false;
let capturingRedline = false;

let tour: Tour | null = null;

const sdkTrace: rx.Trace = (e) => trace.write({ kind: e.kind, text: e.text, ms: e.ms });
const hostTrace = (text: string): void => trace.write({ kind: "host", text });

/* ------------------------------------------------------- canvas / connect */

function setConn(state: "off" | "busy" | "on" | "err", label: string): void {
  const c = $("connchip");
  c.dataset.state = state;
  c.textContent = label;
  const modechip = $("modechip");
  modechip.textContent = label;
  modechip.className = "badge " + (state === "on" ? "ok" : state === "err" ? "red" : "grey");
}

function renderCanvasArea(): void {
  const hostEl = $("canvasHost");
  const empty = $("canvasEmpty");

  if (engine && openFile) {
    hostEl.classList.add("on");
    empty.classList.add("off");
    return;
  }
  // The SDK injects the Canvas iframe into #canvasHost the moment connect() runs.
  // It must have real width and height while the handshake is in flight, so the
  // host element gets `on` as soon as connecting starts — the empty state is then
  // layered over the top (see .canvasempty in styles.css), not swapped in.
  hostEl.classList.toggle("on", connecting || Boolean(engine));
  empty.classList.remove("off");

  if (connecting) {
    empty.innerHTML = `<h3>Connecting to the Canvas</h3>
      <p>Mounting the iframe and waiting for the version handshake at
      <span class="mono">${esc(CONFIG.viewerUrl)}</span>.</p>
      <p class="mono" id="e-elapsed">waiting… 0 s of ${(CONNECT_MS + READY_MS) / 1000} s</p>`;
    return;
  }

  if (!engine) {
    empty.innerHTML = `<h3>Canvas not connected</h3>
      <p>This panel renders nothing on its own. Connect the Canvas through
      <span class="mono">@rasterex/viewer</span> ${esc(rx.SDK_VERSION)}, then open a drawing.</p>
      ${lastError ? `<p class="err">${esc(lastError)}</p>` : ""}
      <div class="row"><button class="sbtn pri" id="e-connect">Connect canvas</button></div>
      <div class="urlrow">
        <input type="text" id="e-viewerurl" value="${esc(CONFIG.viewerUrl)}"
               aria-label="Canvas URL" spellcheck="false">
      </div>`;
    $("e-connect").addEventListener("click", () => void ensureEngine());
    ($("e-viewerurl") as HTMLInputElement).addEventListener("change", (ev) => {
      CONFIG.viewerUrl = (ev.target as HTMLInputElement).value.trim() || rx.DEFAULT_VIEWER_URL;
      $("deploy-url").textContent = CONFIG.viewerUrl;
    });
    return;
  }

  empty.innerHTML = `<h3>No document open</h3>
    <p>The Canvas is connected and idle. Upload a drawing from this machine, or give the
    engine a URL it can reach.</p>
    ${lastError ? `<p class="err">${esc(lastError)}</p>` : ""}
    <div class="row">
      <button class="sbtn pri" id="e-sample">Open the sample drawing</button>
      <button class="sbtn" id="e-upload">Upload your own</button>
    </div>
    <div class="urlrow">
      <input type="text" id="e-url" placeholder="https://… .dwg / .pdf / .dxf / .ifc"
             aria-label="Drawing URL" spellcheck="false">
      <button class="sbtn" id="e-openurl">Open URL</button>
    </div>`;
  $("e-sample").addEventListener("click", () => void openSampleDrawing());
  $("e-upload").addEventListener("click", () => $("filepick").click());
  $("e-openurl").addEventListener("click", () => {
    const url = ($("e-url") as HTMLInputElement).value.trim();
    if (url) void openDocumentUrl(url);
  });
}

async function ensureEngine(): Promise<rx.Engine | null> {
  if (engine) return engine;
  if (connecting) return null;

  connecting = true;
  lastError = null;
  setConn("busy", "Connecting…");
  renderCanvasArea();

  const startedAt = Date.now();
  const ticker = window.setInterval(() => {
    const el = document.getElementById("e-elapsed");
    if (el) {
      el.textContent = `waiting… ${Math.round((Date.now() - startedAt) / 1000)} s`
        + ` of ${(CONNECT_MS + READY_MS) / 1000} s`;
    }
  }, 500);

  try {
    engine = await rx.connect({
      container: $("canvasHost"),
      viewerUrl: CONFIG.viewerUrl,
      evaluation: CONFIG.evaluation,
      connectTimeoutMs: CONNECT_MS,
      readyTimeoutMs: READY_MS,
      trace: sdkTrace
    });

    rx.onMarkupCreated(engine, (markup) => {
      lastMarkupGuid = markup.guid;
      lastMarkupTool = markup.tool ?? undefined;

      // a mark drawn in one of the track modes is that track's next record
      if (capturingIsolation) { askIsolationPoint(markup.guid); return; }
      if (capturingRedline) { askRedline(markup.guid); return; }

      const tag = pendingAnchorTag;
      pendingAnchorTag = null;
      if (!tag) {
        // A markup drawn on its own is the start of the flow, not a dead end:
        // offer to turn it into a host record right away.
        notify("info", `<b>Markup created</b>${markup.tool ? ` (${esc(markup.tool)})` : ""}. `
          + `<button class="lk" id="n-mkwo">Create a work order from it</button>`);
        document.getElementById("n-mkwo")?.addEventListener("click",
          () => openWorkOrderFromMarkup(markup.guid, markup.tool ?? undefined));
        void refreshMarkups();
        return;
      }
      anchors.set(tag, markup.guid);
      hostTrace(`DrawingLink.Modify { "Tag":"${tag}", "Anchor GUID":"${markup.guid}" }`);

      const woNo = pendingAnchorWorkOrder;
      pendingAnchorWorkOrder = null;
      if (woNo) {
        // anchoring a work order that already exists — the host record came first
        void (async () => {
          await host.setWorkOrderAnchor(woNo, markup.guid);
          workOrders = await host.listWorkOrders();
          hostTrace(`WorkOrder.Modify { "No.":"${woNo}", "Anchor GUID":"${markup.guid}" }`);
          notify("ok", `<b>${esc(woNo)} anchored</b> to the markup on ${esc(tag)}.`);
          renderAll();
        })();
        return;
      }
      void raiseWorkOrder(tag, markup.guid);
    }, sdkTrace);

    // Clicking a markup INSIDE the viewer must answer on the outside: the host
    // record that owns it, with its information, or an offer to create one.
    rx.onMarkupSelected(engine, (guid) => {
      selectedMarkupGuid = guid;
      selectedMarkupTool = markupList?.items
        .find((it) => it.guid === guid && typeof it.Tool === "string")?.Tool as string | undefined;
      const tag = [...anchors.entries()].find(([, g]) => g === guid)?.[0];
      if (tag) selected = tag;
      if (workOrders.some((w) => w.anchorGuid === guid)) tour?.complete("back");
      if (view !== "assets") { view = "assets"; renderChrome(); }
      renderAll();
      void refreshMarkupsQuietly();
    }, sdkTrace);

    rx.onMarkupDeleted(engine, (guid) => {
      if (selectedMarkupGuid === guid) selectedMarkupGuid = null;
      if (lastMarkupGuid === guid) lastMarkupGuid = null;
      [...anchors.entries()].filter(([, g]) => g === guid).forEach(([tag]) => anchors.delete(tag));
      renderAll();
    }, sdkTrace);

    const info = engine.info;
    setConn("on", `Canvas ${info.canvasVersion ?? "connected"}`);
    $("addinhint").textContent =
      `@rasterex/viewer ${info.sdkVersion} · protocol ${info.protocolVersion} · ${info.viewerUrl}`;
    const compat = info.compatibility;
    const ready = `<b>Canvas ready.</b> SDK ${esc(info.sdkVersion)}, protocol `
      + `${esc(info.protocolVersion)}${info.canvasVersion ? `, canvas ${esc(info.canvasVersion)}` : ""}`;

    if (compat && compat.state !== "compatible") {
      // Say what "degraded" actually means instead of leaving a red word on screen.
      notify("warn", `${ready} — compatibility <b>${esc(compat.state)}</b>. `
        + `${esc(compat.reason ?? "The Canvas gave no reason.")}`
        + (compat.unsupportedCapabilities?.length
          ? ` Missing capability: <span class="mono">${esc(compat.unsupportedCapabilities.join(", "))}</span>.`
          : " No capability was named as missing.")
        + ` Canvas advertised: <span class="mono">${esc(
            info.capabilities?.length ? info.capabilities.join(", ") : "(none)")}</span>. `
        + "Calls may still work — but treat anything that fails as possibly caused by this.");
    } else {
      notify("ok", `${ready}${compat ? " — compatibility <b>compatible</b>" : ""}.`);
    }
  } catch (err) {
    engine = null;
    lastError = rx.messageOf(err);
    setConn("err", "Canvas unavailable");
    notify("warn", `<b>The Canvas did not come up.</b> ${esc(lastError)} — nothing is shown for `
      + "this drawing because nothing was read. Check that the Canvas URL is reachable from this "
      + "browser and permits being framed from this origin.");
  } finally {
    window.clearInterval(ticker);
    connecting = false;
    renderAll();
  }
  return engine;
}

/* ---------------------------------------------------------------- opening */

function resetDocumentState(): void {
  openFile = null;
  read = null;
  match = null;
  selected = null;
  outOfScope.clear();
  anchors.clear();
  resetFastTabs();
}

async function afterOpen(doc: rx.OpenedDocument): Promise<void> {
  resetDocumentState();
  openFile = doc.fileName;
  lastError = null;
  activeTool = "SELECT";
  markupList = null;
  selectedMarkupGuid = null;
  lastMarkupGuid = null;
  scales = [];
  if (engine) {
    rx.setAppearance(engine, APPEARANCE, sdkTrace);
    try { scales = await rx.readScales(engine, sdkTrace); } catch { /* reported in the trace */ }
  }
  $("dwgmeta").textContent = doc.fileName;
  tour?.complete("open");
  notify("ok", `<b>${esc(doc.fileName)} is open in the Canvas.</b> Choose <b>Link Drawing</b> to have `
    + "the engine read its blocks. Until then nothing is known about its contents.");
  renderAll();
}

async function openDocumentUrl(url: string): Promise<void> {
  const e = await ensureEngine();
  if (!e) return;
  try {
    await afterOpen(await rx.openUrl(e, url, sdkTrace));
  } catch (err) {
    lastError = rx.messageOf(err);
    notify("warn", `<b>Could not open ${esc(url)}.</b> ${esc(lastError)}`);
    renderAll();
  }
}

/** Opens the drawing that ships inside the page — same path as an upload. */
async function openSampleDrawing(): Promise<void> {
  await openDocumentFile(sampleDrawing());
}

async function openDocumentFile(file: File): Promise<void> {
  const e = await ensureEngine();
  if (!e) return;
  try {
    await afterOpen(await rx.openFile(e, file, sdkTrace));
  } catch (err) {
    lastError = rx.messageOf(err);
    notify("warn", `<b>Could not open ${esc(file.name)}.</b> ${esc(lastError)}`);
    renderAll();
  }
}

/* ---------------------------------------------------------------- reading */

async function linkDrawing(): Promise<void> {
  if (!engine || !openFile) {
    notify("warn", "<b>No document open.</b> Choose Open Drawing first.");
    return;
  }
  try {
    read = await rx.readBlocks(engine, sdkTrace);
    relink();

    if (read.attributedCount === 0) {
      notify("warn", `<b>${esc(openFile)} has no blocks carrying attributes.</b> The engine `
        + `reported ${read.blocks.length} block(s), none with <span class="mono">hasAttribute</span>. `
        + "Linking by block attribute is not possible on this file — nothing has been guessed.");
    } else if (match && match.matched.length === 0) {
      notify("warn", `<b>Nothing matched.</b> ${read.attributedCount} block(s) carry attributes, but no `
        + `value of <span class="mono">${esc(rule.attribute)}</span> matches the register. `
        + "Check the attribute name in Link Setup — the engine found: "
        + `<span class="mono">${esc(read.attributeNames.join(", ") || "none")}</span>.`);
    } else if (match) {
      tour?.complete("read");
      hostTrace(`match ${rule.attribute} against Asset.${rule.field} over ${assets.length} rows`);
      notify("ok", `<b>${match.matched.length} of ${match.carrying} tagged blocks linked.</b> `
        + `${match.unmatched.length} unresolved.`
        + (read.orphans.length
          ? ` <b>${read.orphans.length} attribute row(s) could not be tied to a block</b> — shown separately.`
          : ""));
    }
  } catch (err) {
    lastError = rx.messageOf(err);
    read = null;
    match = null;
    notify("warn", `<b>Reading the drawing failed.</b> ${esc(lastError)}`);
  }
  renderAll();
}

/** Where a newly created asset goes when the drawing does not say. */
function defaultSystemNo(): string | undefined {
  return assets.find((a) => a.level === "system")?.no;
}

function relink(): void {
  if (!read) { match = null; return; }
  const candidates: Candidate[] = read.blocks
    .filter((b) => b.attributes !== undefined)
    .map((b) => ({ index: b.index, name: b.name, attributes: b.attributes! }));
  match = runMatch(candidates, assets, rule, outOfScope);
}

/* ----------------------------------------------------------- the tracks */

function pickTrack(id: TrackId): void {
  track = id;
  capturingIsolation = false;
  capturingRedline = false;
  clearNotify();
  const def = TRACKS.find((t) => t.id === id)!;
  notify("info", `<b>${esc(def.title)}.</b> ${esc(def.blurb)} <i>${esc(def.today)}</i>`);
  renderAll();
}

/* --- 1. reconciliation ------------------------------------------------- */

/**
 * Both directions, which is the point: what is drawn but unregistered, and
 * what is registered but not drawn. A one-sided check passes a plant that is
 * missing half its equipment.
 */
function reconciliation(): Reconciliation | null {
  if (!read || !match) return null;
  const drawnTags = new Set(match.matched.map((m) => m.value.toLowerCase()));
  match.unmatched.forEach((u) => drawnTags.add(u.value.toLowerCase()));

  const blank = read.blocks.filter((b) => {
    if (!b.attributes) return false;
    const key = Object.keys(b.attributes)
      .find((k) => k.toLowerCase() === rule.attribute.toLowerCase());
    return key !== undefined && b.attributes[key].trim() === "";
  }).length;

  return {
    drawing: openFile ?? "—",
    matched: match.matched.map((m) => ({ tag: m.value, asset: m.asset })),
    onlyOnDrawing: match.unmatched.map((u) => ({ tag: u.value, suggestion: u.suggestion })),
    onlyInRegister: assets.filter((a) =>
      a.level === "equipment" && !drawnTags.has(a.tag.toLowerCase())),
    duplicates: match.duplicates,
    blank,
    unattributable: read.orphans.length
  };
}

function exportReconciliation(): void {
  const r = reconciliation();
  if (!r) return;
  const rows: string[][] = [["Finding", "Tag", "Asset No.", "Description", "Note"]];
  r.matched.forEach((m) => rows.push(["Matched", m.tag, m.asset.no, m.asset.description, ""]));
  r.onlyOnDrawing.forEach((u) => rows.push(["On drawing, not in register", u.tag, "", "",
    u.suggestion ? `near match: ${u.suggestion.tag} (${u.suggestion.no})` : ""]));
  r.onlyInRegister.forEach((a) => rows.push(["In register, not on drawing", a.tag, a.no, a.description, ""]));
  r.duplicates.forEach((t) => rows.push(["Duplicate tag", t, "", "", "same tag on more than one block"]));
  if (r.blank) rows.push(["Blank tag values", "", "", "", String(r.blank)]);
  if (r.unattributable) rows.push(["Unattributable attribute rows", "", "", "", String(r.unattributable)]);
  downloadCsv(rows, `${(openFile ?? "drawing").replace(/\.[^.]+$/, "")}-reconciliation.csv`);
  hostTrace(`exported reconciliation · ${rows.length - 1} finding(s)`);
}

/* --- 2. isolation ------------------------------------------------------ */

const ISOLATION_ACTIONS: IsolationAction[] = [
  "Close and lock", "Open and lock", "Drain", "Vent",
  "De-energise", "Blind", "Verify zero energy"
];

async function refreshIsolation(): Promise<void> {
  isolationPoints = isolationWo ? await host.listIsolation(isolationWo) : [];
}

/** Choose which job the isolation belongs to, creating one if there is none. */
async function ensureIsolationWorkOrder(): Promise<string | null> {
  if (isolationWo) return isolationWo;
  const withAnchor = workOrders.filter((w) => w.status !== "Finished");
  if (withAnchor.length > 0) {
    isolationWo = withAnchor[withAnchor.length - 1].no;
    await refreshIsolation();
    return isolationWo;
  }
  const linked = selected ? match?.matched.find((m) => m.value === selected) : undefined;
  const asset = linked?.asset ?? assets.find((a) => a.level === "equipment");
  if (!asset) return null;
  const wo = await host.createWorkOrder({
    assetNo: asset.no,
    description: `Isolation for work on ${asset.tag}`,
    status: "Open",
    priority: asset.criticality === "High" ? "High" : "Normal",
    originFile: openFile ?? undefined,
    originTag: linked?.value
  });
  workOrders = await host.listWorkOrders();
  hostTrace(`WorkOrder.Insert { "No.":"${wo.no}", "Asset No.":"${asset.no}" }`);
  isolationWo = wo.no;
  await refreshIsolation();
  return isolationWo;
}

async function toggleIsolationCapture(): Promise<void> {
  if (capturingIsolation) {
    capturingIsolation = false;
    if (engine) rx.clearTool(engine, sdkTrace);
    renderAll();
    return;
  }
  if (!engine || !openFile) {
    notify("warn", "<b>Open a drawing first.</b> An isolation point is a place, not a row.");
    return;
  }
  const wo = await ensureIsolationWorkOrder();
  if (!wo) { notify("warn", "<b>No asset to isolate.</b>"); return; }

  const ok = await rx.setTool(engine, "SHAPE_ELLIPSE", "annotation",
    { strokeColor: "#c4314b", strokeWidth: 3 }, sdkTrace);
  if (!ok) {
    notify("warn", "<b>The Canvas refused the markup tool.</b> Nothing was started.");
    return;
  }
  capturingIsolation = true;
  capturingRedline = false;
  notify("info", `<b>Marking isolation points for ${esc(wo)}.</b> Circle each valve or breaker that `
    + "has to be isolated, in the order it should be done. Every mark asks you what to do with it.");
  renderAll();
}

/** Called when a markup lands while isolation capture is on. */
function askIsolationPoint(guid: string): void {
  const tags = match?.matched.map((m) => m.value) ?? [];
  const ovl = $("ovl");
  ovl.hidden = false;
  ovl.classList.add("open");
  ovl.innerHTML = `<div class="dlg" role="dialog" aria-label="Isolation point" style="width:min(560px,100%)">
    <div class="dlg-h"><h2>Isolation point ${isolationPoints.length + 1}</h2><div class="sp"></div>
      <button class="dclose" data-x aria-label="Close">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>
    <div class="dlg-b">
      <p class="hint">Marked at <span class="mono">${esc(guid)}</span> ${chip("engine")}</p>
      <div class="dlgrow">
        <label>What is isolated<select id="iso-tag">
          ${tags.length
            ? tags.map((t) => `<option${t === selected ? " selected" : ""}>${esc(t)}</option>`).join("")
            : '<option value="">(no linked tags — run Link drawing)</option>'}
        </select></label>
        <label>Action<select id="iso-action">
          ${ISOLATION_ACTIONS.map((a) => `<option>${esc(a)}</option>`).join("")}
        </select></label>
      </div>
      <div class="dlgrow"><label>Note for the technician
        <input type="text" id="iso-note" placeholder="optional — e.g. lock and tag, key to permit box"></label></div>
      <p class="hint">The order you mark them in is the order they appear on the certificate.</p>
    </div>
    <div class="dlg-f"><button class="sbtn" data-x>Discard</button>
      <button class="sbtn pri" id="iso-save">Add to the isolation</button></div></div>`;

  ovl.querySelectorAll<HTMLElement>("[data-x]").forEach((b) =>
    b.addEventListener("click", closeOverlay));

  $("iso-save").addEventListener("click", () => void (async () => {
    if (!isolationWo) return;
    const tag = ($("iso-tag") as HTMLSelectElement).value;
    const point = await host.addIsolationPoint({
      workOrderNo: isolationWo,
      tag: tag || "(unnamed)",
      action: ($("iso-action") as HTMLSelectElement).value as IsolationAction,
      note: ($("iso-note") as HTMLInputElement).value.trim() || undefined,
      guid
    });
    await refreshIsolation();
    hostTrace(`IsolationPoint.Insert { "WO":"${isolationWo}", "Seq":${point.seq}, "Tag":"${point.tag}", "Markup":"${guid}" }`);
    if (engine) rx.writeMarkupProps(engine, guid, { text: `${point.seq}. ${point.action}` }, sdkTrace);
    closeOverlay();
    tour?.complete("act");
    renderAll();
  })());
}

async function changeIsolationVerified(id: string, verified: boolean): Promise<void> {
  await host.setIsolationVerified(id, verified);
  await refreshIsolation();
  renderAll();
}

async function removeIsolation(id: string): Promise<void> {
  await host.removeIsolationPoint(id);
  await refreshIsolation();
  renderAll();
}

function showIsolationCertificate(): void {
  const wo = workOrders.find((w) => w.no === isolationWo);
  if (!wo) return;
  const ovl = $("ovl");
  ovl.hidden = false;
  ovl.classList.add("open");
  ovl.innerHTML = isolationCertificate(
    wo, assets.find((a) => a.no === wo.assetNo), isolationPoints, openFile ?? "—");
  ovl.querySelectorAll<HTMLElement>("[data-x]").forEach((b) =>
    b.addEventListener("click", closeOverlay));
}

/* --- 3. red-line ------------------------------------------------------- */

async function toggleRedlineCapture(): Promise<void> {
  if (capturingRedline) {
    capturingRedline = false;
    if (engine) rx.clearTool(engine, sdkTrace);
    renderAll();
    return;
  }
  if (!engine || !openFile) {
    notify("warn", "<b>Open a drawing first.</b>");
    return;
  }
  const ok = await rx.setTool(engine, "SHAPE_CLOUD", "annotation",
    { strokeColor: "#986f0b", strokeWidth: 2 }, sdkTrace);
  if (!ok) {
    notify("warn", "<b>The Canvas refused the cloud tool.</b> Nothing was started.");
    return;
  }
  capturingRedline = true;
  capturingIsolation = false;
  notify("info", "<b>Red-line mode.</b> Cloud whatever does not match the plant. Each cloud becomes "
    + "a change record with the mark-up attached.");
  renderAll();
}

const CHANGE_KINDS: ChangeRecord["kind"][] = [
  "Not on the drawing", "On the drawing, not in the plant",
  "Different specification", "Different position", "Tag mismatch"
];

function askRedline(guid: string): void {
  const tags = match?.matched.map((m) => m.value) ?? [];
  const ovl = $("ovl");
  ovl.hidden = false;
  ovl.classList.add("open");
  ovl.innerHTML = `<div class="dlg" role="dialog" aria-label="Red-line" style="width:min(580px,100%)">
    <div class="dlg-h"><h2>Raise a change</h2><div class="sp"></div>
      <button class="dclose" data-x aria-label="Close">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>
    <div class="dlg-b">
      <p class="hint">Marked at <span class="mono">${esc(guid)}</span> ${chip("engine")}</p>
      <div class="dlgrow">
        <label>What is wrong<select id="rl-kind">
          ${CHANGE_KINDS.map((k) => `<option>${esc(k)}</option>`).join("")}</select></label>
        <label>Nearest tag<select id="rl-tag">
          <option value="">(none)</option>
          ${tags.map((t) => `<option${t === selected ? " selected" : ""}>${esc(t)}</option>`).join("")}
        </select></label>
      </div>
      <div class="dlgrow"><label>What the field found
        <input type="text" id="rl-desc" placeholder="e.g. a second drain valve fitted downstream"></label></div>
      <div class="dlgrow"><label>Raised by
        <input type="text" id="rl-by" value="Maintenance planner"></label></div>
    </div>
    <div class="dlg-f"><button class="sbtn" data-x>Discard</button>
      <button class="sbtn pri" id="rl-save">Raise the change</button></div></div>`;

  ovl.querySelectorAll<HTMLElement>("[data-x]").forEach((b) =>
    b.addEventListener("click", closeOverlay));

  $("rl-save").addEventListener("click", () => void (async () => {
    const desc = ($("rl-desc") as HTMLInputElement).value.trim();
    if (!desc) { notify("warn", "<b>Say what the field found.</b>"); return; }
    const created = await host.createChange({
      drawing: openFile ?? "—",
      guid,
      tag: ($("rl-tag") as HTMLSelectElement).value || undefined,
      kind: ($("rl-kind") as HTMLSelectElement).value as ChangeRecord["kind"],
      description: desc,
      raisedBy: ($("rl-by") as HTMLInputElement).value.trim() || "Unknown"
    });
    changes = await host.listChanges();
    hostTrace(`ChangeRecord.Insert { "No.":"${created.no}", "Markup":"${guid}" }`);
    if (engine) rx.writeMarkupProps(engine, guid, { text: created.no }, sdkTrace);
    closeOverlay();
    tour?.complete("act");
    notify("ok", `<b>${esc(created.no)} raised.</b> It is on the <b>Changes</b> page with the mark-up attached.`);
    renderAll();
  })());
}

async function changeStatus(no: string, status: string): Promise<void> {
  await host.setChangeStatus(no, status as ChangeRecord["status"]);
  changes = await host.listChanges();
  hostTrace(`ChangeRecord.Modify { "No.":"${no}", "Status":"${status}" }`);
  renderHostView();
}

/* ------------------------------------------------- tools, style and scale */

/** Markup appearance the host chooses — the Canvas defaults are heavier than a
 *  host application wants, so the host sets its own on connect. */
const APPEARANCE = { strokeColor: "#c4314b", textColor: "#6e1b28", lineWidth: 2, transparency: 0 };
let activeTool = "SELECT";
let scales: rx.ScaleInfo[] = [];

function currentScaleLabel(): string {
  const sel = scales.find((s) => s.selected) ?? scales[0];
  return sel ? `${sel.label}` : "not set";
}

async function pickTool(action: string, group: string | undefined): Promise<void> {
  if (!engine) return;
  if (action === "SELECT") {
    rx.clearTool(engine, sdkTrace);
    activeTool = "SELECT";
    renderToolbar();
    return;
  }
  const ok = await rx.setTool(
    engine, action as rx.ToolAction, (group ?? "annotation") as rx.ToolGroup,
    { strokeColor: APPEARANCE.strokeColor, strokeWidth: APPEARANCE.lineWidth }, sdkTrace);
  if (!ok) {
    notify("warn", `<b>The Canvas refused ${esc(action)}.</b> The tool was not activated — `
      + "nothing changed on the drawing.");
    return;
  }
  activeTool = action;
  renderToolbar();
  if (group === "measurement" && scales.length === 0) {
    notify("info", "<b>No scale is set on this drawing.</b> Measurements will be in drawing units "
      + "until a scale is set. Use <b>Scale</b> to set one.");
  }
}

function renderToolbar(): void {
  const enabled = Boolean(engine && openFile);
  document.querySelectorAll<HTMLButtonElement>(".cvtool").forEach((b) => {
    b.disabled = !enabled;
    if (b.dataset.act) b.setAttribute("aria-pressed", String(b.dataset.act === activeTool));
  });
  $("scalechip").textContent = currentScaleLabel();
}

function openStyleDialog(): void {
  const colours = ["#c4314b", "#0078d4", "#107c10", "#986f0b", "#5c2e91", "#252423"];
  const ovl = $("ovl");
  ovl.hidden = false;
  ovl.classList.add("open");
  ovl.innerHTML = `<div class="dlg" role="dialog" aria-label="Markup style" style="width:min(480px,100%)">
    <div class="dlg-h"><h2>Markup style</h2>${chip("engine")}<div class="sp"></div>
      <button class="dclose" data-x aria-label="Close">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>
    <div class="dlg-b">
      <p class="hint">Applied through <span class="mono">styles.setGlobalAppearance()</span> — it
        governs every markup drawn from now on. A host application is entitled to its own defaults
        rather than the Canvas ones.</p>
      <label style="font-size:12px;color:var(--ink-2)">Colour</label>
      <div class="swatches">${colours.map((c) => `<button class="sw-btn" data-colour="${c}"
        style="background:${c}" aria-pressed="${c === APPEARANCE.strokeColor}"
        aria-label="${c}"></button>`).join("")}</div>
      <div class="dlgrow"><label>Line width
        <input type="number" id="st-width" min="1" max="8" step="1" value="${APPEARANCE.lineWidth}"></label>
        <label>Transparency (0–100)
        <input type="number" id="st-alpha" min="0" max="100" step="5" value="${APPEARANCE.transparency}"></label>
      </div>
    </div>
    <div class="dlg-f"><button class="sbtn" data-x>Cancel</button>
      <button class="sbtn pri" id="st-save">Apply</button></div></div>`;

  ovl.querySelectorAll<HTMLElement>("[data-x]").forEach((b) => b.addEventListener("click", closeOverlay));
  ovl.querySelectorAll<HTMLButtonElement>("[data-colour]").forEach((b) =>
    b.addEventListener("click", () => {
      APPEARANCE.strokeColor = b.dataset.colour!;
      ovl.querySelectorAll<HTMLButtonElement>("[data-colour]").forEach((o) =>
        o.setAttribute("aria-pressed", String(o === b)));
    }));
  $("st-save").addEventListener("click", () => {
    APPEARANCE.lineWidth = Number(($("st-width") as HTMLInputElement).value) || 2;
    APPEARANCE.transparency = Number(($("st-alpha") as HTMLInputElement).value) || 0;
    if (engine) rx.setAppearance(engine, APPEARANCE, sdkTrace);
    closeOverlay();
    notify("ok", "<b>Markup style applied.</b> It affects markups drawn from now on.");
  });
}

/* --------------------------------------------------------- scale dialog */

/** Ratios a drawing office actually uses. Anything else goes in the custom field. */
const COMMON_SCALES = ["1:1", "1:5", "1:10", "1:20", "1:25", "1:50", "1:100", "1:200", "1:500", "1:1000"];

async function openScaleDialog(): Promise<void> {
  if (!engine) return;
  try { scales = await rx.readScales(engine, sdkTrace); } catch { /* reported in the trace */ }

  const ovl = $("ovl");
  ovl.hidden = false;
  ovl.classList.add("open");
  ovl.innerHTML = `<div class="dlg" role="dialog" aria-label="Drawing scale" style="width:min(620px,100%)">
    <div class="dlg-h"><h2>Drawing scale</h2>${chip("engine")}<div class="sp"></div>
      <button class="dclose" data-x aria-label="Close">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>
    <div class="dlg-b">
      <div id="sc-list"></div>
      <h3 style="font-size:14px;margin:18px 0 6px">Set the scale</h3>
      <p class="hint">Written straight to the engine with
        <span class="mono">measurements.scale.add()</span>, then read back with
        <span class="mono">scale.get()</span> — the table above shows what the engine actually
        stored, not what was sent.</p>
      <div class="dlgrow">
        <label>Ratio<select id="sc-ratio">
          ${COMMON_SCALES.map((r) => `<option${r === "1:100" ? " selected" : ""}>${r}</option>`).join("")}
          <option value="custom">Custom…</option></select></label>
        <label>Unit<select id="sc-unit">
          <option>Millimeter</option><option>Centimeter</option>
          <option selected>Meter</option><option>Kilometer</option></select></label>
        <label>Decimals<input type="number" id="sc-prec" min="0" max="4" value="2"></label>
      </div>
      <div class="dlgrow" id="sc-customrow" style="display:none">
        <label>Custom ratio (1:n)
          <input type="text" id="sc-custom" placeholder="e.g. 1:75" spellcheck="false"></label>
      </div>
      <div id="sc-result" class="hint"></div>
    </div>
    <div class="dlg-f"><button class="sbtn" data-x>Close</button>
      <button class="sbtn pri" id="sc-set">Set scale</button></div></div>`;

  ovl.querySelectorAll<HTMLElement>("[data-x]").forEach((b) => b.addEventListener("click", closeOverlay));
  renderScaleList();

  const ratio = $("sc-ratio") as HTMLSelectElement;
  ratio.addEventListener("change", () => {
    $("sc-customrow").style.display = ratio.value === "custom" ? "" : "none";
  });

  $("sc-set").addEventListener("click", () => void (async () => {
    if (!engine) return;
    const chosen = ratio.value === "custom"
      ? ($("sc-custom") as HTMLInputElement).value.trim()
      : ratio.value;
    if (!/^\d+(\.\d+)?\s*:\s*\d+(\.\d+)?$/.test(chosen)) {
      notify("warn", "<b>A scale looks like 1:100.</b> Give it as ratio:ratio.");
      return;
    }
    const label = chosen.replace(/\s+/g, "");
    const unit = ($("sc-unit") as HTMLSelectElement).value as rx.MeasurementScaleMetricUnit;
    const precision = Number(($("sc-prec") as HTMLInputElement).value) || 2;

    rx.addScale(engine, label, label, unit, precision, sdkTrace);
    // read it back rather than assume it took
    try {
      scales = await rx.readScales(engine, sdkTrace);
    } catch (err) {
      $("sc-result").innerHTML = `<span style="color:var(--red)">${esc(rx.messageOf(err))}</span>`;
      return;
    }
    renderScaleList();
    renderToolbar();

    const landed = scales.find((sc) => sc.label.replace(/\s+/g, "") === label);
    if (landed) {
      notify("ok", `<b>Scale set: ${esc(landed.label)}</b> in ${esc(landed.unit || unit)}. `
        + "Measurements now report real units.");
      closeOverlay();
    } else {
      $("sc-result").innerHTML = `<span style="color:var(--amber)">The engine accepted the call but
        did not report <b>${esc(label)}</b> back in its scale list. Nothing has been assumed —
        the table above is what it actually holds.</span>`;
    }
  })());
}

function renderScaleList(): void {
  const el = document.getElementById("sc-list");
  if (!el) return;
  el.innerHTML = scales.length === 0
    ? `<p class="hint">The engine reports no scale for this document. Measurements are in drawing
        units until one is set.</p>`
    : `<table class="hv"><thead><tr><th>Scale ${chip("engine")}</th><th>Value</th><th>Unit</th>
        <th>Decimals</th><th>In use</th></tr></thead><tbody>`
      + scales.map((s) => `<tr>
          <td>${esc(s.label)}</td><td class="no">${esc(s.value)}</td><td>${esc(s.unit)}</td>
          <td class="no">${s.precision}</td>
          <td>${s.selected ? '<span class="badge ok">selected</span>' : ""}</td></tr>`).join("")
      + "</tbody></table>";
}

/* ------------------------------------------------ linking a markup to a record */

let markupList: rx.MarkupInventory | null = null;

/** Refresh the inventory without stealing the panel — used after a Canvas click. */
async function refreshMarkupsQuietly(): Promise<void> {
  if (!engine) return;
  try {
    markupList = await rx.readMarkups(engine, sdkTrace);
    if (selectedMarkupGuid) {
      const it = markupList.items.find((m) => m.guid === selectedMarkupGuid);
      if (it && typeof it.Tool === "string") selectedMarkupTool = it.Tool;
    }
    renderAll();
  } catch { /* reported in the trace */ }
}

async function refreshMarkups(): Promise<void> {
  if (!engine) { markupList = null; return; }
  try {
    markupList = await rx.readMarkups(engine, sdkTrace);
  } catch (err) {
    markupList = null;
    notify("warn", `<b>Could not read markups.</b> ${esc(rx.messageOf(err))}`);
  }
  renderAll();
}

/** The markups the Canvas currently holds, with what the host has linked them to. */
function renderMarkupTab(): string {
  if (!engine || !openFile) {
    return '<div class="emptypart" style="padding:14px 0">No drawing open.</div>';
  }
  if (!markupList) {
    return `<div class="emptypart" style="padding:14px 0">Not read yet.
      <div style="margin-top:10px"><button class="sbtn" data-mk="refresh">Read markups</button></div></div>`;
  }
  const linkedBy = new Map<string, string>();
  anchors.forEach((g, tag) => linkedBy.set(g, tag));

  if (markupList.count === 0) {
    return `<div class="emptypart" style="padding:14px 0">The Canvas holds no markups on this
      document.<div style="margin-top:10px"><button class="sbtn" data-mk="refresh">Read again</button></div></div>`;
  }
  return markupList.items.map((it) => {
    const guid = typeof it.guid === "string" ? it.guid : "";
    const tool = typeof it.Tool === "string" ? it.Tool : it.isMeasure ? "measurement" : "markup";
    const tag = guid ? linkedBy.get(guid) : undefined;
    return `<div class="mkrow">
      <div style="min-width:0;flex:1">
        <div class="t">${esc(tool)}${tag ? ` → <span class="mono">${esc(tag)}</span>` : ""}</div>
        <div class="g">${esc(guid || "(no guid)")}</div>
      </div>
      ${guid ? `<button class="sbtn" data-mk="select" data-guid="${esc(guid)}">Show</button>
                <button class="sbtn" data-mk="link" data-guid="${esc(guid)}">
                  ${tag ? "Relink" : "Link"}</button>
                <button class="sbtn pri" data-mk="wo" data-guid="${esc(guid)}"
                  data-tool="${esc(tool)}">Work order</button>` : ""}
    </div>`;
  }).join("")
    + `<div style="margin-top:10px"><button class="sbtn" data-mk="refresh">Read again</button></div>`;
}

function bindMarkupTab(root: HTMLElement): void {
  root.querySelectorAll<HTMLButtonElement>("[data-mk]").forEach((b) =>
    b.addEventListener("click", () => {
      const what = b.dataset.mk;
      if (what === "refresh") { void refreshMarkups(); return; }
      const guid = b.dataset.guid!;
      if (what === "select" && engine) { rx.selectMarkup(engine, guid, sdkTrace); return; }
      if (what === "link") { openLinkMarkup(guid); return; }
      if (what === "wo") openWorkOrderFromMarkup(guid, b.dataset.tool);
    }));
}

/**
 * The flow that matters: a markup on the drawing becomes a record in the host
 * system. The markup already exists and is real — this dialog only collects the
 * information ABOUT it that the host system needs, and stores the guid so the
 * record can find its way back to the spot.
 */
function openWorkOrderFromMarkup(guid: string, tool?: string): void {
  if (assets.length === 0) {
    notify("warn", "<b>No assets in the register.</b> Load one under Link Setup first.");
    return;
  }
  const linkedTag = [...anchors.entries()].find(([, g]) => g === guid)?.[0];
  const tagFromSelection = selected && match?.matched.some((m) => m.value === selected)
    ? selected : undefined;
  const tag = linkedTag ?? tagFromSelection;
  const asset = tag ? match?.matched.find((m) => m.value === tag)?.asset : undefined;

  const ovl = $("ovl");
  ovl.hidden = false;
  ovl.classList.add("open");
  ovl.innerHTML = `<div class="dlg" role="dialog" aria-label="Work order from markup"
      style="width:min(660px,100%)">
    <div class="dlg-h"><h2>Work order from this markup</h2><div class="sp"></div>
      <button class="dclose" data-x aria-label="Close">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>
    <div class="dlg-b">
      <div class="hv-note" style="margin-bottom:14px">
        <div><b>${esc(tool ?? "Markup")}</b> ${chip("engine")}
          <div class="mono" style="font-size:11px;color:var(--ink-2);margin-top:3px">${esc(guid)}</div>
          ${tag ? `<div style="margin-top:5px">on tag <span class="mono">${esc(tag)}</span></div>` : ""}
        </div>
      </div>
      <div class="dlgrow">
        <label>Asset ${chip("host")}<select id="mw-asset">${assets.map((a) =>
          `<option value="${esc(a.no)}"${asset && a.no === asset.no ? " selected" : ""}>`
          + `${esc(a.no)} · ${esc(a.description)}</option>`).join("")}</select></label>
        <label>Priority<select id="mw-prio">
          <option>Normal</option><option>High</option><option>Low</option></select></label>
      </div>
      <div class="dlgrow"><label>What needs doing
        <input type="text" id="mw-desc" spellcheck="false"
          value="${esc(tag ? `Attend to ${tag} — marked up on ${openFile ?? "the drawing"}` : "")}"
          placeholder="Describe the finding you marked up"></label></div>
      <div class="dlgrow"><label>Note kept with the markup
        <input type="text" id="mw-note" spellcheck="false"
          placeholder="optional — written onto the markup in the Canvas"></label></div>
      <label class="wo-anchor"><input type="checkbox" id="mw-stamp" checked>
        <span>Stamp the work order number onto the markup
          (<span class="mono">styles.setAnnotationProperties</span>) so the drawing shows it too</span></label>
      <p class="hint">The order is a ${chip("host")} record. The only thing crossing from the drawing
        is this guid — which is what lets <b>Show on drawing</b> take you back to the exact spot.</p>
    </div>
    <div class="dlg-f"><button class="sbtn" data-x>Cancel</button>
      <button class="sbtn pri" id="mw-save">Create work order</button></div></div>`;

  ovl.querySelectorAll<HTMLElement>("[data-x]").forEach((b) => b.addEventListener("click", closeOverlay));

  $("mw-save").addEventListener("click", () => void (async () => {
    const assetNo = ($("mw-asset") as HTMLSelectElement).value;
    const desc = ($("mw-desc") as HTMLInputElement).value.trim();
    if (!desc) { notify("warn", "<b>A work order needs a description.</b>"); return; }
    const note = ($("mw-note") as HTMLInputElement).value.trim();

    const wo = await host.createWorkOrder({
      assetNo,
      description: desc,
      status: "Open",
      priority: ($("mw-prio") as HTMLSelectElement).value as WorkOrder["priority"],
      anchorGuid: guid,
      originFile: openFile ?? undefined,
      originTag: tag
    });
    workOrders = await host.listWorkOrders();
    if (tag) anchors.set(tag, guid);
    tour?.complete("act");
    hostTrace(`WorkOrder.Insert { "No.":"${wo.no}", "Asset No.":"${assetNo}", "Anchor GUID":"${guid}" }`);

    if (engine && (document.getElementById("mw-stamp") as HTMLInputElement).checked) {
      const label = note ? `${wo.no} · ${note}` : wo.no;
      rx.writeMarkupProps(engine, guid, { text: label }, sdkTrace);
    }
    closeOverlay();
    notify("ok", `<b>${esc(wo.no)} created from the markup.</b> `
      + `It is on the <b>Work Orders</b> page, and <b>Raised from</b> takes you back to this spot.`);
    await refreshMarkups();
  })());
}

/** Attach an existing markup to a tag the engine already read. */
function openLinkMarkup(guid: string): void {
  const linkable = match?.matched ?? [];
  if (linkable.length === 0) {
    notify("warn", "<b>No linked tags to attach it to.</b> Run Link Drawing first.");
    return;
  }
  const ovl = $("ovl");
  ovl.hidden = false;
  ovl.classList.add("open");
  ovl.innerHTML = `<div class="dlg" role="dialog" aria-label="Link markup" style="width:min(560px,100%)">
    <div class="dlg-h"><h2>Link this markup to a record</h2><div class="sp"></div>
      <button class="dclose" data-x aria-label="Close">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>
    <div class="dlg-b">
      <p class="hint">Markup <span class="mono">${esc(guid)}</span> ${chip("engine")}</p>
      <div class="dlgrow"><label>Attach to tag
        <select id="lm-tag">${linkable.map((m) =>
          `<option value="${esc(m.value)}">${esc(m.value)} · ${esc(m.asset.no)} — ${esc(m.asset.description)}</option>`
        ).join("")}</select></label></div>
      <label class="wo-anchor"><input type="checkbox" id="lm-stamp" checked>
        <span>Write the asset number onto the markup in the Canvas
        (<span class="mono">styles.setAnnotationProperties</span>)</span></label>
      <p class="hint">The host stores the guid against its own record. Nothing about the drawing is
        copied into the host system, and nothing about the record is copied into the drawing except
        the label, if you ask for it.</p>
    </div>
    <div class="dlg-f"><button class="sbtn" data-x>Cancel</button>
      <button class="sbtn pri" id="lm-save">Link</button></div></div>`;

  ovl.querySelectorAll<HTMLElement>("[data-x]").forEach((b) => b.addEventListener("click", closeOverlay));
  $("lm-save").addEventListener("click", () => {
    const tag = ($("lm-tag") as HTMLSelectElement).value;
    const asset = linkable.find((m) => m.value === tag)?.asset;
    anchors.set(tag, guid);
    hostTrace(`DrawingLink.Modify { "Tag":"${tag}", "Anchor GUID":"${guid}" }`);
    if (engine && asset && (document.getElementById("lm-stamp") as HTMLInputElement).checked) {
      rx.writeMarkupProps(engine, guid, { text: `${asset.no} · ${tag}` }, sdkTrace);
    }
    selected = tag;
    closeOverlay();
    notify("ok", `<b>Markup linked to ${esc(tag)}.</b> The guid is stored on the host record.`);
    renderAll();
  });
}

/* ------------------------------------------------------------ work orders */

async function raiseWorkOrder(tag: string, guid: string): Promise<void> {
  const asset = match?.matched.find((m) => m.value === tag)?.asset;
  if (!asset) return;
  const wo = await host.createWorkOrder({
    assetNo: asset.no,
    description: `Raised from drawing ${openFile ?? ""} at ${tag}`,
    status: "Open",
    priority: asset.criticality === "High" ? "High" : "Normal",
    anchorGuid: guid,
    originFile: openFile ?? undefined,
    originTag: tag
  });
  workOrders = await host.listWorkOrders();
  hostTrace(`WorkOrder.Insert { "No.":"${wo.no}", "Asset No.":"${asset.no}", "Anchor GUID":"${guid}" }`);
  notify("ok", `<b>${esc(wo.no)} created</b> on ${esc(asset.no)} and anchored to the markup. `
    + `It is on the <b>Work Orders</b> page now — the guid is the only thing pointing at the Canvas.`);
  renderAll();
}

async function startAnchorMarkup(tag: string): Promise<void> {
  if (!engine) {
    notify("warn", "<b>No Canvas connected.</b> The work order exists either way — an anchor can be "
      + "added later by selecting the tag and choosing Anchor a markup.");
    return;
  }
  pendingAnchorTag = tag;
  const ok = await rx.setTool(engine, "SHAPE_ELLIPSE", "annotation",
    { strokeColor: APPEARANCE.strokeColor, strokeWidth: APPEARANCE.lineWidth }, sdkTrace);
  if (!ok) {
    pendingAnchorTag = null;
    notify("warn", "<b>The Canvas refused the annotation tool.</b> No markup was started — the work "
      + "order is unaffected, it simply has no anchor.");
    return;
  }
  notify("info", `<b>Draw on the drawing to anchor ${esc(tag)}.</b> The guid the Canvas returns is `
    + "what gets stored on the host record.");
}

/**
 * Raising a work order is a HOST action. It must not depend on the Canvas
 * answering — the markup anchor is an optional extra, added afterwards.
 */
function openNewWorkOrder(): void {
  if (assets.length === 0) {
    notify("warn", "<b>No assets in the register.</b> Load one under Link Setup first.");
    return;
  }
  const linked = selected ? match?.matched.find((m) => m.value === selected) : undefined;
  const prefill = linked?.asset.no ?? assets[0].no;
  const canAnchor = Boolean(engine && openFile && linked);

  const ovl = $("ovl");
  ovl.hidden = false;
  ovl.classList.add("open");
  ovl.innerHTML = `<div class="dlg" role="dialog" aria-label="New work order" style="width:min(640px,100%)">
    <div class="dlg-h"><h2>New work order</h2>${chip("host")}<div class="sp"></div>
      <button class="dclose" data-x aria-label="Close">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>
    <div class="dlg-b">
      <div class="dlgrow">
        <label>Asset<select id="wo-asset">${assets
          .map((a) => `<option value="${esc(a.no)}"${a.no === prefill ? " selected" : ""}>`
            + `${esc(a.no)} · ${esc(a.description)}</option>`).join("")}</select></label>
        <label>Priority<select id="wo-prio">
          <option>Normal</option><option>High</option><option>Low</option></select></label>
      </div>
      <div class="dlgrow"><label>Description
        <input type="text" id="wo-desc" value="${esc(linked
          ? `Inspect ${linked.value} — raised from ${openFile ?? "the drawing"}`
          : "")}" placeholder="What needs doing"></label></div>
      ${lastMarkupGuid
        ? `<label class="wo-anchor"><input type="checkbox" id="wo-uselast" checked>
             <span>Attach the markup you just drew${lastMarkupTool ? ` (${esc(lastMarkupTool)})` : ""}
             <span class="mono" style="display:block;font-size:11px;color:var(--ink-2)">${esc(lastMarkupGuid)}</span>
             </span></label>`
        : ""}
      ${linked
        ? `<label class="wo-anchor"><input type="checkbox" id="wo-anchor"${canAnchor && !lastMarkupGuid ? " checked" : ""}${canAnchor ? "" : " disabled"}>
             <span>Draw a new markup on <b>${esc(linked.value)}</b> after creating
             ${canAnchor ? "" : "<i>— unavailable: no drawing open in a connected Canvas</i>"}</span></label>`
        : `<p class="hint">No linked tag is selected, so this order gets no tag reference.
             Select a linked tag on the Assets page first if you want one.</p>`}
      <p class="hint">This writes to the host's Work Order table. The Canvas is not involved unless
        you ask for an anchor.</p>
    </div>
    <div class="dlg-f"><button class="sbtn" data-x>Cancel</button>
      <button class="sbtn pri" id="wo-save">Create</button></div></div>`;

  ovl.querySelectorAll<HTMLElement>("[data-x]").forEach((b) =>
    b.addEventListener("click", closeOverlay));

  $("wo-save").addEventListener("click", () => void (async () => {
    const assetNo = ($("wo-asset") as HTMLSelectElement).value;
    const desc = ($("wo-desc") as HTMLInputElement).value.trim();
    if (!desc) { notify("warn", "<b>A work order needs a description.</b>"); return; }
    const wantAnchor = (document.getElementById("wo-anchor") as HTMLInputElement | null)?.checked === true;
    const useLast = (document.getElementById("wo-uselast") as HTMLInputElement | null)?.checked === true;
    const attach = useLast && lastMarkupGuid ? lastMarkupGuid : undefined;

    const wo = await host.createWorkOrder({
      assetNo,
      description: desc,
      status: "Open",
      priority: ($("wo-prio") as HTMLSelectElement).value as WorkOrder["priority"],
      anchorGuid: attach,
      originFile: linked || attach ? openFile ?? undefined : undefined,
      originTag: linked ? linked.value : undefined
    });
    if (attach) {
      lastMarkupGuid = null;
      lastMarkupTool = undefined;
      if (linked) anchors.set(linked.value, attach);
      if (engine) rx.writeMarkupProps(engine, attach, { text: wo.no }, sdkTrace);
    }
    workOrders = await host.listWorkOrders();
    hostTrace(`WorkOrder.Insert { "No.":"${wo.no}", "Asset No.":"${assetNo}" }`);
    closeOverlay();

    if (wantAnchor && linked && !attach) {
      pendingAnchorWorkOrder = wo.no;
      await startAnchorMarkup(linked.value);
    } else {
      notify("ok", `<b>${esc(wo.no)} created</b> on ${esc(assetNo)}. `
        + "It is on the <b>Work Orders</b> page.");
    }
    renderAll();
  })());
}

/* -------------------------------------------------------------- rendering */

function renderAll(): void {
  renderChrome();
  if (view === "assets") {
    renderCanvasArea();
    renderList();
    renderFactBox();
    renderActions();
    bindFastTabs();
  } else {
    renderHostView();
  }
}

/* --------------------------------------------------------------- the router */

function renderChrome(): void {
  const t = VIEW_TITLES[view];
  $("pagetitle").textContent = t.title;
  $("crumb").innerHTML = view === "assets"
    ? `<a>Assets</a><span>&rsaquo;</span><span>${esc(t.title)}</span>`
    : `<a data-goto="assets">Assets</a><span>&rsaquo;</span><span>${esc(t.crumb)}</span>`;
  $("crumb").querySelector<HTMLElement>("[data-goto]")
    ?.addEventListener("click", () => setView("assets"));
  document.body.classList.toggle("host-page", view !== "assets");
  $("hostview").classList.toggle("on", view !== "assets");
  document.querySelectorAll<HTMLButtonElement>(".navitem").forEach((b) =>
    b.classList.toggle("on", b.dataset.view === view));
}

function setView(next: ViewName): void {
  view = next;
  clearNotify();
  renderAll();
}

function hostData(): HostData {
  return {
    assets, workOrders, maintenance, requests: [], host,
    woStatusFilter, woSearch, maintenanceAsset
  };
}

function renderHostView(): void {
  const el = $("hostview");
  const d = hostData();

  if (view === "workorders") el.innerHTML = renderWorkOrders(d);
  else if (view === "changes") el.innerHTML = renderChanges(changes);
  else el.innerHTML = renderMaintenance(d);

  el.querySelectorAll<HTMLButtonElement>("[data-chg]").forEach((b) =>
    b.addEventListener("click", () => void changeStatus(b.dataset.chg!, b.dataset.to!)));
  el.querySelectorAll<HTMLElement>("[data-chg-show]").forEach((b) =>
    b.addEventListener("click", () => showOnDrawing(b.dataset.chgTag ?? "", b.dataset.chgShow)));

  // work orders
  el.querySelectorAll<HTMLButtonElement>("[data-wo]").forEach((b) =>
    b.addEventListener("click", () =>
      void changeWorkOrder(b.dataset.wo!, b.dataset.to as WorkOrderStatus)));
  el.querySelectorAll<HTMLElement>("[data-showtag]").forEach((p) =>
    p.addEventListener("click", () => showOnDrawing(p.dataset.showtag!, p.dataset.guid || undefined)));

  const filter = document.getElementById("wo-filter") as HTMLSelectElement | null;
  filter?.addEventListener("change", () => {
    woStatusFilter = filter.value as "all" | WorkOrderStatus;
    renderHostView();
  });
  const search = document.getElementById("wo-search") as HTMLInputElement | null;
  search?.addEventListener("input", () => {
    woSearch = search.value;
    const at = search.selectionStart;
    renderHostView();
    const again = document.getElementById("wo-search") as HTMLInputElement | null;
    if (again) { again.focus(); again.setSelectionRange(at ?? 0, at ?? 0); }
  });
  document.getElementById("wo-export")?.addEventListener("click", exportWorkOrders);

  // maintenance
  const mn = document.getElementById("mn-asset") as HTMLSelectElement | null;
  mn?.addEventListener("change", () => { maintenanceAsset = mn.value; renderHostView(); });

  // requests
}

async function changeWorkOrder(no: string, status: WorkOrderStatus): Promise<void> {
  const wo = await host.setWorkOrderStatus(no, status);
  if (!wo) return;
  workOrders = await host.listWorkOrders();
  maintenance = await host.listMaintenance();
  hostTrace(`WorkOrder.Modify { "No.":"${no}", "Status":"${status}" }`);
  if (status === "Finished") {
    hostTrace(`MaintenanceEntry.Insert { "Asset No.":"${wo.assetNo}", "Work Order":"${no}" }`);
  }
  renderHostView();
}


/** Jump back to the drawing and put the Canvas on the markup this record owns. */
function showOnDrawing(tag: string, guid: string | undefined): void {
  view = "assets";
  renderChrome();
  if (!read || !match) {
    notify("warn", `<b>${esc(tag)} is stored on that record, but no drawing is open.</b> `
      + "Open the drawing and run Link Drawing to place it again — nothing is shown for a tag "
      + "the engine has not read.");
    renderAll();
    return;
  }
  selected = tag;
  if (guid && engine) rx.selectMarkup(engine, guid, sdkTrace);
  renderAll();
}


function exportWorkOrders(): void {
  const rows = [
    ["No.", "Asset No.", "Description", "Status", "Priority", "Created", "Finished",
     "Origin file", "Origin tag", "Anchor GUID"],
    ...workOrders.map((w) => [w.no, w.assetNo, w.description, w.status, w.priority, w.created,
      w.finished ?? "", w.originFile ?? "", w.originTag ?? "", w.anchorGuid ?? ""])
  ];
  downloadCsv(rows, "work-orders.csv");
  hostTrace(`exported ${workOrders.length} work order(s)`);
}

function downloadCsv(rows: string[][], name: string): void {
  const csv = rows.map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(",")).join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}

function renderActions(): void {
  const open = Boolean(engine && openFile);
  ($("a-link") as HTMLButtonElement).disabled = !open;
  ($("a-markup") as HTMLButtonElement).disabled = !open || !read;
  ($("a-excel") as HTMLButtonElement).disabled = !read;
  // A work order is a host record: it can always be raised, with or without a drawing.
  ($("a-newwo") as HTMLButtonElement).disabled = assets.length === 0;
  renderToolbar();
  $("cue-ok").textContent = match ? String(match.matched.length) : "—";
  $("cue-un").textContent = match ? String(match.unmatched.length) : "—";
}

/* --------------------------------------------------------- the asset tree */

/** Which branches the user has collapsed. Survives re-renders. */
const collapsed = new Set<string>();

/**
 * The left panel is the host's functional hierarchy — site → system →
 * equipment — with what the engine read off the drawing folded into it.
 * A flat list would be easier to build and wrong: asset systems are trees,
 * and where a tag belongs in that tree is the question being answered.
 */
function renderList(): void {
  const body = $("listbody");
  const count = $("listcnt");

  if (!read) {
    count.textContent = "";
    body.innerHTML = emptyPart(
      connecting ? "Connecting to the Canvas"
        : engine ? (openFile ? "Not read yet" : "No document open")
        : "Canvas not connected",
      connecting
        ? "This tree is filled from getBlocks() and getAttributes(), and from nothing else."
        : engine
          ? (openFile
            ? "Choose Link drawing. Until the engine has read the blocks, nothing here is known."
            : "Open a drawing to see what the engine finds in it.")
          : "This tree is filled from getBlocks() and getAttributes(), and from nothing else.");
    return;
  }

  if (!match || match.carrying === 0) {
    count.textContent = "(0)";
    body.innerHTML = emptyPart("No tagged blocks",
      `The engine read ${read.blocks.length} block(s) from ${openFile}. `
      + `${read.attributedCount} carry attributes`
      + (read.attributeNames.length ? `, named: ${read.attributeNames.join(", ")}` : "")
      + `. None carries "${rule.attribute}".`);
    return;
  }

  const onDrawing = new Map<string, "linked">();
  match.matched.forEach((m) => onDrawing.set(m.asset.no, "linked"));
  const wosByAsset = new Map<string, number>();
  workOrders.forEach((w) => wosByAsset.set(w.assetNo, (wosByAsset.get(w.assetNo) ?? 0) + 1));

  const children = (parent: string | undefined): Asset[] =>
    assets.filter((a) => a.parent === parent);

  /** does this branch contain anything the engine found on the drawing? */
  const branchHasDrawing = (a: Asset): boolean =>
    onDrawing.has(a.no) || children(a.no).some(branchHasDrawing);

  const row = (a: Asset, depth: number): string => {
    const kids = children(a.no);
    const isBranch = kids.length > 0;
    const shut = collapsed.has(a.no);
    const here = onDrawing.has(a.no);
    const tagOnDrawing = match!.matched.find((m) => m.asset.no === a.no)?.value;
    const wos = wosByAsset.get(a.no) ?? 0;

    return `<div class="tnode${here ? " here" : ""}${selected && selected === tagOnDrawing ? " sel" : ""}"
        style="--d:${depth}" ${tagOnDrawing ? `data-tag="${esc(tagOnDrawing)}"` : ""}
        ${isBranch ? `data-branch="${esc(a.no)}"` : ""}>
        <span class="tw">${isBranch
          ? `<svg viewBox="0 0 24 24" class="${shut ? "shut" : ""}" fill="none" stroke="currentColor"
               stroke-width="2.4" stroke-linecap="round"><path d="m6 9 6 6 6-6"/></svg>`
          : ""}</span>
        <span class="tt">${esc(a.tag)}</span>
        <span class="td">${esc(a.description)}</span>
        ${here ? `<span class="tchip" title="found on this drawing by the engine">on drawing</span>` : ""}
        ${wos ? `<span class="badge blue">${wos}</span>` : ""}
      </div>`
      + (isBranch && !shut ? kids.map((k) => row(k, depth + 1)).join("") : "");
  };

  const roots = children(undefined);
  const tree = roots.map((r) => row(r, 0)).join("");

  // tags the engine found that no branch can hold yet
  const orphans = match.unmatched.map((u) => `
    <div class="tnode unres" style="--d:1" data-tag="${esc(u.value)}">
      <span class="tw"></span>
      <span class="tt">${esc(u.value)}</span>
      <span class="td">${u.suggestion ? `near match: ${esc(u.suggestion.tag)}` : "no record in the register"}</span>
    </div>`).join("");

  count.textContent = `(${match.matched.length} of ${match.carrying} on the drawing)`;
  body.innerHTML = `<div class="tree">${tree}
    ${orphans ? `<div class="tsplit">Read off the drawing, not in the register · ${match.unmatched.length}</div>${orphans}` : ""}
    </div>`;

  body.querySelectorAll<HTMLElement>("[data-branch]").forEach((el) =>
    el.querySelector(".tw")?.addEventListener("click", (ev) => {
      ev.stopPropagation();
      const no = el.dataset.branch!;
      if (collapsed.has(no)) collapsed.delete(no); else collapsed.add(no);
      renderList();
    }));
  body.querySelectorAll<HTMLElement>("[data-tag]").forEach((el) =>
    el.addEventListener("click", () => select(el.dataset.tag!)));
}

function select(tag: string): void {
  selected = tag;
  selectedMarkupGuid = null;
  const guid = anchors.get(tag);
  if (guid && engine) rx.selectMarkup(engine, guid, sdkTrace);
  renderAll();
}

/**
 * What the outside shows when a markup is clicked inside the viewer.
 * The markup facts are ENGINE; the work order and its details are HOST.
 */
function renderMarkupPanel(guid: string): string {
  const tag = [...anchors.entries()].find(([, g]) => g === guid)?.[0];
  const orders = workOrders.filter((w) => w.anchorGuid === guid);
  const asset = tag ? match?.matched.find((m) => m.value === tag)?.asset : undefined;

  const engineFacts =
    field("Markup id", esc(guid), "engine", "mono")
    + field("Tool", esc(selectedMarkupTool ?? "not reported"), "engine")
    + field("On drawing", esc(openFile ?? "—"), "engine")
    + (tag ? field("Linked tag", esc(tag), "engine", "mono") : "");

  const orderCards = orders.map((w) => {
    const a = assets.find((x) => x.no === w.assetNo);
    const next: WorkOrderStatus | null =
      w.status === "Open" ? "Released" : w.status === "Released" ? "Finished" : null;
    const history = maintenance.filter((m) => m.workOrderNo === w.no);
    return `<div class="wo-card">
      <div class="r1"><b>${esc(w.no)}</b>
        <span class="badge ${w.status === "Finished" ? "ok" : w.status === "Open" ? "warn" : "blue"}">${esc(w.status)}</span>
        <span class="badge grey">${esc(w.priority)}</span></div>
      <p>${esc(w.description)}</p>
      <dl class="wo-facts">
        <div><dt>Asset</dt><dd>${esc(w.assetNo)}${a ? ` · ${esc(a.description)}` : ""}</dd></div>
        ${a ? `<div><dt>Location</dt><dd>${esc(a.location || "—")}</dd></div>
               <div><dt>Criticality</dt><dd>${esc(a.criticality)}</dd></div>` : ""}
        <div><dt>Created</dt><dd class="mono">${esc(w.created)}</dd></div>
        ${w.finished ? `<div><dt>Finished</dt><dd class="mono">${esc(w.finished)}</dd></div>` : ""}
      </dl>
      ${history.length ? `<p class="hint" style="margin-top:6px">Logged to maintenance history
        on ${esc(history[0].date)}.</p>` : ""}
      <div class="resolvebtns">
        ${next ? `<button class="sbtn pri" data-wo="${esc(w.no)}" data-to="${next}">${next === "Released" ? "Release" : "Finish"}</button>` : ""}
        <button class="sbtn" data-open-wo="1">Open Work Orders</button>
      </div>
    </div>`;
  }).join("");

  const hostSide = orders.length
    ? orderCards
    : `<div class="emptypart" style="padding:16px 0">
        <b>No work order on this markup</b>
        It exists on the drawing, but no record in the host system refers to it yet.
        <div style="margin-top:12px">
          <button class="sbtn pri" data-mk="wo" data-guid="${esc(guid)}"
            data-tool="${esc(selectedMarkupTool ?? "markup")}">Create work order from it</button>
          ${tag ? "" : `<button class="sbtn" data-mk="link" data-guid="${esc(guid)}">Link to a tag</button>`}
        </div></div>`;

  return fastTab("mkeng", "The markup", selectedMarkupTool ?? "engine", engineFacts)
    + fastTab("mkwo", "Work orders on it", String(orders.length), hostSide)
    + (asset
      ? fastTab("mkast", "Asset", asset.no,
        field("No.", esc(asset.no), "host", "mono")
        + field("Description", esc(asset.description), "host")
        + field("Type", esc(asset.type || "—"), "host")
        + field("Location", esc(asset.location || "—"), "host")
        + field("Status", esc(asset.status), "host"), false)
      : "");
}

function renderFactBox(): void {
  const body = $("fbbody");
  const title = $("fbtitle");

  // A click inside the viewer wins: the panel answers about that markup.
  if (selectedMarkupGuid) {
    title.textContent = "Selected markup";
    body.innerHTML = renderMarkupPanel(selectedMarkupGuid)
      + `<div style="padding:10px 12px"><button class="sbtn" data-clear-mk="1">
           Back to the link result</button></div>`;
    body.querySelectorAll<HTMLButtonElement>("[data-wo]").forEach((b) =>
      b.addEventListener("click", () =>
        void changeWorkOrder(b.dataset.wo!, b.dataset.to as WorkOrderStatus).then(renderAll)));
    body.querySelector<HTMLButtonElement>("[data-open-wo]")
      ?.addEventListener("click", () => setView("workorders"));
    body.querySelector<HTMLButtonElement>("[data-clear-mk]")
      ?.addEventListener("click", () => { selectedMarkupGuid = null; renderAll(); });
    bindMarkupTab(body);
    return;
  }

  if (!read || !match) {
    title.textContent = "Drawing Link";
    body.innerHTML = emptyPart("Nothing read",
      "Every number in this panel is a return value from the engine. There is nothing to show "
      + "until a drawing has been opened and read.");
    return;
  }

  // the panel leads with whatever the chosen track is for
  if (track && !selected) {
    const def = TRACKS.find((t) => t.id === track)!;
    title.textContent = def.title;

    if (track === "commission") {
      const r = reconciliation();
      body.innerHTML = r
        ? fastTab("rec", "Reconciliation", `${r.matched.length} matched`, `
            ${field("On the drawing, no record", String(r.onlyOnDrawing.length), "engine", "mono")}
            ${field("In the register, not drawn here", String(r.onlyInRegister.length), "host", "mono")}
            ${field("Duplicate tags", r.duplicates.length ? esc(r.duplicates.join(", ")) : "none", "engine", "mono")}
            ${field("Blank tag values", String(r.blank), "engine", "mono")}
            ${field("Unattributable rows", String(r.unattributable), "engine", "mono")}
            <div class="resolvebtns">
              <button class="sbtn pri" id="fb-recon">Open the full report</button>
            </div>`)
        : emptyPart("Nothing read yet", "Open a drawing and run Link drawing.");
      body.querySelector<HTMLButtonElement>("#fb-recon")
        ?.addEventListener("click", () => { showReconciliation(); tour?.complete("act"); });
      bindFastTabs();
      return;
    }

    if (track === "isolate") {
      const wo = workOrders.find((w) => w.no === isolationWo) ?? null;
      body.innerHTML = `<div class="fbpad">${renderIsolationPanel(isolationPoints, wo, capturingIsolation)}</div>`;
      body.querySelector<HTMLButtonElement>("#iso-toggle")
        ?.addEventListener("click", () => void toggleIsolationCapture());
      body.querySelector<HTMLButtonElement>("#iso-print")
        ?.addEventListener("click", showIsolationCertificate);
      body.querySelectorAll<HTMLInputElement>("[data-iso-verify]").forEach((c) =>
        c.addEventListener("change", () => void changeIsolationVerified(c.dataset.isoVerify!, c.checked)));
      body.querySelectorAll<HTMLButtonElement>("[data-iso-show]").forEach((b) =>
        b.addEventListener("click", () => {
          if (engine) rx.selectMarkup(engine, b.dataset.isoShow!, sdkTrace);
          tour?.complete("back");
        }));
      body.querySelectorAll<HTMLButtonElement>("[data-iso-del]").forEach((b) =>
        b.addEventListener("click", () => void removeIsolation(b.dataset.isoDel!)));
      return;
    }

    // red-line
    const mine = changes.filter((c) => c.drawing === (openFile ?? "—"));
    body.innerHTML = `<div class="fbpad">
      <p class="hint">Cloud anything the plant does not match. Every cloud becomes a change record
        that keeps the mark-up id, so whoever reviews it lands on the spot.</p>
      ${mine.length === 0 ? '<div class="emptypart" style="padding:14px 0">Nothing red-lined on this drawing yet.</div>'
        : `<ul class="mini">${mine.map((c) => `<li>
            <div class="r1"><b>${esc(c.no)}</b><span class="badge warn">${esc(c.kind)}</span></div>
            <p>${esc(c.description)}</p>
            <button class="sbtn" data-rl-show="${esc(c.guid)}">Show on drawing</button></li>`).join("")}</ul>`}
      <div class="resolvebtns">
        <button class="sbtn ${capturingRedline ? "" : "pri"}" id="rl-toggle">
          ${capturingRedline ? "Stop red-lining" : "Red-line a discrepancy"}</button>
        ${mine.length ? '<button class="sbtn" id="rl-open">Open Changes</button>' : ""}
      </div></div>`;
    body.querySelector<HTMLButtonElement>("#rl-toggle")
      ?.addEventListener("click", () => void toggleRedlineCapture());
    body.querySelector<HTMLButtonElement>("#rl-open")
      ?.addEventListener("click", () => setView("changes"));
    body.querySelectorAll<HTMLButtonElement>("[data-rl-show]").forEach((b) =>
      b.addEventListener("click", () => {
        if (engine) rx.selectMarkup(engine, b.dataset.rlShow!, sdkTrace);
        tour?.complete("back");
      }));
    return;
  }

  if (!selected) {
    title.textContent = "Link Result";
    const orphanNote = read.orphans.length === 0 ? "" :
      `<div class="orphan"><b>${read.orphans.length} attribute row(s) unattributable.</b>
        The engine returned them without an <span class="mono">index</span> and without a
        <span class="mono">blockref</span> on any attribute, so there is no safe way to say which
        block they belong to. They are excluded rather than matched by position.
        <div class="rawdump">${esc(read.orphans.slice(0, 5)
          .map((o) => `row ${o.position}: ${JSON.stringify(o.attributes)}`).join("\n"))}</div></div>`;

    body.innerHTML =
      fastTab("res", "Result", `${match.matched.length} of ${match.carrying}`,
        field("File", esc(read.fileName ?? openFile ?? "—"), "engine")
        + field("Blocks in snapshot", String(read.blocks.length), "engine", "mono")
        + field("hasAttribute set", String(read.attributedCount), "engine", "mono")
        + field("Returned attribute values", String(read.withAttributes), "engine", "mono")
        + field("Attribute names found",
          esc(read.attributeNames.join(", ") || "none"), "engine", "mono")
        + field(`Carrying "${rule.attribute}"`, String(match.carrying), "engine", "mono")
        + field("Asset register rows", String(assets.length), "host", "mono")
        + field("Register source", esc(registerSource), "host")
        + field("Rule", `block.${esc(rule.attribute)} &rarr; Asset.${esc(rule.field)}`, "host")
        + field("Linked", String(match.matched.length), "host", "mono")
        + field("Unresolved", String(match.unmatched.length), "host", "mono")
        + (match.duplicates.length
          ? field("Duplicate tag values", esc(match.duplicates.join(", ")), "engine", "mono")
          : "")
        + orphanNote)
      + fastTab("sel", "Selected", "None",
        '<div class="emptypart" style="padding:16px 0">Pick a row to see what the engine '
        + "returned for that block.</div>")
      + fastTab("mk", "Markups on this drawing",
        markupList ? `${markupList.count}` : "not read",
        renderMarkupTab(), false);
    return;
  }

  title.textContent = selected;
  const hit = match.matched.find((m) => m.value === selected);
  const miss = match.unmatched.find((u) => u.value === selected);
  const block = read.blocks.find((b) => b.index === (hit?.index ?? miss?.index));
  const guid = anchors.get(selected);

  const engineFacts =
    field("Attribute value", esc(selected), "engine", "mono")
    + field("Block index", String(block?.index ?? "—"), "engine", "mono")
    + field("Block name", esc(block?.name ?? "—"), "engine", "mono")
    + field("All attributes on this block",
      block?.attributes && Object.keys(block.attributes).length
        ? `<div class="rawdump">${esc(Object.entries(block.attributes)
            .map(([k, v]) => `${k} = ${v}`).join("\n"))}</div>`
        : "—", "engine")
    + (guid ? field("Markup anchor", esc(guid), "engine", "mono") : "");

  if (hit) {
    body.innerHTML =
      fastTab("eng", "From the drawing", "engine", engineFacts)
      + fastTab("bc", "From the host system", hit.asset.no,
        field("No.", esc(hit.asset.no), "host", "mono")
        + field("Description", esc(hit.asset.description), "host")
        + field("Type", esc(hit.asset.type || "—"), "host")
        + field("Location", esc(hit.asset.location || "—"), "host")
        + field("Criticality", esc(hit.asset.criticality), "host")
        + field("Status", esc(hit.asset.status), "host")
        + `<div class="resolvebtns">
             <button class="sbtn${guid ? "" : " pri"}" data-act="anchor">
               ${guid ? "Re-anchor markup" : "Anchor a markup here"}</button>
           </div>`)
      + fastTab("wo", "Work orders", String(workOrders.filter((w) => w.assetNo === hit.asset.no).length),
        workOrders.filter((w) => w.assetNo === hit.asset.no).length
          ? `<ul class="mini">${workOrders.filter((w) => w.assetNo === hit.asset.no)
              .map((w) => `<li><div class="r1"><b>${esc(w.no)}</b>
                <span class="badge ${w.status === "Open" ? "warn" : "ok"}">${esc(w.status)}</span></div>
                <p>${esc(w.description)}</p>
                ${w.anchorGuid ? `<p class="mono" style="font-size:11px">anchor ${esc(w.anchorGuid)}</p>` : ""}
                </li>`).join("")}</ul>`
          : '<div class="emptypart" style="padding:14px 0">No work orders on this asset.</div>');
  } else if (miss) {
    body.innerHTML =
      fastTab("eng", "From the drawing", "engine", engineFacts)
      + fastTab("un", "Not in the register", "unresolved",
        `<div class="notif warn" style="margin:6px 0 10px;padding:8px 10px"><p>No row in the asset
          register has <b>${esc(rule.field)} = ${esc(selected)}</b>.</p></div>`
        + (miss.suggestion
          ? `<div class="suggest">Closest row is <b>${esc(miss.suggestion.tag)}</b>
              (${esc(miss.suggestion.no)} — ${esc(miss.suggestion.description)}).</div>`
          : "")
        + `<div class="resolvebtns">
            ${miss.suggestion
              ? `<button class="sbtn pri" data-act="map" data-no="${esc(miss.suggestion.no)}">Map to ${esc(miss.suggestion.no)}</button>`
              : ""}
            <button class="sbtn${miss.suggestion ? "" : " pri"}" data-act="create">Create asset</button>
            <button class="sbtn" data-act="skip">Mark out of scope</button></div>`);
  }

  body.querySelectorAll<HTMLButtonElement>("[data-act]").forEach((b) =>
    b.addEventListener("click", () => void resolveAction(b.dataset.act!, b.dataset.no)));
  bindMarkupTab(body);
}

async function resolveAction(act: string, no?: string): Promise<void> {
  const tag = selected;
  if (!tag) return;

  if (act === "anchor") { await startAnchorMarkup(tag); return; }

  if (act === "skip") { outOfScope.add(tag); selected = null; }

  if (act === "create") {
    const created = await host.createAsset({
      tag, description: `Created from drawing ${openFile ?? ""}`, type: "",
      location: "", criticality: "Medium", status: "In service",
      level: "equipment", parent: defaultSystemNo()
    });
    assets = await host.listAssets();
    registerSource += " (+1 created here)";
    hostTrace(`Asset.Insert { "No.":"${created.no}", "Tag":"${tag}" }`);
  }

  if (act === "map" && no) {
    const target = assets.find((a) => a.no === no);
    if (target) {
      assets = assets.map((a) => (a.no === no ? { ...a, tag } : a));
      hostTrace(`Asset.Modify { "No.":"${no}", "Tag":"${tag}" }`);
    }
  }

  relink();
  renderAll();
}

/* ------------------------------------------------------------- link setup */

function openLinkSetup(): void {
  const ovl = $("ovl");
  ovl.hidden = false;
  ovl.classList.add("open");
  ovl.innerHTML = `<div class="dlg" role="dialog" aria-label="Link Setup">
    <div class="dlg-h"><h2>Link Setup</h2><div class="sp"></div>
      <button class="dclose" data-x aria-label="Close">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>
    <div class="dlg-b">
      <p class="hint">Which block attribute keys which host field is a decision belonging to the
        host system. The engine is not consulted — it only supplies the values.</p>
      <div class="dlgrow">
        <label>Block attribute ${chip("engine")}
          <input type="text" id="r-attr" value="${esc(rule.attribute)}" spellcheck="false"></label>
        <label>Host field ${chip("host")}
          <select id="r-field">
            <option value="tag"${rule.field === "tag" ? " selected" : ""}>Asset.Tag</option>
            <option value="no"${rule.field === "no" ? " selected" : ""}>Asset.No.</option>
            <option value="description"${rule.field === "description" ? " selected" : ""}>Asset.Description</option>
          </select></label>
      </div>
      <p class="hint">${read
        ? `The engine found these attribute names in ${esc(openFile ?? "")}: <span class="mono">${esc(read.attributeNames.join(", ") || "none")}</span>.`
        : "No drawing has been read, so there are no attribute names to choose from yet."}</p>
      <h3 style="font-size:14px;margin:18px 0 6px">Asset register ${chip("host")}</h3>
      <p class="hint">Currently: ${esc(registerSource)} — ${assets.length} rows.
        Load a CSV export from the real system (columns <span class="mono">No.</span>,
        <span class="mono">Tag</span>, optionally Description, Type, Location, Criticality, Status).</p>
      <input type="file" id="csvpick" accept=".csv,.txt">
    </div>
    <div class="dlg-f"><button class="sbtn" data-x>Close</button>
      <button class="sbtn pri" id="r-apply">Apply</button></div></div>`;

  ovl.querySelectorAll<HTMLElement>("[data-x]").forEach((b) =>
    b.addEventListener("click", closeOverlay));

  $("csvpick").addEventListener("change", async (ev) => {
    const file = (ev.target as HTMLInputElement).files?.[0];
    if (!file) return;
    try {
      const loaded = assetsFromCsv(await file.text());
      assets = await host.replaceAssets(loaded);
      registerSource = `${file.name} (${loaded.length} rows)`;
      hostTrace(`Asset register replaced from ${file.name} · ${loaded.length} rows`);
      relink();
      renderAll();
      closeOverlay();
      notify("ok", `<b>Register loaded.</b> ${esc(String(loaded.length))} rows from ${esc(file.name)}.`);
    } catch (err) {
      notify("warn", `<b>Could not read that CSV.</b> ${esc((err as Error).message)}`);
    }
  });

  $("r-apply").addEventListener("click", () => {
    rule.attribute = ($("r-attr") as HTMLInputElement).value.trim() || "TAG";
    rule.field = ($("r-field") as HTMLSelectElement).value as Rule["field"];
    outOfScope.clear();
    selected = null;
    relink();
    renderAll();
    closeOverlay();
  });
}

/** Shown once the round trip lands. Says what happened, then gets out of the way. */
function showCompletion(): void {
  const ovl = $("ovl");
  ovl.hidden = false;
  ovl.classList.add("open");
  ovl.innerHTML = completionPanel(ENGINE_SURFACE_LINES,
    TRACKS.find((t) => t.id === track)?.title ?? "The drawing layer");
  ovl.querySelectorAll<HTMLElement>("[data-x]").forEach((b) =>
    b.addEventListener("click", closeOverlay));
}

function showReconciliation(): void {
  const r = reconciliation();
  if (!r) return;
  const ovl = $("ovl");
  ovl.hidden = false;
  ovl.classList.add("open");
  ovl.innerHTML = `<div class="dlg" role="dialog" aria-label="Reconciliation" style="width:min(880px,100%)">
    <div class="dlg-h"><h2>Handover reconciliation</h2>
      <span class="mono" style="font-size:12px;color:var(--ink-2)">${esc(r.drawing)}</span>
      <div class="sp"></div>
      <button class="dclose" data-x aria-label="Close">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>
    <div class="dlg-b" style="padding:0">${renderReconciliation(r)}</div>
    <div class="dlg-f"><button class="sbtn pri" data-x>Close</button></div></div>`;
  ovl.querySelectorAll<HTMLElement>("[data-x]").forEach((b) =>
    b.addEventListener("click", closeOverlay));
  ovl.querySelector<HTMLButtonElement>("#rc-export")
    ?.addEventListener("click", () => { exportReconciliation(); tour?.complete("back"); });
}

/* ------------------------------------------------------------------ about
 * The one panel on this page that is about us rather than about the drawing.
 * A cold visitor who likes what they just saw has to be able to find out who
 * built it and how to reach a human, without leaving the page to go hunting.
 */
function openAbout(): void {
  const ovl = $("ovl");
  ovl.hidden = false;
  ovl.classList.add("open");
  ovl.innerHTML = `<div class="dlg" role="dialog" aria-label="About Rasterex"
      style="width:min(720px,100%)">
    <div class="dlg-h"><h2>About Rasterex</h2><div class="sp"></div>
      <button class="dclose" data-x aria-label="Close">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>
    <div class="dlg-b">
      <p><b>We build the drawing engine, not the platform around it.</b> Rasterex reads engineering
        drawings — <span class="mono">PDF</span>, <span class="mono">DWG</span>,
        <span class="mono">DXF</span>, <span class="mono">DGN</span>,
        <span class="mono">IFC</span>, <span class="mono">TIFF</span> — and gives you viewing,
        mark-up, measurement and comparison on top of them. It ships as an npm package that mounts
        inside your own application, and the engine behind it runs on your servers or ours.</p>

      <h3 style="font-size:14px;margin:20px 0 8px">Who it is for</h3>
      <p>Software companies whose customers work from drawings but whose product cannot open one —
        asset management, maintenance, facilities, construction, marine. The usual story is that the
        drawing sits in a separate viewer nobody licensed centrally, and the work order never
        touches it.</p>

      <h3 style="font-size:14px;margin:20px 0 8px">What this page is</h3>
      <p>A working example, not a video. Everything you clicked ran against a real engine over a
        documented protocol. The whole integration surface is one file of roughly
        ${ENGINE_SURFACE_LINES} lines — <span class="mono">src/engine.ts</span> — and nothing else in
        the project imports the package. Build it yourself in an afternoon and you will have
        reproduced this.</p>

      <h3 style="font-size:14px;margin:20px 0 8px">Try it without talking to anyone</h3>
      <ul class="mini">
        <li><p><span class="mono">npm install @rasterex/viewer</span> — the same package this page
          runs on. Point it at our evaluation sandbox and you have a drawing on screen in a few
          minutes, no installer and no server setup.</p></li>
        <li><p>The docs cover the full API surface, and the sandbox is open for proof-of-concept
          work.</p></li>
      </ul>

      <div class="aboutcta">
        <div>
          <b>If you are actually looking for something like this</b>
          <p>Write to me directly and say what your customers keep asking for. If it is a fit I will
            tell you how it would work in your product; if it is not, I will say so and you will
            have lost ten minutes.</p>
        </div>
        <a class="sbtn pri" href="mailto:jonas@rasterex.com?subject=The%20drawing%20layer"
           >jonas@rasterex.com</a>
      </div>
    </div>
    <div class="dlg-f">
      <a class="sbtn" href="https://www.npmjs.com/package/@rasterex/viewer" target="_blank"
         rel="noopener">The npm package</a>
      <a class="sbtn" href="https://docs.rasterex.com/docs/getting-started/quick-start"
         target="_blank" rel="noopener">Quick start</a>
      <a class="sbtn" href="https://rasterex.com" target="_blank" rel="noopener">rasterex.com</a>
      <div class="sp"></div>
      <button class="sbtn" data-x>Close</button>
    </div></div>`;
  ovl.querySelectorAll<HTMLElement>("[data-x]").forEach((b) =>
    b.addEventListener("click", closeOverlay));
}

function closeOverlay(): void {
  const ovl = $("ovl");
  ovl.classList.remove("open");
  ovl.hidden = true;
  ovl.innerHTML = "";
}


/* ----------------------------------------------------------------- export */

function exportCsv(): void {
  if (!match || !read) return;
  const rows = [
    ["Tag (engine)", "Block index (engine)", "Asset No. (host)", "Description (host)", "State", "Anchor GUID (engine)"],
    ...match.matched.map((m) => [m.value, String(m.index), m.asset.no, m.asset.description,
      "Linked", anchors.get(m.value) ?? ""]),
    ...match.unmatched.map((u) => [u.value, String(u.index), "", u.suggestion ? `near: ${u.suggestion.tag}` : "",
      "Unresolved", ""])
  ];
  downloadCsv(rows, `${(openFile ?? "drawing").replace(/\.[^.]+$/, "")}-links.csv`);
  hostTrace(`exported ${rows.length - 1} link row(s)`);
}

/* ------------------------------------------------------------------- boot */

function bindDrawer(): void {
  const drawer = $("drawer");
  const toggle = $("dtoggle");
  const set = (open: boolean): void => {
    drawer.classList.toggle("open", open);
    document.body.classList.toggle("drawer-open", open);
    toggle.setAttribute("aria-expanded", String(open));
  };
  toggle.addEventListener("click", () => set(!drawer.classList.contains("open")));
  $("dclose").addEventListener("click", () => set(false));
  document.querySelectorAll<HTMLButtonElement>(".dtab").forEach((tab) =>
    tab.addEventListener("click", () => {
      document.querySelectorAll<HTMLButtonElement>(".dtab")
        .forEach((t) => t.setAttribute("aria-pressed", String(t === tab)));
      document.querySelectorAll<HTMLElement>(".pane")
        .forEach((p) => p.classList.toggle("on", p.dataset.pane === tab.dataset.pane));
    }));
}

async function boot(): Promise<void> {
  assets = await host.listAssets();
  workOrders = await host.listWorkOrders();
  maintenance = await host.listMaintenance();

  document.querySelectorAll<HTMLButtonElement>(".navitem").forEach((b) =>
    b.addEventListener("click", () => setView((b.dataset.view ?? "assets") as ViewName)));

  $("deploy-url").textContent = CONFIG.viewerUrl;
  // The strip under the canvas states the integration boundary, because that is
  // the one thing a vendor looking at this needs to read off the page itself.
  // The host-side disclosure belongs with the host data, not under the drawing.
  $("hostprov").textContent = host.disclosure;

  trace.write({ kind: "host", text: `host adapter "${host.id}" — ${host.label}` });
  trace.write({ kind: "call", text: `@rasterex/viewer ${rx.SDK_VERSION} loaded · nothing read yet` });

  $("a-open").addEventListener("click", () => {
    if (!engine) { void ensureEngine(); return; }
    $("filepick").click();
  });
  $("filepick").addEventListener("change", (ev) => {
    const file = (ev.target as HTMLInputElement).files?.[0];
    if (file) void openDocumentFile(file);
    (ev.target as HTMLInputElement).value = "";
  });
  $("a-link").addEventListener("click", () => void linkDrawing());
  $("a-setup").addEventListener("click", openLinkSetup);
  $("a-markup").addEventListener("click", () => void refreshMarkups());
  $("a-excel").addEventListener("click", exportCsv);
  $("a-newwo").addEventListener("click", openNewWorkOrder);
  $("a-about").addEventListener("click", openAbout);
  $("a-arch").addEventListener("click", () => {
    $("dtoggle").click();
    (document.querySelector('.dtab[data-pane="deploy"]') as HTMLButtonElement | null)?.click();
  });

  document.querySelectorAll<HTMLButtonElement>(".cvtool[data-act]").forEach((b) =>
    b.addEventListener("click", () => void pickTool(b.dataset.act!, b.dataset.group)));
  $("t-style").addEventListener("click", openStyleDialog);
  $("t-scale").addEventListener("click", () => void openScaleDialog());

  $("reset").addEventListener("click", () => {
    rx.disconnect(engine, sdkTrace);
    engine = null;
    connecting = false;
    lastError = null;
    resetDocumentState();
    $("canvasHost").innerHTML = "";
    $("dwgmeta").textContent = "No document open";
    setConn("off", "Canvas not connected");
    trace.clear();
    clearNotify();
    closeOverlay();
    // Reset means "back to the start", and the start is the Assets view. Leaving
    // the visitor on a host page here also used to strand the chooser, which is
    // mounted at body level but only makes sense against the drawing.
    view = "assets";
    tour?.reset();
    renderAll();
  });

  tour = new Tour($("tour"), {
    onSample: () => void openSampleDrawing(),
    onPickTrack: pickTrack,
    onComplete: showCompletion,
    onAbout: openAbout
  });

  bindDrawer();
  setConn("off", "Canvas not connected");
  renderAll();

  // A cold visitor should land on something that is already reaching for the
  // engine. If it fails, the empty state says so plainly — same as ever.
  void ensureEngine();
}

void boot();
