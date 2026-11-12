// Adapted from Skilltree's test/stashplayer/videoHandle.test.ts.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createVideoHandle, type VideoHandleEnv, type VideoJsLike } from "../../src/player/videoHandle.ts";

class FakeVideo {
  tagName = "VIDEO";
  currentTime = 0;
  duration = Number.NaN;
  paused = true;
  ended = false;
  seeking = false;
  readyState = 4;
  playbackRate = 1;
  listeners = new Map<string, Set<(ev: Event) => void>>();
  addEventListener(name: string, fn: (ev: Event) => void) {
    if (!this.listeners.has(name)) this.listeners.set(name, new Set());
    this.listeners.get(name)!.add(fn);
  }
  removeEventListener(name: string, fn: (ev: Event) => void) {
    this.listeners.get(name)?.delete(fn);
  }
  count(name: string) {
    return this.listeners.get(name)?.size ?? 0;
  }
  fire(name: string) {
    for (const fn of [...(this.listeners.get(name) ?? [])]) fn({ type: name } as Event);
  }
}

class FakeRoot {
  tagName = "VIDEO-JS";
  parentNode: object;
  player?: unknown;
  video: FakeVideo | null;
  constructor(video: FakeVideo | null, parent: object = { id: "wrapper" }) {
    this.video = video;
    this.parentNode = parent;
  }
  querySelector(sel: string) {
    return sel === "video" ? this.video : null;
  }
}

class FakeObserver {
  static all: FakeObserver[] = [];
  target: unknown = null;
  connected = false;
  cb: () => void;
  constructor(cb: () => void) {
    this.cb = cb;
    FakeObserver.all.push(this);
  }
  observe(target: unknown) {
    this.target = target;
    this.connected = true;
  }
  disconnect() {
    this.connected = false;
  }
}

function fakePlayer(root: FakeRoot, over: Partial<VideoJsLike> = {}): VideoJsLike {
  return {
    currentTime: () => 100 + (root.video?.currentTime ?? 0), // offset middleware
    duration: () => 600,
    paused: () => root.video?.paused ?? true,
    ended: () => root.video?.ended ?? false,
    seeking: () => false,
    scrubbing: () => false,
    el: () => root as unknown as Element,
    isDisposed: () => false,
    ...over,
  };
}

function setup(rootInit: FakeRoot | null, extra: Partial<VideoHandleEnv> = {}) {
  FakeObserver.all = [];
  let root: FakeRoot | null = rootInit;
  const body = { id: "body" };
  const handle = createVideoHandle(() => root as unknown as Element | null, {
    MutationObserver: FakeObserver,
    fallbackScope: () => body as unknown as Node,
    ...extra,
  });
  return {
    handle,
    body,
    setRoot: (r: FakeRoot | null) => {
      root = r;
    },
    observer: () => FakeObserver.all.filter((o) => o.connected),
    mutate: () => {
      for (const o of FakeObserver.all.filter((x) => x.connected)) o.cb();
    },
  };
}

test("reads the media element when there is no video.js player", () => {
  const v = new FakeVideo();
  v.currentTime = 12;
  v.duration = 300;
  v.playbackRate = 1.5;
  const { handle } = setup(new FakeRoot(v));
  assert.equal(handle.currentTime(), 12);
  assert.equal(handle.duration(), 300);
  assert.equal(handle.playbackRate(), 1.5);
  assert.equal(handle.video(), v as unknown);
});

test("prefers the video.js player on the root (offset-corrected time and file duration)", () => {
  const v = new FakeVideo();
  v.currentTime = 5;
  v.duration = Number.POSITIVE_INFINITY;
  const root = new FakeRoot(v);
  root.player = fakePlayer(root);
  const { handle } = setup(root);
  assert.equal(handle.currentTime(), 105);
  assert.equal(handle.duration(), 600);
});

