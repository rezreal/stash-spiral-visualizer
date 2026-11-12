// The spiral shaders, GLSL ES 1.00 so the same source runs on WebGL2 and
// WebGL1. Anti-aliasing is analytic (the band coordinate's gradient is known
// in closed form), so no OES_standard_derivatives is needed.
//
// Band coordinate: x = colors * (arms * theta / 2pi + twist * (r + LOG_K * ln r)),
// an Archimedean spiral with a little logarithmic winding toward the centre.
// One unit of x is one band; the band index picks the palette color. Where the
// bands get finer than about a pixel (the centre) they fade to the palette
// mean instead of aliasing into moire.

export const MAX_SHADER_COLORS = 8;

export const VERTEX_SHADER = `
attribute vec2 aPos;
void main() {
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

export const FRAGMENT_SHADER = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif

uniform vec2 uResolution;
uniform float uAngle;
uniform float uZoom;
uniform float uTwist;
uniform float uArms;
uniform float uStyle;
uniform float uContrast;
uniform float uBrightness;
uniform float uGlow;
uniform vec3 uColors[${MAX_SHADER_COLORS}];
uniform float uColorCount;
uniform vec3 uMean;
uniform vec3 uGlowColor;

const float TAU = 6.28318530718;
const float LOG_K = 0.15;

// GLSL ES 1.00 only allows constant (loop) indices into uniform arrays
vec3 paletteColor(float i) {
  float k = mod(i, uColorCount);
  vec3 c = uColors[0];
  for (int j = 0; j < ${MAX_SHADER_COLORS}; j++) {
    if (abs(float(j) - k) < 0.5) c = uColors[j];
  }
  return c;
}

void main() {
  float m = min(uResolution.x, uResolution.y);
  vec2 p = (gl_FragCoord.xy - 0.5 * uResolution) / (0.5 * m);
  float rScreen = length(p);
  p /= uZoom;
  float r = max(length(p), 1e-4);
  float theta = atan(p.y, p.x) + uAngle;

  float x = uColorCount * (uArms * theta / TAU + uTwist * (r + LOG_K * log(r)));
  // pixel footprint in band units: |grad x| * (one pixel in p units)
  float g1 = uArms / (TAU * r);
  float g2 = uTwist * (1.0 + LOG_K / r);
  float w = max(uColorCount * sqrt(g1 * g1 + g2 * g2) * 2.0 / (m * uZoom), 1e-4);

  float i = floor(x);
  float f = x - i;
  vec3 c0 = paletteColor(i);
  vec3 cNext = paletteColor(i + 1.0);
  vec3 col;

  if (uStyle < 0.5) {
    // classic: hard bands, box-filtered across each edge
    vec3 cPrev = paletteColor(i - 1.0);
    float tNext = clamp(0.5 + (f - 1.0) / w, 0.0, 1.0);
    float tPrev = clamp(0.5 - f / w, 0.0, 1.0);
    col = c0 * (1.0 - tNext - tPrev) + cNext * tNext + cPrev * tPrev;
    col = mix(col, uMean, smoothstep(0.4, 1.0, w));
  } else if (uStyle < 1.5) {
    // colour: a continuous gradient through the palette
    col = mix(c0, cNext, smoothstep(0.0, 1.0, f));
    col = mix(col, uMean, smoothstep(0.6, 1.5, w));
  } else {
    // glow: soft bands that light up mid-band, and a bloom toward the centre
    vec3 grad = mix(c0, cNext, smoothstep(0.0, 1.0, f));
    float soft = 0.5 - 0.5 * cos(TAU * f);
    col = grad * (0.35 + 0.65 * soft);
    col = mix(col, uMean * 0.675, smoothstep(0.6, 1.5, w));
    col += uGlowColor * uGlow * exp(-2.5 * rScreen);
  }

  col = uMean + (col - uMean) * uContrast;
  col *= 1.0 - 0.5 * smoothstep(0.6, 2.0, rScreen);
  col *= uBrightness;
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;
