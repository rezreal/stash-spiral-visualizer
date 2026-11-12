// Thin WebGL helpers for the spiral: get a context (WebGL2, else WebGL1) and
// build a program, throwing with the driver's info log when anything fails
// so the core can fall back and the console says why.

export const CONTEXT_ATTRIBUTES: WebGLContextAttributes = {
  alpha: false,
  antialias: false,
  depth: false,
  stencil: false,
  premultipliedAlpha: false,
  preserveDrawingBuffer: false,
  powerPreference: "low-power",
};

export interface GlContext {
  /** a WebGL2 context is typed as its WebGL1 subset: the spiral only needs that */
  gl: WebGLRenderingContext;
  version: 1 | 2;
}

interface CanvasLike {
  getContext(id: string, attrs?: WebGLContextAttributes): unknown;
}

export function getGlContext(canvas: CanvasLike): GlContext {
  const gl2 = canvas.getContext("webgl2", CONTEXT_ATTRIBUTES);
  if (gl2) return { gl: gl2 as WebGLRenderingContext, version: 2 };
  const gl1 = canvas.getContext("webgl", CONTEXT_ATTRIBUTES) ?? canvas.getContext("experimental-webgl", CONTEXT_ATTRIBUTES);
  if (gl1) return { gl: gl1 as WebGLRenderingContext, version: 1 };
  throw new Error("Spiral: WebGL is not available");
}

/** The calls used to build a program (a fake implements this in tests). */
export type ProgramGl = Pick<
  WebGLRenderingContext,
  | "createShader"
  | "shaderSource"
  | "compileShader"
  | "getShaderParameter"
  | "getShaderInfoLog"
  | "deleteShader"
  | "createProgram"
  | "attachShader"
  | "bindAttribLocation"
  | "linkProgram"
  | "getProgramParameter"
  | "getProgramInfoLog"
  | "deleteProgram"
  | "isContextLost"
  | "VERTEX_SHADER"
  | "FRAGMENT_SHADER"
  | "COMPILE_STATUS"
  | "LINK_STATUS"
>;

export function compileShader(gl: ProgramGl, type: number, source: string): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) throw new Error("Spiral: could not create a shader" + (gl.isContextLost() ? " (context lost)" : ""));
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader) ?? "";
    gl.deleteShader(shader);
    const kind = type === gl.VERTEX_SHADER ? "vertex" : "fragment";
    throw new Error(`Spiral: ${kind} shader failed to compile: ${log.trim() || "(no info log)"}`);
  }
  return shader;
}

/** Compiles and links; attribute aPos is bound to location 0. */
export function buildProgram(gl: ProgramGl, vertexSource: string, fragmentSource: string): WebGLProgram {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vertexSource);
  let fs: WebGLShader;
  try {
    fs = compileShader(gl, gl.FRAGMENT_SHADER, fragmentSource);
  } catch (e) {
    gl.deleteShader(vs);
    throw e;
  }
  const program = gl.createProgram();
  if (!program) {
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    throw new Error("Spiral: could not create a program");
  }
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.bindAttribLocation(program, 0, "aPos");
  gl.linkProgram(program);
  // the program keeps the compiled shaders alive; flag them for deletion now
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(program) ?? "";
    gl.deleteProgram(program);
    throw new Error(`Spiral: shader program failed to link: ${log.trim() || "(no info log)"}`);
  }
  return program;
}
