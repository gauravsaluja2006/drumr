import type { ReactNode } from 'react';
import { ledgerSteps, type Head, type NoteGroup } from '@/notation/drumStaff';
import { flagCount, SLOTS_PER_BEAT } from '@/notation/rhythm';
import { SLOTS_PER_BAR, type BarLayout, type Chord, type VoiceBeat } from '@/notation/transcribe';

/** Staff geometry in viewBox units (docs/03-DESIGN.md §4.12). */
const STEP = 5; // half a line spacing
const BOTTOM = 100; // y of the bottom line
const STEM = 30;
const SLOT_W = 20;
const BAR_PAD = 14;
export const BAR_W = BAR_PAD + SLOTS_PER_BAR * SLOT_W;
export const LEAD_W = 44; // clef and time signature
export const STAFF_H = 140;
const HEAD_RX = 5.6;

const y = (step: number) => BOTTOM - step * STEP;
const GROUP_VAR: Record<NoteGroup, string> = {
  kick: 'var(--group-kick)',
  snare: 'var(--group-snare)',
  toms: 'var(--group-toms)',
  hihat: 'var(--group-hihat)',
  cymbals: 'var(--group-cymbals)',
  perc: 'var(--group-perc)',
};

export function NoteHead({ head, x, cy, color }: { head: Head; x: number; cy: number; color: string }) {
  const d = 4.4;
  switch (head) {
    case 'x':
      return (
        <path
          d={`M${x - d},${cy - d}L${x + d},${cy + d}M${x - d},${cy + d}L${x + d},${cy - d}`}
          stroke={color}
          strokeWidth={1.8}
        />
      );
    case 'circleX':
      return (
        <g stroke={color} strokeWidth={1.4} fill="none">
          <circle cx={x} cy={cy} r={5.6} />
          <path
            d={`M${x - 3.6},${cy - 3.6}L${x + 3.6},${cy + 3.6}M${x - 3.6},${cy + 3.6}L${x + 3.6},${cy - 3.6}`}
          />
        </g>
      );
    case 'diamond':
      return (
        <path
          d={`M${x - HEAD_RX},${cy}L${x},${cy - 5}L${x + HEAD_RX},${cy}L${x},${cy + 5}Z`}
          stroke={color}
          strokeWidth={1.6}
          fill="none"
        />
      );
    case 'triangle':
      return (
        <path d={`M${x - HEAD_RX},${cy + 4.5}L${x},${cy - 5}L${x + HEAD_RX},${cy + 4.5}Z`} fill={color} />
      );
    case 'slash':
      return (
        <g>
          <ellipse cx={x} cy={cy} rx={HEAD_RX} ry={4.2} transform={`rotate(-20 ${x} ${cy})`} fill={color} />
          <path d={`M${x - 8},${cy + 6}L${x + 8},${cy - 6}`} stroke={color} strokeWidth={1.4} />
        </g>
      );
    default:
      return (
        <ellipse cx={x} cy={cy} rx={HEAD_RX} ry={4.2} transform={`rotate(-20 ${x} ${cy})`} fill={color} />
      );
  }
}

/** Rest of `length` sixteenths (4 = quarter) centred on `cx`, sitting around `cy`. */
function Rest({ length, cx, cy }: { length: number; cx: number; cy: number }) {
  const ink = 'var(--fg-1)';
  if (length === 4)
    return (
      <path
        d={`M${cx - 2},${cy - 13}l5,6l-4,5l5,6c-4,-2 -7,0 -3,5c-7,-4 -5,-8 0,-7l-5,-6l4,-5z`}
        fill={ink}
        stroke={ink}
        strokeWidth={0.8}
        strokeLinejoin="round"
      />
    );
  // Eighth rest has one hook, sixteenth two; a dotted eighth rest gets a dot.
  const hooks = length === 1 ? 2 : 1;
  const parts: ReactNode[] = [];
  for (let i = 0; i < hooks; i++) {
    const hy = cy - 6 + i * 7;
    parts.push(<circle key={`h${i}`} cx={cx - 2.5 - i * 1.5} cy={hy} r={2.2} fill={ink} />);
    parts.push(
      <path
        key={`c${i}`}
        d={`M${cx - 2.5 - i * 1.5},${hy + 1}q4,1 6,-3`}
        stroke={ink}
        strokeWidth={1.3}
        fill="none"
      />,
    );
  }
  return (
    <g>
      {parts}
      <path
        d={`M${cx + 3.5},${cy - 8}L${cx - 1.5 - (hooks - 1) * 2},${cy + 9 + (hooks - 1) * 3}`}
        stroke={ink}
        strokeWidth={1.4}
      />
      {length === 3 && <circle cx={cx + 7} cy={cy - 2} r={1.4} fill={ink} />}
    </g>
  );
}

