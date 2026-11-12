# Spiral Visualizer

A **UI-only** [stash](https://github.com/stashapp/stash) plugin (v0.31.0) for
**audio-only scenes**: mp3/m4a sessions (hypnosis, guided relaxation) that
stash plays in its normal scene player, where they show a black frame. The
plugin draws visuals over the player instead:

- a **hypnotic spiral** (default) or **MilkDrop presets** via Butterchurn,
- pulsing at an **entrainment rate that follows the session's arc**:
  induction → trance → wake-up,
- reacting to the **audio** (loudness, bass, mid, treble),
- with **your own keywords** from the scene's subtitles fading in at the
  centre once the voice has said them.

Nothing leaves the browser; no server-side component.

## Install

**From the Plugin Manager**: Settings › Plugins › Available Plugins › Add
Source, with the source URL

    https://rezreal.github.io/stash-spiral-visualizer/index.yml

then install Spiral Visualizer from that source.

**Manually**: copy `spiralviz.yml`, `spiralviz.js`, `spiralviz.css` and the
`assets/` folder (the MilkDrop presets) into a `spiralviz` folder in stash's
`plugins` directory and reload plugins.

Open an audio-only scene and press play.

Build from source: `npm install`, then `npm run check` (type check, tests,
bundle) or `./build.sh` for the package source in `dist/`. Every push to
`main` tests, builds and publishes it to GitHub Pages
(`.github/workflows/release.yml`).

## When it shows

`showFor` decides: **audio** (default) shows the visuals only for scenes
whose first file has no video stream. Stash's ffprobe scan skips cover art,
so for such a file it stores width = height = 0 and an empty video codec;
either counts. **always** draws over every scene, **never** turns the
plugin off.

The overlay sits inside the video.js player, above the video and its
poster but **below** subtitles, the big play button and the control bar,
which all stay visible and clickable. It doesn't take clicks itself (a click
on the visuals still plays/pauses), and it stays in fullscreen.

### The control

Top-left of the player, fading out after 3 s without mouse movement over the
player (it stays while hovered or focused):

- **Visuals** on/off - for the rest of the page view (until reload).
- The **visual's name** - click to switch to the next one (page view).
- The **phase and rate**, e.g. `Trance · 5.6 Hz`.

## The pulse curve

The pulse rate (Hz) is a function of the position in the track:

```
Hz
12 |                                                        ___/
10 |\                                                   ___/
   | \__                                            ___/
 6 |    \______________                          __/
 5 |                   ‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾
   +----+-------------------------------------+------------+--> position
   0   15 %  trance                          85 %  wake-up   100 %
```

- **Induction** from the start to `inductionEnd` (15 %): `inductionHz`
  "10-6" - from 10 Hz down to 6 Hz.
- **Trance** up to `wakeupStart` (85 %): `tranceHz` "6-5".
- **Wake-up** to the end: `wakeupHz` "5-12".

Within each phase the rate glides from the first to the second value with
cosine easing (no corners). Rates are kept within 0.5-40 Hz. A single number
("6") keeps a phase steady. If a phase ends at a different rate than the
next starts, the rate steps there; the phase never jumps.

