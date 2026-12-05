/**
 * Procedural chiptune music. A small step sequencer on the Web Audio clock
 * plays a track per stage plus a boss theme: bass, arpeggio, pad, a seeded
 * lead melody and noise drums. Everything is synthesised; there are no audio
 * files. Plays into SoundManager.musicGain, so the music volume slider and
 * pause (which suspends the AudioContext) apply automatically.
 */
import { SoundManager } from './SoundManager';

export type TrackId = 'stage1' | 'stage2' | 'stage3' | 'stage4' | 'stage5' | 'boss';

interface Track {
  bpm: number;
  /** MIDI note of the tonic. */
  root: number;
  /** Scale as semitone offsets from the tonic. */
  scale: number[];
  /** Chord root per bar, as a scale degree (0-based). Loops. */
  prog: number[];
  /** 16 steps. x = chord root, o = octave up, 5 = fifth, . = rest. */
  bass: string;
  /** 16 steps. 0-3 = chord tone index (3 = root an octave up), . = rest. */
  arp: string;
  kick: string;
  snare: string;
  hat: string;
  bassWave: OscillatorType;
  arpWave: OscillatorType;
  leadWave: OscillatorType;
  /** Chance of a passing note on an off-beat in the lead (0..1). */
  leadDensity: number;
  leadOctave: number;
  pad: boolean;
  seed: number;
}

const MINOR = [0, 2, 3, 5, 7, 8, 10];
const DORIAN = [0, 2, 3, 5, 7, 9, 10];
const PHRYGIAN = [0, 1, 3, 5, 7, 8, 10];
const HARMONIC = [0, 2, 3, 5, 7, 8, 11];
const MIXO = [0, 2, 4, 5, 7, 9, 10];

const TRACKS: Record<TrackId, Track> = {
  // Earth City: heroic launch, driving minor with a lift to the relative major.
  stage1: {
    bpm: 132, root: 45, scale: MINOR, prog: [0, 5, 2, 6, 0, 5, 3, 4],
    bass: 'x.xox.x.x.xox.5.', arp: '0120312001203120',
    kick: 'x...x...x...x...', snare: '....x.......x...', hat: '..x...x...x...xx',
    bassWave: 'sawtooth', arpWave: 'square', leadWave: 'square', leadDensity: 0.45, leadOctave: 2, pad: true, seed: 11,
  },
  // Asteroid Belt: busy and rolling, dorian.
  stage2: {
    bpm: 142, root: 50, scale: DORIAN, prog: [0, 3, 0, 6, 0, 3, 4, 4],
    bass: 'x.x.oxx.x.x.ox5.', arp: '0123210301232103',
    kick: 'x..x..x.x..x..x.', snare: '....x.......x..x', hat: 'xxxxxxxxxxxxxxxx',
    bassWave: 'square', arpWave: 'square', leadWave: 'sawtooth', leadDensity: 0.55, leadOctave: 2, pad: false, seed: 23,
  },
  // Lunar Orbit: floaty, spacious, half-time drums.
  stage3: {
    bpm: 116, root: 52, scale: MIXO, prog: [0, 6, 3, 0, 0, 6, 4, 3],
    bass: 'x.......5...o...', arp: '0.1.2.3.2.1.0.1.',
    kick: 'x.......x.......', snare: '........x.......', hat: '..x...x...x...x.',
    bassWave: 'triangle', arpWave: 'triangle', leadWave: 'square', leadDensity: 0.3, leadOctave: 2, pad: true, seed: 37,
  },
  // Moon Surface: tense, phrygian, syncopated.
  stage4: {
    bpm: 136, root: 42, scale: PHRYGIAN, prog: [0, 1, 0, 6, 0, 1, 5, 6],
    bass: 'xx.xx.x.xx.xx.o.', arp: '0.20.30.0.20.31.',
    kick: 'x..x..x...x..x..', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.xx',
    bassWave: 'sawtooth', arpWave: 'square', leadWave: 'square', leadDensity: 0.4, leadOctave: 2, pad: true, seed: 41,
  },
  // Moon Core: dark machine pulse, harmonic minor.
  stage5: {
    bpm: 126, root: 48, scale: HARMONIC, prog: [0, 0, 5, 4, 0, 0, 3, 4],
    bass: 'xxoxxxoxxxoxx5o5', arp: '0..1..2..3..2..1',
    kick: 'x...x...x...x.x.', snare: '....x.......x...', hat: '.xx..xx..xx..xx.',
    bassWave: 'sawtooth', arpWave: 'sawtooth', leadWave: 'square', leadDensity: 0.35, leadOctave: 1, pad: true, seed: 53,
  },
  // Boss: fast, relentless, harmonic minor with a tritone turn.
  boss: {
    bpm: 158, root: 45, scale: HARMONIC, prog: [0, 0, 1, 4, 0, 0, 5, 4],
    bass: 'xoxoxoxoxoxox5o5', arp: '0123012301230123',
    kick: 'x.x.x.x.x.x.x.x.', snare: '....x..x....x.xx', hat: 'xxxxxxxxxxxxxxxx',
    bassWave: 'sawtooth', arpWave: 'square', leadWave: 'sawtooth', leadDensity: 0.6, leadOctave: 2, pad: false, seed: 67,
  },
};

