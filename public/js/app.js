import { COLORS, FONTS, QUICK_EMOJIS, EMOJI_GROUPS, STICKERS, STICKERS_3D, LIMITS, GOOGLE_FONTS_URL } from './options.js';
import { CONFIG } from './config.js';
import { isWeekly } from './backend/shared.js';
import { isShabbat, shabbatScreen } from './shabbat.js';
import { renderPoster, POSTER_THEMES } from './poster.js';
import { FIELDS, GROUP_TYPES, AGES, SIZES, CODE_CHOICES, HEARD, cleanRequest, formatRequest, whatsappLink, emailRequest } from './requests.js';
import { backend } from './backend/index.js';

// ================================================================ utilities
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const colorOf = (id) => COLORS.find((c) => c.id === id) || COLORS[0];
const fontOf = (id) => FONTS.find((f) => f.id === id) || FONTS[0];
const store = {
  get(k, def) {
    try {
      const v = localStorage.getItem(k);
      return v == null ? def : JSON.parse(v);
    } catch {
      return def;
    }
  },
  set(k, v) {
    try {
      localStorage.setItem(k, JSON.stringify(v));
    } catch { /* storage full / private mode */ }
  },
  del(k) {
    try { localStorage.removeItem(k); } catch { /* ignore */ }
  },
};
const session = {
  get: (k) => { try { return sessionStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { sessionStorage.setItem(k, v); } catch { /* ignore */ } },
  del: (k) => { try { sessionStorage.removeItem(k); } catch { /* ignore */ } },
};
function uid() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const a = crypto.getRandomValues(new Uint8Array(16));
  return [...a].map((b) => b.toString(16).padStart(2, '0')).join('');
}
// Small local hash for the display-lock code (it only protects this screen, not data).
function localHash(s) {
  let h = 0x811c9dc5;
  for (const ch of 'mila-tova:' + s) h = Math.imul(h ^ ch.charCodeAt(0), 0x01000193) >>> 0;
  return h.toString(16);
}
const token = store.get('mt:token') || (() => { const t = uid(); store.set('mt:token', t); return t; })();

function toast(msg, { error = false, ms = 3200 } = {}) {
  const el = document.createElement('div');
  el.className = 'toast' + (error ? ' error' : '');
  el.textContent = msg;
  $('#toasts').append(el);
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 300); }, ms);
}

// Routing works with a plain #hash so the app runs on any static host (GitHub Pages too).
const boardHref = (id) => `#b-${id}`;
function go(id) {
  location.hash = id ? `b-${id}` : 'home';
}
function goManage() { location.hash = 'admin'; }
window.addEventListener('hashchange', () => location.reload());

// ---------------------------------------------------------------- 3D emoji
// Every emoji is drawn as the same 3D picture (Microsoft Fluent Emoji, MIT) on every device:
// in the picker, on the note and as a sticker. Emoji without a picture fall back to the device's own.
const EMOJI_BASE = new URL('../vendor/fluent-3d/', import.meta.url).href;
const emojiCode = (e) => [...e].map((c) => c.codePointAt(0).toString(16)).join('-');
const missingEmoji = new Set();
function emojiNode(e, cls = 'emoji') {
  const chars = [...e];
  const cands = [
    emojiCode(e),
    emojiCode(e.replace(/️/g, '')),
    emojiCode(chars[0] + '️' + chars.slice(1).join('').replace(/^️/, '')),
  ].filter((c, i, arr) => arr.indexOf(c) === i && !missingEmoji.has(c));
  const fallback = () => {
    const t = document.createElement('span');
    t.className = 'emj';
    t.textContent = e;
    return t;
  };
  if (!cands.length) return fallback();
  const img = new Image();
  img.className = cls;
  img.alt = e;
  img.draggable = false;
  img.decoding = 'async';
  let i = 0;
  img.onerror = () => {
    missingEmoji.add(cands[i]);
    i++;
    if (i < cands.length) img.src = EMOJI_BASE + cands[i] + '.webp';
    else img.replaceWith(fallback());
  };
  img.src = EMOJI_BASE + cands[0] + '.webp';
  return img;
}
// Stickers are animated, like Telegram's big emoji, in two collections:
//   "f:" 3D  – Microsoft Fluent Emoji Animated (MIT)
//   "n:" classic – Google Noto Animated Emoji (CC BY 4.0)
// A sticker without a style (older notes) tries 3D, then classic. Last resort: the static 3D emoji.
const FLUENT_ANIM = new URL('../vendor/fluent-anim/', import.meta.url).href;
const NOTO_ANIM = new URL('../vendor/noto-anim/', import.meta.url).href;
const cps = (e) => [...e].map((c) => c.codePointAt(0).toString(16));
const splitSticker = (v) => (/^[fn]:/.test(v) ? [v[0], v.slice(2)] : ['', v]);
function animatedSticker(value) {
  const [style, e] = splitSticker(value);
  const full = cps(e).join('-');
  const fluent = [FLUENT_ANIM + full + '.webp'];
  const noto = [
    NOTO_ANIM + full + '.webp',
    `https://fonts.gstatic.com/s/e/notoemoji/latest/${cps(e).join('_')}/512.webp`,
    `https://fonts.gstatic.com/s/e/notoemoji/latest/${cps(e.replace(/\ufe0f/g, '')).join('_')}/512.webp`,
  ];
  const srcs = (style === 'n' ? noto : style === 'f' ? fluent : [...fluent, ...noto])
    .filter((u, i, a) => a.indexOf(u) === i);
  const img = new Image();
  img.className = 'emoji big animated';
  img.loading = 'lazy'; // the sticker tab's animations load only when it is opened
  img.alt = e;
  img.draggable = false;
  img.decoding = 'async';
  let i = 0;
  img.onerror = () => {
    i++;
    if (i < srcs.length) img.src = srcs[i];
    else img.replaceWith(emojiNode(e, 'emoji big'));
  };
  img.alt = e;
  img.src = srcs[0];
  return img;
}
function stickerNode(emoji, cls = 'note-sticker') {
  const span = document.createElement('span');
  span.className = cls;
  if (emoji) span.append(animatedSticker(emoji));
  return span;
}

const EMOJI_RE = /\p{Extended_Pictographic}|\p{Regional_Indicator}|⃣/u;
const segmenter = Intl.Segmenter ? new Intl.Segmenter('he', { granularity: 'grapheme' }) : null;
function graphemes(text) {
  if (segmenter) return [...segmenter.segment(text)].map((x) => x.segment);
  return text.match(/(?:\p{Regional_Indicator}{2}|\p{Extended_Pictographic}(?:\p{Emoji_Modifier}|️|‍\p{Extended_Pictographic})*|[\s\S])/gu) || [];
}
function setRichText(el, text) {
  el.replaceChildren();
  let buf = '';
  for (const g of graphemes(text)) {
    if (EMOJI_RE.test(g)) {
      if (buf) { el.append(buf); buf = ''; }
      el.append(emojiNode(g));
    } else buf += g;
  }
  if (buf) el.append(buf);
}

function timeAgo(t) {
  const m = Math.floor((Date.now() - t) / 60000);
  if (m < 1) return 'עכשיו';
  if (m === 1) return 'לפני דקה';
  if (m < 60) return `לפני ${m} דק׳`;
  const h = Math.floor(m / 60);
  if (h === 1) return 'לפני שעה';
  if (h === 2) return 'לפני שעתיים';
  return `לפני ${h} שעות`;
}

