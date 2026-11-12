import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  BLEND_SEC,
  blendSeconds,
  BUTTERCHURN_DEFAULTS,
  CALM_BLEND_SEC,
  createPresetCycle,
  MIN_CYCLE_SEC,
  parseButterchurnSettings,
  selectPresets,
  shuffled,
} from "../../../src/render/butterchurn/settings.ts";

describe("butterchurn settings", () => {
  it("defaults", () => {
    assert.deepEqual(parseButterchurnSettings({}), BUTTERCHURN_DEFAULTS);
    assert.deepEqual(parseButterchurnSettings(undefined), { presets: [], cycleSec: 60 });
  });

  it("splits the preset list", () => {
    assert.deepEqual(parseButterchurnSettings({ butterchurnPresets: " Geiss - Vortex 1, ,tunnel ," }).presets, [
      "Geiss - Vortex 1",
      "tunnel",
    ]);
    assert.deepEqual(parseButterchurnSettings({ butterchurnPresets: 5 }).presets, []);
  });

  it("parses the cycle: 0 never, clamped, junk = default", () => {
    assert.equal(parseButterchurnSettings({ butterchurnCycleSec: 0 }).cycleSec, 0);
    assert.equal(parseButterchurnSettings({ butterchurnCycleSec: -5 }).cycleSec, 0);
    assert.equal(parseButterchurnSettings({ butterchurnCycleSec: "120" }).cycleSec, 120);
    assert.equal(parseButterchurnSettings({ butterchurnCycleSec: 2 }).cycleSec, MIN_CYCLE_SEC);
    assert.equal(parseButterchurnSettings({ butterchurnCycleSec: 1e9 }).cycleSec, 3600);
    assert.equal(parseButterchurnSettings({ butterchurnCycleSec: "soon" }).cycleSec, 60);
  });
});

describe("selectPresets", () => {
  const names = ["Geiss - Vortex 1", "Geiss - Vortex 2 Painterly", "martin - tunnel race", "Flexi - reality tunnel"];

  it("all names, sorted, when nothing is requested", () => {
    assert.deepEqual(selectPresets(names, []), [
      "Flexi - reality tunnel",
      "Geiss - Vortex 1",
      "Geiss - Vortex 2 Painterly",
      "martin - tunnel race",
    ]);
  });

  it("exact names win over fragments, case-insensitively", () => {
    assert.deepEqual(selectPresets(names, ["geiss - vortex 1"]), ["Geiss - Vortex 1"]);
  });

  it("fragments match every containing name", () => {
    assert.deepEqual(selectPresets(names, ["TUNNEL"]), ["Flexi - reality tunnel", "martin - tunnel race"]);
  });

  it("falls back to everything when nothing matches", () => {
    assert.equal(selectPresets(names, ["no such preset"]).length, 4);
  });
});

describe("preset cycling", () => {
  it("switches after cycleSec and wraps around", () => {
    const c = createPresetCycle(3, 60);
    assert.equal(c.tick(30), undefined);
    assert.equal(c.tick(60), 1);
    assert.equal(c.tick(100), undefined);
    assert.equal(c.tick(120), 2);
    assert.equal(c.tick(180), 0);
    assert.equal(c.index, 0);
  });

  it("never switches with cycle 0 or a single preset", () => {
    assert.equal(createPresetCycle(3, 0).tick(1e6), undefined);
    assert.equal(createPresetCycle(1, 60).tick(1e6), undefined);
  });

  it("restarts the timer when the clock goes backwards", () => {
    const c = createPresetCycle(3, 60, 100);
    assert.equal(c.tick(10), undefined);
    assert.equal(c.tick(69), undefined);
    assert.equal(c.tick(70), 1);
  });

  it("blends slowly, slower when calm or with reduced motion", () => {
    assert.equal(blendSeconds(0, false), BLEND_SEC);
    assert.equal(blendSeconds(1, false), CALM_BLEND_SEC);
    assert.equal(blendSeconds(0.5, false), (BLEND_SEC + CALM_BLEND_SEC) / 2);
    assert.equal(blendSeconds(0, true), CALM_BLEND_SEC);
    assert.equal(blendSeconds(NaN, false), BLEND_SEC);
  });

  it("shuffles deterministically with an injected random", () => {
    const out = shuffled([1, 2, 3, 4], () => 0);
    assert.deepEqual([...out].sort(), [1, 2, 3, 4]);
    assert.deepEqual(out, [2, 3, 4, 1]);
  });
});
