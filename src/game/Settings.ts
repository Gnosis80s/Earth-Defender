/**
 * Player options, saved to localStorage. Anything that reads these at runtime
 * (audio buses, screen shake, flash effects) reads Settings.current, and
 * listeners are told when they change.
 */
export interface SettingsData {
  /** 0..1 */
  master: number;
  music: number;
  sfx: number;
  screenShake: boolean;
  /** Softens strobing hit flashes, blinking UI and full-white bursts. */
  reducedFlash: boolean;
  /** Fire is always held (no need to keep a button down). */
  autoFire: boolean;
  /** Assist: the whole simulation runs at this fraction of normal speed. */
  gameSpeed: number;
}

/** Game-speed assist steps offered in the options. */
export const GAME_SPEEDS = [1, 0.85, 0.7];

const STORAGE_KEY = 'earth_defender_settings_v1';

const DEFAULTS: SettingsData = {
  master: 0.8,
  music: 0.6,
  sfx: 0.8,
  screenShake: true,
  reducedFlash: false,
  autoFire: false,
  gameSpeed: 1,
};

function load(): SettingsData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return { ...DEFAULTS, ...JSON.parse(raw) };
  } catch { /* storage blocked or corrupt */ }
  return { ...DEFAULTS };
}

type Listener = (s: SettingsData) => void;

class SettingsStore {
  current: SettingsData = load();
  private listeners = new Set<Listener>();

  update(patch: Partial<SettingsData>) {
    this.current = { ...this.current, ...patch };
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(this.current)); } catch { /* ignore */ }
    for (const l of this.listeners) l(this.current);
  }

  subscribe(l: Listener): () => void {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }

  reset() {
    this.update({ ...DEFAULTS });
  }
}

export const Settings = new SettingsStore();

/**
 * On/off phase for a strobe at `hz`. With reduced flash on, strobes slow to
 * at most 2.5 Hz (under the ~3 flashes/s photosensitivity guideline).
 */
export function strobe(time: number, hz: number): boolean {
  const rate = Settings.current.reducedFlash ? Math.min(hz, 2.5) : hz;
  return Math.floor(time * rate) % 2 === 0;
}

/** Hit-flash amount: strobing strong/faint normally, a steady soft glow with reduced flash. */
export function hitFlash(time: number, strong: number, faint: number): number {
  if (Settings.current.reducedFlash) return (strong + faint) * 0.4;
  return Math.floor(time * 30) % 2 === 0 ? strong : faint;
}
