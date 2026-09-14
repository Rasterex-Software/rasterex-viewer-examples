/* ============================================================================
 * link.ts — the linking rule
 *
 * HOST-SIDE LOGIC. Which drawing attribute keys which host field is a decision
 * belonging to the host system, not to the drawing engine. This file therefore
 * imports neither the SDK nor the engine module — it only sees plain values
 * that the engine already returned.
 *
 * No dependencies, 3 rules, deliberately readable.
 * ========================================================================== */

import type { Asset } from "./host";

export interface Rule {
  /** block attribute name to read, matched case-insensitively */
  attribute: string;
  /** host field to match it against */
  field: "tag" | "no" | "description";
}

/** A block, reduced to what the rule needs. Supplied by the caller. */
export interface Candidate {
  index: number;
  name: string;
  attributes: Record<string, string>;
}

export interface Matched {
  index: number;
  blockName: string;
  value: string;
  asset: Asset;
}

export interface Unmatched {
  index: number;
  blockName: string;
  value: string;
  /** closest host row under the loose key, if any */
  suggestion: Asset | null;
}

export interface MatchResult {
  /** candidates that carried the attribute at all */
  carrying: number;
  /** candidates that did not carry it */
  missing: number;
  matched: Matched[];
  unmatched: Unmatched[];
  /** attribute values that appeared on more than one block */
  duplicates: string[];
}

const tight = (s: string): string => s.trim().toLowerCase();
/** drops separators and a single trailing suffix, so HV-2011B-1 ≈ HV-2011B */
const loose = (s: string): string =>
  tight(s).replace(/[^a-z0-9]/g, "").replace(/[a-z0-9]$/, (c) => (/\d/.test(c) ? "" : c));

function valueOf(attributes: Record<string, string>, attribute: string): string | null {
  const want = tight(attribute);
  for (const [k, v] of Object.entries(attributes)) {
    if (tight(k) === want) return v.trim();
  }
  return null;
}

const fieldOf = (a: Asset, field: Rule["field"]): string =>
  field === "no" ? a.no : field === "description" ? a.description : a.tag;

export function runMatch(candidates: Candidate[], assets: Asset[], rule: Rule,
                         outOfScope: ReadonlySet<string> = new Set()): MatchResult {
  const byTight = new Map<string, Asset>();
  const byLoose = new Map<string, Asset>();
  assets.forEach((a) => {
    const key = fieldOf(a, rule.field);
    if (!key) return;
    if (!byTight.has(tight(key))) byTight.set(tight(key), a);
    if (!byLoose.has(loose(key))) byLoose.set(loose(key), a);
  });

  const result: MatchResult = { carrying: 0, missing: 0, matched: [], unmatched: [], duplicates: [] };
  const seen = new Map<string, number>();

  candidates.forEach((c) => {
    const value = valueOf(c.attributes, rule.attribute);
    if (value === null || value === "") { result.missing++; return; }
    result.carrying++;
    seen.set(tight(value), (seen.get(tight(value)) ?? 0) + 1);
    if (outOfScope.has(value)) return;

    const exact = byTight.get(tight(value));
    if (exact) {
      result.matched.push({ index: c.index, blockName: c.name, value, asset: exact });
      return;
    }
    const near = byLoose.get(loose(value)) ?? null;
    result.unmatched.push({ index: c.index, blockName: c.name, value, suggestion: near });
  });

  result.duplicates = [...seen.entries()].filter(([, n]) => n > 1).map(([v]) => v);
  return result;
}
