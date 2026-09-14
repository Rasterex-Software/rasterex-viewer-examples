/* ============================================================================
 * views.ts — the host-side pages
 *
 * Work Orders, Maintenance and Requests. Everything rendered here comes from
 * the HostAdapter; this file imports neither the SDK nor engine.ts, and it
 * never receives drawing data. The only thing that crosses over from the
 * Canvas side is a markup `guid` stored on a host record — which is exactly
 * the boundary the integration is meant to demonstrate.
 *
 * Inventory and Setup are deliberately not built. They say so.
 * ========================================================================== */

import type {
  Asset, HostAdapter, MaintenanceEntry, MaintenanceRequest, WorkOrder, WorkOrderStatus
} from "./host";
import { chip, esc } from "./ui";

export type ViewName = "assets" | "workorders" | "changes" | "maintenance";

export const VIEW_TITLES: Record<ViewName, { crumb: string; title: string }> = {
  assets:      { crumb: "Assets",      title: "Asset Drawing Explorer" },
  workorders:  { crumb: "Work Orders", title: "Work Orders" },
  changes:     { crumb: "Changes",     title: "Change Records" },
  maintenance: { crumb: "History",     title: "Maintenance History" }
};

/** Everything the pages need. Assembled by main.ts, read-only in here. */
export interface HostData {
  assets: Asset[];
  workOrders: WorkOrder[];
  maintenance: MaintenanceEntry[];
  requests: MaintenanceRequest[];
  host: HostAdapter;
  /** filters live in main.ts so they survive a re-render */
  woStatusFilter: "all" | WorkOrderStatus;
  woSearch: string;
  maintenanceAsset: string;
}

/** Actions the pages can ask main.ts to perform. */
export interface ViewActions {
  setWorkOrderStatus(no: string, status: WorkOrderStatus): void;
  convertRequest(no: string): void;
  rejectRequest(no: string): void;
  newRequest(): void;
  /** jump to the Assets page, select the tag, and select its markup in the Canvas */
  showOnDrawing(tag: string, guid: string | undefined): void;
  setWoFilter(status: "all" | WorkOrderStatus): void;
  setWoSearch(text: string): void;
  setMaintenanceAsset(assetNo: string): void;
  exportWorkOrders(): void;
}

const NOTE =
  `<svg class="i" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor"
     stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="9"/>
     <path d="M12 11v5M12 8h.01"/></svg>`;

const assetOf = (d: HostData, no: string): Asset | undefined =>
  d.assets.find((a) => a.no === no);

const assetLabel = (d: HostData, no: string): string => {
  const a = assetOf(d, no);
  return a ? `${a.no} · ${a.description}` : no;
};

const statusBadge = (s: string): string => {
  const cls = s === "Finished" || s === "Converted" ? "ok"
    : s === "Open" || s === "New" ? "warn"
    : s === "Rejected" ? "red" : "blue";
  return `<span class="badge ${cls}">${esc(s)}</span>`;
};

/* -------------------------------------------------------------- work orders */

