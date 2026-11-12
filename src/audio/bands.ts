// Loudness and band energies from an AnalyserNode's byte frequency data.
//
// rawBands averages the analyser's bins (already on a dB scale mapped to
// 0..255 by the analyser's minDecibels/maxDecibels) over each band:
// bass 20-250 Hz, mid 250-2000 Hz, treble 2000-12000 Hz, level 20-12000 Hz.
// createBandSmoother then normalises each band by a slowly decaying peak
// (auto-gain: quiet recordings and a low player volume still use the whole
// 0..1 range; silence stays near 0 thanks to a floor on the peak) and
// smooths it with a fast attack and a slower release. Pure.

export interface Bands {
  level: number;
  bass: number;
  mid: number;
  treble: number;
}

export const ZERO_BANDS: Bands = { level: 0, bass: 0, mid: 0, treble: 0 };

export const BAND_RANGES: Record<keyof Bands, readonly [number, number]> = {
  level: [20, 12000],
  bass: [20, 250],
  mid: [250, 2000],
  treble: [2000, 12000],
};

function bandMean(data: ArrayLike<number>, binHz: number, lo: number, hi: number): number {
  const from = Math.max(0, Math.floor(lo / binHz));
  const to = Math.min(data.length - 1, Math.ceil(hi / binHz) - 1);
  if (to < from) return 0;
  let sum = 0;
  for (let i = from; i <= to; i++) sum += data[i];
  return sum / (to - from + 1) / 255;
}

/**
 * Mean bin value (0..1) per band. `data` has fftSize/2 bins, bin i covering
 * i·sampleRate/fftSize Hz.
 */
export function rawBands(data: ArrayLike<number>, sampleRate: number, fftSize: number): Bands {
  if (!(sampleRate > 0) || !(fftSize > 0) || data.length === 0) return { ...ZERO_BANDS };
  const binHz = sampleRate / fftSize;
  const out = { ...ZERO_BANDS };
  for (const k of Object.keys(BAND_RANGES) as (keyof Bands)[]) {
    const [lo, hi] = BAND_RANGES[k];
    out[k] = bandMean(data, binHz, lo, hi);
  }
  return out;
}

export interface BandSmoother {
  /** feeds one frame's raw bands; dt in seconds */
  update(raw: Bands, dtSec: number): Bands;
  reset(): void;
}

export interface SmootherOptions {
  /** seconds for the peak to decay to 1/e */
  peakDecaySec?: number;
  /** the peak never drops below this (keeps silence and hiss low) */
  peakFloor?: number;
  attackSec?: number;
  releaseSec?: number;
}

export function createBandSmoother(opts: SmootherOptions = {}): BandSmoother {
  const decay = opts.peakDecaySec ?? 8;
  const floor = opts.peakFloor ?? 0.12;
  const attack = opts.attackSec ?? 0.04;
  const release = opts.releaseSec ?? 0.3;
  const keys = Object.keys(BAND_RANGES) as (keyof Bands)[];
  let peak: Bands = { ...ZERO_BANDS };
  let value: Bands = { ...ZERO_BANDS };

  return {
    update(raw, dt) {
      const d = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 1) : 0;
      const nextPeak = { ...peak };
      const next = { ...value };
      for (const k of keys) {
        const r = Number.isFinite(raw[k]) ? Math.max(0, raw[k]) : 0;
        nextPeak[k] = Math.max(r, peak[k] * Math.exp(-d / decay), floor);
        const target = Math.min(1, r / nextPeak[k]);
        const tau = target > value[k] ? attack : release;
        const a = d > 0 ? 1 - Math.exp(-d / tau) : 0;
        next[k] = value[k] + (target - value[k]) * a;
      }
      peak = nextPeak;
      value = next;
      return { ...value };
    },
    reset() {
      peak = { ...ZERO_BANDS };
      value = { ...ZERO_BANDS };
    },
  };
}
