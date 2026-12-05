/**
 * Stage 6: the Mother Brain is dead and the Moon base is self-destructing.
 *
 * The ship races back out through the tunnel it came in by (Stage 5's art,
 * mirrored and lit by alarms) with a wall of fire chasing from the left,
 * fire jets bursting from the floor and ceiling, and burning girders and
 * rock raining down. At the end of the tunnel it climbs out through the
 * entry shaft, bursts up through the lunar surface as the base goes up, and
 * flies home to Earth. Then the game is won.
 *
 * Just short of the shaft the run halts: the Shaft Warden, the base's last
 * security unit, holds the exit while the fire keeps surging behind. It has
 * to be destroyed before the ship can climb out.
 *
 * Level owns the backdrop (tiles, surface swap, camera hold); this class owns
 * the hazards, the finale cutscene and the screen flash. Game calls update()
 * every step and hits() from its collision pass.
 */
import * as THREE from 'three';
import { Enemy } from './entities/Enemy';
import { BlastDoor } from './entities/BlastDoor';
import { SoundManager } from './SoundManager';
import { Music } from './Music';
import { Settings } from './Settings';
import { Difficulty } from './Difficulty';
import type { Level } from './Level';
import type { ParticleManager } from './ParticleManager';

/** Run length: 13 tiles of 800. The tile centred on the end is the (mirrored) entry tile with the shaft. */
export const ESCAPE_LENGTH = 10400;
/** The entry shaft in the ceiling (Stage 5's entry door was 180 left of its tile centre; mirrored, it is right). */
export const ESCAPE_EXIT_X = ESCAPE_LENGTH + 180;
export const ESCAPE_SCROLL_SPEED = 210;

/** Where the tunnel walls are (the ship is held to |y| <= 154). */
const CEIL_Y = 192;
const FLOOR_Y = -192;

/** The flame front's resting place, in screen x (screen spans -400..400; the ship can reach -365). */
const FLAME_REST = -322;
/** How far a surge pushes the front. */
const FLAME_SURGE = -175;

/** What the Game exposes to the stage (kept narrow to avoid a circular import). */
export interface EscapeHost {
  camera: THREE.OrthographicCamera;
  level: Level;
  particles: ParticleManager;
  player: {
    active: boolean;
    mesh: THREE.Mesh;
    shieldMesh?: THREE.Mesh | null;
    isScripted: boolean;
    invulnTimer: number;
    hasShield: boolean;
  };
  lives: number;
  addScreenShake(magnitude: number, duration: number): void;
  clearEnemyBullets(): void;
  /** Remove every enemy, bullet and pickup (the scene is about to change). */
  clearForCutscene(): void;
  /** The ship made it out: tally the stage (shows the clear card). */
  onEscapeCleared(): void;
  /** The ship reached Earth: end the game as a win. */
  onEscapeHome(): void;
  onEscapeTimer: (secondsLeft: number | null) => void;
  /** Warden fight HUD: the name card, then its health bar (null hides it). */
  onSubBossIntro(name: string): void;
  onSubBossHp(data: { active: boolean; hp: number; maxHp: number; name: string; isExploding: boolean } | null): void;
}

export const WARDEN_NAME = 'SHAFT WARDEN';
/** Where the run halts for the Warden: the shaft is on screen at the right. */
export const WARDEN_STOP = ESCAPE_LENGTH - 150;

// ---------------------------------------------------------------------------
// Fire shader: a turbulent flame body with a ragged front. In 'wall' mode the
// front faces +x; in 'jet' mode it faces +y (rotate the mesh for other ways).
// ---------------------------------------------------------------------------

const FIRE_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const FIRE_FRAG = /* glsl */ `
uniform float uTime;
uniform float uFront;  // front position along the main axis, in px from the base
uniform float uLen;    // plane length along the main axis, px
uniform float uWidth;  // plane size across, px
uniform float uHeat;   // overall strength 0..1
uniform float uJet;    // 0 = wall, 1 = jet
varying vec2 vUv;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; }
  return v;
}

void main() {
  float along = (uJet < 0.5 ? vUv.x : vUv.y) * uLen;   // px from the base
  float across = (uJet < 0.5 ? vUv.y : vUv.x) * uWidth; // px across
  // Flow towards the front; jets stream faster.
  vec2 q = vec2(along / 90.0 - uTime * (uJet < 0.5 ? 1.3 : 3.2), across / 70.0);
  float n = fbm(q + vec2(fbm(q * 1.7 + uTime * 0.6), 0.0));
  float behind = uFront - along;               // px behind the front (> 0 inside the fire)
  float d = behind / (uJet < 0.5 ? 70.0 : 45.0) + (n - 0.5) * 1.5;
  if (uJet > 0.5) {
    // A jet is a column: fade its sides, hottest down the middle.
    float c = abs(vUv.x - 0.5) * 2.0;
    d *= 1.0 - c * c;
    d -= c * 0.35;
  }
  d = clamp(d, 0.0, 1.6);
  vec3 col = mix(vec3(0.5, 0.03, 0.0), vec3(1.0, 0.42, 0.04), smoothstep(0.05, 0.5, d));
  col = mix(col, vec3(1.0, 0.86, 0.42), smoothstep(0.55, 1.05, d));
  col = mix(col, vec3(1.0, 1.0, 0.92), smoothstep(1.1, 1.5, d) * 0.7);
  float a = smoothstep(0.0, 0.22, d) * uHeat;
  gl_FragColor = vec4(col, a);
}`;

