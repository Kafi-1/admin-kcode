// Accounts view — Firebase user/tier management. Relies on the panel-wide auth
// gate in app.js: by the time this view is reachable, an admin is signed in.

import { watchAuth, loadAccounts, setTier, setAccess, loadSubcollection, firestoreError } from "./store.js";

const TIERS = ["GUEST", "PENDING", "APPROVED", "SUSPENDED"];
// Features the admin can unlock per account. The app only records a request;
// the panel grants or removes access here.
const FEATURES = [
  { label: "Testing Center", accessField: "testerAccess", requestField: "testerRequestedAt" },
  { label: "Stream Finder", accessField: "finderAccess", requestField: "finderRequestedAt" },
];
const $ = (id) => document.getElementById(id);

let allAccounts = [];
let loaded = false;
let loadingAccounts = false;

watchAuth((user, isAdmin) => {
  if (user && isAdmin) {
    if (!loaded) { loaded = true; loadAccountsData(); }
  } else {
    loaded = false;
    allAccounts = [];
  }
});

async function loadAccountsData() {
  if (loadingAccounts) return;
  loadingAccounts = true;
  $("accDashMsg").hidden = true;
  $("reqDashMsg").hidden = true;
  $("accCount").textContent = "…";
  try {
    allAccounts = await loadAccounts();
  } catch (e) {
    dashMsg("error", firestoreError(e));
    allAccounts = [];
  } finally {
    loadingAccounts = false;
  }
  $("accountNavCount").textContent = allAccounts.length;
  renderKpis();
  renderRequests();
  renderTable();
}

// Pending verification requests: a timestamp exists but access is not granted.
function pendingRequests() {
  const out = [];
  for (const a of allAccounts) {
    for (const f of FEATURES) {
      if (a[f.accessField] !== true && a[f.requestField] != null) {
        out.push({ acct: a, feature: f, at: a[f.requestField] });
      }
    }
  }
  return out;
}

function renderRequests() {
  const all = pendingRequests();
  $("requestsNavCount").textContent = all.length;
  const term = ($("reqSearch")?.value || "").trim().toLowerCase();
  const list = term
    ? all.filter((r) => `${r.acct.email || ""} ${r.acct.name || ""} ${r.acct.uid}`.toLowerCase().includes(term))
    : all;
  $("reqCount").textContent = list.length;
  $("reqEmpty").hidden = list.length > 0;
  $("reqRows").innerHTML = "";
  for (const r of list) {
    const row = document.createElement("div");
    row.className = "request-row";
    const meta = document.createElement("div");
    meta.className = "request-meta";
    meta.innerHTML =
      `<b>${esc(r.acct.email || "(no email)")}</b>` +
      `<span><em class="req-feature">${esc(r.feature.label)}</em> · requested ${fmtDate(r.at)}</span>`;
    const actions = document.createElement("div");
    actions.className = "request-actions";
    const approve = document.createElement("button");
    approve.className = "mini-btn approve";
    approve.textContent = "Approve " + r.feature.label;
    approve.addEventListener("click", () => approveRequest(r.acct, r.feature, true, approve));
    const dismiss = document.createElement("button");
    dismiss.className = "mini-btn danger";
    dismiss.textContent = "Dismiss";
    dismiss.addEventListener("click", () => approveRequest(r.acct, r.feature, false, dismiss));
    actions.append(approve, dismiss);
    row.append(meta, actions);
    $("reqRows").appendChild(row);
  }
}

function reqMsg(kind, msg) {
  const el = $("reqDashMsg");
  el.className = "acc-msg " + kind;
  el.textContent = msg;
  el.hidden = false;
}

async function approveRequest(acct, feature, grant, btn) {
  btn.disabled = true;
  const patch = grant
    ? { [feature.accessField]: true, [feature.requestField]: null }
    : { [feature.requestField]: null };
  try {
    await setAccess(acct.uid, patch);
    Object.assign(acct, patch);
    renderKpis();
    renderRequests();
    renderTable();
    const msg = grant
      ? `${feature.label} access granted to ${acct.email || acct.uid}.`
      : `${feature.label} request dismissed for ${acct.email || acct.uid}.`;
    reqMsg("info", msg);
    dashMsg("info", msg);
  } catch (e) {
    reqMsg("error", firestoreError(e));
    dashMsg("error", firestoreError(e));
    btn.disabled = false;
  }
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
    for (const f of FEATURES) verify.appendChild(verifyButton(a, f));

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

// Toggle for one feature's access. Shows the clear state: ON (granted),
// REQUESTED (pending from the app), or OFF (locked).
function verifyButton(acct, feature) {
  const { label, accessField, requestField } = feature;
  const granted = acct[accessField] === true;
  const requested = !granted && acct[requestField] != null;
  const btn = document.createElement("button");
  btn.className = "verify-btn" + (granted ? " on" : "") + (requested ? " req" : "");
  btn.textContent = granted
    ? label + " ✓ ON"
    : requested
      ? label + " • REQUESTED"
      : label + " — OFF";
  btn.title = granted
    ? `Click to turn OFF ${label} access`
    : requested
      ? `Requested — click to approve ${label} access`
      : `Click to turn ON ${label} access`;
  btn.addEventListener("click", async () => {
    btn.disabled = true;
    const patch = granted
      ? { [accessField]: false }
      : { [accessField]: true, [requestField]: null };
    try {
      await setAccess(acct.uid, patch);
      Object.assign(acct, patch);
      renderKpis();
      renderRequests();
      renderTable();
      dashMsg("info", `${label} access ${granted ? "turned OFF for" : "turned ON for"} ${acct.email || acct.uid}.`);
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
$("reqSearch").addEventListener("input", renderRequests);
$("reqRefresh").addEventListener("click", loadAccountsData);
window.addEventListener("viewchange", (e) => {
  if (e.detail === "requests") {
    $("reqDashMsg").hidden = true;
    renderRequests();
    // Always refetch so requests submitted while the panel was open show up.
    loadAccountsData();
  }
});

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
