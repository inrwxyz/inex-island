import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULTS, save } from '../src/shared.js';
import {
  initBrightness,
  resetBrightnessTestState,
  setBrightUI,
  syncBrightTextAndApply
} from '../src/js/features/brightness/index.js';
import {
  wgRefreshScreenTime,
  wgStOn,
  wgStRings
} from '../src/js/features/widgets/index.js';

interface MockNode {
  value: string;
  textContent: string;
  innerHTML: string;
  dataset: Record<string, string>;
  parentElement: MockNode | null;
  styleProps: Map<string, string>;
  classes: Set<string>;
  listeners: Map<string, Array<(ev: unknown) => void>>;
  style: {
    setProperty: (k: string, v: string) => void;
    getPropertyValue: (k: string) => string;
  };
  classList: {
    add: (...c: string[]) => void;
    remove: (...c: string[]) => void;
    contains: (c: string) => boolean;
    toggle: (c: string, force?: boolean) => boolean;
  };
  addEventListener: (ev: string, fn: (ev: unknown) => void) => void;
  dispatch: (ev: string, payload?: Record<string, unknown>) => void;
}

function makeNode(parent: MockNode | null = null, value = ''): MockNode {
  const styleProps = new Map<string, string>();
  const classes = new Set<string>();
  const listeners = new Map<string, Array<(ev: unknown) => void>>();
  const node: MockNode = {
    value,
    textContent: '',
    innerHTML: '',
    dataset: {},
    parentElement: parent,
    styleProps,
    classes,
    listeners,
    style: {
      setProperty(k: string, v: string) {
        styleProps.set(k, v);
      },
      getPropertyValue(k: string) {
        return styleProps.get(k) ?? '';
      }
    },
    classList: {
      add(...cs: string[]) {
        cs.forEach((c) => classes.add(c));
      },
      remove(...cs: string[]) {
        cs.forEach((c) => classes.delete(c));
      },
      contains(c: string) {
        return classes.has(c);
      },
      toggle(c: string, force?: boolean) {
        if (force === true) classes.add(c);
        else if (force === false) classes.delete(c);
        else if (classes.has(c)) classes.delete(c);
        else classes.add(c);
        return classes.has(c);
      }
    },
    addEventListener(ev: string, fn: (ev: unknown) => void) {
      const list = listeners.get(ev) || [];
      list.push(fn);
      listeners.set(ev, list);
    },
    dispatch(ev: string, payload?: Record<string, unknown>) {
      for (const fn of listeners.get(ev) || []) {
        fn({ target: node, ...(payload || {}) });
      }
    }
  };
  return node;
}

type InvokeMock = (cmd: string, args?: Record<string, unknown>) => Promise<unknown>;

function setupTauri(invokeFn: InvokeMock): Map<string, (e: { payload: unknown }) => void> {
  const listeners = new Map<string, (e: { payload: unknown }) => void>();
  (window as unknown as { __TAURI__: unknown }).__TAURI__ = {
    core: { invoke: invokeFn },
    event: {
      listen: (name: string, cb: (e: { payload: unknown }) => void) => {
        listeners.set(name, cb);
        return Promise.resolve(() => {
          listeners.delete(name);
        });
      }
    }
  };
  return listeners;
}

