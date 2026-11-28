import { COLORS, FONTS, QUICK_EMOJIS, EMOJI_GROUPS, STICKERS, LIMITS, GOOGLE_FONTS_URL } from './options.js';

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

async function api(path, { method = 'GET', body, headers = {} } = {}) {
  const res = await fetch('/api' + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...headers },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const e = new Error(data.error || 'משהו השתבש, נסו שוב');
    e.status = res.status;
    throw e;
  }
  return data;
}

// Animated emoji (Google Noto, CC BY 4.0) with a fallback to the plain emoji.
const badSticker = new Set();
function notoCode(e) { return [...e].map((c) => c.codePointAt(0).toString(16)).join('_'); }
function stickerNode(emoji, cls = 'note-sticker') {
  const span = document.createElement('span');
  span.className = cls;
  if (!emoji) return span;
  const codes = [notoCode(emoji), notoCode(emoji.replace(/️/g, ''))].filter((c, i, a) => a.indexOf(c) === i && !badSticker.has(c));
  if (!codes.length) { span.textContent = emoji; return span; }
  const img = new Image();
  img.alt = emoji;
  img.decoding = 'async';
  img.draggable = false;
  let i = 0;
  img.onerror = () => {
    badSticker.add(codes[i]);
    i++;
    if (i < codes.length) img.src = `https://fonts.gstatic.com/s/e/notoemoji/latest/${codes[i]}/512.webp`;
    else span.textContent = emoji;
  };
  img.src = `https://fonts.gstatic.com/s/e/notoemoji/latest/${codes[0]}/512.webp`;
  span.append(img);
  return span;
}

const rtf = new Intl.RelativeTimeFormat('he', { numeric: 'auto' });
function timeAgo(t) {
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 60) return 'עכשיו';
  const m = Math.round(s / 60);
  if (m < 60) return rtf.format(-m, 'minute');
  return rtf.format(-Math.round(m / 60), 'hour');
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
    to.textContent = (/^[֐-׿]/.test(n.to) ? 'ל' : 'ל־') + n.to;
    body.append(to);
  }
  const p = document.createElement('p');
  p.className = 'note-text';
  const inner = document.createElement('span');
  inner.textContent = n.text || ' ';
  p.append(inner);
  body.append(p);
  const from = document.createElement('div');
  from.className = 'note-from';
  from.textContent = n.from ? `— ${n.from}` : '— מישהו שמעריך אותך 💛';
  body.append(from);
  if (n.createdAt) {
    const meta = document.createElement('div');
    meta.className = 'note-meta';
    meta.innerHTML = '<span class="note-time"></span><span class="note-likes"></span>';
    meta.firstChild.textContent = timeAgo(n.createdAt);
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
const views = { home: $('#home'), board: $('#board') };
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
  document.title = 'מילה טובה – כח גדול!';
  const list = recentBoards();
  if (list.length) {
    $('#recent').hidden = false;
    const ul = $('#recent ul');
    for (const b of list) {
      const li = document.createElement('li');
      const a = document.createElement('a');
      a.href = `/b/${b.id}`;
      a.textContent = b.name;
      const small = document.createElement('small');
      small.textContent = b.id;
      a.append(small);
      li.append(a);
      ul.append(li);
    }
  }
  $('#createForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const btn = $('button[type=submit]', e.target);
    btn.disabled = true;
    try {
      const b = await api('/boards', {
        method: 'POST',
        body: { name: fd.get('name'), pin: fd.get('pin'), tz: Intl.DateTimeFormat().resolvedOptions().timeZone },
      });
      session.set(`mt:admin:${b.id}`, fd.get('pin'));
      rememberBoard(b);
      store.set('mt:justCreated', b.id);
      location.assign(`/b/${b.id}`);
    } catch (err) {
      toast(err.message, { error: true });
      btn.disabled = false;
    }
  });
  $('#joinForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const v = new FormData(e.target).get('code').trim();
    const mm = v.match(/\/b\/([a-z0-9]+)/i) || v.match(/^([a-z0-9]{4,12})$/i);
    if (!mm) return toast('קוד לא תקין', { error: true });
    location.assign(`/b/${mm[1].toLowerCase()}`);
  });
}

// ================================================================ board
let board = null;
const notes = new Map(); // id -> { data, el }
let es = null;
let resetAt = 0;
let openNoteId = null;

