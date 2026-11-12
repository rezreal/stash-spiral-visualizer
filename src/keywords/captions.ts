// Subtitle parsing: SubRip (.srt) and WebVTT. stash's caption route always
// answers WebVTT, but a plain .srt parses the same way here: both are blocks
// separated by blank lines with a "start --> end" timing line followed by the
// text. Styling tags (<i>, <c.x>, <00:01.000>, {\an8}) are removed, the
// lines of a cue are joined with spaces. Pure.

export interface Cue {
  /** seconds */
  start: number;
  end: number;
  text: string;
}

const TIME_RE = /^(?:(\d+):)?(\d{1,2}):(\d{1,2})(?:[.,](\d{1,3}))?$/;

/** "00:01:02,500", "01:02.5", "1:02:03.000" -> seconds; NaN when unreadable */
export function parseCueTime(raw: string): number {
  const m = TIME_RE.exec(raw.trim());
  if (!m) return Number.NaN;
  const h = m[1] !== undefined ? Number(m[1]) : 0;
  const min = Number(m[2]);
  const s = Number(m[3]);
  const frac = m[4] !== undefined ? Number(`0.${m[4]}`) : 0;
  return h * 3600 + min * 60 + s + frac;
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", nbsp: " ", quot: '"', apos: "'", lrm: "", rlm: "" };

/** strips cue markup and decodes the common entities */
export function cleanCueText(lines: readonly string[]): string {
  return lines
    .join(" ")
    .replace(/<[^>]*>/g, "")
    .replace(/\{\\[^}]*\}/g, "")
    .replace(/&(#\d+|#x[0-9a-f]+|[a-z]+);/gi, (all, e: string) => {
      const lower = e.toLowerCase();
      if (lower.startsWith("#x")) return String.fromCodePoint(parseInt(lower.slice(2), 16));
      if (lower.startsWith("#")) return String.fromCodePoint(parseInt(lower.slice(1), 10));
      return ENTITIES[lower] ?? all;
    })
    .replace(/\s+/g, " ")
    .trim();
}

/** cues sorted by start; empty and unreadable blocks are skipped */
export function parseCaptions(text: string): Cue[] {
  const blocks = text.replace(/^﻿/, "").replace(/\r\n?/g, "\n").split(/\n[ \t]*\n/);
  const cues: Cue[] = [];
  for (const block of blocks) {
    const lines = block.split("\n");
    const at = lines.findIndex((l) => l.includes("-->"));
    if (at < 0) continue; // WEBVTT header, NOTE, STYLE, REGION
    const [startRaw, rest] = lines[at].split("-->");
    const start = parseCueTime(startRaw);
    const end = parseCueTime((rest ?? "").trim().split(/\s+/)[0] ?? "");
    if (!Number.isFinite(start) || !Number.isFinite(end)) continue;
    const body = cleanCueText(lines.slice(at + 1));
    if (body === "") continue;
    cues.push({ start, end: Math.max(end, start), text: body });
  }
  return cues.sort((a, b) => a.start - b.start);
}
