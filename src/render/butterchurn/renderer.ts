// The MilkDrop renderer: Butterchurn with the curated presets, loaded lazily
// from the plugin's assets on first mount.
//
// Butterchurn has no notion of our entrainment pulse and we don't feed it
// one: MilkDrop presets react to the audio on their own, and pushing the pulse
// into them could only add motion or light. What we do map: calm and reduced
// motion slow the cross-fade between presets. Presets can still flicker
// (see curation.ts); the spiral is the default for a reason.
//
// Audio: the visualizer's analysers hang off AudioTap.source and are never
// connected to the destination (Butterchurn's connectAudio only connects the
// node into its own analyser chain). Without a tap Butterchurn gets no audio
// context at all and is fed silence each frame.

import type { AudioTap, Renderer, VisualFrame } from "../types.ts";
import type { ButterchurnAudioLevels, ButterchurnChunk, ButterchurnVisualizer } from "./api.ts";
import { loadButterchurnChunk, type ChunkLoader } from "./loader.ts";
import {
  blendSeconds,
  createPresetCycle,
  selectPresets,
  shuffled,
  type ButterchurnSettings,
  type PresetCycle,
} from "./settings.ts";

/** device pixel ratio cap: MilkDrop renders several full-size passes per frame */
export const MAX_DPR = 1.5;

export interface ButterchurnDeps {
  load: ChunkLoader;
  random: () => number;
  /** WebGL2 probe on a scratch canvas, so the real canvas keeps Butterchurn's context attributes */
  hasWebGl2: () => boolean;
}

function probeWebGl2(): boolean {
  try {
    const c = document.createElement("canvas");
    const gl = c.getContext("webgl2");
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    return !!gl;
  } catch {
    return false;
  }
}

const SILENCE_SIZE = 1024;

function silence(): ButterchurnAudioLevels {
  // unsigned 8-bit samples: 128 is zero
  const a = new Uint8Array(SILENCE_SIZE).fill(128);
  return { timeByteArray: a, timeByteArrayL: a, timeByteArrayR: a };
}

export function createButterchurnRenderer(
  settings: ButterchurnSettings,
  deps: Partial<ButterchurnDeps> = {},
): Renderer {
  const load = deps.load ?? loadButterchurnChunk;
  const random = deps.random ?? Math.random;
  const hasWebGl2 = deps.hasWebGl2 ?? probeWebGl2;

  let disposed = false;
  let canvas: HTMLCanvasElement | undefined;
  let viz: ButterchurnVisualizer | undefined;
  let chunk: ButterchurnChunk | undefined;
  let tap: AudioTap | undefined;
  let order: string[] = [];
  let cycle: PresetCycle | undefined;
  let silent: ButterchurnAudioLevels | undefined;
  let size = { width: 0, height: 0 };

  const pixelSize = (width: number, height: number, dpr: number) => {
    const ratio = Math.min(Math.max(dpr || 1, 0.5), MAX_DPR);
    return { width: Math.max(1, Math.round(width * ratio)), height: Math.max(1, Math.round(height * ratio)) };
  };

  const applySize = () => {
    if (!canvas || size.width === 0) return;
    canvas.width = size.width;
    canvas.height = size.height;
    // Butterchurn's width/height are the output viewport; pixelRatio 1 since
    // we already hand it device pixels
    viz?.setRendererSize(size.width, size.height, { pixelRatio: 1, textureRatio: 1 });
  };

  return {
    async mount(c: HTMLCanvasElement, audio: AudioTap | undefined) {
      const loaded = await load();
      if (disposed) return;
      if (!hasWebGl2()) throw new Error("MilkDrop: WebGL2 is not available");
      const names = selectPresets(Object.keys(loaded.presets), settings.presets);
      if (names.length === 0) throw new Error("MilkDrop: no presets in the chunk");
      chunk = loaded;
      canvas = c;
      if (size.width === 0) size = pixelSize(c.clientWidth || 640, c.clientHeight || 360, 1);
      c.width = size.width;
      c.height = size.height;
      viz = loaded.createVisualizer(audio ? audio.context : null, c, {
        width: size.width,
        height: size.height,
        pixelRatio: 1,
        textureRatio: 1,
      });
      if (audio) {
        viz.connectAudio(audio.source);
        tap = audio;
      } else {
        silent = silence();
      }
      order = shuffled(names, random);
      cycle = createPresetCycle(order.length, settings.cycleSec);
      viz.loadPreset(loaded.presets[order[0]], 0);
    },

    resize(width: number, height: number, dpr: number) {
      size = pixelSize(width, height, dpr);
      applySize();
    },

    render(frame: VisualFrame) {
      if (!viz || !chunk || !cycle) return;
      const next = cycle.tick(frame.timeSec);
      if (next !== undefined) {
        viz.loadPreset(chunk.presets[order[next]], blendSeconds(frame.calm, frame.reducedMotion));
      }
      viz.render(silent ? { audioLevels: silent } : undefined);
    },

    dispose() {
      disposed = true;
      if (viz && tap) {
        try {
          viz.disconnectAudio(tap.source);
        } catch {
          // already disconnected (the core may have torn its graph down first)
        }
      }
      if (canvas) {
        // free the GPU memory now instead of whenever the GC collects it
        const gl = canvas.getContext("webgl2");
        gl?.getExtension("WEBGL_lose_context")?.loseContext();
      }
      viz = undefined;
      chunk = undefined;
      tap = undefined;
      canvas = undefined;
      silent = undefined;
    },
  };
}
