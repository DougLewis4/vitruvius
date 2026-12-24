// Firmus (called Firma until December 2026; the code still says firma): workouts, progress and body weight, as a section of Vitruvius.
// Brought over from the stand-alone Firma app (health-tracker/app.js, version 47).
import { collection, getDocs, onSnapshot, setDoc, deleteDoc, query, orderBy, serverTimestamp, doc,
  writeBatch, arrayUnion, arrayRemove }
  from "https://www.gstatic.com/firebasejs/12.12.1/firebase-firestore.js";
import { reauthenticateWithCredential, EmailAuthProvider, deleteUser }
  from "https://www.gstatic.com/firebasejs/12.12.1/firebase-auth.js";
import { db, currentUser, isAdmin, userCol, esc, toast, shell, authErrorText, onForget,
  forgetDevice, wipeOfflineDataAndReload, saveName } from "./core.js?v=7";
// The quote of the day is shared by every section (edit the list in shared/quotes.js)
import { morningQuote, closingQuote, statueNumber } from "./shared/quotes.js?v=2";

let active = false;      // is Firma the section on screen?
let started = false;     // has its data loaded?

// ── Whoop Config ──────────────────────────────────────────────
const WHOOP_CLIENT_ID  = 'd5efd9e1-e119-4838-820b-d599b4b0e9ba';
const WHOOP_WORKER_URL = 'https://whoop-auth.dougalewis.workers.dev/';
// WHOOP only returns to an address on the approved list in its developer dashboard, spelled exactly like this.
// The relay (tools/whoop-relay.js) lists it too: it must give WHOOP the same address when it swaps the code.
const WHOOP_REDIRECT   = 'https://vitruvius.douglewis.io/';
const WHOOP_AUTH_URL   = 'https://api.prod.whoop.com/oauth/oauth2/auth';
const WHOOP_SCOPES     = 'read:recovery read:cycles read:sleep read:workout read:body_measurement read:profile offline';

// ── App Constants ─────────────────────────────────────────────
// Quotes: classic philosophers only, kept in shared/quotes.js so Utilis shows the same one.
// The welcome screen and the workout summary each pick one per day.

// Background images rotate daily. shift nudges an image up (negative %) so its subject clears the dial.
// fx/fy frame the statue in the Home banner (which part of the picture stays in view).
const STATUES = [
  { src: "images/statue-columns.webp", shift: -14, fx: "50%", fy: "52%" },
  { src: "images/statue-rope.webp",    shift: 0,   fx: "62%", fy: "8%" },
  { src: "images/statue-stone.webp",   shift: 0,   fx: "50%", fy: "20%" },
  { src: "images/statue-boulder.webp", shift: 0,   fx: "45%", fy: "30%" },
  { src: "images/statue-runner.webp",  shift: 0,   fx: "62%", fy: "34%" }
];

function statueOfDay()  { return STATUES[statueNumber(STATUES.length)]; }   // same statue as Utilis (shared/quotes.js)

// ── Exercise Library ─────────────────────────────────────────
const EXERCISES = {
  "Legs": [
    { name: "Squat", weighted: true, cues: [
      "Bar rests on upper traps, feet shoulder-width apart",
      "Break at hips and knees simultaneously",
      "Knees track over toes, chest stays tall",
      "Drive through heels, squeeze glutes at the top"
    ]},
    { name: "Deadlift", weighted: true, cues: [
      "Bar over mid-foot, hip-width stance",
      "Hinge at hips first, then bend knees to grip",
      "Neutral spine — big breath and brace before pulling",
      "Drive the floor away, keep bar dragging up your shins",
      "Lock out hips fully at the top"
    ]},
    { name: "Lunge", weighted: true, cues: [
      "Step forward, lower back knee toward floor",
      "Front knee stays directly over front ankle",
      "Torso stays upright throughout",
      "Drive through front heel to return to start"
    ]},
    { name: "Leg Extension", weighted: true, cues: [
      "Adjust pad to sit on lower shins, not ankles",
      "Extend legs to fully straight — no swinging",
      "Pause briefly at the top, then control the descent",
      "Full range of motion every rep"
    ]},
    { name: "Hamstring Curls", weighted: true, cues: [
      "Lie face down, pad positioned on lower calves",
      "Curl heels toward glutes in a controlled arc",
      "Don't let your hips rise off the bench",
      "Lower slowly — the descent builds strength too"
    ]}
  ],
  "Chest": [
    { name: "Bench Press", weighted: true, cues: [
      "Grip just outside shoulder-width, retract shoulder blades",
      "Feet flat on floor, slight arch in lower back",
      "Lower bar to mid-chest with control",
      "Press up and slightly back toward the rack"
    ]},
    { name: "Machine Fly", weighted: true, cues: [
      "Slight bend in elbows throughout the movement",
      "Move from the shoulder, not the elbow",
      "Feel the chest stretch at the bottom",
      "Squeeze the chest at the top — don't crash the handles"
    ]},
    { name: "Barbell Incline Press", weighted: true, cues: [
      "Bench at 30-45 degrees, targets upper chest",
      "Same setup as flat bench: blades back and down",
      "Lower to upper chest, press straight up",
      "Don't let the bar drift forward"
    ]},
    { name: "Machine Bench Press", weighted: true, cues: [
      "Adjust seat so handles are at mid-chest height",
      "Press straight forward, full extension without locking out",
      "Control the return — don't let the stack crash",
      "Seat height is key — find what activates your chest"
    ]},
    { name: "Pushups", weighted: false, cues: [
      "Hands slightly wider than shoulder-width",
      "Body in a straight line from heels to head",
      "Lower chest to floor, elbows at 45 degrees from body",
      "Full extension at the top, don't lock out"
    ]}
  ],
  "Arms": [
    { name: "Preacher Curls", weighted: true, cues: [
      "Upper arms firmly against the pad — they stay there",
      "Full range of motion: full extension at bottom",
      "Don't swing or use shoulders to help at the top",
      "Control the descent — the lowering builds the bicep peak"
    ]},
    { name: "Hammer Curls", weighted: true, cues: [
      "Neutral grip: thumbs facing up, like holding a hammer",
      "Elbows pinned to your sides throughout",
      "Curl to shoulder height, pause at top",
      "Also works the brachialis and forearms"
    ]},
    { name: "Incline Dumbbell Curls", weighted: true, cues: [
      "Bench at around 60 degrees, arms hang behind the body",
      "Full stretch at the bottom — this is the whole point",
      "Curl slowly, don't swing to initiate",
      "Great for building the long head of the bicep"
    ]},
    { name: "Overhead Tricep Extensions", weighted: true, cues: [
      "Elbows stay close to your head — don't let them flare",
      "Extend at the elbow only, upper arms stay vertical",
      "Full range: all the way down, all the way up",
      "Works the long head of the tricep"
    ]},
    { name: "Cable Tricep Extensions", weighted: true, cues: [
      "Hinge forward slightly at the waist",
      "Elbows pinned to your sides, upper arms parallel to floor",
      "Press down and slightly forward to full extension",
      "Don't let elbows drift back on the return"
    ]}
  ],
  "Back": [
    { name: "Pull-Ups", weighted: false, cues: [
      "Overhand grip, hands just outside shoulder-width",
      "Dead hang at the bottom — full extension",
      "Pull elbows down toward your hips",
      "Chin clears the bar at the top"
    ]},
    { name: "Assisted Pull-Ups", weighted: true, cues: [
      "Higher weight setting = more assistance (easier)",
      "Same movement as unassisted: pull elbows to hips",
      "Use this to build strength — reduce assistance over time",
      "Don't rush — controlled reps build more strength"
    ]},
    { name: "Lat Pull-Down", weighted: true, cues: [
      "Lean back slightly, chest up",
      "Pull bar to upper chest, not behind neck",
      "Lead with your elbows, not your hands",
      "Control the ascent — don't let the bar yank you"
    ]},
    { name: "Bentover Barbell Row", weighted: true, cues: [
      "Hip-hinge position: back roughly parallel to floor",
      "Bar stays close to body throughout",
      "Pull to belly button, squeeze shoulder blades at the top",
      "Don't stand up — maintain the hinge angle the whole set"
    ]},
    { name: "Seated Row", weighted: true, cues: [
      "Sit tall, chest up, slight knee bend",
      "Pull handle to lower abdomen",
      "Squeeze shoulder blades together at full contraction",
      "Don't lean way back — stay upright"
    ]},
    { name: "Overhead Press", weighted: true, cues: [
      "Bar at collarbone, elbows slightly in front",
      "Press straight up, move head back to let bar pass",
      "Bring head through at the top, lock out fully",
      "Don't arch the lower back excessively"
    ]}
  ],
  "Abs": [
    { name: "Crunches", weighted: false, cues: [
      "Hands behind head or crossed on chest",
      "Lift shoulder blades off the floor — not your whole torso",
      "Don't pull on your neck with your hands",
      "Exhale as you crunch up"
    ]},
    { name: "Flutter Kicks", weighted: false, cues: [
      "Lie flat, hands under glutes for lower back support",
      "Keep lower back pressed into the floor",
      "Alternate small leg raises in a scissor motion",
      "Keep legs straight, core tight throughout"
    ]},
    { name: "Leg Raises", weighted: false, cues: [
      "Lie flat, hands under glutes or gripping a bench",
      "Raise legs to 90 degrees, keeping them straight",
      "Lower slowly — don't let lower back arch as legs descend",
      "The slow descent is where the real work happens"
    ]}
  ],
  "Shoulders": [
    { name: "Lateral Raise", weighted: true, cues: [
      "Slight bend in elbows, maintained throughout",
      "Raise to shoulder height — not higher",
      "Lead with your elbows, not your hands",
      "Don't shrug or use momentum"
    ]},
    { name: "Shoulder Press", weighted: true, cues: [
      "Dumbbells at ear height, elbows at 90 degrees",
      "Press overhead without fully locking out",
      "Don't arch lower back — brace your core",
      "Control the descent back to starting position"
    ]},
    { name: "Barbell Upright Row", weighted: true, cues: [
      "Grip shoulder-width or slightly narrower",
      "Pull bar to chin height, leading with elbows",
      "Elbows always higher than the bar",
      "Keep bar close to body throughout"
    ]},
    { name: "Shrugs", weighted: true, cues: [
      "Hold dumbbells or barbell at your sides",
      "Shrug straight up — don't roll your shoulders",
      "Hold at the top for 1-2 seconds",
      "Lower slowly and fully before the next rep"
    ]}
  ]
};

// ── State ────────────────────────────────────────────────────
let allWorkouts = [];
let allBodyweights = [];
let progressChart = null;
let weightChart = null;
let activeLogGroup = "Legs";
let whoopData = null;
let sheetOpen = false;

let logState = {
  date: todayStr(),
  exercises: {},
  cardio: "",
  notes: ""
};

// ── Utilities ────────────────────────────────────────────────
// Local calendar date (toISOString is UTC, which rolls over to tomorrow on US evenings)
function todayStr() {
  return isoDate(new Date());
}

function formatDate(dateStr) {
  const d = new Date(dateStr + "T12:00:00");
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

function daysAgo(dateStr) {
  // Both dates at local noon (new Date("2026-12-17") alone means midnight in London, which read
  // a weigh-in from today as "-1 days ago" in American time zones)
  const diff = Math.round((dateFromStr(todayStr()) - dateFromStr(dateStr)) / 86400000);
  if (diff === 0) return "Today";
  if (diff === 1) return "Yesterday";
  return diff + " days ago";
}

// ── Workout Timer ────────────────────────────────────────────
// Start time lives in localStorage so the clock survives the app being closed mid-workout.
const TIMER_KEY = "workout_started_at";
const TIMER_STALE_MS = 12 * 60 * 60 * 1000;

function timerStartedAt() {
  const t = parseInt(localStorage.getItem(TIMER_KEY) || "0");
  if (t && Date.now() - t > TIMER_STALE_MS) {
    localStorage.removeItem(TIMER_KEY);
    return 0;
  }
  return t;
}

function startTimerIfNeeded() {
  if (!timerStartedAt()) localStorage.setItem(TIMER_KEY, String(Date.now()));
}

function clearTimer() {
  localStorage.removeItem(TIMER_KEY);
}

function formatElapsed(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, "0");
  return h > 0 ? h + ":" + String(m).padStart(2, "0") + ":" + s : m + ":" + s;
}

function timerChipHTML() {
  const t = timerStartedAt();
  if (!t) return "";
  return '<span class="workout-timer"><span class="workout-timer-dot"></span>' +
    '<span class="workout-timer-time">' + formatElapsed(Date.now() - t) + '</span></span>';
}

// In-progress workout is kept as a draft so entered sets survive the app being closed.
const DRAFT_KEY = "workout_draft";

function saveDraft() {
  localStorage.setItem(DRAFT_KEY, JSON.stringify(logState));
}

function loadDraft() {
  try {
    const d = JSON.parse(localStorage.getItem(DRAFT_KEY) || "null");
    if (d && d.exercises && (Object.keys(d.exercises).length || d.cardio)) {
      logState = { date: d.date || todayStr(), exercises: d.exercises, cardio: d.cardio || "", notes: d.notes || "" };
    }
  } catch (e) { localStorage.removeItem(DRAFT_KEY); }
}

// Called after exercises or cardio are added or removed: starts the clock on the first one,
// resets it if the workout is emptied, saves the draft, and refreshes any visible timer chips.
function syncTimer() {
  const hasWork = Object.keys(logState.exercises).length > 0 || !!logState.cardio;
  if (hasWork) startTimerIfNeeded();
  else clearTimer();
  saveDraft();
  document.querySelectorAll(".timer-slot").forEach(el => { el.innerHTML = timerChipHTML(); });
}

// ── Bike stopwatch ───────────────────────────────────────────
// Start / Stop on the Log tab's Cardio box. Like the workout clock, it lives in localStorage so it
// keeps counting if the app is closed. Stopping adds the time so far and fills in the minutes;
// Start again carries on from there (for a break mid-ride).
const BIKE_KEY = "bike_timer";   // { startedAt: ms or 0 while stopped, accumMs: time from earlier stretches }

function bikeTimer() {
  try { return JSON.parse(localStorage.getItem(BIKE_KEY)) || { startedAt: 0, accumMs: 0 }; }
  catch (e) { return { startedAt: 0, accumMs: 0 }; }
}
function bikeElapsed(b = bikeTimer()) { return b.accumMs + (b.startedAt ? Date.now() - b.startedAt : 0); }
function clearBikeTimer() { localStorage.removeItem(BIKE_KEY); }

function cardioBoxHTML() {
  const b = bikeTimer(), running = !!b.startedAt, ms = bikeElapsed(b);
  return '<div class="section-title">Cardio</div>' +
    '<div class="bike-timer' + (running ? " running" : "") + '">' +
      '<span class="cardio-label">Bike</span>' +
      '<span class="bike-time" aria-live="off">' + formatElapsed(ms) + '</span>' +
      (ms && !running ? '<button class="link-btn muted bike-reset" onclick="window._bikeReset()">Reset</button>' : '') +
      '<button class="bike-btn' + (running ? " stop" : "") + '" onclick="window._bike' + (running ? "Stop" : "Start") + '()">' +
        (running ? "Stop" : ms ? "Resume" : "Start") + '</button>' +
    '</div>' +
    '<div class="cardio-row bike-manual">' +
      '<span class="cardio-unit">Minutes</span>' +
      '<input type="number" class="input-field cardio-input" id="log-cardio" min="0" placeholder="0" value="' + esc(String(logState.cardio || "")) + '"' +
        ' onchange="window._setCardio(this.value, false)">' +
      '<span class="cardio-unit">' + (running ? "filled in when you stop" : "or type them in") + '</span>' +
    '</div>';
}
function refreshCardioBox() {
  const el = document.getElementById("cardio-box");
  if (el) el.innerHTML = cardioBoxHTML();
}

window._bikeStart = function() {
  const b = bikeTimer();
  if (b.startedAt) return;
  b.startedAt = Date.now();
  localStorage.setItem(BIKE_KEY, JSON.stringify(b));
  startTimerIfNeeded();   // riding counts as the workout having started
  document.querySelectorAll(".timer-slot").forEach(el => { el.innerHTML = timerChipHTML(); });
  refreshCardioBox();
};
window._bikeStop = function() {
  const b = bikeTimer();
  if (!b.startedAt) return;
  b.accumMs += Date.now() - b.startedAt;
  b.startedAt = 0;
  localStorage.setItem(BIKE_KEY, JSON.stringify(b));
  logState.cardio = String(Math.max(1, Math.round(b.accumMs / 60000)));
  syncTimer();
  refreshCardioBox();
};
window._bikeReset = function() {
  clearBikeTimer();
  logState.cardio = "";
  syncTimer();
  refreshCardioBox();
};

