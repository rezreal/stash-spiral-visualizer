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

/** one stop of the control's visual switch: a renderer, or one of its variants */
export interface VisualEntry {
  /** "spiral/tunnel", or the factory id for a renderer without variants */
  key: string;
  factoryId: string;
  variant?: string;
  label: string;
}

export function visualEntries(factories: readonly RendererFactory[]): VisualEntry[] {
  const out: VisualEntry[] = [];
  for (const f of factories) {
    if (f.variants && f.variants.length > 0) {
      for (const v of f.variants) out.push({ key: `${f.id}/${v.id}`, factoryId: f.id, variant: v.id, label: v.label });
    } else {
      out.push({ key: f.id, factoryId: f.id, label: f.label });
    }
  }
  return out;
}

const norm = (s: string) => s.trim().toLowerCase().replace(/[\s_-]+/g, "");

/**
 * The factory and variant a name means: "spiral/tunnel", "butterchurn",
 * "spiral" (its variant left to the settings) or a variant's id or label
 * alone ("tunnel", "Wormhole"). Undefined when nothing matches.
 */
export function resolveVisual(
  factories: readonly RendererFactory[],
  value: string | undefined,
): { factoryId: string; variant?: string } | undefined {
  const raw = (value ?? "").trim();
  if (raw === "") return undefined;
  const [head, tail] = raw.split("/", 2);
  const f = factories.find((x) => x.id.toLowerCase() === head.trim().toLowerCase());
  if (f) {
    if (tail === undefined) return { factoryId: f.id };
    const v = f.variants?.find((x) => norm(x.id) === norm(tail) || norm(x.label) === norm(tail));
    return v ? { factoryId: f.id, variant: v.id } : { factoryId: f.id };
  }
  if (tail !== undefined) return undefined;
  const key = norm(raw);
  for (const x of factories) {
    const v = x.variants?.find((y) => norm(y.id) === key || norm(y.label) === key);
    if (v) return { factoryId: x.id, variant: v.id };
  }
  return undefined;
}

/** the entry after `currentKey` (wrapping); the first when unknown */
export function nextVisualEntry(entries: readonly VisualEntry[], currentKey: string | undefined): VisualEntry | undefined {
  if (entries.length === 0) return undefined;
  const i = entries.findIndex((e) => e.key === currentKey);
  return entries[(i + 1) % entries.length];
}

export function visualKey(factoryId: string, variant: string | undefined): string {
  return variant === undefined ? factoryId : `${factoryId}/${variant}`;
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
  /** the variant to create a factory with (undefined = its settings decide) */
  variantFor?(factory: RendererFactory): string | undefined;
}

export interface MountResult<C> extends Mounted<C> {
  /** releases the audio branch handed to this renderer */
  releaseAudio(): void;
  /** the variant it was created with, if one was asked for */
  variant?: string;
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
      const variant = deps.variantFor?.(factory);
      renderer = factory.create(settings, variant);
      await renderer.mount(canvas as unknown as HTMLCanvasElement, audio?.tap);
      if (deps.cancelled?.()) {
        safeDispose(renderer);
        audio?.release();
        deps.removeCanvas(canvas);
        return undefined;
      }
      return { factory, renderer, canvas, releaseAudio: () => audio?.release(), variant };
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
