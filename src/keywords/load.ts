// Fetches a scene's subtitles from stash (`/scene/{id}/caption?lang=&type=`,
// the route stash's own player uses for its text tracks) and parses them.
// Cached per URL for the page's lifetime, including "none"; failures are not
// cached, so a later call retries.
import { pickCaption, sceneId, type StashScene } from "../scene.ts";
import { stashUrl } from "../stash/url.ts";
import { parseCaptions, type Cue } from "./captions.ts";

const cache = new Map<string, Promise<Cue[]>>();

/** the caption URL for the scene and language, or undefined when the scene has no captions */
export function captionUrl(scene: StashScene, lang: string, baseUrl?: string): string | undefined {
  const id = sceneId(scene);
  const caption = pickCaption(scene.captions, lang);
  if (!id || !caption) return undefined;
  // stash builds paths.caption with the server's idea of its base URL (and an
  // api key when one is configured); fall back to the base href
  const base = scene.paths?.caption || stashUrl(`scene/${encodeURIComponent(id)}/caption`, baseUrl);
  const params = `lang=${encodeURIComponent(caption.language_code)}&type=${encodeURIComponent(caption.caption_type)}`;
  return base + (base.includes("?") ? "&" : "?") + params;
}

export function loadCaptions(url: string, fetchImpl?: typeof fetch): Promise<Cue[]> {
  const hit = cache.get(url);
  if (hit) return hit;
  const doFetch: typeof fetch = fetchImpl ?? ((input, init) => globalThis.fetch(input, init));
  const p = (async () => {
    const res = await doFetch(url, { credentials: "same-origin", headers: { Accept: "text/vtt, text/plain, */*" } });
    if (res.status === 404) return [];
    if (!res.ok) throw new Error(`Caption request failed: HTTP ${res.status}`);
    return parseCaptions(await res.text());
  })();
  cache.set(url, p);
  p.catch(() => cache.delete(url));
  return p;
}

/** for tests */
export function clearCaptionCache(): void {
  cache.clear();
}
