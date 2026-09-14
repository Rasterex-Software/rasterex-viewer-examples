/* ============================================================================
 * host.ts — the host-system boundary
 *
 * Everything on this side of the seam belongs to the HOST system, not to
 * Rasterex. In a real installation these calls become whatever your platform
 * already uses to reach its own asset, work-order and link tables.
 *
 * The implementation shipped here is `LocalDemoHost`: an in-memory stand-in.
 * It is labelled as such everywhere it surfaces in the UI, and it holds no
 * drawing data — every tag, attribute and coordinate on screen comes from the
 * engine, never from here.
 * ========================================================================== */

/**
 * Asset management systems are built on a functional hierarchy, not a flat
 * list: site → system → equipment → component. A tag read off a drawing has
 * to land somewhere in that tree, and where it lands is a host decision.
 */
export type AssetLevel = "site" | "system" | "equipment" | "component";

export interface Asset {
  no: string;
  tag: string;
  description: string;
  type: string;
  location: string;
  criticality: "Low" | "Medium" | "High";
  status: string;
  level: AssetLevel;
  /** parent asset number; undefined only for the site at the root */
  parent?: string;
}

/* -------------------------------------------------------------------------
 * Isolation planning — the most drawing-dependent job in maintenance.
 *
 * Before anyone touches live equipment, a planner traces the P&ID for every
 * energy source: which valves close, in what order, what gets drained, vented
 * and locked. Today that is done on a printout with a pen. Each point here
 * keeps the markup id it was drawn as, so the technician can be taken to it.
 * ---------------------------------------------------------------------- */

export type IsolationAction =
  | "Close and lock" | "Open and lock" | "Drain" | "Vent"
  | "De-energise" | "Blind" | "Verify zero energy";

export interface IsolationPoint {
  id: string;
  workOrderNo: string;
  /** position in the sequence — order matters and is part of the safety case */
  seq: number;
  /** the tag as the engine read it off the drawing */
  tag: string;
  action: IsolationAction;
  note?: string;
  /** the markup drawn for this point */
  guid: string;
  /** ticked off in the field */
  verified?: boolean;
}

/* -------------------------------------------------------------------------
 * Red-line → change record.
 *
 * The field finds that the plant does not match the drawing. That mark-up is
 * the start of a management-of-change process, and in regulated industries
 * keeping the two aligned is a legal requirement rather than good practice.
 * ---------------------------------------------------------------------- */

export type ChangeKind =
  | "Not on the drawing" | "On the drawing, not in the plant"
  | "Different specification" | "Different position" | "Tag mismatch";

export type ChangeStatus = "Raised" | "Under review" | "Approved" | "Rejected";

export interface ChangeRecord {
  no: string;
  drawing: string;
  /** the markup that shows where */
  guid: string;
  /** the nearest tag, when the field could name one */
  tag?: string;
  kind: ChangeKind;
  description: string;
  raisedBy: string;
  created: string;
  status: ChangeStatus;
}

export type WorkOrderStatus = "Open" | "Released" | "Finished";

export interface WorkOrder {
  no: string;
  assetNo: string;
  description: string;
  status: WorkOrderStatus;
  created: string;
  /** set when the work order is moved to Finished */
  finished?: string;
  priority: "Low" | "Normal" | "High";
  /** Canvas markup guid this work order is anchored to, if any. */
  anchorGuid?: string;
  /** the drawing and tag it was raised from, when it came from the canvas */
  originFile?: string;
  originTag?: string;
}

/** A maintenance-history line on an asset. Written when a work order is finished. */
export interface MaintenanceEntry {
  id: string;
  assetNo: string;
  date: string;
  text: string;
  hours?: number;
  workOrderNo?: string;
}

