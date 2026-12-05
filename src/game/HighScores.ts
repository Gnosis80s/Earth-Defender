/** Local top-10 table with arcade initials, kept in localStorage. */
import type { DifficultyId } from './Difficulty';

export interface ScoreEntry {
  name: string;
  score: number;
  /** Furthest stage reached (6 = cleared the game). */
  stage: number;
  difficulty: DifficultyId;
  hardcore: boolean;
  bestChain: number;
  date: string;
}

const STORAGE_KEY = 'earth_defender_highscores_v1';
export const TABLE_SIZE = 10;

function load(): ScoreEntry[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return (JSON.parse(raw) as ScoreEntry[]).slice(0, TABLE_SIZE);
  } catch { /* ignore */ }
  return [];
}

export const HighScores = {
  entries: load(),

  /** True if this score would make the table. */
  qualifies(score: number): boolean {
    if (score <= 0) return false;
    return this.entries.length < TABLE_SIZE || score > this.entries[this.entries.length - 1].score;
  },

  /** Insert an entry; returns its 0-based rank, or -1 if it didn't place. */
  add(entry: Omit<ScoreEntry, 'date'>): number {
    const e: ScoreEntry = { ...entry, name: sanitize(entry.name), date: new Date().toISOString() };
    const list = [...this.entries, e].sort((a, b) => b.score - a.score).slice(0, TABLE_SIZE);
    this.entries = list;
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(list)); } catch { /* ignore */ }
    return list.indexOf(e);
  },
};

/** Three characters, A-Z / 0-9 / space only. */
export function sanitize(name: string): string {
  return (name.toUpperCase().replace(/[^A-Z0-9 ]/g, '') + '   ').slice(0, 3);
}
