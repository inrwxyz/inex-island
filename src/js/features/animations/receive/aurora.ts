// File Receive Animation: Aurora Drop (perimeter aurora wave, Accept/Decline card & luminous drops)
import { island } from '../../../core/dom.js';
import { appState } from '../../../core/state.js';
import { bus } from '../../../core/bus.js';
import { reportIslandSize, ISLAND_WIN_W } from '../../../core/views.js';
import {
  nextToken, isToken, registerCleanup, spawnFxNode, removeChannelNodes,
  islandIsHidden, prefersReducedMotion, islandCenterMetrics, getNotchStyle,
  buildIslandTracePath, createSvgEl
} from '../engine.js';
import type { AnimationModule } from '../registry.js';

const FILE_ICON_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M13 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><polyline points="13 2 13 9 20 9"/></svg>';

let _auroraTok = 0;
let _cardTimer: ReturnType<typeof setTimeout> | null = null;
let _streamTimer: ReturnType<typeof setInterval> | null = null;
let _streamActive = false;
let _streamIsDemo = false;

interface IncomingMeta {
  fileName?: string;
  sizeText?: string;
  sender?: string;
  demo?: boolean;
  pulse?: boolean;
  onAccept?: () => void;
  onDecline?: () => void;
}

function esc(s: unknown): string {
  const map: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
  return String(s || '').replace(/[&<>"]/g, (c) => map[c]);
}

function spawnAuroraHalo(): void {
  if (!island || islandIsHidden() || prefersReducedMotion()) return;
  const m = islandCenterMetrics();
  const isFloat = m.style === 'floating';
  const isCurved = m.style === 'curved';
  const rw = Math.round(m.width + 8);
  const rh = Math.round(m.height + (isFloat ? 8 : 5));
  const rx = Math.round(m.left - 4);
  const ry = isFloat ? Math.max(1, Math.round(m.top - 4)) : 0;

  const geo = buildIslandTracePath(rw, rh, isCurved ? 'curved' : isFloat ? 'floating' : 'attached', Math.min(20, Math.round(rh * 0.45)));
  const wrap = spawnFxNode('anim-aurora-ring', '', {
    left: `${rx - geo.padX}px`,
    top: `${ry - (isFloat ? geo.padY : 0)}px`,
    width: `${geo.vbW}px`,
    height: `${geo.vbH}px`
  }, 'receive');

  const svg = createSvgEl('svg', {
    viewBox: `0 0 ${geo.vbW} ${geo.vbH}`,
    width: String(geo.vbW),
    height: String(geo.vbH)
  });
  svg.style.display = 'block';
  svg.style.overflow = 'visible';

  const defs = createSvgEl('defs');
  defs.innerHTML =
    `<linearGradient id="anim-aurora-grad" x1="0" y1="0" x2="1" y2="0">` +
      `<stop offset="0" stop-color="#5ac8fa"/>` +
      `<stop offset="0.5" stop-color="#bf5af2"/>` +
      `<stop offset="1" stop-color="#30d158"/>` +
    `</linearGradient>`;

  const path = createSvgEl('path', {
    d: geo.d,
    fill: 'none',
    stroke: 'url(#anim-aurora-grad)',
    'stroke-width': '2.4',
    'stroke-linecap': 'round',
    pathLength: '100',
    'stroke-dasharray': '36 64',
    'vector-effect': 'non-scaling-stroke'
  });
  svg.append(defs, path);
  wrap.appendChild(svg);

  wrap.style.willChange = 'transform, opacity';
  wrap.animate(
    [
      { transform: 'scale(1, 1)', opacity: 0.95 },
      { transform: isFloat ? 'scale(1.16, 1.24)' : 'scale(1.14, 1.38)', opacity: 0 }
    ],
    { duration: 980, easing: 'cubic-bezier(0.22, 0.72, 0.36, 1)', fill: 'forwards' }
  ).onfinish = () => wrap.remove();
}

function stopStream(): void {
  _streamActive = false;
  _streamIsDemo = false;
  if (_streamTimer) clearInterval(_streamTimer);
  _streamTimer = null;
}

function removeAuroraCard(restoreHit = false): void {
  if (_cardTimer) clearTimeout(_cardTimer);
  _cardTimer = null;
  const wasOpen = !!(island?.classList.contains('anim-radar-card-open') || document.getElementById('anim-radar-card'));
  document.getElementById('anim-radar-card')?.remove();
  island?.classList.remove('anim-radar-card-open', 'anim-aurora-card-open');
  if (restoreHit && wasOpen && !island?.classList.contains('bt-hud-active') && !island?.classList.contains('hud-pre')) {
    const isFloat = getNotchStyle() === 'floating';
    reportIslandSize({ width: ISLAND_WIN_W, height: isFloat ? 48 : 36 });
  }
}

export const receiveAurora: AnimationModule = {
  id: 'aurora',
  category: 'receive',
  label: 'Aurora Drop',
  desc: 'Luminous aurora halo around the notch, Accept/Decline card & glowing capsule drops',

  isStreaming(): boolean {
    return _streamActive;
  },

  onIncoming(rawMeta: Record<string, unknown> = {}): void {
    const meta = rawMeta as IncomingMeta;
    if (!island || appState.currentView !== 'view-compact' || islandIsHidden()) return;
    stopStream();
    const tok = nextToken('receive');
    _auroraTok = tok;

    registerCleanup('receive', () => {
      stopStream();
      removeAuroraCard(true);
      removeChannelNodes('receive');
    });

    spawnAuroraHalo();

    const showCard = (): void => {
      if (!isToken('receive', tok) || !island || appState.currentView !== 'view-compact') return;
      bus.emit('hud:hide', true);
      const bar = island.querySelector('#view-compact .compact-bar');
      if (!bar) return;

      removeAuroraCard(false);
      clearTimeout(appState.toastTimer as ReturnType<typeof setTimeout> | undefined);
      appState.toast = false;
      document.getElementById('c-toast')?.classList.add('hidden');
      island.classList.remove('smart-hidden', 'has-toast', 'welcome-hud', 'biometric-active', 'bio-hud', 'hud-pre', 'hud-out', 'hud-back');
      if (!appState.transferring) island.classList.remove('transferring');
      document.getElementById('c-biometric-box')?.classList.add('hidden');
      island.classList.add('anim-radar-card-open', 'anim-aurora-card-open');
      reportIslandSize({ width: 320, height: 124 });

      const fName = esc(meta.fileName || 'Report.pdf');
      const sizeStr = esc(meta.sizeText || '14.2 MB');
      const senderStr = esc(meta.sender || 'Nearby device');

      const card = document.createElement('div');
      card.id = 'anim-radar-card';
      card.className = 'anim-radar-card anim-aurora-card';
      card.innerHTML =
        `<div class="anim-rc-top">` +
          `<span class="anim-rc-ico is-aurora">${FILE_ICON_SVG}</span>` +
          `<div class="anim-rc-meta"><b>${fName}</b><span>${sizeStr} \u00B7 from ${senderStr}</span></div>` +
        `</div>` +
        `<div class="anim-rc-actions">` +
          `<button id="anim-rc-decline" class="anim-rc-btn decline" type="button">Decline</button>` +
          `<button id="anim-rc-accept" class="anim-rc-btn accept is-aurora" type="button">Accept</button>` +
        `</div>`;
      bar.appendChild(card);

      let acted = false;
      const stopEvt = (e: Event): void => { e.stopPropagation(); };
      card.addEventListener('mousedown', stopEvt);
      card.addEventListener('click', stopEvt);

      const decBtn = card.querySelector('#anim-rc-decline');
      decBtn?.addEventListener('mousedown', stopEvt);
      decBtn?.addEventListener('click', (e) => {
        e.stopPropagation();
        e.preventDefault();
        if (acted) return;
        acted = true;
        decBtn.classList.add('is-pressed');
        removeAuroraCard(true);
        if (typeof meta.onDecline === 'function') meta.onDecline();
      });

      const accBtn = card.querySelector('#anim-rc-accept');
      accBtn?.addEventListener('mousedown', stopEvt);
      accBtn?.addEventListener('click', (e) => {
        e.stopPropagation();
        e.preventDefault();
        if (acted) return;
        acted = true;
        accBtn.classList.add('is-pressed');
        removeAuroraCard(true);
        if (typeof meta.onAccept === 'function') meta.onAccept();
      });
    };

    if (prefersReducedMotion()) {
      showCard();
    } else {
      _cardTimer = setTimeout(showCard, 560);
    }
  },

  onOfferClosed(): void {
    if (_cardTimer) clearTimeout(_cardTimer);
    _cardTimer = null;
    removeAuroraCard(true);
    if (!_streamActive && !appState.transferring) {
      removeChannelNodes('receive');
    }
  },

  onAccepted(rawMeta: Record<string, unknown> = {}): void {
    const meta = rawMeta as IncomingMeta;
    if (!island || islandIsHidden() || prefersReducedMotion()) return;
    stopStream();
    removeAuroraCard(false);
    const tok = nextToken('receive');
    _auroraTok = tok;
    _streamActive = true;
    _streamIsDemo = !!meta.demo;

    registerCleanup('receive', () => {
      stopStream();
      removeAuroraCard(true);
      removeChannelNodes('receive');
    });

    if (meta.pulse) spawnAuroraHalo();

    const offsets = [0, -20, 20];
    let dropIdx = 0;

    const dropCapsule = (label: string): void => {
      if (!_streamActive || !isToken('receive', tok)) return;
      if (!_streamIsDemo && !appState.transferring && dropIdx > 0) {
        stopStream();
        return;
      }
      const m = islandCenterMetrics();
      const ox = offsets[dropIdx % offsets.length];
      dropIdx++;

      const doc = spawnFxNode(
        'anim-fly-doc is-aurora',
        `<span>${esc(label || 'FILE').slice(0, 4).toUpperCase()}</span>`,
        {
          left: `${Math.round(m.cx + ox)}px`,
          top: `${Math.round(m.top + Math.max(8, m.height - 6))}px`
        },
        'receive'
      );
      doc.style.willChange = 'transform, opacity';

      doc.animate(
        [
          { transform: 'translate3d(-22px, -4px, 0) scale(0.62)', opacity: 0 },
          { transform: 'translate3d(-22px, 18px, 0) scale(0.92)', opacity: 0.96, offset: 0.22 },
          { transform: 'translate3d(-22px, 64px, 0) scale(0.8)', opacity: 0.55, offset: 0.68 },
          { transform: 'translate3d(-22px, 110px, 0) scale(0.6)', opacity: 0 }
        ],
        { duration: 920, easing: 'cubic-bezier(0.22, 0.72, 0.36, 1)', fill: 'forwards' }
      ).onfinish = () => doc.remove();
    };

    const fBase = String(meta.fileName || '');
    const extLabel = fBase.includes('.') ? (fBase.split('.').pop() || 'FILE') : 'FILE';
    dropCapsule(extLabel);

    _streamTimer = setInterval(() => {
      if (!_streamActive || !isToken('receive', tok)) {
        stopStream();
        return;
      }
      dropCapsule(extLabel);
    }, 620);
  },

  onFinish(): void {
    const tok = _auroraTok;
    stopStream();
    removeAuroraCard(true);
    setTimeout(() => {
      if (isToken('receive', tok)) removeChannelNodes('receive');
    }, 220);
  }
};
