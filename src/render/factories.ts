// Every renderer the plugin offers; the first is the default. The rings
// (Canvas 2D) come last as the fallback when WebGL isn't available.
import type { RendererFactory } from "./types.ts";
import { spiralFactory } from "./spiral/index.ts";
import { butterchurnFactory } from "./butterchurn/index.ts";
import { placeholderFactory } from "./placeholder.ts";

export const FACTORIES: RendererFactory[] = [spiralFactory, butterchurnFactory, placeholderFactory];
