// The renderer host and the placeholder renderer (test/render/ belongs to the visuals).
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mountFirst, nextFactoryId, rendererOrder } from "../src/render/host.ts";
import { advanceOffset, breathing, placeholderFactory } from "../src/render/placeholder.ts";
import { FACTORIES } from "../src/render/factories.ts";
import type { Renderer, RendererFactory } from "../src/render/types.ts";

function factory(id: string, mount: (canvas: unknown) => void | Promise<void> = () => undefined, log: string[] = []): RendererFactory {
  return {
    id,
    label: id.toUpperCase(),
    create: (): Renderer => ({
      mount: (c) => {
        log.push(`mount ${id}`);
        return mount(c);
      },
      resize: () => undefined,
      render: () => undefined,
      dispose: () => log.push(`dispose ${id}`),
    }),
  };
}

describe("renderer order", () => {
  const fs = [factory("spiral"), factory("butterchurn"), factory("rings")];
  it("puts the wanted one first, falls back to the list order", () => {
    assert.deepEqual(rendererOrder(fs, "Butterchurn").map((f) => f.id), ["butterchurn", "spiral", "rings"]);
    assert.deepEqual(rendererOrder(fs, "nope").map((f) => f.id), ["spiral", "butterchurn", "rings"]);
    assert.deepEqual(rendererOrder(fs, undefined).map((f) => f.id), ["spiral", "butterchurn", "rings"]);
  });
  it("cycles", () => {
    assert.equal(nextFactoryId(fs, "spiral"), "butterchurn");
    assert.equal(nextFactoryId(fs, "rings"), "spiral");
    assert.equal(nextFactoryId(fs, "unknown"), "spiral");
    assert.equal(nextFactoryId([], "x"), undefined);
  });
});

describe("mountFirst", () => {
  it("falls back to the next renderer, each attempt on a fresh canvas", async () => {
    const log: string[] = [];
    let n = 0;
    const removed: number[] = [];
    const released: number[] = [];
    const order = [
      factory("spiral", () => {
        throw new Error("no webgl");
      }, log),
      factory("butterchurn", () => Promise.reject(new Error("no webgl2")), log),
      factory("rings", () => undefined, log),
    ];
    const errors: string[] = [];
    const m = await mountFirst(order, {}, {
      createCanvas: () => ++n,
      removeCanvas: (c) => removed.push(c),
      audio: () => {
        const id = n;
        return { tap: {} as never, release: () => released.push(id) };
      },
      onError: (f) => errors.push(f.id),
    });
    assert.equal(m?.factory.id, "rings");
    assert.equal(m?.canvas, 3);
    assert.deepEqual(removed, [1, 2]);
    assert.deepEqual(released, [1, 2], "failed attempts release their audio branch");
    assert.deepEqual(errors, ["spiral", "butterchurn"]);
    assert.deepEqual(log, ["mount spiral", "dispose spiral", "mount butterchurn", "dispose butterchurn", "mount rings"]);
  });

  it("gives up when nothing works or when cancelled", async () => {
    const bad = factory("x", () => {
      throw new Error("x");
    });
    assert.equal(await mountFirst([bad], {}, { createCanvas: () => 1, removeCanvas: () => undefined, audio: () => undefined }), undefined);
    let cancelled = false;
    const removed: number[] = [];
    const slow = factory("slow", async () => {
      cancelled = true;
    });
    assert.equal(
      await mountFirst([slow], {}, { createCanvas: () => 1, removeCanvas: (c) => removed.push(c), audio: () => undefined, cancelled: () => cancelled }),
      undefined,
    );
    assert.deepEqual(removed, [1]);
  });
});

describe("placeholder renderer", () => {
  it("is the last-resort fallback in the factory list", () => {
    assert.equal(FACTORIES.at(-1), placeholderFactory);
    assert.equal(placeholderFactory.id, "rings");
  });

  it("drifts with the phase difference, slower with calm, frozen with reduced motion", () => {
    const f = { calm: 0, reducedMotion: false };
    assert.equal(advanceOffset(0, 0.5, f), 0.5);
    assert.equal(advanceOffset(1.75, 0.5, f), 0.25, "wraps at two ring widths");
    assert.equal(advanceOffset(0, 0.5, { calm: 1, reducedMotion: false }), 0.125);
    assert.equal(advanceOffset(0.3, 0.5, { calm: 0, reducedMotion: true }), 0.3);
    assert.equal(advanceOffset(0.3, 50, f), 0.3, "a seek doesn't jump");
    assert.equal(advanceOffset(0.3, -1, f), 0.3);
  });

  it("breathes by at most the brightness depth", () => {
    for (let p = 0; p < 1; p += 0.05) {
      const b = breathing({ pulsePhase: p, brightnessDepth: 0.04 });
      assert.ok(b >= 0.96 - 1e-12 && b <= 1.04 + 1e-12);
      const capped = breathing({ pulsePhase: p, brightnessDepth: 0.5 });
      assert.ok(capped >= 0.9 - 1e-12 && capped <= 1.1 + 1e-12);
    }
  });

  it("throws on mount without a 2D context (so the host falls back)", () => {
    const r = placeholderFactory.create({});
    assert.throws(() => r.mount({ getContext: () => null } as unknown as HTMLCanvasElement, undefined));
  });
});
