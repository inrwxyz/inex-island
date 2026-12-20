import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { prAnnounce, prCalc, prParseClock, prStopAudio, prSun } from '../src/js/features/prayer/index.js';
import { appState } from '../src/js/core/state.js';

const ROOT = join(import.meta.dirname, '..');

function makeFakeEl() {
  const classes = new Set<string>();
  return {
    textContent: '',
    title: '',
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
  };
}

describe('prayer solar and clock utilities', () => {
  afterEach(() => {
    prStopAudio();
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.restoreAllMocks();
    appState.alarmActive = false;
    appState.alarmClosing = false;
    appState.alarmSnoozable = false;
    appState.alarmOpts = null;
    delete (window as unknown as { __TAURI__?: unknown }).__TAURI__;
  });

  it('computes realistic solar declination and ordered daily prayer times', () => {
    const juneSolstice = prSun(2451545.0 + 172);
    expect(juneSolstice.dec).toBeGreaterThan(0.35);

    const times = prCalc({ lat: 23.8103, lon: 90.4125, tz: 'Asia/Dhaka' }, 2026, 10, 26, true);
    expect(times).not.toBeNull();
    if (!times) return;

    expect(times.fajr).toBeLessThan(times.sunrise);
    expect(times.sunrise).toBeLessThan(times.dhuhr);
    expect(times.dhuhr).toBeLessThan(times.asr);
    expect(times.asr).toBeLessThan(times.maghrib);
    expect(times.maghrib).toBeLessThan(times.isha);

    // Hanafi Asr shadow (2x) must be later than Standard Shafi'i/Maliki/Hanbali (1x)
    const stdTimes = prCalc({ lat: 23.8103, lon: 90.4125, tz: 'Asia/Dhaka' }, 2026, 10, 26, false);
    expect(stdTimes).not.toBeNull();
    if (stdTimes) {
      expect(times.asr).toBeGreaterThan(stdTimes.asr);
    }
  });

  it('parses 12h, 24h, and contextual masjid clock strings', () => {
    expect(prParseClock('05:15 am', 'fajr')).toBe(5 * 60 + 15);
    expect(prParseClock('1:30 pm', 'dhuhr')).toBe(13 * 60 + 30);
    expect(prParseClock('1.45', 'dhuhr')).toBe(13 * 60 + 45);
    expect(prParseClock('5:25', 'maghrib')).toBe(17 * 60 + 25);
    expect(prParseClock('25:99', 'isha')).toBeNull();
  });

  it('shows only a Dismiss button sized like timer Stop and keeps prayer time in #alarm-sub', () => {
    vi.useFakeTimers();
    (window as unknown as { __TAURI__?: unknown }).__TAURI__ = {
      core: { invoke: vi.fn().mockResolvedValue(undefined) },
      event: { listen: vi.fn().mockResolvedValue(() => {}) },
    };

    const alarmBox = makeFakeEl();
    alarmBox.classList.add('c-alarm-hud', 'hidden');
    const alarmTitle = makeFakeEl();
    const alarmSub = makeFakeEl();
    const snoozeBtn = makeFakeEl();
    snoozeBtn.classList.add('alarm-stop-btn', 'alarm-snooze-btn');
    const dismissBtn = makeFakeEl();
    dismissBtn.classList.add('alarm-stop-btn');
    const byId: Record<string, unknown> = {
      'c-alarm-box': alarmBox,
      'alarm-title': alarmTitle,
      'alarm-sub': alarmSub,
      'btn-alarm-snooze': snoozeBtn,
      'btn-alarm-dismiss': dismissBtn,
    };
    vi.spyOn(document, 'getElementById').mockImplementation((id: string) => (byId[id] ?? null) as HTMLElement | null);

    const dhuhrMs = new Date(2026, 9, 26, 12, 15, 0).getTime();
    appState.alarmActive = false;
    appState.currentView = 'view-compact';
    prAnnounce({ name: 'dhuhr', prayerAt: dhuhrMs, at: dhuhrMs, lead: false }, false);

    expect(alarmBox.classList.contains('pr-alert')).toBe(true);
    expect(snoozeBtn.classList.contains('hidden')).toBe(true);
    expect(appState.alarmSnoozable).toBe(false);
    expect(dismissBtn.textContent).toBe('Dismiss');
    expect(alarmSub.textContent).toMatch(/12:15/);

    const css = readFileSync(join(ROOT, 'src', 'styles.css'), 'utf8');
    const prBtnRule = css.match(/\.c-alarm-hud\.pr-alert \.alarm-stop-btn\s*\{([^}]*)\}/);
    expect(prBtnRule).not.toBeNull();
    expect(prBtnRule?.[1]).not.toMatch(/padding\s*:/);
    expect(prBtnRule?.[1]).not.toMatch(/font-size\s*:/);
    expect(prBtnRule?.[1]).not.toMatch(/height\s*:/);
    expect(css).toMatch(/\.alarm-stop-btn\s*\{[^}]*height:\s*20px;[^}]*padding:\s*0 7px;[^}]*font-size:\s*9\.5px;/);
  });
});
