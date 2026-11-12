import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { fileDuration, isAudioOnly, pickCaption, sceneId, shouldShow, type StashScene } from "../src/scene.ts";

const audio: StashScene = { id: "7", files: [{ width: 0, height: 0, video_codec: "", duration: 1800 }] };
const video: StashScene = { id: "8", files: [{ width: 1920, height: 1080, video_codec: "h264", duration: 600 }] };

describe("isAudioOnly", () => {
  it("is true for a file without a video stream (what stash stores for mp3/m4a)", () => {
    assert.equal(isAudioOnly(audio), true);
    assert.equal(isAudioOnly({ files: [{ width: 0, height: 0, video_codec: "h264" }] }), true);
    assert.equal(isAudioOnly({ files: [{ video_codec: "aac" }] }), true, "missing size");
    assert.equal(isAudioOnly({ files: [{ width: 640, height: 360, video_codec: "  " }] }), true, "empty codec");
    assert.equal(isAudioOnly({ files: [{ width: null, height: 360, video_codec: "h264" }] }), true);
  });

  it("is false for videos and for scenes without files", () => {
    assert.equal(isAudioOnly(video), false);
    assert.equal(isAudioOnly({ files: [{ width: 640, height: 360 }] }), false, "codec not queried");
    assert.equal(isAudioOnly({ files: [] }), false);
    assert.equal(isAudioOnly({}), false);
    assert.equal(isAudioOnly(undefined), false);
  });

  it("looks at the first file only", () => {
    assert.equal(isAudioOnly({ files: [video.files![0], audio.files![0]] }), false);
  });
});

describe("shouldShow", () => {
  it("follows showFor", () => {
    assert.equal(shouldShow("audio", audio), true);
    assert.equal(shouldShow("audio", video), false);
    assert.equal(shouldShow("always", video), true);
    assert.equal(shouldShow("never", audio), false);
    assert.equal(shouldShow("always", { files: [] }), false, "nothing to play");
  });
});

describe("scene helpers", () => {
  it("reads the file duration and the id", () => {
    assert.equal(fileDuration(audio), 1800);
    assert.ok(Number.isNaN(fileDuration({ files: [{ duration: 0 }] })));
    assert.ok(Number.isNaN(fileDuration(undefined)));
    assert.equal(sceneId({ id: 12 }), "12");
    assert.equal(sceneId({ id: null }), undefined);
  });

  it("picks a caption by language, else the first", () => {
    const captions = [
      { language_code: "de", caption_type: "srt" },
      { language_code: "en-US", caption_type: "vtt" },
      { language_code: "fr", caption_type: "vtt" },
    ];
    assert.deepEqual(pickCaption(captions, ""), captions[0]);
    assert.deepEqual(pickCaption(captions, "FR"), captions[2]);
    assert.deepEqual(pickCaption(captions, "en"), captions[1], "primary subtag");
    assert.deepEqual(pickCaption([{ language_code: "en", caption_type: "srt" }], "en-GB"), { language_code: "en", caption_type: "srt" });
    assert.deepEqual(pickCaption(captions, "jp"), captions[0]);
    assert.equal(pickCaption([], "en"), undefined);
    assert.equal(pickCaption(null, ""), undefined);
  });
});
