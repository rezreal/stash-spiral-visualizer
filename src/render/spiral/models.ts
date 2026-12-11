// The spiral models: what each one is called, how it is built in 3D and the
// parameter values it starts from when the viewer hasn't set them. Pure; the
// GLSL for each lives in shader.ts under the same id.
//
// Geometry decides how a model gains depth in stereo:
//   surface  a 2D pattern on a funnel that recedes toward its centre (flat
//            when not in stereo, so the mono look is the plain pattern)
//   tunnel   a pattern on the inside of a tube the camera looks down
//   layers   several translucent sheets at different depths

export type ModelId =
  | "classic"
  | "archimedean"
  | "log"
  | "rings"
  | "star"
  | "sunflower"
  | "checker"
  | "tunnel"
  | "droste"
  | "kaleido"
  | "nebula";

export type Geometry = "surface" | "tunnel" | "layers";

export type PaletteName = "classic" | "calm" | "contrast" | "mono" | "ember" | "ocean" | "violet";

export type SpiralStyle = "classic" | "colour" | "glow";

export interface ModelDefaults {
  arms: number;
  twist: number;
  /** polygon sides / mirror segments / dot family, where the model uses it */
  sides: number;
  speedRpm: number;
  palette: PaletteName;
  style: SpiralStyle;
}

export interface SpiralModel {
  id: ModelId;
  label: string;
  geometry: Geometry;
  defaults: ModelDefaults;
}

const D = (o: Partial<ModelDefaults>): ModelDefaults => ({
  arms: 2,
  twist: 6,
  sides: 5,
  speedRpm: 6,
  palette: "classic",
  style: "classic",
  ...o,
});

/** in the control's cycle order; the first is the default */
export const MODELS: readonly SpiralModel[] = [
  { id: "classic", label: "Classic", geometry: "surface", defaults: D({}) },
  { id: "archimedean", label: "Archimedean", geometry: "surface", defaults: D({}) },
  { id: "log", label: "Vortex", geometry: "surface", defaults: D({ arms: 5, twist: 4, palette: "ocean", style: "colour" }) },
  { id: "rings", label: "Ripples", geometry: "surface", defaults: D({ twist: 5, sides: 6, speedRpm: 4, palette: "calm", style: "glow" }) },
  { id: "star", label: "Star", geometry: "surface", defaults: D({ arms: 1, twist: 7, sides: 5, palette: "violet", style: "classic" }) },
  { id: "sunflower", label: "Sunflower", geometry: "surface", defaults: D({ speedRpm: 3, palette: "ember" }) },
  { id: "checker", label: "Op-art tunnel", geometry: "tunnel", defaults: D({ arms: 2, twist: 4, sides: 8, speedRpm: 4 }) },
  { id: "tunnel", label: "Wormhole", geometry: "tunnel", defaults: D({ arms: 3, twist: 5, speedRpm: 5, palette: "violet", style: "glow" }) },
  { id: "droste", label: "Droste", geometry: "surface", defaults: D({ twist: 6, speedRpm: 3, palette: "mono" }) },
  { id: "kaleido", label: "Kaleidoscope", geometry: "surface", defaults: D({ twist: 6, sides: 6, speedRpm: 3, palette: "ember", style: "colour" }) },
  { id: "nebula", label: "Nebula", geometry: "layers", defaults: D({ twist: 3, speedRpm: 3, palette: "violet", style: "glow" }) },
];

export const DEFAULT_MODEL: ModelId = "classic";

const ALIASES: Record<string, ModelId> = {
  even: "archimedean",
  spiral: "classic",
  fall: "classic",
  logarithmic: "log",
  vortex: "log",
  ripples: "rings",
  ripple: "rings",
  concentric: "rings",
  polygon: "star",
  fibonacci: "sunflower",
  phyllotaxis: "sunflower",
  dots: "sunflower",
  opart: "checker",
  checkerboard: "checker",
  wormhole: "tunnel",
  zoom: "droste",
  kaleidoscope: "kaleido",
  mandala: "kaleido",
  particles: "nebula",
};

export function getModel(id: ModelId): SpiralModel {
  return MODELS.find((m) => m.id === id) ?? MODELS[0];
}

/** a model id from a name, label or alias (any case, spaces/dashes ignored); undefined when unknown */
export function findModel(value: unknown): ModelId | undefined {
  if (typeof value !== "string") return undefined;
  const key = value.trim().toLowerCase().replace(/[\s_-]+/g, "");
  if (key === "") return undefined;
  for (const m of MODELS) {
    if (m.id === key || m.label.toLowerCase().replace(/[\s_-]+/g, "") === key) return m.id;
  }
  return ALIASES[key];
}

export function parseModel(value: unknown): ModelId {
  return findModel(value) ?? DEFAULT_MODEL;
}

/** the model after `id` in the cycle, wrapping */
export function nextModel(id: ModelId): ModelId {
  const i = MODELS.findIndex((m) => m.id === id);
  return MODELS[(i + 1) % MODELS.length].id;
}
