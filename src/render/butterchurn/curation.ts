// Which MilkDrop presets ship in the Butterchurn chunk.
//
// butterchurn-presets has ~1750 converted presets; bundling them all would
// make the chunk ~12 MB, and most don't fit hypnosis sessions. The chunk only
// carries presets that look like spirals, tunnels, vortices or kaleidoscopic
// rotation. build.mjs runs curatePresets() at build time over the package's
// presets/converted/ directory (the versions are pinned, so the list is
// stable) and test/render/butterchurn/curation.test.ts checks the outcome.
//
// The rule:
//   1. Any preset from Butterchurn's own packs (main, extra, extra2, md1:
//      the ~400 presets its author ships as known to render well) whose name
//      matches THEME_KEYWORDS, plus
//   2. the HAND_PICKED presets from the full converted set: classic spiral /
//      vortex / tunnel presets that aren't in those packs,
//   3. minus any name matching EXCLUDE_KEYWORDS.
//
// Photosensitivity: MilkDrop presets can contain fast full-screen flicker,
// inversions and strobing, and Butterchurn knows nothing of our pulse limits.
// EXCLUDE_KEYWORDS drops presets whose names admit it (strobe, flash,
// flicker, seizure, epileptic, ...). That is a name filter, not a guarantee;
// the hand-picked list avoids presets known for invert/strobe effects, and
// the spiral renderer stays the default.

/** case-insensitive substrings that make a pack preset a candidate */
export const THEME_KEYWORDS = [
  "spiral",
  "tunnel",
  "vortex",
  "swirl",
  "hypno",
  "twist",
  "whirl",
  "kaleido",
  "vertigo",
  "mandala",
  "helix",
  "wormhole",
  "infinit",
  "centrifuge",
] as const;

/** case-insensitive substrings that rule a preset out, whatever else matches */
export const EXCLUDE_KEYWORDS = [
  "strobe",
  "flash",
  "flicker",
  "seizure",
  "epilep",
  "blink",
  "puls",
  "chaos",
  "glitch",
  "invert",
  "confetti",
] as const;

/** spiral / vortex / tunnel classics outside Butterchurn's packs */
export const HAND_PICKED = [
  "Geiss - Myriad Spirals",
  "Geiss - Vortex 1",
  "Geiss - Vortex 2 Painterly",
  "Geiss - Mega Swirl 3",
  "Geiss - Swirlie 1",
  "Geiss - Cycloid 1 - painterly vortex",
  "Geiss - Kaleidoscope 1",
  "Geiss - Digitunnel",
  "Geiss - Fog Tunnel",
  "Goody - Vertigo",
  "Goody - Vertigo - revisited",
  "Zylot - Spiral (Hypnotic)_Phat_Double_Spiral_Mix",
  "Krash - Swelling Spiral 2",
  "Esotic & Rozzer - Hippie Hypnotizer",
  "nil - Vortex of Vortices",
  "Rovastar - Jester′s Surreal Tornado (Further Vortex Mix)",
  "Rovastar - Fractopia (Galaxy Swirl Mix)",
  "Unchained - Furious Spirals (Remix) Steady",
  "Stahlregen - Spiral Beats (Fluctuating Flowers)",
  "stahlregen - spiral (hundertwasser 2 - painterly)",
  "bdrv al Telek - spirality",
  "martin - infinity",
  "Aderrasi - Kevlar Tunnel",
  "Fvese - The Tunnel (Final Stage Mix)",
  "Phat_Eo.S. Eyes_spiral_mix",
  "Rozzor & Esotic - PPL (NWI) Mandala Chill Color Reactive",
  "shifter - mandala",
  "flexi - what to do with the inside of a torus [easily customizable moebius spiral template]",
  "martin - the forge of isengard [flexi′s moebius transformation vs. logarithmic spiral mix]",
  "cope + flexi - mother-of-whirl [composition from fractopia]",
] as const;

/** case-insensitive, locale-independent (the build must not depend on the machine) */
export function compareNames(a: string, b: string): number {
  const x = a.toLowerCase();
  const y = b.toLowerCase();
  return x < y ? -1 : x > y ? 1 : a < b ? -1 : a > b ? 1 : 0;
}

function matchesAny(name: string, keywords: readonly string[]): boolean {
  const lower = name.toLowerCase();
  return keywords.some((k) => lower.includes(k));
}

export function isExcluded(name: string): boolean {
  return matchesAny(name, EXCLUDE_KEYWORDS);
}

/**
 * The curated preset names, sorted (case-insensitive).
 * @param available every preset name in presets/converted/
 * @param packNames names in Butterchurn's own preset packs
 */
export function curatePresets(available: Iterable<string>, packNames: Iterable<string>): string[] {
  const all = new Set(available);
  const picked = new Set<string>();
  for (const name of packNames) {
    if (all.has(name) && matchesAny(name, THEME_KEYWORDS)) picked.add(name);
  }
  for (const name of HAND_PICKED) {
    if (all.has(name)) picked.add(name);
  }
  return [...picked]
    .filter((name) => !isExcluded(name))
    .sort(compareNames);
}
