/**
 * The soundtrack, written out by hand: each song is a short form of parts
 * (intro, verse, chorus, break) with a composed lead melody, chords, and
 * bass / arpeggio / drum patterns. Music.ts plays these.
 *
 * Notation
 * - chords: one per bar, e.g. 'Am', 'F', 'C#m', 'Bb'. 'm' = minor, else major.
 * - lead: one string per bar, tokens 'NOTE:LEN' where LEN is in 16th steps and
 *   every bar adds up to 16, e.g. 'E5:3 E5:1 r:2 ...' ('r' = rest). The lead
 *   loops if it is shorter than the chord list.
 * - bass (16 steps): x root, o octave up, 5 fifth, 3 third, '-' holds, '.' rest.
 * - arp (16 steps): 0 root, 1 third, 2 fifth, 3 octave, 4 third up an octave.
 * - kick / snare (16 steps): x hit. hat: x closed, o open.
 */

export type Wave = 'pulse25' | 'pulse12' | 'square' | 'sawtooth' | 'triangle';

export interface Part {
  chords: string[];
  lead?: string[];
  bass: string;
  arp?: string;
  pad?: boolean;
  kick: string;
  snare: string;
  hat: string;
  /** Lead doubled an octave down, for choruses. */
  harmony?: boolean;
  /** Tom/snare fill on the last bar, into the next part. */
  fill?: boolean;
}

export interface Song {
  bpm: number;
  lead: Wave;
  bass: Wave;
  arp: Wave;
  /** Lead echo feedback, 0..0.6. */
  echo: number;
  parts: Record<string, Part>;
  form: string[];
  /** Index in `form` to loop back to after the last part. */
  loopFrom: number;
}

export type TrackId = 'stage1' | 'stage2' | 'stage3' | 'stage4' | 'stage5' | 'stage6' | 'boss' | 'warden' | 'ending';

const R = '................';

