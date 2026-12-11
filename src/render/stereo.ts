// Side-by-side stereo output: the settings, the per-eye viewports and the
// camera numbers both the spiral's shaders and the keyword layer use. Pure.
//
// The page can't see what a headset's native video player does with the
// picture, so the viewer picks the layout (setting or the control):
//
//   off     one picture (the default)
//   sbs     left eye in the left half, right eye in the right half, for a
//           player in "3D side by side" mode showing a flat screen
//   sbs180  each half is a 180° x 180° equirectangular view, for a player in
//           "VR 180 / 180° 3D" mode (the visual surrounds the viewer)
//
// Squeeze: "half" SBS (the default) means each half is stretched back to the
// full width by the player, so every eye's pixels are drawn twice as wide as
// tall (pixelAspect 2). "full" SBS shows each half at its own aspect. Headset
// browsers (Pico, Quest) stretch, so "half" is what they expect.
//
// Units: the flat views converge on a plane CONVERGE_Z ahead whose visible
// half-height is 1 unit, so things at CONVERGE_Z sit at screen depth, farther
// things behind it, nearer ones in front. The 180° views use parallel eyes
// and the same scene, read as metres (IPD 64 mm).
//
// A WebXR caller would hand each eye a view + projection matrix instead of an
// EyeView; the shaders only need a ray per pixel, so that becomes one more
// `projection` kind (see renderer.ts drawEye).

export type StereoMode = "off" | "sbs" | "sbs180";
export type StereoSqueeze = "half" | "full";

export interface StereoSettings {
  mode: StereoMode;
  squeeze: StereoSqueeze;
  /** 0..2 multiplier on the eye separation (0 = flat, 1 = natural) */
  depth: number;
}

export const STEREO_MODES: readonly StereoMode[] = ["off", "sbs", "sbs180"];

export const STEREO_DEFAULTS: StereoSettings = { mode: "off", squeeze: "half", depth: 1 };

/** distance of the zero-disparity plane (flat views) */
export const CONVERGE_Z = 2;
/** natural eye separation in scene units / metres */
export const IPD = 0.064;
/** depth of the keyword text: in front of the visuals */
export const KEYWORD_Z = 1.4;
/** largest depth multiplier */
export const MAX_STEREO_DEPTH = 2;
/** keyword height in the 180° view, degrees */
export const KEYWORD_DEG_180 = 14;

function str(v: unknown): string {
  return typeof v === "string" ? v.trim().toLowerCase() : "";
}

export function parseStereoMode(v: unknown): StereoMode {
  const s = str(v).replace(/[\s_-]+/g, "");
  if (s === "sbs" || s === "sidebyside" || s === "3d" || s === "on" || s === "flat") return "sbs";
  if (s === "sbs180" || s === "180" || s === "vr180" || s === "180sbs" || s === "dome") return "sbs180";
  return "off";
}

export function parseStereoSqueeze(v: unknown): StereoSqueeze {
  const s = str(v);
  return s === "full" || s === "fsbs" || s === "fullsbs" ? "full" : "half";
}

function readNum(v: unknown): number | undefined {
  if (typeof v === "number") return Number.isFinite(v) ? v : undefined;
  if (typeof v === "string" && v.trim() !== "") {
    const n = Number(v.trim().replace(",", "."));
    return Number.isFinite(n) ? n : undefined;
  }
  return undefined;
}

/** keys: stereo, stereoSqueeze, stereoDepth */
export function parseStereoSettings(raw: Record<string, unknown> | null | undefined): StereoSettings {
  const r = raw ?? {};
  const depth = readNum(r.stereoDepth);
  return {
    mode: parseStereoMode(r.stereo),
    squeeze: parseStereoSqueeze(r.stereoSqueeze),
    depth: depth === undefined ? STEREO_DEFAULTS.depth : Math.min(Math.max(depth, 0), MAX_STEREO_DEPTH),
  };
}

