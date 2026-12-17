// The companion's instrument: the Astrolabe visualizer drawn into a square, without React. CompanionAvatar makes one per face and calls
// `frame` on every animation frame with what the companion is doing; this file owns the canvases, the WebGL core and every motion constant.
//
// FOUR TIERS (CompanionAvatar chooses), and the raymarched ferrofluid core is in every one, so the body takes its forms at any size:
// `disc` (the button, the home, the station's halo) is the core inside the breathing loop, as large as the forms' reach allows;
// `core` gives the loop more room and adds the echoes; `dial` (the station's portrait) is the whole rig: the core inside two armillary
// rings (their back halves behind it, their front halves over it), the loop, a bezel and the reticle that slews to what is being read
// and locks; `body` is the core ALONE, its forms reaching past the square, for a core that wears rings of its own (a chat's). Where WebGL is missing
// or lost, every tier falls back to a 2D chrome core.
//
// THE BODY TAKES A FORM FOR EACH THING IT DOES (the design system's Core): at rest a tide, one long bulge coming round on a slow swell;
// listening, a dish that faces the reader with what it hears standing on it as rings; speaking, lobes and spikes in time with the
// voice; thinking, it stiffens into a polyhedron whose facets hold, then turn and re-cut on a beat; reading, a mouth opens toward what
// it reads and the surface spirals down into it; writing, a tendril springs out at what it writes to, needles riding out along it.
// It never cuts between them: every form eases in and out (70 to 250 ms), and the tendril goes out and comes back on a spring.
//
// EVERYTHING IS READ FROM TOKENS. Colours come from tokens.css's custom properties on the host (the signal colours of her material, the
// ground, the accent, the warn dot, the chrome ramp), re-read a few times a second and eased, so a theme switch or a new material
// crossfades as the visualizer did. Nothing here hard-codes a colour of the system.
//
// MOTION CONSTANTS are the design system's (its brand book's Motion section): envelopes 16/75 ms (RMS) … 8/50 ms (high band); state eases
// 70 ms in / 200 ms out (thinking), 160 ms (speaking), 250 ms (listening); the lock spring ω = 2π·2.2, ζ = 0.62; the lobes ω = 2π·2.3,
// ζ = 0.36; reduced motion runs drift and rotation at 0.35×.

import { advanceSolderRun, drawSolderFlat, SOLDER_GLSL_SHADE, SOLDER_GLSL_SQUARE, SOLDER_GLSL_UNIFORMS, solderLed, type SolderFlatFrame } from '@/modules/companion/utils/solderMaterial';
import { CORE_BODY_SHARE } from '@/shared/constants';
import { coreGaugeRadius, coreGaugeScale } from '@/shared/utils';
import type { AstrolabeFrameInput, AstrolabeInstrument, AstrolabeTier, CompanionMaterial } from '@/shared/types';

const TAU = Math.PI * 2;
const DEG = Math.PI / 180;
/** Reduced motion: drift, rotation and ripple run at this fraction of their speed. */
const REDUCED_MOTION_RATE = 0.35;
/** How often the palette is read back from the tokens (a theme or material change crossfades within this). */
const PALETTE_READ_MS = 400;

type Rgb = [number, number, number];
type Vec3 = [number, number, number];

const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (current: number, target: number, dt: number, tau: number) => current + (target - current) * (1 - Math.exp(-dt / Math.max(1e-4, tau)));
const follow = (current: number, target: number, dt: number, attack: number, release: number) => ease(current, target, dt, target > current ? attack : release);
const wrapPi = (a: number) => {
  let x = (a + Math.PI) % TAU;
  if (x < 0) x += TAU;
  return x - Math.PI;
};
const norm3 = (p: Vec3): Vec3 => {
  const length = Math.hypot(p[0], p[1], p[2]) || 1;
  return [p[0] / length, p[1] / length, p[2] / length];
};
const rgba = (c: Rgb, alpha: number) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${clamp(alpha, 0, 1).toFixed(3)})`;
const reducedMotion = () => typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------------- palette: the tokens, parsed ---------------- */

type Palette = {
  ground: Rgb;
  signalA: Rgb;
  signalB: Rgb;
  loop: Rgb;
  halo: Rgb;
  /** What the body itself is lit in: the material's two signals and its halo AS THE NIGHT THEME DECLARES THEM, whatever theme is on. */
  bodyA: Rgb;
  bodyB: Rgb;
  bodyHalo: Rgb;
  accent: Rgb;
  quiet: Rgb;
  warn: Rgb;
  danger: Rgb;
  /**
   * What a lone body's gauges are filled in, by how high the measure runs: grey, then yellow, then red, whatever the body is made
   * of, so the colour says the reading and nothing else. By day each is lighter than the theme's own ink, which is made dark
   * enough to be read as text and stood as a near-black band round the body.
   */
  gaugeQuiet: Rgb;
  gaugeWarn: Rgb;
  gaugeDanger: Rgb;
  chrome: [Rgb, Rgb, Rgb, Rgb, Rgb];
  mono: string;
  light: boolean;
};

let colourProbe: CanvasRenderingContext2D | null = null;
/** Any CSS colour the tokens hold (hex, rgb(), rgba()) as an RGB triple, through the canvas's own parser. */
function parseColour(value: string, fallback: string): Rgb {
  if (!colourProbe) {
    const probe = document.createElement('canvas');
    probe.width = 1;
    probe.height = 1;
    colourProbe = probe.getContext('2d');
  }
  if (!colourProbe) return [0, 0, 0];
  colourProbe.fillStyle = '#000000';
  colourProbe.fillStyle = value.trim() || fallback;
  const parsed = String(colourProbe.fillStyle);
  if (parsed.startsWith('#')) {
    const n = parseInt(parsed.slice(1, 7), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  const parts = /rgba?\(([^)]+)\)/.exec(parsed)?.[1].split(',').map(parseFloat) ?? [0, 0, 0];
  return [parts[0], parts[1], parts[2]];
}

function luminance(c: Rgb): number {
  const channel = (x: number) => {
    const v = x / 255;
    return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * channel(c[0]) + 0.7152 * channel(c[1]) + 0.0722 * channel(c[2]);
}

/**
 * The palette of `material` as the host's tokens declare it now (Mercury reads the plain `--signal-*`; the others their own).
 *
 * THE BODY KEEPS ONE LIGHTING IN BOTH THEMES. Everything drawn on the page's own ground (the loop, the rings, the reticle, the
 * words) follows the theme, because it has to read against that ground. The body does not stand on the ground: it is a lit
 * object, and the day theme's signals are inks made dark enough to read on a pale page, which lit an amber or a violet body
 * dim and muddy. So the body's colours are read off `night`, an element that carries the night theme's tokens whatever theme
 * the page is in.
 */
function readPalette(host: HTMLElement, night: HTMLElement, material: CompanionMaterial): Palette {
  const style = getComputedStyle(host);
  const token = (name: string, fallback: string) => parseColour(style.getPropertyValue(`--${name}`), fallback);
  const nightStyle = getComputedStyle(night);
  const lit = (name: string, fallback: string) => parseColour(nightStyle.getPropertyValue(`--${name}`), fallback);
  const prefix = material === 'mercury' ? '' : `${material}-`;
  const ground = token('canvas', '#08090b');
  const light = luminance(ground) > 0.4;
  const blend = (a: Rgb, b: Rgb, share: number): Rgb => [a[0] + (b[0] - a[0]) * share, a[1] + (b[1] - a[1]) * share, a[2] + (b[2] - a[2]) * share];
  return {
    ground,
    signalA: token(`${prefix}signal-a`, '#f2a65a'),
    signalB: token(`${prefix}signal-b`, '#9ed3e6'),
    loop: token(`${prefix}signal-loop`, '#ecf2f7'),
    halo: token(`${prefix}signal-halo`, '#96b4cd'),
    bodyA: lit(`${prefix}signal-a`, '#f2a65a'),
    bodyB: lit(`${prefix}signal-b`, '#9ed3e6'),
    bodyHalo: lit(`${prefix}signal-halo`, '#96b4cd'),
    accent: token(material === 'mercury' ? 'accent' : material, '#f2a65a'),
    quiet: token('ink-mid', '#c9ced3'),
    warn: token('warn-dot', '#e8c45a'),
    danger: token('danger-dot', '#ff7b6b'),
    gaugeQuiet: light ? blend(token('ink-muted', '#555d65'), ground, 0.25) : token('ink-mid', '#c9ced3'),
    gaugeWarn: light ? blend(lit('warn-dot', '#e8c45a'), token('warn-dot', '#a37900'), 0.4) : token('warn-dot', '#e8c45a'),
    gaugeDanger: light ? blend(lit('danger-dot', '#ff7b6b'), token('danger-dot', '#c43a2f'), 0.4) : token('danger-dot', '#ff7b6b'),
    chrome: [token('chrome-highlight', '#ffffff'), token('chrome-light', '#dce1e6'), token('chrome-mid', '#8c939b'), token('chrome-dark', '#3b4046'), token('chrome-rim', '#b9c1c9')],
    mono: style.getPropertyValue('--font-mono').trim() || '"Geist Mono", ui-monospace, monospace',
    light,
  };
}

const PALETTE_COLOURS = ['ground', 'signalA', 'signalB', 'loop', 'halo', 'bodyA', 'bodyB', 'bodyHalo', 'accent', 'quiet', 'warn', 'danger', 'gaugeQuiet', 'gaugeWarn', 'gaugeDanger'] as const;

/** Eases the drawn palette toward the tokens' (a theme switch or a new material crossfades over about 180 ms). */
function easePalette(drawn: Palette, target: Palette, dt: number): void {
  for (const key of PALETTE_COLOURS) {
    for (let i = 0; i < 3; i++) drawn[key][i] = ease(drawn[key][i], target[key][i], dt, 0.18);
  }
  drawn.chrome = target.chrome;
  drawn.mono = target.mono;
  drawn.light = target.light;
}

const clonePalette = (p: Palette): Palette => ({
  ...p,
  ground: [...p.ground],
  signalA: [...p.signalA],
  signalB: [...p.signalB],
  loop: [...p.loop],
  halo: [...p.halo],
  bodyA: [...p.bodyA],
  bodyB: [...p.bodyB],
  bodyHalo: [...p.bodyHalo],
  accent: [...p.accent],
  quiet: [...p.quiet],
  warn: [...p.warn],
  danger: [...p.danger],
  gaugeQuiet: [...p.gaugeQuiet],
  gaugeWarn: [...p.gaugeWarn],
  gaugeDanger: [...p.gaugeDanger],
});

/* ---------------- the core: raymarched ferrofluid in WebGL1 ---------------- */

const CORE_VERTEX = 'attribute vec2 aP;varying vec2 vUv;void main(){vUv=aP;gl_Position=vec4(aP,0.0,1.0);}';
/**
 * The visualizer's fragment shader, with these additions: by day (`uDay`) the halo blends as a tint instead of adding light; and two
 * materials of the app's own beside the visualizer's four, weighed in `uW2`: Homemade (torn kraft paper and masking tape round a
 * lamp) and Pixel (the picture drawn on a grid of big pixels, in three tones and an outline, as a sprite is).
 */
const CORE_FRAGMENT = `#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 vUv;
uniform float uTime, uR, uBound, uSpikeH, uSpikeB, uSpikeN, uBreath, uThink, uHalo, uEnergy, uPx, uStepK, uFlow, uDay;
/* the kinetic states: how much of each is present (0 to 1), and what drives it */
uniform float uListen, uRead, uWrite, uSwell, uFacetT;
uniform vec4 uTide, uRip, uTen;
uniform vec3 uAim;
uniform mat3 uFacet;
uniform vec3 uL0, uL1, uL2, uLA, uLK, uCA, uCB, uHaloC;
uniform vec4 uW, uW2;
${SOLDER_GLSL_UNIFORMS}
uniform vec4 uS0, uS1, uS2, uS3, uSA;
uniform mat3 uSpin;
uniform int uSteps;
const float PI = 3.14159265;
const float PHI = 1.61803399;
float h11(float x) { return fract(sin(x * 127.1 + 311.7) * 43758.5453); }
float smin(float a, float b, float k) { float h = max(k - abs(a - b), 0.0) / k; return min(a, b) - h * h * k * 0.25; }
float shockW(vec3 n, vec4 s, float a) {
  float x = acos(clamp(dot(n, s.xyz), -1.0, 1.0)) - s.w * 2.2;
  return a * exp(-x * x * 55.0) * cos(x * 22.0);
}
float crestW(vec3 n, vec4 s, float a) {
  float x = acos(clamp(dot(n, s.xyz), -1.0, 1.0)) - s.w * 2.2;
  return a * exp(-x * x * 900.0);
}
float box(vec3 r, vec3 d, vec2 hs, float soft) {
  vec3 u = normalize(cross(d, vec3(0.0, 1.0, 0.0)));
  vec3 v = cross(u, d);
  float c = dot(r, d);
  if (c <= 0.0) return 0.0;
  vec2 q = abs(vec2(dot(r, u), dot(r, v)) / c);
  vec2 e = vec2(1.0) - smoothstep(hs - soft, hs, q);
  return e.x * e.y;
}
float field(vec3 n) {
  return uLA.x * pow(max(dot(n, uL0), 0.0), uLK.x) + uLA.y * pow(max(dot(n, uL1), 0.0), uLK.y) + uLA.z * pow(max(dot(n, uL2), 0.0), uLK.z);
}
/* Thinking: the liquid stiffens into a polyhedron. Twenty-six planes on thirteen axes (a dodecahedron's six, an
   octahedron's four, a cube's three); the surface is whichever plane is nearest along n. Each plane sits at its own
   depth and the depths jump together on uFacetT, so faces appear, widen and are cut away: it holds, then re-forms. */
