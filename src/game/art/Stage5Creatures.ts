/**
 * Stage 5 creatures and machinery: the factory's bio-mechanical alien craft
 * (carapace hulls on steel frames, glowing sensor lenses), the gatekeeper
 * and its blast door, and the Mother Brain under its glass dome.
 *
 * Enemies face -x (they fly at the player). Light comes from the corridor
 * in front and above, so lit edges face up-left.
 */
import { paint, rect, circle, ellipse, octagon, Shape } from './Stage3Art';
import { clamp01, fbm3, ridged2p, bayer, RGB, hex, mix, rampDither, newCanvas, put } from './PixelArt';

type V3 = [number, number, number];
const L5: V3 = [-0.45, 0.55, 0.7];
const opts = (seed: number) => ({ seed, sun: L5 });
const STEEL5: RGB[] = ['#07080c', '#11141c', '#1d222d', '#2c3340', '#414a59', '#5d6778', '#838d9e', '#b4bccb'].map(hex);
const GLOW: RGB[] = ['#0a2010', '#16501f', '#2f8a3c', '#62c95e', '#b4f59a', '#eaffdc'].map(hex);

const RED_LENS: RGB[] = ['#2a0404', '#6a0a0a', '#b41616', '#ff4a3a', '#ffb0a0', '#fff0ea'].map(hex);

/**
 * Draw a glowing sensor lens (a machine eye, not an eyeball) at (cx, cy):
 * a dark ring, a bright core offset toward (lx, ly), and a hot centre.
 */
