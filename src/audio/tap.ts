// Routing the scene's audio through Web Audio, without ever silencing it.
//
// The rules this follows (Web Audio spec + Chrome/Firefox behaviour):
// - createMediaElementSource() can be called only once per media element,
//   ever; from then on the element's sound is heard only through the graph.
//   So the source node is cached per element (WeakMap) and always stays
//   connected to the context's destination; an element that failed (already
//   claimed by someone else) is remembered and never retried - its sound
//   still plays the normal way.
// - An AudioContext created without a user gesture starts "suspended", and a
//   suspended context outputs silence. So the element is routed only once the
//   context is running; until then (or if it never runs) the element stays
//   unrouted and plays as usual, and the visuals just get no audio analysis.
//   The context is resumed on the video's play/playing events and on clicks
//   (callers do that); a context that gets suspended later is resumed on the
//   next play.
// - A cross-origin media URL without CORS makes the source output silence:
//   such an element is not routed. Stash streams are same-origin (relative to
//   the base href), MSE playback (blob:) is too.
// - One context for the page (the routed elements depend on it), never closed.
//
// Typed structurally so it runs against fakes in tests.
import { createBandSmoother, rawBands, type Bands } from "./bands.ts";

export interface AudioNodeLike {
  connect(destination: AudioNodeLike): unknown;
  disconnect(destination?: AudioNodeLike): void;
}

export interface AnalyserLike extends AudioNodeLike {
  fftSize: number;
  smoothingTimeConstant: number;
  readonly frequencyBinCount: number;
  getByteFrequencyData(array: Uint8Array): void;
}

export interface ContextLike {
  readonly state: string;
  readonly sampleRate: number;
  readonly destination: AudioNodeLike;
  resume(): Promise<void>;
  createMediaElementSource(media: never): AudioNodeLike;
  createAnalyser(): AnalyserLike;
  createGain(): AudioNodeLike;
  addEventListener?(type: "statechange", fn: () => void): void;
}

export interface MediaLike {
  currentSrc?: string;
  src?: string;
  crossOrigin?: string | null;
}

/** can the element be routed without going silent: it has a source, and it is same-origin, blob/data/MSE, or CORS-enabled */
export function canRoute(media: MediaLike, pageOrigin: string | undefined): boolean {
  const src = media.currentSrc || media.src || "";
  if (src === "") return false;
  if (/^(blob|data|mediasource):/i.test(src)) return true;
  if (media.crossOrigin) return true;
  if (!pageOrigin) return true;
  try {
    return new URL(src, pageOrigin).origin === pageOrigin;
  } catch {
    return false;
  }
}

export interface AudioRouter {
  /** the page's context, if one was created */
  context(): ContextLike | undefined;
  running(): boolean;
  /** creates the context if needed and tries to resume it; true when it runs. Never rejects. */
  resume(): Promise<boolean>;
  /**
   * The element's source node (connected to the destination), creating it on
   * first use - only while the context runs and the element is routable.
   * Undefined otherwise: the element then keeps playing unrouted.
   */
  sourceFor(media: MediaLike): AudioNodeLike | undefined;
  /** called whenever the context's state changes */
  onStateChange(cb: () => void): () => void;
}

export interface RouterEnv {
  createContext?: () => ContextLike | undefined;
  origin?: string;
}

function defaultCreateContext(): ContextLike | undefined {
  const g = globalThis as unknown as { AudioContext?: new () => ContextLike; webkitAudioContext?: new () => ContextLike };
  const Ctor = g.AudioContext ?? g.webkitAudioContext;
  if (!Ctor) return undefined;
  try {
    return new Ctor();
  } catch {
    return undefined;
  }
}

export function createAudioRouter(env: RouterEnv = {}): AudioRouter {
  const create = env.createContext ?? defaultCreateContext;
  const origin = env.origin ?? (globalThis as { location?: { origin?: string } }).location?.origin;
  const sources = new WeakMap<object, AudioNodeLike | null>();
  const listeners = new Set<() => void>();
  let ctx: ContextLike | undefined;
  let unavailable = false;

  function emit(): void {
    for (const cb of [...listeners]) {
      try {
        cb();
      } catch (err) {
        console.error("[spiralviz] audio listener failed", err);
      }
    }
  }

  function ensure(): ContextLike | undefined {
    if (ctx || unavailable) return ctx;
    ctx = create();
    if (!ctx) unavailable = true;
    else ctx.addEventListener?.("statechange", emit);
    return ctx;
  }

  return {
    context: () => ctx,
    running: () => ctx?.state === "running",
    async resume() {
      const c = ensure();
      if (!c) return false;
      if (c.state === "running") return true;
      if (c.state === "closed") return false;
      try {
        await c.resume();
      } catch {
        // not allowed yet (no user gesture): stays suspended, the element plays unrouted
      }
      const ok = (c.state as string) === "running";
      emit();
      return ok;
    },
    sourceFor(media) {
      const key = media as object;
      const known = sources.get(key);
      if (known !== undefined) return known ?? undefined;
      if (!ctx || ctx.state !== "running") return undefined;
      if (!canRoute(media, origin)) return undefined; // maybe later (no src yet)
      let node: AudioNodeLike | null = null;
      try {
        node = ctx.createMediaElementSource(media as never);
        node.connect(ctx.destination);
      } catch (err) {
        // already claimed by another graph: it plays through that one
        console.warn("[spiralviz] could not tap the audio", err);
        node = null;
      }
      sources.set(key, node);
      return node ?? undefined;
    },
    onStateChange(cb) {
      listeners.add(cb);
      return () => {
        listeners.delete(cb);
      };
    },
  };
}

/** what a renderer gets (see render/types.ts AudioTap): a private branch of the source it may connect analysers to */
export interface RendererBranch {
  context: ContextLike;
  source: AudioNodeLike;
  /** disconnects the branch (whatever the renderer hung on it goes quiet) */
  release(): void;
}

export interface MediaTap {
  /** smoothed, auto-gain normalised bands for this frame */
  read(dtSec: number): Bands;
  /** a fresh pass-through node for one renderer mount */
  branch(): RendererBranch;
  dispose(): void;
}

export const FFT_SIZE = 2048;

/** an analyser on the element's source (never touching the source -> destination link) */
export function createMediaTap(ctx: ContextLike, source: AudioNodeLike): MediaTap {
  const analyser = ctx.createAnalyser();
  analyser.fftSize = FFT_SIZE;
  analyser.smoothingTimeConstant = 0.5;
  source.connect(analyser);
  const data = new Uint8Array(analyser.frequencyBinCount || FFT_SIZE / 2);
  const smoother = createBandSmoother();
  const branches = new Set<AudioNodeLike>();
  let disposed = false;

  const detach = (node: AudioNodeLike) => {
    try {
      source.disconnect(node);
    } catch {
      // already disconnected
    }
  };

  return {
    read(dt) {
      if (disposed) return smoother.update({ level: 0, bass: 0, mid: 0, treble: 0 }, dt);
      analyser.getByteFrequencyData(data);
      return smoother.update(rawBands(data, ctx.sampleRate, analyser.fftSize), dt);
    },
    branch() {
      const gain = ctx.createGain();
      source.connect(gain);
      branches.add(gain);
      return {
        context: ctx,
        source: gain,
        release: () => {
          if (!branches.delete(gain)) return;
          detach(gain);
        },
      };
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      detach(analyser);
      for (const b of branches) detach(b);
      branches.clear();
    },
  };
}
