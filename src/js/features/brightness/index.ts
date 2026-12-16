// Brightness Feature: handles brightness sliders and Windows sync
import { $ } from '../../core/dom.js';
import { invokeTauri, listenTauri } from '../../core/tauri.js';

let lastSentLevel: number | null = null;

export function clampBrightnessLevel(level: string | number): number | null {
  const n = Number(level);
  if (!Number.isFinite(n)) return null;
  return Math.max(0, Math.min(100, Math.round(n)));
}

function applyBrightVisuals(n: number, skipDraggingInputs: boolean): void {
  const vEl = $('val-bright');
  if (vEl) vEl.textContent = `${n}%`;
  const s = $('slider-bright') as HTMLInputElement | null;
  if (s) {
    if (!skipDraggingInputs || s.dataset.drag !== '1') {
      s.value = String(n);
    }
    if (!skipDraggingInputs || s.dataset.drag !== '1') {
      s.style.setProperty('--val', `${n}%`);
    }
  }
  const mvEl = $('deck-val-bright');
  if (mvEl) mvEl.textContent = `${n}%`;
  const ms = $('deck-slider-bright') as HTMLInputElement | null;
  if (ms) {
    if (!skipDraggingInputs || ms.dataset.drag !== '1') {
      ms.value = String(n);
    }
    if (!skipDraggingInputs || ms.dataset.drag !== '1') {
      ms.style.setProperty('--val', `${n}%`);
    }
  }
}

export function syncBrightTextAndApply(level: string | number, commit: boolean): void {
  const n = clampBrightnessLevel(level);
  if (n === null) return;
  applyBrightVisuals(n, false);
  if (commit && lastSentLevel !== n) {
    lastSentLevel = n;
    void invokeTauri('set_system_brightness', { level: n });
  }
}

export function setBrightUI(level: unknown): void {
  if (typeof level !== 'number' || !Number.isFinite(level)) return;
  const n = Math.max(0, Math.min(100, Math.round(level)));
  lastSentLevel = n;
  applyBrightVisuals(n, true);
}

export function resetBrightnessTestState(): void {
  lastSentLevel = null;
}

function clearDragFlags(): void {
  const s = $('slider-bright');
  if (s) s.dataset.drag = '';
  const ms = $('deck-slider-bright');
  if (ms) ms.dataset.drag = '';
}

export function initBrightness(): void {
  $('slider-bright')?.addEventListener('change', (e) => syncBrightTextAndApply((e.target as HTMLInputElement).value, true));
  $('slider-bright')?.addEventListener('input', (e) => syncBrightTextAndApply((e.target as HTMLInputElement).value, true));
  $('deck-slider-bright')?.addEventListener('change', (e) => syncBrightTextAndApply((e.target as HTMLInputElement).value, true));
  $('deck-slider-bright')?.addEventListener('input', (e) => syncBrightTextAndApply((e.target as HTMLInputElement).value, true));

  $('slider-bright')?.addEventListener('pointerdown', (e) => { (e.target as HTMLElement).dataset.drag = '1'; });
  $('deck-slider-bright')?.addEventListener('pointerdown', (e) => { (e.target as HTMLElement).dataset.drag = '1'; });
  window.addEventListener('pointerup', clearDragFlags);
  window.addEventListener('pointercancel', clearDragFlags);
  window.addEventListener('blur', clearDragFlags);

  listenTauri<number>('brightness-changed', (e) => setBrightUI(e && e.payload));
  invokeTauri<number | null>('get_system_brightness').then(setBrightUI);
}