setInterval(() => {
  const t = timerStartedAt();
  if (t) {
    const text = formatElapsed(Date.now() - t);
    document.querySelectorAll(".workout-timer-time").forEach(el => { el.textContent = text; });
  }
  const b = bikeTimer();
  if (b.startedAt) document.querySelectorAll(".bike-timer.running .bike-time").forEach(el => { el.textContent = formatElapsed(bikeElapsed(b)); });
}, 1000);

function safeId(str) {
  return str.replace(/[^a-zA-Z0-9]/g, "_");
}

function maxW(ex) {
  if (!ex.sets || !ex.sets.length) return 0;
  return Math.max(...ex.sets.map(s => parseFloat(s.weight) || 0));
}

// ── Firestore ────────────────────────────────────────────────
// Each list is watched, not fetched once: the copy saved on this device shows straight away, then
// changes from any device arrive by themselves.
let unwatch = [];
function stopWatching() { unwatch.forEach(u => u()); unwatch = []; clearTimeout(redrawTimer); }

// Resolves once the first copy has arrived and been used
function watch(source, use) {
  return new Promise((resolve, reject) => {
    unwatch.push(onSnapshot(source, snap => { use(snap); resolve(); }, e => { console.error(e); reject(e); }));
  });
}

// The saved copy can be trusted to be the whole history only once this device has had all of it: the
// home page and Utilis save just this week's workouts. Until then, wait for the server as before
// (offline, getDocs uses whatever is saved).
const FULL_KEY = "vitruvius_firma_full";   // whose full history is saved on this device
async function watchList(name, use) {
  const uid = currentUser.uid, q = query(userCol(name), orderBy("date", "desc"));
  const rows = snap => snap.docs.map(d => ({ id: d.id, ...d.data() }));
  const key = FULL_KEY + "_" + name;
  if (localStorage.getItem(key) !== uid) {
    const mine = unwatch, snap = await getDocs(q);
    if (mine !== unwatch) return;                        // signed out while waiting
    use(rows(snap));
    if (!snap.metadata.fromCache) localStorage.setItem(key, uid);
  }
  await watch(q, snap => use(rows(snap)));
}

// Same records, whatever order they or their fields come in? (savedAt is only a time stamp)
function sameRows(a, b) {
  const flat = rows => JSON.stringify([...rows].sort((x, y) => x.id < y.id ? -1 : 1), (k, v) =>
    k === "savedAt" ? undefined
    : v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([x], [y]) => x < y ? -1 : 1)) : v);
  return a.length === b.length && flat(a) === flat(b);
}

function useWorkouts(rows) {
  if (sameRows(rows, allWorkouts)) return;               // e.g. the echo of a workout just saved here
  allWorkouts = rows;
  redrawSoon();
}

// Redraws the page on screen when new data arrives, but never under someone's fingers: it waits while
// they type, drag, read an opened workout, or have picked another day to log a weight for.
let redrawTimer = null;
function redrawSoon(wait = 50) {
  clearTimeout(redrawTimer);
  if (!started) return;                                  // Firma draws itself once everything is in
  redrawTimer = setTimeout(() => {
    if (!active || !started) return;                     // drawn fresh when next opened
    const main = mainEl(), day = document.getElementById("bw-date");
    if (drag || busy || Date.now() < finishArmedUntil || main.contains(document.activeElement) && document.activeElement.matches("input, textarea, select") ||
        main.querySelector('.recent-row[aria-expanded="true"]') || day && day.value !== todayStr()) { redrawSoon(1000); return; }
    renderView(cardsOn ? VIEWS[idx] : VIEWS.find(v => !document.getElementById("view-" + v).classList.contains("hidden")) || "dashboard");
  }, wait);
}

// Writes land in the on-device cache immediately and sync in the background, so these don't
// wait for the server. A rejection here means the server refused it, not that we're offline.
function saveWorkoutDoc(data) {
  const ref = doc(userCol("workouts"));
  setDoc(ref, { ...data, savedAt: serverTimestamp() })
    .catch(e => { console.error(e); toast("A workout couldn't be saved to the server"); });
  const saved = { id: ref.id, ...data };
  allWorkouts.unshift(saved);
  allWorkouts.sort((a, b) => b.date.localeCompare(a.date));
  return saved;
}

function useBodyweights(rows) {
  if (sameRows(rows, allBodyweights)) return;
  // The logger starts from the last weight: move it on too, unless it has been changed by hand
  if (bwDraft === (allBodyweights[0]?.weight ?? "")) bwDraft = null;
  allBodyweights = rows;
  redrawSoon();
}

// One weigh-in per day: logging again for a day replaces that day's weight (and clears any
// extra weigh-ins an older version of Firma saved for the same day)
function saveBodyweightDoc(date, weight) {
  const sameDay = allBodyweights.filter(w => w.date === date);
  const ref = sameDay.length ? doc(userCol("bodyweight"), sameDay[0].id) : doc(userCol("bodyweight"));
  setDoc(ref, { date, weight: parseFloat(weight), savedAt: serverTimestamp() })
    .catch(e => { console.error(e); toast("A weigh-in couldn't be saved to the server"); });
  sameDay.slice(1).forEach(w => deleteDoc(doc(userCol("bodyweight"), w.id)).catch(e => console.error(e)));
  allBodyweights = allBodyweights.filter(w => w.date !== date);
  allBodyweights.unshift({ id: ref.id, date, weight: parseFloat(weight) });
  allBodyweights.sort((a, b) => b.date.localeCompare(a.date));
}

// ── Whoop Auth & Data ────────────────────────────────────────
window._connectWhoop = function() {
  const state = 'vitruvius-' + Array.from(crypto.getRandomValues(new Uint8Array(16)))
    .map(b => b.toString(16).padStart(2, '0')).join('');
  localStorage.setItem('whoop_state', state);
  const params = new URLSearchParams({
    client_id: WHOOP_CLIENT_ID, redirect_uri: WHOOP_REDIRECT,
    response_type: 'code', scope: WHOOP_SCOPES, state
  });
  window.location.href = WHOOP_AUTH_URL + '?' + params.toString();
};

window._disconnectWhoop = function() {
  ['whoop_access_token','whoop_refresh_token','whoop_token_expires','whoop_state']
    .forEach(k => localStorage.removeItem(k));
  whoopData = null;
  if (active && started) renderDashboard();
};

async function exchangeWhoopCode(code) {
  const res = await fetch(WHOOP_WORKER_URL, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code, grant_type: 'authorization_code' })
  });
  return res.json();
}

function storeWhoopTokens(tokens) {
  localStorage.setItem('whoop_access_token', tokens.access_token);
  if (tokens.refresh_token) localStorage.setItem('whoop_refresh_token', tokens.refresh_token);
  localStorage.setItem('whoop_token_expires', Date.now() + (tokens.expires_in * 1000));
}

let whoopRefreshing = null;   // one renewal at a time: WHOOP rejects a second use of the same refresh token

function clearWhoopTokens() {
  ['whoop_access_token','whoop_refresh_token','whoop_token_expires']
    .forEach(k => localStorage.removeItem(k));
}

async function getWhoopToken() {
  const token   = localStorage.getItem('whoop_access_token');
  const expires = parseInt(localStorage.getItem('whoop_token_expires') || '0');
  if (!token) return null;
  if (Date.now() < expires - 300000) return token;
  const rt = localStorage.getItem('whoop_refresh_token');
  if (!rt) { clearWhoopTokens(); return null; }
  whoopRefreshing ??= (async () => {
    try {
      const res = await fetch(WHOOP_WORKER_URL, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh_token: rt, grant_type: 'refresh_token' })
      });
      const tokens = await res.json().catch(() => null);
      if (tokens?.access_token) { storeWhoopTokens(tokens); return tokens.access_token; }
      // WHOOP refused the renewal, so this sign-in is dead: clear it so the tile offers Connect Whoop
      clearWhoopTokens();
      return null;
    } catch (e) {
      // Offline or the request never landed: keep the tokens and try again next time the app opens
      return null;
    } finally {
      whoopRefreshing = null;
    }
  })();
  return whoopRefreshing;
}

async function whoopApi(path, token) {
  const res = await fetch(WHOOP_WORKER_URL, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'api', path, token })
  });
  return res.ok ? res.json() : null;
}

async function loadWhoopData() {
  const token = await getWhoopToken();
  if (!token) return null;
  try {
    const [recovery, cycle] = await Promise.all([
      whoopApi('/v2/recovery?limit=1', token),
      whoopApi('/v2/cycle?limit=1',    token)
    ]);
    return { recovery, cycle };
  } catch(e) { console.error('Whoop fetch error:', e); return null; }
}

// ── WHOOP history ────────────────────────────────────────────
// Firma copies a small daily WHOOP summary into users/{uid}/whoop/{YYYY-MM-DD} and each WHOOP
// activity into users/{uid}/whoopWorkouts/{id}, so other apps (Utilis's Overview) and other
// devices can read it without their own WHOOP sign-in (see FAMILY.md). "Import history" fetches
// everything once; after that, Firma re-fetches the last few days each time it opens, because
// WHOOP can still adjust a day's scores for a day or two.
// (The block from here to WHOOP_HISTORY_END is self-contained, so it can be tested on its own.)
const WHOOP_SYNC_KEY = "whoop_synced";       // when this device last synced (ms)
const WHOOP_HISTORY_KEY = "whoop_history";   // what the last full import brought in, for the Account screen
const whoopPause = ms => new Promise(r => setTimeout(r, ms));

// One WHOOP list, every page of it. Pauses between pages to stay under WHOOP's 100 requests a
// minute, and retries a failed page twice before giving up.
async function whoopAll(path, start, onCount) {
  const records = [];
  let next = null;
  do {
    const q = new URLSearchParams({ limit: "25" });
    if (start) q.set("start", start);
    if (next) q.set("nextToken", next);
    let page = null;
    for (let attempt = 0; attempt < 3 && !page; attempt++) {
      if (attempt) await whoopPause(attempt * 4000);
      const token = await getWhoopToken();
      if (!token) throw new Error("whoop-signed-out");
      page = await whoopApi(path + "?" + q, token);
      if (page && !Array.isArray(page.records)) page = null;
    }
    if (!page) throw new Error("whoop-fetch-failed " + path);
    records.push(...page.records);
    next = page.next_token || null;
    onCount?.(records.length);
    if (next) await whoopPause(700);
  } while (next);
  return records;
}

// The calendar day a WHOOP record belongs to, in the time zone it was recorded in.
// shiftHours: a WHOOP day ("cycle") starts when you fall asleep, often before midnight, so
// cycles are dated by a point 12 hours after they start: the day you woke up into.
function whoopDate(iso, offset, shiftHours = 0) {
  const m = /^([+-])(\d{2}):?(\d{2})$/.exec(offset || "");
  const mins = m ? (m[1] === "-" ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3])) : -new Date(iso).getTimezoneOffset();
  return new Date(Date.parse(iso) + (mins + shiftHours * 60) * 60000).toISOString().slice(0, 10);
}
const round1 = v => typeof v === "number" ? Math.round(v * 10) / 10 : null;
const kcalOf = kj => typeof kj === "number" ? Math.round(kj / 4.184) : null;

// Turns WHOOP's four lists into one summary per day plus one record per activity
function whoopSummaries(cycles, recoveries, sleeps, workouts) {
  const recByCycle = new Map(recoveries.map(r => [r.cycle_id, r.score]));
  const sleepByCycle = new Map(sleeps.filter(x => !x.nap).map(x => [x.cycle_id, x.score]));
  const days = new Map();
  [...cycles].sort((a, b) => a.start.localeCompare(b.start)).forEach(c => {
    const r = recByCycle.get(c.id), sl = sleepByCycle.get(c.id), st = sl?.stage_summary;
    const asleepMs = st ? st.total_in_bed_time_milli - st.total_awake_time_milli - (st.total_no_data_time_milli || 0) : null;
    const date = whoopDate(c.start, c.timezone_offset, 12);
    days.set(date, {
      date,
      recovery: r?.recovery_score ?? null,
      hrv: round1(r?.hrv_rmssd_milli),
      restingHr: r?.resting_heart_rate ?? null,
      sleepHours: asleepMs != null ? Math.round(asleepMs / 36e4) / 10 : null,
      sleepPerformance: sl?.sleep_performance_percentage ?? null,
      strain: round1(c.score?.strain),
      calories: kcalOf(c.score?.kilojoule),
      cycleId: c.id,
      source: "firma"
    });
  });
  const acts = workouts.map(w => ({
    id: w.id,
    data: {
      date: whoopDate(w.start, w.timezone_offset),
      sport: w.sport_name || null,
      start: w.start,
      minutes: w.end ? Math.round((Date.parse(w.end) - Date.parse(w.start)) / 60000) : null,
      strain: round1(w.score?.strain),
      avgHr: w.score?.average_heart_rate ?? null,
      maxHr: w.score?.max_heart_rate ?? null,
      calories: kcalOf(w.score?.kilojoule),
      distanceKm: typeof w.score?.distance_meter === "number" ? Math.round(w.score.distance_meter / 10) / 100 : null,
      source: "firma"
    }
  }));
  return { days: [...days.values()], acts };
}

// full: fetch everything; otherwise the last 4 days. say(text) reports progress.
async function syncWhoop(full, say = () => {}) {
  const start = full ? null : new Date(Date.now() - 4 * 86400000).toISOString();
  const cycles = await whoopAll("/v2/cycle", start, n => say("Fetching days… " + n));
  const recoveries = await whoopAll("/v2/recovery", start, n => say("Fetching recoveries… " + n + " of about " + cycles.length));
  const sleeps = await whoopAll("/v2/activity/sleep", start, n => say("Fetching sleep… " + n));
  const workouts = await whoopAll("/v2/activity/workout", start, n => say("Fetching WHOOP activities… " + n));
  const { days, acts } = whoopSummaries(cycles, recoveries, sleeps, workouts);
  const writes = [
    ...days.map(d => [doc(userCol("whoop"), d.date), d]),
    ...acts.map(a => [doc(userCol("whoopWorkouts"), a.id), a.data])
  ];
  for (let i = 0; i < writes.length; i += 400) {   // a batch holds up to 500 writes
    say("Saving… " + Math.min(i + 400, writes.length) + " of " + writes.length);
    const batch = writeBatch(db);
    writes.slice(i, i + 400).forEach(([ref, data]) => batch.set(ref, { ...data, savedAt: serverTimestamp() }));
    await batch.commit();
  }
  localStorage.setItem(WHOOP_SYNC_KEY, String(Date.now()));
  return { days: days.length, acts: acts.length, from: days[0]?.date || null };
}
// WHOOP_HISTORY_END

let whoopImporting = false;
window._importWhoopHistory = async function() {
  if (whoopImporting) return;
  whoopImporting = true;
  const msg = () => document.getElementById("whoop-import-msg");
  const say = t => { const m = msg(); if (m) { m.textContent = t; m.classList.remove("err"); } };
  renderAccountSheet();
  say("Starting… this can take a few minutes. Keep Vitruvius open.");
  try {
    const r = await syncWhoop(true, say);
    localStorage.setItem(WHOOP_HISTORY_KEY, JSON.stringify({ ...r, at: Date.now() }));
    whoopImporting = false;
    if (sheetOpen) renderAccountSheet();
    toast("Imported " + r.days + " days of WHOOP history");
  } catch (e) {
    console.error(e);
    whoopImporting = false;
    if (sheetOpen) renderAccountSheet();
    const m = msg();
    if (m) {
      m.classList.add("err");
      m.textContent = e.message === "whoop-signed-out"
        ? "WHOOP signed you out. Connect it again from Firmus\u2019s Overview, then retry."
        : "The import stopped partway. Tap Import again: it picks up safely, nothing is doubled.";
    }
  }
};

// Each time Firma opens: bring the last few days up to date, at most every 3 hours, quietly.
function topUpWhoop() {
  // Only where the person chose Import history, so nobody's WHOOP data is saved without asking
  if (!localStorage.getItem("whoop_access_token") || !localStorage.getItem(WHOOP_HISTORY_KEY) || !navigator.onLine) return;
  if (Date.now() - Number(localStorage.getItem(WHOOP_SYNC_KEY) || 0) < 3 * 3600000) return;
  syncWhoop(false).catch(e => console.error("WHOOP top-up:", e));
}