/** A request raised by somebody in the field, before it becomes a work order. */
export interface MaintenanceRequest {
  no: string;
  assetNo: string;
  description: string;
  raisedBy: string;
  created: string;
  status: "New" | "Converted" | "Rejected";
  /** work order created from it, once converted */
  workOrderNo?: string;
  originFile?: string;
  originTag?: string;
}

/** The host's own record of "this tag on this drawing is that asset". */
export interface DrawingLink {
  fileName: string;
  tag: string;
  assetNo: string;
  /** how the link was established — the host records its own provenance */
  origin: "rule" | "manual";
}

export interface HostAdapter {
  readonly id: string;
  readonly label: string;
  /** One line the UI prints verbatim so nobody mistakes this for a real ERP. */
  readonly disclosure: string;
  listAssets(): Promise<Asset[]>;
  createAsset(asset: Omit<Asset, "no">): Promise<Asset>;
  replaceAssets(assets: Asset[]): Promise<Asset[]>;
  listWorkOrders(): Promise<WorkOrder[]>;
  createWorkOrder(wo: Omit<WorkOrder, "no" | "created">): Promise<WorkOrder>;
  setWorkOrderStatus(no: string, status: WorkOrderStatus): Promise<WorkOrder | null>;
  setWorkOrderAnchor(no: string, guid: string | undefined): Promise<WorkOrder | null>;
  listMaintenance(): Promise<MaintenanceEntry[]>;
  addMaintenanceEntry(entry: Omit<MaintenanceEntry, "id" | "date">): Promise<MaintenanceEntry>;
  listRequests(): Promise<MaintenanceRequest[]>;
  createRequest(req: Omit<MaintenanceRequest, "no" | "created" | "status">): Promise<MaintenanceRequest>;
  convertRequest(no: string): Promise<{ request: MaintenanceRequest; workOrder: WorkOrder } | null>;
  rejectRequest(no: string): Promise<MaintenanceRequest | null>;
  /* isolation planning */
  listIsolation(workOrderNo: string): Promise<IsolationPoint[]>;
  addIsolationPoint(p: Omit<IsolationPoint, "id" | "seq">): Promise<IsolationPoint>;
  setIsolationVerified(id: string, verified: boolean): Promise<IsolationPoint | null>;
  removeIsolationPoint(id: string): Promise<void>;
  /* red-line → change record */
  listChanges(): Promise<ChangeRecord[]>;
  createChange(c: Omit<ChangeRecord, "no" | "created" | "status">): Promise<ChangeRecord>;
  setChangeStatus(no: string, status: ChangeStatus): Promise<ChangeRecord | null>;
  listLinks(fileName: string): Promise<DrawingLink[]>;
  saveLinks(links: DrawingLink[]): Promise<void>;
  clearLinks(fileName: string): Promise<void>;
}

/* -------------------------------------------------------------------------
 * LocalDemoHost
 *
 * Deliberately small. It exists so the seam is exercised, not so it looks
 * like an ERP. The asset register below is sample data and is labelled as
 * such; Link Setup can replace it with a CSV export from a real system.
 * ---------------------------------------------------------------------- */

