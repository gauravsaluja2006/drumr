import { describe, expect, test } from 'vitest';
import { beatRhythm, flagCount } from '@/notation/rhythm';
import { ledgerSteps, STAFF } from '@/notation/drumStaff';
import { dynamics, layoutBars, loopBars, slotOf, voicesIn, type NotationHit } from '@/notation/transcribe';
import { VOICES } from '@/mapping/voices';

const BAR = 2000; // 120 BPM: one sixteenth = 125 ms
const hit = (sixteenth: number, voice: NotationHit['voice'], velocity = 100, jitter = 0): NotationHit => ({
  t: sixteenth * 125 + jitter,
  voice,
  velocity,
});

describe('drum staff', () => {
  test('kick and hi-hat pedal are feet; hands sit on the standard lines and spaces', () => {
    expect(STAFF.kick).toMatchObject({ step: 1, foot: true });
    expect(STAFF['hihat.pedal']).toMatchObject({ step: -1, head: 'x', foot: true });
    expect(STAFF['snare.center']).toMatchObject({ step: 5, head: 'normal', foot: false });
    expect(STAFF['hihat.closed']).toMatchObject({ step: 9, head: 'x' });
    expect(STAFF['hihat.open']?.mark).toBe('open');
    expect(STAFF['ride.bell']?.head).toBe('diamond');
    expect(STAFF['crash.left']?.step).toBe(10);
  });

  test('every voice is written somewhere except choke-only voices', () => {
    const unwritten = VOICES.filter((v) => STAFF[v] === null);
    expect(unwritten).toEqual(['crash.leftChoke', 'crash.rightChoke']);
  });

  test('ledger lines above and below the staff', () => {
    expect(ledgerSteps(9)).toEqual([]);
    expect(ledgerSteps(10)).toEqual([10]);
    expect(ledgerSteps(11)).toEqual([10]);
    expect(ledgerSteps(12)).toEqual([10, 12]);
    expect(ledgerSteps(-1)).toEqual([]);
    expect(ledgerSteps(-2)).toEqual([-2]);
  });
});

describe('beat rhythm', () => {
  test('an empty beat is a quarter rest', () => {
    expect(beatRhythm([])).toEqual({ rest: 4, notes: [], beamed: false, secondary: [] });
  });

  test('a stroke on the beat alone is a quarter note', () => {
    const r = beatRhythm([0]);
    expect(r.notes).toEqual([{ slot: 0, length: 4 }]);
    expect(r.beamed).toBe(false);
    expect(flagCount(4)).toBe(0);
  });

  test('two eighths share one beam', () => {
    const r = beatRhythm([0, 2]);
    expect(r.notes.map((n) => n.length)).toEqual([2, 2]);
    expect(r.beamed).toBe(true);
    expect(r.secondary).toEqual([]);
  });

  test('four sixteenths get a second beam across all of them', () => {
    const r = beatRhythm([0, 1, 2, 3]);
    expect(r.notes.map((n) => n.length)).toEqual([1, 1, 1, 1]);
    expect(r.secondary).toEqual([{ from: 0, to: 3 }]);
  });

  test('eighth and two sixteenths: second beam only over the sixteenths', () => {
    const r = beatRhythm([0, 2, 3]);
    expect(r.notes.map((n) => n.length)).toEqual([2, 1, 1]);
    expect(r.secondary).toEqual([{ from: 1, to: 2 }]);
  });

  test('dotted eighth and sixteenth: stub pointing back on the last note', () => {
    const r = beatRhythm([0, 3]);
    expect(r.notes.map((n) => n.length)).toEqual([3, 1]);
    expect(r.secondary).toEqual([{ from: 1, to: 1, dir: 'left' }]);
  });

  test('sixteenth then dotted eighth: stub pointing forward', () => {
    expect(beatRhythm([0, 1]).secondary).toEqual([{ from: 0, to: 0, dir: 'right' }]);
  });

  test('off-beat eighth: eighth rest then a flagged eighth', () => {
    const r = beatRhythm([2]);
    expect(r.rest).toBe(2);
    expect(r.notes).toEqual([{ slot: 2, length: 2 }]);
    expect(r.beamed).toBe(false);
    expect(flagCount(2)).toBe(1);
    expect(flagCount(1)).toBe(2);
  });

  test('duplicate and out-of-range onsets are ignored', () => {
    expect(beatRhythm([2, 2, 7, -1]).notes).toEqual([{ slot: 2, length: 2 }]);
  });
});