describe('brightness slider & screen time off-state regression guards', () => {
  let winListeners: Map<string, Array<(ev: unknown) => void>>;

  beforeEach(() => {
    localStorage.clear();
    resetBrightnessTestState();
    winListeners = new Map();
    vi.spyOn(window, 'addEventListener').mockImplementation((ev: string, fn: unknown) => {
      const list = winListeners.get(ev) || [];
      list.push(fn as (ev: unknown) => void);
      winListeners.set(ev, list);
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('commits live brightness on input, updates --val on both sliders, and clears drag on blur', async () => {
    const nodes: Record<string, MockNode> = {
      'slider-bright': makeNode(null, '100'),
      'val-bright': makeNode(),
      'deck-slider-bright': makeNode(null, '100'),
      'deck-val-bright': makeNode()
    };
    vi.spyOn(document, 'getElementById').mockImplementation((id: string) => (nodes[id] as unknown as HTMLElement) || null);

    const calls: Array<{ cmd: string; level?: number }> = [];
    const tauriListeners = setupTauri(async (cmd, args) => {
      calls.push({ cmd, level: args?.level as number | undefined });
      if (cmd === 'get_system_brightness') return 60;
      return null;
    });

    initBrightness();
    await new Promise((r) => setTimeout(r, 0));

    const deckSlider = nodes['deck-slider-bright'];
    expect(deckSlider.value).toBe('60');
    expect(deckSlider.style.getPropertyValue('--val')).toBe('60%');

    // Dragging live input commits immediately without waiting for mouseup
    deckSlider.dispatch('pointerdown');
    expect(deckSlider.dataset.drag).toBe('1');
    deckSlider.value = '35';
    deckSlider.dispatch('input');
    expect(calls.some((c) => c.cmd === 'set_system_brightness' && c.level === 35)).toBe(true);
    expect(deckSlider.style.getPropertyValue('--val')).toBe('35%');

    // Releasing change for the same level deduplicates cleanly
    deckSlider.dispatch('change');
    expect(calls.filter((c) => c.cmd === 'set_system_brightness' && c.level === 35)).toHaveLength(1);

    // OS event while dragging does not overwrite dragged slider; blur releases lock
    setBrightUI(80);
    expect(deckSlider.value).toBe('35');
    for (const fn of winListeners.get('blur') || []) fn({});
    expect(deckSlider.dataset.drag).toBe('');

    tauriListeners.get('brightness-changed')?.({ payload: 0 });
    expect(deckSlider.value).toBe('0');
    expect(nodes['deck-val-bright'].textContent).toBe('0%');

    syncBrightTextAndApply(140, true);
    expect(calls.at(-1)).toEqual({ cmd: 'set_system_brightness', level: 100 });
  });

  it('shows Screen time is off immediately and ignores stale async results after disabling', async () => {
    const headSpan = makeNode();
    const totalEl = makeNode(headSpan, '');
    totalEl.textContent = '0m';
    const card = makeNode();
    const svg = makeNode();
    const list = makeNode();
    const tip = makeNode();
    const nodes: Record<string, MockNode> = {
      'wg-screentime': card,
      'wg-st-total': totalEl,
      'wg-st-svg': svg,
      'wg-st-list': list,
      'wg-st-tip': tip
    };
    vi.spyOn(document, 'getElementById').mockImplementation((id: string) => (nodes[id] as unknown as HTMLElement) || null);

    let resolvePending!: (val: unknown) => void;
    setupTauri((cmd) => {
      if (cmd === 'get_screen_time_today') {
        return new Promise((res) => {
          resolvePending = res;
        });
      }
      return Promise.resolve({});
    });

    const onCfg = structuredClone(DEFAULTS);
    onCfg.general.screenTimeEnabled = true;
    save(onCfg);
    expect(wgStOn()).toBe(true);

    // Start an async fetch while Screen Time is ON
    const firstFetch = wgRefreshScreenTime(true);

    // Disable Screen Time while the fetch is still in flight
    const offCfg = structuredClone(DEFAULTS);
    offCfg.general.screenTimeEnabled = false;
    save(offCfg);
    expect(wgStOn()).toBe(false);
    await wgRefreshScreenTime(true);

    // Stale fetch now resolves with old usage -> must NOT overwrite the Off display!
    resolvePending({ total: 3600, apps: [{ name: 'Code', exe: 'code.exe', secs: 3600 }] });
    await firstFetch;

    expect(card.classList.contains('is-off')).toBe(true);
    expect(headSpan.innerHTML).toContain('Off');
    expect(list.innerHTML).toContain('Screen time is off');
    expect(svg.innerHTML).toBe('');
    expect(tip.classList.contains('hidden')).toBe(true);
    expect(wgStRings).toHaveLength(0);
  });
});
