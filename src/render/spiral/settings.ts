// The spiral renderer's settings, read leniently from the plugin's settings
// map: stash hands NUMBER settings as numbers and STRING settings as strings,
// unset ones are missing, and people type all sorts of things. Anything that
// doesn't parse falls back to its default; numbers are clamped to a sane range.
//
// Two steps: parseSpiralConfig() reads what the viewer set (unset stays
// undefined), resolveModel() fills the gaps from a model's own defaults. So
// "spiralArms: 3" applies to every model, while a model nobody tuned keeps
// the look it was designed with.

import { DEFAULT_MODEL, findModel, getModel, MODELS, parseModel, type ModelId, type PaletteName, type SpiralStyle } from "./models.ts";

export type { SpiralStyle } from "./models.ts";

export type Rgb = readonly [number, number, number];

/**
 * fall: the patterns stream outward from the centre, tunnels glide toward
 * the viewer - the optical flow of moving forward into them. pull: the
 * reverse, arms sliding into the centre.
 */
export type SpiralFlow = "fall" | "pull";

/** one model's resolved parameters: what the uniforms are computed from */
export interface SpiralSettings {
  /** number of interleaved arms, 1..12 */
  arms: number;
  /** how tightly wound: band turns from the centre to the edge of the inscribed circle */
  twist: number;
  /** polygon sides / mirror segments, 3..12 */
  sides: number;
  /** base rotation in rotations per minute, 0..120 */
  speedRpm: number;
  style: SpiralStyle;
  /** 2..MAX_COLORS colors, 0..1 per channel, cycled across the bands */
  colors: readonly Rgb[];
  flow: SpiralFlow;
  /** 0..1 how deep the centre is (funnel perspective, darkening) */
  well: number;
  /** 0..1 how soft the edges get */
  focus: number;
  /** turning speed and sway follow the session phases */
  phaseMotion: boolean;
}

/** what the viewer set; undefined = the model's default */
export interface SpiralConfig {
  model: ModelId;
  arms?: number;
  twist?: number;
  sides?: number;
  speedRpm?: number;
  style?: SpiralStyle;
  /** an explicit palette (spiralPalette, or the older spiralColors) */
  colors?: readonly Rgb[];
  /** model crossfade, seconds */
  crossfadeSec: number;
  flow: SpiralFlow;
  well: number;
  focus: number;
  phaseMotion: boolean;
  /** seconds per model when cycling on its own; 0 = off */
  cycleSec: number;
  /** the models the cycle goes through (all when the setting is empty) */
  cycle: readonly ModelId[];
}

export const MAX_COLORS = 8;
export const DEFAULT_CROSSFADE_SEC = 3;
export const DEFAULT_WELL = 0.5;
export const DEFAULT_FOCUS = 0.35;
export const MIN_CYCLE_SEC = 10;
export const MAX_CYCLE_SEC = 3600;
export const MAX_CROSSFADE_SEC = 10;

/** "#rgb", "#rrggbb" (the # is optional, case-insensitive) -> 0..1 channels. */
export function parseHexColor(text: string): Rgb | undefined {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(text.trim());
  if (!m) return undefined;
  let hex = m[1];
  if (hex.length === 3) hex = hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2];
  const n = parseInt(hex, 16);
  return [((n >> 16) & 0xff) / 255, ((n >> 8) & 0xff) / 255, (n & 0xff) / 255];
}

const hexList = (s: string): readonly Rgb[] => s.split(",").map((h) => parseHexColor(h)!);

/** the named palettes */
export const PALETTES: Readonly<Record<PaletteName, readonly Rgb[]>> = {
  classic: hexList("#000000,#f2f2f2"),
  calm: hexList("#0b1a2e,#1f4e79,#5fa8d3,#cfe8f3"),
  contrast: hexList("#000000,#ffffff"),
  mono: hexList("#101010,#4a4a4a,#8c8c8c,#d0d0d0"),
  ember: hexList("#140504,#7a1f0f,#e0603a,#ffd3a0"),
  ocean: hexList("#021018,#08415c,#2a9d8f,#b8f2e6"),
  violet: hexList("#0d0221,#3c1874,#8f4fd8,#e3c8ff"),
};

export const SPIRAL_DEFAULTS: SpiralSettings = {
  arms: 2,
  twist: 6,
  sides: 5,
  speedRpm: 6,
  style: "classic",
  colors: PALETTES.classic,
  flow: "fall",
  well: DEFAULT_WELL,
  focus: DEFAULT_FOCUS,
  phaseMotion: true,
};

/** true / false from a boolean or "true" / "false" / "on" / "off" / "1" / "0", else undefined */
export function readBool(value: unknown): boolean | undefined {
  if (typeof value === "boolean") return value;
  if (typeof value === "string") {
    const v = value.trim().toLowerCase();
    if (["true", "on", "yes", "1"].includes(v)) return true;
    if (["false", "off", "no", "0"].includes(v)) return false;
  }
  return undefined;
}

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

/** valid colors of a comma (or whitespace/semicolon) separated list, at most MAX_COLORS; undefined below two */
export function readColorList(value: unknown): readonly Rgb[] | undefined {
  if (typeof value !== "string") return undefined;
  const colors = value
    .split(/[,;\s]+/)
    .map(parseHexColor)
    .filter((c): c is Rgb => c !== undefined)
    .slice(0, MAX_COLORS);
  return colors.length >= 2 ? colors : undefined;
}

