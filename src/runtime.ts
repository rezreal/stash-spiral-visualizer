// The page-wide objects: the audio router (its context outlives scene
// changes - routed media elements depend on it), the calm combiner and the
// status broadcaster shared with the hook contract, and the viewer's choices
// for this page view (visuals on/off, renderer) which survive scene changes
// until the page is reloaded.
import { createAudioRouter, type AudioRouter } from "./audio/tap.ts";
import type { StereoMode } from "./render/stereo.ts";
import { createCalmCombiner, createStatusBroadcaster, createVrControl, type CalmCombiner, type StatusBroadcaster, type VrControl } from "./hook.ts";

export interface ViewChoices {
  /** the viewer turned the visuals off for this page view */
  off: boolean;
  /** visual picked with the control ("spiral/tunnel", "butterchurn"); undefined = the setting */
  renderer?: string;
  /** stereo layout picked with the control; undefined = the setting */
  stereo?: StereoMode;
}

export interface Runtime {
  audio: AudioRouter;
  calm: CalmCombiner;
  status: StatusBroadcaster;
  /** startVr from other plugins, routed to the overlay showing */
  vr: VrControl;
  choices: ViewChoices;
}

let runtime: Runtime | undefined;

export function getRuntime(): Runtime {
  if (runtime) return runtime;
  runtime = {
    audio: createAudioRouter(),
    calm: createCalmCombiner(),
    status: createStatusBroadcaster(window),
    vr: createVrControl(),
    choices: { off: false },
  };
  return runtime;
}
