# Spiral Visualizer

A **UI-only** [stash](https://github.com/stashapp/stash) plugin (v0.31.0) for
**audio-only scenes**: mp3/m4a sessions (hypnosis, guided relaxation) that
stash plays in its normal scene player, where they show a black frame. The
plugin draws visuals over the player instead:

- **hypnotic spirals** in eleven models (default) that blend into each other
  and pull you into an endless fall,
  or **MilkDrop presets** via Butterchurn,
- pulsing at an **entrainment rate that follows the session's arc**:
  induction → trance → wake-up,
- reacting to the **audio** (loudness, bass, mid, treble),
- with **your own keywords** from the scene's subtitles fading in at the
  centre once the voice has said them,
- optionally in **side-by-side 3D** for a VR headset's video player (Pico,
  Quest browsers), with real depth.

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
- The **visual's name** - click to switch to the next one: all spiral
  models in turn (each blends into the next), then MilkDrop and the Rings
  fallback. The pick is remembered in this browser (localStorage), per
  scene: a scene you picked for starts with its pick, any other scene with
  your latest pick, and the `visual` setting applies until you first pick.
- **VR player** - the visuals as a fullscreen 180° 3D video for the
  headset's own player (the page itself is always 2D). Shown on a headset
  browser (immersive VR supported) or when the `stereo` setting is set; see
  [3D in a VR headset](#3d-in-a-vr-headset).

The control steps down out of the way when one of stash's notices would
cover it: its toasts, and the interactive (Handy) status it draws in the
player's top-left corner ("Handy not connected" and the like).
- The **phase and rate**, e.g. `Trance · 5.6 Hz`.

## Spiral models

Pick one with `spiralModel` (name or label, any case) or click through them
with the control. Every model is drawn in 3D (the depth shows in stereo):

| Model | Label | Look | Geometry |
| --- | --- | --- | --- |
| `classic` | Classic | two logarithmic arms, black and off-white: an endless fall | funnel |
| `archimedean` | Archimedean | the original evenly spaced arms, a steady outward flow | funnel |
| `log` | Vortex | many logarithmic arms, ocean blues, falling like the classic | funnel |
| `rings` | Ripples | rings spaced by scale, endlessly opening from the centre, calm blues | funnel |
| `star` | Star | logarithmic arms along polygons that twist with depth (`spiralSides`) | funnel |
| `sunflower` | Sunflower | Fibonacci dots (13/21 parastichies) streaming outward | funnel |
| `checker` | Op-art tunnel | checkerboard on the walls of a tube you glide through | tunnel |
| `tunnel` | Wormhole | spiral stripes on a slowly breathing tube | tunnel |
| `droste` | Droste | Escher-style twisted nested squares, an endless zoom | funnel |
| `kaleido` | Kaleidoscope | mirrored wedges (`spiralSides`), rosettes that morph | funnel |
| `nebula` | Nebula | soft swirling veils you fly through, with far specks | layers |

Each model has its own default arms, twist, sides, speed, palette and
style; whatever you set in the spiral settings applies to **every** model,
whatever you leave empty stays the model's own.

**Palettes** (`spiralPalette`): `classic` (black / off-white), `calm`
(deep blues), `contrast` (black / white), `mono` (soft greys), `ember`,
`ocean`, `violet`, or your own list of hex colours (`"#102030,#80c0ff"`).
The older `spiralColors` still works; `spiralPalette` wins when both are
set.

**Falling in.** By default (`spiralFlow` = `fall`) every model streams
outward from its centre, the optical flow of moving forward into it. The
spirals (Classic, Vortex, Star, Ripples), the dots and the Droste squares
are self-similar - every ring looks like a smaller copy of the one outside
it - so they zoom toward the centre and twist **forever** without running
out: an endless fall into the spiral. The tunnels glide toward you, the
nebula's veils fly past. The Archimedean model keeps the old even arms,
which only slide outward as they turn. `pull` reverses it (the arms
slide into the centre). `spiralWell` (0-100 %, default 50) bends the flat
models into a funnel even in 2D, so the centre recedes and darkens and the
eye falls toward it; 0 is flat.

**Following the session.** The turn follows the session's arc like the
pulse does: its pace tracks the pulse rate (faster at the alpha-ish start
and the wake-up, slower in the theta trance) and settles a further quarter
as the induction deepens. On top, a **sway**: the speed swells and ebbs at
breathing pace (six times a minute) - strongly at the start of the
induction, a rocking that draws the eye in, fading to a faint breath in the
trance and gone in the wake-up, which turns steadily and briskly back up.
Changes are smoothed over seconds, so phase changes and seeks never jerk;
calm and reduced motion still the sway. `spiralSteady` turns it off (one
steady speed).

**Focus.** `spiralFocus` (0-100 %, default 35) softens the periphery: the
same filter that anti-aliases the bands widens toward the edges, so only the
centre stays sharp. 0 keeps everything crisp.

**Transitions.** Switching models crossfades over `spiralCrossfade` seconds
(default 3): the new model opens from the centre outward, as if you fell
through the old one. `spiralCycleSec` (default 0 = off, at least 10) moves
on to the next model by itself after that much playing time, through
`spiralCycle` (comma-separated models, default all), e.g. `"classic,
tunnel, nebula"`.

## 3D in a VR headset

Headset browsers (Pico, Quest) can show a fullscreen video side by side in
3D: the left half of the picture to the left eye, the right half to the
right eye. Their 3D modes only use the frames of the `<video>` element
itself, not what the page draws over it - and an audio-only scene's video
has none (switching stash's own fullscreen player to 3D freezes and falls
back to 2D). So the plugin plays the visuals as a video of their own:

1. In stash, open the scene and press play (or use stash-webxr's **Play in
   VR**, which opens the VR player for you).
2. Click **VR player**: the spiral (with the keywords) becomes a live
   fullscreen 180° 3D video (a `captureStream` of the visuals, muted; the
   scene's own element keeps playing the sound, and play/pause in the
   headset player is passed on to it).
3. In the headset player's video settings pick **180° 3D** (or **3D side by
   side** if `stereo` is `sbs`).

