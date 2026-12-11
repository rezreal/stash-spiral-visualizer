import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { composite, createRenderScale, RENDER_SCALE_MIN, streamPlacements, streamSize, type Ctx2D } from "../../src/player/vrStream.ts";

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
    assert.deepEqual(streamSize({ mode: "sbs", squeeze: "half", depth: 1 }), { width: 1920, height: 1080 });
    assert.deepEqual(streamSize({ mode: "sbs", squeeze: "full", depth: 1 }), { width: 2560, height: 720 });
    assert.deepEqual(streamSize({ mode: "sbs180", squeeze: "half", depth: 1 }), { width: 2048, height: 1024 }, "two square 180° eyes");
  });

  it("composites the visuals and the keyword once per eye", () => {
    const { ctx, calls } = fakeCtx();
    const size = { width: 2560, height: 1440 };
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

describe("VR player render scale", () => {
  function run(rs: ReturnType<typeof createRenderScale>, dt: number, seconds: number, t0: number): number {
    let t = t0;
    while (t < t0 + seconds) {
      t += dt;
      rs.update(dt, t);
    }
    return t;
  }

  it("steps down while frames are slow, not below the floor", () => {
    const rs = createRenderScale(0.7);
    run(rs, 1 / 30, 30, 0);
    assert.equal(rs.value(), RENDER_SCALE_MIN);
  });

  it("steps back up while frames are quick, up to the full size", () => {
    const rs = createRenderScale(0.5);
    run(rs, 1 / 60, 30, 0);
    assert.equal(rs.value(), 1);
  });

  it("waits between steps and ignores pauses", () => {
    const rs = createRenderScale(0.7);
    let changes = 0;
    for (let t = 0; t < 1.9; t += 1 / 30) if (rs.update(1 / 30, t) !== undefined) changes++;
    assert.ok(changes <= 1);
    assert.equal(rs.update(5, 10), undefined, "a hidden tab's gap is not a slow frame");
  });
});

describe("VR player stats", () => {
  it("formats the line and draws it once per eye", async () => {
    const { statsLine } = await import("../../src/player/vrStream.ts");
    assert.equal(statsLine(52.4, 0.7, { width: 2048, height: 1024 }), "52 fps · 70 % · 2048x1024");
    const calls: string[] = [];
    const ctx = new Proxy({} as Record<string, unknown>, {
      get: (t, p: string) => (p in t ? t[p] : (...a: unknown[]) => void calls.push(`${p}:${String(a[0])}`)),
      set: (t, p: string, v) => ((t[p] = v), true),
    }) as unknown as Ctx2D;
    const size = { width: 2048, height: 1024 };
    composite(ctx, undefined, size, undefined, streamPlacements({ mode: "sbs180", squeeze: "half", depth: 1 }, size), "x");
    assert.equal(calls.filter((c) => c === "fillText:x").length, 2);
  });
});
