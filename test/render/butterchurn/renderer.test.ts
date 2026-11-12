import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { ButterchurnChunk, ButterchurnVisualizer } from "../../../src/render/butterchurn/api.ts";
import { createButterchurnRenderer, MAX_DPR } from "../../../src/render/butterchurn/renderer.ts";
import type { AudioTap } from "../../../src/render/types.ts";
import { frame } from "../frame.ts";

function fakeChunk() {
  const log: unknown[][] = [];
  let created: { ctx: unknown; opts: unknown } | undefined;
  const viz: ButterchurnVisualizer = {
    connectAudio: (n) => void log.push(["connect", n]),
    disconnectAudio: (n) => void log.push(["disconnect", n]),
    loadPreset: (p, blend) => void log.push(["preset", (p as { name: string }).name, blend]),
    setRendererSize: (w, h, o) => void log.push(["size", w, h, o]),
    render: (o) => void log.push(["render", o?.audioLevels ? "silent" : "audio"]),
  };
  const chunk: ButterchurnChunk = {
    createVisualizer: (ctx, _canvas, opts) => {
      created = { ctx, opts };
      return viz;
    },
    presets: { "a - spiral": { name: "a" }, "b - tunnel": { name: "b" }, "c - vortex": { name: "c" } },
  };
  return { chunk, log, created: () => created };
}

function fakeCanvas() {
  let lost = 0;
  return {
    width: 0,
    height: 0,
    clientWidth: 640,
    clientHeight: 360,
    getContext: () => ({ getExtension: () => ({ loseContext: () => void lost++ }) }),
    lost: () => lost,
  };
}

const deps = (chunk: ButterchurnChunk) => ({ load: async () => chunk, random: () => 0.999, hasWebGl2: () => true });
const asCanvas = (c: unknown) => c as HTMLCanvasElement;

describe("butterchurn renderer", () => {
  it("connects the audio tap's source and disconnects it on dispose", async () => {
    const { chunk, log, created } = fakeChunk();
    const source = { node: "src" } as unknown as AudioNode;
    const context = { ctx: 1 } as unknown as AudioContext;
    const tap: AudioTap = { context, source };
    const canvas = fakeCanvas();
    const r = createButterchurnRenderer({ presets: [], cycleSec: 60 }, deps(chunk));
    await r.mount(asCanvas(canvas), tap);
    assert.equal(created()?.ctx, context);
    assert.deepEqual(log[0], ["connect", source]);
    r.render(frame());
    assert.deepEqual(log.at(-1), ["render", "audio"]);
    r.dispose();
    assert.ok(log.some((e) => e[0] === "disconnect" && e[1] === source));
    assert.equal(canvas.lost(), 1, "drops the GL context");
    const n = log.length;
    r.render(frame());
    assert.equal(log.length, n, "nothing after dispose");
  });

  it("renders silence without an audio tap and creates no audio context", async () => {
    const { chunk, log, created } = fakeChunk();
    const r = createButterchurnRenderer({ presets: [], cycleSec: 60 }, deps(chunk));
    await r.mount(asCanvas(fakeCanvas()), undefined);
    assert.equal(created()?.ctx, null);
    r.render(frame());
    assert.deepEqual(log.at(-1), ["render", "silent"]);
    assert.ok(!log.some((e) => e[0] === "connect"));
  });

  it("starts on a preset without blending and cycles with a gentle blend", async () => {
    const { chunk, log } = fakeChunk();
    const r = createButterchurnRenderer({ presets: [], cycleSec: 60 }, deps(chunk));
    await r.mount(asCanvas(fakeCanvas()), undefined);
    const presets = () => log.filter((e) => e[0] === "preset");
    assert.equal(presets().length, 1);
    assert.equal(presets()[0][2], 0);
    r.render(frame({ timeSec: 30 }));
    assert.equal(presets().length, 1);
    r.render(frame({ timeSec: 61, calm: 1 }));
    assert.equal(presets().length, 2);
    assert.equal(presets()[1][2], 8, "calm slows the blend");
    assert.notEqual(presets()[1][1], presets()[0][1]);
  });

  it("restricts to the requested presets", async () => {
    const { chunk, log } = fakeChunk();
    const r = createButterchurnRenderer({ presets: ["tunnel"], cycleSec: 10 }, deps(chunk));
    await r.mount(asCanvas(fakeCanvas()), undefined);
    r.render(frame({ timeSec: 20 }));
    r.render(frame({ timeSec: 40 }));
    const names = log.filter((e) => e[0] === "preset").map((e) => e[1]);
    assert.deepEqual([...new Set(names)], ["b"], "only one preset: no switching");
  });

  it("sizes in device pixels, capped, including a resize before mount", async () => {
    const { chunk, log, created } = fakeChunk();
    const canvas = fakeCanvas();
    const r = createButterchurnRenderer({ presets: [], cycleSec: 0 }, deps(chunk));
    r.resize(1000, 500, 2);
    await r.mount(asCanvas(canvas), undefined);
    assert.equal(canvas.width, 1000 * MAX_DPR);
    assert.deepEqual(created()?.opts, { width: 1500, height: 750, pixelRatio: 1, textureRatio: 1 });
    r.resize(400, 300, 1);
    assert.deepEqual(log.at(-1), ["size", 400, 300, { pixelRatio: 1, textureRatio: 1 }]);
    assert.equal(canvas.height, 300);
  });

  it("does nothing when disposed before the chunk arrived", async () => {
    const { chunk, log, created } = fakeChunk();
    let release!: () => void;
    const gate = new Promise<void>((res) => (release = res));
    const r = createButterchurnRenderer(
      { presets: [], cycleSec: 60 },
      { load: async () => (await gate, chunk), hasWebGl2: () => true },
    );
    const mounting = r.mount(asCanvas(fakeCanvas()), undefined);
    r.dispose();
    release();
    await mounting;
    assert.equal(created(), undefined);
    assert.equal(log.length, 0);
  });

  it("throws from mount without WebGL2 or when the chunk fails", async () => {
    const { chunk } = fakeChunk();
    const noGl = createButterchurnRenderer({ presets: [], cycleSec: 60 }, { ...deps(chunk), hasWebGl2: () => false });
    await assert.rejects(async () => noGl.mount(asCanvas(fakeCanvas()), undefined), /WebGL2/);
    const failing = createButterchurnRenderer(
      { presets: [], cycleSec: 60 },
      { load: async () => Promise.reject(new Error("could not load")), hasWebGl2: () => true },
    );
    await assert.rejects(async () => failing.mount(asCanvas(fakeCanvas()), undefined), /could not load/);
  });
});
