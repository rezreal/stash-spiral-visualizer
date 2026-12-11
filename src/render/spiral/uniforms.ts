// Everything the spiral shader draws is decided here, from the frame, the
// renderer's running state and the settings; the GL code only uploads the
// result. Pure, so the motion rules are unit-tested.
//
// The spiral turns slowly and steadily; the entrainment pulse is a soft
// brightness pulse, not motion (zoom or speed wobbling at 5-10 Hz reads as
// vibration). Photosensitivity: the brightness follows the pulse only as a
// sine dip whose depth is capped by frame.brightnessDepth (itself <= 10 %,
// under the WCAG general-flash threshold), halved under reduced motion and
// scaled down by calm: never a hard edge, never a square wave. Audio and calm
// move speed and contrast only through slowly smoothed values, so nothing
// jumps from one frame to the next.
//
// Besides the turn there is `travel`, the same motion as a distance (one unit
// per rotation): ripples drifting out, the tunnels' slow forward glide, the
// Droste zoom. The flow setting picks the direction: "fall" (the default)
// streams the patterns outward from the centre like moving forward into
// them, "pull" draws them inward; only the uniforms are mirrored, the state
// always counts up. In stereo both are slowed further (STEREO_MOTION): motion that
// fills the whole field with depth is what makes people queasy in a headset.
//
// Phase motion (on unless spiralSteady): the turn follows the
// session like the binaural pulse does. Its pace tracks the pulse rate
// (sqrt(Hz / PACE_REF_HZ): faster at the alpha-ish start and the wake-up,
// slower in the theta trance) and settles a further quarter as the induction
// deepens. On top, a sway: the speed swells and ebbs at breathing pace
// (SWAY_HZ, six breaths a minute), strongly at the start of the induction,
// a rocking that draws the eye in, fading to a faint breath in the trance and
// gone in the wake-up, which turns steadily and briskly back up. Pace and
// sway are smoothed over seconds, so phase changes and seeks never jerk.

import type { VisualFrame } from "../types.ts";
import { MAX_COLORS, type Rgb, type SpiralSettings, type SpiralStyle } from "./settings.ts";

const TAU = Math.PI * 2;

/** rotation fraction left while the video is paused (a slow drift, never a freeze) */
export const PAUSED_DRIFT = 0.1;
/** time constant of the play/pause ease; ~95 % of the change after 1 s */
export const PLAY_TAU_SEC = 1 / 3;
/** time constant of the audio drive smoothing */
export const DRIVE_TAU_SEC = 2;
/** time constant of the extra calm smoothing (the core smooths too) */
export const CALM_TAU_SEC = 1;
/** longest step integrated at once (a background tab can hand us seconds) */
export const MAX_DT_SEC = 0.1;

/** extra speed at full audio drive (+8 %): the turn stays slow and steady */
export const AUDIO_SPEED = 0.08;
/** extra band contrast at full audio drive (+15 %) */
export const AUDIO_CONTRAST = 0.15;
/** speed at calm = 1: 40 % */
export const CALM_SPEED_MIN = 0.4;
/** pulse amplitude at calm = 1: half */
export const CALM_PULSE_MIN = 0.5;
/** contrast at calm = 1 (before audio) */
export const CALM_CONTRAST_MIN = 0.7;
/** speed under reduced motion: 30 % */
export const REDUCED_MOTION_SPEED = 0.3;
/** hard cap on the brightness modulation, whatever the frame asks */
export const MAX_BRIGHTNESS_DEPTH = 0.1;
/** speed factor while drawing side-by-side stereo (comfort in a headset) */
export const STEREO_MOTION = 0.85;
/** pulse rate at which the phase pace is 1 */
export const PACE_REF_HZ = 7;
export const PACE_MIN = 0.6;
export const PACE_MAX = 1.3;
/** how much slower the full trance depth turns (on top of the pulse) */
export const DEPTH_SLOWDOWN = 0.25;
/** sway frequency: six breaths a minute */
export const SWAY_HZ = 0.1;
/** sway amplitude (fraction of the speed) at the start of the induction */
export const SWAY_INDUCTION = 0.3;
/** ... and in the trance */
export const SWAY_TRANCE = 0.08;
/** time constant of the pace / sway smoothing */
export const PHASE_TAU_SEC = 4;
/** travel is wrapped here to keep float precision in the shaders (a common period of all models) */
export const TRAVEL_WRAP = 840;

