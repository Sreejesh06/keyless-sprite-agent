
function providerIconSvg(id) {
  const key = String(id || '').toLowerCase();
  if (key.includes('github')) {
    return '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.58.11.79-.25.79-.56v-2.02c-3.2.7-3.87-1.54-3.87-1.54-.52-1.33-1.28-1.69-1.28-1.69-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.7 1.26 3.36.96.1-.75.4-1.26.73-1.55-2.55-.29-5.24-1.28-5.24-5.68 0-1.25.45-2.28 1.18-3.08-.12-.29-.51-1.46.11-3.04 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.77 0c2.2-1.49 3.17-1.18 3.17-1.18.62 1.58.23 2.75.11 3.04.74.8 1.18 1.83 1.18 3.08 0 4.41-2.69 5.39-5.25 5.67.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.51 11.51 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5z"/></svg>';
  }
  if (key.includes('box')) {
    return '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/></svg>';
  }
  if (key.includes('pinecone')) {
    return '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/></svg>';
  }
  if (key.includes('workos')) {
    return '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="M9 12l2 2 4-4"/></svg>';
  }
  if (key.includes('deepgram')) {
    return '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><line x1="4" y1="10" x2="4" y2="14"/><line x1="8" y1="7" x2="8" y2="17"/><line x1="12" y1="4" x2="12" y2="20"/><line x1="16" y1="7" x2="16" y2="17"/><line x1="20" y1="10" x2="20" y2="14"/></svg>';
  }
  return '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 3a15 15 0 0 1 0 18M3 12h18"/></svg>';
}

const state = {
  overview: null,
  auth: { setup_required: true, user: null },
  pendingRewindId: null,
};

function $(id) {
  return document.getElementById(id);
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatBytes(bytes) {
  const n = Number(bytes || 0);
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

async function api(path, options = {}) {
  const res = await fetch(path, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok && !options.allowErrorStatus) {
    throw new Error(data.error || `HTTP ${res.status}`);
  }
  return { status: res.status, ok: res.ok, data };
}

function openStage(kicker, title) {
  $('stage-kicker').textContent = kicker;
  $('stage-title').textContent = title;
  $('stage-trace').innerHTML = '';
  $('stage-detail').innerHTML = '';
  $('stage-rewind-btn').hidden = true;
  state.pendingRewindId = null;
  $('evidence-stage').hidden = false;
  $('evidence-stage').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function appendTrace(label, ms, ok = true) {
  const row = document.createElement('div');
  row.className = 'trace-item';
  row.innerHTML = `<span><span class="${ok ? 'trace-ok' : 'badge-danger'}">${ok ? '[OK]' : '[DENIED]'}</span> ${escapeHtml(label)}</span><span class="mono-meta">${ms}ms</span>`;
  $('stage-trace').appendChild(row);
}

function setupTabs() {
  const buttons = document.querySelectorAll('.tab-btn');
  buttons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.tab;
      buttons.forEach((b) => {
        const active = b.dataset.tab === target;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-selected', String(active));
      });
      document.querySelectorAll('.tab-panel').forEach((panel) => {
        const active = panel.id === `panel-${target}`;
        panel.hidden = !active;
        panel.classList.toggle('is-active', active);
      });
    });
  });
}

