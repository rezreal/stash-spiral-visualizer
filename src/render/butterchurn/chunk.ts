// Entry of the separately built, lazily loaded chunk
// plugin/assets/spiralviz-butterchurn.js: Butterchurn itself plus the curated
// presets (~430 KB minified, ~90 KB gzipped). esbuild's iife output can't
// code-split, so the main bundle loads this file with a script tag
// (loader.ts) the first time the MilkDrop renderer mounts; this file only
// publishes what it needs on window.

import butterchurn from "butterchurn";
import presets from "spiralviz:presets";
import { CHUNK_GLOBAL, type ButterchurnChunk } from "./api.ts";

type CreateVisualizer = ButterchurnChunk["createVisualizer"];
type Module = { createVisualizer?: CreateVisualizer; default?: { createVisualizer?: CreateVisualizer } };

const mod = butterchurn as Module;
const api = mod.createVisualizer ? mod : mod.default;
if (!api?.createVisualizer) throw new Error("spiralviz: butterchurn did not export createVisualizer");
const createVisualizer = api.createVisualizer.bind(api);

const chunk: ButterchurnChunk = { createVisualizer, presets };
(window as unknown as Record<string, unknown>)[CHUNK_GLOBAL] = chunk;
