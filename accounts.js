// Accounts view — Firebase Auth + Firestore user/tier management.
//
// The UI hides the panel from non-admins, but the real gate is Firestore
// Security Rules: only a signed-in account whose token email is in the admin
// allowlist may read or write the accounts collection. Nothing here is trusted
// on its own.

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getFirestore,
  collection,
  getDocs,
  doc,
  updateDoc,
  query,
  orderBy,
  serverTimestamp,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

import { firebaseConfig, ADMIN_EMAILS } from "./firebase-config.js";

const TIERS = ["GUEST", "PENDING", "APPROVED", "SUSPENDED"];
const $ = (id) => document.getElementById(id);

let db = null;
let auth = null;
let allAccounts = [];

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------
try {
  const app = initializeApp(firebaseConfig);
  auth = getAuth(app);
  db = getFirestore(app);
} catch (e) {
  gateMsg("error", "Firebase config is incomplete — check firebase-config.js.");
}

if (auth) {
  onAuthStateChanged(auth, (user) => {
    if (user && isAdmin(user.email)) {
      showDash(user);
      loadAccounts();
    } else if (user) {
      signOut(auth);
      gateMsg("error", "This account is not an admin.");
    } else {
      showGate();
    }
  });
}

// ---------------------------------------------------------------------------
// Login / logout
// ---------------------------------------------------------------------------
$("accLoginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  clearGateMsg();
  if (!auth) {
    gateMsg("info", "Firebase isn't configured yet.");
    return;
  }
  const btn = $("accLoginBtn");
  btn.disabled = true;
  btn.textContent = "Signing in…";
  try {
    await signInWithEmailAndPassword(auth, $("accEmail").value.trim(), $("accPassword").value);
    // onAuthStateChanged completes the flow.
  } catch (err) {
    gateMsg("error", authError(err));
  } finally {
    btn.disabled = false;
    btn.innerHTML = "Sign in <span>→</span>";
  }
});

$("accSignOut").addEventListener("click", () => auth && signOut(auth));

function isAdmin(email) {
  if (!email) return false;
  const list = ADMIN_EMAILS.filter((s) => s && !s.startsWith("REPLACE"));
  if (list.length === 0) return true; // rely on Firestore rules
  return list.map((s) => s.toLowerCase()).includes(email.toLowerCase());
}

function authError(err) {
  switch (err && err.code) {
    case "auth/invalid-email": return "That email address is not valid.";
    case "auth/user-not-found":
    case "auth/wrong-password":
    case "auth/invalid-credential": return "Wrong email or password.";
    case "auth/too-many-requests": return "Too many attempts. Try again later.";
    case "auth/operation-not-allowed":
      return "Email/password sign-in is disabled. Enable it in Firebase Console → Authentication.";
    default: return (err && err.message) || "Sign-in failed.";
  }
}

function showGate() {
  $("accGate").hidden = false;
  $("accDash").hidden = true;
  $("accSessionBar").hidden = true;
}

function showDash(user) {
  $("accGate").hidden = true;
  $("accDash").hidden = false;
  $("accSessionBar").hidden = false;
  $("accWho").textContent = user.email || "admin";
}

function gateMsg(kind, msg) {
  const el = $("accLoginMsg");
  el.className = "acc-msg " + kind;
  el.textContent = msg;
  el.hidden = false;
}
function clearGateMsg() { $("accLoginMsg").hidden = true; }

function dashMsg(kind, msg) {
  const el = $("accDashMsg");
  el.className = "acc-msg " + kind;
  el.textContent = msg;
  el.hidden = false;
}

// ---------------------------------------------------------------------------
// Accounts
// ---------------------------------------------------------------------------
async function loadAccounts() {
  $("accDashMsg").hidden = true;
  try {
    const snap = await getDocs(query(collection(db, "accounts"), orderBy("createdAt", "desc")));
    allAccounts = snap.docs.map((d) => ({ uid: d.id, ...d.data() }));
  } catch (e) {
    try {
      const snap = await getDocs(collection(db, "accounts"));
      allAccounts = snap.docs.map((d) => ({ uid: d.id, ...d.data() }));
    } catch (e2) {
      dashMsg("error", firestoreError(e2));
      allAccounts = [];
    }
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
      `<td class="acc-uid" style="font-family:inherit">${fmtDate(a.createdAt)}</td>` +
      `<td class="acc-uid">${esc(shortUid(a.uid))}</td>` +
      `<td><div class="row-actions acc-row-actions"></div></td>`;

    const actions = tr.querySelector(".acc-row-actions");

    const sel = document.createElement("select");
    sel.className = "acc-tier-select";
    sel.innerHTML = TIERS.map((t) => `<option value="${t}"${t === tier ? " selected" : ""}>${t}</option>`).join("");
    sel.addEventListener("change", () => setTier(a.uid, sel.value, sel));
    actions.appendChild(sel);

    const details = document.createElement("button");
    details.textContent = "Details";
    details.addEventListener("click", () => openDrawer(a.uid));
    actions.appendChild(details);

    body.appendChild(tr);
  }
}

async function setTier(uid, tier, selectEl) {
  selectEl.disabled = true;
  try {
    await updateDoc(doc(db, "accounts", uid), { tier, updatedAt: serverTimestamp() });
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

$("accSearch").addEventListener("input", renderTable);
$("accTierFilter").addEventListener("change", renderTable);
$("accRefresh").addEventListener("click", loadAccounts);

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

  const playlists = await safeList(["users", uid, "playlists"]);
  const tests = await safeList(["users", uid, "tests"]);
  $("accDrawerBody").innerHTML =
    section(`Playlists (${playlists.length})`, playlists, (p) => ({
      title: p.name || "(untitled playlist)",
      sub: [p.type, p.channelCount != null ? p.channelCount + " channels" : null].filter(Boolean).join(" · ") || (p.id || ""),
    })) +
    section(`Test history (${tests.length})`, tests, (t) => ({
      title: t.kind || t.type || "test",
      sub: [t.status, fmtDate(t.createdAt)].filter(Boolean).join(" · "),
    }));
}

function section(title, items, map) {
  if (!items.length) {
    return `<div class="acc-section"><h3>${esc(title)}</h3><p class="acc-list-item" style="border-style:dashed;color:#89958d;text-align:center">None.</p></div>`;
  }
  const inner = items.map((it) => {
    const m = map(it);
    return `<div class="acc-list-item"><b>${esc(m.title)}</b><div class="sub">${esc(m.sub)}</div></div>`;
  }).join("");
  return `<div class="acc-section"><h3>${esc(title)}</h3>${inner}</div>`;
}

async function safeList(pathSegments) {
  try {
    const snap = await getDocs(collection(db, ...pathSegments));
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  } catch (e) {
    return [];
  }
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
function firestoreError(err) {
  const code = err && err.code ? err.code : "";
  if (code === "permission-denied") {
    return "Permission denied. Your email must be in the admin allowlist in firestore.rules.";
  }
  if (code === "failed-precondition") {
    return "This query needs a Firestore index — open the link in the browser console to create it.";
  }
  return (err && err.message) || "Firestore request failed.";
}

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
