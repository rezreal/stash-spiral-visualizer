// The entrainment pulse: a rate in Hz as a function of the track position,
// following a hypnosis session's arc - induction (slowing down), trance
// (slow, nearly steady), wake-up (speeding up again).
//
// The curve is a list of knots (time, Hz) joined by cosine-eased segments
// (no corners: the rate glides in and out of each knot). Two knots at the
// same time make a step in the rate (never in the phase). Before the first
// and after the last knot the rate stays flat.
//
// pulsePhase is the integral of the rate from 0 to the position, computed
// analytically, so it is a function of the position alone: it advances only
// while the position does (playing), and a seek lands on the same phase the
// position always has. Pure.
import { clampHz, type CurvePoint, type HzRange, type Settings } from "../settings.ts";
import type { StashMarker } from "../scene.ts";
import { containsPhrase } from "../text/words.ts";

export interface Knot {
  /** seconds into the track */
  t: number;
  hz: number;
}

export type PhaseName = "induction" | "trance" | "wakeup";

export const PHASE_LABELS: Record<PhaseName, string> = {
  induction: "Induction",
  trance: "Trance",
  wakeup: "Wake-up",
};

export interface Boundaries {
  /** seconds where the trance starts */
  tranceStart: number;
  /** seconds where the wake-up starts; >= tranceStart */
  wakeupStart: number;
  /** where each came from */
  tranceFrom: "marker" | "percent";
  wakeupFrom: "marker" | "percent";
}

export interface PulseCurve {
  /** seconds; NaN when unknown (the curve is flat then) */
  readonly duration: number;
  readonly knots: readonly Knot[];
  /** undefined when the duration is unknown */
  readonly boundaries: Boundaries | undefined;
  /** the rate at a position, Hz */
  hzAt(t: number): number;
  /** cycles from 0 to the position (integral of hzAt) */
  phaseAt(t: number): number;
  /** the session phase at a position; undefined when the duration is unknown */
  phaseNameAt(t: number): PhaseName | undefined;
}

type CurveSettings = Pick<
  Settings,
  "inductionHz" | "tranceHz" | "wakeupHz" | "inductionEnd" | "wakeupStart" | "tranceMarkers" | "wakeupMarkers" | "pulseCurve"
>;

function markerMatches(m: StashMarker, words: readonly string[]): boolean {
  return containsPhrase(m.title, words) || containsPhrase(m.primary_tag?.name, words);
}

function markerTimes(markers: readonly StashMarker[] | null | undefined, words: readonly string[], duration: number): number[] {
  if (!markers || words.length === 0) return [];
  return markers
    .filter((m) => typeof m?.seconds === "number" && Number.isFinite(m.seconds) && m.seconds >= 0 && m.seconds <= duration)
    .filter((m) => markerMatches(m, words))
    .map((m) => m.seconds as number)
    .sort((a, b) => a - b);
}

/**
 * Where the trance and the wake-up start. A marker named like one of
 * tranceMarkers sets the trance start (the first one); the first
 * wakeupMarkers marker after the trance start sets the wake-up start.
 * Otherwise the percentages apply. The wake-up never starts before the trance.
 */
export function resolveBoundaries(s: CurveSettings, duration: number, markers?: readonly StashMarker[] | null): Boundaries {
  const trance = markerTimes(markers, s.tranceMarkers, duration);
  const tranceFrom = trance.length > 0 ? "marker" : "percent";
  const tranceStart = trance.length > 0 ? trance[0] : (s.inductionEnd / 100) * duration;
  const wakeup = markerTimes(markers, s.wakeupMarkers, duration).filter((t) => t > tranceStart);
  const wakeupFrom = wakeup.length > 0 ? "marker" : "percent";
  const wakeupStart = wakeup.length > 0 ? wakeup[0] : Math.max((s.wakeupStart / 100) * duration, tranceStart);
  return { tranceStart, wakeupStart, tranceFrom, wakeupFrom };
}

function phaseKnots(s: CurveSettings, duration: number, b: Boundaries): Knot[] {
  const seg = (t0: number, t1: number, r: HzRange): Knot[] => [
    { t: t0, hz: r[0] },
    { t: t1, hz: r[1] },
  ];
  return [...seg(0, b.tranceStart, s.inductionHz), ...seg(b.tranceStart, b.wakeupStart, s.tranceHz), ...seg(b.wakeupStart, duration, s.wakeupHz)];
}

/** the explicit curve's points in seconds, sorted; percentages need a known duration */
export function explicitKnots(points: readonly CurvePoint[], duration: number): Knot[] {
  const known = Number.isFinite(duration) && duration > 0;
  const out: Knot[] = [];
  for (const p of points) {
    if (p.at.kind === "pct") {
      if (known) out.push({ t: (p.at.value / 100) * duration, hz: clampHz(p.hz) });
    } else {
      out.push({ t: p.at.value, hz: clampHz(p.hz) });
    }
  }
  // stable: points at the same time keep their written order (a step)
  return out.map((k, i) => ({ k, i })).sort((a, b) => a.k.t - b.k.t || a.i - b.i).map((x) => x.k);
}

