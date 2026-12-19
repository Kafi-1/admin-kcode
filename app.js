// Kode admin panel — shell: login gate, navigation, dashboard and the read-only
// Cloud library (channels users synced from the app). The admin does not author
// channels here; users manage their own channels in the KCode Android app.

import {
  watchAuth, login, logout, authError, loadCloudLibrary, firestoreError,
  updateUserPlaylist, deleteUserPlaylist, loadAppConfig, saveAppConfig
} from "./store.js";

const $ = (id) => document.getElementById(id);

let cloudUsers = [];     // [{ uid, email, tier, playlists:[{name, channels:[]}], channelCount }]
let toastTimer;
let loading = false;

function esc(v) { return String(v == null ? "" : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function toast(m) { const t = $('toast'); t.textContent = m; t.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 2400); }

// Mobile drawer: the sidebar slides in over the page, with a backdrop that
// captures taps so the menu can always be closed by tapping outside it.
function setMenu(open) {
  $('sidebar').classList.toggle('open', open);
  $('sidebarBackdrop').hidden = !open;
}

function setView(name) {
  document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
  $(name + 'View').classList.add('active');
  document.querySelectorAll('.nav-link[data-view]').forEach(b => b.classList.toggle('active', b.dataset.view === name));
  $('pageTitle').textContent = {
    overview: 'Dashboard', accounts: 'User accounts', requests: 'Verification requests',
    cloud: 'Cloud library', appcontrol: 'App control'
  }[name] || 'Dashboard';
  setMenu(false);
  if (name === 'appcontrol') loadAppControl();
  window.dispatchEvent(new CustomEvent('viewchange', { detail: name }));
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

// ---------------------------------------------------------------------------
// Cloud library + dashboard
// ---------------------------------------------------------------------------
async function loadCloud() {
  $('cloudMsg').hidden = true;
  try {
    const { users, totalPlaylists } = await loadCloudLibrary();
    cloudUsers = users;
    renderDash(totalPlaylists);
    buildUserFilter();
    renderCloud();
  } catch (e) {
    cloudUsers = [];
    $('cloudMsg').className = 'acc-msg error';
    $('cloudMsg').textContent = firestoreError(e);
    $('cloudMsg').hidden = false;
    renderDash(0);
    renderCloud();
  }
}

function renderDash(totalPlaylists) {
  const n = (t) => cloudUsers.filter(u => u.tier === t).length;
  $('kpiUsers').textContent = cloudUsers.length;
  $('kpiApproved').textContent = n('APPROVED');
  $('kpiPending').textContent = n('PENDING');
  $('kpiChannels').textContent = totalPlaylists;
  $('cloudNavCount').textContent = totalPlaylists;
}

function buildUserFilter() {
  const sel = $('cloudUserFilter');
  const prev = sel.value;
  sel.innerHTML = '<option value="">All users</option>' +
    cloudUsers.map(u => `<option value="${esc(u.uid)}">${esc(u.email || u.name || u.uid)}</option>`).join('');
  sel.value = cloudUsers.some(u => u.uid === prev) ? prev : '';
}

function cloudRows() {
  const term = $('cloudSearch').value.trim().toLowerCase();
  const uid = $('cloudUserFilter').value;
  const rows = [];
  for (const u of cloudUsers) {
    if (uid && u.uid !== uid) continue;
    for (const p of (u.playlists || [])) {
      const hay = [p.name, p.type, p.source, p.username, p.mac, u.email, u.name].join(' ').toLowerCase();
      if (term && !hay.includes(term)) continue;
      rows.push({
        uid: u.uid,
        id: p.id,
        email: u.email || u.name || u.uid,
        name: p.name || '(untitled playlist)',
        type: p.type || '',
        source: p.source || '',
        username: p.username || '',
        password: p.password || '',
        mac: p.mac || ''
      });
    }
  }
  return rows;
}

let cloudRowsCache = [];

function dash(v) { return v ? esc(v) : '<span class="muted">—</span>'; }

function renderCloud() {
  const rows = cloudRows();
  cloudRowsCache = rows;
  $('cloudCount').textContent = rows.length;
  $('cloudSub').textContent = `${cloudUsers.length} user${cloudUsers.length === 1 ? '' : 's'} · ${rows.length} playlist${rows.length === 1 ? '' : 's'} shown`;
  $('cloudEmpty').hidden = rows.length > 0;
  $('cloudRows').innerHTML = rows.map((r, i) =>
    `<tr><td>${esc(r.email)}</td><td><b>${esc(r.name)}</b></td><td>${esc(r.type)}</td>` +
    `<td class="url-cell" title="${esc(r.source)}">${dash(r.source)}</td>` +
    `<td>${dash(r.username)}</td><td class="url-cell">${dash(r.password)}</td><td>${dash(r.mac)}</td>` +
    `<td class="cell-actions">` +
      `<button class="mini-btn" data-act="copy" data-row="${i}">Copy</button>` +
      `<button class="mini-btn" data-act="edit" data-row="${i}">Edit</button>` +
      `<button class="mini-btn danger" data-act="del" data-row="${i}">Delete</button>` +
    `</td></tr>`
  ).join('');
}

// ---- Row actions: copy / edit / delete -----------------------------------
function credsText(r) {
  return [
    "Playlist: " + r.name,
    "Type: " + (r.type || "—"),
    r.source ? "Server URL: " + r.source : null,
    r.username ? "Username: " + r.username : null,
    r.password ? "Password: " + r.password : null,
    r.mac ? "MAC: " + r.mac : null,
    "User: " + r.email,
  ].filter(Boolean).join("\n");
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    toast('Copied to clipboard');
  } catch (e) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); toast('Copied to clipboard'); }
    catch (err) { toast('Copy failed'); }
    ta.remove();
  }
}