export const SONGS: Record<TrackId, Song> = {
  // EARTH CITY: heroic launch anthem. A minor, rising to the relative major in the chorus.
  stage1: {
    bpm: 140, lead: 'pulse25', bass: 'sawtooth', arp: 'pulse12', echo: 0.28,
    form: ['intro', 'A', 'B', 'A', 'B', 'break'], loopFrom: 1,
    parts: {
      intro: {
        chords: ['Am', 'F', 'C', 'G'],
        bass: 'x.o.x.o.x.o.x.o.', arp: '0120312001203120',
        kick: 'x...x...x...x...', snare: R, hat: '..x...x...x...x.', fill: true,
      },
      A: {
        chords: ['Am', 'F', 'C', 'G', 'Am', 'F', 'G', 'E'],
        lead: [
          'E5:3 E5:1 r:2 E5:2 D5:2 C5:2 D5:4',
          'C5:3 A4:1 r:2 A4:2 C5:2 D5:2 E5:4',
          'G5:3 G5:1 r:2 G5:2 F5:2 E5:2 D5:4',
          'D5:4 B4:4 G4:4 D5:4',
          'E5:3 E5:1 r:2 E5:2 D5:2 C5:2 D5:4',
          'C5:3 A4:1 r:2 A4:2 C5:2 F5:2 E5:4',
          'D5:3 D5:1 r:2 B4:2 D5:2 G5:2 F5:4',
          'E5:8 G#4:4 B4:4',
        ],
        bass: 'x.o.x.o.x.o.x.o.', arp: '0.2.3.2.0.2.3.2.',
        kick: 'x.....x.x.....x.', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.o.', fill: true,
      },
      B: {
        chords: ['F', 'G', 'Am', 'Am', 'F', 'G', 'C', 'E'],
        lead: [
          'A5:4 G5:2 F5:2 E5:4 C5:4',
          'D5:4 E5:2 F5:2 G5:6 r:2',
          'E5:2 A5:2 A5:2 G5:2 E5:2 C5:2 D5:2 E5:2',
          'A4:8 r:4 E5:2 G5:2',
          'A5:4 G5:2 F5:2 E5:4 C5:4',
          'D5:4 E5:2 F5:2 G5:4 B5:4',
          'C6:6 B5:2 G5:4 E5:4',
          'E5:4 G#5:4 B5:4 E6:4',
        ],
        bass: 'x.ox-.ox-.ox-.ox', arp: '0123210301232103', pad: true, harmony: true,
        kick: 'x...x...x...x...', snare: '....x.......x...', hat: 'x.xxx.xxx.xxx.xo', fill: true,
      },
      break: {
        chords: ['Am', 'F', 'C', 'G'],
        bass: 'x.......x.......', arp: '0.1.2.3.2.1.2.1.', pad: true,
        kick: 'x.......x.......', snare: '........x.......', hat: '..x...x...x...x.', fill: true,
      },
    },
  },

  // ASTEROID BELT: rolling, syncopated D dorian; busy 16th hats like a rock storm.
  stage2: {
    bpm: 148, lead: 'square', bass: 'sawtooth', arp: 'pulse12', echo: 0.22,
    form: ['intro', 'A', 'B', 'A', 'B', 'break'], loopFrom: 1,
    parts: {
      intro: {
        chords: ['Dm', 'G', 'Dm', 'C'],
        bass: 'x..x..x.x..x..x.', arp: '0123210301232103',
        kick: 'x..x..x.x..x..x.', snare: R, hat: 'xxxxxxxxxxxxxxxx', fill: true,
      },
      A: {
        chords: ['Dm', 'G', 'Dm', 'C', 'Dm', 'G', 'Dm', 'C'],
        lead: [
          'D5:2 r:1 D5:1 F5:2 A5:2 G5:2 F5:2 E5:2 D5:2',
          'B4:2 r:1 B4:1 D5:2 G5:2 F5:2 E5:2 D5:4',
          'D5:2 r:1 D5:1 F5:2 A5:2 C6:2 A5:2 G5:2 F5:2',
          'E5:6 C5:2 E5:2 G5:2 E5:4',
        ],
        bass: 'x..x..o.x..x..5.', arp: '0.2.3.2.0.2.3.2.',
        kick: 'x..x..x...x..x..', snare: '....x.......x..x', hat: 'xxxxxxxxxxxxxxxx', fill: true,
      },
      B: {
        chords: ['Bb', 'C', 'Dm', 'Dm', 'Bb', 'C', 'A', 'A'],
        lead: [
          'F5:2 F5:2 D5:2 F5:4 G5:2 F5:2 D5:2',
          'E5:2 E5:2 C5:2 E5:4 G5:2 A5:2 G5:2',
          'A5:4 F5:2 D5:2 A5:4 F5:2 D5:2',
          'F5:2 E5:2 D5:2 E5:2 C5:4 D5:4',
          'F5:2 F5:2 D5:2 F5:4 G5:2 F5:2 D5:2',
          'E5:2 E5:2 C5:2 E5:4 G5:2 A5:2 Bb5:2',
          'A5:4 E5:2 C#5:2 E5:4 A5:4',
          'C#6:8 A5:4 E5:4',
        ],
        bass: 'x.ox-.ox-.ox-.ox', arp: '0.2.3.2.4.2.3.2.', pad: true, harmony: true,
        kick: 'x...x...x...x...', snare: '....x.......x...', hat: 'xxxxxxxxxxxxxxxx', fill: true,
      },
      break: {
        chords: ['Dm', 'C', 'Bb', 'C'],
        bass: 'x.......x...x...', arp: '0123210301232103', pad: true,
        kick: 'x.......x.......', snare: R, hat: '..x...x...x...x.', fill: true,
      },
    },
  },

  // LUNAR ORBIT: wide and soaring, E mixolydian, long notes with echo over a steady pulse.
  stage3: {
    bpm: 124, lead: 'pulse25', bass: 'triangle', arp: 'pulse12', echo: 0.45,
    form: ['intro', 'A', 'B', 'A', 'B', 'break'], loopFrom: 1,
    parts: {
      intro: {
        chords: ['E', 'D', 'A', 'E'],
        bass: 'x.....x.....x...', arp: '0.1.2.3.4.3.2.1.', pad: true,
        kick: 'x.......x.......', snare: R, hat: '..x...x...x...x.', fill: true,
      },
      A: {
        chords: ['E', 'D', 'A', 'E', 'E', 'D', 'A', 'B'],
        lead: [
          'B4:4 E5:4 F#5:4 G#5:4',
          'A5:6 F#5:2 D5:8',
          'E5:4 A5:4 C#6:4 B5:2 A5:2',
          'G#5:12 r:4',
          'B4:4 E5:4 F#5:4 G#5:4',
          'A5:6 B5:2 A5:4 F#5:4',
          'E5:4 C#5:4 E5:4 A5:4',
          'B5:12 r:4',
        ],
        bass: 'x..x..x...x..x..', arp: '0.1.2.3.4.3.2.1.', pad: true,
        kick: 'x.....x.x.......', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.', fill: true,
      },
      B: {
        chords: ['C#m', 'A', 'E', 'B', 'C#m', 'A', 'E', 'B'],
        lead: [
          'G#5:4 E5:2 G#5:2 C#6:6 B5:2',
          'A5:4 E5:4 C#5:4 E5:4',
          'B5:4 G#5:2 B5:2 E6:8',
          'D#6:4 C#6:4 B5:8',
        ],
        bass: 'x.ox-.ox-.ox-.ox', arp: '0123432101234321', pad: true, harmony: true,
        kick: 'x...x...x...x...', snare: '....x.......x...', hat: 'x.xxx.xxx.xxx.xo', fill: true,
      },
      break: {
        chords: ['A', 'B', 'C#m', 'B'],
        bass: 'x---------------', arp: '0.1.2.3.4.3.2.1.', pad: true,
        kick: R, snare: R, hat: '..x...x...x...x.', fill: true,
      },
    },
  },

  // MOON SURFACE: tense F# phrygian, galloping bass and a stalking half-step motif.
  stage4: {
    bpm: 138, lead: 'sawtooth', bass: 'sawtooth', arp: 'square', echo: 0.3,
    form: ['intro', 'A', 'B', 'A', 'B', 'break'], loopFrom: 1,
    parts: {
      intro: {
        chords: ['F#m', 'G', 'F#m', 'Em'],
        bass: 'xx.xx.x.xx.xx.x.', arp: '0.20.30.0.20.31.',
        kick: 'x..x..x...x..x..', snare: R, hat: 'x.x.x.x.x.x.x.x.', fill: true,
      },
      A: {
        chords: ['F#m', 'G', 'F#m', 'Em', 'F#m', 'G', 'F#m', 'Em'],
        lead: [
          'F#5:2 F#5:2 G5:2 F#5:2 C#5:4 r:2 C#5:2',
          'D5:2 D5:2 E5:2 D5:2 B4:4 G4:4',
          'F#5:2 F#5:2 G5:2 A5:2 C#6:4 B5:2 A5:2',
          'G5:4 F#5:2 E5:2 F#5:8',
        ],
        bass: 'xx.xx.x.xx.xx.o.', arp: '0.2.0.3.0.2.0.3.',
        kick: 'x..x..x...x..x..', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.xx', fill: true,
      },
      B: {
        chords: ['D', 'E', 'F#m', 'F#m', 'D', 'E', 'G', 'F#'],
        lead: [
          'A5:4 F#5:2 A5:2 D6:4 C#6:2 A5:2',
          'B5:4 G#5:2 B5:2 E6:4 D6:2 B5:2',
          'C#6:6 A5:2 F#5:4 C#6:4',
          'F#6:8 r:4 C#6:2 A5:2',
          'A5:4 F#5:2 A5:2 D6:4 C#6:2 A5:2',
          'B5:4 G#5:2 B5:2 E6:4 D6:2 B5:2',
          'D6:4 B5:4 G5:4 B5:4',
          'A#5:4 C#6:4 F#6:8',
        ],
        bass: 'x.ox-.ox-.ox-.ox', arp: '0123210301232103', pad: true, harmony: true,
        kick: 'x...x...x...x...', snare: '....x.......x.x.', hat: 'xxxxxxxxxxxxxxxx', fill: true,
      },
      break: {
        chords: ['F#m', 'G', 'F#m', 'G'],
        bass: 'x...x...x...x...', arp: '0.20.30.0.20.31.', pad: true,
        kick: 'x.......x.......', snare: R, hat: '..x...x...x...x.', fill: true,
      },
    },
  },

  // MOON CORE: dark machine pulse in C harmonic minor; 16th-note engine bass.
  stage5: {
    bpm: 130, lead: 'pulse12', bass: 'sawtooth', arp: 'sawtooth', echo: 0.35,
    form: ['intro', 'A', 'B', 'A', 'B', 'break'], loopFrom: 1,
    parts: {
      intro: {
        chords: ['Cm', 'Cm', 'Ab', 'G'],
        bass: 'xxoxxxoxxxoxxxox', arp: '0..1..2..3..2..1',
        kick: 'x...x...x...x...', snare: R, hat: '.xx..xx..xx..xx.', fill: true,
      },
      A: {
        chords: ['Cm', 'Cm', 'Ab', 'G', 'Cm', 'Cm', 'Fm', 'G'],
        lead: [
          'C5:2 r:2 C5:2 Eb5:2 G5:2 r:2 Eb5:2 D5:2',
          'C5:2 r:2 C5:2 Eb5:2 G5:2 Ab5:2 G5:2 Eb5:2',
          'Ab5:4 G5:2 F5:2 Eb5:4 C5:4',
          'D5:4 B4:4 G4:4 B4:4',
          'C5:2 r:2 C5:2 Eb5:2 G5:2 r:2 Eb5:2 D5:2',
          'C5:2 r:2 C5:2 Eb5:2 G5:2 Ab5:2 G5:2 Eb5:2',
          'F5:2 Ab5:2 C6:4 B5:2 Ab5:2 G5:4',
          'G5:8 F5:2 Eb5:2 D5:2 B4:2',
        ],
        bass: 'xxoxxxoxxxoxx5o5', arp: '0..1..2..3..2..1',
        kick: 'x...x...x...x.x.', snare: '....x.......x...', hat: '.xx..xx..xx..xx.', fill: true,
      },
      B: {
        chords: ['Ab', 'Bb', 'Cm', 'Cm', 'Ab', 'Bb', 'G', 'G'],
        lead: [
          'Eb6:4 C6:4 Ab5:4 C6:4',
          'D6:4 Bb5:4 F5:4 Bb5:4',
          'C6:6 Bb5:2 G5:4 Eb5:4',
          'G5:8 Ab5:4 G5:4',
          'Eb6:4 C6:4 Ab5:4 C6:4',
          'D6:4 F6:4 D6:4 Bb5:4',
          'B5:4 D6:4 G6:8',
          'F6:4 D6:4 B5:4 G5:4',
        ],
        bass: 'x.ox-.ox-.ox-.ox', arp: '0123012301230123', pad: true, harmony: true,
        kick: 'x...x...x...x...', snare: '....x..x....x...', hat: 'xxxxxxxxxxxxxxxx', fill: true,
      },
      break: {
        chords: ['Cm', 'Ab', 'Fm', 'G'],
        bass: 'x.......x.......', arp: '0..1..2..3..2..1', pad: true,
        kick: 'x.......x.......', snare: R, hat: '.xx..xx..xx..xx.', fill: true,
      },
    },
  },

  // BOSS: relentless A harmonic minor, a 16th-note riff, then a big half-time theme.
  boss: {
    bpm: 160, lead: 'sawtooth', bass: 'sawtooth', arp: 'square', echo: 0.2,
    form: ['intro', 'A', 'B', 'A', 'B'], loopFrom: 1,
    parts: {
      intro: {
        chords: ['Am', 'E'],
        bass: 'xoxoxoxoxoxoxoxo',
        kick: 'x.x.x.x.x.x.x.x.', snare: '....x.......x.xx', hat: 'xxxxxxxxxxxxxxxx', fill: true,
      },
      A: {
        chords: ['Am', 'Am', 'Bb', 'E', 'Am', 'Am', 'F', 'E'],
        lead: [
          'A5:1 A5:1 E5:1 A5:1 C6:2 B5:2 A5:2 E5:2 G#5:2 A5:2',
          'A5:1 A5:1 E5:1 A5:1 C6:2 D6:2 E6:4 D6:2 C6:2',
          'D6:2 C6:2 Bb5:2 F5:2 D6:4 Bb5:4',
          'B5:2 G#5:2 E5:2 G#5:2 B5:4 D6:4',
          'A5:1 A5:1 E5:1 A5:1 C6:2 B5:2 A5:2 E5:2 G#5:2 A5:2',
          'A5:1 A5:1 E5:1 A5:1 C6:2 D6:2 E6:4 D6:2 C6:2',
          'C6:2 A5:2 F5:2 A5:2 C6:2 F6:2 E6:2 D6:2',
          'E6:8 D6:2 C6:2 B5:2 G#5:2',
        ],
        bass: 'xoxoxoxoxoxoxoxo', arp: '0.2.0.2.0.2.0.2.',
        kick: 'x..x..x.x..x..x.', snare: '....x.......x...', hat: 'xxxxxxxxxxxxxxxx', fill: true,
      },
      B: {
        chords: ['Dm', 'Am', 'E', 'Am', 'F', 'G', 'E', 'E'],
        lead: [
          'F5:6 A5:2 D6:8',
          'C6:6 B5:2 A5:8',
          'G#5:6 A5:2 B5:4 E6:4',
          'A5:12 r:4',
          'A5:6 C6:2 F6:8',
          'B5:6 D6:2 G6:8',
          'G#6:8 E6:4 B5:4',
          'E6:4 D6:4 C6:4 B5:4',
        ],
        bass: 'x.ox-.ox-.ox-.ox', arp: '0123012301230123', pad: true, harmony: true,
        kick: 'x.x.x.x.x.x.x.x.', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.', fill: true,
      },
    },
  },

  // ESCAPE: the base is going up. D harmonic minor at a sprint, a two-note
  // siren wail for the intro and a soaring chorus to race the flames.
  stage6: {
    bpm: 176, lead: 'sawtooth', bass: 'sawtooth', arp: 'square', echo: 0.18,
    form: ['intro', 'A', 'B', 'A', 'B', 'break'], loopFrom: 1,
    parts: {
      intro: {
        chords: ['Dm', 'Dm', 'Bb', 'A'],
        lead: [
          'A5:4 D6:4 A5:4 D6:4',
          'A5:4 D6:4 A5:4 D6:4',
          'Bb5:4 D6:4 Bb5:4 D6:4',
          'A5:4 C#6:4 A5:4 E6:4',
        ],
        bass: 'xoxoxoxoxoxoxoxo',
        kick: 'x...x...x...x...', snare: '........x.....xx', hat: 'xxxxxxxxxxxxxxxx', fill: true,
      },
      A: {
        chords: ['Dm', 'Bb', 'C', 'A', 'Dm', 'Bb', 'Gm', 'A'],
        lead: [
          'D5:2 F5:2 A5:2 D6:4 C6:2 A5:2 F5:2',
          'F5:2 D5:2 Bb4:2 D5:2 F5:4 Bb5:4',
          'G5:2 E5:2 C5:2 E5:2 G5:2 C6:2 Bb5:2 G5:2',
          'A5:6 E5:2 C#5:4 E5:4',
          'D5:2 F5:2 A5:2 D6:4 C6:2 A5:2 F5:2',
          'F5:2 D5:2 Bb4:2 D5:2 F5:2 Bb5:2 D6:4',
          'G5:2 Bb5:2 D6:2 G6:4 F6:2 E6:2 D6:2',
          'C#6:4 E6:4 A5:4 C#6:4',
        ],
        bass: 'xoxoxoxoxoxoxoxo', arp: '0.2.3.2.0.2.3.2.',
        kick: 'x...x...x...x...', snare: '....x.......x...', hat: 'xxxxxxxxxxxxxxxx', fill: true,
      },
      B: {
        chords: ['Bb', 'C', 'Dm', 'Dm', 'Bb', 'C', 'A', 'A'],
        lead: [
          'F5:4 Bb5:4 D6:8',
          'E6:6 D6:2 C6:4 G5:4',
          'D6:4 A5:4 F5:4 A5:4',
          'D6:12 r:4',
          'F5:4 Bb5:4 D6:8',
          'G6:6 F6:2 E6:4 C6:4',
          'E6:4 C#6:4 A5:4 E5:4',
          'A5:4 C#6:4 E6:4 A6:4',
        ],
        bass: 'xoxoxoxoxoxoxoxo', arp: '0123012301230123', pad: true, harmony: true,
        kick: 'x.x.x.x.x.x.x.x.', snare: '....x.......x...', hat: 'x.xxx.xxx.xxx.xo', fill: true,
      },
      break: {
        chords: ['Dm', 'Bb', 'Gm', 'A'],
        lead: [
          'A5:4 D6:4 A5:4 D6:4',
          'Bb5:4 D6:4 Bb5:4 D6:4',
          'Bb5:4 G5:4 Bb5:4 D6:4',
          'C#6:4 E6:4 A6:8',
        ],
        bass: 'x.x.x.x.x.x.x.x.', arp: '0.1.2.3.2.1.2.1.', pad: true,
        kick: 'x...x...x...x...', snare: '....x.......x.xx', hat: 'x.x.x.x.x.x.x.x.', fill: true,
      },
    },
  },

  // WARDEN: the last guard at the exit shaft. The escape theme's D minor turned
  // darker (a flat-II Eb against the A), stabbing lead, at a flat-out 184.
  warden: {
    bpm: 184, lead: 'square', bass: 'sawtooth', arp: 'pulse25', echo: 0.15,
    form: ['intro', 'A', 'B'], loopFrom: 1,
    parts: {
      intro: {
        chords: ['Dm', 'Dm', 'Eb', 'A'],
        bass: 'xoxoxoxoxoxoxoxo',
        kick: 'x.x.x.x.x.x.x.x.', snare: '....x.......x.xx', hat: 'xxxxxxxxxxxxxxxx', fill: true,
      },
      A: {
        chords: ['Dm', 'Dm', 'Bb', 'A', 'Dm', 'Dm', 'Eb', 'A'],
        lead: [
          'D5:1 D5:1 A5:2 D5:1 D5:1 Bb5:2 D5:1 D5:1 A5:2 F5:2 E5:2',
          'D5:1 D5:1 A5:2 D5:1 D5:1 C6:2 Bb5:2 A5:2 F5:2 A5:2',
          'Bb5:2 A5:2 F5:2 D5:2 F5:4 Bb5:4',
          'A5:4 C#6:4 E6:4 A5:4',
          'D5:1 D5:1 A5:2 D5:1 D5:1 Bb5:2 D5:1 D5:1 A5:2 F5:2 E5:2',
          'D6:2 C6:2 A5:2 F5:2 D6:4 F6:4',
          'Eb6:4 D6:2 Bb5:2 G5:4 Eb5:4',
          'C#6:2 E6:2 A6:4 G6:2 F6:2 E6:4',
        ],
        bass: 'xoxoxoxoxoxoxoxo', arp: '0.2.3.2.0.2.3.2.',
        kick: 'x..x..x.x..x..x.', snare: '....x.......x...', hat: 'xxxxxxxxxxxxxxxx', fill: true,
      },
      B: {
        chords: ['Gm', 'Dm', 'Eb', 'A', 'Gm', 'Dm', 'Bb', 'A'],
        lead: [
          'G5:6 Bb5:2 D6:8',
          'F5:6 A5:2 D6:8',
          'Eb6:6 D6:2 Bb5:4 G5:4',
          'A5:4 C#6:4 E6:8',
          'G5:6 Bb5:2 G6:8',
          'F6:6 E6:2 D6:4 A5:4',
          'D6:4 F6:4 Bb6:8',
          'A6:4 G6:4 F6:4 E6:4',
        ],
        bass: 'x.ox-.ox-.ox-.ox', arp: '0123012301230123', pad: true, harmony: true,
        kick: 'x.x.x.x.x.x.x.x.', snare: '....x.......x...', hat: 'x.xxx.xxx.xxx.xo', fill: true,
      },
    },
  },

  // ENDING: home to Earth. The Stage 1 anthem again, now in A major, unhurried and proud.
  ending: {
    bpm: 120, lead: 'pulse25', bass: 'triangle', arp: 'pulse12', echo: 0.4,
    form: ['intro', 'A', 'B', 'break'], loopFrom: 1,
    parts: {
      intro: {
        chords: ['A', 'D', 'A', 'E'],
        bass: 'x.......x.......', arp: '0.1.2.3.2.1.2.1.', pad: true,
        kick: 'x.......x.......', snare: R, hat: R, fill: true,
      },
      A: {
        chords: ['A', 'F#m', 'D', 'E', 'A', 'F#m', 'D', 'E'],
        lead: [
          'E5:3 E5:1 r:2 E5:2 D5:2 C#5:2 D5:4',
          'C#5:3 A4:1 r:2 A4:2 C#5:2 D5:2 E5:4',
          'F#5:3 F#5:1 r:2 F#5:2 E5:2 D5:2 E5:4',
          'E5:4 B4:4 G#4:4 B4:4',
          'E5:3 E5:1 r:2 E5:2 D5:2 C#5:2 D5:4',
          'C#5:3 A4:1 r:2 A4:2 C#5:2 F#5:2 E5:4',
          'D5:3 D5:1 r:2 B4:2 D5:2 F#5:2 E5:4',
          'E5:4 G#5:4 B5:4 E6:4',
        ],
        bass: 'x...o...x...o...', arp: '0.2.3.2.0.2.3.2.', pad: true,
        kick: 'x.......x.......', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.', fill: true,
      },
      B: {
        chords: ['D', 'E', 'F#m', 'F#m', 'D', 'E', 'A', 'A'],
        lead: [
          'A5:4 G#5:2 F#5:2 E5:4 C#5:4',
          'B4:4 C#5:2 D5:2 E5:6 r:2',
          'C#5:2 F#5:2 F#5:2 E5:2 C#5:2 A4:2 B4:2 C#5:2',
          'F#4:8 r:4 C#5:2 E5:2',
          'A5:4 G#5:2 F#5:2 E5:4 C#5:4',
          'B4:4 C#5:2 D5:2 E5:4 G#5:4',
          'A5:6 G#5:2 E5:4 C#5:4',
          'A5:16',
        ],
        bass: 'x...o...x...o...', arp: '0123210301232103', pad: true, harmony: true,
        kick: 'x...x...x...x...', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.', fill: true,
      },
      break: {
        chords: ['A', 'D', 'F#m', 'E'],
        bass: 'x.......x.......', arp: '0.1.2.3.2.1.2.1.', pad: true,
        kick: 'x.......x.......', snare: R, hat: '..x...x...x...x.', fill: true,
      },
    },
  },
};