// ── Navigation ───────────────────────────────────────────────
function showView(name) {
  if (sheetOpen) window._closeSheet();
  shell.viewChanged?.(name);
  document.querySelectorAll(".view").forEach(v => v.classList.toggle("hidden", v.id !== "view-" + name));
  // Phones: the page is a card in the stack (see "Phone: the card stack")
  setCards(phoneQuery.matches, name);
  if (cardsOn) { renderView(name); goCard(VIEWS.indexOf(name)); return; }
  // The statue banner belongs to Home only
  document.body.classList.toggle("atrium-on", name === "dashboard");
  window.scrollTo(0, 0);
  document.querySelectorAll(".nav-btn[data-view]").forEach(b => b.classList.toggle("active", b.dataset.view === name));
  renderView(name);
}

// ── Today (dashboard) ────────────────────────────────────────
// Assisted Pull-Ups: less assistance weight means more strength, so lower is better
const LOWER_IS_BETTER = new Set(["Assisted Pull-Ups"]);

function exTop(ex) {
  const ws = (ex.sets || []).map(s => parseFloat(s.weight) || 0).filter(w => w > 0);
  if (!ws.length) return 0;
  return LOWER_IS_BETTER.has(ex.name) ? Math.min(...ws) : Math.max(...ws);
}

function isBetter(name, a, b) {
  return LOWER_IS_BETTER.has(name) ? a < b : a > b;
}

function workoutVolume(w) {
  return (w.exercises || []).reduce((t, e) =>
    t + (e.sets || []).reduce((u, s) => u + (parseFloat(s.weight) || 0) * (parseInt(s.reps) || 0), 0), 0);
}

// Exercises in this workout that beat every earlier session of the same exercise
function workoutPRs(w) {
  const prs = [];
  for (const ex of (w.exercises || [])) {
    const top = exTop(ex);
    if (!top) continue;
    const earlier = allWorkouts
      .filter(o => o.date < w.date)
      .flatMap(o => (o.exercises || []).filter(e => e.name === ex.name))
      .map(exTop).filter(Boolean);
    if (!earlier.length) continue;
    const best = LOWER_IS_BETTER.has(ex.name) ? Math.min(...earlier) : Math.max(...earlier);
    if (isBetter(ex.name, top, best)) prs.push(ex.name);
  }
  return prs;
}

function workoutName(w) {
  const groups = [...new Set((w.exercises || []).map(e => e.muscleGroup).filter(Boolean))].sort();
  if (groups.length) return groups.join(" · ");
  return w.cardio ? "Cardio" : "Workout";
}

function dateFromStr(d) { return new Date(d + "T12:00:00"); }

function daysBetween(a, b) {
  return Math.round((dateFromStr(b) - dateFromStr(a)) / 86400000);
}

function isoDate(d) {
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}

// Monday–Sunday of the current week (as on the home page and in Utilis), with minutes trained each day
function durationWeek() {
  const today = dateFromStr(todayStr());
  const monday = new Date(today);
  monday.setDate(today.getDate() - (today.getDay() + 6) % 7);
  return ["M", "T", "W", "T", "F", "S", "S"].map((label, i) => {
    const d = new Date(monday);
    d.setDate(monday.getDate() + i);
    const ds = isoDate(d);
    const min = allWorkouts.filter(w => w.date === ds).reduce((t, w) => t + (parseInt(w.durationMin) || 0), 0);
    return { label, min, isToday: ds === todayStr(), isFuture: ds > todayStr() };
  });
}

function sparkline(vals, w, h) {
  if (vals.length < 2) return "";
  const lo = Math.min(...vals), hi = Math.max(...vals), r = (hi - lo) || 1;
  const pts = vals.map((v, i) =>
    (i * w / (vals.length - 1)).toFixed(1) + "," + (h - 2 - (v - lo) / r * (h - 4)).toFixed(1)).join(" ");
  return '<svg class="lift-spark" viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="none" aria-hidden="true">' +
    '<polyline points="' + pts + '"/></svg>';
}

function recoveryTileHTML() {
  const connected = !!localStorage.getItem("whoop_access_token");
  if (!connected) {
    return '<div class="tstat"><div class="tstat-label">Recovery</div>' +
      '<div class="tstat-value">—</div>' +
      '<button class="tstat-link" onclick="window._connectWhoop()">Connect Whoop</button></div>';
  }
  const score = whoopData?.recovery?.records?.[0]?.score?.recovery_score ?? null;
  let color = "var(--text-primary)";
  if (score !== null) color = score >= 67 ? "var(--success)" : score >= 34 ? "#F0B429" : "var(--danger)";
  return '<div class="tstat"><div class="tstat-label">Recovery</div>' +
    '<div class="tstat-value" style="color:' + color + '">' + (score !== null ? Math.round(score) + '<span class="tstat-pct">%</span>' : "—") + '</div>' +
    '<div class="tstat-unit">Whoop</div></div>';
}

// Every set of a workout, grouped by exercise, for the expandable Recent rows
// An exercise's sets, with sets in a row at the same weight written once: "240 × 8, 8, 6".
// Each weight's sets stay together on one line; a long line breaks only between weights.
function groupedSetsHTML(ex) {
  const byReps = !exTop(ex);
  const groups = [];
  (ex.sets || []).forEach(set => {
    const wt = parseFloat(set.weight) || 0, reps = parseInt(set.reps) || 0;
    const last = groups[groups.length - 1];
    if (last && (byReps || last.wt === wt)) last.reps.push(reps);
    else groups.push({ wt, reps: [reps] });
  });
  return groups.map(g => '<span class="detail-group">' + (byReps
    ? '<b>' + g.reps.join(", ") + '</b> reps'
    : '<b>' + g.wt + '</b> × ' + g.reps.join(", ")) + '</span>').join('<span class="detail-sep">·</span>');
}

function workoutDetailHTML(w, prs) {
  // One line per exercise: name, PR, then the sets
  const exHTML = (w.exercises || []).map(ex => {
    const setsText = groupedSetsHTML(ex);
    return '<div class="detail-ex">' +
      '<span class="detail-ex-name">' + esc(ex.name) + '</span>' +
      '<span class="detail-pr">' + (prs.includes(ex.name) ? 'PR' : '') + '</span>' +
      '<span class="detail-sets">' + setsText + '</span>' +
    '</div>';
  }).join("");
  const extras = [];
  if (w.cardio) extras.push('Bike ' + parseInt(w.cardio) + ' min');
  return exHTML +
    (extras.length ? '<div class="detail-extra">' + extras.join(" · ") + '</div>' : '') +
    (w.notes ? '<div class="detail-notes">“' + esc(w.notes) + '”</div>' : '');
}

window._toggleRecent = function(btn) {
  const open = btn.getAttribute("aria-expanded") !== "true";
  btn.setAttribute("aria-expanded", String(open));
  btn.parentElement.classList.toggle("open", open);
  document.getElementById(btn.getAttribute("aria-controls")).hidden = !open;
};

let todayLiftNames = [];

// Lift cards on Today open Progress with that lift selected
window._openLiftProgress = function(i) {
  const name = todayLiftNames[i];
  if (!name) return;
  localStorage.setItem("progress_ex", name);
  showView("progress");
  window.scrollTo(0, 0);
};

// ── Home banner (Atrium) ─────────────────────────────────────
// The day's statue and quote stay still at the top; the numbers sit on a glass card you pull up
// over them. The banner is made once and never redrawn, so it doesn't flicker when Home updates.
let heroEl = null;
const phoneQuery = matchMedia("(max-width: 767px)");
function homeHero() {
  if (heroEl) return heroEl;
  const statue = statueOfDay(), q = morningQuote();
  heroEl = document.createElement("div");
  heroEl.className = "atrium-hero";
  heroEl.style.setProperty("--fx", statue.fx);
  heroEl.style.setProperty("--fy", statue.fy);
  heroEl.innerHTML = '<img src="' + statue.src + '" alt="">' +
    '<div class="hero-text">' +
      '<div class="hero-eyebrow">' + new Date().toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" }).replace(",", " ·") + '</div>' +
      '<div class="hero-quote' + (q.text.length > 90 ? " long" : "") + '">“' + esc(q.text) + '”</div>' +
      '<div class="hero-author">' + esc(q.author) + '</div>' +
    '</div>';
  heroEl.addEventListener("animationend", e => { if (e.target.classList.contains("hero-author")) heroEl.classList.add("settled"); });
  return heroEl;
}

// ── Phone: the card stack ────────────────────────────────────
// On phones every page is a glass card over the day's statue, stacked in bottom-bar order: Home,
// Log, Progress, Weight. Going up the order, the next card comes in from the right over the current
// one; going down, the current card leaves to the right, showing the one beneath as it was left.
// Swiping sideways does the same under the finger. Each card also rests in one of two places: open
// (full screen) or lowered (showing the statue and quote). Home starts lowered; the others open.
// Cards move only sideways or straight up and down: no tilt, no shrink.
const VIEWS = ["dashboard", "log", "progress", "weight"];
const DIM = .45;                                   // how dark a fully covered card gets
const LOWERED = 332;                               // a lowered card's top lands just under the quote
const startY = k => k === 0 ? LOWERED : 0;
const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
let cardsOn = false, idx = 0, busy = null, drag = null, lastDragEnd = 0;
const mainEl = () => document.getElementById("app-main");
const gcards = () => VIEWS.map(v => document.getElementById("view-" + v).parentElement);
const scroller = c => c.querySelector(".view");
const width = () => mainEl().clientWidth;
const startBtn = () => mainEl().querySelector(":scope > .start-btn");

function renderView(name) {
  if (name === "dashboard") renderDashboard();
  else if (name === "log")      renderLog();
  else if (name === "progress") renderProgress();
  else if (name === "weight")   renderWeightView();
}

function applyCard(c, ms) {
  c.style.transition = ms ? "transform " + ms + "ms cubic-bezier(.2, .8, .2, 1)" : "none";
  c.style.transform = "translate(" + c._x + "px, " + c._y + "px)";
}
const place = (c, x, ms) => { c._x = x; applyCard(c, ms); };
const lift = (c, y, ms) => { c._y = y; applyCard(c, ms); };
function dim(c, o, ms) {
  const s = c.querySelector(".shade");
  s.style.transition = ms ? "opacity " + ms + "ms" : "none";
  s.style.opacity = o;
}
// Cards not in use wait just off the right edge rather than being switched off: iPhone Safari is
// slow to draw the frosted blur of a card that has just been switched on, so a card swiped in
// showed its plain dark fill for a moment. Waiting cards are inert, so taps and the keyboard skip them.
const shown = c => !!c._on;
// The solid cover under a card's page: on while the card comes on screen, faded out once it is still
function fill(c, o, ms) {
  const f = c.querySelector(".fill");
  f.style.transition = ms ? "opacity " + ms + "ms ease 80ms" : "none";
  f.style.opacity = o;
}
function show(c) {
  if (!c._on) fill(c, 1, 0);
  // Higher in the order is always on top; Home's Start button sits just above Home
  c._on = true; c.inert = false; c.style.zIndex = 2 + gcards().indexOf(c) * 2;
  if (gcards().indexOf(c) === 0 && startBtn()) startBtn().style.visibility = "";
}
// A waiting card keeps how far it was lowered, for when it is uncovered again.
// It sits past its own left-edge shadow, so none of it shows.
function hide(c) {
  c._on = false; c.inert = true; place(c, width() + 48, 0); dim(c, 0, 0);
  if (gcards().indexOf(c) === 0 && startBtn()) startBtn().style.visibility = "hidden";
}
// A card coming in from the right starts fresh: its usual height, scrolled to the top, up to date.
// A card uncovered from beneath is brought up to date too, but keeps its place.
function fresh(c) {
  const k = gcards().indexOf(c);
  if (shown(c)) return;
  c._y = startY(k); applyCard(c, 0);
  renderView(VIEWS[k]);
  scroller(c).scrollTop = 0;
}
function reveal(c) { if (!shown(c)) renderView(VIEWS[gcards().indexOf(c)]); }

// The quote and the see-through Firma bar follow how far the card on screen is lowered
function chrome(y, ms) {
  const f = Math.max(0, Math.min(1, y / LOWERED));
  if (heroEl) {
    const t = ms ? "opacity " + ms + "ms, transform " + ms + "ms" : "none";
    heroEl.querySelector(".hero-text").style.transition = t;
    heroEl.querySelector("img").style.transition = ms ? "transform " + ms + "ms" : "none";
    heroEl.style.setProperty("--cover", (1 - f).toFixed(3));
  }
  document.documentElement.classList.toggle("peek", f > .05);
}

// Leave exactly one card showing, the page at i, and light its button in the bar
function settle(i) {
  clearTimeout(busy?.timer); busy = null;
  const cs = gcards();
  cs.forEach((c, k) => { if (k !== i) hide(c); });
  show(cs[i]); place(cs[i], 0, 0); dim(cs[i], 0, 0); fill(cs[i], 0, still() ? 0 : 350);
  idx = i;
  chrome(cs[i]._y, still() ? 0 : 250);
  VIEWS.forEach((v, k) => document.getElementById("view-" + v).classList.toggle("hidden", k !== i));
  document.querySelectorAll(".nav-btn[data-view]").forEach(b => b.classList.toggle("active", b.dataset.view === VIEWS[i]));
  shell.viewChanged?.(VIEWS[i]);
}
// Run a move, then settle on page i when it has finished
function animate(ms, i, steps) {
  ms = still() ? 0 : ms;
  steps(ms);
  busy = { timer: setTimeout(() => settle(i), ms + 30), to: i };
}

// The bottom bar (and any button that opens a page): go straight to the page asked for, without
// showing the ones in between. The page itself has already been drawn by showView.
function goCard(to) {
  if (busy) settle(busy.to);
  if (to === idx) { settle(to); return; }
  const cs = gcards(), cur = cs[idx], tgt = cs[to];
  if (to > idx) {
    if (!shown(tgt)) { tgt._y = startY(to); scroller(tgt).scrollTop = 0; }
    show(cur); show(tgt); place(tgt, width(), 0); tgt.getBoundingClientRect();
    animate(380, to, ms => { place(tgt, 0, ms); dim(cur, DIM, ms); });
  } else {
    cs.forEach((c, k) => { if (k !== to && k !== idx) hide(c); });
    show(tgt); show(cur); place(tgt, 0, 0); dim(tgt, DIM, 0); tgt.getBoundingClientRect();
    animate(340, to, ms => { place(cur, width(), ms); dim(tgt, 0, ms); });
  }
}