/**
 * A comma (or whitespace/semicolon) separated color list. Invalid entries are
 * skipped; fewer than two valid colors means the defaults. At most MAX_COLORS.
 */
export function parseColorList(value: unknown): readonly Rgb[] {
  return readColorList(value) ?? SPIRAL_DEFAULTS.colors;
}

/** a palette name ("calm", "Ocean") or a color list ("#000,#fff"); undefined when neither */
export function parsePalette(value: unknown): readonly Rgb[] | undefined {
  if (typeof value !== "string") return undefined;
  const name = value.trim().toLowerCase() as PaletteName;
  if (Object.prototype.hasOwnProperty.call(PALETTES, name)) return PALETTES[name];
  return readColorList(value);
}

export function readSpiralStyle(value: unknown): SpiralStyle | undefined {
  if (typeof value !== "string") return undefined;
  const s = value.trim().toLowerCase();
  if (s === "colour" || s === "color") return "colour";
  if (s === "glow") return "glow";
  if (s === "classic") return "classic";
  return undefined;
}

export function parseSpiralStyle(value: unknown): SpiralStyle {
  return readSpiralStyle(value) ?? SPIRAL_DEFAULTS.style;
}

export function parseFlow(value: unknown): SpiralFlow {
  if (typeof value !== "string") return "fall";
  const s = value.trim().toLowerCase();
  return s === "pull" || s === "in" || s === "inward" ? "pull" : "fall";
}

/** "tunnel, nebula, droste": known models in order, duplicates dropped; empty = all */
export function parseModelList(value: unknown): readonly ModelId[] {
  const all = MODELS.map((m) => m.id);
  if (typeof value !== "string") return all;
  const out: ModelId[] = [];
  for (const part of value.split(/[,;]/)) {
    const id = findModel(part);
    if (id && !out.includes(id)) out.push(id);
  }
  return out.length > 0 ? out : all;
}

/** 0..1 as is, 1 < v <= 100 as a percentage */
const pct = (v: number | undefined) => (v !== undefined && v > 1 ? v / 100 : v);

const unit = (v: number | undefined, d: number) => (v === undefined ? d : clamp(v, 0, 1));

export function parseSpiralConfig(settings: Record<string, unknown> | undefined): SpiralConfig {
  const s = settings ?? {};
  const arms = readNumber(s.spiralArms);
  const twist = readNumber(s.spiralTwist);
  const sides = readNumber(s.spiralSides);
  const speed = readNumber(s.spiralSpeed);
  const fade = readNumber(s.spiralCrossfade);
  const cycle = readNumber(s.spiralCycleSec);
  return {
    model: parseModel(s.spiralModel),
    arms: arms === undefined ? undefined : clamp(Math.round(arms), 1, 12),
    twist: twist === undefined ? undefined : clamp(twist, 0, 40),
    sides: sides === undefined ? undefined : clamp(Math.round(sides), 3, 12),
    speedRpm: speed === undefined ? undefined : clamp(speed, 0, 120),
    style: readSpiralStyle(s.spiralStyle),
    // the palette setting wins over the older colour list
    colors: parsePalette(s.spiralPalette) ?? readColorList(s.spiralColors),
    crossfadeSec: fade === undefined ? DEFAULT_CROSSFADE_SEC : clamp(fade, 0, MAX_CROSSFADE_SEC),
    flow: parseFlow(s.spiralFlow),
    // 0..1, or a percentage
    well: unit(pct(readNumber(s.spiralWell)), DEFAULT_WELL),
    focus: unit(pct(readNumber(s.spiralFocus)), DEFAULT_FOCUS),
    // a stash BOOLEAN shows "off" when unset, so the setting is the opt-out
    phaseMotion: !(readBool(s.spiralSteady) ?? false),
    cycleSec: cycle === undefined || cycle <= 0 ? 0 : clamp(cycle, MIN_CYCLE_SEC, MAX_CYCLE_SEC),
    cycle: parseModelList(s.spiralCycle),
  };
}

const resolvedCache = new WeakMap<SpiralConfig, Map<ModelId, SpiralSettings>>();

/** the parameters `model` draws with: the viewer's values, else the model's defaults (cached, stable identity) */
export function resolveModel(config: SpiralConfig, model: ModelId = config.model): SpiralSettings {
  let byModel = resolvedCache.get(config);
  if (!byModel) resolvedCache.set(config, (byModel = new Map()));
  const hit = byModel.get(model);
  if (hit) return hit;
  const d = getModel(model).defaults;
  const out: SpiralSettings = {
    arms: config.arms ?? d.arms,
    twist: config.twist ?? d.twist,
    sides: config.sides ?? d.sides,
    speedRpm: config.speedRpm ?? d.speedRpm,
    style: config.style ?? d.style,
    colors: config.colors ?? PALETTES[d.palette],
    flow: config.flow,
    well: config.well,
    focus: config.focus,
    phaseMotion: config.phaseMotion,
  };
  byModel.set(model, out);
  return out;
}

/** the selected model's parameters (the classic model unless spiralModel says otherwise) */
export function parseSpiralSettings(settings: Record<string, unknown> | undefined): SpiralSettings {
  const config = parseSpiralConfig(settings);
  return resolveModel(config, config.model ?? DEFAULT_MODEL);
}
