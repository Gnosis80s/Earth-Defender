/**
 * Authored enemy formations and per-stage wave scripts.
 *
 * A *formation* is a reusable shape (V-wing, snake, pincer...) that expands
 * into individual enemy spawns. A *stage script* is the hand-ordered list of
 * formations that stage plays, each with a `gap` (seconds of game time before
 * the next one may launch). The WaveDirector in Level walks the script, loops
 * it if the stage runs long, and holds back when too many ships are alive.
 *
 * Coordinates: world units, screen is 800x600 centred on the camera.
 * `dx` is added to the spawn line just past the right edge; `dy`/`y` are
 * absolute screen-space heights (+ is up).
 */

export interface SpawnSpec {
  type: string;
  pattern: string;
  /** Extra distance to the right of the spawn line. */
  dx: number;
  /** Vertical position (absolute, screen space). */
  y: number;
  /** Seconds after the formation launches before this ship appears. */
  delay: number;
  /** Pattern-specific: destination height for 'pincer'. */
  targetY?: number;
  /** Pattern-specific: +1 peel upward, -1 peel downward for 'peel'. */
  dir?: number;
  /** Override for where along the screen it spawns (default: right edge). */
  screenX?: number;
}

export interface WaveEntry {
  formation: FormationName;
  /** Centre height for the formation (ignored by edge-entry formations). */
  y: number;
  /** Seconds before the next entry may launch. */
  gap: number;
  /** Ship type override (defaults to the formation's natural type for the stage). */
  type?: string;
}

type FormationFn = (y: number, type: string) => SpawnSpec[];

/** Classic V: leader in front, wings trailing behind above and below. */
function vee(y: number, type: string, n = 5): SpawnSpec[] {
  const mid = (n - 1) / 2;
  return Array.from({ length: n }, (_, i) => ({
    type, pattern: 'straight', dx: Math.abs(i - mid) * 38, y: y + (i - mid) * 36, delay: 0,
  }));
}

/** Single-file sine snake: every ship follows the exact same path. */
function snake(y: number, type: string, n = 6): SpawnSpec[] {
  return Array.from({ length: n }, (_, i) => ({ type, pattern: 'wave', dx: 0, y, delay: i * 0.22 }));
}

/** Vertical wall: forces the player to break through or go around. */
function wall(y: number, type: string, n = 4): SpawnSpec[] {
  const mid = (n - 1) / 2;
  return Array.from({ length: n }, (_, i) => ({ type, pattern: 'straight', dx: 0, y: y + (i - mid) * 72, delay: 0 }));
}

/** Two columns dropping in from top and bottom, converging toward the middle. */
function pincer(_y: number, type: string, n = 3): SpawnSpec[] {
  const out: SpawnSpec[] = [];
  for (let i = 0; i < n; i++) {
    const delay = i * 0.35;
    const screenX = 260 + i * 40;
    out.push({ type, pattern: 'pincer', dx: 0, screenX, y: 330, targetY: 40 + i * 50, delay });
    out.push({ type, pattern: 'pincer', dx: 0, screenX, y: -330, targetY: -(40 + i * 50), delay });
  }
  return out;
}

/** Echelon line that flies in, then peels off alternately up and down. */
function peel(y: number, type: string, n = 4): SpawnSpec[] {
  return Array.from({ length: n }, (_, i) => ({
    type, pattern: 'peel', dx: i * 44, y, delay: 0, dir: i % 2 === 0 ? 1 : -1,
  }));
}

/** A heavy gunship that parks on screen, with two fighters screening it. */
function heavyEscort(y: number, _type: string): SpawnSpec[] {
  return [
    { type: 'heavy', pattern: 'heavy', dx: 40, y, delay: 0 },
    { type: 'scout', pattern: 'straight', dx: 0, y: y + 64, delay: 0 },
    { type: 'scout', pattern: 'straight', dx: 0, y: y - 64, delay: 0 },
  ];
}

/** Snipers above and below: crossfire you have to deal with first. */
function sniperPair(y: number, _type: string): SpawnSpec[] {
  return [
    { type: 'sniper', pattern: 'zigzag', dx: 0, y: y + 110, delay: 0 },
    { type: 'sniper', pattern: 'zigzag', dx: 0, y: y - 110, delay: 0.5 },
  ];
}