const SAMPLE_ASSETS: Asset[] = [
  /* site */
  { no: "SITE-01",  tag: "NORTHFIELD",  description: "Northfield plant",              type: "Site",                           location: "",                        criticality: "High",   status: "Operating",  level: "site" },
  /* systems */
  { no: "SYS-300",  tag: "U300",        description: "Unit 300 — feed system",        type: "Process system",                 location: "Northfield",              criticality: "High",   status: "Operating",  level: "system", parent: "SITE-01" },
  { no: "SYS-400",  tag: "U400",        description: "Unit 400 — transfer",           type: "Process system",                 location: "Northfield",              criticality: "Medium", status: "Operating",  level: "system", parent: "SITE-01" },
  /* equipment under unit 300 */
  { no: "AST-4402", tag: "HV-2001",     description: "Feed isolation valve",           type: "Gate valve, 6\" CS",             location: "U300 / Inlet header",     criticality: "Medium", status: "In service", level: "equipment", parent: "SYS-300" },
  { no: "AST-4468", tag: "HV-2010A",    description: "Pump A suction valve",           type: "Gate valve, 4\" CS",             location: "U300 / Pump bay",         criticality: "Medium", status: "In service", level: "equipment", parent: "SYS-300" },
  { no: "AST-4469", tag: "HV-2010B",    description: "Pump B suction valve",           type: "Gate valve, 4\" CS",             location: "U300 / Pump bay",         criticality: "Medium", status: "In service", level: "equipment", parent: "SYS-300" },
  { no: "AST-4471", tag: "P-101A",      description: "Feed pump A",                    type: "Centrifugal pump, 45 kW",        location: "U300 / Pump bay",         criticality: "High",   status: "Running",    level: "equipment", parent: "SYS-300" },
  { no: "AST-4472", tag: "P-101B",      description: "Feed pump B",                    type: "Centrifugal pump, 45 kW",        location: "U300 / Pump bay",         criticality: "High",   status: "Standby",    level: "equipment", parent: "SYS-300" },
  { no: "AST-4474", tag: "HV-2011A",    description: "Pump A discharge valve",         type: "Gate valve, 3\" CS",             location: "U300 / Pump bay",         criticality: "Medium", status: "In service", level: "equipment", parent: "SYS-300" },
  { no: "AST-4480", tag: "V-201",       description: "Feed surge drum",                type: "Pressure vessel, 4.2 m³",        location: "U300 / Drum bay",         criticality: "High",   status: "In service", level: "equipment", parent: "SYS-300" },
  { no: "AST-4483", tag: "LT-2010",     description: "Drum level transmitter",         type: "Guided-wave radar",              location: "U300 / V-201",            criticality: "High",   status: "In service", level: "equipment", parent: "SYS-300" },
  { no: "AST-4489", tag: "PT-1015",     description: "Discharge pressure transmitter", type: "Pressure transmitter",           location: "U300 / Discharge header", criticality: "Medium", status: "In service", level: "equipment", parent: "SYS-300" },
  { no: "AST-4491", tag: "FIC-2203",    description: "Feed flow controller",           type: "Control loop, DCS",              location: "U300 / Control room",     criticality: "High",   status: "In service", level: "equipment", parent: "SYS-300" },
  { no: "AST-4502", tag: "FV-2203",     description: "Feed flow control valve",        type: "Globe valve w/ positioner, 3\"", location: "U300 / Discharge header", criticality: "High",   status: "In service", level: "equipment", parent: "SYS-300" },
  /* equipment under unit 400 */
  { no: "AST-4495", tag: "E-301",       description: "Feed / effluent exchanger",      type: "Shell & tube, 120 m²",           location: "U400 / Exchanger row",    criticality: "High",   status: "In service", level: "equipment", parent: "SYS-400" },
  { no: "AST-4511", tag: "HV-2011B-1",  description: "Pump B discharge valve",         type: "Gate valve, 3\" CS",             location: "U300 / Pump bay",         criticality: "Medium", status: "In service", level: "equipment", parent: "SYS-300" },
  /* in the register but not drawn on this sheet — the reconciliation finds it */
  { no: "AST-4520", tag: "P-102A",      description: "Transfer pump A",                type: "Centrifugal pump, 30 kW",        location: "U400 / Transfer bay",     criticality: "Medium", status: "Running",    level: "equipment", parent: "SYS-400" },
  { no: "AST-4521", tag: "C-401",       description: "Reflux condenser",               type: "Shell & tube, 60 m²",            location: "U400 / Column row",       criticality: "High",   status: "In service", level: "equipment", parent: "SYS-400" }
];

