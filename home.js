// The Vitruvius home page: the Figure.
// The circle is Firma: this week's workouts against the weekly goal set in Utilis.
// The square is Utilis: today's tasks. Both lines start at the feet and fill in as things get done.
import { query, where, onSnapshot, getDoc, doc }
  from "https://www.gstatic.com/firebasejs/12.12.1/firebase-firestore.js";
import { db, userCol, currentUser, esc, shell, onForget, saveName, askName } from "./core.js?v=5";
import { liveWorkout, formatElapsed } from "./firma.js?v=5";

const el = document.getElementById("home");
const NAME_KEY = "vitruvius_name";
const data = { tasks: null, workouts: null };
let day = "", unsubs = [], visible = false, seen = { c: 0, t: 0 }, shapes = "", leaving = false, failed = false;

// ── Dates (weeks run Monday to Sunday, as in Utilis) ─────────
const ymd = d => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
function weekOf(d) {
  const mon = new Date(d.getFullYear(), d.getMonth(), d.getDate() - (d.getDay() + 6) % 7);
  return { from: ymd(mon), to: ymd(new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + 6)) };
}

// ── Data: read only. Changes from any device arrive within a second or two ──
export function startHome() {
  stopHome();
  const now = new Date(), week = weekOf(now);
  day = ymd(now);
  const watch = (q, use) => unsubs.push(onSnapshot(q, snap => { use(snap.docs.map(d => ({ id: d.id, ...d.data() }))); failed = false; render(); },
    e => { console.error(e); failed = true; render(); }));
  watch(query(userCol("tasks"), where("week", "==", week.from)), rows => { data.tasks = rows.filter(t => !t.deleted); });
  watch(query(userCol("workouts"), where("date", ">=", week.from), where("date", "<=", week.to)), rows => { data.workouts = rows; });
  loadName().catch(e => console.error(e));
}
export function stopHome() {
  unsubs.forEach(u => u()); unsubs = [];
  Object.assign(data, { tasks: null, workouts: null });
  seen = { c: 0, t: 0 }; shapes = ""; failed = false; el.innerHTML = "";
}
// The app can stay open overnight: start again on the new day's tasks
function checkDay() { if (unsubs.length && day !== ymd(new Date())) startHome(); }
document.addEventListener("visibilitychange", () => { if (!document.hidden) { checkDay(); render(); } });

// The greeting's name: saved in the profile, or given at sign-up, or asked for once
async function loadName() {
  const user = currentUser, s = await getDoc(doc(db, "users", user.uid));
  if (currentUser !== user) return;
  const saved = s.exists() ? s.data().name : undefined;
  if (saved !== undefined) setName(saved);
  else if (s.metadata?.fromCache) return;          // offline: the server may know it, so don't ask
  else if (user.displayName) saveName(user.displayName);
  else askName();
}

export const getName = () => localStorage.getItem(NAME_KEY) || "";
export function setName(name) { localStorage.setItem(NAME_KEY, name || ""); render(); }
onForget(() => { localStorage.removeItem(NAME_KEY); stopHome(); });

function now() {
  const tasks = (data.tasks || []).filter(t => t.kind === "day" && t.date === day);
  const goal = (data.tasks || []).find(t => t.kind === "week" && t.link?.app === "firma" && t.link.measure === "workouts" && t.link.target > 0);
  return {
    n: tasks.length, d: tasks.filter(t => t.done).length,
    w: (data.workouts || []).length, g: goal ? Number(goal.link.target) : 0,
    live: liveWorkout()
  };
}

