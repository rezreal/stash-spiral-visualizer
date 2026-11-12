// A smooth playhead for the animation. The media element's currentTime
// advances in coarse steps in some browsers; the visuals want a position that
// moves every frame. While playing, the position is extrapolated from the
// wall clock and gently pulled towards the reported time; a big difference
// (a seek, a stall) snaps to the reported time. Paused: the reported time. Pure.

export interface PlayheadClock {
  /** the smoothed position for this frame, seconds */
  update(reportedSec: number, playing: boolean, rate: number, nowMs: number): number;
  /** forget the history (after a seek or a source change) */
  reset(): void;
}

export interface PlayheadOptions {
  /** a difference beyond this snaps to the reported time, seconds */
  maxDriftSec?: number;
  /** share of the difference corrected per frame */
  correction?: number;
}

export function createPlayheadClock(opts: PlayheadOptions = {}): PlayheadClock {
  const maxDrift = opts.maxDriftSec ?? 0.3;
  const k = opts.correction ?? 0.1;
  let est: number | undefined;
  let lastNow: number | undefined;
  let wasPlaying = false;

  return {
    update(reported, playing, rate, now) {
      if (!Number.isFinite(reported)) {
        est = undefined;
        lastNow = now;
        wasPlaying = false;
        return 0;
      }
      if (!playing || !wasPlaying || est === undefined || lastNow === undefined) {
        est = reported;
      } else {
        const dt = Math.max(0, now - lastNow) / 1000;
        const predicted = est + dt * (Number.isFinite(rate) && rate > 0 ? rate : 1);
        const diff = reported - predicted;
        if (Math.abs(diff) > maxDrift) est = reported;
        else est = Math.max(est, predicted + diff * k);
      }
      lastNow = now;
      wasPlaying = playing;
      return est;
    },
    reset() {
      est = undefined;
      lastNow = undefined;
      wasPlaying = false;
    },
  };
}
