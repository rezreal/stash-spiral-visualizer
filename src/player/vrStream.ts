// The visuals as a real video, for a headset browser's own video player.
//
// Headset players (the Pico browser's fullscreen player) only put the frames
// of the <video> element itself into their 3D side-by-side / 180° modes, not
// the page drawn over it - and an audio-only scene's video has no frames, so
// switching the player to 3D freezes and falls back to 2D. Here the renderer's
// canvas plus the keyword is composited onto a 2D canvas every frame, that
// canvas becomes a live MediaStream (captureStream), and a muted <video>
// playing the stream goes fullscreen. The headset player then gets real
// frames to split into eyes. The scene's own element keeps playing the sound;
// play/pause in the headset player is passed on to it.
//
// Untested on a headset: whether a given player accepts a MediaStream video
// in its 3D modes is up to the player.

import { keywordPlacements, STEREO_DEFAULTS, type KeywordPlacement, type StereoSettings } from "../render/stereo.ts";

export interface StreamSize {
  width: number;
  height: number;
}

/**
 * The stream's frame size for a stereo layout: 16:9 for a flat picture and
 * half SBS (each eye stretched back by the player), 32:9 for full SBS (two
 * 16:9 eyes), 2:1 for 180° (two square 180° x 180° eyes).
 */
export function streamSize(s: StereoSettings | undefined): StreamSize {
  if (!s || s.mode === "off") return { width: 1920, height: 1080 };
  if (s.mode === "sbs180") return { width: 2048, height: 1024 };
  if (s.squeeze === "full") return { width: 2560, height: 720 };
  return { width: 1920, height: 1080 };
}

export const RENDER_SCALE_START = 0.7;
export const RENDER_SCALE_MIN = 0.5;

/**
 * The share of the stream's size the visuals render at (drawImage scales
 * them up): headset GPUs can't raymarch a full stream frame and encode it at
 * 60 fps. Starts at RENDER_SCALE_START, steps down while frames take longer
 * than ~1/45 s and back up while they are quick, at most every 2 seconds.
 */
export interface RenderScale {
  value(): number;
  /** one frame's duration; returns the new scale when it changed */
  update(dtSec: number, nowSec: number): number | undefined;
}

export function createRenderScale(start = RENDER_SCALE_START): RenderScale {
  let scale = start;
  let avg = 1 / 60;
  let changedAt = -Infinity;
  let frames = 0;
  return {
    value: () => scale,
    update(dt, now) {
      // skip pauses (tab hidden, debugger) and the first frames after a change
      if (!(dt > 0) || dt > 0.25) return undefined;
      avg += (dt - avg) * 0.1;
      frames++;
      if (frames < 30 || now - changedAt < 2) return undefined;
      let next = scale;
      if (avg > 1 / 45) next = Math.max(RENDER_SCALE_MIN, scale * 0.85);
      else if (avg < 1 / 57) next = Math.min(1, scale * 1.1);
      if (Math.abs(next - scale) < 0.01) return undefined;
      scale = Math.round(next * 100) / 100;
      changedAt = now;
      frames = 0;
      return scale;
    },
  };
}

/** the keyword placements on the stream's frame */
export function streamPlacements(s: StereoSettings | undefined, size: StreamSize): KeywordPlacement[] {
  return keywordPlacements(s ?? STEREO_DEFAULTS, size.width, size.height);
}

export interface KeywordFrame {
  text: string;
  opacity: number;
  scale: number;
}

/** the 2D calls compositing uses (a fake implements it in tests) */
export type Ctx2D = Pick<
  CanvasRenderingContext2D,
  | "drawImage"
  | "fillRect"
  | "fillText"
  | "save"
  | "restore"
  | "translate"
  | "scale"
  | "fillStyle"
  | "font"
  | "textAlign"
  | "textBaseline"
  | "globalAlpha"
  | "shadowColor"
  | "shadowBlur"
>;

