// Plugin entry: the hook contract for other plugins and the scene player patch.
import { installHook } from "./hook.ts";
import { registerScenePlayerPatch } from "./player/patch.tsx";
import { getRuntime } from "./runtime.ts";

const rt = getRuntime();
installHook(window, { calm: rt.calm, status: rt.status, vr: rt.vr });
registerScenePlayerPatch();
