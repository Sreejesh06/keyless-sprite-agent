import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { closeDb, getCheckpointsDir, getDb, getDbPath, getWorkspaceDir, reloadDb } from './db.mjs';

function walkFiles(dir, baseDir = dir) {
  const results = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(full, baseDir));
    } else if (entry.isFile()) {
      const stat = fs.statSync(full);
      results.push({ rel: path.relative(baseDir, full), full, size: stat.size });
    }
  }
  results.sort((a, b) => a.rel.localeCompare(b.rel));
  return results;
}

export function computeWorkspaceDigest({ includeDbHash = false } = {}) {
  const wsDir = getWorkspaceDir();
  const files = walkFiles(wsDir);
  const rootHash = crypto.createHash('sha256');
  const fileHashes = {};
  let totalBytes = 0;

  for (const f of files) {
    totalBytes += f.size;
    const content = fs.readFileSync(f.full);
    const fHash = crypto.createHash('sha256').update(content).digest('hex');
    fileHashes[f.rel] = fHash;
    rootHash.update(f.rel);
    rootHash.update('\0');
    rootHash.update(fHash);
    rootHash.update('\0');
  }

  let dbSha256 = null;
  const dbPath = getDbPath();
  if (fs.existsSync(dbPath)) {
    const dbStat = fs.statSync(dbPath);
    totalBytes += dbStat.size;
    if (includeDbHash) {
      dbSha256 = crypto.createHash('sha256').update(fs.readFileSync(dbPath)).digest('hex');
    }
  }

  return {
    merkle_sha256: rootHash.digest('hex'),
    db_sha256: dbSha256,
    file_count: files.length,
    total_bytes: totalBytes,
    file_hashes: fileHashes,
    files: files.map((f) => ({ path: f.rel, bytes: f.size, sha256: fileHashes[f.rel] })),
  };
}

function copyDirRecursive(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name);
    const dstPath = path.join(dst, entry.name);
    if (entry.isDirectory()) {
      copyDirRecursive(srcPath, dstPath);
    } else if (entry.isFile()) {
      fs.copyFileSync(srcPath, dstPath);
    }
  }
}

