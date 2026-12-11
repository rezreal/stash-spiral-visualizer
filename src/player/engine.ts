// The visual engine: owns the renderer, the frame loop, the audio tap and the
// keyword layer for one overlay. Imperative DOM glue around the pure modules
// (pulse curve, playhead clock, bands, keyword crossing/queue, renderer
// host); the React slot only creates it and feeds it settings and scenes.
//
// - Frames run on requestAnimationFrame only while the visuals are on and the
//   tab is visible (hidden tab: rendering pauses, the audio doesn't).
// - Size from a ResizeObserver on the stage, devicePixelRatio capped at 2.
// - Audio: the context is resumed on the video's play/playing events and on
//   clicks/taps on the player; the element is routed only once the context
//   runs (see audio/tap.ts). When a tap becomes available after a renderer
//   was mounted without one, the renderer is remounted with it.
// - A renderer that throws while rendering is replaced by the next one.
// - Visuals are picked by key ("spiral/tunnel", "butterchurn"); switching
//   between variants of the mounted renderer (spiral models) is handed to the
//   renderer (it crossfades), anything else remounts.
// - Stereo only exists in the VR player: the page always shows one 2D
//   picture. The VR player streams 180° side by side unless the `stereo`
//   setting says sbs, or startVr is asked for another layout. Only renderers
//   whose factory says `stereo` get the layout in their frames.
// - VR player (vrStream.ts): while on, the renderer draws at the stream's
//   size and every frame is composited (with the keyword) into a live video
//   that the headset's own player shows.
import type { AudioRouter, MediaTap } from "../audio/tap.ts";
import { createMediaTap } from "../audio/tap.ts";
import { ZERO_BANDS, type Bands } from "../audio/bands.ts";
import type { CalmCombiner, SpiralStatus } from "../hook.ts";
import { createKeywordCrossing, createKeywordQueue, type KeywordCrossing, type KeywordEvent, type KeywordQueue } from "../keywords/schedule.ts";
import { createPlayheadClock } from "../pulse/clock.ts";
import { buildCurve, ease, formatReadout, type PulseCurve } from "../pulse/curve.ts";
import { mountFirst, rendererOrder, resolveVisual, safeDispose, visualKey, type MountResult } from "../render/host.ts";
import { keywordPlacements, monoKeywordPx, type StereoMode, type StereoSettings } from "../render/stereo.ts";
import type { AudioTap, RendererFactory, VisualFrame } from "../render/types.ts";
import type { StashMarker } from "../scene.ts";
import { brightnessDepth, type Settings } from "../settings.ts";
import { createKeywordLayer } from "./keywordLayer.ts";
import { sessionAt } from "./session.ts";
import { statsLine, createRenderScale, startVrStream, streamPlacements, streamSize, type KeywordFrame, type RenderScale, type VrStream } from "./vrStream.ts";
import type { KeywordPlacement } from "../render/stereo.ts";

/** the VR player's layout when neither the setting nor the caller picks one: 180° fills the view */
export const VR_DEFAULT_MODE: StereoMode = "sbs180";
import type { VideoHandle } from "./videoHandle.ts";

export const MAX_DPR = 2;
const READOUT_MS = 250;
const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

export interface EngineConfig {
  sceneId: string | undefined;
  settings: Settings;
  /** the whole settings map, handed to the renderer factories */
  raw: Record<string, unknown>;
  markers: readonly StashMarker[] | null | undefined;
  /** the file's duration (fallback while the player doesn't know it), NaN when unknown */
  fileDuration: number;
}

export interface EngineDeps {
  handle: VideoHandle;
  /** canvases are created in here; it fills the player */
  stage: HTMLElement;
  keywordEl: HTMLElement;
  factories: readonly RendererFactory[];
  audio: AudioRouter;
  calm: CalmCombiner;
  onReadout(text: string): void;
  /** the visual drawing now (its key, see render/host.ts visualEntries), undefined while none is */
  onVisual(key: string | undefined): void;
  onStatus(s: SpiralStatus): void;
  /** the VR player stream started / ended */
  onVr?(active: boolean): void;
}

