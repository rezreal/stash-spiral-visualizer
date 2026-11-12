import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { SPIRAL_DEFAULTS, type SpiralSettings } from "../../../src/render/spiral/settings.ts";
import {
  CALM_SPEED_MIN,
  initialSpiralState,
  MAX_BRIGHTNESS_DEPTH,
  palette,
  PAUSED_DRIFT,
  REDUCED_MOTION_SPEED,
  spiralUniforms,
  ZOOM_BREATH,
  type SpiralState,
} from "../../../src/render/spiral/uniforms.ts";
import type { VisualFrame } from "../../../src/render/types.ts";
import { frame } from "../frame.ts";

const TAU = Math.PI * 2;
const S: SpiralSettings = { ...SPIRAL_DEFAULTS, speedRpm: 12 };

/** runs frames and returns the last step */
function run(frames: VisualFrame[], settings = S, state: SpiralState = initialSpiralState()) {
  let step = spiralUniforms(frames[0], state, settings);
  for (const f of frames.slice(1)) step = spiralUniforms(f, step.state, settings);
  return step;
}

/** angle gained over one dt from a settled state with these frame values */
function rate(over: Partial<VisualFrame>, settings = S): number {
  const settle = Array.from({ length: 600 }, () => frame({ ...over, pulsePhase: 0 }));
  const settled = run(settle, settings);
  const next = spiralUniforms(frame({ ...over, pulsePhase: 0, dt: 0.01 }), settled.state, settings);
  let d = next.uniforms.angle - settled.uniforms.angle;
  if (d < 0) d += TAU;
  return d / 0.01;
}

describe("spiralUniforms rotation", () => {
  it("rotates at the set rotations per minute", () => {
    assert.ok(Math.abs(rate({}) - (12 * TAU) / 60) < 1e-9);
  });

  it("integrates the angle so speed changes never jump it", () => {
    const a = spiralUniforms(frame({ dt: 0.1 }), initialSpiralState(), S);
    const b = spiralUniforms(frame({ dt: 0.1, calm: 1, level: 1 }), a.state, S);
    // first frame of a calm change: speed still near the old one (smoothed)
    const step = b.uniforms.angle - a.uniforms.angle;
    assert.ok(step > 0 && step < 0.2, `step ${step}`);
  });

  it("wraps the angle into [0, 2π)", () => {
    const fast = { ...S, speedRpm: 120 };
    const r = run(Array.from({ length: 400 }, () => frame({ dt: 0.1 })), fast);
    assert.ok(r.uniforms.angle >= 0 && r.uniforms.angle < TAU);
  });

  it("clamps huge and invalid dt", () => {
    const r = spiralUniforms(frame({ dt: 30 }), initialSpiralState(), S);
    assert.ok(r.uniforms.angle <= ((12 * TAU) / 60) * 0.1 * 1.1);
    const n = spiralUniforms(frame({ dt: NaN }), initialSpiralState(), S);
    assert.equal(n.uniforms.angle, 0);
    const neg = spiralUniforms(frame({ dt: -1 }), initialSpiralState(), S);
    assert.equal(neg.uniforms.angle, 0);
  });

  it("calm 1 slows to about 40 %", () => {
    assert.ok(Math.abs(rate({ calm: 1 }) / rate({}) - CALM_SPEED_MIN) < 1e-6);
  });

  it("reduced motion slows to about 30 %", () => {
    assert.ok(Math.abs(rate({ reducedMotion: true }) / rate({}) - REDUCED_MOTION_SPEED) < 1e-6);
  });

  it("audio speeds up a little, bounded", () => {
    const loud = rate({ level: 1, bass: 1 }) / rate({});
    assert.ok(loud > 1.1 && loud <= 1.3 + 1e-9, `loud ${loud}`);
    const over = rate({ level: 5, bass: 5 }) / rate({});
    assert.ok(Math.abs(over - loud) < 1e-9, "inputs above 1 are clamped");
  });

  it("audio changes are smoothed", () => {
    const quiet = run(Array.from({ length: 100 }, () => frame()));
    const jump = spiralUniforms(frame({ level: 1, bass: 1 }), quiet.state, S);
    assert.ok(jump.state.drive < 0.05, `drive ${jump.state.drive}`);
  });

  it("pausing eases down to a slow drift over about a second, not a freeze", () => {
    const playing = run(Array.from({ length: 60 }, () => frame()));
    const p1 = spiralUniforms(frame({ playing: false }), playing.state, S);
    assert.ok(p1.state.play > 0.9, "no abrupt stop");
    const after1s = run(
      Array.from({ length: 60 }, () => frame({ playing: false })),
      S,
      playing.state,
    );
    assert.ok(after1s.state.play < 0.2 && after1s.state.play >= PAUSED_DRIFT, `play ${after1s.state.play}`);
    const drift = rate({ playing: false }) / rate({});
    assert.ok(Math.abs(drift - PAUSED_DRIFT) < 1e-6);
  });

  it("starts paused without easing from full speed", () => {
    const r = spiralUniforms(frame({ playing: false }), initialSpiralState(), S);
    assert.equal(r.state.play, PAUSED_DRIFT);
  });

  it("speed 0 holds still", () => {
    const r = run(Array.from({ length: 50 }, () => frame()), { ...S, speedRpm: 0 });
    assert.equal(r.uniforms.angle, 0);
  });
});

