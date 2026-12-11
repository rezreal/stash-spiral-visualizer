// The contract between the plugin core (player hookup, audio analysis, pulse
// curve, keywords) and the visuals. The core owns the canvas, the clock and
// the audio graph; a renderer only draws. Both sides are built against this
// file: change it only together.
import type { StereoSettings } from "./stereo.ts";
import type { PhaseName } from "../pulse/curve.ts";

/** the session phase at the playback position and how far into it (0..1) */
export interface SessionPosition {
  phase: PhaseName;
  progress: number;
}

/** What the core hands a renderer every animation frame. */
export interface VisualFrame {
  /** seconds since the renderer was mounted (monotonic, keeps running while paused) */
  timeSec: number;
  /** seconds since the previous frame (0 on the first) */
  dt: number;
  /** the video is playing (renderers may slow down or freeze when not) */
  playing: boolean;
  /** current entrainment pulse rate from the session curve, Hz */
  pulseHz: number;
  /** continuous pulse phase in cycles (integral of pulseHz); fractional part = position in the cycle */
  pulsePhase: number;
  /** 0..1 smoothed overall loudness */
  level: number;
  /** 0..1 smoothed band energies */
  bass: number;
  mid: number;
  treble: number;
  /** 0..1 from the hook (other plugins, e.g. Skilltree): 1 = as calm as possible */
  calm: number;
  /** the system asks for reduced motion */
  reducedMotion: boolean;
  /** 0..0.1 the largest allowed sine brightness modulation from the pulse (never a hard flash) */
  brightnessDepth: number;
  /**
   * side-by-side stereo layout (see stereo.ts); missing or mode "off" = one
   * picture. Only handed to renderers whose factory says `stereo: true`.
   */
  view?: StereoSettings;
  /** where the session is (induction / trance / wake-up); missing when the length is unknown */
  session?: SessionPosition;
}

/** The audio graph a renderer may tap (Butterchurn needs a node). */
export interface AudioTap {
  context: AudioContext;
  /** the scene's audio, before the destination; connect analysers to it, never to the destination */
  source: AudioNode;
}

export interface Renderer {
  /** draws into the canvas; may throw if the canvas can't give the needed context (the core then falls back) */
  mount(canvas: HTMLCanvasElement, audio: AudioTap | undefined): void | Promise<void>;
  /** css pixels and device pixel ratio; the renderer sets canvas.width/height itself */
  resize(width: number, height: number, dpr: number): void;
  render(frame: VisualFrame): void;
  dispose(): void;
  /** switch to one of the factory's variants (e.g. a spiral model), ideally with a crossfade */
  setVariant?(id: string): void;
  /** the variant shown now (it may move on by itself, e.g. a cycling spiral) */
  variant?(): string | undefined;
}

/** a sub-visual of a renderer the control can cycle through without a remount */
export interface RendererVariant {
  readonly id: string;
  readonly label: string;
}

export interface RendererFactory {
  /** "spiral", "butterchurn" */
  readonly id: string;
  readonly label: string;
  /** settings: the plugin's whole settings map (each renderer reads its own keys) */
  create(settings: Record<string, unknown>, variant?: string): Renderer;
  /** variants in cycle order; the renderer accepts their ids in setVariant */
  readonly variants?: readonly RendererVariant[];
  /** the variant create() starts with for these settings */
  initialVariant?(settings: Record<string, unknown>): string;
  /** draws VisualFrame.view side by side; other renderers always get a mono frame */
  readonly stereo?: boolean;
}
