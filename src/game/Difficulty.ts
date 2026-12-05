/**
 * Difficulty settings. One shared, mutable profile that the simulation reads
 * (enemy HP, wave pacing, fire rate, bullet speed, boss HP, lives). Game.reset
 * picks the profile for the run; hardcore stacks on top of whichever is chosen.
 */
export type DifficultyId = 'easy' | 'normal' | 'hard';

export interface DifficultyProfile {
  id: DifficultyId;
  label: string;
  blurb: string;
  lives: number;
  /** Multiplies regular enemy hit points (on top of the per-stage scale). */
  enemyHp: number;
  /** Multiplies boss and boss-turret hit points. */
  bossHp: number;
  /** Multiplies the gap between wave launches (higher = calmer). */
  waveGap: number;
  /** Added to the per-stage cap on ships alive at once. */
  capBonus: number;
  /** Multiplies how fast enemy fire cooldowns tick down (higher = shoots more). */
  fireRate: number;
  /** Multiplies enemy bullet velocity. */
  bulletSpeed: number;
  /** Multiplies the random power-up drop chance. */
  dropRate: number;
}

export const DIFFICULTIES: Record<DifficultyId, DifficultyProfile> = {
  easy: {
    id: 'easy', label: 'EASY', blurb: '5 LIVES · SLOWER FIRE',
    lives: 5, enemyHp: 0.8, bossHp: 0.8, waveGap: 1.2, capBonus: -2,
    fireRate: 0.75, bulletSpeed: 0.85, dropRate: 1.3,
  },
  normal: {
    id: 'normal', label: 'NORMAL', blurb: '3 LIVES · AS DESIGNED',
    lives: 3, enemyHp: 1, bossHp: 1, waveGap: 1, capBonus: 0,
    fireRate: 1, bulletSpeed: 1, dropRate: 1,
  },
  hard: {
    id: 'hard', label: 'HARD', blurb: '3 LIVES · DENSER, FASTER',
    lives: 3, enemyHp: 1.2, bossHp: 1.2, waveGap: 0.85, capBonus: 2,
    fireRate: 1.25, bulletSpeed: 1.15, dropRate: 0.9,
  },
};

/** The profile for the run in progress. */
export const Difficulty = {
  current: DIFFICULTIES.normal as DifficultyProfile,
  set(id: DifficultyId) {
    this.current = DIFFICULTIES[id] ?? DIFFICULTIES.normal;
  },
};