// ---------------------------------------------------------------------------
// Parsing
// ---------------------------------------------------------------------------

const PC: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** 'C#5' → MIDI 73. */
export function noteToMidi(name: string): number {
  const m = /^([A-G])([#b]?)(\d)$/.exec(name);
  if (!m) throw new Error(`bad note ${name}`);
  return 12 * (Number(m[3]) + 1) + PC[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
}

/** Chord root pitch class (0-11) and whether it's minor. */
export function parseChord(name: string): { root: number; minor: boolean } {
  const m = /^([A-G])([#b]?)(m?)$/.exec(name);
  if (!m) throw new Error(`bad chord ${name}`);
  const root = (PC[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + 12) % 12;
  return { root, minor: m[3] === 'm' };
}

/** A bar of lead as 16 slots: a note starting on that step (MIDI + length), or null. */
export type LeadBar = ({ midi: number; len: number } | null)[];

export function parseLeadBar(bar: string): LeadBar {
  const out: LeadBar = new Array(16).fill(null);
  let pos = 0;
  for (const tok of bar.trim().split(/\s+/)) {
    const [n, l] = tok.split(':');
    const len = Number(l);
    if (!(len > 0)) throw new Error(`bad length in "${tok}"`);
    if (n !== 'r' && pos < 16) out[pos] = { midi: noteToMidi(n), len };
    pos += len;
  }
  if (pos !== 16) throw new Error(`lead bar "${bar}" is ${pos} steps, not 16`);
  return out;
}

/** Throws with a readable message if any song is malformed (used by the smoke test). */
export function validateSongs(): void {
  for (const [id, song] of Object.entries(SONGS)) {
    for (const f of song.form) if (!song.parts[f]) throw new Error(`${id}: form names missing part ${f}`);
    for (const [pname, p] of Object.entries(song.parts)) {
      const where = `${id}.${pname}`;
      p.chords.forEach(parseChord);
      p.lead?.forEach((b, i) => {
        try { parseLeadBar(b); } catch (e) { throw new Error(`${where} bar ${i + 1}: ${(e as Error).message}`); }
      });
      for (const k of ['bass', 'kick', 'snare', 'hat', 'arp'] as const) {
        const s = p[k];
        if (s !== undefined && s.length !== 16) throw new Error(`${where}.${k} is ${s.length} steps, not 16`);
      }
    }
  }
}
