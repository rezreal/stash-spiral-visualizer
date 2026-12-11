// The spiral shaders, GLSL ES 1.00 so the same source runs on WebGL2 and
// WebGL1. One program per model: a shared prelude (camera, geometry, palette,
// band shading) plus the model's shade() function.
//
// Camera: every pixel gets a ray. Flat views aim at the convergence plane
// CONVERGE_Z ahead (half-height 1 unit) from an eye shifted by uEyeX, so the
// plane sits at screen depth; the 180° view casts equirectangular rays from
// parallel eyes. In mono (uEyeX = 0, uDepth = 0) a surface model's hit point
// is exactly the old normalised screen coordinate, so the classic spiral
// looks as it always did.
//
// Band coordinate: most models reduce to a band coordinate x (one unit per
// band, the integer part picks the palette color) shaded by bands(). Its
// pixel footprint comes from fwidth; x jumps by a whole number of palette
// cycles across the atan seam, so it is computed for two angle branches with
// seams on opposite sides and the smaller footprint is used. Where bands get
// finer than about a pixel they fade to the palette mean instead of aliasing
// into moire. WebGL2 gets the same source as GLSL ES 3.00 (fwidth is core
// there); WebGL1 needs OES_standard_derivatives, and without it (rare) a
// radial estimate stands in.

import { CONVERGE_Z } from "../stereo.ts";
import type { ModelId } from "./models.ts";

export const MAX_SHADER_COLORS = 8;

