/**
 * Stage 5 (inside the Moon): the aliens' factory of horrors.
 *
 * Two sections, both still recognisably a tunnel under the Moon's surface:
 *  - The throat: a lava tube in layered lunar basalt, braced by alien-built
 *    metal arches, with rock stalactites along the lip and patches of dark
 *    alien growth (glowing pods, green veins) creeping in from the cracks.
 *  - The factory: steel plates and pipes bolted into the rock, pistons, and
 *    vats of half-grown aliens.
 *
 * Near tiles (800x600) draw only the ceiling and floor; the corridor stays
 * clear (walls never come closer than |y| = 180, the ship is held to 154 +
 * its radius). Far tiles are opaque and dim. All tiles wrap in x, and the
 * transition tiles let flesh consume the metal unevenly.
 *
 * Light comes from the corridor (bioluminescence), so ceilings are lit from
 * below and floors from above.
 */
import { hash, clamp01, fbm2p, ridged2p, bayer, RGB, hex, mix, scale, rampDither, newCanvas, put } from './PixelArt';
import { BONE } from './Stage3Art';

const W = 800, H = 600;
const TAU = Math.PI * 2;
const STEEL: RGB[] = ['#07080c', '#11141c', '#1d222d', '#2c3340', '#414a59', '#5d6778', '#838d9e', '#b4bccb'].map(hex);
const GLOW: RGB[] = ['#0a2010', '#16501f', '#2f8a3c', '#62c95e', '#b4f59a', '#eaffdc'].map(hex);
const BLOOD = hex('#3a0610');
/** Alien growth on the rock: a dark violet resin, not meat. */
const RESIN: RGB[] = ['#08060c', '#120c1a', '#1d1329', '#2a1b3a', '#3a254f', '#4d3166', '#644180', '#8458a3'].map(hex);
/** Lunar basalt: neutral grey with a faint cool cast, so the tunnel reads as Moon rock. */
const MOON: RGB[] = ['#09090b', '#141417', '#202024', '#2e2e33', '#3f3f45', '#55555c', '#6e6e76', '#8c8c94', '#adadb4'].map(hex);

type V3 = [number, number, number];
const norm = (v: V3): V3 => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const wrapX = (x: number) => ((x % W) + W) % W;

export type Stage5Tile = 'entry' | 'throat' | 'throat_to_factory' | 'factory';

// ---------------------------------------------------------------------------
// Wall contours (world y of the wall surface, > 0) for ceiling and floor
// ---------------------------------------------------------------------------

function contour(kind: 'throat' | 'factory', x: number, floor: boolean): number {
  const s = floor ? 7 : 0;
  if (kind === 'throat') {
    return 200 + 20 * (fbm2p(x, 10 + s * 30, W, 5, 3, 501 + s) - 0.5) * 2 + 7 * Math.sin((x / W) * TAU * 4 + s);
  }
  // Factory: stepped plate edges with a little organic sag.
  const seg = Math.floor(wrapX(x) / 100);
  const step = hash(seg, s, 0, 503) < 0.5 ? 0 : 9;
  return 188 + step + 4 * (fbm2p(x, 30 + s * 20, W, 8, 2, 504 + s) - 0.5) * 2;
}

/** Bone teeth along the wall lip: is (x, distance-outside e) inside a tooth? */
function tooth(kind: 'throat' | 'factory', x: number, e: number, floor: boolean): number {
  const X = wrapX(x);
  const zone = kind === 'factory'
    ? (X % 200) > 40 && (X % 200) < 160
    : hash(Math.floor(X / 120), floor ? 1 : 0, 0, 507) > 0.55 && (X % 120) > 30 && (X % 120) < 90;
  if (!zone) return 0;
  const L = kind === 'factory' ? 9 : 7;
  if (e <= 0 || e >= L) return 0;
  const tx = (X % 12) / 12;
  const half = 0.5 * (1 - e / L);
  return Math.abs(tx - 0.5) < half ? 1 - e / L : 0;
}

// ---------------------------------------------------------------------------
// Near tiles
// ---------------------------------------------------------------------------

type Mat = 0 | 1 | 2 | 3 | 4; // none, flesh, bone, rock, metal

