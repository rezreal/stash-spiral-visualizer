// The spiral renderer's settings, read leniently from the plugin's settings
// map: stash hands NUMBER settings as numbers and STRING settings as strings,
// unset ones are missing, and people type all sorts of things. Anything that
// doesn't parse falls back to its default; numbers are clamped to a sane range.

export type SpiralStyle = "classic" | "colour" | "glow";

export type Rgb = readonly [number, number, number];

export interface SpiralSettings {
  /** number of interleaved arms, 1..12 */
  arms: number;
  /** how tightly wound: band turns from the centre to the edge of the inscribed circle */
  twist: number;
  /** base rotation in rotations per minute, 0..120 */
  speedRpm: number;
  style: SpiralStyle;
  /** 2..MAX_COLORS colors, 0..1 per channel, cycled across the bands */
  colors: readonly Rgb[];
}

export const MAX_COLORS = 8;

export const SPIRAL_DEFAULTS: SpiralSettings = {
  arms: 2,
  twist: 6,
  speedRpm: 12,
  style: "classic",
  colors: [
    [0, 0, 0],
    [0xf2 / 255, 0xf2 / 255, 0xf2 / 255],
  ],
};

/** A finite number from a number or a numeric string, else undefined. */
export function readNumber(value: unknown): number | undefined {
  if (typeof value === "number") return Number.isFinite(value) ? value : undefined;
  if (typeof value === "string" && value.trim() !== "") {
    const n = Number(value.trim().replace(",", "."));
    return Number.isFinite(n) ? n : undefined;
  }
  return undefined;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/** "#rgb", "#rrggbb" (the # is optional, case-insensitive) -> 0..1 channels. */
export function parseHexColor(text: string): Rgb | undefined {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(text.trim());
  if (!m) return undefined;
  let hex = m[1];
  if (hex.length === 3) hex = hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2];
  const n = parseInt(hex, 16);
  return [((n >> 16) & 0xff) / 255, ((n >> 8) & 0xff) / 255, (n & 0xff) / 255];
}

/**
 * A comma (or whitespace/semicolon) separated color list. Invalid entries are
 * skipped; fewer than two valid colors means the defaults. At most MAX_COLORS.
 */
export function parseColorList(value: unknown): readonly Rgb[] {
  if (typeof value !== "string") return SPIRAL_DEFAULTS.colors;
  const colors = value
    .split(/[,;\s]+/)
    .map(parseHexColor)
    .filter((c): c is Rgb => c !== undefined)
    .slice(0, MAX_COLORS);
  return colors.length >= 2 ? colors : SPIRAL_DEFAULTS.colors;
}

export function parseSpiralStyle(value: unknown): SpiralStyle {
  if (typeof value !== "string") return SPIRAL_DEFAULTS.style;
  const s = value.trim().toLowerCase();
  if (s === "colour" || s === "color") return "colour";
  if (s === "glow") return "glow";
  return "classic";
}

export function parseSpiralSettings(settings: Record<string, unknown> | undefined): SpiralSettings {
  const s = settings ?? {};
  const arms = readNumber(s.spiralArms);
  const twist = readNumber(s.spiralTwist);
  const speed = readNumber(s.spiralSpeed);
  return {
    arms: arms === undefined ? SPIRAL_DEFAULTS.arms : clamp(Math.round(arms), 1, 12),
    twist: twist === undefined ? SPIRAL_DEFAULTS.twist : clamp(twist, 0, 40),
    speedRpm: speed === undefined ? SPIRAL_DEFAULTS.speedRpm : clamp(speed, 0, 120),
    style: parseSpiralStyle(s.spiralStyle),
    colors: parseColorList(s.spiralColors),
  };
}
