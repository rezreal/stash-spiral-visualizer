// The small control in the player's top-left corner: visuals on/off, the
// visual switch (cycles the spiral models, then the other renderers), the
// 2D / 3D side-by-side switch, the VR player button and the phase + rate
// readout. Fades out after HIDE_AFTER_MS without mouse movement over the
// player; stays while hovered or focused (keyboard users).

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
  /** label of the stereo mode now ("2D", "3D SBS"); undefined hides the switch */
  stereoLabel?: string;
  /** label of the mode the stereo switch goes to */
  nextStereoLabel?: string;
  /** the visual drawing now can't do stereo (shown in the tooltip) */
  stereoUnsupported?: boolean;
  onToggle(): void;
  onSwitch(): void;
  onStereo?(): void;
  /** show the VR player button (headset browsers, or stereo set up) */
  showVr?: boolean;
  onVr?(): void;
  /** hovered or focused: keep showing */
  onHold(held: boolean): void;
}

export function Control(props: ControlProps) {
  const { shown, enabled, rendererLabel, nextLabel, readout } = props;
  return (
    <div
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
      {enabled && props.stereoLabel !== undefined && (
        <button
          type="button"
          className={`spiralviz-btn spiralviz-stereo${props.stereoLabel !== "2D" ? " is-on" : ""}`}
          aria-label={`Stereo: ${props.stereoLabel}. Switch to ${props.nextStereoLabel ?? ""}`}
          title={
            `Switch to ${props.nextStereoLabel ?? ""} - set the headset player to the same mode` +
            (props.stereoUnsupported ? " (only the spiral draws in 3D)" : "")
          }
          onClick={props.onStereo}
        >
          {props.stereoLabel}
        </button>
      )}
      {enabled && props.showVr && (
        <button
          type="button"
          className="spiralviz-btn spiralviz-vr"
          aria-label="Play the visuals as a fullscreen video for the headset's player"
          title="Opens the visuals as a fullscreen video: in the headset player pick the same mode as the 2D/3D button (e.g. 3D side by side)"
          onClick={props.onVr}
        >
          VR player
        </button>
      )}
      {enabled && readout !== "" && <span className="spiralviz-readout">{readout}</span>}
    </div>
  );
}
