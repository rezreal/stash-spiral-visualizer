// Builds two iife bundles:
//
//   plugin/assets/spiralviz-butterchurn.js  Butterchurn + the curated MilkDrop
//     presets (src/render/butterchurn/chunk.ts), loaded lazily by a script
//     tag the first time the MilkDrop renderer mounts. Built first: the main
//     bundle gets its content hash for cache busting.
//   plugin/spiralviz.js  src/index.tsx, the plugin. React comes from
//     window.PluginApi at runtime and is never bundled.
//
// The presets come from a virtual module, spiralviz:presets, generated here
// from butterchurn-presets' presets/converted/ by curatePresets()
// (src/render/butterchurn/curation.ts explains the selection).
import * as esbuild from "esbuild";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { curatePresets } from "./src/render/butterchurn/curation.ts";

const require = createRequire(import.meta.url);
const watch = process.argv.includes("--watch");

const CHUNK_OUT = "plugin/assets/spiralviz-butterchurn.js";
const MAIN_ENTRY = "src/index.tsx";

/** name -> path of every converted preset, and the names in Butterchurn's own packs */
function presetSources() {
  const pkgDir = join(require.resolve("butterchurn-presets/package.json"), "..");
  const dir = join(pkgDir, "presets", "converted");
  const files = new Map();
  for (const f of readdirSync(dir)) if (f.endsWith(".json")) files.set(f.slice(0, -".json".length), join(dir, f));
  const meta = require("butterchurn-presets/lib/butterchurnPresetPackMeta.min.js");
  const packs = [
    meta.getMainPresetMeta(),
    meta.getExtraPresetKeys(),
    meta.getExtra2PresetKeys(),
    meta.getMD1PresetKeys(),
  ].flatMap((p) => p.presets);
  return { files, packs };
}

const presetsPlugin = {
  name: "spiralviz-presets",
  setup(build) {
    build.onResolve({ filter: /^spiralviz:presets$/ }, (args) => ({ path: args.path, namespace: "spiralviz-presets" }));
    build.onLoad({ filter: /.*/, namespace: "spiralviz-presets" }, () => {
      const { files, packs } = presetSources();
      const names = curatePresets(files.keys(), packs);
      const entries = names.map((n) => `${JSON.stringify(n)}: ${readFileSync(files.get(n), "utf8").trim()}`);
      return { contents: `export default {\n${entries.join(",\n")}\n};\n`, loader: "js" };
    });
  },
};

const chunkOptions = {
  entryPoints: ["src/render/butterchurn/chunk.ts"],
  outfile: CHUNK_OUT,
  bundle: true,
  format: "iife",
  target: "es2020",
  minify: true,
  legalComments: "none",
  logLevel: "info",
  plugins: [presetsPlugin],
};

function mainOptions(chunkVersion) {
  return {
    entryPoints: [MAIN_ENTRY],
    outfile: "plugin/spiralviz.js",
    bundle: true,
    format: "iife",
    target: "es2020",
    jsxFactory: "React.createElement",
    jsxFragment: "React.Fragment",
    inject: ["src/ui/react-shim.ts"],
    define: { __SPIRALVIZ_CHUNK_VERSION__: JSON.stringify(chunkVersion) },
    legalComments: "none",
    logLevel: "info",
  };
}

await esbuild.build(chunkOptions);
const chunkVersion = createHash("sha256").update(readFileSync(CHUNK_OUT)).digest("hex").slice(0, 12);

if (!existsSync(MAIN_ENTRY)) {
  // The visuals branch has no plugin entry; still prove the renderers bundle.
  console.warn(`${MAIN_ENTRY} missing: bundled src/render/factories.ts as a check only (nothing written)`);
  await esbuild.build({
    ...mainOptions(chunkVersion),
    entryPoints: ["src/render/factories.ts"],
    outfile: "plugin/spiralviz.js",
    write: false,
  });
} else if (watch) {
  // the chunk is built once; restart the watcher after changing it
  const ctx = await esbuild.context(mainOptions(chunkVersion));
  await ctx.watch();
} else {
  await esbuild.build(mainOptions(chunkVersion));
}
