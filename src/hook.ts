// The contract other plugins (e.g. Skilltree) use. See README.md, "Hook
// contract":
// - window "spiralviz:calm" CustomEvent { source, calm: 0..1 | null } -> calm
//   combiner; the effective calm is the largest of all sources (0 when none),
//   null removes a source
// - window "spiralviz:status" CustomEvent { active, sceneId, pulseHz,
//   renderer } whenever it changes; changes of pulseHz alone (rounded to
//   0.1 Hz) at most once per second
// - window.stashSpiralViz = { version: 2, status(), startVr(opts?), stopVr() }
//   (startVr since version 2: plays the visuals as a fullscreen video for a
//   headset player; call it from a user gesture, see README "VR player")
import { createListeners, defaultNow, GLOBAL_TIMERS, type Timers } from "./util/timers.ts";

export const CALM_EVENT = "spiralviz:calm";
export const STATUS_EVENT = "spiralviz:status";
/** pulseHz-only status events are at most this often */
export const PULSE_EVENT_MIN_MS = 1000;

export interface CalmDetail {
  source: string;
  calm: number | null;
}

export interface CalmCombiner {
  /** sets (or with null removes) a source's calm; false when the input was invalid */
  set(source: unknown, calm: unknown): boolean;
  /** the largest calm of all sources, 0 when none */
  calm(): number;
  sources(): ReadonlyMap<string, number>;
  onChange(cb: (calm: number) => void): () => void;
}

export function createCalmCombiner(): CalmCombiner {
  const calms = new Map<string, number>();
  const listeners = createListeners<number>();
  let effective = 0;

  function recompute(): void {
    let m = 0;
    for (const c of calms.values()) if (c > m) m = c;
    const changed = m !== effective;
    effective = m;
    if (changed) listeners.emit(m);
  }

  return {
    set(source, calm) {
      if (typeof source !== "string" || source.trim() === "") return false;
      const key = source.trim();
      if (calm === null) {
        if (calms.delete(key)) recompute();
        return true;
      }
      if (typeof calm !== "number" || !Number.isFinite(calm)) return false;
      calms.set(key, calm < 0 ? 0 : calm > 1 ? 1 : calm);
      recompute();
      return true;
    },
    calm: () => effective,
    sources: () => calms,
    onChange: (cb) => listeners.add(cb),
  };
}

export interface EventTargetLike {
  addEventListener(type: string, listener: (e: Event) => void): void;
  removeEventListener(type: string, listener: (e: Event) => void): void;
}

export interface DispatchTarget extends EventTargetLike {
  dispatchEvent(e: Event): boolean;
}

/** applies every "spiralviz:calm" event on `target` to the combiner; returns an unsubscribe */
export function listenCalmEvents(target: EventTargetLike, combiner: CalmCombiner): () => void {
  const onCalm = (e: Event) => {
    const detail = (e as CustomEvent<Partial<CalmDetail> | undefined>).detail;
    if (!detail || typeof detail !== "object") return;
    combiner.set(detail.source, detail.calm === undefined ? undefined : detail.calm);
  };
  target.addEventListener(CALM_EVENT, onCalm);
  return () => target.removeEventListener(CALM_EVENT, onCalm);
}

export interface SpiralStatus {
  /** visuals are showing over the player */
  active: boolean;
  sceneId: string | null;
  /** current pulse rate, Hz (rounded to 0.1); null while inactive */
  pulseHz: number | null;
  /** id of the renderer drawing, null while inactive */
  renderer: string | null;
  /** the VR player video is showing (startVr) */
  vr: boolean;
}

export const INACTIVE_STATUS: SpiralStatus = { active: false, sceneId: null, pulseHz: null, renderer: null, vr: false };

function samePulseAside(a: SpiralStatus, b: SpiralStatus): boolean {
  return a.active === b.active && a.sceneId === b.sceneId && a.renderer === b.renderer && a.vr === b.vr;
}

export type VrStereo = "off" | "sbs" | "sbs180";

export interface VrStartOptions {
  /** the stereo layout to stream (also sets the control's 2D/3D button); default: as it is */
  stereo?: VrStereo;
}

/** what the visible overlay offers (one at a time; the latest registered wins) */
export interface VrTarget {
  start(opts: VrStartOptions): boolean;
  stop(): void;
}

