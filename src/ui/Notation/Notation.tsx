import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  clearNotation,
  installNotation,
  liveNotationHits,
  loopNotationHits,
  useNotationStore,
} from '@/app/notation';
import { looper, useLoopStore } from '@/app/looper';
import { tapRotationTempo } from '@/app/rotation';
import { barMs, MAX_BPM, MIN_BPM } from '@/kits/rotation';
import { STAFF } from '@/notation/drumStaff';
import { layoutBars, loopBars, slotOf, SLOTS_PER_BAR, voicesIn } from '@/notation/transcribe';
import { voiceLabel } from '@/mapping/voices';
import { useKitStore } from '@/state/useKitStore';
import { useMediaQuery } from '@/app/media';
import { useSettingsStore } from '@/state/useSettingsStore';
import { LEAD_W, BAR_W, NoteHead, playheadX, Staff, STAFF_H } from './Staff';

/** Bars per line: two, or one on phones so the notes stay readable. */
const WIDE = '(min-width: 640px)';
/** After this much silence (in bars) the playhead stops and the page of the last hit stays up. */
const PLAYHEAD_BARS = 1;

const running = (phase: string) => phase === 'playing' || phase === 'overdub';

/**
 * Drum notation of what is being played (docs/03-DESIGN.md §4.12): two bars of 4/4 at the app
 * tempo, hits snapped to sixteenths, a page turn every two bars. A playing loop is written as the
 * loop itself, so the staff holds still and a playhead runs over it.
 */
