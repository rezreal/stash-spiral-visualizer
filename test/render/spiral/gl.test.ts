import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildProgram, compileShader, getGlContext, type ProgramGl } from "../../../src/render/spiral/gl.ts";
import { FRAGMENT_SHADER, MAX_SHADER_COLORS } from "../../../src/render/spiral/shader.ts";
import { MAX_COLORS } from "../../../src/render/spiral/settings.ts";

function fakeGl(opts: { compileOk?: (src: string) => boolean; linkOk?: boolean } = {}) {
  const deleted: string[] = [];
  let n = 0;
  const sources = new Map<object, string>();
  const gl = {
    VERTEX_SHADER: 1,
    FRAGMENT_SHADER: 2,
    COMPILE_STATUS: 3,
    LINK_STATUS: 4,
    createShader: (type: number) => ({ id: `s${++n}`, type }),
    shaderSource: (s: object, src: string) => void sources.set(s, src),
    compileShader: () => {},
    getShaderParameter: (s: object) => (opts.compileOk ?? (() => true))(sources.get(s) ?? ""),
    getShaderInfoLog: () => "ERROR: 0:12: 'foo' : undeclared identifier\n",
    deleteShader: (s: { id: string } | null) => void deleted.push(s?.id ?? "null"),
    createProgram: () => ({ id: "p" }),
    attachShader: () => {},
    bindAttribLocation: () => {},
    linkProgram: () => {},
    getProgramParameter: () => opts.linkOk ?? true,
    getProgramInfoLog: () => "link: varying mismatch",
    deleteProgram: () => void deleted.push("p"),
    isContextLost: () => false,
  };
  return { gl: gl as unknown as ProgramGl, deleted };
}

describe("spiral GL glue", () => {
  it("throws a compile error carrying the info log", () => {
    const { gl, deleted } = fakeGl({ compileOk: () => false });
    assert.throws(
      () => compileShader(gl, gl.FRAGMENT_SHADER, "void main(){}"),
      /fragment shader failed to compile: ERROR: 0:12: 'foo' : undeclared identifier$/,
    );
    assert.deepEqual(deleted, ["s1"]);
  });

  it("cleans up the vertex shader when the fragment shader fails", () => {
    const { gl, deleted } = fakeGl({ compileOk: (src) => src === "VS" });
    assert.throws(() => buildProgram(gl, "VS", "FS"), /fragment shader/);
    assert.deepEqual(deleted, ["s2", "s1"]);
  });

  it("throws a link error carrying the info log", () => {
    const { gl, deleted } = fakeGl({ linkOk: false });
    assert.throws(() => buildProgram(gl, "VS", "FS"), /failed to link: link: varying mismatch/);
    assert.ok(deleted.includes("p"));
  });

  it("builds a program", () => {
    const { gl } = fakeGl();
    assert.deepEqual(buildProgram(gl, "VS", "FS"), { id: "p" });
  });

  it("prefers WebGL2, falls back to WebGL1, throws without either", () => {
    const asked: string[] = [];
    const canvas = (have: string[]) => ({
      getContext: (id: string) => {
        asked.push(id);
        return have.includes(id) ? { id } : null;
      },
    });
    assert.equal(getGlContext(canvas(["webgl2", "webgl"])).version, 2);
    assert.equal(getGlContext(canvas(["webgl"])).version, 1);
    assert.equal(getGlContext(canvas(["experimental-webgl"])).version, 1);
    assert.throws(() => getGlContext(canvas([])), /WebGL is not available/);
  });

  it("the shader's palette size matches the settings' color cap", () => {
    assert.equal(MAX_SHADER_COLORS, MAX_COLORS);
    assert.match(FRAGMENT_SHADER, /uniform vec3 uColors\[8\];/);
    assert.doesNotMatch(FRAGMENT_SHADER, /#version 300/, "GLSL ES 1.00 runs on WebGL1 and WebGL2");
  });
});
