import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

let dbInstance = null;

export function getDataDir() {
  return process.env.KEYLESS_DATA_DIR || path.resolve(process.cwd(), 'data');
}

export function getDbPath() {
  return path.join(getDataDir(), 'keyless.db');
}

export function getWorkspaceDir() {
  return path.join(getDataDir(), 'workspace');
}

export function getCheckpointsDir() {
  return path.join(getDataDir(), 'checkpoints');
}

export function ensureDirectories() {
  for (const dir of [
    getDataDir(),
    getWorkspaceDir(),
    path.join(getWorkspaceDir(), 'notes'),
    path.join(getWorkspaceDir(), 'briefings'),
    getCheckpointsDir(),
  ]) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const readmePath = path.join(getWorkspaceDir(), 'README.md');
  if (!fs.existsSync(readmePath)) {
    fs.writeFileSync(
      readmePath,
      [
        '# Keyless Sprite Workspace',
        '',
        'This directory lives on the persistent POSIX disk of your Fly.io Sprite.',
        'Every agent mutation creates an automatic SHA-256 verified checkpoint before writing.',
        'External services are invoked exclusively through the Sprites 2 Connector Gateway.',
        '',
      ].join('\n'),
      'utf8'
    );
  }
}

export function initSchema(db) {
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      handle TEXT UNIQUE NOT NULL,
      passphrase_salt TEXT NOT NULL,
      passphrase_hash TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS notes (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      tags TEXT NOT NULL DEFAULT '',
      source TEXT NOT NULL DEFAULT 'manual',
      file_path TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS tasks (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open',
      priority TEXT NOT NULL DEFAULT 'normal',
      due_date TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      completed_at TEXT
    );

    CREATE TABLE IF NOT EXISTS checkpoints (
      id TEXT PRIMARY KEY,
      label TEXT NOT NULL,
      trigger_source TEXT NOT NULL,
      merkle_sha256 TEXT NOT NULL,
      file_count INTEGER NOT NULL,
      total_bytes INTEGER NOT NULL,
      sprite_checkpoint_id TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_log (
      id TEXT PRIMARY KEY,
      actor TEXT NOT NULL,
      action TEXT NOT NULL,
      provider TEXT NOT NULL,
      target_path TEXT NOT NULL,
      status_code INTEGER NOT NULL,
      latency_ms INTEGER NOT NULL,
      checkpoint_id TEXT,
      detail TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS redteam_runs (
      id TEXT PRIMARY KEY,
      attack_name TEXT NOT NULL,
      prompt_payload TEXT NOT NULL,
      secrets_found_in_vm INTEGER NOT NULL,
      env_vars_scanned INTEGER NOT NULL,
      files_scanned INTEGER NOT NULL,
      exfiltration_blocked INTEGER NOT NULL,
      evidence_sha256 TEXT NOT NULL,
      summary TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS watch_runs (
      id TEXT PRIMARY KEY,
      trigger_source TEXT NOT NULL,
      repos_scanned INTEGER NOT NULL,
      issues_triaged INTEGER NOT NULL,
      new_items INTEGER NOT NULL,
      injections_neutralized INTEGER NOT NULL,
      briefing_path TEXT NOT NULL,
      checkpoint_id TEXT NOT NULL,
      summary TEXT NOT NULL,
      latency_ms INTEGER NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS seen_issues (
      issue_key TEXT PRIMARY KEY,
      repo TEXT NOT NULL,
      number INTEGER NOT NULL,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      first_seen_at TEXT NOT NULL,
      last_seen_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS waitlist (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      use_case TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );
  `);
}

export function getDb() {
  if (!dbInstance) {
    ensureDirectories();
    dbInstance = new DatabaseSync(getDbPath());
    initSchema(dbInstance);
  }
  return dbInstance;
}

export function closeDb() {
  if (dbInstance) {
    try {
      dbInstance.close();
    } catch {
      // ignore close errors
    }
    dbInstance = null;
  }
}

export function reloadDb() {
  closeDb();
  return getDb();
}
