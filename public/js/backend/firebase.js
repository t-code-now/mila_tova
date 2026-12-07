// Firebase data layer (GitHub Pages + Firestore). Same functions as local.js.
// Everyone is signed in: teachers anonymously (so each device can edit/delete its own notes),
// managers with email + password. The rules in firestore.rules enforce who may do what.
import * as fb from '../../vendor/firebase.js';
import { firebaseConfig } from '../firebase-config.js';
import { LIMITS } from '../options.js';
import { BackendError, PIN_COLORS, cleanNoteFields, cleanText, periodKey as dayKey, msUntilReset as msUntilMidnight, randomId, sha256, validTz } from './shared.js';

const DEFAULT_TZ = 'Asia/Jerusalem';
const app = fb.initializeApp(firebaseConfig);
const auth = fb.getAuth(app);
auth.languageCode = 'he';
const db = fb.getFirestore(app);

// ---------------------------------------------------------------- errors
const AUTH_MESSAGES = {
  'auth/invalid-credential': [401, 'אימייל או סיסמה שגויים'],
  'auth/wrong-password': [401, 'אימייל או סיסמה שגויים'],
  'auth/user-not-found': [401, 'אימייל או סיסמה שגויים'],
  'auth/invalid-email': [400, 'כתובת האימייל לא תקינה'],
  'auth/missing-password': [400, 'צריך להקליד סיסמה'],
  'auth/weak-password': [400, 'הסיסמה צריכה לפחות 6 תווים'],
  'auth/email-already-in-use': [409, 'כבר יש חשבון עם האימייל הזה – נסו "כניסה"'],
  'auth/credential-already-in-use': [409, 'חשבון ה-Google הזה כבר מחובר לחשבון אחר'],
  'auth/too-many-requests': [429, 'יותר מדי ניסיונות. נסו שוב בעוד כמה דקות'],
  'auth/operation-not-allowed': [500, 'שיטת ההתחברות הזו לא הופעלה ב-Firebase (Authentication → Sign-in method)'],
  'auth/popup-blocked': [400, 'הדפדפן חסם את חלון ההתחברות – אפשרו חלונות קופצים לאתר ונסו שוב'],
  'auth/unauthorized-domain': [500, 'צריך להוסיף את t-code-now.github.io ל-Authorized domains ב-Firebase'],
  'auth/provider-already-linked': [409, 'חשבון Google כבר מחובר לחשבון הזה'],
  'auth/account-exists-with-different-credential': [409, 'קיים כבר חשבון עם האימייל הזה – היכנסו עם סיסמה וחברו את Google מדף הניהול'],
  'auth/configuration-not-found': [500, 'ההתחברות עדיין לא הופעלה ב-Firebase (Authentication → Get started)'],
  'auth/admin-restricted-operation': [500, 'התחברות אנונימית לא הופעלה ב-Firebase (Authentication → Sign-in method → Anonymous)'],
};
function toError(e) {
  if (e instanceof BackendError) return e;
  const code = e?.code || '';
  if (AUTH_MESSAGES[code]) return new BackendError(...AUTH_MESSAGES[code]);
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return Object.assign(new BackendError(499, ''), { silent: true });
  }
  if (code === 'auth/network-request-failed' || code === 'unavailable' || code === 'deadline-exceeded') {
    return Object.assign(new Error('אין חיבור לאינטרנט כרגע'), { status: undefined });
  }
  if (code === 'permission-denied') return new BackendError(403, 'אין הרשאה לפעולה הזו');
  if (code === 'not-found') return new BackendError(404, 'לא נמצא');
  if (code === 'resource-exhausted') return new BackendError(429, 'הגענו למכסה היומית – נסו שוב מחר');
  console.error(e);
  return new BackendError(500, 'משהו השתבש, נסו שוב');
}
const wrap = (fn) => async (...args) => {
  try {
    return await fn(...args);
  } catch (e) {
    throw toError(e);
  }
};
// A write that can't reach the server stays pending; give up waiting after a while
// (the app keeps the note in its outbox and retries).
function withTimeout(p, ms = 10000) {
  return Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(Object.assign(new Error('timeout'), { code: 'unavailable' })), ms))]);
}

