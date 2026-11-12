import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createSpiralRenderer, MAX_DPR } from "../../../src/render/spiral/renderer.ts";
import { SPIRAL_DEFAULTS } from "../../../src/render/spiral/settings.ts";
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
});