export const VERTEX_SHADER = `
attribute vec2 aPos;
void main() {
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

const f = (n: number) => (Number.isInteger(n) ? n.toFixed(1) : String(n));

const HEADER_V1 = `
#ifdef GL_OES_standard_derivatives
#extension GL_OES_standard_derivatives : enable
#define HAVE_DERIV 1
#endif
#define FRAG_OUT gl_FragColor
`;

const HEADER_V2 = `#version 300 es
#define HAVE_DERIV 1
#define FRAG_OUT outColor
`;

const PRELUDE = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif

uniform vec4 uViewport;      // x, y, w, h of this eye in pixels
uniform float uPixelAspect;  // displayed width / height of one pixel
uniform float uProjection;   // 0 flat, 1 equirect 180
uniform float uEyeX;         // eye position along x
uniform float uDepth;        // funnel depth of surface models (0 = flat)
uniform float uWell;         // 0..1 how deep the centre feels (darkening)
uniform float uFocus;        // 0..1 how soft the periphery gets (draws the eye to the centre)
uniform float uFade;         // 0..1 crossfade progress of this layer, >= 1 opaque
uniform float uAngle;
uniform float uTravel;
uniform float uTwist;
uniform float uArms;
uniform float uSides;
uniform float uDrive;
uniform float uStyle;
uniform float uContrast;
uniform float uBrightness;
uniform float uGlow;
uniform vec3 uColors[${MAX_SHADER_COLORS}];
uniform float uColorCount;
uniform vec3 uMean;
uniform vec3 uGlowColor;

#if __VERSION__ >= 300
out vec4 outColor;
#endif

const float TAU = 6.28318530718;
const float PI = 3.14159265359;
const float Z0 = ${f(CONVERGE_Z)};
const float LOG_K = 0.15;
// zoom of the endless fall: e-folds of scale per unit of travel (one per rotation)
const float FALL = 1.5;
// angular scale of surface patterns in the 180 degree view: q = 1 at ~40 degrees
const float DOME_Q = 1.43;

// GLSL ES 1.00 only allows constant (loop) indices into uniform arrays
vec3 paletteColor(float i) {
  float k = mod(i, uColorCount);
  vec3 c = uColors[0];
  for (int j = 0; j < ${MAX_SHADER_COLORS}; j++) {
    if (abs(float(j) - k) < 0.5) c = uColors[j];
  }
  return c;
}

// a smooth walk through the palette, t in color units
vec3 paletteSmooth(float t) {
  float i = floor(t);
  return mix(paletteColor(i), paletteColor(i + 1.0), smoothstep(0.0, 1.0, t - i));
}

// extra filter width toward the edges (uFocus): the same box filter that
// anti-aliases the bands softens them, so the periphery blurs, the centre stays sharp
float gBlur;
// the finest pattern this pixel saw (its footprint before the edge blur):
// above ~1 the pattern is finer than a pixel, see the vanishing point in main
float gFine;
float fine(float w) { gFine = max(gFine, w); return w + gBlur; }
#ifdef HAVE_DERIV
float footprint(float a, float b) { return fine(max(min(fwidth(a), fwidth(b)), 1e-4)); }
float footprint1(float a) { return fine(max(fwidth(a), 1e-4)); }
#else
float gFallbackW;
float footprint(float a, float b) { return fine(gFallbackW); }
float footprint1(float a) { return fine(gFallbackW); }
#endif

// classic / colour / glow shading of band coordinate x with footprint w
vec3 bands(float x, float w) {
  float i = floor(x);
  float fr = x - i;
  vec3 c0 = paletteColor(i);
  vec3 cNext = paletteColor(i + 1.0);
  vec3 col;
  if (uStyle < 0.5) {
    // classic: hard bands, box-filtered across each edge
    vec3 cPrev = paletteColor(i - 1.0);
    float tNext = clamp(0.5 + (fr - 1.0) / w, 0.0, 1.0);
    float tPrev = clamp(0.5 - fr / w, 0.0, 1.0);
    col = c0 * (1.0 - tNext - tPrev) + cNext * tNext + cPrev * tPrev;
    col = mix(col, uMean, smoothstep(0.4, 1.0, w));
  } else if (uStyle < 1.5) {
    // colour: a continuous gradient through the palette
    col = mix(c0, cNext, smoothstep(0.0, 1.0, fr));
    col = mix(col, uMean, smoothstep(0.6, 1.5, w));
  } else {
    // glow: soft bands that light up mid-band
    vec3 grad = mix(c0, cNext, smoothstep(0.0, 1.0, fr));
    float soft = 0.5 - 0.5 * cos(TAU * fr);
    col = grad * (0.35 + 0.65 * soft);
    col = mix(col, uMean * 0.675, smoothstep(0.6, 1.5, w));
  }
  return col;
}

// anti-aliased 50 % square wave of period 1: 1 in the outer halves
float square(float x, float w) {
  return clamp((abs(fract(x) - 0.5) - 0.25) / w + 0.5, 0.0, 1.0);
}

mat2 rot(float a) {
  float c = cos(a), s = sin(a);
  return mat2(c, s, -s, c);
}

// --- camera ---------------------------------------------------------------

// the ray of this pixel; rView: distance from the view centre in plane units (vignette, glow)
void cameraRay(out vec3 ro, out vec3 rd, out float rView) {
  vec2 local = gl_FragCoord.xy - uViewport.xy;
  ro = vec3(uEyeX, 0.0, 0.0);
  if (uProjection < 0.5) {
    vec2 disp = vec2(uViewport.z * uPixelAspect, uViewport.w);
    float m = min(disp.x, disp.y);
    vec2 p = (local * vec2(uPixelAspect, 1.0) - 0.5 * disp) / (0.5 * m);
    rd = normalize(vec3(p, Z0) - ro);
    rView = length(p);
  } else {
    vec2 uv = local / uViewport.zw;
    float lon = (uv.x - 0.5) * PI;
    float lat = (uv.y - 0.5) * PI;
    rd = vec3(cos(lat) * sin(lon), sin(lat), cos(lat) * cos(lon));
    float phi = acos(clamp(rd.z, -1.0, 1.0));
    rView = phi * DOME_Q;
  }
}

// --- geometry -------------------------------------------------------------

float funnel(float r) { return 1.0 / (1.0 + 3.0 * r * r); }

// where the ray meets a surface model's sheet at base distance zBase with
// funnel depth: a plane (flat views) or a dome around the viewer (180).
// Returns the pattern coordinate q; dist = distance along the ray.
vec2 surfaceAt(vec3 ro, vec3 rd, float zBase, float depth, out float dist) {
  vec2 q = vec2(0.0);
  float z = zBase;
  dist = zBase;
  if (uProjection < 0.5) {
    for (int k = 0; k < 4; k++) {
      float t = (z - ro.z) / max(rd.z, 1e-3);
      q = (ro.xy + rd.xy * t) * (Z0 / zBase);
      dist = t;
      z = zBase + depth * funnel(length(q));
    }
  } else {
    for (int k = 0; k < 4; k++) {
      float b = dot(ro, rd);
      float c = dot(ro, ro) - z * z;
      float t = -b + sqrt(max(b * b - c, 0.0));
      vec3 P = ro + rd * t;
      float phi = acos(clamp(P.z / length(P), -1.0, 1.0));
      vec2 dir = length(P.xy) > 1e-5 ? normalize(P.xy) : vec2(1.0, 0.0);
      q = dir * phi * DOME_Q;
      dist = t;
      z = zBase + depth * funnel(length(q));
    }
  }
  return q;
}

vec2 surfaceHit(vec3 ro, vec3 rd, out float dist) {
  return surfaceAt(ro, rd, Z0, uDepth, dist);
}

// inside of a tube of radius ~R along +z (the camera on its axis); radius may
// breathe with z (wobble). Returns (angle, z); dist = distance along the ray.
vec2 tunnelHit(vec3 ro, vec3 rd, float R, float wobble, out float dist) {
  float a = max(dot(rd.xy, rd.xy), 1e-6);
  float b = dot(ro.xy, rd.xy);
  float rad = R;
  float t = 0.0;
  for (int k = 0; k < 3; k++) {
    float c = dot(ro.xy, ro.xy) - rad * rad;
    t = (-b + sqrt(max(b * b - a * c, 0.0))) / a;
    float z = ro.z + rd.z * t;
    rad = R * (1.0 + wobble * exp(-0.05 * z) * sin(0.6 * z - TAU * 0.5 * uTravel));
  }
  vec3 P = ro + rd * t;
  dist = t;
  return vec2(atan(P.y, P.x), P.z);
}

// the two angle branches of a point: seams on the -x and the +x axis
vec2 angles(vec2 q) {
  float t1 = atan(q.y, q.x);
  float t2 = atan(-q.y, -q.x) + PI;
  return vec2(t1, t2);
}
`;