function adminPin() { return board && session.get(`mt:admin:${board.id}`); }
function mine() { return new Set(store.get(`mt:mine:${board.id}:${board.day}`, [])); }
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
    board = await api(`/boards/${id}`);
  } catch (e) {
    if (e.status === 404) {
      forgetBoard(id);
      if (store.get('mt:kiosk')?.board === id) store.del('mt:kiosk');
      show('home');
      initHome();
      toast('הלוח לא נמצא 🤔 בדקו את הקוד', { error: true, ms: 5000 });
      return;
    }
    toast('אין חיבור לשרת – מנסים שוב…', { error: true });
    setTimeout(() => initBoard(id), 4000);
    return;
  }
  rememberBoard(board);
  renderBoardMeta();
  renderAll(board.notes, false);
  connect();
  if (store.get('mt:kiosk')?.board === board.id) applyKiosk();
  if (store.get('mt:justCreated') === board.id) {
    store.del('mt:justCreated');
    setTimeout(openShare, 400);
  }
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
  $('#onlineCount').textContent = board.online || 1;
  updateCountdown();
}
function updateCountdown() {
  if (!board) return;
  const ms = resetAt - Date.now();
  if (ms < -8000) { resetAt = Date.now() + 60000; resync(); return; }
  const mins = Math.max(0, Math.ceil(ms / 60000));
  $('#resetIn').textContent = `מתאפס בעוד ${Math.floor(mins / 60)}:${String(mins % 60).padStart(2, '0')}`;
}
setInterval(() => {
  updateCountdown();
  for (const t of $$('.note-time')) t.textContent = timeAgo(+t.dataset.t);
}, 30000);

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
  es = new EventSource(`/api/boards/${board.id}/events`);
  es.onopen = () => {
    setLive(true);
    if (everConnected && dropped) resync();
    everConnected = true;
    dropped = false;
    flushOutbox();
  };
  es.onerror = () => {
    dropped = true;
    setLive(false);
    if (es.readyState === EventSource.CLOSED) setTimeout(connect, 5000);
  };
  es.addEventListener('note', (e) => addNote(JSON.parse(e.data)));
  es.addEventListener('delete', (e) => removeNote(JSON.parse(e.data).id));
  es.addEventListener('like', (e) => { const d = JSON.parse(e.data); updateLikes(d.id, d.likes); });
  es.addEventListener('presence', (e) => { $('#onlineCount').textContent = JSON.parse(e.data).online; });
  es.addEventListener('board', (e) => { board.name = JSON.parse(e.data).name; renderBoardMeta(); });
  es.addEventListener('reset', (e) => {
    const d = JSON.parse(e.data);
    const newDay = d.day !== board.day;
    board.day = d.day;
    board.msUntilReset = d.msUntilReset;
    renderBoardMeta();
    for (const id of [...notes.keys()]) removeNote(id);
    if (newDay) toast('☀️ יום חדש – לוח חדש! מי ראשון/ה לכתוב מילה טובה?', { ms: 6000 });
    else if (d.manual) toast('הלוח נוקה 🧹');
  });
}
async function resync() {
  try {
    const b = await api(`/boards/${board.id}`);
    board = b;
    renderBoardMeta();
    renderAll(b.notes, true);
  } catch { /* will retry on next reconnect */ }
}
window.addEventListener('online', () => { if (board) { flushOutbox(); if (es?.readyState === EventSource.CLOSED) connect(); } });
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && board) { resync(); requestWakeLock(); }
});

