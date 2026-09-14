/* ============================================================================
 * ui.ts — rendering helpers
 *
 * Pure presentation. Every renderer takes a provenance marker, because in this
 * build a value on screen without a stated source is a bug.
 * ========================================================================== */

export type Provenance = "engine" | "host";

export const $ = (id: string): HTMLElement => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`missing element #${id}`);
  return el;
};

/** Escapes text for insertion into HTML. Everything user- or engine-supplied goes through this. */
export const esc = (v: unknown): string =>
  String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

export const chip = (p: Provenance): string =>
  `<span class="prov ${p}" title="${p === "engine"
    ? "returned by an @rasterex/viewer call"
    : "from the host system's own records"}">${p.toUpperCase()}</span>`;

/** A labelled value. `p` states where the value came from — it is not optional. */
export const field = (label: string, value: string, p: Provenance, cls = ""): string =>
  `<div class="fld"><dt>${esc(label)}${chip(p)}</dt><dd class="${cls}">${value}</dd></div>`;

export const emptyPart = (title: string, body: string): string =>
  `<div class="emptypart"><b>${esc(title)}</b>${esc(body)}</div>`;

/* ------------------------------------------------------------- fast tabs */

const openTabs: Record<string, boolean> = {};

export function fastTab(id: string, title: string, meta: string, body: string,
                        defaultOpen = true): string {
  const open = openTabs[id] ?? defaultOpen;
  return `<section class="fasttab${open ? "" : " closed"}" data-ft="${esc(id)}">
    <button class="ft-head"><svg class="chev" width="12" height="12" viewBox="0 0 24 24" fill="none"
      stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="m6 9 6 6 6-6"/></svg>
      <b>${esc(title)}</b><span class="sum">${esc(meta)}</span></button>
    <div class="ft-body">${body}</div></section>`;
}

export function bindFastTabs(): void {
  document.querySelectorAll<HTMLElement>(".fasttab").forEach((t) => {
    const head = t.querySelector<HTMLButtonElement>(".ft-head");
    if (!head) return;
    head.addEventListener("click", () => {
      t.classList.toggle("closed");
      openTabs[t.dataset.ft!] = !t.classList.contains("closed");
    });
  });
}

export const resetFastTabs = (): void => {
  for (const k of Object.keys(openTabs)) delete openTabs[k];
};

/* ------------------------------------------------------------ notify bar */

export type NotifyKind = "info" | "ok" | "warn";

export function notify(kind: NotifyKind, html: string): void {
  const icon = kind === "warn"
    ? '<path d="M12 9v4M12 17h.01"/><path d="M10.3 3.9 1.9 18a2 2 0 0 0 1.7 3h16.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/>'
    : kind === "ok"
      ? '<path d="M20 6 9 17l-5-5"/>'
      : '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>';
  $("notify").innerHTML =
    `<div class="notif ${kind === "info" ? "" : kind}">
      <svg class="i" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${icon}</svg>
      <p>${html}</p>
      <button class="x" aria-label="Dismiss">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
    </div>`;
  $("notify").querySelector<HTMLButtonElement>(".x")
    ?.addEventListener("click", () => clearNotify());
}

export const clearNotify = (): void => { $("notify").innerHTML = ""; };

/* ------------------------------------------------------------ trace panel */

export interface LogLine {
  kind: "call" | "return" | "event" | "warn" | "error" | "host";
  text: string;
  ms?: number;
}

const CLASS: Record<LogLine["kind"], string> = {
  call: "call", return: "ret", event: "evt", warn: "warnl", error: "errl", host: "al"
};
const ARROW: Record<LogLine["kind"], string> = {
  call: "&rarr;", return: "&larr;", event: "&bull;", warn: "!", error: "×", host: "BC"
};

export class TraceLog {
  private readonly started = performance.now();
  private count = 0;

  write(line: LogLine): void {
    this.count += 1;
    const t = ((performance.now() - this.started) / 1000).toFixed(2);
    const row = document.createElement("div");
    row.className = CLASS[line.kind];
    row.innerHTML = `<span class="t">+${t}s</span><span class="a">${ARROW[line.kind]}</span>`
      + `<span class="c">${esc(line.text)}</span>`
      + (line.ms === undefined ? "" : `<span class="ms">${line.ms} ms</span>`);
    const log = $("log");
    log.appendChild(row);
    log.scrollTop = log.scrollHeight;
    $("logn").textContent = String(this.count);
  }

  clear(): void {
    this.count = 0;
    $("log").innerHTML = "";
    $("logn").textContent = "0";
  }
}
