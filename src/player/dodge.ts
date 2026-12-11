// Keeps the player control out from under other page overlays: stash's
// toasts, and its interactive (Handy) status - "Handy not connected" and the
// like - which stash draws in the player's top-left corner, right where the
// control sits. Neither covers the other: the control moves
// down below the overlay, the toast stays as it is.

export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** what other overlays the control steps aside for */
export const OBSTACLE_SELECTOR =
  ".toast-container .toast, .toast.show, [role='alert'].toast, .scene-interactive-status";

function overlaps(a: Box, b: Box): boolean {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

/**
 * How far down (px, >= 0) `el` (its unshifted box) must move to clear every
 * obstacle, with `gap` between. Moving under one obstacle may land on the
 * next; stops at `maxShift`.
 */
export function dodgeOffset(el: Box, obstacles: readonly Box[], gap = 8, maxShift = Infinity): number {
  let dy = 0;
  for (let guard = 0; guard <= obstacles.length; guard++) {
    const at: Box = { left: el.left, right: el.right, top: el.top + dy, bottom: el.bottom + dy };
    let next = dy;
    for (const o of obstacles) {
      if (o.right - o.left <= 0 || o.bottom - o.top <= 0) continue;
      if (overlaps(at, o)) next = Math.max(next, o.bottom + gap - el.top);
    }
    if (next === dy) break;
    dy = next;
  }
  return Math.max(0, Math.min(dy, maxShift));
}

/** watches the page for obstacles and shifts `el` (by transform); returns a stop */
export function watchDodge(el: HTMLElement, doc: Document = el.ownerDocument): () => void {
  const win = doc.defaultView;
  if (!win) return () => undefined;
  let shift = 0;
  let queued = false;

  function apply(): void {
    queued = false;
    if (!el.isConnected) return;
    const r = el.getBoundingClientRect();
    const own: Box = { left: r.left, right: r.right, top: r.top - shift, bottom: r.bottom - shift };
    const obstacles: Box[] = [];
    for (const o of doc.querySelectorAll(OBSTACLE_SELECTOR)) {
      if (el.contains(o) || o.contains(el)) continue;
      const b = o.getBoundingClientRect();
      obstacles.push({ left: b.left, right: b.right, top: b.top, bottom: b.bottom });
    }
    const parent = el.offsetParent?.getBoundingClientRect();
    const room = parent ? Math.max(0, parent.bottom - own.bottom - 8) : Infinity;
    const next = Math.round(dodgeOffset(own, obstacles, 8, room));
    if (next !== shift) {
      shift = next;
      el.style.transform = shift ? `translateY(${shift}px)` : "";
    }
  }
  function queue(): void {
    if (queued) return;
    queued = true;
    win!.requestAnimationFrame(apply);
  }

  const mo = new win.MutationObserver(queue);
  mo.observe(doc.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "style"] });
  win.addEventListener("resize", queue);
  doc.addEventListener("fullscreenchange", queue);
  // toasts fade and slide in: re-check a little while after every change, and now and then
  const timer = win.setInterval(queue, 1000);
  queue();
  return () => {
    mo.disconnect();
    win.removeEventListener("resize", queue);
    doc.removeEventListener("fullscreenchange", queue);
    win.clearInterval(timer);
    el.style.transform = "";
  };
}