// ---------------------------------------------------------------- outbox (never lose a note)
function outbox() { return store.get('mt:outbox', []); }
let flushing = false;
async function flushOutbox() {
  if (flushing || !board) return;
  flushing = true;
  try {
    for (const item of outbox()) {
      if (item.board !== board.id) continue;
      try {
        const n = await api(`/boards/${item.board}/notes`, { method: 'POST', body: item.payload });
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

function saveDraft() { store.set(DRAFT_KEY, draft); }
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
  for (const b of $$('#stickerList .sticker-btn')) b.setAttribute('aria-pressed', b.dataset.e === draft.sticker);
}
function syncFormFromDraft() {
  const f = $('#composeForm');
  f.text.value = draft.text;
  f.to.value = draft.to;
  f.from.value = draft.from;
  f.anon.checked = draft.anon;
  f.from.disabled = draft.anon;
}
function insertEmoji(emoji) {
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
    b.textContent = e;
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
  // stickers
  for (const e of STICKERS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'sticker-btn' + (e ? '' : ' none');
    b.dataset.e = e;
    if (e) b.append(stickerNode(e, 'st'));
    else b.textContent = 'בלי';
    b.title = e || 'בלי מדבקה';
    b.addEventListener('click', () => { draft.sticker = e; saveDraft(); renderPreview(); });
    $('#stickerList').append(b);
  }
  const more = document.createElement('button');
  more.type = 'button';
  more.className = 'sticker-btn none';
  more.textContent = 'עוד…';
  more.addEventListener('click', () => openEmojiPicker('sticker'));
  $('#stickerList').append(more);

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
  buildComposer();
  syncFormFromDraft();
  renderPreview();
  lastCaret = null;
  $('#composer').showModal();
  if (matchMedia('(pointer: fine)').matches) $('#composeForm').text.focus();
  touchIdle();
}

async function sendNote() {
  const text = draft.text.trim();
  if (!text) {
    toast('כתבו משהו קטן ונחמד 🙂', { error: true });
    $('#composeForm').text.focus();
    return;
  }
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
    const n = await api(`/boards/${board.id}/notes`, { method: 'POST', body: payload });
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
const HE_I18N = {
  categoriesLabel: 'קטגוריות', emojiUnsupportedMessage: 'הדפדפן לא תומך באימוג׳ים צבעוניים.',
  favoritesLabel: 'מועדפים', loadingMessage: 'טוען…', networkErrorMessage: 'לא הצלחנו לטעון אימוג׳ים.',
  regionLabel: 'בחירת אימוג׳י', searchDescription: 'השתמשו בחיצים כדי לבחור ובאנטר כדי להוסיף.',
  searchLabel: 'חיפוש (באנגלית: heart, star, flower…)', searchResultsLabel: 'תוצאות חיפוש',
  skinToneDescription: 'השתמשו בחיצים כדי לבחור גוון.', skinToneLabel: 'גוון עור ({skinTone})', skinTonesLabel: 'גווני עור',
  skinTones: ['ברירת מחדל', 'בהיר', 'בהיר-בינוני', 'בינוני', 'בינוני-כהה', 'כהה'],
  categories: {
    custom: 'מותאם', 'smileys-emotion': 'סמיילים ורגשות', 'people-body': 'אנשים', 'animals-nature': 'חיות וטבע',
    'food-drink': 'אוכל ושתייה', 'travel-places': 'מקומות', activities: 'פעילויות', objects: 'חפצים', symbols: 'סמלים', flags: 'דגלים',
  },
};
let emojiBuilt = false;
function pickEmoji(e) {
  if (emojiTarget === 'sticker') {
    draft.sticker = e;
    saveDraft();
    renderPreview();
    $('#emojiDialog').close();
  } else {
    insertEmoji(e);
    toast(`${e} נוסף`, { ms: 900 });
  }
}
function buildEmojiDialog() {
  if (emojiBuilt) return;
  emojiBuilt = true;
  for (const g of EMOJI_GROUPS) {
    const h = document.createElement('h3');
    h.textContent = g.name;
    const grid = document.createElement('div');
    grid.className = 'emoji-grid';
    for (const e of g.items) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = e;
      b.addEventListener('click', () => pickEmoji(e));
      grid.append(b);
    }
    $('#emojiFav').append(h, grid);
  }
  for (const t of $$('#emojiDialog [data-etab]')) {
    t.addEventListener('click', async () => {
      for (const x of $$('#emojiDialog [data-etab]')) x.classList.toggle('active', x === t);
      const all = t.dataset.etab === 'all';
      $('#emojiFav').hidden = all;
      $('#emojiAll').hidden = !all;
      if (all && !$('#emojiAll emoji-picker')) {
        try {
          const { Picker } = await import('/vendor/emoji-picker-element/index.js');
          const picker = new Picker({ dataSource: '/vendor/emoji-data.json', locale: 'en', i18n: HE_I18N });
          picker.addEventListener('emoji-click', (ev) => pickEmoji(ev.detail.unicode));
          $('#emojiAll').append(picker);
        } catch {
          toast('לא הצלחנו לטעון את כל האימוג׳ים', { error: true });
        }
      }
    });
  }
}
function openEmojiPicker(target) {
  emojiTarget = target;
  buildEmojiDialog();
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
  const liked = likedSet().has(id);
  $('#likeBtn').classList.toggle('liked', liked);
  $('#likeBtn span').textContent = rec.data.likes || 0;
  $('#deleteBtn').hidden = !(mine().has(id) || adminPin());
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
    const r = await api(`/boards/${board.id}/notes/${id}/like`, { method: 'POST', body: { clientToken: token } });
    const s = likedSet();
    if (r.liked) s.add(id); else s.delete(id);
    store.set(`mt:liked:${board.id}:${board.day}`, [...s]);
    btn.classList.toggle('liked', r.liked);
    updateLikes(id, r.likes);
  } catch (e) {
    toast(e.message, { error: true });
  }
}
async function deleteOpenNote() {
  const id = openNoteId;
  if (!(await confirmBox('למחוק את הפתק הזה? אי אפשר לבטל.', 'כן, למחוק'))) return;
  try {
    const headers = { 'X-Author-Token': token };
    if (adminPin()) headers['X-Admin-Pin'] = adminPin();
    await api(`/boards/${board.id}/notes/${id}`, { method: 'DELETE', headers });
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
function boardLink() { return `${location.origin}/b/${board.id}`; }
function openShare() {
  const link = boardLink();
  $('#qrBig').innerHTML = qrSvg(link);
  $('#shareCode').textContent = board.id;
  $('#shareLink').value = link;
  $('#nativeShare').hidden = !navigator.share;
  $('#waShare').href = `https://wa.me/?text=${encodeURIComponent(`💛 מילה טובה – כח גדול!\nבואו לכתוב מילה טובה ללוח "${board.name}":\n${link}`)}`;
  $('#shareDialog').showModal();
}

// ---------------------------------------------------------------- admin
function setAdminUi() {
  $('#adminBanner').hidden = !adminPin();
}
async function openAdmin() {
  if (!adminPin()) {
    const pin = await promptPin({
      title: '⚙️ כניסת מנהל',
      text: 'הקלידו את קוד המנהל שנבחר בפתיחת הלוח',
      verify: async (p) => {
        try {
          await api(`/boards/${board.id}/admin`, { method: 'POST', headers: { 'X-Admin-Pin': p } });
          return true;
        } catch (e) {
          if (e.status === 403) return false;
          throw e;
        }
      },
    });
    if (!pin) return;
    session.set(`mt:admin:${board.id}`, pin);
    setAdminUi();
  }
  $('#renameInput').value = board.name;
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
      if (localHash(p) === k.pin || (adminPin() && p === adminPin())) return true;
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
  $('#deleteBtn').addEventListener('click', deleteOpenNote);
  $('#noteDialog').addEventListener('close', () => { openNoteId = null; });
  $('#shareBtn').addEventListener('click', openShare);
  $('#homeBtn').addEventListener('click', () => location.assign('/'));
  $('#fsBtn').addEventListener('click', () => (isFullscreen() ? exitFullscreen() : enterFullscreen()));
  if (!fsSupported()) $('#fsBtn').hidden = true;
  $('#fsReturn').addEventListener('click', () => { enterFullscreen(); requestWakeLock(); $('#fsReturn').hidden = true; });
  $('#copyLink').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(boardLink());
    } catch {
      $('#shareLink').select();
      document.execCommand('copy');
    }
    toast('הקישור הועתק 📋');
  });
  $('#nativeShare').addEventListener('click', () => {
    navigator.share({ title: 'מילה טובה – כח גדול!', text: `בואו לכתוב מילה טובה ללוח "${board.name}"`, url: boardLink() }).catch(() => {});
  });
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
  $('#adminOff').addEventListener('click', () => { session.del(`mt:admin:${board.id}`); setAdminUi(); });
  $('#renameBtn').addEventListener('click', async () => {
    try {
      const b = await api(`/boards/${board.id}`, { method: 'PATCH', headers: { 'X-Admin-Pin': adminPin() }, body: { name: $('#renameInput').value } });
      board.name = b.name;
      renderBoardMeta();
      rememberBoard(board);
      toast('השם נשמר ✔️');
    } catch (e) { toast(e.message, { error: true }); }
  });
  $('#clearBoardBtn').addEventListener('click', async () => {
    if (!(await confirmBox('לנקות את כל הפתקים של היום מהלוח? אי אפשר לבטל.', 'כן, לנקות הכל'))) return;
    try {
      await api(`/boards/${board.id}/clear`, { method: 'POST', headers: { 'X-Admin-Pin': adminPin() } });
      $('#adminDialog').close();
    } catch (e) { toast(e.message, { error: true }); }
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
  window.addEventListener('resize', debounce(() => { for (const { el } of notes.values()) markFit(el); }, 200));
  document.fonts?.ready.then(() => { for (const { el } of notes.values()) markFit(el); });
}
function debounce(fn, ms) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

// ================================================================ start
const kiosk = store.get('mt:kiosk', null);
const m = location.pathname.match(/^\/b\/([a-z0-9]+)\/?$/i);
$('#gfonts').href = GOOGLE_FONTS_URL;
if (kiosk && (!m || m[1].toLowerCase() !== kiosk.board)) {
  // A locked display screen always returns to its board (e.g. after a reboot).
  location.replace(`/b/${kiosk.board}`);
} else if (m) {
  initBoard(m[1].toLowerCase());
} else {
  initHome();
}
if ('serviceWorker' in navigator && location.hostname !== '127.0.0.1') {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
}