test("playing = not paused, ended, seeking or starved, on the element and the player", () => {
  const v = new FakeVideo();
  const root = new FakeRoot(v);
  const { handle } = setup(root);
  assert.equal(handle.playing(), false);
  v.paused = false;
  assert.equal(handle.playing(), true);
  v.seeking = true;
  assert.equal(handle.playing(), false);
  v.seeking = false;
  v.readyState = 2;
  assert.equal(handle.playing(), false);
  v.readyState = 4;
  let scrubbing = true;
  root.player = fakePlayer(root, { scrubbing: () => scrubbing });
  assert.equal(handle.playing(), false, "dragging the progress bar");
  scrubbing = false;
  assert.equal(handle.playing(), true);
  assert.equal(setup(null).handle.playing(), false);
});

test("a disposed player, or one belonging to another element, is ignored", () => {
  const v = new FakeVideo();
  v.currentTime = 7;
  const root = new FakeRoot(v);
  root.player = fakePlayer(root, { isDisposed: () => true });
  const other = fakePlayer(new FakeRoot(new FakeVideo()));
  const { handle } = setup(root, { getPlayer: () => other });
  assert.equal(handle.currentTime(), 7);
  assert.equal(handle.player(), null);
});

test("falls back to getPlayer when it owns this root; a throwing getter is ignored", () => {
  const root = new FakeRoot(new FakeVideo());
  const p = fakePlayer(root);
  assert.equal(setup(root, { getPlayer: () => p }).handle.player(), p);
  assert.equal(
    setup(root, {
      getPlayer: () => {
        throw new Error("not yet");
      },
    }).handle.player(),
    null,
  );
});

test("unknown duration is NaN, missing elements give safe defaults", () => {
  const { handle } = setup(null);
  assert.ok(Number.isNaN(handle.duration()));
  assert.equal(handle.currentTime(), 0);
  assert.equal(handle.playbackRate(), 1);
  assert.equal(handle.video(), null);
  assert.equal(handle.container(), null);
});

test("events and video-change callbacks follow a replaced <video> element", () => {
  const v1 = new FakeVideo();
  const root = new FakeRoot(v1);
  const { handle, mutate } = setup(root);
  const seen: string[] = [];
  const videos: unknown[] = [];
  handle.onEvent("play", (ev) => seen.push(ev.type));
  handle.onVideoChange((v) => videos.push(v));
  v1.fire("play");
  const v2 = new FakeVideo();
  root.video = v2;
  mutate();
  assert.equal(v1.count("play"), 0);
  v1.fire("play");
  v2.fire("play");
  assert.deepEqual(seen, ["play", "play"]);
  assert.deepEqual(videos, [v2]);
});

test("a root that appears late is picked up; a re-created player is reported", () => {
  const ctx = setup(null);
  const changes: unknown[] = [];
  ctx.handle.onContainerChange((c) => changes.push(c));
  assert.equal(ctx.observer()[0].target, ctx.body);
  const wrapper = { id: "wrapper" };
  const r1 = new FakeRoot(new FakeVideo(), wrapper);
  ctx.setRoot(r1);
  ctx.mutate();
  assert.equal(ctx.observer()[0].target, wrapper);
  const r2 = new FakeRoot(new FakeVideo(), wrapper);
  ctx.setRoot(r2);
  ctx.mutate();
  assert.deepEqual(changes, [r1, r2]);
  assert.equal(ctx.handle.container(), r2 as unknown);
});

test("the observer only runs while someone listens; unsubscribing removes native listeners", () => {
  const v = new FakeVideo();
  const ctx = setup(new FakeRoot(v));
  ctx.handle.currentTime();
  assert.equal(ctx.observer().length, 0);
  const off = ctx.handle.onEvent("seeking", () => undefined);
  assert.equal(ctx.observer().length, 1);
  assert.equal(v.count("seeking"), 1);
  off();
  assert.equal(v.count("seeking"), 0);
  assert.equal(ctx.observer().length, 0);
});

test("dispose removes every listener and stops observing", () => {
  const v = new FakeVideo();
  const ctx = setup(new FakeRoot(v));
  ctx.handle.onEvent("play", () => undefined);
  ctx.handle.onVideoChange(() => undefined);
  ctx.handle.dispose();
  assert.equal(v.count("play"), 0);
  assert.equal(ctx.observer().length, 0);
  assert.equal(ctx.handle.container(), null);
});