Leaving fullscreen ends the VR player. The page itself always shows the 2D
picture; the page can't tell what mode the headset player is in, so pick the
matching one there.

On the Pico the player accepts the stream in its 3D modes. **180° 3D** is
the one to use: it fills your view, while side by side is a flat screen
floating in front of you and the spiral looks small on it. The headset
player shows the stream's time as `0:NaN:NaN` (a live stream has no
length); seek with stash's own controls.

The VR player renders the visuals at 50-100% of the stream's size
(1920x1080 for side by side, 2048x1024 for 180°) and scales them up,
adjusting every few seconds to keep about 45-60 frames per second. Turn on
`vrStats` to see the frame rate and render size in the video: below ~40 fps
at 50 % the headset can't keep up; a high frame rate with a slow-looking
spiral is the motion itself (calm trance pace, see "Following the session").

Layouts (`stereo`):

- **`sbs180`** (default): each half is a 180° equirectangular view; the
  spiral surrounds you as a dome ahead, tunnels run past you, the surround
  fades to black beyond ~70°.
- **`sbs`**: a flat 3D screen. The spiral's surface sits at screen depth,
  its funnel or tunnel recedes behind it, keywords float in front.
- **`stereoSqueeze`**: `half` (default) for players that stretch each half
  back to full width (what headset browsers do: half-SBS); `full` for a
  player that shows each half at its own aspect.
- **`stereoDepth`**: 0-2, default 1 (natural 64 mm eye separation); lower it
  if the depth is uncomfortable, 0 is flat.

