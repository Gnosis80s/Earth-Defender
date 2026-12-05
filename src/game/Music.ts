/**
 * Chiptune player. A step sequencer on the Web Audio clock plays the songs
 * written out in MusicSongs.ts: composed lead hooks, chords, bass, arpeggios,
 * drums with fills and crashes, in a verse/chorus/break form. Everything is
 * synthesised (pulse waves, saws, noise). Plays into SoundManager.musicGain,
 * so the music slider and pause (which suspends the AudioContext) apply.
 *
 * setIntensity() lets gameplay push the arrangement harder (e.g. a boss in
 * its last phase): 16th hats and the lead doubled an octave down.
 */
import { SoundManager } from './SoundManager';
import { SONGS, Song, Part, TrackId, Wave, LeadBar, parseChord, parseLeadBar } from './MusicSongs';

export type { TrackId } from './MusicSongs';

const midiToHz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

interface PreparedPart extends Part {
  leadBars: LeadBar[] | null;
  chordInfo: { root: number; minor: boolean }[];
}

function prepare(song: Song): Record<string, PreparedPart> {
  const out: Record<string, PreparedPart> = {};
  for (const [name, p] of Object.entries(song.parts)) {
    out[name] = {
      ...p,
      leadBars: p.lead ? p.lead.map(parseLeadBar) : null,
      chordInfo: p.chords.map(parseChord),
    };
  }
  return out;
}

class MusicPlayer {
  private song: Song | null = null;
  private parts: Record<string, PreparedPart> | null = null;
  private trackId: TrackId | null = null;
  /** Per-track output (fades on track change). */
  private bus: GainNode | null = null;
  /** Arp + pad, ducked on every kick for a pumping feel. */
  private duck: GainNode | null = null;
  /** Lead, with an echo send. */
  private leadBus: GainNode | null = null;

  private formIdx = 0;
  private bar = 0;
  private step = 0;
  private nextTime = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private noise: AudioBuffer | null = null;
  private waves = new Map<string, PeriodicWave>();
  private intensity = 0;

  private static readonly LOOKAHEAD = 0.35;

  get current(): TrackId | null {
    return this.trackId;
  }

  /** 0 = as written; 1+ = driven harder (busier hats, doubled lead). */
  setIntensity(level: number) {
    this.intensity = level;
  }

  /** Start (or cross-fade to) a track. No-op if it is already playing. */
  play(id: TrackId) {
    const ctx = SoundManager.context;
    const out = SoundManager.musicGain;
    if (!ctx || !out) return;
    if (this.trackId === id) return;
    this.fadeOutBus(0.6);

    const song = SONGS[id];
    this.song = song;
    this.parts = prepare(song);
    this.trackId = id;
    this.intensity = 0;

    const t = ctx.currentTime;
    const bus = ctx.createGain();
    bus.gain.setValueAtTime(0, t);
    bus.gain.linearRampToValueAtTime(1, t + 0.5);
    // Gentle glue so stacked voices never clip.
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 3;
    comp.attack.value = 0.005;
    comp.release.value = 0.12;
    bus.connect(comp).connect(out);

    const duck = ctx.createGain();
    duck.connect(bus);

    const leadBus = ctx.createGain();
    leadBus.connect(bus);
    // Dotted-eighth echo on the lead.
    const stepDur = 60 / song.bpm / 4;
    const delay = ctx.createDelay(1.5);
    delay.delayTime.value = stepDur * 3;
    const fb = ctx.createGain();
    fb.gain.value = song.echo;
    const wet = ctx.createGain();
    wet.gain.value = 0.35;
    const tone = ctx.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.value = 2800;
    leadBus.connect(delay);
    delay.connect(tone).connect(fb).connect(delay);
    tone.connect(wet).connect(bus);

    this.bus = bus;
    this.duck = duck;
    this.leadBus = leadBus;
    this.formIdx = 0;
    this.bar = 0;
    this.step = 0;
    this.nextTime = t + 0.08;
    if (!this.timer) this.timer = setInterval(() => this.tick(), 25);
  }

  /** Fade out and stop. */
  stop(fade = 0.8) {
    this.fadeOutBus(fade);
    this.song = null;
    this.parts = null;
    this.trackId = null;
    if (this.timer) { clearInterval(this.timer); this.timer = null; }
  }

  /** Stage-clear jingle: a quick run up to a held major chord. Plays over silence. */
  fanfare() {
    const ctx = SoundManager.context;
    const out = SoundManager.musicGain;
    if (!ctx || !out) return;
    this.stop(0.3);
    const bus = ctx.createGain();
    bus.connect(out);
    const t0 = ctx.currentTime + 0.1;
    const s = 0.09;
    const run = [69, 72, 76, 81, 76, 81, 84];
    run.forEach((m, i) => {
      this.tone(bus, 'pulse25', midiToHz(m), t0 + i * s, s * 0.9, 0.1);
      this.tone(bus, 'triangle', midiToHz(m - 12), t0 + i * s, s * 0.9, 0.14);
    });
    const tc = t0 + run.length * s;
    for (const m of [72, 76, 79, 84]) this.tone(bus, 'pulse25', midiToHz(m), tc, 1.1, 0.06, 5000, 0.005, true);
    this.tone(bus, 'sawtooth', midiToHz(48), tc, 1.1, 0.12, 900);
    this.kick(bus, tc);
    this.crash(bus, tc);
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
    setTimeout(() => bus.disconnect(), (fade + 2) * 1000);
    this.bus = null;
    this.duck = null;
    this.leadBus = null;
  }

