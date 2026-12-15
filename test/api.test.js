'use strict';
const test = require('node:test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const { createApp } = require('../src/app');
const { markdownToHtml, sanitize } = require('../src/content');

async function start(dbPath) {
  const server = createApp(dbPath ? { dbPath } : {}).listen(0);
  await new Promise((r) => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const client = (cookie = '') => async (method, path, body, headers = {}) => {
    const isForm = body instanceof FormData;
    const res = await fetch(base + path, {
      method,
      headers: { ...(isForm || body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(cookie ? { Cookie: cookie } : {}), ...headers },
      body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
    });
    const json = await res.json().catch(() => null);
    return { status: res.status, json, res };
  };
  async function login(email) {
    const r = await fetch(base + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email }) });
    assert.equal(r.status, 200);
    return client(r.headers.get('set-cookie').split(';')[0]);
  }
  return { server, login, anon: client() };
}

test('requires sign-in and rejects unknown users', async () => {
  const { server, login, anon } = await start();
  try {
    assert.equal((await anon('GET', '/api/documents')).status, 401);
    const bad = await anon('POST', '/api/login', { email: 'nobody@example.com' });
    assert.equal(bad.status, 404);
    assert.ok(await login('durraiz@example.com'));
  } finally { server.close(); }
});

test('create, rename, edit and reopen a document; content is sanitized', async () => {
  const { server, login } = await start();
  try {
    const dz = await login('durraiz@example.com');
    const created = await dz('POST', '/api/documents', {});
    assert.equal(created.status, 201);
    const id = created.json.id;
    const html = '<h1>Title</h1><p><strong>bold</strong> <em>it</em> <u>u</u></p><ul><li>a</li></ul><script>alert(1)</script><p onclick="x()">hi</p>';
    const saved = await dz('PUT', `/api/documents/${id}`, { title: '  Plan  ', content: html });
    assert.equal(saved.status, 200);
    assert.equal(saved.json.title, 'Plan');
    assert.ok(!saved.json.content.includes('script'));
    assert.ok(!saved.json.content.includes('onclick'));
    assert.ok(saved.json.content.includes('<strong>bold</strong>'));
    const reopened = await dz('GET', `/api/documents/${id}`);
    assert.equal(reopened.json.content, saved.json.content);
    assert.equal((await dz('PUT', `/api/documents/${id}`, { title: '   ' })).status, 400);
    assert.equal((await dz('PUT', `/api/documents/${id}`, { title: 'x'.repeat(121) })).status, 400);
  } finally { server.close(); }
});

test('sharing: owner grants access, roles are enforced, strangers get 404', async () => {
  const { server, login } = await start();
  try {
    const dz = await login('durraiz@example.com');
    const sara = await login('sara@example.com');
    const omar = await login('omar@example.com');
    const { json: doc } = await dz('POST', '/api/documents', { title: 'Shared plan' });
    await dz('PUT', `/api/documents/${doc.id}`, { content: '<p>hello</p>' });

    assert.equal((await sara('GET', `/api/documents/${doc.id}`)).status, 404);

    assert.equal((await dz('POST', `/api/documents/${doc.id}/shares`, { email: 'sara@example.com', role: 'viewer' })).status, 201);
    const list = await sara('GET', '/api/documents');
    assert.equal(list.json.documents.length, 1);
    assert.equal(list.json.documents[0].role, 'viewer');
    assert.equal(list.json.documents[0].owner.email, 'durraiz@example.com');

    const viewerEdit = await sara('PUT', `/api/documents/${doc.id}`, { content: '<p>hax</p>' });
    assert.equal(viewerEdit.status, 403);

    await dz('POST', `/api/documents/${doc.id}/shares`, { email: 'sara@example.com', role: 'editor' });
    const editorEdit = await sara('PUT', `/api/documents/${doc.id}`, { content: '<p>edited by sara</p>' });
    assert.equal(editorEdit.status, 200);
    assert.equal((await dz('GET', `/api/documents/${doc.id}`)).json.content, '<p>edited by sara</p>');

    assert.equal((await sara('POST', `/api/documents/${doc.id}/shares`, { email: 'omar@example.com' })).status, 403);
    assert.equal((await sara('DELETE', `/api/documents/${doc.id}`)).status, 403);
    assert.equal((await omar('GET', `/api/documents/${doc.id}`)).status, 404);

    assert.equal((await dz('POST', `/api/documents/${doc.id}/shares`, { email: 'durraiz@example.com' })).status, 400);
    assert.equal((await dz('POST', `/api/documents/${doc.id}/shares`, { email: 'ghost@example.com' })).status, 404);
    assert.equal((await dz('POST', `/api/documents/${doc.id}/shares`, { email: 'omar@example.com', role: 'admin' })).status, 400);

    const bobId = (await dz('GET', `/api/documents/${doc.id}/shares`)).json[0].user_id;
    await dz('DELETE', `/api/documents/${doc.id}/shares/${bobId}`);
    assert.equal((await sara('GET', `/api/documents/${doc.id}`)).status, 404);
  } finally { server.close(); }
});

