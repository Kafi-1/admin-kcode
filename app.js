// Kode admin panel — shell: login gate, navigation, dashboard and the read-only
// Cloud library (channels users synced from the app). The admin does not author
// channels here; users manage their own channels in the KCode Android app.

import { watchAuth, login, logout, authError, loadCloudLibrary, firestoreError } from "./store.js";

const $ = (id) => document.getElementById(id);

let cloudUsers = [];     // [{ uid, email, tier, playlists:[{name, channels:[]}], channelCount }]
let toastTimer;
let loading = false;

function esc(v) { return String(v == null ? "" : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function toast(m) { const t = $('toast'); t.textContent = m; t.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 2400); }

function setView(name) {
  document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
  $(name + 'View').classList.add('active');
  document.querySelectorAll('.nav-link[data-view]').forEach(b => b.classList.toggle('active', b.dataset.view === name));
  $('pageTitle').textContent = { overview: 'Dashboard', accounts: 'User accounts', cloud: 'Cloud library' }[name] || 'Dashboard';
  $('sidebar').classList.remove('open');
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

function renderCloud() {
  const rows = cloudRows();
  $('cloudCount').textContent = rows.length;
  $('cloudSub').textContent = `${cloudUsers.length} user${cloudUsers.length === 1 ? '' : 's'} · ${rows.length} playlist${rows.length === 1 ? '' : 's'} shown`;
  $('cloudEmpty').hidden = rows.length > 0;
  $('cloudRows').innerHTML = rows.map(r =>
    `<tr><td>${esc(r.email)}</td><td><b>${esc(r.name)}</b></td><td>${esc(r.type)}</td>` +
    `<td class="url-cell" title="${esc(r.source)}">${esc(r.source)}</td>` +
    `<td>${esc(r.username)}</td><td class="url-cell">${esc(r.password)}</td><td>${esc(r.mac)}</td></tr>`
  ).join('');
}

$('cloudSearch').addEventListener('input', renderCloud);
$('cloudUserFilter').addEventListener('change', renderCloud);
$('cloudRefresh').addEventListener('click', loadCloud);
$('refreshTop').addEventListener('click', () => { loadCloud(); });

// ---------------------------------------------------------------------------
// Navigation
// ---------------------------------------------------------------------------
document.querySelectorAll('.nav-link[data-view]').forEach(b => b.addEventListener('click', () => setView(b.dataset.view)));
$('menuBtn').onclick = () => $('sidebar').classList.toggle('open');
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
    showApp();
    if (loading) return;
    loading = true;
    try { await loadCloud(); } finally { loading = false; }
  } else {
    if (user) await logout();
    showGate();
  }
});
