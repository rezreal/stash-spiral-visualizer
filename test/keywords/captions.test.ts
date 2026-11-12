import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { cleanCueText, parseCaptions, parseCueTime } from "../../src/keywords/captions.ts";

describe("captions", () => {
  it("parses cue times", () => {
    assert.equal(parseCueTime("00:01:02,500"), 62.5);
    assert.equal(parseCueTime("01:02.250"), 62.25);
    assert.equal(parseCueTime("1:00:00.000"), 3600);
    assert.equal(parseCueTime("00:00:05"), 5);
    assert.ok(Number.isNaN(parseCueTime("soon")));
  });

  it("parses SubRip", () => {
    const srt = "﻿1\r\n00:00:01,000 --> 00:00:04,000\r\nRelax now\r\nand <i>breathe</i>\r\n\r\n2\r\n00:00:05,500 --> 00:00:07,000\r\n{\\an8}Deeper &amp; deeper\r\n\r\n";
    assert.deepEqual(parseCaptions(srt), [
      { start: 1, end: 4, text: "Relax now and breathe" },
      { start: 5.5, end: 7, text: "Deeper & deeper" },
    ]);
  });

  it("parses WebVTT (what stash's caption route serves)", () => {
    const vtt = [
      "WEBVTT",
      "",
      "NOTE a comment",
      "",
      "STYLE",
      "::cue { color: white }",
      "",
      "intro",
      "00:10.000 --> 00:12.500 align:center line:90%",
      "<v Narrator>Sleep <00:11.000><c.yellow>now</c>",
      "",
      "00:00:20.000 --> 00:00:21.000",
      "",
      "00:00:02.000 --> 00:00:03.000",
      "Earlier&nbsp;cue",
    ].join("\n");
    assert.deepEqual(parseCaptions(vtt), [
      { start: 2, end: 3, text: "Earlier cue" },
      { start: 10, end: 12.5, text: "Sleep now" },
    ]);
  });

  it("cleans markup and entities", () => {
    assert.equal(cleanCueText(["<b>a</b>  &lt;b&gt;", "&#65;&#x42;"]), "a <b> AB");
  });
});