$('cloudRows').addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-act]');
  if (!btn) return;
  const row = cloudRowsCache[Number(btn.dataset.row)];
  if (!row) return;
  if (btn.dataset.act === 'copy') copyText(credsText(row));
  else if (btn.dataset.act === 'edit') openEditPlaylist(row);
  else if (btn.dataset.act === 'del') deletePlaylist(row);
});

// ---- Edit modal ----------------------------------------------------------
let editTarget = null;

function openEditPlaylist(r) {
  editTarget = r;
  $('editSub').textContent = r.email + ' · ' + (r.type || 'playlist');
  $('editName').value = r.name;
  $('editSource').value = r.source;
  $('editUsername').value = r.username;
  $('editPassword').value = '';
  $('editMac').value = '';
  $('editBackdrop').hidden = false;
  $('editCard').hidden = false;
}

function closeEditPlaylist() {
  editTarget = null;
  $('editBackdrop').hidden = true;
  $('editCard').hidden = true;
}

async function saveEditPlaylist() {
  if (!editTarget) return;
  const patch = {};
  const name = $('editName').value.trim();
  const source = $('editSource').value.trim();
  const username = $('editUsername').value.trim();
  const password = $('editPassword').value;
  const mac = $('editMac').value.trim();
  if (name) patch.name = name;
  if (source !== (editTarget.source || '')) patch.source = source;
  if (username !== (editTarget.username || '')) patch.username = username;
  if (password) patch.password = password;
  if (mac) patch.mac = mac;
  if (Object.keys(patch).length === 0) { closeEditPlaylist(); return; }
  $('editSave').disabled = true;
  try {
    await updateUserPlaylist(editTarget.uid, editTarget.id, patch);
    toast('Playlist updated');
    closeEditPlaylist();
    await loadCloud();
  } catch (err) {
    toast(firestoreError(err));
  } finally {
    $('editSave').disabled = false;
  }
}

async function deletePlaylist(r) {
  if (!window.confirm(`Delete playlist "${r.name}" for ${r.email}?\nThis removes the cloud backup entry only.`)) return;
  try {
    await deleteUserPlaylist(r.uid, r.id);
    toast('Playlist deleted');
    await loadCloud();
  } catch (err) {
    toast(firestoreError(err));
  }
}

$('editCancel').addEventListener('click', closeEditPlaylist);
$('editClose').addEventListener('click', closeEditPlaylist);
$('editBackdrop').addEventListener('click', (e) => { if (e.target === e.currentTarget) closeEditPlaylist(); });
$('editSave').addEventListener('click', saveEditPlaylist);
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  closeEditPlaylist();
  setMenu(false);
});

