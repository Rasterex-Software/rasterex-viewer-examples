/* ============================================================================
 * tracks.ts — the three jobs a drawing does inside an asset system
 *
 * These are not features picked because the SDK has them. They are the places
 * where maintenance work genuinely cannot be done in a table, which is why
 * every one of them is done on a printout today:
 *
 *   1. Commission  — the tags on the drawings against the asset register.
 *                    The single worst week of any handover.
 *   2. Isolate     — which valves close, in what order, before anyone touches
 *                    live equipment. Legally required, done with a pen.
 *   3. Red-line    — the plant does not match the drawing; that mark-up starts
 *                    a management-of-change process.
 *
 * Everything here is host-side presentation. No SDK, no drawing data.
 * ========================================================================== */

import type {
  Asset, ChangeRecord, IsolationPoint, WorkOrder
} from "./host";
import { chip, esc } from "./ui";

export type TrackId = "commission" | "isolate" | "redline";

export interface TrackDef {
  id: TrackId;
  title: string;
  blurb: string;
  /** what it replaces today */
  today: string;
  steps: string[];
}

export const TRACKS: TrackDef[] = [
  {
    id: "commission",
    title: "Commission a plant",
    blurb: "Check the tags on the drawings against the asset register, and find "
      + "what is missing on either side.",
    today: "Today: two spreadsheets and a fortnight.",
    steps: ["Open the drawing", "Read the tags", "Read the reconciliation"]
  },
  {
    id: "isolate",
    title: "Plan an isolation",
    blurb: "Mark the isolation points on the P&ID in sequence. They become the "
      + "lockout checklist on the work order, and each step leads back to its spot.",
    today: "Today: a printout and a pen.",
    steps: ["Open the drawing", "Mark the isolation points", "Check the work order"]
  },
  {
    id: "redline",
    title: "Red-line a change",
    blurb: "The plant does not match the drawing. Mark it, classify it, and raise "
      + "the change record with the mark-up attached.",
    today: "Today: mark the print, photograph it, email it.",
    steps: ["Open the drawing", "Mark the discrepancy", "Raise the change"]
  }
];

/* ------------------------------------------------------- reconciliation */

export interface Reconciliation {
  drawing: string;
  /** tag on the drawing, record in the register */
  matched: { tag: string; asset: Asset }[];
  /** on the drawing, nothing in the register */
  onlyOnDrawing: { tag: string; suggestion: Asset | null }[];
  /** in the register, not found on this drawing */
  onlyInRegister: Asset[];
  /** the same tag on more than one block */
  duplicates: string[];
  /** blocks carrying the attribute but with no value */
  blank: number;
  /** blocks the engine returned with no usable identity */
  unattributable: number;
}

const pct = (n: number, of: number): string =>
  of === 0 ? "—" : `${Math.round((n / of) * 100)}%`;

