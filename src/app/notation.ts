import { create } from 'zustand';
import { isVoice, type Voice } from '@/mapping/voices';
import { resolve } from '@/mapping/resolve';
import { HiHatState } from '@/engine/HiHat';
import { barMs } from '@/kits/rotation';
import type { NotationHit } from '@/notation/transcribe';
import { useKitStore } from '@/state/useKitStore';
import { useMappingStore } from '@/state/useMappingStore';
import { useSettingsStore } from '@/state/useSettingsStore';
import { onHit } from './controller';
import { looper, useLoopStore } from './looper';

/**
 * Notation runtime (docs/03-DESIGN.md §4.12). Live hits are kept with their performance.now()
 * time; the first hit after a pause is bar 1, beat 1. While a loop plays, the loop's own events
 * are written instead, so the staff shows the pattern rather than scrolling. Hits reach React on
 * the next animation frame only, never synchronously from the hit path (CLAUDE.md).
 */
export interface LiveHit {
  at: number;
  voice: Voice;
  velocity: number;
}

interface LiveTranscript {
  /** performance.now() of bar 1, beat 1; null before the first hit. */
  origin: number | null;
  /** Time of the latest hit. */
  last: number;
  hits: LiveHit[];
}

/** A pause this long (in bars) ends the passage: the next hit starts a fresh staff. */
export const PAUSE_BARS = 2;
const MAX_HITS = 1024;

export const useNotationStore = create<LiveTranscript>()(() => ({ origin: null, last: 0, hits: [] }));

let pending: LiveTranscript = useNotationStore.getState();
let frame = 0;
const publishSoon = () => {
  if (!frame)
    frame = requestAnimationFrame(() => {
      frame = 0;
      useNotationStore.setState(pending);
    });
};

/** A live hit, as notated: the CC hi-hat is written as the openness it actually played. */
export function liveHit(at: number, voice: Voice, articulationId: string | null, velocity: number): void {
  const written = voice === 'hihat.cc' && articulationId && isVoice(articulationId) ? articulationId : voice;
  const pause = PAUSE_BARS * barMs(useSettingsStore.getState().rotation.bpm);
  // A new loop recording starts its bar 1 on this hit, as does the first hit after a pause.
  // (The looper may hear this hit before or after us.)
  const loopStarted = looper.phase === 'armed' || (looper.phase === 'recording' && looper.start === at);
  if (pending.origin === null || at - pending.last > pause || loopStarted)
    pending = { origin: at, last: at, hits: [] };
  const hits = pending.hits.length >= MAX_HITS ? pending.hits.slice(-MAX_HITS / 2) : [...pending.hits];
  hits.push({ at, voice: written, velocity });
  pending = { ...pending, last: Math.max(pending.last, at), hits };
  publishSoon();
}

export function clearNotation(): void {
  pending = { origin: null, last: 0, hits: [] };
  cancelAnimationFrame(frame);
  frame = 0;
  useNotationStore.setState(pending);
}

const loopRunning = () => looper.phase === 'playing' || looper.phase === 'overdub';

let installed: (() => void) | null = null;

/** Starts listening to hits (while the staff is shown). Idempotent; returns the uninstall. */
export function installNotation(): () => void {
  if (installed) return installed;
  const offHit = onHit((hit) => {
    // A running loop is written from its own events (overdubs included), not from playback.
    if (hit.source === 'loop' || loopRunning()) return;
    liveHit(hit.time, hit.voice, hit.articulationId, hit.velocity);
  });
  // Live hits played over a stopped loop replace it on the staff until the loop plays again.
  const offLoop = useLoopStore.subscribe((s, prev) => {
    const running = (p: string) => p === 'playing' || p === 'overdub';
    if (running(s.phase) && !running(prev.phase)) clearNotation();
  });
  installed = () => {
    offHit();
    offLoop();
    installed = null;
  };
  return installed;
}

/** The live passage as notation hits (ms from its origin). */
export function liveNotationHits(t: LiveTranscript): NotationHit[] {
  const origin = t.origin;
  if (origin === null) return [];
  return t.hits.map((h) => ({ t: h.at - origin, voice: h.voice, velocity: h.velocity }));
}

/**
 * The loop's hits as notation hits. The CC hi-hat is resolved by replaying the recorded pedal
 * positions, so the staff shows the openness each hit had.
 */
export function loopNotationHits(): NotationHit[] {
  const kit = useKitStore.getState();
  const { invert } = useMappingStore.getState().mapping.hihat;
  const levels = (kit.manifest?.hihat?.openness ?? []).filter((l) => kit.available.has(l));
  const pedal = new HiHatState();
  const out: NotationHit[] = [];
  for (const e of looper.events) {
    if (e.kind === 'cc') {
      pedal.value = e.value;
      continue;
    }
    if (!isVoice(e.voice)) continue;
    let voice: Voice = e.voice;
    if (voice === 'hihat.cc') {
      const id = resolve(voice, {
        available: kit.available,
        hihatOpenness: levels,
        hihatLevel: pedal.level(invert, levels.length),
      });
      if (id && isVoice(id)) voice = id;
    }
    out.push({ t: e.t, voice, velocity: e.velocity });
  }
  return out;
}
