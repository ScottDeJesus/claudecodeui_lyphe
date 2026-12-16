/**
 * Solder, the fifth material of the Astrolabe instrument: a green circuit board, worn by a model served from this box.
 *
 * Everything that is solder's alone lives here so the instrument file takes only splice lines: the shader's three pieces (the
 * uniforms, the square, the shade), the LED's one arithmetic, the current's run along the copper, and the flat board that stands
 * in where WebGL is missing or lost. Nothing is imported from the instrument; its clamp, lerp and rgba are written again below.
 */

/** A colour as the instrument's palette holds it: red, green, blue, 0 to 255. */
export type SolderRgb = readonly [number, number, number];

/** What the LED reads of the instrument: each state's level, the voice's energy and how hard the body is driven (all 0 to 1). */
export type SolderLedEnv = { think: number; read: number; write: number; speak: number; listen: number; energy: number; drive: number };

/** What the flat board reads of the instrument each frame: the levels, the clock, the bearing, the LED's light and the palette. */
export type SolderFlatFrame = {
  rms: number;
  speak: number;
  listen: number;
  work: number;
  t: number;
  drive: number;
  low: number;
  azimuth: number;
  clock: number;
  led: number;
  mask: SolderRgb;
  copper: SolderRgb;
  lamp: SolderRgb;
};

type Point = readonly [number, number];
type Place = (p: Point) => Point;

const TAU = Math.PI * 2;
const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const rgba = (c: SolderRgb, alpha: number): string => `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${alpha})`;

// ---------------- the shader ----------------

export const SOLDER_GLSL_UNIFORMS = 'uniform float uW5, uSq, uLed, uRun;';

/** How far out the board's surface stands in each direction: a square cut, rounded a little at its corners. */
export const SOLDER_GLSL_SQUARE = `/* Solder: a board built by hand. The body is cut square, as a board is: how far out the surface stands in each direction. */
float sqR(vec3 n) {
  vec3 a = abs(n);
  vec3 a3 = a * a * a;
  return 0.86 * pow(dot(a3, a3), -0.1666667);
}`;

