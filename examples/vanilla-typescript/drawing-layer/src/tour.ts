/* ============================================================================
 * tour.ts — the self-guided walkthrough
 *
 * Nobody is on a call with the visitor, so the demo has to teach itself. It
 * opens by asking which of the three jobs they want to see rather than
 * marching everyone through the same four steps: a reliability engineer and a
 * commissioning manager are not looking for the same thing.
 *
 * Each step names the SDK call behind it, because the audience for this page
 * is people who decide whether to npm install something.
 * ========================================================================== */

import { TRACKS, type TrackId } from "./tracks";

export type StepId = "open" | "read" | "act" | "back";

interface Step {
  id: StepId;
  title: string;
  hint: string;
  done: string;
  call: string;
}

/** Step 3 and 4 differ per track; steps 1 and 2 never do. */
const STEPS: Record<TrackId, Step[]> = {
  commission: [
    { id: "open", title: "Open the drawing", hint: "Use the sample, or drop in a PDF, DWG, DXF or DGN of your own.",
      done: "The engine parsed it. Pan and zoom are the engine's, not ours.",
      call: "documents.openFile(File)" },
    { id: "read", title: "Read the tags out of it", hint: "Choose Link drawing.",
      done: "Tags came out of the block attributes and were matched against the register. "
        + "No manual tagging pass.",
      call: "blocks.getBlocks() → blocks.getAttributes()" },
    { id: "act", title: "Read the reconciliation", hint: "Open the Reconciliation panel on the right.",
      done: "Both directions: drawn but unregistered, registered but not drawn, duplicates, blanks.",
      call: "your own comparison, on engine data" },
    { id: "back", title: "Take the findings with you", hint: "Export the reconciliation.",
      done: "A handover report nobody can produce on the day they take over a plant.",
      call: "host-side export" }
  ],
  isolate: [
    { id: "open", title: "Open the drawing", hint: "Use the sample, or drop in a PDF, DWG, DXF or DGN of your own.",
      done: "The engine parsed it. Pan and zoom are the engine's, not ours.",
      call: "documents.openFile(File)" },
    { id: "read", title: "Read the tags out of it", hint: "Choose Link drawing.",
      done: "Now the drawing and the asset register know about each other.",
      call: "blocks.getBlocks() → blocks.getAttributes()" },
    { id: "act", title: "Mark the isolation points", hint: "Open the Isolation panel and mark each "
        + "valve or breaker, in the order it should be done.",
      done: "Each mark is a step on the work order, in sequence, with the action recorded.",
      call: 'annotations.on("createdWithDetail") → your own insert' },
    { id: "back", title: "Follow a step back to its place", hint: "Press Show on any step.",
      done: "The certificate a technician signs and the spot on the drawing cannot drift apart.",
      call: "annotations.select({ guid })" }
  ],
  redline: [
    { id: "open", title: "Open the drawing", hint: "Use the sample, or drop in a PDF, DWG, DXF or DGN of your own.",
      done: "The engine parsed it. Pan and zoom are the engine's, not ours.",
      call: "documents.openFile(File)" },
    { id: "read", title: "Read the tags out of it", hint: "Choose Link drawing.",
      done: "So a red-line can name the equipment it is about.",
      call: "blocks.getBlocks() → blocks.getAttributes()" },
    { id: "act", title: "Cloud what does not match", hint: "Open the Red-line panel and mark the "
        + "discrepancy, then say what the field found.",
      done: "A change record with the mark-up attached, not a photograph of a printout.",
      call: 'annotations.on("createdWithDetail") → your own insert' },
    { id: "back", title: "Find it again from the record", hint: "Open Changes and press the location "
        + "chip on the row.",
      done: "Whoever reviews the change lands on the exact spot that raised it.",
      call: "annotations.select({ guid })" }
  ]
};

/** One mark per track, drawn from the work itself rather than from a generic set:
 *  two columns being reconciled, a valve with a lock through it, a revision cloud. */
