import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildCurve, createCurve, ease, formatReadout, resolveBoundaries } from "../../src/pulse/curve.ts";
import { DEFAULT_SETTINGS, parseSettings } from "../../src/settings.ts";

const near = (a: number, b: number, eps = 1e-6, msg?: string) => assert.ok(Math.abs(a - b) <= eps, msg ?? `${a} ≈ ${b}`);

/** numeric integral of hzAt from 0 to t */
function integrate(hzAt: (t: number) => number, t: number, steps = 20000): number {
  let sum = 0;
  const h = t / steps;
  for (let i = 0; i < steps; i++) sum += hzAt((i + 0.5) * h) * h;
  return sum;
}

describe("phases", () => {
  const D = 1000;
  const c = buildCurve(DEFAULT_SETTINGS, D);

  it("runs induction 10→6, trance 6→5, wake-up 5→12 with the default boundaries", () => {
    assert.equal(c.hzAt(0), 10);
    near(c.hzAt(150), 6);
    near(c.hzAt(850), 5);
    near(c.hzAt(1000), 12);
    assert.equal(c.phaseNameAt(0), "induction");
    assert.equal(c.phaseNameAt(149.9), "induction");
    assert.equal(c.phaseNameAt(150), "trance");
    assert.equal(c.phaseNameAt(850), "wakeup");
    assert.deepEqual(c.boundaries, { tranceStart: 150, wakeupStart: 850, tranceFrom: "percent", wakeupFrom: "percent" });
  });

  it("eases with a cosine: halfway is the mean, flat at the knots", () => {
    near(c.hzAt(75), 8);
    near(ease(0), 0);
    near(ease(0.5), 0.5);
    near(ease(1), 1);
    // the slope vanishes at the knots: tiny steps change almost nothing there
    assert.ok(Math.abs(c.hzAt(0.5) - c.hzAt(0)) < 0.001);
    assert.ok(Math.abs(c.hzAt(150) - c.hzAt(149.5)) < 0.001);
  });

  it("stays flat beyond the ends", () => {
    assert.equal(c.hzAt(-5), 10);
    near(c.hzAt(5000), 12);
  });

  it("formats the readout", () => {
    assert.equal(formatReadout("trance", 5.64), "Trance · 5.6 Hz");
    assert.equal(formatReadout("wakeup", 12), "Wake-up · 12.0 Hz");
    assert.equal(formatReadout(undefined, 5), "5.0 Hz");
  });
});

describe("markers", () => {
  const D = 1200;
  it("a trance marker sets the trance start, the next wake-up marker the wake-up start", () => {
    const markers = [
      { title: "Intro", seconds: 10 },
      { title: "Wake up early?", seconds: 100 }, // before the trance: ignored
      { title: "The Deepener", seconds: 300 },
      { title: "Second trance", seconds: 500 },
      { title: "", seconds: 900, primary_tag: { name: "Count Up" } },
      { title: "Awakening", seconds: 1000 },
    ];
    const b = resolveBoundaries(DEFAULT_SETTINGS, D, markers);
    assert.deepEqual(b, { tranceStart: 300, wakeupStart: 900, tranceFrom: "marker", wakeupFrom: "marker" });
    const c = buildCurve(DEFAULT_SETTINGS, D, markers);
    near(c.hzAt(300), 6);
    near(c.hzAt(900), 5);
    assert.equal(c.phaseNameAt(299), "induction");
    assert.equal(c.phaseNameAt(899), "trance");
  });

  it("matches whole words only, case-insensitively", () => {
    // "deepening" is a listed word, "deepen" must not match inside "deepenings"... nor "entrance" match "trance"
    const b = resolveBoundaries(DEFAULT_SETTINGS, D, [{ title: "Entrance", seconds: 50 }, { title: "TRANCE", seconds: 400 }]);
    assert.equal(b.tranceStart, 400);
    const none = resolveBoundaries(DEFAULT_SETTINGS, D, [{ title: "awakeningly", seconds: 50 }]);
    assert.equal(none.tranceFrom, "percent");
    assert.equal(none.wakeupFrom, "percent");
  });

  it("falls back to the percentage for the wake-up, never before the trance", () => {
    const b = resolveBoundaries(DEFAULT_SETTINGS, D, [{ title: "trance", seconds: 1100 }]);
    assert.equal(b.tranceStart, 1100);
    assert.equal(b.wakeupStart, 1100, "85 % = 1020 would be before the trance");
    assert.equal(b.wakeupFrom, "percent");
  });

  it("uses custom marker words and ignores markers outside the track", () => {
    const s = parseSettings({ tranceMarkers: "deep", wakeupMarkers: "return" });
    const b = resolveBoundaries(s, D, [{ title: "trance", seconds: 100 }, { title: "deep", seconds: 5000 }, { title: "Going deep", seconds: 200 }, { title: "return", seconds: 700 }]);
    assert.deepEqual(b, { tranceStart: 200, wakeupStart: 700, tranceFrom: "marker", wakeupFrom: "marker" });
  });
});