export interface SpiralState {
  /** accumulated rotation, radians, wrapped to [0, 2π) */
  angle: number;
  /** accumulated travel, in rotations, wrapped to [0, TRAVEL_WRAP) */
  travel: number;
  /** eased play factor: 1 playing, PAUSED_DRIFT paused */
  play: number;
  /** smoothed audio drive 0..1 */
  drive: number;
  /** smoothed calm 0..1 */
  calm: number;
  /** smoothed phase pace (speed factor) */
  pace: number;
  /** smoothed sway amplitude */
  sway: number;
  /** sway cycles, wrapped to [0, 1) */
  swayPhase: number;
  /** false until the first frame seeded the smoothed values */
  started: boolean;
}

export function initialSpiralState(): SpiralState {
  return { angle: 0, travel: 0, play: 1, drive: 0, calm: 0, pace: 1, sway: 0, swayPhase: 0, started: false };
}

export interface SpiralUniforms {
  /** rotation, radians */
  angle: number;
  /** distance travelled, in rotations (signed by the flow) */
  travel: number;
  /** 0..1 depth of the centre */
  well: number;
  /** 0..1 softness of the edges */
  focus: number;
  /** >1 magnifies */
  zoom: number;
  twist: number;
  arms: number;
  sides: number;
  /** smoothed audio drive 0..1 (models may swell a little with it) */
  drive: number;
  /** 0 classic, 1 colour, 2 glow */
  style: number;
  /** band contrast around the palette mean, 1 = as set */
  contrast: number;
  /** multiplier in [1 - depth, 1] */
  brightness: number;
  /** centre bloom strength (glow style) */
  glow: number;
  /** MAX_COLORS rgb triples, unused slots repeat the first color */
  colors: Float32Array;
  colorCount: number;
  /** palette mean: what fine bands near the centre average out to */
  mean: Rgb;
  /** brightest palette color, for the glow */
  glowColor: Rgb;
}