export interface VisualEngine {
  setConfig(cfg: EngineConfig): void;
  setKeywords(events: readonly KeywordEvent[]): void;
  /** the visual to use ("spiral/tunnel", "butterchurn"); undefined = the setting */
  setRenderer(key: string | undefined): void;
  /**
   * plays the visuals as a fullscreen video for the headset's player, in
   * `mode` (default: the stereo setting, else 180°); call from a click.
   * False when it can't
   */
  startVr(mode?: StereoMode): boolean;
  stopVr(): void;
  setEnabled(on: boolean): void;
  dispose(): void;
}

export function createVisualEngine(deps: EngineDeps): VisualEngine {
  const { handle, stage, keywordEl } = deps;
  let cfg: EngineConfig | undefined;
  let enabled = false;
  let wantedRenderer: string | undefined;
  let vrMode: StereoMode | undefined;
  /** the variant the mounted renderer shows */
  let mountedVariant: string | undefined;
  const kw = createKeywordLayer(keywordEl);
  let vr: VrStream | undefined;
  let vrPlacements: KeywordPlacement[] = [];
  let vrScale: RenderScale | undefined;
  let vrFps = 60;
  let disposed = false;

  let mounted: MountResult<HTMLCanvasElement> | undefined;
  /** the tap the mounted renderer got (to remount when it changes) */
  let mountedWith: MediaTap | undefined;
  let mountGen = 0;
  const failed = new Set<string>();

  let tap: MediaTap | undefined;
  let tapMedia: HTMLVideoElement | undefined;

  let curve: PulseCurve | undefined;
  let curveKey = "";
  const clock = createPlayheadClock();
  let crossing: KeywordCrossing = createKeywordCrossing([]);
  let queue: KeywordQueue = createKeywordQueue();

  let raf = 0;
  let mountedAt = 0;
  let lastFrameAt: number | undefined;
  let lastReadoutAt = -Infinity;
  let lastReadout = "";
  let size = { w: 0, h: 0, dpr: 1 };

  const mq = typeof window.matchMedia === "function" ? window.matchMedia(REDUCED_MOTION) : undefined;
  let reduced = mq?.matches ?? false;
  const onMq = () => {
    reduced = mq?.matches ?? false;
  };
  mq?.addEventListener?.("change", onMq);

  // --- audio ---------------------------------------------------------------

  function ensureTap(): void {
    if (disposed) return;
    const v = handle.video();
    if (v !== tapMedia) {
      tap?.dispose();
      tap = undefined;
      tapMedia = undefined;
    }
    if (!v || tap) return;
    const source = deps.audio.sourceFor(v);
    const ctx = deps.audio.context();
    if (!source || !ctx) return;
    tap = createMediaTap(ctx, source);
    tapMedia = v;
    // the renderer was mounted without audio (or with the old element's): give it this one
    if (mounted && mountedWith !== tap) remount();
  }

  function resumeAudio(): void {
    void deps.audio.resume().then(() => ensureTap());
  }

  const offs: (() => void)[] = [];
  offs.push(handle.onEvent("play", resumeAudio));
  offs.push(handle.onEvent("playing", resumeAudio));
  offs.push(handle.onEvent("loadedmetadata", () => ensureTap()));
  offs.push(deps.audio.onStateChange(() => ensureTap()));
  offs.push(handle.onVideoChange(() => ensureTap()));
  for (const name of ["seeking", "loadstart", "emptied"]) {
    offs.push(
      handle.onEvent(name, () => {
        clock.reset();
        crossing.seek();
      }),
    );
  }
  // a click or tap on the player is a user gesture: the context may start now
  let gestureTarget: HTMLElement | null = null;
  const onGesture = () => resumeAudio();
  function bindGesture(): void {
    const c = handle.container();
    if (c === gestureTarget) return;
    gestureTarget?.removeEventListener("pointerdown", onGesture);
    gestureTarget = c;
    gestureTarget?.addEventListener("pointerdown", onGesture);
  }
  bindGesture();
  offs.push(handle.onContainerChange(() => bindGesture()));
  offs.push(() => gestureTarget?.removeEventListener("pointerdown", onGesture));
  if (handle.playing()) resumeAudio();

  // --- renderer ------------------------------------------------------------

  function unmount(): void {
    mountGen++;
    if (!mounted) return;
    safeDispose(mounted.renderer);
    mounted.releaseAudio();
    mounted.canvas.remove();
    mounted = undefined;
    mountedWith = undefined;
    mountedVariant = undefined;
    deps.onVisual(undefined);
  }

  /** the VR player's layout (whether or not it runs) */
  function vrLayout(): StereoSettings | undefined {
    if (!cfg || !mounted?.factory.stereo) return undefined;
    const s = cfg.settings.stereo;
    const mode = vrMode ?? (s.mode === "off" ? VR_DEFAULT_MODE : s.mode);
    return mode === "off" ? undefined : { ...s, mode };
  }

  /** what the renderer draws: stereo only into the VR player */
  function stereoSettings(): StereoSettings | undefined {
    return vr ? vrLayout() : undefined;
  }

  function wanted(): { factoryId: string | undefined; variant: string | undefined } {
    const r = resolveVisual(deps.factories, wantedRenderer ?? cfg?.settings.visual);
    return { factoryId: r?.factoryId ?? wantedRenderer ?? cfg?.settings.visual, variant: r?.variant };
  }

  function reportVisual(): void {
    if (!mounted || !cfg) return deps.onVisual(undefined);
    const f = mounted.factory;
    deps.onVisual(visualKey(f.id, f.variants ? (mountedVariant ?? f.initialVariant?.(cfg.raw) ?? f.variants[0]?.id) : undefined));
  }

  function applySize(): void {
    if (vr) {
      // the stereo layout decides the frame's shape; the stream follows it live
      vr.resize(streamSize(stereoSettings()));
      vrPlacements = streamPlacements(stereoSettings(), vr.size());
    }
    // the renderer takes the scale as its device pixel ratio: fewer pixels to shade, drawImage scales up
    const target = vr ? { w: vr.size().width, h: vr.size().height, dpr: vrScale?.value() ?? 1 } : size;
    if (mounted && target.w > 0 && target.h > 0) {
      try {
        mounted.renderer.resize(target.w, target.h, target.dpr);
      } catch (err) {
        console.warn("[spiralviz] renderer resize failed", err);
      }
    }
    const stereo = stereoSettings();
    kw.layout(stereo ? keywordPlacements(stereo, size.w, size.h) : undefined, monoKeywordPx(size.w, size.h));
  }

  function remount(): void {
    unmount();
    if (!enabled || !cfg || disposed) return;
    const gen = mountGen;
    const want = wanted();
    const order = rendererOrder(deps.factories, want.factoryId).filter((f) => !failed.has(f.id));
    const withTap = tap;
    void mountFirst<HTMLCanvasElement>(order, cfg.raw, {
      variantFor: (f) => (f.id === want.factoryId ? want.variant : undefined),
      createCanvas: () => {
        const c = document.createElement("canvas");
        c.className = "spiralviz-canvas";
        c.setAttribute("aria-hidden", "true");
        stage.appendChild(c);
        return c;
      },
      removeCanvas: (c) => c.remove(),
      audio: () => {
        if (!withTap) return undefined;
        const b = withTap.branch();
        return { tap: { context: b.context as unknown as AudioContext, source: b.source as unknown as AudioNode } satisfies AudioTap, release: b.release };
      },
      cancelled: () => gen !== mountGen || disposed,
      onError: (f, err) => {
        failed.add(f.id);
        console.warn(`[spiralviz] the ${f.label} visual failed to start`, err);
      },
    }).then((m) => {
      if (!m) return;
      if (gen !== mountGen || disposed) {
        safeDispose(m.renderer);
        m.releaseAudio();
        m.canvas.remove();
        return;
      }
      mounted = m;
      mountedWith = withTap;
      mountedVariant = m.variant;
      mountedAt = performance.now();
      lastFrameAt = undefined;
      applySize();
      reportVisual();
      // the tap arrived while this mount was pending
      if (tap && mountedWith !== tap) remount();
      else schedule();
    });
  }

  const resizeObserver =
    typeof ResizeObserver === "function"
      ? new ResizeObserver(() => {
          const r = stage.getBoundingClientRect();
          size = { w: r.width, h: r.height, dpr: Math.min(MAX_DPR, window.devicePixelRatio || 1) };
          applySize();
        })
      : undefined;
  resizeObserver?.observe(stage);
  {
    const r = stage.getBoundingClientRect();
    size = { w: r.width, h: r.height, dpr: Math.min(MAX_DPR, window.devicePixelRatio || 1) };
  }

  // --- frames ----------------------------------------------------------------

  function schedule(): void {
    if (raf || disposed || !enabled || document.hidden) return;
    raf = window.requestAnimationFrame(frame);
  }

  function stop(): void {
    if (raf) window.cancelAnimationFrame(raf);
    raf = 0;
  }

  const onVisibility = () => {
    if (document.hidden) stop();
    else {
      lastFrameAt = undefined;
      clock.reset();
      crossing.seek();
      schedule();
    }
  };
  document.addEventListener("visibilitychange", onVisibility);

  function currentCurve(): PulseCurve {
    const c = cfg!;
    const d = handle.duration();
    const duration = Number.isFinite(d) ? d : c.fileDuration;
    const key = `${Number.isFinite(duration) ? Math.round(duration) : "?"}`;
    if (!curve || key !== curveKey) {
      curve = buildCurve(c.settings, duration, c.markers);
      curveKey = key;
    }
    return curve;
  }

  let bands: Bands = { ...ZERO_BANDS };

  function frame(now: number): void {
    raf = 0;
    if (disposed || !enabled || !cfg) return;
    const dt = lastFrameAt === undefined ? 0 : Math.max(0, (now - lastFrameAt) / 1000);
    if (vr && dt > 0 && dt < 0.5) vrFps += (1 / dt - vrFps) * 0.05;
    if (vr && vrScale && vrScale.update(dt, now / 1000) !== undefined) applySize();
    lastFrameAt = now;
    const playing = handle.playing();
    const rate = handle.playbackRate();
    const pos = clock.update(handle.currentTime(), playing, rate, now);
    const c = currentCurve();
    const pulseHz = c.hzAt(pos);
    bands = tap ? tap.read(dt) : { ...ZERO_BANDS };

    if (mounted) {
      const f: VisualFrame = {
        timeSec: (now - mountedAt) / 1000,
        dt,
        playing,
        pulseHz,
        pulsePhase: c.phaseAt(pos),
        level: bands.level,
        bass: bands.bass,
        mid: bands.mid,
        treble: bands.treble,
        calm: deps.calm.calm(),
        reducedMotion: reduced,
        brightnessDepth: brightnessDepth(cfg.settings),
        view: stereoSettings(),
        session: sessionAt(c, pos),
      };
      try {
        mounted.renderer.render(f);
      } catch (err) {
        failed.add(mounted.factory.id);
        console.warn(`[spiralviz] the ${mounted.factory.label} visual failed`, err);
        remount();
      }
    }

    // keywords: crossed while playing -> queued at the wall time they were due
    for (const k of crossing.update(pos, playing)) queue.push(k.text, now - (k.lateSec / rate) * 1000);
    const view = queue.tick(now);
    const kwScale = view ? (reduced ? 1 : 0.94 + 0.06 * ease(view.enter)) : 1;
    if (view) kw.show(view.text, view.opacity, kwScale);
    else kw.hide();
    if (vr) {
      const k: KeywordFrame | undefined = view ? { text: view.text, opacity: view.opacity, scale: kwScale } : undefined;
      vr.draw(mounted?.canvas, k, vrPlacements, cfg?.settings.vrStats ? statsLine(vrFps, vrScale?.value() ?? 1, vr.size()) : undefined);
    }

    if (now - lastReadoutAt >= READOUT_MS) {
      lastReadoutAt = now;
      const text = formatReadout(c.phaseNameAt(pos), pulseHz);
      if (text !== lastReadout) {
        lastReadout = text;
        deps.onReadout(text);
      }
      pushStatus(pulseHz);
      // a renderer that moves on by itself (cycling spiral): keep the control's label current
      const v = mounted?.renderer.variant?.();
      if (v !== undefined && v !== mountedVariant) {
        mountedVariant = v;
        reportVisual();
      }
    }
    schedule();
  }

  function pushStatus(pulseHz: number | null): void {
    const active = enabled && !!mounted && !disposed;
    deps.onStatus({
      active,
      sceneId: active ? (cfg?.sceneId ?? null) : null,
      pulseHz: active ? pulseHz : null,
      renderer: active ? (mounted?.factory.id ?? null) : null,
      vr: active && vr !== undefined,
    });
  }

  function resetKeywordView(): void {
    queue.clear();
    kw.hide();
  }

  return {
    setConfig(next) {
      const prev = cfg;
      cfg = next;
      curve = undefined;
      queue = createKeywordQueue({ holdMs: next.settings.keywordHoldMs });
      resetKeywordView();
      const rendererChanged = !prev || prev.settings.visual !== next.settings.visual || JSON.stringify(prev.raw) !== JSON.stringify(next.raw);
      if (prev?.sceneId !== next.sceneId) {
        clock.reset();
        crossing = createKeywordCrossing([]);
      }
      if (enabled && (rendererChanged || !mounted)) {
        failed.clear();
        remount();
      }
      schedule();
    },
    setKeywords(events) {
      crossing = createKeywordCrossing(events);
      resetKeywordView();
    },
    setRenderer(key) {
      if (key === wantedRenderer) return;
      wantedRenderer = key;
      failed.clear();
      if (!enabled) return;
      const want = wanted();
      if (mounted && mounted.factory.id === want.factoryId && want.variant !== undefined && mounted.renderer.setVariant) {
        try {
          mounted.renderer.setVariant(want.variant);
          mountedVariant = want.variant;
          reportVisual();
          return;
        } catch (err) {
          console.warn("[spiralviz] switching the visual failed", err);
        }
      }
      remount();
    },
    startVr(mode) {
      if (vr) return true;
      vrMode = mode;
      const s = vrLayout();
      try {
        vrScale = createRenderScale();
        vr = startVrStream({
          doc: document,
          size: streamSize(s),
          onEnd: () => {
            vr = undefined;
            applySize();
            deps.onVr?.(false);
            pushStatus(null);
          },
          onPlay: () => void handle.video()?.play().catch(() => undefined),
          onPause: () => handle.video()?.pause(),
        });
      } catch (err) {
        console.warn("[spiralviz] the VR player could not start", err);
        vr = undefined;
        return false;
      }
      applySize();
      deps.onVr?.(true);
      pushStatus(null);
      schedule();
      return true;
    },
    stopVr() {
      vr?.stop();
    },
    setEnabled(on) {
      if (on === enabled) return;
      enabled = on;
      if (on) {
        failed.clear();
        remount();
        schedule();
      } else {
        vr?.stop();
        stop();
        unmount();
        resetKeywordView();
        pushStatus(null);
      }
    },
    dispose() {
      if (disposed) return;
      vr?.stop();
      stop();
      unmount();
      disposed = true;
      enabled = false;
      pushStatus(null);
      tap?.dispose();
      tap = undefined;
      for (const off of offs) off();
      resizeObserver?.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      mq?.removeEventListener?.("change", onMq);
    },
  };
}
