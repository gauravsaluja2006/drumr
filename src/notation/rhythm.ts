/**
 * Rhythm of one beat of one voice, on a sixteenth-note grid (4 slots per beat). Pure: given which
 * slots have a stroke, it says how long each note is written, the rest before the first one, and
 * how the notes are beamed. Durations run to the next stroke in the same voice (drum strokes do
 * not sustain, so notes are written to fill the beat, as in drum method books).
 */
export const SLOTS_PER_BEAT = 4;

/** Length in sixteenths: 1 = sixteenth, 2 = eighth, 3 = dotted eighth, 4 = quarter. */
export type Length = 1 | 2 | 3 | 4;

export interface RhythmNote {
  slot: number;
  length: Length;
}

/** A 16th (second) beam: `from`..`to` are note indices; a single note gets a stub toward `dir`. */
export interface SecondaryBeam {
  from: number;
  to: number;
  dir?: 'left' | 'right';
}

export interface BeatRhythm {
  /** Rest before the first note, in sixteenths (4 = the whole beat is a rest). */
  rest: 0 | Length;
  notes: RhythmNote[];
  /** Two or more notes shorter than a quarter: joined by a beam instead of flags. */
  beamed: boolean;
  secondary: SecondaryBeam[];
}

/** Flags on an unbeamed note of this length. */
export function flagCount(length: Length): 0 | 1 | 2 {
  if (length === 4) return 0;
  return length === 1 ? 2 : 1;
}

export function beatRhythm(onsets: readonly number[]): BeatRhythm {
  const slots = [...new Set(onsets)].filter((s) => s >= 0 && s < SLOTS_PER_BEAT).sort((a, b) => a - b);
  if (slots.length === 0) return { rest: 4, notes: [], beamed: false, secondary: [] };
  const notes = slots.map((slot, i) => ({
    slot,
    length: ((slots[i + 1] ?? SLOTS_PER_BEAT) - slot) as Length,
  }));
  const rest = slots[0] as 0 | Length;
  const beamed = notes.length >= 2;
  const secondary: SecondaryBeam[] = [];
  if (beamed) {
    let i = 0;
    while (i < notes.length) {
      if (notes[i]!.length !== 1) {
        i++;
        continue;
      }
      let j = i;
      while (j + 1 < notes.length && notes[j + 1]!.length === 1) j++;
      if (j > i) secondary.push({ from: i, to: j });
      else secondary.push({ from: i, to: i, dir: i === notes.length - 1 ? 'left' : 'right' });
      i = j + 1;
    }
  }
  return { rest, notes, beamed, secondary };
}
