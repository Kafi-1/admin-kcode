// Shared Firebase backend for the Kafi / KCode admin panel.
//
// One place for Auth + Firestore. The panel is gated by admin auth; the real
// security is Firestore rules, not this file. Channels and categories live in
// Firestore so they are real DB data (the Android app can read them too).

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
  getDoc,
  doc,
  setDoc,
  updateDoc,
  writeBatch,
  serverTimestamp,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

import { firebaseConfig, ADMIN_EMAILS } from "./firebase-config.js";

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------
export function isAdminEmail(email) {
  if (!email) return false;
  const list = ADMIN_EMAILS.filter((s) => s && !s.startsWith("REPLACE"));
  if (list.length === 0) return true; // no list configured → rely on rules
  return list.map((s) => s.toLowerCase()).includes(email.toLowerCase());
}

export function watchAuth(cb) {
  return onAuthStateChanged(auth, (user) => cb(user, user ? isAdminEmail(user.email) : false));
}

export function login(email, password) {
  return signInWithEmailAndPassword(auth, email, password);
}

export function logout() {
  return signOut(auth);
}

export function authError(err) {
  switch (err && err.code) {
    case "auth/invalid-email": return "Email address is not valid.";
    case "auth/user-not-found":
    case "auth/wrong-password":
    case "auth/invalid-credential": return "Wrong email or password.";
    case "auth/too-many-requests": return "Too many attempts. Try again later.";
    case "auth/operation-not-allowed":
      return "Email/password sign-in is disabled. Enable it in Firebase Console → Authentication.";
    default: return (err && err.message) || "Sign-in failed.";
  }
}

// ---------------------------------------------------------------------------
// Library (channels + categories) — Firestore-backed
// ---------------------------------------------------------------------------
const CH = "channels";
const META = ["meta", "categories"];

export async function loadLibrary() {
  const [cs, cat] = await Promise.all([
    getDocs(collection(db, CH)),
    getDoc(doc(db, ...META)).catch(() => null),
  ]);
  const channels = cs.docs.map((d) => ({ ...d.data(), id: d.id }));
  const categories = cat && cat.exists() ? (cat.data().list || []) : [];
  return { channels, categories };
}

// Full sync: upsert all channels, delete removed ones, write category list.
export async function saveLibrary(channels, categories) {
  const snap = await getDocs(collection(db, CH));
  const keep = new Set(channels.map((c) => c.id));
  const ops = [];
  channels.forEach((c) => ops.push({ set: c }));
  snap.docs.forEach((d) => { if (!keep.has(d.id)) ops.push({ del: d.id }); });

  if (ops.length === 0) {
    await setDoc(doc(db, ...META), { list: categories, updatedAt: serverTimestamp() });
    return;
  }
  for (let i = 0; i < ops.length; i += 400) {
    const batch = writeBatch(db);
    for (const o of ops.slice(i, i + 400)) {
      if (o.set) batch.set(doc(db, CH, o.set.id), { ...o.set, updatedAt: serverTimestamp() });
      else batch.delete(doc(db, CH, o.del));
    }
    batch.set(doc(db, ...META), { list: categories, updatedAt: serverTimestamp() });
    await batch.commit();
  }
}

// ---------------------------------------------------------------------------
// Accounts (user tiers)
// ---------------------------------------------------------------------------
export async function loadAccounts() {
  const snap = await getDocs(collection(db, "accounts"));
  return snap.docs.map((d) => ({ uid: d.id, ...d.data() }));
}

export async function setTier(uid, tier) {
  await updateDoc(doc(db, "accounts", uid), { tier, updatedAt: serverTimestamp() });
}

export async function loadSubcollection(uid, sub) {
  const snap = await getDocs(collection(db, "users", uid, sub));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

// ---------------------------------------------------------------------------
// Cloud library — the channels users have synced from the app.
// ---------------------------------------------------------------------------
export async function loadUserPlaylists(uid) {
  const snap = await getDocs(collection(db, "users", uid, "playlists"));
  const out = [];
  for (const d of snap.docs) {
    let channels = [];
    try {
      const cs = await getDocs(collection(db, "users", uid, "playlists", d.id, "channels"));
      channels = cs.docs.map((c) => ({ id: c.id, ...c.data() }));
    } catch (e) { channels = []; }
    out.push({ id: d.id, ...d.data(), channels });
  }
  return out;
}

// Reads every account and (per user) their playlists + channels. Read-only;
// used by the admin cloud library view. Sequential to keep permission errors
// isolated per user.
export async function loadCloudLibrary() {
  const accounts = await loadAccounts();
  const users = [];
  let totalChannels = 0;
  for (const a of accounts) {
    let playlists = [];
    try { playlists = await loadUserPlaylists(a.uid); } catch (e) { playlists = []; }
    const channels = playlists.reduce((n, p) => n + (p.channels ? p.channels.length : 0), 0);
    totalChannels += channels;
    users.push({ uid: a.uid, email: a.email, tier: a.tier, playlists, channelCount: channels });
  }
  return { users, totalChannels };
}

export function firestoreError(err) {
  const code = err && err.code ? err.code : "";
  if (code === "permission-denied") {
    return "Permission denied. The signed-in email must be in the admin allowlist in firestore.rules.";
  }
  if (code === "failed-precondition") {
    return "This query needs a Firestore index — open the link in the browser console to create it.";
  }
  return (err && err.message) || "Firestore request failed.";
}
