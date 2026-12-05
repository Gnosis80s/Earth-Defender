/**
 * Play-test telemetry: where and how the player dies, how long each stage and
 * boss fight takes, and what kit they had. Kept in localStorage (last runs
 * only) so balance can be tuned from real play rather than guesses. All times
 * are simulation seconds, so pausing doesn't skew them.
 */
import type { DifficultyId } from './Difficulty';

export type DeathCause = 'bullet' | 'collision' | 'boss' | 'hazard';

export interface DeathRecord {
  stage: number;
  distance: number;
  /** 0..1 through the stage (1 = boss reached). */
  progress: number;
  duringBoss: boolean;
  cause: DeathCause;
  weaponLevel: number;
  missileCount: number;
  missileLevel: number;
  drones: number;
  /** Seconds into the stage. */
  stageTime: number;
}

export interface StageRecord {
  stage: number;
  /** Started from a mid-stage checkpoint. */
  fromCheckpoint: boolean;
  time: number;
  deaths: number;
  /** Seconds from boss spawn to boss defeat (undefined if never beaten). */
  bossTime?: number;
  /** Seconds spent in the boss fight so far (for runs that died there). */
  bossElapsed?: number;
  cleared: boolean;
  /** Weapon level on reaching the boss. */
  weaponAtBoss?: number;
}

export interface RunRecord {
  date: string;
  difficulty: DifficultyId;
  hardcore: boolean;
  startStage: number;
  continued: boolean;
  result: 'victory' | 'gameover' | 'quit' | 'running';
  score: number;
  duration: number;
  stages: StageRecord[];
  deaths: DeathRecord[];
}

const STORAGE_KEY = 'earth_defender_telemetry_v1';
const MAX_RUNS = 30;

class TelemetryImpl {
  run: RunRecord | null = null;
  private runStart = 0;
  private stageStart = 0;
  private bossStart: number | null = null;
  history: RunRecord[] = [];

  constructor() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) this.history = JSON.parse(raw);
    } catch { this.history = []; }
  }

  get stage(): StageRecord | null {
    return this.run ? this.run.stages[this.run.stages.length - 1] ?? null : null;
  }

  startRun(now: number, meta: Pick<RunRecord, 'difficulty' | 'hardcore' | 'startStage' | 'continued'>) {
    if (this.run && this.run.result === 'running') this.endRun(now, 'quit', this.run.score);
    this.run = {
      date: new Date().toISOString(), ...meta,
      result: 'running', score: 0, duration: 0, stages: [], deaths: [],
    };
    this.runStart = now;
  }

  startStage(now: number, stage: number, fromCheckpoint: boolean) {
    if (!this.run) return;
    this.stageStart = now;
    this.bossStart = null;
    this.run.stages.push({ stage, fromCheckpoint, time: 0, deaths: 0, cleared: false });
  }

  bossSpawned(now: number, weaponLevel: number) {
    const s = this.stage;
    if (!s || this.bossStart !== null) return;
    this.bossStart = now;
    s.weaponAtBoss = weaponLevel;
  }

  bossDefeated(now: number) {
    const s = this.stage;
    if (!s || this.bossStart === null) return;
    s.bossTime = round1(now - this.bossStart);
    s.bossElapsed = s.bossTime;
  }

  stageCleared(now: number) {
    const s = this.stage;
    if (!s) return;
    s.cleared = true;
    s.time = round1(now - this.stageStart);
  }

  death(now: number, d: Omit<DeathRecord, 'stageTime' | 'duringBoss'>) {
    if (!this.run) return;
    const s = this.stage;
    if (s) s.deaths++;
    this.run.deaths.push({
      ...d,
      distance: Math.round(d.distance),
      progress: Math.round(d.progress * 100) / 100,
      duringBoss: this.bossStart !== null,
      stageTime: round1(now - this.stageStart),
    });
  }

  /** Seconds since the current boss spawned, or null when no fight is on. */
  bossClock(now: number): number | null {
    return this.bossStart === null ? null : now - this.bossStart;
  }

  stageClock(now: number): number {
    return now - this.stageStart;
  }

  endRun(now: number, result: RunRecord['result'], score: number) {
    const run = this.run;
    if (!run || run.result !== 'running') return;
    const s = this.stage;
    if (s && !s.cleared) {
      s.time = round1(now - this.stageStart);
      if (this.bossStart !== null && s.bossTime === undefined) s.bossElapsed = round1(now - this.bossStart);
    }
    run.result = result;
    run.score = score;
    run.duration = round1(now - this.runStart);
    this.history.push(run);
    if (this.history.length > MAX_RUNS) this.history.splice(0, this.history.length - MAX_RUNS);
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(this.history)); } catch { /* storage full or blocked */ }
  }

  /** Everything recorded, as pretty JSON for pasting into a bug report or chat. */
  exportJSON(): string {
    return JSON.stringify(this.history, null, 2);
  }

  clear() {
    this.history = [];
    try { localStorage.removeItem(STORAGE_KEY); } catch { /* ignore */ }
  }
}

function round1(n: number) {
  return Math.round(n * 10) / 10;
}

export const Telemetry = new TelemetryImpl();