/** each model defines vec3 shade(vec3 ro, vec3 rd, float rView) */
const MODELS: Record<ModelId, string> = {
  // the endless fall: logarithmic arms look the same at every scale, so the
  // zoom toward the centre (uTravel) never runs out while the arms twist
  classic: `
float bandX(float r, float th) {
  return uColorCount * (uArms * th / TAU + uTwist * 0.6 * (log(r) - FALL * uTravel));
}
vec3 shade(vec3 ro, vec3 rd, float rView) {
  float dist;
  vec2 q = surfaceHit(ro, rd, dist);
  float r = max(length(q), 1e-4);
  vec2 th = angles(q) + uAngle;
  float xa = bandX(r, th.x);
  float w = footprint(xa, bandX(r, th.y));
  return bands(xa, w);
}`,

  // the original even arms (with a little logarithmic winding toward the centre):
  // they slide outward as they turn, a steady flow rather than a fall
  archimedean: `
float bandX(float r, float th) {
  return uColorCount * (uArms * th / TAU + uTwist * (r + LOG_K * log(r)));
}
vec3 shade(vec3 ro, vec3 rd, float rView) {
  float dist;
  vec2 q = surfaceHit(ro, rd, dist);
  float r = max(length(q), 1e-4);
  vec2 th = angles(q) + uAngle;
  float xa = bandX(r, th.x);
  float w = footprint(xa, bandX(r, th.y));
  return bands(xa, w);
}`,

  // many logarithmic arms, softly coloured, falling like the classic
  log: `
float bandX(float r, float th) {
  return uColorCount * (uArms * th / TAU + uTwist * 0.6 * (log(r) - FALL * uTravel));
}
vec3 shade(vec3 ro, vec3 rd, float rView) {
  float dist;
  vec2 q = surfaceHit(ro, rd, dist);
  float r = max(length(q), 1e-4);
  vec2 th = angles(q) + uAngle;
  float xa = bandX(r, th.x);
  float w = footprint(xa, bandX(r, th.y));
  return bands(xa, w);
}`,

  // rings spaced by scale, endlessly opening from the centre, gently rippled
  rings: `
vec3 shade(vec3 ro, vec3 rd, float rView) {
  float dist;
  vec2 q = surfaceHit(ro, rd, dist);
  float r = max(length(q), 1e-4);
  float th = atan(q.y, q.x);
  float ripple = 0.035 * (1.0 + uDrive) * sin(uSides * th + uAngle) * smoothstep(0.0, 0.6, r);
  float x = uColorCount * uTwist * 0.7 * (log(r) + ripple - FALL * uTravel);
  return bands(x, footprint1(x));
}`,

  // logarithmic arms along polygons that twist with depth, falling endlessly
  star: `
float bandX(float r, float th) {
  float l = log(r) - FALL * uTravel;
  float seg = TAU / uSides;
  float a = mod(th - 0.6 * l, seg) - 0.5 * seg;
  float lp = l + log(cos(a) / cos(0.5 * seg));
  return uColorCount * (uArms * th / TAU + uTwist * 0.55 * lp);
}
vec3 shade(vec3 ro, vec3 rd, float rView) {
  float dist;
  vec2 q = surfaceHit(ro, rd, dist);
  float r = max(length(q), 1e-4);
  vec2 th = angles(q) + uAngle;
  float xa = bandX(r, th.x);
  float w = footprint(xa, bandX(r, th.y));
  return bands(xa, w);
}`,

  // phyllotaxis: dots on the 13/21 lattice of log-polar space, streaming outward
  sunflower: `
// lattice coordinates; returns (distance to the dot centre in cells, colour index)
vec2 dots(float l, float th) {
  float s = th / TAU;
  float u = 13.0 * s + (21.0 / TAU) * l;
  float v = 21.0 * s - (13.0 / TAU) * l;
  float U = floor(u + 0.5), V = floor(v + 0.5);
  float d = length(vec2(u - U, v - V));
  return vec2(d, 21.0 * U - 13.0 * V);
}
vec3 shade(vec3 ro, vec3 rd, float rView) {
  float dist;
  vec2 q = surfaceHit(ro, rd, dist);
  float r = max(length(q), 1e-4);
  float l = log(r) * (uTwist / 6.0) - uTravel * 0.25;
  vec2 th = angles(q) + uAngle;
  vec2 a = dots(l, th.x);
  vec2 b = dots(l, th.y);
  float w = footprint(a.x, b.x);
  float radius = 0.3 + 0.04 * uDrive;
  float inDot = clamp((radius - a.x) / w + 0.5, 0.0, 1.0);
  float k = uColorCount > 2.5 ? 1.0 + mod(a.y, uColorCount - 1.0) : 1.0;
  vec3 dotCol = paletteColor(k) * (0.7 + 0.3 * (1.0 - a.x * a.x / (radius * radius)));
  vec3 col = mix(uColors[0], dotCol, inDot);
  // cells finer than a pixel: their average
  vec3 avg = mix(uColors[0], uMean, 0.6);
  return mix(col, avg, smoothstep(0.15, 0.5, w));
}`,

  // op-art checkerboard on the walls of a tube, gliding forward
  checker: `
vec3 shade(vec3 ro, vec3 rd, float rView) {
  float dist;
  vec2 tz = tunnelHit(ro, rd, 1.5, 0.0, dist);
  float th = tz.x + uAngle;
  float th2 = th + (tz.x < 0.0 ? TAU : 0.0);
  float n = 2.0 * uSides;
  float z = tz.y * (uTwist / 6.0) + uTravel * 1.5;
  float a1 = n * th / TAU, a2 = n * th2 / TAU;
  float b1 = z + uArms * th / TAU, b2 = z + uArms * th2 / TAU;
  float wa = footprint(a1, a2), wb = footprint(b1, b2);
  float sa = square(a1, wa), sb = square(b1, wb);
  float chk = sa * sb + (1.0 - sa) * (1.0 - sb);
  vec3 c0 = uColors[0];
  vec3 c1 = paletteColor(1.0);
  vec3 col = mix(c0, c1, chk);
  col = mix(col, 0.5 * (c0 + c1), smoothstep(0.3, 0.8, max(wa, wb)));
  // the far end fades to dark: a calm vanishing point
  return col * exp(-0.05 * dist);
}`,

  // spiral stripes on a gently breathing tube
  tunnel: `
float bandX(float th, float z) {
  return uColorCount * (uArms * th / TAU + z * uTwist * 0.12 + uTravel * 1.5);
}
vec3 shade(vec3 ro, vec3 rd, float rView) {
  float dist;
  vec2 tz = tunnelHit(ro, rd, 1.5, 0.08, dist);
  float th = tz.x + uAngle;
  float th2 = th + (tz.x < 0.0 ? TAU : 0.0);
  float xa = bandX(th, tz.y);
  float w = footprint(xa, bandX(th2, tz.y));
  vec3 col = bands(xa, w);
  return mix(col * exp(-0.045 * dist), uMean * 0.2, smoothstep(0.5, 1.5, w));
}`,

  // Escher's Droste twist of nested squares: an endless spiralling zoom
  droste: `
const float LN_S = 1.6094379; // ln 5: one turn = one scale step
float bandX(float l, float th) {
  float re = l + th * LN_S / TAU;
  float im = th - l * LN_S / TAU;
  float sq = re + log(max(abs(cos(im)), abs(sin(im))));
  float per = max(1.0, floor(uTwist / 2.0 + 0.5));
  return uColorCount * per * (sq / LN_S - uTravel * 0.5);
}
vec3 shade(vec3 ro, vec3 rd, float rView) {
  float dist;
  vec2 q = surfaceHit(ro, rd, dist);
  float l = log(max(length(q), 1e-4));
  vec2 th = angles(q) + uAngle * 0.25;
  float xa = bandX(l, th.x);
  float w = footprint(xa, bandX(l, th.y));
  return bands(xa, w);
}`,

  // mirrors: the wedge contents turn while the mirrors stand still
  kaleido: `
vec3 shade(vec3 ro, vec3 rd, float rView) {
  float dist;
  vec2 q = surfaceHit(ro, rd, dist);
  float r = length(q);
  float seg = TAU / uSides;
  float a = mod(atan(q.y, q.x) + TAU, seg);
  a = min(a, seg - a);
  vec2 f = rot(uAngle) * (r * vec2(cos(a), sin(a)));
  // rings around a point that orbits inside the wedge: mirrored, they make rosettes
  vec2 c = vec2(0.55 + 0.15 * sin(TAU * uTravel * 0.1), 0.0);
  float x = uColorCount * (uTwist * 0.45 * length(f - c) + uTwist * 0.12 * r - uTravel);
  return bands(x, footprint1(x));
}`,

  // translucent swirling veils at three depths, with a few far specks
  nebula: `
float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float noise(vec2 p) {
  vec2 i = floor(p), fr = fract(p);
  vec2 u = fr * fr * (3.0 - 2.0 * fr);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int k = 0; k < 4; k++) {
    v += a * noise(p);
    p = rot(0.7) * p * 2.03 + 11.7;
    a *= 0.5;
  }
  return v;
}
vec3 shade(vec3 ro, vec3 rd, float rView) {
  vec3 col = uColors[0] * 0.6;
  float trans = 1.0;
  // three veils fly toward the viewer, each recycled far away (front to back)
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float ph = fract(uTravel * 0.12 + fi / 3.0);
    float zl = Z0 * mix(4.2, 0.9, ph);
    float vis = smoothstep(0.0, 0.25, ph) * (1.0 - smoothstep(0.8, 1.0, ph));
    fi = floor(uTravel * 0.12 + fi / 3.0) * 3.0 + fi;
    float dist;
    vec2 q = surfaceAt(ro, rd, zl, 0.0, dist) * (zl / Z0);
    float r = length(q);
    vec2 qs = rot(uAngle * (1.0 - 0.08 * mod(fi, 3.0)) + uTwist * 0.35 * log(max(r, 0.05))) * q;
    float n = fbm(qs * 0.8 + vec2(mod(fi, 17.0) * 7.3, 0.0));
    float env = exp(-0.9 * r) * (1.0 + 0.3 * uDrive);
    float dens = smoothstep(0.36, 0.8, n) * env * 1.05 * vis;
    vec3 c = paletteSmooth(1.0 + n * (uColorCount - 1.0) + mod(fi, 3.0) * 0.5);
    col += trans * dens * c;
    trans *= 1.0 - dens * 0.6;
  }
  // far specks for depth reference
  float dist;
  vec2 q = surfaceAt(ro, rd, Z0 * 3.0, 0.0, dist);
  vec2 g = rot(uAngle * 0.5) * q * 14.0;
  vec2 cell = floor(g);
  float h = hash(cell);
  float d = length(fract(g) - 0.5 - 0.3 * (vec2(hash(cell + 3.1), hash(cell + 7.7)) - 0.5));
  col += trans * step(0.93, h) * smoothstep(0.12, 0.0, d) * uGlowColor * 0.6;
  return col;
}`,
};