export function renderReconciliation(r: Reconciliation): string {
  const total = r.matched.length + r.onlyOnDrawing.length;
  const problems = r.onlyOnDrawing.length + r.onlyInRegister.length
    + r.duplicates.length + r.blank + r.unattributable;

  const list = (rows: string[], empty: string): string =>
    rows.length === 0 ? `<p class="hint">${esc(empty)}</p>`
      : `<ul class="mini">${rows.join("")}</ul>`;

  return `<div class="hv-wrap">
    <div class="hv-note">
      <div>A handover report, not a feature demo. The left column came out of the drawing
        ${chip("engine")}; the right came out of the register ${chip("host")}. Everything below is the
        difference between the two — which is the thing nobody can produce on the day they take over
        a plant.</div>
    </div>

    <div class="hv-cues">
      <div class="hv-cue green"><div class="v">${r.matched.length}</div>
        <div class="l">Matched · ${pct(r.matched.length, total)} of what is drawn</div></div>
      <div class="hv-cue amber"><div class="v">${r.onlyOnDrawing.length}</div>
        <div class="l">On the drawing, no record</div></div>
      <div class="hv-cue amber"><div class="v">${r.onlyInRegister.length}</div>
        <div class="l">In the register, not drawn here</div></div>
      <div class="hv-cue grey"><div class="v">${problems}</div>
        <div class="l">Items needing a decision</div></div>
    </div>

    <div class="recon">
      <section>
        <h3>On the drawing, nothing in the register ${chip("engine")}</h3>
        <p class="hint">Either the plant has equipment nobody registered, or the tag is spelled
          differently on the two sides. Both are worth knowing before go-live.</p>
        ${list(r.onlyOnDrawing.map((u) => `<li><div class="r1"><b>${esc(u.tag)}</b>
            ${u.suggestion ? `<span class="badge warn">near ${esc(u.suggestion.tag)}</span>` : ""}</div>
            <p>${u.suggestion
              ? `The register has <b>${esc(u.suggestion.tag)}</b> (${esc(u.suggestion.no)}). Same key once the
                 trailing suffix is dropped — a naming decision, not a missing asset.`
              : "No row in the register comes close."}</p></li>`),
          "Everything drawn has a record.")}
      </section>

      <section>
        <h3>In the register, not found on this drawing ${chip("host")}</h3>
        <p class="hint">Normal for equipment that lives on another sheet. Suspicious for anything
          that ought to be on this one.</p>
        ${list(r.onlyInRegister.map((a) => `<li><div class="r1"><b>${esc(a.tag)}</b>
            <span class="badge grey">${esc(a.no)}</span></div>
            <p>${esc(a.description)}${a.location ? ` · ${esc(a.location)}` : ""}</p></li>`),
          "Every registered asset appears on this drawing.")}
      </section>

      <section>
        <h3>Data quality ${chip("engine")}</h3>
        ${list([
          r.duplicates.length
            ? `<li><div class="r1"><b>Duplicate tags</b><span class="badge warn">${r.duplicates.length}</span></div>
               <p>The same tag on more than one block: <span class="mono">${esc(r.duplicates.join(", "))}</span>.
               One of them is wrong, and a work order raised against it goes to the wrong place.</p></li>` : "",
          r.blank
            ? `<li><div class="r1"><b>Blank tag values</b><span class="badge warn">${r.blank}</span></div>
               <p>Blocks that carry the attribute but no value. Invisible on a printout,
               and they will never match anything.</p></li>` : "",
          r.unattributable
            ? `<li><div class="r1"><b>Unattributable rows</b><span class="badge red">${r.unattributable}</span></div>
               <p>Attribute rows the engine returned without a usable block identity. They are excluded
               rather than matched by position — a wrong link is worse than a missing one.</p></li>` : ""
        ].filter(Boolean), "No duplicates, no blanks, nothing unattributable.")}
      </section>
    </div>

    <div class="row" style="display:flex;gap:8px;margin-top:18px">
      <button class="sbtn pri" id="rc-export">Export the reconciliation</button>
    </div>
  </div>`;
}

/* ------------------------------------------------------------- isolation */

export function renderIsolationPanel(points: IsolationPoint[], wo: WorkOrder | null,
                                     capturing: boolean): string {
  if (!wo) {
    return `<div class="emptypart" style="padding:18px 0">
      <b>No work order selected</b>
      An isolation belongs to a job. Pick a linked tag and raise a work order first, or choose one
      on the Work Orders page.</div>`;
  }
  const head = `<div class="isohead">
      <div><b>${esc(wo.no)}</b><span>${esc(wo.description)}</span></div>
      <span class="badge ${points.length ? "ok" : "grey"}">${points.length} point${points.length === 1 ? "" : "s"}</span>
    </div>`;

  const body = points.length === 0
    ? `<p class="hint">Nothing marked yet. Every point you mark on the drawing is added here in the
        order you mark it — and the order is part of the safety case, not a preference.</p>`
    : `<ol class="isolist">${points.map((p) => `
        <li class="${p.verified ? "done" : ""}">
          <label class="isochk"><input type="checkbox" data-iso-verify="${esc(p.id)}"
            ${p.verified ? "checked" : ""}><span class="n">${p.seq}</span></label>
          <div class="tx">
            <div class="r1"><b>${esc(p.action)}</b> <span class="mono">${esc(p.tag)}</span></div>
            ${p.note ? `<p>${esc(p.note)}</p>` : ""}
          </div>
          <button class="sbtn" data-iso-show="${esc(p.guid)}">Show</button>
          <button class="sbtn" data-iso-del="${esc(p.id)}" aria-label="Remove">×</button>
        </li>`).join("")}</ol>`;

  return head + body + `<div class="resolvebtns">
      <button class="sbtn ${capturing ? "" : "pri"}" id="iso-toggle">
        ${capturing ? "Stop marking" : "Mark isolation points"}</button>
      ${points.length ? `<button class="sbtn" id="iso-print">Isolation certificate</button>` : ""}
    </div>
    ${capturing ? `<p class="hint" style="margin-top:8px">Marking is on. Draw on the drawing at each
      point that has to be isolated — the engine returns an id for every mark, and that is what ties
      the step to the place.</p>` : ""}`;
}