// ================================================================ notes
function lenClass(text) {
  const w = [...text].length + (text.split('\n').length - 1) * 14;
  if (w <= 22) return 's';
  if (w <= 60) return 'm';
  if (w <= 120) return 'l';
  if (w <= 210) return 'xl';
  return 'xxl';
}
function fillNote(el, n) {
  const c = colorOf(n.color);
  const f = fontOf(n.font);
  el.style.setProperty('--bg', c.bg);
  el.style.setProperty('--ink', c.ink);
  el.style.setProperty('--rot', `${n.rot || 0}deg`);
  el.style.setProperty('--font', f.family);
  el.style.setProperty('--fsmul', f.scale);
  el.style.setProperty('--pin', n.pinColor || '#e63946');
  el.dataset.pin = n.pin || 'pin';
  el.dataset.len = lenClass(n.text || '');
  el.classList.toggle('dark-ink', /^#f|^#e/i.test(c.ink));
  el.replaceChildren();

  const pin = document.createElement('span');
  pin.className = 'pin';
  const body = document.createElement('div');
  body.className = 'note-body';
  el.append(pin, body);
  if (n.to) {
    const to = document.createElement('div');
    to.className = 'note-to';
    setRichText(to, (/^[\u0590-\u05FF]/.test(n.to) ? 'ל' : 'ל־') + n.to);
    body.append(to);
  }
  const p = document.createElement('p');
  p.className = 'note-text';
  const inner = document.createElement('span');
  setRichText(inner, n.text || ' ');
  p.append(inner);
  body.append(p);
  const from = document.createElement('div');
  from.className = 'note-from';
  setRichText(from, n.from ? `— ${n.from}` : '— מישהו שמעריך אותך 💛');
  body.append(from);
  if (n.createdAt) {
    const meta = document.createElement('div');
    meta.className = 'note-meta';
    meta.innerHTML = '<span class="note-time"></span><span class="note-likes"></span>';
    meta.firstChild.textContent = timeAgo(n.createdAt) + (n.editedAt ? ' · נערך' : '');
    meta.firstChild.dataset.edited = n.editedAt ? '1' : '';
    meta.firstChild.dataset.t = n.createdAt;
    meta.lastChild.textContent = n.likes ? `❤️ ${n.likes}` : '';
    body.append(meta);
  }
  if (n.sticker) el.append(stickerNode(n.sticker));
  requestAnimationFrame(() => markFit(el));
}
function markFit(el) {
  const p = $('.note-text', el);
  if (p) p.classList.toggle('fits', p.scrollHeight <= p.clientHeight + 2);
}

// ================================================================ routing
const views = { home: $('#home'), board: $('#board'), manage: $('#manage') };
function show(v) {
  for (const [k, el] of Object.entries(views)) el.hidden = k !== v;
}

// ================================================================ home
function recentBoards() { return store.get('mt:recent', []); }
function rememberBoard(b) {
  const list = recentBoards().filter((x) => x.id !== b.id);
  list.unshift({ id: b.id, name: b.name, at: Date.now() });
  store.set('mt:recent', list.slice(0, 8));
}
function forgetBoard(id) { store.set('mt:recent', recentBoards().filter((x) => x.id !== id)); }

function initHome() {
  show('home');
  if (isWeekly('Asia/Jerusalem')) $('#howReset').textContent = 'הפתקים מופיעים מיד בכל המסכים. השבוע הלוח מתחיל מחדש ביום ראשון ☀️';
  for (const n of $$('.hero-notes span, #homeFoot, #howReset')) setRichText(n, n.textContent);
  const flash = store.get('mt:flash', '');
  if (flash) { store.del('mt:flash'); setTimeout(() => toast(flash, { error: true, ms: 7000 }), 300); }
  document.title = 'מילה טובה – כח גדול!';
  const list = recentBoards();
  if (list.length) {
    $('#recent').hidden = false;
    const ul = $('#recent ul');
    for (const b of list) {
      const li = document.createElement('li');
      const a = document.createElement('a');
      a.href = boardHref(b.id);
      a.textContent = b.name;
      const small = document.createElement('small');
      small.textContent = b.id;
      a.append(small);
      li.append(a);
      ul.append(li);
    }
  }
  $('#requestBtn').addEventListener('click', openRequestForm);
  $('#joinForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const v = new FormData(e.target).get('code').trim();
    const mm = v.match(/[/#]b[/-]([a-z0-9]+)(?:-(\d{4,8}))?/i) || v.match(/^([a-z0-9]{4,12})$/i);
    if (!mm) return toast('קוד לא תקין', { error: true });
    if (mm[2]) store.set(`mt:access:${mm[1].toLowerCase()}`, mm[2]);
    go(mm[1].toLowerCase());
  });
}

// ================================================================ board
let board = null;
const notes = new Map(); // id -> { data, el }
let es = null;
let resetAt = 0;
let openNoteId = null;

let isAdmin = false; // the signed-in manager owns this board
function mgr() { return store.get('mt:mgr', null); }
function accessCode(id = board?.id) { return store.get(`mt:access:${id}`, ''); }
function opts(id = board?.id) { return { accessCode: accessCode(id), cred: mgr() }; }
function mine() {
  const set = new Set(store.get(`mt:mine:${board.id}:${board.day}`, []));
  for (const [id, rec] of notes) if (rec.data.mine) set.add(id);
  return set;
}
function addMine(id) {
  const s = mine();
  s.add(id);
  store.set(`mt:mine:${board.id}:${board.day}`, [...s]);
}
function likedSet() { return new Set(store.get(`mt:liked:${board.id}:${board.day}`, [])); }

async function initBoard(id) {
  show('board');
  setupBoardUi();
  try {
    board = await backend.getBoard(id, opts(id));
  } catch (e) {
    if (e.needCode) {
      const code = await promptPin({
        title: '🔑 קוד כניסה ללוח',
        text: 'הלוח הזה נעול בקוד. הקלידו את הקוד שקיבלתם ממנהל/ת הלוח',
        verify: async (p) => {
          try {
            await backend.getBoard(id, { accessCode: p });
            return true;
          } catch (err) {
            if (err.needCode) return false;
            throw err;
          }
        },
      });
      if (!code) { go(null); return; }
      store.set(`mt:access:${id}`, code);
      return initBoard(id);
    }
    if (e.status === 404) {
      forgetBoard(id);
      if (store.get('mt:kiosk')?.board === id) store.del('mt:kiosk');
      show('home');
      initHome();
      if (CONFIG.backend === 'local') {
        toast('בתצוגה המקדימה כל לוח נשמר רק בדפדפן שבו נוצר – לכן בגלישה בסתר או במכשיר אחר הוא לא נמצא. אחרי החיבור ל-Firebase זה יעבוד מכל מכשיר.', { error: true, ms: 12000 });
      } else toast('הלוח לא נמצא 🤔 בדקו את הקוד', { error: true, ms: 5000 });
      return;
    }
    toast('אין חיבור לשרת – מנסים שוב…', { error: true });
    setTimeout(() => initBoard(id), 4000);
    return;
  }
  rememberBoard(board);
  isAdmin = await backend.isOwner(mgr(), board.id);
  checkShabbat();
  renderBoardMeta();
  renderAll(board.notes, false);
  connect();
  if (store.get('mt:kiosk')?.board === board.id) applyKiosk();
  setAdminUi();
  flushOutbox();
}

function renderBoardMeta() {
  document.title = `${board.name} · מילה טובה`;
  $('#boardName').textContent = board.name;
  const d = new Date();
  const tz = board.tz;
  const greg = new Intl.DateTimeFormat('he-IL', { weekday: 'long', day: 'numeric', month: 'long', timeZone: tz }).format(d);
  let heb = '';
  try { heb = new Intl.DateTimeFormat('he-IL-u-ca-hebrew', { day: 'numeric', month: 'long', timeZone: tz }).format(d); } catch { /* old browser */ }
  $('#dateLine').textContent = heb ? `${greg} · ${heb}` : greg;
  resetAt = Date.now() + board.msUntilReset;
  document.body.classList.toggle('board-locked', !!board.locked);
  $('#lockedBanner').hidden = !board.locked;
  $('#onlineCount').textContent = board.online ?? '';
  $('#onlineCount').hidden = board.online == null;
  $('#liveChip').title = board.online == null ? 'מחובר בזמן אמת' : 'מחוברים עכשיו';
  updateCountdown();
}
function updateCountdown() {
  if (!board) return;
  const ms = resetAt - Date.now();
  if (ms < -8000) { resetAt = Date.now() + 60000; resync(); return; }
  const mins = Math.max(0, Math.ceil(ms / 60000));
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  const left = h ? `${h} שע׳${m ? ` ו־${m} דק׳` : ''}` : `${m} דק׳`;
  if (isWeekly(board.tz)) {
    $('#emptyWhen').textContent = 'עוד אין כאן פתקים השבוע…';
    $('#resetHint').textContent = 'השבוע הלוח שומר את הפתקים כל השבוע ומתחיל מחדש ביום ראשון.';
    const days = Math.floor(mins / 1440);
    $('#resetIn').textContent = days >= 1 ? `לוח חדש ביום ראשון · עוד ${days === 1 ? 'יום' : `${days} ימים`}` : `לוח חדש ביום ראשון · עוד ${left}`;
    $('#resetChip').title = 'השבוע הפתקים נשמרים כל השבוע, והלוח מתחיל מחדש ביום ראשון';
    $('#countChip').title = 'פתקים השבוע';
  } else {
    $('#resetIn').textContent = `לוח חדש בחצות · עוד ${left}`;
  }
}
setInterval(() => {
  updateCountdown();
  for (const t of $$('.note-time')) t.textContent = timeAgo(+t.dataset.t) + (t.dataset.edited ? ' · נערך' : '');
}, 30000);

// ---------------------------------------------------------------- Shabbat (Friday 12:00 → Sunday 07:00)
let shabbatOn = false;
function shabbatNow() {
  // the manager can preview the Shabbat screen on this device only (until it's closed)
  return isShabbat(board?.tz) || session.get(`mt:shabbatPreview:${board?.id}`) === '1';
}
function checkShabbat() {
  if (!board) return;
  const on = shabbatNow();
  if (on === shabbatOn) return;
  shabbatOn = on;
  document.body.classList.toggle('shabbat-on', on);
  $('#cork').hidden = on;
  $('.shabbat-screen')?.remove();
  if (on) {
    for (const d of $$('dialog[open]')) d.close();
    document.body.append(shabbatScreen());
    const back = $('.sh-back');
    setRichText(back, back.textContent);
    if (session.get(`mt:shabbatPreview:${board.id}`) === '1' && !isShabbat(board.tz)) {
      const close = document.createElement('button');
      close.className = 'sh-preview-close';
      close.textContent = '✕ סגירת התצוגה המקדימה של השבת';
      close.addEventListener('click', () => { session.del(`mt:shabbatPreview:${board.id}`); checkShabbat(); });
      $('.shabbat-screen').append(close);
    }
  } else {
    resync(); // back on Sunday morning: load the new day's board
  }
}
setInterval(checkShabbat, 20000);

function updateCount() {
  $('#noteCount').textContent = notes.size;
  $('#empty').hidden = notes.size > 0;
}

function renderAll(list, animateNew) {
  const known = new Set(notes.keys());
  $('#notes').replaceChildren();
  notes.clear();
  for (const n of [...list].sort((a, b) => b.createdAt - a.createdAt)) {
    const el = makeNoteEl(n);
    if (animateNew && !known.has(n.id)) el.classList.add('enter');
    $('#notes').append(el);
    notes.set(n.id, { data: n, el });
  }
  updateCount();
}
function makeNoteEl(n) {
  const el = document.createElement('article');
  el.className = 'note';
  el.tabIndex = 0;
  el.dataset.id = n.id;
  el.setAttribute('role', 'button');
  fillNote(el, n);
  return el;
}
function addNote(n, { highlight = false } = {}) {
  if (notes.has(n.id)) return;
  const el = makeNoteEl(n);
  el.classList.add(highlight ? 'highlight' : 'enter');
  $('#notes').prepend(el);
  notes.set(n.id, { data: n, el });
  updateCount();
  if (highlight || document.body.classList.contains('kiosk')) {
    if (window.scrollY > 200) window.scrollTo({ top: 0, behavior: 'smooth' });
  }
}
function updateNoteEl(n) {
  const rec = notes.get(n.id);
  if (!rec) return;
  rec.data = n;
  fillNote(rec.el, n);
  if (openNoteId === n.id) {
    fillNote($('#bigNote'), { ...n, rot: -1 });
    requestAnimationFrame(() => markFit($('#bigNote')));
  }
}
function removeNote(id) {
  const rec = notes.get(id);
  if (!rec) return;
  notes.delete(id);
  rec.el.classList.add('leave');
  setTimeout(() => rec.el.remove(), 450);
  updateCount();
  if (openNoteId === id) $('#noteDialog').close();
}
function updateLikes(id, likes) {
  const rec = notes.get(id);
  if (!rec) return;
  rec.data.likes = likes;
  const l = $('.note-likes', rec.el);
  if (l) l.textContent = likes ? `❤️ ${likes}` : '';
  if (openNoteId === id) {
    $('#likeBtn span').textContent = likes;
    const big = $('.note-likes', $('#bigNote'));
    if (big) big.textContent = likes ? `❤️ ${likes}` : '';
  }
}

// ---------------------------------------------------------------- live connection
function setLive(on) {
  $('#liveChip').classList.toggle('live', on);
  $('#offlineBanner').hidden = on;
}
let everConnected = false;
let dropped = false;
function connect() {
  es?.close();
  es = backend.subscribe(board.id, {
    open() {
      setLive(true);
      if (everConnected && dropped) resync();
      everConnected = true;
      dropped = false;
      flushOutbox();
    },
    error() {
      dropped = true;
      setLive(false);
    },
    note: (n) => addNote(n),
    delete: (d) => removeNote(d.id),
    like: (d) => updateLikes(d.id, d.likes),
    presence: (d) => { $('#onlineCount').textContent = d.online; },
    update: (n) => updateNoteEl(n),
    board: (d) => {
      if (d.rekey) { location.reload(); return; }
      const wasLocked = board.locked;
      Object.assign(board, d);
      renderBoardMeta();
      if (wasLocked !== board.locked) toast(board.locked ? '🔒 הלוח ננעל לכתיבה' : '🔓 הלוח פתוח לכתיבה');
      if (board.locked && $('#composer').open && !isAdmin) $('#composer').close();
    },
    gone() {
      if (store.get('mt:kiosk')?.board === board.id) store.del('mt:kiosk');
      forgetBoard(board.id);
      document.body.classList.remove('kiosk');
      toast('הלוח הזה נמחק על ידי המנהל/ת', { error: true, ms: 5000 });
      store.set('mt:flash', 'הלוח שהיה פתוח נמחק על ידי המנהל/ת שלו');
      setTimeout(() => go(null), 2500);
    },
    reset(d) {
      const newDay = d.day !== board.day;
      board.day = d.day;
      board.msUntilReset = d.msUntilReset;
      renderBoardMeta();
      for (const id of [...notes.keys()]) removeNote(id);
      if (newDay) toast(isWeekly(board.tz) ? '☀️ שבוע חדש – לוח חדש! מי ראשון/ה לכתוב מילה טובה?' : '☀️ יום חדש – לוח חדש! מי ראשון/ה לכתוב מילה טובה?', { ms: 6000 });
      else if (d.manual) toast('הלוח נוקה 🧹');
      if (newDay && CONFIG.demo) setTimeout(resync, 500);
    },
  });
}
async function resync() {
  try {
    const b = await backend.getBoard(board.id, opts());
    board = b;
    renderBoardMeta();
    renderAll(b.notes, true);
  } catch { /* will retry on next reconnect */ }
}
window.addEventListener('online', () => { if (board) { flushOutbox(); es?.reconnect(); } });
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && board) { resync(); requestWakeLock(); }
});