const MAIN = `
void main() {
  vec3 ro, rd;
  float rView;
  cameraRay(ro, rd, rView);
#ifndef HAVE_DERIV
  gFallbackW = 2.5 / (max(rView, 0.03) * uViewport.w);
#endif
  gBlur = uFocus * 0.6 * smoothstep(0.3, 1.7, rView);
  gFine = 0.0;
  vec3 col = shade(ro, rd, rView);
  // the well: the centre sinks into darkness, the eye falls toward it
  col *= 1.0 - 0.6 * uWell * (1.0 - smoothstep(0.0, 0.5, rView));
  if (uStyle > 1.5) col += uGlowColor * uGlow * exp(-2.5 * rView);
  col = uMean + (col - uMean) * uContrast;
  col *= 1.0 - 0.5 * smoothstep(0.6, 2.0, rView);
  // 180 degree view: a calm, dark surround beyond ~70 degrees and behind
  if (uProjection > 0.5) col *= smoothstep(0.0, 0.4, rd.z);
  // the vanishing point: where the pattern gets finer than a pixel it would
  // average to a flat grey disc (in 180° you look straight into it, a big
  // grey patch); there - and only there, so the eye sees as deep as the
  // resolution allows - it falls away into darkness instead. After the glow
  // and the contrast, which would lift it back to the mean.
  col *= 1.0 - 0.96 * smoothstep(0.7, 1.6, gFine);
  col *= uBrightness;
  // crossfade: the new model opens from the centre outward, as if falling through the old one
  float alpha = 1.0;
  if (uFade < 1.0) {
    float t = uFade * uFade * (3.0 - 2.0 * uFade);
    float R = mix(-0.6, 3.0, t);
    alpha = max(1.0 - smoothstep(R - 0.8, R, rView), smoothstep(0.7, 1.0, t));
  }
  FRAG_OUT = vec4(clamp(col, 0.0, 1.0), alpha);
}
`;

const VERTEX_V2 = `#version 300 es
in vec2 aPos;
void main() {
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

export type GlslVersion = 1 | 2;

/** the vertex shader for a WebGL version */
export function vertexShader(version: GlslVersion = 1): string {
  return version === 2 ? VERTEX_V2 : VERTEX_SHADER;
}

const sources = new Map<string, string>();

/** the fragment shader of a model, for WebGL1 (GLSL ES 1.00) or WebGL2 (3.00) */
export function fragmentShader(model: ModelId, version: GlslVersion = 1): string {
  const key = `${model}/${version}`;
  let s = sources.get(key);
  if (!s) {
    s = (version === 2 ? HEADER_V2 : HEADER_V1) + PRELUDE + (MODELS[model] ?? MODELS.classic) + MAIN;
    sources.set(key, s);
  }
  return s;
}

/** the model ids that have shader code (all of MODELS in models.ts) */
export const SHADER_MODELS = Object.keys(MODELS) as ModelId[];

/** the classic model's fragment shader */
export const FRAGMENT_SHADER = fragmentShader("classic");
