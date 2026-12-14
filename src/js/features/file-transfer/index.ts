// Inex Drop & File Transfer Module (Quick Share + P2P WebRTC Direct Sharing + Side Rail + Nexus Share)
export * from './rail.js';
export * from './quick-share.js';
export * from './p2p.js';
export * from './nexus-share.js';

import { initQuickShare } from './quick-share.js';
import { initP2P } from './p2p.js';
import { initDropRail } from './rail.js';
import { initNexusShare } from './nexus-share.js';

export function initFileTransfer(): void {
  initQuickShare();
  initP2P();
  initDropRail();
  initNexusShare();
}