// ── Dragging: one set of rules for a finger and for a mouse ──
// The first few pixels decide the direction. Sideways moves between cards. Up and down moves the
// card itself while it is lowered, or when it is open, at the top of its page, and pulled down;
// otherwise it scrolls the page inside the card.
function begin(x, y) {
  if (busy) settle(busy.to);
  const c = gcards()[idx];
  drag = { x, y, dx: 0, dy: 0, axis: null, mode: null, y0: c._y, st0: scroller(c).scrollTop, hist: [] };
}
// Returns true when the browser's own scrolling should be held back for this move
function moveTo(x, y, mouse) {
  const d = drag, c = gcards()[idx], sc = scroller(c);
  d.dx = x - d.x; d.dy = y - d.y;
  if (!d.axis) {
    // Before the direction is known, hold back scrolling only where it would fight the card
    const wouldMoveCard = c._y > 0 || (d.st0 <= 0 && d.dy > 0) || (!d.noSide && Math.abs(d.dx) > Math.abs(d.dy));
    if (Math.abs(d.dx) < 8 && Math.abs(d.dy) < 8) return wouldMoveCard;
    d.axis = Math.abs(d.dx) > Math.abs(d.dy) ? "x" : "y";
    // A sideways drag that starts on a row that scrolls sideways itself (the muscle-group pills) is left to it
    if (d.axis === "x" && d.noSide) { drag = null; return false; }
    if (d.axis === "y") d.mode = (c._y > 0 || (d.st0 <= 0 && d.dy > 0)) ? "card" : "scroll";
  }
  d.hist.push([performance.now(), d.axis === "x" ? d.dx : d.dy]); if (d.hist.length > 6) d.hist.shift();
  if (d.axis === "x") { track(d.dx); return true; }
  if (d.mode === "scroll") {
    // A finger scrolls the page natively; a mouse drag scrolls it by hand
    if (mouse) sc.scrollTop = d.st0 - d.dy;
    return mouse;
  }
  // Moving the card itself. Past open, the same drag carries on scrolling the page inside it;
  // past lowered, it gives a little and no more.
  let ny = d.y0 + d.dy;
  if (ny < 0) { sc.scrollTop = -ny; ny = 0; } else sc.scrollTop = 0;
  if (ny > LOWERED) ny = LOWERED + (ny - LOWERED) * .2;
  lift(c, ny, 0); chrome(ny, 0);
  return true;
}
function finish() {
  const d = drag; drag = null;
  if (!d || !d.axis) return;
  lastDragEnd = performance.now();
  // A finger that crossed a chart on the way leaves its tooltip up: clear it
  if (d.axis === "x" || d.mode === "card") Object.values(window.Chart?.instances || {}).forEach(ch => {
    ch.setActiveElements([]); ch.tooltip?.setActiveElements([], { x: 0, y: 0 }); ch.update("none");
  });
  const h = d.hist;
  // Speed over the last few moves, in px per ms, so a quick flick is enough
  const v = h.length > 1 ? (h[h.length - 1][1] - h[0][1]) / Math.max(1, h[h.length - 1][0] - h[0][0]) : 0;
  const cs = gcards(), W = width(), cur = cs[idx], next = cs[idx + 1], prev = cs[idx - 1];
  if (d.axis === "x") {
    const dx = d.dx;
    if (dx < 0 && next) {
      if (-dx > W * .3 || v < -.4) animate(260, idx + 1, ms => { place(next, 0, ms); dim(cur, DIM, ms); });
      else animate(240, idx, ms => { place(next, W, ms); dim(cur, 0, ms); });
    } else if (dx > 0 && prev) {
      if (dx > W * .3 || v > .4) animate(260, idx - 1, ms => { place(cur, W, ms); dim(prev, 0, ms); });
      else animate(240, idx, ms => { place(cur, 0, ms); dim(prev, DIM, ms); });
    } else animate(240, idx, ms => place(cur, 0, ms));
    return;
  }
  if (d.mode !== "card") return;
  // Settle open or lowered: a flick goes its way, otherwise the nearer place wins
  let to;
  if (scroller(cur).scrollTop > 0) to = 0;
  else if (v > .35) to = LOWERED;
  else if (v < -.35) to = 0;
  else to = cur._y > LOWERED / 2 ? LOWERED : 0;
  animate(300, idx, ms => { lift(cur, to, ms); chrome(to, ms); });
}
// Follow the finger sideways: the next card from the right, or the current card off to the right
function track(dx) {
  const cs = gcards(), W = width(), cur = cs[idx], next = cs[idx + 1], prev = cs[idx - 1];
  if (dx < 0 && next) {
    if (prev) hide(prev);
    fresh(next); show(cur); show(next); place(cur, 0, 0);
    place(next, Math.max(0, W + dx), 0); dim(cur, DIM * Math.min(1, -dx / W), 0);
  } else if (dx > 0 && prev) {
    if (next) hide(next);
    reveal(prev); show(prev); show(cur); place(prev, 0, 0);
    place(cur, dx, 0); dim(prev, DIM * Math.max(0, 1 - dx / W), 0);
  } else {
    // Nothing further this way (Home's right, Weight's left): a little give, then back
    if (next) hide(next); if (prev) hide(prev);
    dim(cur, 0, 0); place(cur, dx * .15, 0);
  }
}
// Is the drag starting on something that scrolls sideways itself?
function sideScroller(t) {
  for (let n = t; n && !n.classList?.contains("view"); n = n.parentElement) {
    if (n.scrollWidth > n.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(n).overflowX)) return true;
  }
  return false;
}

function wireCards() {
  const m = mainEl();
  // A finger: touch events, so a move can hold back the page's own scrolling as it happens (iPhone)
  m.addEventListener("touchstart", e => {
    if (!cardsOn || e.touches.length !== 1 || !e.target.closest(".gcard")) { drag = null; return; }
    begin(e.touches[0].clientX, e.touches[0].clientY);
    drag.noSide = sideScroller(e.target);
  }, { passive: true });
  m.addEventListener("touchmove", e => {
    if (!drag || drag.pointer !== undefined) return;
    if (moveTo(e.touches[0].clientX, e.touches[0].clientY, false) && e.cancelable) e.preventDefault();
  }, { passive: false });
  m.addEventListener("touchend", () => { if (drag && drag.pointer === undefined) finish(); });
  m.addEventListener("touchcancel", () => { if (drag && drag.pointer === undefined) finish(); });
  // A mouse: the same rules, by pointer events
  m.addEventListener("pointerdown", e => {
    if (!cardsOn || e.pointerType !== "mouse" || e.button > 0 || !e.target.closest(".gcard")) return;
    if (e.target.closest("input, textarea, select")) return;
    begin(e.clientX, e.clientY); drag.pointer = e.pointerId; drag.noSide = sideScroller(e.target);
  });
  m.addEventListener("pointermove", e => {
    if (!drag || drag.pointer !== e.pointerId) return;
    if (moveTo(e.clientX, e.clientY, true) && drag?.axis) m.setPointerCapture(e.pointerId);
  });
  m.addEventListener("pointerup", e => { if (drag && drag.pointer === e.pointerId) finish(); });
  // A mouse drag ends in a click on whatever it was let go over: ignore that click
  m.addEventListener("click", e => {
    if (cardsOn && performance.now() - lastDragEnd < 80) { e.stopPropagation(); e.preventDefault(); }
  }, true);
  // The scroll wheel: down opens a lowered card; up at the top of an open page lowers it
  m.addEventListener("wheel", e => {
    if (!cardsOn || !e.target.closest(".gcard") || busy || Math.abs(e.deltaY) < 4) return;
    const c = gcards()[idx], sc = scroller(c);
    if (c._y > 0 && e.deltaY > 0) { e.preventDefault(); animate(300, idx, ms => { lift(c, 0, ms); chrome(0, ms); }); }
    else if (c._y === 0 && sc.scrollTop <= 0 && e.deltaY < 0) { e.preventDefault(); animate(300, idx, ms => { lift(c, LOWERED, ms); chrome(LOWERED, ms); }); }
  }, { passive: false });
}

// Turn the stack on for phones, and off again if the window grows past phone width
function setCards(on, current) {
  if (on === cardsOn) return;
  cardsOn = on;
  clearTimeout(busy?.timer); busy = null; drag = null;
  document.documentElement.classList.toggle("cards-on", on);
  const cs = gcards();
  if (on) {
    idx = Math.max(0, VIEWS.indexOf(current));
    cs.forEach((c, k) => { c._x = 0; c._y = startY(k); c._on = false; c.style.visibility = "visible"; });
    mainEl().prepend(homeHero());
    settle(idx);
  } else {
    cs.forEach(c => { c.removeAttribute("style"); c.inert = false; c._on = false; c.querySelector(".shade").removeAttribute("style"); c.querySelector(".fill").removeAttribute("style"); });
    document.documentElement.classList.remove("peek");
    if (heroEl) { heroEl.style.removeProperty("--cover"); heroEl.remove(); }
  }
}
phoneQuery.addEventListener("change", () => {
  if (!active || !started) return;
  const current = VIEWS.find(v => !document.getElementById("view-" + v).classList.contains("hidden")) || "dashboard";
  const name = cardsOn ? VIEWS[idx] : current;
  setCards(phoneQuery.matches, name);
  showView(name);
});

function renderDashboard() {
  const el = document.getElementById("view-dashboard");
  if (!cardsOn) document.body.classList.add("atrium-on");
  const today = todayStr();

  // Last workout
  const last = allWorkouts.find(w => w.date <= today);
  const daysSince = last ? daysBetween(last.date, today) : null;
  const lastValue = daysSince === null ? "—" : daysSince === 0 ? "Today" : daysSince;
  const lastUnit = daysSince === null ? "no workouts yet" : daysSince === 0 ? "keep it going" : daysSince === 1 ? "day ago" : "days ago";

  // Weekly duration
  const week = durationWeek();
  const weekMin = week.reduce((t, d) => t + d.min, 0);
  const maxMin = Math.max(60, ...week.map(d => d.min));
  const barsHTML = week.map(d => {
    const h = d.min > 0 ? Math.max(6, Math.round(d.min / maxMin * 56)) : 3;
    const cls = d.min > 0 ? "on" : d.isFuture ? "future" : "";
    return '<div class="dur-day">' +
      '<div class="dur-min">' + (d.min > 0 ? d.min : "") + '</div>' +
      '<div class="dur-bar ' + cls + '" style="height:' + h + 'px"></div>' +
      '<div class="dur-label' + (d.isToday ? " today" : "") + '">' + d.label + '</div>' +
    '</div>';
  }).join("");

  // Recent workouts: each row expands to show every set
  const recentHTML = allWorkouts.slice(0, 3).map((w, i) => {
    const d = dateFromStr(w.date);
    const exCount = (w.exercises || []).length;
    const setCount = (w.exercises || []).reduce((t, e) => t + (e.sets || []).length, 0);
    const meta = [d.toLocaleDateString("en-US", { weekday: "short" })];
    if (exCount) meta.push(exCount + (exCount === 1 ? " exercise" : " exercises"), setCount + " sets");
    if (w.durationMin) meta.push(w.durationMin + " min");
    else if (w.cardio) meta.push("bike " + parseInt(w.cardio) + "m");
    const prs = workoutPRs(w);
    const tag = prs.length === 1 ? "PR · " + esc(prs[0]) : prs.length > 1 ? prs.length + " PRs" : "lbs";
    const detailId = "recent-detail-" + i;
    return '<div class="recent-item">' +
      '<button class="recent-row" aria-expanded="false" aria-controls="' + detailId + '" onclick="window._toggleRecent(this)">' +
        '<span class="recent-date">' +
          '<span class="recent-mon">' + d.toLocaleDateString("en-US", { month: "short" }).toUpperCase() + '</span>' +
          '<span class="recent-day">' + d.getDate() + '</span>' +
        '</span>' +
        '<span class="recent-main">' +
          '<span class="recent-name">' + esc(workoutName(w)) + '</span>' +
          '<span class="recent-meta">' + meta.join(" · ") + '</span>' +
        '</span>' +
        '<span class="recent-side">' +
          '<span class="recent-vol">' + Math.round(workoutVolume(w)).toLocaleString("en-US") + '</span>' +
          '<span class="recent-tag' + (prs.length ? " pr" : "") + '">' + tag + '</span>' +
        '</span>' +
        '<svg class="recent-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>' +
      '</button>' +
      '<div class="recent-detail" id="' + detailId + '" hidden>' + workoutDetailHTML(w, prs) + '</div>' +
    '</div>';
  }).join("");

  // Most-logged lifts
  const counts = {};
  allWorkouts.forEach(w => (w.exercises || []).forEach(e => { if (exTop(e)) counts[e.name] = (counts[e.name] || 0) + 1; }));
  todayLiftNames = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([name]) => name);
  const topLifts = todayLiftNames.map((name, i) => {
    const history = [...allWorkouts].reverse()
      .flatMap(w => (w.exercises || []).filter(e => e.name === name))
      .map(exTop).filter(Boolean);
    const recent = history.slice(-8);
    const best = LOWER_IS_BETTER.has(name) ? Math.min(...history) : Math.max(...history);
    return '<button class="lift-tile" onclick="window._openLiftProgress(' + i + ')" aria-label="' + esc(name) + ' progress">' +
      '<span class="lift-name">' + esc(name) + '</span>' +
      '<span class="lift-top">' + recent[recent.length - 1] + '</span>' +
      sparkline(recent, 90, 24) +
      '<span class="lift-best">best ' + best + '</span>' +
    '</button>';
  }).join("");

  const inProgress = !!timerStartedAt();

  // Phones: the statue sits behind every card, so it lives outside Home's page.
  // Wider screens: it is the banner at the top of Home.
  const hero = homeHero();
  if (cardsOn) { if (hero.parentNode !== mainEl()) mainEl().prepend(hero); el.innerHTML = ""; }
  else {
    if (hero.parentNode !== el) { el.innerHTML = ""; el.append(hero); }
    [...el.children].forEach(c => { if (c !== hero) c.remove(); });
  }
  startBtn()?.remove();
  el.insertAdjacentHTML("beforeend",
    '<div class="atrium-card">' +
    '<section class="today-stats">' +
      recoveryTileHTML() +
      '<div class="tstat"><div class="tstat-label">Last workout</div>' +
        '<div class="tstat-value">' + lastValue + '</div><div class="tstat-unit">' + lastUnit + '</div></div>' +
      '<div class="tstat"><div class="tstat-label">This week</div>' +
        '<div class="tstat-value accent">' + weekMin + '</div><div class="tstat-unit">minutes</div></div>' +
    '</section>' +

    '<section class="dur-chart" aria-label="Minutes trained each day this week">' + barsHTML + '</section>' +

    (recentHTML
      ? '<section class="today-section">' +
          '<div class="today-section-head"><span>Recent</span></div>' +
          recentHTML +
        '</section>'
      : '<div class="empty-state"><div class="empty-title">No workouts yet</div>' +
          '<div class="empty-sub">Tap Start workout to log your first one</div></div>') +

    (topLifts
      ? '<section class="today-section">' +
          '<div class="today-section-head"><span>Most-logged lifts · last 8 sessions</span></div>' +
          '<div class="lift-tiles">' + topLifts + '</div>' +
        '</section>'
      : '') +
    '</div>' +

    '<button class="start-btn" onclick="' + (inProgress ? "window._nav('log')" : "window._openSheet()") + '">' +
      (inProgress ? "Resume workout" : "Start workout") +
    '</button>');
  // Phones: the Start button floats over the bottom of the Home card rather than moving with it
  if (cardsOn) {
    const btn = el.querySelector(".start-btn");
    mainEl().append(btn);
    if (!shown(gcards()[0])) btn.style.visibility = "hidden";
  }
}

// ── Custom exercises ─────────────────────────────────────────
// Each person's own additions, kept as a list on their users/{uid} document and merged into
// the built-in library (EXERCISES) for this session. Removing one keeps past workouts as they are.
let customExercises = [];
let customFormOpen = false;

function watchCustomExercises() {
  return watch(doc(db, "users", currentUser.uid), snap => {
    // Skip anything that isn't already a clean name (e.g. written by an older version or by hand)
    customExercises = (snap.data()?.customExercises || [])
      .filter(c => typeof c?.name === "string" && c.name && cleanExerciseName(c.name) === c.name);
    // Drop any removed on another device, then add the rest
    Object.keys(EXERCISES).forEach(g => {
      EXERCISES[g] = EXERCISES[g].filter(e => !e.custom || customExercises.some(c => c.name === e.name && c.muscleGroup === g));
    });
    customExercises.forEach(addToLibrary);
  }).catch(() => {});                                    // the built-in exercises still work without them
}

function addToLibrary(c) {
  const list = EXERCISES[c.muscleGroup] || (EXERCISES[c.muscleGroup] = []);
  if (!list.some(e => e.name === c.name)) list.push({ name: c.name, weighted: c.weighted !== false, cues: [], custom: true });
}

