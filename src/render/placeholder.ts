// A simple Canvas 2D renderer: soft concentric rings drifting outwards with
// the pulse phase. It implements the renderer contract so the core runs and
// can be tried on its own; the real visuals (spiral, Butterchurn) come from
// src/render/factories.ts.
//
// Photosensitivity: motion carries the pulse (ring drift); brightness only
// breathes as a sine of at most frame.brightnessDepth. With reduced motion
// the rings stand still and only the gentle brightness remains; calm slows
// the drift. The audio doesn't touch the brightness at all.
import type { Renderer, RendererFactory, VisualFrame } from "./types.ts";

const TAU = Math.PI * 2;

/**
 * The rings' outward drift, in ring widths, kept in [0, 2) (two widths: the
 * light/dark pattern repeats there, so wrapping never shows). One ring width
 * per pulse cycle, slower with calm; frozen with reduced motion. Advanced by
 * the phase difference, so seeks (phase jumps) and calm changes never jump.
 */
export function advanceOffset(offset: number, phaseDelta: number, frame: Pick<VisualFrame, "calm" | "reducedMotion">): number {
  if (frame.reducedMotion || !Number.isFinite(phaseDelta) || phaseDelta <= 0 || phaseDelta > 2) return offset;
  const speed = 1 - 0.75 * Math.min(1, Math.max(0, frame.calm));
  return (offset + phaseDelta * speed) % 2;
}

/** 1 ± depth, a sine of the pulse phase */
export function breathing(frame: Pick<VisualFrame, "pulsePhase" | "brightnessDepth">): number {
  const depth = Math.min(0.1, Math.max(0, frame.brightnessDepth));
  return 1 + depth * Math.sin(TAU * frame.pulsePhase);
}

export function createPlaceholderRenderer(): Renderer {
  let canvas: HTMLCanvasElement | undefined;
  let g: CanvasRenderingContext2D | null = null;
  let w = 0;
  let h = 0;
  let dpr = 1;
  let offset = 0;
  let lastPhase: number | undefined;

  return {
    mount(c) {
      canvas = c;
      g = c.getContext("2d");
      if (!g) throw new Error("no 2D canvas context");
    },
    resize(width, height, ratio) {
      w = width;
      h = height;
      dpr = ratio;
      if (canvas) {
        canvas.width = Math.max(1, Math.round(width * ratio));
        canvas.height = Math.max(1, Math.round(height * ratio));
      }
    },
    render(frame) {
      if (!g || !canvas || w <= 0 || h <= 0) return;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.fillStyle = "#000";
      g.fillRect(0, 0, w, h);
      const cx = w / 2;
      const cy = h / 2;
      const maxR = Math.hypot(cx, cy);
      const ringW = Math.max(12, Math.min(w, h) / 10);
      offset = advanceOffset(offset, lastPhase === undefined ? 0 : frame.pulsePhase - lastPhase, frame);
      lastPhase = frame.pulsePhase;
      const bright = breathing(frame);
      for (let i = Math.ceil(maxR / ringW) + 2; i >= -2; i--) {
        const r = (i + offset) * ringW;
        if (r <= 0) continue;
        const shade = i % 2 === 0 ? 0.55 : 0.08;
        const v = Math.round(Math.min(1, shade * bright) * 255);
        g.fillStyle = `rgb(${v},${v},${v})`;
        g.beginPath();
        g.arc(cx, cy, r, 0, TAU);
        g.fill();
      }
    },
    dispose() {
      if (g && canvas) g.clearRect(0, 0, canvas.width, canvas.height);
      g = null;
      canvas = undefined;
    },
  };
}

export const placeholderFactory: RendererFactory = {
  id: "rings",
  label: "Rings",
  create: () => createPlaceholderRenderer(),
};