// ---------------------------------------------------------------- auth
let firstAuth = null;
const authReady = new Promise((resolve) => { firstAuth = resolve; });
fb.onAuthStateChanged(auth, (u) => {
  if (u) firstAuth();
  else fb.signInAnonymously(auth).catch((e) => { console.error(e); firstAuth(); });
});
async function me() {
  await authReady;
  if (!auth.currentUser) await fb.signInAnonymously(auth);
  return auth.currentUser;
}
async function manager() {
  const u = await me();
  if (!u || u.isAnonymous) throw new BackendError(401, 'צריך להתחבר מחדש לדף הניהול');
  return u;
}
// The site has one owner: the first manager account that signs in. Only that account may manage.
const ownerRef = () => fb.doc(db, 'config', 'owner');
async function claimOrCheckOwner(u) {
  try {
    const snap = await fb.getDoc(ownerRef());
    if (!snap.exists()) {
      await fb.setDoc(ownerRef(), { uid: u.uid, at: fb.serverTimestamp() });
      return true;
    }
    return snap.data().uid === u.uid;
  } catch (e) {
    // Older security rules (before config/owner existed) refuse this; board rules still apply.
    if (e?.code === 'permission-denied') return true;
    throw e;
  }
}
async function requireSiteOwner(u) {
  if (!(await claimOrCheckOwner(u))) {
    await fb.signOut(auth);
    throw new BackendError(403, 'דף הניהול פרטי – לחשבון הזה אין הרשאת ניהול');
  }
}

// ---------------------------------------------------------------- paths & helpers
const boardRef = (id) => fb.doc(db, 'boards', id);
const metaRef = (id) => fb.doc(db, 'boards', id, 'private', 'meta');
const logoRef = (id) => fb.doc(db, 'boards', id, 'private', 'logo');
const keyRef = (id, k) => fb.doc(db, 'boards', id, 'keys', k);
const notesCol = (id, k) => fb.collection(db, 'boards', id, 'rooms', k, 'notes');
const roomKey = (id, ver, code) => sha256(`${id}|${ver}|${code || 'open'}`).then((h) => h.slice(0, 40));
const millis = (t) => (t && typeof t.toMillis === 'function' ? t.toMillis() : typeof t === 'number' ? t : Date.now());

const boardInfo = (id, b) => ({ id, name: b.name, tz: b.tz, day: dayKey(b.tz), locked: !!b.locked, hasCode: !!b.hasCode, roomVer: b.roomVer || 0 });
function pubNote(snap) {
  const d = snap.data({ serverTimestamps: 'estimate' });
  const uid = auth.currentUser?.uid;
  return {
    id: snap.id, text: d.text, to: d.to, from: d.from, color: d.color, font: d.font, sticker: d.sticker,
    rot: d.rot, pin: d.pin, pinColor: d.pinColor, createdAt: millis(d.createdAt),
    editedAt: d.editedAt ? millis(d.editedAt) : undefined,
    likes: (d.likers || []).length, mine: !!uid && d.author === uid, liked: !!uid && (d.likers || []).includes(uid),
  };
}
function todayQuery(id, k, tz) {
  return fb.query(notesCol(id, k), fb.where('day', '==', dayKey(tz)));
}

