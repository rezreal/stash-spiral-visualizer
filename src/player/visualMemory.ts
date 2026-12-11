// Remembers the visual picked with the control, in the browser's
// localStorage: per scene, and the latest pick for scenes without one of
// their own. A scene's pick wins over the latest, the latest over the
// `visual` setting. Bounded (the oldest scenes are forgotten) and tolerant:
// no storage, a full one or garbage in it just means nothing is remembered.

export const STORAGE_KEY = "spiralviz:visual";
/** scenes remembered at most */
export const MAX_SCENES = 300;

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

interface Stored {
  last?: string;
  /** scene id -> visual key, oldest first */
  scenes: Record<string, string>;
}

function read(storage: StorageLike | undefined): Stored {
  try {
    const v = JSON.parse(storage?.getItem(STORAGE_KEY) ?? "null") as unknown;
    if (v && typeof v === "object") {
      const o = v as { last?: unknown; scenes?: unknown };
      const scenes: Record<string, string> = {};
      if (o.scenes && typeof o.scenes === "object")
        for (const [k, val] of Object.entries(o.scenes as Record<string, unknown>)) if (typeof val === "string") scenes[k] = val;
      return { last: typeof o.last === "string" ? o.last : undefined, scenes };
    }
  } catch {
    // unreadable: start over
  }
  return { scenes: {} };
}

export interface VisualMemory {
  /** the visual to start a scene with; undefined = the setting */
  recall(sceneId: string | null | undefined): string | undefined;
  remember(sceneId: string | null | undefined, key: string): void;
}

export function createVisualMemory(storage: StorageLike | undefined): VisualMemory {
  return {
    recall(sceneId) {
      const s = read(storage);
      return (sceneId ? s.scenes[sceneId] : undefined) ?? s.last;
    },
    remember(sceneId, key) {
      const s = read(storage);
      s.last = key;
      if (sceneId) {
        delete s.scenes[sceneId]; // re-insert: newest last
        s.scenes[sceneId] = key;
        const ids = Object.keys(s.scenes);
        for (const id of ids.slice(0, Math.max(0, ids.length - MAX_SCENES))) delete s.scenes[id];
      }
      try {
        storage?.setItem(STORAGE_KEY, JSON.stringify(s));
      } catch {
        // full or blocked: not remembered
      }
    },
  };
}

/** the page's localStorage, if the browser lets us have it */
export function pageStorage(): StorageLike | undefined {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}