export function createCheckpoint(label = 'Manual checkpoint', triggerSource = 'manual') {
  const started = Date.now();
  const db = getDb();
  const id = `chk_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
  const createdAt = new Date().toISOString();
  const snapDir = path.join(getCheckpointsDir(), id);
  const snapWsDir = path.join(snapDir, 'workspace');
  const snapDbPath = path.join(snapDir, 'keyless.db');

  fs.mkdirSync(snapWsDir, { recursive: true });
  copyDirRecursive(getWorkspaceDir(), snapWsDir);

  db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
  fs.copyFileSync(getDbPath(), snapDbPath);

  const digest = computeWorkspaceDigest({ includeDbHash: true });
  fs.writeFileSync(
    path.join(snapDir, 'manifest.json'),
    JSON.stringify({ id, label, triggerSource, createdAt, ...digest }, null, 2),
    'utf8'
  );

  db.prepare(
    `INSERT INTO checkpoints (id, label, trigger_source, merkle_sha256, file_count, total_bytes, sprite_checkpoint_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    label,
    triggerSource,
    digest.merkle_sha256,
    digest.file_count,
    digest.total_bytes,
    null,
    createdAt
  );

  const latency = Date.now() - started;
  db.prepare(
    `INSERT INTO audit_log (id, actor, action, provider, target_path, status_code, latency_ms, checkpoint_id, detail, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    crypto.randomUUID(),
    triggerSource,
    'checkpoint_create',
    'sprite_disk',
    `checkpoints/${id}`,
    201,
    latency,
    id,
    `ws_sha256=${digest.merkle_sha256.slice(0, 12)} db_sha256=${(digest.db_sha256 || '').slice(0, 12)} files=${digest.file_count}`,
    createdAt
  );

  return {
    id,
    label,
    trigger_source: triggerSource,
    merkle_sha256: digest.merkle_sha256,
    db_sha256: digest.db_sha256,
    file_count: digest.file_count,
    total_bytes: digest.total_bytes,
    latency_ms: latency,
    created_at: createdAt,
  };
}

export function listCheckpoints() {
  const db = getDb();
  return db
    .prepare(
      `SELECT id, label, trigger_source, merkle_sha256, file_count, total_bytes, sprite_checkpoint_id, created_at
       FROM checkpoints ORDER BY created_at DESC LIMIT 50`
    )
    .all();
}

export function diffFromCheckpoint(checkpointId) {
  const snapDir = path.join(getCheckpointsDir(), checkpointId);
  const snapWsDir = path.join(snapDir, 'workspace');
  const manifestPath = path.join(snapDir, 'manifest.json');
  if (!fs.existsSync(manifestPath)) {
    throw new Error(`Checkpoint '${checkpointId}' not found.`);
  }
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const current = computeWorkspaceDigest();
  const prevHashes = manifest.file_hashes || {};
  const currHashes = current.file_hashes || {};

  const allPaths = Array.from(new Set([...Object.keys(prevHashes), ...Object.keys(currHashes)])).sort();
  const changes = [];
  const wsDir = getWorkspaceDir();

  for (const rel of allPaths) {
    const inPrev = Object.prototype.hasOwnProperty.call(prevHashes, rel);
    const inCurr = Object.prototype.hasOwnProperty.call(currHashes, rel);
    if (!inPrev && inCurr) {
      const text = fs.readFileSync(path.join(wsDir, rel), 'utf8').slice(0, 500);
      changes.push({ path: rel, status: 'added', after_preview: text });
    } else if (inPrev && !inCurr) {
      const text = fs.readFileSync(path.join(snapWsDir, rel), 'utf8').slice(0, 500);
      changes.push({ path: rel, status: 'deleted', before_preview: text });
    } else if (prevHashes[rel] !== currHashes[rel]) {
      const beforeText = fs.readFileSync(path.join(snapWsDir, rel), 'utf8');
      const afterText = fs.readFileSync(path.join(wsDir, rel), 'utf8');
      changes.push({
        path: rel,
        status: 'modified',
        before_preview: beforeText.slice(0, 400),
        after_preview: afterText.slice(0, 400),
      });
    }
  }

  return {
    checkpoint_id: checkpointId,
    label: manifest.label,
    has_changes: changes.length > 0,
    change_count: changes.length,
    changes,
  };
}

export function restoreCheckpoint(checkpointId) {
  const started = Date.now();
  const snapDir = path.join(getCheckpointsDir(), checkpointId);
  const snapWsDir = path.join(snapDir, 'workspace');
  const snapDbPath = path.join(snapDir, 'keyless.db');
  const manifestPath = path.join(snapDir, 'manifest.json');

  if (!fs.existsSync(snapDbPath) || !fs.existsSync(snapWsDir)) {
    throw new Error(`Checkpoint '${checkpointId}' snapshot files not found on Sprite disk.`);
  }

  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const currentDb = getDb();
  const preservedCheckpoints = currentDb.prepare('SELECT * FROM checkpoints').all();
  const preservedUsers = currentDb.prepare('SELECT * FROM users').all();
  const preservedSessions = currentDb.prepare('SELECT * FROM sessions').all();

  // Stage workspace copy then swap cleanly
  const wsDir = getWorkspaceDir();
  const stageDir = `${wsDir}.restore_${Date.now()}`;
  const backupDir = `${wsDir}.prev_${Date.now()}`;
  copyDirRecursive(snapWsDir, stageDir);
  if (fs.existsSync(wsDir)) fs.renameSync(wsDir, backupDir);
  fs.renameSync(stageDir, wsDir);
  if (fs.existsSync(backupDir)) fs.rmSync(backupDir, { recursive: true, force: true });

  closeDb();
  const dbPath = getDbPath();
  for (const suffix of ['', '-wal', '-shm']) {
    const p = `${dbPath}${suffix}`;
    if (fs.existsSync(p)) fs.rmSync(p, { force: true });
  }
  fs.copyFileSync(snapDbPath, dbPath);

  const restoredDb = reloadDb();
  const integrityRow = restoredDb.prepare('PRAGMA integrity_check').get();
  const sqliteIntegrityOk = integrityRow && Object.values(integrityRow)[0] === 'ok';

  const insertChk = restoredDb.prepare(
    `INSERT OR IGNORE INTO checkpoints (id, label, trigger_source, merkle_sha256, file_count, total_bytes, sprite_checkpoint_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  );
  for (const row of preservedCheckpoints) {
    insertChk.run(
      row.id,
      row.label,
      row.trigger_source,
      row.merkle_sha256,
      row.file_count,
      row.total_bytes,
      row.sprite_checkpoint_id,
      row.created_at
    );
  }
  const insertUser = restoredDb.prepare(
    `INSERT OR IGNORE INTO users (id, handle, passphrase_salt, passphrase_hash, created_at) VALUES (?, ?, ?, ?, ?)`
  );
  for (const u of preservedUsers) {
    insertUser.run(u.id, u.handle, u.passphrase_salt, u.passphrase_hash, u.created_at);
  }
  const insertSess = restoredDb.prepare(
    `INSERT OR IGNORE INTO sessions (token, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)`
  );
  for (const s of preservedSessions) {
    insertSess.run(s.token, s.user_id, s.created_at, s.expires_at);
  }

  const afterDigest = computeWorkspaceDigest({ includeDbHash: true });
  const wsVerified = afterDigest.merkle_sha256 === manifest.merkle_sha256;
  const verified = wsVerified && sqliteIntegrityOk;
  const latency = Date.now() - started;

  restoredDb.prepare(
    `INSERT INTO audit_log (id, actor, action, provider, target_path, status_code, latency_ms, checkpoint_id, detail, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    crypto.randomUUID(),
    'user',
    'checkpoint_restore',
    'sprite_disk',
    `checkpoints/${checkpointId}`,
    200,
    latency,
    checkpointId,
    `ws_verified=${wsVerified} sqlite_ok=${sqliteIntegrityOk} sha256=${afterDigest.merkle_sha256.slice(0, 12)}`,
    new Date().toISOString()
  );

  return {
    restored_id: checkpointId,
    label: manifest.label,
    integrity_verified: verified,
    sqlite_integrity_ok: sqliteIntegrityOk,
    expected_sha256: manifest.merkle_sha256,
    actual_sha256: afterDigest.merkle_sha256,
    file_count: afterDigest.file_count,
    latency_ms: latency,
  };
}
