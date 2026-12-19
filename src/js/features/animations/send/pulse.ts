// File Send / Share Animation 3: Packet Stream
import { island } from '../../../core/dom.js';
import {
  nextToken, isToken, registerCleanup, removeChannelNodes, islandIsHidden
} from '../engine.js';
import type { AnimationModule } from '../registry.js';

const PACKET_COUNT = 5;
let _pulseTok = 0;

function ensurePulseDom(): HTMLElement | null {
  const host = document.getElementById('c-transfer-anim');
  if (!host) return null;
  let ui = document.getElementById('anim-pulse-ui');
  if (!ui) {
    ui = document.createElement('div');
    ui.id = 'anim-pulse-ui';
    ui.className = 'anim-pulse-ui';
    const capsules = Array.from({ length: PACKET_COUNT }, (_, idx) =>
      `<i class="anim-p-cap" style="--p-idx:${idx}"></i>`
    ).join('');
    ui.innerHTML =
      `<span class="anim-p-dots">${capsules}</span>` +
      `<span id="anim-p-pct" class="anim-p-pct">0%</span>`;
    host.appendChild(ui);
  }
  return ui;
}

function clearPulseDom(): void {
  island?.classList.remove('anim-send-pulse', 'anim-pulse-done');
  document.getElementById('anim-pulse-ui')?.remove();
  removeChannelNodes('send');
}

export const sendPulse: AnimationModule = {
  id: 'pulse',
  category: 'send',
  label: 'Packet Stream',
  desc: 'Luminous 5-capsule packet stream lighting up in sequence as files transfer',

  onStart(meta: Record<string, unknown> = {}): void {
    if (!island || islandIsHidden()) return;
    _pulseTok = nextToken('send');
    registerCleanup('send', clearPulseDom);

    island.classList.add('anim-send-pulse');
    island.classList.remove('anim-pulse-done');
    ensurePulseDom();
    this.onProgress?.(Number(meta.pct) || 0);
  },

  onProgress(pct = 0): void {
    if (!island) return;
    const v = Math.max(0, Math.min(100, Math.round(Number(pct) || 0)));
    const pctEl = document.getElementById('anim-p-pct');
    if (pctEl) pctEl.textContent = `${v}%`;
    const caps = document.querySelectorAll<HTMLElement>('#anim-pulse-ui .anim-p-cap');
    const lit = Math.ceil((v / 100) * PACKET_COUNT);
    caps.forEach((cap, idx) => {
      cap.classList.toggle('is-lit', idx < lit);
      cap.classList.toggle('is-lead', idx === Math.min(PACKET_COUNT - 1, lit) && v > 0 && v < 100);
    });
  },

  onFinish(ok = true): void {
    if (!island) { clearPulseDom(); return; }
    if (!ok) {
      clearPulseDom();
      return;
    }
    this.onProgress?.(100);
    island.classList.add('anim-pulse-done');
    const tok = _pulseTok;
    setTimeout(() => {
      if (isToken('send', tok)) clearPulseDom();
    }, 850);
  }
};