// state per open board: { b (board data), key (note room) }
const states = new Map();
async function openState(id, { accessCode } = {}) {
  const u = await me();
  const snap = await fb.getDoc(boardRef(id));
  if (!snap.exists()) throw new BackendError(404, 'הלוח לא נמצא');
  const b = snap.data();
  let key;
  if (!u.isAnonymous && b.owner === u.uid) {
    key = (await fb.getDoc(metaRef(id))).data()?.roomKey;
  } else if (!b.hasCode) {
    key = await roomKey(id, b.roomVer, '');
  } else {
    const needCode = (msg) => Object.assign(new BackendError(403, msg), { needCode: true });
    if (!accessCode) throw needCode('הלוח הזה נעול בקוד כניסה');
    key = await roomKey(id, b.roomVer, accessCode);
    if (!(await fb.getDoc(keyRef(id, key))).exists()) throw needCode('קוד הכניסה שגוי');
  }
  const st = { b, key, owner: !u.isAnonymous && b.owner === u.uid };
  states.set(id, st);
  return st;
}
async function stateFor(id, opts) {
  return states.get(id) || openState(id, opts);
}
async function ownerState(id) {
  const u = await manager();
  const snap = await fb.getDoc(boardRef(id));
  if (!snap.exists()) throw new BackendError(404, 'הלוח לא נמצא');
  const b = snap.data();
  if (b.owner !== u.uid) throw new BackendError(403, 'הלוח הזה לא שלך');
  const key = (await fb.getDoc(metaRef(id))).data()?.roomKey;
  return { b, key };
}
async function deleteAll(docs) {
  for (let i = 0; i < docs.length; i += 400) {
    const batch = fb.writeBatch(db);
    for (const d of docs.slice(i, i + 400)) batch.delete(d.ref);
    await batch.commit();
  }
}
function checkCodeFormat(code) {
  if (code && !/^\d{4,8}$/.test(code)) throw new BackendError(400, 'קוד הכניסה צריך להיות 4–8 ספרות');
}
async function boardSummary(id, b, key) {
  let noteCount = 0;
  try { noteCount = (await fb.getCountFromServer(todayQuery(id, key, b.tz))).data().count; } catch { /* ignore */ }
  return { ...boardInfo(id, b), noteCount, createdAt: millis(b.createdAt) };
}