export interface SpiralStep {
  uniforms: SpiralUniforms;
  state: SpiralState;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function finiteOr(v: number, fallback: number): number {
  return Number.isFinite(v) ? v : fallback;
}

/** exponential approach of `value` to `target` over dt with time constant tau */
export function ease(value: number, target: number, dt: number, tau: number): number {
  if (tau <= 0) return target;
  return value + (target - value) * (1 - Math.exp(-dt / tau));
}

export function styleIndex(style: SpiralStyle): number {
  return style === "classic" ? 0 : style === "colour" ? 1 : 2;
}

interface Palette {
  colors: Float32Array;
  mean: Rgb;
  glowColor: Rgb;
}

const paletteCache = new WeakMap<readonly Rgb[], Palette>();

/** packed palette uniforms; cached per settings color array (no per-frame allocation) */
export function palette(colors: readonly Rgb[]): Palette {
  let p = paletteCache.get(colors);
  if (p) return p;
  const packed = new Float32Array(MAX_COLORS * 3);
  const mean = [0, 0, 0];
  let glow: Rgb = colors[0];
  let glowLuma = -1;
  for (let i = 0; i < MAX_COLORS; i++) {
    const c = colors[i < colors.length ? i : 0];
    packed.set(c, i * 3);
  }
  for (const c of colors) {
    mean[0] += c[0] / colors.length;
    mean[1] += c[1] / colors.length;
    mean[2] += c[2] / colors.length;
    const luma = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    if (luma > glowLuma) {
      glowLuma = luma;
      glow = c;
    }
  }
  p = { colors: packed, mean: [mean[0], mean[1], mean[2]], glowColor: glow };
  paletteCache.set(colors, p);
  return p;
}

/** how deep into the session: 0 at the start and the end of the wake-up's first half, 1 through the trance */
export function sessionDepth(frame: VisualFrame): number {
  const s = frame.session;
  if (!s) return 0.5;
  const p = clamp01(finiteOr(s.progress, 0));
  if (s.phase === "induction") return p;
  if (s.phase === "trance") return 1;
  return 1 - Math.min(1, p / 0.5);
}

/** the phase motion targets: speed factor and sway amplitude (before smoothing) */
export function phaseMotion(frame: VisualFrame): { pace: number; sway: number } {
  const hz = finiteOr(frame.pulseHz, PACE_REF_HZ);
  const fromPulse = Math.min(PACE_MAX, Math.max(PACE_MIN, Math.sqrt(Math.max(hz, 0) / PACE_REF_HZ)));
  const d = sessionDepth(frame);
  const pace = Math.min(PACE_MAX, Math.max(PACE_MIN, fromPulse * (1 - DEPTH_SLOWDOWN * d)));
  const waking = frame.session?.phase === "wakeup";
  const sway = waking ? 0 : SWAY_INDUCTION * (1 - d) + SWAY_TRANCE * d;
  return { pace, sway };
}

/**
 * One frame: integrates the rotation and returns the uniforms and the next
 * state. Speed changes only change the angle's rate, so they never jump it.
 */
export function spiralUniforms(frame: VisualFrame, state: SpiralState, settings: SpiralSettings): SpiralStep {
  const dt = Math.min(Math.max(finiteOr(frame.dt, 0), 0), MAX_DT_SEC);
  const calmTarget = clamp01(finiteOr(frame.calm, 0));
  const driveTarget = clamp01(0.6 * finiteOr(frame.level, 0) + 0.4 * finiteOr(frame.bass, 0));
  const playTarget = frame.playing ? 1 : PAUSED_DRIFT;

  const calm = state.started ? ease(state.calm, calmTarget, dt, CALM_TAU_SEC) : calmTarget;
  const drive = state.started ? ease(state.drive, driveTarget, dt, DRIVE_TAU_SEC) : driveTarget;
  const play = state.started ? ease(state.play, playTarget, dt, PLAY_TAU_SEC) : playTarget;
  const reduced = frame.reducedMotion;

  // the pulse: a sine of the session phase, nothing sharper
  const wave = Math.sin(TAU * finiteOr(frame.pulsePhase, 0));
  const pulseAmp = 1 - (1 - CALM_PULSE_MIN) * calm;

  const stereo = frame.view !== undefined && frame.view.mode !== "off";
  const target = settings.phaseMotion ? phaseMotion(frame) : { pace: 1, sway: 0 };
  // calm and reduced motion still the sway; stereo halves it (comfort)
  const swayTarget = target.sway * (1 - calmTarget) * (reduced ? 0 : 1) * (stereo ? 0.5 : 1);
  const pace = state.started ? ease(state.pace, target.pace, dt, PHASE_TAU_SEC) : target.pace;
  const swayAmp = state.started ? ease(state.sway, swayTarget, dt, PHASE_TAU_SEC) : swayTarget;
  const swayPhase = (finiteOr(state.swayPhase, 0) + SWAY_HZ * dt) % 1;
  const sway = 1 + swayAmp * Math.sin(TAU * swayPhase);

  const speed =
    pace *
    sway *
    (1 - (1 - CALM_SPEED_MIN) * calm) *
    (reduced ? REDUCED_MOTION_SPEED : 1) *
    play *
    (1 + AUDIO_SPEED * drive);
  const turns = (settings.speedRpm / 60) * speed * (stereo ? STEREO_MOTION : 1) * dt;
  let angle = (state.angle + TAU * turns) % TAU;
  if (angle < 0) angle += TAU;
  let travel = (finiteOr(state.travel, 0) + turns) % TRAVEL_WRAP;
  if (travel < 0) travel += TRAVEL_WRAP;

  const depth =
    Math.min(Math.max(finiteOr(frame.brightnessDepth, 0), 0), MAX_BRIGHTNESS_DEPTH) * (reduced ? 0.5 : 1) * pulseAmp;

  const pal = palette(settings.colors);
  // the shaders' arms flow inward for a growing angle: mirror it for "fall"
  const fall = settings.flow !== "pull";
  return {
    uniforms: {
      angle: fall && angle > 0 ? TAU - angle : angle,
      travel: fall ? travel : -travel,
      well: clamp01(finiteOr(settings.well, 0)),
      focus: clamp01(finiteOr(settings.focus, 0)),
      zoom: 1,
      twist: settings.twist,
      arms: settings.arms,
      sides: settings.sides,
      drive,
      style: styleIndex(settings.style),
      contrast: (1 + AUDIO_CONTRAST * drive) * (1 - (1 - CALM_CONTRAST_MIN) * calm),
      // a dip from 1 down to 1 - depth: full-white bands never clip
      brightness: 1 - (depth * (1 - wave)) / 2,
      glow: (0.3 + 0.15 * drive) * (1 - 0.3 * calm),
      colors: pal.colors,
      colorCount: Math.min(settings.colors.length, MAX_COLORS),
      mean: pal.mean,
      glowColor: pal.glowColor,
    },
    state: { angle, travel, play, drive, calm, pace, sway: swayAmp, swayPhase, started: true },
  };
}
