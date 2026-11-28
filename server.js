// "מילה טובה – כח גדול!" — zero-dependency Node.js server.
// Serves the web app, stores boards in a JSON file, pushes live updates with
// Server-Sent Events and clears every board at midnight (in the board's time zone).

import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { COLORS, FONTS, LIMITS } from './public/js/options.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const PUBLIC_DIR = path.join(__dirname, 'public');
const DEFAULT_TZ = process.env.DEFAULT_TZ || 'Asia/Jerusalem';

const COLOR_IDS = new Set(COLORS.map((c) => c.id));
const FONT_IDS = new Set(FONTS.map((f) => f.id));
const PIN_COLORS = ['#e63946', '#2a9d8f', '#f4a261', '#457b9d', '#9b5de5', '#06d6a0', '#ff006e', '#ffbe0b'];

// ---------------------------------------------------------------- storage

let db = { boards: {} };
try {
  db = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
  if (!db || typeof db.boards !== 'object') db = { boards: {} };
} catch {
  /* first run */
}

let saveTimer = null;
let saving = false;
function save() {
  if (saveTimer) return;
  saveTimer = setTimeout(flush, 200);
}
async function flush() {
  saveTimer = null;
  if (saving) return save();
  saving = true;
  try {
    await fsp.mkdir(DATA_DIR, { recursive: true });
    const tmp = DB_FILE + '.tmp';
    await fsp.writeFile(tmp, JSON.stringify(db));
    await fsp.rename(tmp, DB_FILE); // atomic replace: a crash never leaves a half-written file
  } catch (e) {
    console.error('save failed', e);
  } finally {
    saving = false;
  }
}
function flushSync() {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(DB_FILE + '.tmp', JSON.stringify(db));
    fs.renameSync(DB_FILE + '.tmp', DB_FILE);
  } catch (e) {
    console.error('final save failed', e);
  }
}

// ---------------------------------------------------------------- time helpers

const dtfCache = new Map();
function partsIn(tz, d = new Date()) {
  let f = dtfCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit',
    });
    dtfCache.set(tz, f);
  }
  const o = {};
  for (const p of f.formatToParts(d)) o[p.type] = p.value;
  return o;
}
export function dayKey(tz, d = new Date()) {
  const p = partsIn(tz, d);
  return `${p.year}-${p.month}-${p.day}`;
}
function msUntilMidnight(tz) {
  const now = new Date();
  const p = partsIn(tz, now);
  const elapsed = ((+p.hour * 60 + +p.minute) * 60 + +p.second) * 1000 + now.getMilliseconds();
  return Math.max(1000, 86400000 - elapsed);
}
function validTz(tz) {
  if (typeof tz !== 'string' || tz.length > 64) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------- helpers

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
const sha = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const ID_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';
function randomId(len) {
  const bytes = crypto.randomBytes(len);
  let s = '';
  for (let i = 0; i < len; i++) s += ID_ALPHABET[bytes[i] % ID_ALPHABET.length];
  return s;
}
function hashPin(pin, salt = crypto.randomBytes(16).toString('hex')) {
  return { salt, hash: crypto.scryptSync(pin, salt, 32).toString('hex') };
}
function cleanText(v, max, { multiline = false } = {}) {
  if (typeof v !== 'string') return '';
  let s = v.normalize('NFC').replace(/\r\n?/g, '\n');
  // strip control chars (keep newlines in multiline text)
  s = s.replace(multiline ? /[\u0000-\u0009\u000B-\u001F\u007F]/g : /[\u0000-\u001F\u007F]/g, '');
  if (multiline) s = s.replace(/\n{3,}/g, '\n\n');
  s = s.trim();
  const chars = [...s];
  if (chars.length > max) s = chars.slice(0, max).join('');
  return s;
}
const STICKER_RE = /^(?:\p{Extended_Pictographic}|\p{Emoji_Component}|‍|️)+$/u;
function cleanSticker(v) {
  if (typeof v !== 'string' || !v) return '';
  if (v.length > 24 || !STICKER_RE.test(v) || !/\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(v)) return '';
  return v;
}

const hits = new Map();
function limited(key, max, windowMs) {
  const now = Date.now();
  const arr = (hits.get(key) || []).filter((t) => now - t < windowMs);
  arr.push(now);
  hits.set(key, arr);
  return arr.length > max;
}
setInterval(() => {
  const now = Date.now();
  for (const [k, arr] of hits) if (!arr.some((t) => now - t < 15 * 60e3)) hits.delete(k);
}, 5 * 60e3).unref();

function clientIp(req) {
  const xf = req.headers['x-forwarded-for'];
  return (typeof xf === 'string' && xf.split(',')[0].trim()) || req.socket.remoteAddress || '?';
}

function send(res, status, body, headers = {}) {
  const data = JSON.stringify(body);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
  res.end(data);
}

async function readJson(req, limit = 16 * 1024) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new HttpError(413, 'הבקשה גדולה מדי');
    chunks.push(chunk);
  }
  if (!chunks.length) return {};
  try {
    const v = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    return v && typeof v === 'object' ? v : {};
  } catch {
    throw new HttpError(400, 'בקשה לא תקינה');
  }
}

