// Helpers shared by the client-side data layers.
import { COLORS, FONTS, LIMITS } from '../options.js';
import { CONFIG } from '../config.js';

const COLOR_IDS = new Set(COLORS.map((c) => c.id));
const FONT_IDS = new Set(FONTS.map((f) => f.id));
export const PIN_COLORS = ['#e63946', '#2a9d8f', '#f4a261', '#457b9d', '#9b5de5', '#06d6a0', '#ff006e', '#ffbe0b'];

export class BackendError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function partsIn(tz, d = new Date()) {
  const f = new Intl.DateTimeFormat('en-US', {
    timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  });
  const o = {};
  for (const p of f.formatToParts(d)) o[p.type] = p.value;
  return o;
}
export function dayKey(tz) {
  const p = partsIn(tz);
  return `${p.year}-${p.month}-${p.day}`;
}
export function msUntilMidnight(tz) {
  const now = new Date();
  const p = partsIn(tz, now);
  const elapsed = ((+p.hour * 60 + +p.minute) * 60 + +p.second) * 1000 + now.getMilliseconds();
  return Math.max(1000, 86400000 - elapsed);
}
// Weekly trial: until CONFIG.weeklyResetUntil, a board keeps its notes for the whole week
// (Sunday–Saturday) instead of one day. The week is named after its Sunday, e.g. "2026-12-06".
export function isWeekly(tz) {
  const until = CONFIG.weeklyResetUntil;
  return !!until && dayKey(tz) < until;
}
function weekdayIn(tz) {
  const w = new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'short' }).format(new Date());
  return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(w);
}
export function periodKey(tz) {
  const today = dayKey(tz);
  if (!isWeekly(tz)) return today;
  const [y, m, d] = today.split('-').map(Number);
  const sunday = new Date(Date.UTC(y, m - 1, d - weekdayIn(tz)));
  return sunday.toISOString().slice(0, 10);
}
export function msUntilReset(tz) {
  if (!isWeekly(tz)) return msUntilMidnight(tz);
  const daysLeft = 6 - weekdayIn(tz); // full days after today until Sunday 00:00
  return msUntilMidnight(tz) + daysLeft * 86400000;
}
export function validTz(tz) {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';
export function randomId(len) {
  const a = crypto.getRandomValues(new Uint8Array(len));
  return [...a].map((b) => ALPHABET[b % ALPHABET.length]).join('');
}
export async function sha256(s) {
  if (crypto.subtle) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(s)));
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  let h = 0x811c9dc5;
  for (const ch of String(s)) h = Math.imul(h ^ ch.charCodeAt(0), 0x01000193) >>> 0;
  return 'f' + h.toString(16);
}

export function cleanText(v, max, multiline = false) {
  if (typeof v !== 'string') return '';
  let s = v.normalize('NFC').replace(/\r\n?/g, '\n');
  s = s.replace(multiline ? /[\u0000-\u0009\u000B-\u001F\u007F]/g : /[\u0000-\u001F\u007F]/g, '');
  if (multiline) s = s.replace(/\n{3,}/g, '\n\n');
  s = s.trim();
  const chars = [...s];
  return chars.length > max ? chars.slice(0, max).join('') : s;
}
const STICKER_RE = /^(?:\p{Extended_Pictographic}|\p{Emoji_Component}|‍|️)+$/u;
// A sticker is an emoji, optionally with its style: "f:" = animated 3D, "n:" = classic animated.
export function cleanSticker(v) {
  if (typeof v !== 'string' || !v) return '';
  const m = v.match(/^([fn]:)?(.+)$/su);
  const e = m[2];
  if (e.length > 24 || !STICKER_RE.test(e)) return '';
  return /\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(e) ? (m[1] || '') + e : '';
}

// The parts of a note its author chooses (validated like the server would).
export function cleanNoteFields(payload) {
  const text = cleanText(payload.text, LIMITS.text, true);
  if (!text) throw new BackendError(400, 'הפתק ריק');
  return {
    text,
    to: cleanText(payload.to, LIMITS.person),
    from: cleanText(payload.from, LIMITS.person),
    color: COLOR_IDS.has(payload.color) ? payload.color : COLORS[0].id,
    font: FONT_IDS.has(payload.font) ? payload.font : FONTS[0].id,
    sticker: cleanSticker(payload.sticker),
  };
}

// A new note: the author's fields plus a random look (tilt, pin or tape).
export function buildNote(payload) {
  return {
    id: randomId(10),
    clientId: typeof payload.clientId === 'string' ? payload.clientId.slice(0, 64) : '',
    ...cleanNoteFields(payload),
    rot: Math.round((Math.random() * 8 - 4) * 10) / 10,
    pin: Math.random() < 0.5 ? 'pin' : 'tape',
    pinColor: PIN_COLORS[Math.floor(Math.random() * PIN_COLORS.length)],
    createdAt: Date.now(),
  };
}
