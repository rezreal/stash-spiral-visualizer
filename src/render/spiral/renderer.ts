// The spiral renderer: a full-screen triangle and one fragment shader per
// model (compiled on first use). All motion decisions live in
// spiralUniforms(); this file is GL glue. The rotation angle and the smoothed
// values stay in the renderer between frames, so a change of speed (calm,
// audio, pause) or of model never jumps the picture.
//
// Per frame: for each layer of the model crossfade (crossfade.ts) and each
// eye (stereo.ts eyeViews) one draw into that eye's viewport; the incoming
// layer is blended over the outgoing one with the alpha its shader computes
// (it opens from the centre outward). With spiralCycleSec the renderer moves
// on to the next model of its cycle by itself, through the same crossfade.
//
// drawEye() takes everything one eye needs; a WebXR caller would add a
// projection kind that builds the ray from the eye's view/projection matrices
// and call it per XRView.

import type { AudioTap, Renderer, VisualFrame } from "../types.ts";
import { eyeViews, STEREO_DEFAULTS, type EyeView, type StereoSettings } from "../stereo.ts";
import { buildProgram, getGlContext } from "./gl.ts";
import { advanceCycle, advanceFade, fadeLayers, initialFade, switchModel, type FadeState } from "./crossfade.ts";
import { findModel, getModel, type ModelId } from "./models.ts";
import { fragmentShader, vertexShader, type GlslVersion } from "./shader.ts";
import { parseSpiralConfig, resolveModel, SPIRAL_DEFAULTS, type SpiralConfig, type SpiralSettings } from "./settings.ts";
import { initialSpiralState, spiralUniforms, type SpiralState, type SpiralUniforms } from "./uniforms.ts";

/** device pixel ratio cap: a soft spiral gains nothing from 3x */
export const MAX_DPR = 2;
/** funnel depth of surface models in stereo, scene units at depth 1 */
export const SURFACE_DEPTH = 2.5;

const UNIFORM_NAMES = [
  "uViewport",
  "uPixelAspect",
  "uProjection",
  "uEyeX",
  "uDepth",
  "uWell",
  "uFocus",
  "uFade",
  "uAngle",
  "uTravel",
  "uTwist",
  "uArms",
  "uSides",
  "uDrive",
  "uStyle",
  "uContrast",
  "uBrightness",
  "uGlow",
  "uColors",
  "uColorCount",
  "uMean",
  "uGlowColor",
] as const;

type UniformName = (typeof UNIFORM_NAMES)[number];

interface Program {
  program: WebGLProgram;
  loc: Record<UniformName, WebGLUniformLocation | null>;
}

interface GlResources {
  gl: WebGLRenderingContext;
  version: GlslVersion;
  buffer: WebGLBuffer;
  programs: Map<ModelId, Program>;
}

function createResources(gl: WebGLRenderingContext, version: GlslVersion): GlResources {
  // WebGL1: fwidth needs the extension, enabled before compiling
  if (version === 1) gl.getExtension("OES_standard_derivatives");
  const buffer = gl.createBuffer();
  if (!buffer) throw new Error("Spiral: could not create a vertex buffer");
  // one triangle that covers the whole clip space
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  return { gl, version, buffer, programs: new Map() };
}

function programFor(res: GlResources, model: ModelId): Program {
  let p = res.programs.get(model);
  if (p) return p;
  const { gl } = res;
  const program = buildProgram(gl, vertexShader(res.version), fragmentShader(model, res.version));
  const loc = {} as Record<UniformName, WebGLUniformLocation | null>;
  for (const name of UNIFORM_NAMES) loc[name] = gl.getUniformLocation(program, name);
  p = { program, loc };
  res.programs.set(model, p);
  return p;
}

function releaseResources(res: GlResources): void {
  const { gl } = res;
  gl.deleteBuffer(res.buffer);
  for (const p of res.programs.values()) gl.deleteProgram(p.program);
  res.programs.clear();
}

/**
 * Funnel depth of a surface model: the well setting gives it perspective even
 * in 2D (the centre recedes); stereo adds real depth on top, scaled by the
 * stereo depth (more than natural depth only widens the eyes, not the funnel).
 */
export function surfaceDepth(model: ModelId, view: StereoSettings, well: number): number {
  if (getModel(model).geometry !== "surface") return 0;
  const w = Math.min(Math.max(Number.isFinite(well) ? well : 0, 0), 1);
  const stereo = view.mode === "off" ? 0 : Math.min(1, Math.max(0, view.depth));
  return SURFACE_DEPTH * w * (0.6 + 0.4 * stereo);
}

export interface EyeDraw {
  model: ModelId;
  uniforms: SpiralUniforms;
  eye: EyeView;
  depth: number;
  /** crossfade progress of this layer: 1 = opaque; below 1 blends over what is there */
  alpha: number;
}

