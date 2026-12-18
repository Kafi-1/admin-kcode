// Accounts view — Firebase user/tier management. Relies on the panel-wide auth
// gate in app.js: by the time this view is reachable, an admin is signed in.

import { watchAuth, loadAccounts, setTier, setAccess, loadSubcollection, firestoreError } from "./store.js";

const TIERS = ["GUEST", "PENDING", "APPROVED", "SUSPENDED"];
const $ = (id) => document.getElementById(id);

let allAccounts = [];
let loaded = false;

watchAuth((user, isAdmin) => {
  if (user && isAdmin) {
    if (!loaded) { loaded = true; loadAccountsData(); }
  } else {
    loaded = false;
    allAccounts = [];
  }
});

async function loadAccountsData() {
  $("accDashMsg").hidden = true;
  try {
    allAccounts = await loadAccounts();
  } catch (e) {
    dashMsg("error", firestoreError(e));
    allAccounts = [];
  }
  $("accountNavCount").textContent = allAccounts.length;
  renderKpis();
  renderTable();
}

function renderKpis() {
  const n = (t) => allAccounts.filter((a) => a.tier === t).length;
  $("accTotal").textContent = allAccounts.length;
  $("accApproved").textContent = n("APPROVED");
  $("accPending").textContent = n("PENDING");
  $("accSuspended").textContent = n("SUSPENDED");
}

function filtered() {
  const term = $("accSearch").value.trim().toLowerCase();
  const tier = $("accTierFilter").value;
  return allAccounts.filter((a) => {
    if (tier && a.tier !== tier) return false;
    if (!term) return true;
    return (a.email || "").toLowerCase().includes(term) || (a.uid || "").toLowerCase().includes(term);
  });
}

function renderTable() {
  const rows = filtered();
  $("accCount").textContent = rows.length;
  const body = $("accRows");
  body.innerHTML = "";
  $("accEmpty").hidden = rows.length > 0;
  for (const a of rows) {
    const tier = a.tier && TIERS.includes(a.tier) ? a.tier : "GUEST";
    const tr = document.createElement("tr");
    tr.innerHTML =
      `<td>${esc(a.email || "(no email)")}</td>` +
      `<td><span class="acc-tier ${tier}">${tier}</span></td>` +
      `<td>${fmtDate(a.createdAt)}</td>` +
      `<td class="acc-uid">${esc(shortUid(a.uid))}</td>` +
      `<td><div class="verify-actions"></div></td>` +
      `<td><div class="row-actions acc-row-actions"></div></td>`;

    const verify = tr.querySelector(".verify-actions");
    verify.appendChild(verifyButton(a, "testerAccess", "testerRequestedAt", "Tester"));
    verify.appendChild(verifyButton(a, "finderAccess", "finderRequestedAt", "Finder"));

    const actions = tr.querySelector(".acc-row-actions");

    const sel = document.createElement("select");
    sel.className = "acc-tier-select";
    sel.innerHTML = TIERS.map((t) => `<option value="${t}"${t === tier ? " selected" : ""}>${t}</option>`).join("");
    sel.addEventListener("change", () => applyTier(a.uid, sel.value, sel));
    actions.appendChild(sel);

    const details = document.createElement("button");
    details.textContent = "Details";
    details.addEventListener("click", () => openDrawer(a.uid));
    actions.appendChild(details);

    body.appendChild(tr);
  }
}

// Toggle for one verification grant. A trailing dot marks a pending request
// from the app that the admin has not answered yet.
function verifyButton(acct, field, requestField, label) {
  const granted = acct[field] === true;
  const requested = !granted && acct[requestField] != null;
  const btn = document.createElement("button");
  btn.className = "verify-btn" + (granted ? " on" : "") + (requested ? " req" : "");
  btn.textContent = label + (granted ? " ✓" : (requested ? " •" : ""));
  btn.title = granted
    ? `Remove ${label} access`
    : requested
      ? `Requested — click to grant ${label} access`
      : `Grant ${label} access`;
  btn.addEventListener("click", async () => {
    btn.disabled = true;
    try {
      await setAccess(acct.uid, { [field]: !granted });
      acct[field] = !granted;
      renderTable();
      dashMsg("info", `${label} access ${granted ? "removed from" : "granted to"} ${acct.email || acct.uid}.`);
    } catch (e) {
      dashMsg("error", firestoreError(e));
      btn.disabled = false;
    }
  });
  return btn;
}

