import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createCurve } from "../../src/pulse/curve.ts";
import { sessionAt } from "../../src/player/session.ts";
import { parseSpiralConfig } from "../../src/render/spiral/settings.ts";

describe("session position", () => {
  const curve = createCurve([{ t: 0, hz: 10 }], 100, { tranceStart: 20, wakeupStart: 80, tranceFrom: "percent", wakeupFrom: "percent" });

  it("names the phase and how far into it", () => {
    assert.deepEqual(sessionAt(curve, 10), { phase: "induction", progress: 0.5 });
    assert.deepEqual(sessionAt(curve, 50), { phase: "trance", progress: 0.5 });
    assert.deepEqual(sessionAt(curve, 90), { phase: "wakeup", progress: 0.5 });
    assert.deepEqual(sessionAt(curve, 500), { phase: "wakeup", progress: 1 });
  });

  it("is unknown without boundaries", () => {
    assert.equal(sessionAt(createCurve([{ t: 0, hz: 5 }], NaN), 10), undefined);
  });

  it("phase motion is on unless spiralSteady", () => {
    assert.equal(parseSpiralConfig({}).phaseMotion, true);
    assert.equal(parseSpiralConfig({ spiralSteady: true }).phaseMotion, false);
    assert.equal(parseSpiralConfig({ spiralSteady: "off" }).phaseMotion, true);
  });
});