float facetR(vec3 q, vec3 a, float rho, float ph) {
  return (rho + 0.055 * sin(uFacetT * 2.4 + ph)) / max(abs(dot(q, a)), 0.05);
}
float facets(vec3 n) {
  vec3 q = uFacet * n;
  float r = facetR(q, vec3(0.0, 0.5257, 0.8507), 0.88, 0.0);
  r = min(r, facetR(q, vec3(0.0, -0.5257, 0.8507), 0.88, 1.9));
  r = min(r, facetR(q, vec3(0.5257, 0.8507, 0.0), 0.88, 3.7));
  r = min(r, facetR(q, vec3(-0.5257, 0.8507, 0.0), 0.88, 5.1));
  r = min(r, facetR(q, vec3(0.8507, 0.0, 0.5257), 0.88, 0.8));
  r = min(r, facetR(q, vec3(0.8507, 0.0, -0.5257), 0.88, 2.9));
  r = min(r, facetR(q, vec3(0.5774, 0.5774, 0.5774), 0.95, 4.4));
  r = min(r, facetR(q, vec3(-0.5774, 0.5774, 0.5774), 0.95, 1.3));
  r = min(r, facetR(q, vec3(0.5774, -0.5774, 0.5774), 0.95, 5.8));
  r = min(r, facetR(q, vec3(0.5774, 0.5774, -0.5774), 0.95, 2.4));
  r = min(r, facetR(q, vec3(1.0, 0.0, 0.0), 0.97, 3.2));
  r = min(r, facetR(q, vec3(0.0, 1.0, 0.0), 0.97, 0.4));
  r = min(r, facetR(q, vec3(0.0, 0.0, 1.0), 0.97, 4.9));
  return r - 1.0;
}
${SOLDER_GLSL_SQUARE}
float disp(vec3 n) {
  /* what is liquid about it goes still as it stiffens */
  float liquid = 1.0 - uThink;
  float d = liquid * uBreath * (sin(3.1 * n.x + uTime * 0.71) * sin(2.7 * n.y - uTime * 0.53) * sin(3.3 * n.z + uTime * 0.47) + 0.5 * sin(5.3 * n.y + 1.7 * n.x + uTime * 1.13));
  /* Idle: a tide. One long bulge whose axis slowly comes round, on a slow swell of the whole body. */
  float ta = dot(n, uTide.xyz);
  d += uTide.w * (1.5 * ta * ta - 0.5) + uSwell;
  if (uSq > 0.003) d += uSq * (sqR(n) - 1.0);
  if (uThink > 0.003) d += uThink * facets(n);
  /* Listening: it flattens into a dish that faces you, and what it hears stands on the dish as rings. */
  if (uListen > 0.003) {
    float cz = n.z, rho2 = max(1.0 - cz * cz, 0.0), rho = sqrt(rho2);
    d += uListen * (inversesqrt(rho2 / 1.21 + cz * cz / 0.3) - 1.0);
    float face = smoothstep(-0.05, 0.3, cz);
    d += uListen * uRip.z * cos(uRip.x * rho) * uRip.y * face * (1.0 - smoothstep(0.72, 0.9, rho));
    /* the lip of the dish */
    d += uListen * 0.03 * exp(-(rho - 0.9) * (rho - 0.9) * 90.0) * face;
  }
  /* Reading: a mouth opens toward what it reads, and the surface spirals down into it. */
  if (uRead > 0.003) {
    float th = acos(clamp(dot(n, uAim), -1.0, 1.0));
    vec3 ru = normalize(cross(uAim, vec3(0.0, 1.0, 0.001)));
    vec3 rv = cross(uAim, ru);
    float ph = atan(dot(n, rv), dot(n, ru));
    d -= uRead * 0.4 * exp(-th * th * 7.0);
    d += uRead * 0.05 * exp(-(th - 0.66) * (th - 0.66) * 16.0);
    d += uRead * 0.034 * sin(3.0 * ph + 7.0 * log(th + 0.08) + uTime * 5.0) * smoothstep(0.05, 0.3, th) * exp(-th * th * 1.3);
    /* what it drinks: a ring drawn in from the far side and swallowed, again and again */
    float g = fract(uTime * 0.8), tg = 2.5 * (1.0 - g);
    d += uRead * 0.03 * sin(PI * g) * exp(-(th - tg) * (th - tg) * 46.0);
  }
  if (uFlow > 0.0005) d += uFlow * sin(2.3 * n.x + uTime * 1.9 + 1.7 * sin(1.3 * n.y + uTime * 0.7)) * sin(2.9 * n.y - uTime * 1.4 + 1.1 * sin(1.7 * n.z - uTime * 0.9)) * sin(2.1 * n.z + uTime * 1.1);
  d += field(n);
  if (uSA.x > 0.0005) d += shockW(n, uS0, uSA.x);
  if (uSA.y > 0.0005) d += shockW(n, uS1, uSA.y);
  if (uSA.z > 0.0005) d += shockW(n, uS2, uSA.z);
  if (uSA.w > 0.0005) d += shockW(n, uS3, uSA.w);
  return d;
}
/* Ferrofluid spikes: true cone SDFs on a spherical Fibonacci lattice (nearest 4 lattice points),
   rising from the lobed surface and fused to it with a smooth-min meniscus. */
float spikes(vec3 p, vec3 n, float d) {
  vec3 pl = uSpin * n;
  float N = uSpikeN;
  float m = 1.0 - 1.0 / N;
  float ph = min(atan(pl.y, pl.x), PI);
  float z = pl.z;
  float k = max(2.0, floor(log(N * PI * sqrt(5.0) * max(1e-6, 1.0 - z * z)) / log(PHI * PHI)));
  float fk = pow(PHI, k) / sqrt(5.0);
  vec2 F = vec2(floor(fk + 0.5), floor(fk * PHI + 0.5));
  vec2 bz = -2.0 * F / N;
  vec2 bp = 2.0 * PI * (fract((F + 1.0) * PHI) - (PHI - 1.0));
  float det = bp.x * bz.y - bp.y * bz.x;
  mat2 inv = mat2(bz.y, -bz.x, -bp.y, bp.x) / det;
  vec2 c = floor(inv * vec2(ph, z - m));
  for (int s = 0; s < 4; s++) {
    vec2 o = vec2(mod(float(s), 2.0), floor(float(s) * 0.5));
    float i = dot(F, c + o);
    if (i < 0.0 || i > N - 1.0) continue;
    float a = 2.0 * PI * fract(i * PHI);
    float cz = m - 2.0 * i / N;
    float sz = sqrt(max(0.0, 1.0 - cz * cz));
    vec3 q = vec3(cos(a) * sz, sin(a) * sz, cz) * uSpin;
    /* spikes grow only where the body is pulled out into a mound, tallest at its crest */
    float g0 = pow(max(dot(q, uL0), 0.0), uLK.x), g1 = pow(max(dot(q, uL1), 0.0), uLK.y), g2 = pow(max(dot(q, uL2), 0.0), uLK.z);
    float e0 = max(uLA.x, 0.0) * g0, e1 = max(uLA.y, 0.0) * g1, e2 = max(uLA.z, 0.0) * g2;
    float ext = e0 + e1 + e2;
    float mask = max(smoothstep(0.01, 0.05, uLA.x) * smoothstep(0.35, 0.85, g0), max(smoothstep(0.01, 0.05, uLA.y) * smoothstep(0.35, 0.85, g1), smoothstep(0.01, 0.05, uLA.z) * smoothstep(0.35, 0.85, g2)));
    if (mask < 0.02) continue;
    float H = uR * uSpikeH * pow(mask, 0.6) * (0.72 + 0.28 * h11(i)) * (0.9 + 0.1 * sin(uTime * 6.0 - i * 2.3));
    if (H < 0.0004) continue;
    vec3 lm = normalize(uL0 * e0 + uL1 * e1 + uL2 * e2 + q * 1e-3);
    vec3 ax = normalize(mix(q, lm, 0.22 * mask));
    vec3 pb = p - q * (uR * (1.0 + ext - 0.015));
    float t = dot(pb, ax);
    float rho = length(pb - t * ax);
    float b = max(H * uSpikeB, 1e-4);
    vec2 w = vec2(rho, t - H);
    vec2 v = normalize(vec2(b, -H));
    float dc = dot(w, v) < 0.0 ? length(w) : dot(w, vec2(-v.y, v.x));
    dc = max(dc, -0.3 * uR - t);
    d = smin(d, dc, 0.6 * b + 0.15 * H);
  }
  return d;
}
/* Writing: a tendril reaches for the target with a bouton at its end, and needles ride out along it, point first.
   uTen = (how far it reaches beyond the surface in radii, its thickness, where the needles are, the bouton's size). */
