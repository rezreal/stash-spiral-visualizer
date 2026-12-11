import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  parseColorList,
  parseHexColor,
  parseSpiralSettings,
  parseSpiralStyle,
  readNumber,
  SPIRAL_DEFAULTS,
  DEFAULT_CROSSFADE_SEC,
  PALETTES,
  parseFlow,
  parseModelList,
  parsePalette,
  parseSpiralConfig,
  resolveModel,
} from "../../../src/render/spiral/settings.ts";
import { getModel, MODELS } from "../../../src/render/spiral/models.ts";

describe("spiral settings", () => {
  it("uses the defaults for an empty or missing map", () => {
    assert.deepEqual(parseSpiralSettings({}), SPIRAL_DEFAULTS);
    assert.deepEqual(parseSpiralSettings(undefined), SPIRAL_DEFAULTS);
    assert.equal(SPIRAL_DEFAULTS.arms, 2);
    assert.equal(SPIRAL_DEFAULTS.twist, 6);
    assert.equal(SPIRAL_DEFAULTS.speedRpm, 6);
    assert.equal(SPIRAL_DEFAULTS.style, "classic");
  });

  it("reads numbers and numeric strings, ignoring junk", () => {
    assert.equal(readNumber(3), 3);
    assert.equal(readNumber(" 4.5 "), 4.5);
    assert.equal(readNumber("2,5"), 2.5);
    assert.equal(readNumber(""), undefined);
    assert.equal(readNumber("fast"), undefined);
    assert.equal(readNumber(NaN), undefined);
    assert.equal(readNumber(Infinity), undefined);
    assert.equal(readNumber(true), undefined);
  });

  it("clamps and rounds", () => {
    const s = parseSpiralSettings({ spiralArms: 40, spiralTwist: -3, spiralSpeed: 1000 });
    assert.equal(s.arms, 12);
    assert.equal(s.twist, 0);
    assert.equal(s.speedRpm, 120);
    assert.equal(parseSpiralSettings({ spiralArms: 0 }).arms, 1);
    assert.equal(parseSpiralSettings({ spiralArms: "3.6" }).arms, 4);
    assert.equal(parseSpiralSettings({ spiralSpeed: "0" }).speedRpm, 0);
    assert.equal(parseSpiralSettings({ spiralTwist: "x" }).twist, 6);
  });

  it("parses hex colors", () => {
    assert.deepEqual(parseHexColor("#000000"), [0, 0, 0]);
    assert.deepEqual(parseHexColor("#fff"), [1, 1, 1]);
    assert.deepEqual(parseHexColor("FF8000"), [1, 128 / 255, 0]);
    assert.deepEqual(parseHexColor(" #F2f2F2 "), [0xf2 / 255, 0xf2 / 255, 0xf2 / 255]);
    assert.equal(parseHexColor("#ff00"), undefined);
    assert.equal(parseHexColor("red"), undefined);
    assert.equal(parseHexColor("#ggg"), undefined);
  });

  it("parses color lists leniently, needing two colors", () => {
    assert.deepEqual(parseColorList("#000, #fff ,#f00"), [
      [0, 0, 0],
      [1, 1, 1],
      [1, 0, 0],
    ]);
    assert.deepEqual(parseColorList("#000; nope #fff"), [
      [0, 0, 0],
      [1, 1, 1],
    ]);
    assert.equal(parseColorList("#000"), SPIRAL_DEFAULTS.colors);
    assert.equal(parseColorList(""), SPIRAL_DEFAULTS.colors);
    assert.equal(parseColorList(42), SPIRAL_DEFAULTS.colors);
    assert.equal(parseColorList(Array(12).fill("#123456").join(",")).length, 8);
  });

  it("parses the style, accepting color for colour", () => {
    assert.equal(parseSpiralStyle("Colour"), "colour");
    assert.equal(parseSpiralStyle("color"), "colour");
    assert.equal(parseSpiralStyle(" GLOW "), "glow");
    assert.equal(parseSpiralStyle("classic"), "classic");
    assert.equal(parseSpiralStyle("neon"), "classic");
    assert.equal(parseSpiralStyle(undefined), "classic");
  });
});


