import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createSpiralRenderer, MAX_DPR, surfaceDepth } from "../../../src/render/spiral/renderer.ts";
import { parseSpiralConfig, SPIRAL_DEFAULTS } from "../../../src/render/spiral/settings.ts";
import { frame } from "../frame.ts";

/** a GL stub that records calls by name */
function stubGl(calls: string[]) {
  return new Proxy({} as Record<string, unknown>, {
    get(_t, prop: string) {
      if (/^[A-Z_0-9]+$/.test(prop)) return 1;
      if (prop === "getShaderParameter" || prop === "getProgramParameter") return () => true;
      if (prop === "isContextLost") return () => false;
      return (..._args: unknown[]) => {
        calls.push(prop);
        return { prop };
      };
    },
  });
}

function stubCanvas(gl: unknown) {
  const listeners = new Map<string, unknown>();
  return {
    width: 300,
    height: 150,
    listeners,
    getContext: (id: string) => (id === "webgl2" ? gl : null),
    addEventListener: (t: string, fn: unknown) => void listeners.set(t, fn),
    removeEventListener: (t: string) => void listeners.delete(t),
  };
}

describe("spiral renderer", () => {
  it("throws from mount without WebGL so the core can fall back", () => {
    const r = createSpiralRenderer(SPIRAL_DEFAULTS);
    const canvas = { getContext: () => null, addEventListener() {}, removeEventListener() {} };
    assert.throws(() => r.mount(canvas as unknown as HTMLCanvasElement, undefined), /WebGL/);
  });

  it("sizes the canvas in device pixels (capped), also for a resize before mount", () => {
    const calls: string[] = [];
    const canvas = stubCanvas(stubGl(calls));
    const r = createSpiralRenderer(SPIRAL_DEFAULTS);
    r.resize(800, 450, 3);
    r.mount(canvas as unknown as HTMLCanvasElement, undefined);
    assert.equal(canvas.width, 800 * MAX_DPR);
    assert.equal(canvas.height, 450 * MAX_DPR);
    r.resize(100.4, 50, 1);
    assert.equal(canvas.width, 100);
    assert.equal(canvas.height, 50);
  });

  it("draws one triangle per frame and cleans up on dispose", () => {
    const calls: string[] = [];
    const canvas = stubCanvas(stubGl(calls));
    const r = createSpiralRenderer(SPIRAL_DEFAULTS);
    r.mount(canvas as unknown as HTMLCanvasElement, undefined);
    assert.ok(canvas.listeners.has("webglcontextlost"));
    r.render(frame());
    r.render(frame());
    assert.equal(calls.filter((c) => c === "drawArrays").length, 2);
    r.dispose();
    assert.ok(calls.includes("deleteProgram") && calls.includes("deleteBuffer"));
    assert.equal(canvas.listeners.size, 0);
    r.render(frame());
    assert.equal(calls.filter((c) => c === "drawArrays").length, 2, "nothing drawn after dispose");
  });

  it("stops drawing while the context is lost", () => {
    const calls: string[] = [];
    const canvas = stubCanvas(stubGl(calls));
    const r = createSpiralRenderer(SPIRAL_DEFAULTS);
    r.mount(canvas as unknown as HTMLCanvasElement, undefined);
    let prevented = false;
    (canvas.listeners.get("webglcontextlost") as (e: unknown) => void)({ preventDefault: () => (prevented = true) });
    assert.ok(prevented);
    r.render(frame());
    assert.equal(calls.filter((c) => c === "drawArrays").length, 0);
    (canvas.listeners.get("webglcontextrestored") as () => void)();
    r.render(frame());
    assert.equal(calls.filter((c) => c === "drawArrays").length, 1);
  });

  it("draws one triangle per eye in side-by-side stereo, into the two halves", () => {
    const calls: string[] = [];
    const viewports: number[][] = [];
    const gl = stubGl(calls);
    const canvas = stubCanvas(
      new Proxy(gl, {
        get(t, prop: string) {
          if (prop === "viewport") return (...a: number[]) => void viewports.push(a);
          return (t as Record<string, unknown>)[prop];
        },
      }),
    );
    const r = createSpiralRenderer(SPIRAL_DEFAULTS);
    r.resize(400, 100, 1);
    r.mount(canvas as unknown as HTMLCanvasElement, undefined);
    r.render(frame({ view: { mode: "sbs", squeeze: "half", depth: 1 } }));
    assert.equal(calls.filter((c) => c === "drawArrays").length, 2);
    assert.deepEqual(viewports, [
      [0, 0, 200, 100],
      [200, 0, 200, 100],
    ]);
  });

  it("crossfades to another model: both drawn, the new one blended, then only the new one", () => {
    const calls: string[] = [];
    const canvas = stubCanvas(stubGl(calls));
    const r = createSpiralRenderer({ ...parseSpiralConfig({ spiralCrossfade: 1 }) });
    r.mount(canvas as unknown as HTMLCanvasElement, undefined);
    assert.equal(r.variant?.(), "classic");
    r.setVariant?.("Wormhole");
    assert.equal(r.variant?.(), "tunnel");
    r.render(frame({ dt: 0.1 }));
    assert.equal(calls.filter((c) => c === "drawArrays").length, 2);
    assert.ok(calls.includes("enable"), "blending on for the incoming layer");
    calls.length = 0;
    for (let i = 0; i < 12; i++) r.render(frame({ dt: 0.1 }));
    calls.length = 0;
    r.render(frame({ dt: 0.1 }));
    assert.equal(calls.filter((c) => c === "drawArrays").length, 1);
    r.setVariant?.("not a model");
    assert.equal(r.variant?.(), "tunnel");
  });

  it("cycles models by itself when asked", () => {
    const canvas = stubCanvas(stubGl([]));
    const r = createSpiralRenderer(parseSpiralConfig({ spiralCycleSec: 10, spiralCycle: "classic, nebula" }));
    r.mount(canvas as unknown as HTMLCanvasElement, undefined);
    for (let i = 0; i < 101; i++) r.render(frame({ dt: 0.1 }));
    assert.equal(r.variant?.(), "nebula");
  });

  it("gives surface models a well even in 2D, deeper in stereo; tunnels none", () => {
    const off = { mode: "off" as const, squeeze: "half" as const, depth: 1 };
    assert.ok(surfaceDepth("classic", off, 0.5) > 0);
    assert.ok(surfaceDepth("classic", { ...off, mode: "sbs" }, 0.5) > surfaceDepth("classic", off, 0.5));
    assert.equal(surfaceDepth("classic", off, 0), 0);
    assert.equal(surfaceDepth("tunnel", { ...off, mode: "sbs" }, 1), 0);
  });
});