float tendril(vec3 p, float d) {
  float s = dot(p, uAim);
  if (s < uR * 0.3) return d;
  vec3 tu = normalize(cross(uAim, vec3(0.0, 0.001, 1.0)));
  vec3 tv = cross(uAim, tu);
  float L = uR * (1.0 + uTen.x);
  float k = clamp((s - uR * 0.85) / max(L - uR * 0.85, 1e-3), 0.0, 1.0);
  /* it wavers like something alive, pinned at the root and at the target */
  float wv = sin(PI * k) * uR * 0.04;
  vec2 w = vec2(dot(p, tu), dot(p, tv)) - wv * vec2(sin(k * 9.0 - uTime * 6.0), 0.6 * cos(k * 7.0 - uTime * 4.6));
  float rad = uR * uTen.y * mix(2.6, 1.0, smoothstep(0.0, 0.45, k));
  for (int j = 0; j < 3; j++) {
    float f = fract(uTen.z + float(j) / 3.0);
    float x = k - f;
    /* a needle: widest at its tail, drawn to a point at the front */
    float prof = clamp(-x / 0.2, 0.0, 1.0) * smoothstep(-0.24, -0.2, x) * step(x, 0.0);
    rad += uR * 0.055 * prof * smoothstep(0.0, 0.1, f) * (1.0 - smoothstep(0.86, 1.0, f));
  }
  float dc = length(w) - rad;
  dc = max(dc, s - L);
  dc = min(dc, length(p - uAim * L) - uR * uTen.w);
  return smin(d, dc, uR * 0.1);
}
float map(vec3 p) {
  float r = length(p);
  vec3 n = p / max(r, 1e-4);
  float d = r - uR * (1.0 + disp(n));
  if (uTen.x > 0.004) d = tendril(p, d);
  if (uSpikeH > 0.006) {
    /* only pay for the spike lattice near a mound that is actually extruding */
    float near = max(step(0.01, uLA.x) * pow(max(dot(n, uL0), 0.0), uLK.x), max(step(0.01, uLA.y) * pow(max(dot(n, uL1), 0.0), uLK.y), step(0.01, uLA.z) * pow(max(dot(n, uL2), 0.0), uLK.z)));
    if (near > 0.15) d = spikes(p, n, d);
  }
  return d;
}
vec3 nrm(vec3 p) {
  const vec2 e = vec2(1.0, -1.0);
  float h = 0.0012;
  return normalize(e.xyy * map(p + e.xyy * h) + e.yyx * map(p + e.yyx * h) + e.yxy * map(p + e.yxy * h) + e.xxx * map(p + e.xxx * h));
}
float crest(vec3 n) {
  float c = 0.0;
  if (uSA.x > 0.0005) c += crestW(n, uS0, uSA.x);
  if (uSA.y > 0.0005) c += crestW(n, uS1, uSA.y);
  if (uSA.z > 0.0005) c += crestW(n, uS2, uSA.z);
  if (uSA.w > 0.0005) c += crestW(n, uS3, uSA.w);
  return c * 8.0;
}
vec3 env(vec3 r) {
  float key = box(r, normalize(vec3(-0.42, 0.55, 0.72)), vec2(0.34, 0.15), 0.06) * 2.2;
  float kick = box(r, normalize(vec3(0.62, -0.28, 0.73)), vec2(0.09, 0.3), 0.05) * 0.55;
  float top = smoothstep(0.86, 0.98, r.y) * 0.6;
  float hz = exp(-abs(r.y + 0.04) * 14.0) * 0.07;
  float ra = pow(max(dot(r, normalize(vec3(-0.98, -0.12, -0.1))), 0.0), 5.0);
  float rb = pow(max(dot(r, normalize(vec3(0.98, 0.02, -0.12))), 0.0), 5.0);
  return vec3(key + kick + top + hz) + uCA * ra * 0.95 + uCB * rb * 0.95;
}
/* Polished chrome: a studio sky/ground split with a crisp horizon, softboxes and dark rims for metallic contrast. */
vec3 envChrome(vec3 r) {
  float hy = r.y + 0.1;
  float sky = mix(0.58, 1.0, smoothstep(0.0, 0.85, hy));
  float gnd = mix(0.36, 0.12, smoothstep(0.0, -0.8, hy));
  float b = mix(gnd, sky, smoothstep(-0.012, 0.012, hy));
  b *= mix(1.0, 0.6, smoothstep(0.1, -0.6, r.z));
  float key = box(r, normalize(vec3(-0.42, 0.55, 0.72)), vec2(0.34, 0.15), 0.05) * 1.6;
  float strip = box(r, normalize(vec3(0.78, 0.12, 0.6)), vec2(0.05, 0.5), 0.02) * 1.3;
  float strip2 = box(r, normalize(vec3(-0.85, 0.2, 0.2)), vec2(0.05, 0.5), 0.02) * 0.9;
  float kick = box(r, normalize(vec3(-0.7, -0.05, -0.7)), vec2(0.06, 0.4), 0.02) * 0.9;
  float glow = exp(-abs(hy) * 14.0);
  vec3 c = vec3(b + key + strip + strip2 + kick);
  return c + uCA * 0.22 * glow * smoothstep(0.25, -0.65, r.x) + uCB * 0.22 * glow * smoothstep(-0.25, 0.65, r.x);
}
vec3 shChrome(vec3 r, float ndv, float cr) {
  vec3 F = mix(vec3(0.76, 0.78, 0.81), vec3(1.0), pow(1.0 - ndv, 5.0));
  return envChrome(r) * F * 1.05 + vec3(1.0) * cr;
}
vec3 shTube(vec3 n, vec3 r, float ndv, vec3 pos, float cr) {
  float fr = 0.04 + 0.96 * pow(1.0 - ndv, 5.0);
  vec3 glow = uCA * (0.07 + 0.42 * pow(ndv, 1.4)) * (0.55 + 0.9 * uEnergy);
  float y = pos.y / uR;
  float fx = 0.07 * sin(y * 8.0 + uTime * 1.4) * (0.35 + uEnergy);
  float dx = abs(pos.x / uR - fx);
  float fil = exp(-dx * 34.0) * (1.0 - smoothstep(0.38, 0.66, abs(y))) * (0.4 + 1.5 * uEnergy);
  vec3 c = glow * (1.0 - fr) + uCA * fil * 1.2 * (1.0 - fr) + vec3(1.0, 0.88, 0.7) * fil * fil * 0.5;
  return c + env(r) * fr * vec3(1.0, 0.84, 0.62) * 1.1 + vec3(1.0, 0.86, 0.66) * cr;
}
vec3 shWire(vec3 sn, float ndv, float dsp, float cr) {
  vec3 q = uSpin * sn;
  float lat = asin(clamp(q.y, -1.0, 1.0));
  float lon = atan(q.z, q.x);
  float aa = uPx / (uR * max(ndv, 0.2));
  float st = PI / 14.0;
  float la = abs(fract(lat / st + 0.5) - 0.5) * st;
  float lo = abs(fract(lon / st + 0.5) - 0.5) * st * cos(lat);
  float g = max(1.0 - smoothstep(0.0, aa * 1.1, la), 1.0 - smoothstep(0.0, aa * 1.1, lo));
  float cd = abs(fract(dsp * 24.0 + 0.5) - 0.5);
  float ct = (1.0 - smoothstep(0.03, 0.09, cd)) * smoothstep(0.045, 0.09, dsp);
  float fr = pow(1.0 - ndv, 2.5);
  return vec3(0.003, 0.01, 0.014) + uCA * g * (0.35 + 0.5 * ndv) + uCB * ct * 0.9 + uCA * fr * 0.6 + uCB * cr * 1.2;
}
/* Plasma: dark glass with a charge held in it. Filaments wander out from the middle to the wall, brighter where they touch it. */
float plFil(float phi, float rho, float base, float sp, float k) {
  float a = base + 0.55 * sin(uTime * sp + k) + 0.24 * sin(rho * 7.0 - uTime * (1.1 + sp) + k * 2.0);
  float d = abs(mod(phi - a + PI, 2.0 * PI) - PI) * max(rho, 0.08);
  return exp(-d * 26.0) * smoothstep(0.02, 0.3, rho);
}
vec3 shPlasma(vec3 sn, vec3 r, float ndv, float cr) {
  float rho = length(sn.xy);
  float phi = atan(sn.y, sn.x);
  float f = plFil(phi, rho, 0.4, 0.31, 0.0) + plFil(phi, rho, 2.5, 0.23, 1.7) + plFil(phi, rho, 4.4, 0.37, 3.1) + 0.7 * plFil(phi, rho, 5.6, 0.19, 4.6);
  f *= 0.55 + 1.3 * uEnergy + 0.45 * rho;
  float seed = exp(-rho * rho * 9.0);
  float fr = pow(1.0 - ndv, 3.0);
  vec3 c = vec3(0.012, 0.008, 0.022) + uCA * (0.05 + 0.5 * seed) + uCA * f * 0.9 + vec3(1.0, 0.92, 1.0) * (f * f * 0.45 + seed * seed * 0.5);
  return c * (1.0 - 0.6 * fr) + env(r) * (0.05 + 0.85 * pow(1.0 - ndv, 5.0)) * vec3(0.86, 0.82, 1.0) + uCB * fr * 0.5 + uCB * cr * 1.2;
}
/* What the materials of the app's own share: a hash and a value noise in three dimensions, the nearest two cells of a jittered lattice
   (x the distance to the nearest centre, y to the second, z the nearest cell's own number, w the second's), and the inverse of the
   picture's exposure (main), so a material that has colours of its own (paper, a sprite's inks) hands back exactly those colours. */
float h31(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float vnoise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = mix(mix(h31(i), h31(i + vec3(1.0, 0.0, 0.0)), f.x), mix(h31(i + vec3(0.0, 1.0, 0.0)), h31(i + vec3(1.0, 1.0, 0.0)), f.x), f.y);
  float b = mix(mix(h31(i + vec3(0.0, 0.0, 1.0)), h31(i + vec3(1.0, 0.0, 1.0)), f.x), mix(h31(i + vec3(0.0, 1.0, 1.0)), h31(i + vec3(1.0, 1.0, 1.0)), f.x), f.y);
  return mix(a, b, f.z);
}
vec4 cells(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  float d1 = 8.0, d2 = 8.0, id1 = 0.0, id2 = 0.0;
  for (int z = -1; z <= 1; z++) {
    for (int y = -1; y <= 1; y++) {
      for (int x = -1; x <= 1; x++) {
        vec3 g = vec3(float(x), float(y), float(z));
        vec3 c = i + g;
        float id = h31(c);
        vec3 o = g + 0.1 + 0.8 * vec3(id, h31(c + 17.0), h31(c + 41.0)) - f;
        float d = dot(o, o);
        if (d < d1) { d2 = d1; id2 = id1; d1 = d; id1 = id; }
        else if (d < d2) { d2 = d; id2 = id; }
      }
    }
  }
  return vec4(sqrt(d1), sqrt(d2), id1, id2);
}
vec3 untone(vec3 c) { return -log(max(vec3(1.0) - c, vec3(0.004))) / mix(1.25, 2.1, uDay); }
/* Homemade: a ball made at the kitchen table. Torn kraft paper pasted over it in pieces, each overlapping edge pale with its fibres
   and shading the piece under it; a band of masking tape round it; and a lamp inside, whose light shows through rows of holes
   pricked in the paper, glows faintly through the paper and the tape, and brightens with the voice and flickers while it thinks.
   The paper turns with the body (uSpin). Lit as paper is, from the key light, with none of the glass's glow. */
vec3 shHomemade(vec3 n, vec3 sn, float ndv, float cr) {
  vec3 q = uSpin * sn;
  vec3 L = normalize(vec3(-0.45, 0.6, 0.66));
  float dif = clamp((dot(n, L) + 0.35) / 1.35, 0.0, 1.0);
  float fibre = 0.5 * vnoise(q * 55.0) + 0.5 * vnoise(q * 140.0);
  vec3 w = q * 1.7 + 0.35 * vec3(vnoise(q * 5.0), vnoise(q * 5.0 + 9.1), vnoise(q * 5.0 + 4.7));
  vec4 cl = cells(w);
  float over = step(cl.w, cl.z);
  vec3 paper = uCA * (0.8 + 0.3 * cl.z) * (0.92 + 0.14 * fibre);
  /* one piece in five is newspaper, its print running across it in lines of words (faded out where a line would be finer than
     the pixels) */
  vec3 across = normalize(vec3(cos(cl.z * 40.0), sin(cl.z * 40.0), 0.5 * cos(cl.z * 17.0)));
  vec3 along = normalize(cross(across, q));
  float line = dot(q, across) * 36.0;
  float lineNo = floor(line);
  float at = dot(q, along) * 36.0 + 9.0 * h31(vec3(lineNo, cl.z, 1.0));
  float word = step(0.3, fract(at * 0.45)) * step(0.15, h31(vec3(lineNo, floor(at * 0.45), cl.z)));
  float print = (1.0 - smoothstep(0.1, 0.2, abs(fract(line) - 0.5))) * word * step(0.08, h31(vec3(lineNo, cl.z, 7.0)));
  float news = step(0.8, cl.z);
  paper = mix(paper, vec3(0.87, 0.84, 0.77) * (0.94 + 0.1 * fibre) * (1.0 - 0.3 * print * smoothstep(2.5, 5.0, uR / (36.0 * uPx))), news);
  /* a torn edge, ragged: the piece on top shows its pale fibres, the one under it a little of the edge's shadow */
  float edge = cl.y - cl.x + 0.06 * (fibre - 0.5) + 0.05 * (vnoise(q * 25.0) - 0.5);
  paper = over > 0.5 ? mix(paper, vec3(0.95, 0.9, 0.8), 0.8 * (1.0 - smoothstep(0.0, 0.05, edge))) : paper * mix(0.88, 1.0, smoothstep(0.0, 0.08, edge));
  /* the tape: a band round the body, its edges a little ragged, crinkled across its width */
  vec3 A = normalize(vec3(0.32, 0.86, -0.4));
  float b = dot(q, A);
  float hw = 0.16 + 0.014 * (vnoise(q * 30.0) - 0.5);
  float tape = 1.0 - smoothstep(hw - 0.01, hw + 0.004, abs(b));
  vec3 tapeC = uCB * (0.93 + 0.1 * vnoise(q * 70.0 + A * b * 40.0));
  /* the holes: rows of them round the body, each a little out of true and of its own size, as a hand pricks them */
  float lat = asin(clamp(q.y, -1.0, 1.0));
  float lon = atan(q.z, q.x);
  float st = 0.46;
  float row = floor(lat / st + 0.5);
  float cnt = max(1.0, floor(2.0 * PI * cos(row * st) / st));
  float ls = 2.0 * PI / cnt;
  float shift = 0.5 * mod(row, 2.0) * ls;
  float hc = floor((lon - shift) / ls + 0.5);
  float latc = row * st + (h31(vec3(row, hc, 3.7)) - 0.5) * 0.04;
  float lonc = hc * ls + shift + (h31(vec3(row, hc, 8.1)) - 0.5) * 0.04 / max(cos(latc), 0.3);
  float dl = mod(lon - lonc + PI, 2.0 * PI) - PI;
  float dh = length(vec2(lat - latc, dl * cos(lat)));
  float rr = 0.03 + 0.016 * h31(vec3(row, hc, 5.3));
  float aa = uPx / (uR * max(ndv, 0.25));
  float hole = 1.0 - smoothstep(rr - aa, rr + aa, dh);
  /* the lamp */
  float lamp = 0.75 + 1.5 * uEnergy + 0.4 * uThink * (0.5 + 0.5 * sin(uTime * 31.0) * sin(uTime * 7.3));
  float see = smoothstep(0.1, 0.6, ndv);
  vec3 c = paper * (0.24 + 0.8 * dif) + uCA * 0.05 * max(-n.y, 0.0) + uHaloC * 0.025 * lamp * ndv * ndv;
  vec3 H = normalize(L + vec3(0.0, 0.0, 1.0));
  vec3 taped = tapeC * (0.34 + 0.8 * dif) + vec3(1.0, 0.97, 0.9) * 0.22 * pow(max(dot(n, H), 0.0), 28.0);
  c = mix(c, taped, tape);
  c = mix(c, uHaloC * (0.55 + 0.6 * lamp), hole * see * (1.0 - tape));
  c += uHaloC * lamp * (0.18 * hole * tape + 0.25 * exp(-dh * dh / (rr * rr * 5.0)) * (1.0 - tape) * see);
  c *= mix(0.72, 1.0, smoothstep(0.0, 0.4, ndv));
  c += vec3(1.0, 0.92, 0.78) * cr * 0.25;
  return untone(clamp(c, 0.0, 0.985));
}
/* Pixel: an 8-bit sprite. main snaps the picture to a grid of big pixels; here each is lit in one of three tones of the material's
   ramp (its shadow, signal-a and signal-b), with an ordered dither where the light turns from one tone to the next, a hard
   highlight where the key light is reflected and the crest of a shock in the highlight's ink. A voice lifts the light a step. */
