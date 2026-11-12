import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  parseColorList,
  parseHexColor,
  parseSpiralSettings,
  parseSpiralStyle,
  readNumber,
  SPIRAL_DEFAULTS,
} from "../../../src/render/spiral/settings.ts";

describe("spiral settings", () => {
  it("uses the defaults for an empty or missing map", () => {
    assert.deepEqual(parseSpiralSettings({}), SPIRAL_DEFAULTS);
    assert.deepEqual(parseSpiralSettings(undefined), SPIRAL_DEFAULTS);
    assert.equal(SPIRAL_DEFAULTS.arms, 2);
    assert.equal(SPIRAL_DEFAULTS.twist, 6);
    assert.equal(SPIRAL_DEFAULTS.speedRpm, 12);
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