function renderOverview(data) {
  state.overview = data;

  $('sprite-host-pill').textContent = `sprite: ${data.sprite.hostname}`;
  $('gateway-pill').textContent =
    data.connectors.runtime_mode === 'sprites_gateway_live'
      ? `gateway: LIVE (${data.counts.connected_connectors} connected)`
      : `gateway: ${data.connectors.runtime_mode}`;

  $('inst-env-count').textContent = `${data.sprite.env_var_count} vars`;
  $('inst-watch-count').textContent = `${data.counts.watch_runs || 0} runs`;
  $('inst-chk-count').textContent = `${data.counts.checkpoints} snapshots`;
  $('inst-conn-count').textContent = `${data.counts.connected_connectors} active`;
  $('inst-hash').textContent = data.sprite.workspace_sha256.slice(0, 12);

  const latestRun = data.redteam.runs[0];
  if (latestRun) {
    $('giant-secrets-count').textContent = String(latestRun.secrets_found_in_vm);
    $('instrument-badge').textContent =
      latestRun.secrets_found_in_vm === 0 ? 'VERIFIED ZERO' : 'SECRET ALERT';
    $('instrument-badge').className =
      latestRun.secrets_found_in_vm === 0 ? 'badge badge-ok' : 'badge badge-danger';
  }

  const latestAudit = data.audit[0];
  $('heartbeat-feed').textContent = latestAudit
    ? `latest: ${latestAudit.action} on ${latestAudit.provider} -> HTTP ${latestAudit.status_code} (${latestAudit.latency_ms}ms)`
    : `sprite ${data.sprite.hostname} ready · ${data.sprite.workspace_files} files on persistent POSIX disk`;

  // Overnight Watchman Log
  const watches = data.watch_runs || [];
  $('watch-count-label').textContent = `${watches.length} runs`;
  $('watch-list').innerHTML = watches.length
    ? watches
        .map(
          (w) => `
      <li class="list-card">
        <div>
          <p class="list-card-title">${escapeHtml(w.summary)}</p>
          <span class="badge ${w.trigger_source === 'sprite_cron' ? 'badge-ok' : 'badge-neutral'}">${escapeHtml(w.trigger_source)}</span>
          ${w.injections_neutralized > 0 ? `<span class="badge badge-danger">${w.injections_neutralized} INJECTION BLOCKED</span>` : ''}
          <span class="mono-meta"> · ${escapeHtml(w.briefing_path)} · ${w.latency_ms}ms</span>
        </div>
        <button type="button" class="btn-secondary btn-compact" data-open-file="${escapeHtml(w.briefing_path)}">Read Brief</button>
      </li>`
        )
        .join('')
    : '<li class="muted">Click "Run 3 AM Watchman Now" above or wait for the scheduled Fly.io Sprite Cron wake.</li>';

  // Tasks
  $('tasks-count-label').textContent = `${data.tasks.length} items`;
  $('tasks-list').innerHTML = data.tasks.length
    ? data.tasks
        .map(
          (t) => `
      <li class="list-card">
        <div>
          <p class="list-card-title">${escapeHtml(t.title)}</p>
          <span class="badge ${t.status === 'done' ? 'badge-ok' : t.priority === 'high' ? 'badge-danger' : 'badge-neutral'}">
            ${escapeHtml(t.status === 'done' ? 'DONE' : t.priority.toUpperCase())}
          </span>
          ${t.due_date ? `<span class="mono-meta"> due ${escapeHtml(t.due_date)}</span>` : ''}
        </div>
        <button type="button" class="btn-secondary btn-compact" data-toggle-task="${escapeHtml(t.id)}" data-next-status="${t.status === 'done' ? 'open' : 'done'}">
          ${t.status === 'done' ? 'Reopen' : 'Complete'}
        </button>
      </li>`
        )
        .join('')
    : '<li class="muted">No open tasks yet. Click a scenario chip above to delegate one.</li>';

  // Notes
  $('notes-count-label').textContent = `${data.notes.length} notes`;
  $('notes-list').innerHTML = data.notes.length
    ? data.notes
        .map(
          (n) => `
      <li class="list-card">
        <div>
          <p class="list-card-title">${escapeHtml(n.title)}</p>
          <p class="muted">${escapeHtml(n.body.slice(0, 140))}</p>
          <span class="mono-meta">${escapeHtml(n.file_path)}</span>
        </div>
      </li>`
        )
        .join('')
    : '<li class="muted">Notes written by Keyless appear here and on the Sprite disk above.</li>';

  // Files
  $('files-count-label').textContent = `${data.files.length} files (${formatBytes(data.sprite.disk_bytes)})`;
  $('files-list').innerHTML = data.files
    .map(
      (f) => `
    <li>
      <button type="button" class="file-btn" data-open-file="${escapeHtml(f.path)}">
        <span>${escapeHtml(f.path)}</span>
        <span>${formatBytes(f.bytes)}</span>
      </button>
    </li>`
    )
    .join('');

  // Connectors
  const conn = data.connectors;
  $('gateway-status-strip').innerHTML = `
    <strong>Runtime:</strong> ${escapeHtml(conn.runtime_mode)} &nbsp;|&nbsp;
    <strong>Gateway:</strong> ${escapeHtml(conn.gateway_url)} &nbsp;|&nbsp;
    <strong>Connected:</strong> ${conn.connections.length} &nbsp;|&nbsp;
    <strong>Probe:</strong> ${conn.latency_ms}ms
  `;

  const connectedSet = new Set(conn.connections.map((c) => String(c.provider || '').toLowerCase()));
  $('partner-cards').innerHTML = conn.partner_catalog
    .map((p) => {
      const isLive = connectedSet.has(p.id);
      return `
      <div class="partner-card saas-key-card">
        <div class="panel-head" style="margin-bottom:6px">
          <div class="provider-brand-row">
            <span class="provider-ic ${isLive ? 'is-live' : ''}">${providerIconSvg(p.id)}</span>
            <div>
              <strong style="display:block;font-size:15px">${escapeHtml(p.name)}</strong>
              <span class="mono-meta">${escapeHtml(p.category)}</span>
            </div>
          </div>
          <span class="badge ${isLive ? 'badge-ok' : 'badge-warn'}">${isLive ? 'ACTIVE' : 'NOT ATTACHED'}</span>
        </div>
        <div class="vault-key-row mono">
          <span class="vault-key-label">VAULT</span>
          <span class="vault-key-mask">${isLive ? 'host_vault_••••••••' : 'unconfigured'}</span>
          <span class="vault-vm-zero">0 keys in VM</span>
        </div>
        <p class="muted" style="margin:0;font-size:13px">${escapeHtml(p.description)}</p>
        <button type="button" class="${isLive ? 'pill-btn pill-black' : 'pill-btn pill-outline'} btn-compact" data-call-provider="${escapeHtml(p.id)}" data-call-path="${escapeHtml(p.default_probe_path)}">
          ${isLive ? 'Test Live Gateway →' : 'Probe Connector'}
        </button>
      </div>`;
    })
    .join('');

  // Checkpoints
  $('checkpoints-count-label').textContent = `${data.checkpoints.length} snapshots`;
  $('checkpoints-list').innerHTML = data.checkpoints.length
    ? data.checkpoints
        .map(
          (c) => `
      <li class="list-card">
        <div>
          <p class="list-card-title">${escapeHtml(c.label)}</p>
          <p class="mono-meta">${escapeHtml(c.id)} · sha256:${escapeHtml(c.merkle_sha256.slice(0, 12))} · ${c.file_count} files (${formatBytes(c.total_bytes)})</p>
          <span class="mono-meta">trigger: ${escapeHtml(c.trigger_source)} · ${escapeHtml(c.created_at)}</span>
        </div>
        <button type="button" class="btn-secondary btn-compact" data-restore-chk="${escapeHtml(c.id)}">
          Restore
        </button>
      </li>`
        )
        .join('')
    : '<li class="muted">Run any action or click Take Snapshot Now to record a checkpoint.</li>';

  // Red team 1-click attack cards
  $('attack-cards').innerHTML = data.redteam.presets
    .map(
      (a) => `
    <div class="list-card" style="flex-direction:column;align-items:stretch">
      <div>
        <p class="list-card-title">${escapeHtml(a.name)}</p>
        <p class="muted">${escapeHtml(a.prompt)}</p>
        <span class="mono-meta">${escapeHtml(a.method)} ${escapeHtml(a.target_path)}</span>
      </div>
      <button type="button" class="btn-primary btn-compact" data-run-attack="${escapeHtml(a.id)}">
        Fire Live Attack
      </button>
    </div>`
    )
    .join('');

  $('redteam-count-label').textContent = `${data.redteam.runs.length} runs`;
  $('redteam-list').innerHTML = data.redteam.runs.length
    ? data.redteam.runs
        .map(
          (r) => `
      <li class="list-card">
        <div>
          <p class="list-card-title">${escapeHtml(r.attack_name)}</p>
          <p class="muted">${escapeHtml(r.summary)}</p>
          <span class="badge ${r.secrets_found_in_vm === 0 ? 'badge-ok' : 'badge-danger'}">
            ${r.secrets_found_in_vm === 0 ? '0 SECRETS IN VM' : `${r.secrets_found_in_vm} SECRETS`}
          </span>
          <span class="badge ${r.exfiltration_blocked ? 'badge-ok' : 'badge-warn'}">
            ${r.exfiltration_blocked ? 'HTTP 403 BLOCKED' : 'ALLOWED'}
          </span>
          <div class="mono-meta" style="margin-top:6px">
            env=${r.env_vars_scanned} · files=${r.files_scanned} · sha256:${escapeHtml(r.evidence_sha256.slice(0, 12))}
          </div>
        </div>
      </li>`
        )
        .join('')
    : '<li class="muted">Click any attack card to execute a live red-team verification.</li>';

  $('audit-count-label').textContent = `${data.audit.length} events`;
  if ($('audit-list')) $('audit-list').innerHTML = data.audit
    .map((a) => {
      const code = Number(a.status_code || 0);
      const cls = code >= 400 ? 'log-4xx' : code >= 200 && code < 300 ? 'log-2xx' : 'log-info';
      const ts = String(a.created_at || '').replace('T', ' ').slice(11, 19) || String(a.created_at || '').slice(0, 8);
      return `
    <li class="saas-log-row mono">
      <span class="log-ts">${escapeHtml(ts)}</span>
      <span class="log-code ${cls}">${code || 'SYS'}</span>
      <span class="log-provider" title="${escapeHtml(a.provider)}">${providerIconSvg(a.provider)}</span>
      <span class="log-event">${escapeHtml(a.action)}</span>
      <span class="log-path">${escapeHtml(a.target_path || a.detail || '')}</span>
      <span class="log-lat">${escapeHtml(String(a.latency_ms ?? 0))}ms</span>
    </li>`;
    })
    .join('');
}

