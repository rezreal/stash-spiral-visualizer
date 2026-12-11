import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createKeywordLayer } from "../../src/player/keywordLayer.ts";
import { keywordPlacements } from "../../src/render/stereo.ts";

interface FakeEl {
  textContent: string;
  className: string;
  style: Record<string, string>;
  classes: Set<string>;
  classList: { add(c: string): void; remove(c: string): void };
  children: FakeEl[];
  appendChild(c: FakeEl): void;
  remove(): void;
  parent?: FakeEl;
  ownerDocument: { createElement(): FakeEl };
}

function el(): FakeEl {
  const e: FakeEl = {
    textContent: "",
    className: "",
    style: {},
    classes: new Set(),
    classList: { add: (c) => void e.classes.add(c), remove: (c) => void e.classes.delete(c) },
    children: [],
    appendChild(c) {
      c.parent = e;
      e.children.push(c);
    },
    remove() {
      if (e.parent) e.parent.children = e.parent.children.filter((x) => x !== e);
    },
    ownerDocument: { createElement: () => el() },
  };
  return e;
}

describe("keyword layer", () => {
  it("mono: text and scale on the element itself", () => {
    const e = el();
    const kw = createKeywordLayer(e as unknown as HTMLElement);
    kw.layout(undefined, 40);
    kw.show("sleep", 0.5, 0.97);
    assert.equal(e.textContent, "sleep");
    assert.equal(e.style.opacity, "0.500");
    assert.equal(e.style.transform, "scale(0.9700)");
    assert.equal(e.style.fontSize, "40px");
    kw.hide();
    assert.equal(e.textContent, "");
    assert.equal(e.style.opacity, "0");
  });

  it("stereo: one copy per eye, placed and squashed; back to mono cleans up", () => {
    const e = el();
    const kw = createKeywordLayer(e as unknown as HTMLElement);
    kw.layout(keywordPlacements({ mode: "sbs", squeeze: "half", depth: 1 }, 1600, 900), 99);
    kw.show("deeper", 1, 1);
    assert.ok(e.classes.has("is-stereo"));
    assert.equal(e.textContent, "");
    assert.equal(e.children.length, 2);
    assert.deepEqual(e.children.map((c) => c.textContent), ["deeper", "deeper"]);
    assert.match(e.children[0].style.transform, /scale\(0\.5000, 1\.0000\)/);
    assert.ok(parseFloat(e.children[0].style.left) > 400 && parseFloat(e.children[1].style.left) < 1200);
    kw.layout(undefined, 50);
    assert.equal(e.children.length, 0);
    assert.ok(!e.classes.has("is-stereo"));
    assert.equal(e.textContent, "deeper");
  });
});