// Names end up inside onclick="…('name')" strings. The browser decodes HTML entities such as
// &#39; in attributes before running them, so & is removed along with quotes, backslashes and
// angle brackets (a typed apostrophe becomes a curly one, "&" becomes "and").
function cleanExerciseName(raw) {
  return raw.replace(/'/g, "’").replace(/&/g, " and ").replace(/["\\<>]/g, "").replace(/\s+/g, " ").trim();
}

function customFormHTML() {
  return '<div class="cx-form">' +
    '<div class="section-title">New exercise</div>' +
    '<label class="input-label" for="cx-name">Name</label>' +
    '<input class="input-field" id="cx-name" maxlength="40" placeholder="e.g. Romanian Deadlift" autocomplete="off">' +
    '<label class="input-label" for="cx-group">Muscle group</label>' +
    '<select class="input-field cx-select" id="cx-group">' +
      Object.keys(EXERCISES).map(g => '<option' + (g === activeLogGroup ? " selected" : "") + '>' + esc(g) + '</option>').join("") +
    '</select>' +
    '<label class="cx-check"><input type="checkbox" id="cx-weighted" checked> Uses weight (lbs)</label>' +
    '<div class="cx-hint">Untick for bodyweight moves like crunches — those track reps only.</div>' +
    '<div class="auth-msg" id="cx-msg" role="alert"></div>' +
    '<div class="cx-actions">' +
      '<button class="btn-secondary" onclick="window._toggleCustomForm()">Cancel</button>' +
      '<button class="btn-primary" onclick="window._addCustomExercise()">Add exercise</button>' +
    '</div>' +
  '</div>';
}

window._toggleCustomForm = function() {
  customFormOpen = !customFormOpen;
  renderSheetContent();
  if (customFormOpen) document.getElementById("cx-name")?.focus();
};

window._addCustomExercise = function() {
  const name = cleanExerciseName(document.getElementById("cx-name").value);
  const group = document.getElementById("cx-group").value;
  const weighted = document.getElementById("cx-weighted").checked;
  const msg = document.getElementById("cx-msg");
  if (!name) { msg.textContent = "Give it a name."; return; }
  if (Object.values(EXERCISES).flat().some(e => e.name.toLowerCase() === name.toLowerCase())) {
    msg.textContent = "There's already an exercise called that.";
    return;
  }
  const entry = { name, muscleGroup: group, weighted };
  customExercises.push(entry);
  addToLibrary(entry);
  setDoc(doc(db, "users", currentUser.uid), { customExercises: arrayUnion(entry) }, { merge: true })
    .catch(e => { console.error(e); toast("Couldn't save that exercise to the server"); });
  customFormOpen = false;
  activeLogGroup = group;
  if (!logState.exercises[name]) window._sheetToggleEx(name, group);
  renderSheetContent();
  toast("Added " + name);
};

window._removeCustomExercise = function(name) {
  const entry = customExercises.find(c => c.name === name);
  if (!entry) return;
  if (!confirm("Remove “" + name + "” from your exercise list? Past workouts that used it stay as they are.")) return;
  customExercises = customExercises.filter(c => c !== entry);
  const list = EXERCISES[entry.muscleGroup] || [];
  const i = list.findIndex(e => e.name === name);
  if (i >= 0) list.splice(i, 1);
  setDoc(doc(db, "users", currentUser.uid), { customExercises: arrayRemove(entry) }, { merge: true })
    .catch(e => { console.error(e); toast("Couldn't update the server"); });
  renderSheetContent();
};

// ── Exercise picker sheet ────────────────────────────────────
// The Log dial presses in, then opens the exercise picker. Tapped while the card is pulled down,
// the card first rises back to full screen.
window._logDial = function(dial) {
  if (dial.classList.contains("pressed")) return;
  dial.classList.add("pressed");
  setTimeout(() => {
    dial.classList.remove("pressed");
    const c = cardsOn ? gcards()[idx] : null, lowered = !!c && c._y > 0;
    if (lowered) animate(300, idx, ms => { lift(c, 0, ms); chrome(0, ms); });
    setTimeout(() => window._openSheet(), lowered && !still() ? 320 : 0);
  }, still() ? 0 : 180);
};

window._openSheet = function() {
  sheetOpen = true;
  // A fresh workout starts today; an in-progress one keeps its date
  if (!hasWorkInProgress()) logState.date = todayStr();
  document.getElementById("workout-sheet").classList.remove("hidden");
  renderSheetContent();
};

window._closeSheet = function() {
  sheetOpen = false;
  customFormOpen = false;
  document.getElementById("workout-sheet").classList.add("hidden");
  document.getElementById("sheet-content").innerHTML = "";
};

// Close the picker and go to the Log screen
window._sheetContinue = function() {
  window._closeSheet();
  showView("log");
};

function hasWorkInProgress() {
  return Object.keys(logState.exercises).length > 0 || !!logState.cardio;
}

function sheetFooterLabel() {
  const n = Object.keys(logState.exercises).length;
  if (!hasWorkInProgress()) return "Pick at least one exercise";
  return n ? "Continue · " + n + (n === 1 ? " exercise" : " exercises") : "Continue";
}

function renderSheetContent() {
  const el = document.getElementById("sheet-content");
  const groups = Object.keys(EXERCISES);
  const bikeAdded = !!logState.cardio;

  const scrollHTML =
    '<div class="sheet-header">' +
      '<div>' +
        '<div class="sheet-title">Pick exercises</div>' +
        '<div class="sheet-sub">' + esc(formatDate(logState.date)) + ' <span class="timer-slot">' + timerChipHTML() + '</span></div>' +
      '</div>' +
      '<button class="modal-close" onclick="window._closeSheet()" aria-label="Close">&#x2715;</button>' +
    '</div>' +

    '<div class="muscle-tabs" id="sheet-log-tabs">' +
      groups.map(g => {
        const cnt = Object.keys(logState.exercises).filter(n => (EXERCISES[g] || []).find(e => e.name === n)).length;
        return '<button class="muscle-tab ' + (g === activeLogGroup ? "active" : "") +
          '" onclick="window._logTab(\'' + g + '\')">' + esc(g) +
          (cnt ? ' <span style="opacity:.7">(' + cnt + ')</span>' : '') + '</button>';
      }).join("") +
    '</div>' +

    '<div class="exercises-list" id="log-ex-list">' + renderSheetExList(activeLogGroup) + '</div>' +

    (customFormOpen
      ? customFormHTML()
      : '<button class="add-ex-btn" onclick="window._toggleCustomForm()">+ Custom exercise</button>') +

    '<div class="cardio-section">' +
      '<div class="section-title">Cardio</div>' +
      (bikeAdded
        ? '<div class="sheet-bike-row">' +
            '<span class="sheet-bike-name">Bike</span>' +
            '<input type="number" class="input-field cardio-input" min="0" placeholder="0" value="' + esc(String(logState.cardio || "")) + '" onchange="window._setCardio(this.value, false)">' +
            '<span class="cardio-unit">min</span>' +
            '<button class="btn-sheet-remove" onclick="window._setCardio(\'\', true)">Remove</button>' +
          '</div>'
        : '<button class="btn-sheet-add" style="width:100%;padding:10px;display:block;text-align:center" onclick="window._setCardio(\'30\', true)">+ Add Bike</button>') +
    '</div>';

  el.innerHTML =
    '<div class="sheet-scroll">' + scrollHTML + '</div>' +
    '<div class="sheet-footer">' +
      '<button class="btn-primary save-btn" id="sheet-continue" onclick="window._sheetContinue()"' +
        (hasWorkInProgress() ? '' : ' disabled') + '>' + sheetFooterLabel() + '</button>' +
    '</div>';
}

function renderSheetExList(group) {
  return (EXERCISES[group] || []).map(ex => {
    const sel = !!logState.exercises[ex.name];
    return '<div class="sheet-ex-row ' + (sel ? "selected" : "") + '">' +
      '<span class="sheet-ex-name">' + esc(ex.name) + (ex.custom ? ' <span class="cx-tag">custom</span>' : '') + '</span>' +
      (ex.custom ? '<button class="cx-remove" aria-label="Remove ' + esc(ex.name) + ' from your exercises" onclick="window._removeCustomExercise(\'' + ex.name + '\')">&#x2715;</button>' : '') +
      '<button class="' + (sel ? "btn-sheet-remove" : "btn-sheet-add") + '" ' +
        'onclick="window._sheetToggleEx(\'' + ex.name + '\',\'' + group + '\')">' +
        (sel ? '✓ Added' : '+ Add') +
      '</button>' +
    '</div>';
  }).join("");
}

window._logTab = function(group) {
  activeLogGroup = group;
  document.querySelectorAll("#sheet-log-tabs .muscle-tab").forEach(t =>
    t.classList.toggle("active", t.textContent.trim().startsWith(group)));
  document.getElementById("log-ex-list").innerHTML = renderSheetExList(group);
};

window._setCardio = function(val, rerender) {
  logState.cardio = val;
  syncTimer();
  if (rerender) renderSheetContent();
};

window._sheetToggleEx = function(exName, group) {
  if (logState.exercises[exName]) {
    delete logState.exercises[exName];
    if (activeEx === exName) activeEx = null;
  } else {
    logState.exercises[exName] = newExerciseSets(exName, group);
  }
  syncTimer();
  document.getElementById("log-ex-list").innerHTML = renderSheetExList(group);
  const groups = Object.keys(EXERCISES);
  document.querySelectorAll("#sheet-log-tabs .muscle-tab").forEach((tab, i) => {
    const g = groups[i];
    const cnt = Object.keys(logState.exercises).filter(n => (EXERCISES[g] || []).find(e => e.name === n)).length;
    tab.innerHTML = esc(g) + (cnt ? ' <span style="opacity:.7">(' + cnt + ')</span>' : '');
  });
  const btn = document.getElementById("sheet-continue");
  if (btn) { btn.textContent = sheetFooterLabel(); btn.disabled = !hasWorkInProgress(); }
};

// ── Log (workout in progress) ────────────────────────────────
let activeEx = null;          // exercise whose set table is open
let finishArmedUntil = 0;     // Finish needs a second tap within 3s

// Most recent earlier session of an exercise, for "Last time" and the Prev column
function lastSessionOf(exName, beforeDate, excludeId) {
  for (const w of allWorkouts) {
    if (w.id === excludeId || w.date > beforeDate) continue;
    const ex = (w.exercises || []).find(e => e.name === exName && e.sets?.length);
    if (ex) return { date: w.date, ex };
  }
  return null;
}

function shortDate(d) {
  const dt = dateFromStr(d);
  const opts = { month: "short", day: "numeric" };
  if (dt.getFullYear() !== new Date().getFullYear()) opts.year = "numeric";
  return dt.toLocaleDateString("en-US", opts);
}

// "155 × 8, 7, 6, 3" when the weight is the same every set, otherwise "155×8, 160×6"
function setsSummary(sets) {
  const ss = sets.filter(s => (parseInt(s.reps) || 0) > 0);
  if (!ss.length) return "—";
  const ws = [...new Set(ss.map(s => parseFloat(s.weight) || 0))];
  if (ws.length === 1) return (ws[0] ? ws[0] + " × " : "") + ss.map(s => parseInt(s.reps)).join(", ") + (ws[0] ? "" : " reps");
  return ss.map(s => (parseFloat(s.weight) || 0) + "×" + parseInt(s.reps)).join(", ");
}

function setCounts(s) { return (parseInt(s.reps) || 0) > 0 || s.done; }

function exerciseComplete(sets) { return sets.length > 0 && sets.every(s => s.done); }

function logDisplayName() {
  return workoutName({ exercises: Object.values(logState.exercises).map(sets => ({ muscleGroup: sets[0]?.muscleGroup })), cardio: logState.cardio });
}

function currentActiveEx() {
  const names = Object.keys(logState.exercises);
  if (activeEx && logState.exercises[activeEx]) return activeEx;
  return names.find(n => !exerciseComplete(logState.exercises[n])) || names[0] || null;
}

function logStatsHTML() {
  let done = 0, total = 0, exDone = 0, exTotal = 0, prs = 0;
  for (const [name, sets] of Object.entries(logState.exercises)) {
    total += sets.length;
    const doneSets = sets.filter(s => s.done);
    done += doneSets.length;
    exTotal++;
    if (exerciseComplete(sets)) exDone++;
    if (liftIsPR(name, doneSets)) prs++;
  }
  // The same look as the Weight and Progress numbers: no box, equal columns, thin dividers
  return '<div class="tstat"><div class="tstat-label">Sets</div><div class="tstat-value">' + done + '<span class="lstat-of">/' + total + '</span></div><div class="tstat-unit">done</div></div>' +
    '<div class="tstat"><div class="tstat-label">Exercises</div><div class="tstat-value">' + exDone + '<span class="lstat-of">/' + exTotal + '</span></div><div class="tstat-unit">done</div></div>' +
    '<div class="tstat"><div class="tstat-label">PRs</div><div class="tstat-value accent">' + prs + '</div><div class="tstat-unit">' + (prs === 1 ? "new record" : "new records") + '</div></div>';
}

// True if these sets beat every earlier session of the exercise
function liftIsPR(name, sets) {
  const top = exTop({ name, sets });
  if (!top) return false;
  const earlier = allWorkouts
    .filter(w => w.date <= logState.date)
    .flatMap(w => (w.exercises || []).filter(e => e.name === name))
    .map(exTop).filter(Boolean);
  if (!earlier.length) return false;
  const best = LOWER_IS_BETTER.has(name) ? Math.min(...earlier) : Math.max(...earlier);
  return isBetter(name, top, best);
}

function renderLog() {
  const el = document.getElementById("view-log");

  if (!hasWorkInProgress()) {
    // The welcome screen's dial starts a workout. It comes first, so it stays in view when the
    // card is pulled down to show the statue; only the words under it go out of sight.
    el.innerHTML =
      '<div class="log-empty">' +
        '<button class="log-dial" onclick="window._logDial(this)" aria-label="Start workout">' + dialFace() +
          '<span class="welcome-dial-text"><span class="welcome-go">Let\'s go.</span><span class="log-dial-tap">Start workout</span></span>' +
        '</button>' +
        '<div class="log-empty-title">No workout in progress</div>' +
        '<div class="log-empty-sub">Pick your exercises and the clock starts on the first one.</div>' +
      '</div>';
    return;
  }

  const names = Object.keys(logState.exercises);
  const active = currentActiveEx();

  el.innerHTML =
    '<header class="log-head">' +
      '<div class="log-head-main">' +
        '<div class="log-head-name">' + esc(logDisplayName()) + '</div>' +
        '<span class="timer-slot">' + timerChipHTML() + '</span>' +
        // The workout's day: reads "Today" and opens the date picker when tapped, as on the Weight tab
        '<label class="bw-date-link log-date-link"><span id="log-date-text">' + esc(weighInWhen(logState.date)) + '</span>' +
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>' +
          '<input type="date" id="log-date" value="' + esc(logState.date) + '" max="' + todayStr() + '" aria-label="Workout date"' +
            ' onclick="try { this.showPicker(); } catch (e) {}"></label>' +
      '</div>' +
      '<button class="finish-btn" id="finish-top" onclick="window._finishWorkout(this)">Finish</button>' +
    '</header>' +

    '<section class="today-stats log-tstats" id="log-stats">' + logStatsHTML() + '</section>' +

    '<div class="log-exercises">' +
      // Finished exercises drop to the bottom, below the ones still to do
      [...names.filter(n => !exerciseComplete(logState.exercises[n])), ...names.filter(n => exerciseComplete(logState.exercises[n]))]
        .map(n => n === active ? activeCardHTML(n) : compactRowHTML(n)).join("") +
    '</div>' +

    '<button class="add-ex-btn" onclick="window._openSheet()">+ Add exercise</button>' +

    '<div class="cardio-section" id="cardio-box">' + cardioBoxHTML() + '</div>' +


    '<button class="btn-primary save-btn" onclick="window._finishWorkout(this)">Finish workout</button>';

  document.getElementById("log-date").addEventListener("change", e => {
    if (!e.target.value || e.target.value > todayStr()) e.target.value = todayStr();
    logState.date = e.target.value; saveDraft();
    document.getElementById("log-date-text").textContent = weighInWhen(logState.date);
  });
}

function activeCardHTML(name) {
  const sets = logState.exercises[name];
  const id = safeId(name);
  const lib = Object.values(EXERCISES).flat().find(e => e.name === name);
  const last = lastSessionOf(name, logState.date);
  const nextIdx = sets.findIndex(s => !s.done);

  const rows = sets.map((s, i) => {
    const prev = last?.ex.sets[i];
    const prevText = prev ? (parseFloat(prev.weight) || 0) + " × " + (parseInt(prev.reps) || 0) : "—";
    return '<div class="set-row2' + (s.done ? " done" : i === nextIdx ? " next" : "") + '">' +
      '<span class="set-n">' + (i + 1) + '</span>' +
      '<span class="set-prev">' + prevText + '</span>' +
      '<input type="number" inputmode="decimal" class="set-in" aria-label="Weight, set ' + (i + 1) + '" placeholder="—" value="' + esc(s.weight) + '"' +
        ' onchange="window._updSet(\'' + name + '\',' + i + ',\'weight\',this.value)">' +
      '<input type="number" inputmode="numeric" class="set-in" aria-label="Reps, set ' + (i + 1) + '" placeholder="' + (prev ? parseInt(prev.reps) || "—" : "—") + '" value="' + esc(s.reps) + '"' +
        ' onchange="window._updSet(\'' + name + '\',' + i + ',\'reps\',this.value)">' +
      '<button class="set-check' + (s.done ? " on" : "") + '" aria-label="' + (s.done ? "Mark set " + (i + 1) + " not done" : "Complete set " + (i + 1)) + '"' +
        ' onclick="window._toggleSetDone(\'' + name + '\',' + i + ')">' +
        '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M5 12l5 5 9-10"/></svg>' +
      '</button>' +
    '</div>';
  }).join("");

  return '<section class="ex-card" id="exrow_' + id + '">' +
    '<div class="ex-card-head">' +
      '<div class="ex-card-title">' +
        '<div class="ex-card-name">' + esc(name) + '<span class="pr-slot" id="pr_' + id + '">' + (liftIsPR(name, sets.filter(s => s.done)) ? '<span class="ex-pr">PR</span>' : '') + '</span></div>' +
        '<div class="ex-card-last">' + (last ? "Last time · " + shortDate(last.date) + " · " + setsSummary(last.ex.sets) : "First time logging this") + '</div>' +
      '</div>' +
      (lib?.cues?.length ? '<button class="form-cues-btn" onclick="window._toggleCues(\'' + id + '\')">Form</button>' : '') +
    '</div>' +
    '<div class="form-cues-inline hidden" id="cues_' + id + '">' +
      (lib?.cues || []).map(c => '<div class="form-cue-inline"><span class="cue-dot-sm"></span>' + esc(c) + '</div>').join("") +
    '</div>' +
    '<div class="set-row2 head"><span>Set</span><span>Prev</span><span>Lbs</span><span>Reps</span><span></span></div>' +
    rows +
    '<div class="ex-card-actions">' +
      '<button class="link-btn" onclick="window._addSet(\'' + name + '\')">+ Add set</button>' +
      (sets.length > 1 ? '<button class="link-btn muted" onclick="window._rmSet(\'' + name + '\',' + (sets.length - 1) + ')">Remove last set</button>' : '') +
      '<button class="link-btn muted" onclick="window._removeEx(\'' + name + '\')">Remove exercise</button>' +
    '</div>' +
    (nextIdx >= 0
      ? '<button class="btn-primary log-set-btn" onclick="window._toggleSetDone(\'' + name + '\',' + nextIdx + ')">Log set ' + (nextIdx + 1) + '</button>'
      : '') +
  '</section>';
}

function compactRowHTML(name) {
  const sets = logState.exercises[name];
  const complete = exerciseComplete(sets);
  const doneCount = sets.filter(s => s.done).length;
  const last = lastSessionOf(name, logState.date);
  const meta = complete
    ? setsSummary(sets)
    : last ? "Last time · " + setsSummary(last.ex.sets) : "First time logging this";
  return '<button class="ex-compact' + (complete ? " complete" : "") + '" onclick="window._setActiveEx(\'' + name + '\')">' +
    '<span class="ex-compact-dot">' + (complete ? '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M5 12l5 5 9-10"/></svg>' : '') + '</span>' +
    '<span class="ex-compact-main"><span class="ex-compact-name">' + esc(name) + '</span><span class="ex-compact-meta">' + esc(meta) + '</span></span>' +
    '<span class="ex-compact-count">' + doneCount + '/' + sets.length + '</span>' +
  '</button>';
}

window._toggleCues = function(id) {
  const el = document.getElementById("cues_" + id);
  if (el) el.classList.toggle("hidden");
};

window._setActiveEx = function(name) {
  activeEx = name;
  renderLog();
};

// Start with as many sets as last time, at last time's weights; reps are left to fill in
function newExerciseSets(exName, group) {
  const last = lastSessionOf(exName, logState.date);
  if (!last) return [{ weight: "", reps: "", muscleGroup: group, done: false }];
  return last.ex.sets.map(s => ({ weight: String(s.weight ?? ""), reps: "", muscleGroup: group, done: false }));
}

// Typing doesn't re-render (that would steal focus); only the stats strip and PR badge refresh
window._updSet = function(exName, i, field, val) {
  const sets = logState.exercises[exName];
  if (!sets?.[i]) return;
  sets[i][field] = val;
  saveDraft();
  const stats = document.getElementById("log-stats");
  if (stats) stats.innerHTML = logStatsHTML();
  const pr = document.getElementById("pr_" + safeId(exName));
  if (pr) pr.innerHTML = liftIsPR(exName, sets.filter(s => s.done)) ? '<span class="ex-pr">PR</span>' : '';
};

// Marks a set done (filling reps from last time if left blank) or un-marks it.
// When the exercise is finished, the next unfinished one opens.
window._toggleSetDone = function(exName, i) {
  const sets = logState.exercises[exName];
  if (!sets?.[i]) return;
  const s = sets[i];
  if (!s.done && !(parseInt(s.reps) > 0)) {
    const prev = lastSessionOf(exName, logState.date)?.ex.sets[i] || sets[i - 1];
    if (!(parseInt(prev?.reps) > 0)) { toast("Enter reps for set " + (i + 1) + " first"); return; }
    s.reps = String(parseInt(prev.reps));
  }
  s.done = !s.done;
  if (s.done && exerciseComplete(sets)) {
    const next = Object.keys(logState.exercises).find(n => n !== exName && !exerciseComplete(logState.exercises[n]));
    activeEx = next || exName;
  } else {
    activeEx = exName;
  }
  saveDraft();
  renderLog();
};

window._addSet = function(exName) {
  const sets = logState.exercises[exName];
  const prev = sets[sets.length - 1];
  sets.push({ weight: prev.weight, reps: "", muscleGroup: prev.muscleGroup, done: false });
  activeEx = exName;
  saveDraft();
  renderLog();
};

window._rmSet = function(exName, i) {
  const sets = logState.exercises[exName];
  if (sets.length <= 1) return;
  sets.splice(i, 1);
  saveDraft();
  renderLog();
};

window._removeEx = function(exName) {
  delete logState.exercises[exName];
  if (activeEx === exName) activeEx = null;
  syncTimer();
  renderLog();
};

// ── Finish & save ────────────────────────────────────────────
window._finishWorkout = async function(btn) {
  // Two taps to finish, so a stray tap mid-workout can't end it
  if (Date.now() > finishArmedUntil) {
    finishArmedUntil = Date.now() + 3000;
    const label = btn.textContent;
    btn.textContent = "Tap again to finish";
    btn.classList.add("armed");
    setTimeout(() => { if (btn.isConnected) { btn.textContent = label; btn.classList.remove("armed"); } }, 3000);
    return;
  }
  finishArmedUntil = 0;

  // A set counts if it was ticked or has reps entered
  const exercises = Object.entries(logState.exercises).map(([name, sets]) => {
    const libEx = Object.values(EXERCISES).flat().find(e => e.name === name);
    return {
      name,
      muscleGroup: sets[0]?.muscleGroup || "",
      weighted: libEx ? libEx.weighted : true,
      sets: sets.filter(setCounts).map(s => ({ weight: parseFloat(s.weight) || 0, reps: parseInt(s.reps) || 0 }))
    };
  }).filter(e => e.sets.length);

  if (bikeTimer().startedAt) window._bikeStop();
  if (exercises.length === 0 && !logState.cardio) {
    toast("Log at least one set first");
    btn.textContent = "Finish";
    btn.classList.remove("armed");
    return;
  }

  btn.textContent = "Saving…";
  btn.disabled = true;

  // Only timed if logged for today; back-dated entries have no meaningful clock
  const startedAt = timerStartedAt();
  const elapsedMs = startedAt && logState.date === todayStr() ? Date.now() - startedAt : null;
  const durationMin = elapsedMs !== null ? Math.max(1, Math.round(elapsedMs / 60000)) : null;

  try {
    const saved = await saveWorkoutDoc({
      date: logState.date,
      exercises,
      cardio: logState.cardio ? parseInt(logState.cardio) : null,
      notes: logState.notes || "",
      durationMin
    });
    logState = { date: todayStr(), exercises: {}, cardio: "", notes: "" };
    activeEx = null;
    clearTimer();
    clearBikeTimer();
    localStorage.removeItem(DRAFT_KEY);
    showSummary(saved, elapsedMs);
    if (!navigator.onLine) toast("Saved on this phone — it will sync when you're back online");
  } catch (e) {
    console.error(e);
    toast("Error saving — please try again");
    btn.textContent = "Finish";
    btn.disabled = false;
  }
};

// ── The dial (the Log page's Start button) ──
function bezelTicks() {
  const c = 160;
  let minor = "", major = "";
  for (let i = 0; i < 60; i++) {
    const a = i / 60 * Math.PI * 2, sn = Math.sin(a), cs = Math.cos(a);
    const big = i % 5 === 0, r1 = 150, r2 = big ? 134 : 142;
    const seg = "M" + (c + r1 * sn).toFixed(1) + " " + (c - r1 * cs).toFixed(1) +
      "L" + (c + r2 * sn).toFixed(1) + " " + (c - r2 * cs).toFixed(1);
    if (big) major += seg; else minor += seg;
  }
  return { minor, major };
}

// The dial: the orange face inside a ring of bezel ticks, with a marker at the top
function dialFace() {
  const ticks = bezelTicks();
  return '<svg viewBox="0 0 320 320" aria-hidden="true">' +
    '<path d="' + ticks.minor + '" stroke="#3A3E45" stroke-width="2" stroke-linecap="round"/>' +
    '<path d="' + ticks.major + '" stroke="#9A9DA3" stroke-width="2.5" stroke-linecap="round"/>' +
    '<circle cx="160" cy="160" r="124" fill="none" stroke="#23262B" stroke-width="1.5"/>' +
    '<path d="M160 9 L155 1 L165 1 Z" fill="#E08A45"/>' +
    '<circle cx="160" cy="160" r="108" fill="#E08A45"/>' +
  '</svg>';
}

// ── Workout summary ──────────────────────────────────────────
let summaryWorkout = null;

function exVolume(ex) {
  return (ex.sets || []).reduce((t, s) => t + (parseFloat(s.weight) || 0) * (parseInt(s.reps) || 0), 0);
}

// Change against last time, in percent: total weight moved, or total reps when either session had no
// weight on it (bodyweight moves). Null when there's nothing to compare with.
function changePct(ex, prevEx) {
  if (!prevEx) return null;
  const reps = e => (e.sets || []).reduce((t, s) => t + (parseInt(s.reps) || 0), 0);
  let now = exVolume(ex), before = exVolume(prevEx);
  if (!now || !before) { now = reps(ex); before = reps(prevEx); }
  return before ? (now - before) / before * 100 : null;
}
// "+2%", "−4%"; changes under 1% keep a decimal so a small gain doesn't read as none
function pctText(pct) {
  const n = Math.abs(pct);
  if (n < 0.05) return "same";
  return (pct > 0 ? "+" : "−") + (n < 0.95 ? n.toFixed(1) : Math.round(n)) + "%";
}

function showSummary(w, elapsedMs) {
  summaryWorkout = w;
  const el = document.getElementById("summary-screen");
  const statue = statueOfDay();
  const quote = closingQuote();

  const rows = w.exercises.map(ex => {
    const prev = lastSessionOf(ex.name, w.date, w.id);
    return { ex, pct: changePct(ex, prev?.ex) };
  });
  const sets = w.exercises.reduce((t, e) => t + e.sets.length, 0);
  const prs = workoutPRs(w);

  const time = elapsedMs !== null ? formatElapsed(elapsedMs) : w.durationMin ? w.durationMin + "" : "—";
  const stat = (label, value, unit, accent) => '<div class="tstat"><div class="tstat-label">' + label + '</div>' +
    '<div class="tstat-value' + (accent ? " accent" : "") + '">' + value + '</div><div class="tstat-unit">' + unit + '</div></div>';

  // One line per exercise, like an opened workout on Home, plus the change against last time
  const exRows = rows.map((r, i) =>
    '<div class="sum-ex' + (i >= 3 ? " extra" : "") + '">' +
      '<span class="sum-ex-name">' + esc(r.ex.name) + '</span>' +
      '<span class="detail-pr">' + (prs.includes(r.ex.name) ? "PR" : "") + '</span>' +
      '<span class="detail-sets">' + groupedSetsHTML(r.ex) + '</span>' +
      '<div class="sum-ex-delta ' + (r.pct === null || Math.abs(r.pct) < 0.05 ? "" : r.pct > 0 ? "up" : "down") + '">' +
        (r.pct === null ? "new" : pctText(r.pct)) +
      '</div>' +
    '</div>').join("");

  el.innerHTML =
    '<img class="sum-img" src="' + statue.src + '" alt="" style="transform:translateY(' + statue.shift + '%)">' +
    '<div class="sum-scrim"></div>' +
    '<blockquote class="sum-quote">' +
      '<p>“' + esc(quote.text) + '”</p>' +
      '<footer>' + esc(quote.author) + '</footer>' +
    '</blockquote>' +
    '<div class="sum-body">' +
      // Same header as the other tabs: small grey label, then the title
      '<header class="sum-head">' +
        '<div><div class="view-eyebrow"><span class="sum-check">✓</span> Workout complete</div><div class="view-title">' + esc(workoutName(w)) + '</div></div>' +
      '</header>' +
      // Plain numbers, as on Weight, Progress and Log
      '<section class="today-stats sum-tstats">' +
        stat("Time", time, elapsedMs !== null || w.durationMin ? "min" : "not timed") +
        stat("Exercises", w.exercises.length, "completed") +
        stat("Sets", sets, "completed") +
        stat("PRs", prs.length, prs.length === 1 ? "new record" : "new records", true) +
      '</section>' +
      (rows.length
        ? '<section class="sum-exs">' +
            '<div class="sum-exs-head"><span>Exercises</span><span></span><span></span><span>vs last time</span></div>' +
            exRows +
            (rows.length > 3 ? '<button class="link-btn sum-see-all" onclick="this.parentElement.classList.add(\'show-all\');this.remove()">See all ' + rows.length + '</button>' : '') +
          '</section>'
        : '') +
      '<div class="sum-actions">' +
        '<button class="sum-done" onclick="window._closeSummary()">Done</button>' +
      '</div>' +
    '</div>';

  el.classList.remove("hidden", "leaving");
  document.body.classList.add("no-scroll");
}

window._closeSummary = function() {
  const el = document.getElementById("summary-screen");
  shell.go("home");
  el.classList.add("leaving");
  setTimeout(() => {
    el.classList.add("hidden");
    el.classList.remove("leaving");
    el.innerHTML = "";
    document.body.classList.remove("no-scroll");
  }, 500);
};

// ── Progress ─────────────────────────────────────────────────
const PROGRESS_RANGES = { "3M": 3, "6M": 6, "1Y": 12, "All": null };
let progressRange = "All";

// One point per session of an exercise, oldest first. Bodyweight lifts (no weight logged) track reps instead.
function exerciseSessions(name) {
  const sessions = [...allWorkouts].reverse()
    .flatMap(w => (w.exercises || []).filter(e => e.name === name && e.sets?.length).map(ex => ({ date: w.date, ex })));
  const byReps = sessions.every(s => !exTop(s.ex));
  return {
    byReps,
    points: sessions.map(({ date, ex }) => {
      const top = byReps ? Math.max(...ex.sets.map(s => parseInt(s.reps) || 0)) : exTop(ex);
      const topReps = byReps ? top : Math.max(0, ...ex.sets.filter(s => (parseFloat(s.weight) || 0) === top).map(s => parseInt(s.reps) || 0));
      return { date, ex, top, topReps, vol: exVolume(ex) };
    })
  };
}

function progressExerciseNames() {
  const counts = {};
  allWorkouts.forEach(w => (w.exercises || []).forEach(e => { counts[e.name] = (counts[e.name] || 0) + 1; }));
  return counts;
}

function monthYear(d) {
  return dateFromStr(d).toLocaleDateString("en-US", { month: "short", year: "numeric" });
}

function renderProgress() {
  const el = document.getElementById("view-progress");
  const counts = progressExerciseNames();
  const names = Object.keys(counts);

  if (!names.length) {
    el.innerHTML = '<div class="empty-state"><div class="empty-title">No data yet</div>' +
      '<div class="empty-sub">Log a few workouts to see your strength charts</div></div>';
    return;
  }

  let name = localStorage.getItem("progress_ex");
  if (!counts[name]) name = names.sort((a, b) => counts[b] - counts[a])[0];

  const lower = LOWER_IS_BETTER.has(name);
  const { byReps, points: all } = exerciseSessions(name);

  const months = PROGRESS_RANGES[progressRange];
  let points = all;
  if (months) {
    const cut = dateFromStr(todayStr());
    cut.setMonth(cut.getMonth() - months);
    points = all.filter(p => p.date >= isoDate(cut));
  }

  // Exercise picker: a real <select> laid over the pill, grouped by muscle
  const byGroup = {};
  names.forEach(n => {
    const g = Object.entries(EXERCISES).find(([, list]) => list.some(e => e.name === n))?.[0] || "Other";
    (byGroup[g] = byGroup[g] || []).push(n);
  });
  const options = Object.keys(byGroup).sort().map(g =>
    '<optgroup label="' + esc(g) + '">' +
      byGroup[g].sort().map(n => '<option value="' + esc(n) + '"' + (n === name ? " selected" : "") + '>' + esc(n) + '</option>').join("") +
    '</optgroup>').join("");

  const unit = byReps ? "reps" : "lbs";
  const latest = all[all.length - 1];
  const best = lower ? Math.min(...all.map(p => p.top)) : Math.max(...all.map(p => p.top));

  let headline;
  if (points.length) {
    const first = points[0], last = points[points.length - 1];
    const diff = last.top - first.top;
    const improved = lower ? diff < 0 : diff > 0;
    const deltaText = diff === 0 ? "no change" : (diff > 0 ? "▲ " : "▼ ") + Math.abs(diff) + " " + unit + (lower ? " assistance" : "");
    headline =
      '<div class="prog-eyebrow">Latest top set · ' + shortDate(last.date) + '</div>' +
      '<div class="prog-headline">' +
        '<span class="prog-big">' + last.top + '</span>' +
        '<span class="prog-unit">' + (byReps ? "reps" : "lbs × " + last.topReps) + '</span>' +
        '<span class="prog-delta' + (improved ? " up" : "") + '">' + deltaText + '</span>' +
      '</div>' +
      '<div class="prog-since">since ' + monthYear(first.date) + (lower ? " · lower is better" : "") + '</div>';
  } else {
    headline = '<div class="prog-eyebrow">No sessions in this range</div>' +
      '<div class="prog-since">Last logged ' + shortDate(latest.date) + '</div>';
  }

  // Estimated one-rep max (Epley) only makes sense for normal weighted lifts
  const e1rm = !byReps && !lower && latest.topReps > 0 && latest.topReps <= 12
    ? Math.round(latest.top * (1 + latest.topReps / 30)) : null;
  const bestVol = points.length ? Math.max(...points.map(p => p.vol)) : 0;

  el.innerHTML =
    '<header class="prog-head">' +
      '<div class="prog-title">' +
        // The page's name over the lift, as the Weight tab has "Tracking" over "Body Weight"
        '<div class="prog-group">Progress</div>' +
        '<h2 class="prog-name">' + esc(name) + '</h2>' +
      '</div>' +
      '<label class="ex-picker">Change' +
        '<select aria-label="Choose exercise" onchange="window._progressPick(this.value)">' + options + '</select>' +
      '</label>' +
    '</header>' +

    '<section class="prog-top">' + headline + '</section>' +

    (points.length > 1 ? '<div class="prog-chart"><canvas id="prog-chart" aria-label="' + esc(name) + ' top set over time" role="img"></canvas></div>' : '') +

    // The range buttons sit under the chart, as on the Weight tab
    '<div class="range-seg" role="group" aria-label="Time range">' +
      Object.keys(PROGRESS_RANGES).map(r =>
        '<button class="' + (r === progressRange ? "on" : "") + '" aria-pressed="' + (r === progressRange) + '" onclick="window._progressRange(\'' + r + '\')">' + r + '</button>'
      ).join("") +
    '</div>' +

    // The same look as the Weight tab's Start / Lowest / Highest: no boxes, equal columns, thin dividers
    '<section class="today-stats prog-tstats">' +
      '<div class="tstat"><div class="tstat-label">Est. 1RM</div><div class="tstat-value">' + (e1rm ?? "—") + '</div><div class="tstat-unit">' + (e1rm ? "lbs" : "&nbsp;") + '</div></div>' +
      '<div class="tstat"><div class="tstat-label">Sessions</div><div class="tstat-value">' + points.length + '</div><div class="tstat-unit">' + ({ "3M": "3 months", "6M": "6 months", "1Y": "1 year", "All": "all time" })[progressRange] + '</div></div>' +
      '<div class="tstat"><div class="tstat-label">Best vol</div><div class="tstat-value">' + (bestVol ? Math.round(bestVol).toLocaleString("en-US") : "—") + '</div><div class="tstat-unit">' + (bestVol ? "lbs" : "&nbsp;") + '</div></div>' +
      '<div class="tstat"><div class="tstat-label">Best</div><div class="tstat-value accent">' + best + '</div><div class="tstat-unit">' + unit + '</div></div>' +
    '</section>' +

    '<section class="prog-history">' +
      '<div class="today-section-head">History</div>' +
      all.slice(-5).reverse().map(p =>
        '<div class="hist-row">' +
          '<span class="hist-date">' + shortDate(p.date) + '</span>' +
          '<span class="hist-sets">' + esc(setsSummary(p.ex.sets)) + '</span>' +
          '<span class="hist-vol">' + (p.vol ? Math.round(p.vol).toLocaleString("en-US") : "—") + '</span>' +
        '</div>').join("") +
    '</section>';

  if (points.length > 1) drawProgressChart(points, lower, unit);
}

// The chart library is only used on Progress and Weight, so it is fetched the first time one is drawn
export const CHART_URL = "https://cdn.jsdelivr.net/npm/chart.js@4.4.0/dist/chart.umd.min.js";
let chartLoading = null;
function loadChart() {
  return chartLoading ??= new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = CHART_URL;
    s.onload = resolve;
    s.onerror = () => { s.remove(); chartLoading = null; reject(new Error("The chart library didn't load")); };   // next time tries again
    document.head.append(s);
  });
}
// Runs draw once the library is here, if the page still shows the same canvas by then
function withChart(canvas, draw) {
  loadChart().then(() => { if (canvas.isConnected) draw(); }).catch(e => console.error(e));
}