// ---------------------------------------------------------------- boards

function getBoard(id) {
  const b = typeof id === 'string' && db.boards[id.toLowerCase()];
  if (!b) throw new HttpError(404, 'הלוח לא נמצא');
  ensureDay(b);
  b.lastSeen = Date.now();
  return b;
}

function ensureDay(b) {
  const today = dayKey(b.tz);
  if (b.day !== today) {
    const hadNotes = b.notes.length > 0;
    b.notes = [];
    b.day = today;
    save();
    broadcast(b.id, 'reset', { day: today, msUntilReset: msUntilMidnight(b.tz) });
    return hadNotes;
  }
  return false;
}

const publicNote = (n) => ({
  id: n.id, text: n.text, to: n.to, from: n.from, color: n.color, font: n.font,
  sticker: n.sticker, rot: n.rot, pin: n.pin, pinColor: n.pinColor, createdAt: n.createdAt,
  likes: n.likers.length,
});
const publicBoard = (b) => ({
  id: b.id, name: b.name, tz: b.tz, day: b.day, msUntilReset: msUntilMidnight(b.tz),
  online: streams.get(b.id)?.size || 0, notes: b.notes.map(publicNote),
});

function checkAdmin(req, b) {
  const pin = req.headers['x-admin-pin'];
  if (typeof pin !== 'string' || !pin) return false;
  if (limited(`pin:${clientIp(req)}:${b.id}`, 10, 5 * 60e3)) throw new HttpError(429, 'יותר מדי ניסיונות. נסו שוב בעוד כמה דקות');
  const { hash } = hashPin(pin.slice(0, 32), b.pin.salt);
  return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(b.pin.hash, 'hex'));
}
function requireAdmin(req, b) {
  if (!checkAdmin(req, b)) throw new HttpError(403, 'קוד מנהל שגוי');
}

// ---------------------------------------------------------------- live updates (SSE)

const streams = new Map(); // boardId -> Set<res>
function broadcast(boardId, event, data) {
  const set = streams.get(boardId);
  if (!set) return;
  const msg = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const res of set) res.write(msg);
}
setInterval(() => {
  for (const set of streams.values()) for (const res of set) res.write(': ping\n\n');
}, 25e3).unref();

function openStream(req, res, b) {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-store, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.write('retry: 3000\n\n');
  let set = streams.get(b.id);
  if (!set) streams.set(b.id, (set = new Set()));
  set.add(res);
  broadcast(b.id, 'presence', { online: set.size });
  req.on('close', () => {
    set.delete(res);
    if (!set.size) streams.delete(b.id);
    else broadcast(b.id, 'presence', { online: set.size });
  });
}

// ---------------------------------------------------------------- API