/** Mulberry32: tiny seeded PRNG so each track's melody is the same every time. */
function prng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const midiToHz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

/** A two-bar lead motif: per step, a scale offset from the chord root (or null = hold/rest). */
interface Motif { notes: (number | null)[]; lengths: number[] }

function makeMotif(rand: () => number, density: number): Motif {
  const notes: (number | null)[] = new Array(32).fill(null);
  const lengths: number[] = new Array(32).fill(0);
  const strong = [0, 8, 16, 24];
  const weak = [3, 6, 10, 12, 14, 19, 22, 27, 30];
  const chordTones = [0, 2, 4, 7];
  let prev = 4;
  for (let i = 0; i < 32; i++) {
    if (strong.includes(i)) {
      prev = chordTones[Math.floor(rand() * chordTones.length)];
      notes[i] = prev;
    } else if (weak.includes(i) && rand() < density) {
      // Step to a neighbour so the line stays singable.
      prev = Math.max(-2, Math.min(9, prev + (rand() < 0.5 ? -1 : 1) * (rand() < 0.7 ? 1 : 2)));
      notes[i] = prev;
    }
  }
  // Long notes before the phrase ends, a rest to breathe.
  notes[28] = null; notes[29] = null; notes[30] = null; notes[31] = null;
  for (let i = 0; i < 32; i++) {
    if (notes[i] === null) continue;
    let j = i + 1;
    while (j < 32 && notes[j] === null && j - i < 6) j++;
    lengths[i] = j - i;
  }
  return { notes, lengths };
}

class MusicPlayer {
  private track: Track | null = null;
  private trackId: TrackId | null = null;
  private bus: GainNode | null = null;
  private motifA: Motif | null = null;
  private motifB: Motif | null = null;
  private step = 0;
  private nextTime = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private noise: AudioBuffer | null = null;

  private static readonly LOOKAHEAD = 0.35;

  get current(): TrackId | null {
    return this.trackId;
  }

  /** Start (or cross-fade to) a track. No-op if it is already playing. */
  play(id: TrackId) {
    const ctx = SoundManager.context;
    const out = SoundManager.musicGain;
    if (!ctx || !out) return;
    if (this.trackId === id) return;
    this.fadeOutBus(0.6);

    const tr = TRACKS[id];
    const rand = prng(tr.seed);
    this.track = tr;
    this.trackId = id;
    this.motifA = makeMotif(rand, tr.leadDensity);
    this.motifB = makeMotif(rand, tr.leadDensity);
    this.bus = ctx.createGain();
    this.bus.gain.setValueAtTime(0, ctx.currentTime);
    this.bus.gain.linearRampToValueAtTime(1, ctx.currentTime + 0.5);
    this.bus.connect(out);
    this.step = 0;
    this.nextTime = ctx.currentTime + 0.08;
    if (!this.timer) this.timer = setInterval(() => this.tick(), 25);
  }

  /** Fade out and stop. */
  stop(fade = 0.8) {
    this.fadeOutBus(fade);
    this.track = null;
    this.trackId = null;
    if (this.timer) { clearInterval(this.timer); this.timer = null; }
  }

  /** A short rising fanfare (stage clear). Plays over silence. */
  fanfare() {
    const ctx = SoundManager.context;
    const out = SoundManager.musicGain;
    if (!ctx || !out) return;
    this.stop(0.3);
    const bus = ctx.createGain();
    bus.connect(out);
    const t0 = ctx.currentTime + 0.1;
    const notes = [57, 60, 64, 69, 64, 69, 72, 76];
    notes.forEach((m, i) => {
      const last = i === notes.length - 1;
      this.tone(bus, 'square', midiToHz(m), t0 + i * 0.11, last ? 0.9 : 0.12, 0.12);
      this.tone(bus, 'triangle', midiToHz(m - 12), t0 + i * 0.11, last ? 0.9 : 0.12, 0.16);
    });
    setTimeout(() => bus.disconnect(), 3000);
  }

  private fadeOutBus(fade: number) {
    const ctx = SoundManager.context;
    const bus = this.bus;
    if (!ctx || !bus) return;
    const t = ctx.currentTime;
    bus.gain.cancelScheduledValues(t);
    bus.gain.setValueAtTime(bus.gain.value, t);
    bus.gain.linearRampToValueAtTime(0, t + fade);
    setTimeout(() => bus.disconnect(), (fade + 0.6) * 1000);
    this.bus = null;
  }

  private tick() {
    const ctx = SoundManager.context;
    if (!ctx || !this.track || !this.bus) return;
    // After a long stall (tab hidden), don't try to catch up a backlog of notes.
    if (this.nextTime < ctx.currentTime - 0.2) this.nextTime = ctx.currentTime + 0.05;
    const stepDur = 60 / this.track.bpm / 4;
    while (this.nextTime < ctx.currentTime + MusicPlayer.LOOKAHEAD) {
      this.schedule(this.step, this.nextTime, stepDur);
      this.nextTime += stepDur;
      this.step++;
    }
  }