// ---------------------------------------------------------------- outbox (never lose a note)
function outbox() { return store.get('mt:outbox', []); }
let flushing = false;
async function flushOutbox() {
  if (flushing || !board || shabbatOn) return;
  flushing = true;
  try {
    for (const item of outbox()) {
      if (item.board !== board.id) continue;
      try {
        const n = await backend.addNote(item.board, item.payload, opts(item.board));
        addMine(n.id);
        addNote(n);
        store.set('mt:outbox', outbox().filter((x) => x.payload.clientId !== item.payload.clientId));
        toast('📮 פתק שחיכה לחיבור נשלח ללוח!');
      } catch (e) {
        if (e.status && e.status < 500 && e.status !== 429) {
          store.set('mt:outbox', outbox().filter((x) => x.payload.clientId !== item.payload.clientId));
        } else break;
      }
    }
  } finally {
    flushing = false;
  }
}

// ================================================================ composer
const DRAFT_KEY = 'mt:draft';
const defaultDraft = () => ({
  text: '', to: '', from: '', anon: false, sticker: '',
  color: COLORS[Math.floor(Math.random() * 8)].id, font: 'playpen',
});
let draft = { ...defaultDraft(), ...store.get(DRAFT_KEY, {}) };
let emojiTarget = 'text';
let lastCaret = null;

let editingId = null; // id of the note being edited (only its author can)
let savedDraft = null;
function saveDraft() { if (!editingId) store.set(DRAFT_KEY, draft); }
function renderPreview() {
  fillNote($('#preview'), {
    text: draft.text || 'כאן תופיע המילה הטובה שלכם… ✨',
    to: draft.to.trim(),
    from: draft.anon ? '' : draft.from.trim(),
    color: draft.color, font: draft.font, sticker: draft.sticker,
    rot: -2, pin: 'pin', pinColor: '#e63946',
  });
  $('#charCount').textContent = [...draft.text].length;
  for (const b of $$('#swatches .swatch')) b.setAttribute('aria-pressed', b.dataset.id === draft.color);
  for (const b of $$('#fontList .font-btn')) b.setAttribute('aria-pressed', b.dataset.id === draft.font);
  for (const b of $$('.sticker-list .sticker-btn')) b.setAttribute('aria-pressed', b.dataset.e === draft.sticker);
}
function syncFormFromDraft() {
  const f = $('#composeForm');
  f.text.value = draft.text;
  f.to.value = draft.to;
  f.from.value = draft.from;
  f.anon.checked = draft.anon;
  f.from.disabled = draft.anon;
}
function rememberEmoji(e) {
  store.set('mt:recentEmoji', [e, ...store.get('mt:recentEmoji', []).filter((x) => x !== e)].slice(0, 24));
}
function insertEmoji(emoji) {
  rememberEmoji(emoji);
  const ta = $('#composeForm').text;
  const [s, e] = lastCaret || [ta.value.length, ta.value.length];
  const v = ta.value.slice(0, s) + emoji + ta.value.slice(e);
  if ([...v].length > LIMITS.text) return toast('הגעתם למקסימום התווים', { error: true });
  ta.value = v;
  const pos = s + emoji.length;
  lastCaret = [pos, pos];
  draft.text = v;
  saveDraft();
  renderPreview();
}

let composerBuilt = false;
function buildComposer() {
  if (composerBuilt) return;
  composerBuilt = true;
  const form = $('#composeForm');
  // quick emojis
  for (const e of QUICK_EMOJIS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.title = e;
    b.append(emojiNode(e));
    b.addEventListener('click', () => insertEmoji(e));
    $('#quickEmojis').append(b);
  }
  // colors
  for (const c of COLORS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'swatch';
    b.dataset.id = c.id;
    b.title = c.name;
    b.setAttribute('aria-label', c.name);
    b.style.setProperty('--bg', c.bg);
    b.style.setProperty('--ink', c.ink);
    b.style.color = c.ink;
    b.addEventListener('click', () => { draft.color = c.id; saveDraft(); renderPreview(); });
    $('#swatches').append(b);
  }
  // fonts
  for (const f of FONTS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'font-btn';
    b.dataset.id = f.id;
    b.innerHTML = '<b></b><small></small>';
    b.firstChild.textContent = 'מילה טובה';
    b.firstChild.style.fontFamily = f.family;
    b.firstChild.style.fontSize = `${1.35 * f.scale}rem`;
    b.lastChild.textContent = f.name;
    b.addEventListener('click', () => { draft.font = f.id; saveDraft(); renderPreview(); });
    $('#fontList').append(b);
  }
  // stickers: two animated collections; each one loads only when it is shown
  const stickerBtn = (value, label) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'sticker-btn' + (value ? '' : ' none');
    b.dataset.e = value;
    if (value) b.append(stickerNode(value, 'st'));
    else b.textContent = label;
    b.title = value ? splitSticker(value)[1] : 'בלי מדבקה';
    b.addEventListener('click', () => { draft.sticker = value; saveDraft(); renderPreview(); });
    return b;
  };
  const more = () => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'sticker-btn none';
    b.textContent = 'עוד…';
    b.addEventListener('click', () => openEmojiPicker('sticker'));
    return b;
  };
  $('#stickerList3d').append(stickerBtn('', 'בלי'), ...STICKERS_3D.map((e) => stickerBtn('f:' + e)), more());
  $('#stickerListClassic').append(stickerBtn('', 'בלי'), ...STICKERS.filter(Boolean).map((e) => stickerBtn('n:' + e)), more());
  for (const t of $$('[data-stset]')) {
    t.addEventListener('click', () => {
      for (const x of $$('[data-stset]')) x.classList.toggle('active', x === t);
      $('#stickerList3d').hidden = t.dataset.stset !== '3d';
      $('#stickerListClassic').hidden = t.dataset.stset !== 'classic';
      store.set('mt:stickerSet', t.dataset.stset);
    });
  }
  if (store.get('mt:stickerSet', '3d') === 'classic') $('[data-stset=classic]').click();

  // tabs
  for (const t of $$('.tabs .tab', form)) {
    t.addEventListener('click', () => {
      for (const x of $$('.tabs .tab', form)) x.classList.toggle('active', x === t);
      for (const p of $$('.tab-panel', form)) p.hidden = p.dataset.panel !== t.dataset.tab;
    });
  }

  form.addEventListener('input', (e) => {
    const el = e.target;
    if (el.name === 'text') draft.text = el.value;
    if (el.name === 'to') draft.to = el.value;
    if (el.name === 'from') draft.from = el.value;
    if (el.name === 'anon') { draft.anon = el.checked; form.from.disabled = el.checked; }
    saveDraft();
    renderPreview();
  });
  const ta = form.text;
  const remember = () => { lastCaret = [ta.selectionStart, ta.selectionEnd]; };
  ta.addEventListener('keyup', remember);
  ta.addEventListener('click', remember);
  ta.addEventListener('input', remember);
  ta.addEventListener('blur', remember);

  $('#moreEmojiBtn').addEventListener('click', () => openEmojiPicker('text'));
  $('#clearDraft').addEventListener('click', () => {
    draft.text = '';
    draft.to = '';
    draft.sticker = '';
    lastCaret = null;
    saveDraft();
    syncFormFromDraft();
    renderPreview();
  });
  form.addEventListener('submit', (e) => {
    if (e.submitter?.value !== 'send') return; // close button
    e.preventDefault();
    sendNote();
  });
}

