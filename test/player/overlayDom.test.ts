import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { inOverlay, OVERLAY_ATTR, placeHost } from "../../src/player/overlayDom.ts";

class El {
  parentNode: El | null = null;
  children: El[] = [];
  cls: string;
  constructor(cls = "") {
    this.cls = cls;
  }
  appendChild(n: El) {
    n.parentNode?.removeChild(n);
    this.children.push(n);
    n.parentNode = this;
  }
  insertBefore(n: El, ref: El | null) {
    n.parentNode?.removeChild(n);
    const i = ref ? this.children.indexOf(ref) : -1;
    if (i < 0) this.children.push(n);
    else this.children.splice(i, 0, n);
    n.parentNode = this;
  }
  removeChild(n: El) {
    this.children = this.children.filter((c) => c !== n);
    n.parentNode = null;
  }
  querySelector(sel: string): El | null {
    for (const c of this.children) {
      if (`.${c.cls}` === sel) return c;
      const deep = c.querySelector(sel);
      if (deep) return deep;
    }
    return null;
  }
}

/** a video.js root with its children in their real order */
function videojsRoot(): El {
  const root = new El("video-js");
  for (const cls of ["vjs-tech", "vjs-poster", "vjs-text-track-display", "vjs-loading-spinner", "vjs-big-play-button", "vjs-control-bar", "vjs-error-display"]) {
    root.appendChild(new El(cls));
  }
  return root;
}

const order = (root: El) => root.children.map((c) => c.cls);

describe("placeHost", () => {
  it("goes right after the poster: above the video, below subtitles, play button and control bar", () => {
    const root = videojsRoot();
    const host = new El("spiralviz-overlay");
    assert.equal(placeHost(host, root), true);
    assert.deepEqual(order(root), [
      "vjs-tech",
      "vjs-poster",
      "spiralviz-overlay",
      "vjs-text-track-display",
      "vjs-loading-spinner",
      "vjs-big-play-button",
      "vjs-control-bar",
      "vjs-error-display",
    ]);
    assert.equal(placeHost(host, root), false, "already there");
  });

  it("falls back to before the control bar, then to the end", () => {
    const root = new El("video-js");
    root.appendChild(new El("vjs-tech"));
    root.appendChild(new El("vjs-control-bar"));
    const host = new El("spiralviz-overlay");
    placeHost(host, root);
    assert.deepEqual(order(root), ["vjs-tech", "spiralviz-overlay", "vjs-control-bar"]);
    const bare = new El("video-js");
    bare.appendChild(new El("vjs-tech"));
    const nested = new El("wrapper");
    nested.appendChild(new El("vjs-control-bar")); // not a direct child: ignored
    bare.appendChild(nested);
    placeHost(host, bare);
    assert.deepEqual(order(bare), ["vjs-tech", "wrapper", "spiralviz-overlay"]);
    assert.deepEqual(order(root), ["vjs-tech", "vjs-control-bar"], "moved out of the old root");
  });

  it("detaches without a container", () => {
    const root = videojsRoot();
    const host = new El("spiralviz-overlay");
    placeHost(host, root);
    assert.equal(placeHost(host, null), true);
    assert.equal(host.parentNode, null);
    assert.equal(placeHost(host, null), false);
  });

  it("recognises targets inside the overlay", () => {
    assert.equal(inOverlay({ closest: (s: string) => (s === `[${OVERLAY_ATTR}]` ? {} : null) }), true);
    assert.equal(inOverlay({ closest: () => null }), false);
    assert.equal(inOverlay(null), false);
  });
});
