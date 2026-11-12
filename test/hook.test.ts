import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  CALM_EVENT,
  createCalmCombiner,
  createStatusBroadcaster,
  installHook,
  STATUS_EVENT,
  type SpiralStatus,
  type StashSpiralVizApi,
} from "../src/hook.ts";
import { FakeClock } from "./fakes/clock.ts";

describe("calm combiner", () => {
  it("takes the largest calm of all sources, 0 when none", () => {
    const c = createCalmCombiner();
    const seen: number[] = [];
    c.onChange((v) => seen.push(v));
    assert.equal(c.calm(), 0);
    assert.equal(c.set("skilltree", 0.4), true);
    assert.equal(c.set("other", 0.7), true);
    assert.equal(c.calm(), 0.7);
    c.set("other", null);
    assert.equal(c.calm(), 0.4);
    c.set("skilltree", 5);
    assert.equal(c.calm(), 1, "clamped");
    c.set("skilltree", -1);
    assert.equal(c.calm(), 0);
    assert.deepEqual(seen, [0.4, 0.7, 0.4, 1, 0]);
  });

  it("ignores invalid input", () => {
    const c = createCalmCombiner();
    assert.equal(c.set("", 0.5), false);
    assert.equal(c.set(3, 0.5), false);
    assert.equal(c.set("x", "0.5"), false);
    assert.equal(c.set("x", Number.NaN), false);
    assert.equal(c.set("x", undefined), false);
    assert.equal(c.calm(), 0);
  });
});

class FakeWindow extends EventTarget {
  stashSpiralViz?: StashSpiralVizApi;
}

function statusEvents(win: EventTarget): SpiralStatus[] {
  const out: SpiralStatus[] = [];
  win.addEventListener(STATUS_EVENT, (e) => out.push((e as CustomEvent<SpiralStatus>).detail));
  return out;
}

describe("status broadcaster", () => {
  const on = (pulseHz: number, renderer = "spiral"): SpiralStatus => ({ active: true, sceneId: "1", pulseHz, renderer });

  it("dispatches changes; pulse-only changes at most once a second (latest delivered)", () => {
    const win = new FakeWindow();
    const clock = new FakeClock();
    const b = createStatusBroadcaster(win, { timers: clock, now: clock.now });
    const seen = statusEvents(win);
    b.push(on(6.04));
    assert.deepEqual(seen, [on(6)]);
    b.push(on(6.01));
    assert.equal(seen.length, 1, "same rounded rate");
    clock.advance(100);
    b.push(on(5.9));
    b.push(on(5.8));
    assert.equal(seen.length, 1, "throttled");
    clock.advance(900);
    assert.deepEqual(seen.at(-1), on(5.8));
    b.push(on(5.8, "butterchurn"));
    assert.equal(seen.length, 3, "a renderer change goes out at once");
    b.push({ active: false, sceneId: null, pulseHz: null, renderer: null });
    assert.equal(seen.at(-1)!.active, false);
    assert.deepEqual(b.current(), { active: false, sceneId: null, pulseHz: null, renderer: null });
  });
});

describe("installHook", () => {
  it("listens for calm events and exposes window.stashSpiralViz", () => {
    const win = new FakeWindow();
    const calm = createCalmCombiner();
    const clock = new FakeClock();
    const status = createStatusBroadcaster(win, { timers: clock, now: clock.now });
    const uninstall = installHook(win, { calm, status });
    win.dispatchEvent(new CustomEvent(CALM_EVENT, { detail: { source: "skilltree", calm: 0.8 } }));
    assert.equal(calm.calm(), 0.8);
    win.dispatchEvent(new CustomEvent(CALM_EVENT, { detail: { source: "skilltree", calm: null } }));
    assert.equal(calm.calm(), 0);
    win.dispatchEvent(new CustomEvent(CALM_EVENT, { detail: "junk" }));
    assert.equal(win.stashSpiralViz?.version, 1);
    status.push({ active: true, sceneId: "3", pulseHz: 5.55, renderer: "spiral" });
    assert.deepEqual(win.stashSpiralViz?.status(), { active: true, sceneId: "3", pulseHz: 5.6, renderer: "spiral" });
    uninstall();
    assert.equal(win.stashSpiralViz, undefined);
    win.dispatchEvent(new CustomEvent(CALM_EVENT, { detail: { source: "a", calm: 1 } }));
    assert.equal(calm.calm(), 0);
  });
});
