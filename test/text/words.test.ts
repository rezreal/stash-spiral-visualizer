import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { containsPhrase, findPhrases, parseList } from "../../src/text/words.ts";

describe("words", () => {
  it("parses comma lists", () => {
    assert.deepEqual(parseList(" a, b ,, c;d\ne, A "), ["a", "b", "c", "d", "e"]);
    assert.deepEqual(parseList("deep   sleep"), ["deep sleep"]);
    assert.deepEqual(parseList(undefined), []);
  });

  it("matches whole words case-insensitively, phrases across any whitespace", () => {
    assert.equal(containsPhrase("Time to WAKE  up now", ["wake up"]), true);
    assert.equal(containsPhrase("wake-up", ["wake-up"]), true);
    assert.equal(containsPhrase("wakeful", ["wake"]), false);
    assert.equal(containsPhrase("entrance", ["trance"]), false);
    assert.equal(containsPhrase("Trance.", ["trance"]), true);
    assert.equal(containsPhrase("schläfrig", ["schlä"]), false, "unicode letters are word characters");
    assert.equal(containsPhrase("a (b+c) d", ["(b+c)"]), true, "regex characters are escaped");
    assert.equal(containsPhrase(null, ["x"]), false);
  });

  it("finds matches in order and drops ones inside a longer match", () => {
    const m = findPhrases("Sleep, deep sleep, deeper", ["sleep", "deep sleep", "deep"]);
    assert.deepEqual(
      m.map((x) => [x.phrase, x.start, x.end]),
      [
        ["sleep", 0, 5],
        ["deep sleep", 7, 17],
      ],
    );
  });
});