/** Interceptors streaming in at staggered heights, each homing on your row. */
function interceptorStream(y: number, _type: string): SpawnSpec[] {
  return [
    { type: 'interceptor', pattern: 'swoop', dx: 0, y, delay: 0 },
    { type: 'interceptor', pattern: 'swoop', dx: 0, y: y + 130, delay: 0.5 },
    { type: 'interceptor', pattern: 'swoop', dx: 0, y: y - 130, delay: 1.0 },
  ];
}

/** Stage 5: bio-drone spiral snake. */
function bioSnake(y: number, _type: string, n = 5): SpawnSpec[] {
  return Array.from({ length: n }, (_, i) => ({ type: 'bioDrone', pattern: 'bio_spiral', dx: 0, y, delay: i * 0.25 }));
}

/** Stage 5: a pair of hunters that lock onto your height. */
function bioHunters(y: number, _type: string): SpawnSpec[] {
  return [
    { type: 'bioStalker', pattern: 'bio_hunt', dx: 0, y: y + 70, delay: 0 },
    { type: 'bioStalker', pattern: 'bio_hunt', dx: 0, y: y - 70, delay: 0.4 },
  ];
}

/** Stage 5: behemoth with a drone screen. */
function bioBehemoth(y: number, _type: string): SpawnSpec[] {
  return [
    { type: 'bioBehemoth', pattern: 'bio_heavy', dx: 40, y, delay: 0 },
    { type: 'bioDrone', pattern: 'bio_spiral', dx: 0, y: y + 60, delay: 0.2 },
    { type: 'bioDrone', pattern: 'bio_spiral', dx: 0, y: y - 60, delay: 0.2 },
  ];
}

export const FORMATIONS = {
  vee, snake, wall, pincer, peel, heavyEscort, sniperPair, interceptorStream, bioSnake, bioHunters, bioBehemoth,
} satisfies Record<string, FormationFn>;

export type FormationName = keyof typeof FORMATIONS;

export function expandFormation(entry: WaveEntry): SpawnSpec[] {
  const fn: FormationFn = FORMATIONS[entry.formation];
  return fn(entry.y, entry.type ?? 'scout');
}

/**
 * Hand-ordered wave scripts. Each stage opens gently, introduces its new
 * enemy types one at a time, then builds to a crescendo of mixed, overlapping
 * formations before the boss. A `gap` of 0-1s launches the next formation
 * alongside the current one, so two shapes arrive together.
 *
 * Density climbs stage by stage (roughly 80 ships/min on stage 1 up to ~110 on
 * stage 5), and if a stage runs long the script loops with shorter gaps and a
 * higher ship cap (see Level.runWaveDirector), so hanging back never makes it
 * easier.
 */
