// Where the overlay goes inside video.js. Adapted from Skilltree's
// src/stashplayer/overlayDom.ts.
//
// Stacking (stash v0.31.0, video.js 7.21): the children of the video.js root
// are, in DOM order, the tech <video>, .vjs-poster, .vjs-text-track-display,
// .vjs-loading-spinner, .vjs-big-play-button, .vjs-control-bar,
// .vjs-error-display, dialogs. They are all position: absolute without a
// z-index (a few controls inside the bar have z-index 1, stash's
// .vjs-big-button-group too), so they paint in DOM order.
// The host is absolute, without a z-index, and inserted right after the
// poster - before the text tracks: above the black video and the poster,
// below subtitles, the spinner, the big play button, the control bar and
// every dialog, which all stay visible and clickable. The host doesn't take
// pointer events (only the small control inside does), so clicks on the
// video still toggle playback. The root is what video.js makes fullscreen,
// so the overlay stays visible there. Overlays of other plugins (Skilltree's
// is inserted before the control bar) end up above ours.

interface NodeLike {
  parentNode: NodeLike | null;
  appendChild(node: NodeLike): unknown;
  insertBefore(node: NodeLike, ref: NodeLike | null): unknown;
  removeChild(node: NodeLike): unknown;
  querySelector?(selector: string): NodeLike | null;
}

export const OVERLAY_CLASS = "spiralviz-overlay";
export const OVERLAY_ATTR = "data-spiralviz-overlay";

/** the first of these direct children of the root gets the host inserted before it */
export const INSERT_BEFORE = [".vjs-text-track-display", ".vjs-loading-spinner", ".vjs-big-play-button", ".vjs-control-bar"];

/** fills the player, lets clicks through; the control opts in with pointer-events: auto */
export const OVERLAY_STYLE: Record<string, string> = {
  position: "absolute",
  top: "0",
  right: "0",
  bottom: "0",
  left: "0",
  pointerEvents: "none",
  overflow: "hidden",
};

export function createHost(doc: { createElement(tag: string): HTMLElement }): HTMLElement {
  const host = doc.createElement("div");
  host.className = OVERLAY_CLASS;
  host.setAttribute(OVERLAY_ATTR, "");
  Object.assign(host.style, OVERLAY_STYLE);
  return host;
}

function insertionRef(container: NodeLike): NodeLike | null {
  for (const sel of INSERT_BEFORE) {
    const el = container.querySelector?.(sel) ?? null;
    if (el && el.parentNode === container) return el;
  }
  return null;
}

/**
 * Puts the host into the video.js root (see the stacking note above).
 * Without a container the host is detached. Returns true if it moved.
 */
export function placeHost(host: NodeLike, container: NodeLike | null): boolean {
  if (!container) {
    if (host.parentNode) {
      host.parentNode.removeChild(host);
      return true;
    }
    return false;
  }
  if (host.parentNode === container) return false;
  if (host.parentNode) host.parentNode.removeChild(host);
  const ref = insertionRef(container);
  if (ref) container.insertBefore(host, ref);
  else container.appendChild(host);
  return true;
}

/** is this element inside our overlay */
export function inOverlay(target: unknown): boolean {
  const el = target as { closest?(s: string): unknown } | null;
  return !!el?.closest?.(`[${OVERLAY_ATTR}]`);
}