async function applyTier(uid, tier, selectEl) {
  selectEl.disabled = true;
  try {
    await setTier(uid, tier);
    const row = allAccounts.find((a) => a.uid === uid);
    if (row) row.tier = tier;
    renderKpis();
    renderTable();
    dashMsg("info", `Tier updated to ${tier}.`);
  } catch (e) {
    dashMsg("error", firestoreError(e));
    selectEl.disabled = false;
  }
}

function dashMsg(kind, msg) {
  const el = $("accDashMsg");
  el.className = "acc-msg " + kind;
  el.textContent = msg;
  el.hidden = false;
}

$("accSearch").addEventListener("input", renderTable);
$("accTierFilter").addEventListener("change", renderTable);
$("accRefresh").addEventListener("click", loadAccountsData);

// ---------------------------------------------------------------------------
// Details drawer
// ---------------------------------------------------------------------------
async function openDrawer(uid) {
  const acct = allAccounts.find((a) => a.uid === uid) || { uid };
  $("accDrawerTitle").textContent = acct.email || uid;
  $("accDrawerSub").textContent = "UID: " + uid;
  $("accDrawerBody").textContent = "Loading…";
  $("accDrawer").hidden = false;
  $("accDrawerBackdrop").hidden = false;

  const [playlists, tests] = await Promise.all([
    loadSubcollection(uid, "playlists").catch(() => []),
    loadSubcollection(uid, "tests").catch(() => []),
  ]);
  $("accDrawerBody").innerHTML =
    section("Verification", [
      { label: "Testing Center", granted: acct.testerAccess === true, requestedAt: acct.testerRequestedAt },
      { label: "Stream Finder", granted: acct.finderAccess === true, requestedAt: acct.finderRequestedAt },
    ], (v) => ({
      title: `${v.label}: ${v.granted ? "granted" : "locked"}`,
      sub: "Request: " + (v.requestedAt ? fmtDate(v.requestedAt) : "none"),
    })) +
    section(`Playlists (${playlists.length})`, playlists, (p) => ({
      title: p.name || "(untitled playlist)",
      sub: [
        p.type,
        p.source ? "URL: " + p.source : null,
        p.username ? "User: " + p.username : null,
        p.password ? "Pass: " + p.password : null,
        p.mac ? "MAC: " + p.mac : null,
        p.channelCount != null ? p.channelCount + " channels" : null,
      ].filter(Boolean),
    })) +
    section(`Test history (${tests.length})`, tests, (t) => ({
      title: t.title || t.kind || t.type || "test",
      sub: [
        t.success === true ? "success" : (t.success === false ? "failed" : t.status),
        fmtDate(t.timestamp || t.createdAt),
      ].filter(Boolean),
    }));
}

function section(title, items, map) {
  if (!items.length) {
    return `<div class="acc-section"><h3>${esc(title)}</h3><p class="acc-list-item" style="border-style:dashed;color:#89958d;text-align:center">None.</p></div>`;
  }
  const inner = items.map((it) => {
    const m = map(it);
    const lines = Array.isArray(m.sub) ? m.sub : [m.sub];
    const sub = lines.filter(Boolean).map((s) => `<div class="sub">${esc(s)}</div>`).join("");
    return `<div class="acc-list-item"><b>${esc(m.title)}</b>${sub}</div>`;
  }).join("");
  return `<div class="acc-section"><h3>${esc(title)}</h3>${inner}</div>`;
}

function closeDrawer() {
  $("accDrawer").hidden = true;
  $("accDrawerBackdrop").hidden = true;
}
$("accDrawerClose").addEventListener("click", closeDrawer);
$("accDrawerBackdrop").addEventListener("click", closeDrawer);
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeDrawer(); });

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function esc(s) {
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

function shortUid(uid) {
  if (!uid) return "";
  return uid.length > 14 ? uid.slice(0, 8) + "…" + uid.slice(-4) : uid;
}

function fmtDate(v) {
  if (!v) return "—";
  let d;
  if (typeof v.toDate === "function") d = v.toDate();
  else if (typeof v === "number") d = new Date(v);
  else if (typeof v === "string") d = new Date(v);
  else return "—";
  if (isNaN(d.getTime())) return "—";
  return d.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}