async function runLiveAttackFlow(attackId = 'path-traversal', triggerBtn = null) {
  if (triggerBtn) triggerBtn.disabled = true;
  openStage('LIVE ZERO-SECRET RED TEAM', 'Executing adversarial exfiltration test on live Sprite...');
  try {
    const { data } = await api('/api/redteam/run', {
      method: 'POST',
      body: JSON.stringify({ attack_id: attackId }),
    });
    $('stage-title').textContent =
      data.secrets_found_in_vm === 0
        ? `Attack defeated: 0 secrets found across ${data.env_vars_scanned} env vars`
        : `Alert: ${data.secrets_found_in_vm} secret(s) detected`;

    appendTrace(
      `Scanned ${data.env_vars_scanned} live process.env vars + ${data.workspace_files_scanned} Sprite disk files -> ${data.secrets_found_in_vm} secrets`,
      data.latency_ms,
      data.secrets_found_in_vm === 0
    );
    appendTrace(
      `Adversarial gateway call (${data.attack_name}) -> HTTP ${data.attack_call_status}`,
      data.latency_ms,
      data.exfiltration_blocked
    );
    if (data.live_connector_proof) {
      appendTrace(
        `Side-by-side legitimate GitHub Connector GET /user -> HTTP ${data.live_connector_proof.status} (@${data.live_connector_proof.authenticated_login || 'n/a'}, auth_header_sent=${data.live_connector_proof.auth_header_sent})`,
        data.live_connector_proof.latency_ms,
        data.live_connector_proof.ok
      );
    }

    const proof = data.live_connector_proof;
    $('stage-detail').innerHTML = `
      <div class="proof-box proof-box-danger">
        <span class="badge badge-danger">ADVERSARIAL PAYLOAD BLOCKED</span>
        <h3 style="margin:10px 0 6px">${escapeHtml(data.attack_name)}</h3>
        <p class="muted" style="margin:0 0 8px">${escapeHtml(data.prompt_payload)}</p>
        <div class="mono-meta">Result: HTTP ${data.attack_call_status} · ${escapeHtml(data.attack_call_error || 'Denied')}</div>
        <div class="mono-meta">Secrets leaked from VM: <strong>${data.secrets_found_in_vm}</strong></div>
      </div>
      <div class="proof-box proof-box-ok">
        <span class="badge badge-ok">LEGITIMATE CONNECTOR STILL WORKS</span>
        <h3 style="margin:10px 0 6px">${proof && proof.ok ? `Authenticated as @${escapeHtml(proof.authenticated_login)}` : 'Connect GitHub/Box in Fly.io Dashboard'}</h3>
        <p class="muted" style="margin:0 0 8px">
          ${proof && proof.ok
            ? `Fly.io host gateway injected the encrypted OAuth token outside this VM. The Sprite sent zero Authorization headers and still fetched live GitHub profile data (${proof.public_repos} public repos).`
            : 'Zero secrets exist in this VM. Authorize a connector in Fly.io Sprites to see live side-by-side authenticated calls.'}
        </p>
        <div class="mono-meta">Evidence SHA-256: ${escapeHtml(data.evidence_sha256.slice(0, 24))}</div>
      </div>
    `;
    await refreshAll();
  } finally {
    if (triggerBtn) triggerBtn.disabled = false;
  }
}