export const STAGE_WAVES: Record<number, WaveEntry[]> = {
  // Earth City: scouts and heavies only. Teach the shapes, then mix them.
  1: [
    // Opening: one shape at a time.
    { formation: 'snake', y: 120, gap: 4.0 },
    { formation: 'snake', y: -120, gap: 4.0 },
    { formation: 'vee', y: 0, gap: 4.4 },
    { formation: 'wall', y: 0, gap: 4.0 },
    { formation: 'peel', y: 140, gap: 3.2 },
    { formation: 'peel', y: -140, gap: 4.0 },
    { formation: 'heavyEscort', y: -40, gap: 5.0 },
    { formation: 'pincer', y: 0, gap: 4.4 },
    // After the sub-boss: shapes start to overlap.
    { formation: 'vee', y: 110, gap: 1.0 },
    { formation: 'vee', y: -110, gap: 3.8 },
    { formation: 'snake', y: 0, gap: 2.8 },
    { formation: 'wall', y: 80, gap: 3.2 },
    { formation: 'heavyEscort', y: 90, gap: 3.8 },
    { formation: 'snake', y: 150, gap: 1.5 },
    { formation: 'snake', y: -150, gap: 3.8 },
    { formation: 'pincer', y: 0, gap: 3.8 },
    // Crescendo before the boss.
    { formation: 'peel', y: 0, gap: 2.0 },
    { formation: 'heavyEscort', y: -90, gap: 1.8 },
    { formation: 'vee', y: 100, gap: 4.0 },
    { formation: 'wall', y: -60, gap: 1.2 },
    { formation: 'snake', y: 160, gap: 4.2 },
  ],
  // Deep space: interceptors and snipers arrive. Waves run before and after the asteroid field.
  2: [
    // Before the field.
    { formation: 'interceptorStream', y: 60, gap: 3.5 },
    { formation: 'vee', y: -80, gap: 2.6 },
    { formation: 'snake', y: 150, gap: 2.2 },
    { formation: 'sniperPair', y: 0, gap: 3.5 },
    { formation: 'snake', y: -150, gap: 2.4 },
    { formation: 'heavyEscort', y: 0, gap: 3.5 },
    { formation: 'interceptorStream', y: -60, gap: 2.9 },
    { formation: 'pincer', y: 0, gap: 3.3 },
    // After the field: everything at once.
    { formation: 'vee', y: 100, gap: 0.9 },
    { formation: 'vee', y: -100, gap: 2.9 },
    { formation: 'sniperPair', y: 40, gap: 1.3 },
    { formation: 'interceptorStream', y: 0, gap: 3.1 },
    { formation: 'peel', y: 170, gap: 1.3 },
    { formation: 'peel', y: -170, gap: 3.1 },
    { formation: 'heavyEscort', y: 120, gap: 1.3 },
    { formation: 'heavyEscort', y: -120, gap: 3.5 },
    { formation: 'wall', y: 0, gap: 2.9, type: 'interceptor' },
    { formation: 'snake', y: 0, gap: 1.1 },
    { formation: 'sniperPair', y: 0, gap: 3.1 },
    { formation: 'pincer', y: 0, gap: 1.3 },
    { formation: 'interceptorStream', y: 80, gap: 3.5 },
  ],
  // Lunar approach: denser mixes, then ships threading the minefield.
  3: [
    { formation: 'vee', y: 100, gap: 2.0 },
    { formation: 'vee', y: -100, gap: 2.6 },
    { formation: 'sniperPair', y: 0, gap: 2.6 },
    { formation: 'interceptorStream', y: 0, gap: 2.6 },
    { formation: 'peel', y: 160, gap: 1.6 },
    { formation: 'peel', y: -160, gap: 2.6 },
    { formation: 'heavyEscort', y: 100, gap: 2.0 },
    { formation: 'heavyEscort', y: -100, gap: 3.2 },
    { formation: 'pincer', y: 0, gap: 2.6 },
    { formation: 'wall', y: 0, gap: 3.0, type: 'interceptor' },
    // Through the minefield (the director runs these at half density).
    { formation: 'snake', y: 140, gap: 1.0, type: 'interceptor' },
    { formation: 'snake', y: -140, gap: 2.6, type: 'interceptor' },
    { formation: 'sniperPair', y: 60, gap: 2.4 },
    { formation: 'vee', y: 0, gap: 2.6, type: 'interceptor' },
    // Crescendo.
    { formation: 'heavyEscort', y: 130, gap: 0.8 },
    { formation: 'heavyEscort', y: -130, gap: 2.6 },
    { formation: 'interceptorStream', y: 40, gap: 1.0 },
    { formation: 'pincer', y: 0, gap: 2.6 },
    { formation: 'wall', y: 60, gap: 1.0 },
    { formation: 'sniperPair', y: -40, gap: 3.0 },
  ],
  // Lunar surface: keep formations above the ground (about y -180). Ground turrets
  // carry the middle section while the air waves run at half density.
  4: [
    { formation: 'interceptorStream', y: 80, gap: 2.6 },
    { formation: 'sniperPair', y: 60, gap: 2.8 },
    { formation: 'vee', y: 140, gap: 1.2 },
    { formation: 'snake', y: -40, gap: 2.4 },
    { formation: 'heavyEscort', y: 60, gap: 3.2 },
    { formation: 'peel', y: 180, gap: 1.2 },
    { formation: 'peel', y: 0, gap: 2.6 },
    { formation: 'wall', y: 60, gap: 2.4, type: 'interceptor' },
    { formation: 'snake', y: 120, gap: 1.0 },
    { formation: 'interceptorStream', y: 20, gap: 2.6 },
    { formation: 'heavyEscort', y: 150, gap: 1.0 },
    { formation: 'sniperPair', y: 40, gap: 2.8 },
    { formation: 'vee', y: 20, gap: 1.0, type: 'interceptor' },
    { formation: 'pincer', y: 0, gap: 2.8 },
    { formation: 'heavyEscort', y: -20, gap: 1.2 },
    { formation: 'snake', y: 180, gap: 2.8 },
  ],
  // Moon core cavern: tight vertical space (about ±150), bio fleet.
  5: [
    { formation: 'bioSnake', y: 60, gap: 2.2 },
    { formation: 'bioSnake', y: -60, gap: 2.4 },
    { formation: 'bioHunters', y: 0, gap: 2.6 },
    { formation: 'bioBehemoth', y: 0, gap: 3.2 },
    { formation: 'bioSnake', y: 0, gap: 1.0 },
    { formation: 'bioHunters', y: 40, gap: 2.6 },
    { formation: 'bioBehemoth', y: -30, gap: 2.8 },
    { formation: 'bioSnake', y: 90, gap: 0.8 },
    { formation: 'bioSnake', y: -90, gap: 2.4 },
    { formation: 'bioHunters', y: -40, gap: 2.2 },
    // The factory: heavier and overlapping.
    { formation: 'bioBehemoth', y: 60, gap: 1.0 },
    { formation: 'bioHunters', y: -60, gap: 2.6 },
    { formation: 'bioSnake', y: 0, gap: 0.8 },
    { formation: 'bioHunters', y: 0, gap: 2.4 },
    { formation: 'bioBehemoth', y: -60, gap: 1.0 },
    { formation: 'bioSnake', y: 100, gap: 2.6 },
    { formation: 'bioHunters', y: 50, gap: 0.8 },
    { formation: 'bioSnake', y: -100, gap: 2.8 },
  ],
  // Escape: the base is burning and the hazards are the main threat. Stragglers
  // from the bio fleet flee down the tunnel with you; thin, spaced-out waves.
  6: [
    { formation: 'bioSnake', y: 70, gap: 4.5 },
    { formation: 'bioHunters', y: -40, gap: 5.0 },
    { formation: 'bioSnake', y: -80, gap: 4.5 },
    { formation: 'bioHunters', y: 40, gap: 5.5 },
    { formation: 'bioSnake', y: 0, gap: 4.0 },
    { formation: 'bioHunters', y: 0, gap: 5.0 },
  ],
};

