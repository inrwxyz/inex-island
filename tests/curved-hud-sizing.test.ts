import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const ROOT = join(import.meta.dirname, '..');

function loadStylesCss(): string {
  return readFileSync(join(ROOT, 'src', 'styles.css'), 'utf8');
}

describe('Curved notch ears & unified compact status sizing', () => {
  it('uses flush 16px vector SVG masks, keeps spring timing & 18px concentric menus, and avoids Glass Media ears', () => {
    const css = loadStylesCss();
    const mglCss = readFileSync(join(ROOT, 'src', 'js', 'features', 'media-glass', 'media-glass.css'), 'utf8');
    const sharedTs = readFileSync(join(ROOT, 'src', 'shared.ts'), 'utf8');

    expect(css).not.toMatch(/transition-timing-function:\s*initial\s*;/);
    expect(css).toMatch(/\.island\.has-curved-ears::before[\s\S]*?--ear-size:\s*16px;/);
    expect(css).toMatch(/\.island\.has-curved-ears::before[\s\S]*?A16,16 0 0,0 0,0 Z/);
    expect(css).toMatch(/\.island\.has-curved-ears::before[\s\S]*?shape-rendering='geometricPrecision'/);
    expect(css).toMatch(/\.island\.has-curved-ears:is\(\.biometric-active,\s*\.hud-pre\)::before[\s\S]*?opacity:\s*0;\s*transform:\s*scaleX\(0\);/);
    expect(css).not.toMatch(/\.has-curved-ears::(?:before|after)[^}]*display:\s*none\s*;/);
    expect(css).not.toMatch(/anim-radar-card-open\.has-curved-ears::(?:before|after)/);
    expect(mglCss).not.toMatch(/#island\.mgl-on\.has-curved-ears/);
    expect(css).toMatch(/--radius-menu:\s*18px;/);
    expect(sharedTs).toMatch(/Math\.max\(18,/);
    expect(css).toMatch(/\.inex-tip\s*\{[^}]*border-radius:\s*999px;/);
    expect(css).not.toContain('!important');
  });

  it('keeps biometric/voice and welcome cards floating as rounded squircles at top: 10px', () => {
    const css = loadStylesCss();

    expect(css).toMatch(/\.island\.state-compact\.biometric-active\s*\{[^}]*border-radius:\s*33px;\s*top:\s*10px;/);
    expect(css).toMatch(/\.island\.state-compact\.biometric-active\.welcome-hud\s*\{[^}]*border-radius:\s*36px;/);
  });

  it('unifies all compact HUD status bars (BT, Charge, Toast, Transfer, Incoming, Alarm, Prayer, Wellness) to Media size (192x31)', () => {
    const css = loadStylesCss();
    const petCss = readFileSync(join(ROOT, 'src', 'pet.css'), 'utf8');

    expect(css).toMatch(/\.island\.state-compact\.bt-hud-active\s*\{[^}]*width:\s*192px;\s*height:\s*31px;/);
    expect(css).toMatch(/\.island:not\(\[data-style="floating"\]\)\.state-compact\.bt-hud-active\s*\{[^}]*height:\s*31px;/);
    expect(css).toMatch(/\.island\.state-compact\.bt-hud-active\.hud-has-actions\s*\{[^}]*width:\s*192px;\s*height:\s*31px;/);
    expect(css).toMatch(/\.island\.state-compact\.has-toast:not\([^{]*\)\s*\{[^}]*width:\s*192px;\s*height:\s*31px;/);
    expect(css).toMatch(/\.island\.state-compact:is\(\.transferring,\s*\.incoming-open\)[^{]*\{[^}]*width:\s*192px;\s*height:\s*31px;/);
    expect(css).toMatch(/\.island\.state-compact\.alarm-active\s*\{[^}]*width:\s*192px;\s*height:\s*31px;/);
    expect(css).toMatch(/\.island\.state-compact\.alarm-active\.alarm-prayer\s*\{[^}]*width:\s*192px;\s*height:\s*31px;/);
    expect(petCss).toMatch(/\.island\.state-compact\.wellness-hud-active\s*\{[^}]*width:\s*192px;\s*height:\s*31px;/);
  });
});

function makeFakeEl() {
  const classes = new Set<string>();
  return {
    textContent: '',
    innerHTML: '',
    className: '',
    style: {
      transition: '',
      width: '',
      strokeDashoffset: '',
      setProperty: () => {},
    },
    getBoundingClientRect: () => ({ width: 0, height: 0, top: 0, left: 0, right: 0, bottom: 0 }),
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

describe('showDeviceHud actions toggle for compact vs prompt HUDs', () => {
  let islandEl: ReturnType<typeof makeFakeEl>;
  let hudEl: ReturnType<typeof makeFakeEl>;
  let actBoxEl: ReturnType<typeof makeFakeEl>;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.resetModules();
    vi.stubGlobal('requestAnimationFrame', () => 0);
    vi.stubGlobal('getComputedStyle', () => ({ width: '192px' }));

    islandEl = makeFakeEl();
    islandEl.classList.add('island', 'state-compact', 'has-curved-ears');
    hudEl = makeFakeEl();
    hudEl.classList.add('c-bt-hud', 'hidden');
    actBoxEl = makeFakeEl();
    actBoxEl.classList.add('bt-hud-actions', 'hidden');

    const byId: Record<string, unknown> = {
      island: islandEl,
      'c-biometric-box': makeFakeEl(),
      'c-bt-hud': hudEl,
      'bt-hud-icon': makeFakeEl(),
      'bt-hud-name': makeFakeEl(),
      'bt-hud-tag': makeFakeEl(),
      'bt-hud-actions': actBoxEl,
      'bt-hud-batt-box': makeFakeEl(),
      'bt-hud-ring': makeFakeEl(),
      'bt-hud-batt-pct': makeFakeEl(),
      'bt-batt-fill': makeFakeEl(),
      'bt-batt-glyph': makeFakeEl(),
    };
    vi.spyOn(document, 'getElementById').mockImplementation((id: string) => (byId[id] ?? null) as HTMLElement | null);

    (window as unknown as { __TAURI__?: unknown }).__TAURI__ = {
      core: { invoke: vi.fn().mockResolvedValue(undefined) },
      event: { listen: vi.fn().mockResolvedValue(() => {}) },
    };
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    delete (window as unknown as { __TAURI__?: unknown }).__TAURI__;
  });

  it('keeps hud-has-actions off for normal BT/Charge/Copy HUDs and enables it only for actionable offer HUDs', async () => {
    const { showDeviceHud, hideDeviceHud } = await import('../src/js/features/bluetooth/index.js');
    const { appState } = await import('../src/js/core/state.js');
    appState.currentView = 'view-compact';
    appState.alarmActive = false;

    showDeviceHud({ iconHTML: '<svg></svg>', name: 'Buds', tag: 'Connected', pct: 80 });
    expect(islandEl.classList.contains('hud-has-actions')).toBe(false);
    expect(actBoxEl.classList.contains('hidden')).toBe(true);
    vi.advanceTimersByTime(100);
    expect(islandEl.classList.contains('bt-hud-active')).toBe(true);

    showDeviceHud({ iconHTML: '<svg></svg>', name: 'Photo.jpg', tag: '12 MB', actions: true });
    expect(islandEl.classList.contains('hud-has-actions')).toBe(true);
    expect(actBoxEl.classList.contains('hidden')).toBe(false);

    hideDeviceHud(true);
    expect(islandEl.classList.contains('hud-has-actions')).toBe(false);
    expect(islandEl.classList.contains('bt-hud-active')).toBe(false);
  });

  it('keeps Bluetooth glyph on #deck-tile-bt even when headphones/earbuds are connected & uses headset-with-mic icon', async () => {
    const { syncDeckBtTileIcon, DECK_BT_GLYPH, DEV_ICONS } = await import('../src/js/features/bluetooth/index.js');
    const { appState } = await import('../src/js/core/state.js');
    appState.btRadio = true;

    const tileIco = {
      dataset: {} as Record<string, string>,
      innerHTML: '',
      classList: makeFakeEl().classList,
      style: { removeProperty: () => {}, setProperty: () => {} },
    };
    const origQs = document.querySelector.bind(document);
    vi.spyOn(document, 'querySelector').mockImplementation((sel: string) =>
      sel === '#deck-tile-bt .mx-ico' ? (tileIco as unknown as Element) : origQs(sel)
    );

    syncDeckBtTileIcon({ name: 'AirPods Pro', kind: 'headphones', connected: true });
    expect(tileIco.dataset.k).toBe('bt');
    expect(tileIco.innerHTML).toBe(DECK_BT_GLYPH);
    expect(tileIco.classList.contains('has-dev')).toBe(false);
    expect(DEV_ICONS.headphones).toContain('M19.5 19v.5a3 3 0 0 1-3 3H14');
  });

  it('traces curved ears cleanly around 15px outer ear tips', async () => {
    const { buildIslandTracePath } = await import('../src/js/features/animations/engine.js');
    const geo = buildIslandTracePath(192, 31, 'curved', 13);
    expect(geo.padX).toBe(20);
    expect(geo.d).toContain('A 15 16 0 0 1 20,17');
    expect(geo.d).toContain('A 15 16 0 0 1 227,1');
  });

  it('includes pause control button next to cancel in compact transfer HUD', () => {
    const html = readFileSync(join(ROOT, 'src', 'index.html'), 'utf8');
    expect(html).toContain('id="c-transfer-pause-btn"');
    expect(html).toContain('id="c-transfer-cancel-btn"');
  });

  it('prevents timer-live from widening voice/biometric 92x92 card and removes curved border step', () => {
    const css = loadStylesCss();
    expect(css).toMatch(/\.island\.state-compact\.timer-live:not\(\.media-active\)[^}]*:not\(\.biometric-active\):not\(\.bio-hud\)/);
    expect(css).toMatch(/\.island\.has-curved-ears:not\(\[data-mode="ghost"\]\):not\(\[data-style="floating"\]\):not\(\.state-drop\)\s*\{[^}]*border-width:\s*0;[\s\S]*?--ear-edge:\s*0px;/);
    expect(css).toMatch(/\.island\.has-curved-ears\.bio-hud\.hud-back::before[\s\S]*?transition:\s*transform\s+0\.22s\s+0\.24s/);
    expect(css).toMatch(/\.island\.state-compact\s*\{\s*width:\s*160px;/);
    const startupTs = readFileSync(join(ROOT, 'src', 'js', 'core', 'startup.ts'), 'utf8');
    expect(startupTs).not.toMatch(/ResizeObserver\(snapLater\)/);
  });

  it('suppresses weather hover tooltips and keeps compact tray/peer badges hidden', () => {
    const tooltipTs = readFileSync(join(ROOT, 'src', 'js', 'core', 'tooltip.ts'), 'utf8');
    expect(tooltipTs).toMatch(/el\.closest\('#deck-weather,\s*\.mx-weather,\s*#c-temp'\)/);
    const p2pTs = readFileSync(join(ROOT, 'src', 'js', 'features', 'file-transfer', 'p2p.ts'), 'utf8');
    expect(p2pTs).toMatch(/badge\?\.classList\.add\('hidden'\)/);
    const viewsTs = readFileSync(join(ROOT, 'src', 'js', 'core', 'views.ts'), 'utf8');
    expect(viewsTs).toContain("island.classList.remove('has-badges')");
  });

  it('decouples direct Inex Drop file drops from File Tray state', async () => {
    vi.useFakeTimers();
    vi.resetModules();
    const invokes: Array<{ cmd: string; args: unknown }> = [];
    (window as unknown as { __TAURI__?: unknown }).__TAURI__ = {
      core: {
        invoke: vi.fn((cmd: string, args: unknown) => {
          invokes.push({ cmd, args });
          if (cmd === 'file_info') return Promise.resolve([{ path: 'D:/drop/clip.mp4', name: 'clip.mp4', size: 1234 }]);
          if (cmd === 'start_quick_share') return Promise.resolve(true);
          if (cmd === 'get_quick_share_status') return Promise.resolve({ running: true, device_name: 'PC' });
          return Promise.resolve([]);
        }),
      },
      event: { listen: vi.fn().mockResolvedValue(() => {}) },
    };

    const { appState } = await import('../src/js/core/state.js');
    appState.trayFiles = [];
    appState.currentView = 'view-tray-deck';

    const { addDroppedPaths } = await import('../src/js/features/tray/index.js');
    await addDroppedPaths(['D:/drop/clip.mp4'], 'drop');

    expect(appState.trayFiles).toEqual([]);
    expect(invokes.some((i) => i.cmd === 'stage_quick_share_files')).toBe(true);
    vi.useRealTimers();
    delete (window as unknown as { __TAURI__?: unknown }).__TAURI__;
  });
});
