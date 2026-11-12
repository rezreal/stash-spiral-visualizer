// The MilkDrop renderer's settings and the pure preset logic: which presets
// to use, in what order, when to switch and how slowly to blend.

import { compareNames } from "./curation.ts";
import { readNumber } from "../spiral/settings.ts";

export interface ButterchurnSettings {
  /** names (or name fragments) that restrict the curated list; empty = all */
  presets: readonly string[];
  /** seconds per preset; 0 = never switch */
  cycleSec: number;
}

export const BUTTERCHURN_DEFAULTS: ButterchurnSettings = { presets: [], cycleSec: 60 };

/** Butterchurn's cross-fade between presets, seconds */
export const BLEND_SEC = 5;
/** the cross-fade at calm = 1 or under reduced motion: slower is gentler */
export const CALM_BLEND_SEC = 8;
/** shortest cycle accepted (a cycle shorter than the blend makes no sense) */
export const MIN_CYCLE_SEC = 10;
export const MAX_CYCLE_SEC = 3600;

export function parseButterchurnSettings(settings: Record<string, unknown> | undefined): ButterchurnSettings {
  const s = settings ?? {};
  const presets =
    typeof s.butterchurnPresets === "string"
      ? s.butterchurnPresets
          .split(",")
          .map((p) => p.trim())
          .filter((p) => p !== "")
      : [];
  const cycle = readNumber(s.butterchurnCycleSec);
  let cycleSec = BUTTERCHURN_DEFAULTS.cycleSec;
  if (cycle !== undefined) {
    cycleSec = cycle <= 0 ? 0 : Math.min(Math.max(cycle, MIN_CYCLE_SEC), MAX_CYCLE_SEC);
  }
  return { presets, cycleSec };
}

/**
 * The presets to cycle through: the available (curated) names restricted by
 * the setting. Each requested entry matches a name exactly (ignoring case),
 * or else every name that contains it. When nothing matches, the whole
 * curated list is used rather than showing nothing.
 */
export function selectPresets(available: readonly string[], requested: readonly string[]): string[] {
  const sorted = [...available].sort(compareNames);
  if (requested.length === 0) return sorted;
  const picked = new Set<string>();
  for (const req of requested) {
    const r = req.toLowerCase();
    const exact = sorted.find((name) => name.toLowerCase() === r);
    if (exact) {
      picked.add(exact);
      continue;
    }
    for (const name of sorted) if (name.toLowerCase().includes(r)) picked.add(name);
  }
  return picked.size > 0 ? sorted.filter((name) => picked.has(name)) : sorted;
}

/** Fisher-Yates with an injectable random source (tests). */
export function shuffled<T>(items: readonly T[], random: () => number = Math.random): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    const t = out[i];
    out[i] = out[j];
    out[j] = t;
  }
  return out;
}

export function blendSeconds(calm: number, reducedMotion: boolean): number {
  if (reducedMotion) return CALM_BLEND_SEC;
  const c = Number.isFinite(calm) ? Math.min(Math.max(calm, 0), 1) : 0;
  return BLEND_SEC + (CALM_BLEND_SEC - BLEND_SEC) * c;
}

/** Decides when to move on to the next preset; times are the frame's timeSec. */
export interface PresetCycle {
  /** the index to switch to now, or undefined to stay */
  tick(timeSec: number): number | undefined;
  readonly index: number;
}

export function createPresetCycle(count: number, cycleSec: number, startSec = 0): PresetCycle {
  let index = 0;
  let since = startSec;
  return {
    get index() {
      return index;
    },
    tick(timeSec: number) {
      if (cycleSec <= 0 || count < 2) return undefined;
      // the clock went backwards (remount): restart the timer
      if (timeSec < since) since = timeSec;
      if (timeSec - since < cycleSec) return undefined;
      since = timeSec;
      index = (index + 1) % count;
      return index;
    },
  };
}