export function drawNearTile(tile: Stage5Tile): HTMLCanvasElement {
  const { canvas, ctx, img } = newCanvas(W, H);
  const d = img.data;
  const hgt = new Float32Array(W * H);
  const mat = new Uint8Array(W * H);
  const dep = new Float32Array(W * H);
  const glow = new Float32Array(W * H);

  const kindAt = (x: number, y: number): 'throat' | 'factory' => {
    if (tile === 'factory') return 'factory';
    if (tile !== 'throat_to_factory') return 'throat';
    const t = x / W + (fbm2p(x, y, W, 6, 3, 601) - 0.5) * 0.5;
    return t > 0.55 ? 'factory' : 'throat';
  };
  const contourAt = (x: number, floor: boolean) => {
    if (tile === 'throat_to_factory') {
      const t = clamp01((x / W - 0.25) / 0.5);
      const k = t * t * (3 - 2 * t);
      return contour('throat', x, floor) * (1 - k) + contour('factory', x, floor) * k;
    }
    let c = contour(tile === 'factory' ? 'factory' : 'throat', x, floor);
    if (tile === 'entry' && !floor) {
      // Lift the ceiling around the hatch we dropped through (hatch at tile x ~220).
      const k = clamp01(1 - Math.abs(x - 220) / 200);
      c = Math.max(c, 200 + 60 * Math.min(1, k * 1.6));
    }
    return c;
  };

  // Pass 1: material, height and emissive glow per wall pixel.
  for (let x = 0; x < W; x++) {
    const cTop = contourAt(x, false), cBot = contourAt(x, true);
    for (let Y = 0; Y < H; Y++) {
      const wy = 300 - (Y + 0.5);
      const floor = wy < 0;
      const surf = floor ? cBot : cTop;
      const depth = Math.abs(wy) - surf; // >0 inside the wall
      const o = Y * W + x;
      const kind = kindAt(x, Y);
      if (depth < 0) {
        const t = tooth(kind, x, -depth, floor);
        if (t > 0) { mat[o] = kind === 'factory' ? 4 : 3; hgt[o] = 0.6 * t; dep[o] = 0; }
        continue;
      }
      dep[o] = depth;
      // Lumpy meat with fine intestinal folds.
      const warp = fbm2p(x, Y, W, 8, 3, 510);
      const lumps = fbm2p(x, Y, W, 20, 4, 511) * 0.7 + 0.3 * (0.5 + 0.5 * Math.sin(warp * 38 + x * 0.05));
      const bulge = 0.55 * Math.exp(-depth / 9);
      if (kind === 'throat') {
        // Layered basalt: strata bands warped by noise, broken by fracture lines.
        const strata = 0.5 + 0.5 * Math.sin((depth + fbm2p(x, Y, W, 4, 3, 512) * 40) * 0.22);
        const crack = ridged2p(x, Y, W, 10, 3, 516) > 0.965;
        // Alien-built support arches every 200px, bolted along their length.
        const ax = (wrapX(x) % 200) - 100;
        const arch = depth < 70 && Math.abs(ax) < 7;
        // Alien growth creeps in only in patches, thickest near the corridor.
        const growth = !arch && fbm2p(x, Y, W, 5, 3, 517) + clamp01(1 - depth / 45) * 0.12 > 0.66;
        if (arch) {
          hgt[o] = 0.85 - (Math.abs(ax) / 7) * 0.35 + ((depth % 14) < 2.5 && Math.abs(ax) < 2.5 ? 0.3 : 0);
          mat[o] = 4;
        } else if (growth) {
          hgt[o] = lumps * 0.5 + bulge * 0.7;
          mat[o] = 1;
          // Glowing pods
          const cx = Math.floor(wrapX(x) / 40), cy = Math.floor(depth / 26);
          if (hash(cx, cy, floor ? 1 : 0, 513) > 0.8) {
            const px = cx * 40 + 20 + (hash(cx, cy, 2, 514) - 0.5) * 16, py = cy * 26 + 13;
            const r = Math.hypot(wrapX(x) - px, depth - py);
            const R = 3 + hash(cx, cy, 3, 515) * 3;
            if (r < R) { hgt[o] += 0.5 * Math.sqrt(1 - (r / R) ** 2); glow[o] = 0.5 + 0.5 * (1 - r / R); }
          }
        } else {
          hgt[o] = 0.3 * strata + 0.35 * fbm2p(x, Y, W, 14, 3, 518) + bulge * 0.5 - (crack ? 0.3 : 0);
          mat[o] = 3;
        }
      } else {
        const u = Math.floor(wrapX(x) / 80), v = Math.floor(depth / 34);
        const fx = (wrapX(x) % 80) / 80, fy = (depth % 34) / 34;
        const plate = depth > 16 && depth < 130 && hash(u, v, floor ? 1 : 0, 521) > 0.28;
        const seam = fx < 0.05 || fy < 0.08;
        if (depth >= 3 && depth < 16) {
          // Pipe along the lip, clamped by bands of muscle.
          const pr = (depth - 9.5) / 6.5;
          hgt[o] = 0.9 * Math.sqrt(Math.max(0, 1 - pr * pr));
          mat[o] = 4;
          if ((wrapX(x) % 60) < 9) hgt[o] += 0.15; // clamp bands
        } else if (plate && !seam) {
          const edge = Math.min(fx, 1 - fx, fy * 0.4, (1 - fy) * 0.4) * 10;
          hgt[o] = 0.55 + Math.min(1, edge) * 0.2;
          mat[o] = 4;
          // Rivets driven through into the flesh below.
          const rxp = Math.min(Math.abs(fx - 0.1), Math.abs(fx - 0.9)) * 80, ryp = Math.abs(fy - 0.5) * 34;
          if (Math.hypot(rxp, ryp) < 1.8) hgt[o] += 0.4;
          // Green status lamps in some plates.
          if (hash(u, v, 9, 523) > 0.82 && Math.hypot(fx * 80 - 40, fy * 34 - 17) < 2.5) glow[o] = 1;
        } else {
          // Bare rock between the plates, with the odd patch of alien growth.
          const growth = fbm2p(x, Y, W, 5, 3, 524) > 0.7;
          hgt[o] = growth ? lumps * 0.5 + bulge * 0.4 : 0.35 * fbm2p(x, Y, W, 14, 3, 518) + bulge * 0.4 + (seam && plate ? 0.25 : 0);
          mat[o] = growth ? 1 : 3;
        }
      }
    }
  }

  // Pass 2: shade.
  for (let Y = 0; Y < H; Y++) {
    const floor = Y >= H / 2;
    const L: V3 = norm([-0.3, floor ? 0.55 : -0.55, 0.78]);
    const Hh: V3 = norm([L[0], L[1], L[2] + 1]);
    for (let x = 0; x < W; x++) {
      const o = Y * W + x;
      const m = mat[o] as Mat;
      if (!m) continue;
      const h = (xx: number, yy: number) => {
        const q = (Math.min(H - 1, Math.max(0, yy))) * W + wrapX(xx);
        return mat[q] ? hgt[q] : hgt[o] - 0.6;
      };
      const k = 7;
      const n = norm([-(h(x + 1, Y) - h(x - 1, Y)) * k, (h(x, Y + 1) - h(x, Y - 1)) * k, 1]);
      const diff = clamp01(dot(n, L));
      const spec = Math.pow(clamp01(dot(n, Hh)), 30);
      // Deep wall fades into shadow, but never to a flat dark band at the screen edge.
      const ao = 1 - clamp01((dep[o] - 4) / 110) * 0.6;
      let col: RGB;
      if (m === 1) {
        const vein = ridged2p(x, Y, W, 7, 3, 531);
        // Alien growth: a dark, glossy violet resin crusted over the rock.
        let v = (0.08 + 0.6 * Math.pow(diff, 1.3)) * ao;
        if (vein > 0.92) v *= 0.5;
        col = rampDither(RESIN, v, x, Y);
        if (spec > 0.85 && ao > 0.75) col = RESIN[7];
        // Bioluminescent veins (thin, sparse)
        if (ridged2p(x, Y, W, 6, 3, 532) > 0.982 && fbm2p(x, Y, W, 3, 2, 533) > 0.55) glow[o] = Math.max(glow[o], 0.4);
      } else if (m === 2) {
        col = rampDither(BONE, (0.08 + 0.75 * Math.pow(diff, 1.2)) * ao + spec * 0.3, x, Y);
      } else if (m === 3) {
        // Lunar basalt: craggy grain and dark cracks, lit from the corridor.
        const grain = fbm2p(x, Y, W, 24, 3, 545) - 0.5;
        let v = (0.14 + 0.62 * diff) * ao + 0.16 * grain;
        if (ridged2p(x + 97, Y, W, 9, 3, 546) > 0.955) v *= 0.5;
        col = rampDither(MOON, v, x, Y);
        if (spec > 0.9 && ao > 0.8) col = MOON[7];
      } else {
        col = rampDither(STEEL, (0.1 + 0.7 * diff) * ao + spec * 0.45, x, Y);
        const stain = fbm2p(x, Y, W, 9, 3, 541);
        if (stain > 0.62) col = mix(col, BLOOD, clamp01((stain - 0.62) / 0.15) * 0.25); // grime
      }
      if (glow[o] > 0) col = rampDither(GLOW, 0.3 + glow[o] * 0.7, x, Y);
      // Dark lip where the wall meets the corridor.
      if (dep[o] < 1.2 && m !== 2) col = m === 1 ? RESIN[0] : MOON[0];
      put(d, W, x, Y, col);
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

// ---------------------------------------------------------------------------
// Far tiles (opaque, dim)
// ---------------------------------------------------------------------------

export function drawFarTile(tile: 'throat' | 'throat_to_factory' | 'factory'): HTMLCanvasElement {
  const { canvas, ctx, img } = newCanvas(W, H);
  const d = img.data;
  const isFactoryAt = (x: number, Y: number) => {
    if (tile === 'factory') return true;
    if (tile === 'throat') return false;
    return x / W + (fbm2p(x, Y, W, 5, 3, 611) - 0.5) * 0.4 > 0.5;
  };

  for (let Y = 0; Y < H; Y += 2) {
    for (let x = 0; x < W; x += 2) {
      const wy = 300 - Y;
      const fac = isFactoryAt(x, Y);
      let col: RGB;
      if (!fac) col = throatFar(x, Y, wy);
      else col = factoryFar(x, Y, wy);
      for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) put(d, W, x + a, Y + b, col);
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

/** Deep cavern: a dim lava tube receding into the dark, with rock columns and glowing fissures. */
function throatFar(x: number, Y: number, wy: number): RGB {
  const ty = Math.abs(wy) / 300;
  let col = mix(MOON[0], MOON[2], clamp01(ty * 1.3 - 0.2));
  const wall = 150 + 45 * fbm2p(x, wy > 0 ? 20 : 80, W, 4, 3, 621);
  if (Math.abs(wy) > wall) {
    // Far tunnel walls: layered rock, a few glowing crystal clusters.
    const lump = fbm2p(x, Y, W, 16, 3, 622);
    const strata = 0.5 + 0.5 * Math.sin(wy * 0.12 + lump * 6);
    col = rampDither(MOON, 0.1 + 0.18 * lump + 0.05 * strata + 0.08 * clamp01((Math.abs(wy) - wall) / 30), x >> 1, Y >> 1);
    const cx = Math.floor(x / 50), cy = Math.floor(Math.abs(wy) / 30);
    if (hash(cx, cy, wy > 0 ? 1 : 0, 623) > 0.9) {
      const r = Math.hypot(x - (cx * 50 + 25), Math.abs(wy) - (cy * 30 + 15));
      if (r < 6) col = rampDither(GLOW, 0.15 + 0.4 * (1 - r / 6), x >> 1, Y >> 1);
    }
    return col;
  }
  // Rock columns where stalactites and stalagmites have met; some still have a gap.
  for (let k = 0; k < 5; k++) {
    const x0 = (k + 0.5) * (W / 5) + (hash(k, 0, 0, 631) - 0.5) * 80;
    const neck = 1 - Math.pow(1 - Math.abs(wy) / wall, 2); // thick at the walls, thin in the middle
    const w = (4 + hash(k, 1, 0, 632) * 8) * (0.45 + 0.75 * neck);
    const sx = x0 + 6 * Math.sin(Y * 0.02 + k * 2.1);
    let dx = x - sx;
    if (dx > W / 2) dx -= W; if (dx < -W / 2) dx += W;
    const broken = hash(k, 3, 0, 634) > 0.45 && Math.abs(wy - (hash(k, 2, 0, 633) - 0.5) * 120) < 30 * (1 - neck * 0.5);
    if (Math.abs(dx) < w && !broken) {
      const lit = 0.5 - dx / (2 * w);
      const band = 0.04 * Math.sin(wy * 0.3 + k);
      return rampDither(MOON, 0.05 + 0.2 * lit + band, x >> 1, Y >> 1);
    }
  }
  // The back wall of the tube: faint strata and cracks, a few glowing fissures.
  const mid = 1 - clamp01(Math.abs(wy) / wall);
  col = mix(col, MOON[2], 0.45 * fbm2p(x, Y, W, 9, 3, 638) * (1 - mid * 0.6));
  const crack = ridged2p(x, Y, W, 5, 4, 636);
  if (crack > 0.972) {
    const glowing = fbm2p(x, Y, W, 4, 3, 639) > 0.64;
    col = glowing ? rampDither(GLOW, 0.1 + (crack - 0.972) * 6, x >> 1, Y >> 1) : MOON[0];
  }
  // A few drifting motes of alien spores.
  if (hash(x >> 1, Y >> 1, 0, 635) > 0.998) return GLOW[2];
  return col;
}

/** Factory depths: vats of embryos, sinew-wrapped pistons, artery pipes. */
function factoryFar(x: number, Y: number, wy: number): RGB {
  // Back wall: dim plating.
  const u = Math.floor(x / 48), v = Math.floor(Y / 40);
  let col = rampDither(STEEL, 0.06 + 0.08 * hash(u, v, 0, 641) + ((x % 48) < 2 || (Y % 40) < 2 ? -0.05 : 0), x >> 1, Y >> 1);
  // Ceiling and floor: the tunnel's rock.
  const wall = 165 + 35 * fbm2p(x, wy > 0 ? 40 : 90, W, 5, 3, 642);
  if (Math.abs(wy) > wall) return rampDither(MOON, 0.08 + 0.2 * fbm2p(x, Y, W, 14, 3, 643), x >> 1, Y >> 1);
  // Coolant pipes behind everything, a green pulse running along them.
  for (const py of [130, -130]) {
    const r = Math.abs(wy - py);
    if (r < 8) {
      const pulse = 0.5 + 0.5 * Math.sin((x / W) * TAU * 6);
      let c = rampDither(STEEL, 0.18 + 0.3 * (1 - r / 8) + (r < 2 ? 0.15 : 0), x >> 1, Y >> 1);
      if (r < 2 && pulse > 0.75) c = GLOW[2];
      col = c;
    }
  }
  // Banded pistons between the vats.
  const px = ((x % 200) + 200) % 200;
  if (px < 10 || px > 190) {
    const dx = px < 10 ? px : px - 200;
    const band = Math.floor((Y + dx * 0.8) / 9) % 3 === 0;
    col = rampDither(STEEL, (band ? 0.12 : 0.25) + 0.15 * (1 - Math.abs(dx) / 10), x >> 1, Y >> 1);
  }
  // Incubation vats: lit glass cylinders on pedestals, hoses up into the rock.
  const vx = px - 100;
  const vat = vatPixel(x, Y, wy, vx);
  if (vat) return vat;
  // Green light spilling from the tanks onto the back wall.
  const spill = clamp01(1 - (Math.abs(vx) - VAT_R) / 30) * clamp01(1 - (Math.abs(wy) - 60) / 90);
  if (spill > 0) col = mix(col, FLUID[2], spill * 0.45);
  // Fog: keep it a background.
  return scale(col, 0.95);
}

// ---------------------------------------------------------------------------
// Factory vats
// ---------------------------------------------------------------------------

/** Murky incubation fluid: deep teal-green, brightest where the base lamp shines up. */
const FLUID: RGB[] = ['#020a08', '#04140f', '#082419', '#0f3a26', '#1a5a37', '#2d7f4b', '#52aa66', '#9ad99a', '#d8ffd2'].map(hex);
const VAT_R = 34;
const GLASS_TOP = 106, GLASS_BOT = -108, FLUID_TOP = 92;
const CAP_TOP = 138, BASE_BOT = -146;

/**
 * What grows in each vat, in vat-local coords (ex across, ey up from the
 * vat's centre). 0 = fluid, 1 = body, 2 = eye, 3 = egg shell, 4 = feeding tube.
 */
function specimen(kind: number, ex: number, ey: number): number {
  // Feeding tube from the cap down to where it plugs in.
  const plug = [44, 80, 8, -14][kind];
  if (ey > plug && ey < FLUID_TOP + 14 && Math.abs(ex - 2 * Math.sin(ey * 0.06 + kind)) < 1.6) return 4;
  if (kind === 0) {
    // Embryo: curled body, big head, one open eye, tail curling under.
    const head = Math.hypot(ex - 2, ey - 28) < 15;
    if (head && Math.hypot(ex + 4, ey - 30) < 2.6) return 2;
    if ((ex / 13) ** 2 + ((ey + 10) / 30) ** 2 < 1 || head) return 1;
    if (Math.abs(Math.hypot(ex + 6, ey + 38) - 12) < 3 && ex < 0) return 1;
    return 0;
  }
  if (kind === 1) {
    // Squid-thing: domed mantle, tentacles trailing down and swaying.
    const mantle = (ex / 15) ** 2 + ((ey - 55) / 26) ** 2 < 1;
    if (mantle && (Math.hypot(ex - 6, ey - 50) < 2.2 || Math.hypot(ex + 6, ey - 50) < 2.2)) return 2;
    if (mantle) return 1;
    for (let k = -2; k <= 2; k++) {
      const tx = k * 6 + 5 * Math.sin(ey * 0.09 + k * 1.7) * (1 - (ey + 100) / 160);
      if (ey < 40 && ey > -96 + Math.abs(k) * 14 && Math.abs(ex - tx) < 2.2 - (40 - ey) / 110) return 1;
    }
    return 0;
  }
  if (kind === 2) {
    // Hunched brute curled on the vat floor: heavy body, spined back, two eyes.
    const head = Math.hypot(ex - 8, ey + 4) < 12;
    if (head && (Math.hypot(ex - 13, ey + 1) < 2 || Math.hypot(ex - 5, ey + 1) < 2)) return 2;
    const body = (ex / 21) ** 2 + ((ey + 55) / 42) ** 2 < 1;
    const ridge = ((ey + 400) % 13) / 13;
    const spike = ex < -15 && ex > -24 - 7 * (1 - Math.abs(ridge - 0.5) * 2) && ey > -85 && ey < -20;
    const arm = Math.abs(ex - 14 - (ey + 40) * 0.25) < 3 && ey > -90 && ey < -40;
    return body || head || spike || arm ? 1 : 0;
  }
  // A clutch of eggs, a curled foetus showing through each shell.
  for (const [cx, cy, r0] of [[-8, -86, 14], [9, -70, 12], [-3, -42, 11], [6, -18, 9]] as [number, number, number][]) {
    const r = Math.hypot(ex - cx, (ey - cy) * 0.82);
    if (r < r0) return Math.hypot(ex - cx - 1, ey - cy + 1) < r0 * 0.45 ? 1 : 3;
  }
  return 0;
}

/** A vat pixel (vx: across the vat, 0 = its axis), or null if (x, wy) misses the vat. */
function vatPixel(x: number, Y: number, wy: number, vx: number): RGB | null {
  const dx = x >> 1, dy = Y >> 1;
  const ax = Math.abs(vx);

  // Two braided hoses from the cap up into the ceiling rock.
  if (wy > CAP_TOP - 4) {
    for (const side of [-1, 1]) {
      const hx = side * (10 + 9 * Math.sin((wy - CAP_TOP) / 22 + side)) + side * (wy - CAP_TOP) * 0.18;
      const r = Math.abs(vx - hx);
      if (r < 3.2) {
        const braid = Math.floor((wy + vx * 0.7) / 4) % 2 === 0 ? -0.05 : 0;
        return rampDither(STEEL, 0.1 + 0.3 * (1 - r / 3.2) + braid, dx, dy);
      }
    }
  }

  // Domed cap: a heavy collar, then a dome lit from below.
  if (wy >= GLASS_TOP && wy < CAP_TOP) {
    const k = (wy - GLASS_TOP) / (CAP_TOP - GLASS_TOP);
    const hw = (VAT_R + 4) * (k < 0.3 ? 1 : Math.sqrt(1 - ((k - 0.3) / 0.75) ** 2));
    if (ax >= hw) return null;
    const n = vx / hw, round = Math.sqrt(1 - n * n);
    let lv = 0.1 + 0.32 * round - 0.08 * n - 0.12 * k;
    if (k < 0.3 && (wy - GLASS_TOP) < 3) lv += 0.15;                       // collar lip
    if (k > 0.12 && k < 0.2 && (dx % 5) === 0) return STEEL[6];            // rivets
    if (k < 0.08) return rampDither(FLUID, 0.55 + 0.3 * round, dx, dy);    // light leaking past the seal
    return rampDither(STEEL, lv, dx, dy);
  }

  // Pedestal: flares out to the floor, with a lamp shining up into the tank.
  if (wy < GLASS_BOT && wy >= BASE_BOT) {
    const k = (GLASS_BOT - wy) / (GLASS_BOT - BASE_BOT);
    const hw = VAT_R + 4 + 10 * k * k;
    if (ax >= hw) return null;
    const n = vx / hw, round = Math.sqrt(1 - n * n);
    let lv = 0.08 + 0.3 * round - 0.08 * n;
    if (k < 0.14) return rampDither(FLUID, 0.5 + 0.35 * round, dx, dy);   // lamp ring
    if (Math.abs(wy - (GLASS_BOT - 18)) < 2 && ax < hw - 6) lv -= 0.08;    // panel seam
    if (ax < 4 && Math.abs(wy - (GLASS_BOT - 26)) < 3) return hex('#e0a92a'); // status light
    return rampDither(STEEL, lv, dx, dy);
  }
  // Support legs down into the floor.
  if (wy < BASE_BOT && Math.abs(ax - 26) < 3) return rampDither(STEEL, 0.1 + 0.12 * (1 - Math.abs(ax - 26) / 3), dx, dy);

  if (wy < GLASS_BOT || wy >= GLASS_TOP || ax >= VAT_R) return null;

  // The glass cylinder.
  const kind = Math.floor(wrapX(x) / 200);
  const n = vx / VAT_R, round = Math.sqrt(1 - n * n);
  if (ax > VAT_R - 2) return rampDither(STEEL, 0.22 + 0.1 * round, dx, dy); // frame rails
  // The last tank has been partly drained.
  const level = kind === 3 ? 30 : FLUID_TOP;
  const surf = level + 3 * round; // the meniscus seen slightly from below
  let c: RGB;
  if (wy > surf + 1.5) {
    // Air above the fluid: dark glass with a faint reflection.
    c = rampDither(STEEL, 0.03 + 0.07 * round, dx, dy);
  } else if (wy > surf - 1.5) {
    c = FLUID[7];
  } else {
    // Fluid: deep at the edges, lit from the base lamp below and from behind the specimen.
    const lamp = clamp01(1 - (wy - GLASS_BOT) / 150);
    const murk = fbm2p(x, Y, W, 10, 2, 655) - 0.5;
    let lv = 0.1 + 0.34 * round + 0.28 * lamp * round + 0.08 * murk;
    if (ax > VAT_R - 7) lv -= 0.12; // refraction darkens the curve
    c = rampDither(FLUID, lv, dx, dy);
    const sp = specimen(kind, vx, wy);
    if (sp === 1) {
      // Silhouette, rim-lit from the lamp below.
      const rim = specimen(kind, vx, wy - 4) !== 1;
      c = rim ? FLUID[4] : rampDither(FLUID, 0.08 + 0.06 * lamp, dx, dy);
    } else if (sp === 2) c = hex('#f4ffb0');
    else if (sp === 3) c = rampDither(FLUID, lv + 0.22, dx, dy);
    else if (sp === 4) c = rampDither(STEEL, 0.14, dx, dy);
    // Rising bubbles.
    else if (ax < VAT_R - 8 && hash(x >> 2, (Y + Math.floor(x / 3)) >> 2, kind, 651) > 0.988) c = FLUID[7];
  }
  // Metal bands round the glass.
  if (Math.abs(wy - 40) < 2 || Math.abs(wy + 50) < 2) c = rampDither(STEEL, 0.15 + 0.3 * round - 0.08 * n, dx, dy);
  // Glass highlights: a broad soft streak left of centre, a thin sharp one on the right.
  if (n > -0.66 && n < -0.44) c = mix(c, hex('#e8fff0'), 0.22 * (1 - Math.abs(n + 0.55) / 0.11));
  if (n > 0.6 && n < 0.68) c = mix(c, hex('#e8fff0'), 0.4);
  return c;
}

void bayer;