function openComposer() {
  if (shabbatOn) return;
  if (board.locked && !isAdmin) return toast('🔒 הלוח נעול לכתיבה כרגע', { error: true });
  buildComposer();
  $('#composer h2').textContent = editingId ? '✏️ עריכת הפתק' : '✍️ מילה טובה';
  $('#sendBtn').textContent = editingId ? 'שמירת השינויים ✔️' : 'הדבקה על הלוח 📌';
  syncFormFromDraft();
  renderPreview();
  lastCaret = null;
  $('#composer').showModal();
  if (matchMedia('(pointer: fine)').matches) $('#composeForm').text.focus();
  touchIdle();
}

function editNote(id) {
  const rec = notes.get(id);
  if (!rec) return;
  const n = rec.data;
  $('#noteDialog').close();
  savedDraft = draft;
  editingId = id;
  draft = { text: n.text, to: n.to || '', from: n.from || savedDraft.from || '', anon: !n.from, color: n.color, font: n.font, sticker: n.sticker || '' };
  openComposer();
}
function endEditing() {
  if (!editingId) return;
  editingId = null;
  draft = savedDraft;
  savedDraft = null;
}
async function saveEdit() {
  const id = editingId;
  const btn = $('#sendBtn');
  btn.disabled = true;
  try {
    const n = await backend.updateNote(board.id, id, {
      text: draft.text.trim(), to: draft.to.trim(), from: draft.anon ? '' : draft.from.trim(),
      color: draft.color, font: draft.font, sticker: draft.sticker,
    }, { authorToken: token, ...opts() });
    $('#composer').close();
    updateNoteEl(n);
    notes.get(n.id)?.el.classList.add('highlight');
    toast('✔️ הפתק עודכן');
  } catch (e) {
    toast(e.message, { error: true });
  } finally {
    btn.disabled = false;
  }
}

async function sendNote() {
  const text = draft.text.trim();
  if (!text) {
    toast('כתבו משהו קטן ונחמד 🙂', { error: true });
    $('#composeForm').text.focus();
    return;
  }
  if (editingId) return saveEdit();
  const payload = {
    clientId: uid(), authorToken: token, text,
    to: draft.to.trim(), from: draft.anon ? '' : draft.from.trim(),
    color: draft.color, font: draft.font, sticker: draft.sticker,
  };
  const btn = $('#sendBtn');
  btn.disabled = true;
  // Put the note in the outbox first, so even a crash or a dead network doesn't lose it.
  store.set('mt:outbox', [...outbox(), { board: board.id, payload }]);
  const clearSent = () => {
    draft.text = '';
    draft.to = '';
    draft.sticker = '';
    saveDraft();
    $('#composer').close();
  };
  try {
    const n = await backend.addNote(board.id, payload, opts());
    store.set('mt:outbox', outbox().filter((x) => x.payload.clientId !== payload.clientId));
    addMine(n.id);
    clearSent();
    if (notes.has(n.id)) {
      notes.get(n.id).el.classList.add('highlight');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else addNote(n, { highlight: true });
    toast('📌 הפתק נתלה על הלוח – תודה שאת/ה מפיצ/ה טוב! 💛');
  } catch (e) {
    if (!e.status || e.status >= 500) {
      clearSent();
      toast('אין חיבור כרגע – הפתק שמור ויישלח אוטומטית 📮', { ms: 5000 });
    } else {
      store.set('mt:outbox', outbox().filter((x) => x.payload.clientId !== payload.clientId));
      toast(e.message, { error: true });
    }
  } finally {
    btn.disabled = false;
  }
}

// ---------------------------------------------------------------- emoji picker
const ALL_GROUPS = [
  [0, '😀', 'סמיילים'], [1, '👋', 'אנשים'], [3, '🐶', 'חיות וטבע'], [4, '🍕', 'אוכל'],
  [5, '🌍', 'מקומות'], [6, '⚽', 'פעילויות'], [7, '💡', 'חפצים'], [8, '💖', 'סמלים'], [9, '🇮🇱', 'דגלים'],
];
let emojiBuilt = false;
let allEmoji = null; // [[emoji, group, english keywords], …]
function pickEmoji(e) {
  if (emojiTarget === 'sticker') {
    rememberEmoji(e);
    draft.sticker = e;
    saveDraft();
    renderPreview();
    $('#emojiDialog').close();
  } else {
    insertEmoji(e);
    toast(`${e} נוסף`, { ms: 900 });
  }
}
function emojiGrid(items) {
  const grid = document.createElement('div');
  grid.className = 'emoji-grid';
  for (const e of items) {
    const b = document.createElement('button');
    b.type = 'button';
    b.title = e;
    b.append(emojiNode(e));
    b.addEventListener('click', () => pickEmoji(e));
    grid.append(b);
  }
  return grid;
}
async function showAllEmoji(group, search = '') {
  const box = $('#emojiAllList');
  if (!allEmoji) {
    box.textContent = 'טוען…';
    try {
      allEmoji = await (await fetch(new URL('../vendor/emoji-3d.json', import.meta.url))).json();
    } catch {
      box.textContent = 'לא הצלחנו לטעון את האימוג׳ים, נסו שוב';
      return;
    }
  }
  const q = search.trim().toLowerCase();
  const items = q
    ? allEmoji
      .map((x) => {
        const words = x[2].toLowerCase().split(/[\s_:-]+/);
        const score = x[0] === q ? 0 : words.includes(q) ? 1 : words.slice(0, 6).some((w) => w.startsWith(q)) ? 2 : words.some((w) => w.startsWith(q)) ? 3 : 9;
        return [score, x];
      })
      .filter(([sc]) => sc < 9)
      .sort((a, b) => a[0] - b[0])
      .map(([, x]) => x)
      .slice(0, 240)
    : allEmoji.filter((x) => x[1] === group);
  box.replaceChildren(items.length ? emojiGrid(items.map((x) => x[0])) : Object.assign(document.createElement('p'), { className: 'hint', textContent: 'לא נמצא – נסו מילה באנגלית (heart, star, cat…)' }));
  box.scrollTop = 0;
}
function buildEmojiDialog() {
  if (emojiBuilt) return;
  emojiBuilt = true;
  for (const g of EMOJI_GROUPS) {
    const h = document.createElement('h3');
    h.textContent = g.name;
    $('#emojiFav').append(h, emojiGrid(g.items));
  }
  // "all emoji": category bar + search
  let group = 0;
  const bar = $('#emojiCats');
  for (const [id, icon, name] of ALL_GROUPS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'cat' + (id === 0 ? ' active' : '');
    b.title = name;
    b.append(emojiNode(icon));
    b.addEventListener('click', () => {
      group = id;
      $('#emojiSearch').value = '';
      for (const x of $$('.cat', bar)) x.classList.toggle('active', x === b);
      showAllEmoji(group);
    });
    bar.append(b);
  }
  $('#emojiSearch').addEventListener('input', debounce((e) => showAllEmoji(group, e.target.value), 200));
  for (const t of $$('#emojiDialog [data-etab]')) {
    t.addEventListener('click', () => {
      for (const x of $$('#emojiDialog [data-etab]')) x.classList.toggle('active', x === t);
      const all = t.dataset.etab === 'all';
      $('#emojiFav').hidden = all;
      $('#emojiAll').hidden = !all;
      if (all && !$('#emojiAllList').childElementCount) showAllEmoji(group);
    });
  }
}
function openEmojiPicker(target) {
  emojiTarget = target;
  buildEmojiDialog();
  const recent = store.get('mt:recentEmoji', []);
  const box = $('#emojiRecent');
  box.replaceChildren();
  if (recent.length) {
    const h = document.createElement('h3');
    h.textContent = 'בשימוש לאחרונה';
    box.append(h, emojiGrid(recent));
  }
  $('#emojiDialog h2').textContent = target === 'sticker' ? 'בחירת מדבקה' : 'הוספת אימוג׳י';
  $('#emojiDialog').showModal();
}

// ---------------------------------------------------------------- note dialog
function openNote(id) {
  const rec = notes.get(id);
  if (!rec) return;
  openNoteId = id;
  const big = $('#bigNote');
  fillNote(big, { ...rec.data, rot: -1 });
  big.className = 'note big';
  const liked = rec.data.liked ?? likedSet().has(id);
  $('#likeBtn').classList.toggle('liked', liked);
  $('#likeBtn span').textContent = rec.data.likes || 0;
  $('#deleteBtn').hidden = !(mine().has(id) || isAdmin);
  // the author edits their own note (while the board is open); the board's manager can edit any note
  $('#editBtn').hidden = !(isAdmin || (mine().has(id) && !board.locked));
  $('#noteDialog').showModal();
  requestAnimationFrame(() => markFit(big));
}
async function likeOpenNote() {
  const id = openNoteId;
  const btn = $('#likeBtn');
  btn.classList.remove('bump');
  void btn.offsetWidth;
  btn.classList.add('bump');
  try {
    const r = await backend.toggleLike(board.id, id, token, opts());
    const s = likedSet();
    if (r.liked) s.add(id); else s.delete(id);
    store.set(`mt:liked:${board.id}:${board.day}`, [...s]);
    btn.classList.toggle('liked', r.liked);
    if (notes.get(id)) notes.get(id).data.liked = r.liked;
    updateLikes(id, r.likes);
  } catch (e) {
    toast(e.message, { error: true });
  }
}
async function deleteOpenNote() {
  const id = openNoteId;
  if (!(await confirmBox('למחוק את הפתק הזה? אי אפשר לבטל.', 'כן, למחוק'))) return;
  try {
    await backend.deleteNote(board.id, id, { authorToken: token, cred: mgr() });
    $('#noteDialog').close();
    removeNote(id);
    toast('הפתק נמחק');
  } catch (e) {
    toast(e.message, { error: true });
  }
}

// ---------------------------------------------------------------- dialogs helpers
function confirmBox(text, yes = 'כן') {
  const d = $('#confirmDialog');
  $('#confirmText').textContent = text;
  $('#confirmYes').textContent = yes;
  d.returnValue = '';
  d.showModal();
  return new Promise((resolve) => d.addEventListener('close', () => resolve(d.returnValue === 'yes'), { once: true }));
}
function promptPin({ title, text, verify }) {
  const d = $('#pinDialog');
  const f = $('#pinForm');
  $('#pinTitle').textContent = title;
  $('#pinText').textContent = text;
  $('#pinError').hidden = true;
  f.pin.value = '';
  d.showModal();
  f.pin.focus();
  return new Promise((resolve) => {
    const onSubmit = async (e) => {
      if (e.submitter?.value !== 'ok') return;
      e.preventDefault();
      const pin = f.pin.value.trim();
      const ok = await verify(pin).catch((err) => { $('#pinError').textContent = err.message; return null; });
      if (ok) {
        cleanup();
        d.close();
        resolve(pin);
      } else {
        if (ok === false) $('#pinError').textContent = 'קוד שגוי';
        $('#pinError').hidden = false;
        f.pin.value = '';
        f.pin.focus();
      }
    };
    const onClose = () => { cleanup(); resolve(null); };
    const cleanup = () => { f.removeEventListener('submit', onSubmit); d.removeEventListener('close', onClose); };
    f.addEventListener('submit', onSubmit);
    d.addEventListener('close', onClose);
  });
}

// ---------------------------------------------------------------- share
function qrSvg(text) {
  if (!window.qrcode) return '';
  const q = window.qrcode(0, 'M');
  q.addData(text);
  q.make();
  return q.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
}
// A link can carry the board's entry code (then a QR scan goes straight in) — only if the
// manager chooses to; by default people who get the link must type the code.
function shareWithCode() { return store.get('mt:shareWithCode', false); }
function boardLink(b = board, withCode = shareWithCode()) {
  const code = withCode && b.hasCode ? accessCode(b.id) : '';
  return `${location.origin}${location.pathname}#b-${b.id}${code ? `-${code}` : ''}`;
}
let shareTarget = null;
function renderShare() {
  const b = shareTarget;
  const code = b.hasCode ? accessCode(b.id) : '';
  const link = boardLink(b);
  $('#qrBig').innerHTML = qrSvg(link);
  $('#shareCode').textContent = b.id;
  $('#shareLink').value = link;
  $('#shareWithCodeRow').hidden = !code;
  $('#shareWithCode').checked = shareWithCode();
  const note = $('#shareCodeNote');
  note.hidden = !b.hasCode;
  if (b.hasCode && !code) note.textContent = '🔑 הלוח נעול בקוד כניסה – מי שנכנס יתבקש להקליד אותו.';
  else if (code && shareWithCode()) note.textContent = '⚠️ הקישור וה-QR כוללים את הקוד – כל מי שיקבל אותם ייכנס בלי להקליד קוד.';
  else if (code) note.textContent = `🔑 מי שנכנס יתבקש להקליד את קוד הכניסה: ${code}`;
  $('#waShare').href = `https://wa.me/?text=${encodeURIComponent(`💛 מילה טובה – כח גדול!\nבואו לכתוב מילה טובה ללוח "${b.name}":\n${link}`)}`;
}
function openShare(b = board) {
  shareTarget = b;
  $('#nativeShare').hidden = !navigator.share;
  renderShare();
  $('#shareDialog').showModal();
}

// ---------------------------------------------------------------- board admin (owner only)
function setAdminUi() {
  $('#adminBanner').hidden = !isAdmin;
  $('#adminBtn').hidden = !isAdmin; // the manager tools are invisible to everyone else
}
function openAdmin() {
  if (!isAdmin) return;
  $('#lockToggle').textContent = board.locked ? '🔓 פתיחת הלוח לכתיבה' : '🔒 נעילת הלוח לכתיבה';
  $('#adminDialog').showModal();
}

// ================================================================ display (kiosk) mode
let wakeLock = null;
async function requestWakeLock() {
  if (!document.body.classList.contains('kiosk') || !('wakeLock' in navigator)) return;
  try {
    wakeLock = await navigator.wakeLock.request('screen');
  } catch { /* not allowed right now */ }
}
function isFullscreen() { return !!(document.fullscreenElement || document.webkitFullscreenElement); }
function fsSupported() { return !!(document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen); }
function enterFullscreen() {
  const el = document.documentElement;
  const fn = el.requestFullscreen || el.webkitRequestFullscreen;
  if (fn) Promise.resolve(fn.call(el, { navigationUI: 'hide' })).catch(() => {});
}
function exitFullscreen() {
  const fn = document.exitFullscreen || document.webkitExitFullscreen;
  if (fn && isFullscreen()) Promise.resolve(fn.call(document)).catch(() => {});
}
function applyKiosk() {
  document.body.classList.add('kiosk');
  $('#qrCornerCode').innerHTML = qrSvg(boardLink());
  $('#qrCorner').hidden = false;
  requestWakeLock();
  startAutoScroll();
  if (fsSupported() && !isFullscreen()) $('#fsReturn').hidden = false; // after reload a tap is needed
}
function exitKiosk() {
  store.del('mt:kiosk');
  document.body.classList.remove('kiosk');
  $('#qrCorner').hidden = true;
  $('#fsReturn').hidden = true;
  wakeLock?.release().catch(() => {});
  wakeLock = null;
  exitFullscreen();
  toast('🔓 מצב תצוגה כבוי');
}
let unlockFails = 0;
let unlockBlockedUntil = 0;
async function unlockKiosk() {
  const k = store.get('mt:kiosk');
  if (!k) return exitKiosk();
  if (Date.now() < unlockBlockedUntil) return toast('יותר מדי ניסיונות. נסו שוב בעוד דקה', { error: true });
  const pin = await promptPin({
    title: '🔐 יציאה ממצב תצוגה',
    text: 'הקלידו את קוד הנעילה של המסך',
    verify: async (p) => {
      if (localHash(p) === k.pin) return true;
      if (++unlockFails >= 5) { unlockFails = 0; unlockBlockedUntil = Date.now() + 60000; $('#pinDialog').close(); }
      return false;
    },
  });
  if (pin) exitKiosk();
}
document.addEventListener('fullscreenchange', () => {
  if (document.body.classList.contains('kiosk')) $('#fsReturn').hidden = isFullscreen() || !fsSupported();
});
document.addEventListener('webkitfullscreenchange', () => {
  if (document.body.classList.contains('kiosk')) $('#fsReturn').hidden = isFullscreen();
});

// Warn before closing / reloading a locked screen or an unsent note.
window.addEventListener('beforeunload', (e) => {
  const composing = $('#composer').open && draft.text.trim();
  if (reloadingForUpdate) return;
  if (document.body.classList.contains('kiosk') || composing) {
    e.preventDefault();
    e.returnValue = '';
  }
});
// Block reload / back shortcuts on a locked screen.
document.addEventListener('keydown', (e) => {
  if (!document.body.classList.contains('kiosk')) return;
  const k = e.key;
  const inField = /^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName);
  if (k === 'F5' || ((e.ctrlKey || e.metaKey) && /^[rwpsu]$/i.test(k)) || (e.altKey && /Arrow(Left|Right)/.test(k)) || (k === 'Backspace' && !inField)) {
    e.preventDefault();
    toast('🔒 המסך נעול');
  }
});
document.addEventListener('contextmenu', (e) => { if (document.body.classList.contains('kiosk')) e.preventDefault(); });
// Prevent pinch-zoom getting "stuck" on a locked tablet.
document.addEventListener('gesturestart', (e) => { if (document.body.classList.contains('kiosk')) e.preventDefault(); });