async function api(req, res, url) {
  const parts = url.pathname.split('/').filter(Boolean).slice(1); // drop "api"
  const m = req.method;

  if (parts[0] === 'health') return send(res, 200, { ok: true });
  if (parts[0] !== 'boards') throw new HttpError(404, 'לא נמצא');

  // POST /api/boards
  if (parts.length === 1 && m === 'POST') {
    if (limited(`create:${clientIp(req)}`, 10, 60 * 60e3)) throw new HttpError(429, 'נפתחו יותר מדי לוחות. נסו שוב מאוחר יותר');
    const body = await readJson(req);
    const name = cleanText(body.name, LIMITS.boardName);
    const pin = typeof body.pin === 'string' ? body.pin.trim() : '';
    if (!name) throw new HttpError(400, 'צריך לתת שם ללוח');
    if (!/^\d{4,8}$/.test(pin)) throw new HttpError(400, 'קוד המנהל צריך להיות 4–8 ספרות');
    const tz = validTz(body.tz) ? body.tz : DEFAULT_TZ;
    let id;
    do id = randomId(6); while (db.boards[id]);
    const b = { id, name, tz, day: dayKey(tz), pin: hashPin(pin), notes: [], createdAt: Date.now(), lastSeen: Date.now() };
    db.boards[id] = b;
    save();
    return send(res, 201, publicBoard(b));
  }

  const b = getBoard(parts[1]);
  const rest = parts.slice(2);

  if (rest.length === 0 && m === 'GET') return send(res, 200, publicBoard(b));

  if (rest.length === 0 && m === 'PATCH') {
    requireAdmin(req, b);
    const body = await readJson(req);
    const name = cleanText(body.name, LIMITS.boardName);
    if (name) b.name = name;
    if (typeof body.newPin === 'string' && /^\d{4,8}$/.test(body.newPin)) b.pin = hashPin(body.newPin);
    save();
    broadcast(b.id, 'board', { name: b.name });
    return send(res, 200, publicBoard(b));
  }

  if (rest[0] === 'events' && m === 'GET') return openStream(req, res, b);

  if (rest[0] === 'admin' && m === 'POST') {
    requireAdmin(req, b);
    return send(res, 200, { ok: true });
  }

  if (rest[0] === 'clear' && m === 'POST') {
    requireAdmin(req, b);
    b.notes = [];
    save();
    broadcast(b.id, 'reset', { day: b.day, msUntilReset: msUntilMidnight(b.tz), manual: true });
    return send(res, 200, { ok: true });
  }

  if (rest[0] === 'notes' && rest.length === 1 && m === 'POST') {
    if (limited(`note:${clientIp(req)}:${b.id}`, 12, 60e3)) throw new HttpError(429, 'רגע, רגע 🙂 נסו שוב בעוד דקה');
    if (b.notes.length >= LIMITS.notesPerDay) throw new HttpError(409, 'הלוח מלא להיום 🎉');
    const body = await readJson(req);
    const text = cleanText(body.text, LIMITS.text, { multiline: true });
    if (!text) throw new HttpError(400, 'הפתק ריק');
    const token = typeof body.authorToken === 'string' ? body.authorToken.slice(0, 100) : '';
    const clientId = typeof body.clientId === 'string' ? body.clientId.slice(0, 64) : '';
    // Idempotency: a retried send (e.g. after a network drop) must not create a duplicate.
    if (clientId) {
      const dup = b.notes.find((n) => n.clientId === clientId);
      if (dup) return send(res, 200, publicNote(dup));
    }
    const n = {
      id: randomId(10),
      clientId,
      text,
      to: cleanText(body.to, LIMITS.person),
      from: cleanText(body.from, LIMITS.person),
      color: COLOR_IDS.has(body.color) ? body.color : COLORS[0].id,
      font: FONT_IDS.has(body.font) ? body.font : FONTS[0].id,
      sticker: cleanSticker(body.sticker),
      rot: Math.round((Math.random() * 8 - 4) * 10) / 10,
      pin: Math.random() < 0.5 ? 'pin' : 'tape',
      pinColor: PIN_COLORS[Math.floor(Math.random() * PIN_COLORS.length)],
      createdAt: Date.now(),
      author: token ? sha(token) : '',
      likers: [],
    };
    b.notes.push(n);
    save();
    const pub = publicNote(n);
    broadcast(b.id, 'note', pub);
    return send(res, 201, pub);
  }

  if (rest[0] === 'notes' && rest.length >= 2) {
    const n = b.notes.find((x) => x.id === rest[1]);
    if (!n) throw new HttpError(404, 'הפתק לא נמצא (אולי כבר נמחק)');

    if (rest.length === 2 && m === 'DELETE') {
      const token = req.headers['x-author-token'];
      const isAuthor = typeof token === 'string' && token && n.author && sha(token) === n.author;
      if (!isAuthor && !checkAdmin(req, b)) throw new HttpError(403, 'רק מי שכתב/ה את הפתק או מנהל/ת הלוח יכולים למחוק');
      b.notes = b.notes.filter((x) => x !== n);
      save();
      broadcast(b.id, 'delete', { id: n.id });
      return send(res, 200, { ok: true });
    }

    if (rest[2] === 'like' && m === 'POST') {
      const body = await readJson(req);
      const who = typeof body.clientToken === 'string' && body.clientToken ? sha(body.clientToken) : '';
      if (!who) throw new HttpError(400, 'בקשה לא תקינה');
      if (limited(`like:${clientIp(req)}`, 60, 60e3)) throw new HttpError(429, 'לאט לאט 🙂');
      const i = n.likers.indexOf(who);
      if (i === -1) n.likers.push(who);
      else n.likers.splice(i, 1);
      save();
      broadcast(b.id, 'like', { id: n.id, likes: n.likers.length });
      return send(res, 200, { likes: n.likers.length, liked: i === -1 });
    }
  }

  throw new HttpError(404, 'לא נמצא');
}

