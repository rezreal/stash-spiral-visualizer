import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { dodgeOffset } from "../../src/player/dodge.ts";

const box = (left: number, top: number, w: number, h: number) => ({ left, top, right: left + w, bottom: top + h });

describe("dodging overlays", () => {
  it("stays put when nothing overlaps", () => {
    assert.equal(dodgeOffset(box(10, 10, 200, 30), [box(400, 0, 300, 60)]), 0);
    assert.equal(dodgeOffset(box(10, 10, 200, 30), []), 0);
  });

  it("moves below an overlapping toast with a gap", () => {
    assert.equal(dodgeOffset(box(10, 10, 200, 30), [box(100, 0, 300, 60)], 8), 58);
  });

  it("clears a stack of toasts it lands on", () => {
    const toasts = [box(0, 0, 400, 50), box(0, 55, 400, 50)];
    assert.equal(dodgeOffset(box(10, 10, 200, 30), toasts, 8), 103);
  });

  it("ignores empty boxes and stops at the room it has", () => {
    assert.equal(dodgeOffset(box(10, 10, 200, 30), [box(0, 0, 0, 0)]), 0);
    assert.equal(dodgeOffset(box(10, 10, 200, 30), [box(0, 0, 400, 500)], 8, 120), 120);
  });
});

describe("what the control dodges", () => {
  it("includes stash's interactive (Handy) status", async () => {
    const { OBSTACLE_SELECTOR } = await import("../../src/player/dodge.ts");
    assert.ok(OBSTACLE_SELECTOR.includes(".scene-interactive-status"));
  });
});