/** routes window.stashSpiralViz.startVr to the overlay that is showing */
export interface VrControl {
  /** returns an unregister */
  register(target: VrTarget): () => void;
  start(opts?: VrStartOptions): boolean;
  stop(): void;
}

const STEREO_VALUES: readonly VrStereo[] = ["off", "sbs", "sbs180"];

export function createVrControl(): VrControl {
  const targets: VrTarget[] = [];
  return {
    register(t) {
      targets.push(t);
      return () => {
        const i = targets.indexOf(t);
        if (i >= 0) targets.splice(i, 1);
      };
    },
    start(opts) {
      const t = targets[targets.length - 1];
      if (!t) return false;
      const stereo = opts && STEREO_VALUES.includes(opts.stereo as VrStereo) ? opts.stereo : undefined;
      try {
        return t.start(stereo ? { stereo } : {}) === true;
      } catch (err) {
        console.warn("[spiralviz] startVr failed", err);
        return false;
      }
    },
    stop() {
      for (const t of targets) t.stop();
    },
  };
}

export interface StatusBroadcaster {
  push(s: SpiralStatus): void;
  current(): SpiralStatus;
  dispose(): void;
}

/** dispatches "spiralviz:status" on `target`, throttling pulseHz-only changes (the latest is always delivered) */
export function createStatusBroadcaster(
  target: DispatchTarget,
  opts: { timers?: Timers; now?: () => number; minPulseIntervalMs?: number } = {},
): StatusBroadcaster {
  const timers = opts.timers ?? GLOBAL_TIMERS;
  const now = opts.now ?? defaultNow;
  const minMs = opts.minPulseIntervalMs ?? PULSE_EVENT_MIN_MS;
  let last: SpiralStatus | undefined;
  let lastAt = -Infinity;
  let latest: SpiralStatus = INACTIVE_STATUS;
  let timer: unknown;

  function flush(): void {
    if (timer !== undefined) timers.clearTimeout(timer);
    timer = undefined;
    last = latest;
    lastAt = now();
    try {
      target.dispatchEvent(new CustomEvent(STATUS_EVENT, { detail: { ...latest } }));
    } catch (err) {
      console.error("[spiralviz] status event failed", err);
    }
  }

  return {
    push(sIn) {
      const s: SpiralStatus = { ...sIn, pulseHz: sIn.pulseHz === null ? null : Math.round(sIn.pulseHz * 10) / 10 };
      latest = s;
      if (!last || !samePulseAside(last, s)) return flush();
      if (last.pulseHz === s.pulseHz) {
        // back to what was last sent: nothing pending to tell
        if (timer !== undefined) timers.clearTimeout(timer);
        timer = undefined;
        return;
      }
      const wait = lastAt + minMs - now();
      if (wait <= 0) flush();
      else if (timer === undefined) timer = timers.setTimeout(flush, wait);
    },
    current: () => latest,
    dispose() {
      if (timer !== undefined) timers.clearTimeout(timer);
      timer = undefined;
    },
  };
}

export interface StashSpiralVizApi {
  version: 2;
  status(): SpiralStatus;
  /**
   * Plays the visuals as a fullscreen video for the headset's own player
   * (call it inside a user gesture: it requests fullscreen). False when no
   * visuals are showing (status().active) or the browser can't.
   */
  startVr(opts?: VrStartOptions): boolean;
  stopVr(): void;
}

/** installs the calm listener and window.stashSpiralViz; returns an uninstall */
export function installHook(
  win: DispatchTarget & { stashSpiralViz?: StashSpiralVizApi },
  deps: { calm: CalmCombiner; status: StatusBroadcaster; vr?: VrControl },
): () => void {
  const stopCalm = listenCalmEvents(win, deps.calm);
  const api: StashSpiralVizApi = {
    version: 2,
    status: () => ({ ...deps.status.current() }),
    startVr: (opts) => deps.vr?.start(opts) ?? false,
    stopVr: () => deps.vr?.stop(),
  };
  win.stashSpiralViz = api;
  return () => {
    stopCalm();
    deps.status.dispose();
    if (win.stashSpiralViz === api) delete win.stashSpiralViz;
  };
}
