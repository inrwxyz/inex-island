// Tray Drop Animation: Ripple Dock (works in both Classic Tray and Control Deck Tray)
import { island } from '../../../core/dom.js';
import {
  nextToken, isToken, registerCleanup, spawnFxNode,
  removeChannelNodes, islandIsHidden, prefersReducedMotion
} from '../engine.js';
import type { AnimationModule } from '../registry.js';

export const trayRipple: AnimationModule = {
  id: 'ripple',
  category: 'tray',
  label: 'Ripple Dock',
  desc: 'File glides into the tray and radiates a calm concentric dock ripple',

  play(payload: Record<string, unknown> = {}): void {
    const menuLayout = (payload.menuLayout as string) || 'classic';
    const addedPaths = Array.isArray(payload.addedPaths) ? payload.addedPaths : [];
    if (!island || islandIsHidden() || prefersReducedMotion()) return;
    const tok = nextToken('tray');

    registerCleanup('tray', () => {
      removeChannelNodes('tray');
      island?.getAnimations?.().forEach((a) => {
        if (a.id === 'anim-tray-ripple') a.cancel();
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
      'anim-drop-doc anim-ripple-doc',
      '<span class="anim-doc-tag">DOCK</span>',
      { left: `${Math.round(targetX)}px`, top: '-32px' },
      'tray'
    );
    dropFile.style.willChange = 'transform, opacity';

    const dist = Math.max(54, Math.round(targetY + 32));
    const glideAnim = dropFile.animate(
      [
        { transform: 'translate3d(-13px, 0, 0) scale(0.92)', opacity: 0.9 },
        { transform: `translate3d(-13px, ${dist}px, 0) scale(0.82)`, opacity: 0.98 }
      ],
      { duration: 380, easing: 'cubic-bezier(0.32, 0.72, 0.25, 1)', fill: 'forwards' }
    );

    glideAnim.onfinish = () => {
      dropFile.remove();
      if (!isToken('tray', tok) || !island) return;

      for (let i = 0; i < 2; i++) {
        const wave = spawnFxNode(
          'anim-dock-ripple',
          '',
          { left: `${Math.round(targetX)}px`, top: `${Math.round(targetY + 14)}px` },
          'tray'
        );
        wave.style.willChange = 'transform, opacity';
        wave.animate(
          [
            { transform: 'translate(-50%, -50%) scale(0.35)', opacity: 0.8 },
            { transform: 'translate(-50%, -50%) scale(2.1)', opacity: 0 }
          ],
          { duration: 620, delay: i * 140, easing: 'cubic-bezier(0.16, 1, 0.3, 1)', fill: 'both' }
        ).onfinish = () => wave.remove();
      }

      const tileSel = isDeck ? '#mt-files .mt-file' : '#tray-files-list .tray-file-card';
      const cards = Array.from(document.querySelectorAll<HTMLElement>(tileSel));
      const popList = addedPaths.length
        ? cards.slice(-Math.min(4, addedPaths.length))
        : cards.slice(-1);

      popList.forEach((card, idx) => {
        card.style.willChange = 'transform, opacity';
        const liftAnim = card.animate(
          [
            { transform: 'translateY(8px) scale(0.92)', opacity: 0 },
            { transform: 'translateY(0) scale(1)', opacity: 1 }
          ],
          { duration: 420, delay: idx * 50, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'both' }
        );
        liftAnim.onfinish = () => { card.style.willChange = 'auto'; };
      });
    };
  }
};
