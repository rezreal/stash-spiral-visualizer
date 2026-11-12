// The spiral renderer: a full-screen triangle and one fragment shader. All
// decisions live in spiralUniforms(); this file is GL glue. The rotation angle
// and the smoothed values stay in the renderer between frames, so a change of
// speed (calm, audio, pause) never jumps the picture.

import type { AudioTap, Renderer, VisualFrame } from "../types.ts";
import { buildProgram, getGlContext } from "./gl.ts";
import { FRAGMENT_SHADER, VERTEX_SHADER } from "./shader.ts";
import type { SpiralSettings } from "./settings.ts";
import { initialSpiralState, spiralUniforms, type SpiralState } from "./uniforms.ts";

/** device pixel ratio cap: a soft spiral gains nothing from 3x */
export const MAX_DPR = 2;

const UNIFORM_NAMES = [
  "uResolution",
  "uAngle",
  "uZoom",
  "uTwist",
  "uArms",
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

interface GlResources {
  gl: WebGLRenderingContext;
  program: WebGLProgram;
  buffer: WebGLBuffer;
  loc: Record<UniformName, WebGLUniformLocation | null>;
}

function createResources(gl: WebGLRenderingContext): GlResources {
  const program = buildProgram(gl, VERTEX_SHADER, FRAGMENT_SHADER);
  const buffer = gl.createBuffer();
  if (!buffer) {
    gl.deleteProgram(program);
    throw new Error("Spiral: could not create a vertex buffer");
  }
  // one triangle that covers the whole clip space
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = {} as Record<UniformName, WebGLUniformLocation | null>;
  for (const name of UNIFORM_NAMES) loc[name] = gl.getUniformLocation(program, name);
  return { gl, program, buffer, loc };
}

export function createSpiralRenderer(settings: SpiralSettings): Renderer {
  let canvas: HTMLCanvasElement | undefined;
  let res: GlResources | undefined;
  let state: SpiralState = initialSpiralState();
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
      res = createResources(getGlContext(canvas).gl);
      lost = false;
    } catch (e) {
      console.warn("[spiralviz] could not restore the spiral after a lost WebGL context", e);
    }
  };

  return {
    mount(c: HTMLCanvasElement, _audio: AudioTap | undefined) {
      const { gl } = getGlContext(c);
      res = createResources(gl);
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

    render(frame: VisualFrame) {
      // advance the state even without a context so the angle stays continuous
      const step = spiralUniforms(frame, state, settings);
      state = step.state;
      if (!res || lost || !canvas) return;
      const { gl, program, buffer, loc } = res;
      const u = step.uniforms;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.useProgram(program);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.uniform2f(loc.uResolution, canvas.width, canvas.height);
      gl.uniform1f(loc.uAngle, u.angle);
      gl.uniform1f(loc.uZoom, u.zoom);
      gl.uniform1f(loc.uTwist, u.twist);
      gl.uniform1f(loc.uArms, u.arms);
      gl.uniform1f(loc.uStyle, u.style);
      gl.uniform1f(loc.uContrast, u.contrast);
      gl.uniform1f(loc.uBrightness, u.brightness);
      gl.uniform1f(loc.uGlow, u.glow);
      gl.uniform3fv(loc.uColors, u.colors);
      gl.uniform1f(loc.uColorCount, u.colorCount);
      gl.uniform3f(loc.uMean, u.mean[0], u.mean[1], u.mean[2]);
      gl.uniform3f(loc.uGlowColor, u.glowColor[0], u.glowColor[1], u.glowColor[2]);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },

    dispose() {
      if (canvas) {
        canvas.removeEventListener("webglcontextlost", onLost);
        canvas.removeEventListener("webglcontextrestored", onRestored);
      }
      if (res && !lost) {
        const { gl, program, buffer } = res;
        gl.deleteBuffer(buffer);
        gl.deleteProgram(program);
      }
      res = undefined;
      canvas = undefined;
    },
  };
}