/** The copper runs, the solder points and the shade over the green mask. Placed after the other materials' shades: it reads env and envChrome. */
export const SOLDER_GLSL_SHADE = `float sdSeg(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a;
  vec2 ba = b - a;
  return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0));
}
/* the copper: seven runs from the chip's four sides, each turning at forty-five degrees on its way to a solder point or to the LED */
float sdCopper(vec2 q) {
  float t = sdSeg(q, vec2(0.16, 0.06), vec2(0.34, 0.06));
  t = min(t, sdSeg(q, vec2(0.34, 0.06), vec2(0.50, 0.22)));
  t = min(t, sdSeg(q, vec2(0.50, 0.22), vec2(0.50, 0.44)));
  t = min(t, sdSeg(q, vec2(0.16, -0.18), vec2(0.40, -0.18)));
  t = min(t, sdSeg(q, vec2(0.40, -0.18), vec2(0.58, -0.36)));
  t = min(t, sdSeg(q, vec2(0.58, -0.36), vec2(0.58, -0.54)));
  t = min(t, sdSeg(q, vec2(-0.20, -0.30), vec2(-0.20, -0.44)));
  t = min(t, sdSeg(q, vec2(-0.20, -0.44), vec2(-0.38, -0.62)));
  t = min(t, sdSeg(q, vec2(-0.38, -0.62), vec2(-0.54, -0.62)));
  t = min(t, sdSeg(q, vec2(0.04, -0.30), vec2(0.04, -0.60)));
  t = min(t, sdSeg(q, vec2(0.04, -0.60), vec2(0.28, -0.60)));
  t = min(t, sdSeg(q, vec2(-0.32, 0.06), vec2(-0.48, 0.06)));
  t = min(t, sdSeg(q, vec2(-0.48, 0.06), vec2(-0.62, -0.08)));
  t = min(t, sdSeg(q, vec2(-0.62, -0.08), vec2(-0.62, -0.32)));
  t = min(t, sdSeg(q, vec2(-0.20, 0.18), vec2(-0.20, 0.32)));
  t = min(t, sdSeg(q, vec2(-0.20, 0.32), vec2(-0.40, 0.52)));
  t = min(t, sdSeg(q, vec2(0.04, 0.18), vec2(0.04, 0.58)));
  return t;
}
/* the nearest solder point: how far off it is, counted in its own radii, and which one (its place and its size) */
void bead(vec2 q, vec2 at, float k, inout float d, inout vec3 hit) {
  float e = length(q - at) / k;
  if (e < d) { d = e; hit = vec3(at, k); }
}
/* Over the green mask, copper runs from a chip to beads of solder and one LED is lit. What is drawn out of the board (a lobe, a
   spike, the tendril) is bare metal: solder pulled to a point, and a copper lead. */
vec3 shSolder(vec3 n, vec3 r, float ndv, vec3 pos, vec3 sn, float pl, float cr) {
  vec2 q = pos.xy / uR;
  float px = uPx / uR;
  float aa = px * 1.1;
  vec3 L = normalize(vec3(-0.42, 0.55, 0.72));
  float dif = 0.38 + 0.62 * max(dot(n, L), 0.0);
  float spec = pow(max(dot(r, L), 0.0), 22.0);
  float fr = pow(1.0 - ndv, 4.0);
  /* how far the surface stands off the board itself: nothing on the board, up where something is drawn out of it, down in the mouth */
  float lift = pl / uR - (1.0 + uSq * (sqR(sn) - 1.0));
  float onBoard = 1.0 - smoothstep(0.1, 0.24, lift);
  float face = smoothstep(0.18, 0.5, ndv) * onBoard;
  vec3 tin = vec3(0.74, 0.77, 0.78);
  vec3 c = (uHaloC * 0.62 + vec3(0.0, 0.02, 0.012)) * dif * mix(1.0, 0.85, uDay);
  /* the copper, wide enough to be a line at any size */
  float w = max(0.042, px * 0.75);
  float tr = (1.0 - smoothstep(w - aa, w + aa, sdCopper(q))) * face;
  c = mix(c, uCA * uCA * (0.8 + 1.1 * dif) * mix(1.0, 0.7, uDay) + vec3(1.0, 0.9, 0.78) * spec * 0.6, tr);
  /* current leaving the chip: a brightness that runs out along the copper, faster the harder the body is driven */
  float run = fract(length(q - vec2(-0.08, -0.06)) * 1.5 - uRun);
  c += uCA * tr * smoothstep(0.72, 1.0, run) * (0.08 + 0.9 * uEnergy) * step(0.0, uRun);
  /* the chip: its legs and its first-pin dot where there is room */
  float fine = 1.0 - smoothstep(0.022, 0.045, px);
  vec2 cq = abs(q - vec2(-0.08, -0.06)) - vec2(0.24);
  float cd = max(cq.x, cq.y);
  float legs = step(0.0, cq.x) * (1.0 - step(0.07, cq.x)) * step(cq.y, -0.03) * step(0.5, fract((q.y + 0.06) * 7.0 + 0.25));
  c = mix(c, tin * (0.4 + 0.7 * dif), legs * fine * face);
  c = mix(c, vec3(0.03, 0.034, 0.04) * (0.5 + 0.9 * dif) + vec3(1.0) * spec * 0.16, (1.0 - smoothstep(-aa, aa, cd)) * face);
  c = mix(c, vec3(0.55, 0.58, 0.6), (1.0 - smoothstep(0.028, 0.028 + aa, length(q - vec2(-0.25, 0.11)))) * fine * face);
  /* the solder points: beads of tin where each run ends, no two quite the same size, as a hand leaves them */
  float bd = 1000.0;
  vec3 hit = vec3(0.0, 0.0, 1.0);
  bead(q, vec2(0.50, 0.46), 1.0, bd, hit);
  bead(q, vec2(0.58, -0.56), 1.16, bd, hit);
  bead(q, vec2(-0.56, -0.62), 0.9, bd, hit);
  bead(q, vec2(0.30, -0.60), 1.06, bd, hit);
  bead(q, vec2(-0.62, -0.34), 1.12, bd, hit);
  bead(q, vec2(0.04, 0.60), 0.94, bd, hit);
  float pr = max(0.09, px * 1.3);
  vec2 bo = (q - hit.xy) / (pr * hit.z);
  vec3 bn = normalize(vec3(bo, sqrt(max(1.0 - dot(bo, bo), 0.05))));
  float bdif = 0.3 + 0.7 * max(dot(bn, L), 0.0);
  float bspec = pow(max(dot(reflect(vec3(0.0, 0.0, -1.0), bn), L), 0.0), 14.0);
  c = mix(c, tin * (0.3 + 0.95 * bdif) + vec3(1.0) * bspec * 0.9, (1.0 - smoothstep(pr - aa, pr + aa, bd)) * face);
  /* the LED: a clear dome while it is dark, a hot centre and a wash of its light over the board while it is lit */
  vec2 lc = q - vec2(-0.50, 0.52);
  float ld = length(lc);
  float lr = max(0.125, px * 1.7);
  float lamp = (1.0 - smoothstep(lr - aa, lr + aa, ld)) * face;
  vec3 ln = normalize(vec3(lc / lr, sqrt(max(1.0 - dot(lc, lc) / (lr * lr), 0.05))));
  float lspec = pow(max(dot(reflect(vec3(0.0, 0.0, -1.0), ln), L), 0.0), 20.0);
  vec3 unlit = uCB * 0.22 * (0.4 + 0.8 * max(dot(ln, L), 0.0)) + vec3(1.0) * lspec * 0.5;
  vec3 lit = mix(uCB * 1.5, vec3(1.7), 1.0 - smoothstep(0.0, lr * 0.85, ld));
  c = mix(c, mix(unlit, lit, uLed), lamp);
  c += uCB * uLed * 0.8 * exp(-ld * ld * 9.0) * face * (1.0 - lamp);
  /* the board's cut edge, pale where it turns away */
  c = mix(c, vec3(0.5, 0.47, 0.3) * dif, (1.0 - smoothstep(0.1, 0.42, ndv)) * onBoard * 0.8);
  /* the mask's gloss */
  c += env(r) * (0.02 + 0.3 * fr) * vec3(0.78, 1.0, 0.84) * 0.6;
  /* the mouth is a hole drilled in the board: dark inside */
  c *= 1.0 - 0.55 * uRead * smoothstep(0.06, 0.3, -lift);
  /* drawn out of the board it is metal: solder for a lobe or a spike, copper for the lead that reaches for what it writes */
  float lead = step(0.004, uTen.x) * smoothstep(0.82, 0.93, dot(sn, uAim)) * smoothstep(1.02, 1.12, pl / uR);
  c = mix(c, envChrome(r) * mix(tin, uCA * 1.05, lead) * 0.95 + vec3(1.0) * spec * 0.4, 1.0 - onBoard);
  return c + vec3(1.0, 0.96, 0.86) * cr;
}`;

