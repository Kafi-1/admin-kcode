// Firebase web configuration for the Kafi / KCode admin panel.
// Enable this Web app in Firebase Console, and make sure the admin email(s)
// below are also listed in firestore.rules (isAdminEmail) — the rules are the
// real server-side gate; this list only hides the UI.

export const firebaseConfig = {
  apiKey: "AIzaSyCxCv6li2AhcdMkDU27P9NOk0An0MtPpCc",
  authDomain: "k-code-a715f.firebaseapp.com",
  databaseURL: "https://k-code-a715f-default-rtdb.firebaseio.com",
  projectId: "k-code-a715f",
  storageBucket: "k-code-a715f.firebasestorage.app",
  messagingSenderId: "871463061894",
  appId: "1:871463061894:web:accd8689fc0a1750a7c407",
  measurementId: "G-V5VLG725ZR"
};

// Emails allowed to use the Accounts view. Leave the placeholder (or empty) to
// rely purely on Firestore Security Rules. Replace with your admin email(s).
export const ADMIN_EMAILS = ["REPLACE_WITH_ADMIN_EMAIL"];
