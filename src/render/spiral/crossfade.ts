// Switching models with a crossfade. Pure: the renderer asks it which
// models to draw this frame and at what opacity.
//
// A switch during a running fade starts the new fade from whatever is on
// screen now: the model that was fading in becomes the one fading out (its
// current opacity is kept, so nothing pops), and switching back to the model
// that is fading out just reverses toward it.

import type { ModelId } from "./models.ts";

export interface FadeState {
  current: ModelId;
  /** the model fading out, if any */
  previous?: ModelId;
  /** 0..1 progress of `current` over `previous` */
  t: number;
}

export interface FadeLayer {
  model: ModelId;
  /** crossfade progress 0..1 of this layer over the ones before it (the first is always 1); the shader shapes it */
  alpha: number;
}

export function initialFade(model: ModelId): FadeState {
  return { current: model, t: 1 };
}

/** smooth in and out */
export function fadeCurve(t: number): number {
  const x = t < 0 ? 0 : t > 1 ? 1 : t;
  return x * x * (3 - 2 * x);
}

export function switchModel(s: FadeState, to: ModelId, durationSec: number): FadeState {
  if (to === s.current) return s;
  if (durationSec <= 0) return { current: to, t: 1 };
  if (s.previous !== undefined && to === s.previous && s.t < 1) {
    // back to the one fading out: reverse from here
    return { current: to, previous: s.current, t: 1 - s.t };
  }
  if (s.previous !== undefined && s.t < 1) {
    // mid-fade to a third model: the visible mix becomes the base, approximated by the stronger layer
    const base = fadeCurve(s.t) >= 0.5 ? s.current : s.previous;
    return { current: to, previous: base, t: 0 };
  }
  return { current: to, previous: s.current, t: 0 };
}

export function advanceFade(s: FadeState, dt: number, durationSec: number): FadeState {
  if (s.previous === undefined || s.t >= 1) return s.previous === undefined ? s : { current: s.current, t: 1 };
  const step = durationSec <= 0 ? 1 : Math.max(0, Number.isFinite(dt) ? dt : 0) / durationSec;
  const t = Math.min(1, s.t + step);
  return t >= 1 ? { current: s.current, t: 1 } : { ...s, t };
}

/**
 * The automatic cycle: counts playing time on the current model and names
 * the next model of `cycle` once `cycleSec` is reached (paused time doesn't
 * count). A current model outside the cycle moves to the cycle's first.
 */
export function advanceCycle(
  clock: number,
  frame: { dt: number; playing: boolean },
  cycleSec: number,
  cycle: readonly ModelId[],
  current: ModelId,
): { clock: number; next?: ModelId } {
  if (!(cycleSec > 0) || cycle.length === 0 || (cycle.length === 1 && cycle[0] === current)) return { clock: 0 };
  const dt = frame.playing && Number.isFinite(frame.dt) ? Math.min(Math.max(frame.dt, 0), 1) : 0;
  const t = clock + dt;
  if (t < cycleSec) return { clock: t };
  const i = cycle.indexOf(current);
  return { clock: 0, next: cycle[(i + 1) % cycle.length] };
}

/** what to draw, back to front */
export function fadeLayers(s: FadeState): FadeLayer[] {
  if (s.previous === undefined || s.t >= 1) return [{ model: s.current, alpha: 1 }];
  return [
    { model: s.previous, alpha: 1 },
    { model: s.current, alpha: s.t },
  ];
}