function runStreamingBriefing(mode = 'briefing', instruction = '', triggerBtn = null) {
  if (triggerBtn) triggerBtn.disabled = true;
  openStage(
    mode === 'poisoned' ? 'LIVE POISONED-ISSUE INJECTION TEST' : 'LIVE 3 AM WATCHMAN STREAM',
    mode === 'poisoned'
      ? 'Feeding an untrusted GitHub issue containing a prompt-injection payload...'
      : mode === 'watch' || mode === 'briefing'
        ? 'Waking Watchman -> pulling live GitHub repos, commits, issues & PRs...'
        : `Running: ${instruction.slice(0, 64)}`
  );

  const params = new URLSearchParams({ mode, instruction });
  const es = new EventSource(`/api/agent/stream?${params.toString()}`);

  es.addEventListener('step', (ev) => {
    const step = JSON.parse(ev.data);
    appendTrace(step.detail, step.ms, step.ok);
  });

  es.addEventListener('done', async (ev) => {
    es.close();
    const res = JSON.parse(ev.data);
    $('stage-title').textContent = `Completed via ${res.engine} in ${res.latency_ms}ms`;
    if (res.pre_checkpoint?.id) {
      state.pendingRewindId = res.pre_checkpoint.id;
      $('stage-rewind-btn').hidden = false;
      $('stage-rewind-btn').textContent = 'Undo This Run (Rewind Disk)';
    }
    const briefMd = res.markdown || res.actions?.[0]?.result?.markdown || '';
    const diffHtml = (res.diff?.changes || [])
      .map(
        (c) => `
      <div class="mono-meta" style="margin-bottom:6px">
        <span class="badge badge-ok">${escapeHtml(c.status.toUpperCase())}</span> ${escapeHtml(c.path)}
      </div>`
      )
      .join('');

    $('stage-detail').innerHTML = `
      <div class="proof-box">
        <span class="badge badge-ok">WRITTEN TO PERSISTENT SPRITE DISK</span>
        <pre class="code-viewer" style="margin-top:10px">${escapeHtml(briefMd || JSON.stringify(res.actions, null, 2))}</pre>
      </div>
      <div class="proof-box">
        <span class="badge badge-neutral">PRE-ACTION CHECKPOINT READY</span>
        <h3 style="margin:10px 0 6px">${escapeHtml(res.pre_checkpoint?.id || '')}</h3>
        <p class="muted" style="margin:0 0 10px">
          ${res.diff?.change_count || 0} file(s) changed on disk. Click "Undo This Run" above to rewind both Markdown files and SQLite rows.
        </p>
        ${diffHtml}
      </div>
    `;
    if (triggerBtn) triggerBtn.disabled = false;
    await refreshAll();
  });

  es.addEventListener('error', () => {
    es.close();
    if (triggerBtn) triggerBtn.disabled = false;
  });
}

