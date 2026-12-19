// Tray Drop Animation: Magnetic Snap (works in both Classic Tray and Control Deck Tray)
import { island } from '../../../core/dom.js';
import {
  nextToken, isToken, registerCleanup, spawnFxNode,
  removeChannelNodes, islandIsHidden, prefersReducedMotion
} from '../engine.js';
import type { AnimationModule } from '../registry.js';

export const trayMagnet: AnimationModule = {
  id: 'magnet',
  category: 'tray',
  label: 'Magnetic Snap',
  desc: 'File arcs smoothly into the tray and snaps locked with a crisp magnetic pulse',

  play(payload: Record<string, unknown> = {}): void {
    const menuLayout = (payload.menuLayout as string) || 'classic';
    const addedPaths = Array.isArray(payload.addedPaths) ? payload.addedPaths : [];
    if (!island || islandIsHidden() || prefersReducedMotion()) return;
    const tok = nextToken('tray');

    registerCleanup('tray', () => {
      removeChannelNodes('tray');
      island?.getAnimations?.().forEach((a) => {
        if (a.id === 'anim-tray-magnet') a.cancel();
      });
    });

    const isDeck = menuLayout === 'deck' || island.classList.contains('state-tray-deck');
    const targetBox = isDeck
      ? (document.getElementById('mt-files') || document.getElementById('mt-tray'))
      : document.getElementById('tray-files-list');

    const m = island.getBoundingClientRect();
    const tRect = targetBox ? targetBox.getBoundingClientRect() : null;
    const targetX = tRect && tRect.width > 8 ? (tRect.left + tRect.width / 2) : (m.left + m.width / 2);
    const targetY = tRect && tRect.height > 8 ? (tRect.top + tRect.height / 2 - 14) : (m.top + 92);

    const dropFile = spawnFxNode(
      'anim-drop-doc anim-magnet-doc',
      '<span class="anim-doc-tag">SNAP</span>',
      { left: `${Math.round(targetX)}px`, top: '-34px' },
      'tray'
    );
    dropFile.style.willChange = 'transform, opacity';

    const dist = Math.max(56, Math.round(targetY + 34));
    const pullAnim = dropFile.animate(
      [
        { transform: 'translate3d(-34px, 0, 0) rotate(-18deg) scale(0.84)', opacity: 0.9 },
        { transform: `translate3d(-18px, ${Math.round(dist * 0.62)}px, 0) rotate(-6deg) scale(0.95)`, opacity: 1, offset: 0.65 },
        { transform: `translate3d(-13px, ${dist}px, 0) rotate(0deg) scale(1.04)`, opacity: 1 }
      ],
      { duration: 360, easing: 'cubic-bezier(0.22, 0.88, 0.32, 1)', fill: 'forwards' }
    );

    pullAnim.onfinish = () => {
      dropFile.remove();
      if (!isToken('tray', tok) || !island) return;

      const ring = spawnFxNode(
        'anim-magnet-halo',
        '',
        { left: `${Math.round(targetX)}px`, top: `${Math.round(targetY + 14)}px` },
        'tray'
      );
      ring.style.willChange = 'transform, opacity';
      ring.animate(
        [
          { transform: 'translate(-50%, -50%) scale(0.45)', opacity: 0.9 },
          { transform: 'translate(-50%, -50%) scale(1.55)', opacity: 0 }
        ],
        { duration: 420, easing: 'cubic-bezier(0.16, 1, 0.3, 1)', fill: 'forwards' }
      ).onfinish = () => ring.remove();

      island.animate(
        [
          { transform: 'scale(1, 1)' },
          { transform: 'scale(0.985, 0.985)', offset: 0.28 },
          { transform: 'scale(1.012, 1.008)', offset: 0.62 },
          { transform: 'scale(1, 1)' }
        ],
        { id: 'anim-tray-magnet', duration: 380, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
      );

      const tileSel = isDeck ? '#mt-files .mt-file' : '#tray-files-list .tray-file-card';
      const cards = Array.from(document.querySelectorAll<HTMLElement>(tileSel));
      const popList = addedPaths.length
        ? cards.slice(-Math.min(4, addedPaths.length))
        : cards.slice(-1);

      popList.forEach((card, idx) => {
        card.style.willChange = 'transform, opacity';
        const snapAnim = card.animate(
          [
            { transform: 'translateY(-10px) scale(0.86)', opacity: 0 },
            { transform: 'translateY(1px) scale(1.04)', opacity: 1, offset: 0.68 },
            { transform: 'translateY(0) scale(1)', opacity: 1 }
          ],
          { duration: 340, delay: idx * 35, easing: 'cubic-bezier(0.2, 0.9, 0.3, 1)', fill: 'both' }
        );
        snapAnim.onfinish = () => { card.style.willChange = 'auto'; };
      });
    };
  }
};
