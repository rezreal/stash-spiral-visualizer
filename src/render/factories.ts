// Every renderer the plugin offers; the first is the default.
import type { RendererFactory } from "./types.ts";
import { spiralFactory } from "./spiral/index.ts";
import { butterchurnFactory } from "./butterchurn/index.ts";

export const FACTORIES: RendererFactory[] = [spiralFactory, butterchurnFactory];