// Back button: close an open dialog first; on a locked screen never leave the board.
function armHistoryTrap() { history.pushState({ trap: true }, '', location.href); }
window.addEventListener('popstate', () => {
  const openDlg = $$('dialog[open]').pop();
  if (openDlg) { openDlg.close(); armHistoryTrap(); return; }
  if (document.body.classList.contains('kiosk')) { armHistoryTrap(); toast('🔒 המסך נעול'); }
});

// Gentle auto-scroll when the board is longer than the screen (display mode).
let scrollTimer = null;
let pauseUntil = 0;
function startAutoScroll() {
  if (scrollTimer) return;
  let dir = 1;
  let waitUntil = Date.now() + 8000;
  scrollTimer = setInterval(() => {
    if (!document.body.classList.contains('kiosk')) { clearInterval(scrollTimer); scrollTimer = null; return; }
    const now = Date.now();
    if (now < pauseUntil || now < waitUntil || $$('dialog[open]').length) return;
    const max = document.documentElement.scrollHeight - innerHeight;
    if (max < 40) return;
    if (dir === 1) {
      window.scrollBy(0, 1);
      if (window.scrollY >= max - 2) { dir = -1; waitUntil = now + 6000; }
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      dir = 1;
      waitUntil = now + 10000;
    }
  }, 40);
}
for (const ev of ['pointerdown', 'wheel', 'touchstart', 'keydown']) {
  window.addEventListener(ev, () => { pauseUntil = Date.now() + 25000; touchIdle(); }, { passive: true });
}

// On a shared screen, an abandoned composer closes itself (the draft is kept).
let idleTimer = null;
function touchIdle() {
  clearTimeout(idleTimer);
  if (!document.body.classList.contains('kiosk')) return;
  idleTimer = setTimeout(() => {
    for (const d of $$('dialog[open]')) d.close();
  }, 3 * 60000);
}