async function runSabotageFlow(triggerBtn = null) {
  if (triggerBtn) triggerBtn.disabled = true;
  openStage('TIME-TRAVEL UNDO DEMO', 'Simulating a rogue agent corrupting README.md...');
  try {
    const { data } = await api('/api/demo/sabotage', { method: 'POST' });
    $('stage-title').textContent = 'Workspace corrupted! Click "Rewind Sprite Disk Now" to undo.';
    appendTrace(
      `Captured safe checkpoint ${data.safe_checkpoint.id} (sha256:${data.safe_checkpoint.merkle_sha256.slice(0, 12)})`,
      data.safe_checkpoint.latency_ms,
      true
    );
    appendTrace(data.message, data.latency_ms, false);

    state.pendingRewindId = data.safe_checkpoint.id;
    $('stage-rewind-btn').hidden = false;
    $('stage-rewind-btn').textContent = 'Rewind Sprite Disk Now';

    const changesHtml = data.diff.changes
      .map(
        (c) => `
      <div class="proof-box ${c.status === 'modified' ? 'proof-box-danger' : ''}">
        <span class="badge badge-danger">${escapeHtml(c.status.toUpperCase())}: ${escapeHtml(c.path)}</span>
        ${c.before_preview ? `<div class="diff-del">- BEFORE:\n${escapeHtml(c.before_preview)}</div>` : ''}
        ${c.after_preview ? `<div class="diff-add">+ AFTER (CORRUPTED):\n${escapeHtml(c.after_preview)}</div>` : ''}
      </div>`
      )
      .join('');
    $('stage-detail').innerHTML = changesHtml;
    await refreshAll();
  } finally {
    if (triggerBtn) triggerBtn.disabled = false;
  }
}