  private degreeToMidi(tr: Track, degree: number, octave = 0): number {
    const n = tr.scale.length;
    const oct = Math.floor(degree / n);
    const idx = ((degree % n) + n) % n;
    return tr.root + tr.scale[idx] + 12 * (oct + octave);
  }

  private schedule(step: number, t: number, dur: number) {
    const tr = this.track!;
    const bus = this.bus!;
    const s = step % 16;
    const bar = Math.floor(step / 16);
    const chord = tr.prog[bar % tr.prog.length];
    const chordTones = [chord, chord + 2, chord + 4, chord + 7];

    // Drums
    if (tr.kick[s] === 'x') this.kick(bus, t);
    if (tr.snare[s] === 'x') this.snare(bus, t);
    if (tr.hat[s] === 'x') this.hat(bus, t, s % 4 === 2 ? 0.07 : 0.045);

    // Bass
    const b = tr.bass[s];
    if (b !== '.') {
      const off = b === 'o' ? 7 : b === '5' ? 4 : 0;
      this.tone(bus, tr.bassWave, midiToHz(this.degreeToMidi(tr, chord + off, -1)), t, dur * 0.9, 0.16, 900);
    }

    // Arpeggio (enters after the first two bars)
    const a = tr.arp[s];
    if (bar >= 2 && a !== '.') {
      const tone = chordTones[Number(a)];
      this.tone(bus, tr.arpWave, midiToHz(this.degreeToMidi(tr, tone, 1)), t, dur * 0.7, 0.045, 3200);
    }

    // Pad: the chord, held for the bar
    if (tr.pad && s === 0) {
      for (const d of chordTones.slice(0, 3)) {
        this.tone(bus, 'triangle', midiToHz(this.degreeToMidi(tr, d, 0)), t, dur * 15.5, 0.035, 1800, 0.25);
      }
    }

    // Lead: in after 4 bars, rests for 4 of every 16 so the track breathes.
    const section = bar % 16;
    if (bar >= 4 && section < 12) {
      const motif = (Math.floor(bar / 2) % 4 === 3) ? this.motifB! : this.motifA!;
      const i = (bar % 2) * 16 + s;
      const n = motif.notes[i];
      if (n !== null) {
        const m = this.degreeToMidi(tr, chord + n, tr.leadOctave);
        this.tone(bus, tr.leadWave, midiToHz(m), t, dur * motif.lengths[i] * 0.92, 0.07, 4200, 0.01, true);
      }
    }
  }

  private tone(
    bus: AudioNode, wave: OscillatorType, freq: number, t: number, dur: number, level: number,
    cutoff = 6000, attack = 0.005, vibrato = false,
  ) {
    const ctx = SoundManager.context!;
    const osc = ctx.createOscillator();
    osc.type = wave;
    osc.frequency.setValueAtTime(freq, t);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(level, t + attack);
    g.gain.setValueAtTime(level, t + Math.max(attack, dur - 0.04));
    g.gain.linearRampToValueAtTime(0, t + dur);
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = cutoff;
    osc.connect(f).connect(g).connect(bus);
    if (vibrato && dur > 0.25) {
      const lfo = ctx.createOscillator();
      const depth = ctx.createGain();
      lfo.frequency.value = 5.5;
      depth.gain.setValueAtTime(0, t);
      depth.gain.linearRampToValueAtTime(freq * 0.012, t + dur);
      lfo.connect(depth).connect(osc.frequency);
      lfo.start(t);
      lfo.stop(t + dur + 0.05);
    }
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  private noiseBuffer(ctx: AudioContext): AudioBuffer {
    if (!this.noise) {
      const len = Math.floor(ctx.sampleRate * 0.5);
      this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    return this.noise;
  }

  private kick(bus: AudioNode, t: number) {
    const ctx = SoundManager.context!;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(140, t);
    osc.frequency.exponentialRampToValueAtTime(42, t + 0.12);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.5, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    osc.connect(g).connect(bus);
    osc.start(t);
    osc.stop(t + 0.18);
  }

  private snare(bus: AudioNode, t: number) {
    const ctx = SoundManager.context!;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer(ctx);
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 1800;
    f.Q.value = 0.8;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.22, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
    src.connect(f).connect(g).connect(bus);
    src.start(t, Math.random() * 0.3);
    src.stop(t + 0.15);
  }

  private hat(bus: AudioNode, t: number, level: number) {
    const ctx = SoundManager.context!;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer(ctx);
    const f = ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = 7000;
    const g = ctx.createGain();
    g.gain.setValueAtTime(level, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.04);
    src.connect(f).connect(g).connect(bus);
    src.start(t, Math.random() * 0.4);
    src.stop(t + 0.05);
  }
}

export const Music = new MusicPlayer();
