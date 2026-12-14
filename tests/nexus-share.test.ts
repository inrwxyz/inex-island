import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bus } from '../src/js/core/bus.js';
import { appState } from '../src/js/core/state.js';
import {
  handleNexusSharePayload,
  initNexusShare,
  resetNexusShareState,
} from '../src/js/features/file-transfer/nexus-share.js';

type Listener = (ev: { payload?: unknown }) => void;

interface FakeEl {
  id: string;
  classList: {
    add: (...xs: string[]) => void;
    remove: (...xs: string[]) => void;
    contains: (x: string) => boolean;
    toggle: (x: string, force?: boolean) => boolean;
  };
  addEventListener: (ev: string, fn: () => void) => void;
  click: () => void;
}

function makeFakeElement(byId: Record<string, FakeEl>, id = ''): FakeEl {
  const classes = new Set<string>();
  const handlers = new Map<string, Array<() => void>>();
  const el: FakeEl = {
    id,
    classList: {
      add: (...xs: string[]) => xs.forEach((x) => classes.add(x)),
      remove: (...xs: string[]) => xs.forEach((x) => classes.delete(x)),
      contains: (x: string) => classes.has(x),
      toggle: (x: string, force?: boolean) => {
        const next = force !== undefined ? force : !classes.has(x);
        if (next) classes.add(x);
        else classes.delete(x);
        return next;
      },
    },
    addEventListener(ev: string, fn: () => void) {
      const list = handlers.get(ev) ?? [];
      list.push(fn);
      handlers.set(ev, list);
    },
    click() {
      (handlers.get('click') ?? []).forEach((fn) => fn());
    },
  };
  if (id) byId[id] = el;
  return el;
}

describe('Nexus Share pipe animation without expanded done card', () => {
  const listeners = new Map<string, Listener>();
  let byId: Record<string, FakeEl>;
  let islandEl: FakeEl;

  beforeEach(() => {
    vi.useFakeTimers();
    listeners.clear();
    byId = {};

    appState.currentView = 'view-compact';
    appState.transferring = false;

    islandEl = makeFakeElement(byId, 'island');
    islandEl.classList.add('island', 'state-compact', 'smart-hidden');
    makeFakeElement(byId, 'c-transfer-cancel-btn');

    vi.spyOn(document, 'getElementById').mockImplementation((id: string) => (byId[id] ?? null) as unknown as HTMLElement | null);

    (window as unknown as { __TAURI__?: unknown }).__TAURI__ = {
      core: { invoke: vi.fn().mockResolvedValue(undefined) },
      event: {
        listen: vi.fn((name: string, fn: Listener) => {
          listeners.set(name, fn);
          return Promise.resolve(() => listeners.delete(name));
        }),
      },
    };

    initNexusShare();
  });

  afterEach(() => {
    resetNexusShareState();
    vi.useRealTimers();
    vi.restoreAllMocks();
    delete (window as unknown as { __TAURI__?: unknown }).__TAURI__;
  });

  it('runs compact receiving and progress animations and finishes cleanly without mounting a details card', () => {
    const started: unknown[] = [];
    const progress: unknown[] = [];
    const finished: unknown[] = [];
    const sounds: unknown[] = [];
    const offStart = bus.on('transfer:start', (p) => started.push(p));
    const offProg = bus.on('transfer:progress', (p) => progress.push(p));
    const offFin = bus.on('transfer:finish', (p) => finished.push(p));
    const offSnd = bus.on('sound:play', (p) => sounds.push(p));

    listeners.get('nexus-share')?.({
      payload: JSON.stringify({
        event: 'nexus_share',
        action: 'share_start',
        status: 'share_rx',
        dir: 'rx',
        device: 'RMX5070',
        name: 'vacation_4k.mp4',
        count: 1,
        total_bytes: 50_960_793,
        ts: 1000,
      }),
    });

    expect(islandEl.classList.contains('smart-hidden')).toBe(false);
    expect(appState.xferDir).toBe('recv');
    expect(started).toEqual([
      { dir: 'recv', name: 'vacation_4k.mp4', sender: 'RMX5070', pulse: true, nexus: true },
    ]);

    handleNexusSharePayload({
      event: 'nexus_share',
      action: 'share_progress',
      dir: 'rx',
      name: 'vacation_4k.mp4',
      pct: 52,
      mbps: 68.4,
      ts: 1200,
    });
    expect(progress[progress.length - 1]).toEqual({
      pct: 52,
      speed: '68.4 MB/s',
      name: 'vacation_4k.mp4',
    });

    handleNexusSharePayload({
      event: 'nexus_share',
      action: 'share_done',
      dir: 'rx',
      device: 'RMX5070',
      name: 'vacation_4k.mp4',
      saved_path: String.raw`D:\Downloads\Nexus Share\vacation_4k.mp4`,
      save_dir: String.raw`D:\Downloads\Nexus Share`,
      size_bytes: 50_960_793,
      count: 1,
      mbps: 68.4,
      ts: 1300,
    });

    const progCountAfterDone = progress.length;
    handleNexusSharePayload({
      event: 'nexus_share',
      action: 'share_progress',
      dir: 'rx',
      name: 'vacation_4k.mp4',
      pct: 99,
      mbps: 60.0,
      ts: 1310,
    });
    expect(progress.length).toBe(progCountAfterDone);

    vi.advanceTimersByTime(1500);
    expect(finished).toEqual([{ ok: true }]);
    expect(sounds).toEqual([{ category: 'transfer', kind: 'transfer' }]);
    expect(byId['nexus-share-done-card']).toBeUndefined();
    expect(islandEl.classList.contains('anim-done-card-open')).toBe(false);

    offStart();
    offProg();
    offFin();
    offSnd();
  });

  it('supports rapid share_done without prior share_start for send transfers', () => {
    const started: unknown[] = [];
    const finished: unknown[] = [];
    const offStart = bus.on('transfer:start', (p) => started.push(p));
    const offFin = bus.on('transfer:finish', (p) => finished.push(p));

    handleNexusSharePayload({
      event: 'nexus_share',
      action: 'share_done',
      dir: 'tx',
      device: 'RMX5070',
      name: 'notes.txt',
      mbps: 32.0,
      ts: 2000,
    });

    expect(started).toEqual([
      { dir: 'send', name: 'notes.txt', sender: 'RMX5070', pulse: false, nexus: true },
    ]);
    vi.advanceTimersByTime(450);
    expect(finished).toEqual([{ ok: true }]);

    offStart();
    offFin();
  });

  it('emits failure finish and warning toast on share_fail', () => {
    const finished: unknown[] = [];
    const toasts: unknown[] = [];
    const offFin = bus.on('transfer:finish', (p) => finished.push(p));
    const offToast = bus.on('toast:show', (p) => toasts.push(p));

    handleNexusSharePayload({
      event: 'nexus_share',
      action: 'share_start',
      dir: 'tx',
      name: 'deck.zip',
      ts: 3000,
    });
    handleNexusSharePayload({
      event: 'nexus_share',
      action: 'share_fail',
      dir: 'tx',
      text: 'Connection lost',
      ts: 3100,
    });

    expect(finished).toEqual([{ ok: false }]);
    expect(toasts).toEqual([{ icon: 'warn', title: 'Connection lost', ms: 2400 }]);
    offFin();
    offToast();
  });
});