/** one stream frame: the visuals scaled to fill, then the keyword per eye */
export function composite(
  ctx: Ctx2D,
  source: CanvasImageSource | undefined,
  size: StreamSize,
  keyword: KeywordFrame | undefined,
  placements: readonly KeywordPlacement[],
  stats?: string,
): void {
  const { width, height } = size;
  ctx.globalAlpha = 1;
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, width, height);
  if (source) ctx.drawImage(source, 0, 0, width, height);
  if (stats) drawStats(ctx, stats, placements, size);
  if (!keyword || keyword.text === "" || !(keyword.opacity > 0)) return;
  for (const p of placements) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, keyword.opacity);
    ctx.translate(p.x, p.y);
    ctx.scale(p.scaleX * keyword.scale, keyword.scale);
    ctx.font = `600 ${Math.round(p.fontPx)}px system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.shadowColor = "rgba(0, 0, 0, 0.85)";
    ctx.shadowBlur = p.fontPx * 0.3;
    ctx.fillStyle = "#fff";
    ctx.fillText(keyword.text, 0, 0);
    ctx.restore();
  }
}

/** the vrStats line, low in the view of each eye (both eyes get it, so it fuses) */
function drawStats(ctx: Ctx2D, text: string, placements: readonly KeywordPlacement[], size: StreamSize): void {
  const px = Math.round(size.height * 0.03);
  const eyes = placements.length > 0 ? placements : [{ x: size.width / 2, y: 0, fontPx: px, scaleX: 1 }];
  for (const p of eyes) {
    ctx.save();
    ctx.translate(p.x, size.height * 0.72);
    ctx.scale(p.scaleX, 1);
    ctx.font = `600 ${px}px ui-monospace, monospace`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "rgba(0, 0, 0, 0.6)";
    ctx.fillRect(-px * 7, -px * 0.75, px * 14, px * 1.5);
    ctx.fillStyle = "#9f9";
    ctx.fillText(text, 0, 0);
    ctx.restore();
  }
}

/** "52 fps · 70 % · 2048x1024" */
export function statsLine(fps: number, scale: number, size: StreamSize): string {
  return `${Math.round(fps)} fps · ${Math.round(scale * 100)} % · ${size.width}x${size.height}`;
}

export interface VrStream {
  size(): StreamSize;
  /** a new frame shape (the stereo layout changed); the stream keeps running */
  resize(size: StreamSize): void;
  /** call right after the renderer drew (a WebGL canvas is only readable until the frame ends) */
  draw(source: CanvasImageSource | undefined, keyword: KeywordFrame | undefined, placements: readonly KeywordPlacement[], stats?: string): void;
  stop(): void;
}

export interface VrStreamOptions {
  doc: Document;
  size: StreamSize;
  /** the stream ended (fullscreen left, or it could not start) */
  onEnd(): void;
  /** the headset player's play / pause */
  onPlay(): void;
  onPause(): void;
}

type CaptureCanvas = HTMLCanvasElement & { captureStream?(fps?: number): MediaStream };
type FsVideo = HTMLVideoElement & { webkitEnterFullscreen?(): void };

/** whether this browser can stream a canvas into a video */
export function canStream(doc: Document): boolean {
  const c = doc.createElement("canvas") as CaptureCanvas;
  return typeof c.captureStream === "function";
}

/**
 * Starts the stream and asks for fullscreen on its video: call it from a
 * click (fullscreen needs a user gesture). Throws when the browser can't
 * capture a canvas.
 */
export function startVrStream(o: VrStreamOptions): VrStream {
  const { doc } = o;
  let size = o.size;
  const canvas = doc.createElement("canvas") as CaptureCanvas;
  canvas.width = size.width;
  canvas.height = size.height;
  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx || typeof canvas.captureStream !== "function") throw new Error("Spiral: this browser can't stream a canvas");
  composite(ctx, undefined, size, undefined, []);
  const stream = canvas.captureStream(60);

  const video = doc.createElement("video") as FsVideo;
  video.className = "spiralviz-vr-video";
  video.muted = true;
  video.playsInline = true;
  video.autoplay = true;
  video.srcObject = stream;
  // inside the current fullscreen element (stash's player) if there is one: a
  // descendant may always take over fullscreen
  const parent = doc.fullscreenElement ?? doc.body;
  parent.appendChild(video);

  let stopped = false;
  let wasFullscreen = false;
  const onPlay = () => o.onPlay();
  const onPause = () => o.onPause();
  const onFs = () => {
    if (doc.fullscreenElement === video) wasFullscreen = true;
    else if (wasFullscreen) end();
  };

  function end(): void {
    if (stopped) return;
    stopped = true;
    // listeners off first: removing a playing video fires pause, which must not pause the scene
    video.removeEventListener("play", onPlay);
    video.removeEventListener("pause", onPause);
    doc.removeEventListener("fullscreenchange", onFs);
    for (const t of stream.getTracks()) t.stop();
    video.srcObject = null;
    video.remove();
    if (doc.fullscreenElement === video) void doc.exitFullscreen?.().catch(() => undefined);
    o.onEnd();
  }

  doc.addEventListener("fullscreenchange", onFs);
  void video.play().catch(() => undefined);
  const fs = video.requestFullscreen?.();
  if (fs) {
    fs.then(
      () => {
        video.addEventListener("play", onPlay);
        video.addEventListener("pause", onPause);
      },
      (err: unknown) => {
        console.warn("[spiralviz] the VR player video could not go fullscreen", err);
        end();
      },
    );
  } else if (video.webkitEnterFullscreen) {
    video.webkitEnterFullscreen();
    video.addEventListener("webkitendfullscreen", () => end(), { once: true });
  } else {
    end();
    throw new Error("Spiral: fullscreen is not available");
  }

  return {
    size: () => size,
    resize(next) {
      if (next.width === size.width && next.height === size.height) return;
      size = next;
      canvas.width = size.width;
      canvas.height = size.height;
    },
    draw(source, keyword, placements, stats) {
      if (!stopped) composite(ctx, source, size, keyword, placements, stats);
    },
    stop: end,
  };
}
