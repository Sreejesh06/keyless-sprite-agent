import crypto from 'node:crypto';
import { getDb } from './db.mjs';

const COOKIE_NAME = 'keyless_session';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export function parseCookies(req) {
  const header = req.headers.cookie || '';
  const out = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  }
  return out;
}

export function hashPassphrase(passphrase, salt) {
  return crypto.scryptSync(passphrase, salt, 32).toString('hex');
}

export function hasAnyUser() {
  const db = getDb();
  const row = db.prepare('SELECT COUNT(*) AS count FROM users').get();
  return Number(row.count) > 0;
}

export function setupUser(handle, passphrase) {
  const cleanHandle = String(handle || '').trim().toLowerCase();
  const cleanPass = String(passphrase || '');
  if (cleanHandle.length < 2) throw new Error('Handle must be at least 2 characters.');
  if (cleanPass.length < 6) throw new Error('Passphrase must be at least 6 characters.');

  const db = getDb();
  const existing = db.prepare('SELECT id FROM users WHERE handle = ?').get(cleanHandle);
  if (existing) throw new Error(`Handle '${cleanHandle}' already exists.`);

  const id = crypto.randomUUID();
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = hashPassphrase(cleanPass, salt);
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO users (id, handle, passphrase_salt, passphrase_hash, created_at)
     VALUES (?, ?, ?, ?, ?)`
  ).run(id, cleanHandle, salt, hash, now);

  const session = createSession(id);
  return { user: { id, handle: cleanHandle, created_at: now }, session };
}

export function loginUser(handle, passphrase) {
  const cleanHandle = String(handle || '').trim().toLowerCase();
  const cleanPass = String(passphrase || '');
  const db = getDb();
  const row = db.prepare('SELECT * FROM users WHERE handle = ?').get(cleanHandle);
  if (!row) throw new Error('Invalid handle or passphrase.');

  const candidate = hashPassphrase(cleanPass, row.passphrase_salt);
  const a = Buffer.from(candidate, 'hex');
  const b = Buffer.from(row.passphrase_hash, 'hex');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    throw new Error('Invalid handle or passphrase.');
  }

  const session = createSession(row.id);
  return { user: { id: row.id, handle: row.handle, created_at: row.created_at }, session };
}

export function createSession(userId) {
  const db = getDb();
  const token = crypto.randomBytes(24).toString('hex');
  const now = Date.now();
  const createdAt = new Date(now).toISOString();
  const expiresAt = new Date(now + SESSION_TTL_MS).toISOString();
  db.prepare(
    `INSERT INTO sessions (token, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)`
  ).run(token, userId, createdAt, expiresAt);
  return { token, expires_at: expiresAt };
}

export function getSessionUser(req) {
  const cookies = parseCookies(req);
  const token = cookies[COOKIE_NAME];
  if (!token) return null;
  const db = getDb();
  const row = db
    .prepare(
      `SELECT u.id, u.handle, u.created_at, s.expires_at
       FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token = ?`
    )
    .get(token);
  if (!row) return null;
  if (new Date(row.expires_at).getTime() < Date.now()) {
    db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
    return null;
  }
  return { id: row.id, handle: row.handle, created_at: row.created_at };
}

export function destroySession(req) {
  const cookies = parseCookies(req);
  const token = cookies[COOKIE_NAME];
  if (!token) return;
  const db = getDb();
  db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
}

export function buildSessionCookie(token) {
  return `${COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`;
}

export function buildClearCookie() {
  return `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
}
