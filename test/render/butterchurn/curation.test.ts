import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import {
  compareNames,
  curatePresets,
  EXCLUDE_KEYWORDS,
  HAND_PICKED,
  isExcluded,
} from "../../../src/render/butterchurn/curation.ts";

describe("preset curation rule", () => {
  it("takes themed pack presets and hand-picked ones, drops excluded names", () => {
    const available = [
      "Geiss - Myriad Spirals",
      "A - Calm Tunnel",
      "B - Spiral Strobe",
      "C - Flowers",
      "D - Vortex (not in a pack)",
      "E - Kaleidoscope flicker",
    ];
    const packs = ["A - Calm Tunnel", "B - Spiral Strobe", "C - Flowers", "E - Kaleidoscope flicker", "Z - Swirl missing"];
    assert.deepEqual(curatePresets(available, packs), ["A - Calm Tunnel", "Geiss - Myriad Spirals"]);
  });

  it("excludes flicker-prone names case-insensitively", () => {
    for (const word of ["Strobe", "FLASH", "flicker", "Seizure-Inducing", "epileptic", "neon pulse", "Pulsagon"]) {
      assert.ok(isExcluded(`x - ${word} mix`), word);
    }
    assert.ok(!isExcluded("Geiss - Vortex 1"));
  });

  it("no hand-picked name is excluded by its own rule", () => {
    for (const name of HAND_PICKED) assert.ok(!isExcluded(name), name);
  });

  it("sorts case-insensitively and independent of locale", () => {
    assert.deepEqual(["b", "A", "a", "C"].sort(compareNames), ["A", "a", "b", "C"]);
  });
});

describe("curated list from the pinned butterchurn-presets", () => {
  const require = createRequire(import.meta.url);
  const pkgDir = join(require.resolve("butterchurn-presets/package.json"), "..");
  const available = readdirSync(join(pkgDir, "presets", "converted"))
    .filter((f) => f.endsWith(".json"))
    .map((f) => f.slice(0, -5));
  const meta = require("butterchurn-presets/lib/butterchurnPresetPackMeta.min.js");
  const packs: string[] = [
    meta.getMainPresetMeta(),
    meta.getExtraPresetKeys(),
    meta.getExtra2PresetKeys(),
    meta.getMD1PresetKeys(),
  ].flatMap((p: { presets: string[] }) => p.presets);
  const list = curatePresets(available, packs);

  it("every hand-picked preset exists (a package bump that renames one fails here)", () => {
    const all = new Set(available);
    for (const name of HAND_PICKED) assert.ok(all.has(name), name);
  });

  it("keeps the chunk reasonable: 30-80 presets", () => {
    assert.ok(list.length >= 30 && list.length <= 80, `${list.length} presets`);
  });

  it("contains no excluded keyword", () => {
    for (const name of list) {
      for (const word of EXCLUDE_KEYWORDS) assert.ok(!name.toLowerCase().includes(word), name);
    }
  });
});
