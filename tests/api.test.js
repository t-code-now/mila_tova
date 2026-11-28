import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'mila-tova-test-'));
const { server } = await import('../server.js');

let base;
before(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

const call = async (method, p, body, headers = {}) => {
  const res = await fetch(base + p, { method, headers: { 'Content-Type': 'application/json', ...headers }, body: body && JSON.stringify(body) });
  return { status: res.status, data: await res.json().catch(() => null) };
};

test('create board, add note, like, delete — and validation', async () => {
  let r = await call('POST', '/api/boards', { name: 'חדר מורים', pin: '12' });
  assert.equal(r.status, 400, 'short pin rejected');

  r = await call('POST', '/api/boards', { name: 'חדר מורים', pin: '1234', tz: 'Asia/Jerusalem' });
  assert.equal(r.status, 201);
  const id = r.data.id;
  assert.match(id, /^[a-z0-9]{6}$/);

  r = await call('POST', `/api/boards/${id}/notes`, { text: '   ' });
  assert.equal(r.status, 400, 'empty note rejected');

  r = await call('POST', `/api/boards/${id}/notes`, {
    text: 'יונה את אלופה!!! 🌟', to: 'יונה', from: '', color: 'nope', font: 'karantina', sticker: '<b>x</b>',
    authorToken: 'tok-a', clientId: 'c1',
  });
  assert.equal(r.status, 201);
  const note = r.data;
  assert.equal(note.color, 'lemon', 'unknown color falls back');
  assert.equal(note.font, 'karantina');
  assert.equal(note.sticker, '', 'non-emoji sticker dropped');
  assert.equal(note.from, '');
  assert.equal(note.author, undefined, 'author hash never exposed');

  // retry with same clientId is idempotent
  r = await call('POST', `/api/boards/${id}/notes`, { text: 'יונה את אלופה!!! 🌟', authorToken: 'tok-a', clientId: 'c1' });
  assert.equal(r.data.id, note.id);

  r = await call('POST', `/api/boards/${id}/notes`, { text: 'יישר כח לכולם', sticker: '💪🏽', authorToken: 'tok-b' });
  assert.equal(r.data.sticker, '💪🏽');

  r = await call('GET', `/api/boards/${id}`);
  assert.equal(r.data.notes.length, 2);

  r = await call('POST', `/api/boards/${id}/notes/${note.id}/like`, { clientToken: 'x' });
  assert.deepEqual(r.data, { likes: 1, liked: true });
  r = await call('POST', `/api/boards/${id}/notes/${note.id}/like`, { clientToken: 'x' });
  assert.deepEqual(r.data, { likes: 0, liked: false });

  r = await call('DELETE', `/api/boards/${id}/notes/${note.id}`, null, { 'X-Author-Token': 'tok-b' });
  assert.equal(r.status, 403, 'others cannot delete');
  r = await call('DELETE', `/api/boards/${id}/notes/${note.id}`, null, { 'X-Admin-Pin': '9999' });
  assert.equal(r.status, 403, 'wrong admin pin');
  r = await call('DELETE', `/api/boards/${id}/notes/${note.id}`, null, { 'X-Author-Token': 'tok-a' });
  assert.equal(r.status, 200, 'author can delete');

  r = await call('POST', `/api/boards/${id}/admin`, null, { 'X-Admin-Pin': '1234' });
  assert.equal(r.status, 200);
  r = await call('POST', `/api/boards/${id}/clear`, null, { 'X-Admin-Pin': '1234' });
  assert.equal(r.status, 200);
  r = await call('GET', `/api/boards/${id}`);
  assert.equal(r.data.notes.length, 0);

  r = await call('GET', '/api/boards/nothere');
  assert.equal(r.status, 404);
});

test('static routes serve the app and block path traversal', async () => {
  let res = await fetch(base + '/');
  assert.equal(res.status, 200);
  assert.match(await res.text(), /מילה טובה/);
  res = await fetch(base + '/b/abc123', { redirect: 'manual' });
  assert.equal(res.headers.get('location'), '/#b-abc123');
  res = await fetch(base + '/js/../../server.js');
  assert.notEqual(res.status, 200);
  res = await fetch(base + '/%2e%2e/server.js');
  assert.notEqual(res.status, 200);
});