export function renderWorkOrders(d: HostData): string {
  const all = d.workOrders;
  const q = d.woSearch.trim().toLowerCase();
  const rows = all
    .filter((w) => d.woStatusFilter === "all" || w.status === d.woStatusFilter)
    .filter((w) => !q
      || w.no.toLowerCase().includes(q)
      || w.description.toLowerCase().includes(q)
      || assetLabel(d, w.assetNo).toLowerCase().includes(q)
      || (w.originTag ?? "").toLowerCase().includes(q))
    .sort((a, b) => b.no.localeCompare(a.no));

  const count = (s: WorkOrderStatus): number => all.filter((w) => w.status === s).length;
  const fromCanvas = all.filter((w) => w.anchorGuid).length;

  const opt = (v: "all" | WorkOrderStatus, label: string): string =>
    `<option value="${v}"${d.woStatusFilter === v ? " selected" : ""}>${esc(label)}</option>`;

  const body = rows.length === 0
    ? `<div class="hv-empty"><b>${all.length === 0 ? "No work orders yet" : "Nothing matches this filter"}</b>
        ${all.length === 0
          ? "Work orders are created from the Assets page: pick a linked tag, anchor a markup on the drawing, "
            + "and the order is raised against that asset with the markup guid attached."
          : "Clear the search or choose another status."}</div>`
    : `<table class="hv"><thead><tr>
        <th>No. ${chip("host")}</th><th>Asset ${chip("host")}</th><th>Description</th>
        <th>Status</th><th>Priority</th><th>Created</th>
        <th>Raised from ${chip("engine")}</th><th></th>
      </tr></thead><tbody>`
      + rows.map((w) => {
        const next: WorkOrderStatus | null =
          w.status === "Open" ? "Released" : w.status === "Released" ? "Finished" : null;
        return `<tr>
          <td class="no">${esc(w.no)}</td>
          <td>${esc(assetLabel(d, w.assetNo))}</td>
          <td>${esc(w.description)}</td>
          <td>${statusBadge(w.status)}${w.finished ? `<div class="no" style="margin-top:3px;color:var(--ink-2)">${esc(w.finished)}</div>` : ""}</td>
          <td>${esc(w.priority)}</td>
          <td class="no">${esc(w.created)}</td>
          <td>${w.originTag
            ? `<span class="anchor-pill" data-showtag="${esc(w.originTag)}" data-guid="${esc(w.anchorGuid ?? "")}"
                 title="${w.anchorGuid ? "Select this markup on the drawing" : "No markup anchor stored"}"
              >${esc(w.originTag)}${w.anchorGuid ? " ⌖" : ""}</span>`
            + (w.originFile ? `<div class="no" style="color:var(--ink-2);margin-top:3px">${esc(w.originFile)}</div>` : "")
            : `<span style="color:var(--ink-3)">—</span>`}</td>
          <td class="act-cell">
            ${next ? `<button class="sbtn pri" data-wo="${esc(w.no)}" data-to="${next}">${next === "Released" ? "Release" : "Finish"}</button>` : ""}
            ${w.status !== "Open" ? `<button class="sbtn" data-wo="${esc(w.no)}" data-to="Open">Reopen</button>` : ""}
          </td></tr>`;
      }).join("")
      + "</tbody></table>";

  return `<div class="hv-bar">
      <select id="wo-filter" aria-label="Status filter">
        ${opt("all", `All (${all.length})`)}${opt("Open", `Open (${count("Open")})`)}
        ${opt("Released", `Released (${count("Released")})`)}${opt("Finished", `Finished (${count("Finished")})`)}
      </select>
      <input type="text" id="wo-search" placeholder="Search no., asset, tag…" value="${esc(d.woSearch)}"
             aria-label="Search work orders" style="min-width:220px">
      <div class="sp"></div>
      <button class="sbtn" id="wo-export"${all.length ? "" : " disabled"}>Export to CSV</button>
    </div>
    <div class="hv-wrap">
      <div class="hv-note">${NOTE}<div>Every field on this page is a ${chip("host")} record — the Business
        Central Work Order table, standing in as an in-memory list. The only thing that came from the
        drawing is the tag and markup anchor in <b>Raised from</b>, and that is the whole point of the
        integration: the host owns the order, the Canvas owns the position, and a guid joins them.</div></div>
      <div class="hv-cues">
        <div class="hv-cue amber"><div class="v">${count("Open")}</div><div class="l">Open</div></div>
        <div class="hv-cue"><div class="v">${count("Released")}</div><div class="l">Released</div></div>
        <div class="hv-cue green"><div class="v">${count("Finished")}</div><div class="l">Finished</div></div>
        <div class="hv-cue grey"><div class="v">${fromCanvas}</div><div class="l">Anchored to a markup</div></div>
      </div>
      ${body}
    </div>`;
}

/* ------------------------------------------------------------- maintenance */

export function renderMaintenance(d: HostData): string {
  const rows = d.maintenance
    .filter((m) => d.maintenanceAsset === "all" || m.assetNo === d.maintenanceAsset);
  const hours = rows.reduce((sum, m) => sum + (m.hours ?? 0), 0);
  const withWo = rows.filter((m) => m.workOrderNo).length;

  const assetOptions = ['<option value="all">All assets</option>']
    .concat(d.assets
      .filter((a) => d.maintenance.some((m) => m.assetNo === a.no))
      .map((a) => `<option value="${esc(a.no)}"${d.maintenanceAsset === a.no ? " selected" : ""}>`
        + `${esc(a.no)} · ${esc(a.description)}</option>`))
    .join("");

  const body = rows.length === 0
    ? `<div class="hv-empty"><b>No history for this selection</b>
        Finishing a work order writes a line here automatically.</div>`
    : `<table class="hv"><thead><tr>
        <th>Date ${chip("host")}</th><th>Asset</th><th>Work performed</th>
        <th>Hours</th><th>Work order</th></tr></thead><tbody>`
      + rows.map((m) => `<tr>
          <td class="no">${esc(m.date)}</td>
          <td>${esc(assetLabel(d, m.assetNo))}</td>
          <td>${esc(m.text)}</td>
          <td class="no">${m.hours === undefined ? "—" : m.hours.toFixed(1)}</td>
          <td class="no">${m.workOrderNo ? esc(m.workOrderNo) : "—"}</td>
        </tr>`).join("")
      + "</tbody></table>";

  return `<div class="hv-bar">
      <select id="mn-asset" aria-label="Asset filter">${assetOptions}</select>
      <div class="sp"></div>
    </div>
    <div class="hv-wrap">
      <div class="hv-note">${NOTE}<div>The asset's service record, ${chip("host")} throughout. Lines are
        written here when a work order is set to Finished, so the history you see for an asset includes
        the ones raised from the drawing.</div></div>
      <div class="hv-cues">
        <div class="hv-cue"><div class="v">${rows.length}</div><div class="l">Entries</div></div>
        <div class="hv-cue green"><div class="v">${hours.toFixed(1)}</div><div class="l">Hours logged</div></div>
        <div class="hv-cue grey"><div class="v">${withWo}</div><div class="l">From a work order</div></div>
      </div>
      ${body}
    </div>`;
}

