// Mounted next to stash's ScenePlayer (see patch.tsx). For scenes the
// visuals are for (showFor; by default audio-only files) it portals the
// overlay into the video.js root - canvas stage, keyword layer and the small
// control - and runs the visual engine. stash keeps ScenePlayer (and so this
// slot) mounted across scene changes; everything follows props.scene.
import { FACTORIES } from "../render/factories.ts";
import { nextVisualEntry, visualEntries } from "../render/host.ts";
import { nextStereoMode, stereoLabel, type StereoMode } from "../render/stereo.ts";
import { keywordEvents } from "../keywords/schedule.ts";
import { captionUrl, loadCaptions } from "../keywords/load.ts";
import { getRuntime } from "../runtime.ts";
import { fileDuration, sceneId, shouldShow, type StashScene } from "../scene.ts";
import { parseSettings, type Settings } from "../settings.ts";
import { usePluginSettings } from "../ui/pluginApi.ts";
import { interactivePlayer, playerRoot, stashPlayerApi } from "./api.ts";
import { Control, HIDE_AFTER_MS } from "./Control.tsx";
import { createVisualEngine, type VisualEngine } from "./engine.ts";
import { createHost, inOverlay, placeHost } from "./overlayDom.ts";
import { createVideoHandle } from "./videoHandle.ts";

export function SpiralSlot(props: { scene?: StashScene }) {
  const raw = usePluginSettings();
  const rawKey = JSON.stringify(raw);
  // ScenePlayer re-renders on every timeupdate: parse only when the settings change
  const settings = React.useMemo(() => parseSettings(raw), [rawKey]);
  if (!shouldShow(settings.showFor, props.scene)) return null;
  return <SpiralOverlay scene={props.scene!} settings={settings} raw={raw} rawKey={rawKey} />;
}

/** navigator.xr says immersive VR is supported (a headset browser); false until known */
function useImmersiveVrSupport(): boolean {
  const [ok, setOk] = React.useState(false);
  React.useEffect(() => {
    const xr = (navigator as Navigator & { xr?: { isSessionSupported?(mode: string): Promise<boolean> } }).xr;
    if (!xr?.isSessionSupported) return;
    let alive = true;
    xr.isSessionSupported("immersive-vr").then(
      (v) => alive && setOk(v === true),
      () => undefined,
    );
    return () => {
      alive = false;
    };
  }, []);
  return ok;
}

function useControlVisibility(container: HTMLElement | null): [boolean, (held: boolean) => void] {
  const [shown, setShown] = React.useState(true);
  const held = React.useRef(false);
  const timer = React.useRef<number | undefined>(undefined);

  const arm = React.useCallback(() => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      if (!held.current) setShown(false);
    }, HIDE_AFTER_MS);
  }, []);

  React.useEffect(() => {
    arm();
    if (!container) return () => window.clearTimeout(timer.current);
    const wake = () => {
      setShown(true);
      arm();
    };
    for (const name of ["mousemove", "pointerdown", "touchstart"]) container.addEventListener(name, wake, { passive: true });
    return () => {
      window.clearTimeout(timer.current);
      for (const name of ["mousemove", "pointerdown", "touchstart"]) container.removeEventListener(name, wake);
    };
  }, [container, arm]);

  const hold = React.useCallback(
    (h: boolean) => {
      held.current = h;
      if (h) setShown(true);
      else arm();
    },
    [arm],
  );
  return [shown, hold];
}