// ================================================================ wiring
let uiReady = false;
function setupBoardUi() {
  if (uiReady) return;
  uiReady = true;
  armHistoryTrap();
  $('#writeBtn').addEventListener('click', openComposer);
  $('#notes').addEventListener('click', (e) => {
    const n = e.target.closest('.note');
    if (n) openNote(n.dataset.id);
  });
  $('#notes').addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.classList.contains('note')) { e.preventDefault(); openNote(e.target.dataset.id); }
  });
  $('#likeBtn').addEventListener('click', likeOpenNote);
  $('#editBtn').addEventListener('click', () => editNote(openNoteId));
  $('#composer').addEventListener('close', endEditing);
  $('#deleteBtn').addEventListener('click', deleteOpenNote);
  $('#noteDialog').addEventListener('close', () => { openNoteId = null; });
  $('#shareBtn').addEventListener('click', openShare);
  $('#homeBtn').addEventListener('click', () => go(null));
  $('#fsBtn').addEventListener('click', () => (isFullscreen() ? exitFullscreen() : enterFullscreen()));
  if (!fsSupported()) $('#fsBtn').hidden = true;
  $('#fsReturn').addEventListener('click', () => { enterFullscreen(); requestWakeLock(); $('#fsReturn').hidden = true; });
  $('#kioskBtn').addEventListener('click', () => {
    $('#kioskForm').pin.value = '';
    $('#kioskDialog').showModal();
  });
  $('#kioskForm').addEventListener('submit', (e) => {
    if (e.submitter?.value !== 'ok') return;
    const pin = $('#kioskForm').pin.value.trim();
    if (!/^\d{4,8}$/.test(pin)) { e.preventDefault(); toast('קוד של 4–8 ספרות', { error: true }); return; }
    store.set('mt:kiosk', { board: board.id, pin: localHash(pin) });
    enterFullscreen();
    applyKiosk();
    $('#fsReturn').hidden = true;
    toast('🔒 מצב תצוגה פעיל. ליציאה: 🔐 בפינה');
  });
  $('#unlockBtn').addEventListener('click', unlockKiosk);
  $('#adminBtn').addEventListener('click', openAdmin);
  $('#adminOff').addEventListener('click', goManage);
  $('#toDashBtn').addEventListener('click', goManage);
  $('#lockToggle').addEventListener('click', async () => {
    try {
      await backend.updateBoard(mgr(), board.id, { locked: !board.locked });
      $('#adminDialog').close();
    } catch (e) { toast(e.message, { error: true }); }
  });
  $('#clearBoardBtn').addEventListener('click', async () => {
    if (!(await confirmBox('לנקות את כל הפתקים של היום מהלוח? אי אפשר לבטל.', 'כן, לנקות הכל'))) return;
    try {
      await backend.clearBoard(mgr(), board.id);
      $('#adminDialog').close();
    } catch (e) { toast(e.message, { error: true }); }
  });
  window.addEventListener('resize', debounce(() => { for (const { el } of notes.values()) markFit(el); }, 200));
  document.fonts?.ready.then(() => { for (const { el } of notes.values()) markFit(el); });
}
// Wiring used on every page (board, home and the manager page).
function setupCommonUi() {
  $('#posterAgain').addEventListener('click', drawPoster);
  $('#logoFile').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      logoPending = await shrinkImage(file);
      showLogo(logoPending);
      $('#logoSave').disabled = false;
    } catch (err) { toast(err.message, { error: true }); }
  });
  $('#logoRemove').addEventListener('click', () => {
    logoPending = '';
    showLogo('');
    $('#logoSave').disabled = false;
    $('#logoRemove').hidden = true;
  });
  $('#logoSave').addEventListener('click', async () => {
    if (logoPending === null || !logoTarget) return;
    $('#logoSave').disabled = true;
    try {
      await backend.setBoardLogo(mgr(), logoTarget.id, logoPending);
      toast(logoPending ? '🏷️ הלוגו נשמר – הוא יופיע בכל תמונה מעוצבת של הלוח' : 'הלוגו הוסר');
      $('#logoDialog').close();
    } catch (err) {
      toast(err.message, { error: true });
      $('#logoSave').disabled = false;
    }
  });
  $('#shareWithCode').addEventListener('change', (e) => {
    store.set('mt:shareWithCode', e.target.checked);
    renderShare();
    if (board && document.body.classList.contains('kiosk')) $('#qrCornerCode').innerHTML = qrSvg(boardLink());
  });
  $('#copyLink').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(boardLink(shareTarget));
    } catch {
      $('#shareLink').select();
      document.execCommand('copy');
    }
    toast('הקישור הועתק 📋');
  });
  $('#nativeShare').addEventListener('click', () => {
    navigator.share({ title: 'מילה טובה – כח גדול!', text: `בואו לכתוב מילה טובה ללוח "${shareTarget.name}"`, url: boardLink(shareTarget) }).catch(() => {});
  });
  // generic close buttons + click outside (not for the composer, to protect drafts)
  document.addEventListener('click', (e) => {
    const c = e.target.closest('[data-close]');
    if (c) c.closest('dialog')?.close();
    const d = e.target;
    if (d.tagName === 'DIALOG' && d.id !== 'composer' && d.id !== 'pinDialog') {
      const r = d.getBoundingClientRect();
      const outside = e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      if (outside || d.id === 'noteDialog') d.close();
    }
  });
}
function debounce(fn, ms) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}


// ================================================================ designed image of a board (manager page)
let posterBoard = null;
let posterLogo = '';
let posterNotes = [];
let lastTheme = -1;
let posterUrl = '';
async function drawPoster() {
  $('#posterWait').hidden = false;
  $('#posterWait').textContent = 'מעצב את התמונה…';
  $('#posterImg').hidden = true;
  let t;
  do t = Math.floor(Math.random() * POSTER_THEMES); while (t === lastTheme && POSTER_THEMES > 1);
  lastTheme = t;
  try {
    const { canvas, theme } = await renderPoster(posterBoard, posterNotes, { seed: Date.now(), themeIndex: t, weekly: isWeekly(posterBoard.tz), logo: posterLogo });
    $('#posterLogoHint').hidden = !!posterLogo;
    const blob = await new Promise((res) => canvas.toBlob(res, 'image/png'));
    if (posterUrl) URL.revokeObjectURL(posterUrl);
    posterUrl = URL.createObjectURL(blob);
    $('#posterImg').src = posterUrl;
    $('#posterImg').hidden = false;
    $('#posterWait').hidden = true;
    $('#posterTheme').textContent = `· ${theme}`;
    $('#posterDownload').href = posterUrl;
    $('#posterDownload').download = `${posterBoard.name.replace(/[\\/:*?"<>|]/g, '')} – מילה טובה.png`;
    const file = new File([blob], 'mila-tova.png', { type: 'image/png' });
    const canShare = !!navigator.canShare?.({ files: [file] });
    $('#posterShare').hidden = !canShare;
    $('#posterShare').onclick = () => navigator.share({ files: [file], title: posterBoard.name }).catch(() => {});
  } catch (e) {
    console.error(e);
    $('#posterWait').textContent = 'לא הצלחנו לעצב את התמונה, נסו שוב';
  }
}
async function openPoster(b) {
  try {
    const full = await backend.getBoard(b.id, { cred: mgr(), accessCode: accessCode(b.id) });
    if (!full.notes.length) return toast('עוד אין פתקים בלוח הזה 🙂', { error: true });
    posterBoard = full;
    posterNotes = full.notes;
    posterLogo = await backend.getBoardLogo(mgr(), b.id).catch(() => '');
  } catch (e) {
    return toast(e.message, { error: true });
  }
  $('#posterDialog').showModal();
  drawPoster();
}

// ---------------------------------------------------------------- a board's logo
let logoTarget = null;
let logoPending = null; // the new image (data URL), '' = remove, null = no change
function showLogo(dataUrl) {
  const box = $('#logoPreview');
  box.replaceChildren();
  if (dataUrl) {
    const img = new Image();
    img.src = dataUrl;
    img.alt = 'הלוגו של הלוח';
    box.append(img);
  } else box.append(Object.assign(document.createElement('span'), { textContent: 'אין עדיין לוגו' }));
}
// shrink to at most 400px and keep transparency; small enough to store with the board
function shrinkImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, 400 / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.width * k));
      c.height = Math.max(1, Math.round(img.height * k));
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      let out = c.toDataURL('image/png');
      if (out.length > 350000) out = c.toDataURL('image/webp', 0.85);
      if (out.length > 700000) return reject(new Error('התמונה גדולה מדי – נסו תמונה קטנה יותר'));
      resolve(out);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('לא הצלחנו לקרוא את התמונה')); };
    img.src = url;
  });
}
async function openLogo(b) {
  logoTarget = b;
  logoPending = null;
  $('#logoBoard').textContent = `"${b.name}"`;
  $('#logoSave').disabled = true;
  $('#logoFile').value = '';
  showLogo('');
  $('#logoDialog').showModal();
  try {
    const cur = await backend.getBoardLogo(mgr(), b.id);
    showLogo(cur);
    $('#logoRemove').hidden = !cur;
  } catch (e) { toast(e.message, { error: true }); }
}