export function isolationCertificate(wo: WorkOrder, asset: Asset | undefined,
                                     points: IsolationPoint[], drawing: string): string {
  return `<div class="dlg" role="dialog" aria-label="Isolation certificate" style="width:min(720px,100%)">
    <div class="dlg-h"><h2>Isolation certificate</h2>${chip("host")}<div class="sp"></div>
      <button class="dclose" data-x aria-label="Close">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>
    <div class="dlg-b">
      <dl class="wo-facts">
        <div><dt>Work order</dt><dd class="mono">${esc(wo.no)}</dd></div>
        <div><dt>Asset</dt><dd>${esc(wo.assetNo)}${asset ? ` · ${esc(asset.description)}` : ""}</dd></div>
        <div><dt>Drawing</dt><dd class="mono">${esc(drawing)}</dd></div>
        <div><dt>Points</dt><dd>${points.length}</dd></div>
      </dl>
      <ol class="isolist plain">${points.map((p) => `<li>
        <span class="n">${p.seq}</span>
        <div class="tx"><div class="r1"><b>${esc(p.action)}</b> <span class="mono">${esc(p.tag)}</span></div>
        ${p.note ? `<p>${esc(p.note)}</p>` : ""}
        <p class="mono" style="font-size:10.5px;color:var(--ink-3)">markup ${esc(p.guid)}</p></div></li>`).join("")}
      </ol>
      <p class="hint">Every line carries the id of the mark it was drawn as, so the sheet a technician
        signs and the spot on the drawing cannot drift apart. That link is the whole reason to do this
        on the drawing rather than in a list.</p>
    </div>
    <div class="dlg-f"><button class="sbtn pri" data-x>Close</button></div></div>`;
}

/* --------------------------------------------------------------- changes */

export function renderChanges(changes: ChangeRecord[]): string {
  const byStatus = (s: ChangeRecord["status"]): number => changes.filter((c) => c.status === s).length;

  const body = changes.length === 0
    ? `<div class="hv-empty"><b>No change records</b>
        Red-line a discrepancy on the drawing and it arrives here, with the mark-up attached.</div>`
    : `<table class="hv"><thead><tr>
        <th>No. ${chip("host")}</th><th>What</th><th>Where ${chip("engine")}</th>
        <th>Raised by</th><th>Created</th><th>Status</th><th></th></tr></thead><tbody>`
      + changes.map((c) => `<tr>
          <td class="no">${esc(c.no)}</td>
          <td><b>${esc(c.kind)}</b><div style="color:var(--ink-2)">${esc(c.description)}</div></td>
          <td>${c.tag ? `<span class="anchor-pill" data-chg-show="${esc(c.guid)}"
                data-chg-tag="${esc(c.tag)}">${esc(c.tag)} ⌖</span>`
              : `<span class="anchor-pill" data-chg-show="${esc(c.guid)}">on drawing ⌖</span>`}
            <div class="no" style="color:var(--ink-2);margin-top:3px">${esc(c.drawing)}</div></td>
          <td>${esc(c.raisedBy)}</td>
          <td class="no">${esc(c.created)}</td>
          <td><span class="badge ${c.status === "Approved" ? "ok" : c.status === "Rejected" ? "red"
              : c.status === "Under review" ? "blue" : "warn"}">${esc(c.status)}</span></td>
          <td class="act-cell">
            ${c.status === "Raised" ? `<button class="sbtn" data-chg="${esc(c.no)}" data-to="Under review">Review</button>` : ""}
            ${c.status === "Under review" ? `<button class="sbtn pri" data-chg="${esc(c.no)}" data-to="Approved">Approve</button>
              <button class="sbtn" data-chg="${esc(c.no)}" data-to="Rejected">Reject</button>` : ""}
          </td></tr>`).join("")
      + "</tbody></table>";

  return `<div class="hv-wrap">
    <div class="hv-note"><div>A change record starts life as a mark on a drawing. Keeping the drawing
      and the plant aligned is a legal requirement in regulated industries, and the reason it slips is
      that the mark and the record live in different places. Here they do not: every row keeps the
      id of the mark-up ${chip("engine")} it came from.</div></div>
    <div class="hv-cues">
      <div class="hv-cue amber"><div class="v">${byStatus("Raised")}</div><div class="l">Raised</div></div>
      <div class="hv-cue"><div class="v">${byStatus("Under review")}</div><div class="l">Under review</div></div>
      <div class="hv-cue green"><div class="v">${byStatus("Approved")}</div><div class="l">Approved</div></div>
      <div class="hv-cue grey"><div class="v">${changes.length}</div><div class="l">Total</div></div>
    </div>
    ${body}
  </div>`;
}