**Markers override the percentages.** The first scene marker whose title or
primary tag contains one of `tranceMarkers` (default "trance, deepener,
deepening, deepen") as a whole word, in any case, is where the trance
starts. The first marker matching `wakeupMarkers` (default "wakeup, wake up,
wake-up, awakening, emerge, emergence, count up") **after** the trance start
is where the wake-up starts. Without a wake-up marker the percentage applies,
but never before the trance start.

**Explicit curve** (`pulseCurve`, advanced) replaces all of that:
`"0%:10, 15%:6, 85%:5, 100%:12"`. Points are `time:Hz`, the time in percent
of the track or in seconds / `m:ss` / `h:mm:ss` (`"1:30:6"` = 6 Hz at
1:30). The rate eases between points and stays flat before the first and
after the last.

The track length comes from the player (falling back to the file's
duration). Without any, the rate is the trance's start rate.

**Pulse phase.** Renderers get `pulsePhase`, the integral of the rate over
the position (cycles), computed analytically. It advances only while the
position does, and after a seek it is exactly what playing up to that
position would have given.

## Keywords ("don't spoil")

Set `keywords` to comma-separated words or phrases, e.g.
`"sleep, deeper, let go"`. The plugin reads the scene's subtitles (from
stash's `/scene/{id}/caption?lang=&type=` route, relative to stash's base
URL; `captionLang` picks the language, default the first subtitle file;
`.srt` and `.vtt` both work) and finds whole-word, case-insensitive matches.

- **When.** A match's spoken moment is estimated as
  `cue start + (position of the END of the match in the line / line length)
  × cue duration`, and the word may show from that moment plus
  `keywordDelayMs` (300 ms) - **never earlier**.
- **Only when heard.** A word shows only if playback crosses its moment
  while playing. Seeking forwards skips words (nothing pops up for the part
  you jumped over), seeking backwards shows nothing until playback crosses a
  word again, paused scrubbing shows nothing.
- **How.** Big, white, centred with a soft shadow, sized to the player: fade
  in 250 ms, hold `keywordHoldMs` (900 ms), fade out 600 ms. One at a time,
  in the order spoken; a word that would start more than 2 s after its
  moment is dropped. With reduced motion there is no scale-in.

Keywords are drawn by the plugin above the visuals, not by the renderers.
Empty `keywords` turns the feature off (no subtitles are fetched).

## Photosensitivity

The visuals are designed not to flash:

- The spiral turns **slowly and steadily**; the pulse does not move it
  (zoom or speed wobbling at 5-10 Hz reads as vibration).
- The pulse is a **brightness sine**, by at most `pulseBrightness` %
  (default 8, capped at **10 %**, under the WCAG general-flash threshold of a
  10 % luminance change) - never a hard flash or an on/off change. 0 removes
  it entirely.
- The audio does not drive the brightness of the placeholder visual; the
  renderers get a smoothed, normalised level.
- With the system's **reduce motion** setting (`prefers-reduced-motion`),
  renderers are told so (`frame.reducedMotion`) and calm their motion; the
  keyword layer drops its scale animation.
- Other plugins can only make the visuals **calmer**, never more intense
  (see the hook below).

If anything feels uncomfortable, turn the visuals off with the control or
set `showFor` to `never`.

## Settings

Settings › Plugins › Spiral Visualizer. All optional; missing, empty or
invalid values use the default, numbers are clamped.

| Setting | Type | Default | Meaning |
| --- | --- | --- | --- |
| `showFor` | STRING | `audio` | `audio`, `always` or `never` |
| `visual` | STRING | `spiral` | `spiral` or `butterchurn`; unknown or failing → the next one |
| `inductionHz` | STRING | `10-6` | induction rate, start-end Hz |
| `tranceHz` | STRING | `6-5` | trance rate |
| `wakeupHz` | STRING | `5-12` | wake-up rate |
| `inductionEnd` | NUMBER | 15 | % of the track where the trance starts |
| `wakeupStart` | NUMBER | 85 | % of the track where the wake-up starts |
| `tranceMarkers` | STRING | `trance, deepener, deepening, deepen` | marker words for the trance start |
| `wakeupMarkers` | STRING | `wakeup, wake up, wake-up, awakening, emerge, emergence, count up` | marker words for the wake-up start |
| `pulseCurve` | STRING | – | explicit `time:Hz` points, replaces the phases |
| `pulseBrightness` | NUMBER | 4 | 0-10 %, sine brightness modulation |
| `keywords` | STRING | – | words/phrases to show once spoken |
| `captionLang` | STRING | first | subtitle language for the keywords |
| `keywordDelayMs` | NUMBER | 300 | delay after the estimated spoken moment (0-5000) |
| `keywordHoldMs` | NUMBER | 900 | full-opacity time of a keyword (200-10000) |
| `spiralArms` | NUMBER | 2 | spiral: number of arms |
| `spiralTwist` | NUMBER | 6 | spiral: how tightly the arms wind |
| `spiralSpeed` | NUMBER | 12 | spiral: rotations per minute |
| `spiralColors` | STRING | `#000000,#f2f2f2` | spiral: two or more hex colours |
| `spiralStyle` | STRING | `classic` | spiral: `classic`, `colour` or `glow` |
| `butterchurnPresets` | STRING | – | Butterchurn: restrict to these preset names |
| `butterchurnCycleSec` | NUMBER | 60 | Butterchurn: seconds per preset, 0 = no cycling |

## Audio

The scene's `<video>` element is routed through Web Audio
(`createMediaElementSource`) into an analyser **and** the speakers. Because
that routing can't be undone and a suspended audio context is silent, the
element is routed only once the context is actually running (it is resumed
on play and on clicks on the player). If the browser doesn't allow it yet,
the sound simply plays the normal way and the visuals run without audio
analysis. Each element is routed once (cached per element; a replaced
element after a Chromecast round trip or a player re-init gets its own),
cross-origin streams without CORS are never routed (they would go silent),
and renderers only get a private branch of the audio they can't disconnect
from the speakers.

## Hook contract for other plugins

Other UI plugins (e.g. Skilltree) can calm the visuals and follow the state.

**Calm** - dispatch on `window`:

```js
window.dispatchEvent(new CustomEvent("spiralviz:calm", {
  detail: { source: "skilltree", calm: 0.6 },   // 0..1, 1 = as calm as possible
}));
window.dispatchEvent(new CustomEvent("spiralviz:calm", {
  detail: { source: "skilltree", calm: null },  // null removes the source
}));
```

Each `source` keeps one value (clamped to 0..1). The effective calm is the
**largest** of all sources (0 when none) and reaches the renderers as
`frame.calm` on the next frame. Events with a missing/empty source or a
non-numeric calm are ignored.

**Status** - listen on `window`:

```js
window.addEventListener("spiralviz:status", (e) => {
  const s = e.detail;
  // { active: boolean, sceneId: string | null,
  //   pulseHz: number | null (rounded to 0.1), renderer: "spiral" | ... | null }
});
```

Dispatched whenever it changes; changes of `pulseHz` alone at most once per
second (the latest value is always delivered).

**API** - `window.stashSpiralViz`:

```js
window.stashSpiralViz.version   // 1
window.stashSpiralViz.status()  // the status object above
```

## Renderers

A renderer implements `src/render/types.ts`: the core owns the canvas, the
clock and the audio graph and hands the renderer a `VisualFrame` every
animation frame (time, playing, `pulseHz`, `pulsePhase`, level/bass/mid/
treble, `calm`, `reducedMotion`, `brightnessDepth` ≤ 0.1). The list lives in
`src/render/factories.ts`. Frames run only while the visuals are on and the
tab is visible (the audio keeps playing); the canvas follows the player's
size with the device pixel ratio capped at 2.

## License

AGPL-3.0-only.
