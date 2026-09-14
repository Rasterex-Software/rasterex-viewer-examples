/* ============================================================================
 * engine.ts — the Rasterex boundary
 *
 * EVERY line of @rasterex/viewer usage in this application lives in this file.
 * No other module imports the SDK. If you are evaluating Rasterex, this is the
 * only file you need to read.
 *
 *   npm install @rasterex/viewer
 *
 * Rules this file follows, deliberately:
 *
 *   1. Nothing is invented. Every value returned from here came out of an SDK
 *      call. Where the engine returns nothing, this file returns nothing —
 *      it never substitutes a plausible value.
 *   2. No positional guessing. Attribute rows are tied to their block by the
 *      identifiers the engine supplies (`index`, or `blockref` on the
 *      attribute). A row that carries neither is reported as unattributable,
 *      not quietly matched by array position.
 *   3. Every call is traced with its real elapsed time and the real shape of
 *      what came back, so the UI can show provenance instead of claiming it.
 * ========================================================================== */

import {
  RasterexViewer,
  RasterexViewerError,
  DEFAULT_VIEWER_URL,
  SDK_VERSION,
  type AnnotationCreatedWithDetailEvent,
  type AnnotationDataItem,
  type AnnotationNormalizedEvent,
  type AnnotationProperties,
  type BlockAttribute,
  type BlockDetailsItem,
  type BlockItem,
  type DocumentOpenResult,
  type MeasurementScale,
  type MeasurementScaleMetricUnit,
  type RasterexViewerInfo,
  type ToolAction,
  type ToolGroup
} from "@rasterex/viewer";

export { SDK_VERSION, DEFAULT_VIEWER_URL };
export type { AnnotationProperties, MeasurementScaleMetricUnit, RasterexViewerInfo, ToolAction, ToolGroup };

/* ------------------------------------------------------------------ trace */

export type TraceKind = "call" | "return" | "event" | "warn" | "error";

export interface TraceEntry {
  t: number;
  kind: TraceKind;
  text: string;
  ms?: number;
}

export type Trace = (entry: Omit<TraceEntry, "t">) => void;

const noTrace: Trace = () => {};

async function timed<T>(trace: Trace, call: string, fn: () => Promise<T>,
                        describe: (value: T) => string): Promise<T> {
  trace({ kind: "call", text: call });
  const started = performance.now();
  try {
    const value = await fn();
    const ms = Math.round(performance.now() - started);
    trace({ kind: "return", text: describe(value), ms });
    return value;
  } catch (err) {
    const ms = Math.round(performance.now() - started);
    trace({ kind: "error", text: messageOf(err), ms });
    throw err;
  }
}

export function messageOf(err: unknown): string {
  if (err instanceof RasterexViewerError) return `${err.code}: ${err.message}`;
  return err instanceof Error ? err.message : String(err);
}

/* ------------------------------------------------------------------ mount */

export interface ConnectOptions {
  container: HTMLElement;
  /** Canvas deployment. Defaults to the Rasterex evaluation sandbox. */
  viewerUrl?: string;
  /** Identifies you to the evaluation sandbox. Not used when self-hosted. */
  evaluation?: { company?: string; email?: string };
  connectTimeoutMs?: number;
  readyTimeoutMs?: number;
  trace?: Trace;
}

export interface Engine {
  viewer: RasterexViewer;
  info: RasterexViewerInfo;
}

/**
 * IMPORTANT — verified against @rasterex/viewer 2.1.3:
 *
 * `connectTimeoutMs` and `readyTimeoutMs` are ADVISORY. They do not reject.
 * Internally they only fire the `iframe.mount.slow` and `handshake.slow`
 * diagnostic events; `mount()` still resolves on the iframe's `load` event
 * (which also fires for a proxy error page) and `ready()` waits indefinitely
 * for a handshake that may never arrive.
 *
 * An integration that simply awaits mount() then ready() therefore hangs
 * forever against an unreachable Canvas, with no error and no rejection.
 * This function imposes its own deadline instead, so a broken deployment
 * surfaces as a message rather than as a spinner.
 */
async function deadline<T>(promise: Promise<T>, ms: number, what: string): Promise<T> {
  let timer = 0;
  const guard = new Promise<never>((_, reject) => {
    timer = window.setTimeout(
      () => reject(new Error(`${what} did not complete within ${Math.round(ms / 1000)} s`)), ms);
  });
  try {
    return await Promise.race([promise, guard]);
  } finally {
    window.clearTimeout(timer);
  }
}

