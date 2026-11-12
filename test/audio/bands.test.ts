import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createBandSmoother, rawBands } from "../../src/audio/bands.ts";

const SR = 48000;
const FFT = 2048; // 1024 bins of 23.4 Hz

/** fake analyser data: `value` in the bins between lo and hi Hz */
function spectrum(parts: [number, number, number][]): Uint8Array {
  const data = new Uint8Array(FFT / 2);
  const binHz = SR / FFT;
  for (const [lo, hi, v] of parts) for (let i = Math.floor(lo / binHz); i < Math.ceil(hi / binHz); i++) data[i] = v;
  return data;
}

describe("rawBands", () => {
  it("averages each band", () => {
    const b = rawBands(spectrum([[20, 250, 255]]), SR, FFT);
    assert.ok(b.bass > 0.9, String(b.bass));
    assert.ok(b.mid < 0.05);
    assert.equal(b.treble, 0);
    assert.ok(b.level > 0 && b.level < 0.1);
    const t = rawBands(spectrum([[2000, 12000, 128]]), SR, FFT);
    assert.ok(Math.abs(t.treble - 128 / 255) < 0.01);
    assert.equal(t.bass, 0);
  });

  it("is zero for silence or bad input", () => {
    assert.deepEqual(rawBands(new Uint8Array(1024), SR, FFT), { level: 0, bass: 0, mid: 0, treble: 0 });
    assert.deepEqual(rawBands(new Uint8Array(0), SR, FFT), { level: 0, bass: 0, mid: 0, treble: 0 });
    assert.deepEqual(rawBands(new Uint8Array(4), 0, FFT), { level: 0, bass: 0, mid: 0, treble: 0 });
  });
});

describe("band smoother", () => {
  const frame = 1 / 60;
  const run = (s: ReturnType<typeof createBandSmoother>, raw: { level: number; bass: number; mid: number; treble: number }, frames: number) => {
    let out = s.update(raw, frame);
    for (let i = 1; i < frames; i++) out = s.update(raw, frame);
    return out;
  };

  it("normalises a quiet but steady signal up to ~1 (auto-gain)", () => {
    const s = createBandSmoother();
    const out = run(s, { level: 0.3, bass: 0.3, mid: 0.2, treble: 0.15 }, 120);
    for (const v of Object.values(out)) assert.ok(v > 0.95 && v <= 1, String(v));
  });

  it("keeps silence and hiss low (peak floor)", () => {
    const s = createBandSmoother();
    const out = run(s, { level: 0.01, bass: 0.01, mid: 0.01, treble: 0.01 }, 120);
    for (const v of Object.values(out)) assert.ok(v < 0.1, String(v));
  });

  it("attacks fast and releases slowly, within 0..1", () => {
    const s = createBandSmoother();
    run(s, { level: 0.5, bass: 0.5, mid: 0.5, treble: 0.5 }, 120);
    const quiet = s.update({ level: 0, bass: 0, mid: 0, treble: 0 }, frame);
    assert.ok(quiet.bass > 0.9, "release is slow");
    const s2 = createBandSmoother();
    run(s2, { level: 0.5, bass: 0.5, mid: 0.5, treble: 0.5 }, 120);
    let v = s2.update({ level: 0, bass: 0, mid: 0, treble: 0 }, 1);
    assert.ok(v.bass < 0.05, "gone after a second");
    v = run(s2, { level: 0.5, bass: 0.5, mid: 0.5, treble: 0.5 }, 6);
    assert.ok(v.bass > 0.8, "back within 100 ms");
    for (const x of Object.values(s2.update({ level: 9, bass: Number.NaN, mid: -1, treble: 0.5 }, frame))) assert.ok(x >= 0 && x <= 1);
  });

  it("a loud part raises the peak; it decays back over seconds", () => {
    const s = createBandSmoother({ peakDecaySec: 8 });
    run(s, { level: 0.8, bass: 0.8, mid: 0.8, treble: 0.8 }, 60);
    const after = run(s, { level: 0.4, bass: 0.4, mid: 0.4, treble: 0.4 }, 90);
    assert.ok(after.bass > 0.45 && after.bass < 0.7, String(after.bass));
    const later = run(s, { level: 0.4, bass: 0.4, mid: 0.4, treble: 0.4 }, 60 * 10);
    assert.ok(later.bass > 0.95, String(later.bass));
  });
});
