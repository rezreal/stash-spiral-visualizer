import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { canRoute, createAudioRouter, createMediaTap, type AnalyserLike, type AudioNodeLike, type ContextLike } from "../../src/audio/tap.ts";
import { flush } from "../fakes/clock.ts";

class Node implements AudioNodeLike {
  out = new Set<AudioNodeLike>();
  name: string;
  constructor(name: string) {
    this.name = name;
  }
  connect(d: AudioNodeLike) {
    this.out.add(d);
    return d;
  }
  disconnect(d?: AudioNodeLike) {
    if (d) this.out.delete(d);
    else this.out.clear();
  }
}

class Analyser extends Node implements AnalyserLike {
  fftSize = 2048;
  smoothingTimeConstant = 0.8;
  get frequencyBinCount() {
    return this.fftSize / 2;
  }
  fill = 0;
  getByteFrequencyData(a: Uint8Array) {
    a.fill(this.fill);
  }
}

class FakeContext implements ContextLike {
  state = "suspended";
  sampleRate = 48000;
  destination = new Node("destination");
  allowResume = false;
  sources: { media: unknown; node: Node }[] = [];
  claimed = new Set<unknown>();
  onState?: () => void;
  async resume() {
    if (this.allowResume) {
      this.state = "running";
      this.onState?.();
    } else throw new Error("NotAllowedError");
  }
  createMediaElementSource(media: never) {
    if (this.claimed.has(media)) throw new Error("InvalidStateError");
    this.claimed.add(media);
    const node = new Node("source");
    this.sources.push({ media, node });
    return node;
  }
  createAnalyser() {
    return new Analyser("analyser");
  }
  createGain() {
    return new Node("gain");
  }
  addEventListener(_: "statechange", fn: () => void) {
    this.onState = fn;
  }
}

const ORIGIN = "https://stash.local";
const media = (src = `${ORIGIN}/scene/1/stream`) => ({ currentSrc: src, crossOrigin: null });

describe("canRoute", () => {
  it("routes same-origin, blob/MSE and CORS sources only", () => {
    assert.equal(canRoute(media(), ORIGIN), true);
    assert.equal(canRoute(media("/scene/1/stream.mp4"), ORIGIN), true);
    assert.equal(canRoute(media("blob:https://stash.local/abc"), ORIGIN), true);
    assert.equal(canRoute(media("https://cdn.other/x.mp3"), ORIGIN), false, "would go silent");
    assert.equal(canRoute({ currentSrc: "https://cdn.other/x.mp3", crossOrigin: "anonymous" }, ORIGIN), true);
    assert.equal(canRoute({ currentSrc: "", src: "" }, ORIGIN), false, "no source yet");
  });
});

describe("audio router", () => {
  it("never routes while the context is suspended (the element keeps playing unrouted)", async () => {
    const ctx = new FakeContext();
    const r = createAudioRouter({ createContext: () => ctx, origin: ORIGIN });
    const m = media();
    assert.equal(r.sourceFor(m), undefined, "no context yet");
    assert.equal(await r.resume(), false);
    assert.equal(r.sourceFor(m), undefined);
    assert.equal(ctx.sources.length, 0);
  });

  it("routes once running: one source per element, connected to the destination, cached", async () => {
    const ctx = new FakeContext();
    ctx.allowResume = true;
    let changes = 0;
    const r = createAudioRouter({ createContext: () => ctx, origin: ORIGIN });
    r.onStateChange(() => changes++);
    assert.equal(await r.resume(), true);
    assert.ok(changes >= 1);
    const m = media();
    const s1 = r.sourceFor(m) as Node;
    assert.ok(s1);
    assert.ok(s1.out.has(ctx.destination), "sound keeps playing");
    assert.equal(r.sourceFor(m), s1);
    assert.equal(ctx.sources.length, 1);
    // a replaced element gets its own source
    const m2 = media();
    assert.notEqual(r.sourceFor(m2), s1);
    assert.equal(ctx.sources.length, 2);
  });

  it("an element claimed elsewhere is remembered and never retried", async () => {
    const ctx = new FakeContext();
    ctx.allowResume = true;
    const m = media();
    ctx.claimed.add(m);
    const r = createAudioRouter({ createContext: () => ctx, origin: ORIGIN });
    await r.resume();
    const warn = console.warn;
    console.warn = () => undefined;
    try {
      assert.equal(r.sourceFor(m), undefined);
      ctx.claimed.delete(m);
      assert.equal(r.sourceFor(m), undefined, "not retried");
    } finally {
      console.warn = warn;
    }
  });

  it("does not route a cross-origin element, but tries again once it has a usable source", async () => {
    const ctx = new FakeContext();
    ctx.allowResume = true;
    const r = createAudioRouter({ createContext: () => ctx, origin: ORIGIN });
    await r.resume();
    const m = { currentSrc: "", crossOrigin: null as string | null };
    assert.equal(r.sourceFor(m), undefined);
    m.currentSrc = `${ORIGIN}/scene/2/stream`;
    assert.ok(r.sourceFor(m));
  });

  it("without Web Audio, resume is false and nothing breaks", async () => {
    const r = createAudioRouter({ createContext: () => undefined, origin: ORIGIN });
    assert.equal(await r.resume(), false);
    assert.equal(r.sourceFor(media()), undefined);
    assert.equal(r.context(), undefined);
    await flush();
  });
});

describe("media tap", () => {
  it("hangs an analyser and renderer branches on the source without touching the destination link", () => {
    const ctx = new FakeContext();
    const source = new Node("source");
    source.connect(ctx.destination);
    const tap = createMediaTap(ctx, source);
    assert.equal(source.out.size, 2);
    const b = tap.branch();
    assert.equal(b.context, ctx);
    assert.ok(source.out.has(b.source));
    // a renderer that disconnects "its" source only cuts its own branch
    b.source.disconnect();
    assert.ok(source.out.has(ctx.destination));
    b.release();
    assert.ok(!source.out.has(b.source));
    tap.dispose();
    assert.deepEqual([...source.out], [ctx.destination]);
  });

  it("reads bands from the analyser", () => {
    const ctx = new FakeContext();
    const source = new Node("source");
    const origCreate = ctx.createAnalyser.bind(ctx);
    let an: Analyser | undefined;
    ctx.createAnalyser = () => (an = origCreate() as Analyser);
    const tap = createMediaTap(ctx, source);
    an!.fill = 200;
    let v = tap.read(1 / 60);
    for (let i = 0; i < 60; i++) v = tap.read(1 / 60);
    assert.ok(v.level > 0.9 && v.bass > 0.9 && v.treble > 0.9);
    an!.fill = 0;
    for (let i = 0; i < 120; i++) v = tap.read(1 / 60);
    assert.ok(v.level < 0.05);
  });
});
