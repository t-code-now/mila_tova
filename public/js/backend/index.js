import { CONFIG } from '../config.js';

const mod = CONFIG.backend === 'firebase' ? await import('./firebase.js') : await import('./local.js');
export const backend = mod.backend;