interface Placed {
  x: number;
  chord: Chord;
  /** Stem end (beam) y. */
  end: number;
  stemX: number;
  length: number;
}

function placeBeat(beat: VoiceBeat, x0: number, up: boolean): Placed[] {
  const placed = beat.chords.map((chord, i) => {
    const steps = chord.notes.map((n) => n.staff.step);
    const tip = up ? y(Math.max(...steps)) - STEM : y(Math.min(...steps)) + STEM;
    const x = x0 + BAR_PAD + chord.slot * SLOT_W;
    return {
      x,
      chord,
      end: tip,
      stemX: up ? x + HEAD_RX - 0.6 : x - HEAD_RX + 0.6,
      length: beat.rhythm.notes[i]!.length,
    };
  });
  // Beamed notes share one flat beam at the most extreme stem end.
  if (beat.rhythm.beamed) {
    const end = up ? Math.min(...placed.map((p) => p.end)) : Math.max(...placed.map((p) => p.end));
    for (const p of placed) p.end = end;
  }
  return placed;
}

function VoiceLayer({ beats, x0, up }: { beats: VoiceBeat[]; x0: number; up: boolean }) {
  const ink = 'var(--fg-1)';
  const out: ReactNode[] = [];
  const dir = up ? 1 : -1; // beams stack toward the heads
  beats.forEach((beat, b) => {
    const restY = up ? y(6) : y(1);
    const { rhythm } = beat;
    if (rhythm.rest) {
      const cx =
        x0 + BAR_PAD + (b * SLOTS_PER_BEAT + (rhythm.rest === 4 ? 1.5 : (rhythm.rest - 1) / 2)) * SLOT_W;
      out.push(<Rest key={`r${b}`} length={rhythm.rest} cx={cx} cy={restY} />);
    }
    const placed = placeBeat(beat, x0, up);
    placed.forEach((p, i) => {
      const { chord } = p;
      const steps = chord.notes.map((n) => n.staff.step);
      const root = up ? y(Math.min(...steps)) : y(Math.max(...steps));
      const key = `${b}-${i}`;
      // Stem.
      out.push(
        <line
          key={`s${key}`}
          x1={p.stemX}
          x2={p.stemX}
          y1={root}
          y2={p.end}
          stroke={ink}
          strokeWidth={1.3}
        />,
      );
      // Heads, ledger lines, ghosts, dots. A second (adjacent step) goes to the other side of the stem.
      let prevStep = -99;
      let prevShifted = false;
      chord.notes.forEach((n, k) => {
        const shifted = up && n.staff.step - prevStep === 1 && !prevShifted;
        prevShifted = shifted;
        prevStep = n.staff.step;
        const hx = shifted ? p.x + HEAD_RX * 2 - 1 : p.x;
        const cy = y(n.staff.step);
        for (const l of ledgerSteps(n.staff.step))
          out.push(
            <line
              key={`l${key}-${k}-${l}`}
              x1={hx - 9}
              x2={hx + 9}
              y1={y(l)}
              y2={y(l)}
              stroke={ink}
              strokeWidth={1}
            />,
          );
        out.push(
          <NoteHead
            key={`n${key}-${k}`}
            head={n.staff.head}
            x={hx}
            cy={cy}
            color={GROUP_VAR[n.staff.group]}
          />,
        );
        if (n.ghost)
          out.push(
            <text key={`g${key}-${k}`} x={hx} y={cy + 3.6} textAnchor="middle" fontSize={11} fill={ink}>
              {'( )'}
            </text>,
          );
        if (p.length === 3) {
          const dotY = n.staff.step % 2 === 0 ? cy - STEP : cy;
          out.push(<circle key={`d${key}-${k}`} cx={hx + 10} cy={dotY} r={1.5} fill={ink} />);
        }
      });
      // Marks beyond the stem end: hi-hat openness, then accent.
      let markY = p.end - dir * 8;
      const open = chord.notes.find((n) => n.staff.mark);
      if (open && up) {
        out.push(
          <circle key={`o${key}`} cx={p.x} cy={markY} r={3.2} stroke={ink} strokeWidth={1.2} fill="none" />,
        );
        if (open.staff.mark === 'half')
          out.push(
            <line
              key={`os${key}`}
              x1={p.x - 4.5}
              x2={p.x + 4.5}
              y1={markY + 4.5}
              y2={markY - 4.5}
              stroke={ink}
              strokeWidth={1.2}
            />,
          );
        markY -= 10;
      }
      if (chord.notes.some((n) => n.accent))
        out.push(
          <path
            key={`a${key}`}
            d={`M${p.x - 5},${markY - 3}L${p.x + 5},${markY}L${p.x - 5},${markY + 3}`}
            stroke={ink}
            strokeWidth={1.3}
            fill="none"
          />,
        );
      // Flags on a lone note shorter than a quarter.
      if (!rhythm.beamed)
        for (let f = 0; f < flagCount(p.length as 1 | 2 | 3 | 4); f++) {
          const fy = p.end + dir * f * 7;
          out.push(
            <path
              key={`f${key}-${f}`}
              d={`M${p.stemX},${fy}q1,${dir * 7} 8,${dir * 10}q3,${dir * 3} 1,${dir * 9}`}
              stroke={ink}
              strokeWidth={1.4}
              fill="none"
            />,
          );
        }
    });
    if (rhythm.beamed && placed.length > 1) {
      const first = placed[0]!;
      const last = placed.at(-1)!;
      const beam = (x1: number, x2: number, by: number, k: string) =>
        out.push(
          <rect
            key={k}
            x={Math.min(x1, x2)}
            y={up ? by : by - 4.5}
            width={Math.abs(x2 - x1) + 1.3}
            height={4.5}
            fill={ink}
          />,
        );
      beam(first.stemX - 0.65, last.stemX - 0.65, first.end, `b${b}`);
      for (const s of rhythm.secondary) {
        const by = first.end + dir * 7;
        const a = placed[s.from]!;
        if (s.dir) {
          const stub = s.dir === 'right' ? 7 : -7;
          beam(a.stemX - 0.65, a.stemX - 0.65 + stub, by, `b${b}-${s.from}`);
        } else beam(a.stemX - 0.65, placed[s.to]!.stemX - 0.65, by, `b${b}-${s.from}`);
      }
    }
  });
  return <g>{out}</g>;
}

