// The small control in the player's top-left corner: visuals on/off, the
// visual switch (cycles the spiral models, then the other renderers), the
// VR player button (the page itself always shows 2D) and the phase + rate
// readout. Fades out after HIDE_AFTER_MS without mouse movement over the
// player; stays while hovered or focused (keyboard users).

import { watchDodge } from "./dodge.ts";

export const HIDE_AFTER_MS = 3000;

export interface ControlProps {
  /** visible (the parent tracks mouse movement over the player) */
  shown: boolean;
  enabled: boolean;
  /** label of the renderer drawing now */
  rendererLabel: string | undefined;
  /** label of the renderer the switch goes to; undefined hides the switch (only one renderer) */
  nextLabel: string | undefined;
  readout: string;
  onToggle(): void;
  onSwitch(): void;
  /** show the VR player button (headset browsers, or stereo set up) */
  showVr?: boolean;
  onVr?(): void;
  /** hovered or focused: keep showing */
  onHold(held: boolean): void;
}

export function Control(props: ControlProps) {
  const { shown, enabled, rendererLabel, nextLabel, readout } = props;
  const ref = React.useRef<HTMLDivElement>(null);
  // step aside for stash's toasts instead of being covered by them
  React.useEffect(() => (ref.current ? watchDodge(ref.current) : undefined), []);
  return (
    <div
      ref={ref}
      className={`spiralviz-control${shown ? "" : " is-hidden"}`}
      onMouseEnter={() => props.onHold(true)}
      onMouseLeave={() => props.onHold(false)}
      onFocus={() => props.onHold(true)}
      onBlur={() => props.onHold(false)}
    >
      <button
        type="button"
        className={`spiralviz-btn spiralviz-toggle${enabled ? " is-on" : ""}`}
        aria-pressed={enabled}
        aria-label={enabled ? "Turn the visuals off" : "Turn the visuals on"}
        title={enabled ? "Visuals on - click to turn off" : "Visuals off - click to turn on"}
        onClick={props.onToggle}
      >
        <span className="spiralviz-dot" aria-hidden="true" />
        {enabled ? "Visuals" : "Visuals off"}
      </button>
      {enabled && nextLabel !== undefined && (
        <button
          type="button"
          className="spiralviz-btn spiralviz-switch"
          aria-label={`Visual: ${rendererLabel ?? "none"}. Switch to ${nextLabel}`}
          title={`Switch to ${nextLabel}`}
          onClick={props.onSwitch}
        >
          {rendererLabel ?? "…"}
        </button>
      )}
      {enabled && props.showVr && (
        <button
          type="button"
          className="spiralviz-btn spiralviz-vr"
          aria-label="Play the visuals as a fullscreen video for the headset's player"
          title="Opens the visuals as a fullscreen 180° 3D video: in the headset player's video settings pick 180° 3D"
          onClick={props.onVr}
        >
          VR player
        </button>
      )}
      {enabled && readout !== "" && <span className="spiralviz-readout">{readout}</span>}
    </div>
  );
}
