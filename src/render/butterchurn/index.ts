// MilkDrop presets via Butterchurn (see renderer.ts); the library and the
// curated presets load lazily from plugin/assets/spiralviz-butterchurn.js.
import type { RendererFactory } from "../types.ts";
import { createButterchurnRenderer } from "./renderer.ts";
import { parseButterchurnSettings } from "./settings.ts";

export const butterchurnFactory: RendererFactory = {
  id: "butterchurn",
  label: "MilkDrop",
  create(settings: Record<string, unknown>) {
    return createButterchurnRenderer(parseButterchurnSettings(settings));
  },
};
