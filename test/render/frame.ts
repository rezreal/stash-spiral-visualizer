// A VisualFrame with neutral defaults for renderer tests.
import type { VisualFrame } from "../../src/render/types.ts";

export function frame(over: Partial<VisualFrame> = {}): VisualFrame {
  return {
    timeSec: 0,
    dt: 1 / 60,
    playing: true,
    pulseHz: 0.2,
    pulsePhase: 0,
    level: 0,
    bass: 0,
    mid: 0,
    treble: 0,
    calm: 0,
    reducedMotion: false,
    brightnessDepth: 0.04,
    ...over,
  };
}
