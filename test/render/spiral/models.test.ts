import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_MODEL, findModel, getModel, MODELS, nextModel, parseModel } from "../../../src/render/spiral/models.ts";
import { fragmentShader, SHADER_MODELS } from "../../../src/render/spiral/shader.ts";
import { PALETTES } from "../../../src/render/spiral/settings.ts";

describe("spiral models", () => {
  it("has unique ids, the classic spiral first", () => {
    const ids = MODELS.map((m) => m.id);
    assert.equal(new Set(ids).size, ids.length);
    assert.equal(ids[0], "classic");
    assert.equal(DEFAULT_MODEL, "classic");
    assert.ok(ids.length >= 8);
  });

  it("every model has shader code and a known palette", () => {
    assert.deepEqual([...SHADER_MODELS].sort(), MODELS.map((m) => m.id).sort());
    for (const m of MODELS) {
      assert.ok(m.defaults.palette in PALETTES, m.id);
      const v1 = fragmentShader(m.id, 1);
      const v2 = fragmentShader(m.id, 2);
      assert.match(v1, /vec3 shade\(vec3 ro, vec3 rd, float rView\)/);
      assert.ok(v2.startsWith("#version 300 es\n"), "the version line must come first");
      assert.ok(!/gl_FragColor/.test(v2.replace("#define FRAG_OUT gl_FragColor", "")), "GLSL 3 has no gl_FragColor");
    }
  });

  it("finds models by id, label or alias", () => {
    assert.equal(findModel("tunnel"), "tunnel");
    assert.equal(findModel("Wormhole"), "tunnel");
    assert.equal(findModel(" Op-Art tunnel "), "checker");
    assert.equal(findModel("fibonacci"), "sunflower");
    assert.equal(findModel("KALEIDOSCOPE"), "kaleido");
    assert.equal(findModel("nope"), undefined);
    assert.equal(findModel(""), undefined);
    assert.equal(findModel(7), undefined);
    assert.equal(parseModel("nope"), "classic");
    assert.equal(getModel("droste").geometry, "surface");
    assert.equal(getModel("checker").geometry, "tunnel");
  });

  it("cycles through all models and wraps", () => {
    let id = MODELS[0].id;
    const seen = new Set([id]);
    for (let i = 0; i < MODELS.length - 1; i++) seen.add((id = nextModel(id)));
    assert.equal(seen.size, MODELS.length);
    assert.equal(nextModel(id), MODELS[0].id);
  });
});
