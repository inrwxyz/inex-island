// On-demand animated Settings Preview playback inside Animations and Notifications Preview sections
import { S, getPath } from './state.js';
import { SKINS, type SkinTuple } from './constants.js';
import { ic } from './ui.js';
import { clockText, pillStyle, pill, stage, hud, lockCard, refreshPreviews } from './previews.js';
import { createVoiceRig, resolveVoiceStyle, type VoiceRig } from '../features/animations/voice/index.js';

let _activeTimer: Array<ReturnType<typeof setTimeout> | ReturnType<typeof setInterval>> = [];
let _activeVoiceRig: VoiceRig | null = null;
let _playToken = 0;

function clearPlayback(): void {
  _playToken++;
  if (_activeVoiceRig) {
    _activeVoiceRig.destroy();
    _activeVoiceRig = null;
  }
  while (_activeTimer.length) {
    const id = _activeTimer.pop();
    if (id !== undefined) {
      clearTimeout(id as ReturnType<typeof setTimeout>);
      clearInterval(id as ReturnType<typeof setInterval>);
    }
  }
  document.querySelectorAll<HTMLElement>('[data-pv-busy="1"]').forEach((host) => {
    delete host.dataset.pvBusy;
  });
}

export function stopStagePreviews(): void {
  clearPlayback();
  refreshPreviews();
}

function activeSkin(): SkinTuple {
  const k = getPath(S, 'companion.skin', 'eyes');
  return SKINS.find((x) => x[0] === k) || SKINS[0];
}

function previewTraceHtml(st: string): string {
  const isFloat = st === 'floating';
  const w = 220;
  const h = 31;
  const r = isFloat ? 15.5 : 12;
  const pad = 3;
  const vbW = w + pad * 2;
  const vbH = h + pad * 2;
  const d = isFloat
    ? `M ${pad + w / 2},${pad} H ${pad + w - r} A ${r} ${r} 0 0 1 ${pad + w},${pad + r} V ${pad + h - r} A ${r} ${r} 0 0 1 ${pad + w - r},${pad + h} H ${pad + r} A ${r} ${r} 0 0 1 ${pad},${pad + h - r} V ${pad + r} A ${r} ${r} 0 0 1 ${pad + r},${pad} Z`
    : `M ${pad},1 V ${pad + h - r} Q ${pad},${pad + h} ${pad + r},${pad + h} H ${pad + w - r} Q ${pad + w},${pad + h} ${pad + w},${pad + h - r} V 1`;
  return `<svg class="pv-trace-svg" width="${vbW}" height="${vbH}" viewBox="0 0 ${vbW} ${vbH}" aria-hidden="true">` +
    `<defs><linearGradient id="pv-tg" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#ff9f0a"/><stop offset="0.5" stop-color="#ff375f"/><stop offset="1" stop-color="#bf5af2"/></linearGradient></defs>` +
    `<path d="${d}" fill="none" stroke="rgba(255,255,255,0.16)" stroke-width="2" pathLength="100"/>` +
    `<path class="pv-trace-fg" d="${d}" fill="none" stroke="url(#pv-tg)" stroke-width="2.8" stroke-linecap="round" pathLength="100" stroke-dasharray="100" stroke-dashoffset="100"/>` +
    `<path class="pv-trace-pulse" d="${d}" fill="none" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round" pathLength="100" stroke-dasharray="18 82"/>` +
  `</svg>`;
}

