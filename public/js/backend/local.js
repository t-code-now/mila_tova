// Browser-only data layer (used by the preview). Everything is stored in this browser
// (localStorage); several tabs of the same browser update each other live (BroadcastChannel).
// The Firebase data layer implements exactly the same functions.
import { LIMITS } from '../options.js';
import { BackendError, buildNote, cleanNoteFields, cleanText, periodKey as dayKey, msUntilReset as msUntilMidnight, randomId, sha256, validTz } from './shared.js';

const KEY = 'mt:local:db2';
const DEFAULT_TZ = 'Asia/Jerusalem';
export const DEMO_BOARD = 'demo01';
export const DEMO_USER = 'demo';
export const DEMO_PASS = '123456';

function load() {
  try {
    const db = JSON.parse(localStorage.getItem(KEY));
    if (db && db.boards && db.managers) { db.requests ||= []; return db; }
  } catch { /* empty or blocked */ }
  return { boards: {}, managers: {}, requests: [] };
}
let mem = load();
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(mem)); } catch { /* keep in memory */ }
}
function reload() { mem = load(); }

// ---------------------------------------------------------------- live events between tabs
const tabId = randomId(8);
let bc = null;
try { bc = new BroadcastChannel('mila-tova-local'); bc.unref?.(); } catch { /* old browser */ }
const listeners = new Map(); // boardId -> Set(handlers)
function emit(boardId, event, data, { local = true } = {}) {
  if (local) for (const on of listeners.get(boardId) || []) on[event]?.(data);
  bc?.postMessage({ boardId, event, data, from: tabId });
}
const seen = new Map();
bc?.addEventListener('message', (e) => {
  const { boardId, event, data, from } = e.data || {};
  if (from === tabId) return;
  if (event === 'alive') { seen.set(from, Date.now()); return; }
  reload();
  for (const on of listeners.get(boardId) || []) on[event]?.(data);
});
function online() {
  const now = Date.now();
  for (const [k, t] of seen) if (now - t > 12000) seen.delete(k);
  return seen.size + 1;
}
setInterval(() => bc?.postMessage({ event: 'alive', from: tabId }), 4000).unref?.();
bc?.postMessage({ event: 'alive', from: tabId });

// ---------------------------------------------------------------- demo content
const SAMPLES = [
  { text: 'יונה את אלופה!!!', to: 'יונה', color: 'lemon', font: 'karantina', sticker: '🤩', mins: 95 },
  { text: 'יישר כח לכולם!! השבוע היה מטורף ועמדנו בזה ביחד 💪', color: 'mint', font: 'playpen', from: 'שירה', mins: 80 },
  { text: 'תודה על העזרה אתמול עם המקרן 🙏', to: 'דוד', color: 'lilac', font: 'rubik', from: 'מיכל', sticker: '🙏', mins: 64 },
  { text: 'לכל צוות שכבה ט׳ – אתם פשוט מדהימים. הטיול היה מושלם והילדים חזרו עם חיוך ענק. תודה תודה תודה! 🌈✨', to: 'צוות שכבה ט׳', color: 'rainbow', font: 'varela', sticker: '🌈', mins: 50 },
  { text: 'הקפה של הבוקר עליי ☕😊', color: 'chalk', font: 'amatic', from: 'רונן', mins: 41 },
  { text: 'השיעור שלך היום היה השראה', to: 'רחל', color: 'sunset', font: 'frank', sticker: '🏆', mins: 30 },
  { text: 'כל הכבוד על הסבלנות 🌸', color: 'sky', font: 'solitreo', from: 'אורית', mins: 18 },
  { text: 'מילה טובה – כח גדול!', color: 'galaxy', font: 'suez', sticker: '✨', mins: 6 },
];
function seedDemo(b) {
  b.notes = SAMPLES.map((s) => {
    const n = buildNote(s);
    n.createdAt = Date.now() - s.mins * 60000;
    n.author = '';
    n.likers = Array.from({ length: Math.floor(Math.random() * 4) }, () => randomId(6));
    return n;
  }).sort((a, c) => a.createdAt - c.createdAt);
}
let demoReady = null;
export function ensureDemo() {
  demoReady ||= (async () => {
    reload();
    if (!mem.managers[DEMO_USER]) {
      const salt = randomId(12);
      mem.managers[DEMO_USER] = { user: DEMO_USER, salt, hash: await sha256(salt + DEMO_PASS), createdAt: Date.now() };
    }
    if (!mem.boards[DEMO_BOARD]) {
      const b = newBoard(DEMO_BOARD, 'חדר מורים – לוח הדגמה', DEFAULT_TZ, DEMO_USER);
      seedDemo(b);
      mem.boards[DEMO_BOARD] = b;
      const b2 = newBoard('demo02', 'צוות שכבה ט׳', DEFAULT_TZ, DEMO_USER);
      b2.accessHash = await sha256('demo02:2580');
      mem.boards[b2.id] = b2;
    }
    save();
  })();
  return demoReady;
}