describe("spiralUniforms pulse", () => {
  const at = (phase: number, over: Partial<VisualFrame> = {}) => {
    const settled = run(Array.from({ length: 600 }, () => frame(over)));
    return spiralUniforms(frame({ ...over, pulsePhase: phase }), settled.state, S).uniforms;
  };

  it("breathes the zoom by ±4 % along a sine of the phase", () => {
    assert.ok(Math.abs(at(0.25).zoom - (1 + ZOOM_BREATH)) < 1e-9);
    assert.ok(Math.abs(at(0.75).zoom - (1 - ZOOM_BREATH)) < 1e-9);
    assert.ok(Math.abs(at(0).zoom - 1) < 1e-9);
    assert.ok(Math.abs(at(3.25).zoom - at(0.25).zoom) < 1e-9, "only the fractional phase matters");
  });

  it("breathes the twist gently", () => {
    assert.ok(at(0.25).twist > 6 && at(0.25).twist < 6.2);
    assert.ok(at(0.75).twist < 6 && at(0.75).twist > 5.8);
  });

  it("calm halves the pulse amplitude", () => {
    const full = at(0.25).zoom - 1;
    const calm = at(0.25, { calm: 1 }).zoom - 1;
    assert.ok(Math.abs(calm / full - 0.5) < 1e-6);
  });

  it("reduced motion stops the breathing", () => {
    assert.equal(at(0.25, { reducedMotion: true }).zoom, 1);
    assert.equal(at(0.25, { reducedMotion: true }).twist, 6);
  });

  it("brightness is a sine dip no deeper than brightnessDepth", () => {
    for (let i = 0; i <= 100; i++) {
      const b = at(i / 100, { brightnessDepth: 0.04 }).brightness;
      assert.ok(b <= 1 + 1e-12 && b >= 1 - 0.04 - 1e-12, `b ${b}`);
    }
    assert.ok(Math.abs(at(0.25).brightness - 1) < 1e-9, "peak of the sine: full brightness");
    assert.ok(Math.abs(at(0.75).brightness - 0.96) < 1e-9, "trough: 1 - depth");
  });

  it("brightness changes smoothly between neighbouring phases (no hard flash)", () => {
    let prev = at(0).brightness;
    for (let i = 1; i <= 200; i++) {
      const b = at(i / 200).brightness;
      assert.ok(Math.abs(b - prev) < 0.002, `jump at ${i}`);
      prev = b;
    }
  });

  it("caps the depth at 10 % whatever the frame asks, halves it under reduced motion", () => {
    assert.ok(Math.abs(at(0.75, { brightnessDepth: 0.5 }).brightness - (1 - MAX_BRIGHTNESS_DEPTH)) < 1e-9);
    assert.ok(Math.abs(at(0.75, { brightnessDepth: 0.04, reducedMotion: true }).brightness - 0.98) < 1e-9);
    assert.equal(at(0.75, { brightnessDepth: -1 }).brightness, 1);
    assert.equal(at(0.75, { brightnessDepth: 0 }).brightness, 1);
  });

  it("calm scales the brightness depth down", () => {
    assert.ok(Math.abs(at(0.75, { calm: 1 }).brightness - 0.98) < 1e-9);
  });

  it("survives a non-finite phase", () => {
    const u = spiralUniforms(frame({ pulsePhase: NaN }), initialSpiralState(), S).uniforms;
    assert.equal(u.zoom, 1);
    assert.equal(u.brightness, 1 - 0.04 / 2);
  });
});

describe("spiralUniforms contrast and palette", () => {
  const settled = (over: Partial<VisualFrame>) => run(Array.from({ length: 600 }, () => frame(over))).uniforms;

  it("audio raises contrast a little, calm softens it", () => {
    assert.ok(Math.abs(settled({}).contrast - 1) < 1e-9);
    const loud = settled({ level: 1, bass: 1 }).contrast;
    assert.ok(loud > 1 && loud <= 1.15 + 1e-9);
    const calm = settled({ calm: 1 }).contrast;
    assert.ok(calm < 0.8 && calm >= 0.69);
  });

  it("passes the settings through", () => {
    const s: SpiralSettings = {
      arms: 5,
      twist: 9,
      speedRpm: 12,
      style: "glow",
      colors: [
        [1, 0, 0],
        [0, 0, 1],
        [0, 1, 0],
      ],
    };
    const u = spiralUniforms(frame(), initialSpiralState(), s).uniforms;
    assert.equal(u.arms, 5);
    assert.equal(u.twist, 9);
    assert.equal(u.style, 2);
    assert.equal(u.colorCount, 3);
    assert.deepEqual([...u.colors.slice(0, 9)], [1, 0, 0, 0, 0, 1, 0, 1, 0]);
    assert.deepEqual([...u.colors.slice(9, 12)], [1, 0, 0], "unused slots repeat the first color");
    assert.deepEqual(u.mean.map((v) => Math.round(v * 1000) / 1000), [0.333, 0.333, 0.333]);
    assert.deepEqual(u.glowColor, [0, 1, 0], "the most luminous color glows");
    assert.equal(spiralUniforms(frame(), initialSpiralState(), { ...s, style: "classic" }).uniforms.style, 0);
    assert.equal(spiralUniforms(frame(), initialSpiralState(), { ...s, style: "colour" }).uniforms.style, 1);
  });

  it("caches the packed palette per color array", () => {
    assert.equal(palette(S.colors), palette(S.colors));
  });
});