// ── Words ────────────────────────────────────────────────────
const WORDS = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"];
const num = n => WORDS[n] || String(n);
const isEvening = () => { const h = new Date().getHours(); return h >= 18 || h < 4; };
function hello() {
  const h = new Date().getHours(), name = getName();
  return "Good " + (isEvening() ? "evening" : h < 12 ? "morning" : "afternoon") + (name ? ", " + esc(name) : "") + ".";
}
const complete = s => s.g > 0 && s.w >= s.g && s.n > 0 && s.d === s.n;
function firmaSide(s) {
  const left = s.g - s.w, count = s.w + (s.w === 1 ? " workout" : " workouts") + " this week";
  if (s.live) return [esc(s.live.name) + ' in progress, <b data-clock>' + formatElapsed(Date.now() - s.live.since) + '</b>', "Tap to resume"];
  if (!s.g) return [count, "Set a weekly goal in Utilis to draw the circle"];
  if (left < 0) return [num(-left) + " beyond the circle", s.w + " this week, goal " + s.g];
  if (!left) return ["The circle is closed", s.w + " of " + s.g + " this week"];
  if (!s.w) return ["Begin the circle with your first workout", "0 of " + s.g + " this week"];
  return [num(left) + (left === 1 ? " more workout closes the circle" : " more workouts close the circle"), s.w + " of " + s.g + " this week"];
}
function utilisSide(s) {
  const left = s.n - s.d;
  if (!s.n) return ["Add a task to start the square", "Nothing planned today"];
  if (!left) return ["The day is squared", s.d + " of " + s.n + " today"];
  return [num(left) + (left === 1 ? " task squares the day" : " tasks square the day"), s.d + " of " + s.n + " today"];
}

// ── Drawing ──────────────────────────────────────────────────
// Leonardo's proportions: the square touches the crown, fingertips and feet; the circle shares its base
const CIRCLE = "M120 380 A95 95 0 1 1 120.01 380", SQUARE = "M120 380 H198 V222 H42 V380 Z";
const probe = document.createElementNS("http://www.w3.org/2000/svg", "path");
// Small notches where each workout or task ends
function notches(d, n) {
  if (n < 2 || n > 12) return "";
  probe.setAttribute("d", d);
  const len = probe.getTotalLength(); let out = "";
  for (let i = 1; i < n; i++) {
    const a = probe.getPointAtLength(len * i / n - .5), b = probe.getPointAtLength(len * i / n + .5);
    const l = Math.hypot(b.x - a.x, b.y - a.y) || 1, x = (a.x + b.x) / 2, y = (a.y + b.y) / 2;
    const nx = -(b.y - a.y) / l * 2.6, ny = (b.x - a.x) / l * 2.6;
    out += '<path class="vh-notch" d="M' + (x - nx).toFixed(2) + " " + (y - ny).toFixed(2) + "L" + (x + nx).toFixed(2) + " " + (y + ny).toFixed(2) + '"/>';
  }
  return out;
}
// Part of the circle, from a% to b%, starting at the feet and going up the left side
function arc(a, b) {
  const pt = p => { const r = (90 + p * 3.6) * Math.PI / 180; return (120 + 95 * Math.cos(r)).toFixed(2) + " " + (285 + 95 * Math.sin(r)).toFixed(2); };
  return "M" + pt(a) + " A95 95 0 " + (b - a > 50 ? 1 : 0) + " 1 " + pt(b >= 100 ? 99.99 : b);
}
// The line from the feet to p%, animated from where it was last seen (q%)
const line = (cls, d, p, q) => p ? '<path class="vh-line ' + cls + '" pathLength="100" style="--p:' + p + ';--q:' + Math.min(p, q) + '" d="' + d + '"/>' : "";

