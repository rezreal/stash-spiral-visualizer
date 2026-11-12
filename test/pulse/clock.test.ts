import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createPlayheadClock } from "../../src/pulse/clock.ts";

describe("playhead clock", () => {
  it("returns the reported time while paused", () => {
    const c = createPlayheadClock();
    assert.equal(c.update(10, false, 1, 0), 10);
    assert.equal(c.update(12, false, 1, 100), 12);
  });

  it("extrapolates between coarse updates while playing", () => {
    const c = createPlayheadClock();
    c.update(10, true, 1, 0);
    // the element still says 10 after 100 ms: the clock moves on (pulled back a little)
    const p = c.update(10, true, 1, 100);
    assert.ok(p > 10.08 && p < 10.1, String(p));
    // never backwards while playing
    assert.ok(c.update(10, true, 1, 116) >= p);
  });

  it("follows the playback rate", () => {
    const c = createPlayheadClock({ correction: 0 });
    c.update(0, true, 2, 0);
    assert.equal(c.update(0.2, true, 2, 100), 0.2);
  });

  it("snaps on a seek or a reset", () => {
    const c = createPlayheadClock();
    c.update(10, true, 1, 0);
    assert.equal(c.update(500, true, 1, 16), 500);
    assert.equal(c.update(5, true, 1, 32), 5);
    c.reset();
    assert.equal(c.update(7, true, 1, 48), 7);
    assert.equal(c.update(Number.NaN, true, 1, 64), 0);
  });
});
