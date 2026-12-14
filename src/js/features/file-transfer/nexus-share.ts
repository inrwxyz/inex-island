// Nexus Share Pipe Handler: drives Inex Island's compact transfer animation for Nexus Share events.
import { appState } from '../../core/state.js';
import { bus } from '../../core/bus.js';
import { listenTauri } from '../../core/tauri.js';

export interface NexusSharePayload {
  event?: string;
  action?: 'share_start' | 'share_progress' | 'share_done' | 'share_fail' | string;
  status?: string;
  dir?: 'rx' | 'tx' | string;
  device?: string;
  name?: string;
  pct?: number;
  mbps?: number;
  file_index?: number;
  count?: number;
  total_bytes?: number;
  size_bytes?: number;
  saved_path?: string;
  save_dir?: string;
  text?: string;
  seq?: number;
  ts?: number | string;
}

const STAGE1_MIN_MS = 380;

let lastShareTs = 0;
let shareActive = false;
let shareDir: 'rx' | 'tx' = 'rx';
let shareStartedAt = 0;
let shareFileName = '';
let shareDevice = 'Phone';
let activeRunId = 0;
let minFinishTimer: ReturnType<typeof setTimeout> | undefined;

function clearTimers(): void {
  clearTimeout(minFinishTimer);
  minFinishTimer = undefined;
}

function finalizeShareTransfer(payload: NexusSharePayload, runId: number): void {
  if (runId !== activeRunId) return;

  const mbps = Number(payload.mbps) || 0;
  const name = (payload.name || shareFileName || 'Transfer complete').trim();
  const speed = mbps > 0 ? `${mbps.toFixed(1)} MB/s` : '';

  bus.emit('transfer:progress', { pct: 100, speed, name });
  bus.emit('transfer:finish', { ok: true });
  bus.emit('sound:play', { category: 'transfer', kind: 'transfer' });
  bus.emit('smart:sync');
}

export function handleNexusSharePayload(rawInput: NexusSharePayload | string | undefined): void {
  let raw: unknown = rawInput;
  if (typeof raw === 'string') {
    try {
      raw = JSON.parse(raw);
    } catch (err) {
      console.warn('JSON parse error in nexus-share:', err);
      return;
    }
  }
  if (!raw || typeof raw !== 'object') return;
  const p = raw as NexusSharePayload;

  const evTs = Number(p.ts) || 0;
  if (evTs > 0) {
    if (evTs < lastShareTs && lastShareTs - evTs < 60000) return;
    lastShareTs = evTs;
  }

  const action = String(p.action || p.status || '').toLowerCase();

  if (action === 'share_start' || action === 'share_rx' || action === 'share_tx') {
    activeRunId++;
    clearTimers();

    shareDir = (p.dir === 'tx' || action === 'share_tx') ? 'tx' : 'rx';
    shareActive = true;
    shareStartedAt = Date.now();
    shareDevice = (p.device || 'Phone').trim();
    shareFileName = (p.name || (shareDir === 'rx' ? 'Incoming file' : 'Sending files')).trim();

    document.getElementById('island')?.classList.remove('smart-hidden');
    appState.xferDir = shareDir === 'rx' ? 'recv' : 'send';

    bus.emit('transfer:start', {
      dir: appState.xferDir,
      name: shareFileName,
      sender: shareDevice,
      pulse: shareDir === 'rx',
      nexus: true,
    });
    bus.emit('transfer:progress', { pct: 0, speed: '', name: shareFileName });
    bus.emit('smart:sync');
    return;
  }

  if (action === 'share_progress') {
    if (!shareActive) return;
    const pct = Math.max(0, Math.min(100, Math.round(Number(p.pct) || 0)));
    const mbps = Number(p.mbps) || 0;
    const speed = mbps > 0 ? `${mbps.toFixed(1)} MB/s` : '';
    const count = Number(p.count) || 1;
    const fileIndex = Number(p.file_index) || 1;
    const base = (p.name || shareFileName || 'Transferring').trim();
    const label = count > 1 ? `${base} (${fileIndex}/${count})` : base;

    bus.emit('transfer:progress', { pct, speed, name: label });
    return;
  }

  if (action === 'share_done') {
    if (!shareActive) {
      shareStartedAt = Date.now();
      shareDir = p.dir === 'tx' ? 'tx' : 'rx';
      shareDevice = (p.device || shareDevice || 'Phone').trim();
      shareFileName = (p.name || shareFileName || 'File received').trim();
      appState.xferDir = shareDir === 'rx' ? 'recv' : 'send';
      bus.emit('transfer:start', {
        dir: appState.xferDir,
        name: shareFileName,
        sender: shareDevice,
        pulse: shareDir === 'rx',
        nexus: true,
      });
    }
    shareActive = false;
    const runId = activeRunId;
    const elapsed = shareStartedAt ? Date.now() - shareStartedAt : STAGE1_MIN_MS;
    const waitMs = Math.max(0, STAGE1_MIN_MS - elapsed);
    if (waitMs > 0) {
      minFinishTimer = setTimeout(() => finalizeShareTransfer(p, runId), waitMs);
    } else {
      finalizeShareTransfer(p, runId);
    }
    return;
  }

  if (action === 'share_fail') {
    activeRunId++;
    clearTimers();
    if (shareActive) {
      shareActive = false;
      bus.emit('transfer:finish', { ok: false });
    }
    bus.emit('toast:show', { icon: 'warn', title: (p.text || 'Transfer failed').trim(), ms: 2400 });
    bus.emit('smart:sync');
  }
}

export function resetNexusShareState(): void {
  activeRunId++;
  lastShareTs = 0;
  shareActive = false;
  shareDir = 'rx';
  shareStartedAt = 0;
  shareFileName = '';
  shareDevice = 'Phone';
  clearTimers();
}

let shareListenersBound = false;

export function initNexusShare(): void {
  listenTauri<NexusSharePayload | string>('nexus-share', (event) => {
    handleNexusSharePayload(event?.payload);
  });

  if (!shareListenersBound) {
    shareListenersBound = true;
    document.getElementById('c-transfer-cancel-btn')?.addEventListener('click', () => {
      if (!shareActive) return;
      activeRunId++;
      clearTimers();
      shareActive = false;
      bus.emit('transfer:finish', { ok: false });
      bus.emit('smart:sync');
    });
  }
}
