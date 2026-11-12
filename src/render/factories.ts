// TEMPORARY: the renderers the core can choose from. The visuals branch
// replaces this file with the real list (spiral first, then butterchurn);
// until then the core runs with the placeholder rings.
import { placeholderFactory } from "./placeholder.ts";
import type { RendererFactory } from "./types.ts";

export const FACTORIES: RendererFactory[] = [placeholderFactory];
