// The default renderer: hypnotic WebGL spirals in several models (see
// models.ts), drawn side by side for stereo when asked.
import type { RendererFactory } from "../types.ts";
import { findModel, MODELS } from "./models.ts";
import { createSpiralRenderer } from "./renderer.ts";
import { parseSpiralConfig } from "./settings.ts";

export const spiralFactory: RendererFactory = {
  id: "spiral",
  label: "Spiral",
  stereo: true,
  variants: MODELS.map((m) => ({ id: m.id, label: m.label })),
  initialVariant(settings: Record<string, unknown>) {
    return parseSpiralConfig(settings).model;
  },
  create(settings: Record<string, unknown>, variant?: string) {
    const config = parseSpiralConfig(settings);
    const model = findModel(variant);
    return createSpiralRenderer(model ? { ...config, model } : config);
  },
};
