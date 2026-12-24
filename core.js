// The shared core of Vitruvius: the database, sign-in and small helpers every section uses.
import { initializeApp } from "https://www.gstatic.com/firebasejs/12.12.1/firebase-app.js";
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager, collection,
  getDocsFromServer, getDocFromServer, setDoc, query, limit, serverTimestamp, doc,
  terminate, clearIndexedDbPersistence, waitForPendingWrites }
  from "https://www.gstatic.com/firebasejs/12.12.1/firebase-firestore.js";
import { initializeAuth, indexedDBLocalPersistence, browserLocalPersistence, onAuthStateChanged, createUserWithEmailAndPassword, signInWithEmailAndPassword,
  sendEmailVerification, sendPasswordResetEmail, signOut, updateProfile }
  from "https://www.gstatic.com/firebasejs/12.12.1/firebase-auth.js";

// How sections talk to the app around them (filled in by app.js): go, viewChanged, signedIn, signedOut…
export const shell = {};

// ── Firebase ─────────────────────────────────────────────────
const firebaseConfig = {
  apiKey: "AIzaSyAPqZIbL4KQVmv_C1NqZ2-B3RmzS4mCj6g",
  authDomain: "fitness-tracker-11a95.firebaseapp.com",
  projectId: "fitness-tracker-11a95",
  storageBucket: "fitness-tracker-11a95.firebasestorage.app",
  messagingSenderId: "561252185881",
  appId: "1:561252185881:web:edb9d343ebeb324077f788"
};
const firebaseApp = initializeApp(firebaseConfig);
// Keep a copy of the database on the device so the app works without signal; writes made
// offline are queued there and sent automatically once the connection is back.
export const db = initializeFirestore(firebaseApp, {
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() })
});
// Clearing the saved copy can fail when someone signs out (another tab may still have it open).
// This note stays until it has worked, and it is tried again here, before the database is used.
const WIPE_KEY = "vitruvius_wipe";
if (localStorage.getItem(WIPE_KEY)) {
  try { await clearIndexedDbPersistence(db); localStorage.removeItem(WIPE_KEY); }
  catch (e) { console.error("Saved copy not cleared yet:", e); }
}
// Email and password only. The usual getAuth() also gets "Sign in with Google" pop-ups ready, which on
// iPhones means loading a page from Google before the app can open. This leaves that out.
export const auth = initializeAuth(firebaseApp, { persistence: [indexedDBLocalPersistence, browserLocalPersistence] });
export let currentUser = null;

