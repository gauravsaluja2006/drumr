import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { handleMidi, hihat, hitPad } from '@/app/controller';
import { installLooper, loopClear, loopMain, loopStopPlay } from '@/app/looper';
import {
  clearNotation,
  installNotation,
  liveNotationHits,
  loopNotationHits,
  useNotationStore,
} from '@/app/notation';
import { setRuntime } from '@/app/runtime';
import { DEFAULT_ROTATION } from '@/kits/rotation';
import { useKitStore } from '@/state/useKitStore';
import { useMappingStore } from '@/state/useMappingStore';
import { useSettingsStore } from '@/state/useSettingsStore';
import { installFakeRuntime } from '../fakes/runtime';

const initialKit = useKitStore.getState();
const KICK = 12;
const SNARE = 13;
const HH_CC = 11; // Maschine layout "HH Open": the CC-controlled hi-hat
const pedal = (value: number) =>
  handleMidi({ type: 'cc', channel: 1, controller: 1, value }, performance.now());
let uninstall: (() => void)[] = [];

beforeEach(async () => {
  localStorage.clear();
  useKitStore.setState(initialKit, true);
  useMappingStore.getState().setPreset('maschine-logic');
  useSettingsStore.setState({ rotation: DEFAULT_ROTATION, loopLength: 'free' });
  hihat.value = null;
  installFakeRuntime();
  await useKitStore.getState().init();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance'] });
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => setTimeout(() => cb(0), 0));
  vi.stubGlobal('cancelAnimationFrame', (id: number) => clearTimeout(id));
  uninstall = [installLooper(), installNotation()];
  clearNotation();
});
afterEach(() => {
  loopClear();
  for (const u of uninstall) u();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  setRuntime(null);
});

const written = () =>
  liveNotationHits(useNotationStore.getState()).map((h) => `${h.voice}@${Math.round(h.t)}`);

describe('notation runtime', () => {
  test('the first hit is bar 1 beat 1; hits reach the store on the next frame', async () => {
    await vi.advanceTimersByTimeAsync(1_000);
    hitPad(KICK, 100, performance.now());
    expect(useNotationStore.getState().origin).toBeNull(); // not synchronously
    await vi.advanceTimersByTimeAsync(250);
    hitPad(SNARE, 100, performance.now());
    await vi.advanceTimersByTimeAsync(0);
    expect(written()).toEqual(['kick@0', 'snare.center@250']);
  });

  test('a pause of two bars starts a fresh passage', async () => {
    hitPad(KICK, 100, performance.now());
    await vi.advanceTimersByTimeAsync(4_100); // 2 bars at 120 BPM, and a bit
    hitPad(SNARE, 100, performance.now());
    await vi.advanceTimersByTimeAsync(0);
    expect(written()).toEqual(['snare.center@0']);
    clearNotation();
    expect(useNotationStore.getState().hits).toEqual([]);
  });

  test('the CC hi-hat is written as the openness it played', async () => {
    pedal(5); // closed
    hitPad(HH_CC, 100, performance.now());
    await vi.advanceTimersByTimeAsync(100);
    pedal(127); // open
    hitPad(HH_CC, 100, performance.now());
    await vi.advanceTimersByTimeAsync(0);
    expect(written()).toEqual(['hihat.closed@0', 'hihat.open@100']);
  });

  test('a playing loop is written from its own events, with the recorded pedal positions', async () => {
    loopMain(); // arm
    hitPad(KICK, 100, performance.now()); // starts the loop and a fresh passage
    pedal(5);
    await vi.advanceTimersByTimeAsync(500);
    hitPad(HH_CC, 100, performance.now());
    await vi.advanceTimersByTimeAsync(500);
    loopMain(); // close: 1 s, playing
    await vi.advanceTimersByTimeAsync(0);
    expect(useNotationStore.getState().hits).toEqual([]); // the live staff gives way to the loop
    await vi.advanceTimersByTimeAsync(2_000); // playback does not add live hits
    hitPad(SNARE, 100, performance.now()); // nor does playing along without overdubbing
    await vi.advanceTimersByTimeAsync(0);
    expect(useNotationStore.getState().hits).toEqual([]);
    expect(loopNotationHits().map((h) => `${h.voice}@${h.t}`)).toEqual(['kick@0', 'hihat.closed@500']);

    loopStopPlay(); // stopped: live playing is written again
    hitPad(SNARE, 100, performance.now());
    await vi.advanceTimersByTimeAsync(0);
    expect(written()).toEqual(['snare.center@0']);
  });
});