export async function connect(opts: ConnectOptions): Promise<Engine> {
  const trace = opts.trace ?? noTrace;
  const viewerUrl = opts.viewerUrl ?? DEFAULT_VIEWER_URL;
  const connectMs = opts.connectTimeoutMs ?? 15_000;
  const readyMs = opts.readyTimeoutMs ?? 25_000;

  trace({ kind: "call", text: `new RasterexViewer({ container, viewerUrl: "${viewerUrl}" })` });
  const viewer = new RasterexViewer({
    container: opts.container,
    viewerUrl,
    evaluation: opts.evaluation,
    iframeTitle: "Rasterex Canvas",
    connectTimeoutMs: connectMs,
    readyTimeoutMs: readyMs
  });

  viewer.diagnostics.on("iframe.mount.slow", (e) =>
    trace({ kind: "warn", text: `diagnostics iframe.mount.slow · ${e.message}` }));
  viewer.diagnostics.on("handshake.slow", (e) =>
    trace({ kind: "warn", text: `diagnostics handshake.slow · ${e.message}` }));
  viewer.diagnostics.on("transport.error", () =>
    trace({ kind: "warn", text: "diagnostics transport.error" }));

  try {
    await timed(trace, "await viewer.mount()",
      () => deadline(viewer.mount(), connectMs, "iframe mount"), () => "iframe mounted");
    await timed(trace, "await viewer.ready()",
      () => deadline(viewer.ready(), readyMs, "canvas handshake"), () => "canvas ready");
  } catch (err) {
    // leave no orphaned iframe polling a host that will not answer
    try { viewer.destroy(); } catch { /* already gone */ }
    throw err;
  }

  const info = viewer.getInfo();
  trace({
    kind: "return",
    text: `getInfo() · sdk ${info.sdkVersion} · protocol ${info.protocolVersion}`
      + (info.canvasVersion ? ` · canvas ${info.canvasVersion}` : " · canvas version not reported")
      + (info.compatibility ? ` · ${info.compatibility.state}` : "")
  });

  // The handshake's own verdict, spelled out. "degraded" has exactly two causes
  // in 2.1.3: the Canvas did not advertise a capability the SDK's compatibility
  // matrix requires, or its version is older than the SDK's target. Print both
  // the verdict and the advertised capability list so the cause is not a guess.
  trace({
    kind: info.compatibility && info.compatibility.state !== "compatible" ? "warn" : "return",
    text: "capabilities advertised by Canvas: "
      + (info.capabilities && info.capabilities.length
        ? info.capabilities.join(", ")
        : "(none reported)")
      + ` · minimumSdkVersion: ${info.minimumSdkVersion ?? "(not reported)"}`
      + ` · buildDate: ${info.buildDate ?? "(not reported)"}`
  });
  if (info.compatibility && info.compatibility.state !== "compatible") {
    const c = info.compatibility;
    trace({
      kind: "warn",
      text: `compatibility "${c.state}" — ${c.reason ?? "no reason given"}`
        + (c.unsupportedCapabilities?.length
          ? ` · missing: ${c.unsupportedCapabilities.join(", ")}`
          : " · no capability named as missing")
    });
  }
  return { viewer, info };
}

export function disconnect(engine: Engine | null, trace: Trace = noTrace): void {
  if (!engine) return;
  trace({ kind: "call", text: "viewer.destroy()" });
  engine.viewer.destroy();
}

/* --------------------------------------------------------------- document */

export interface OpenedDocument {
  fileName: string;
  /** Raw payload the Canvas sent with fileReady, kept for the trace panel. */
  fileReady: DocumentOpenResult["fileReady"];
}

export async function openUrl(engine: Engine, url: string, trace: Trace = noTrace): Promise<OpenedDocument> {
  const result = await timed(trace,
    `await viewer.documents.open({ url: "${url}" })`,
    () => engine.viewer.documents.open({ url }),
    (r) => `fileReady · ${r.fileReady.fileName ?? "(no fileName in payload)"}`);
  return { fileName: result.fileReady.fileName ?? fileNameOf(url), fileReady: result.fileReady };
}

