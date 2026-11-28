// Tests for the browser data layer (run in Node with a small localStorage stand-in).
import { test } from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
globalThis.localStorage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => mem.set(k, String(v)),
  removeItem: (k) => mem.delete(k),
};
const { backend } = await import('../public/js/backend/local.js');

test('managers, boards, access codes, locking, notes, editing', async () => {
  await assert.rejects(backend.registerManager('ab', '123456'), /שם משתמש/);
  await assert.rejects(backend.registerManager('רונית', '123'), /6 תווים/);
  const cred = await backend.registerManager('רונית', 'secret1');
  await assert.rejects(backend.registerManager('רונית', 'other12'), /תפוס/);
  await assert.rejects(backend.loginManager('רונית', 'wrong!!'), /שגויים/);
  assert.equal((await backend.loginManager('רונית', 'secret1')).token, cred.token);
  const other = await backend.registerManager('dana', 'secret2');

  const b = await backend.createBoard(cred, { name: 'חדר מורים', tz: 'Asia/Jerusalem', accessCode: '2580' });
  assert.equal(b.hasCode, true);
  assert.equal((await backend.listBoards(cred)).length, 1);
  assert.equal((await backend.listBoards(other)).length, 0, 'each manager sees only their boards');
  await assert.rejects(backend.updateBoard(other, b.id, { locked: true }), /לא שלך/);

  // entry code
  await assert.rejects(backend.getBoard(b.id), (e) => e.needCode);
  await assert.rejects(backend.getBoard(b.id, { accessCode: '1111' }), (e) => e.needCode);
  assert.equal((await backend.getBoard(b.id, { accessCode: '2580' })).name, 'חדר מורים');
  assert.ok(await backend.getBoard(b.id, { cred }), 'owner does not need the code');
  const o = { accessCode: '2580' };

  // notes + editing by author only
  const n = await backend.addNote(b.id, { text: 'יונה את אלופה 🌟', authorToken: 'tok-a', color: 'nope', sticker: '<b>' }, o);
  assert.equal(n.color, 'lemon');
  assert.equal(n.sticker, '');
  assert.equal(n.author, undefined);
  await assert.rejects(backend.updateNote(b.id, n.id, { text: 'זיוף' }, { authorToken: 'tok-b', ...o }), /רק מי שכתב/);
  const e = await backend.updateNote(b.id, n.id, { text: 'יונה את אלופה!!! 💪', color: 'mint', font: 'karantina' }, { authorToken: 'tok-a', ...o });
  assert.equal(e.text, 'יונה את אלופה!!! 💪');
  assert.equal(e.color, 'mint');
  assert.ok(e.editedAt);
  assert.equal(e.id, n.id);

  // likes
  assert.deepEqual(await backend.toggleLike(b.id, n.id, 'x', o), { likes: 1, liked: true });
  assert.deepEqual(await backend.toggleLike(b.id, n.id, 'x', o), { likes: 0, liked: false });

  // lock for writing
  await backend.updateBoard(cred, b.id, { locked: true });
  await assert.rejects(backend.addNote(b.id, { text: 'היי' }, o), /נעול/);
  await assert.rejects(backend.updateNote(b.id, n.id, { text: 'היי' }, { authorToken: 'tok-a', ...o }), /נעול/);
  await backend.updateBoard(cred, b.id, { locked: false, accessCode: '' });
  assert.equal((await backend.getBoard(b.id)).hasCode, false, 'code removed');

  // delete note: others no, author yes; owner can delete anything
  const n2 = await backend.addNote(b.id, { text: 'עוד אחד', authorToken: 'tok-c' });
  await assert.rejects(backend.deleteNote(b.id, n2.id, { authorToken: 'tok-x', cred: other }), /רק מי שכתב/);
  await backend.deleteNote(b.id, n2.id, { cred });
  await backend.deleteNote(b.id, n.id, { authorToken: 'tok-a' });
  assert.equal((await backend.getBoard(b.id)).notes.length, 0);

  // delete board
  await assert.rejects(backend.deleteBoard(other, b.id), /לא שלך/);
  await backend.deleteBoard(cred, b.id);
  await assert.rejects(backend.getBoard(b.id), /לא נמצא/);
});