function drawProgressChart(points, lower, unit) {
  const canvas = document.getElementById("prog-chart");
  if (!canvas) return;
  if (!window.Chart) { withChart(canvas, () => drawProgressChart(points, lower, unit)); return; }
  if (progressChart) progressChart.destroy();
  Chart.defaults.font.family = "'IBM Plex Sans', system-ui, sans-serif";

  const ctx = canvas.getContext("2d");
  const fill = ctx.createLinearGradient(0, 0, 0, 180);
  fill.addColorStop(0, "rgba(224,138,69,0.22)");
  fill.addColorStop(1, "rgba(224,138,69,0)");
  const spansYears = points[0].date.slice(0, 4) !== points[points.length - 1].date.slice(0, 4);
  const last = points.length - 1;

  progressChart = new Chart(ctx, {
    type: "line",
    data: {
      labels: points.map(p => dateFromStr(p.date).toLocaleDateString("en-US",
        spansYears ? { month: "short", year: "2-digit" } : { month: "short", day: "numeric" })),
      datasets: [{
        data: points.map(p => p.top),
        borderColor: "#E08A45", backgroundColor: fill,
        fill: "start",
        borderWidth: 2.25, tension: 0.3,
        pointRadius: points.map((_, i) => i === last ? 5 : 0),
        pointHoverRadius: 5,
        pointBackgroundColor: "#0B0C0E", pointBorderColor: "#E08A45", pointBorderWidth: 2.5
      }]
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      interaction: { mode: "index", intersect: false },
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: "#15171A", borderColor: "#2C3036", borderWidth: 1,
          titleColor: "#F2F1EE", bodyColor: "#B4B7BC", padding: 10, displayColors: false,
          callbacks: { label: c => c.parsed.y + " " + unit }
        }
      },
      scales: {
        x: { ticks: { color: "#8B8F96", maxTicksLimit: 4, maxRotation: 0, font: { size: 10 } }, grid: { display: false }, border: { display: false } },
        // Lower-is-better lifts are flipped so the line still rises as you improve
        y: { position: "right", reverse: lower, ticks: { color: "#8B8F96", maxTicksLimit: 4, font: { size: 10 } }, grid: { color: "#1C1F23" }, border: { display: false } }
      }
    }
  });
}

