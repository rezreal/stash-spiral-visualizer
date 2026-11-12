// The default renderer: a hypnotic WebGL spiral (see renderer.ts).
import type { RendererFactory } from "../types.ts";
import { createSpiralRenderer } from "./renderer.ts";
import { parseSpiralSettings } from "./settings.ts";

export const spiralFactory: RendererFactory = {
  id: "spiral",
  label: "Spiral",
  create(settings: Record<string, unknown>) {
    return createSpiralRenderer(parseSpiralSettings(settings));
  },
};
