// Loads the Butterchurn chunk with a classic <script> tag and resolves the
// global it assigns. Concurrent and repeated mounts share one load; a failed
// load is forgotten so the next mount can retry. Same origin as stash, so its
// CSP allows it (script-src 'self'; Butterchurn's preset equations also need
// the 'unsafe-eval' stash grants).

import { CHUNK_GLOBAL, type ButterchurnChunk } from "./api.ts";
import { butterchurnChunkUrl } from "./assets.ts";

/** What we use of document (injectable for tests). */
export interface ScriptHost {
  createElement(tag: "script"): {
    src: string;
    async: boolean;
    addEventListener(type: "load" | "error", fn: () => void): void;
  };
  head: { appendChild(el: unknown): unknown };
}

export interface ChunkLoaderOptions {
  url?: string;
  host?: ScriptHost;
  scope?: Record<string, unknown>;
}

export type ChunkLoader = () => Promise<ButterchurnChunk>;

/** A loader that caches its promise (tests create their own with fakes). */
export function createChunkLoader(opts: ChunkLoaderOptions = {}): ChunkLoader {
  let pending: Promise<ButterchurnChunk> | undefined;
  return () => {
    const scope = opts.scope ?? (globalThis as unknown as Record<string, unknown>);
    const existing = scope[CHUNK_GLOBAL];
    if (existing !== undefined) return Promise.resolve(existing as ButterchurnChunk);
    if (pending) return pending;
    const url = opts.url ?? butterchurnChunkUrl();
    const host = opts.host ?? (document as unknown as ScriptHost);
    const p = new Promise<ButterchurnChunk>((resolve, reject) => {
      const el = host.createElement("script");
      el.async = true;
      el.addEventListener("load", () => {
        const chunk = scope[CHUNK_GLOBAL];
        if (chunk === undefined) reject(new Error(`spiralviz: ${url} loaded but did not define ${CHUNK_GLOBAL}`));
        else resolve(chunk as ButterchurnChunk);
      });
      el.addEventListener("error", () =>
        reject(new Error(`spiralviz: could not load ${url} (is ui.assets mapped in spiralviz.yml?)`)),
      );
      el.src = url;
      host.head.appendChild(el);
    });
    pending = p;
    p.catch(() => {
      if (pending === p) pending = undefined;
    });
    return p;
  };
}

/** the shared loader the renderer uses */
export const loadButterchurnChunk: ChunkLoader = createChunkLoader();