window._progressPick = function(name) {
  localStorage.setItem("progress_ex", name);
  renderProgress();
};

window._progressRange = function(r) {
  progressRange = r;
  renderProgress();
};

// ── Body Weight ──────────────────────────────────────────────
// Layout (Option A, "the trend"): today's weight big at the top with the change over the chosen
// range, a chart you can tap for any weigh-in, the range buttons, start / lowest / highest,
// a − / + logger that starts from the last weight, then one row per month.
// The ranges are the same as Progress (3M, 6M, 1Y, All); they narrow everything below the logger's top.
let weightRange = "All";
let bwDraft = null;   // the weight in the logger, kept while − / + are tapped

// Weigh-ins inside the chosen range, oldest first. allBodyweights lists the newest first, so
// reversing before sorting keeps two weigh-ins on one day in the order they were logged.
function weightsInRange() {
  const sorted = [...allBodyweights].reverse().sort((a, b) => a.date.localeCompare(b.date));
  const months = PROGRESS_RANGES[weightRange];
  if (!months) return sorted;
  const cut = dateFromStr(todayStr());
  cut.setMonth(cut.getMonth() - months);
  return sorted.filter(w => w.date >= isoDate(cut));
}

window._weightRange = function(r) {
  weightRange = r;
  renderWeightView();
};

const oneDp = n => (Math.round(n * 10) / 10).toFixed(1);

// "Today", "Yesterday", or the date
function weighInWhen(d) {
  const ago = daysAgo(d);
  return ago === "Today" || ago === "Yesterday" ? ago : shortDate(d);
}

// One row per month in the range, newest first: the month's average, the change from the
// month before, and how many weigh-ins it had
function monthRowsHTML(list) {
  const byMonth = {};
  list.forEach(w => { (byMonth[w.date.slice(0, 7)] ||= []).push(w.weight); });
  const keys = Object.keys(byMonth).sort().reverse();
  // The month before the range's first one, so its change can be shown too
  const all = [...allBodyweights];
  return keys.map((k, i) => {
    const vals = byMonth[k], avg = vals.reduce((a, b) => a + b, 0) / vals.length;
    let prevVals = byMonth[keys[i + 1]];
    if (!prevVals) {
      const earlier = all.filter(w => w.date.slice(0, 7) < k).map(w => w.date.slice(0, 7)).sort().pop();
      prevVals = earlier ? all.filter(w => w.date.startsWith(earlier)).map(w => w.weight) : null;
    }
    const prev = prevVals ? prevVals.reduce((a, b) => a + b, 0) / prevVals.length : null;
    const ch = prev === null ? null : avg - prev;
    const name = dateFromStr(k + "-01").toLocaleDateString("en-US", { month: "long", year: k.slice(0, 4) === todayStr().slice(0, 4) ? undefined : "numeric" });
    return '<div class="bw-month">' +
      '<span class="bw-month-name">' + name + '</span>' +
      '<span class="bw-month-avg">' + oneDp(avg) + '</span>' +
      '<span class="bw-month-ch' + (ch !== null && ch < 0 ? " down" : "") + '">' +
        (ch === null || Math.abs(ch) < 0.05 ? "" : (ch < 0 ? "▼ " : "▲ ") + oneDp(Math.abs(ch))) + '</span>' +
      '<span class="bw-month-n">' + vals.length + (vals.length === 1 ? " log" : " logs") + '</span>' +
    '</div>';
  }).join("");
}

function renderWeightView() {
  const el = document.getElementById("view-weight");
  const latest = allBodyweights[0];
  const inRange = weightsInRange();
  if (bwDraft === null) bwDraft = latest ? latest.weight : "";

  let hero, chartPart = "", stats = "", months = "";
  if (!latest) {
    hero = '<div class="bw-empty">No weight logged yet. Enter today\'s below.</div>';
  } else {
    let badge = "", sub = "";
    if (inRange.length >= 2) {
      const first = inRange[0], last = inRange[inRange.length - 1];
      const ch = last.weight - first.weight;
      const weeks = daysBetween(first.date, last.date) / 7;
      badge = Math.abs(ch) < 0.05 ? '<span class="bw-badge flat">No change · ' + weightRange + '</span>'
        : '<span class="bw-badge' + (ch < 0 ? "" : " up") + '">' + (ch < 0 ? "▼ " : "▲ ") + oneDp(Math.abs(ch)) + ' lbs · ' + weightRange + '</span>';
      if (weeks >= 1) sub = '<div class="bw-sub">' + oneDp(Math.abs(ch / weeks)) + ' lbs a week ' + (ch < 0 ? "down" : "up") + ' on average, since ' + shortDate(first.date) + '</div>';
    }
    hero =
      '<div class="bw-hero">' +
        '<div><div class="view-eyebrow">' + esc(weighInWhen(latest.date)) + '</div>' +
          '<div class="bw-big">' + latest.weight + '<small>lbs</small></div></div>' +
        badge +
      '</div>' + sub;

    if (inRange.length >= 2) {
      const ws = inRange.map(w => w.weight);
      chartPart = '<div class="bw-chart"><canvas id="bw-chart" role="img" aria-label="Body weight over time. Tap the chart to see a weigh-in."></canvas></div>';
      stats =
        '<section class="today-stats bw-stats">' +
          '<div class="tstat"><div class="tstat-label">Start</div><div class="tstat-value">' + inRange[0].weight + '</div><div class="tstat-unit">' + shortDate(inRange[0].date) + '</div></div>' +
          '<div class="tstat"><div class="tstat-label">Lowest</div><div class="tstat-value">' + Math.min(...ws) + '</div><div class="tstat-unit">lbs</div></div>' +
          '<div class="tstat"><div class="tstat-label">Highest</div><div class="tstat-value">' + Math.max(...ws) + '</div><div class="tstat-unit">lbs</div></div>' +
        '</section>';
    } else if (allBodyweights.length >= 2) {
      chartPart = '<div class="bw-note">Fewer than two weigh-ins in this range. Try a longer one.</div>';
    } else {
      chartPart = '<div class="bw-note">Log a few more weights to see your trend.</div>';
    }
    if (inRange.length) months = '<div class="today-section-head bw-head"><span>By month</span></div><div class="bw-months">' + monthRowsHTML(inRange) + '</div>';
  }

  el.innerHTML =
    '<div class="view-header"><div><div class="view-eyebrow">Tracking</div><h2 class="view-title">Body Weight</h2></div></div>' +
    hero + chartPart +
    (allBodyweights.length >= 2
      ? '<div class="range-seg bw-range" role="group" aria-label="Time range">' +
          Object.keys(PROGRESS_RANGES).map(r =>
            '<button class="' + (r === weightRange ? "on" : "") + '" aria-pressed="' + (r === weightRange) + '" onclick="window._weightRange(\'' + r + '\')">' + r + '</button>'
          ).join("") +
        '</div>'
      : '') +
    stats +
    '<div class="bw-log">' +
      '<div class="bw-stepper">' +
        '<button class="bw-step" aria-label="Down 0.1 lbs" onclick="window._bwStep(-0.1)">−</button>' +
        '<label class="bw-val-wrap"><input id="bw-val" class="bw-val" type="text" inputmode="decimal" placeholder="—" value="' + esc(String(bwDraft)) + '" aria-label="Weight in lbs" oninput="window._bwTyped(this.value)"><small>lbs</small></label>' +
        '<button class="bw-step" aria-label="Up 0.1 lbs" onclick="window._bwStep(0.1)">+</button>' +
      '</div>' +
      '<button class="bw-log-btn" onclick="window._saveBW()">Log</button>' +
    '</div>' +
    // The day being logged: reads "Today" and opens the date picker when tapped (for a missed or
    // corrected day). The real date box sits invisibly on top of the words.
    '<div class="bw-date"><label class="bw-date-link"><span id="bw-date-text">Today</span>' +
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>' +
      '<input type="date" id="bw-date" value="' + todayStr() + '" max="' + todayStr() + '" aria-label="Day to log for"' +
        ' onclick="try { this.showPicker(); } catch (e) {}" onchange="window._bwDate(this)"></label></div>' +
    months;

  if (inRange.length >= 2) renderBWChart(inRange);
}