describe('transcription', () => {
  test('hits quantise to the nearest sixteenth', () => {
    expect(slotOf(0, BAR)).toBe(0);
    expect(slotOf(60, BAR)).toBe(0);
    expect(slotOf(64, BAR)).toBe(1);
    expect(slotOf(2000, BAR)).toBe(16);
    expect(slotOf(-30, BAR)).toBe(0);
  });

  test('loop slots wrap: a hit just before the end lands on the 1', () => {
    expect(slotOf(1990, BAR, 16)).toBe(0);
    expect(slotOf(1800, BAR, 16)).toBe(14);
  });

  test('a rock beat: hats in eighths with the hands, kick and snare split by stem direction', () => {
    const hits: NotationHit[] = [];
    for (let e = 0; e < 8; e++) hits.push(hit(e * 2, 'hihat.closed', 90, e % 2 ? 20 : -20));
    hits.push(hit(0, 'kick'), hit(8, 'kick'), hit(4, 'snare.center'), hit(12, 'snare.center'));
    const [bar] = layoutBars(hits, 0, 1, { barMs: BAR });
    expect(bar!.up).toHaveLength(4);
    const beat2 = bar!.up![1]!;
    expect(beat2.rhythm.notes.map((n) => n.length)).toEqual([2, 2]);
    expect(beat2.chords[0]!.notes.map((n) => n.voice)).toEqual(['snare.center', 'hihat.closed']);
    expect(beat2.chords[1]!.notes.map((n) => n.voice)).toEqual(['hihat.closed']);
    const kicks = bar!.down!.map((b) => b.chords.map((c) => c.slot));
    expect(kicks).toEqual([[0], [], [8], []]);
    expect(bar!.down![1]!.rhythm.rest).toBe(4);
  });

  test('a bar with no foot strokes has no lower voice', () => {
    const [bar] = layoutBars([hit(0, 'snare.center')], 0, 1, { barMs: BAR });
    expect(bar!.down).toBeNull();
    expect(bar!.up).not.toBeNull();
  });

  test('hits land in their own bar', () => {
    const bars = layoutBars([hit(0, 'kick'), hit(17, 'snare.center')], 0, 2, { barMs: BAR });
    expect(bars[0]!.up).toBeNull();
    expect(bars[1]!.index).toBe(1);
    expect(bars[1]!.up![0]!.chords[0]!.slot).toBe(1);
  });

  test('accents and ghost notes are relative to the typical stroke; repeats keep the strongest', () => {
    const hits = [
      hit(0, 'snare.center', 30),
      hit(0, 'snare.center', 125, 10),
      hit(2, 'snare.center', 40),
      hit(4, 'hihat.closed', 100),
      hit(5, 'hihat.closed', 100),
      hit(6, 'hihat.closed', 100),
    ];
    const [bar] = layoutBars(hits, 0, 1, { barMs: BAR });
    const [first, second] = bar!.up![0]!.chords;
    expect(first!.notes).toHaveLength(1);
    expect(first!.notes[0]).toMatchObject({ accent: true, ghost: false });
    expect(second!.notes[0]).toMatchObject({ accent: false, ghost: true });
    expect(bar!.up![1]!.chords[0]!.notes[0]).toMatchObject({ accent: false, ghost: false });
  });

  test('evenly loud playing has no accents, however hard; evenly soft playing has no ghosts', () => {
    expect(dynamics([127, 127, 126])).toEqual({ accent: 143, ghost: 70 });
    const loud = layoutBars([hit(0, 'kick', 127), hit(4, 'kick', 127)], 0, 1, { barMs: BAR });
    expect(loud[0]!.down![0]!.chords[0]!.notes[0]!.accent).toBe(false);
    expect(dynamics([30, 30, 32]).ghost).toBe(0);
    expect(dynamics([])).toEqual({ accent: 128, ghost: -1 });
  });

  test('voices written the same way at one slot print once', () => {
    const [bar] = layoutBars([hit(0, 'snare.center'), hit(0, 'snare.edge')], 0, 1, { barMs: BAR });
    expect(bar!.up![0]!.chords[0]!.notes).toHaveLength(1);
  });

  test('choke-only voices are not written', () => {
    const [bar] = layoutBars([hit(0, 'crash.leftChoke')], 0, 1, { barMs: BAR });
    expect(bar!.up).toBeNull();
  });

  test('legend lists the voices in view, top of the staff first', () => {
    const bars = layoutBars([hit(0, 'kick'), hit(0, 'crash.left'), hit(4, 'snare.center')], 0, 1, {
      barMs: BAR,
    });
    expect(voicesIn(bars)).toEqual(['crash.left', 'snare.center', 'kick']);
  });

  test('a free-length loop is written as the nearest whole number of bars', () => {
    expect(loopBars(3900, BAR)).toBe(2);
    expect(loopBars(700, BAR)).toBe(1);
    expect(loopBars(8100, BAR)).toBe(4);
  });
});
