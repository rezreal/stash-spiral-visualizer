import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createVisualMemory, MAX_SCENES, STORAGE_KEY, type StorageLike } from "../../src/player/visualMemory.ts";

function store(): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
}

describe("visual memory", () => {
  it("remembers per scene, the latest pick for other scenes", () => {
    const s = store();
    const m = createVisualMemory(s);
    assert.equal(m.recall("1"), undefined, "nothing yet: the setting");
    m.remember("1", "spiral/tunnel");
    m.remember("2", "butterchurn");
    assert.equal(m.recall("1"), "spiral/tunnel");
    assert.equal(m.recall("2"), "butterchurn");
    assert.equal(m.recall("3"), "butterchurn", "the latest pick");
    assert.equal(createVisualMemory(s).recall("1"), "spiral/tunnel", "survives a reload");
  });

  it("forgets the oldest scenes beyond the limit", () => {
    const s = store();
    const m = createVisualMemory(s);
    for (let i = 0; i <= MAX_SCENES; i++) m.remember(String(i), i === 0 ? "spiral/log" : "spiral/classic");
    m.remember("x", "spiral/rings");
    assert.equal(m.recall("0"), "spiral/rings", "scene 0 forgotten: falls back to the latest");
    assert.equal(Object.keys(JSON.parse(s.data.get(STORAGE_KEY)!).scenes).length, MAX_SCENES);
  });

  it("copes with no storage, garbage and a full one", () => {
    assert.equal(createVisualMemory(undefined).recall("1"), undefined);
    createVisualMemory(undefined).remember("1", "spiral/log");
    const s = store();
    s.data.set(STORAGE_KEY, "{not json");
    assert.equal(createVisualMemory(s).recall("1"), undefined);
    const full: StorageLike = { getItem: () => null, setItem: () => { throw new Error("QuotaExceededError"); } };
    assert.doesNotThrow(() => createVisualMemory(full).remember("1", "spiral/log"));
  });
});