function lens(c: HTMLCanvasElement, cx: number, cy: number, r: number, lx: number, ly: number, ramp: RGB[] = GLOW) {
  const ctx = c.getContext('2d')!;
  const img = ctx.getImageData(0, 0, c.width, c.height);
  const ix = cx + lx * r * 0.2, iy = cy + ly * r * 0.2;
  for (let j = Math.floor(cy - r); j <= cy + r; j++) {
    for (let i = Math.floor(cx - r); i <= cx + r; i++) {
      if (i < 0 || j < 0 || i >= c.width || j >= c.height) continue;
      const d = Math.hypot(i + 0.5 - cx, j + 0.5 - cy);
      if (d > r) continue;
      const dc = Math.hypot(i + 0.5 - ix, j + 0.5 - iy);
      if (d > r * 0.82) put(img.data, c.width, i, j, hex('#05060a'));                 // bezel
      else put(img.data, c.width, i, j, rampDither(ramp, 1 - (dc / (r * 0.82)) * 0.85, i, j));
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

// ---------------------------------------------------------------------------
// Enemies: alien bio-mechanical craft (carapace hulls, steel frames, glowing sensors)
// ---------------------------------------------------------------------------

/** Drone (36): a carapace pod in a steel collar, one sensor lens, trailing fins. */
export function drawBioDrone(): HTMLCanvasElement {
  const s: Shape[] = [
    ellipse(12, 7, 6, 1.6, 'steel', 1), ellipse(13, -7, 6, 1.6, 'steel', 1),
    ellipse(2, 0, 13, 10, 'chitin', 6),
    rect(6, 0, 2.5, 10, 'steel', 2),
    ellipse(-8, 0, 7, 7, 'dark', 3),
  ];
  return lens(paint(36, 36, s, opts(301)), 18 - 8, 18, 5.5, -1, 0);
}

/** Stalker (48): a long-legged hunter craft, armoured nose, prongs, ribbed hull. */
export function drawBioStalker(): HTMLCanvasElement {
  const s: Shape[] = [
    ellipse(8, 14, 12, 2, 'steel', 1), ellipse(8, -14, 12, 2, 'steel', 1),   // legs
    ellipse(14, 9, 9, 1.8, 'steel', 1), ellipse(14, -9, 9, 1.8, 'steel', 1),
    ellipse(8, 0, 15, 8, 'chitin', 5),                                       // hull
    rect(4, 0, 1.5, 7, 'steel', 1), rect(10, 0, 1.5, 7, 'steel', 1), rect(16, 0, 1.5, 6, 'steel', 1),
    ellipse(-10, 0, 10, 8, 'steel', 4),                                      // armoured nose
    ellipse(-19, 4, 6, 1.8, 'chitin', 1), ellipse(-19, -4, 6, 1.8, 'chitin', 1), // prongs
    circle(-12, 3, 2.2, 'glow', 1), circle(-12, -3, 2.2, 'glow', 1),
  ];
  return paint(48, 48, s, opts(303));
}

/** Behemoth (72): a heavy carapace hull on a steel frame, a cannon vent and a row of sensor lights. */
export function drawBioBehemoth(): HTMLCanvasElement {
  const s: Shape[] = [
    rect(20, 0, 8, 26, 'steel', 3),                       // rear frame
    ellipse(24, 18, 9, 3, 'steel', 2), ellipse(24, -18, 9, 3, 'steel', 2),
    ellipse(4, 0, 27, 24, 'chitin', 10),                  // hull
    rect(4, 22, 18, 3, 'steel', 2), rect(4, -22, 18, 3, 'steel', 2),  // straps
    rect(4, 0, 2, 20, 'steel', 1),
    ellipse(-20, -6, 9, 7, 'dark', 3),                    // cannon vent
    rect(-22, -6, 6, 2, 'glow', 1),
  ];
  const c = paint(72, 72, s, opts(305));
  lens(c, 36 - 14, 36 - 12, 4, -1, 0.2); lens(c, 36 - 4, 36 - 16, 3.2, -1, 0.3); lens(c, 36 - 20, 36 - 5, 3.2, -1, 0);
  return c;
}

// ---------------------------------------------------------------------------
// Gatekeeper and its door
// ---------------------------------------------------------------------------

/** Gatekeeper (110): an armoured war-machine on a carapace body, twin jaw cannons, a red sensor. */
export function drawGatekeeper(): HTMLCanvasElement {
  const s: Shape[] = [
    ellipse(30, 30, 14, 5, 'steel', 3), ellipse(30, -30, 14, 5, 'steel', 3), // conduits
    ellipse(40, 0, 16, 26, 'chitin', 8),
    rect(36, 0, 3, 28, 'steel', 2),
    ellipse(6, 0, 34, 30, 'steel', 10),                                         // armour plate
    ellipse(-4, 18, 22, 8, 'steel', 4), ellipse(-4, -18, 22, 8, 'steel', 4),
    rect(-26, 12, 14, 4, 'dark', 2), rect(-26, -12, 14, 4, 'dark', 2),          // jaw cannons
    rect(-24, 12, 12, 2.5, 'steel', 1), rect(-24, -12, 12, 2.5, 'steel', 1),
    ellipse(-14, 0, 13, 9, 'chitin', 5),                                         // nose
    ellipse(-6, 0, 9, 9, 'dark', 3),
  ];
  const c = paint(110, 110, s, opts(311));
  return lens(c, 55 - 6, 55, 8, -1, 0, RED_LENS);
}

/**
 * Warden (128), shown in game as THE GATEKEEPER (Stage 6 boss, not the stage 5
 * sub-boss above): the base's last security unit, scorched by the fire.
 * A heavy octagonal core on a thruster block, gun pods above and below on
 * steel arms, armour cheeks and a red sensor lens up front.
 */
export function drawWarden(): HTMLCanvasElement {
  const s: Shape[] = [
    rect(44, 0, 12, 30, 'steel', 3),                                          // thruster block
    rect(54, 16, 6, 8, 'dark', 2), rect(54, -16, 6, 8, 'dark', 2),             // nozzles
    rect(22, 36, 6, 14, 'steel', 2), rect(22, -36, 6, 14, 'steel', 2),         // pod arms
    ellipse(4, 48, 26, 10, 'steel', 4), ellipse(4, -48, 26, 10, 'steel', 4),   // gun pods
    rect(-26, 48, 10, 3.5, 'dark', 1), rect(-26, -48, 10, 3.5, 'dark', 1),     // pod barrels
    rect(-24, 48, 8, 2, 'steel', 1), rect(-24, -48, 8, 2, 'steel', 1),
    octagon(8, 0, 38, 'steel', 8),                                             // core
    rect(8, 0, 30, 3, 'dark', 1),
    ellipse(-12, 20, 22, 9, 'steel', 4), ellipse(-12, -20, 22, 9, 'steel', 4), // armour cheeks
    rect(-34, 8, 10, 3, 'dark', 1), rect(-34, -8, 10, 3, 'dark', 1),           // chin guns
    circle(-20, 0, 15, 'steel', 4),
    circle(-20, 0, 11, 'dark', 2),
  ];
  const c = paint(128, 128, s, { ...opts(331), scorch: 0.45 });
  lens(c, 64 - 20, 64, 9, -1, 0, RED_LENS);
  // Hot vents along the core seam.
  const ctx = c.getContext('2d')!;
  const img = ctx.getImageData(0, 0, 128, 128);
  const HOT: RGB[] = ['#3a0c02', '#8a2606', '#e0620e', '#ffb340', '#fff0b0'].map(hex);
  for (let k = 0; k < 4; k++) {
    const x0 = 64 + 14 + k * 7;
    for (let j = 64 - 22; j <= 64 + 22; j++) {
      if (Math.abs(j - 64) < 4) continue;
      const v = 1 - Math.abs(j - 64) / 26;
      put(img.data, 128, x0, j, rampDither(HOT, 0.25 + v * 0.65, x0, j));
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

/**
 * Blast-door half (120x300). Steel slabs on a dark frame with interlocking
 * steel teeth along the closing edge (bottom edge for the top half).
 */
export function drawJawDoor(bottom: boolean): HTMLCanvasElement {
  const W = 120, H = 300;
  const sgn = bottom ? -1 : 1;
  const s: Shape[] = [];
  for (let k = 0; k < 5; k++) s.push(rect(0, sgn * (120 - k * 56), 52, 26, 'steel', 4));
  const c = paint(W, H, [rect(0, 0, 60, 150, 'dark', 3), ...s], opts(bottom ? 321 : 323));
  const ctx = c.getContext('2d')!;
  const img = ctx.getImageData(0, 0, W, H);
  // Interlocking teeth along the closing edge.
  for (let i = 0; i < W; i++) {
    const tx = (i % 15) / 15;
    const len = 18 * (1 - Math.abs(tx - 0.5) * 2);
    for (let e = 0; e < len; e++) {
      const j = bottom ? e : H - 1 - e;
      put(img.data, W, i, j, rampDither(STEEL5, 0.3 + 0.6 * (1 - e / 18) * (tx < 0.5 ? 1 : 0.6), i, j));
    }
  }
  // Glowing circuit lines over the plates.
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const v = ridged2p(i * 4, j, 480, 6, 3, bottom ? 331 : 333);
    if (v > 0.988) put(img.data, W, i, j, rampDither(GLOW, 0.45, i, j));
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

/** Blast-door frame (160x600): two steel columns with bolted collars and a glow strip, the opening clear. */
export function drawJawFrame(): HTMLCanvasElement {
  const s: Shape[] = [];
  for (const sx of [-1, 1]) {
    s.push(rect(sx * 70, 0, 10, 300, 'steel', 4));
    for (let k = -5; k <= 5; k++) s.push(ellipse(sx * 70, k * 52, 12, 7, 'dark', 4));
    s.push(rect(sx * 70, 0, 2, 280, 'glow', 1));
  }
  return paint(160, 600, s, opts(341));
}

// ---------------------------------------------------------------------------
// Mother Brain
// ---------------------------------------------------------------------------

export const BRAIN_W = 220;
export const BRAIN_H = 190;
/** Sensor-eye centre relative to the sprite centre (world units, y up). */
export const BRAIN_EYE = { x: -48, y: -52 };

/**
 * The Mother Brain: a vast alien mind under a glass dome, its folds lit from
 * within by psionic light, wired into a steel cranial cage and a conduit
 * running off into the factory, with one great sensor lens beneath. `rage`
 * floods it red for the last phase.
 */
export function drawMotherBrain(rage = false): HTMLCanvasElement {
  const W = BRAIN_W, H = BRAIN_H;
  // Cage, conduit and the lens housing via the painter (behind the brain).
  const cage: Shape[] = [
    ellipse(70, -10, 40, 16, 'steel', 6),                   // conduit root
    ...Array.from({ length: 6 }, (_, k) => ellipse(56 + k * 10, -10, 4, 15, 'dark', 3)),
    rect(80, -10, 30, 5, 'steel', 2),
    ellipse(-48, -52, 30, 26, 'steel', 9),                  // lens housing
    ellipse(-48, -52, 20, 19, 'dark', 5),
    rect(10, -64, 70, 6, 'steel', 3),                       // cage bands
    rect(-10, 70, 60, 6, 'steel', 3),
    rect(-58, 30, 6, 40, 'steel', 3),
    rect(56, 40, 6, 46, 'steel', 3),
  ];
  const base = paint(W, H, cage, opts(rage ? 351 : 353));
  const ctx = base.getContext('2d')!;
  const img = ctx.getImageData(0, 0, W, H);
  const L: V3 = [-0.45, 0.55, 0.7];
  const ln = Math.hypot(...L);
  const Ln: V3 = [L[0] / ln, L[1] / ln, L[2] / ln];
  const Hh: V3 = (() => { const v: V3 = [Ln[0], Ln[1], Ln[2] + 1]; const l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; })();
  // Psionic violet-blue, or overheated red in its rage.
  const mind: RGB[] = rage
    ? ['#120406', '#2c070c', '#4e0c14', '#76141c', '#a02222', '#cc3a2a', '#f06a3a', '#ffc08a'].map(hex)
    : ['#0a0a1c', '#16163a', '#22245c', '#2e3b82', '#3c58a6', '#5482c4', '#7cb2de', '#c4eaff'].map(hex);
  const inner = rage ? hex('#ffb040') : hex('#8ef0ff'); // overheating orange / psionic cyan
  // Brain: an ellipsoid (two hemispheres) whose folds glow from inside.
  const cx = W / 2 + 6, cy = H / 2 + 14, rx = 92, ry = 66;
  for (let j = 0; j < H; j++) {
    for (let i = 0; i < W; i++) {
      const x = (i + 0.5 - cx) / rx, y = -(j + 0.5 - cy) / ry;
      const r2 = x * x + y * y;
      if (r2 > 1) continue;
      // Leave the lens housing (below-left) uncovered.
      if (Math.hypot(i + 0.5 - (W / 2 + BRAIN_EYE.x), j + 0.5 - (H / 2 - BRAIN_EYE.y)) < 31) continue;
      const z = Math.sqrt(1 - r2);
      const P: V3 = [x, y, z];
      const fold = 1 - Math.abs(2 * fbm3(P[0] * 3.2 + 9, P[1] * 3.2, P[2] * 3.2, 4, rage ? 61 : 62) - 1);
      const fissure = Math.exp(-(((x - 0.05 * y) / 0.035) ** 2));
      const groove = Math.max(clamp01((fold - 0.82) / 0.12), fissure);
      const e = 0.02;
      const f = (a: number, b: number) => 1 - Math.abs(2 * fbm3(a * 3.2 + 9, b * 3.2, Math.sqrt(Math.max(0, 1 - a * a - b * b)) * 3.2, 4, rage ? 61 : 62) - 1);
      const gx = (f(x + e, y) - f(x - e, y)) / (2 * e), gy = (f(x, y + e) - f(x, y - e)) / (2 * e);
      let n: V3 = [x + gx * 0.18, y + gy * 0.18, z];
      const nl = Math.hypot(...n); n = [n[0] / nl, n[1] / nl, n[2] / nl];
      const diff = clamp01(n[0] * Ln[0] + n[1] * Ln[1] + n[2] * Ln[2]);
      let col = rampDither(mind, (0.14 + 0.7 * Math.pow(diff, 1.2)) * (1 - groove * 0.5), i, j);
      // The grooves glow: light from deep inside the mind.
      if (groove > 0.6) col = mix(col, inner, 0.35 + 0.35 * (groove - 0.6) / 0.4);
      // Neural pathways: thin glowing lines over the surface.
      const path = 1 - Math.abs(2 * fbm3(P[0] * 2 + 30, P[1] * 2, P[2] * 2, 3, 63) - 1);
      if (path > (rage ? 0.95 : 0.965)) col = mix(col, inner, 0.6);
      // Glass dome: a crisp rim and a broad sheen at the upper left.
      const sheen = Math.pow(clamp01(n[0] * Hh[0] + n[1] * Hh[1] + n[2] * Hh[2]), 60);
      if (sheen > 0.5 || (x < -0.35 && y > 0.35 && Math.abs(r2 - 0.75) < 0.02)) col = mix(col, hex('#ffffff'), 0.55);
      if (r2 > 0.95) col = rampDither(STEEL5, 0.45, i, j);
      put(img.data, W, i, j, col);
    }
  }
  // Jacks wired into the dome (steel with glow).
  for (const [jx, jy] of [[cx - 40, cy - 50], [cx + 10, cy - 62], [cx + 55, cy - 40], [cx - 70, cy - 10]]) {
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
      const r = Math.hypot(dx, dy);
      if (r <= 3.2) put(img.data, W, Math.round(jx + dx), Math.round(jy + dy), r < 1.5 ? GLOW[4] : hex('#5d6778'));
    }
  }
  ctx.putImageData(img, 0, 0);
  // The great sensor lens under the dome, looking left.
  return lens(base, W / 2 + BRAIN_EYE.x, H / 2 - BRAIN_EYE.y, 18, -1, 0.1, rage ? RED_LENS : GLOW);
}

/** Sensor turret (30x30): a lens on a steel mount, lens toward +x (it turns to watch you). */
export function drawEyeStalk(): HTMLCanvasElement {
  const s: Shape[] = [ellipse(-9, 0, 7, 5, 'steel', 3), circle(2, 0, 10, 'dark', 4)];
  return lens(paint(30, 30, s, opts(361)), 15 + 2, 15, 8.5, 1, 0, RED_LENS);
}

/** Lightning column (40x512): a jagged green-white bolt on a soft glow (additive). */
export function drawLightning(seed = 1): HTMLCanvasElement {
  const W = 40, H = 512;
  const { canvas, ctx, img } = newCanvas(W, H);
  let x = W / 2;
  const path: number[] = [];
  for (let j = 0; j < H; j++) {
    if (j % 6 === 0) x = W / 2 + (fbm3(j * 0.05, seed, 0, 3, 77) - 0.5) * 26 + (Math.sin(j * 0.9 + seed) * 2);
    path.push(x);
  }
  for (let j = 0; j < H; j++) {
    for (let i = 0; i < W; i++) {
      const d = Math.abs(i + 0.5 - path[j]);
      let a = 0, c: RGB = hex('#62c95e');
      if (d < 1.5) { a = 255; c = hex('#f0fff0'); }
      else if (d < 3.5) { a = 230; c = hex('#b4f59a'); }
      else if (d < 14) { const q = Math.floor((1 - d / 14) ** 2 * 5 + bayer(i, j)) / 5; a = Math.round(q * 150); }
      if (a > 0) put(img.data, W, i, j, c, a);
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

