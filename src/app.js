'use strict';
const express = require('express');
const multer = require('multer');
const crypto = require('node:crypto');
const path = require('node:path');
const { openDb } = require('./db');
const { sanitize, htmlToText, importFile, SUPPORTED, MAX_CONTENT_BYTES } = require('./content');

const MAX_UPLOAD_BYTES = 2 * 1024 * 1024;
const MAX_TITLE = 120;

class HttpError extends Error {
  constructor(status, message, data) { super(message); this.status = status; this.data = data; }
}

function parseCookies(header = '') {
  return Object.fromEntries(header.split(';').map((c) => c.trim().split('=')).filter((p) => p[0]).map(([k, ...v]) => [k, decodeURIComponent(v.join('='))]));
}

function cleanTitle(t) {
  const s = String(t ?? '').replace(/\s+/g, ' ').trim();
  if (!s) throw new HttpError(400, 'Title cannot be empty.');
  if (s.length > MAX_TITLE) throw new HttpError(400, `Title must be at most ${MAX_TITLE} characters.`);
  return s;
}

function createApp({ dbPath = ':memory:' } = {}) {
  const db = openDb(dbPath);
  const app = express();
  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 } });
  app.use(express.json({ limit: '2mb' }));

  const q = {
    userByEmail: db.prepare('SELECT id, name, email FROM users WHERE email = ?'),
    userById: db.prepare('SELECT id, name, email FROM users WHERE id = ?'),
    allUsers: db.prepare('SELECT id, name, email FROM users ORDER BY id'),
    newSession: db.prepare('INSERT INTO sessions (token, user_id) VALUES (?, ?)'),
    sessionUser: db.prepare('SELECT u.id, u.name, u.email FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ?'),
    delSession: db.prepare('DELETE FROM sessions WHERE token = ?'),
    insertDoc: db.prepare('INSERT INTO documents (title, content, owner_id, updated_by) VALUES (?, ?, ?, ?)'),
    getDoc: db.prepare(`SELECT d.*, o.name AS owner_name, o.email AS owner_email, e.name AS updated_by_name
      FROM documents d JOIN users o ON o.id = d.owner_id LEFT JOIN users e ON e.id = d.updated_by WHERE d.id = ?`),
    visible: db.prepare(`SELECT d.id, d.title, d.content, d.created_at, d.updated_at, d.trashed_at, d.owner_id, d.source,
        o.name AS owner_name, o.email AS owner_email, e.name AS updated_by_name,
        CASE WHEN d.owner_id = @u THEN 'owner' ELSE s.role END AS role,
        (st.user_id IS NOT NULL) AS starred,
        (SELECT COUNT(*) FROM shares x WHERE x.document_id = d.id) AS share_count
      FROM documents d
      JOIN users o ON o.id = d.owner_id
      LEFT JOIN users e ON e.id = d.updated_by
      LEFT JOIN shares s ON s.document_id = d.id AND s.user_id = @u
      LEFT JOIN stars st ON st.document_id = d.id AND st.user_id = @u
      WHERE d.owner_id = @u OR (s.user_id IS NOT NULL AND d.trashed_at IS NULL)
      ORDER BY d.updated_at DESC, d.id DESC`),
    setSource: db.prepare('UPDATE documents SET source = ? WHERE id = ?'),
    isStarred: db.prepare('SELECT 1 AS x FROM stars WHERE user_id = ? AND document_id = ?'),
    addStar: db.prepare('INSERT OR IGNORE INTO stars (user_id, document_id) VALUES (?, ?)'),
    delStar: db.prepare('DELETE FROM stars WHERE user_id = ? AND document_id = ?'),
    trash: db.prepare(`UPDATE documents SET trashed_at = datetime('now') WHERE id = ?`),
    restore: db.prepare('UPDATE documents SET trashed_at = NULL WHERE id = ?'),
    shareRole: db.prepare('SELECT role FROM shares WHERE document_id = ? AND user_id = ?'),
    listShares: db.prepare(`SELECT u.id AS user_id, u.name, u.email, s.role FROM shares s JOIN users u ON u.id = s.user_id WHERE s.document_id = ? ORDER BY u.name`),
    upsertShare: db.prepare(`INSERT INTO shares (document_id, user_id, role) VALUES (?, ?, ?)
      ON CONFLICT(document_id, user_id) DO UPDATE SET role = excluded.role`),
    delShare: db.prepare('DELETE FROM shares WHERE document_id = ? AND user_id = ?'),
    updateDoc: db.prepare(`UPDATE documents SET title = ?, content = ?, updated_by = ?, updated_at = strftime('%Y-%m-%d %H:%M:%f', 'now') WHERE id = ?`),
    delDoc: db.prepare('DELETE FROM documents WHERE id = ?'),
  };

  // --- auth (mocked: pick a seeded user; no passwords. Demo only.) ---
  app.use((req, _res, next) => {
    const token = parseCookies(req.headers.cookie).session;
    req.user = token ? q.sessionUser.get(token) || null : null;
    req.token = token;
    next();
  });
  const requireUser = (req, _res, next) => (req.user ? next() : next(new HttpError(401, 'Please sign in.')));

  app.get('/api/users', (_req, res) => res.json(q.allUsers.all()));

  app.post('/api/login', (req, res) => {
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const user = q.userByEmail.get(email);
    if (!user) throw new HttpError(404, 'Unknown user. Use one of the seeded accounts.');
    const token = crypto.randomBytes(24).toString('hex');
    q.newSession.run(token, user.id);
    res.setHeader('Set-Cookie', `session=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=604800${process.env.NODE_ENV === 'production' ? '; Secure' : ''}`);
    res.json(user);
  });

  app.post('/api/logout', (req, res) => {
    if (req.token) q.delSession.run(req.token);
    res.setHeader('Set-Cookie', 'session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0');
    res.json({ ok: true });
  });

  app.get('/api/me', requireUser, (req, res) => res.json(req.user));

  // --- access helper: returns { doc, role } where role is owner|editor|viewer ---
  function access(docId, user) {
    const id = Number(docId);
    const doc = Number.isInteger(id) ? q.getDoc.get(id) : null;
    // 404 (not 403) for docs the user cannot see, so ids are not discoverable.
    if (!doc) throw new HttpError(404, 'Document not found.');
    if (doc.owner_id === user.id) return { doc, role: 'owner' };
    const s = q.shareRole.get(doc.id, user.id);
    // Trashed documents are visible to their owner only.
    if (!s || doc.trashed_at) throw new HttpError(404, 'Document not found.');
    return { doc, role: s.role };
  }
  const present = (doc, role, userId) => ({
    id: doc.id, title: doc.title, content: doc.content, role,
    owner: { name: doc.owner_name, email: doc.owner_email },
    starred: Boolean(q.isStarred.get(userId, doc.id)),
    trashed: Boolean(doc.trashed_at), source: doc.source,
    updated_by: doc.updated_by_name || null,
    created_at: doc.created_at, updated_at: doc.updated_at,
  });

  // --- documents ---
  // List every document the user can see (owned, shared, and their own trash).
  // Optional ?q= filters by title or text. Content is reduced to an excerpt.
  app.get('/api/documents', requireUser, (req, res) => {
    const needle = String(req.query.q ?? '').trim().toLowerCase();
    const rows = q.visible.all({ u: req.user.id }).map((r) => {
      const text = htmlToText(r.content);
      return {
        id: r.id, title: r.title, role: r.role, source: r.source, starred: Boolean(r.starred), trashed: Boolean(r.trashed_at),
        owner: { name: r.owner_name, email: r.owner_email }, share_count: r.share_count,
        updated_by: r.updated_by_name || null, created_at: r.created_at, updated_at: r.updated_at,
        excerpt: text.slice(0, 140), word_count: text ? text.split(' ').length : 0, _text: text.toLowerCase(),
      };
    }).filter((r) => !needle || r.title.toLowerCase().includes(needle) || r._text.includes(needle))
      .map(({ _text, ...r }) => r);
    res.json({ documents: rows });
  });

  app.post('/api/documents', requireUser, (req, res) => {
    const title = req.body?.title ? cleanTitle(req.body.title) : 'Untitled document';
    const { lastInsertRowid } = q.insertDoc.run(title, '', req.user.id, req.user.id);
    res.status(201).json(present(q.getDoc.get(lastInsertRowid), 'owner', req.user.id));
  });

  app.post('/api/documents/import', requireUser, (req, res, next) => {
    upload.single('file')(req, res, async (err) => {
      try {
        if (err) {
          if (err.code === 'LIMIT_FILE_SIZE') throw new HttpError(413, `File too large (max ${MAX_UPLOAD_BYTES / 1024 / 1024} MB).`);
          throw new HttpError(400, 'Upload failed.');
        }
        if (!req.file) throw new HttpError(400, 'No file uploaded. Supported: ' + SUPPORTED.join(', '));
        const { title, content, source } = await importFile(req.file.originalname, req.file.buffer);
        const { lastInsertRowid } = q.insertDoc.run(title, content, req.user.id, req.user.id);
        q.setSource.run(source, lastInsertRowid);
        res.status(201).json(present(q.getDoc.get(lastInsertRowid), 'owner', req.user.id));
      } catch (e) { next(e); }
    });
  });

  app.get('/api/documents/:id', requireUser, (req, res) => {
    const { doc, role } = access(req.params.id, req.user);
    const out = present(doc, role, req.user.id);
    if (role === 'owner') out.shares = q.listShares.all(doc.id);
    res.json(out);
  });

  app.put('/api/documents/:id', requireUser, (req, res) => {
    const { doc, role } = access(req.params.id, req.user);
    if (role === 'viewer') throw new HttpError(403, 'You have view-only access to this document.');
    if (doc.trashed_at) throw new HttpError(409, 'This document is in the trash. Restore it to edit.');
    const body = req.body ?? {};
    // Optimistic concurrency: a client that sends the version it last saw (`base`) is told when
    // someone else has saved since, instead of silently overwriting their work.
    if (typeof body.base === 'string' && body.base !== doc.updated_at) {
      throw new HttpError(409, 'This document was changed by someone else.', { conflict: true, current: present(doc, role, req.user.id) });
    }
    const title = body.title !== undefined ? cleanTitle(body.title) : doc.title;
    let content = doc.content;
    if (body.content !== undefined) {
      if (typeof body.content !== 'string') throw new HttpError(400, 'Content must be a string.');
      if (Buffer.byteLength(body.content) > MAX_CONTENT_BYTES) throw new HttpError(413, 'Document is too large.');
      content = sanitize(body.content);
    }
    q.updateDoc.run(title, content, req.user.id, doc.id);
    res.json(present(q.getDoc.get(doc.id), role, req.user.id));
  });

  // Delete is a soft delete: the owner moves a document to the trash, which hides it from
  // collaborators. It can be restored, or removed for good from the trash.
  app.delete('/api/documents/:id', requireUser, (req, res) => {
    const { doc, role } = access(req.params.id, req.user);
    if (role !== 'owner') throw new HttpError(403, 'Only the owner can delete a document.');
    q.trash.run(doc.id);
    res.json({ ok: true });
  });

  app.post('/api/documents/:id/restore', requireUser, (req, res) => {
    const { doc, role } = access(req.params.id, req.user);
    if (role !== 'owner') throw new HttpError(403, 'Only the owner can restore a document.');
    q.restore.run(doc.id);
    res.json(present(q.getDoc.get(doc.id), role, req.user.id));
  });

  app.delete('/api/documents/:id/permanent', requireUser, (req, res) => {
    const { doc, role } = access(req.params.id, req.user);
    if (role !== 'owner') throw new HttpError(403, 'Only the owner can delete a document.');
    if (!doc.trashed_at) throw new HttpError(409, 'Move the document to the trash first.');
    q.delDoc.run(doc.id);
    res.json({ ok: true });
  });

  app.put('/api/documents/:id/star', requireUser, (req, res) => {
    const { doc } = access(req.params.id, req.user);
    const starred = req.body?.starred !== false;
    (starred ? q.addStar : q.delStar).run(req.user.id, doc.id);
    res.json({ starred });
  });

  // --- sharing (owner only) ---
  app.get('/api/documents/:id/shares', requireUser, (req, res) => {
    const { doc, role } = access(req.params.id, req.user);
    if (role !== 'owner') throw new HttpError(403, 'Only the owner can manage sharing.');
    res.json(q.listShares.all(doc.id));
  });

  app.post('/api/documents/:id/shares', requireUser, (req, res) => {
    const { doc, role } = access(req.params.id, req.user);
    if (role !== 'owner') throw new HttpError(403, 'Only the owner can manage sharing.');
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const shareRole = req.body?.role ?? 'editor';
    if (!['viewer', 'editor'].includes(shareRole)) throw new HttpError(400, 'Role must be viewer or editor.');
    const target = q.userByEmail.get(email);
    if (!target) throw new HttpError(404, 'No user with that email.');
    if (target.id === doc.owner_id) throw new HttpError(400, 'You already own this document.');
    q.upsertShare.run(doc.id, target.id, shareRole);
    res.status(201).json(q.listShares.all(doc.id));
  });

  app.delete('/api/documents/:id/shares/:userId', requireUser, (req, res) => {
    const { doc, role } = access(req.params.id, req.user);
    if (role !== 'owner') throw new HttpError(403, 'Only the owner can manage sharing.');
    q.delShare.run(doc.id, Number(req.params.userId));
    res.json(q.listShares.all(doc.id));
  });

  app.get('/healthz', (_req, res) => res.json({ ok: true }));
  app.use('/api', (_req, _res, next) => next(new HttpError(404, 'Not found.')));
  app.use(express.static(path.join(__dirname, '..', 'public')));

  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    if (err instanceof SyntaxError && err.status === 400) return res.status(400).json({ error: 'Invalid JSON.' });
    const status = err.status || 500;
    if (status >= 500) console.error(err);
    res.status(status).json({ error: status >= 500 ? 'Internal server error.' : err.message, ...(err.data || {}) });
  });

  app.locals.db = db;
  return app;
}

module.exports = { createApp };