test('file import: .md and .txt become documents; bad types and sizes are rejected', async () => {
  const { server, login } = await start();
  try {
    const dz = await login('durraiz@example.com');
    const form = (name, content) => { const f = new FormData(); f.append('file', new Blob([content]), name); return f; };

    const md = await dz('POST', '/api/documents/import', form('notes.md', '# Heading\n\nSome **bold** text\n\n- one\n- two\n'));
    assert.equal(md.status, 201);
    assert.equal(md.json.title, 'notes');
    assert.equal(md.json.source, 'md');
    assert.match(md.json.content, /<h1>Heading<\/h1>/);
    assert.match(md.json.content, /<strong>bold<\/strong>/);
    assert.match(md.json.content, /<ul><li>one<\/li><li>two<\/li><\/ul>/);

    const txt = await dz('POST', '/api/documents/import', form('plain.txt', 'Line <b>one</b>\n\nPara two'));
    assert.equal(txt.status, 201);
    assert.ok(txt.json.content.includes('&lt;b&gt;'));

    assert.equal((await dz('POST', '/api/documents/import', form('evil.exe', 'x'))).status, 415);
    assert.equal((await dz('POST', '/api/documents/import', form('big.txt', 'a'.repeat(3 * 1024 * 1024)))).status, 413);
    assert.equal((await dz('POST', '/api/documents/import', form('broken.docx', 'not a zip'))).status, 422);
    assert.equal((await dz('POST', '/api/documents/import', new FormData())).status, 400);
  } finally { server.close(); }
});

test('persistence: documents, formatting and shares survive an application restart', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paperflow-'));
  const dbPath = path.join(dir, 'app.db');
  const html = '<h1>Plan</h1><p style="text-align: center"><strong>b</strong> <em>i</em> <u>u</u></p><ul><li><p>one</p></li></ul>';
  let id;
  let s = await start(dbPath);
  try {
    const dz = await s.login('durraiz@example.com');
    id = (await dz('POST', '/api/documents', { title: 'Durable' })).json.id;
    const put = await dz('PUT', `/api/documents/${id}`, { content: html });
    const stored = html.replace('text-align: center', 'text-align:center'); // sanitizer normalizes spacing
    assert.equal(put.json.content, stored, 'alignment, marks and list paragraphs are preserved');
    await dz('POST', `/api/documents/${id}/shares`, { email: 'sara@example.com', role: 'editor' });
  } finally { s.server.close(); }
  s = await start(dbPath); // new app instance on the same database file
  try {
    const sara = await s.login('sara@example.com');
    const got = await sara('GET', `/api/documents/${id}`);
    assert.equal(got.status, 200);
    assert.equal(got.json.title, 'Durable');
    assert.equal(got.json.content, html.replace('text-align: center', 'text-align:center'));
    assert.equal(got.json.role, 'editor');
  } finally { s.server.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});

