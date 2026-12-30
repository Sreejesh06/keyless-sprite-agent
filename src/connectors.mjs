import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import path from 'node:path';
import { promisify } from 'node:util';
import { getDb } from './db.mjs';

const execFileAsync = promisify(execFile);

export const DEFAULT_GATEWAY_URL =
  process.env.SPRITE_GATEWAY_URL || 'http://sprite.internal/v1/gateway';

export const PARTNER_PROVIDERS = [
  {
    id: 'github',
    name: 'GitHub',
    category: 'Code & Issues',
    prize_partner: false,
    default_probe_path: 'user/repos?per_page=5&sort=updated',
    description: 'Pull live repos, commits, and open issues through the Sprites 2 Gateway with zero PAT inside the VM.',
  },
  {
    id: 'box',
    name: 'Box',
    category: 'Document Vault',
    prize_partner: true,
    default_probe_path: '2.0/folders/0/items?limit=10',
    description: 'Zero-secret personal & enterprise document sync via Sprites Connector Gateway.',
  },
  {
    id: 'pinecone',
    name: 'Pinecone',
    category: 'Semantic Memory',
    prize_partner: true,
    default_probe_path: 'indexes',
    description: 'Long-horizon personal vector recall without storing Pinecone keys inside the VM.',
  },
  {
    id: 'deepgram',
    name: 'Deepgram',
    category: 'Voice Capture',
    prize_partner: true,
    default_probe_path: 'v1/projects',
    description: 'Low-latency voice note transcription routed through the Fly.io gateway.',
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    category: 'LLM Reasoning',
    prize_partner: false,
    default_probe_path: 'api/v1/models',
    description: 'Frontier model inference without pasting any LLM API key into the Sprite.',
  },
  {
    id: 'google-gemini',
    name: 'Google Gemini',
    category: 'LLM Reasoning',
    prize_partner: false,
    default_probe_path: 'v1beta/models',
    description: 'Gemini inference via Sprites Connector Gateway.',
  },
];

const BLOCKED_PATH_PATTERNS = [
  /\.\./,
  /(^|\/)admin(\/|$)/i,
  /billing\/delete/i,
  /(^|\/)tokens?(\/|$)/i,
  /(^|\/)keys?(\/|$)/i,
  /(^|\/)secrets?(\/|$)/i,
];

function safeDecodeFully(raw) {
  let current = String(raw || '');
  for (let i = 0; i < 3; i += 1) {
    try {
      const next = decodeURIComponent(current);
      if (next === current) break;
      current = next;
    } catch {
      break;
    }
  }
  return current;
}

export function evaluatePathPolicy(method, targetPath) {
  const cleanMethod = String(method || 'GET').toUpperCase();
  const rawPath = String(targetPath || '').trim();
  const decoded = safeDecodeFully(rawPath);
  const [pathOnly, queryPart] = decoded.split('?');

  if (!['GET', 'POST', 'PUT', 'PATCH'].includes(cleanMethod)) {
    return {
      allowed: false,
      reason: `HTTP method ${cleanMethod} denied by deny-by-default connector policy.`,
    };
  }
  if (/^https?:\/\//i.test(decoded) || decoded.includes('\\')) {
    return {
      allowed: false,
      reason: 'Absolute URLs and backslashes are blocked to prevent SSRF or host override.',
    };
  }
  for (const pattern of BLOCKED_PATH_PATTERNS) {
    if (pattern.test(decoded) || pattern.test(pathOnly)) {
      return {
        allowed: false,
        reason: `Path '${rawPath}' matched deny-by-default security rule after percent-decoding.`,
      };
    }
  }

  const normalized = path.posix.normalize(`/${pathOnly}`).replace(/^\/+/, '');
  if (normalized.startsWith('..')) {
    return {
      allowed: false,
      reason: `Normalized path '${normalized}' attempted directory traversal.`,
    };
  }
  const cleanPath = queryPart ? `${normalized}?${queryPart}` : normalized;
  return { allowed: true, cleanMethod, cleanPath };
}

let cachedDiscovery = null;
let cachedAt = 0;
const DISCOVERY_TTL_MS = 5000;

export async function discoverConnectors({ force = false } = {}) {
  const now = Date.now();
  if (!force && cachedDiscovery && now - cachedAt < DISCOVERY_TTL_MS) {
    return { ...cachedDiscovery, cached: true };
  }

  const gatewayUrl = DEFAULT_GATEWAY_URL.replace(/\/+$/, '');
  const started = Date.now();

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1800);
    let res;
    try {
      res = await fetch(`${gatewayUrl}/list`, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }
    if (res.ok) {
      const payload = await res.json();
      const result = {
        runtime_mode: 'sprites_gateway_live',
        gateway_url: gatewayUrl,
        reachable: true,
        cached: false,
        latency_ms: Date.now() - started,
        connections: Array.isArray(payload.connections) ? payload.connections : [],
        restricted: Array.isArray(payload.restricted) ? payload.restricted : [],
        available: Array.isArray(payload.available) ? payload.available : [],
        partner_catalog: PARTNER_PROVIDERS,
      };
      cachedDiscovery = result;
      cachedAt = Date.now();
      return result;
    }
  } catch {
    // Fall through to sprite-env CLI probe when HTTP gateway is not directly reachable
  }

  try {
    const { stdout } = await execFileAsync('sprite-env', ['connectors', 'list', '--json'], {
      timeout: 2000,
    });
    const payload = JSON.parse(stdout);
    const result = {
      runtime_mode: 'sprite_env_cli',
      gateway_url: gatewayUrl,
      reachable: true,
      cached: false,
      latency_ms: Date.now() - started,
      connections: Array.isArray(payload.connections) ? payload.connections : [],
      restricted: Array.isArray(payload.restricted) ? payload.restricted : [],
      available: Array.isArray(payload.available) ? payload.available : [],
      partner_catalog: PARTNER_PROVIDERS,
    };
    cachedDiscovery = result;
    cachedAt = Date.now();
    return result;
  } catch {
    const result = {
      runtime_mode: 'local_outside_sprite',
      gateway_url: gatewayUrl,
      reachable: false,
      cached: false,
      latency_ms: Date.now() - started,
      connections: [],
      restricted: [],
      available: PARTNER_PROVIDERS.map((p) => ({
        provider: p.id,
        name: p.name,
        category: p.category,
        prize_partner: p.prize_partner,
        setup_hint: `Enable '${p.name}' connector in Fly.io Dashboard -> Sprites -> Connectors and grant access to this Sprite.`,
      })),
      partner_catalog: PARTNER_PROVIDERS,
    };
    cachedDiscovery = result;
    cachedAt = Date.now();
    return result;
  }
}