function fireMaterial(len: number, width: number, jet: boolean): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: FIRE_VERT,
    fragmentShader: FIRE_FRAG,
    uniforms: {
      uTime: { value: Math.random() * 10 },
      uFront: { value: 0 },
      uLen: { value: len },
      uWidth: { value: width },
      uHeat: { value: 1 },
      uJet: { value: jet ? 1 : 0 },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

/** A steel girder, glowing hot at the torn ends. Drawn once. */
let girderTexture: THREE.Texture | null = null;
function getGirderTexture(): THREE.Texture {
  if (girderTexture) return girderTexture;
  const c = document.createElement('canvas');
  c.width = 128; c.height = 24;
  const g = c.getContext('2d')!;
  // I-beam: flanges top and bottom, web between.
  g.fillStyle = '#2a2f3a'; g.fillRect(0, 6, 128, 12);
  g.fillStyle = '#5d6778'; g.fillRect(0, 2, 128, 5); g.fillRect(0, 17, 128, 5);
  g.fillStyle = '#8c96a8'; g.fillRect(0, 2, 128, 1); g.fillRect(0, 17, 128, 1);
  g.fillStyle = '#141820'; g.fillRect(0, 6, 128, 1); g.fillRect(0, 21, 128, 1);
  // Rivets and lightening holes.
  for (let x = 8; x < 128; x += 16) {
    g.fillStyle = '#9aa4b6'; g.fillRect(x, 3, 2, 2); g.fillRect(x, 18, 2, 2);
    g.fillStyle = '#0c0e14'; g.fillRect(x + 4, 10, 6, 4);
  }
  // Red-hot torn ends.
  for (const [x0, dir] of [[0, 1], [127, -1]] as const) {
    for (let k = 0; k < 22; k++) {
      const t = k / 22;
      g.fillStyle = `rgba(255, ${Math.round(220 - t * 160)}, ${Math.round(80 - t * 80)}, ${(1 - t) * 0.9})`;
      g.fillRect(x0 + dir * k - (dir < 0 ? 1 : 0), 2, 1, 20);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  girderTexture = tex;
  return tex;
}

interface Jet {
  x: number;
  fromCeiling: boolean;
  len: number;
  /** Counts up: < WARN sputtering, then erupting, then dying. */
  t: number;
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
}

interface Girder {
  x: number;
  y: number;
  vy: number;
  rot: number;
  spin: number;
  /** Seconds of warning (dust and sparks at the ceiling) before it drops. */
  warn: number;
  mesh: THREE.Mesh;
  /** Shots it can take before it breaks apart. */
  hp: number;
  /** Seconds left on the hit tint. */
  hitFlash: number;
}

/** Girder toughness: a couple of seconds of fire at the base weapon. */
const GIRDER_HP = 8;
/** Falling ceiling rocks are weakened chunks: quick to shoot apart. */
const ROCK_HP = { small: 7, chunk: 3 };

/** Seconds into the surface scene when the ship reaches Earth. */
const FLIGHT_END = 8.0;
const JET_WARN = 1.0;
const JET_BURN = 1.3;
const JET_DIE = 0.35;
const GIRDER_HALF = 50; // half-length of the hit capsule
const GIRDER_R = 8;

type Phase = 'off' | 'run' | 'climb' | 'surface' | 'done';

export class EscapeStage {
  private scene: THREE.Scene;
  private phase: Phase = 'off';
  private t = 0;
  private phaseT = 0;

  // Flame wall
  private flameMesh: THREE.Mesh;
  private flameMat: THREE.ShaderMaterial;
  private static readonly FLAME_W = 900;
  /** Front position in screen x. */
  private flameEdge = FLAME_REST;
  private surgeTimer = 6;
  private surgeState: 'idle' | 'warn' | 'push' | 'hold' | 'back' = 'idle';
  private surgeT = 0;

  private jets: Jet[] = [];
  private girders: Girder[] = [];
  private jetTimer = 3;
  private girderTimer = 4;
  private rockTimer = 2;
  private quakeTimer = 1;
  private lastSecondsShown = -1;

  // Finale
  private exitDoor: BlastDoor | null = null;
  private surfaceDoor: BlastDoor | null = null;
  private surfaceJet: Jet | null = null;
  private flashMesh: THREE.Mesh;
  private flashMat: THREE.MeshBasicMaterial;
  private flash = 0;
  private flightFrom = new THREE.Vector2();
  private clearedSent = false;

  // The Warden fight
  warden: Enemy | null = null;
  wardenState: 'none' | 'fight' | 'done' = 'none';
  private wardenGirderTimer = 2.5;
  private wardenHpShown = -1;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    const W = EscapeStage.FLAME_W;
    this.flameMat = fireMaterial(W, 640, false);
    this.flameMesh = new THREE.Mesh(new THREE.PlaneGeometry(W, 640), this.flameMat);
    this.flameMesh.renderOrder = 13;
    this.flameMesh.position.z = 2;
    this.flameMesh.visible = false;
    scene.add(this.flameMesh);

    this.flashMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, depthTest: false });
    this.flashMesh = new THREE.Mesh(new THREE.PlaneGeometry(900, 700), this.flashMat);
    this.flashMesh.renderOrder = 100;
    this.flashMesh.position.z = 5;
    this.flashMesh.visible = false;
    scene.add(this.flashMesh);
  }

  get active(): boolean {
    return this.phase !== 'off';
  }

  /** True once the cutscene has taken the ship: no more hazards or hits. */
  get inFinale(): boolean {
    return this.phase === 'climb' || this.phase === 'surface' || this.phase === 'done';
  }

  /** Called on every stage change. */
  reset(on: boolean) {
    this.clearHazards();
    this.phase = on ? 'run' : 'off';
    this.t = 0;
    this.phaseT = 0;
    this.flameEdge = FLAME_REST - 120; // starts just off screen and rolls in
    this.surgeState = 'idle';
    this.surgeTimer = 7;
    this.jetTimer = 3.5;
    this.girderTimer = 5;
    this.rockTimer = 3;
    this.quakeTimer = 1.5;
    this.lastSecondsShown = -1;
    this.flash = 0;
    this.clearedSent = false;
    this.warden = null; // the Level owns (and clears) its enemies
    this.wardenState = 'none';
    this.wardenHpShown = -1;
    this.flameMesh.visible = on;
    this.flashMesh.visible = false;
    this.flashMat.opacity = 0;
  }

  private clearHazards() {
    for (const j of this.jets) this.disposeJet(j);
    this.jets = [];
    if (this.surfaceJet) { this.disposeJet(this.surfaceJet); this.surfaceJet = null; }
    for (const g of this.girders) this.disposeGirder(g);
    this.girders = [];
    if (this.exitDoor) { this.exitDoor.destroy(this.scene); this.exitDoor = null; }
    if (this.surfaceDoor) { this.surfaceDoor.destroy(this.scene); this.surfaceDoor = null; }
  }

  /** The ship respawned after a death: give it room (the fire falls back). */
  onPlayerRespawn() {
    this.surgeState = 'back';
    this.surgeT = 0;
    this.surgeTimer = 6;
  }

  /** The flame front, in screen x (for the smoke-test pilot). */
  get flameFront(): number {
    return this.flameEdge;
  }

  /**
   * Like hits(), but also counts what is about to hurt: jets still
   * sputtering in their vents and the drop line under a loose girder.
   * Used by the smoke-test pilot to pick a safe line.
   */
  threatened(x: number, y: number, camX: number): boolean {
    if (this.phase !== 'run') return false;
    if (x < camX + this.flameEdge + 40) return true;
    for (const j of this.jets) {
      if (j.t > JET_WARN + JET_BURN) continue;
      if (Math.abs(x - j.x) > 34) continue;
      const dy = j.fromCeiling ? CEIL_Y - y : y - FLOOR_Y;
      if (dy < j.len + 10) return true;
    }
    for (const g of this.girders) {
      if (Math.abs(x - g.x) > GIRDER_HALF + 24) continue;
      if (y < g.y + 30) return true;
    }
    const p = new THREE.Vector3(x, y, 0);
    return this.hits(p, camX);
  }

  /** Does anything here burn or crush a ship at `p` (radius ~10)? */
  hits(p: THREE.Vector3, camX: number): boolean {
    if (this.phase !== 'run') return false;
    if (p.x < camX + this.flameEdge - 10) return true;
    for (const j of this.jets) {
      if (j.t < JET_WARN || j.t > JET_WARN + JET_BURN) continue;
      if (Math.abs(p.x - j.x) > 17) continue;
      const reach = j.len * Math.min(1, (j.t - JET_WARN) / 0.18) - 18;
      const dy = j.fromCeiling ? CEIL_Y - p.y : p.y - FLOOR_Y;
      if (dy < reach) return true;
    }
    for (const g of this.girders) {
      if (g.warn > 0) continue;
      // Distance from p to the girder's centre line.
      const c = Math.cos(g.rot), s = Math.sin(g.rot);
      const dx = p.x - g.x, dy = p.y - g.y;
      const u = Math.max(-GIRDER_HALF, Math.min(GIRDER_HALF, dx * c + dy * s));
      const ex = dx - u * c, ey = dy - u * s;
      if (ex * ex + ey * ey < (GIRDER_R + 9) * (GIRDER_R + 9)) return true;
    }
    return false;
  }

  update(dt: number, host: EscapeHost) {
    if (this.phase === 'off') return;
    this.t += dt;
    this.phaseT += dt;
    const camX = host.camera.position.x;
    this.camLeft = camX - 400;

    if (this.phase === 'run') this.updateRun(dt, host, camX);
    else if (this.phase === 'climb') this.updateClimb(dt, host, camX);
    else if (this.phase === 'surface') this.updateSurface(dt, host, camX);

    this.updateJets(dt, host.particles);
    this.updateGirders(dt, host);
    this.exitDoor?.update(dt);
    this.surfaceDoor?.update(dt);

    // Flame wall: placed so its front sits at flameEdge.
    if (this.flameMesh.visible) {
      const W = EscapeStage.FLAME_W;
      const front = W - 140; // px from the plane's left edge
      this.flameMesh.position.set(camX + this.flameEdge - front + W / 2, 0, 2);
      this.flameMat.uniforms.uTime.value = this.t;
      this.flameMat.uniforms.uFront.value = front;
      const roar = this.surgeState === 'warn' ? 0.15 * Math.sin(this.t * 40) : 0;
      this.flameMat.uniforms.uHeat.value = 0.95 + roar;
      // Embers and smoke off the front.
      if (Math.random() < 0.7) {
        const y = (Math.random() - 0.5) * 380;
        host.particles.spawnFire(camX + this.flameEdge - 10 + Math.random() * 20, y);
      }
      if (Math.random() < 0.25) host.particles.spawnSmoke(camX + this.flameEdge + 10, (Math.random() - 0.5) * 300);
      this.burnEnemies(host, camX + this.flameEdge - 20);
    }

    // White-out flash, centred on the camera.
    if (this.flash > 0) {
      this.flash = Math.max(0, this.flash - dt * 1.4);
      const peak = Settings.current.reducedFlash ? 0.55 : 1;
      this.flashMat.opacity = Math.min(1, this.flash) * peak;
      this.flashMesh.position.set(camX, 0, 5);
      this.flashMesh.visible = true;
    } else {
      this.flashMesh.visible = false;
    }
  }

  /** Anything the fire catches goes up with it (no score: the fire got it, not you). */
  private burnEnemies(host: EscapeHost, x: number) {
    for (const e of host.level.enemies) {
      if (!e.active || e.isExploding || e.mesh.position.x > x) continue;
      e.active = false;
      e.mesh.visible = false;
      host.particles.spawnKillBlast(e.mesh.position.x, e.mesh.position.y, 0xff6a20, e.radius * 2, 14);
    }
  }

  // -------------------------------------------------------------------------
  // The run
  // -------------------------------------------------------------------------

  private updateRun(dt: number, host: EscapeHost, camX: number) {
    const level = host.level;
    const d = level.distance;
    const prog = Math.min(1, d / ESCAPE_LENGTH);

    this.updateFlame(dt, host, prog);
    this.updateAlarmLight(level, prog);

    // Countdown to detonation, in step with the run so zero is the exit.
    // (Hidden while the Warden holds the shaft; its health bar shows instead.)
    const secs = Math.max(0, Math.ceil((ESCAPE_LENGTH - d) / ESCAPE_SCROLL_SPEED));
    if (this.wardenState !== 'fight' && secs !== this.lastSecondsShown) {
      if (this.lastSecondsShown > 0 && secs < this.lastSecondsShown && secs <= 10 && secs > 0) SoundManager.playCountdownBeep(secs);
      this.lastSecondsShown = secs;
      host.onEscapeTimer(secs);
    }

    // The base shudders: tremors, and bursts of fire in the walls.
    this.quakeTimer -= dt;
    if (this.quakeTimer <= 0) {
      this.quakeTimer = 1.6 + Math.random() * 2.2 - prog * 0.8;
      host.addScreenShake(3 + prog * 4, 0.35);
      const top = Math.random() < 0.5;
      const x = camX - 300 + Math.random() * 650;
      host.particles.spawnKillBlast(x, top ? CEIL_Y + 8 : FLOOR_Y - 8, 0xff7a2a, 50, 16);
      if (Math.random() < 0.5) SoundManager.playRumble(0.9, 0.5 + prog * 0.3);
    }

    // Hazards. The factory half (first ~45%) is all bursting pipes; the rock
    // throat beyond it caves in. The last stretch has everything.
    const inThroat = d > 4800;
    const finalRush = d > ESCAPE_LENGTH - 1600;
    const spawnOn = d > 700 && d < ESCAPE_LENGTH - 350;

    if (spawnOn) {
      this.jetTimer -= dt;
      if (this.jetTimer <= 0) {
        this.jetTimer = (inThroat ? 3.4 : 1.9) * (finalRush ? 0.7 : 1) + Math.random() * 1.2;
        const fromCeiling = Math.random() < 0.5;
        // Reach about 60% of the corridor, so there's always a way past.
        const len = 200 + Math.random() * 40;
        this.spawnJet(camX + 160 + Math.random() * 220, fromCeiling, len);
      }

      this.girderTimer -= dt;
      if (this.girderTimer <= 0) {
        this.girderTimer = (inThroat ? 2.4 : 4.2) * (finalRush ? 0.65 : 1) + Math.random() * 1.4;
        this.spawnGirder(camX + 60 + Math.random() * 300);
      }

      if (inThroat) {
        this.rockTimer -= dt;
        if (this.rockTimer <= 0) {
          this.rockTimer = (finalRush ? 0.42 : 0.62) + Math.random() * 0.4;
          this.dropRock(level, camX + Math.random() * 420, host.particles);
        }
      }
    }

    // The exit shaft's door comes into view near the end.
    if (!this.exitDoor && d > ESCAPE_LENGTH - 1400) {
      this.exitDoor = new BlastDoor(this.scene, ESCAPE_EXIT_X, 'horizontal', 210);
    }

    this.updateWarden(dt, host, camX, d);

    // Made it to the shaft: the cutscene takes over.
    if (d >= ESCAPE_LENGTH && host.player.active && host.lives > 0) {
      this.startClimb(host);
    }
  }

  /** The Shaft Warden: halt the run, fight, then let the ship through. */
  private updateWarden(dt: number, host: EscapeHost, camX: number, d: number) {
    if (this.wardenState === 'none' && d >= WARDEN_STOP) {
      this.wardenState = 'fight';
      host.level.holdCamera = true;
      host.onEscapeTimer(null);
      this.lastSecondsShown = -1;
      const w = new Enemy(this.scene, 'subboss_warden', camX + 560, 0, 'subboss_warden');
      w.fireCooldown = 2.2; // a beat to read it before the first volley
      w.maxHp = w.hp = Math.round(w.maxHp * Difficulty.current.bossHp * (host.level.hardcoreMode ? 1.15 : 1));
      host.level.enemies.push(w);
      this.warden = w;
      this.wardenGirderTimer = 3.5;
      this.wardenHpShown = -1;
      host.onSubBossIntro(WARDEN_NAME);
      Music.play('warden');
      SoundManager.playAlarm(2);
    }
    if (this.wardenState !== 'fight' || !this.warden) return;
    const w = this.warden;

    const hp = Math.max(0, Math.ceil(w.hp));
    if (hp !== this.wardenHpShown || w.isExploding) {
      this.wardenHpShown = hp;
      host.onSubBossHp({ active: true, hp, maxHp: w.maxHp, name: WARDEN_NAME, isExploding: w.isExploding });
    }

    // The roof keeps coming down, aimed at the ship: girders drop where it is.
    if (!w.isExploding && host.player.active) {
      this.wardenGirderTimer -= dt;
      if (this.wardenGirderTimer <= 0) {
        const enraged = w.hp / w.maxHp < 0.5;
        this.wardenGirderTimer = (enraged ? 2.6 : 3.6) + Math.random() * 1.2;
        const px = host.player.mesh.position.x + (Math.random() - 0.5) * 60;
        this.spawnGirder(Math.max(camX - 280, Math.min(camX + 120, px)));
      }
    }
    if (w.isExploding) host.clearEnemyBullets();

    if (!w.active) {
      // Down: the way out is open. The run rolls on into the shaft.
      this.wardenState = 'done';
      this.warden = null;
      host.onSubBossHp(null);
      host.level.holdCamera = false;
      this.surgeState = 'back';
      this.surgeT = 0;
      this.surgeTimer = 30;
      Music.play('stage6');
      if (this.exitDoor && !this.exitDoor.isOpening && !this.exitDoor.isOpen) {
        this.exitDoor.open(1.6);
        host.particles.spawnKillBlast(ESCAPE_EXIT_X, 205, 0xffb040, 120, 50);
        host.addScreenShake(8, 0.4);
      }
    }
  }

  private updateFlame(dt: number, host: EscapeHost, prog: number) {
    // Rolls in at the start, then holds its line, with surges every so often.
    let rest = FLAME_REST;
    if (this.t < 2.5) rest = FLAME_REST - 120 * (1 - this.t / 2.5);

    this.surgeT += dt;
    switch (this.surgeState) {
      case 'idle':
        this.surgeTimer -= dt;
        this.flameEdge += (rest - this.flameEdge) * Math.min(1, dt * 2);
        if (this.surgeTimer <= 0 && host.player.active) {
          this.surgeState = 'warn';
          this.surgeT = 0;
          SoundManager.playRumble(1.3, 0.9);
        }
        break;
      case 'warn':
        // Flares and flickers before it lunges.
        this.flameEdge = rest + 18 * Math.abs(Math.sin(this.surgeT * 22));
        if (this.surgeT >= 0.9) { this.surgeState = 'push'; this.surgeT = 0; host.addScreenShake(6, 0.4); }
        break;
      case 'push': {
        const k = Math.min(1, this.surgeT / 0.8);
        const target = FLAME_SURGE + prog * 25;
        this.flameEdge = rest + (target - rest) * (1 - (1 - k) * (1 - k));
        if (k >= 1) { this.surgeState = 'hold'; this.surgeT = 0; }
        break;
      }
      case 'hold':
        this.flameEdge = FLAME_SURGE + prog * 25 + 6 * Math.sin(this.surgeT * 9);
        if (this.surgeT >= 1.1) { this.surgeState = 'back'; this.surgeT = 0; }
        break;
      case 'back':
        this.flameEdge += (rest - this.flameEdge) * Math.min(1, dt * 1.8);
        if (Math.abs(this.flameEdge - rest) < 3) {
          this.surgeState = 'idle';
          this.surgeTimer = 7.5 - prog * 3 + Math.random() * 2.5;
        }
        break;
    }
  }

  /** Alarm lighting on the tunnel: the cavern tiles pulse red, harder as the end nears. */
  private updateAlarmLight(level: Level, prog: number) {
    const pulse = 0.5 + 0.5 * Math.sin(this.t * Math.PI * 2 * 1.1);
    const flicker = Math.random() < 0.04 ? 0.7 : 1;
    const r = 1 * flicker;
    const g = (0.6 - 0.12 * prog - 0.18 * pulse) * flicker;
    const b = (0.5 - 0.12 * prog - 0.2 * pulse) * flicker;
    level.matCavern1.color.setRGB(r, g, b);
    level.matCavern2.color.setRGB(r, g, b);
    const f = 0.75 + 0.15 * pulse;
    level.matCavernFar1.color.setRGB(f, f * 0.5, f * 0.42);
    level.matCavernFar2.color.setRGB(f, f * 0.5, f * 0.42);
  }

  private spawnJet(x: number, fromCeiling: boolean, len: number): Jet {
    const width = 64;
    const mat = fireMaterial(len, width, true);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, len), mat);
    mesh.renderOrder = 9;
    mesh.position.set(x, fromCeiling ? CEIL_Y - len / 2 : FLOOR_Y + len / 2, 1);
    if (fromCeiling) mesh.rotation.z = Math.PI;
    this.scene.add(mesh);
    const jet: Jet = { x, fromCeiling, len, t: 0, mesh, mat };
    this.jets.push(jet);
    return jet;
  }

  private updateJets(dt: number, particles: ParticleManager) {
    for (let i = this.jets.length - 1; i >= 0; i--) {
      const j = this.jets[i];
      const prevT = j.t;
      j.t += dt;
      j.mat.uniforms.uTime.value = this.t + i;
      let front: number;
      if (j.t < JET_WARN) {
        // Sputtering at the vent: a small licking flame and sparks.
        front = 14 + 12 * Math.abs(Math.sin(j.t * 17));
        if (Math.random() < 0.5) {
          particles.spawnSparks(j.x, j.fromCeiling ? CEIL_Y : FLOOR_Y, j.fromCeiling ? -Math.PI / 2 : Math.PI / 2, 0xffaa33, 2);
        }
      } else if (j.t < JET_WARN + JET_BURN) {
        front = j.len * Math.min(1, (j.t - JET_WARN) / 0.18) - 10;
        if (prevT < JET_WARN) SoundManager.playExplosion('small', 0.55);
      } else {
        const k = Math.min(1, (j.t - JET_WARN - JET_BURN) / JET_DIE);
        front = (j.len - 10) * (1 - k);
      }
      j.mat.uniforms.uFront.value = front;
      if (j.t > JET_WARN + JET_BURN + JET_DIE || j.mesh.position.x < this.cameraLeft() - 100) {
        this.disposeJet(j);
        this.jets.splice(i, 1);
      }
    }
  }

  private disposeJet(j: Jet) {
    this.scene.remove(j.mesh);
    j.mesh.geometry.dispose();
    j.mat.dispose();
  }

  /** The camera's left edge, for culling. */
  private camLeft = 0;
  private cameraLeft() {
    return this.camLeft;
  }

  private spawnGirder(x: number) {
    const mat = new THREE.MeshBasicMaterial({ map: getGirderTexture(), transparent: true, depthWrite: false });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(110, 20), mat);
    mesh.renderOrder = 10;
    const rot = (Math.random() - 0.5) * 0.9;
    mesh.rotation.z = rot;
    mesh.position.set(x, CEIL_Y + 14, 1);
    mesh.visible = false;
    this.scene.add(mesh);
    this.girders.push({ x, y: CEIL_Y + 14, vy: 0, rot, spin: (Math.random() - 0.5) * 1.6, warn: 0.8, mesh, hp: GIRDER_HP, hitFlash: 0 });
    SoundManager.playRumble(0.7, 0.4);
  }

  private updateGirders(dt: number, host: EscapeHost) {
    const particles = host.particles;
    for (let i = this.girders.length - 1; i >= 0; i--) {
      const g = this.girders[i];
      if (g.warn > 0) {
        g.warn -= dt;
        // Dust and sparks spill from where it's tearing loose.
        if (Math.random() < 0.6) particles.spawnSparks(g.x + (Math.random() - 0.5) * 80, CEIL_Y, -Math.PI / 2, 0xffc266, 2);
        if (Math.random() < 0.3) particles.spawnSmoke(g.x + (Math.random() - 0.5) * 60, CEIL_Y - 4);
        if (g.warn <= 0) g.mesh.visible = true;
        continue;
      }
      if (g.hitFlash > 0) {
        g.hitFlash -= dt;
        (g.mesh.material as THREE.MeshBasicMaterial).color.setHex(g.hitFlash > 0 ? 0xffb080 : 0xffffff);
      }
      g.vy -= 620 * dt;
      g.y += g.vy * dt;
      g.rot += g.spin * dt;
      g.mesh.position.set(g.x, g.y, 1);
      g.mesh.rotation.z = g.rot;
      if (Math.random() < 0.5) particles.spawnFire(g.x + Math.cos(g.rot) * 50, g.y + Math.sin(g.rot) * 50);
      if (g.y < FLOOR_Y + 8) {
        particles.spawnKillBlast(g.x, FLOOR_Y + 6, 0xffa040, 60, 26);
        particles.spawnSparks(g.x, FLOOR_Y + 6, Math.PI / 2, 0xffe080, 14);
        host.addScreenShake(5, 0.2);
        SoundManager.playExplosion('medium', 0.7);
        this.disposeGirder(g);
        this.girders.splice(i, 1);
      }
    }
  }

  /**
   * A player shot at `p` (radius `r`) against the falling girders. Returns
   * 'destroyed' if it broke one apart, 'hit' if it only damaged one, or null.
   */
  shootDebris(p: THREE.Vector3, r: number, damage: number, particles: ParticleManager): 'hit' | 'destroyed' | null {
    if (this.phase !== 'run') return null;
    for (let i = 0; i < this.girders.length; i++) {
      const g = this.girders[i];
      if (g.warn > 0) continue;
      const c = Math.cos(g.rot), s = Math.sin(g.rot);
      const dx = p.x - g.x, dy = p.y - g.y;
      const u = Math.max(-GIRDER_HALF - 4, Math.min(GIRDER_HALF + 4, dx * c + dy * s));
      const ex = dx - u * c, ey = dy - u * s;
      const reach = GIRDER_R + r + 3;
      if (ex * ex + ey * ey > reach * reach) continue;
      g.hp -= damage;
      g.hitFlash = 0.06;
      particles.spawnSparks(p.x, p.y, Math.PI, 0xffd080, 3);
      if (g.hp > 0) return 'hit';
      // Breaks in two: a burst at each torn end and one in the middle.
      for (const k of [-1, 0, 1]) {
        particles.spawnKillBlast(g.x + c * k * 40, g.y + s * k * 40, 0xffa040, 46, 18);
      }
      particles.spawnSparks(g.x, g.y, Math.PI / 2, 0xffe080, 12);
      this.disposeGirder(g);
      this.girders.splice(i, 1);
      return 'destroyed';
    }
    return null;
  }

  private disposeGirder(g: Girder) {
    this.scene.remove(g.mesh);
    g.mesh.geometry.dispose();
    (g.mesh.material as THREE.Material).dispose();
  }

  /** A chunk of the ceiling: an ordinary rock, so it can be shot. */
  private dropRock(level: Level, x: number, particles: ParticleManager) {
    const small = Math.random() < 0.35;
    const rock = new Enemy(this.scene, small ? 'asteroid_small' : 'asteroid_chunk', x, CEIL_Y - 6, 'straight');
    rock.hp = rock.maxHp = small ? ROCK_HP.small : ROCK_HP.chunk;
    rock.gravity = 330;
    rock.launch((Math.random() - 0.5) * 50, -30 - Math.random() * 40);
    level.enemies.push(rock);
    particles.spawnSmoke(x, CEIL_Y - 4);
  }

  // -------------------------------------------------------------------------
  // Finale: up the shaft, out through the surface, home
  // -------------------------------------------------------------------------

  private startClimb(host: EscapeHost) {
    this.phase = 'climb';
    this.phaseT = 0;
    host.level.holdCamera = true;
    host.onEscapeTimer(0);
    host.clearEnemyBullets();
    const p = host.player;
    p.isScripted = true;
    p.invulnTimer = 0;
    p.mesh.visible = true;
    this.flightFrom.set(p.mesh.position.x, p.mesh.position.y);
    // Everything still falling just falls; nothing new spawns.
  }

  private updateClimb(dt: number, host: EscapeHost, camX: number) {
    const t = this.phaseT;
    const p = host.player;
    const m = p.mesh;

    // The fire takes the whole tunnel behind us.
    this.flameEdge += (170 + t * 120) * dt;

    // Blow the shaft door.
    if (this.exitDoor && !this.exitDoor.isOpening && !this.exitDoor.isOpen && t >= 0.25) {
      this.exitDoor.open(2.2);
      host.particles.spawnKillBlast(ESCAPE_EXIT_X, 205, 0xffb040, 120, 50);
      host.addScreenShake(10, 0.5);
      SoundManager.playExplosion('large', 0.8);
    }

    if (t < 1.1) {
      // Line up under the shaft, nose coming up.
      const k = t / 1.1;
      const e = k * k * (3 - 2 * k);
      m.position.x = this.flightFrom.x + (ESCAPE_EXIT_X - this.flightFrom.x) * e;
      m.position.y = this.flightFrom.y + (-20 - this.flightFrom.y) * e;
      m.rotation.z = (Math.PI / 2) * e;
    } else {
      // Full burn straight up.
      m.rotation.z = Math.PI / 2;
      m.position.x = ESCAPE_EXIT_X;
      m.position.y += (320 + (t - 1.1) * 1100) * dt;
    }
    const back = m.rotation.z + Math.PI;
    host.particles.spawnExhaust(m.position.x + Math.cos(back) * 16, m.position.y + Math.sin(back) * 16);
    host.particles.spawnExhaust(m.position.x + Math.cos(back) * 20, m.position.y + Math.sin(back) * 20);
    if (Math.random() < 0.3) host.addScreenShake(3, 0.1);

    // Off the top: white-out, and come up through the surface.
    if (m.position.y > 330 && this.flash <= 0) {
      this.flash = 1.35;
      SoundManager.playExplosion('large', 0.6);
    }
    if (this.flash > 0 && this.flash < 1.0 && this.phase === 'climb') {
      this.enterSurface(host, camX);
    }
  }

  private enterSurface(host: EscapeHost, camX: number) {
    this.phase = 'surface';
    this.phaseT = 0;
    this.flameMesh.visible = false;
    for (const j of this.jets) this.disposeJet(j);
    this.jets = [];
    for (const g of this.girders) this.disposeGirder(g);
    this.girders = [];
    if (this.exitDoor) { this.exitDoor.destroy(this.scene); this.exitDoor = null; }
    host.clearForCutscene();
    host.level.setEscapeSurface(true);
    host.onEscapeTimer(null);
    Music.play('ending');

    // A hatch in the lunar plain, blown open from below.
    const doorX = camX - 140;
    this.surfaceDoor = new BlastDoor(this.scene, doorX, 'horizontal', -210);
    this.surfaceDoor.open(2.2);
    this.surfaceJet = this.spawnJet(doorX, false, 330);
    this.jets.pop(); // managed separately: it burns as long as the cutscene wants
    this.surfaceJet.mesh.scale.x = 1.8;
    this.surfaceJet.mesh.position.y = -210 + 330 / 2;
    this.surfaceJet.t = JET_WARN; // already erupting
    const m = host.player.mesh;
    m.position.set(doorX, -290, 0);
    m.rotation.z = Math.PI / 2;
    this.flightFrom.set(doorX, -290);
  }

  private updateSurface(dt: number, host: EscapeHost, camX: number) {
    const t = this.phaseT;
    const p = host.player;
    const m = p.mesh;
    const particles = host.particles;
    const level = host.level;

    // The hatch keeps spewing fire and rock for a few seconds.
    const sj = this.surfaceJet;
    if (sj) {
      sj.mat.uniforms.uTime.value = this.t;
      const k = t < 0.15 ? t / 0.15 : t < 2.6 ? 1 : Math.max(0, 1 - (t - 2.6) / 0.8);
      sj.mat.uniforms.uFront.value = 320 * k;
      if (k <= 0) { this.disposeJet(sj); this.surfaceJet = null; }
      if (t < 2.4 && Math.random() < 0.18) {
        const rock = new Enemy(this.scene, Math.random() < 0.5 ? 'asteroid_small' : 'asteroid_chunk', sj.x + (Math.random() - 0.5) * 40, -200, 'straight');
        rock.gravity = 300;
        rock.launch((Math.random() - 0.5) * 300, 280 + Math.random() * 220);
        level.enemies.push(rock);
      }
    }

    // Up and out of the hatch, then tip over towards Earth.
    const earthX = camX + 300, earthY = 55;
    if (t < 1.2) {
      const k = t / 1.2;
      const e = 1 - (1 - k) * (1 - k);
      m.position.x = this.flightFrom.x;
      m.position.y = -290 + (20 - -290) * e;
      m.rotation.z = Math.PI / 2;
    } else if (t < 2.2) {
      const k = (t - 1.2) / 1.0;
      const e = k * k * (3 - 2 * k);
      const aim = Math.atan2(earthY - m.position.y, earthX - m.position.x);
      m.rotation.z = Math.PI / 2 + (aim - Math.PI / 2) * e;
      m.position.x += Math.cos(m.rotation.z) * 110 * dt;
      m.position.y += Math.sin(m.rotation.z) * 110 * dt;
      if (t - dt < 1.2) this.flightFrom.set(m.position.x, m.position.y);
    } else if (t < FLIGHT_END) {
      // Home: shrink into the distance until the ship is a speck against Earth.
      if (t - dt < 2.2) this.flightFrom.set(m.position.x, m.position.y);
      const k = (t - 2.2) / (FLIGHT_END - 2.2);
      const e = k * k * (3 - 2 * k);
      const tx = earthX - 4, ty = earthY + 6;
      const x = this.flightFrom.x + (tx - this.flightFrom.x) * e;
      const y = this.flightFrom.y + (ty - this.flightFrom.y) * e;
      m.rotation.z = Math.atan2(ty - m.position.y, tx - m.position.x || 0.001);
      m.position.set(x, y, 0);
      m.scale.setScalar(Math.max(0.06, 1 - 0.94 * Math.pow(k, 0.8)));
    } else if (m.visible) {
      // Touchdown: a glint against the Earth.
      m.visible = false;
      particles.spawnKillBlast(earthX - 4, earthY + 6, 0x9ee8ff, 26, 10);
      particles.spawnSparks(earthX - 4, earthY + 6, 0, 0xffffff, 12);
      SoundManager.playPowerup();
    }

    if (m.visible && t < FLIGHT_END) {
      const s = m.scale.x;
      const back = m.rotation.z + Math.PI;
      if (Math.random() < 0.4 + 0.6 * s) particles.spawnExhaust(m.position.x + Math.cos(back) * 16 * s, m.position.y + Math.sin(back) * 16 * s);
    }
    if (p.shieldMesh) {
      p.shieldMesh.position.copy(m.position);
      p.shieldMesh.scale.setScalar(m.scale.x);
    }

    // The base goes up behind us: a chain of blasts along the plain, then the big one.
    if (t > 1.6 && t < 4.6 && Math.random() < 0.22) {
      const x = camX - 420 + Math.random() * 520;
      particles.spawnKillBlast(x, -205 + Math.random() * 30, Math.random() < 0.5 ? 0xff7a20 : 0xffd060, 90 + Math.random() * 60, 40);
      host.addScreenShake(6, 0.3);
      if (Math.random() < 0.5) SoundManager.playExplosion('large', 0.6 + Math.random() * 0.3);
    }
    if (t - dt < 3.0 && t >= 3.0) {
      this.flash = Settings.current.reducedFlash ? 0.5 : 0.8;
      particles.spawnKillBlast(camX - 160, -200, 0xffffff, 340, 120);
      particles.spawnKillBlast(camX - 160, -180, 0xff8a30, 260, 100);
      host.addScreenShake(16, 1.0);
      SoundManager.playExplosion('large', 0.45);
      SoundManager.playRumble(2.5, 1.0);
    }

    // The clear card waits until the ship is home, so it never hides the flight.
    if (!this.clearedSent && t >= FLIGHT_END + 0.5) {
      this.clearedSent = true;
      host.onEscapeCleared();
    }
    if (t >= FLIGHT_END + 4.2 && this.phase === 'surface') {
      this.phase = 'done';
      host.onEscapeHome();
    }
  }
}