// ---------------------------------------------------------------- API
export const backend = {
  authKind: 'email',

  // ---- managers
  registerManager: wrap(async (email, pass) => {
    const u = await me();
    let user;
    if (u?.isAnonymous) {
      // keep the same account, so notes written on this device stay editable
      user = (await fb.linkWithCredential(u, fb.EmailAuthProvider.credential(String(email).trim(), pass))).user;
    } else {
      user = (await fb.createUserWithEmailAndPassword(auth, String(email).trim(), pass)).user;
    }
    await requireSiteOwner(user);
    return { user: user.email, token: user.uid };
  }),
  loginManager: wrap(async (email, pass) => {
    const { user } = await fb.signInWithEmailAndPassword(auth, String(email).trim(), pass);
    states.clear();
    await requireSiteOwner(user);
    return { user: user.email, token: user.uid };
  }),
  // Google: sign in, or connect Google to the account you're signed in to (keeps the password too)
  loginWithGoogle: wrap(async () => {
    const provider = new fb.GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    const { user } = await fb.signInWithPopup(auth, provider);
    states.clear();
    await requireSiteOwner(user);
    return { user: user.email, token: user.uid };
  }),
  linkGoogle: wrap(async () => {
    const u = await manager();
    const provider = new fb.GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    await fb.linkWithPopup(u, provider);
    return true;
  }),
  hasGoogle: () => !!auth.currentUser?.providerData?.some((p) => p.providerId === 'google.com'),
  logout: wrap(async () => {
    states.clear();
    await fb.signOut(auth);
  }),
  siteHasOwner: async () => {
    try { return (await fb.getDoc(ownerRef())).exists(); } catch { return false; }
  },
  resetPassword: wrap(async (email) => {
    await fb.sendPasswordResetEmail(auth, String(email).trim());
  }),
  listBoards: wrap(async () => {
    const u = await manager();
    if (!(await claimOrCheckOwner(u))) throw new BackendError(401, 'צריך להתחבר מחדש לדף הניהול');
    const snap = await fb.getDocs(fb.query(fb.collection(db, 'boards'), fb.where('owner', '==', u.uid)));
    const out = await Promise.all(snap.docs.map(async (d) => {
      const key = (await fb.getDoc(metaRef(d.id))).data()?.roomKey;
      return boardSummary(d.id, d.data(), key);
    }));
    return out.sort((a, b) => b.createdAt - a.createdAt);
  }),
  createBoard: wrap(async (_cred, { name, tz, accessCode }) => {
    const u = await manager();
    name = cleanText(name, LIMITS.boardName);
    if (!name) throw new BackendError(400, 'צריך לתת שם ללוח');
    checkCodeFormat(accessCode);
    tz = validTz(tz) ? tz : DEFAULT_TZ;
    for (let attempt = 0; attempt < 5; attempt++) {
      const id = randomId(6);
      if ((await fb.getDoc(boardRef(id))).exists()) continue;
      const key = await roomKey(id, 1, accessCode);
      const batch = fb.writeBatch(db);
      batch.set(boardRef(id), { name, tz, owner: u.uid, locked: false, hasCode: !!accessCode, roomVer: 1, createdAt: fb.serverTimestamp() });
      batch.set(metaRef(id), { roomKey: key });
      batch.set(keyRef(id, key), { v: 1 });
      await batch.commit();
      return { ...boardInfo(id, { name, tz, locked: false, hasCode: !!accessCode, roomVer: 1 }), noteCount: 0, createdAt: Date.now() };
    }
    throw new BackendError(500, 'לא הצלחנו ליצור לוח, נסו שוב');
  }),
  updateBoard: wrap(async (_cred, id, { name, locked, accessCode }) => {
    const { b, key } = await ownerState(id);
    const patch = {};
    if (name !== undefined) {
      name = cleanText(name, LIMITS.boardName);
      if (!name) throw new BackendError(400, 'צריך לתת שם ללוח');
      patch.name = name;
    }
    if (locked !== undefined) patch.locked = !!locked;
    if (accessCode !== undefined) {
      // A new entry code = a new note room. Move today's notes there and retire the old room.
      checkCodeFormat(accessCode);
      const ver = (b.roomVer || 1) + 1;
      const newKey = await roomKey(id, ver, accessCode);
      const prep = fb.writeBatch(db);
      prep.set(keyRef(id, newKey), { v: ver });
      prep.set(metaRef(id), { roomKey: newKey });
      await prep.commit();
      const old = key ? await fb.getDocs(notesCol(id, key)) : { docs: [] };
      for (let i = 0; i < old.docs.length; i += 400) {
        const batch = fb.writeBatch(db);
        for (const d of old.docs.slice(i, i + 400)) batch.set(fb.doc(notesCol(id, newKey), d.id), d.data());
        await batch.commit();
      }
      await fb.updateDoc(boardRef(id), { ...patch, hasCode: !!accessCode, roomVer: ver });
      await deleteAll(old.docs);
      if (key) await fb.deleteDoc(keyRef(id, key));
      states.delete(id);
    } else if (Object.keys(patch).length) {
      await fb.updateDoc(boardRef(id), patch);
    }
    const fresh = (await fb.getDoc(boardRef(id))).data();
    return boardSummary(id, fresh, (await fb.getDoc(metaRef(id))).data()?.roomKey);
  }),
  deleteBoard: wrap(async (_cred, id) => {
    const { key } = await ownerState(id);
    if (key) {
      await deleteAll((await fb.getDocs(notesCol(id, key))).docs);
      await fb.deleteDoc(keyRef(id, key));
    }
    await fb.deleteDoc(metaRef(id));
    await fb.deleteDoc(logoRef(id));
    await fb.deleteDoc(boardRef(id));
    states.delete(id);
    return { ok: true };
  }),
  // The board's logo (a small image, kept with the board's private settings – only the owner can read it)
  getBoardLogo: wrap(async (_cred, id) => {
    await ownerState(id);
    return (await fb.getDoc(logoRef(id))).data()?.dataUrl || '';
  }),
  setBoardLogo: wrap(async (_cred, id, dataUrl) => {
    await ownerState(id);
    if (!dataUrl) await fb.deleteDoc(logoRef(id));
    else await fb.setDoc(logoRef(id), { dataUrl });
    return { ok: true };
  }),
  clearBoard: wrap(async (_cred, id) => {
    const { key } = await ownerState(id);
    if (key) await deleteAll((await fb.getDocs(notesCol(id, key))).docs);
    return { ok: true };
  }),
  isOwner: async (_cred, id) => {
    try {
      const u = await me();
      if (!u || u.isAnonymous) return false;
      const snap = await fb.getDoc(boardRef(id));
      return snap.exists() && snap.data().owner === u.uid;
    } catch {
      return false;
    }
  },

  // ---- "request a board" (home page form → manager page inbox). Only the site owner can read them.
  submitRequest: wrap(async (data) => {
    await me();
    const ref = fb.doc(fb.collection(db, 'requests'));
    await withTimeout(fb.setDoc(ref, { ...data, status: 'new', createdAt: fb.serverTimestamp() }));
    return { id: ref.id };
  }),
  listRequests: wrap(async () => {
    await manager();
    const snap = await fb.getDocs(fb.collection(db, 'requests'));
    return snap.docs
      .map((d) => { const x = d.data({ serverTimestamps: 'estimate' }); return { ...x, id: d.id, createdAt: millis(x.createdAt) }; })
      .sort((a, b) => b.createdAt - a.createdAt);
  }),
  setRequestStatus: wrap(async (_cred, id, status) => {
    await manager();
    await fb.updateDoc(fb.doc(db, 'requests', id), { status: status === 'done' ? 'done' : 'new' });
    return { ok: true };
  }),
  deleteRequest: wrap(async (_cred, id) => {
    await manager();
    await fb.deleteDoc(fb.doc(db, 'requests', id));
    return { ok: true };
  }),

  // ---- a board
  getBoard: wrap(async (id, opts = {}) => {
    const st = await openState(id, opts);
    const notes = await fb.getDocs(todayQuery(id, st.key, st.b.tz));
    return { ...boardInfo(id, st.b), msUntilReset: msUntilMidnight(st.b.tz), online: undefined, notes: notes.docs.map(pubNote) };
  }),
  addNote: wrap(async (id, payload, opts = {}) => {
    const st = await stateFor(id, opts);
    const u = await me();
    if (st.b.locked && !st.owner) throw new BackendError(423, 'הלוח נעול לכתיבה כרגע 🔒');
    const ref = fb.doc(notesCol(id, st.key), payload.clientId || randomId(20));
    const existing = await withTimeout(fb.getDoc(ref));
    if (existing.exists()) return pubNote(existing);
    const data = {
      ...cleanNoteFields(payload),
      rot: Math.round((Math.random() * 8 - 4) * 10) / 10,
      pin: Math.random() < 0.5 ? 'pin' : 'tape',
      pinColor: PIN_COLORS[Math.floor(Math.random() * PIN_COLORS.length)],
      createdAt: fb.serverTimestamp(),
      day: dayKey(st.b.tz),
      author: u.uid,
      likers: [],
    };
    await withTimeout(fb.setDoc(ref, data));
    return { id: ref.id, ...data, createdAt: Date.now(), likes: 0, mine: true, liked: false, author: undefined, likers: undefined, day: undefined };
  }),
  updateNote: wrap(async (id, nid, payload, opts = {}) => {
    const st = await stateFor(id, opts);
    if (st.b.locked && !st.owner) throw new BackendError(423, 'הלוח נעול לכתיבה כרגע 🔒');
    const ref = fb.doc(notesCol(id, st.key), nid);
    try {
      await withTimeout(fb.updateDoc(ref, { ...cleanNoteFields(payload), editedAt: fb.serverTimestamp() }));
    } catch (e) {
      if (e?.code === 'permission-denied') throw new BackendError(403, 'רק מי שכתב/ה את הפתק או מנהל/ת הלוח יכולים לערוך אותו');
      throw e;
    }
    return pubNote(await fb.getDoc(ref));
  }),
  deleteNote: wrap(async (id, nid, opts = {}) => {
    const st = await stateFor(id, opts);
    try {
      await withTimeout(fb.deleteDoc(fb.doc(notesCol(id, st.key), nid)));
    } catch (e) {
      if (e?.code === 'permission-denied') throw new BackendError(403, 'רק מי שכתב/ה את הפתק או מנהל/ת הלוח יכולים למחוק');
      throw e;
    }
    return { ok: true };
  }),
  toggleLike: wrap(async (id, nid, _token, opts = {}) => {
    const st = await stateFor(id, opts);
    const u = await me();
    const ref = fb.doc(notesCol(id, st.key), nid);
    const snap = await fb.getDoc(ref);
    if (!snap.exists()) throw new BackendError(404, 'הפתק לא נמצא');
    const likers = snap.data().likers || [];
    const liked = !likers.includes(u.uid);
    await withTimeout(fb.updateDoc(ref, { likers: liked ? fb.arrayUnion(u.uid) : fb.arrayRemove(u.uid) }));
    return { likes: likers.length + (liked ? 1 : -1), liked };
  }),

  // Live updates. `on` = { open, error, note, update, delete, reset, board, gone }.
  subscribe(id, on) {
    let unNotes = null;
    let day = null;
    let closed = false;
    const st = () => states.get(id);
    const listenNotes = () => {
      unNotes?.();
      const s = st();
      if (!s) return;
      day = dayKey(s.b.tz);
      unNotes = fb.onSnapshot(todayQuery(id, s.key, s.b.tz), { includeMetadataChanges: true }, (snap) => {
        if (snap.metadata.fromCache) on.error?.(); else on.open?.();
        for (const ch of snap.docChanges()) {
          if (ch.type === 'added') on.note?.(pubNote(ch.doc)); // the app ignores notes it already shows
          else if (ch.type === 'modified') on.update?.(pubNote(ch.doc));
          else if (ch.type === 'removed') on.delete?.({ id: ch.doc.id });
        }
      }, () => on.error?.());
    };
    const unBoard = fb.onSnapshot(boardRef(id), (snap) => {
      if (!snap.exists()) { on.gone?.({}); return; }
      const s = st();
      const b = snap.data();
      if (s && (b.roomVer !== s.b.roomVer || b.hasCode !== s.b.hasCode)) {
        s.b = b;
        on.board?.({ ...boardInfo(id, b), rekey: true });
        return;
      }
      if (s) s.b = b;
      on.board?.(boardInfo(id, b));
    }, () => on.error?.());
    listenNotes();
    // midnight: switch to the new day's notes
    const timer = setInterval(() => {
      const s = st();
      if (!s || closed) return;
      const today = dayKey(s.b.tz);
      if (today !== day) {
        listenNotes();
        on.reset?.({ day: today, msUntilReset: msUntilMidnight(s.b.tz) });
      }
    }, 20000);
    // tidy up: remove notes older than 8 days (allowed by the rules for anyone)
    setTimeout(async () => {
      const s = st();
      if (!s) return;
      try {
        const old = await fb.getDocs(fb.query(notesCol(id, s.key), fb.where('createdAt', '<', fb.Timestamp.fromMillis(Date.now() - 8 * 86400e3)), fb.limit(100)));
        await deleteAll(old.docs);
      } catch { /* not important */ }
    }, 5000);
    return {
      close() { closed = true; unNotes?.(); unBoard(); clearInterval(timer); },
      reconnect() {},
    };
  },
};
