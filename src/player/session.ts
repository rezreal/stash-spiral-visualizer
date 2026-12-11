// Where the playback is in the session: the phase (from the curve's
// boundaries) and how far into it, for visuals that follow the session's arc.
import type { PulseCurve } from "../pulse/curve.ts";
import type { SessionPosition } from "../render/types.ts";

export function sessionAt(curve: PulseCurve, t: number): SessionPosition | undefined {
  const b = curve.boundaries;
  const phase = curve.phaseNameAt(t);
  if (!b || !phase || !Number.isFinite(t)) return undefined;
  const span = (a: number, z: number) => (z > a ? Math.min(1, Math.max(0, (t - a) / (z - a))) : 1);
  if (phase === "induction") return { phase, progress: span(0, b.tranceStart) };
  if (phase === "trance") return { phase, progress: span(b.tranceStart, b.wakeupStart) };
  return { phase, progress: span(b.wakeupStart, curve.duration) };
}