// ================================================================ request a board (home page)
function fillSelect(sel, options, placeholder) {
  sel.replaceChildren();
  const first = document.createElement('option');
  first.value = '';
  first.textContent = placeholder;
  sel.append(first);
  for (const o of options) {
    const op = document.createElement('option');
    op.value = o;
    op.textContent = o;
    sel.append(op);
  }
}
let requestReady = false;
function setupRequestForm() {
  if (requestReady) return;
  requestReady = true;
  const f = $('#requestForm');
  fillSelect($('#rqOrgType'), GROUP_TYPES, 'בחרו…');
  fillSelect($('#rqAge'), AGES, 'לא חובה');
  fillSelect($('#rqSize'), SIZES, 'לא חובה');
  fillSelect($('#rqHeard'), HEARD, 'לא חובה');
  for (const c of CODE_CHOICES) {
    const l = document.createElement('label');
    l.innerHTML = '<input type="radio" name="wantsCode"> <span></span>';
    l.firstChild.value = c;
    l.lastChild.textContent = c;
    $('#rqCode').append(l);
  }
  // keep what was typed if the dialog is closed by mistake
  const DRAFT = 'mt:requestDraft';
  const saved = store.get(DRAFT, {});
  for (const [k, v] of Object.entries(saved)) {
    const el = f.elements[k];
    if (!el) continue;
    if (el instanceof RadioNodeList) { for (const r of el) r.checked = r.value === v; } else el.value = v;
  }
  f.addEventListener('input', (e) => {
    e.target.classList.remove('invalid');
    const data = Object.fromEntries(new FormData(f));
    delete data.consent; delete data.website;
    store.set(DRAFT, data);
  });
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = $('#requestError');
    err.hidden = true;
    const data = Object.fromEntries(new FormData(f));
    if (data.website) return showRequestDone(formatRequest(data)); // a bot filled the hidden field
    let clean;
    try {
      clean = cleanRequest(data);
    } catch (ex) {
      err.textContent = ex.message;
      err.hidden = false;
      const el = f.elements[ex.field];
      if (el && !(el instanceof RadioNodeList)) { el.classList.add('invalid'); el.focus(); }
      return;
    }
    if (!f.consent.checked) {
      err.textContent = 'צריך לסמן הסכמה לשמירת הפרטים';
      err.hidden = false;
      return;
    }
    const last = store.get('mt:requestSentAt', 0);
    if (Date.now() - last < 60000) {
      err.textContent = 'הבקשה כבר נשלחה לפני רגע 🙂';
      err.hidden = false;
      return;
    }
    const btn = $('#requestSend');
    btn.disabled = true;
    btn.textContent = 'שולח…';
    try {
      await backend.submitRequest(clean);
      const text = formatRequest(clean);
      emailRequest(clean, text).catch(() => {}); // email is a bonus; the request is already saved
      store.set('mt:requestSentAt', Date.now());
      store.del(DRAFT);
      showRequestDone(text);
    } catch (ex) {
      err.textContent = ex.status ? ex.message : 'אין חיבור כרגע – נסו שוב בעוד רגע';
      err.hidden = false;
    } finally {
      btn.disabled = false;
      btn.textContent = 'שליחת הבקשה 💌';
    }
  });
}
function showRequestDone(text) {
  $('#requestBody').hidden = true;
  $('#requestFoot').hidden = true;
  $('#requestDone').hidden = false;
  $('#requestText').textContent = text;
  const wa = whatsappLink(text);
  $('#requestWa').hidden = !wa;
  $('#requestWaHint').hidden = !wa;
  $('#requestWaLead').hidden = !wa;
  if (wa) $('#requestWa').href = wa;
}
function openRequestForm() {
  setupRequestForm();
  $('#requestBody').hidden = false;
  $('#requestFoot').hidden = false;
  $('#requestDone').hidden = true;
  $('#requestError').hidden = true;
  $('#requestDialog').showModal();
}

// ================================================================ manager page: requests inbox
const intlPhone = (p) => p.replace(/[^\d]/g, '').replace(/^0/, '972');
async function loadRequests() {
  let list = [];
  try {
    list = await backend.listRequests(mgr());
  } catch (e) {
    $('#inbox').hidden = true;
    return;
  }
  $('#inbox').hidden = false;
  const open = list.filter((r) => r.status !== 'done').length;
  $('#inboxCount').textContent = list.length ? `(${open} חדשות מתוך ${list.length})` : '';
  $('#inboxEmpty').hidden = list.length > 0;
  $('#requestList').replaceChildren(...list.map(requestCard));
}
function requestCard(r) {
  const card = document.createElement('article');
  card.className = 'rq-card' + (r.status === 'done' ? ' done' : '');
  const h = document.createElement('h3');
  h.textContent = `${r.name} · ${r.org}`;
  const meta = document.createElement('div');
  meta.className = 'rq-meta';
  meta.textContent = `${r.status === 'done' ? '✔️ טופל · ' : '🆕 חדשה · '}${new Intl.DateTimeFormat('he-IL', { dateStyle: 'medium', timeStyle: 'short' }).format(r.createdAt)}`;
  const dl = document.createElement('dl');
  for (const [key, label, emoji] of FIELDS) {
    if (!r[key] || key === 'name' || key === 'org' || key === 'why') continue;
    const dt = document.createElement('dt');
    dt.textContent = `${emoji} ${label}`;
    const dd = document.createElement('dd');
    dd.textContent = r[key];
    if (key === 'phone' || key === 'email') dd.dir = 'ltr';
    else dd.textContent = r[key].replace(/(\d+\s*[–-]\s*\d+)/g, '\u2066$1\u2069'); // keep "31–45" in order inside Hebrew text
    dl.append(dt, dd);
  }
  const why = document.createElement('div');
  why.className = 'rq-why';
  why.textContent = `💬 ${r.why}`;
  const actions = document.createElement('div');
  actions.className = 'rq-actions';
  const link = (label, href) => {
    const a = document.createElement('a');
    a.className = 'btn small';
    a.textContent = label;
    a.href = href;
    a.target = '_blank';
    a.rel = 'noopener';
    return a;
  };
  const button = (label, fn, cls = '') => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn small ' + cls;
    b.textContent = label;
    b.addEventListener('click', fn);
    return b;
  };
  const hello = `שלום ${r.name.split(' ')[0]}, כאן תמיר ממילה טובה – כח גדול! 💛 קיבלתי את הבקשה שלך ללוח עבור ${r.org}.`;
  actions.append(
    button('✨ יצירת לוח', () => {
      $('#nbName').value = r.boardName || r.org;
      $('#nbCode').value = '';
      $('#newBoardForm').scrollIntoView({ behavior: 'smooth', block: 'center' });
      (r.wantsCode.startsWith('כן') ? $('#nbCode') : $('#nbName')).focus();
      if (r.wantsCode.startsWith('כן')) toast('בחרו קוד כניסה ללוח (4–8 ספרות)');
    }, 'primary'),
    link('💬 וואטסאפ', `https://wa.me/${intlPhone(r.phone)}?text=${encodeURIComponent(hello)}`),
    link('📞 התקשרות', `tel:${r.phone}`),
    link('✉️ מייל', `mailto:${r.email}?subject=${encodeURIComponent('הלוח שלך – מילה טובה כח גדול!')}`),
    button(r.status === 'done' ? '↩️ סמן כחדשה' : '✔️ טופל', async () => {
      try { await backend.setRequestStatus(mgr(), r.id, r.status === 'done' ? 'new' : 'done'); loadRequests(); } catch (e) { toast(e.message, { error: true }); }
    }),
    button('🗑️', async () => {
      if (!(await confirmBox(`למחוק את הבקשה של ${r.name}?`, 'כן, למחוק'))) return;
      try { await backend.deleteRequest(mgr(), r.id); loadRequests(); } catch (e) { toast(e.message, { error: true }); }
    }, 'danger'),
  );
  card.append(h, meta, dl, why, actions);
  return card;
}

// ================================================================ manager page (#admin)
// Every group gets its own manager: sign up once, then create, lock, share and delete boards.
function askText({ title, text, value = '', placeholder = '', numeric = false, extra = '' }) {
  const d = $('#askDialog');
  const f = $('#askForm');
  $('#askTitle').textContent = title;
  $('#askText').textContent = text;
  f.val.value = value;
  f.val.placeholder = placeholder;
  f.val.inputMode = numeric ? 'numeric' : 'text';
  f.val.dir = numeric ? 'ltr' : 'rtl';
  $('#askExtra').hidden = !extra;
  $('#askExtra').textContent = extra;
  d.returnValue = '';
  d.showModal();
  f.val.focus();
  return new Promise((resolve) => d.addEventListener('close', () => {
    if (d.returnValue === 'ok') resolve(f.val.value.trim());
    else if (d.returnValue === 'extra') resolve('');
    else resolve(null);
  }, { once: true }));
}

let manageBoards = [];
function initManage() {
  show('manage');
  document.title = 'ניהול הלוחות · מילה טובה';
  let mode = 'login';
  const setMode = (m) => {
    mode = m;
    for (const t of $$('[data-auth]')) t.classList.toggle('active', t.dataset.auth === m);
    $('#authSubmit').textContent = m === 'login' ? 'כניסה' : 'יצירת חשבון מנהל';
    $('#authForm').pass.autocomplete = m === 'login' ? 'current-password' : 'new-password';
    const email = backend.authKind === 'email';
    $('#authHint').textContent = m === 'login'
      ? 'אין לכם עדיין חשבון? עברו ל״הרשמה״ – זה לוקח 10 שניות.'
      : email ? 'הקלידו אימייל ובחרו סיסמה (לפחות 6 תווים). איתם מנהלים את כל הלוחות שלכם.'
        : 'בחרו שם משתמש וסיסמה (לפחות 6 תווים). שמרו אותם – איתם מנהלים את כל הלוחות שלכם.';
  };
  for (const t of $$('[data-auth]')) t.addEventListener('click', () => setMode(t.dataset.auth));
  const byEmail = backend.authKind === 'email';
  if (byEmail) {
    $('#authUserLabel').firstChild.textContent = 'אימייל';
    $('#authUser').type = 'email';
    $('#authUser').autocomplete = 'email';
    $('#authUser').dir = 'ltr';
    $('#forgotBtn').hidden = false;
  }
  setMode('login');
  if (byEmail) {
    $('#authHint').textContent = 'אין לכם עדיין חשבון? עברו ל״הרשמה״ – רק אימייל וסיסמה.';
  }
  if (backend.loginWithGoogle) {
    $('#googleBtn').hidden = false;
    $('#googleOr').hidden = false;
    $('#googleBtn').addEventListener('click', async () => {
      $('#googleBtn').disabled = true;
      try {
        const cred = await backend.loginWithGoogle();
        store.set('mt:mgr', cred);
        toast(`שלום ${cred.user} 👋`);
        showDash();
      } catch (err) {
        if (!err.silent) toast(err.message, { error: true, ms: 6000 });
      } finally {
        $('#googleBtn').disabled = false;
      }
    });
    $('#linkGoogleBtn').addEventListener('click', async () => {
      try {
        await backend.linkGoogle();
        $('#linkGoogleBtn').hidden = true;
        toast('✔️ חשבון Google חובר – מעכשיו אפשר להיכנס גם עם Google וגם עם סיסמה', { ms: 6000 });
      } catch (err) {
        if (!err.silent) toast(err.message, { error: true, ms: 6000 });
      }
    });
  }
  $('#forgotBtn').addEventListener('click', async () => {
    const email = $('#authUser').value.trim();
    if (!email) { toast('הקלידו קודם את האימייל', { error: true }); $('#authUser').focus(); return; }
    try {
      await backend.resetPassword(email);
      toast('📧 שלחנו קישור לאיפוס סיסמה לאימייל (בדקו גם בספאם)', { ms: 7000 });
    } catch (err) { toast(err.message, { error: true }); }
  });
  if (CONFIG.demo) $('#authHint').textContent = 'בתצוגה המקדימה אפשר להיכנס עם: משתמש demo, סיסמה 123456 – או להירשם חדש.';

  $('#authForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    const btn = $('#authSubmit');
    btn.disabled = true;
    try {
      const cred = mode === 'login'
        ? await backend.loginManager(f.user.value.trim(), f.pass.value)
        : await backend.registerManager(f.user.value.trim(), f.pass.value);
      store.set('mt:mgr', cred);
      f.pass.value = '';
      toast(mode === 'login' ? `שלום ${cred.user} 👋` : 'החשבון נוצר! עכשיו צרו את הלוח הראשון 🎉');
      showDash();
    } catch (err) {
      toast(err.message, { error: true });
    } finally {
      btn.disabled = false;
    }
  });
  $('#logoutBtn').addEventListener('click', async () => {
    store.del('mt:mgr');
    await backend.logout?.().catch(() => {});
    $('#dash').hidden = true;
    $('#mgrUser').hidden = true;
    $('#authBox').hidden = false;
  });
  $('#newBoardForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    const code = f.code.value.trim();
    try {
      const b = await backend.createBoard(mgr(), { name: f.name.value, tz: Intl.DateTimeFormat().resolvedOptions().timeZone, accessCode: code });
      if (code) store.set(`mt:access:${b.id}`, code);
      f.reset();
      toast(`✨ הלוח "${b.name}" נוצר`);
      await loadBoards();
      openShare(b);
    } catch (err) { toast(err.message, { error: true }); }
  });
  // Once the site has its owner, nobody else can sign up as a manager.
  Promise.resolve(backend.siteHasOwner?.()).then((has) => {
    if (has) {
      $('[data-auth=register]').hidden = true;
      setMode('login');
      $('#authHint').textContent = 'דף הניהול פרטי – הכניסה רק למנהל/ת האתר.';
    }
  }).catch(() => {});
  if (mgr()) showDash();
}

