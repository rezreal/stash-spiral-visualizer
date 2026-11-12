// Comma lists and whole-word, case-insensitive phrase matching, shared by the
// marker names (pulse curve) and the keywords (subtitles). Pure.

/** "a, b ,, c" -> ["a", "b", "c"]; also splits on semicolons and newlines; drops case-insensitive duplicates */
export function parseList(raw: unknown): string[] {
  if (typeof raw !== "string") return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const part of raw.split(/[,;\n]/)) {
    const item = part.trim().replace(/\s+/g, " ");
    if (item === "") continue;
    const key = item.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// letters, digits and the apostrophes inside words ("don't") are word characters
const WORD_CHAR = "[\\p{L}\\p{N}_]";

/**
 * A global, case-insensitive regex matching the phrase as whole words: not
 * preceded or followed by a letter or digit. Whitespace inside the phrase
 * matches any run of whitespace. Undefined for an empty phrase.
 */
export function phraseRegex(phrase: string): RegExp | undefined {
  const words = phrase.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return undefined;
  const body = words.map(escapeRegex).join("\\s+");
  return new RegExp(`(?<!${WORD_CHAR})${body}(?!${WORD_CHAR})`, "giu");
}

/** does the text contain any of the phrases as whole words */
export function containsPhrase(text: string | null | undefined, phrases: readonly string[]): boolean {
  if (!text) return false;
  for (const p of phrases) {
    const re = phraseRegex(p);
    if (re && re.test(text)) return true;
  }
  return false;
}

export interface PhraseMatch {
  /** the phrase as configured */
  phrase: string;
  /** index of the first character of the match in the text */
  start: number;
  /** index just past the last character of the match */
  end: number;
}

/**
 * Every whole-word match of the phrases in the text, in text order. A match
 * that lies inside a longer match ("deep" inside "deep sleep") is dropped.
 */
export function findPhrases(text: string, phrases: readonly string[]): PhraseMatch[] {
  const all: PhraseMatch[] = [];
  for (const phrase of phrases) {
    const re = phraseRegex(phrase);
    if (!re) continue;
    for (const m of text.matchAll(re)) {
      const start = m.index ?? 0;
      all.push({ phrase, start, end: start + m[0].length });
    }
  }
  const kept = all.filter(
    (a) => !all.some((b) => b !== a && b.start <= a.start && b.end >= a.end && b.end - b.start > a.end - a.start),
  );
  kept.sort((a, b) => a.start - b.start || a.end - b.end);
  return kept;
}