/** drops zero-length runs of more than two knots at one time (keeps the first and the last: a step) */
function tidy(knots: Knot[]): Knot[] {
  const out: Knot[] = [];
  for (let i = 0; i < knots.length; i++) {
    const k = knots[i];
    const prev = out[out.length - 1];
    const next = knots[i + 1];
    if (prev && next && prev.t === k.t && next.t === k.t) continue;
    if (prev && prev.t === k.t && prev.hz === k.hz) continue;
    out.push(k);
  }
  return out;
}

/** cosine ease 0..1 -> 0..1 */
export function ease(u: number): number {
  return (1 - Math.cos(Math.PI * u)) / 2;
}

/** integral of the eased segment from its start over `dt` seconds (dt within the segment) */
function segmentIntegral(a: Knot, b: Knot, dt: number): number {
  const T = b.t - a.t;
  if (T <= 0) return 0;
  const d = b.hz - a.hz;
  // ∫ a.hz + d·(1 − cos(π·x/T))/2 dx over [0, dt]
  return a.hz * dt + (d / 2) * (dt - (T / Math.PI) * Math.sin((Math.PI * dt) / T));
}

export function createCurve(knotsIn: readonly Knot[], duration: number, boundaries?: Boundaries): PulseCurve {
  const knots = tidy(knotsIn.map((k) => ({ t: k.t, hz: clampHz(k.hz) })));
  if (knots.length === 0) knots.push({ t: 0, hz: clampHz(5) });
  // prefix[i] = phase at knots[i].t (phase 0 at t = 0)
  const prefix: number[] = [];
  const first = knots[0];
  let acc = first.hz * first.t; // flat before the first knot, from 0
  for (let i = 0; i < knots.length; i++) {
    if (i > 0) acc += segmentIntegral(knots[i - 1], knots[i], knots[i].t - knots[i - 1].t);
    prefix.push(acc);
  }

  /** index i with knots[i].t <= t < knots[i+1].t (the last knot at a step wins); -1 before the first */
  function segmentAt(t: number): number {
    if (t < first.t) return -1;
    let lo = 0;
    let hi = knots.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (knots[mid].t <= t) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  }

  function hzAt(t: number): number {
    if (!Number.isFinite(t)) return first.hz;
    const i = segmentAt(t);
    if (i < 0) return first.hz;
    const a = knots[i];
    const b = knots[i + 1];
    if (!b) return a.hz;
    return a.hz + (b.hz - a.hz) * ease((t - a.t) / (b.t - a.t));
  }

  function phaseAt(t: number): number {
    if (!Number.isFinite(t)) return 0;
    const i = segmentAt(t);
    if (i < 0) return first.hz * t;
    const a = knots[i];
    const b = knots[i + 1];
    if (!b) return prefix[i] + a.hz * (t - a.t);
    return prefix[i] + segmentIntegral(a, b, t - a.t);
  }

  function phaseNameAt(t: number): PhaseName | undefined {
    if (!boundaries) return undefined;
    if (t < boundaries.tranceStart) return "induction";
    if (t < boundaries.wakeupStart) return "trance";
    return "wakeup";
  }

  return { duration, knots, boundaries, hzAt, phaseAt, phaseNameAt };
}

/**
 * The session curve for a track: the explicit pulseCurve when it has usable
 * points, else induction -> trance -> wake-up with the boundaries from the
 * markers or the percentages. With an unknown duration the rate is the
 * trance's start rate (or the explicit curve's second-based points).
 */
export function buildCurve(s: CurveSettings, duration: number, markers?: readonly StashMarker[] | null): PulseCurve {
  const known = Number.isFinite(duration) && duration > 0;
  const boundaries = known ? resolveBoundaries(s, duration, markers) : undefined;
  const explicit = explicitKnots(s.pulseCurve, duration);
  if (explicit.length > 0) return createCurve(explicit, known ? duration : Number.NaN, boundaries);
  if (!boundaries) return createCurve([{ t: 0, hz: s.tranceHz[0] }], Number.NaN);
  return createCurve(phaseKnots(s, duration, boundaries), duration, boundaries);
}

/** "Trance · 5.6 Hz", or "5.6 Hz" without a phase */
export function formatReadout(phase: PhaseName | undefined, hz: number): string {
  const rate = `${(Math.round(hz * 10) / 10).toFixed(1)} Hz`;
  return phase ? `${PHASE_LABELS[phase]} · ${rate}` : rate;
}