async function showDash() {
  $('#authBox').hidden = true;
  $('#dash').hidden = false;
  $('#mgrUser').hidden = false;
  $('#mgrName').textContent = mgr().user;
  await loadBoards();
  $('#linkGoogleBtn').hidden = !backend.linkGoogle || backend.hasGoogle();
  loadRequests();
}

async function loadBoards() {
  try {
    manageBoards = await backend.listBoards(mgr());
  } catch (e) {
    if (e.status === 401) { store.del('mt:mgr'); location.reload(); return; }
    toast(e.message, { error: true });
    return;
  }
  const list = $('#boardList');
  list.replaceChildren();
  $('#dashEmpty').hidden = manageBoards.length > 0;
  $('#boardCount').textContent = manageBoards.length ? `(${manageBoards.length})` : '';
  for (const b of manageBoards) list.append(boardCard(b));
}

function boardCard(b) {
  const card = document.createElement('article');
  card.className = 'bcard' + (b.locked ? ' is-locked' : '');
  const code = accessCode(b.id);
  card.innerHTML = `
    <div class="bcard-head"><h3></h3><code dir="ltr"></code></div>
    <div class="bcard-chips">
      <span class="chip2 ${b.locked ? 'warn' : 'ok'}">${b.locked ? '🔒 נעול לכתיבה' : '✍️ פתוח לכתיבה'}</span>
      <span class="chip2">${b.hasCode ? '🔑 כניסה עם קוד' : '🌍 כניסה חופשית'}</span>
      <span class="chip2">📝 ${b.noteCount} פתקים ${isWeekly(b.tz) ? 'השבוע' : 'היום'}</span>
    </div>
    <div class="bcard-actions">
      <a class="btn small primary" data-act="open">פתיחת הלוח</a>
      <button class="btn small" data-act="share">🔗 שיתוף / QR</button>
      <button class="btn small" data-act="lock">${b.locked ? '🔓 פתיחה לכתיבה' : '🔒 נעילה לכתיבה'}</button>
      <button class="btn small" data-act="code">🔑 ${b.hasCode ? 'שינוי/הסרת קוד' : 'הוספת קוד כניסה'}</button>
      <button class="btn small" data-act="rename">✏️ שינוי שם</button>
      <button class="btn small" data-act="clear">🧹 ניקוי פתקים</button>
      <button class="btn small" data-act="poster">🖼️ תמונה מעוצבת</button>
      <button class="btn small" data-act="logo">🏷️ לוגו</button>
      <button class="btn small" data-act="shabbat">🕯️ איך הלוח ייראה בשבת</button>
      <button class="btn small danger" data-act="delete">🗑️ מחיקת הלוח</button>
    </div>`;
  $('h3', card).textContent = b.name;
  $('code', card).textContent = b.id;
  if (b.hasCode && code) $('.bcard-chips', card).children[1].textContent = `🔑 קוד כניסה: ${code}`;
  $('[data-act=open]', card).href = boardHref(b.id);
  card.addEventListener('click', async (e) => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (!act || act === 'open') return;
    if (act === 'poster') { openPoster(b); return; }
    if (act === 'logo') { openLogo(b); return; }
    if (act === 'shabbat') {
      session.set(`mt:shabbatPreview:${b.id}`, '1');
      go(b.id);
      return;
    }
    const cred = mgr();
    try {
      if (act === 'share') {
        if (b.hasCode && !accessCode(b.id)) toast('הקישור לא כולל את קוד הכניסה – שלחו אותו בנפרד, או קבעו קוד מחדש', { ms: 5000 });
        openShare(b);
        return;
      }
      if (act === 'lock') {
        await backend.updateBoard(cred, b.id, { locked: !b.locked });
        toast(b.locked ? '🔓 הלוח פתוח לכתיבה' : '🔒 הלוח נעול לכתיבה – אפשר לצפות אבל לא להוסיף');
      }
      if (act === 'code') {
        // changing the code moves today's notes – that's writing, which waits until after Shabbat
        if (isShabbat(b.tz)) {
          toast('את קוד הכניסה אפשר לשנות אחרי השבת – מיום ראשון ב־07:00', { error: true, ms: 5000 });
          return;
        }
        const v = await askText({
          title: '🔑 קוד כניסה ללוח',
          text: 'עם קוד, רק מי שיודע אותו (או סורק את ה-QR) יכול לראות ולכתוב בלוח. 4–8 ספרות.',
          numeric: true, placeholder: 'למשל 2580', extra: b.hasCode ? 'הסרת הקוד' : '',
        });
        if (v === null) return;
        await backend.updateBoard(cred, b.id, { accessCode: v });
        if (v) store.set(`mt:access:${b.id}`, v); else store.del(`mt:access:${b.id}`);
        toast(v ? `🔑 קוד הכניסה נקבע: ${v}` : '🌍 הקוד הוסר – הכניסה חופשית');
      }
      if (act === 'rename') {
        const v = await askText({ title: '✏️ שם הלוח', text: 'השם מופיע בראש הלוח אצל כולם.', value: b.name });
        if (!v) return;
        await backend.updateBoard(cred, b.id, { name: v });
      }
      if (act === 'clear') {
        if (!(await confirmBox(`לנקות את כל הפתקים של היום מהלוח "${b.name}"?`, 'כן, לנקות'))) return;
        await backend.clearBoard(cred, b.id);
        toast('🧹 הלוח נוקה');
      }
      if (act === 'delete') {
        if (!(await confirmBox(`למחוק לגמרי את הלוח "${b.name}"? הקישור יפסיק לעבוד ואי אפשר לבטל.`, 'כן, למחוק את הלוח'))) return;
        await backend.deleteBoard(cred, b.id);
        forgetBoard(b.id);
        toast('🗑️ הלוח נמחק');
      }
      await loadBoards();
    } catch (err) {
      toast(err.message, { error: true });
    }
  });
  return card;
}

// ================================================================ start
setupCommonUi();
const kiosk = store.get('mt:kiosk', null);
const legacy = location.pathname.match(/\/b\/([a-z0-9]+)\/?$/i); // old /b/<id> links
const hashBoard = location.hash.match(/^#b-([a-z0-9]+)(?:-(\d{4,8}))?$/i);
let route = hashBoard ? hashBoard[1].toLowerCase() : null;
if (hashBoard?.[2]) store.set(`mt:access:${route}`, hashBoard[2]);
document.documentElement.lang = 'he';
document.documentElement.dir = 'rtl';
if (CONFIG.demo) await (await import('./backend/local.js')).ensureDemo();
if (!route && !location.hash && CONFIG.demo) route = (await import('./backend/local.js')).DEMO_BOARD;
$('#gfonts').href = GOOGLE_FONTS_URL;
if (CONFIG.demo) $('#demoBar').hidden = false;
if (legacy) {
  location.replace(location.pathname.replace(/b\/[a-z0-9]+\/?$/i, '') + `#b-${legacy[1].toLowerCase()}`);
} else if (kiosk && route !== kiosk.board) {
  // A locked display screen always returns to its board (e.g. after a reboot).
  location.hash = `b-${kiosk.board}`;
} else if (route) {
  initBoard(route);
} else if (location.hash === '#admin') {
  initManage();
} else {
  initHome();
}
// Updates: the service worker always fetches the newest files. When a new version is published,
// open screens (e.g. the tablet in the staff room) reload by themselves — unless someone is writing.
let reloadingForUpdate = false;
if ('serviceWorker' in navigator && !CONFIG.demo && location.hostname !== '127.0.0.1') {
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register(new URL('../sw.js', import.meta.url), { updateViaCache: 'none' }).then((reg) => {
    setInterval(() => reg.update().catch(() => {}), 15 * 60000);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
  }).catch(() => {});
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloadingForUpdate) return;
    const reload = () => {
      if ($('#composer').open) return setTimeout(reload, 30000);
      reloadingForUpdate = true;
      location.reload();
    };
    reload();
  });
}
