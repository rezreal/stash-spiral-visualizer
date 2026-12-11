// The plugin settings (plugin/spiralviz.yml), read leniently: anything
// missing, empty or invalid falls back to the default, numbers are clamped.
// The renderers' own keys (spiral*, butterchurn*) are read by the renderers
// from the raw map. Pure.
import { parseStereoSettings, STEREO_DEFAULTS, type StereoSettings } from "./render/stereo.ts";
import { parseList } from "./text/words.ts";

export type ShowFor = "audio" | "always" | "never";

/** [start Hz, end Hz] of a phase */
export type HzRange = readonly [number, number];

/** a point of the explicit pulse curve: at a percentage of the track or at a time in seconds */
export interface CurvePoint {
  at: { kind: "pct" | "sec"; value: number };
  hz: number;
}

export interface Settings {
  showFor: ShowFor;
  /** renderer id */
  visual: string;
  inductionHz: HzRange;
  tranceHz: HzRange;
  wakeupHz: HzRange;
  /** % of the track where the trance starts */
  inductionEnd: number;
  /** % of the track where the wake-up starts; >= inductionEnd */
  wakeupStart: number;
  tranceMarkers: string[];
  wakeupMarkers: string[];
  /** empty = the phase curve applies */
  pulseCurve: CurvePoint[];
  /** 0..10 % */
  pulseBrightness: number;
  /** empty = keywords off */
  keywords: string[];
  /** "" = the first caption the scene has */
  captionLang: string;
  keywordDelayMs: number;
  keywordHoldMs: number;
  /** side-by-side stereo output (keys stereo, stereoSqueeze, stereoDepth) */
  stereo: StereoSettings;
  /** frame rate, render scale and size drawn into the VR player video */
  vrStats: boolean;
}

export const HZ_MIN = 0.5;
export const HZ_MAX = 40;
export const BRIGHTNESS_MAX = 10;
export const KEYWORD_DELAY_MAX_MS = 5000;
export const KEYWORD_HOLD_MIN_MS = 200;
export const KEYWORD_HOLD_MAX_MS = 10000;

export const DEFAULT_TRANCE_MARKERS = "trance, deepener, deepening, deepen";
export const DEFAULT_WAKEUP_MARKERS = "wakeup, wake up, wake-up, awakening, emerge, emergence, count up";

export const DEFAULT_SETTINGS: Settings = {
  showFor: "audio",
  visual: "spiral",
  inductionHz: [10, 6],
  tranceHz: [6, 5],
  wakeupHz: [5, 12],
  inductionEnd: 15,
  wakeupStart: 85,
  tranceMarkers: parseList(DEFAULT_TRANCE_MARKERS),
  wakeupMarkers: parseList(DEFAULT_WAKEUP_MARKERS),
  pulseCurve: [],
  pulseBrightness: 8,
  keywords: [],
  captionLang: "",
  keywordDelayMs: 300,
  keywordHoldMs: 900,
  stereo: STEREO_DEFAULTS,
  vrStats: false,
};

export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

export const clampHz = (hz: number): number => clamp(hz, HZ_MIN, HZ_MAX);

function str(v: unknown): string {
  return typeof v === "string" ? v.trim() : typeof v === "number" && Number.isFinite(v) ? String(v) : "";
}

/** a number from a NUMBER or STRING setting; "4 %" and "4,5" are accepted */
export function num(v: unknown): number | undefined {
  if (typeof v === "number") return Number.isFinite(v) ? v : undefined;
  if (typeof v === "string" && v.trim() !== "") {
    const n = Number(v.trim().replace(",", ".").replace(/\s*%$/, ""));
    return Number.isFinite(n) ? n : undefined;
  }
  return undefined;
}

const NUMBER = "(\\d+(?:[.,]\\d+)?)";
const RANGE_RE = new RegExp(`^${NUMBER}\\s*(?:(?:-|–|—|→|->|\\.\\.|to)\\s*${NUMBER})?\\s*(?:hz)?$`, "i");

const toNumber = (s: string): number => Number(s.replace(",", "."));

/** "10-6", "10 → 6", "6", "6 Hz" -> [start, end] clamped to 0.5-40 Hz; undefined when unreadable */
export function parseHzRange(raw: unknown): HzRange | undefined {
  if (typeof raw === "number") return Number.isFinite(raw) ? [clampHz(raw), clampHz(raw)] : undefined;
  const s = str(raw);
  const m = RANGE_RE.exec(s);
  if (!m) return undefined;
  const a = toNumber(m[1]);
  const b = m[2] !== undefined ? toNumber(m[2]) : a;
  if (!Number.isFinite(a) || !Number.isFinite(b)) return undefined;
  return [clampHz(a), clampHz(b)];
}

