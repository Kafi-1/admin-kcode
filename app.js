// Kode admin panel — playlist workspace UI.
//
// The whole panel is gated by admin sign-in (store.js). Channels and categories
// are stored in Firestore (store.saveLibrary / loadLibrary), not localStorage.

import { watchAuth, login, logout, loadLibrary, saveLibrary, authError } from "./store.js";

const $ = (id) => document.getElementById(id);
let channels = [];
let categories = [];
let exportCount = 0;
let toastTimer;

function uid() { return 'kc_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8); }
function esc(value = '') { return String(value).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch])); }
function toast(message) { $('toast').textContent = message; $('toast').classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').classList.remove('show'), 2300); }

function persist() {
  saveLibrary(channels, categories).catch(e => toast('Save failed: ' + (e && e.message ? e.message : e)));
}

function allCategories() { return [...new Set([...categories, ...channels.map(c => (c.category || 'General').trim()).filter(Boolean)])].sort((a, b) => a.localeCompare(b)); }
function normalizeChannel(c) { return { id: c.id || uid(), name: String(c.name || 'Untitled channel'), url: String(c.url || ''), category: String(c.category || 'General'), logo: String(c.logo || ''), visible: c.visible !== false }; }
function logoMarkup(c) { const initial = esc((c.name || '?').trim().slice(0, 1).toUpperCase()); return c.logo ? '<img src="' + esc(c.logo) + '" alt="" loading="lazy" onerror="this.remove();this.parentElement.textContent=\'' + initial + '\'">' : initial; }

function setView(name) {
  document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
  $(name + 'View').classList.add('active');
  document.querySelectorAll('.nav-link[data-view]').forEach(b => b.classList.toggle('active', b.dataset.view === name));
  $('pageTitle').textContent = { overview: 'Dashboard', channels: 'Channel library', categories: 'Categories', accounts: 'User accounts' }[name] || 'Dashboard';
  $('sidebar').classList.remove('open');
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function render() {
  const cats = allCategories();
  $('statChannels').textContent = channels.length;
  $('statCategories').textContent = cats.length;
  $('statActive').textContent = channels.filter(c => c.visible !== false).length;
  $('statExports').textContent = exportCount;
  $('navCount').textContent = channels.length;
  const previous = $('categoryFilter').value;
  $('categoryFilter').innerHTML = '<option value="">All categories</option>' + cats.map(c => '<option value="' + esc(c) + '">' + esc(c) + '</option>').join('');
  $('categoryFilter').value = cats.includes(previous) ? previous : '';
  $('categoryOptions').innerHTML = cats.map(c => '<option value="' + esc(c) + '">').join('');
  $('recentList').innerHTML = channels.slice().reverse().slice(0, 4).map(c => '<div class="recent-item"><div class="channel-logo">' + logoMarkup(c) + '</div><div class="recent-meta"><b>' + esc(c.name) + '</b><small>' + esc(c.category || 'General') + '</small></div><span class="tag">' + (c.visible === false ? 'Hidden' : 'Visible') + '</span></div>').join('') || '<div class="empty-state"><p>No channels yet. Add a channel or import a playlist to get started.</p></div>';
  const q = $('searchInput').value.trim().toLowerCase(), cat = $('categoryFilter').value, status = $('statusFilter').value;
  const filtered = channels.filter(c => (!q || [c.name, c.url, c.category].join(' ').toLowerCase().includes(q)) && (!cat || c.category === cat) && (status === 'all' || (status === 'active' ? c.visible !== false : c.visible === false)));
  $('channelCount').textContent = filtered.length;
  $('channelSub').textContent = 'Showing ' + filtered.length + ' of ' + channels.length + ' saved channels';
  $('channelRows').innerHTML = filtered.map(c => '<tr><td><div class="channel-cell"><div class="channel-logo">' + logoMarkup(c) + '</div>' + esc(c.name) + '</div></td><td>' + esc(c.category || 'General') + '</td><td class="url-cell" title="' + esc(c.url) + '">' + esc(c.url) + '</td><td><span class="status ' + (c.visible === false ? 'hidden' : '') + '">' + (c.visible === false ? 'Hidden' : 'Visible') + '</span></td><td><div class="row-actions"><button data-edit="' + esc(c.id) + '">Edit</button><button data-toggle="' + esc(c.id) + '">' + (c.visible === false ? 'Show' : 'Hide') + '</button><button data-delete="' + esc(c.id) + '">Delete</button></div></td></tr>').join('');
  $('emptyChannels').hidden = filtered.length > 0;
  $('categorySummary').textContent = cats.length + ' categories · ' + channels.length + ' channels organized';
  $('categoryGrid').innerHTML = cats.map(cat => { const count = channels.filter(c => (c.category || 'General') === cat).length; return '<article class="category-card"><div class="category-card-head"><span class="cat-icon">▦</span><span class="tag">' + count + ' CHANNEL' + (count === 1 ? '' : 'S') + '</span></div><h3>' + esc(cat) + '</h3><p>Channel group</p><div class="category-card-foot"><span>' + count + ' channel' + (count === 1 ? '' : 's') + '</span><button data-cat-delete="' + esc(cat) + '">Remove category</button></div></article>'; }).join('') || '<div class="category-empty">No categories yet. Create one to organize your channels.</div>';
}

function openModal(channel) { $('channelForm').reset(); $('editId').value = channel?.id || ''; $('modalTitle').textContent = channel ? 'Edit channel' : 'Add channel'; $('channelName').value = channel?.name || ''; $('channelUrl').value = channel?.url || ''; $('channelCategory').value = channel?.category || 'General'; $('channelLogo').value = channel?.logo || ''; $('channelVisible').checked = channel?.visible !== false; $('modal').hidden = false; $('channelName').focus(); }
function closeModal() { $('modal').hidden = true; }
function download(name, content, type) { const blob = new Blob([content], { type }), url = URL.createObjectURL(blob), a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000); }
function exportM3U() { const visible = channels.filter(c => c.visible !== false); if (!visible.length) { toast('No visible channels to export'); return; } const lines = ['#EXTM3U']; visible.forEach(c => { const attrs = []; if (c.logo) attrs.push('tvg-logo="' + c.logo.replace(/"/g, '&quot;') + '"'); attrs.push('group-title="' + (c.category || 'General').replace(/"/g, '&quot;') + '"'); lines.push('#EXTINF:-1 ' + attrs.join(' ') + ',' + c.name.replace(/[\r\n]/g, ' '), c.url); }); download('kcode-playlist.m3u', lines.join('\n'), 'audio/x-mpegurl'); exportCount++; render(); toast('M3U playlist exported'); }
function exportJSON() { download('kcode-playlist.json', JSON.stringify({ format: 'kcode-playlist-v2', categories: allCategories(), channels }, null, 2), 'application/json'); exportCount++; render(); toast('JSON backup exported'); }
function parseM3U(text) { const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/); let pending = null; const result = []; for (const raw of lines) { const line = raw.trim(); if (!line) continue; if (line.startsWith('#EXTINF')) { const comma = line.indexOf(','), meta = comma >= 0 ? line.slice(0, comma) : line, name = comma >= 0 ? line.slice(comma + 1).trim() : 'Untitled channel'; const attr = key => { const match = meta.match(new RegExp('(?:^|\\s)' + key + '="([^"]*)"', 'i')); return match ? match[1] : ''; }; pending = { id: uid(), name: name || 'Untitled channel', url: '', category: attr('group-title') || 'General', logo: attr('tvg-logo'), visible: true }; } else if (!line.startsWith('#') && pending) { pending.url = line; if (/^https?:\/\//i.test(line)) result.push(pending); pending = null; } } return result; }
function importFile(file) { const reader = new FileReader(); reader.onload = () => { try { let incoming; const raw = String(reader.result); if (file.name.toLowerCase().endsWith('.json') || raw.trim().startsWith('{') || raw.trim().startsWith('[')) { const data = JSON.parse(raw); incoming = Array.isArray(data) ? data : (data.channels || data.items || []); if (data.categories) categories = [...new Set([...categories, ...data.categories.map(String)])]; incoming = incoming.map(normalizeChannel).filter(c => /^https?:\/\//i.test(c.url)); } else incoming = parseM3U(raw); if (!incoming.length) { toast('No valid HTTP/HTTPS streams found'); return; } const replace = confirm('Found ' + incoming.length + ' channels.\nOK: replace current library\nCancel: merge into current library'); channels = replace ? incoming : channels.concat(incoming); persist(); setView('channels'); toast(incoming.length + ' channels imported'); } catch (error) { toast('Import failed: invalid playlist or JSON'); } }; reader.readAsText(file); }

document.querySelectorAll('.nav-link[data-view]').forEach(b => b.addEventListener('click', () => setView(b.dataset.view)));
document.querySelectorAll('[data-goto]').forEach(b => b.addEventListener('click', () => setView(b.dataset.goto)));
['addTop', 'addChannel', 'heroAdd', 'quickAdd', 'emptyAdd'].forEach(id => $(id).addEventListener('click', () => openModal()));
['importNav', 'quickImport', 'tableImport'].forEach(id => $(id).addEventListener('click', () => $('fileInput').click()));
['exportNav', 'quickExport', 'exportChannels'].forEach(id => $(id).addEventListener('click', exportM3U));
$('closeModal').onclick = closeModal; $('cancelModal').onclick = closeModal; $('modal').addEventListener('click', e => { if (e.target === $('modal')) closeModal(); }); document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('appShell').hidden) closeModal(); if (e.key === '/' && !$('appShell').hidden && !['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) { e.preventDefault(); setView('channels'); $('searchInput').focus(); } });
$('channelForm').addEventListener('submit', e => { e.preventDefault(); const id = $('editId').value, entry = { id: id || uid(), name: $('channelName').value.trim(), url: $('channelUrl').value.trim(), category: $('channelCategory').value.trim() || 'General', logo: $('channelLogo').value.trim(), visible: $('channelVisible').checked }; if (!/^https?:\/\//i.test(entry.url)) { toast('Stream URL must begin with http:// or https://'); return; } if (id) channels = channels.map(c => c.id === id ? entry : c); else channels.push(entry); if (!categories.includes(entry.category)) categories.push(entry.category); persist(); closeModal(); setView('channels'); toast(id ? 'Channel updated' : 'Channel created'); });
$('channelRows').addEventListener('click', e => { const button = e.target.closest('button'); if (!button) return; const id = button.dataset.edit || button.dataset.toggle || button.dataset.delete, channel = channels.find(c => c.id === id); if (!channel) return; if (button.dataset.edit) openModal(channel); if (button.dataset.toggle) { channel.visible = channel.visible === false; persist(); toast('Visibility updated'); } if (button.dataset.delete && confirm('Delete "' + channel.name + '"?')) { channels = channels.filter(c => c.id !== id); persist(); toast('Channel deleted'); } });
$('addCategory').onclick = () => { const name = prompt('Enter a category name:'); if (!name || !name.trim()) return; const clean = name.trim(); if (allCategories().some(c => c.toLowerCase() === clean.toLowerCase())) { toast('That category already exists'); return; } categories.push(clean); persist(); toast('Category created'); };
$('categoryGrid').addEventListener('click', e => { const button = e.target.closest('[data-cat-delete]'); if (!button) return; const name = button.dataset.catDelete; if (!confirm('Remove category "' + name + '"? Channels in this group will move to General.')) return; categories = categories.filter(c => c !== name); channels = channels.map(c => c.category === name ? { ...c, category: 'General' } : c); persist(); toast('Category removed'); });
$('searchInput').addEventListener('input', render); $('categoryFilter').addEventListener('change', render); $('statusFilter').addEventListener('change', render);
$('fileInput').addEventListener('change', e => { const file = e.target.files[0]; if (file) importFile(file); e.target.value = ''; });
$('menuBtn').onclick = () => $('sidebar').classList.toggle('open');
$('todayLabel').textContent = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric' }).format(new Date()).toUpperCase();

// ---------------------------------------------------------------------------
// Auth gate — the whole panel is locked until an admin signs in.
// ---------------------------------------------------------------------------
function showGate() {
  $('gateView').hidden = false;
  $('appShell').hidden = true;
}
function showApp() {
  $('gateView').hidden = true;
  $('appShell').hidden = false;
}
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
$('gatePasswordReset')?.addEventListener('click', () => toast('Reset in Firebase Console → Authentication → Users'));
$('shellSignOut').addEventListener('click', () => logout());

let loading = false;
watchAuth(async (user, isAdmin) => {
  if (user && isAdmin) {
    showApp();
    if (loading) return;
    loading = true;
    try {
      const lib = await loadLibrary();
      channels = lib.channels.map(normalizeChannel);
      categories = lib.categories.slice();
      render();
    } catch (e) {
      toast('Could not load channels: ' + (e && e.message ? e.message : e));
      render();
    } finally {
      loading = false;
    }
  } else {
    if (user) await logout(); // signed in but not an admin
    showGate();
  }
});

render();
