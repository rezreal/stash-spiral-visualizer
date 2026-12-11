import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { brightnessDepth, DEFAULT_SETTINGS, parseHzRange, parsePulseCurve, parseSettings, parseTimeSec } from "../src/settings.ts";

describe("parseSettings", () => {
  it("uses the defaults for an empty map", () => {
    assert.deepEqual(parseSettings({}), DEFAULT_SETTINGS);
    assert.deepEqual(parseSettings(undefined), DEFAULT_SETTINGS);
    const d = DEFAULT_SETTINGS;
    assert.equal(d.showFor, "audio");
    assert.equal(d.visual, "spiral");
    assert.deepEqual(d.inductionHz, [10, 6]);
    assert.deepEqual(d.tranceHz, [6, 5]);
    assert.deepEqual(d.wakeupHz, [5, 12]);
    assert.equal(d.inductionEnd, 15);
    assert.equal(d.wakeupStart, 85);
    assert.deepEqual(d.tranceMarkers, ["trance", "deepener", "deepening", "deepen"]);
    assert.deepEqual(d.wakeupMarkers, ["wakeup", "wake up", "wake-up", "awakening", "emerge", "emergence", "count up"]);
    assert.equal(d.pulseBrightness, 8);
    assert.deepEqual(d.keywords, []);
    assert.equal(d.keywordDelayMs, 300);
    assert.equal(d.keywordHoldMs, 900);
  });

  it("reads every key leniently", () => {
    const s = parseSettings({
      showFor: " Always ",
      visual: "Butterchurn",
      inductionHz: "12 → 7",
      tranceHz: 4,
      wakeupHz: "4-14 Hz",
      inductionEnd: "20%",
      wakeupStart: 90,
      tranceMarkers: "Deep, hypnosis",
      wakeupMarkers: "",
      pulseCurve: "0%:8, 50%:4",
      pulseBrightness: "6,5",
      keywords: "sleep, deep sleep,, Sleep",
      captionLang: " en ",
      keywordDelayMs: "500",
      keywordHoldMs: 1500,
    });
    assert.equal(s.showFor, "always");
    assert.equal(s.visual, "butterchurn");
    assert.deepEqual(s.inductionHz, [12, 7]);
    assert.deepEqual(s.tranceHz, [4, 4]);
    assert.deepEqual(s.wakeupHz, [4, 14]);
    assert.equal(s.inductionEnd, 20);
    assert.equal(s.wakeupStart, 90);
    assert.deepEqual(s.tranceMarkers, ["Deep", "hypnosis"]);
    assert.deepEqual(s.wakeupMarkers, DEFAULT_SETTINGS.wakeupMarkers, "empty = default");
    assert.equal(s.pulseCurve.length, 2);
    assert.equal(s.pulseBrightness, 6.5);
    assert.deepEqual(s.keywords, ["sleep", "deep sleep"]);
    assert.equal(s.captionLang, "en");
    assert.equal(s.keywordDelayMs, 500);
    assert.equal(s.keywordHoldMs, 1500);
  });

  it("clamps and falls back", () => {
    const s = parseSettings({
      showFor: "sometimes",
      inductionHz: "fast",
      pulseBrightness: 50,
      keywordDelayMs: -5,
      keywordHoldMs: 1,
      inductionEnd: 120,
    });
    assert.equal(s.showFor, "audio");
    assert.deepEqual(s.inductionHz, [10, 6]);
    assert.equal(s.pulseBrightness, 10);
    assert.equal(s.keywordDelayMs, 0);
    assert.equal(s.keywordHoldMs, 200);
    // inductionEnd 100 > wakeupStart 85: crossed -> both defaults
    assert.equal(s.inductionEnd, 15);
    assert.equal(s.wakeupStart, 85);
    assert.equal(parseSettings({ showFor: "never" }).showFor, "never");
  });

  it("turns pulseBrightness into a brightness depth of at most 0.1", () => {
    assert.equal(brightnessDepth({ pulseBrightness: 4 }), 0.04);
    assert.equal(brightnessDepth({ pulseBrightness: 99 }), 0.1);
    assert.equal(brightnessDepth({ pulseBrightness: -1 }), 0);
  });
});

describe("value parsers", () => {
  it("reads Hz ranges and clamps them to 0.5-40", () => {
    assert.deepEqual(parseHzRange("10-6"), [10, 6]);
    assert.deepEqual(parseHzRange("10 - 6"), [10, 6]);
    assert.deepEqual(parseHzRange("5.5..7"), [5.5, 7]);
    assert.deepEqual(parseHzRange("5,5 to 7"), [5.5, 7]);
    assert.deepEqual(parseHzRange("0.1-100"), [0.5, 40]);
    assert.equal(parseHzRange(""), undefined);
    assert.equal(parseHzRange("6-"), undefined);
    assert.equal(parseHzRange(undefined), undefined);
  });

  it("reads times", () => {
    assert.equal(parseTimeSec("90"), 90);
    assert.equal(parseTimeSec("90s"), 90);
    assert.equal(parseTimeSec("1:30"), 90);
    assert.equal(parseTimeSec("1:02:03"), 3723);
    assert.equal(parseTimeSec("soon"), undefined);
  });

  it("reads an explicit pulse curve, skipping bad points", () => {
    assert.deepEqual(parsePulseCurve("0%:10, 15%:6, 1:30:5.5, 600:12hz; nonsense, 50%:x, 200%:50"), [
      { at: { kind: "pct", value: 0 }, hz: 10 },
      { at: { kind: "pct", value: 15 }, hz: 6 },
      { at: { kind: "sec", value: 90 }, hz: 5.5 },
      { at: { kind: "sec", value: 600 }, hz: 12 },
      { at: { kind: "pct", value: 100 }, hz: 40 },
    ]);
    assert.deepEqual(parsePulseCurve(""), []);
  });
});

describe("stereo in the plugin settings", () => {
  it("is off by default and read from stereo / stereoSqueeze / stereoDepth", () => {
    assert.deepEqual(parseSettings({}).stereo, { mode: "off", squeeze: "half", depth: 1 });
    assert.deepEqual(parseSettings({ stereo: "SBS", stereoSqueeze: "full", stereoDepth: "1.5" }).stereo, { mode: "sbs", squeeze: "full", depth: 1.5 });
  });
});