export async function openFile(engine: Engine, file: File, trace: Trace = noTrace): Promise<OpenedDocument> {
  const kb = Math.max(1, Math.round(file.size / 1024));
  const result = await timed(trace,
    `await viewer.documents.openFile(File "${file.name}", ${kb} KB)`,
    () => engine.viewer.documents.openFile(file),
    (r) => `fileReady · ${r.fileReady.fileName ?? "(no fileName in payload)"}`);
  return { fileName: result.fileReady.fileName ?? file.name, fileReady: result.fileReady };
}

/* ----------------------------------------------------------------- blocks */

/** One block as the engine described it. Nothing here is derived. */
export interface EngineBlock {
  index: number;
  name: string;
  hasAttribute: boolean;
  /** present only after attributes were read for this block */
  attributes?: Record<string, string>;
}

/** A row of attributes the engine returned that could not be tied to a block. */
export interface OrphanAttributeRow {
  position: number;
  attributes: Record<string, string>;
}

export interface BlockRead {
  fileName: string | undefined;
  /** every block in the snapshot */
  blocks: EngineBlock[];
  /** blocks whose hasAttribute flag was set */
  attributedCount: number;
  /** blocks that came back with at least one attribute value */
  withAttributes: number;
  /** attribute rows the engine returned without a usable block identifier */
  orphans: OrphanAttributeRow[];
  /** attribute names present in this file, most frequent first */
  attributeNames: string[];
  /** blocks in the snapshot with no usable index — excluded from everything */
  unusableBlocks: number;
}

function bagOf(attrs: BlockAttribute[] | undefined): Record<string, string> {
  const bag: Record<string, string> = {};
  (attrs ?? []).forEach((a) => {
    if (!a || a.name === undefined || a.name === null) return;
    const key = String(a.name);
    bag[key] = a.value === undefined || a.value === null ? "" : String(a.value);
  });
  return bag;
}

/**
 * getBlocks() then getAttributes() — the whole data path, two awaits.
 *
 * getBlocks() flags which blocks carry attributes, so only those indexes are
 * queried. Rows come back as BlockDetailsItem, which carries its own `index`;
 * where that is missing the attribute's `blockref` is used. A row with neither
 * is surfaced as an orphan rather than matched by array position.
 */
export async function readBlocks(engine: Engine, trace: Trace = noTrace): Promise<BlockRead> {
  const snapshot = await timed(trace,
    "await viewer.blocks.getBlocks()",
    () => engine.viewer.blocks.getBlocks(),
    (s) => `blocksSnapshot · ${s.blocks?.length ?? 0} blocks`
      + (s.fileName ? ` · ${s.fileName}` : ""));

  const raw: BlockItem[] = snapshot.blocks ?? [];
  const usable = raw.filter((b) => typeof b.index === "number");
  const unusableBlocks = raw.length - usable.length;
  if (unusableBlocks > 0) {
    trace({ kind: "warn", text: `${unusableBlocks} block(s) came back without an index and are excluded` });
  }

  const blocks: EngineBlock[] = usable.map((b) => ({
    index: b.index as number,
    name: typeof b.name === "string" && b.name.length ? b.name : "(unnamed block)",
    hasAttribute: b.hasAttribute === true
  }));

  const indexes = blocks.filter((b) => b.hasAttribute).map((b) => b.index);
  const result: BlockRead = {
    fileName: typeof snapshot.fileName === "string" ? snapshot.fileName : undefined,
    blocks,
    attributedCount: indexes.length,
    withAttributes: 0,
    orphans: [],
    attributeNames: [],
    unusableBlocks
  };

  if (indexes.length === 0) {
    trace({ kind: "warn", text: "no block in this file has hasAttribute set — getAttributes not called" });
    return result;
  }

  const attrSnapshot = await timed(trace,
    `await viewer.blocks.getAttributes({ indexes: [${indexes.length} indexes] })`,
    () => engine.viewer.blocks.getAttributes({ indexes }),
    (s) => `blockAttributesSnapshot · ${s.blocks?.length ?? 0} rows`);

  const rows: BlockDetailsItem[] = attrSnapshot.blocks ?? [];
  const byIndex = new Map<number, EngineBlock>();
  blocks.forEach((b) => byIndex.set(b.index, b));
  const counts = new Map<string, number>();

  rows.forEach((row, position) => {
    const bag = bagOf(row.attributes);
    Object.keys(bag).forEach((k) => counts.set(k, (counts.get(k) ?? 0) + 1));

    // identity, in the order the engine offers it — never array position
    const fromRow = typeof row.index === "number" ? row.index : undefined;
    const fromAttr = (row.attributes ?? [])
      .map((a) => a?.blockref)
      .find((r): r is number => typeof r === "number");
    const index = fromRow ?? fromAttr;

    if (index === undefined || !byIndex.has(index)) {
      result.orphans.push({ position, attributes: bag });
      return;
    }
    const block = byIndex.get(index)!;
    block.attributes = bag;
    if (Object.keys(bag).length > 0) result.withAttributes++;
  });

  if (result.orphans.length > 0) {
    trace({
      kind: "warn",
      text: `${result.orphans.length} attribute row(s) carried neither index nor blockref — not matched to a block`
    });
  }

  result.attributeNames = [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([name]) => name);
  if (result.attributeNames.length) {
    trace({ kind: "return", text: `attribute names in this file: ${result.attributeNames.join(", ")}` });
  }
  return result;
}