Comfort: in stereo all motion runs at 85 % (turning and travelling depth
fields are what make people queasy in a headset), and the photosensitivity
limits below apply unchanged. Only the spiral draws in 3D; MilkDrop and the
Rings fallback stay flat (their VR player video is 2D).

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
  (zoom or speed wobbling at 5-10 Hz reads as vibration). Model changes
  are slow crossfades between pictures of similar overall brightness; in
  stereo all motion is slowed further.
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
| `visual` | STRING | `spiral` | `spiral`, `butterchurn`, or a spiral model (`tunnel`, `spiral/nebula`); unknown or failing → the next one |
| `inductionHz` | STRING | `10-6` | induction rate, start-end Hz |
| `tranceHz` | STRING | `6-5` | trance rate |
| `wakeupHz` | STRING | `5-12` | wake-up rate |
| `inductionEnd` | NUMBER | 15 | % of the track where the trance starts |
| `wakeupStart` | NUMBER | 85 | % of the track where the wake-up starts |
| `tranceMarkers` | STRING | `trance, deepener, deepening, deepen` | marker words for the trance start |
| `wakeupMarkers` | STRING | `wakeup, wake up, wake-up, awakening, emerge, emergence, count up` | marker words for the wake-up start |
| `pulseCurve` | STRING | – | explicit `time:Hz` points, replaces the phases |
| `pulseBrightness` | NUMBER | 8 | 0-10 %, sine brightness modulation |
| `keywords` | STRING | – | words/phrases to show once spoken |
| `captionLang` | STRING | first | subtitle language for the keywords |
| `keywordDelayMs` | NUMBER | 300 | delay after the estimated spoken moment (0-5000) |
| `keywordHoldMs` | NUMBER | 900 | full-opacity time of a keyword (200-10000) |
| `spiralModel` | STRING | `classic` | spiral model, see [Spiral models](#spiral-models) |
| `spiralArms` | NUMBER | per model | spiral: number of arms (1-12) |
| `spiralTwist` | NUMBER | per model | spiral: how tightly the arms wind (0-40) |
| `spiralSides` | NUMBER | per model | spiral: polygon sides / mirror wedges (3-12) |
| `spiralSpeed` | NUMBER | per model | spiral: rotations per minute (0-120) |
| `spiralPalette` | STRING | per model | spiral: a palette name or hex colours |
| `spiralColors` | STRING | – | spiral: hex colours (older; `spiralPalette` wins) |
| `spiralStyle` | STRING | per model | spiral: `classic`, `colour` or `glow` |
| `spiralFlow` | STRING | `fall` | spiral: `fall` (stream outward, as if falling in) or `pull` |
| `spiralWell` | NUMBER | 50 | spiral: 0-100 %, funnel depth and darker centre |
| `spiralFocus` | NUMBER | 35 | spiral: 0-100 %, softness of the edges |
| `spiralSteady` | BOOLEAN | off | spiral: one steady speed instead of following the session phases |
| `spiralCrossfade` | NUMBER | 3 | spiral: seconds to blend between models (0-10) |
| `spiralCycleSec` | NUMBER | 0 | spiral: seconds per model when cycling by itself, 0 = off (min 10) |
| `spiralCycle` | STRING | all | spiral: models to cycle through, comma-separated |
| `stereo` | STRING | `sbs180` | VR player layout: `sbs180` or `sbs`; setting it shows the VR player button everywhere |
| `stereoSqueeze` | STRING | `half` | `half` (stretched halves) or `full` |
| `stereoDepth` | NUMBER | 1 | 0-2, eye separation |
| `vrStats` | BOOLEAN | off | frame rate / render size readout in the VR player video |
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
  //   pulseHz: number | null (rounded to 0.1), renderer: "spiral" | ... | null,
  //   vr: boolean (the VR player video is showing) }
});
```

Dispatched whenever it changes; changes of `pulseHz` alone at most once per
second (the latest value is always delivered).

**API** - `window.stashSpiralViz`:

```js
window.stashSpiralViz.version   // 2 (1 before 0.4.0: no startVr)
window.stashSpiralViz.status()  // the status object above
window.stashSpiralViz.startVr({ stereo: "sbs" })  // true when the VR player started
window.stashSpiralViz.stopVr()
```

`startVr(opts?)` opens the [VR player](#3d-in-a-vr-headset) as if its button
had been clicked: the visuals as a fullscreen video for the headset's own
3D modes. `stereo` (`"sbs180"`, `"sbs"` or `"off"` for a 2D video;
default: the `stereo` setting, else 180°) picks the layout. Call it inside a user gesture (a click), since it
requests fullscreen. It returns `false` when no visuals are showing
(`status().active` is false), the browser can't stream a canvas or the
fullscreen request is refused right away; fall back to your own fullscreen
then. stash-webxr's **Play in VR** uses it for audio-only scenes.

## Renderers

A renderer implements `src/render/types.ts`: the core owns the canvas, the
clock and the audio graph and hands the renderer a `VisualFrame` every
animation frame (time, playing, `pulseHz`, `pulsePhase`, level/bass/mid/
treble, `calm`, `reducedMotion`, `brightnessDepth` ≤ 0.1). The list lives in
`src/render/factories.ts`. Frames run only while the visuals are on and the
tab is visible (the audio keeps playing); the canvas follows the player's
size with the device pixel ratio capped at 2.

A factory may offer **variants** (the spiral's models) that the control
cycles through without a remount (`Renderer.setVariant`, `variant()`), and
may declare `stereo: true` to receive the side-by-side layout in
`frame.view`. The spiral draws each eye through one entry point
(`drawEye` in `src/render/spiral/renderer.ts`) from a per-pixel ray, so a
WebXR caller that has a view and projection matrix per eye needs only one
more ray mode there.

## License

AGPL-3.0-only.