window._bwStep = function(d) {
  const v = parseFloat(document.getElementById("bw-val").value) || parseFloat(bwDraft) || allBodyweights[0]?.weight || 0;
  bwDraft = oneDp(Math.max(0, v + d));
  document.getElementById("bw-val").value = bwDraft;
};
window._bwTyped = function(v) { bwDraft = v; };
window._bwDate = function(input) {
  if (!input.value || input.value > todayStr()) input.value = todayStr();
  document.getElementById("bw-date-text").textContent = weighInWhen(input.value);
};

// The vertical guide line drawn through the weigh-in being shown
const bwGuide = {
  id: "bwGuide",
  afterDatasetsDraw(chart) {
    const a = chart.tooltip?.getActiveElements?.() || [];
    if (!a.length) return;
    const x = a[0].element.x, { top, bottom } = chart.chartArea, c = chart.ctx;
    c.save(); c.strokeStyle = "rgba(242,241,238,.28)"; c.lineWidth = 1; c.setLineDash([3, 3]);
    c.beginPath(); c.moveTo(x, top); c.lineTo(x, bottom); c.stroke(); c.restore();
  }
};

function renderBWChart(sorted) {
  const ctx = document.getElementById("bw-chart");
  if (!ctx) return;
  if (!window.Chart) { withChart(ctx, () => renderBWChart(sorted)); return; }
  if (weightChart) weightChart.destroy();
  const last = sorted.length - 1;
  weightChart = new Chart(ctx.getContext("2d"), {
    type: "line",
    data: {
      labels: sorted.map(d => shortDate(d.date)),
      datasets: [{ data: sorted.map(d => d.weight),
        borderColor: "#E08A45", borderWidth: 2, tension: 0.35, fill: true,
        backgroundColor: c => {
          const a = c.chart.chartArea; if (!a) return "rgba(224,138,69,0.12)";
          const g = c.chart.ctx.createLinearGradient(0, a.top, 0, a.bottom);
          g.addColorStop(0, "rgba(224,138,69,0.30)"); g.addColorStop(1, "rgba(224,138,69,0)");
          return g;
        },
        // Only the latest weigh-in is marked; tapping shows any of them
        pointRadius: sorted.map((_, i) => i === last ? 4 : 0),
        pointBackgroundColor: "#0B0C0E", pointBorderColor: "#E08A45", pointBorderWidth: 2,
        pointHoverRadius: 5, pointHoverBackgroundColor: "#E08A45", pointHitRadius: 14 }]
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      // Tap (or point) anywhere above a date to see that weigh-in
      interaction: { mode: "index", intersect: false },
      plugins: { legend: { display: false }, tooltip: {
        backgroundColor: "#15171A", borderColor: "#2C3036", borderWidth: 1, displayColors: false,
        titleColor: "#8B8F96", titleFont: { size: 11, weight: "500" }, bodyColor: "#F2F1EE", bodyFont: { size: 15, weight: "600" },
        padding: 10, caretSize: 0,
        callbacks: {
          title: items => dateFromStr(sorted[items[0].dataIndex].date).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric" }),
          label: item => item.parsed.y + " lbs"
        } } },
      scales: {
        x: { ticks: { color: "#8B8F96", maxRotation: 0, autoSkip: true, maxTicksLimit: 4, font: { size: 10 } }, grid: { display: false }, border: { display: false } },
        y: { position: "right", ticks: { color: "#8B8F96", maxTicksLimit: 4, font: { size: 10 } }, grid: { color: "#1C1F23" }, border: { display: false } }
      }
    },
    plugins: [bwGuide]
  });
}

window._saveBW = async function() {
  const val  = document.getElementById("bw-val").value;
  const date = document.getElementById("bw-date").value;
  if (!val || !date || !(parseFloat(val) > 0)) { toast("Enter a weight and date first"); return; }
  const replacing = allBodyweights.some(w => w.date === date);
  try {
    await saveBodyweightDoc(date, val);
    toast(replacing ? "Updated " + weighInWhen(date).replace(/^[TY]/, c => c.toLowerCase()) + "'s weight" : "Weight logged!");
    bwDraft = null;
    renderWeightView();
  } catch (e) {
    toast("Error saving — please try again");
  }
};

// ── Account sheet ────────────────────────────────────────────
let invitesCache = [];
let inviteNotice = null;   // confirmation or error shown under the invite box

window._openAccount = async function() {
  inviteNotice = null;
  sheetOpen = true;
  document.getElementById("workout-sheet").classList.remove("hidden");
  renderAccountSheet();
  if (isAdmin) {
    try {
      const snap = await getDocs(collection(db, "invites"));
      invitesCache = snap.docs.map(d => d.id).sort();
    } catch (e) { invitesCache = []; }
    if (sheetOpen) renderAccountSheet();
  }
};

function whoopHistoryHTML() {
  const h = JSON.parse(localStorage.getItem(WHOOP_HISTORY_KEY) || "null");
  const fmt = d => new Date(d + "T12:00").toLocaleDateString("en-US", { month: "short", year: "numeric" });
  const status = whoopImporting ? ""
    : h ? "Imported " + h.days.toLocaleString() + " days" + (h.from ? " since " + fmt(h.from) : "") + ". New days are added each time Vitruvius opens."
    : "Copies your full WHOOP history (recovery, sleep, strain and activities) into your account, so Utilis can chart it.";
  return '<div class="acct-row"><span>History</span>' +
      '<button class="link-btn" onclick="window._importWhoopHistory()"' + (whoopImporting ? " disabled" : "") + '>' +
      (whoopImporting ? "Importing…" : h ? "Import again" : "Import history") + '</button></div>' +
    '<div class="acct-hint" id="whoop-import-msg" role="status">' + esc(status) + '</div>';
}

function renderAccountSheet() {
  const el = document.getElementById("sheet-content");
  const whoopOn = !!localStorage.getItem("whoop_access_token");
  el.innerHTML =
    '<div class="sheet-scroll">' +
      '<div class="sheet-header">' +
        '<div><div class="sheet-title">Account</div><div class="sheet-sub">' + esc(currentUser?.email || "") + '</div></div>' +
        '<button class="modal-close" onclick="window._closeSheet()" aria-label="Close">&#x2715;</button>' +
      '</div>' +

      '<section class="acct-section">' +
        '<div class="section-title">Your name</div>' +
        '<form class="acct-invite" onsubmit="event.preventDefault();window._saveName()">' +
          '<input class="input-field" id="acct-name" type="text" autocomplete="given-name" maxlength="40" placeholder="Used in your greeting" aria-label="Your name" value="' + esc(shell.name?.() || "") + '">' +
          '<button class="btn-primary" type="submit">Save</button>' +
        '</form>' +
      '</section>' +

      (isAdmin
        ? '<section class="acct-section">' +
            '<div class="section-title">Invite people</div>' +
            '<form class="acct-invite" onsubmit="event.preventDefault();window._addInvite()">' +
              '<input class="input-field" id="invite-email" type="email" placeholder="friend@example.com" aria-label="Email to invite" required>' +
              '<button class="btn-primary" type="submit">Invite</button>' +
            '</form>' +
            (inviteNotice
              ? '<div class="invite-notice' + (inviteNotice.ok ? '' : ' err') + '" role="status">' +
                  '<span>' + esc(inviteNotice.text) + '</span>' +
                  (inviteNotice.ok ? '<button class="link-btn" onclick="window._copyAppLink(this)">Copy link</button>' : '') +
                '</div>'
              : '') +
            '<div class="acct-hint">They sign up in the app with this exact email. Removing an invite cuts off their access.</div>' +
            (invitesCache.length
              ? invitesCache.map((e, i) =>
                  '<div class="acct-row"><span>' + esc(e) + (e === currentUser.email.toLowerCase() ? ' <span class="acct-you">you</span>' : '') + '</span>' +
                  (e === currentUser.email.toLowerCase() ? '' : '<button class="link-btn muted" onclick="window._removeInvite(' + i + ')">Remove</button>') + '</div>').join("")
              : '<div class="acct-hint">No invites yet.</div>') +
          '</section>'
        : '') +

      (whoopOn
        ? '<section class="acct-section"><div class="section-title">Whoop</div>' +
            '<div class="acct-row"><span>Connected on this device</span><button class="link-btn muted" onclick="window._disconnectWhoop();window._openAccount()">Disconnect</button></div>' +
            whoopHistoryHTML() + '</section>'
        : '') +

      '<section class="acct-section">' +
        '<button class="btn-secondary acct-signout" onclick="window._closeSheet();window._signOut()">Sign out</button>' +
      '</section>' +

      '<section class="acct-section">' +
        '<div class="section-title">Delete account</div>' +
        '<div class="acct-hint">Permanently deletes your workouts, weigh-ins, tasks, goals, saved WHOOP history and login. This can\'t be undone.</div>' +
        '<form class="acct-delete" onsubmit="event.preventDefault();window._deleteAccount()">' +
          '<input class="input-field" id="delete-password" type="password" autocomplete="current-password" placeholder="Your password" aria-label="Password to confirm" required>' +
          '<button class="btn-danger" id="delete-btn" type="submit">Delete my account</button>' +
        '</form>' +
        '<div class="auth-msg" id="acct-msg" role="alert"></div>' +
      '</section>' +
      '<a class="acct-privacy" href="privacy.html" target="_blank" rel="noopener">Privacy policy</a>' +
    '</div>';
}

window._saveName = async function() {
  const name = document.getElementById("acct-name").value.trim();
  saveName(name);
  window._closeSheet();
  toast("Name saved");
};

window._addInvite = async function() {
  const input = document.getElementById("invite-email");
  const btn = input.closest("form").querySelector(".btn-primary");
  const email = input.value.trim().toLowerCase();
  if (!email) return;
  if (invitesCache.includes(email)) {
    inviteNotice = { ok: true, text: email + " is already invited." };
    renderAccountSheet();
    return;
  }
  btn.disabled = true;
  btn.textContent = "Inviting…";
  try {
    await setDoc(doc(db, "invites", email), { invitedAt: serverTimestamp() });
    invitesCache = [...invitesCache, email].sort();
    inviteNotice = { ok: true, text: "✓ Invited " + email + ". Send them the app link so they can create an account." };
  } catch (e) {
    console.error(e);
    inviteNotice = { ok: false, text: "Couldn't add that invite. Check your connection and try again." };
  }
  renderAccountSheet();
};

window._copyAppLink = async function(btn) {
  const link = location.origin + location.pathname + "?join";   // opens on Create account
  try {
    await navigator.clipboard.writeText(link);
    btn.textContent = "Copied ✓";
  } catch (e) {
    btn.textContent = link;   // clipboard blocked: show the link so it can be copied by hand
  }
};

window._removeInvite = async function(i) {
  const email = invitesCache[i];
  if (!email) return;
  try {
    await deleteDoc(doc(db, "invites", email));
    invitesCache = invitesCache.filter(e => e !== email);
    renderAccountSheet();
  } catch (e) {
    console.error(e);
    toast("Couldn't remove that invite");
  }
};

window._deleteAccount = async function() {
  const btn = document.getElementById("delete-btn");
  const msg = document.getElementById("acct-msg");
  // Two taps, like Finish, so it can't happen by accident
  if (btn.dataset.armed !== "1") {
    btn.dataset.armed = "1";
    btn.textContent = "Tap again to delete everything";
    setTimeout(() => { if (btn.isConnected) { btn.dataset.armed = ""; btn.textContent = "Delete my account"; } }, 4000);
    return;
  }
  btn.disabled = true;
  btn.textContent = "Deleting…";
  try {
    const password = document.getElementById("delete-password").value;
    await reauthenticateWithCredential(currentUser, EmailAuthProvider.credential(currentUser.email, password));
    for (const col of ["workouts", "bodyweight", "whoop", "whoopWorkouts", "tasks", "routines"]) {
      const snap = await getDocs(userCol(col));
      for (let i = 0; i < snap.docs.length; i += 400) {
        const batch = writeBatch(db);
        snap.docs.slice(i, i + 400).forEach(d => batch.delete(d.ref));
        await batch.commit();
      }
    }
    await deleteDoc(doc(db, "users", currentUser.uid));
    const user = currentUser;
    forgetDevice();
    window._closeSheet();
    await deleteUser(user);
    await wipeOfflineDataAndReload();
  } catch (e) {
    console.error(e);
    btn.disabled = false;
    btn.dataset.armed = "";
    btn.textContent = "Delete my account";
    msg.textContent = authErrorText(e);
  }
};

// ── Starting, showing and hiding the section ─────────────────
window._nav = showView;

// Per-device leftovers from the previous person on this phone
onForget(() => {
  [DRAFT_KEY, TIMER_KEY, BIKE_KEY, "progress_ex", "whoop_access_token", "whoop_refresh_token", "whoop_token_expires", "whoop_state", WHOOP_SYNC_KEY, WHOOP_HISTORY_KEY,
    FULL_KEY + "_workouts", FULL_KEY + "_bodyweight"].forEach(k => localStorage.removeItem(k));
  stopWatching();
  logState = { date: todayStr(), exercises: {}, cardio: "", notes: "" };
  allWorkouts = []; allBodyweights = []; whoopData = null; started = false;
});

// Back from WHOOP's sign-in page: swap the one-time code in the address for access
async function finishWhoopSignIn() {
  const params = new URLSearchParams(location.search), code = params.get("code"), state = params.get("state");
  if (!state?.startsWith("vitruvius-")) return;
  history.replaceState(null, "", location.pathname + location.hash);
  const expected = localStorage.getItem("whoop_state");
  localStorage.removeItem("whoop_state");
  if (!code || state !== expected) { toast("WHOOP wasn't connected. Try again from Firmus's Overview."); return; }
  try {
    const tokens = await exchangeWhoopCode(code);
    if (!tokens?.access_token) throw new Error("no access token");
    storeWhoopTokens(tokens);
    toast("WHOOP connected!");
  } catch (e) { console.error("WHOOP sign-in:", e); toast("WHOOP wasn't connected. Try again from Firmus's Overview."); }
}

// Loads Firma's data once per signed-in session; the section can be opened before it is ready
export async function startFirma() {
  if (started) return;
  loadDraft();
  stopWatching();
  const mine = unwatch;                                  // replaced when someone signs out
  try { await Promise.all([watchCustomExercises(), watchList("workouts", useWorkouts), watchList("bodyweight", useBodyweights)]); }
  catch (e) {
    if (mine !== unwatch) return;
    console.error("Firebase load error:", e);
    loadFailed = true;
    if (active) showLoading();
    return;
  }
  if (mine !== unwatch) return;
  started = true; loadFailed = false;
  if (active) openFirma(waitingFor);
  await finishWhoopSignIn();
  // WHOOP can be slow, so nothing waits for it: Overview fills in Recovery when it arrives
  whoopData = await loadWhoopData();
  if (active && !document.getElementById("view-dashboard").classList.contains("hidden")) renderDashboard();
  topUpWhoop();
}

let waitingFor = "dashboard", loadFailed = false;
function showLoading() {
  document.querySelectorAll(".view").forEach(v => v.classList.toggle("hidden", v.id !== "view-dashboard"));
  document.getElementById("view-dashboard").innerHTML = loadFailed
    ? '<div class="empty-state"><div class="empty-title">Could not load your data</div>' +
      '<div class="empty-sub">Check your connection and try again. If it keeps happening, your invite may have been removed.</div></div>'
    : '<div class="loading">Loading…</div>';
}

export function openFirma(view) {
  active = true;
  waitingFor = VIEWS.includes(view) ? view : "dashboard";
  if (!started) { showLoading(); return; }
  document.querySelector("#view-dashboard > .loading")?.remove();
  showView(waitingFor);
}

export function closeFirma() {
  if (!active) return;
  active = false;
  if (sheetOpen) window._closeSheet();
  setCards(false);
  document.body.classList.remove("atrium-on");
}

export function clearFirma() {
  closeFirma();
  stopWatching();
  started = false;
  document.querySelectorAll(".view").forEach(v => { v.innerHTML = ""; });
  startBtn()?.remove();
}

// For the home page: the workout in progress, if there is one
export function liveWorkout() {
  const since = timerStartedAt();
  if (!since) return null;
  const groups = [...new Set(Object.values(logState.exercises).map(sets => sets[0]?.muscleGroup).filter(Boolean))].sort();
  return { since, name: groups.length ? groups.join(" \u00b7 ") : logState.cardio || bikeTimer().startedAt ? "Cardio" : "Workout" };
}
export { formatElapsed };

document.querySelectorAll(".nav-btn[data-view]").forEach(btn => btn.addEventListener("click", () => { if (started) showView(btn.dataset.view); }));
wireCards();