/** "90", "90s", "1:30", "1:02:03" -> seconds; undefined when unreadable */
export function parseTimeSec(raw: string): number | undefined {
  const s = raw.trim().replace(/s$/i, "");
  if (!/^\d+(?:\.\d+)?(?::\d{1,2}(?:\.\d+)?){0,2}$/.test(s)) return undefined;
  const parts = s.split(":").map(Number);
  let sec = 0;
  for (const p of parts) sec = sec * 60 + p;
  return Number.isFinite(sec) ? sec : undefined;
}

/**
 * The explicit curve "0%:10, 15%:6, 85%:5, 100%:12": time:Hz points
 * separated by commas or semicolons, the time as a percentage of the track or
 * in seconds ("90", "1:30"). Unreadable points are skipped; Hz is clamped.
 */
export function parsePulseCurve(raw: unknown): CurvePoint[] {
  const s = str(raw);
  if (s === "") return [];
  const out: CurvePoint[] = [];
  for (const part of s.split(/[,;]/)) {
    const item = part.trim();
    const colon = item.lastIndexOf(":");
    if (colon <= 0) continue;
    const time = item.slice(0, colon).trim();
    const hz = num(item.slice(colon + 1).trim().replace(/\s*hz$/i, ""));
    if (hz === undefined) continue;
    let at: CurvePoint["at"] | undefined;
    const pct = /^(\d+(?:\.\d+)?)\s*%$/.exec(time);
    if (pct) at = { kind: "pct", value: clamp(Number(pct[1]), 0, 100) };
    else {
      const sec = parseTimeSec(time);
      if (sec !== undefined) at = { kind: "sec", value: sec };
    }
    if (at) out.push({ at, hz: clampHz(hz) });
  }
  return out;
}

function parseShowFor(raw: unknown): ShowFor {
  const s = str(raw).toLowerCase();
  if (s === "always" || s === "all") return "always";
  if (s === "never" || s === "off" || s === "none") return "never";
  return "audio";
}

export function parseSettings(raw: Record<string, unknown> | null | undefined): Settings {
  const r = raw ?? {};
  const d = DEFAULT_SETTINGS;
  let inductionEnd = clamp(num(r.inductionEnd) ?? d.inductionEnd, 0, 100);
  let wakeupStart = clamp(num(r.wakeupStart) ?? d.wakeupStart, 0, 100);
  if (wakeupStart < inductionEnd) {
    // crossed: the defaults, rather than guessing which value was meant
    inductionEnd = d.inductionEnd;
    wakeupStart = d.wakeupStart;
  }
  const tranceMarkers = typeof r.tranceMarkers === "string" && r.tranceMarkers.trim() !== "" ? parseList(r.tranceMarkers) : d.tranceMarkers;
  const wakeupMarkers = typeof r.wakeupMarkers === "string" && r.wakeupMarkers.trim() !== "" ? parseList(r.wakeupMarkers) : d.wakeupMarkers;
  return {
    showFor: parseShowFor(r.showFor),
    visual: str(r.visual).toLowerCase() || d.visual,
    inductionHz: parseHzRange(r.inductionHz) ?? d.inductionHz,
    tranceHz: parseHzRange(r.tranceHz) ?? d.tranceHz,
    wakeupHz: parseHzRange(r.wakeupHz) ?? d.wakeupHz,
    inductionEnd,
    wakeupStart,
    tranceMarkers,
    wakeupMarkers,
    pulseCurve: parsePulseCurve(r.pulseCurve),
    pulseBrightness: clamp(num(r.pulseBrightness) ?? d.pulseBrightness, 0, BRIGHTNESS_MAX),
    keywords: parseList(r.keywords),
    captionLang: str(r.captionLang),
    keywordDelayMs: clamp(num(r.keywordDelayMs) ?? d.keywordDelayMs, 0, KEYWORD_DELAY_MAX_MS),
    keywordHoldMs: clamp(num(r.keywordHoldMs) ?? d.keywordHoldMs, KEYWORD_HOLD_MIN_MS, KEYWORD_HOLD_MAX_MS),
    stereo: parseStereoSettings(r),
    vrStats: r.vrStats === true || r.vrStats === "true",
  };
}

/** pulseBrightness % -> the frame's brightnessDepth (0..0.1) */
export function brightnessDepth(s: Pick<Settings, "pulseBrightness">): number {
  return clamp(s.pulseBrightness, 0, BRIGHTNESS_MAX) / 100;
}
