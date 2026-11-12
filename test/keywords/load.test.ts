import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { captionUrl, clearCaptionCache, loadCaptions } from "../../src/keywords/load.ts";

describe("caption loading", () => {
  beforeEach(() => clearCaptionCache());

  it("builds the caption URL from the base href or paths.caption", () => {
    const scene = { id: "5", captions: [{ language_code: "en", caption_type: "srt" }] };
    assert.equal(captionUrl(scene, "", "https://host/stash/"), "https://host/stash/scene/5/caption?lang=en&type=srt");
    assert.equal(
      captionUrl({ ...scene, paths: { caption: "https://h/scene/5/caption?apikey=k" } }, "en"),
      "https://h/scene/5/caption?apikey=k&lang=en&type=srt",
    );
    assert.equal(captionUrl({ id: "5", captions: [] }, ""), undefined);
    assert.equal(captionUrl({ captions: scene.captions }, ""), undefined);
  });

  it("fetches, parses and caches; 404 = none; errors are retried", async () => {
    let calls = 0;
    const vtt = "WEBVTT\n\n00:01.000 --> 00:02.000\nSleep\n";
    const ok = (async () => {
      calls++;
      return new Response(vtt, { status: 200 });
    }) as typeof fetch;
    assert.deepEqual(await loadCaptions("u1", ok), [{ start: 1, end: 2, text: "Sleep" }]);
    await loadCaptions("u1", ok);
    assert.equal(calls, 1);
    assert.deepEqual(await loadCaptions("u2", (async () => new Response("", { status: 404 })) as typeof fetch), []);
    await assert.rejects(loadCaptions("u3", (async () => new Response("", { status: 500 })) as typeof fetch));
    assert.deepEqual(await loadCaptions("u3", ok), [{ start: 1, end: 2, text: "Sleep" }]);
  });
});
