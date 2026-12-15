export class ApiError extends Error {
  constructor(status, message, data) { super(message); this.status = status; this.data = data; }
}

let onUnauthorized = () => {};
export const setUnauthorizedHandler = (fn) => { onUnauthorized = fn; };

async function request(method, path, body, opts = {}) {
  let res;
  try {
    res = await fetch('/api' + path, {
      method,
      keepalive: opts.keepalive,
      headers: body instanceof FormData || body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, 'Cannot reach the server. Check your connection.');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && !opts.quiet401) onUnauthorized();
    throw new ApiError(res.status, data.error || `Request failed (${res.status}).`, data);
  }
  return data;
}

export const api = {
  users: () => request('GET', '/users'),
  me: () => request('GET', '/me', undefined, { quiet401: true }),
  login: (email) => request('POST', '/login', { email }),
  logout: () => request('POST', '/logout'),
  list: (q = '') => request('GET', '/documents' + (q ? `?q=${encodeURIComponent(q)}` : '')),
  get: (id) => request('GET', `/documents/${id}`),
  create: (title) => request('POST', '/documents', title ? { title } : {}),
  save: (id, patch, opts) => request('PUT', `/documents/${id}`, patch, opts),
  import: (file) => { const f = new FormData(); f.append('file', file); return request('POST', '/documents/import', f); },
  star: (id, starred) => request('PUT', `/documents/${id}/star`, { starred }),
  trash: (id) => request('DELETE', `/documents/${id}`),
  restore: (id) => request('POST', `/documents/${id}/restore`),
  destroy: (id) => request('DELETE', `/documents/${id}/permanent`),
  shares: (id) => request('GET', `/documents/${id}/shares`),
  share: (id, email, role) => request('POST', `/documents/${id}/shares`, { email, role }),
  unshare: (id, userId) => request('DELETE', `/documents/${id}/shares/${userId}`),
};