/** Prior maintenance history. Host-side sample data, chipped HOST wherever shown. */
const SAMPLE_MAINTENANCE: MaintenanceEntry[] = [
  { id: "M-0001", assetNo: "AST-4471", date: "2026-06-02", hours: 6.4, text: "Mechanical seal replaced, cartridge type." },
  { id: "M-0002", assetNo: "AST-4471", date: "2026-03-18", hours: 2.0, text: "Vibration survey — NDE bearing trending up, 4.1 mm/s." },
  { id: "M-0003", assetNo: "AST-4502", date: "2026-05-14", hours: 3.5, text: "Positioner recalibrated after DCS upgrade." },
  { id: "M-0004", assetNo: "AST-4480", date: "2026-04-09", hours: 11.0, text: "Internal inspection, no wall loss above CML tolerance." },
  { id: "M-0005", assetNo: "AST-4495", date: "2026-06-12", hours: 4.5, text: "Thickness survey closed, min. wall 8.1 mm." },
  { id: "M-0006", assetNo: "AST-4483", date: "2026-01-22", hours: 1.5, text: "Firmware updated, loop check passed." }
];

/** Requests waiting to become work orders. */
const SAMPLE_REQUESTS: MaintenanceRequest[] = [
  { no: "REQ-2038", assetNo: "AST-4472", description: "Pump B running hot on startup — suspect suction restriction.", raisedBy: "T. Nordby", created: "2026-08-26", status: "New" },
  { no: "REQ-2039", assetNo: "AST-4402", description: "Handwheel stiff, needs lubrication at next shutdown.", raisedBy: "K. Rese", created: "2026-08-29", status: "New" },
  { no: "REQ-2040", assetNo: "AST-4489", description: "Transmitter reading drifts after rain — check gland seal.", raisedBy: "T. Nordby", created: "2026-08-30", status: "New" }
];

export class LocalDemoHost implements HostAdapter {
  readonly id = "local-demo";
  readonly label = "Local demo tables (in-memory)";
  readonly disclosure =
    "The host side is an in-memory stand-in for your own asset, work-order and drawing-link "
    + "tables. It holds no drawing data. Swap this one file for your data layer.";

  private assets: Asset[] = [...SAMPLE_ASSETS];
  private workOrders: WorkOrder[] = [];
  private maintenance: MaintenanceEntry[] = [...SAMPLE_MAINTENANCE];
  private requests: MaintenanceRequest[] = [...SAMPLE_REQUESTS];
  private isolation: IsolationPoint[] = [];
  private changes: ChangeRecord[] = [];
  private links: DrawingLink[] = [];
  private woSeq = 10_870;
  private reqSeq = 2_040;
  private isoSeq = 0;
  private chgSeq = 700;
  private mntSeq = 0;

  private today(): string { return new Date().toISOString().slice(0, 10); }

  async listAssets(): Promise<Asset[]> { return [...this.assets]; }

  async createAsset(asset: Omit<Asset, "no">): Promise<Asset> {
    const next = this.assets
      .map((a) => Number.parseInt(a.no.replace(/\D/g, ""), 10))
      .filter((n) => Number.isFinite(n))
      .reduce((max, n) => Math.max(max, n), 4400) + 1;
    const created: Asset = { ...asset, no: `AST-${next}` };
    this.assets = [...this.assets, created];
    return created;
  }

  async replaceAssets(assets: Asset[]): Promise<Asset[]> {
    this.assets = [...assets];
    this.links = [];
    return [...this.assets];
  }

  async listWorkOrders(): Promise<WorkOrder[]> { return [...this.workOrders]; }

  async createWorkOrder(wo: Omit<WorkOrder, "no" | "created">): Promise<WorkOrder> {
    this.woSeq += 1;
    const created: WorkOrder = { ...wo, no: `WO-${this.woSeq}`, created: this.today() };
    this.workOrders = [...this.workOrders, created];
    return created;
  }

