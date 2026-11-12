// The contract between the plugin core (player hookup, audio analysis, pulse
// curve, keywords) and the visuals. The core owns the canvas, the clock and
// the audio graph; a renderer only draws. Both sides are built against this
// file: change it only together.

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
}

export interface RendererFactory {
  /** "spiral", "butterchurn" */
  readonly id: string;
  readonly label: string;
  /** settings: the plugin's whole settings map (each renderer reads its own keys) */
  create(settings: Record<string, unknown>): Renderer;
}
