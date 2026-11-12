import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { FACTORIES } from "../../src/render/factories.ts";

describe("renderer registry", () => {
  it("offers the spiral first (the default), MilkDrop, and the rings as the fallback", () => {
    assert.deepEqual(
      FACTORIES.map((f) => [f.id, f.label]),
      [
        ["spiral", "Spiral"],
        ["butterchurn", "MilkDrop"],
        ["rings", "Rings"],
      ],
    );
  });

  it("creates renderers from an arbitrary settings map without touching the DOM", () => {
    for (const f of FACTORIES) {
      const r = f.create({ spiralArms: "x", butterchurnCycleSec: "y", unrelated: 1 });
      for (const m of ["mount", "resize", "render", "dispose"] as const) assert.equal(typeof r[m], "function");
    }
  });
});
