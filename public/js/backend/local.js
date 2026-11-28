// Preview data layer: everything is stored in this browser (localStorage).
// Open the preview in two tabs and they update each other live (BroadcastChannel).
import { LIMITS } from '../options.js';
import { BackendError, buildNote, cleanText, dayKey, msUntilMidnight, randomId, sha256, validTz } from './shared.js';

const KEY = 'mt:local:db';
const DEFAULT_TZ = 'Asia/Jerusalem';
export const DEMO_BOARD = 'demo01';
export const DEMO_PIN = '1234';

function load() {
  try {
    const db = JSON.parse(localStorage.getItem(KEY));
    if (db && db.boards) return db;
  } catch { /* empty or blocked */ }
  return { boards: {} };
}
let mem = load();
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(mem)); } catch { /* keep in memory */ }
}
function reload() { mem = load(); }

const tabId = randomId(8);
let bc = null;
try { bc = new BroadcastChannel('mila-tova-local'); } catch { /* old browser */ }
const listeners = new Map(); // boardId -> Set(handlers)
function emit(boardId, event, data, { local = true } = {}) {
  if (local) for (const on of listeners.get(boardId) || []) on[event]?.(data);
  bc?.postMessage({ boardId, event, data, from: tabId });
}
bc?.addEventListener('message', (e) => {
  const { boardId, event, data, from } = e.data || {};
  if (from === tabId) return;
  if (event === 'alive') { seen.set(from, Date.now()); return; }
  reload();
  for (const on of listeners.get(boardId) || []) on[event]?.(data);
});

// presence: count open tabs of the preview
const seen = new Map();
function online() {
  const now = Date.now();
  for (const [k, t] of seen) if (now - t > 12000) seen.delete(k);
  return seen.size + 1;
}
setInterval(() => bc?.postMessage({ event: 'alive', from: tabId }), 4000);
bc?.postMessage({ event: 'alive', from: tabId });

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
  }).sort((a, b) => a.createdAt - b.createdAt);
}

async function ensureDemo() {
  if (mem.boards[DEMO_BOARD]) return;
  const b = { id: DEMO_BOARD, name: 'חדר מורים – לוח הדגמה', tz: DEFAULT_TZ, day: dayKey(DEFAULT_TZ), pinHash: await sha256(DEMO_PIN), notes: [] };
  seedDemo(b);
  mem.boards[DEMO_BOARD] = b;
  save();
}

function getRaw(id) {
  const b = mem.boards[id];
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
const pubBoard = (b) => ({
  id: b.id, name: b.name, tz: b.tz, day: b.day, msUntilReset: msUntilMidnight(b.tz), online: online(),
  notes: b.notes.map(pubNote),
});
async function requireAdmin(b, pin) {
  if (!pin || (await sha256(pin)) !== b.pinHash) throw new BackendError(403, 'קוד מנהל שגוי');
}

export const backend = {
  async createBoard({ name, pin, tz }) {
    name = cleanText(name, LIMITS.boardName);
    if (!name) throw new BackendError(400, 'צריך לתת שם ללוח');
    if (!/^\d{4,8}$/.test(pin || '')) throw new BackendError(400, 'קוד המנהל צריך להיות 4–8 ספרות');
    tz = validTz(tz) ? tz : DEFAULT_TZ;
    reload();
    let id;
    do id = randomId(6); while (mem.boards[id]);
    const b = { id, name, tz, day: dayKey(tz), pinHash: await sha256(pin), notes: [] };
    mem.boards[id] = b;
    save();
    return pubBoard(b);
  },
  async getBoard(id) {
    await ensureDemo();
    reload();
    return pubBoard(getRaw(id));
  },
  async addNote(id, payload) {
    reload();
    const b = getRaw(id);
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
  async deleteNote(id, nid, { authorToken, adminPin }) {
    reload();
    const b = getRaw(id);
    const n = b.notes.find((x) => x.id === nid);
    if (!n) throw new BackendError(404, 'הפתק לא נמצא (אולי כבר נמחק)');
    const isAuthor = authorToken && n.author && (await sha256(authorToken)) === n.author;
    if (!isAuthor) await requireAdmin(b, adminPin);
    b.notes = b.notes.filter((x) => x !== n);
    save();
    emit(id, 'delete', { id: nid }, { local: false });
    return { ok: true };
  },
  async toggleLike(id, nid, clientToken) {
    reload();
    const b = getRaw(id);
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
  async checkAdmin(id, pin) {
    reload();
    return (await sha256(pin)) === getRaw(id).pinHash;
  },
  async renameBoard(id, pin, name) {
    reload();
    const b = getRaw(id);
    await requireAdmin(b, pin);
    name = cleanText(name, LIMITS.boardName);
    if (name) b.name = name;
    save();
    emit(id, 'board', { name: b.name }, { local: false });
    return pubBoard(b);
  },
  async clearBoard(id, pin) {
    reload();
    const b = getRaw(id);
    await requireAdmin(b, pin);
    b.notes = [];
    save();
    emit(id, 'reset', { day: b.day, msUntilReset: msUntilMidnight(b.tz), manual: true });
    return { ok: true };
  },
  subscribe(id, on) {
    let set = listeners.get(id);
    if (!set) listeners.set(id, (set = new Set()));
    set.add(on);
    setTimeout(() => on.open?.(), 0);
    // presence + midnight check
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