function drawEye(res: GlResources, d: EyeDraw): void {
  const { gl, buffer } = res;
  const { program, loc } = programFor(res, d.model);
  const u = d.uniforms;
  const [x, y, w, h] = d.eye.viewport;
  gl.viewport(x, y, w, h);
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  if (d.alpha < 1) {
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  } else {
    gl.disable(gl.BLEND);
  }
  gl.uniform4f(loc.uViewport, x, y, w, h);
  gl.uniform1f(loc.uPixelAspect, d.eye.pixelAspect);
  gl.uniform1f(loc.uProjection, d.eye.projection);
  gl.uniform1f(loc.uEyeX, d.eye.eyeX);
  gl.uniform1f(loc.uDepth, d.depth);
  gl.uniform1f(loc.uWell, u.well);
  gl.uniform1f(loc.uFocus, u.focus);
  gl.uniform1f(loc.uFade, d.alpha);
  gl.uniform1f(loc.uAngle, u.angle);
  gl.uniform1f(loc.uTravel, u.travel);
  gl.uniform1f(loc.uTwist, u.twist);
  gl.uniform1f(loc.uArms, u.arms);
  gl.uniform1f(loc.uSides, u.sides);
  gl.uniform1f(loc.uDrive, u.drive);
  gl.uniform1f(loc.uStyle, u.style);
  gl.uniform1f(loc.uContrast, u.contrast);
  gl.uniform1f(loc.uBrightness, u.brightness);
  gl.uniform1f(loc.uGlow, u.glow);
  gl.uniform3fv(loc.uColors, u.colors);
  gl.uniform1f(loc.uColorCount, u.colorCount);
  gl.uniform3f(loc.uMean, u.mean[0], u.mean[1], u.mean[2]);
  gl.uniform3f(loc.uGlowColor, u.glowColor[0], u.glowColor[1], u.glowColor[2]);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}

/** accepts resolved settings (one model, as before models existed) or the parsed config */
export function createSpiralRenderer(input: SpiralSettings | SpiralConfig = SPIRAL_DEFAULTS): Renderer {
  const config: SpiralConfig = "model" in input ? input : { ...parseSpiralConfig({}), ...input };
  let canvas: HTMLCanvasElement | undefined;
  let res: GlResources | undefined;
  let state: SpiralState = initialSpiralState();
  let fade: FadeState = initialFade(config.model);
  /** seconds the current model has played toward the next cycle step */
  let cycleClock = 0;
  let lost = false;
  // the last resize, kept so a resize before mount still applies
  let size: { width: number; height: number; dpr: number } | undefined;

  const applySize = () => {
    if (!canvas || !size) return;
    const ratio = Math.min(Math.max(size.dpr || 1, 0.5), MAX_DPR);
    canvas.width = Math.max(1, Math.round(size.width * ratio));
    canvas.height = Math.max(1, Math.round(size.height * ratio));
  };

  const onLost = (e: Event) => {
    // preventDefault tells the browser we want the context back
    e.preventDefault();
    lost = true;
    res = undefined;
  };
  const onRestored = () => {
    if (!canvas) return;
    try {
      const { gl, version } = getGlContext(canvas);
      res = createResources(gl, version);
      lost = false;
    } catch (e) {
      console.warn("[spiralviz] could not restore the spiral after a lost WebGL context", e);
    }
  };

  function switchTo(id: string): void {
    const model = findModel(id);
    if (!model) return;
    cycleClock = 0;
    if (res && !lost) {
      // compile now: a model whose shader fails is skipped, the spiral keeps going
      try {
        programFor(res, model);
      } catch (err) {
        console.warn(`[spiralviz] the ${model} spiral model failed to compile`, err);
        return;
      }
    }
    fade = switchModel(fade, model, config.crossfadeSec);
  }

  return {
    mount(c: HTMLCanvasElement, _audio: AudioTap | undefined) {
      const { gl, version } = getGlContext(c);
      res = createResources(gl, version);
      // compile the starting model now so a broken shader fails the mount (and the core falls back)
      programFor(res, fade.current);
      canvas = c;
      lost = false;
      state = initialSpiralState();
      c.addEventListener("webglcontextlost", onLost);
      c.addEventListener("webglcontextrestored", onRestored);
      applySize();
    },

    resize(width: number, height: number, dpr: number) {
      size = { width, height, dpr };
      applySize();
    },

    variant() {
      return fade.current;
    },

    setVariant: switchTo,

    render(frame: VisualFrame) {
      // advance the state even without a context so the angle stays continuous
      const step = spiralUniforms(frame, state, resolveModel(config, fade.current));
      fade = advanceFade(fade, frame.dt, config.crossfadeSec);
      const cyc = advanceCycle(cycleClock, frame, config.cycleSec, config.cycle, fade.current);
      cycleClock = cyc.clock;
      if (cyc.next) switchTo(cyc.next);
      const layers = fadeLayers(fade);
      const r = res;
      if (!r || lost || !canvas) {
        state = step.state;
        return;
      }
      const view = frame.view ?? STEREO_DEFAULTS;
      const eyes = eyeViews(view, canvas.width, canvas.height);
      for (const layer of layers) {
        // every layer shares the one running state: same angle, same travel
        const uniforms = layer.model === fade.current ? step.uniforms : spiralUniforms(frame, state, resolveModel(config, layer.model)).uniforms;
        const depth = surfaceDepth(layer.model, view, uniforms.well);
        for (const eye of eyes) drawEye(r, { model: layer.model, uniforms, eye, depth, alpha: layer.alpha });
      }
      state = step.state;
    },

    dispose() {
      if (canvas) {
        canvas.removeEventListener("webglcontextlost", onLost);
        canvas.removeEventListener("webglcontextrestored", onRestored);
      }
      if (res && !lost) releaseResources(res);
      res = undefined;
      canvas = undefined;
    },
  };
}