export function playStagePreview(kind: string | undefined): void {
  if (!kind) return;
  const isAnim = kind.startsWith('anim-');
  const pvKey = isAnim ? 'animStage' : 'notifStage';
  const host = document.querySelector<HTMLElement>(`[data-pv="${pvKey}"]`);
  if (!host) return;

  clearPlayback();
  const tok = _playToken;
  host.dataset.pvBusy = '1';

  const restore = (delayMs: number): void => {
    const t = setTimeout(() => {
      if (_playToken !== tok) return;
      delete host.dataset.pvBusy;
      if (isAnim) {
        host.innerHTML = stage(`${pill(clockText(), '', 156, true)}<span class="pv-stage-hint">Pick a style or click Preview to watch it live</span>`, 'pv-anim-stage');
      } else {
        host.innerHTML = stage(pill(clockText(), '', 156, true));
      }
    }, delayMs);
    _activeTimer.push(t);
  };

  const st = getPath<string>(S, 'notch.style', 'curved');

  if (kind === 'notif-unlock') {
    host.innerHTML = stage(`<div class="pv-anim-play">${lockCard()}</div>`, 'pv-playing');
    restore(2300);
    return;
  }
  if (kind === 'notif-copy') {
    host.innerHTML = stage(`<div class="pv-anim-play">${hud('clipboard', 'tone-n', 'Copied', 'Text copied')}</div>`, 'pv-playing');
    restore(2100);
    return;
  }
  if (kind === 'notif-charge') {
    host.innerHTML = stage(`<div class="pv-anim-play">${hud('bolt', 'tone-g', 'Charging', '82% \u2022 Power', true)}</div>`, 'pv-playing');
    restore(2200);
    return;
  }
  if (kind === 'notif-lowbatt') {
    const lv = getPath(S, 'general.lowBattery', 20);
    host.innerHTML = stage(`<div class="pv-anim-play">${hud('battery-1', 'tone-r', 'Battery Low', `${lv}% Remaining`, true)}</div>`, 'pv-playing');
    restore(2200);
    return;
  }
  if (kind === 'notif-bt') {
    host.innerHTML = stage(`<div class="pv-anim-play">${hud('headphones', 'tone-g', 'Device', 'Connected', true)}</div>`, 'pv-playing');
    restore(2200);
    return;
  }
  if (kind === 'notif-mic') {
    const inner = `<span class="side-l"><span class="dim">28\u00B0C</span><span class="pd pv-dot-pulse"></span></span><span>${clockText()}</span><span class="dim">Mic active</span>`;
    host.innerHTML = stage(`<div class="pv-anim-play">${pill(inner, 'sp', 236, true)}</div>`, 'pv-playing');
    restore(2000);
    return;
  }
  if (kind === 'notif-health') {
    const w = getPath(S, 'wellness.water', true);
    const e = getPath(S, 'wellness.eye', true);
    const cardHtml = w
      ? hud('droplet', 'tone-w', 'Time for a sip!', 'Stay hydrated')
      : e
        ? hud('eye', 'tone-e', 'Rest your eyes', 'Look 20 ft away')
        : hud('stretching', 'tone-s', 'Time to stretch', 'Stand up & move');
    host.innerHTML = stage(`<div class="pv-anim-play">${cardHtml}</div>`, 'pv-playing');
    restore(2200);
    return;
  }

  if (kind === 'anim-companion') {
    const s = activeSkin();
    const glyph = `<span class="pv-pet-peek" style="color:${s[3]};font-size:12px;letter-spacing:1.5px">${s[2]}</span>`;
    host.innerHTML = stage(`<div class="pv-anim-play">${pill(glyph, '', 168, true)}</div>`, 'pv-playing');
    restore(2400);
    return;
  }

  if (kind === 'anim-tray') {
    const trayId = getPath<string>(S, 'animations.tray.id', 'bounce');
    const fxHtml = trayId === 'magnet'
      ? '<span class="pv-tray-halo is-magnet"></span>'
      : trayId === 'ripple'
        ? '<span class="pv-tray-halo is-ripple r1"></span><span class="pv-tray-halo is-ripple r2"></span>'
        : '';
    const docTag = trayId === 'magnet' ? 'SNAP' : trayId === 'ripple' ? 'DOCK' : 'PDF';
    const tileHtml = `<span class="pv-tray-slot"><span class="pv-tray-tile">${ic('file-text')}<span>Report.pdf</span></span></span>`;
    host.innerHTML = stage(
      `<div class="pv-tray-wrap is-${trayId}">` +
        `<span class="pv-tray-doc is-${trayId}">${docTag}</span>` +
        `${fxHtml}` +
        `${pill(tileHtml, `pv-tray-pill is-${trayId}`, 172, false)}` +
      `</div>`,
      'pv-playing pv-tray-stage'
    );
    restore(1750);
    return;
  }

  if (kind === 'anim-receive') {
    const recvId = getPath<string>(S, 'animations.receive.id', 'radar');
    if (recvId === 'notch') {
      host.innerHTML = stage(`<div class="pv-anim-play">${hud('file-text', 'tone-w', '2 files', '8.4 MB \u2022 Phone', true)}</div>`, 'pv-playing');
      const tDrop = setTimeout(() => {
        if (_playToken !== tok) return;
        host.innerHTML = stage(
          `<div class="pv-drop-wrap">${pill(clockText(), '', 156, false)}<span class="pv-drop-doc d1">PDF</span><span class="pv-drop-doc d2">PDF</span></div>`,
          'pv-playing pv-drop-stage'
        );
      }, 1250);
      _activeTimer.push(tDrop);
      restore(2700);
      return;
    }
    const isAurora = recvId === 'aurora';
    const ringCls = isAurora
      ? (st === 'floating' ? 'pv-radar-ring is-floating is-aurora' : 'pv-radar-ring is-bezel is-aurora')
      : (st === 'floating' ? 'pv-radar-ring is-floating' : 'pv-radar-ring is-bezel');
    host.innerHTML = stage(
      `<div class="pv-recv-wrap">${pill(clockText(), '', 156, false)}<span class="${ringCls} r1"></span><span class="${ringCls} r2"></span></div>`,
      'pv-playing pv-recv-stage'
    );
    const tCard = setTimeout(() => {
      if (_playToken !== tok) return;
      host.innerHTML = stage(
        `<div class="pill ${st} pv-rcard${isAurora ? ' is-aurora' : ''}" style="${pillStyle()};width:228px">` +
          `<div class="pv-rcard-top"><i class="ti ti-file-text"></i><div><b>Report_final.pdf</b><small>14.2 MB</small></div></div>` +
          `<div class="pv-rcard-btns"><span class="d">Decline</span><span class="a">Accept</span></div>` +
        `</div>`,
        'pv-playing'
      );
    }, 820);
    const tDrop = setTimeout(() => {
      if (_playToken !== tok) return;
      host.innerHTML = stage(
        `<div class="pv-drop-wrap">${pill(clockText(), '', 156, false)}<span class="pv-drop-doc${isAurora ? ' is-aurora' : ''} d1">PDF</span><span class="pv-drop-doc${isAurora ? ' is-aurora' : ''} d2">PDF</span></div>`,
        'pv-playing pv-drop-stage'
      );
    }, 1820);
    _activeTimer.push(tCard, tDrop);
    restore(3250);
    return;
  }

  if (kind === 'anim-send') {
    const sendId = getPath<string>(S, 'animations.send.id', 'beam');
    if (sendId === 'trace') {
      const inner = `<span class="hd-l">${ic('arrow-up-right', 'hd-ic tone-w')}<span class="hd-t"><b>Sending files...</b><small class="pv-send-pct">0%</small></span></span>`;
      host.innerHTML = stage(`<div class="pv-trace-wrap">${pill(inner, 'hud', 220)}${previewTraceHtml(st)}</div>`, 'pv-playing');
    } else if (sendId === 'pulse') {
      const inner = `<div class="pv-pulse-row"><span class="pv-pulse-caps"><i></i><i></i><i></i><i></i><i></i></span><em class="pv-send-pct">0%</em></div>`;
      host.innerHTML = stage(`<div class="pv-anim-play">${pill(inner, 'hud', 220)}</div>`, 'pv-playing');
    } else {
      const inner = `<div class="pv-beam-row"><i class="ti ti-file"></i><span class="pv-beam-track"><b class="pv-beam-fill"></b><u class="pv-beam-sheen"></u></span><i class="ti ti-device-desktop is-dst"></i><em class="pv-send-pct">0%</em></div>`;
      host.innerHTML = stage(`<div class="pv-anim-play">${pill(inner, 'hud', 220)}</div>`, 'pv-playing');
    }
    let pct = 0;
    const iv = setInterval(() => {
      if (_playToken !== tok) {
        clearInterval(iv);
        return;
      }
      pct = Math.min(100, pct + 14);
      const pctEl = host.querySelector('.pv-send-pct');
      if (pctEl) pctEl.textContent = `${pct}%`;
      const beamEl = host.querySelector<HTMLElement>('.pv-beam-fill');
      if (beamEl) {
        beamEl.style.transform = `scaleX(${(pct / 100).toFixed(3)})`;
        if (pct >= 100) beamEl.classList.add('is-done');
      }
      const traceFg = host.querySelector<SVGPathElement>('.pv-trace-fg');
      if (traceFg) {
        traceFg.style.strokeDashoffset = String(Math.max(0, 100 - pct));
        if (pct >= 100) {
          traceFg.setAttribute('stroke', '#30d158');
          host.querySelector('.pv-trace-pulse')?.classList.add('is-done');
        }
      }
      const caps = host.querySelectorAll<HTMLElement>('.pv-pulse-caps i');
      if (caps.length) {
        const lit = Math.ceil((pct / 100) * caps.length);
        caps.forEach((cap, idx) => {
          cap.classList.toggle('is-lit', idx < lit);
          cap.classList.toggle('is-done', pct >= 100);
        });
      }
      if (pct >= 100) {
        clearInterval(iv);
        restore(760);
      }
    }, 150);
    _activeTimer.push(iv);
    return;
  }

  if (kind === 'anim-voice') {
    const voiceId = resolveVoiceStyle(getPath<string>(S, 'animations.voice.id', 'orbit'));
    const inner = `<span class="pv-voice-glyph"><span class="pv-voice-mount"></span>` +
      `<svg class="pv-voice-ok" viewBox="0 0 44 44" fill="none"><circle class="fc" cx="22" cy="22" r="17" fill="rgba(48,209,88,0.16)"/><circle class="ring" cx="22" cy="22" r="17" stroke="#30d158" stroke-width="2.4" stroke-linecap="round" transform="rotate(-90 22 22)"/><path class="tick" d="M14 22.5l6 6 11-12.5" stroke="#30d158" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>` +
      `</span><b class="lk-lbl pv-voice-lbl">Listening</b>`;
    host.innerHTML = stage(`<div class="pv-anim-play">${pill(inner, 'lock pv-voice-card', 92)}</div>`, 'pv-playing');
    const mount = host.querySelector<HTMLElement>('.pv-voice-mount');
    const lbl = host.querySelector<HTMLElement>('.pv-voice-lbl');
    const cardEl = host.querySelector<HTMLElement>('.pv-voice-card');
    if (mount) {
      _activeVoiceRig = createVoiceRig(mount, {
        style: voiceId,
        initialMode: 'wake',
        autoWave: true,
        alwaysAnimate: true
      });
    }
    const tThink = setTimeout(() => {
      if (_playToken !== tok) return;
      _activeVoiceRig?.setMode('thinking');
      if (lbl) lbl.textContent = 'Thinking';
    }, 1900);
    const tDone = setTimeout(() => {
      if (_playToken !== tok) return;
      if (_activeVoiceRig) {
        _activeVoiceRig.destroy();
        _activeVoiceRig = null;
      }
      cardEl?.classList.add('is-done');
      if (lbl) lbl.textContent = 'Done';
    }, 4000);
    _activeTimer.push(tThink, tDone);
    restore(5200);
  }
}
