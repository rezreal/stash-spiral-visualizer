import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { appendSlot, type ReactLike } from "../../src/player/appendSlot.ts";

describe("appendSlot", () => {
  const Fragment = Symbol("Fragment");
  const R: ReactLike = {
    Fragment,
    createElement: (type, props, ...children) => ({ type, key: (props as { key?: unknown } | null)?.key ?? null, props: { ...(props as object), children } }),
  };
  const div = { type: "div", key: null, props: {} };
  const slot = { type: "SpiralSlot", key: "spiralviz", props: {} };

  it("puts the slot after stash's element in an unkeyed fragment", () => {
    const out = appendSlot(div, slot, R) as { type: unknown; props: { children: unknown[] } };
    assert.equal(out.type, Fragment);
    assert.deepEqual(out.props.children, [div, slot]);
  });

  it("flattens other plugins' fragments so stash's element stays first", () => {
    const skilltree = { type: "SkilltreeSlot", key: "skilltree:1", props: {} };
    const toysync = { type: "LovenseSlot", key: "toysync", props: {} };
    const theirs = R.createElement(Fragment, null, div, skilltree, toysync);
    const out = appendSlot(theirs, slot, R) as { props: { children: unknown[] } };
    assert.deepEqual(out.props.children, [div, skilltree, toysync, slot]);
    const single = { type: Fragment, key: null, props: { children: div } };
    assert.deepEqual((appendSlot(single, slot, R) as { props: { children: unknown[] } }).props.children, [div, slot]);
    const empty = { type: Fragment, key: null, props: {} };
    assert.deepEqual((appendSlot(empty, slot, R) as { props: { children: unknown[] } }).props.children, [slot]);
  });

  it("leaves keyed fragments and null results alone", () => {
    const keyed = { type: Fragment, key: "k", props: { children: [div] } };
    assert.deepEqual((appendSlot(keyed, slot, R) as { props: { children: unknown[] } }).props.children, [keyed, slot]);
    assert.deepEqual((appendSlot(null, slot, R) as { props: { children: unknown[] } }).props.children, [null, slot]);
  });
});