const ICONS: Record<TrackId, string> = {
  // two lists set against each other, with a tick on one side
  commission: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"
      stroke-linecap="round" stroke-linejoin="round">
    <rect x="2.5" y="3.5" width="8" height="17" rx="1.2"/>
    <rect x="13.5" y="3.5" width="8" height="17" rx="1.2"/>
    <path d="M5 7.5h3.5M5 11h3.5M16 7.5h3.5M16 11h3.5"/>
    <path d="M15.6 16.2 17 17.6l3-3.2"/>
  </svg>`,
  // a line valve with a lock on it — the whole point of an isolation
  isolate: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"
      stroke-linecap="round" stroke-linejoin="round">
    <path d="M1.5 7.5h3M19.5 7.5h3"/>
    <path d="M4.5 4v7l7.5-3.5z"/><path d="M19.5 4v7L12 7.5z"/>
    <rect x="8" y="15" width="8" height="6" rx="1.2"/>
    <path d="M9.9 15v-1.8a2.1 2.1 0 0 1 4.2 0V15"/>
  </svg>`,
  // a revision cloud, which is literally what the track draws
  redline: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"
      stroke-linecap="round" stroke-linejoin="round">
    <path d="M7.6 6.4a2.6 2.6 0 0 1 4-.9 2.6 2.6 0 0 1 4.1.8 2.6 2.6 0 0 1 3.4 3 2.6 2.6 0 0 1 .1 4
       2.6 2.6 0 0 1-3.5 2.9 2.6 2.6 0 0 1-4.1.6 2.6 2.6 0 0 1-3.9-1.2 2.6 2.6 0 0 1-2.5-3.4
       2.6 2.6 0 0 1 .3-4 2.6 2.6 0 0 1 2.1-1.8z"/>
    <path d="M12 9.3v3.4M12 15.4v.1" stroke-width="1.9"/>
  </svg>`
};

export interface TourHost {
  onSample(): void;
  onPickTrack(id: TrackId): void;
  onComplete(): void;
  onAbout(): void;
}

export class Tour {
  private track: TrackId | null = null;
  private readonly done = new Set<StepId>();
  private dismissed = false;
  private completedFired = false;

  constructor(private readonly el: HTMLElement, private readonly host: TourHost) {
    this.render();
  }

  setTrack(id: TrackId): void {
    this.track = id;
    this.completedFired = false;
    this.render();
  }

  complete(step: StepId): void {
    if (this.done.has(step)) return;
    this.done.add(step);
    this.render();
    const steps = this.track ? STEPS[this.track] : [];
    if (steps.length > 0 && steps.every((s) => this.done.has(s.id)) && !this.completedFired) {
      this.completedFired = true;
      window.setTimeout(() => this.host.onComplete(), 600);
    }
  }

  isDone(step: StepId): boolean { return this.done.has(step); }

  reset(): void {
    this.track = null;
    this.done.clear();
    this.dismissed = false;
    this.completedFired = false;
    this.render();
  }

  /** The chooser is a modal at body level; the step list is a companion panel in
   *  the asset column. Two mount points, because the column is hidden on the
   *  host pages and a panel inside a hidden subtree is hidden too. */
  private get chooserEl(): HTMLElement | null {
    return document.getElementById("chooser");
  }

  private closeChooser(): void {
    const c = this.chooserEl;
    if (!c) return;
    c.hidden = true;
    c.innerHTML = "";
  }

  private render(): void {
    if (this.dismissed) {
      this.el.innerHTML = "";
      this.el.classList.remove("on");
      this.closeChooser();
      return;
    }

    if (!this.track) {
      this.el.innerHTML = "";
      this.el.classList.remove("on");
      this.renderChooser();
      return;
    }

    this.closeChooser();
    this.el.classList.add("on");

    const steps = STEPS[this.track];
    const current = steps.find((s) => !this.done.has(s.id));
    const def = TRACKS.find((t) => t.id === this.track)!;

    this.el.innerHTML = `
      <div class="tour-head">
        <button class="tour-back" data-tour="chooser" aria-label="Choose another">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            stroke-width="2.4" stroke-linecap="round"><path d="m15 6-6 6 6 6"/></svg></button>
        <b>${def.title}</b>
        <span class="sp"></span>
        <span class="tour-count">${this.done.size} / ${steps.length}</span>
        <button class="tour-x" data-tour="close" aria-label="Hide">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
      </div>
      <ol class="tour-list">
        ${steps.map((s, i) => {
          const done = this.done.has(s.id);
          const active = current?.id === s.id;
          return `<li class="${done ? "done" : active ? "active" : ""}">
            <span class="n">${done ? "✓" : i + 1}</span>
            <div class="tx">
              <b>${s.title}</b>
              <p>${done ? s.done : active ? s.hint : ""}</p>
              ${done || active ? `<code>${s.call}</code>` : ""}
            </div></li>`;
        }).join("")}
      </ol>
      ${current?.id === "open"
        ? `<div class="tour-cta"><button class="sbtn pri" data-tour="sample">Open the sample drawing</button></div>`
        : ""}`;

    this.bind();
  }

  /** The opening screen has about five seconds to say what this is before the
   *  visitor decides it is another vendor microsite. It stays translucent rather
   *  than opaque on purpose: the platform behind it is half the argument, and
   *  blanking it out throws that away. */
  private renderChooser(): void {
    const c = this.chooserEl;
    if (!c) return;
    c.hidden = false;
    c.innerHTML = `
      <div class="chooser" role="dialog" aria-modal="true" aria-label="Choose a workflow">
        <div class="ch-head">
          <span class="ch-mark" aria-hidden="true">
            <svg viewBox="0 0 24 24"><rect x="1" y="1" width="22" height="22" rx="3" fill="#4c9bf0"/>
              <path d="M6 18V6h5.2a3.4 3.4 0 0 1 0 6.8H8.7L13 18" fill="none" stroke="#0b1119"
                stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/></svg></span>
          <span class="ch-eyebrow">Rasterex · the drawing layer</span>
          <span class="sp"></span>
          <button class="ch-x" data-tour="close" aria-label="Close">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor"
              stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
        </div>

        <div class="ch-body">
          <h2>Three jobs a maintenance team still does on a printout.</h2>
          <p class="ch-intro">The platform behind this window is a stand-in for yours. The framed
            panel in the middle is the part you would license — the Rasterex engine, mounted from an
            npm package, opening <b>PDF, DWG, DXF, DGN, IFC and TIFF</b>. Pick one and walk it
            through, or upload a drawing of your own at any point.</p>

          <div class="ch-tracks">
            ${TRACKS.map((t) => `<button class="ch-track" data-track="${t.id}">
                <span class="ch-ico" aria-hidden="true">${ICONS[t.id]}</span>
                <span class="ch-tx">
                  <b>${t.title}</b>
                  <span class="bl">${t.blurb}</span>
                  <i>${t.today}</i>
                </span>
                <span class="ch-go" aria-hidden="true">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                    stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14m-6-6 6 6-6 6"/></svg></span>
              </button>`).join("")}
          </div>
        </div>

        <div class="ch-foot">
          <button class="ch-link" data-tour="about">Who is Rasterex, and how do I test this?</button>
          <span class="sp"></span>
          <button class="ch-skip" data-tour="close">Just let me look around</button>
        </div>
      </div>`;

    // clicking the backdrop is a dismissal, same as the skip link
    c.addEventListener("click", (e) => {
      if (e.target === c) { this.dismissed = true; this.render(); }
    });
    this.bind(c);
  }

  private bind(root: HTMLElement = this.el): void {
    root.querySelectorAll<HTMLButtonElement>('[data-tour="close"]').forEach((b) =>
      b.addEventListener("click", () => { this.dismissed = true; this.render(); }));
    root.querySelector<HTMLButtonElement>('[data-tour="sample"]')
      ?.addEventListener("click", () => this.host.onSample());
    root.querySelector<HTMLButtonElement>('[data-tour="about"]')
      ?.addEventListener("click", () => this.host.onAbout());
    root.querySelector<HTMLButtonElement>('[data-tour="chooser"]')
      ?.addEventListener("click", () => { this.track = null; this.done.clear(); this.render(); });
    root.querySelectorAll<HTMLButtonElement>("[data-track]").forEach((b) =>
      b.addEventListener("click", () => {
        const id = b.dataset.track as TrackId;
        this.setTrack(id);
        this.host.onPickTrack(id);
      }));
  }
}

/* ------------------------------------------------------------- the ending */

export function completionPanel(surfaceLines: number, trackTitle: string): string {
  return `<div class="dlg" role="dialog" aria-label="What you just did" style="width:min(700px,100%)">
    <div class="dlg-h"><h2>${esc(trackTitle)} — end to end</h2><div class="sp"></div>
      <button class="dclose" data-x aria-label="Close">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>
    <div class="dlg-b">
      <p>A drawing went in — PDF, DWG, DXF or DGN, it makes no difference to the calls — the engine
        read what was in it, and what came out the other side was a
        record in the host system that can find its way back to the exact spot on the drawing. That
        round trip is the part that is hard to build and easy to sell.</p>

      <p class="hint">Everything under an <b>ENGINE</b> chip came back from an
        <code>@rasterex/viewer</code> call you can watch in <b>Under the hood</b>. Everything under
        <b>HOST</b> is a stand-in for your own tables — in this demo it lives in browser memory and
        nothing persists. The whole integration surface is one file of about
        ${surfaceLines} lines; nothing else in the project touches the SDK.</p>

      <h3 style="font-size:14px;margin:20px 0 8px">Three questions worth asking your own customers</h3>
      <ul class="mini">
        <li><p>Do they ever ask for technical drawings, and for workflows around them, inside your
          platform?</p></li>
        <li><p>Where do they collaborate on drawings today — and how many systems away from the
          work order is that?</p></li>
        <li><p>How much are they paying, outside your product, in view-and-review licences to do
          it?</p></li>
      </ul>
      <p class="hint">If those questions have uncomfortable answers, that is the gap this fills. And
        if they don't, it cost you nothing to have looked.</p>
    </div>
    <div class="dlg-f">
      <a class="sbtn" href="https://www.npmjs.com/package/@rasterex/viewer" target="_blank"
         rel="noopener">The npm package</a>
      <a class="sbtn" href="https://docs.rasterex.com/docs/getting-started/quick-start"
         target="_blank" rel="noopener">Quick start</a>
      <div class="sp"></div>
      <button class="sbtn pri" data-x>Try another one</button>
    </div></div>`;
}

const esc = (v: unknown): string =>
  String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