  /**
   * Finishing a work order writes a maintenance-history line, the way a real
   * ERP would. That is host behaviour — nothing here touches the drawing.
   */
  async setWorkOrderStatus(no: string, status: WorkOrderStatus): Promise<WorkOrder | null> {
    const wo = this.workOrders.find((w) => w.no === no);
    if (!wo) return null;
    const wasFinished = wo.status === "Finished";
    wo.status = status;
    if (status === "Finished") {
      wo.finished = this.today();
      if (!wasFinished) {
        await this.addMaintenanceEntry({
          assetNo: wo.assetNo,
          text: wo.description,
          workOrderNo: wo.no
        });
      }
    } else {
      wo.finished = undefined;
    }
    return { ...wo };
  }

  async setWorkOrderAnchor(no: string, guid: string | undefined): Promise<WorkOrder | null> {
    const wo = this.workOrders.find((w) => w.no === no);
    if (!wo) return null;
    wo.anchorGuid = guid;
    return { ...wo };
  }

  async listMaintenance(): Promise<MaintenanceEntry[]> {
    return [...this.maintenance].sort((a, b) => b.date.localeCompare(a.date));
  }

  async addMaintenanceEntry(entry: Omit<MaintenanceEntry, "id" | "date">): Promise<MaintenanceEntry> {
    this.mntSeq += 1;
    const created: MaintenanceEntry = {
      ...entry,
      id: `M-${String(1000 + this.mntSeq).slice(1)}-N${this.mntSeq}`,
      date: this.today()
    };
    this.maintenance = [...this.maintenance, created];
    return created;
  }

  async listRequests(): Promise<MaintenanceRequest[]> {
    return [...this.requests].sort((a, b) => b.created.localeCompare(a.created));
  }

  async createRequest(
    req: Omit<MaintenanceRequest, "no" | "created" | "status">
  ): Promise<MaintenanceRequest> {
    this.reqSeq += 1;
    const created: MaintenanceRequest = {
      ...req,
      no: `REQ-${this.reqSeq}`,
      created: this.today(),
      status: "New"
    };
    this.requests = [...this.requests, created];
    return created;
  }

  async convertRequest(no: string): Promise<{ request: MaintenanceRequest; workOrder: WorkOrder } | null> {
    const req = this.requests.find((r) => r.no === no);
    if (!req || req.status !== "New") return null;
    const workOrder = await this.createWorkOrder({
      assetNo: req.assetNo,
      description: req.description,
      status: "Open",
      priority: "Normal",
      originFile: req.originFile,
      originTag: req.originTag
    });
    req.status = "Converted";
    req.workOrderNo = workOrder.no;
    return { request: { ...req }, workOrder };
  }

  async rejectRequest(no: string): Promise<MaintenanceRequest | null> {
    const req = this.requests.find((r) => r.no === no);
    if (!req || req.status !== "New") return null;
    req.status = "Rejected";
    return { ...req };
  }

  /* --------------------------------------------------------- isolation */

  async listIsolation(workOrderNo: string): Promise<IsolationPoint[]> {
    return this.isolation
      .filter((p) => p.workOrderNo === workOrderNo)
      .sort((a, b) => a.seq - b.seq);
  }

  async addIsolationPoint(point: Omit<IsolationPoint, "id" | "seq">): Promise<IsolationPoint> {
    this.isoSeq += 1;
    const seq = this.isolation.filter((p) => p.workOrderNo === point.workOrderNo).length + 1;
    const created: IsolationPoint = { ...point, id: `ISO-${this.isoSeq}`, seq };
    this.isolation = [...this.isolation, created];
    return created;
  }

  async setIsolationVerified(id: string, verified: boolean): Promise<IsolationPoint | null> {
    const p = this.isolation.find((x) => x.id === id);
    if (!p) return null;
    p.verified = verified;
    return { ...p };
  }