describe("explicit curve", () => {
  it("overrides the phases", () => {
    const s = parseSettings({ pulseCurve: "0%:10, 50%:4, 100%:20" });
    const c = buildCurve(s, 200, [{ title: "trance", seconds: 20 }]);
    assert.equal(c.hzAt(0), 10);
    near(c.hzAt(100), 4);
    near(c.hzAt(50), 7);
    near(c.hzAt(200), 20);
    // the phase labels still come from the markers / percentages
    assert.equal(c.phaseNameAt(30), "trance");
  });

  it("sorts points, holds flat before the first, supports seconds without a duration", () => {
    const s = parseSettings({ pulseCurve: "120:6, 60:8" });
    const c = buildCurve(s, Number.NaN);
    assert.equal(c.hzAt(0), 8);
    assert.equal(c.hzAt(60), 8);
    near(c.hzAt(120), 6);
    assert.equal(c.phaseNameAt(10), undefined);
    near(c.phaseAt(60), 8 * 60);
  });

  it("clamps to 0.5-40 Hz", () => {
    const c = createCurve(
      [
        { t: 0, hz: 0.01 },
        { t: 10, hz: 100 },
      ],
      10,
    );
    assert.equal(c.hzAt(0), 0.5);
    assert.equal(c.hzAt(10), 40);
    for (let t = 0; t <= 10; t += 0.25) assert.ok(c.hzAt(t) >= 0.5 && c.hzAt(t) <= 40);
  });

  it("a step (two points at one time) jumps the rate but not the phase", () => {
    const c = createCurve(
      [
        { t: 0, hz: 5 },
        { t: 10, hz: 5 },
        { t: 10, hz: 10 },
        { t: 20, hz: 10 },
      ],
      20,
    );
    assert.equal(c.hzAt(9.999), 5);
    assert.equal(c.hzAt(10), 10);
    near(c.phaseAt(10), 50);
    near(c.phaseAt(10.0001), 50.001, 1e-6);
    near(c.phaseAt(20), 150);
  });
});

describe("unknown duration", () => {
  it("is flat at the trance's start rate", () => {
    const c = buildCurve(DEFAULT_SETTINGS, Number.NaN);
    assert.equal(c.hzAt(0), 6);
    assert.equal(c.hzAt(999), 6);
    near(c.phaseAt(10), 60);
    assert.equal(c.phaseNameAt(5), undefined);
    assert.equal(c.boundaries, undefined);
  });
});

describe("pulse phase", () => {
  const c = buildCurve(DEFAULT_SETTINGS, 1800, [{ title: "deepener", seconds: 240 }]);

  it("is the integral of the rate, analytically", () => {
    assert.equal(c.phaseAt(0), 0);
    for (const t of [1, 60, 239, 240, 241, 900, 1530, 1700, 1800, 2000]) {
      near(c.phaseAt(t), integrate(c.hzAt, t), 1e-3, `t=${t}: ${c.phaseAt(t)} vs ${integrate(c.hzAt, t)}`);
    }
  });

  it("grows monotonically and continuously", () => {
    let prev = c.phaseAt(0);
    for (let t = 0.5; t <= 1800; t += 0.5) {
      const p = c.phaseAt(t);
      assert.ok(p > prev, `t=${t}`);
      assert.ok(p - prev <= 0.5 * 40 + 1e-9);
      prev = p;
    }
  });

  it("depends on the position alone: after seeking it is what playing there would give", () => {
    // play 0 -> 100 in frames, seek to 1000, play on: the phase equals phaseAt(position)
    let pos = 0;
    let phase = 0;
    const step = 1 / 60;
    for (let i = 0; i < 6000; i++) {
      phase += c.hzAt(pos + step / 2) * step;
      pos += step;
    }
    near(phase, c.phaseAt(pos), 1e-3);
    pos = 1000;
    phase = c.phaseAt(pos); // the seek recomputes
    for (let i = 0; i < 600; i++) {
      phase += c.hzAt(pos + step / 2) * step;
      pos += step;
    }
    near(phase, c.phaseAt(1010), 1e-3);
  });
});