$('cloudSearch').addEventListener('input', renderCloud);
$('cloudUserFilter').addEventListener('change', renderCloud);
$('cloudRefresh').addEventListener('click', loadCloud);
$('refreshTop').addEventListener('click', () => { loadCloud(); });

// ---------------------------------------------------------------------------
// App control — remote force update / freeze
// ---------------------------------------------------------------------------
function appConfigStatus(cfg) {
  const min = Number(cfg.minVersionCode || 0);
  if (cfg.forceUpdate === true && min > 0) {
    return `Active — app versions below versionCode ${min} are frozen until updated.`;
  }
  return 'Inactive — no app version is blocked right now.';
}

async function loadAppControl() {
  $('appcfgStatus').textContent = 'Loading…';
  try {
    const cfg = await loadAppConfig();
    $('appcfgUrl').value = cfg.updateUrl || '';
    $('appcfgLatestName').value = cfg.latestVersionName || '';
    $('appcfgLatestCode').value = cfg.latestVersionCode || '';
    $('appcfgMinCode').value = cfg.minVersionCode || '';
    $('appcfgForce').checked = cfg.forceUpdate === true;
    $('appcfgMessage').value = cfg.message || '';
    $('appcfgStatus').textContent = appConfigStatus(cfg);
  } catch (e) {
    $('appcfgStatus').textContent = firestoreError(e);
  }
}

async function saveAppControl() {
  const num = (id) => {
    const v = $(id).value.trim();
    return v === '' ? 0 : Number(v);
  };
  const latestCode = num('appcfgLatestCode');
  const minCode = num('appcfgMinCode');
  if (!Number.isInteger(latestCode) || latestCode < 0 || !Number.isInteger(minCode) || minCode < 0) {
    toast('Version codes must be whole numbers');
    return;
  }
  const cfg = {
    updateUrl: $('appcfgUrl').value.trim(),
    latestVersionName: $('appcfgLatestName').value.trim(),
    latestVersionCode: latestCode,
    minVersionCode: minCode,
    forceUpdate: $('appcfgForce').checked,
    message: $('appcfgMessage').value.trim()
  };
  $('appcfgSave').disabled = true;
  try {
    await saveAppConfig(cfg);
    toast('App control saved');
    await loadAppControl();
  } catch (e) {
    toast(firestoreError(e));
  } finally {
    $('appcfgSave').disabled = false;
  }
}

$('appcfgSave').addEventListener('click', saveAppControl);

// ---------------------------------------------------------------------------
// Navigation
// ---------------------------------------------------------------------------
document.querySelectorAll('.nav-link[data-view]').forEach(b => b.addEventListener('click', () => setView(b.dataset.view)));
$('menuBtn').addEventListener('click', () => setMenu(!$('sidebar').classList.contains('open')));
$('sidebarBackdrop').addEventListener('click', () => setMenu(false));
$('todayLabel').textContent = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric' }).format(new Date()).toUpperCase();

// ---------------------------------------------------------------------------
// Auth gate
// ---------------------------------------------------------------------------
function showGate() { $('gateView').hidden = false; $('appShell').hidden = true; }
function showApp() { $('gateView').hidden = true; $('appShell').hidden = false; }
function gateMsg(kind, msg) { const el = $('gateMsg'); el.className = 'acc-msg ' + kind; el.textContent = msg; el.hidden = false; }

$('gateForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('gateMsg').hidden = true;
  const btn = $('gateBtn');
  btn.disabled = true; btn.textContent = 'Signing in…';
  try {
    await login($('gateEmail').value.trim(), $('gatePassword').value);
  } catch (err) {
    gateMsg('error', authError(err));
  } finally {
    btn.disabled = false; btn.innerHTML = 'Sign in <span>→</span>';
  }
});
$('shellSignOut').addEventListener('click', () => logout());

watchAuth(async (user, isAdmin) => {
  if (user && isAdmin) {
    $('gateMsg').hidden = true;
    showApp();
    if (loading) return;
    loading = true;
    try { await loadCloud(); } finally { loading = false; }
  } else {
    // Non-admin sign-ins are immediately signed out and never see the shell.
    if (user && !isAdmin) {
      await logout();
      gateMsg('error', 'This account is not an admin. Ask an admin to add your email to the allowlist.');
    }
    showGate();
  }
});