// ---------------------------------------------------------------- helpers
function newBoard(id, name, tz, owner) {
  return { id, name, tz, day: dayKey(tz), owner, locked: false, accessHash: '', notes: [], createdAt: Date.now() };
}
function getRaw(id) {
  const b = typeof id === 'string' && mem.boards[id];
  if (!b) throw new BackendError(404, 'הלוח לא נמצא');
  const today = dayKey(b.tz);
  if (b.day !== today) {
    b.day = today;
    b.notes = [];
    if (id === DEMO_BOARD) seedDemo(b);
    save();
    emit(id, 'reset', { day: today, msUntilReset: msUntilMidnight(b.tz) });
  }
  return b;
}
const pubNote = (n) => {
  const { author, likers, clientId, ...rest } = n;
  return { ...rest, likes: likers.length };
};
const boardInfo = (b) => ({ id: b.id, name: b.name, tz: b.tz, day: b.day, locked: !!b.locked, hasCode: !!b.accessHash });
const pubBoard = (b) => ({ ...boardInfo(b), msUntilReset: msUntilMidnight(b.tz), online: online(), notes: b.notes.map(pubNote) });

async function managerOk(cred) {
  if (!cred?.user || !cred?.token) return null;
  const m = mem.managers[cred.user.toLowerCase()];
  return m && m.hash === cred.token ? m : null;
}
async function requireManager(cred) {
  reload();
  const m = await managerOk(cred);
  if (!m) throw new BackendError(401, 'צריך להתחבר מחדש לדף הניהול');
  return m;
}
async function requireOwner(cred, id) {
  const m = await requireManager(cred);
  const b = getRaw(id);
  if (b.owner !== m.user.toLowerCase()) throw new BackendError(403, 'הלוח הזה לא שלך');
  return b;
}
async function isOwner(cred, b) {
  const m = await managerOk(cred);
  return !!m && b.owner === m.user.toLowerCase();
}
async function requireAccess(b, accessCode, cred) {
  if (!b.accessHash || (await isOwner(cred, b))) return;
  if (!accessCode || (await sha256(`${b.id}:${accessCode}`)) !== b.accessHash) {
    const e = new BackendError(403, accessCode ? 'קוד הכניסה שגוי' : 'הלוח הזה נעול בקוד כניסה');
    e.needCode = true;
    throw e;
  }
}
function checkCodeFormat(code) {
  if (code && !/^\d{4,8}$/.test(code)) throw new BackendError(400, 'קוד הכניסה צריך להיות 4–8 ספרות');
}

