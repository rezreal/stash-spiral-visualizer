import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mountFirst, nextVisualEntry, resolveVisual, visualEntries, visualKey } from "../../src/render/host.ts";
import { FACTORIES } from "../../src/render/factories.ts";
import { MODELS } from "../../src/render/spiral/models.ts";
import type { Renderer, RendererFactory } from "../../src/render/types.ts";

describe("visual entries (the control's switch)", () => {
  const entries = visualEntries(FACTORIES);

  it("lists every spiral model, then the other renderers", () => {
    assert.deepEqual(
      entries.map((e) => e.key),
      [...MODELS.map((m) => `spiral/${m.id}`), "butterchurn", "rings"],
    );
    assert.equal(entries[0].label, "Classic");
    assert.equal(entries.find((e) => e.key === "butterchurn")?.label, "MilkDrop");
  });

  it("cycles and wraps; unknown starts at the first", () => {
    assert.equal(nextVisualEntry(entries, "spiral/classic")?.key, "spiral/archimedean");
    assert.equal(nextVisualEntry(entries, "rings")?.key, "spiral/classic");
    assert.equal(nextVisualEntry(entries, undefined)?.key, "spiral/classic");
    assert.equal(nextVisualEntry([], "x"), undefined);
  });

  it("resolves keys, factory ids and model names", () => {
    assert.deepEqual(resolveVisual(FACTORIES, "spiral/tunnel"), { factoryId: "spiral", variant: "tunnel" });
    assert.deepEqual(resolveVisual(FACTORIES, "spiral/Wormhole"), { factoryId: "spiral", variant: "tunnel" });
    assert.deepEqual(resolveVisual(FACTORIES, "spiral/nope"), { factoryId: "spiral" });
    assert.deepEqual(resolveVisual(FACTORIES, "Spiral"), { factoryId: "spiral" });
    assert.deepEqual(resolveVisual(FACTORIES, "butterchurn"), { factoryId: "butterchurn" });
    assert.deepEqual(resolveVisual(FACTORIES, "nebula"), { factoryId: "spiral", variant: "nebula" });
    assert.deepEqual(resolveVisual(FACTORIES, "Op-art tunnel"), { factoryId: "spiral", variant: "checker" });
    assert.equal(resolveVisual(FACTORIES, "nope"), undefined);
    assert.equal(resolveVisual(FACTORIES, "nope/x"), undefined);
    assert.equal(resolveVisual(FACTORIES, ""), undefined);
    assert.equal(visualKey("spiral", "log"), "spiral/log");
    assert.equal(visualKey("rings", undefined), "rings");
  });

  it("mountFirst creates the wanted factory with its variant", async () => {
    const got: (string | undefined)[] = [];
    const f: RendererFactory = {
      id: "x",
      label: "X",
      variants: [{ id: "a", label: "A" }],
      create: (_s, v): Renderer => {
        got.push(v);
        return { mount() {}, resize() {}, render() {}, dispose() {} };
      },
    };
    const m = await mountFirst([f], {}, { createCanvas: () => ({}), removeCanvas() {}, audio: () => undefined, variantFor: () => "a" });
    assert.deepEqual(got, ["a"]);
    assert.equal(m?.variant, "a");
  });

  it("only the spiral draws stereo and has variants", () => {
    assert.deepEqual(FACTORIES.filter((f) => f.stereo).map((f) => f.id), ["spiral"]);
    const spiral = FACTORIES[0];
    assert.equal(spiral.initialVariant?.({ spiralModel: "droste" }), "droste");
    assert.equal(spiral.initialVariant?.({}), "classic");
  });
});