  async removeIsolationPoint(id: string): Promise<void> {
    const gone = this.isolation.find((p) => p.id === id);
    this.isolation = this.isolation.filter((p) => p.id !== id);
    // keep the sequence contiguous — the order is part of the safety case
    if (gone) {
      this.isolation
        .filter((p) => p.workOrderNo === gone.workOrderNo && p.seq > gone.seq)
        .forEach((p) => { p.seq -= 1; });
    }
  }

  /* ------------------------------------------------------------ changes */

  async listChanges(): Promise<ChangeRecord[]> {
    return [...this.changes].sort((a, b) => b.no.localeCompare(a.no));
  }

  async createChange(c: Omit<ChangeRecord, "no" | "created" | "status">): Promise<ChangeRecord> {
    this.chgSeq += 1;
    const created: ChangeRecord = {
      ...c, no: `MOC-${this.chgSeq}`, created: this.today(), status: "Raised"
    };
    this.changes = [...this.changes, created];
    return created;
  }

  async setChangeStatus(no: string, status: ChangeStatus): Promise<ChangeRecord | null> {
    const c = this.changes.find((x) => x.no === no);
    if (!c) return null;
    c.status = status;
    return { ...c };
  }

  async listLinks(fileName: string): Promise<DrawingLink[]> {
    return this.links.filter((l) => l.fileName === fileName);
  }

  async saveLinks(links: DrawingLink[]): Promise<void> {
    links.forEach((link) => {
      const i = this.links.findIndex((l) => l.fileName === link.fileName && l.tag === link.tag);
      if (i >= 0) this.links[i] = link; else this.links.push(link);
    });
  }

  async clearLinks(fileName: string): Promise<void> {
    this.links = this.links.filter((l) => l.fileName !== fileName);
  }
}

/* --------------------------------------------------------------- CSV load */

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let cur: string[] = [], val = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { val += '"'; i++; }
      else if (c === '"') quoted = false;
      else val += c;
    } else if (c === '"') quoted = true;
    else if (c === "," || c === ";" || c === "\t") { cur.push(val); val = ""; }
    else if (c === "\n") { cur.push(val); rows.push(cur); cur = []; val = ""; }
    else if (c !== "\r") val += c;
  }
  if (val.length || cur.length) { cur.push(val); rows.push(cur); }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

const norm = (s: string): string => s.trim().toLowerCase().replace(/[^a-z]/g, "");

/** Reads an asset register exported from the host system. No, Tag, Description. */
export function assetsFromCsv(text: string): Asset[] {
  const rows = parseCsv(text);
  if (rows.length < 2) throw new Error("needs a header row and at least one data row");
  const head = rows[0].map(norm);
  const col = (...names: string[]): number => head.findIndex((h) => names.includes(h));

  const iNo = col("no", "number", "assetno", "assetnumber");
  const iTag = col("tag", "tagno", "equipmentno", "equipment");
  if (iNo < 0 || iTag < 0) throw new Error("needs a No. column and a Tag column");
  const iDesc = col("description", "desc", "name");
  const iType = col("type");
  const iLoc = col("location", "loc");
  const iCrit = col("criticality", "crit");
  const iStatus = col("status");
  const iParent = col("parent", "parentno", "system", "functionallocation");

  const at = (r: string[], i: number): string => (i >= 0 ? (r[i] ?? "").trim() : "");
  const crit = (v: string): Asset["criticality"] =>
    /^h/i.test(v) ? "High" : /^l/i.test(v) ? "Low" : "Medium";

  return rows.slice(1)
    .filter((r) => at(r, iNo) !== "" || at(r, iTag) !== "")
    .map((r) => ({
      no: at(r, iNo),
      tag: at(r, iTag),
      description: at(r, iDesc),
      type: at(r, iType),
      location: at(r, iLoc),
      criticality: crit(at(r, iCrit)),
      status: at(r, iStatus) || "In service",
      // an imported register is flat until the host says otherwise
      level: "equipment" as const,
      parent: at(r, iParent) || undefined
    }));
}
