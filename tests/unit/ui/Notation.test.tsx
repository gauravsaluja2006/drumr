import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { Notation } from '@/ui/Notation/Notation';
import { NoteHead, Staff } from '@/ui/Notation/Staff';
import { hitPad } from '@/app/controller';
import { installLooper, loopClear, loopMain } from '@/app/looper';
import { clearNotation } from '@/app/notation';
import { setRuntime } from '@/app/runtime';
import { DEFAULT_ROTATION } from '@/kits/rotation';
import { layoutBars, type NotationHit } from '@/notation/transcribe';
import type { Head } from '@/notation/drumStaff';
import { useKitStore } from '@/state/useKitStore';
import { useMappingStore } from '@/state/useMappingStore';
import { useSettingsStore } from '@/state/useSettingsStore';
import { installFakeRuntime } from '../fakes/runtime';

const initialKit = useKitStore.getState();
let uninstallLooper: () => void;

beforeEach(async () => {
  localStorage.clear();
  useKitStore.setState(initialKit, true);
  useMappingStore.getState().setPreset('maschine-logic');
  useSettingsStore.setState({ rotation: DEFAULT_ROTATION, loopLength: 'free' });
  installFakeRuntime();
  await useKitStore.getState().init();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance'] });
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => setTimeout(() => cb(0), 16));
  vi.stubGlobal('cancelAnimationFrame', (id: number) => clearTimeout(id));
  uninstallLooper = installLooper();
  clearNotation();
});
afterEach(() => {
  loopClear();
  uninstallLooper();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  setRuntime(null);
});

const tick = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

describe('Notation panel', () => {
  test('writes live hits, names the drums in the legend, turns the page, and clears', async () => {
    render(<Notation />);
    expect(screen.getByTestId('notation-legend')).toHaveTextContent('Play to write it out');
    expect(screen.getByTestId('notation-mode')).toHaveTextContent('Live · bars 1–2');

    act(() => hitPad(12, 100, performance.now())); // kick
    await tick(500);
    act(() => hitPad(13, 100, performance.now())); // snare
    await tick(20);
    const staff = screen.getByTestId('notation-staff');
    expect(staff).toHaveAttribute('data-hits', '2');
    expect(screen.getByTestId('notation-legend')).toHaveTextContent(/Snare.*Kick/);
    expect(staff.querySelector('[data-bar="1"]')).not.toBeNull();

    // Keep playing into bar 3: the page turns to bars 3–4.
    for (let i = 0; i < 8; i++) {
      await tick(500);
      act(() => hitPad(13, 100, performance.now()));
    }
    await tick(20);
    expect(screen.getByTestId('notation-mode')).toHaveTextContent('Live · bars 3–4');
    expect(staff).toHaveAttribute('data-page', '1');

    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    await tick(20);
    expect(staff).toHaveAttribute('data-hits', '0');
  });

  test('the tempo field sets the shared tempo', () => {
    render(<Notation />);
    fireEvent.change(screen.getByLabelText('Tempo'), { target: { value: '90' } });
    expect(useSettingsStore.getState().rotation.bpm).toBe(90);
    fireEvent.change(screen.getByLabelText('Tempo'), { target: { value: '5' } }); // out of range: ignored
    expect(useSettingsStore.getState().rotation.bpm).toBe(90);
  });

  test('a playing loop is written as the loop', async () => {
    render(<Notation />);
    act(() => loopMain());
    act(() => hitPad(12, 100, performance.now()));
    await tick(1_000);
    act(() => hitPad(13, 100, performance.now()));
    await tick(1_000);
    act(() => loopMain()); // close: 2 s = 1 bar at 120 BPM
    await tick(40);
    expect(screen.getByTestId('notation-mode')).toHaveTextContent('Loop · 1 bar');
    expect(screen.getByTestId('notation-staff')).toHaveAttribute('data-hits', '2');
    expect(screen.queryByRole('button', { name: 'Clear' })).toBeNull();
  });
});

describe('Staff drawing', () => {
  test('draws every notehead shape, rests, flags, beams, marks and ledger lines', () => {
    const at = (s: number, voice: NotationHit['voice'], velocity = 100): NotationHit => ({
      t: s * 125,
      voice,
      velocity,
    });
    const hits: NotationHit[] = [
      at(0, 'crash.left', 127),
      at(0, 'kick'),
      at(1, 'hihat.open'),
      at(2, 'hihat.half'),
      at(3, 'snare.center', 20),
      at(6, 'ride.bell'),
      at(9, 'cowbell'),
      at(11, 'snare.rimshot'),
      at(12, 'china'),
      at(12, 'tom.high'),
      at(12, 'tom.highMid'),
      at(15, 'hihat.pedal'),
      at(20, 'snare.sidestick'),
    ];
    const bars = layoutBars(hits, 0, 3, { barMs: 2000 });
    const { container } = render(<Staff bars={bars} barsPerLine={3} />);
    expect(container.querySelectorAll('[data-bar]')).toHaveLength(3);
    expect(container.querySelectorAll('ellipse').length).toBeGreaterThan(0);
    expect(container.querySelectorAll('rect').length).toBeGreaterThan(2); // clef, beams, whole rest
    for (const head of ['normal', 'x', 'circleX', 'diamond', 'triangle', 'slash'] as Head[]) {
      const { container: c } = render(
        <svg>
          <NoteHead head={head} x={8} cy={8} color="red" />
        </svg>,
      );
      expect(c.querySelector('svg')!.innerHTML).not.toBe('');
    }
  });
});
