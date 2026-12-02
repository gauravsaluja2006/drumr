import type { Voice } from '@/mapping/voices';

/**
 * Where each voice sits on a five-line percussion staff (common drum-set notation, as in most
 * method books). `step` counts lines and spaces from the bottom line: 0 = bottom line (E4),
 * 1 = first space (F4), 8 = top line (F5), 9 = space above (G5), 10 = first ledger line above (A5),
 * −1 = space below (D4).
 */
export type Head = 'normal' | 'x' | 'circleX' | 'diamond' | 'triangle' | 'slash';
export type NoteGroup = 'kick' | 'snare' | 'toms' | 'hihat' | 'cymbals' | 'perc';

export interface StaffNote {
  step: number;
  head: Head;
  /** Played with a foot: written in the lower voice, stems down. */
  foot: boolean;
  /** Mark above the note: `open` (o) or `half` (ø) for hi-hat openness. */
  mark?: 'open' | 'half';
  group: NoteGroup;
}

const hand = (step: number, head: Head, group: NoteGroup, mark?: StaffNote['mark']): StaffNote =>
  mark ? { step, head, foot: false, group, mark } : { step, head, foot: false, group };

/** `null`: not written (choke-only voices silence a cymbal, they are not strokes). */
export const STAFF: Readonly<Record<Voice, StaffNote | null>> = {
  kick: { step: 1, head: 'normal', foot: true, group: 'kick' },
  'snare.center': hand(5, 'normal', 'snare'),
  'snare.edge': hand(5, 'normal', 'snare'),
  'snare.rimshot': hand(5, 'slash', 'snare'),
  'snare.sidestick': hand(5, 'circleX', 'snare'),
  'tom.high': hand(7, 'normal', 'toms'),
  'tom.highMid': hand(6, 'normal', 'toms'),
  'tom.lowMid': hand(3, 'normal', 'toms'),
  'tom.low': hand(2, 'normal', 'toms'),
  // The CC pad is written as whichever openness it played; unresolved, it is the open hat.
  'hihat.cc': hand(9, 'x', 'hihat', 'open'),
  'hihat.closed': hand(9, 'x', 'hihat'),
  'hihat.half': hand(9, 'x', 'hihat', 'half'),
  'hihat.threeQuarter': hand(9, 'x', 'hihat', 'half'),
  'hihat.open': hand(9, 'x', 'hihat', 'open'),
  'hihat.shank': hand(9, 'x', 'hihat'),
  'hihat.pedal': { step: -1, head: 'x', foot: true, group: 'hihat' },
  'hihat.splash': { step: -1, head: 'x', foot: true, group: 'hihat', mark: 'open' },
  'ride.bow': hand(8, 'x', 'cymbals'),
  'ride.edge': hand(8, 'x', 'cymbals'),
  'ride.bell': hand(8, 'diamond', 'cymbals'),
  'crash.left': hand(10, 'x', 'cymbals'),
  'crash.right': hand(11, 'x', 'cymbals'),
  'crash.leftChoke': null,
  'crash.rightChoke': null,
  china: hand(12, 'circleX', 'cymbals'),
  splash: hand(10, 'circleX', 'cymbals'),
  clap: hand(6, 'x', 'perc'),
  tambourine: hand(7, 'x', 'perc'),
  shaker: hand(3, 'x', 'perc'),
  cowbell: hand(4, 'triangle', 'perc'),
  stick: hand(4, 'x', 'perc'),
};

/** Ledger lines a note at `step` needs (steps of the lines, outside the staff). */
export function ledgerSteps(step: number): number[] {
  const out: number[] = [];
  for (let s = 10; s <= step; s += 2) out.push(s);
  for (let s = -2; s >= step; s -= 2) out.push(s);
  return out;
}
