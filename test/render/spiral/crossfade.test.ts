import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { advanceCycle, advanceFade, fadeCurve, fadeLayers, initialFade, switchModel } from "../../../src/render/spiral/crossfade.ts";

describe("model crossfade", () => {
  it("draws one opaque layer when settled", () => {
    assert.deepEqual(fadeLayers(initialFade("classic")), [{ model: "classic", alpha: 1 }]);
  });

  it("fades the new model in over the duration, smoothly", () => {
    let s = switchModel(initialFade("classic"), "tunnel", 2);
    assert.deepEqual(fadeLayers(s), [
      { model: "classic", alpha: 1 },
      { model: "tunnel", alpha: 0 },
    ]);
    s = advanceFade(s, 1, 2);
    assert.equal(fadeLayers(s)[1].alpha, 0.5);
    s = advanceFade(s, 1.5, 2);
    assert.deepEqual(fadeLayers(s), [{ model: "tunnel", alpha: 1 }]);
    assert.equal(s.previous, undefined);
  });

  it("switching to the current model or with no duration is immediate", () => {
    const s = initialFade("classic");
    assert.equal(switchModel(s, "classic", 2), s);
    assert.deepEqual(fadeLayers(switchModel(s, "log", 0)), [{ model: "log", alpha: 1 }]);
  });

  it("switching back mid-fade reverses without a pop", () => {
    let s = advanceFade(switchModel(initialFade("classic"), "tunnel", 2), 0.6, 2);
    const before = fadeLayers(s);
    const visibleTunnel = before[1].alpha;
    s = switchModel(s, "classic", 2);
    const after = fadeLayers(s);
    assert.equal(after[0].model, "tunnel");
    assert.equal(after[1].model, "classic");
    assert.ok(Math.abs(1 - after[1].alpha - visibleTunnel) < 1e-12);
  });

  it("a third model mid-fade fades over the stronger layer", () => {
    let s = advanceFade(switchModel(initialFade("classic"), "tunnel", 2), 1.6, 2);
    s = switchModel(s, "nebula", 2);
    assert.deepEqual(fadeLayers(s).map((l) => l.model), ["tunnel", "nebula"]);
  });

  it("ignores junk dt and keeps the curve in 0..1", () => {
    const s = switchModel(initialFade("classic"), "log", 1);
    assert.equal(advanceFade(s, NaN, 1).t, 0);
    assert.equal(advanceFade(s, -1, 1).t, 0);
    assert.equal(fadeCurve(-1), 0);
    assert.equal(fadeCurve(2), 1);
    assert.equal(fadeCurve(0.5), 0.5);
  });
});

describe("automatic model cycle", () => {
  const cycle = ["classic", "tunnel", "nebula"] as const;

  it("is off at 0 seconds or for a one-model cycle", () => {
    assert.deepEqual(advanceCycle(5, { dt: 1, playing: true }, 0, cycle, "classic"), { clock: 0 });
    assert.deepEqual(advanceCycle(5, { dt: 1, playing: true }, 10, ["classic"], "classic"), { clock: 0 });
  });

  it("counts playing time only and names the next model when due", () => {
    assert.deepEqual(advanceCycle(3, { dt: 1, playing: false }, 10, cycle, "classic"), { clock: 3 });
    assert.deepEqual(advanceCycle(3, { dt: 1, playing: true }, 10, cycle, "classic"), { clock: 4 });
    assert.deepEqual(advanceCycle(9.5, { dt: 1, playing: true }, 10, cycle, "classic"), { clock: 0, next: "tunnel" });
    assert.deepEqual(advanceCycle(9.5, { dt: 1, playing: true }, 10, cycle, "nebula"), { clock: 0, next: "classic" });
  });

  it("leaves a model outside the cycle for the cycle's first, and caps a huge dt", () => {
    assert.equal(advanceCycle(9.5, { dt: 1, playing: true }, 10, cycle, "droste").next, "classic");
    assert.deepEqual(advanceCycle(0, { dt: 500, playing: true }, 10, cycle, "classic"), { clock: 1 });
  });
});
