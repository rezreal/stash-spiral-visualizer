// Keywords that appear once they have been spoken ("don't spoil").
//
// 1. keywordEvents: each whole-word match of a keyword in a cue gets an
//    estimated spoken moment - the cue's start plus the share of the cue's
//    duration the text up to the END of the match takes (speech runs roughly
//    evenly through a cue) - plus the delay. That is the earliest position
//    the word may show at.
// 2. createKeywordCrossing: a word shows only when playback crosses its
//    moment while playing. Seeking (a jump, either way), pausing or a stall
//    shows nothing; skipped-over words stay unseen.
// 3. createKeywordQueue: one word at a time - fade in, hold, fade out - in
//    the order they were spoken; a word that has waited longer than maxAgeMs
//    since its moment is dropped instead of showing late.
// Pure: positions in seconds, wall time in ms passed in.
import { findPhrases } from "../text/words.ts";
import type { Cue } from "./captions.ts";

export interface KeywordEvent {
  /** position (seconds) from which the word may show */
  at: number;
  /** the keyword as configured */
  text: string;
}

export function keywordEvents(cues: readonly Cue[], keywords: readonly string[], delayMs: number): KeywordEvent[] {
  if (keywords.length === 0) return [];
  const delay = Math.max(0, delayMs) / 1000;
  const out: KeywordEvent[] = [];
  for (const cue of cues) {
    const len = cue.text.length;
    if (len === 0) continue;
    for (const m of findPhrases(cue.text, keywords)) {
      const spoken = cue.start + (m.end / len) * (cue.end - cue.start);
      out.push({ at: spoken + delay, text: m.phrase });
    }
  }
  return out.sort((a, b) => a.at - b.at);
}

export interface CrossedKeyword extends KeywordEvent {
  /** seconds of position between the moment and now (>= 0) */
  lateSec: number;
}

export interface KeywordCrossing {
  /** the words whose moment playback crossed since the last update */
  update(positionSec: number, playing: boolean): CrossedKeyword[];
  /** forget the last position (a seek or a source change): nothing is crossed until the next playing update */
  seek(): void;
}

export interface CrossingOptions {
  /** a forward step larger than this between two updates is a jump, not playback */
  maxStepSec?: number;
}

export function createKeywordCrossing(events: readonly KeywordEvent[], opts: CrossingOptions = {}): KeywordCrossing {
  const maxStep = opts.maxStepSec ?? 1;
  const sorted = [...events].sort((a, b) => a.at - b.at);
  let last: number | undefined;

  /** first index with at > t */
  function after(t: number): number {
    let lo = 0;
    let hi = sorted.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (sorted[mid].at > t) hi = mid;
      else lo = mid + 1;
    }
    return lo;
  }

  return {
    update(pos, playing) {
      if (!Number.isFinite(pos)) {
        last = undefined;
        return [];
      }
      const prev = last;
      last = pos;
      if (!playing || prev === undefined) return [];
      const step = pos - prev;
      if (step <= 0 || step > maxStep) return [];
      const out: CrossedKeyword[] = [];
      for (let i = after(prev); i < sorted.length && sorted[i].at <= pos; i++) {
        out.push({ ...sorted[i], lateSec: pos - sorted[i].at });
      }
      return out;
    },
    seek() {
      last = undefined;
    },
  };
}

export interface KeywordView {
  text: string;
  /** 0..1 */
  opacity: number;
  /** 0..1 progress of the fade-in (1 after it) - for an optional scale-in */
  enter: number;
}

export interface KeywordQueue {
  /** a word that became due at wall time dueMs */
  push(text: string, dueMs: number): void;
  /** what to show at wall time nowMs */
  tick(nowMs: number): KeywordView | null;
  clear(): void;
  readonly pending: number;
}

export interface QueueOptions {
  fadeInMs?: number;
  holdMs?: number;
  fadeOutMs?: number;
  /** a word that would start showing later than this after it was due is dropped */
  maxAgeMs?: number;
}

export const FADE_IN_MS = 250;
export const FADE_OUT_MS = 600;
export const MAX_AGE_MS = 2000;

export function createKeywordQueue(opts: QueueOptions = {}): KeywordQueue {
  const fadeIn = opts.fadeInMs ?? FADE_IN_MS;
  const hold = opts.holdMs ?? 900;
  const fadeOut = opts.fadeOutMs ?? FADE_OUT_MS;
  const maxAge = opts.maxAgeMs ?? MAX_AGE_MS;
  const total = fadeIn + hold + fadeOut;
  const queue: { text: string; dueMs: number }[] = [];
  let current: { text: string; startMs: number } | null = null;

  return {
    push(text, dueMs) {
      queue.push({ text, dueMs });
    },
    tick(now) {
      if (current && now - current.startMs >= total) current = null;
      while (!current && queue.length > 0) {
        const next = queue.shift()!;
        if (now - next.dueMs > maxAge) continue; // stale
        current = { text: next.text, startMs: now };
      }
      if (!current) return null;
      const t = now - current.startMs;
      let opacity: number;
      if (t < fadeIn) opacity = fadeIn > 0 ? t / fadeIn : 1;
      else if (t < fadeIn + hold) opacity = 1;
      else opacity = fadeOut > 0 ? Math.max(0, 1 - (t - fadeIn - hold) / fadeOut) : 0;
      return { text: current.text, opacity, enter: fadeIn > 0 ? Math.min(1, t / fadeIn) : 1 };
    },
    clear() {
      queue.length = 0;
      current = null;
    },
    get pending() {
      return queue.length;
    },
  };
}