function SpiralOverlay(props: { scene: StashScene; settings: Settings; raw: Record<string, unknown>; rawKey: string }) {
  const { scene, settings, raw, rawKey } = props;
  const rt = getRuntime();
  const [handle] = React.useState(() => createVideoHandle(playerRoot, { getPlayer: interactivePlayer }));
  const [host] = React.useState(() => createHost(document));
  const [container, setContainer] = React.useState<HTMLElement | null>(null);
  const stageRef = React.useRef<HTMLDivElement | null>(null);
  const keywordRef = React.useRef<HTMLDivElement | null>(null);
  const engineRef = React.useRef<VisualEngine | undefined>(undefined);

  const [off, setOff] = React.useState(rt.choices.off);
  const [choice, setChoice] = React.useState<string | undefined>(rt.choices.renderer);
  const [active, setActive] = React.useState<string | undefined>(undefined);
  const [stereo, setStereo] = React.useState<StereoMode | undefined>(rt.choices.stereo);
  const xr = useImmersiveVrSupport();
  const [readout, setReadout] = React.useState("");
  const [shown, hold] = useControlVisibility(container);

  const id = sceneId(scene);
  const markers = scene.scene_markers;
  const duration = fileDuration(scene);

  // the host lives inside the video.js root, following it when the player is re-created
  React.useEffect(() => {
    const place = () => {
      const c = handle.container();
      placeHost(host, c);
      setContainer(c);
    };
    place();
    const offContainer = handle.onContainerChange(place);
    // Space on a focused control button: stash's onKeyDownCapture on
    // .VideoPlayer would toggle playback and swallow it; stopped at the
    // window it never gets there and the button still activates
    const onSpace = (e: KeyboardEvent) => {
      if (e.key !== " " && e.code !== "Space") return;
      if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (inOverlay(e.target)) e.stopPropagation();
    };
    window.addEventListener("keydown", onSpace, true);
    return () => {
      window.removeEventListener("keydown", onSpace, true);
      offContainer();
      placeHost(host, null);
      handle.dispose();
    };
  }, [handle, host]);

  React.useEffect(() => {
    const stage = stageRef.current;
    const keywordEl = keywordRef.current;
    if (!stage || !keywordEl) return;
    const engine = createVisualEngine({
      handle,
      stage,
      keywordEl,
      factories: FACTORIES,
      audio: rt.audio,
      calm: rt.calm,
      onReadout: setReadout,
      onVisual: setActive,
      onStatus: (s) => rt.status.push(s),
      onVr: (on) => {
        if (!on) console.info("[spiralviz] VR player closed");
      },
    });
    engineRef.current = engine;
    // window.stashSpiralViz.startVr from other plugins (stash-webxr's Play in VR)
    const unregisterVr = rt.vr.register({
      start: (opts) => {
        if (opts.stereo) {
          rt.choices.stereo = opts.stereo;
          setStereo(opts.stereo);
          engine.setStereo(opts.stereo); // now: the stream's size follows the layout
        }
        return engine.startVr();
      },
      stop: () => engine.stopVr(),
    });
    return () => {
      unregisterVr();
      engine.dispose();
      engineRef.current = undefined;
    };
  }, [handle, rt]);

  React.useEffect(() => {
    engineRef.current?.setConfig({ sceneId: id, settings, raw, markers, fileDuration: duration });
  }, [id, rawKey, markers, duration]);

  React.useEffect(() => {
    engineRef.current?.setRenderer(choice);
  }, [choice]);

  React.useEffect(() => {
    engineRef.current?.setStereo(stereo);
  }, [stereo]);

  React.useEffect(() => {
    engineRef.current?.setEnabled(!off);
  }, [off]);

  // keywords from the subtitles, once per scene / caption / keyword list
  const url = settings.keywords.length > 0 ? captionUrl(scene, settings.captionLang) : undefined;
  const keywordsKey = settings.keywords.join("\n");
  React.useEffect(() => {
    engineRef.current?.setKeywords([]);
    if (!url) return;
    let alive = true;
    loadCaptions(url).then(
      (cues) => {
        if (alive) engineRef.current?.setKeywords(keywordEvents(cues, settings.keywords, settings.keywordDelayMs));
      },
      (err: unknown) => console.warn("[spiralviz] subtitles failed to load", err),
    );
    return () => {
      alive = false;
    };
  }, [url, keywordsKey, settings.keywordDelayMs]);

  const onToggle = React.useCallback(() => {
    setOff((o) => {
      rt.choices.off = !o;
      return !o;
    });
  }, [rt]);

  const entries = React.useMemo(() => visualEntries(FACTORIES), []);
  const activeEntry = entries.find((e) => e.key === active);
  const next = entries.length > 1 ? nextVisualEntry(entries, active ?? choice) : undefined;
  const onSwitch = React.useCallback(() => {
    if (!next) return;
    rt.choices.renderer = next.key;
    setChoice(next.key);
  }, [rt, next?.key]);

  // the 3D switch: shown when stereo is set up, or the browser can do immersive VR (a headset)
  const stereoMode = stereo ?? settings.stereo.mode;
  const showStereo = settings.stereo.mode !== "off" || stereo !== undefined || xr;
  const stereoCapable = FACTORIES.find((f) => f.id === activeEntry?.factoryId)?.stereo === true;
  const onStereo = React.useCallback(() => {
    setStereo((cur) => {
      const n = nextStereoMode(cur ?? settings.stereo.mode);
      rt.choices.stereo = n;
      return n;
    });
  }, [rt, settings.stereo.mode]);
  // must run inside the click: fullscreen needs the user gesture
  const onVr = React.useCallback(() => {
    if (engineRef.current && !engineRef.current.startVr()) window.alert("This browser can't play the visuals as a video.");
  }, []);

  return stashPlayerApi().ReactDOM.createPortal(
    <>
      <div ref={stageRef} className={`spiralviz-stage${off ? " is-off" : ""}`} aria-hidden="true" />
      <div ref={keywordRef} className="spiralviz-keyword" aria-hidden="true" style={{ opacity: 0 }} />
      <Control
        shown={shown}
        enabled={!off}
        rendererLabel={activeEntry?.label}
        nextLabel={next?.label}
        readout={readout}
        stereoLabel={showStereo ? stereoLabel(stereoMode) : undefined}
        nextStereoLabel={stereoLabel(nextStereoMode(stereoMode))}
        stereoUnsupported={!stereoCapable}
        onToggle={onToggle}
        onSwitch={onSwitch}
        onStereo={onStereo}
        showVr={showStereo}
        onVr={onVr}
        onHold={hold}
      />
    </>,
    host,
  );
}