/** the mode after `mode` for the control's button */
export function nextStereoMode(mode: StereoMode): StereoMode {
  return STEREO_MODES[(STEREO_MODES.indexOf(mode) + 1) % STEREO_MODES.length];
}

export function stereoLabel(mode: StereoMode): string {
  return mode === "sbs" ? "3D SBS" : mode === "sbs180" ? "3D 180°" : "2D";
}

/** 0 flat (pinhole onto the convergence plane), 1 equirectangular 180° */
export type Projection = 0 | 1;

export interface EyeView {
  /** -1 left, 0 mono, 1 right */
  eye: -1 | 0 | 1;
  /** x, y, width, height in the target's pixels (x from the left) */
  viewport: readonly [number, number, number, number];
  /** how much wider than tall one pixel is shown (2 for half SBS) */
  pixelAspect: number;
  projection: Projection;
  /** signed eye position along x: ±IPD/2 * depth, 0 for mono */
  eyeX: number;
}

/** the views to draw for a target of width x height pixels */
export function eyeViews(s: StereoSettings, width: number, height: number): EyeView[] {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  if (s.mode === "off") return [{ eye: 0, viewport: [0, 0, w, h], pixelAspect: 1, projection: 0, eyeX: 0 }];
  const left = Math.max(1, Math.floor(w / 2));
  const right = Math.max(1, w - left);
  const projection: Projection = s.mode === "sbs180" ? 1 : 0;
  const pixelAspect = s.mode === "sbs" && s.squeeze === "half" ? 2 : 1;
  const half = (IPD / 2) * Math.min(Math.max(s.depth, 0), MAX_STEREO_DEPTH);
  return [
    { eye: -1, viewport: [0, 0, left, h], pixelAspect, projection, eyeX: -half },
    { eye: 1, viewport: [left, 0, right, h], pixelAspect, projection, eyeX: half },
  ];
}

/**
 * Where a point straight ahead at depth z lands for an eye, relative to the
 * view's centre: flat views in convergence-plane units (half-height = 1),
 * the 180° view in radians of longitude. Positive = to the right.
 */
export function centreShift(view: Pick<EyeView, "projection" | "eyeX">, z: number): number {
  if (view.eyeX === 0 || !(z > 0)) return 0;
  if (view.projection === 1) return Math.atan2(-view.eyeX, z);
  return view.eyeX * (1 - CONVERGE_Z / z) + 0; // + 0: no -0 on the plane
}

export interface KeywordPlacement {
  /** centre, in the stage's css pixels from the top-left */
  x: number;
  y: number;
  /** font size in css pixels */
  fontPx: number;
  /** horizontal squash so the text looks right after the player's stretch */
  scaleX: number;
}

/** keyword size for a mono view of this size (as before stereo existed) */
export function monoKeywordPx(width: number, height: number): number {
  return Math.max(18, Math.min(160, Math.min(width, height) * 0.11));
}

/** one placement per eye, the keyword floating at KEYWORD_Z */
export function keywordPlacements(s: StereoSettings, width: number, height: number): KeywordPlacement[] {
  return eyeViews(s, width, height).map((v) => {
    const [x0, , w, h] = v.viewport;
    const cx = x0 + w / 2;
    const cy = h / 2;
    const shift = centreShift(v, KEYWORD_Z);
    if (v.projection === 1) {
      // equirectangular: w px span 180° across, h px span 180° up
      const pxPerRadX = w / Math.PI;
      return {
        x: cx + shift * pxPerRadX,
        y: cy,
        fontPx: Math.max(12, (h * KEYWORD_DEG_180) / 180),
        scaleX: w / h,
      };
    }
    const displayW = w * v.pixelAspect;
    const unitPx = Math.min(displayW, h) / 2; // display px per plane unit
    return {
      x: cx + (shift * unitPx) / v.pixelAspect,
      y: cy,
      fontPx: monoKeywordPx(displayW, h),
      scaleX: 1 / v.pixelAspect,
    };
  });
}
