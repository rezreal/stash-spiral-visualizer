import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { composite, streamPlacements, streamSize, type Ctx2D } from "../../src/player/vrStream.ts";

function fakeCtx() {
  const calls: string[] = [];
  const ctx = new Proxy({} as Record<string, unknown>, {
    get(t, prop: string) {
      if (prop in t) return t[prop];
      return (...args: unknown[]) => void calls.push(`${prop}(${args.map((a) => (typeof a === "number" ? Math.round(a * 100) / 100 : typeof a === "string" ? a : "src")).join(",")})`);
    },
    set(t, prop: string, v) {
      t[prop] = v;
      return true;
    },
  });
  return { ctx: ctx as unknown as Ctx2D, calls };
}

describe("VR player stream", () => {
  it("sizes the frame for the layout", () => {
    assert.deepEqual(streamSize(undefined), { width: 1920, height: 1080 });
    assert.deepEqual(streamSize({ mode: "off", squeeze: "half", depth: 1 }), { width: 1920, height: 1080 });
    assert.deepEqual(streamSize({ mode: "sbs", squeeze: "half", depth: 1 }), { width: 2560, height: 1440 });
    assert.deepEqual(streamSize({ mode: "sbs", squeeze: "full", depth: 1 }), { width: 3840, height: 1080 });
    assert.deepEqual(streamSize({ mode: "sbs180", squeeze: "half", depth: 1 }), { width: 2880, height: 1440 }, "two square 180° eyes");
  });

  it("composites the visuals and the keyword once per eye", () => {
    const { ctx, calls } = fakeCtx();
    const size = streamSize({ mode: "sbs", squeeze: "half", depth: 1 });
    const places = streamPlacements({ mode: "sbs", squeeze: "half", depth: 1 }, size);
    composite(ctx, {} as CanvasImageSource, size, { text: "sleep", opacity: 0.5, scale: 1 }, places);
    assert.equal(calls[0], "fillRect(0,0,2560,1440)");
    assert.equal(calls[1], "drawImage(src,0,0,2560,1440)");
    assert.equal(calls.filter((c) => c.startsWith("fillText(sleep")).length, 2);
    assert.ok(calls.includes("scale(0.5,1)"), "squashed for the half-SBS stretch");
  });

  it("draws no keyword when there is none or it is invisible, black without a source", () => {
    for (const kw of [undefined, { text: "", opacity: 1, scale: 1 }, { text: "x", opacity: 0, scale: 1 }]) {
      const { ctx, calls } = fakeCtx();
      composite(ctx, undefined, { width: 10, height: 10 }, kw, streamPlacements(undefined, { width: 10, height: 10 }));
      assert.deepEqual(calls, ["fillRect(0,0,10,10)"]);
    }
  });
});