export function Notation() {
  useEffect(() => installNotation(), []);
  const live = useNotationStore();
  const loop = useLoopStore();
  const bpm = useSettingsStore((s) => s.rotation.bpm);
  const setRotation = useSettingsStore((s) => s.setRotation);
  const available = useKitStore((s) => s.available);
  const bpmId = useId();
  const barsPerLine = useMediaQuery(WIDE, true) ? 2 : 1;

  const loopMode =
    loop.length > 0 && (running(loop.phase) || (loop.phase === 'stopped' && live.origin === null));
  const bar = barMs(bpm);
  const loopBarCount = loopMode ? loopBars(loop.length, bar) : 0;
  const lineBarMs = loopMode ? loop.length / loopBarCount : bar;

  // `loop.events` and `loop.layers` change when an overdub adds or undo removes hits.
  const hits = useMemo(
    () => (loopMode ? loopNotationHits() : liveNotationHits(live)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [loopMode, live, loop.events, loop.layers, loop.length, available],
  );

  const [page, setPage] = useState(0);
  const head = useRef<SVGLineElement>(null);

  // Playhead and page turns, drawn per frame only while something is playing.
  useEffect(() => {
    let frame = 0;
    const draw = () => {
      frame = 0;
      const now = performance.now();
      let pos: number | null = null; // bars from bar 1
      if (loopMode) {
        if (running(looper.phase)) pos = looper.position(now) / lineBarMs;
      } else {
        const s = useNotationStore.getState();
        if (s.origin !== null && now - s.last <= PLAYHEAD_BARS * bar) pos = (now - s.origin) / bar;
      }
      let p = 0;
      if (pos !== null) p = Math.floor(pos / barsPerLine);
      else if (!loopMode) {
        const s = useNotationStore.getState();
        if (s.origin !== null) p = Math.floor(slotOf(s.last - s.origin, bar) / (SLOTS_PER_BAR * barsPerLine));
      }
      setPage(p);
      const el = head.current;
      if (el) {
        if (pos === null) el.setAttribute('visibility', 'hidden');
        else {
          const x = playheadX(pos - p * barsPerLine).toFixed(1);
          el.setAttribute('x1', x);
          el.setAttribute('x2', x);
          el.setAttribute('visibility', 'visible');
        }
      }
      if (pos !== null) frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [loopMode, loop.phase, loop.start, live.last, lineBarMs, bar, barsPerLine]);

  const pageCount = loopMode ? Math.ceil(loopBarCount / barsPerLine) : Infinity;
  const shownPage = Math.min(page, pageCount - 1);
  const first = shownPage * barsPerLine;
  const count = loopMode ? Math.min(barsPerLine, loopBarCount - first) : barsPerLine;
  const bars = useMemo(
    () =>
      layoutBars(hits, first, count, {
        barMs: lineBarMs,
        wrapSlots: loopMode ? loopBarCount * SLOTS_PER_BAR : undefined,
      }),
    [hits, first, count, lineBarMs, loopMode, loopBarCount],
  );
  const legend = useMemo(() => voicesIn(bars), [bars]);
  const width = LEAD_W + barsPerLine * BAR_W + 2;

  return (
    <section aria-label="Notation" className="w-full rounded-l border border-line bg-bg-1 px-4 pt-3 pb-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-xs">
        <h2 className="font-semibold tracking-wider text-fg-2 uppercase">Notation</h2>
        <span className="font-mono text-fg-2" data-testid="notation-mode">
          {loopMode
            ? `Loop · ${loopBarCount} ${loopBarCount === 1 ? 'bar' : 'bars'}${pageCount > 1 ? ` · line ${shownPage + 1}/${pageCount}` : ''}`
            : barsPerLine === 1
              ? `Live · bar ${first + 1}`
              : `Live · bars ${first + 1}–${first + barsPerLine}`}
        </span>
        <div className="ml-auto flex items-center gap-2">
          <label htmlFor={bpmId} className="text-fg-2">
            Tempo
          </label>
          <input
            id={bpmId}
            type="number"
            min={MIN_BPM}
            max={MAX_BPM}
            value={bpm}
            onChange={(e) => {
              const v = Number(e.target.value);
              if (v >= MIN_BPM && v <= MAX_BPM) setRotation({ bpm: v });
            }}
            className="w-16 rounded-s border border-line bg-bg-2 px-2 py-1 font-mono text-fg-0"
          />
          <button
            type="button"
            onClick={() => tapRotationTempo()}
            title="Tap the beat to set the tempo the staff counts in"
            className="rounded-m border border-line px-2.5 py-1 text-fg-1 hover:bg-bg-3 hover:text-fg-0"
          >
            Tap
          </button>
          {!loopMode && (
            <button
              type="button"
              onClick={clearNotation}
              disabled={live.origin === null}
              className="rounded-m border border-line px-2.5 py-1 text-fg-1 hover:bg-bg-3 hover:text-fg-0 disabled:opacity-50"
            >
              Clear
            </button>
          )}
        </div>
      </div>
      <div
        className="relative mt-1"
        data-testid="notation-staff"
        data-page={shownPage}
        data-hits={hits.length}
      >
        <Staff bars={bars} barsPerLine={barsPerLine} />
        <svg
          viewBox={`0 0 ${width} ${STAFF_H}`}
          className="pointer-events-none absolute inset-0 h-full w-full"
          aria-hidden="true"
        >
          <line ref={head} y1={30} y2={120} stroke="var(--accent)" strokeWidth={1.5} visibility="hidden" />
        </svg>
      </div>
      <div
        className="flex min-h-6 flex-wrap items-center gap-x-4 gap-y-1 text-xs text-fg-1"
        data-testid="notation-legend"
      >
        {legend.length === 0 ? (
          <span className="text-fg-2">
            {loopMode
              ? 'This loop has no hits yet.'
              : live.origin !== null
                ? ''
                : `Play to write it out. Your first hit is bar 1, beat 1; hits snap to sixteenths at ${bpm} BPM.`}
          </span>
        ) : (
          legend.map((v) => {
            const s = STAFF[v];
            if (!s) return null;
            return (
              <span key={v} className="flex items-center gap-1.5">
                <svg viewBox="0 0 16 16" className="size-3.5" aria-hidden="true">
                  <NoteHead head={s.head} x={8} cy={8} color={`var(--group-${s.group})`} />
                </svg>
                {voiceLabel(v)}
              </span>
            );
          })
        )}
      </div>
    </section>
  );
}
