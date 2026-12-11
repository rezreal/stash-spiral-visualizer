import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  centreShift,
  CONVERGE_Z,
  eyeViews,
  IPD,
  KEYWORD_Z,
  keywordPlacements,
  monoKeywordPx,
  nextStereoMode,
  parseStereoMode,
  parseStereoSettings,
  parseStereoSqueeze,
  STEREO_DEFAULTS,
  stereoLabel,
  type StereoSettings,
} from "../../src/render/stereo.ts";

const SBS: StereoSettings = { mode: "sbs", squeeze: "half", depth: 1 };

describe("stereo settings", () => {
  it("defaults to off, half squeeze, natural depth", () => {
    assert.deepEqual(parseStereoSettings({}), STEREO_DEFAULTS);
    assert.deepEqual(parseStereoSettings(undefined), { mode: "off", squeeze: "half", depth: 1 });
  });

  it("reads the mode leniently", () => {
    for (const v of ["sbs", "SBS", "side-by-side", "3d", "on"]) assert.equal(parseStereoMode(v), "sbs", v);
    for (const v of ["sbs180", "180", "VR180", "sbs 180"]) assert.equal(parseStereoMode(v), "sbs180", v);
    for (const v of ["off", "", "tb", undefined, 3]) assert.equal(parseStereoMode(v), "off", String(v));
  });

  it("reads squeeze and clamps depth", () => {
    assert.equal(parseStereoSqueeze("full"), "full");
    assert.equal(parseStereoSqueeze("FSBS"), "full");
    assert.equal(parseStereoSqueeze("whatever"), "half");
    assert.equal(parseStereoSettings({ stereoDepth: 5 }).depth, 2);
    assert.equal(parseStereoSettings({ stereoDepth: "-1" }).depth, 0);
    assert.equal(parseStereoSettings({ stereoDepth: "0,5" }).depth, 0.5);
  });

  it("cycles off -> sbs -> sbs180 -> off with labels", () => {
    assert.equal(nextStereoMode("off"), "sbs");
    assert.equal(nextStereoMode("sbs"), "sbs180");
    assert.equal(nextStereoMode("sbs180"), "off");
    assert.deepEqual(["off", "sbs", "sbs180"].map((m) => stereoLabel(m as never)), ["2D", "3D SBS", "3D 180°"]);
  });
});

describe("eye views", () => {
  it("mono: one full view, no eye offset", () => {
    assert.deepEqual(eyeViews(STEREO_DEFAULTS, 800, 450), [{ eye: 0, viewport: [0, 0, 800, 450], pixelAspect: 1, projection: 0, eyeX: 0 }]);
  });

  it("half SBS: left eye in the left half, right in the right, pixels shown twice as wide", () => {
    const [l, r] = eyeViews(SBS, 1921, 1080);
    assert.deepEqual(l.viewport, [0, 0, 960, 1080]);
    assert.deepEqual(r.viewport, [960, 0, 961, 1080]);
    assert.equal(l.pixelAspect, 2);
    assert.equal(l.eyeX, -IPD / 2);
    assert.equal(r.eyeX, IPD / 2);
    assert.equal(l.projection, 0);
  });

  it("full SBS keeps square pixels; 180 uses the equirect projection", () => {
    assert.equal(eyeViews({ ...SBS, squeeze: "full" }, 200, 100)[0].pixelAspect, 1);
    const v = eyeViews({ ...SBS, mode: "sbs180" }, 200, 100);
    assert.equal(v[0].projection, 1);
    assert.equal(v[0].pixelAspect, 1);
  });

  it("depth scales the eye separation (0 = flat)", () => {
    assert.equal(eyeViews({ ...SBS, depth: 2 }, 200, 100)[1].eyeX, IPD);
    assert.equal(eyeViews({ ...SBS, depth: 0 }, 200, 100)[1].eyeX, 0);
  });
});

describe("centre shift", () => {
  const left = { projection: 0 as const, eyeX: -IPD / 2 };
  const right = { projection: 0 as const, eyeX: IPD / 2 };

  it("zero disparity on the convergence plane", () => {
    assert.equal(centreShift(left, CONVERGE_Z), 0);
  });

  it("nearer things: the left eye sees them right of centre, the right eye left (crossed)", () => {
    assert.ok(centreShift(left, KEYWORD_Z) > 0);
    assert.ok(centreShift(right, KEYWORD_Z) < 0);
    assert.equal(centreShift(left, KEYWORD_Z), -centreShift(right, KEYWORD_Z));
  });

  it("farther things: uncrossed, bounded by half the eye separation", () => {
    assert.ok(centreShift(left, 10) < 0);
    assert.ok(Math.abs(centreShift(left, 1e9)) <= IPD / 2 + 1e-12);
  });

  it("180: parallel eyes, an angle", () => {
    const s = centreShift({ projection: 1, eyeX: -IPD / 2 }, 2);
    assert.ok(Math.abs(s - Math.atan2(IPD / 2, 2)) < 1e-12);
    assert.equal(centreShift({ projection: 1, eyeX: 0 }, 2), 0);
    assert.equal(centreShift(left, 0), 0, "no depth, no shift");
  });
});

describe("keyword placement", () => {
  it("mono: centred, the old size", () => {
    assert.deepEqual(keywordPlacements(STEREO_DEFAULTS, 800, 450), [{ x: 400, y: 225, fontPx: monoKeywordPx(800, 450), scaleX: 1 }]);
    assert.equal(monoKeywordPx(800, 450), 450 * 0.11);
    assert.equal(monoKeywordPx(50, 50), 18);
    assert.equal(monoKeywordPx(5000, 5000), 160);
  });

  it("half SBS: one copy per half, squashed by 2, shifted toward the nose for a near word", () => {
    const [l, r] = keywordPlacements(SBS, 1600, 900);
    assert.equal(l.scaleX, 0.5);
    assert.ok(l.x > 400 && l.x < 440, `left ${l.x}`);
    assert.ok(r.x < 1200 && r.x > 1160, `right ${r.x}`);
    assert.ok(Math.abs(l.x - 400 - (1200 - r.x)) < 1e-9, "symmetric");
    assert.equal(l.y, 450);
    // each eye is shown 1600 wide after the stretch: same size as mono
    assert.equal(l.fontPx, monoKeywordPx(1600, 900));
  });

  it("180: angular size, aspect-corrected", () => {
    const [l] = keywordPlacements({ ...SBS, mode: "sbs180" }, 1920, 1080);
    assert.equal(l.scaleX, 960 / 1080);
    assert.ok(Math.abs(l.fontPx - (1080 * 14) / 180) < 1e-9);
    assert.ok(l.x > 480);
  });
});