function figure(s, c, t) {
  const was = seen; seen = { c, t };
  return '<defs><linearGradient id="vh-ex"><stop offset="0"/><stop offset=".08" stop-color="#fff"/><stop offset=".92" stop-color="#fff"/><stop offset="1"/></linearGradient>' +
    // Fades the top edge, and the plinth just below the feet, so the square's base line is the ground
    '<linearGradient id="vh-ey" gradientUnits="userSpaceOnUse" x1="0" y1="200" x2="0" y2="392"><stop offset="0"/><stop offset=".09" stop-opacity="0"/><stop offset=".934" stop-opacity="0"/><stop offset=".94"/></linearGradient>' +
    '<mask id="vh-m" maskUnits="userSpaceOnUse" x="27" y="200" width="186" height="192"><rect x="27" y="200" width="186" height="192" fill="url(#vh-ex)"/><rect x="27" y="200" width="186" height="192" fill="url(#vh-ey)"/></mask></defs>' +
    // Placed so his crown, fingertips and feet meet the square. The light on him rises with the two lines.
    '<g mask="url(#vh-m)"><image href="images/figure.webp" x="27.4" y="200.4" width="185.3" height="191.2" preserveAspectRatio="none" opacity="' + (.62 + .38 * (c + t) / 200).toFixed(3) + '"/></g>' +
    '<path class="vh-track" d="' + CIRCLE + '"/><path class="vh-track" d="' + SQUARE + '"/>' + notches(CIRCLE, s.g) + notches(SQUARE, s.n) +
    line("square", SQUARE, t, was.t) + line("circle", CIRCLE, c, was.c) +
    (s.live && s.g && c < 100 ? '<path class="vh-next" d="' + arc(c, Math.min(100, c + 100 / s.g)) + '"/>' : "") +
    (complete(s) && (was.c < 100 || was.t < 100) ? '<circle class="vh-whole" cx="120" cy="285" r="95"/>' : "") +
    '<path class="vh-hit" data-door="utilis" d="' + SQUARE + '"/><path class="vh-hit" data-door="firma" d="' + CIRCLE + '"/>';
}

function render() {
  if (!visible || leaving) return;
  if (!failed && (!data.tasks || !data.workouts)) return;      // wait for both, so nothing flashes "empty"
  const s = now();
  if (!el.firstChild) el.innerHTML =
    '<div class="vh-hello"><h1></h1><p role="status" hidden>Couldn’t load everything. Check your connection.</p></div><svg class="vh-figure" viewBox="18 184 204 202" role="img"></svg>' +
    '<button class="vh-door firma" data-door="firma"><span class="vh-name"><i class="vh-key"></i>Firma</span><span class="vh-line1"></span><span class="vh-line2"></span></button>' +
    '<button class="vh-door utilis" data-door="utilis"><span class="vh-name"><i class="vh-key square"></i>Utilis</span><span class="vh-line1"></span><span class="vh-line2"></span></button>';
  el.querySelector("h1").innerHTML = hello();
  el.querySelector(".vh-hello p").hidden = !failed;       // only ever shown when something is wrong
  [["firma", firmaSide(s)], ["utilis", utilisSide(s)]].forEach(([k, [a, b]]) => {
    el.querySelector(".vh-door." + k + " .vh-line1").innerHTML = a;
    el.querySelector(".vh-door." + k + " .vh-line2").textContent = b;
  });
  // Redraw the figure only when its lines change, so other updates don't interrupt it
  const key = [s.w, s.g, s.d, s.n, !!s.live].join();
  if (key === shapes) return;
  shapes = key;
  const c = s.g ? Math.min(100, s.w / s.g * 100) : 0, t = s.n ? s.d / s.n * 100 : 0, svg = el.querySelector(".vh-figure");
  svg.setAttribute("aria-label", "Circle: " + s.w + (s.g ? " of " + s.g : "") + " workouts this week. Square: " + s.d + " of " + s.n + " tasks today.");
  svg.innerHTML = figure(s, c, t);
}

setInterval(() => {
  checkDay();
  if (!visible) return;
  const live = liveWorkout();
  el.querySelectorAll("[data-clock]").forEach(b => { if (live) b.textContent = formatElapsed(Date.now() - live.since); });
}, 1000);

// ── Showing it, and stepping through a door ──────────────────
export function openHome() { visible = true; leaving = false; el.classList.remove("leave"); render(); }
export function closeHome() { visible = false; }
// Coming back with the Back button can show the page exactly as it was left: mid-way through a door
window.addEventListener("pageshow", e => { if (e.persisted && visible) openHome(); });

el.addEventListener("click", e => {
  const door = e.target.closest("[data-door]")?.dataset.door;
  if (!door || leaving) return;
  const enter = () => { leaving = false; shell.go(door, door === "firma" && liveWorkout() ? "log" : undefined); };
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) { enter(); return; }
  leaving = true; el.classList.add("leave");
  setTimeout(enter, 400);
});
