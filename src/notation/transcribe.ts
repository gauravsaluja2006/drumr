import type { Voice } from '@/mapping/voices';
import { STAFF, type StaffNote } from './drumStaff';
import { beatRhythm, SLOTS_PER_BEAT, type BeatRhythm } from './rhythm';

/**
 * Hits → bars of drum notation in 4/4, quantised to the nearest sixteenth. Pure; the app layer
 * decides the time origin (first hit or the loop's frame 0) and the bar length (tempo).
 */
export const BEATS_PER_BAR = 4;
export const SLOTS_PER_BAR = BEATS_PER_BAR * SLOTS_PER_BEAT;

/**
 * Dynamics are relative to the passage, so the velocity curve and how hard someone plays overall
 * do not matter: an accent is a stroke clearly louder than the typical (median) stroke, a ghost
 * note one clearly softer.
 */
export const ACCENT_ABOVE = 16;
export const GHOST_BELOW = 30;
/** Never write an accent below this, or a ghost above this (output velocity 0–127). */
export const ACCENT_MIN = 96;
export const GHOST_MAX = 70;

export interface Dynamics {
  accent: number;
  ghost: number;
}

export function dynamics(velocities: readonly number[]): Dynamics {
  if (velocities.length === 0) return { accent: 128, ghost: -1 };
  const sorted = [...velocities].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)]!;
  return {
    accent: Math.max(ACCENT_MIN, median + ACCENT_ABOVE),
    ghost: Math.min(GHOST_MAX, median - GHOST_BELOW),
  };
}

export interface NotationHit {
  /** ms from the origin (bar 1, beat 1). */
  t: number;
  voice: Voice;
  velocity: number;
}

export interface ChordNote {
  voice: Voice;
  staff: StaffNote;
  accent: boolean;
  ghost: boolean;
}

/** Strokes of one voice (hands or feet) at one sixteenth, sharing a stem. Sorted low → high. */
export interface Chord {
  slot: number;
  notes: ChordNote[];
}

export interface VoiceBeat {
  rhythm: BeatRhythm;
  /** One chord per rhythm note, same order. */
  chords: Chord[];
}

export interface BarLayout {
  /** 0-based bar number from the origin. */
  index: number;
  /** Hands (stems up), four beats; null when the bar has no hand strokes. */
  up: VoiceBeat[] | null;
  /** Feet (stems down); null when none. */
  down: VoiceBeat[] | null;
}

export interface QuantizeOptions {
  barMs: number;
  /** Loop length in slots: slot numbers wrap (a hit just before the loop's end lands on its 1). */
  wrapSlots?: number;
}

/** Absolute sixteenth number of a hit. */
export function slotOf(t: number, barMs: number, wrapSlots?: number): number {
  const slot = Math.round((t / barMs) * SLOTS_PER_BAR);
  if (!wrapSlots) return Math.max(0, slot);
  return ((slot % wrapSlots) + wrapSlots) % wrapSlots;
}

/** Strongest stroke per voice per slot: slot → voice → velocity. */
function bucket(hits: readonly NotationHit[], opts: QuantizeOptions): Map<number, Map<Voice, number>> {
  const out = new Map<number, Map<Voice, number>>();
  for (const h of hits) {
    if (!STAFF[h.voice]) continue;
    const slot = slotOf(h.t, opts.barMs, opts.wrapSlots);
    let voices = out.get(slot);
    if (!voices) out.set(slot, (voices = new Map()));
    voices.set(h.voice, Math.max(voices.get(h.voice) ?? 0, h.velocity));
  }
  return out;
}

function chordNotes(voices: Map<Voice, number>, foot: boolean, dyn: Dynamics): ChordNote[] {
  const notes: ChordNote[] = [];
  for (const [voice, velocity] of voices) {
    const staff = STAFF[voice];
    if (!staff || staff.foot !== foot) continue;
    // Two voices written identically at one slot (e.g. snare centre and edge) print once.
    if (notes.some((n) => n.staff.step === staff.step && n.staff.head === staff.head)) continue;
    notes.push({ voice, staff, accent: velocity >= dyn.accent, ghost: velocity <= dyn.ghost });
  }
  return notes.sort((a, b) => a.staff.step - b.staff.step);
}

function voiceBeats(
  slots: Map<number, Map<Voice, number>>,
  bar: number,
  foot: boolean,
  dyn: Dynamics,
): VoiceBeat[] | null {
  const beats: VoiceBeat[] = [];
  let any = false;
  for (let beat = 0; beat < BEATS_PER_BAR; beat++) {
    const chords: Chord[] = [];
    for (let s = 0; s < SLOTS_PER_BEAT; s++) {
      const slot = bar * SLOTS_PER_BAR + beat * SLOTS_PER_BEAT + s;
      const voices = slots.get(slot);
      const notes = voices ? chordNotes(voices, foot, dyn) : [];
      if (notes.length) chords.push({ slot: beat * SLOTS_PER_BEAT + s, notes });
    }
    if (chords.length) any = true;
    beats.push({
      rhythm: beatRhythm(chords.map((c) => c.slot % SLOTS_PER_BEAT)),
      chords,
    });
  }
  return any ? beats : null;
}

/** Bars `fromBar` … `fromBar + count − 1`. */
export function layoutBars(
  hits: readonly NotationHit[],
  fromBar: number,
  count: number,
  opts: QuantizeOptions,
): BarLayout[] {
  const slots = bucket(hits, opts);
  const dyn = dynamics(hits.filter((h) => STAFF[h.voice]).map((h) => h.velocity));
  const bars: BarLayout[] = [];
  for (let index = fromBar; index < fromBar + count; index++)
    bars.push({ index, up: voiceBeats(slots, index, false, dyn), down: voiceBeats(slots, index, true, dyn) });
  return bars;
}

/** Voices that appear in these bars, top of the staff first (for the legend). */
export function voicesIn(bars: readonly BarLayout[]): Voice[] {
  const seen = new Map<Voice, StaffNote>();
  for (const bar of bars)
    for (const beats of [bar.up, bar.down])
      for (const beat of beats ?? [])
        for (const c of beat.chords) for (const n of c.notes) seen.set(n.voice, n.staff);
  return [...seen].sort((a, b) => b[1].step - a[1].step).map(([v]) => v);
}

/**
 * Bars a loop of `loopMs` is written as at `barMs`: the nearest whole number (at least one), so a
 * loop played "as played" still notates on a clean grid.
 */
export function loopBars(loopMs: number, barMs: number): number {
  return Math.max(1, Math.round(loopMs / barMs));
}