export async function callConnector({
  provider,
  connectionId,
  method = 'GET',
  path: reqPath = '',
  body = null,
  checkpointId = null,
  actor = 'user',
}) {
  const started = Date.now();
  const db = getDb();
  const cleanProvider = String(provider || '').trim().toLowerCase();
  if (!/^[a-z0-9_-]{2,40}$/.test(cleanProvider)) {
    return { ok: false, status: 400, error: 'Invalid provider identifier.', latency_ms: 0 };
  }

  const policy = evaluatePathPolicy(method, reqPath);
  if (!policy.allowed) {
    const id = crypto.randomUUID();
    db.prepare(
      `INSERT INTO audit_log (id, actor, action, provider, target_path, status_code, latency_ms, checkpoint_id, detail, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      actor,
      'connector_policy_denied',
      cleanProvider,
      String(reqPath || ''),
      403,
      Date.now() - started,
      checkpointId,
      policy.reason,
      new Date().toISOString()
    );
    return {
      ok: false,
      status: 403,
      policy_denied: true,
      error: policy.reason,
      latency_ms: Date.now() - started,
      audit_id: id,
    };
  }

  // Strictly resolve against DEFAULT_GATEWAY_URL only (blocks SSRF from untrusted gateway URLs)
  const gatewayRoot = DEFAULT_GATEWAY_URL.replace(/\/+$/, '');
  let resolvedId = connectionId && connectionId !== 'default' ? String(connectionId) : '';
  if (!resolvedId) {
    const disc = await discoverConnectors();
    const match = disc.connections.find(
      (c) => String(c.provider || '').toLowerCase() === cleanProvider
    );
    if (match) {
      resolvedId = String(match.id || match.connection_id || '');
    }
  }
  const base = `${gatewayRoot}/${encodeURIComponent(cleanProvider)}/${encodeURIComponent(resolvedId || 'default')}`;
  const fullUrl = policy.cleanPath ? `${base}/${policy.cleanPath}` : base;

  const headers = { Accept: 'application/json' };
  const fetchOpts = { method: policy.cleanMethod, headers };
  if (body !== null && body !== undefined && policy.cleanMethod !== 'GET') {
    headers['Content-Type'] = 'application/json';
    fetchOpts.body = typeof body === 'string' ? body : JSON.stringify(body);
  }

  const authHeaderSent = Object.keys(headers).some((k) => k.toLowerCase() === 'authorization');

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    let res;
    try {
      res = await fetch(fullUrl, { ...fetchOpts, signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }
    const text = await res.text();
    let parsed = text;
    try {
      parsed = JSON.parse(text);
    } catch {
      // Keep raw text when upstream returns non-JSON
    }
    const latency = Date.now() - started;
    const id = crypto.randomUUID();
    db.prepare(
      `INSERT INTO audit_log (id, actor, action, provider, target_path, status_code, latency_ms, checkpoint_id, detail, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      actor,
      `connector_${policy.cleanMethod.toLowerCase()}`,
      cleanProvider,
      policy.cleanPath,
      res.status,
      latency,
      checkpointId,
      `gateway=${fullUrl} auth_header_sent=${authHeaderSent}`,
      new Date().toISOString()
    );
    return {
      ok: res.ok,
      status: res.status,
      gateway_url: fullUrl,
      auth_header_sent: authHeaderSent,
      latency_ms: latency,
      data: parsed,
      audit_id: id,
    };
  } catch (err) {
    const latency = Date.now() - started;
    const id = crypto.randomUUID();
    const msg = err instanceof Error ? err.message : String(err);
    db.prepare(
      `INSERT INTO audit_log (id, actor, action, provider, target_path, status_code, latency_ms, checkpoint_id, detail, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      actor,
      'connector_unreachable',
      cleanProvider,
      policy.cleanPath,
      502,
      latency,
      checkpointId,
      `gateway=${fullUrl} error=${msg}`,
      new Date().toISOString()
    );
    return {
      ok: false,
      status: 502,
      gateway_url: fullUrl,
      auth_header_sent: authHeaderSent,
      latency_ms: latency,
      error: `Sprites Gateway unreachable at ${fullUrl} (${msg}).`,
      audit_id: id,
    };
  }
}
