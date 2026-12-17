// Capsule pill tooltip replacing native browser rectangular title popups inside #island.
import { island } from './dom.js';

let tipEl: HTMLElement | null = null;
let showTimer: ReturnType<typeof setTimeout> | undefined;
let activeTarget: HTMLElement | null = null;
let initialized = false;

function ensureTipEl(): HTMLElement | null {
  if (tipEl && tipEl.isConnected) return tipEl;
  tipEl = document.getElementById('inex-tip');
  if (!tipEl && document.body) {
    tipEl = document.createElement('div');
    tipEl.id = 'inex-tip';
    tipEl.className = 'inex-tip';
    tipEl.setAttribute('role', 'tooltip');
    tipEl.setAttribute('aria-hidden', 'true');
    document.body.appendChild(tipEl);
  }
  return tipEl;
}

function absorbTitle(el: Element | null): string {
  if (!(el instanceof HTMLElement)) return '';
  if (el.hasAttribute('title')) {
    const t = el.getAttribute('title') || '';
    if (t) el.dataset.tip = t;
    el.removeAttribute('title');
  }
  return el.dataset.tip || '';
}

function stripTitlesUnder(root: Element): void {
  if (root.hasAttribute('title')) absorbTitle(root);
  root.querySelectorAll('[title]').forEach((el) => absorbTitle(el));
}

export function hideCapsuleTooltip(): void {
  if (showTimer) {
    clearTimeout(showTimer);
    showTimer = undefined;
  }
  activeTarget = null;
  if (tipEl) {
    tipEl.classList.remove('visible');
    tipEl.setAttribute('aria-hidden', 'true');
  }
}

function positionTip(target: HTMLElement, box: HTMLElement): void {
  if (!island) return;
  const tr = target.getBoundingClientRect();
  const ir = island.getBoundingClientRect();
  if (tr.width <= 0 || ir.width <= 0) return;

  const bw = box.offsetWidth || 80;
  const bh = box.offsetHeight || 22;
  const pad = 6;
  const minX = ir.left + pad;
  const maxX = Math.max(minX, ir.right - bw - pad);
  const rawX = tr.left + tr.width / 2 - bw / 2;
  const x = Math.round(Math.min(maxX, Math.max(minX, rawX)));

  const belowY = Math.round(tr.bottom + 6);
  const aboveY = Math.round(tr.top - bh - 6);
  const fitsInsideBottom = belowY + bh <= ir.bottom - 4;
  const y = fitsInsideBottom
    ? belowY
    : (aboveY >= ir.top + 4 ? aboveY : belowY);

  box.style.setProperty('--tip-x', `${x}px`);
  box.style.setProperty('--tip-y', `${y}px`);
}

function scheduleTip(target: HTMLElement, immediate = false): void {
  const text = absorbTitle(target);
  if (!text) {
    hideCapsuleTooltip();
    return;
  }
  const box = ensureTipEl();
  if (!box) return;
  if (showTimer) clearTimeout(showTimer);
  activeTarget = target;

  const present = (): void => {
    if (!activeTarget || !activeTarget.isConnected) return;
    const latest = absorbTitle(activeTarget);
    if (!latest) {
      hideCapsuleTooltip();
      return;
    }
    box.textContent = latest;
    positionTip(activeTarget, box);
    box.setAttribute('aria-hidden', 'false');
    box.classList.add('visible');
  };

  if (immediate) present();
  else showTimer = setTimeout(present, 240);
}

/** Binds capsule tooltips on #island and suppresses native rectangular OS title tooltips. */
export function initCapsuleTooltips(): void {
  if (initialized || !island) return;
  initialized = true;
  stripTitlesUnder(island);

  if (typeof MutationObserver === 'function') {
    const obs = new MutationObserver((recs) => {
      for (const r of recs) {
        if (r.type === 'attributes' && r.target instanceof HTMLElement) {
          absorbTitle(r.target);
        } else if (r.type === 'childList') {
          r.addedNodes.forEach((n) => {
            if (n instanceof Element) stripTitlesUnder(n);
          });
        }
      }
    });
    obs.observe(island, { subtree: true, childList: true, attributes: true, attributeFilter: ['title'] });
  }

  island.addEventListener('mouseover', (e) => {
    const el = (e.target as Element | null)?.closest?.('[title], [data-tip]') as HTMLElement | null;
    if (!el || el === activeTarget) return;
    if (el.closest('#deck-weather, .mx-weather, #c-temp')) {
      absorbTitle(el);
      el.removeAttribute('data-tip');
      hideCapsuleTooltip();
      return;
    }
    // Compact bar clicks open menus instead of showing tooltips, except active transfer controls
    if (island?.classList.contains('state-compact') && !el.closest('#c-transfer-anim')) {
      absorbTitle(el);
      hideCapsuleTooltip();
      return;
    }
    scheduleTip(el);
  });

  island.addEventListener('mouseout', (e) => {
    if (!activeTarget) return;
    const related = e.relatedTarget as Node | null;
    if (related && activeTarget.contains(related)) return;
    const nextEl = (related as Element | null)?.closest?.('[title], [data-tip]') as HTMLElement | null;
    if (nextEl && nextEl !== activeTarget) scheduleTip(nextEl);
    else hideCapsuleTooltip();
  });

  island.addEventListener('mousedown', () => hideCapsuleTooltip());
  island.addEventListener('mouseleave', () => hideCapsuleTooltip());
}
