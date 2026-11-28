// Data layer that talks to the Node.js server (server.js).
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

export const backend = {
  createBoard: (b) => api('/boards', { method: 'POST', body: b }),
  getBoard: (id) => api(`/boards/${id}`),
  addNote: (id, payload) => api(`/boards/${id}/notes`, { method: 'POST', body: payload }),
  deleteNote: (id, nid, { authorToken, adminPin }) => {
    const headers = { 'X-Author-Token': authorToken };
    if (adminPin) headers['X-Admin-Pin'] = adminPin;
    return api(`/boards/${id}/notes/${nid}`, { method: 'DELETE', headers });
  },
  toggleLike: (id, nid, clientToken) => api(`/boards/${id}/notes/${nid}/like`, { method: 'POST', body: { clientToken } }),
  checkAdmin: async (id, pin) => {
    try {
      await api(`/boards/${id}/admin`, { method: 'POST', headers: { 'X-Admin-Pin': pin } });
      return true;
    } catch (e) {
      if (e.status === 403) return false;
      throw e;
    }
  },
  renameBoard: (id, pin, name) => api(`/boards/${id}`, { method: 'PATCH', headers: { 'X-Admin-Pin': pin }, body: { name } }),
  clearBoard: (id, pin) => api(`/boards/${id}/clear`, { method: 'POST', headers: { 'X-Admin-Pin': pin } }),

  // Live updates. `on` = { open, error, note, delete, like, reset, presence, board }.
  subscribe(id, on) {
    let es = null;
    let closed = false;
    const connect = () => {
      es = new EventSource(`/api/boards/${id}/events`);
      es.onopen = () => on.open?.();
      es.onerror = () => {
        on.error?.();
        if (es.readyState === EventSource.CLOSED && !closed) setTimeout(connect, 5000);
      };
      for (const ev of ['note', 'delete', 'like', 'reset', 'presence', 'board']) {
        es.addEventListener(ev, (e) => on[ev]?.(JSON.parse(e.data)));
      }
    };
    connect();
    return {
      close() { closed = true; es?.close(); },
      reconnect() { if (es?.readyState === EventSource.CLOSED) { es.close(); connect(); } },
    };
  },
};