// ---------------- the LED and the current ----------------

/** The LED while motion is reduced: lit steadily, brighter while it waits for the voice, and it does not move. */
const LED_CALM_IDLE = 0.6;
const LED_CALM_LISTENING = 0.92;
const LED_BEAT_BASE_SECONDS = 1.5;
const LED_BEAT_DRIVE_SECONDS = 0.5;
const LED_BEAT_BLINK_WIDTH = 0.002;

/**
 * The LED's light, 0 to 1, one arithmetic for the shader and the flat board: a slow standby breath, a heartbeat while it thinks,
 * reads or writes, the voice's own level while it speaks, and a steady glow while it waits. Each path hands it its own energy.
 */
export function solderLed(env: SolderLedEnv, clock: number, calm: boolean): number {
  if (calm) return lerp(LED_CALM_IDLE, LED_CALM_LISTENING, env.listen);
  const beatAt = clock % (LED_BEAT_BASE_SECONDS - LED_BEAT_DRIVE_SECONDS * env.drive);
  const blink = (x: number): number => Math.exp(-(x * x) / LED_BEAT_BLINK_WIDTH);
  const heartbeat = 0.1 + 0.9 * Math.max(blink(beatAt - 0.1), blink(beatAt - 0.32));
  const standby = 0.25 + 0.65 * (0.5 + 0.5 * Math.sin((clock * TAU) / 4.2));
  let led = lerp(standby, heartbeat, clamp(Math.max(env.think, env.read, env.write), 0, 1));
  led = lerp(led, 0.25 + 0.75 * clamp(env.energy * 2.6, 0, 1), env.speak);
  return lerp(led, LED_CALM_LISTENING, env.listen);
}

/** The brightness running out along the copper, 0 to 1 and wrapping: faster with the voice and the drive, slower when motion is reduced. */
export function advanceSolderRun(run: number, dt: number, rms: number, drive: number, rate: number): number {
  return (run + dt * (0.2 + rms + 0.6 * drive) * rate) % 1;
}

// ---------------- the flat board ----------------