float bayer2(vec2 a) { a = floor(a); return fract(dot(a, vec2(0.5, a.y * 0.75))); }
float bayer4(vec2 a) { return bayer2(0.5 * a) * 0.25 + bayer2(a); }
vec3 shPixel(vec3 n, vec3 r, float cr, vec2 cell) {
  vec3 L = normalize(vec3(-0.5, 0.62, 0.6));
  float lit = clamp((dot(n, L) * 0.5 + 0.5) * 1.05 + 0.22 * uEnergy - 0.08, 0.0, 1.0);
  float step3 = clamp(floor(lit * 2.0 + 0.5 + 0.6 * (bayer4(cell) - 0.5)), 0.0, 2.0);
  vec3 c = step3 < 0.5 ? uCA * 0.42 : step3 < 1.5 ? uCA : uCB;
  vec3 hi = mix(uCB, vec3(1.0), 0.7);
  c = mix(c, hi, step(0.94, dot(r, L)));
  c = mix(c, hi, step(0.5, cr));
  return untone(clamp(c, 0.0, 0.985));
}
${SOLDER_GLSL_SHADE}
void main() {
  /* Pixel: the picture on a grid of big pixels, every ray cast from the middle of the pixel it falls in. Twelve to a radius, and
     never under three of the canvas's own, so a small core is still a sprite. It snaps at the middle of a crossfade. */
  float pg = max(uR / 12.0, uPx * 3.0);
  vec2 cell = floor(vUv / pg);
  float pixel = step(0.5, uW2.y);
  vec2 p2 = mix(vUv, (cell + 0.5) * pg, pixel);
  float rr2 = dot(p2, p2);
  float rl = sqrt(rr2);
  vec3 col = vec3(0.0);
  float alpha = 0.0;
  float b2 = uBound * uBound;
  if (rr2 < b2) {
    float zE = sqrt(b2 - rr2);
    vec3 ro = vec3(p2, zE);
    vec3 rd = vec3(0.0, 0.0, -1.0);
    float t = 0.0;
    float tEnd = 2.0 * zE;
    float dmin = 1e3;
    float d = 1.0;
    bool hit = false;
    for (int i = 0; i < 120; i++) {
      if (i >= uSteps) break;
      d = map(ro + rd * t);
      dmin = min(dmin, d);
      if (d < 0.0005) { hit = true; break; }
      t += max(d * uStepK, 0.0004);
      if (t > tEnd) break;
    }
    if (!hit && d < 0.004 && t <= tEnd) hit = true;
    if (hit) {
      vec3 pos = ro + rd * t;
      vec3 n = nrm(pos);
      float ndv = clamp(n.z, 0.0, 1.0);
      vec3 r = reflect(rd, n);
      float pl = length(pos);
      vec3 sn = pos / pl;
      float dsp = pl / uR - 1.0;
      float cr = crest(sn);
      vec3 c = vec3(0.0);
      if (uW.x > 0.002) c += uW.x * shChrome(r, ndv, cr);
      if (uW.y > 0.002) c += uW.y * shTube(n, r, ndv, pos, cr);
      if (uW.z > 0.002) c += uW.z * shWire(sn, ndv, dsp, cr);
      if (uW.w > 0.002) c += uW.w * shPlasma(sn, r, ndv, cr);
      if (uW2.x > 0.002) c += uW2.x * shHomemade(n, sn, ndv, cr);
      if (uW2.y > 0.002) c += uW2.y * shPixel(n, r, cr, cell);
      if (uW5 > 0.002) c += uW5 * shSolder(n, r, ndv, pos, sn, pl, cr);
      col = 1.0 - exp(-c * mix(1.25, 2.1, uDay));
      /* by day the body stands on a pale page, where the glow that lights it by night cannot be added and its dark glass reads as
         a dark ball: the same light is laid into the body instead, so it reads in its own colour in both themes. Paper and a
         sprite are not glass: they keep their own colours; a circuit board keeps most of its own. */
      col += uDay * 0.5 * uHaloC * (1.0 - col) * clamp(1.0 - uW2.x - uW2.y, 0.0, 1.0) * (1.0 - 0.7 * uW5);
      alpha = 1.0;
    } else {
      float e = 1.0 - smoothstep(0.0, uPx * 1.5, dmin);
      col = mix(mix(uHaloC * 0.6, vec3(0.6, 0.63, 0.67), uW.x), uCA * 0.5, uW2.x) * e;
      alpha = e;
      /* a sprite's outline: one pixel of its darkest ink all round it */
      if (pixel > 0.5) {
        float o = step(dmin, pg * mix(0.85, 1.15, uThink));
        col = uCA * 0.1 * o;
        alpha = o;
      }
    }
  }
  float rq = pow(pow(abs(p2.x), 6.0) + pow(abs(p2.y), 6.0), 0.1666667) / 0.86;
  float halo = uHalo * exp(-max(mix(rl, rq, uSq) - uR, 0.0) / (0.1 * uR)) * (1.0 - smoothstep(0.86, 1.0, rl));
  /* a sprite's glow is stepped too; paper's lamp glows less than glass does */
  if (pixel > 0.5) halo = floor(halo * 3.0 + 0.5) / 3.0;
  halo *= 1.0 - 0.55 * uW2.x;
  /* by day the halo blends as a tint instead of adding light: light cannot be added to a pale page, so the same glow is laid on
     it as its colour, at twice the cover it has by night */
  float cover = mix(0.25, 0.5, uDay);
  col += uHaloC * halo * mix(1.0, cover, uDay) * (1.0 - alpha);
  alpha = alpha + halo * cover * (1.0 - alpha);
  gl_FragColor = vec4(col, alpha);
}`;
const CORE_UNIFORMS = ['uFlow', 'uLK', 'uTime', 'uR', 'uBound', 'uSpikeH', 'uSpikeB', 'uSpikeN', 'uBreath', 'uThink', 'uHalo', 'uEnergy', 'uPx', 'uStepK', 'uL0', 'uL1', 'uL2', 'uLA', 'uW', 'uW2', 'uCA', 'uCB', 'uHaloC', 'uS0', 'uS1', 'uS2', 'uS3', 'uSA', 'uSpin', 'uSteps', 'uDay', 'uListen', 'uRead', 'uWrite', 'uSwell', 'uFacetT', 'uTide', 'uRip', 'uTen', 'uAim', 'uFacet', 'uW5', 'uSq', 'uLed', 'uRun'] as const;
type CoreUniforms = Partial<Record<(typeof CORE_UNIFORMS)[number], number | readonly number[] | Float32Array>>;

/** The spin of the spike lattice about a fixed tilted axis. */
function spinMatrix(angle: number): Float32Array {
  const ux = 0.28;
  const uy = 0.94;
  const uz = 0.19;
  const length = Math.hypot(ux, uy, uz);
  const x = ux / length;
  const y = uy / length;
  const z = uz / length;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const t = 1 - c;
  return new Float32Array([t * x * x + c, t * x * y + s * z, t * x * z - s * y, t * x * y - s * z, t * y * y + c, t * y * z + s * x, t * x * z + s * y, t * y * z - s * x, t * z * z + c]);
}

/** A turn of `angle` about any axis, column-major as the shader wants it. */
function axisTurn(ux: number, uy: number, uz: number, angle: number): number[] {
  const length = Math.hypot(ux, uy, uz) || 1;
  const x = ux / length;
  const y = uy / length;
  const z = uz / length;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const t = 1 - c;
  return [t * x * x + c, t * x * y + s * z, t * x * z - s * y, t * x * y - s * z, t * y * y + c, t * y * z + s * x, t * x * z + s * y, t * y * z - s * x, t * z * z + c];
}

/** The product of two turns, column-major. */
function turns(a: number[], b: number[]): Float32Array {
  const out = new Float32Array(9);
  for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) out[c * 3 + r] = a[r] * b[c * 3] + a[3 + r] * b[c * 3 + 1] + a[6 + r] * b[c * 3 + 2];
  return out;
}

/** Time that holds, then jumps: a beat every `tau` seconds, crossed in the first fifth of it. The polyhedron's facets turn on it. */
function stepped(t: number, tau: number): number {
  const x = t / tau;
  const f = x - Math.floor(x);
  const k = clamp(f / 0.2, 0, 1);
  return Math.floor(x) + k * k * (3 - 2 * k);
}

/** How far the tendril reaches beyond the surface, in core radii. */
const TENDRIL_REACH = 1.06;

type CoreGl = { draw: (uniforms: CoreUniforms) => void; destroy: () => void; lost: () => boolean };

/** The core's GL program on `canvas`, or null where the browser has no WebGL (the 2D chrome core stands in). */
function createCoreGl(canvas: HTMLCanvasElement): CoreGl | null {
  const options: WebGLContextAttributes = { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' };
  const gl = (canvas.getContext('webgl', options) ?? canvas.getContext('experimental-webgl', options)) as WebGLRenderingContext | null;
  if (!gl) return null;
  const compile = (type: number, source: string) => {
    const shader = gl.createShader(type);
    if (!shader) throw new Error('shader');
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(`shader: ${gl.getShaderInfoLog(shader) ?? ''}`);
    return shader;
  };
  let isLost = false;
  let program: WebGLProgram | null = null;
  const locations = new Map<string, WebGLUniformLocation | null>();
  const build = () => {
    program = gl.createProgram();
    if (!program) throw new Error('program');
    gl.attachShader(program, compile(gl.VERTEX_SHADER, CORE_VERTEX));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, CORE_FRAGMENT));
    gl.bindAttribLocation(program, 0, 'aP');
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(`link: ${gl.getProgramInfoLog(program) ?? ''}`);
    gl.useProgram(program);
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    locations.clear();
    for (const name of CORE_UNIFORMS) locations.set(name, gl.getUniformLocation(program, name));
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
  };
  try {
    build();
  } catch (error) {
    console.warn('[astrolabe] the core shader did not build; drawing the 2D chrome core', error);
    return null;
  }
  const onLost = (event: Event) => {
    event.preventDefault();
    isLost = true;
  };
  const onRestored = () => {
    try {
      build();
      isLost = false;
    } catch {
      // stays lost: the 2D core stands in
    }
  };
  canvas.addEventListener('webglcontextlost', onLost, false);
  canvas.addEventListener('webglcontextrestored', onRestored, false);
  return {
    lost: () => isLost,
    draw(uniforms) {
      if (isLost || !program) return;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(program);
      for (const [name, value] of Object.entries(uniforms)) {
        const location = locations.get(name);
        if (!location || value === undefined) continue;
        if (name === 'uSteps') gl.uniform1i(location, value as number);
        else if (typeof value === 'number') gl.uniform1f(location, value);
        else if (value.length === 3) gl.uniform3f(location, value[0], value[1], value[2]);
        else if (value.length === 4) gl.uniform4f(location, value[0], value[1], value[2], value[3]);
        else if (value.length === 9) gl.uniformMatrix3fv(location, false, value as Float32Array);
      }
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    },
    destroy() {
      canvas.removeEventListener('webglcontextlost', onLost);
      canvas.removeEventListener('webglcontextrestored', onRestored);
      try {
        gl.getExtension('WEBGL_lose_context')?.loseContext();
      } catch {
        // already gone
      }
    },
  };
}

/* ---------------- the instrument ---------------- */

type Shock = { dir: Vec3; age: number; amp: number };
type Echo = { age: number; amp: number };
type RingNode = { a: Vec3; b: Vec3 };

function ringBasis(iota: number, omega: number) {
  const co = Math.cos(omega);
  const so = Math.sin(omega);
  const ci = Math.cos(iota);
  const si = Math.sin(iota);
  return { U: [co, so, 0] as Vec3, V: [-so * ci, co * ci, si] as Vec3 };
}
function ringPoint(basis: { U: Vec3; V: Vec3 }, radius: number, theta: number): Vec3 {
  const c = Math.cos(theta);
  const s = Math.sin(theta);
  return [radius * (c * basis.U[0] + s * basis.V[0]), radius * (c * basis.U[1] + s * basis.V[1]), radius * (c * basis.U[2] + s * basis.V[2])];
}
const RETICLE_CORNERS: ReadonlyArray<readonly [number, number]> = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
/** Every material in the order of the shader's weights: the visualizer's four in `uW`, then the app's own in `uW2`. */
const MATERIALS: readonly CompanionMaterial[] = ['mercury', 'tube', 'wire', 'plasma', 'homemade', 'pixel', 'solder'];

function makeCanvas(host: HTMLElement): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.position = 'absolute';
  canvas.style.pointerEvents = 'none';
  canvas.style.display = 'block';
  host.appendChild(canvas);
  return canvas;
}

/**
 * Used by this module's CompanionAvatar: builds her face's instrument in `host` (an empty element that React gives no children) at
 * `tier`, and returns its `frame`, `resize` and `destroy` (see `AstrolabeInstrument`).
 */
export function createAstrolabeInstrument(host: HTMLElement, tier: AstrolabeTier, initialMaterial: CompanionMaterial): AstrolabeInstrument {
  // Behind the body: the dial's rings and printed face, and the back halves of the gauges a lone body wears.
  const back = tier === 'dial' || tier === 'body' ? makeCanvas(host) : null;
  const glCanvas = makeCanvas(host);
  const front = makeCanvas(host);
  const core = createCoreGl(glCanvas);
  if (!core) glCanvas.style.display = 'none';

  let size = 0;
  let material = initialMaterial;
  // The night theme's tokens, for the body's own lighting (`readPalette`): `.dark` declares them on whatever element wears it.
  const night = host.ownerDocument.createElement('span');
  night.className = 'dark';
  night.hidden = true;
  night.setAttribute('aria-hidden', 'true');
  host.appendChild(night);
  let targetPalette = readPalette(host, night, material);
  const palette = clonePalette(targetPalette);
  let paletteReadAt = 0;
  let quality = 1;
  let slowMs = 0;
  let fastMs = 0;

  // The instrument's envelopes and eases (`v`), the pointer and its lock (`dial`), the rings, the lobes and what rides out on an onset.
  // `work` is being at work at all (thinking, reading or writing): the rig follows it. `think`, `read` and `write` are the body's forms.
  // A lone body's two gauges as they are drawn: how full each is shown (it eases to its measure, so a ring is seen to grow), and
  // the surge a ring keeps for a moment after it grew.
  const gaugeShown: [number, number] = [0, 0];
  const gaugeSurge: [number, number] = [0, 0];
  const v = { t: 0, rest: 1, think: 0, work: 0, read: 0, write: 0, speak: 0, listen: 0, rms: 0, low: 0, mid: 0, high: 0, energy: 0, spikeEnv: 0, f0: 0, f0vis: 150, voicing: 0, presence: 1, drive: 0 };
  // Where the body's mouth faces and its tendril runs, and how far the tendril is out (a spring, with its speed).
  let aim: Vec3 = norm3([0.4, 0.45, 0.8]);
  let tendril = 0;
  let tendrilVel = 0;
  const dial = {
    az: 1.15, azVel: 0, lockErr: 1, locked: false, acquired: false, lockAmt: 0, lockPulse: 0, sweep: 0, thinkStart: 0, wasThinking: false, target: null as number | null,
    inPsi: 0, inPsiT: 0, inOmega: 0.4, inIota: 70 * DEG, midPsi: 2, midPsiT: 2, midOmega: 2.3, midIota: 54 * DEG, pitchDev: 0, walk: 0,
  };
  const nodes: RingNode = { a: [0.6, 0.6, 0.5], b: [-0.6, 0.5, 0.6] };
  const lobes = { a: [0, 0, 0], va: [0, 0, 0], d: [norm3([0.6, 0.6, 0.5]), norm3([-0.6, 0.5, 0.6]), norm3([0.3, 0.9, 0.35])] as Vec3[], k: [5, 5, 5] };
  const materialWeights: number[] = MATERIALS.map((m) => (m === material ? 1 : 0));
  let shocks: Shock[] = [];
  let echoes: Echo[] = [];
  let spin = 0;
  let clock = 0;
  let solderRun = 0;
  let seenOnsets = -1;
  let seenWord: string | null = null;

  const fit = (canvas: HTMLCanvasElement, cssSide: number, pixelScale: number, offset: number) => {
    const px = Math.max(1, Math.round(cssSide * pixelScale));
    if (canvas.width !== px || canvas.height !== px) {
      canvas.width = px;
      canvas.height = px;
    }
    canvas.style.width = `${cssSide}px`;
    canvas.style.height = `${cssSide}px`;
    canvas.style.left = `${offset}px`;
    canvas.style.top = `${offset}px`;
  };
  const dpr = () => Math.min(window.devicePixelRatio || 1, 2);
  const begin2d = (canvas: HTMLCanvasElement) => {
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    const scale = canvas.width / Math.max(1, flatSide());
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    return ctx;
  };

  /**
   * A canvas side near `reach` px that is centred on the square to the pixel: it differs from the square's side by an even count, so
   * the canvas overhangs the square by whole px at each side. An odd difference would hang it half a px off the square's middle.
   */
  const centredSide = (reach: number) => size + 2 * Math.round((reach - size) / 2);

  /** The side of the two flat canvases, in px: the square, and for a lone body the wider reach its forms and its orbiting gauges have. */
  const flatSide = () => (tier === 'body' ? centredSide(size * CORE_BODY_SHARE * 4.6) : size);

  /** The geometry of the square: loop radius `Ro`, core radius `R` and the GL canvas's side, by tier. */
  const geometry = () => {
    if (tier === 'dial') {
      const Ro = Math.max(40, size / 2 - 44);
      return { Ro, R: Ro / 2.3, glSide: 2 * Ro };
    }
    if (tier === 'core') {
      const R = size / 5.4;
      return { Ro: 2.3 * R, R, glSide: 4.6 * R };
    }
    // The body alone: `CORE_BODY_SHARE` of its square, on a canvas wide enough for its forms' reach (4.6 radii), which runs past the square.
    if (tier === 'body') return { Ro: size / 2, R: size * CORE_BODY_SHARE, glSide: size * CORE_BODY_SHARE * 4.6 };
    // The disc: the same body in the same square, with the loop drawn through the reach of its forms.
    return { Ro: size * 0.42, R: size / 4.6, glSide: size };
  };

  const resize = (next: number) => {
    size = Math.max(16, Math.round(next));
    const scale = dpr();
    const flat = flatSide();
    const flatOffset = (size - flat) / 2;
    if (back) fit(back, flat, scale, flatOffset);
    fit(front, flat, scale, flatOffset);
    if (core) {
      const { glSide } = geometry();
      const side = centredSide(glSide);
      const px = Math.max(64, Math.round(side * Math.min(scale, 1.5) * quality));
      if (glCanvas.width !== px) {
        glCanvas.width = px;
        glCanvas.height = px;
      }
      glCanvas.style.width = `${side}px`;
      glCanvas.style.height = `${side}px`;
      glCanvas.style.left = `${(size - side) / 2}px`;
      glCanvas.style.top = `${(size - side) / 2}px`;
    }
  };

  /** The loop: one ring whose radius ripples with the formant bands; it breaks into turning dashes while she thinks. */
  const drawLoop = (ctx: CanvasRenderingContext2D, cx: number, cy: number, Ro: number, colour: Rgb, solo: boolean, rate: number) => {
    const sp = v.speak;
    const th = v.work;
    const gm = solo ? 2.2 : 1;
    const a3 = (0.004 + 0.013 * v.low * gm) * sp + 0.012 * v.listen * v.rms;
    const a7 = 0.007 * v.mid * sp * gm;
    const a17 = 0.003 * v.high * sp * gm;
    const breath = 0.004 * Math.sin(v.t * 0.9 * rate) * (1 - sp);
    const t = v.t * rate;
    ctx.beginPath();
    for (let i = 0; i <= 240; i++) {
      const a = (i / 240) * TAU;
      const rr = Ro * (1 + breath + a3 * Math.sin(3 * a + t * 0.7) + a7 * Math.sin(7 * a - t * 1.3) + a17 * Math.sin(17 * a + t * 2.3));
      const x = cx + rr * Math.cos(a);
      const y = cy - rr * Math.sin(a);
      if (i) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    }
    ctx.closePath();
    // Small faces scale the dash and the glow with the square, so the disc reads as the same instrument at 56 px.
    const scale = clamp(size / 300, 0.3, 1);
    const gap = th * 16 * scale;
    if (gap > 0.6 * scale) {
      ctx.setLineDash([Math.max(3 * scale, (26 - th * 8) * scale), gap]);
      ctx.lineDashOffset = -dial.sweep * 60 * scale;
    } else ctx.setLineDash([]);
    const base = solo ? 1.8 : 1.25;
    const width = (base + (solo ? 5 : 2.4) * v.low * sp + (solo ? 2.4 : 1.1) * v.mid * sp + 1.2 * v.rms * v.listen) * Math.max(0.7, scale);
    const glow = (0.5 + 0.5 * sp + 0.3 * v.listen) * (palette.light ? 0.5 : 1);
    ctx.lineCap = 'round';
    ctx.strokeStyle = rgba(colour, 0.045 * glow);
    ctx.lineWidth = width + 14 * scale;
    ctx.stroke();
    ctx.strokeStyle = rgba(colour, 0.09 * glow);
    ctx.lineWidth = width + 6 * scale;
    ctx.stroke();
    ctx.strokeStyle = rgba(colour, 0.16 * glow);
    ctx.lineWidth = width + 2.5 * scale;
    ctx.stroke();
    ctx.strokeStyle = rgba(colour, 0.62 + 0.33 * Math.max(sp, th, v.listen));
    ctx.lineWidth = width;
    ctx.stroke();
    ctx.setLineDash([]);
  };

  /** A walk's progress: an accent arc over the loop from twelve o'clock, clockwise, and its count under the core (core and dial). */
  const drawWalk = (ctx: CanvasRenderingContext2D, cx: number, cy: number, Ro: number, walk: AstrolabeFrameInput['walk']) => {
    if (!walk) return;
    const filled = walk.total > 0 ? clamp(walk.at / walk.total, 0, 1) : 0;
    dial.walk = lerp(dial.walk, filled, 0.18);
    const width = Math.max(1.5, size / 120);
    ctx.lineCap = 'round';
    ctx.strokeStyle = rgba(palette.quiet, 0.18);
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.arc(cx, cy, Ro + width * 2.5, 0, TAU);
    ctx.stroke();
    if (dial.walk > 0.001) {
      ctx.strokeStyle = rgba(palette.accent, 0.95);
      ctx.beginPath();
      ctx.arc(cx, cy, Ro + width * 2.5, -Math.PI / 2, -Math.PI / 2 + TAU * dial.walk);
      ctx.stroke();
    }
    if (tier !== 'disc') {
      const text = `${walk.at}/${walk.total}`;
      const fontPx = clamp(size / 22, 10, 13);
      ctx.font = `500 ${fontPx}px ${palette.mono}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const w = ctx.measureText(text).width;
      const y = cy + Ro * 0.62;
      ctx.fillStyle = rgba(palette.ground, 0.8);
      ctx.fillRect(cx - w / 2 - 6, y - fontPx * 0.8, w + 12, fontPx * 1.6);
      ctx.fillStyle = rgba(palette.accent, 0.95);
      ctx.fillText(text, cx, y);
    }
  };

  /** The pointer: a small triangle outside the loop where she is looking (disc and core), in the lead signal colour. */
  const drawPointer = (ctx: CanvasRenderingContext2D, cx: number, cy: number, Ro: number) => {
    if (dial.target === null && dial.lockAmt < 0.02) return;
    const c = Math.cos(dial.az);
    const s = -Math.sin(dial.az);
    const px = -s;
    const py = c;
    const scale = clamp(size / 260, 0.35, 1);
    const r0 = Ro + 6 * scale + 2;
    const r1 = r0 + 9 * scale + 2;
    const half = 4.5 * scale + 1;
    ctx.beginPath();
    ctx.moveTo(cx + c * r0, cy + s * r0);
    ctx.lineTo(cx + c * r1 + px * half, cy + s * r1 + py * half);
    ctx.lineTo(cx + c * r1 - px * half, cy + s * r1 - py * half);
    ctx.closePath();
    ctx.fillStyle = rgba(palette.signalA, 0.92 * Math.max(dial.lockAmt, dial.target === null ? 0 : 0.6));
    ctx.fill();
  };

  /** What the flat solder board reads of the instrument this frame; its LED is the shader's, over the voice's own energy. */
  const solderFlatFrame = (): SolderFlatFrame => ({
    rms: v.rms, speak: v.speak, listen: v.listen, work: v.work, t: v.t, drive: v.drive, low: v.low, azimuth: dial.az, clock,
    led: solderLed({ think: v.think, read: v.read, write: v.write, speak: v.speak, listen: v.listen, energy: v.rms, drive: v.drive }, clock, reducedMotion()),
    mask: palette.bodyHalo, copper: palette.bodyA, lamp: palette.bodyB,
  });

  /** The 2D chrome core: the Mercury ramp in a breathing outline, drawn where WebGL is missing or lost. */
  const drawChromeCore = (ctx: CanvasRenderingContext2D, cx: number, cy: number, R: number) => {
    const k = 1 + 0.06 * v.rms * v.speak - 0.03 * v.listen + 0.02 * v.work * Math.sin(v.t * 9);
    ctx.beginPath();
    for (let i = 0; i <= 120; i++) {
      const a = (i / 120) * TAU;
      // How hard it is driven stirs the outline: a wider swell and a faster ripple on top of its breath.
      const rr = R * k * (1 + (0.018 + 0.022 * v.drive) * Math.sin(3 * a + clock * (1 + 1.6 * v.drive)) + (0.012 + 0.02 * v.drive) * Math.sin(5 * a - clock * (1.3 + 2.4 * v.drive)) + 0.014 * v.drive * Math.sin(9 * a + clock * 4.1) + 0.08 * v.low * v.speak * Math.pow(Math.max(0, Math.cos(a - dial.az)), 4));
      const x = cx + rr * Math.cos(a);
      const y = cy - rr * Math.sin(a);
      if (i) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    }
    const gradient = ctx.createRadialGradient(cx - R * 0.38, cy - R * 0.42, R * 0.04, cx, cy, R * 1.05);
    const [c1, c2, c3, c4, c5] = palette.chrome;
    const tint = material === 'mercury' ? null : palette.accent;
    const mix = (c: Rgb, amount: number): Rgb => (tint ? [lerp(c[0], tint[0], amount), lerp(c[1], tint[1], amount), lerp(c[2], tint[2], amount)] : c);
    // Tinted far enough that a core this small still tells its material by its colour: a chat's core is read at a glance.
    gradient.addColorStop(0, rgba(mix(c1, 0.14), 1));
    gradient.addColorStop(0.16, rgba(mix(c2, 0.34), 1));
    gradient.addColorStop(0.5, rgba(mix(c3, 0.5), 1));
    gradient.addColorStop(0.8, rgba(mix(c4, 0.42), 1));
    gradient.addColorStop(0.94, rgba(mix(c5, 0.28), 1));
    gradient.addColorStop(1, rgba(palette.accent, 0.6));
    ctx.fillStyle = gradient;
    ctx.fill();
  };

  const frame = (dt: number, input: AstrolabeFrameInput) => {
    if (size === 0) return;
    const now = performance.now();
    const rm = reducedMotion() ? REDUCED_MOTION_RATE : 1;
    const asleepRate = input.asleep ? 0.5 : 1;
    const rate = rm * asleepRate;
    if (input.material !== material) {
      material = input.material;
      paletteReadAt = 0;
    }
    if (now - paletteReadAt > PALETTE_READ_MS) {
      paletteReadAt = now;
      try {
        targetPalette = readPalette(host, night, material);
      } catch {
        // keep the last palette
      }
    }
    easePalette(palette, targetPalette, dt);

    // State eases and envelopes: features move the instrument only while she speaks or listens.
    const state = input.state;
    // At work at all: thinking, reading or writing. The rig (the loop's dashes, the rings' pace, the pointer's sweep and lock) follows
    // `working`; the body takes the form of whichever of the three it is.
    const working = state === 'thinking' || state === 'reading' || state === 'writing';
    v.t += dt * asleepRate;
    clock += dt * rate;
    // At rest outright (not working, speaking or listening): a lone body's gauges lie flat and still then (`drawGauges`).
    v.rest = ease(v.rest, state === 'idle' ? 1 : 0, dt, state === 'idle' ? 0.3 : 0.12);
    for (const index of [0, 1] as const) {
      const measure = input.gauges?.[index]?.value ?? null;
      const full = measure === null ? 0 : clamp(measure, 0, 1);
      const before = gaugeShown[index];
      const next = ease(before, full, dt, 0.45);
      gaugeShown[index] = Math.abs(full - next) < 0.0004 ? full : next;
      // Growth lights the ring: the surge rises with how fast it fills and dies away in about a second.
      gaugeSurge[index] = clamp(gaugeSurge[index] * Math.exp(-dt / 0.9) + Math.max(0, gaugeShown[index] - before) * 30, 0, 1);
    }
    v.think = ease(v.think, state === 'thinking' ? 1 : 0, dt, state === 'thinking' ? 0.07 : 0.2);
    v.work = ease(v.work, working ? 1 : 0, dt, working ? 0.07 : 0.2);
    v.read = ease(v.read, state === 'reading' ? 1 : 0, dt, 0.22);
    v.write = ease(v.write, state === 'writing' ? 1 : 0, dt, 0.14);
    v.speak = ease(v.speak, state === 'speaking' ? 1 : 0, dt, 0.16);
    v.listen = ease(v.listen, state === 'listening' ? 1 : 0, dt, 0.25);
    v.presence = ease(v.presence, input.asleep ? 0.55 : 1, dt, 0.4);
    v.drive = ease(v.drive, clamp(input.drive ?? 0, 0, 1), dt, 0.3);
    const heard = (state === 'speaking' || state === 'listening') && input.voice ? input.voice : null;
    v.rms = follow(v.rms, heard ? heard.rms : 0, dt, 0.012, 0.075);
    v.low = follow(v.low, heard ? heard.low : 0, dt, 0.02, 0.12);
    v.mid = follow(v.mid, heard ? heard.mid : 0, dt, 0.015, 0.09);
    v.high = follow(v.high, heard ? heard.high : 0, dt, 0.006, 0.05);
    v.voicing = follow(v.voicing, heard ? heard.voicing : 0, dt, 0.02, 0.07);
    if (heard && heard.f0 > 0) {
      v.f0 = heard.f0;
      v.f0vis = ease(v.f0vis, heard.f0, dt, 0.15);
    }
    v.energy = ease(v.energy, v.rms, dt, 0.12);
    v.spikeEnv = follow(v.spikeEnv, v.rms, dt, 0.035, 0.3);

    // Onsets: a hard consonant sends a shock across the core and, when strong, an echo ring out from it.
    if (input.voice) {
      if (seenOnsets >= 0 && input.voice.onsets > seenOnsets && heard) {
        const amp = input.voice.onsetAmp || 0.6;
        const a = Math.random() * TAU;
        const b = Math.acos(lerp(0.25, 0.95, Math.random()));
        shocks.push({ dir: [Math.sin(b) * Math.cos(a), Math.sin(b) * Math.sin(a), Math.cos(b)], age: 0, amp });
        if (shocks.length > 4) shocks.shift();
        if (amp > 0.55) {
          echoes.push({ age: 0, amp });
          if (echoes.length > 5) echoes.shift();
        }
        dial.inPsiT += 0.28;
      }
      seenOnsets = input.voice.onsets;
    }
    if (input.word !== seenWord) {
      if (input.word) dial.midPsiT += 0.52;
      seenWord = input.word;
    }
    for (const s of shocks) s.age += dt;
    for (const e of echoes) e.age += dt;
    shocks = shocks.filter((s) => s.age < 1.3);
    echoes = echoes.filter((e) => e.age < 0.95);

    // The pointer: sweeps for the first 42% of the anticipation window, springs to where she looks, locks; drifts with no target.
    if (working && !dial.wasThinking) dial.thinkStart = now;
    dial.wasThinking = working;
    const target = input.azimuth === null ? null : input.azimuth * DEG;
    if (target !== dial.target) {
      dial.target = target;
      dial.acquired = false;
    }
    const sweeping = working && (target === null || now - dial.thinkStart < 320 * 0.42);
    const steps = Math.max(1, Math.ceil(dt / 0.008));
    const h = dt / steps;
    for (let i = 0; i < steps; i++) {
      if (sweeping) {
        dial.azVel = lerp(dial.azVel, 7 * rate, 1 - Math.exp(-h / 0.07));
        dial.az += dial.azVel * h;
        dial.lockErr = 1;
      } else if (target !== null) {
        const err = wrapPi(target - dial.az);
        const w = TAU * 2.2;
        const z = 0.62;
        dial.azVel += (w * w * err - 2 * z * w * dial.azVel) * h;
        dial.az += dial.azVel * h;
        dial.lockErr = Math.abs(err);
      } else {
        dial.azVel = lerp(dial.azVel, 0.06 * rate, 1 - Math.exp(-h / 0.8));
        dial.az += dial.azVel * h;
        dial.lockErr = 1;
      }
    }
    dial.az = wrapPi(dial.az);
    dial.locked = target !== null && !sweeping && dial.lockErr < 0.012 && Math.abs(dial.azVel) < 0.25;
    if (dial.locked && !dial.acquired) {
      dial.acquired = true;
      dial.lockPulse = 1;
    }
    dial.lockPulse = Math.max(0, dial.lockPulse - dt * 2.2);
    dial.lockAmt = ease(dial.lockAmt, dial.locked ? 1 : 0, dt, dial.locked ? 0.07 : 0.05);
    dial.sweep += dt * 4.2 * rate;

    // The armillary rings tick with her units and words, tilt with pitch, lean in while she listens.
    dial.inPsiT += dt * (0.12 + 0.9 * v.work) * rate;
    dial.midPsiT -= dt * (0.05 + 0.5 * v.work) * rate;
    dial.inPsi = ease(dial.inPsi, dial.inPsiT, dt, 0.07);
    dial.midPsi = ease(dial.midPsi, dial.midPsiT, dt, 0.12);
    const pitchDeviation = v.f0 > 0 && v.voicing > 0.3 ? clamp((v.f0 - 190) / 190, -0.4, 0.4) : 0;
    dial.pitchDev = ease(dial.pitchDev, pitchDeviation, dt, 0.1);
    dial.inOmega += dt * (0.06 + 0.45 * v.work) * rate;
    dial.midOmega -= dt * (0.035 + 0.3 * v.work) * rate;
    dial.inIota = (70 + 5 * Math.sin(v.t * 0.31) + 8 * v.work - 16 * v.listen) * DEG;
    dial.midIota = (54 + 32 * dial.pitchDev - 18 * v.listen) * DEG;

    // The core's lobes: damped springs that swell, overshoot and settle; their directions glide after the ring nodes and the pointer.
    // Speaking pulls it out into them; writing leans it toward its target, where the tendril leaves it. Thinking and listening have
    // forms of their own (the polyhedron, the dish), so neither moves a lobe.
    const sp = v.speak;
    const w0 = TAU * 2.3;
    const z0 = 0.36;
    const lobeTargets = [
      0.42 * v.low * sp,
      0.32 * (0.6 * v.low + 0.4 * v.mid) * sp,
      0.1 * dial.lockPulse + 0.2 * v.rms * sp + 0.12 * v.write,
    ];
    for (let s = 0; s < steps; s++) {
      for (let i = 0; i < 3; i++) {
        lobes.va[i] += (w0 * w0 * (lobeTargets[i] - lobes.a[i]) - 2 * z0 * w0 * lobes.va[i]) * h;
        lobes.a[i] = clamp(lobes.a[i] + lobes.va[i] * h, -0.2, 0.42);
      }
    }
    if (tier !== 'dial') {
      nodes.a = [Math.cos(0.4 + clock * 0.19) * 0.8, 0.45 + 0.3 * Math.sin(clock * 0.23), 0.5];
      nodes.b = [Math.cos(2.6 - clock * 0.13) * 0.8, 0.35 + 0.3 * Math.cos(clock * 0.17), 0.6];
    }
    const glide = 1 - Math.exp(-dt / 0.2);
    const lobeDirections: Vec3[] = [norm3([nodes.a[0], nodes.a[1], nodes.a[2] + 0.55]), norm3([nodes.b[0], nodes.b[1], nodes.b[2] + 0.55]), norm3([Math.cos(dial.az), Math.sin(dial.az), 0.35])];
    for (let i = 0; i < 3; i++) {
      const d0 = lobes.d[i];
      const d1 = lobeDirections[i];
      lobes.d[i] = norm3([lerp(d0[0], d1[0], glide), lerp(d0[1], d1[1], glide), lerp(d0[2], d1[2], glide)]);
      lobes.k[i] = 5 + 6 * clamp(Math.abs(lobes.a[i]) / 0.3, 0, 1);
    }
    spin += dt * (0.05 + 0.35 * v.energy * v.speak) * rate;
    // What it reads or writes to lies where the pointer points: the mouth turns to face it and the reader; the tendril runs straight at it.
    if (v.read > 0.01 || v.write > 0.01) {
      const reading = v.read / (v.read + v.write + 1e-4);
      const flat = lerp(1, 0.52, reading);
      const toward = norm3([Math.cos(dial.az) * flat, Math.sin(dial.az) * flat, lerp(0.12, 0.82, reading)]);
      const turn = 1 - Math.exp(-dt / 0.16);
      aim = norm3([lerp(aim[0], toward[0], turn), lerp(aim[1], toward[1], turn), lerp(aim[2], toward[2], turn)]);
    }
    // The tendril: sprung out to its reach while it writes, drawn back in when it stops.
    const reachTo = state === 'writing' ? TENDRIL_REACH : 0;
    const wt = TAU * 1.9;
    const zt = 0.5;
    for (let i = 0; i < steps; i++) {
      tendrilVel += (wt * wt * (reachTo - tendril) - 2 * zt * wt * tendrilVel) * h;
      tendril = clamp(tendril + tendrilVel * h, 0, 1.12);
    }
    const ti = MATERIALS.indexOf(material);
    for (let i = 0; i < MATERIALS.length; i++) {
      const goal = i === ti ? 1 : 0;
      const next = ease(materialWeights[i], goal, dt, 0.18);
      materialWeights[i] = Math.abs(next - goal) < 0.002 ? goal : next;
    }
    solderRun = advanceSolderRun(solderRun, dt, v.rms, v.drive, rate);

    // ---- draw ----
    const { Ro, R } = geometry();
    const cx = flatSide() / 2;
    const cy = flatSide() / 2;
    const loopColour = input.failed ? palette.warn : palette.loop;
    host.style.opacity = v.presence.toFixed(3);

    if (back) {
      const bctx = begin2d(back);
      if (bctx && tier === 'dial') drawRingsBack(bctx, cx, cy, R, Ro);
      else if (bctx) drawGauges(bctx, cx, cy, R, input.gauges, false);
    }
    const busy = v.think > 0.01 || v.speak > 0.01 || v.listen > 0.01 || v.read > 0.01 || v.write > 0.01 || shocks.length > 0;
    if (core && !core.lost()) {
      const ms = dt * 1000;
      if (busy) {
        if (ms > 24) {
          slowMs += ms;
          fastMs = 0;
        } else if (ms < 18) {
          fastMs += ms;
          slowMs = Math.max(0, slowMs - ms * 0.5);
        }
        if (slowMs > 1200 && quality > 0.5) {
          quality = Math.max(0.5, quality * 0.84);
          slowMs = 0;
          resize(size);
        }
        if (fastMs > 5000 && quality < 1) {
          quality = Math.min(1, quality * 1.12);
          fastMs = 0;
          resize(size);
        }
      }
      drawCore();
    }
    const fctx = begin2d(front);
    if (!fctx) return;
    if (!core || core.lost()) {
      if (material === 'solder') drawSolderFlat(fctx, cx, cy, R, solderFlatFrame());
      else drawChromeCore(fctx, cx, cy, R);
    }
    // The body alone wears no loop, pointer or echo of its own: only the gauges it is given, in orbit round it.
    if (tier === 'body') {
      drawGauges(fctx, cx, cy, R, input.gauges, true);
      return;
    }
    if (tier === 'dial') drawRingsFront(fctx, cx, cy, R, Ro);
    drawLoop(fctx, cx, cy, Ro, loopColour, tier !== 'dial', rate);
    drawWalk(fctx, cx, cy, Ro, input.walk);
    if (tier === 'dial') drawBezelAndReticle(fctx, cx, cy, R, Ro, input.label);
    else drawPointer(fctx, cx, cy, Ro);
    if (tier !== 'disc') {
      fctx.lineWidth = 1;
      for (const e of echoes) {
        const r = R * (1.08 + e.age * 2.3);
        if (r > Ro * 0.98) continue;
        fctx.beginPath();
        fctx.arc(cx, cy, r, 0, TAU);
        fctx.strokeStyle = rgba(palette.loop, e.amp * 0.24 * Math.pow(1 - e.age / 0.95, 2));
        fctx.stroke();
      }
    }
  };

  const drawCore = () => {
    if (!core) return;
    // The GL square is 4.6 core radii across in every tier, so the core's radius in its own clip space is fixed.
    const uR = 2 / 4.6;
    const sp = v.speak;
    const th = v.think;
    const ls = v.listen;
    const rd = v.read;
    const wr = v.write;
    const drv = v.drive;
    const E = v.rms;
    const LA = lobes.a;
    const se = clamp((v.spikeEnv - 0.02) / 0.3, 0, 1);
    const spikeH = 0.62 * se * se * (3 - 2 * se) * sp;
    const recent = shocks.slice(-4);
    const shockVectors: number[][] = [];
    const shockAmps = [0, 0, 0, 0];
    let shockMax = 0;
    for (let i = 0; i < 4; i++) {
      const s = recent[i];
      if (s) {
        shockVectors.push([s.dir[0], s.dir[1], s.dir[2], s.age]);
        shockAmps[i] = s.amp * 0.022 * Math.exp(-s.age * 2.6);
        shockMax = Math.max(shockMax, shockAmps[i]);
      } else shockVectors.push([0, 0, 1, 9]);
    }
    const lobeSum = Math.max(0, LA[0]) + Math.max(0, LA[1]) + Math.max(0, LA[2]);
    const lobeMag = Math.max(Math.abs(LA[0]), Math.abs(LA[1]), Math.abs(LA[2]));
    // At rest: a tide. A slow swell, in a little faster than out, and one long bulge whose axis comes round. It is there only as far
    // as nothing else is: any other form calms it away.
    const calm = (1 - clamp(Math.max(sp, ls, rd, wr), 0, 1)) * (1 - th);
    const breath = (clock * TAU) / 7.5;
    const round = clock * 0.12;
    const swell = 0.02 * (Math.sin(breath) - 0.2 * Math.sin(2 * breath)) * calm;
    const tide = [...norm3([Math.cos(round), 0.3 * Math.sin(clock * 0.19), Math.sin(round)]), 0.05 * (0.65 + 0.35 * Math.sin(breath - 0.9)) * calm];
    // Listening: more rings the higher the voice, deeper the louder it is; they stand, and pulse.
    const ringCount = 16 + 20 * clamp((v.f0vis - 90) / 260, 0, 1);
    const ringDepth = Math.min(0.01 + 0.07 * v.rms, 0.85 / ringCount);
    // Thinking: the facets hold, then turn and re-cut on a beat.
    const facetBeat = stepped(clock, 0.95);
    const facet = turns(axisTurn(0.3, 0.9, 0.2, facetBeat * 0.62), axisTurn(0.8, -0.1, 0.55, stepped(clock + 0.4, 1.9) * 0.9));
    // Writing: three needles in flight along the tendril; the bouton at its end swells as each one lands.
    const needles = clock * 1.35;
    const landing = needles * 3 - Math.floor(needles * 3);
    const out = clamp(tendril / TENDRIL_REACH, 0, 1);
    const bouton = (0.062 + 0.04 * Math.exp(-landing * 5)) * out;
    const thick = Math.max(0.02, (1.1 * 2) / (glCanvas.width || 1) / uR);
    const bound = Math.min(0.985, uR * Math.max(1 + lobeSum + spikeH + 0.1 + shockMax * 1.2 + 0.07 * calm + 0.09 * drv + 0.13 * ls + 0.24 * th + 0.06 * rd, tendril > 0.004 ? 1 + tendril + bouton + 0.06 : 0));
    const slope = 2.1 * lobeMag + 22 * shockMax + 0.15 + 0.7 * drv + (0.9 + ringDepth * ringCount) * ls + 1.0 * rd + 0.8 * th + 0.5 * out + 0.9 * materialWeights[4];
    const toUnit = (c: Rgb) => [c[0] / 255, c[1] / 255, c[2] / 255];
    core.draw({
      // How hard it is driven stirs the surface, feeds the filament and widens the glow, in every form.
      uTime: clock, uR, uBound: bound, uSpikeH: spikeH, uSpikeB: 0.24, uSpikeN: 260, uBreath: lerp(0.011, 0.018, sp) * (1 + 2.4 * drv), uThink: th,
      uFlow: (0.004 + 0.02 * drv + 0.024 * v.energy * sp) * (1 - th), uLK: lobes.k,
      uListen: ls, uRead: rd, uWrite: wr, uSwell: swell, uTide: tide, uRip: [ringCount, 0.78 + 0.22 * Math.cos(clock * TAU * 2.2), ringDepth, 0],
      uFacetT: facetBeat, uFacet: facet, uAim: aim, uTen: [tendril, thick, needles, bouton],
      uHalo: (0.14 + 0.5 * drv + 0.8 * E * sp + 0.3 * th + 0.1 * ls + 0.2 * rd + 0.26 * wr) , uEnergy: E + 0.6 * drv, uPx: 2 / (glCanvas.width || 1),
      uStepK: clamp(0.88 / Math.sqrt(1 + slope * slope), 0.4, 0.85),
      uL0: lobes.d[0], uL1: lobes.d[1], uL2: lobes.d[2], uLA: LA, uW: materialWeights.slice(0, 4), uW2: [materialWeights[4], materialWeights[5], 0, 0], uW5: materialWeights[6], uSq: materialWeights[6] * (1 - 0.3 * th),
      uLed: solderLed({ think: th, read: rd, write: wr, speak: sp, listen: ls, energy: E, drive: drv }, clock, reducedMotion()), uRun: reducedMotion() ? -1 : solderRun,
      uCA: toUnit(palette.bodyA), uCB: toUnit(palette.bodyB), uHaloC: toUnit(palette.bodyHalo),
      uS0: shockVectors[0], uS1: shockVectors[1], uS2: shockVectors[2], uS3: shockVectors[3], uSA: shockAmps, uSpin: spinMatrix(spin),
      uSteps: quality > 0.9 ? 96 : quality > 0.7 ? 80 : 64, uDay: palette.light ? 1 : 0,
    });
  };

  /**
   * THE GAUGES A LONE BODY WEARS, as rings in orbit round it: the armillary rings' own geometry (a tilted circle that precesses, its
   * far half behind the body and its near half over it), each lit as far as its measure is full. The inner is the first gauge. A
   * ring is its track, faint all the way round; the lit arc runs from a point that travels the ring, with a bead at its head, so a
   * full ring and an empty one are told apart at any tilt. ITS COLOUR IS ITS READING AND NOTHING ELSE: grey until the measure runs
   * high, then yellow, then red (`gaugeQuiet`, `gaugeWarn`, `gaugeDanger`), the same round every body whatever it is made of. They share the dial's drift, so they turn faster while the body works and lean toward the reader while it listens.
   * Round a larger body they run further out and are drawn heavier (`coreGaugeScale`), so they read at a desk's distance.
   *
   * AT REST THEY LIE FLAT AND STILL (`v.rest`): each ring settles into the picture's own plane as a plain circle, filled clockwise
   * from twelve, so what it reads is where a pointer finds it (the chat's core lays a press over each there). As the body goes to
   * work they tip back into orbit, and settle again when it stops.
   *
   * THE RING ITSELF IS ALIVE, where it is filled, and its place never moves for it: a glow under the filled part that breathes; a
   * light that travels the filled part from its start to its head, again and again, quicker while the body works; a bead at the
   * head that breathes with a ring opening out of it; and growth, which is shown (the filled part eases out to its measure) and
   * lights the whole ring for a moment. With reduced motion the glow stands and nothing travels or opens.
   *
   * `front` false draws what passes behind the body, true what passes over it.
   */
  const drawGauges = (ctx: CanvasRenderingContext2D, cx: number, cy: number, R: number, gauges: AstrolabeFrameInput['gauges'], front: boolean) => {
    if (!gauges || gauges.length === 0) return;
    // Settled, it is exactly flat: an eased figure only ever nears its end, and a ring a hair off the plane would keep a far half.
    const rest = v.rest > 0.995 ? 1 : v.rest;
    const tipped = 1 - rest;
    /** An angle brought into one turn, so a part of it can be taken. */
    const folded = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));
    /**
     * One ring's place: tipped and turning in orbit, and at rest flat with no turn left in it at all (the dial's own turn goes on
     * under it, and a ring that kept even that would shimmer along its edge), its filled part starting at twelve.
     */
    const orbitOf = (tilt: number, omega: number, psi: number) => {
      const turn = folded(omega) * tipped;
      return { iota: tilt * tipped * DEG, omega: turn, psi: psi + rest * folded(Math.PI / 2 - (psi + turn)) };
    };
    const orbits = [
      orbitOf(56 + 4 * Math.sin(v.t * 0.31) - 14 * v.listen, dial.inOmega, dial.inPsi),
      orbitOf(44 + 3 * Math.sin(v.t * 0.23 + 1.3) - 12 * v.listen, dial.midOmega, dial.midPsi),
    ];
    ctx.lineCap = 'round';
    const weight = coreGaugeScale(R);
    // How far past the small core's weight this one is, 0 to 1: the track is also drawn more plainly round a large body.
    const large = weight - 1;
    const calm = reducedMotion();
    const mixed = (a: Rgb, b: Rgb, share: number): Rgb => [a[0] + (b[0] - a[0]) * share, a[1] + (b[1] - a[1]) * share, a[2] + (b[2] - a[2]) * share];
    for (const [index, gauge] of gauges.slice(0, 2).entries()) {
      const orbit = orbits[index];
      const radius = coreGaugeRadius(R, index === 0 ? 0 : 1);
      const basis = ringBasis(orbit.iota, orbit.omega);
      const ink = gauge.tone === 'danger' ? palette.gaugeDanger : gauge.tone === 'warn' ? palette.gaugeWarn : palette.gaugeQuiet;
      // The ring's own breath, each ring on its own beat, and what is left of its last growth.
      const breath = calm ? 0.5 : 0.5 + 0.5 * Math.sin(v.t * 1.7 + index * 2.3);
      const surge = gaugeSurge[index];
      /** The stretch of the ring from `from` to `to` (radians along it) that lies on this side of the body, as one path. */
      const arc = (from: number, to: number) => {
        const steps = Math.max(2, Math.ceil(((to - from) / TAU) * 120));
        ctx.beginPath();
        let previous: boolean | null = null;
        for (let i = 0; i <= steps; i++) {
          const p = ringPoint(basis, radius, from + ((to - from) * i) / steps);
          const isFront = p[2] >= 0;
          if (isFront === front) {
            if (previous !== front) ctx.moveTo(cx + p[0], cy - p[1]);
            else ctx.lineTo(cx + p[0], cy - p[1]);
          }
          previous = isFront;
        }
      };
      arc(0, TAU);
      // The track, fainter by day so that a grey filled part still stands out from it.
      ctx.strokeStyle = rgba(palette.quiet, (front ? 0.34 + 0.22 * large : 0.16 + 0.12 * large) * (palette.light ? 0.6 : 1));
      ctx.lineWidth = 1.5 * (1 + 0.5 * large);
      ctx.stroke();
      const filled = gaugeShown[index];
      if (filled <= 0.002) continue;
      const span = filled * TAU;
      const line = 2.5 * weight;
      const near = front ? 1 : 0.45;
      // The glow under the filled part: wider than the line, breathing, and brighter for a moment after the ring grew.
      arc(orbit.psi - span, orbit.psi);
      ctx.strokeStyle = rgba(ink, near * (0.08 + 0.09 * breath + 0.3 * surge));
      ctx.lineWidth = line * (1.9 + 0.5 * breath + 1.4 * surge);
      ctx.stroke();
      // The filled part runs back from its start, which on the flat ring is clockwise from twelve; its head is its far end.
      arc(orbit.psi - span, orbit.psi);
      ctx.strokeStyle = rgba(ink, front ? 0.95 : 0.42 + 0.14 * large);
      ctx.lineWidth = line;
      ctx.stroke();
      // The light that travels it, from the start to the head: a short brighter stretch that fades in and out at the two ends.
      if (!calm && span > 0.2) {
        const along = (v.t * (0.16 + 0.42 * v.work) + index * 0.41) % 1;
        const reach = Math.min(0.7, span * 0.3);
        const at = orbit.psi - along * span;
        arc(Math.max(orbit.psi - span, at - reach / 2), Math.min(orbit.psi, at + reach / 2));
        ctx.strokeStyle = rgba(mixed(ink, [255, 255, 255], palette.light ? 0.55 : 0.7), near * Math.sin(Math.PI * along) * (0.55 + 0.45 * surge));
        ctx.lineWidth = line * 0.5;
        ctx.stroke();
      }
      const head = ringPoint(basis, radius, orbit.psi - span);
      if (head[2] >= 0 === front) {
        const bead = (front ? 2.6 : 2) * (1 + 0.7 * large) * (1 + 0.12 * breath + 0.45 * surge);
        if (!calm) {
          // A ring opening out of the bead, once a breath: where the measure stands is where the eye is drawn.
          const opening = (v.t * 0.27 + index * 0.5) % 1;
          ctx.beginPath();
          ctx.arc(cx + head[0], cy - head[1], bead * (1.2 + 2.2 * opening), 0, TAU);
          ctx.strokeStyle = rgba(ink, near * 0.5 * (1 - opening) * (1 - opening));
          ctx.lineWidth = 1 + 0.5 * large;
          ctx.stroke();
        }
        ctx.beginPath();
        ctx.arc(cx + head[0], cy - head[1], bead, 0, TAU);
        ctx.fillStyle = rgba(ink, front ? 1 : 0.5);
        ctx.fill();
      }
    }
    ctx.lineCap = 'butt';
  };

  /** The armillary rings, split at the image plane: `front` false draws what passes behind the core, true what passes over it. */
  const drawRings = (ctx: CanvasRenderingContext2D, cx: number, cy: number, R: number, front: boolean) => {
    const rings = [
      { r: R * 1.42, iota: dial.inIota, omega: dial.inOmega, psi: dial.inPsi, colour: palette.signalB, key: 'a' as const, pull: v.low },
      { r: R * 1.8, iota: dial.midIota, omega: dial.midOmega, psi: dial.midPsi, colour: palette.signalA, key: 'b' as const, pull: 0.6 * v.low + 0.4 * v.mid, label: seenWord },
    ];
    for (const ring of rings) {
      const basis = ringBasis(ring.iota, ring.omega);
      ctx.beginPath();
      let previous: boolean | null = null;
      for (let i = 0; i <= 144; i++) {
        const p = ringPoint(basis, ring.r, (i / 144) * TAU);
        const x = cx + p[0];
        const y = cy - p[1];
        const isFront = p[2] >= 0;
        if (isFront === front) {
          if (previous !== front) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        previous = isFront;
      }
      ctx.strokeStyle = rgba(ring.colour, front ? 0.62 : 0.2);
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.beginPath();
      for (let k = 0; k < 24; k++) {
        const theta = ring.psi + (k * TAU) / 24;
        const p1 = ringPoint(basis, ring.r, theta);
        if (p1[2] >= 0 !== front) continue;
        const p2 = ringPoint(basis, ring.r * (k % 6 === 0 ? 1.07 : 1.04), theta);
        ctx.moveTo(cx + p1[0], cy - p1[1]);
        ctx.lineTo(cx + p2[0], cy - p2[1]);
      }
      ctx.strokeStyle = rgba(ring.colour, front ? 0.55 : 0.18);
      ctx.stroke();
      const node = ringPoint(basis, ring.r, ring.psi);
      const length = Math.hypot(node[0], node[1], node[2]) || 1;
      nodes[ring.key] = [node[0] / length, node[1] / length, node[2] / length];
      if (node[2] >= 0 !== front) continue;
      const x = cx + node[0];
      const y = cy - node[1];
      const pull = ring.pull * v.speak;
      if (pull > 0.02) {
        const sc = (R * 1.04) / length;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(cx + node[0] * sc, cy - node[1] * sc);
        ctx.strokeStyle = rgba(ring.colour, (front ? 0.5 : 0.18) * pull);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(x, y, front ? 3 : 2.2, 0, TAU);
      ctx.fillStyle = rgba(ring.colour, front ? 0.95 : 0.35);
      ctx.fill();
      if (front && 'label' in ring && ring.label && v.speak > 0.1) {
        ctx.font = `500 10px ${palette.mono}`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        const width = ctx.measureText(ring.label).width;
        ctx.fillStyle = rgba(palette.ground, 0.8);
        ctx.fillRect(x + 5, y - 16, width + 8, 14);
        ctx.fillStyle = rgba(ring.colour, 0.92);
        ctx.fillText(ring.label, x + 9, y - 9);
      }
    }
  };
  const drawRingsBack = (ctx: CanvasRenderingContext2D, cx: number, cy: number, R: number, Ro: number) => {
    // The guides: two faint circles beyond the loop and the scale either side, the instrument's printed face.
    ctx.lineWidth = 1;
    ctx.strokeStyle = rgba(palette.loop, 0.06);
    ctx.beginPath();
    ctx.arc(cx, cy, Ro * 1.12, 0, TAU);
    ctx.stroke();
    ctx.beginPath();
    for (const side of [-1, 1]) {
      for (let i = 0; i <= 6; i++) {
        const x = cx + side * (Ro + 10 + i * 4);
        const tick = i % 3 === 0 ? 4 : 2;
        ctx.moveTo(x, cy - tick);
        ctx.lineTo(x, cy + tick);
      }
    }
    ctx.strokeStyle = rgba(palette.loop, 0.14);
    ctx.stroke();
    drawRings(ctx, cx, cy, R, false);
  };
  const drawRingsFront = (ctx: CanvasRenderingContext2D, cx: number, cy: number, R: number, Ro: number) => {
    drawRings(ctx, cx, cy, R, true);
    // The sweep: a conic flare that turns while she thinks.
    if (v.work > 0.02 && typeof ctx.createConicGradient === 'function') {
      const sweep = ctx.createConicGradient(-dial.sweep, cx, cy);
      sweep.addColorStop(0, rgba(palette.signalA, 0.16 * v.work));
      sweep.addColorStop(0.09, rgba(palette.signalA, 0));
      sweep.addColorStop(1, rgba(palette.signalA, 0));
      ctx.fillStyle = sweep;
      ctx.beginPath();
      ctx.arc(cx, cy, Ro, 0, TAU);
      ctx.arc(cx, cy, R * 1.05, 0, TAU, true);
      ctx.fill();
    }
  };
  /** The bezel (ticks, dots, the azimuth pointer) and, when she looks somewhere, the reticle and its plate. */
  const drawBezelAndReticle = (ctx: CanvasRenderingContext2D, cx: number, cy: number, R: number, Ro: number, label: string | null) => {
    ctx.beginPath();
    for (let k = 0; k < 72; k++) {
      if (k % 6 === 0) continue;
      const a = dial.az + (k * TAU) / 72;
      const c = Math.cos(a);
      const s = -Math.sin(a);
      ctx.moveTo(cx + c * (Ro + 17), cy + s * (Ro + 17));
      ctx.lineTo(cx + c * (Ro + 22), cy + s * (Ro + 22));
    }
    ctx.strokeStyle = rgba(palette.loop, 0.26);
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = rgba(palette.loop, 0.62);
    for (let k = 0; k < 12; k++) {
      const a = dial.az + (k * TAU) / 12;
      ctx.beginPath();
      ctx.arc(cx + Math.cos(a) * (Ro + 20), cy - Math.sin(a) * (Ro + 20), 1.6, 0, TAU);
      ctx.fill();
    }
    const c = Math.cos(dial.az);
    const s = -Math.sin(dial.az);
    ctx.beginPath();
    ctx.moveTo(cx + c * (Ro + 29), cy + s * (Ro + 29));
    ctx.lineTo(cx + c * (Ro + 39) - s * 5, cy + s * (Ro + 39) + c * 5);
    ctx.lineTo(cx + c * (Ro + 39) + s * 5, cy + s * (Ro + 39) - c * 5);
    ctx.closePath();
    ctx.fillStyle = rgba(palette.signalA, 0.92);
    ctx.fill();
    if (dial.target === null) return;
    const target = dial.target;
    const ca = Math.cos(dial.az);
    const sa = Math.sin(dial.az);
    const mx = cx + ca * Ro;
    const my = cy - sa * Ro;
    const err = wrapPi(target - dial.az);
    ctx.lineWidth = 1;
    if (Math.abs(err) > 0.02) {
      ctx.setLineDash([2, 4]);
      ctx.beginPath();
      ctx.arc(cx, cy, Ro + 8, -dial.az, -(dial.az + err), err > 0);
      ctx.strokeStyle = rgba(palette.signalA, 0.5);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.arc(cx + Math.cos(target) * Ro, cy - Math.sin(target) * Ro, 4, 0, TAU);
      ctx.strokeStyle = rgba(palette.signalA, 0.7);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(cx + ca * (Ro - 8), cy - sa * (Ro - 8));
    ctx.lineTo(cx + ca * R * 1.18, cy - sa * R * 1.18);
    ctx.strokeStyle = rgba(palette.signalA, 0.1 + 0.35 * dial.lockPulse + 0.12 * dial.lockAmt);
    ctx.stroke();
    const reach = lerp(17, 9, dial.lockAmt) + 6 * dial.lockPulse;
    const arm = 5;
    ctx.beginPath();
    for (const [sx, sy] of RETICLE_CORNERS) {
      const x = mx + sx * reach;
      const y = my + sy * reach;
      ctx.moveTo(x - sx * arm, y);
      ctx.lineTo(x, y);
      ctx.lineTo(x, y - sy * arm);
    }
    ctx.strokeStyle = rgba(palette.signalA, 0.95);
    ctx.lineWidth = 1.25;
    ctx.stroke();
    const line1 = (label ?? 'Target').toUpperCase();
    const line2 = `AZ ${(((dial.az / DEG) + 360) % 360).toFixed(1)}° · ${dial.locked ? 'LOCK' : 'SLEW'}`;
    ctx.font = `500 10px ${palette.mono}`;
    ctx.textBaseline = 'middle';
    const width = Math.max(ctx.measureText(line1).width, ctx.measureText(line2).width);
    const place = (radius: number, inside: boolean) => {
      const align: CanvasTextAlign = ca > 0.3 ? (inside ? 'right' : 'left') : ca < -0.3 ? (inside ? 'left' : 'right') : 'center';
      const lx = cx + ca * radius;
      const rawY = cy - sa * radius;
      const ly = clamp(rawY, 20, size - 20);
      const bx = align === 'left' ? lx : align === 'right' ? lx - width : lx - width / 2;
      const shift = clamp(bx, 6, size - 6 - width) - bx;
      return { align, lx: lx + shift, ly, bx: bx + shift, off: Math.abs(shift) > 2 || rawY < 20 || rawY > size - 20 };
    };
    let plate = place(Ro + 58, false);
    if (plate.off) plate = place(Ro - 50, true);
    ctx.textAlign = plate.align;
    ctx.fillStyle = rgba(palette.ground, 0.8);
    ctx.fillRect(plate.bx - 6, plate.ly - 16, width + 12, 32);
    ctx.fillStyle = rgba(palette.signalA, 0.95);
    ctx.fillText(line1, plate.lx, plate.ly - 7);
    ctx.fillStyle = rgba(palette.quiet, 0.88);
    ctx.fillText(line2, plate.lx, plate.ly + 7);
  };

  return {
    frame,
    resize,
    destroy() {
      night.remove();
      core?.destroy();
      for (const canvas of [back, glCanvas, front]) canvas?.remove();
    },
  };
}
