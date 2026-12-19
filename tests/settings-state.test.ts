import { beforeEach, describe, expect, it, vi } from 'vitest';
import { bus } from '../src/js/core/bus.js';
import { appState, setAppState } from '../src/js/core/state.js';
import {
  LOAD_INTERVAL_COMPACT_MS,
  LOAD_INTERVAL_DECK_MS,
  desiredLoadIntervalMs,
  shouldPollCompactLoad
} from '../src/js/core/system.js';
import { isIslandHitHidden, syncIslandHidden } from '../src/js/core/views.js';
import { ensureDefaults, esc, getPath, setPath } from '../src/js/settings/state.js';
import { DEFAULTS, load as loadSharedSettings } from '../src/shared.js';
import { shouldActivateVisualizer } from '../src/js/features/equalizer/index.js';
import { computeVoiceBarHeight, resolveVoiceStyle, VOICE_STYLE_IDS } from '../src/js/features/animations/voice/index.js';

describe('core bus, appState, and settings helpers', () => {
  beforeEach(() => {
    setAppState('currentView', 'view-compact');
    setAppState('volOpen', false);
  });

  it('delivers and unsubscribes EventBus listeners cleanly', () => {
    const seen: number[] = [];
    const onceSeen: string[] = [];
    const off = bus.on<number>('test:num', (n) => seen.push(n));
    bus.once<string>('test:once', (s) => onceSeen.push(s));

    bus.emit('test:num', 1);
    bus.emit('test:num', 2);
    off();
    bus.emit('test:num', 3);

    bus.emit('test:once', 'first');
    bus.emit('test:once', 'second');

    expect(seen).toEqual([1, 2]);
    expect(onceSeen).toEqual(['first']);
  });

  it('emits state:change only when appState value actually changes', () => {
    const spy = vi.fn();
    const off = bus.on('state:change', spy);

    setAppState('volOpen', true);
    setAppState('volOpen', true);
    setAppState('volOpen', false);
    off();

    expect(appState.volOpen).toBe(false);
    expect(spy).toHaveBeenCalledTimes(2);
    expect(spy).toHaveBeenNthCalledWith(1, { key: 'volOpen', value: true, oldValue: false });
  });

  it('escapes HTML meta-characters safely in settings renderer', () => {
    expect(esc('Tom & "Jerry" <script>')).toBe('Tom &amp; &quot;Jerry&quot; &lt;script>');
    expect(esc(null)).toBe('');
  });

  it('reads, writes, and ensures nested settings paths safely', () => {
    const target: Record<string, unknown> = {};
    setPath(target, 'appearance.scale', 125);
    expect(getPath(target, 'appearance.scale')).toBe(125);
    expect(getPath(target, 'missing.branch', 'fallback')).toBe('fallback');

    const ensured = ensureDefaults(null);
    expect(ensured.prayer.masjid).toEqual({ fajr: '', dhuhr: '', asr: '', maghrib: '', isha: '' });
  });

  it('activates 5-band visualizer only when playing, unhidden, and bars are visible', () => {
    const base = {
      mediaPlaying: true,
      musicMode: true,
      eqSync: true,
      compactMode: true,
      mediaCard: 'glass',
      currentView: 'view-compact',
      documentHidden: false,
      islandHidden: false,
      isBusy: false,
    };

    expect(shouldActivateVisualizer(base)).toBe(true);
    expect(shouldActivateVisualizer({ ...base, mediaPlaying: false })).toBe(false);
    expect(shouldActivateVisualizer({ ...base, islandHidden: true })).toBe(false);
    expect(shouldActivateVisualizer({ ...base, documentHidden: true })).toBe(false);
    expect(shouldActivateVisualizer({ ...base, isBusy: true })).toBe(false);
    expect(shouldActivateVisualizer({ ...base, compactMode: false })).toBe(false);
    expect(shouldActivateVisualizer({ ...base, currentView: 'view-control-deck' })).toBe(false);
    expect(shouldActivateVisualizer({ ...base, currentView: 'view-media', mediaCard: 'glass' })).toBe(false);
    expect(shouldActivateVisualizer({ ...base, currentView: 'view-media', mediaCard: 'classic' })).toBe(true);
  });

  it('polls CPU/RAM only when visible stats need it and at 1s inside Control Deck', () => {
    expect(desiredLoadIntervalMs('view-compact', true, 'sys', false, false)).toBeNull();
    expect(desiredLoadIntervalMs('view-compact', true, 'sys', true, false)).toBe(LOAD_INTERVAL_COMPACT_MS);
    expect(desiredLoadIntervalMs('view-control-deck', true, 'sys', false, false)).toBe(LOAD_INTERVAL_DECK_MS);
    expect(desiredLoadIntervalMs('view-control-deck', false, 'sys', false, false)).toBeNull();
    expect(desiredLoadIntervalMs('view-control-deck', true, 'bt', false, false)).toBeNull();
    expect(desiredLoadIntervalMs('view-control-deck', true, 'none', false, false)).toBeNull();
    expect(desiredLoadIntervalMs('view-control-deck', true, 'sys', true, true)).toBeNull();
  });

  it('defaults left hover widget to cpu, right to ram, animations ON, and companion OFF on fresh installs', () => {
    expect(DEFAULTS.widgets.enabled).toBe(true);
    expect(DEFAULTS.widgets.left).toBe('cpu');
    expect(DEFAULTS.widgets.right).toBe('ram');
    expect(DEFAULTS.animations.enabled).toBe(true);
    expect(DEFAULTS.animations.tray.enabled).toBe(true);
    expect(DEFAULTS.animations.receive.enabled).toBe(true);
    expect(DEFAULTS.animations.send.enabled).toBe(true);
    expect(DEFAULTS.animations.voice).toEqual({ enabled: true, id: 'orbit' });
    expect(DEFAULTS.companion.enabled).toBe(false);
  });

  it('resolves and validates Nexus 5-band voice and transfer animation styles cleanly', () => {
    expect(VOICE_STYLE_IDS).toEqual(['orbit', 'vortex', 'prism', 'wave', 'bloom']);
    expect(resolveVoiceStyle('orbit')).toBe('orbit');
    expect(resolveVoiceStyle('vortex')).toBe('vortex');
    expect(resolveVoiceStyle('prism')).toBe('prism');
    expect(resolveVoiceStyle('wave')).toBe('wave');
    expect(resolveVoiceStyle('bloom')).toBe('bloom');
    expect(resolveVoiceStyle('invalid')).toBe('orbit');

    localStorage.setItem('inex.settings.v1', JSON.stringify({
      animations: {
        tray: { enabled: true, id: 'bad-tray' },
        receive: { enabled: true, id: 'bad-recv' },
        send: { enabled: true, id: 'bad-send' },
        voice: { enabled: true, id: 'bad-id' }
      }
    }));
    const fallback = loadSharedSettings();
    expect(fallback.animations.tray?.id).toBe('bounce');
    expect(fallback.animations.receive?.id).toBe('radar');
    expect(fallback.animations.send?.id).toBe('beam');
    expect(fallback.animations.voice?.id).toBe('orbit');

    localStorage.setItem('inex.settings.v1', JSON.stringify({
      animations: {
        tray: { enabled: true, id: 'magnet' },
        receive: { enabled: true, id: 'aurora' },
        send: { enabled: true, id: 'pulse' },
        voice: { enabled: true, id: 'bloom' }
      }
    }));
    const valid = loadSharedSettings();
    expect(valid.animations.tray?.id).toBe('magnet');
    expect(valid.animations.receive?.id).toBe('aurora');
    expect(valid.animations.send?.id).toBe('pulse');
    expect(valid.animations.voice?.id).toBe('bloom');

    // Silent mic (level=0) rests low, active voice (level=1) jumps responsively
    const silent = computeVoiceBarHeight(0, 1.0, 1.0);
    const loud = computeVoiceBarHeight(1.0, 1.0, 1.0);
    expect(silent.activeAmp).toBe(0);
    expect(silent.barH).toBeLessThanOrEqual(7);
    expect(loud.activeAmp).toBe(1);
    expect(loud.barH).toBeGreaterThanOrEqual(30);
  });

  it('polls compact system load only while hovered unless compact pill explicitly displays cpu/ram/cycle', () => {
    expect(shouldPollCompactLoad('clock', true, false, 'cpu', 'ram')).toBe(false);
    expect(shouldPollCompactLoad('clock', true, true, 'cpu', 'ram')).toBe(true);
    expect(shouldPollCompactLoad('clock', false, true, 'cpu', 'ram')).toBe(false);
    expect(shouldPollCompactLoad('cpu', true, false, 'weather', 'weather')).toBe(true);
    expect(shouldPollCompactLoad('cycle', true, false, 'cpu', 'ram')).toBe(true);
  });

  it('syncs Smart Mode hidden state to Rust hit poller and deduplicates unchanged state', async () => {
    const classes = new Set<string>();
    const fakeEl = {
      classList: {
        contains: (c: string) => classes.has(c)
      }
    } as unknown as HTMLElement;

    const calls: Array<{ cmd: string; hidden?: boolean }> = [];
    const prevTauri = window.__TAURI__;
    window.__TAURI__ = {
      core: {
        invoke: async <T = unknown>(cmd: string, args?: Record<string, unknown>) => {
          calls.push({ cmd, hidden: args?.hidden as boolean | undefined });
          return null as T;
        }
      }
    };

    try {
      expect(isIslandHitHidden(fakeEl)).toBe(false);
      await syncIslandHidden(true, fakeEl);
      await syncIslandHidden(false, fakeEl);

      classes.add('smart-hidden');
      expect(isIslandHitHidden(fakeEl)).toBe(true);
      await syncIslandHidden(false, fakeEl);
      await syncIslandHidden(false, fakeEl);

      classes.delete('smart-hidden');
      expect(isIslandHitHidden(fakeEl)).toBe(false);
      await syncIslandHidden(false, fakeEl);

      expect(calls).toEqual([
        { cmd: 'set_island_hidden', hidden: false },
        { cmd: 'set_island_hidden', hidden: true },
        { cmd: 'set_island_hidden', hidden: false }
      ]);
    } finally {
      window.__TAURI__ = prevTauri;
    }
  });
});