/** Insert point and bounds for one block, straight from the engine. */
export interface BlockGeometry {
  insertX?: number;
  insertY?: number;
  minX?: number;
  minY?: number;
  maxX?: number;
  maxY?: number;
}

export async function readBlockGeometry(engine: Engine, index: number,
                                        trace: Trace = noTrace): Promise<BlockGeometry | null> {
  const snap = await timed(trace,
    `await viewer.blocks.getDetails({ index: ${index} })`,
    () => engine.viewer.blocks.getDetails({ index }),
    (s) => `blockDetailsSnapshot · ${s.blocks?.length ?? 0} item(s)`);

  const item = (snap.blocks ?? [])[0];
  const insert = item?.details?.insert;
  const bounds = item?.details?.bounds;
  if (!insert && !bounds) return null;

  const num = (v: unknown): number | undefined =>
    typeof v === "number" && Number.isFinite(v) ? v : undefined;

  return {
    insertX: num(insert?.insertX),
    insertY: num(insert?.insertY),
    minX: num(bounds?.minX ?? insert?.MinX),
    minY: num(bounds?.minY ?? insert?.MinY),
    maxX: num(bounds?.maxX ?? insert?.MaxX),
    maxY: num(bounds?.maxY ?? insert?.MaxY)
  };
}

export function setBlockVisibility(engine: Engine, indexes: number[], visible: boolean,
                                   trace: Trace = noTrace): void {
  trace({ kind: "call", text: `viewer.blocks.setVisibility({ indexes: [${indexes.length}], visible: ${visible} })` });
  engine.viewer.blocks.setVisibility({ indexes, visible });
}

/* ------------------------------------------------------------------ tools */

export interface ToolStyle {
  strokeColor?: string;
  fillColor?: string;
  strokeWidth?: number;
  opacity?: number;
}

export async function setTool(engine: Engine, action: ToolAction, group: ToolGroup = "annotation",
                              style?: ToolStyle, trace: Trace = noTrace): Promise<boolean> {
  const result = await timed(trace,
    `await viewer.tools.set({ group: "${group}", action: "${action}", enabled: true`
      + `${style ? `, style: ${JSON.stringify(style)}` : ""} })`,
    () => engine.viewer.tools.set({ group, action, enabled: true, style }),
    (r) => `toolControlResult · success ${r.success}${r.error ? ` · ${r.error}` : ""}`);
  return result.success;
}

/**
 * Appearance applied to annotations drawn from now on. This is what fixes a
 * callout that comes out too heavy: the Canvas defaults are not the host's
 * defaults, and the host is entitled to set its own.
 */
export function setAppearance(engine: Engine, appearance: {
  strokeColor?: string; fillColor?: string; textColor?: string;
  lineWidth?: number; transparency?: number;
}, trace: Trace = noTrace): void {
  trace({ kind: "call", text: `viewer.styles.setGlobalAppearance(${JSON.stringify(appearance)})` });
  engine.viewer.styles.setGlobalAppearance(appearance);
}

/** Read one markup's properties — colours, width, its text. */
export async function readMarkupProps(engine: Engine, guid: string,
                                      trace: Trace = noTrace): Promise<AnnotationProperties | null> {
  const result = await timed(trace,
    `await viewer.styles.getAnnotationProperties({ guid: "${guid}" })`,
    () => engine.viewer.styles.getAnnotationProperties({ guid }),
    (r) => `annotationProperties · success ${r.success}${r.error ? ` · ${r.error}` : ""}`);
  return result.success ? result.props ?? null : null;
}

