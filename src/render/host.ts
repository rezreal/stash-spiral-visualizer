// Choosing and mounting a renderer. The wanted renderer is tried first, then
// the others in FACTORIES order; a renderer whose create() or mount() throws
// (or whose mount promise rejects - e.g. no WebGL) is disposed together with
// its canvas, and the next one gets a fresh canvas (a canvas that handed out
// a WebGL context can't give a 2D one any more). Pure apart from the
// injected canvas factory.
import type { AudioTap, Renderer, RendererFactory } from "./types.ts";

/** the wanted factory first (when known), then the rest in their order */
export function rendererOrder(factories: readonly RendererFactory[], wantedId: string | undefined): RendererFactory[] {
  const want = (wantedId ?? "").trim().toLowerCase();
  const first = factories.find((f) => f.id.toLowerCase() === want);
  return first ? [first, ...factories.filter((f) => f !== first)] : [...factories];
}

/** the id after `currentId` in the list (wrapping); the first when unknown */
export function nextFactoryId(factories: readonly RendererFactory[], currentId: string | undefined): string | undefined {
  if (factories.length === 0) return undefined;
  const i = factories.findIndex((f) => f.id === currentId);
  return factories[(i + 1) % factories.length].id;
}

export interface Mounted<C> {
  factory: RendererFactory;
  renderer: Renderer;
  canvas: C;
}

export interface MountDeps<C> {
  createCanvas(): C;
  removeCanvas(canvas: C): void;
  /** a fresh audio tap per attempt (undefined when there is no audio) */
  audio(): { tap: AudioTap; release(): void } | undefined;
  /** abort when this turns true while a mount was pending */
  cancelled?(): boolean;
  onError?(factory: RendererFactory, err: unknown): void;
}

export interface MountResult<C> extends Mounted<C> {
  /** releases the audio branch handed to this renderer */
  releaseAudio(): void;
}

/** mounts the first renderer of `order` that works; undefined when none does (or cancelled) */
export async function mountFirst<C>(
  order: readonly RendererFactory[],
  settings: Record<string, unknown>,
  deps: MountDeps<C>,
): Promise<MountResult<C> | undefined> {
  for (const factory of order) {
    if (deps.cancelled?.()) return undefined;
    const canvas = deps.createCanvas();
    const audio = deps.audio();
    let renderer: Renderer | undefined;
    try {
      renderer = factory.create(settings);
      await renderer.mount(canvas as unknown as HTMLCanvasElement, audio?.tap);
      if (deps.cancelled?.()) {
        safeDispose(renderer);
        audio?.release();
        deps.removeCanvas(canvas);
        return undefined;
      }
      return { factory, renderer, canvas, releaseAudio: () => audio?.release() };
    } catch (err) {
      deps.onError?.(factory, err);
      if (renderer) safeDispose(renderer);
      audio?.release();
      deps.removeCanvas(canvas);
    }
  }
  return undefined;
}

export function safeDispose(renderer: Renderer): void {
  try {
    renderer.dispose();
  } catch (err) {
    console.warn("[spiralviz] renderer dispose failed", err);
  }
}