describe("spiral config and palettes", () => {
  it("reads palettes by name or as a colour list", () => {
    assert.equal(parsePalette("calm"), PALETTES.calm);
    assert.equal(parsePalette(" Ocean "), PALETTES.ocean);
    assert.deepEqual(parsePalette("#000,#fff"), [
      [0, 0, 0],
      [1, 1, 1],
    ]);
    assert.equal(parsePalette("sparkly"), undefined);
    assert.equal(parsePalette(""), undefined);
    assert.equal(parsePalette(1), undefined);
    for (const [name, colors] of Object.entries(PALETTES)) assert.ok(colors.length >= 2 && colors.length <= 8, name);
  });

  it("leaves unset values to each model's defaults", () => {
    const c = parseSpiralConfig({});
    assert.equal(c.model, "classic");
    assert.equal(c.arms, undefined);
    assert.equal(c.colors, undefined);
    assert.equal(c.crossfadeSec, DEFAULT_CROSSFADE_SEC);
    for (const m of MODELS) {
      const r = resolveModel(c, m.id);
      assert.equal(r.arms, m.defaults.arms, m.id);
      assert.equal(r.colors, PALETTES[m.defaults.palette], m.id);
      assert.equal(r.style, m.defaults.style, m.id);
    }
  });

  it("applies the viewer's values to every model; the palette wins over the old colour list", () => {
    const c = parseSpiralConfig({ spiralArms: 3, spiralPalette: "mono", spiralColors: "#f00,#0f0", spiralModel: "Wormhole", spiralStyle: "glow" });
    assert.equal(c.model, "tunnel");
    for (const m of ["classic", "nebula"] as const) {
      assert.equal(resolveModel(c, m).arms, 3);
      assert.equal(resolveModel(c, m).colors, PALETTES.mono);
      assert.equal(resolveModel(c, m).style, "glow");
    }
    assert.deepEqual(resolveModel(parseSpiralConfig({ spiralColors: "#f00,#0f0" }), "nebula").colors, [
      [1, 0, 0],
      [0, 1, 0],
    ]);
    assert.equal(resolveModel(c, "classic"), resolveModel(c, "classic"), "cached: stable identity for the palette cache");
  });

  it("clamps sides, crossfade, well, focus and the cycle", () => {
    const c = parseSpiralConfig({ spiralSides: 40, spiralCrossfade: 99, spiralWell: 80, spiralFocus: "0.2", spiralCycleSec: 2 });
    assert.equal(c.sides, 12);
    assert.equal(c.crossfadeSec, 10);
    assert.equal(c.well, 0.8, "numbers above 1 read as percent");
    assert.equal(c.focus, 0.2);
    assert.equal(c.cycleSec, 10, "at least 10 s per model");
    assert.equal(parseSpiralConfig({ spiralCycleSec: 0 }).cycleSec, 0);
    assert.equal(parseSpiralConfig({ spiralWell: -3 }).well, 0);
    assert.equal(parseSpiralConfig({ spiralSides: 1 }).sides, 3);
  });

  it("reads the flow and the cycle list", () => {
    assert.equal(parseFlow(undefined), "fall");
    assert.equal(parseFlow("Pull"), "pull");
    assert.equal(parseFlow("inward"), "pull");
    assert.equal(parseFlow("whatever"), "fall");
    assert.deepEqual(parseModelList("tunnel, Nebula; nope, tunnel, fibonacci"), ["tunnel", "nebula", "sunflower"]);
    assert.deepEqual(parseModelList(""), MODELS.map((m) => m.id));
    assert.deepEqual(parseModelList("nope"), MODELS.map((m) => m.id));
    assert.equal(getModel(parseSpiralConfig({ spiralModel: "zzz" }).model).id, "classic");
  });
});
