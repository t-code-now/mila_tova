import { CONFIG } from '../config.js';

const mod =
  CONFIG.backend === 'local' ? await import('./local.js')
  : CONFIG.backend === 'firebase' ? await import('./firebase.js')
  : await import('./server.js');
export const backend = mod.backend;