/** Write properties onto one markup — used to stamp the host record's number on it. */
export function writeMarkupProps(engine: Engine, guid: string, props: AnnotationProperties,
                                 trace: Trace = noTrace): void {
  trace({ kind: "call", text: `viewer.styles.setAnnotationProperties({ guid: "${guid}", props: ${JSON.stringify(props)} })` });
  engine.viewer.styles.setAnnotationProperties({ guid, props });
}

/* ------------------------------------------------- measurement and scale */

export interface ScaleInfo {
  label: string;
  value: string;
  unit: string;
  precision: number;
  selected: boolean;
  source?: string;
}

const toScaleInfo = (s: MeasurementScale): ScaleInfo => ({
  label: s.label,
  value: s.value,
  unit: String(s.metricUnit ?? ""),
  precision: s.dimPrecision,
  selected: s.isSelected === true,
  source: typeof s.source === "string" ? s.source : undefined
});

/** The scales the engine currently holds for the open document. */
export async function readScales(engine: Engine, trace: Trace = noTrace): Promise<ScaleInfo[]> {
  const snapshot = await timed(trace,
    "await viewer.measurements.scale.get()",
    () => engine.viewer.measurements.scale.get(),
    (s) => `measurementScales · ${s.scales?.length ?? 0} scale(s)`
      + (s.selectedLabel ? ` · selected "${s.selectedLabel}"` : ""));
  return (snapshot.scales ?? []).map(toScaleInfo);
}

/** Add a known scale outright, when the drawing's scale is already known. */
export function addScale(engine: Engine, label: string, value: string,
                         unit: MeasurementScaleMetricUnit, precision = 2,
                         trace: Trace = noTrace): void {
  trace({ kind: "call", text: `viewer.measurements.scale.add({ scale: { label: "${label}", value: "${value}" } })` });
  engine.viewer.measurements.scale.add({
    scale: {
      label, value, metric: 1, metricUnit: unit,
      dimPrecision: precision, isSelected: true, isGlobal: true
    }
  });
}

/**
 * Calibration is three steps, and each one is a separate call so the host can
 * put its own UI around them:
 *   start()      — the user draws a line of known length on the drawing
 *   calculate()  — the host says what that line actually measures
 *   apply()      — the resulting scale becomes the document's scale
 */
export function startCalibration(engine: Engine, unit: string, trace: Trace = noTrace): string {
  trace({ kind: "call", text: `viewer.measurements.calibration.start({ metricUnit: "${unit}" })` });
  return engine.viewer.measurements.calibration.start({ measurementSystem: 1, metricUnit: unit });
}

export function onCalibrationDrawn(engine: Engine,
                                   handler: (measured: string | number | undefined) => void,
                                   trace: Trace = noTrace): () => void {
  trace({ kind: "call", text: 'viewer.measurements.calibration.on("finished", …)' });
  return engine.viewer.measurements.calibration.on("finished", (e) => {
    trace({ kind: "event", text: `calibration finished · isFinished ${e.isFinished}`
      + (e.measuredLength === undefined ? "" : ` · measured ${e.measuredLength}`) });
    handler(e.measuredLength);
  });
}

export async function calculateCalibration(engine: Engine, realLength: number, unit: string,
                                           precision: number,
                                           trace: Trace = noTrace): Promise<ScaleInfo> {
  const result = await timed(trace,
    `await viewer.measurements.calibration.calculate({ calibrateLength: ${realLength}, metricUnit: "${unit}" })`,
    () => engine.viewer.measurements.calibration.calculate({
      measurementSystem: 1, metricUnit: unit,
      calibrateLength: realLength, dimPrecision: precision
    }),
    (r) => `scaleCalculated · ${r.scale?.label ?? "(no label)"} = ${r.scale?.value ?? "?"}`);
  return toScaleInfo(result.scale);
}

export async function applyCalibration(engine: Engine, trace: Trace = noTrace): Promise<ScaleInfo[]> {
  const snapshot = await timed(trace,
    "await viewer.measurements.calibration.apply()",
    () => engine.viewer.measurements.calibration.apply(),
    (s) => `scales after apply · ${s.scales?.length ?? 0}`);
  return (snapshot.scales ?? []).map(toScaleInfo);
}