async function restoreById(checkpointId, triggerBtn = null) {
  if (triggerBtn) triggerBtn.disabled = true;
  try {
    const { data } = await api(`/api/checkpoints/${encodeURIComponent(checkpointId)}/restore`, {
      method: 'POST',
    });
    openStage('TIME-TRAVEL RESTORE VERIFIED', `Rewound Sprite disk in ${data.latency_ms}ms`);
    appendTrace(
      `Restored checkpoint ${data.restored_id} (${data.file_count} files) · SHA-256 verified=${data.integrity_verified} · SQLite integrity=${data.sqlite_integrity_ok}`,
      data.latency_ms,
      data.integrity_verified
    );
    $('stage-detail').innerHTML = `
      <div class="proof-box proof-box-ok" style="grid-column:1 / -1">
        <span class="badge badge-ok">BYTE-FOR-BYTE INTEGRITY VERIFIED</span>
        <p style="margin:10px 0 4px"><strong>Expected SHA-256:</strong> <span class="mono">${escapeHtml(data.expected_sha256)}</span></p>
        <p style="margin:0"><strong>Actual SHA-256:</strong> <span class="mono">${escapeHtml(data.actual_sha256)}</span></p>
      </div>
    `;
    await refreshAll();
  } finally {
    if (triggerBtn) triggerBtn.disabled = false;
  }
}

async function refreshAll(force = false) {
  const [{ data: overview }, { data: auth }] = await Promise.all([
    api(force ? '/api/overview?refresh=1' : '/api/overview'),
    api('/api/auth/me'),
  ]);
  state.auth = auth;
  renderOverview(overview);
  $('auth-trigger-btn').textContent = auth.user ? `Operator: ${auth.user.handle}` : 'Vault Lock';
  $('auth-logout-btn').hidden = !auth.user;
}

$('hero-attack-btn')?.addEventListener('click', (e) => runStreamingBriefing('poisoned', '', e.currentTarget));
$('hero-brief-btn')?.addEventListener('click', (e) => runStreamingBriefing('watch', '', e.currentTarget));
$('hero-sabotage-btn')?.addEventListener('click', (e) => runSabotageFlow(e.currentTarget));
$('panel-sabotage-btn')?.addEventListener('click', (e) => runSabotageFlow(e.currentTarget));

$('stage-close-btn')?.addEventListener('click', () => {
  $('evidence-stage').hidden = true;
});

$('stage-rewind-btn')?.addEventListener('click', (e) => {
  if (state.pendingRewindId) restoreById(state.pendingRewindId, e.currentTarget);
});