/** One line of drum notation: clef, 4/4, bars (numbered from 1), noteheads in group colours. */
export function Staff({ bars, barsPerLine }: { bars: BarLayout[]; barsPerLine: number }) {
  const width = LEAD_W + barsPerLine * BAR_W + 2;
  const line = 'var(--fg-2)';
  return (
    <svg viewBox={`0 0 ${width} ${STAFF_H}`} className="block h-auto w-full" aria-hidden="true">
      {[0, 2, 4, 6, 8].map((s) => (
        <line
          key={s}
          x1={4}
          x2={LEAD_W + bars.length * BAR_W}
          y1={y(s)}
          y2={y(s)}
          stroke={line}
          strokeWidth={1}
        />
      ))}
      {/* Percussion clef and time signature. */}
      <rect x={10} y={y(6)} width={3.5} height={STEP * 4} fill="var(--fg-1)" />
      <rect x={17} y={y(6)} width={3.5} height={STEP * 4} fill="var(--fg-1)" />
      <g fill="var(--fg-1)" fontSize={19} fontWeight={700} textAnchor="middle" fontFamily="var(--font-ui)">
        <text x={33} y={y(4) - 1.5}>
          4
        </text>
        <text x={33} y={y(0) - 1.5}>
          4
        </text>
      </g>
      {bars.map((bar, i) => {
        const x0 = LEAD_W + i * BAR_W;
        return (
          <g key={bar.index} data-bar={bar.index + 1}>
            <text x={x0 + 3} y={y(8) - 26} fontSize={9} fill="var(--fg-2)" fontFamily="var(--font-mono)">
              {bar.index + 1}
            </text>
            <line x1={x0 + BAR_W} x2={x0 + BAR_W} y1={y(8)} y2={y(0)} stroke={line} strokeWidth={1.2} />
            {!bar.up && !bar.down && (
              <rect x={x0 + BAR_W / 2 - 6} y={y(6)} width={12} height={STEP} fill="var(--fg-1)" />
            )}
            {bar.up && <VoiceLayer beats={bar.up} x0={x0} up />}
            {bar.down && <VoiceLayer beats={bar.down} x0={x0} up={false} />}
          </g>
        );
      })}
    </svg>
  );
}

/** x of a position `bars` (fractional) into the line. */
export const playheadX = (bars: number) => {
  const whole = Math.floor(bars);
  return LEAD_W + whole * BAR_W + BAR_PAD + (bars - whole) * SLOTS_PER_BAR * SLOT_W;
};