/** The seven copper runs, at the shader's own coordinates (the board is 1 across from its middle to a side). */
const SOLDER_RUNS: ReadonlyArray<ReadonlyArray<Point>> = [
  [[0.16, 0.06], [0.34, 0.06], [0.5, 0.22], [0.5, 0.44]],
  [[0.16, -0.18], [0.4, -0.18], [0.58, -0.36], [0.58, -0.54]],
  [[-0.2, -0.3], [-0.2, -0.44], [-0.38, -0.62], [-0.54, -0.62]],
  [[0.04, -0.3], [0.04, -0.6], [0.28, -0.6]],
  [[-0.32, 0.06], [-0.48, 0.06], [-0.62, -0.08], [-0.62, -0.32]],
  [[-0.2, 0.18], [-0.2, 0.32], [-0.4, 0.52]],
  [[0.04, 0.18], [0.04, 0.58]],
];
/** The six solder points: place and size, no two quite the same as a hand leaves them. */
const SOLDER_BEADS: ReadonlyArray<readonly [number, number, number]> = [[0.5, 0.46, 1], [0.58, -0.56, 1.16], [-0.56, -0.62, 0.9], [0.3, -0.6, 1.06], [-0.62, -0.34, 1.12], [0.04, 0.6, 0.94]];

const CHIP_CENTRE: Point = [-0.08, -0.06];
const CHIP_HALF_SIDE = 0.24;
const FIRST_PIN_AT: Point = [-0.25, 0.11];
const LED_AT: Point = [-0.5, 0.52];
const OUTLINE_STEPS = 120;
/** From this radius the chip has legs and a first-pin dot; under it only the square, chip, copper, beads and LED are drawn. */
const FINE_DETAIL_MIN_RADIUS = 30;
const COPPER_MIN_WIDTH = 1.5;
const BEAD_MIN_RADIUS = 1.3;
const LED_MIN_RADIUS = 1.7;

/**
 * The flat board, drawn where WebGL is missing or lost: the shader's square in the plane, its copper, chip, beads and LED, lit
 * by the same solderLed. Its outline moves by the plain stand-in's own rules (it swells with the voice, draws in while it waits,
 * shimmers while it works, stirs with the drive and leans toward what it speaks to) and it has no running light.
 */
export function drawSolderFlat(ctx: CanvasRenderingContext2D, cx: number, cy: number, radius: number, frame: SolderFlatFrame): void {
  const k = 1 + 0.06 * frame.rms * frame.speak - 0.03 * frame.listen + 0.02 * frame.work * Math.sin(frame.t * 9);
  const outline = squareOutline(cx, cy, radius * k, frame);
  const at: Place = (p) => [cx + p[0] * radius * k, cy - p[1] * radius * k];
  const shade = (c: SolderRgb, by: number): SolderRgb => [c[0] * by, c[1] * by, c[2] * by];

  const ground = ctx.createLinearGradient(cx - radius, cy - radius, cx + radius, cy + radius);
  ground.addColorStop(0, rgba(shade(frame.mask, 0.82), 1));
  ground.addColorStop(1, rgba(shade(frame.mask, 0.5), 1));
  ctx.save();
  ctx.fillStyle = ground;
  ctx.fill(outline);
  ctx.clip(outline);
  drawCopper(ctx, radius, at, shade(frame.copper, 0.94));
  drawChip(ctx, radius, k, at);
  drawBeads(ctx, radius, at);
  drawLed(ctx, cx, cy, radius, at, frame);
  ctx.restore();
  ctx.lineWidth = 1;
  ctx.strokeStyle = 'rgba(128,120,77,0.7)';
  ctx.stroke(outline);
}

function squareOutline(cx: number, cy: number, reach: number, frame: SolderFlatFrame): Path2D {
  const outline = new Path2D();
  const { drive, clock } = frame;
  for (let i = 0; i <= OUTLINE_STEPS; i++) {
    const a = (i / OUTLINE_STEPS) * TAU;
    const square = 0.86 * Math.pow(Math.pow(Math.abs(Math.cos(a)), 6) + Math.pow(Math.abs(Math.sin(a)), 6), -1 / 6);
    const stir = (0.012 + 0.016 * drive) * Math.sin(3 * a + clock * (1 + 1.6 * drive)) + (0.008 + 0.014 * drive) * Math.sin(5 * a - clock * (1.3 + 2.4 * drive));
    const lean = 0.08 * frame.low * frame.speak * Math.pow(Math.max(0, Math.cos(a - frame.azimuth)), 4);
    const rr = reach * square * (1 + stir + lean);
    const x = cx + rr * Math.cos(a);
    const y = cy - rr * Math.sin(a);
    if (i) outline.lineTo(x, y);
    else outline.moveTo(x, y);
  }
  outline.closePath();
  return outline;
}

