import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { CHUNK_GLOBAL } from "../../../src/render/butterchurn/api.ts";
import { butterchurnChunkUrl, chunkVersion } from "../../../src/render/butterchurn/assets.ts";
import { createChunkLoader, type ScriptHost } from "../../../src/render/butterchurn/loader.ts";

describe("chunk asset URL", () => {
  it("lives under the plugin's assets, below stash's base URL", () => {
    assert.equal(
      butterchurnChunkUrl("https://host/", "abc"),
      "https://host/plugin/spiralviz/assets/spiralviz-butterchurn.js?v=abc",
    );
    assert.equal(
      butterchurnChunkUrl("https://host/stash", "abc"),
      "https://host/stash/plugin/spiralviz/assets/spiralviz-butterchurn.js?v=abc",
    );
  });

  it("falls back to / and a dev version outside a browser bundle", () => {
    assert.equal(chunkVersion(), "dev");
    assert.equal(butterchurnChunkUrl(), "/plugin/spiralviz/assets/spiralviz-butterchurn.js?v=dev");
  });
});

/** a document stand-in whose script tags we fire by hand */
function fakeHost() {
  const scripts: { src: string; fire(type: "load" | "error"): void }[] = [];
  const host: ScriptHost = {
    createElement: () => {
      const handlers: Record<string, () => void> = {};
      const el = {
        src: "",
        async: false,
        addEventListener: (type: "load" | "error", fn: () => void) => void (handlers[type] = fn),
      };
      scripts.push({
        get src() {
          return el.src;
        },
        fire: (type) => handlers[type]?.(),
      });
      return el;
    },
    head: { appendChild: () => undefined },
  };
  return { host, scripts };
}

describe("chunk loader", () => {
  it("injects one script for concurrent loads and caches the promise", async () => {
    const { host, scripts } = fakeHost();
    const scope: Record<string, unknown> = {};
    const load = createChunkLoader({ url: "u.js", host, scope });
    const a = load();
    const b = load();
    assert.equal(a, b);
    assert.equal(scripts.length, 1);
    assert.equal(scripts[0].src, "u.js");
    const chunk = { createVisualizer() {}, presets: {} };
    scope[CHUNK_GLOBAL] = chunk;
    scripts[0].fire("load");
    assert.equal(await a, chunk);
    assert.equal(await load(), chunk);
    assert.equal(scripts.length, 1);
  });

  it("uses an already present global without a script", async () => {
    const { host, scripts } = fakeHost();
    const chunk = { presets: {} };
    const load = createChunkLoader({ url: "u.js", host, scope: { [CHUNK_GLOBAL]: chunk } });
    assert.equal(await load(), chunk);
    assert.equal(scripts.length, 0);
  });

  it("rejects when the script fails and retries on the next call", async () => {
    const { host, scripts } = fakeHost();
    const scope: Record<string, unknown> = {};
    const load = createChunkLoader({ url: "u.js", host, scope });
    const first = load();
    scripts[0].fire("error");
    await assert.rejects(first, /could not load u\.js/);
    const second = load();
    assert.notEqual(second, first);
    assert.equal(scripts.length, 2);
    scope[CHUNK_GLOBAL] = { presets: {} };
    scripts[1].fire("load");
    await second;
  });

  it("rejects when the script loads but defines nothing", async () => {
    const { host, scripts } = fakeHost();
    const load = createChunkLoader({ url: "u.js", host, scope: {} });
    const p = load();
    scripts[0].fire("load");
    await assert.rejects(p, /did not define __spiralvizButterchurn/);
  });
});