/** Max regular ships alive before the director waits (asteroids/turrets/sub-bosses excluded). */
export const STAGE_SHIP_CAP: Record<number, number> = { 1: 11, 2: 12, 3: 13, 4: 11, 5: 13, 6: 6 };

/**
 * Hit points of regular ships scale with the stage, so a fully powered-up
 * ship still has to work in the late stages. Bio types already start tougher.
 */
export const STAGE_HP_SCALE: Record<number, number> = { 1: 1.1, 2: 1.45, 3: 1.75, 4: 2.05, 5: 1.65, 6: 1.3 };

/**
 * Boss (and boss turret) hit points per stage. Tuned by timing fights with a
 * perfect-aim bot: with the kit a player typically has by then, a fight
 * should take the bot ~45-80 s, about 80-140 s for a person who also dodges.
 * Each boss also holds at every phase change until that phase has run its
 * attacks at least once (Boss.minPhaseTimes), so no pattern gets skipped.
 */
export const BOSS_HP_SCALE: Record<number, number> = { 1: 1.7, 2: 1.0, 3: 1.25, 4: 0.7, 5: 0.77 };

/**
 * Global pacing: every scripted gap is multiplied by this. Lower = more
 * ships per minute in every stage. The single knob for overall wave pressure.
 */
export const WAVE_GAP_SCALE = 0.88;

/** How much each loop of a stage script tightens it (when a stage runs long). */
export const LOOP_GAP_FACTOR = 0.85;
export const LOOP_MIN_GAP_SCALE = 0.6;
export const LOOP_CAP_BONUS = 2;
