import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createKeywordCrossing, createKeywordQueue, keywordEvents } from "../../src/keywords/schedule.ts";

const near = (a: number, b: number, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} ≈ ${b}`);

describe("keywordEvents", () => {
  it("estimates the moment from the END of the match, plus the delay", () => {
    // "Now sleep deeply" is 16 characters over 10 s -> "sleep" ends at char 9
    const ev = keywordEvents([{ start: 100, end: 110, text: "Now sleep deeply" }], ["sleep"], 300);
    assert.equal(ev.length, 1);
    assert.equal(ev[0].text, "sleep");
    near(ev[0].at, 100 + (9 / 16) * 10 + 0.3);
  });

  it("finds phrases, every occurrence, keeps the configured spelling, sorts by moment", () => {
    const cues = [
      { start: 20, end: 22, text: "SLEEP" },
      { start: 0, end: 4, text: "Deep sleep. Sleep." },
    ];
    const ev = keywordEvents(cues, ["sleep", "deep sleep"], 0);
    assert.deepEqual(
      ev.map((e) => e.text),
      ["deep sleep", "sleep", "sleep"],
    );
    near(ev[0].at, (10 / 18) * 4);
    near(ev[1].at, (17 / 18) * 4);
    near(ev[2].at, 22);
  });

  it("is empty without keywords; whole words only", () => {
    assert.deepEqual(keywordEvents([{ start: 0, end: 1, text: "sleep" }], [], 0), []);
    assert.deepEqual(keywordEvents([{ start: 0, end: 1, text: "sleepy" }], ["sleep"], 0), []);
  });
});

describe("crossing", () => {
  const events = [
    { at: 10, text: "a" },
    { at: 20, text: "b" },
    { at: 30, text: "c" },
  ];

  it("shows a word when playback crosses its moment, never earlier", () => {
    const c = createKeywordCrossing(events);
    assert.deepEqual(c.update(9.5, true), []);
    assert.deepEqual(c.update(9.99, true), []);
    const got = c.update(10.01, true);
    assert.deepEqual(got.map((x) => x.text), ["a"]);
    near(got[0].lateSec, 0.01, 1e-9);
    assert.deepEqual(c.update(10.5, true), [], "only once");
  });

  it("shows nothing for words skipped by a seek forward", () => {
    const c = createKeywordCrossing(events);
    c.update(5, true);
    assert.deepEqual(c.update(25, true), [], "a and b were skipped");
    assert.deepEqual(c.update(29.9, true), []);
    assert.deepEqual(c.update(30.2, true).map((x) => x.text), ["c"]);
  });

  it("seeking backwards shows nothing, then words show again when played through", () => {
    const c = createKeywordCrossing(events);
    c.update(9.9, true);
    assert.equal(c.update(10.1, true).length, 1);
    assert.deepEqual(c.update(2, true), [], "the jump back");
    c.update(9.9, true);
    assert.deepEqual(c.update(10.2, true).map((x) => x.text), ["a"], "played through again");
  });

  it("does not show while paused, and a paused seek across a word skips it", () => {
    const c = createKeywordCrossing(events);
    c.update(9.9, true);
    assert.deepEqual(c.update(10.2, false), [], "paused");
    assert.deepEqual(c.update(10.4, true), [], "the moment passed while not playing");
    c.update(19.5, false);
    c.update(20.5, false); // scrubbing while paused
    assert.deepEqual(c.update(20.6, true), []);
  });

  it("seek() forgets the position; small jumps up to maxStepSec still count", () => {
    const c = createKeywordCrossing(events, { maxStepSec: 1 });
    c.update(9.5, true);
    c.seek();
    assert.deepEqual(c.update(10.2, true), [], "first update after a seek only sets the position");
    const d = createKeywordCrossing(events, { maxStepSec: 1 });
    d.update(9.2, true);
    assert.equal(d.update(10.1, true).length, 1);
    assert.deepEqual(createKeywordCrossing(events).update(Number.NaN, true), []);
  });
});

describe("queue", () => {
  it("fades in 250 ms, holds, fades out 600 ms", () => {
    const q = createKeywordQueue({ holdMs: 900 });
    q.push("sleep", 1000);
    assert.deepEqual(q.tick(1000), { text: "sleep", opacity: 0, enter: 0 });
    near(q.tick(1125)!.opacity, 0.5);
    assert.equal(q.tick(1250)!.opacity, 1);
    assert.equal(q.tick(2149)!.opacity, 1);
    near(q.tick(1000 + 250 + 900 + 300)!.opacity, 0.5);
    assert.equal(q.tick(1000 + 1750), null);
  });

  it("shows one at a time, in order", () => {
    const q = createKeywordQueue({ holdMs: 900 });
    q.push("a", 0);
    q.push("b", 100);
    assert.equal(q.tick(0)!.text, "a");
    assert.equal(q.tick(1000)!.text, "a");
    assert.equal(q.pending, 1);
    assert.equal(q.tick(1750)!.text, "b");
  });

  it("drops words that would show more than 2 s after they were due", () => {
    const q = createKeywordQueue({ holdMs: 900 });
    q.push("a", 0);
    q.push("b", 0); // due at 0, could start at 1750: still fresh
    q.push("c", 0); // could start at 3500: stale
    q.push("d", 3000);
    assert.equal(q.tick(0)!.text, "a");
    assert.equal(q.tick(1750)!.text, "b");
    assert.equal(q.tick(3500)!.text, "d");
    assert.equal(q.pending, 0);
  });

  it("clears", () => {
    const q = createKeywordQueue();
    q.push("a", 0);
    q.clear();
    assert.equal(q.tick(0), null);
  });
});
