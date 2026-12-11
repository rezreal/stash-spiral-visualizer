// The keyword element: one centred line of text, or in side-by-side stereo
// one copy per eye, placed (and squashed) so the word floats in front of the
// visuals. The engine still decides what shows and how strongly; this only
// lays it out.
import type { KeywordPlacement } from "../render/stereo.ts";

export interface KeywordLayer {
  show(text: string, opacity: number, scale: number): void;
  hide(): void;
  /** undefined = mono (centred by the stylesheet) with this font size */
  layout(placements: readonly KeywordPlacement[] | undefined, monoFontPx: number): void;
}

export function createKeywordLayer(el: HTMLElement): KeywordLayer {
  let eyes: HTMLElement[] = [];
  let places: readonly KeywordPlacement[] | undefined;
  let text = "";
  let scale = 1;

  const paint = () => {
    if (!places) {
      if (el.textContent !== text) el.textContent = text;
      el.style.transform = scale === 1 ? "" : `scale(${scale.toFixed(4)})`;
      return;
    }
    places.forEach((p, i) => {
      const e = eyes[i];
      if (e.textContent !== text) e.textContent = text;
      e.style.left = `${p.x.toFixed(1)}px`;
      e.style.top = `${p.y.toFixed(1)}px`;
      e.style.fontSize = `${Math.round(p.fontPx)}px`;
      e.style.transform = `translate(-50%, -50%) scale(${(p.scaleX * scale).toFixed(4)}, ${scale.toFixed(4)})`;
    });
  };

  return {
    show(t, opacity, s) {
      text = t;
      scale = s;
      el.style.opacity = opacity.toFixed(3);
      paint();
    },
    hide() {
      if (el.style.opacity === "0" && text === "") return;
      text = "";
      el.style.opacity = "0";
      paint();
    },
    layout(next, monoFontPx) {
      if (!next || next.length < 2) {
        if (places) {
          el.classList.remove("is-stereo");
          for (const e of eyes) e.remove();
          eyes = [];
          places = undefined;
        }
        el.style.fontSize = `${Math.round(monoFontPx)}px`;
        paint();
        return;
      }
      if (!places) {
        el.textContent = "";
        el.style.transform = "";
        el.classList.add("is-stereo");
      }
      while (eyes.length < next.length) {
        const e = el.ownerDocument.createElement("span");
        e.className = "spiralviz-keyword-eye";
        el.appendChild(e);
        eyes.push(e);
      }
      places = next;
      paint();
    },
  };
}
