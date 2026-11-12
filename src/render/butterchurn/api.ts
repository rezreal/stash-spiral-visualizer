// What the lazily loaded chunk (chunk.ts -> plugin/assets/spiralviz-butterchurn.js)
// hands the main bundle, and the parts of Butterchurn's API we use.
// Butterchurn ships no types; these follow butterchurn 2.6.x.

export interface ButterchurnAudioLevels {
  timeByteArray: Uint8Array;
  timeByteArrayL: Uint8Array;
  timeByteArrayR: Uint8Array;
}

export interface ButterchurnVisualizer {
  connectAudio(node: AudioNode): void;
  disconnectAudio(node: AudioNode): void;
  /** preset: a converted preset object; blendTime in seconds */
  loadPreset(preset: object, blendTime: number): void;
  setRendererSize(width: number, height: number, opts?: { pixelRatio?: number; textureRatio?: number }): void;
  render(opts?: { audioLevels?: ButterchurnAudioLevels; elapsedTime?: number }): void;
}

export interface ButterchurnVisualizerOptions {
  width: number;
  height: number;
  pixelRatio?: number;
  textureRatio?: number;
}

export interface ButterchurnChunk {
  /**
   * audioContext null: no analysers are created, and every render() must pass
   * audioLevels (we pass silence)
   */
  createVisualizer(
    audioContext: AudioContext | null,
    canvas: HTMLCanvasElement,
    opts: ButterchurnVisualizerOptions,
  ): ButterchurnVisualizer;
  /** curated preset name -> preset object */
  presets: Record<string, object>;
}

/** the global the chunk assigns */
export const CHUNK_GLOBAL = "__spiralvizButterchurn";
