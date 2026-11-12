// The parts of stash's scene data (GQL SceneDataFragment, what ScenePlayer
// gets as props.scene) the plugin reads, and decisions on them. Pure.
//
// Field names verified against stash v0.31.0:
// - graphql/data/scene.graphql (SceneData): files { ...VideoFileData },
//   captions { language_code caption_type }, paths { caption },
//   scene_markers { ...SceneMarkerData }
// - graphql/data/file.graphql (VideoFileData): duration, video_codec,
//   width, height (all non-null in the schema: Int!, Float!, String!)
// - graphql/data/scene-marker.graphql (SceneMarkerData): title, seconds,
//   end_seconds, primary_tag { id name }
// - For a file without a video stream ffprobe's getVideoStream()
//   (pkg/ffmpeg/ffprobe.go) finds nothing - cover art (attached_pic) is
//   skipped - so stash stores width = height = 0 and video_codec = "".
// - caption_type is the subtitle file's extension ("srt" or "vtt");
//   /scene/{id}/caption?lang=&type= (internal/api/routes_scene.go) always
//   answers WebVTT, converted from whatever the file was.
import type { ShowFor } from "./settings.ts";

export interface StashFile {
  width?: number | null;
  height?: number | null;
  video_codec?: string | null;
  duration?: number | null;
}

export interface StashMarker {
  title?: string | null;
  seconds?: number | null;
  primary_tag?: { name?: string | null } | null;
}

export interface StashCaption {
  language_code?: string | null;
  caption_type?: string | null;
}

export interface StashScene {
  id?: string | number | null;
  files?: StashFile[] | null;
  scene_markers?: StashMarker[] | null;
  captions?: StashCaption[] | null;
  paths?: { caption?: string | null } | null;
}

function positive(n: unknown): boolean {
  return typeof n === "number" && Number.isFinite(n) && n > 0;
}

/**
 * The scene's (first) file has no video stream: width or height 0 or
 * missing, or an empty video codec. A scene without files is not audio-only
 * (there is nothing to play).
 */
export function isAudioOnly(scene: StashScene | null | undefined): boolean {
  const file = scene?.files?.[0];
  if (!file) return false;
  if (!positive(file.width) || !positive(file.height)) return true;
  return typeof file.video_codec === "string" && file.video_codec.trim() === "";
}

/** should the visuals show for this scene under the showFor setting (the viewer can still turn them off) */
export function shouldShow(showFor: ShowFor, scene: StashScene | null | undefined): boolean {
  if (showFor === "never") return false;
  if (!scene?.files?.[0]) return false;
  return showFor === "always" || isAudioOnly(scene);
}

/** the first file's duration in seconds, or NaN */
export function fileDuration(scene: StashScene | null | undefined): number {
  const d = scene?.files?.[0]?.duration;
  return positive(d) ? (d as number) : Number.NaN;
}

export function sceneId(scene: StashScene | null | undefined): string | undefined {
  const id = scene?.id;
  return id === null || id === undefined || id === "" ? undefined : String(id);
}

/**
 * The caption to use: the one whose language matches `lang` (exact first,
 * then by the primary subtag: "en" matches "en-US" and the other way round),
 * else the first. Undefined when the scene has none.
 */
export function pickCaption(captions: StashCaption[] | null | undefined, lang: string): Required<{ [K in keyof StashCaption]: string }> | undefined {
  const list = (captions ?? []).filter(
    (c): c is { language_code: string; caption_type: string } => typeof c?.language_code === "string" && typeof c.caption_type === "string",
  );
  if (list.length === 0) return undefined;
  const want = lang.trim().toLowerCase();
  if (want !== "") {
    const exact = list.find((c) => c.language_code.toLowerCase() === want);
    if (exact) return exact;
    const primary = want.split(/[-_]/)[0];
    const loose = list.find((c) => c.language_code.toLowerCase().split(/[-_]/)[0] === primary);
    if (loose) return loose;
  }
  return list[0];
}