  private tick() {
    const ctx = SoundManager.context;
    if (!ctx || !this.song || !this.bus) return;
    // After a long stall (tab hidden), don't try to catch up a backlog of notes.
    if (this.nextTime < ctx.currentTime - 0.2) this.nextTime = ctx.currentTime + 0.05;
    const stepDur = 60 / this.song.bpm / 4;
    while (this.nextTime < ctx.currentTime + MusicPlayer.LOOKAHEAD) {
      this.schedule(this.nextTime, stepDur);
      this.nextTime += stepDur;
      this.advance();
    }
  }

  private currentPart(): PreparedPart {
    return this.parts![this.song!.form[this.formIdx]];
  }

  private advance() {
    this.step++;
    if (this.step < 16) return;
    this.step = 0;
    this.bar++;
    if (this.bar < this.currentPart().chords.length) return;
    this.bar = 0;
    this.formIdx++;
    if (this.formIdx >= this.song!.form.length) this.formIdx = this.song!.loopFrom;
  }

  private schedule(t: number, dur: number) {
    const song = this.song!;
    const part = this.currentPart();
    const bus = this.bus!;
    const s = this.step;
    const bar = this.bar;
    const lastBar = bar === part.chords.length - 1;
    const ch = part.chordInfo[bar];
    // Chord tones as MIDI around C3 (48): root, third, fifth.
    const rootMidi = 48 + ch.root;
    const third = rootMidi + (ch.minor ? 3 : 4);
    const fifth = rootMidi + 7;

    // --- Drums
    const fill = part.fill && lastBar && s >= 12;
    if (bar === 0 && s === 0 && this.formIdx !== 0) this.crash(bus, t);
    if (fill) {
      // Four descending toms, snare on the last two.
      this.tom(bus, t, 220 - (s - 12) * 35);
      if (s >= 14) this.snare(bus, t, 0.2);
      if (s === 12) this.kick(bus, t);
    } else {
      if (part.kick[s] === 'x') { this.kick(bus, t); this.pump(t); }
      if (part.snare[s] === 'x') this.snare(bus, t, 0.22);
      const h = this.intensity >= 1 && part.hat !== '................' ? 'x' : part.hat[s];
      if (h === 'x') this.hat(bus, t, s % 4 === 2 ? 0.06 : 0.035, 0.04);
      else if (h === 'o') this.hat(bus, t, 0.05, 0.16);
    }

    // --- Bass (one octave below the chord)
    const b = part.bass[s];
    if (b !== '.' && b !== '-') {
      let len = 1;
      while (s + len < 16 && part.bass[s + len] === '-') len++;
      const off = b === 'o' ? 12 : b === '5' ? 7 : b === '3' ? (ch.minor ? 3 : 4) : 0;
      const m = rootMidi - 12 + off;
      this.pluck(bus, song.bass, midiToHz(m), t, dur * len * 0.92, 0.15);
    }

    // --- Arpeggio
    if (part.arp) {
      const a = part.arp[s];
      if (a !== '.') {
        const tones = [rootMidi, third, fifth, rootMidi + 12, third + 12];
        const m = tones[Number(a)] + 12;
        this.tone(this.duck!, song.arp, midiToHz(m), t, dur * 0.6, 0.04, 3600);
      }
    }

    // --- Pad: the chord held for the bar
    if (part.pad && s === 0) {
      for (const m of [rootMidi, third, fifth]) {
        this.tone(this.duck!, 'triangle', midiToHz(m + 12), t, dur * 15.5, 0.03, 2000, 0.2);
        this.tone(this.duck!, 'sawtooth', midiToHz(m + 12) * 1.004, t, dur * 15.5, 0.008, 1400, 0.2);
      }
    }

    // --- Lead
    if (part.leadBars) {
      const lb = part.leadBars[bar % part.leadBars.length];
      const n = lb[s];
      if (n) {
        const len = dur * n.len * 0.9;
        const hz = midiToHz(n.midi);
        this.tone(this.leadBus!, song.lead, hz, t, len, 0.065, 5200, 0.005, true);
        // Slight detuned twin for width.
        this.tone(this.leadBus!, song.lead, hz * 1.006, t, len, 0.025, 4000, 0.005);
        if (part.harmony || this.intensity >= 1) {
          this.tone(this.leadBus!, song.lead === 'triangle' ? 'pulse25' : song.lead, hz / 2, t, len, 0.03, 2600);
        }
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Voices
  // ---------------------------------------------------------------------------

  /** Pulse waves with a narrow duty cycle: the classic chiptune lead. */
  private oscType(osc: OscillatorNode, wave: Wave) {
    if (wave === 'pulse25' || wave === 'pulse12') {
      const ctx = SoundManager.context!;
      let pw = this.waves.get(wave);
      if (!pw) {
        const duty = wave === 'pulse25' ? 0.25 : 0.125;
        const N = 48;
        const real = new Float32Array(N);
        const imag = new Float32Array(N);
        for (let n = 1; n < N; n++) real[n] = (2 / (n * Math.PI)) * Math.sin(n * Math.PI * duty);
        pw = ctx.createPeriodicWave(real, imag);
        this.waves.set(wave, pw);
      }
      osc.setPeriodicWave(pw);
    } else {
      osc.type = wave;
    }
  }

  private tone(
    bus: AudioNode, wave: Wave, freq: number, t: number, dur: number, level: number,
    cutoff = 6000, attack = 0.005, vibrato = false,
  ) {
    const ctx = SoundManager.context!;
    const osc = ctx.createOscillator();
    this.oscType(osc, wave);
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
      // Delayed vibrato on held notes, like a singer.
      const lfo = ctx.createOscillator();
      const depth = ctx.createGain();
      lfo.frequency.value = 5.8;
      depth.gain.setValueAtTime(0, t);
      depth.gain.setValueAtTime(0, t + 0.15);
      depth.gain.linearRampToValueAtTime(freq * 0.014, t + dur);
      lfo.connect(depth).connect(osc.frequency);
      lfo.start(t);
      lfo.stop(t + dur + 0.05);
    }
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  /** Bass: a filter that snaps shut for a punchy pluck. */
  private pluck(bus: AudioNode, wave: Wave, freq: number, t: number, dur: number, level: number) {
    const ctx = SoundManager.context!;
    const osc = ctx.createOscillator();
    this.oscType(osc, wave);
    osc.frequency.setValueAtTime(freq, t);
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.Q.value = 4;
    f.frequency.setValueAtTime(2200, t);
    f.frequency.exponentialRampToValueAtTime(380, t + Math.min(0.18, dur));
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(level, t + 0.004);
    g.gain.setValueAtTime(level, t + Math.max(0.004, dur - 0.03));
    g.gain.linearRampToValueAtTime(0, t + dur);
    osc.connect(f).connect(g).connect(bus);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  /** Duck the arp and pad on the kick. */
  private pump(t: number) {
    const g = this.duck?.gain;
    if (!g) return;
    g.cancelScheduledValues(t);
    g.setValueAtTime(0.45, t);
    g.linearRampToValueAtTime(1, t + 0.16);
  }

  private noiseBuffer(ctx: AudioContext): AudioBuffer {
    if (!this.noise) {
      const len = Math.floor(ctx.sampleRate * 1.2);
      this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    return this.noise;
  }

  private noiseHit(bus: AudioNode, t: number, type: BiquadFilterType, freq: number, level: number, decay: number, q = 0.8) {
    const ctx = SoundManager.context!;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer(ctx);
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(level, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + decay);
    src.connect(f).connect(g).connect(bus);
    src.start(t, Math.random() * 0.2);
    src.stop(t + decay + 0.02);
  }

  private kick(bus: AudioNode, t: number) {
    const ctx = SoundManager.context!;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(160, t);
    osc.frequency.exponentialRampToValueAtTime(45, t + 0.1);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.55, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    osc.connect(g).connect(bus);
    osc.start(t);
    osc.stop(t + 0.2);
    // Click for attack.
    this.noiseHit(bus, t, 'highpass', 3000, 0.06, 0.012);
  }

  private snare(bus: AudioNode, t: number, level: number) {
    const ctx = SoundManager.context!;
    this.noiseHit(bus, t, 'bandpass', 1900, level, 0.15);
    // Tonal body.
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(240, t);
    osc.frequency.exponentialRampToValueAtTime(160, t + 0.06);
    const g = ctx.createGain();
    g.gain.setValueAtTime(level * 0.6, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
    osc.connect(g).connect(bus);
    osc.start(t);
    osc.stop(t + 0.1);
  }

  private hat(bus: AudioNode, t: number, level: number, decay: number) {
    this.noiseHit(bus, t, 'highpass', 7500, level, decay);
  }

  private crash(bus: AudioNode, t: number) {
    this.noiseHit(bus, t, 'highpass', 4500, 0.075, 1.0, 0.5);
  }

  private tom(bus: AudioNode, t: number, freq: number) {
    const ctx = SoundManager.context!;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, t);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.55, t + 0.14);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.32, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    osc.connect(g).connect(bus);
    osc.start(t);
    osc.stop(t + 0.2);
  }
}

export const Music = new MusicPlayer();
