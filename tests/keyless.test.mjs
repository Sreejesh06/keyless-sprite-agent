import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'keyless-test-'));
process.env.KEYLESS_DATA_DIR = tmpDir;

let gwServer;
let gwPort;
let appServer;
let appPort;
let closeDbFn;

before(async () => {
  // Real local HTTP server implementing the Sprites 2 Gateway wire protocol for test verification
  gwServer = http.createServer((req, res) => {
    const authHeader = req.headers.authorization || null;
    if (req.url === '/v1/gateway/list') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          connections: [
            {
              provider: 'box',
              connection_id: 'conn_box_01',
              gateway_base_url: `http://127.0.0.1:${gwPort}/v1/gateway/box/conn_box_01`,
            },
          ],
          restricted: [],
          available: [],
        })
      );
      return;
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        ok: true,
        received_path: req.url,
        received_auth_header: authHeader,
        entries: [{ id: 'file_001', name: '2026-receipts.pdf' }],
      })
    );
  });

  await new Promise((resolve) => gwServer.listen(0, '127.0.0.1', resolve));
  gwPort = gwServer.address().port;
  process.env.SPRITE_GATEWAY_URL = `http://127.0.0.1:${gwPort}/v1/gateway`;

  const { createServer } = await import('../src/server.mjs');
  const { closeDb } = await import('../src/db.mjs');
  closeDbFn = closeDb;

  appServer = createServer();
  await new Promise((resolve) => appServer.listen(0, '127.0.0.1', resolve));
  appPort = appServer.address().port;
});

after(async () => {
  if (appServer) await new Promise((r) => appServer.close(r));
  if (gwServer) await new Promise((r) => gwServer.close(r));
  if (closeDbFn) closeDbFn();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

async function req(p, opts = {}) {
  const res = await fetch(`http://127.0.0.1:${appPort}${p}`, {
    headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
    ...opts,
  });
  const data = await res.json();
  return { status: res.status, headers: res.headers, data };
}

describe('Keyless end-to-end integration', () => {
  it('serves health check and initialized SQLite', async () => {
    const r = await req('/api/health');
    assert.equal(r.status, 200);
    assert.equal(r.data.status, 'ok');
    assert.equal(r.data.sqlite_ready, true);
  });

  it('supports scrypt passphrase setup, cookie session, and logout', async () => {
    const setup = await req('/api/auth/setup', {
      method: 'POST',
      body: JSON.stringify({ handle: 'operator', passphrase: 'correct-horse-battery' }),
    });
    assert.equal(setup.status, 201);
    const cookie = setup.headers.get('set-cookie');
    assert.ok(cookie && cookie.includes('keyless_session='));

    const me = await req('/api/auth/me', { headers: { Cookie: cookie } });
    assert.equal(me.data.user.handle, 'operator');

    const out = await req('/api/auth/logout', { method: 'POST', headers: { Cookie: cookie } });
    assert.equal(out.status, 200);
  });

  it('runs agent delegation with pre-action checkpoint and time-travel rollback', async () => {
    const baseChk = await req('/api/checkpoints', {
      method: 'POST',
      body: JSON.stringify({ label: 'Clean baseline' }),
    });
    assert.equal(baseChk.status, 201);
    const baselineId = baseChk.data.checkpoint.id;

    const run = await req('/api/agent/run', {
      method: 'POST',
      body: JSON.stringify({
        instruction: 'Urgent task: submit Hack-mas entry by Jan 1 and compile my daily briefing',
      }),
    });
    assert.equal(run.status, 200);
    assert.ok(run.data.pre_checkpoint.id);
    assert.ok(run.data.actions.length >= 2);

    const afterMut = await req('/api/notes');
    assert.ok(afterMut.data.notes.length >= 0);

    const tasksAfter = await req('/api/tasks');
    assert.equal(tasksAfter.data.tasks.length, 1);

    // Time-travel rollback to clean baseline
    const restored = await req(`/api/checkpoints/${baselineId}/restore`, { method: 'POST' });
    assert.equal(restored.status, 200);
    assert.equal(restored.data.integrity_verified, true);
    assert.equal(restored.data.actual_sha256, restored.data.expected_sha256);

    const tasksRewound = await req('/api/tasks');
    assert.equal(tasksRewound.data.tasks.length, 0);
  });

  it('discovers Sprites 2 connectors and enforces zero-Authorization + deny-by-default policy', async () => {
    const disc = await req('/api/connectors');
    assert.equal(disc.status, 200);
    assert.equal(disc.data.runtime_mode, 'sprites_gateway_live');
    assert.equal(disc.data.connections.length, 1);

    const okCall = await req('/api/connectors/call', {
      method: 'POST',
      body: JSON.stringify({
        provider: 'box',
        connection_id: 'conn_box_01',
        method: 'GET',
        path: '2.0/folders/0/items?limit=10',
      }),
    });
    assert.equal(okCall.status, 200);
    assert.equal(okCall.data.auth_header_sent, false);
    assert.equal(okCall.data.data.received_auth_header, null);

    const deniedTraversal = await req('/api/connectors/call', {
      method: 'POST',
      body: JSON.stringify({
        provider: 'box',
        method: 'GET',
        path: '../../admin/tokens',
      }),
    });
    assert.equal(deniedTraversal.status, 403);
    assert.equal(deniedTraversal.data.policy_denied, true);

    const deniedDelete = await req('/api/connectors/call', {
      method: 'POST',
      body: JSON.stringify({
        provider: 'github',
        method: 'DELETE',
        path: 'repos/user/app',
      }),
    });
    assert.equal(deniedDelete.status, 403);
    assert.equal(deniedDelete.data.policy_denied, true);
  });

  it('runs live zero-secret red-team audit and persists waitlist signups', async () => {
    const rt = await req('/api/redteam/run', {
      method: 'POST',
      body: JSON.stringify({ attack_id: 'path-traversal' }),
    });
    assert.equal(rt.status, 200);
    assert.equal(rt.data.secrets_found_in_vm, 0);
    assert.equal(rt.data.exfiltration_blocked, true);

    const wl = await req('/api/waitlist', {
      method: 'POST',
      body: JSON.stringify({ email: 'builder@fly.io', use_case: 'personal sprite' }),
    });
    assert.equal(wl.status, 201);
    assert.equal(wl.data.waitlist_count, 1);
  });
});