// ── Escape user-provided strings before inserting into HTML ───
export function esc(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

// A short message at the bottom of the screen, with an optional button ("Undo")
export function toast(msg, actionLabel, action) {
  document.querySelectorAll(".toast").forEach(t => t.remove());
  const el = document.createElement("div");
  el.className = "toast";
  el.setAttribute("role", "status");
  el.textContent = msg;
  if (actionLabel) {
    const b = document.createElement("button");
    b.textContent = actionLabel;
    b.onclick = () => { action(); el.remove(); };
    el.append(b);
  }
  document.body.appendChild(el);
  setTimeout(() => el.remove(), actionLabel ? 5000 : 2800);
}

// ── Accounts ─────────────────────────────────────────────────
// Email + password sign-in. Each person's data lives under users/{uid}/…; access needs a
// verified email that is on the invite list (invites/{email}). The security rules enforce
// the same thing on the server — this code only decides which screen to show.
export let isAdmin = false;
let authMode = "signin";

export function userCol(name) {
  return collection(db, "users", currentUser.uid, name);
}

const AUTH_ERRORS = {
  "auth/invalid-credential": "Wrong email or password.",
  "auth/wrong-password": "Wrong email or password.",
  "auth/user-not-found": "Wrong email or password.",
  "auth/invalid-email": "That doesn't look like an email address.",
  "auth/email-already-in-use": "There's already an account with this email — try signing in.",
  "auth/weak-password": "Use at least 6 characters for your password.",
  "auth/missing-password": "Enter your password.",
  "auth/too-many-requests": "Too many tries. Wait a minute and try again.",
  "auth/network-request-failed": "No connection. Check your internet and try again.",
  "auth/operation-not-allowed": "Email sign-in isn't switched on yet in Firebase.",
  "auth/configuration-not-found": "Email sign-in isn't switched on yet in Firebase.",
  "auth/requires-recent-login": "For safety, enter your password again."
};
export function authErrorText(e) {
  return AUTH_ERRORS[e?.code] || "Something went wrong. Please try again.";
}

function showAuth(mode, message) {
  authMode = mode;
  const el = document.getElementById("auth-screen");
  const email = currentUser?.email || "";
  let body;

  if (mode === "signin" || mode === "signup") {
    const signup = mode === "signup";
    body =
      '<div class="auth-tabs" role="tablist">' +
        '<button role="tab" aria-selected="' + !signup + '" class="' + (signup ? "" : "on") + '" onclick="window._authMode(\'signin\')">Sign in</button>' +
        '<button role="tab" aria-selected="' + signup + '" class="' + (signup ? "on" : "") + '" onclick="window._authMode(\'signup\')">Create account</button>' +
      '</div>' +
      '<form class="auth-form" onsubmit="event.preventDefault();window._authSubmit()">' +
        (signup ? '<label class="auth-label" for="auth-name">First name</label>' +
          '<input class="input-field" id="auth-name" type="text" autocomplete="given-name" maxlength="40" required>' : '') +
        '<label class="auth-label" for="auth-email">Email</label>' +
        '<input class="input-field" id="auth-email" type="email" autocomplete="email" required>' +
        '<label class="auth-label" for="auth-password">Password</label>' +
        '<input class="input-field" id="auth-password" type="password" required minlength="6" autocomplete="' + (signup ? "new-password" : "current-password") + '">' +
        (signup ? '<div class="auth-hint">At least 6 characters. Vitruvius is invite-only — use the email you were invited with.</div>' : '') +
        '<div class="auth-msg" id="auth-msg" role="alert">' + (message ? esc(message) : "") + '</div>' +
        '<button class="btn-primary auth-submit" id="auth-submit" type="submit">' + (signup ? "Create account" : "Sign in") + '</button>' +
      '</form>' +
      (signup ? '' : '<button class="link-btn auth-forgot" onclick="window._authMode(\'reset\')">Forgot password?</button>');
  } else if (mode === "reset") {
    body =
      '<div class="auth-title">Reset password</div>' +
      '<div class="auth-text">We\'ll email you a link to choose a new password.</div>' +
      '<form class="auth-form" onsubmit="event.preventDefault();window._authReset()">' +
        '<label class="auth-label" for="auth-email">Email</label>' +
        '<input class="input-field" id="auth-email" type="email" autocomplete="email" required>' +
        '<div class="auth-msg" id="auth-msg" role="alert">' + (message ? esc(message) : "") + '</div>' +
        '<button class="btn-primary auth-submit" id="auth-submit" type="submit">Send reset link</button>' +
      '</form>' +
      '<button class="link-btn auth-forgot" onclick="window._authMode(\'signin\')">Back to sign in</button>';
  } else if (mode === "verify") {
    body =
      '<div class="auth-title">Check your email</div>' +
      '<div class="auth-text">We sent a link to <b>' + esc(email) + '</b>. Tap it to confirm your email, then come back here and tap Continue. (Check spam if you don\'t see it.)</div>' +
      '<div class="auth-msg" id="auth-msg" role="alert">' + (message ? esc(message) : "") + '</div>' +
      '<button class="btn-primary auth-submit" id="auth-submit" onclick="window._authVerified()">Continue</button>' +
      '<button class="link-btn auth-forgot" onclick="window._authResendVerify()">Resend email</button>' +
      '<button class="link-btn muted auth-forgot" onclick="window._signOut()">Use a different email</button>';
  } else if (mode === "name") {
    body =
      '<div class="auth-title">What\'s your first name?</div>' +
      '<div class="auth-text">Vitruvius uses it to greet you.</div>' +
      '<form class="auth-form" onsubmit="event.preventDefault();window._nameDone(document.getElementById(\'auth-name\').value)">' +
        '<label class="auth-label" for="auth-name">First name</label>' +
        '<input class="input-field" id="auth-name" type="text" autocomplete="given-name" maxlength="40" required>' +
        '<button class="btn-primary auth-submit" id="auth-submit" type="submit">Continue</button>' +
      '</form>' +
      '<button class="link-btn muted auth-forgot" onclick="window._nameDone(\'\')">Skip</button>';
  } else if (mode === "notinvited") {
    body =
      '<div class="auth-title">Not invited yet</div>' +
      '<div class="auth-text"><b>' + esc(email) + '</b> isn\'t on the invite list. Ask the person who told you about Vitruvius to invite this email, then tap Try again.</div>' +
      '<div class="auth-msg" id="auth-msg" role="alert">' + (message ? esc(message) : "") + '</div>' +
      '<button class="btn-primary auth-submit" onclick="window._authVerified()">Try again</button>' +
      '<button class="link-btn muted auth-forgot" onclick="window._signOut()">Sign out</button>';
  }

  el.innerHTML =
    '<div class="auth-inner">' +
      '<img class="auth-logo" src="icons/icon-192.png?v=1" alt="" width="96" height="96">' +
      '<div class="auth-mark">Vitruvius</div>' +
      body +
      '<a class="auth-privacy" href="privacy.html" target="_blank" rel="noopener">Privacy policy</a>' +
    '</div>';
  el.classList.remove("hidden");
  document.body.classList.add("no-scroll");
  const first = el.querySelector("input");
  if (first && !("ontouchstart" in window)) first.focus();
}

// The first name, for the greeting. An empty one means "skipped", so it isn't asked again.
export function saveName(name) {
  name = name.trim();
  setDoc(doc(db, "users", currentUser.uid), { name }, { merge: true })
    .catch(e => { console.error(e); toast("Couldn't save your name to the server"); });
  shell.setName?.(name);
}
export function askName() { showAuth("name"); }
window._nameDone = name => { saveName(name); hideAuth(); };

function hideAuth() {
  const el = document.getElementById("auth-screen");
  el.classList.add("hidden");
  el.innerHTML = "";
  document.body.classList.remove("no-scroll");
}

function setAuthBusy(busy, label) {
  const btn = document.getElementById("auth-submit");
  if (!btn) return;
  if (busy) { btn.dataset.label = btn.textContent; btn.textContent = label || "One moment…"; }
  else if (btn.dataset.label) btn.textContent = btn.dataset.label;
  btn.disabled = busy;
}

function setAuthMsg(text, ok) {
  const m = document.getElementById("auth-msg");
  if (m) { m.textContent = text; m.classList.toggle("ok", !!ok); }
}

window._authMode = function(mode) { showAuth(mode); };

window._authSubmit = async function() {
  const email = document.getElementById("auth-email").value.trim();
  const password = document.getElementById("auth-password").value;
  const name = document.getElementById("auth-name")?.value.trim();   // only on Create account
  setAuthBusy(true);
  try {
    if (authMode === "signup") {
      const cred = await createUserWithEmailAndPassword(auth, email, password);
      // Kept with the login until their email is confirmed and their profile can be written (home.js)
      if (name) await updateProfile(cred.user, { displayName: name }).catch(e => console.error(e));
      await sendEmailVerification(cred.user, { url: location.origin + location.pathname });
    } else {
      await signInWithEmailAndPassword(auth, email, password);
    }
    // onAuthStateChanged takes it from here
  } catch (e) {
    console.error(e);
    setAuthBusy(false);
    setAuthMsg(authErrorText(e));
  }
};

window._authReset = async function() {
  const email = document.getElementById("auth-email").value.trim();
  setAuthBusy(true);
  try {
    await sendPasswordResetEmail(auth, email, { url: location.origin + location.pathname });
  } catch (e) {
    // Don't reveal whether an account exists; only surface real input or connection problems
    if (e?.code === "auth/invalid-email" || e?.code === "auth/network-request-failed") {
      setAuthBusy(false); setAuthMsg(authErrorText(e)); return;
    }
  }
  setAuthBusy(false);
  setAuthMsg("If there's an account for that email, a reset link is on its way.", true);
};

window._authResendVerify = async function() {
  try {
    await sendEmailVerification(currentUser, { url: location.origin + location.pathname });
    setAuthMsg("Sent — check your inbox.", true);
  } catch (e) { setAuthMsg(authErrorText(e)); }
};

// "Continue" / "Try again": refresh the account from the server and re-run the access check
window._authVerified = async function() {
  setAuthBusy(true, "Checking…");
  try {
    await currentUser.reload();
    await afterSignIn(auth.currentUser);
  } catch (e) {
    console.error(e);
    setAuthBusy(false);
    setAuthMsg(authErrorText(e));
  }
};

window._signOut = async function() {
  const synced = await Promise.race([
    waitForPendingWrites(db).then(() => true),
    new Promise(r => setTimeout(() => r(false), 3000))
  ]);
  if (!synced && !confirm("Some changes haven't synced yet because you're offline. If you sign out now they'll be lost. Sign out anyway?")) return;
  forgetDevice();
  await signOut(auth);
  await wipeOfflineDataAndReload();
};

// The next person on this device must not be able to read this person's cached data
export async function wipeOfflineDataAndReload() {
  try { await terminate(db); await clearIndexedDbPersistence(db); localStorage.removeItem(WIPE_KEY); }
  catch (e) { console.error(e); }   // tried again when the app next opens (WIPE_KEY)
  location.reload();
}

// Each section clears what it left on this device for the person signing out
const forgetters = [];
export function onForget(fn) { forgetters.push(fn); }
const LAST_USER_KEY = "vitruvius_last_user";   // whose leftovers are on this device
let forgetting = false;
export function forgetDevice() {
  forgetting = true;
  localStorage.setItem(WIPE_KEY, "1");
  localStorage.removeItem(LAST_USER_KEY);
  localStorage.removeItem(ACCESS_KEY);
  isAdmin = false;
  forgetters.forEach(fn => fn());
}

const ACCESS_KEY = "access_ok";   // "<uid>|admin" or "<uid>|member" from the last online check

// Admins are the only accounts the rules let list the invites collection. These checks go to
// the server on purpose: a cached read wouldn't be judged by the security rules.
async function checkAccess(user) {
  try {
    let admin = false;
    try { await getDocsFromServer(query(collection(db, "invites"), limit(1))); admin = true; }
    catch (e) { if (e.code === "unavailable") throw e; }
    const ok = admin || (await getDocFromServer(doc(db, "invites", user.email.toLowerCase()))).exists();
    if (ok) localStorage.setItem(ACCESS_KEY, user.uid + "|" + (admin ? "admin" : "member"));
    else localStorage.removeItem(ACCESS_KEY);
    return { ok, admin };
  } catch (e) {
    const cached = localStorage.getItem(ACCESS_KEY) || "";
    if (e.code === "unavailable" && cached.startsWith(user.uid + "|")) {
      return { ok: true, admin: cached.endsWith("|admin") };
    }
    throw e;
  }
}

async function afterSignIn(user) {
  // A different person signed in from another tab: this one still holds the first person's data
  if (currentUser && currentUser.uid !== user.uid) { location.reload(); return; }
  currentUser = user;
  if (!user.emailVerified) { showAuth("verify"); return; }
  // Someone else used this device last, and their session ended without signing out here:
  // clear what they left, then start again
  const last = localStorage.getItem(LAST_USER_KEY) || (localStorage.getItem(ACCESS_KEY) || "").split("|")[0];
  if (last && last !== user.uid) { forgetDevice(); location.reload(); return; }
  localStorage.setItem(LAST_USER_KEY, user.uid);
  // Invited last time on this device: open straight away from the saved copy, and check again behind it.
  // Nothing is given away by this: the database itself refuses anyone whose invite has gone.
  const known = localStorage.getItem(ACCESS_KEY) || "";
  if (known.startsWith(user.uid + "|")) {
    isAdmin = known.endsWith("|admin");
    openApp(user);
    recheckAccess(user);
    return;
  }
  const access = await checkAccess(user);
  isAdmin = access.admin;
  if (!access.ok) { showAuth("notinvited"); return; }
  noteVisit(user);
  openApp(user);
}

async function recheckAccess(user) {
  let access;
  try { access = await checkAccess(user); }
  catch (e) { console.error("Invite check:", e); return; }      // couldn't ask: checked again next time
  if (forgetting || currentUser?.uid !== user.uid) return;      // signed out meanwhile
  isAdmin = access.admin;
  if (access.ok) { noteVisit(user); return; }
  shell.signedOut();                                            // the invite was removed: close the app
  showAuth("notinvited");
}

function noteVisit(user) {
  setDoc(doc(db, "users", user.uid), { email: user.email.toLowerCase(), lastSeen: serverTimestamp() }, { merge: true })
    .catch(e => console.error(e));
}

function openApp(user) {
  hideAuth();
  if (isInvite()) history.replaceState(null, "", location.pathname + location.hash);
  shell.signedIn(user);
}

// The link copied from Invite people ends in ?join, which opens on Create account
const isInvite = () => new URLSearchParams(location.search).has("join");

// ── Start listening for sign-ins ─────────────────────────────
export function startAccounts() {
  onAuthStateChanged(auth, async user => {
    if (!user) {
      // Signed out in another tab: reload, which lets go of the saved copy so it can be cleared
      if (currentUser && !forgetting) { location.reload(); return; }
      currentUser = null;
      shell.signedOut();
      showAuth(isInvite() ? "signup" : "signin");
      return;
    }
    try {
      await afterSignIn(user);
    } catch (e) {
      console.error(e);
      currentUser = user;
      showAuth("notinvited", "Couldn't reach the server — check your connection and tap Try again.");
    }
  });
}