function drawCopper(ctx: CanvasRenderingContext2D, radius: number, at: Place, ink: SolderRgb): void {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(0.084 * radius, COPPER_MIN_WIDTH);
  ctx.strokeStyle = rgba(ink, 1);
  for (const run of SOLDER_RUNS) {
    ctx.beginPath();
    run.forEach((p, i) => {
      const [x, y] = at(p);
      if (i) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    });
    ctx.stroke();
  }
}

function drawChip(ctx: CanvasRenderingContext2D, radius: number, k: number, at: Place): void {
  const [chipX, chipY] = at(CHIP_CENTRE);
  const half = CHIP_HALF_SIDE * radius * k;
  const fine = radius >= FINE_DETAIL_MIN_RADIUS;
  if (fine) {
    ctx.fillStyle = 'rgba(190,196,199,1)';
    for (let leg = -1; leg <= 1; leg++) ctx.fillRect(chipX - half - 0.07 * radius, chipY + leg * 0.143 * radius - 0.03 * radius, 2 * half + 0.14 * radius, 0.06 * radius);
  }
  ctx.fillStyle = 'rgba(12,13,16,1)';
  ctx.fillRect(chipX - half, chipY - half, 2 * half, 2 * half);
  if (!fine) return;
  const [dotX, dotY] = at(FIRST_PIN_AT);
  ctx.beginPath();
  ctx.arc(dotX, dotY, 0.028 * radius, 0, TAU);
  ctx.fillStyle = 'rgba(140,148,153,1)';
  ctx.fill();
}

function drawBeads(ctx: CanvasRenderingContext2D, radius: number, at: Place): void {
  for (const [bx, by, size] of SOLDER_BEADS) {
    const [x, y] = at([bx, by]);
    // The floor is on the bead as drawn, not on the round bead it is scaled from: a bead smaller than its neighbours must still be 2.6 px across.
    const beadRadius = Math.max(0.09 * radius * size, BEAD_MIN_RADIUS);
    const tin = ctx.createRadialGradient(x - beadRadius * 0.35, y - beadRadius * 0.4, beadRadius * 0.1, x, y, beadRadius);
    tin.addColorStop(0, 'rgba(255,255,255,1)');
    tin.addColorStop(0.35, 'rgba(200,206,208,1)');
    tin.addColorStop(1, 'rgba(96,102,106,1)');
    ctx.beginPath();
    ctx.arc(x, y, beadRadius, 0, TAU);
    ctx.fillStyle = tin;
    ctx.fill();
  }
}

function drawLed(ctx: CanvasRenderingContext2D, cx: number, cy: number, radius: number, at: Place, frame: SolderFlatFrame): void {
  const { led, lamp } = frame;
  const [ledX, ledY] = at(LED_AT);
  const ledRadius = Math.max(0.125 * radius, LED_MIN_RADIUS);
  if (led > 0.02) {
    const wash = ctx.createRadialGradient(ledX, ledY, 0, ledX, ledY, radius * 0.75);
    wash.addColorStop(0, rgba(lamp, 0.55 * led));
    wash.addColorStop(1, rgba(lamp, 0));
    ctx.fillStyle = wash;
    ctx.fillRect(cx - radius * 1.2, cy - radius * 1.2, radius * 2.4, radius * 2.4);
  }
  const lens = ctx.createRadialGradient(ledX, ledY, 0, ledX, ledY, ledRadius);
  lens.addColorStop(0, rgba([lerp(lamp[0] * 0.3, 255, led), lerp(lamp[1] * 0.3, 255, led), lerp(lamp[2] * 0.3, 255, led)], 1));
  lens.addColorStop(1, rgba([lerp(lamp[0] * 0.22, lamp[0], led), lerp(lamp[1] * 0.22, lamp[1], led), lerp(lamp[2] * 0.22, lamp[2], led)], 1));
  ctx.beginPath();
  ctx.arc(ledX, ledY, ledRadius, 0, TAU);
  ctx.fillStyle = lens;
  ctx.fill();
}
