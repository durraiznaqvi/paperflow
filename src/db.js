'use strict';
const { DatabaseSync } = require('node:sqlite');
const path = require('node:path');
const fs = require('node:fs');

const SEED_USERS = [
  { name: 'Durraiz Naqvi', email: 'durraiz@example.com' },
  { name: 'Sara Khan', email: 'sara@example.com' },
  { name: 'Omar Farooq', email: 'omar@example.com' },
];

function openDb(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS documents (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      content TEXT NOT NULL DEFAULT '',
      owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS shares (
      document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      role TEXT NOT NULL CHECK (role IN ('viewer','editor')),
      PRIMARY KEY (document_id, user_id)
    );
    CREATE TABLE IF NOT EXISTS stars (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
      PRIMARY KEY (user_id, document_id)
    );
    CREATE INDEX IF NOT EXISTS idx_docs_owner ON documents(owner_id);
    CREATE INDEX IF NOT EXISTS idx_shares_user ON shares(user_id);
  `);
  // Lightweight migrations for databases created by earlier versions.
  const cols = db.prepare('PRAGMA table_info(documents)').all().map((c) => c.name);
  if (!cols.includes('trashed_at')) db.exec('ALTER TABLE documents ADD COLUMN trashed_at TEXT');
  if (!cols.includes('source')) db.exec("ALTER TABLE documents ADD COLUMN source TEXT NOT NULL DEFAULT 'document'");
  if (!cols.includes('updated_by')) db.exec('ALTER TABLE documents ADD COLUMN updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL');
  const insert = db.prepare('INSERT OR IGNORE INTO users (name, email) VALUES (?, ?)');
  for (const u of SEED_USERS) insert.run(u.name, u.email);
  return db;
}

const WELCOME_HTML = '<h1>Welcome to PAPERFLOW</h1><p>PAPERFLOW is a calm place to write, import and share documents. This note is real, saved data: edit it, rename it, share it with Sara or Omar, or move it to the trash.</p><h2>Try this</h2><ul><li>Format text with the toolbar or the usual shortcuts.</li><li>Import a <strong>.txt</strong>, <strong>.md</strong> or <strong>.docx</strong> file from the workspace.</li><li>Use <em>Share</em> to give a teammate view or edit access.</li></ul>';

// Inserts one sample document when the database has none. Called by the server
// entry point only, so tests start from an empty workspace.
function seedSampleDocs(db) {
  const { n } = db.prepare('SELECT COUNT(*) AS n FROM documents').get();
  if (n > 0) return false;
  const owner = db.prepare('SELECT id FROM users WHERE email = ?').get(SEED_USERS[0].email);
  db.prepare('INSERT INTO documents (title, content, owner_id, updated_by) VALUES (?, ?, ?, ?)').run('Welcome to PAPERFLOW', WELCOME_HTML, owner.id, owner.id);
  return true;
}

module.exports = { openDb, seedSampleDocs, SEED_USERS };