// ---------------------------------------------------------------- API
export const backend = {
  // ---- managers
  async registerManager(user, pass) {
    user = cleanText(user, 30);
    if (!/^[\p{L}\p{N}_.-]{3,30}$/u.test(user)) throw new BackendError(400, 'שם משתמש: 3–30 אותיות/ספרות, בלי רווחים');
    if (typeof pass !== 'string' || pass.length < 6) throw new BackendError(400, 'הסיסמה צריכה לפחות 6 תווים');
    reload();
    const key = user.toLowerCase();
    if (mem.managers[key]) throw new BackendError(409, 'שם המשתמש תפוס – בחרו שם אחר');
    const salt = randomId(12);
    const hash = await sha256(salt + pass);
    mem.managers[key] = { user, salt, hash, createdAt: Date.now() };
    save();
    return { user, token: hash };
  },
  async loginManager(user, pass) {
    reload();
    const m = mem.managers[String(user || '').trim().toLowerCase()];
    if (!m || (await sha256(m.salt + pass)) !== m.hash) throw new BackendError(401, 'שם משתמש או סיסמה שגויים');
    return { user: m.user, token: m.hash };
  },
  async listBoards(cred) {
    const m = await requireManager(cred);
    const key = m.user.toLowerCase();
    return Object.values(mem.boards)
      .filter((b) => b.owner === key)
      .map((b) => { getRaw(b.id); return { ...boardInfo(b), noteCount: b.notes.length, createdAt: b.createdAt }; })
      .sort((a, b) => b.createdAt - a.createdAt);
  },
  async createBoard(cred, { name, tz, accessCode }) {
    const m = await requireManager(cred);
    name = cleanText(name, LIMITS.boardName);
    if (!name) throw new BackendError(400, 'צריך לתת שם ללוח');
    checkCodeFormat(accessCode);
    tz = validTz(tz) ? tz : DEFAULT_TZ;
    let id;
    do id = randomId(6); while (mem.boards[id]);
    const b = newBoard(id, name, tz, m.user.toLowerCase());
    if (accessCode) b.accessHash = await sha256(`${id}:${accessCode}`);
    mem.boards[id] = b;
    save();
    return { ...boardInfo(b), noteCount: 0, createdAt: b.createdAt };
  },
  async updateBoard(cred, id, { name, locked, accessCode }) {
    const b = await requireOwner(cred, id);
    if (name !== undefined) {
      name = cleanText(name, LIMITS.boardName);
      if (!name) throw new BackendError(400, 'צריך לתת שם ללוח');
      b.name = name;
    }
    if (locked !== undefined) b.locked = !!locked;
    if (accessCode !== undefined) {
      checkCodeFormat(accessCode);
      b.accessHash = accessCode ? await sha256(`${id}:${accessCode}`) : '';
    }
    save();
    emit(id, 'board', boardInfo(b));
    return { ...boardInfo(b), noteCount: b.notes.length, createdAt: b.createdAt };
  },
  async deleteBoard(cred, id) {
    await requireOwner(cred, id);
    delete mem.boards[id];
    save();
    emit(id, 'gone', {});
    return { ok: true };
  },
  async getBoardLogo(cred, id) {
    const b = await requireOwner(cred, id);
    return b.logo || '';
  },
  async setBoardLogo(cred, id, dataUrl) {
    const b = await requireOwner(cred, id);
    b.logo = dataUrl || '';
    save();
    return { ok: true };
  },
  async clearBoard(cred, id) {
    const b = await requireOwner(cred, id);
    b.notes = [];
    save();
    emit(id, 'reset', { day: b.day, msUntilReset: msUntilMidnight(b.tz), manual: true });
    return { ok: true };
  },
  async isOwner(cred, id) {
    reload();
    try { return await isOwner(cred, getRaw(id)); } catch { return false; }
  },

  // ---- "request a board" (home page form → manager page inbox)
  async submitRequest(data) {
    reload();
    const r = { id: randomId(12), ...data, status: 'new', createdAt: Date.now() };
    mem.requests.push(r);
    save();
    return { id: r.id };
  },
  async listRequests(cred) {
    await requireManager(cred);
    return [...mem.requests].sort((a, b) => b.createdAt - a.createdAt);
  },
  async setRequestStatus(cred, id, status) {
    await requireManager(cred);
    const r = mem.requests.find((x) => x.id === id);
    if (r) r.status = status === 'done' ? 'done' : 'new';
    save();
    return { ok: true };
  },
  async deleteRequest(cred, id) {
    await requireManager(cred);
    mem.requests = mem.requests.filter((x) => x.id !== id);
    save();
    return { ok: true };
  },

  // ---- a board
  async getBoard(id, { accessCode, cred } = {}) {
    reload();
    const b = getRaw(id);
    await requireAccess(b, accessCode, cred);
    return pubBoard(b);
  },
  async addNote(id, payload, { accessCode, cred } = {}) {
    reload();
    const b = getRaw(id);
    await requireAccess(b, accessCode, cred);
    if (b.locked && !(await isOwner(cred, b))) throw new BackendError(423, 'הלוח נעול לכתיבה כרגע 🔒');
    if (b.notes.length >= LIMITS.notesPerDay) throw new BackendError(409, 'הלוח מלא להיום 🎉');
    const dup = payload.clientId && b.notes.find((n) => n.clientId === payload.clientId);
    if (dup) return pubNote(dup);
    const n = buildNote(payload);
    n.author = payload.authorToken ? await sha256(payload.authorToken) : '';
    n.likers = [];
    b.notes.push(n);
    save();
    emit(id, 'note', pubNote(n), { local: false });
    return pubNote(n);
  },
  async updateNote(id, nid, payload, { authorToken, accessCode, cred } = {}) {
    reload();
    const b = getRaw(id);
    await requireAccess(b, accessCode, cred);
    const n = b.notes.find((x) => x.id === nid);
    if (!n) throw new BackendError(404, 'הפתק לא נמצא (אולי כבר נמחק)');
    const isAuthor = !!authorToken && !!n.author && (await sha256(authorToken)) === n.author;
    const owner = await isOwner(cred, b);
    if (!isAuthor && !owner) throw new BackendError(403, 'רק מי שכתב/ה את הפתק או מנהל/ת הלוח יכולים לערוך אותו');
    if (b.locked && !owner) throw new BackendError(423, 'הלוח נעול לכתיבה כרגע 🔒');
    Object.assign(n, cleanNoteFields(payload), { editedAt: Date.now() });
    save();
    emit(id, 'update', pubNote(n), { local: false });
    return pubNote(n);
  },
  async deleteNote(id, nid, { authorToken, cred } = {}) {
    reload();
    const b = getRaw(id);
    const n = b.notes.find((x) => x.id === nid);
    if (!n) throw new BackendError(404, 'הפתק לא נמצא (אולי כבר נמחק)');
    const isAuthor = authorToken && n.author && (await sha256(authorToken)) === n.author;
    if (!isAuthor && !(await isOwner(cred, b))) throw new BackendError(403, 'רק מי שכתב/ה את הפתק או מנהל/ת הלוח יכולים למחוק');
    b.notes = b.notes.filter((x) => x !== n);
    save();
    emit(id, 'delete', { id: nid }, { local: false });
    return { ok: true };
  },
  async toggleLike(id, nid, clientToken, { accessCode, cred } = {}) {
    reload();
    const b = getRaw(id);
    await requireAccess(b, accessCode, cred);
    const n = b.notes.find((x) => x.id === nid);
    if (!n) throw new BackendError(404, 'הפתק לא נמצא');
    const who = await sha256(clientToken);
    const i = n.likers.indexOf(who);
    if (i === -1) n.likers.push(who);
    else n.likers.splice(i, 1);
    save();
    emit(id, 'like', { id: nid, likes: n.likers.length }, { local: false });
    return { likes: n.likers.length, liked: i === -1 };
  },
  // Live updates. `on` = { open, error, note, update, delete, like, reset, presence, board, gone }.
  subscribe(id, on) {
    let set = listeners.get(id);
    if (!set) listeners.set(id, (set = new Set()));
    set.add(on);
    setTimeout(() => on.open?.(), 0);
    const timer = setInterval(() => {
      on.presence?.({ online: online() });
      try { reload(); getRaw(id); } catch { /* board gone */ }
    }, 5000);
    return {
      close() { set.delete(on); clearInterval(timer); },
      reconnect() {},
    };
  },
};