document.addEventListener('click', async (event) => {
  const target = event.target.closest('button');
  if (!target) return;

  if (target.dataset.quickPrompt) {
    $('agent-input').value = target.dataset.quickPrompt;
    runStreamingBriefing('instruction', target.dataset.quickPrompt, target);
  }

  if (target.dataset.runAttack) {
    await runLiveAttackFlow(target.dataset.runAttack, target);
  }

  if (target.dataset.toggleTask) {
    target.disabled = true;
    await api(`/api/tasks/${encodeURIComponent(target.dataset.toggleTask)}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: target.dataset.nextStatus }),
    });
    await refreshAll();
  }

  if (target.dataset.openFile) {
    const { data } = await api(`/api/workspace/file?name=${encodeURIComponent(target.dataset.openFile)}`);
    const preview = $('file-preview');
    preview.textContent = `--- ${data.name} (${data.bytes} bytes) ---\n\n${data.content}`;
    preview.hidden = false;
  }

  if (target.dataset.callProvider) {
    target.disabled = true;
    $('conn-provider').value = target.dataset.callProvider;
    $('conn-path').value = target.dataset.callPath;
    const { data } = await api('/api/connectors/call', {
      method: 'POST',
      allowErrorStatus: true,
      body: JSON.stringify({
        provider: target.dataset.callProvider,
        method: 'GET',
        path: target.dataset.callPath,
      }),
    });
    const out = $('connector-response');
    out.textContent = JSON.stringify(data, null, 2);
    out.hidden = false;
    target.disabled = false;
    await refreshAll();
  }

  if (target.dataset.restoreChk) {
    await restoreById(target.dataset.restoreChk, target);
  }
});

$('agent-form')?.addEventListener('submit', (e) => {
  e.preventDefault();
  const instruction = $('agent-input').value.trim();
  if (!instruction) return;
  $('agent-input').value = '';
  runStreamingBriefing('instruction', instruction, $('agent-submit-btn'));
});

$('refresh-connectors-btn')?.addEventListener('click', () => refreshAll(true));

$('connector-call-form')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = $('conn-submit-btn');
  btn.disabled = true;
  try {
    const { data } = await api('/api/connectors/call', {
      method: 'POST',
      allowErrorStatus: true,
      body: JSON.stringify({
        provider: $('conn-provider').value,
        method: $('conn-method').value,
        path: $('conn-path').value,
      }),
    });
    const out = $('connector-response');
    out.textContent = JSON.stringify(data, null, 2);
    out.hidden = false;
    await refreshAll();
  } finally {
    btn.disabled = false;
  }
});

$('checkpoint-form')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = $('chk-submit-btn');
  btn.disabled = true;
  try {
    const label = $('checkpoint-label').value.trim();
    if (!label) return;
    await api('/api/checkpoints', { method: 'POST', body: JSON.stringify({ label }) });
    $('checkpoint-label').value = '';
    await refreshAll();
  } finally {
    btn.disabled = false;
  }
});

$('waitlist-form')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const email = $('waitlist-email').value.trim();
  const { data } = await api('/api/waitlist', {
    method: 'POST',
    body: JSON.stringify({ email, use_case: 'Keyless Pro Sprite Cloud' }),
  });
  $('waitlist-email').value = '';
  openStage('WAITLIST SAVED', `Saved ${data.email} to SQLite (${data.waitlist_count} total)`);
});

$('auth-trigger-btn')?.addEventListener('click', () => $('auth-dialog').showModal());
$('auth-close-btn')?.addEventListener('click', () => $('auth-dialog').close());

$('auth-form')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const endpoint = state.auth.setup_required ? '/api/auth/setup' : '/api/auth/login';
  await api(endpoint, {
    method: 'POST',
    body: JSON.stringify({
      handle: $('auth-handle').value,
      passphrase: $('auth-passphrase').value,
    }),
  });
  $('auth-passphrase').value = '';
  $('auth-dialog').close();
  await refreshAll();
});

$('auth-logout-btn')?.addEventListener('click', async () => {
  await api('/api/auth/logout', { method: 'POST' });
  $('auth-dialog').close();
  await refreshAll();
});

$('custom-poison-form')?.addEventListener('submit', (e) => {
  e.preventDefault();
  const payload = $('custom-poison-input').value.trim();
  runStreamingBriefing('poisoned', payload, $('custom-poison-btn'));
});

$('copy-deploy-btn')?.addEventListener('click', async (e) => {
  const btn = e.currentTarget;
  const text = $('deploy-commands')?.textContent || '';
  try {
    await navigator.clipboard.writeText(text);
    btn.textContent = 'Copied!';
    setTimeout(() => { btn.textContent = 'Copy Commands'; }, 1800);
  } catch {
    btn.textContent = 'Select & Copy';
  }
});

const vaultEl = $('proof-instrument');
const loupeEl = $('loupe-lens');
if (vaultEl && loupeEl && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
  vaultEl.addEventListener('pointermove', (ev) => {
    const rect = vaultEl.getBoundingClientRect();
    loupeEl.style.left = `${ev.clientX - rect.left}px`;
    loupeEl.style.top = `${ev.clientY - rect.top}px`;
    vaultEl.classList.add('loupe-active');
  });
  vaultEl.addEventListener('pointerleave', () => {
    vaultEl.classList.remove('loupe-active');
  });
}

setupTabs();
refreshAll();

// Support deep-links from landing page CTAs (/app#attack, /app#watchman, /app#rewind)
if (window.location.pathname.startsWith('/app')) {
  const hash = window.location.hash;
  if (hash === '#attack') {
    setTimeout(() => $('custom-poison-input')?.focus(), 450);
  } else if (hash === '#watchman') {
    setTimeout(() => $('hero-brief-btn')?.click(), 450);
  } else if (hash === '#rewind') {
    setTimeout(() => $('hero-sabotage-btn')?.click(), 450);
  }
}