// ---------------------------------------------------------------- static files

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
};
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com data:",
  "img-src 'self' data: blob: https://fonts.gstatic.com",
  "connect-src 'self'",
  "manifest-src 'self'",
  "worker-src 'self'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
].join('; ');

async function serveStatic(req, res, url) {
  let p = decodeURIComponent(url.pathname);
  const legacy = p.match(/^\/b\/([a-z0-9]+)\/?$/i); // old links → #b-<id>
  if (legacy) {
    res.writeHead(302, { Location: `/#b-${legacy[1].toLowerCase()}` });
    return res.end();
  }
  if (p === '/') p = '/index.html';
  const file = path.normalize(path.join(PUBLIC_DIR, p));
  if (!file.startsWith(PUBLIC_DIR + path.sep)) throw new HttpError(403, 'אסור');
  let st;
  try {
    st = await fsp.stat(file);
  } catch {
    st = null;
  }
  if (!st || !st.isFile()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('לא נמצא');
  }
  const etag = `"${st.size.toString(16)}-${st.mtimeMs.toString(16)}"`;
  const headers = {
    'Content-Type': MIME[path.extname(file)] || 'application/octet-stream',
    'Cache-Control': p.startsWith('/vendor/') ? 'public, max-age=86400' : 'no-cache',
    ETag: etag,
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'same-origin',
  };
  if (file.endsWith('.html')) headers['Content-Security-Policy'] = CSP;
  if (req.headers['if-none-match'] === etag) {
    res.writeHead(304, headers);
    return res.end();
  }
  res.writeHead(200, { ...headers, 'Content-Length': st.size });
  if (req.method === 'HEAD') return res.end();
  fs.createReadStream(file).pipe(res);
}

// ---------------------------------------------------------------- server

export const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    if (url.pathname.startsWith('/api/')) await api(req, res, url);
    else if (req.method === 'GET' || req.method === 'HEAD') await serveStatic(req, res, url);
    else throw new HttpError(405, 'לא נתמך');
  } catch (e) {
    if (res.headersSent) return res.end();
    if (e instanceof HttpError) send(res, e.status, { error: e.message });
    else {
      console.error(e);
      send(res, 500, { error: 'שגיאת שרת' });
    }
  }
});

// Midnight reset + cleanup of boards nobody opened for 6 months.
setInterval(() => {
  const stale = Date.now() - 180 * 86400e3;
  for (const b of Object.values(db.boards)) {
    if ((b.lastSeen || 0) < stale && !streams.has(b.id)) {
      delete db.boards[b.id];
      save();
    } else ensureDay(b);
  }
}, 15e3).unref();

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    flushSync();
    process.exit(0);
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  server.listen(PORT, HOST, () => console.log(`מילה טובה – כח גדול! רץ על http://localhost:${PORT}`));
}