test('stars, search, trash and restore', async () => {
  const { server, login } = await start();
  try {
    const dz = await login('durraiz@example.com');
    const sara = await login('sara@example.com');
    const a = (await dz('POST', '/api/documents', { title: 'Quarterly roadmap' })).json;
    const b = (await dz('POST', '/api/documents', { title: 'Notes' })).json;
    await dz('PUT', `/api/documents/${b.id}`, { content: '<p>Remember the <strong>budget</strong> review</p>' });
    await dz('POST', `/api/documents/${a.id}/shares`, { email: 'sara@example.com', role: 'viewer' });

    assert.equal((await dz('PUT', `/api/documents/${a.id}/star`, { starred: true })).json.starred, true);
    assert.equal((await dz('GET', '/api/documents')).json.documents.find((d) => d.id === a.id).starred, true);
    assert.equal((await sara('GET', '/api/documents')).json.documents[0].starred, false, 'stars are per user');
    assert.equal((await sara('PUT', `/api/documents/${b.id}/star`, {})).status, 404, 'cannot star what you cannot see');

    const byTitle = await dz('GET', '/api/documents?q=roadmap');
    assert.deepEqual(byTitle.json.documents.map((d) => d.id), [a.id]);
    const byBody = await dz('GET', '/api/documents?q=BUDGET');
    assert.deepEqual(byBody.json.documents.map((d) => d.id), [b.id]);
    assert.equal(byBody.json.documents[0].excerpt, 'Remember the budget review');

    assert.equal((await dz('DELETE', `/api/documents/${a.id}/permanent`)).status, 409, 'must trash first');
    assert.equal((await dz('DELETE', `/api/documents/${a.id}`)).status, 200);
    assert.equal((await sara('GET', `/api/documents/${a.id}`)).status, 404, 'collaborators lose access while trashed');
    assert.equal((await sara('GET', '/api/documents')).json.documents.length, 0);
    const mine = (await dz('GET', '/api/documents')).json.documents.find((d) => d.id === a.id);
    assert.equal(mine.trashed, true);
    assert.equal((await dz('PUT', `/api/documents/${a.id}`, { title: 'x' })).status, 409);

    assert.equal((await sara('POST', `/api/documents/${a.id}/restore`)).status, 404);
    assert.equal((await dz('POST', `/api/documents/${a.id}/restore`)).status, 200);
    assert.equal((await sara('GET', `/api/documents/${a.id}`)).status, 200);

    await dz('DELETE', `/api/documents/${a.id}`);
    assert.equal((await sara('DELETE', `/api/documents/${a.id}/permanent`)).status, 404);
    assert.equal((await dz('DELETE', `/api/documents/${a.id}/permanent`)).status, 200);
    assert.equal((await dz('GET', `/api/documents/${a.id}`)).status, 404);
  } finally { server.close(); }
});

test('concurrent edits: a stale base is rejected with the current version', async () => {
  const { server, login } = await start();
  try {
    const dz = await login('durraiz@example.com');
    const sara = await login('sara@example.com');
    const doc = (await dz('POST', '/api/documents', {})).json;
    await dz('POST', `/api/documents/${doc.id}/shares`, { email: 'sara@example.com', role: 'editor' });
    const first = await dz('PUT', `/api/documents/${doc.id}`, { content: '<p>one</p>', base: doc.updated_at });
    assert.equal(first.status, 200);
    const stale = await sara('PUT', `/api/documents/${doc.id}`, { content: '<p>sara</p>', base: doc.updated_at });
    assert.equal(stale.status, 409);
    assert.equal(stale.json.current.content, '<p>one</p>');
    const retry = await sara('PUT', `/api/documents/${doc.id}`, { content: '<p>sara</p>', base: stale.json.current.updated_at });
    assert.equal(retry.status, 200);
    assert.equal(retry.json.updated_by, 'Sara Khan');
  } finally { server.close(); }
});

test('a user cannot reach another user\'s private documents by id, in any way', async () => {
  const { server, login } = await start();
  try {
    const dz = await login('durraiz@example.com');
    const omar = await login('omar@example.com');
    const id = (await dz('POST', '/api/documents', { title: 'Private' })).json.id;
    for (const [m, p, body] of [['GET', `/api/documents/${id}`], ['PUT', `/api/documents/${id}`, { title: 'x' }], ['DELETE', `/api/documents/${id}`],
      ['GET', `/api/documents/${id}/shares`], ['POST', `/api/documents/${id}/shares`, { email: 'omar@example.com' }], ['PUT', `/api/documents/${id}/star`, {}]]) {
      assert.equal((await omar(m, p, body)).status, 404, `${m} ${p}`);
    }
    assert.equal((await omar('GET', '/api/documents')).json.documents.length, 0);
    assert.equal((await omar('GET', '/api/documents/abc')).status, 404);
  } finally { server.close(); }
});

test('markdown converter escapes HTML and sanitizer strips unsafe tags', () => {
  assert.equal(markdownToHtml('<script>x</script>'), '<p>&lt;script&gt;x&lt;/script&gt;</p>');
  assert.equal(sanitize('<p>ok</p><iframe src="x"></iframe>'), '<p>ok</p>');
});