export function cancelCalibration(engine: Engine, trace: Trace = noTrace): void {
  trace({ kind: "call", text: "viewer.measurements.calibration.cancel()" });
  engine.viewer.measurements.calibration.cancel();
}

export function clearTool(engine: Engine, trace: Trace = noTrace): void {
  trace({ kind: "call", text: "viewer.tools.clear()" });
  engine.viewer.tools.clear();
}

/* ------------------------------------------------------------ annotations */

/** What the engine tells us about a markup the user just drew. */
export interface CreatedMarkup {
  guid: string;
  tool: string | null;
  /** the annotation's own type/subtype numbers, as reported */
  type: number | null;
  subtype: number | null;
  /** page/view the Canvas reported it on */
  viewName: string | null;
  fileName: string | null;
  timeStamp: number | null;
}

export function onMarkupCreated(engine: Engine, handler: (markup: CreatedMarkup) => void,
                                trace: Trace = noTrace): () => void {
  trace({ kind: "call", text: 'viewer.annotations.on("createdWithDetail", …)' });
  return engine.viewer.annotations.on("createdWithDetail", (event: AnnotationCreatedWithDetailEvent) => {
    const entity = event.data?.Entity ?? null;
    const markup: CreatedMarkup = {
      guid: event.guid,
      tool: typeof event.data?.Tool === "string" ? event.data.Tool : null,
      type: typeof entity?.Type === "number" ? entity.Type : null,
      subtype: typeof entity?.Subtype === "number" ? entity.Subtype : null,
      viewName: typeof entity?.ViewName === "string" ? entity.ViewName : null,
      fileName: typeof entity?.FileName === "string" ? entity.FileName : null,
      timeStamp: typeof entity?.TimeStamp === "number" ? entity.TimeStamp : null
    };
    trace({ kind: "event", text: `annotations createdWithDetail · guid ${markup.guid}`
      + (markup.tool ? ` · tool ${markup.tool}` : "") });
    handler(markup);
  });
}

export function onMarkupSelected(engine: Engine, handler: (guid: string) => void,
                                 trace: Trace = noTrace): () => void {
  trace({ kind: "call", text: 'viewer.annotations.on("selected", …)' });
  return engine.viewer.annotations.on("selected", (event: AnnotationNormalizedEvent) => {
    trace({ kind: "event", text: `annotations selected · guid ${event.guid}` });
    handler(event.guid);
  });
}

export function onMarkupDeleted(engine: Engine, handler: (guid: string) => void,
                                trace: Trace = noTrace): () => void {
  trace({ kind: "call", text: 'viewer.annotations.on("deleted", …)' });
  return engine.viewer.annotations.on("deleted", (event: AnnotationNormalizedEvent) => {
    trace({ kind: "event", text: `annotations deleted · guid ${event.guid}` });
    handler(event.guid);
  });
}

/** Drive Canvas selection from the host record. */
export function selectMarkup(engine: Engine, guid: string, trace: Trace = noTrace): void {
  trace({ kind: "call", text: `viewer.annotations.select({ guid: "${guid}" })` });
  engine.viewer.annotations.select({ guid });
}

export function deleteMarkup(engine: Engine, guid: string, trace: Trace = noTrace): void {
  trace({ kind: "call", text: `viewer.annotations.delete({ guid: "${guid}" })` });
  engine.viewer.annotations.delete({ guid });
}

export interface MarkupInventory {
  filter: string;
  count: number;
  items: AnnotationDataItem[];
}

/** Everything the Canvas currently holds — the set the host should reconcile against. */
export async function readMarkups(engine: Engine, trace: Trace = noTrace): Promise<MarkupInventory> {
  const result = await timed(trace,
    'await viewer.annotations.getData({ filter: "all" })',
    () => engine.viewer.annotations.getData({ filter: "all" }),
    (r) => `annotation data · ${r.count ?? r.items.length} item(s) · filter "${r.filter}"`);
  return {
    filter: result.filter,
    count: result.count ?? result.items.length,
    items: result.items
  };
}

/* ------------------------------------------------------------------ utils */

export function fileNameOf(url: string): string {
  try {
    const parts = new URL(url, "https://x.invalid").pathname.split("/");
    return decodeURIComponent(parts[parts.length - 1] || url);
  } catch {
    return url;
  }
}
