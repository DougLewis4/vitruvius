// Vitruvius: one app, with a home page (the Figure) and a section for each part.
// This file is the frame around them: which section is showing, the name switcher, and start-up.
import { shell, startAccounts } from "./core.js?v=7";
import { startFirma, openFirma, closeFirma, clearFirma, liveWorkout, formatElapsed, CHART_URL } from "./firma.js?v=9";
import { startUtilis, stopUtilis, openUtilis, closeUtilis } from "./utilis.js?v=9";
import { startHome, stopHome, openHome, closeHome, getName, setName } from "./home.js?v=13";

const NAMES = { home: "Vitruvius", firma: "Firmus", utilis: "Utilis" };
let section = null;

// ── Sections ─────────────────────────────────────────────────
function go(name, view) {
  closeMenu();
  if (section !== name) {
    if (section === "home") closeHome();
    if (section === "firma") closeFirma();
    if (section === "utilis") closeUtilis();
  }
  section = name;
  document.body.dataset.section = name;
  document.title = name === "home" ? "Vitruvius" : NAMES[name] + " · Vitruvius";
  document.querySelectorAll(".switch .app-logo").forEach(el => { el.textContent = NAMES[name]; });
  window.scrollTo(0, 0);
  if (name === "home") { remember(""); openHome(); }
  else if (name === "utilis") openUtilis(view);
  else openFirma(view);
  updateResume();
}
// The address remembers the page, so a refresh comes back to it. It replaces rather than adds to the
// history: otherwise the iPhone's swipe-back would fight with Firma's own sideways swipes.
function remember(hash) { history.replaceState(null, "", location.pathname + location.search + (hash ? "#" + hash : "")); }

Object.assign(shell, {
  go,
  viewChanged: view => { if (section && section !== "home") remember(section + "/" + view); },
  name: getName, setName,
  signedIn() {
    if (section) return;
    startHome();
    startUtilis();
    const [name, view] = location.hash.slice(1).split("/");
    go(name in NAMES ? name : "home", view);
    startFirma();
  },
  signedOut() {
    closeMenu(); closeHome(); stopHome(); clearFirma(); stopUtilis();
    section = null;
    delete document.body.dataset.section;
  }
});

// ── The switcher: tap the name at the top to change section ──
const menu = document.getElementById("switch-menu"), veil = document.getElementById("switch-veil");
let opener = null;
function openMenu(btn) {
  opener = btn;
  const r = btn.getBoundingClientRect();
  menu.style.top = r.bottom + 6 + "px"; menu.style.left = Math.max(12, r.left - 8) + "px";
  menu.querySelectorAll("[data-go]").forEach(b => b.dataset.go === section ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current"));
  menu.hidden = veil.hidden = false;
  btn.setAttribute("aria-expanded", "true");
  menu.querySelector("[data-go]").focus({ preventScroll: true });
}
function closeMenu() {
  if (menu.hidden) return;
  menu.hidden = veil.hidden = true;
  opener?.setAttribute("aria-expanded", "false");
}
document.querySelectorAll(".switch").forEach(b => b.addEventListener("click", () => menu.hidden ? openMenu(b) : closeMenu()));
veil.addEventListener("click", closeMenu);
// The circle and square in the middle of the bottom bar (phones)
document.querySelectorAll(".home-btn").forEach(b => b.addEventListener("click", () => go("home")));
menu.addEventListener("click", e => { const b = e.target.closest("[data-go]"); if (b) b.dataset.go === section ? closeMenu() : go(b.dataset.go); });
menu.addEventListener("keydown", e => {
  const items = [...menu.querySelectorAll("[data-go]")], i = items.indexOf(document.activeElement);
  if (e.key === "ArrowDown") { e.preventDefault(); items[(i + 1) % items.length].focus(); }
  if (e.key === "ArrowUp") { e.preventDefault(); items[(i - 1 + items.length) % items.length].focus(); }
});
document.addEventListener("keydown", e => { if (e.key === "Escape" && !menu.hidden) { closeMenu(); opener?.focus(); } });
window.addEventListener("resize", closeMenu);

// ── A workout in progress stays one tap away while you're in Utilis ──
const resume = document.getElementById("resume");
function updateResume() {
  const live = section === "utilis" && liveWorkout();
  document.body.classList.toggle("has-resume", !!live);
  resume.hidden = !live;
  if (!live) return;
  resume.querySelector("span").textContent = live.name;
  resume.querySelector("b").textContent = formatElapsed(Date.now() - live.since);
}
resume.addEventListener("click", () => go("firma", "log"));
setInterval(updateResume, 1000);

// ── Start-up ─────────────────────────────────────────────────
function updateOnline() { document.getElementById("offline-banner").hidden = navigator.onLine; }
updateOnline();
window.addEventListener("online", updateOnline);
window.addEventListener("offline", updateOnline);
if ("serviceWorker" in navigator) {
  // Very first visit: the page loaded before the offline helper was there to save it, so fetch
  // everything once more through it. After that the app opens without signal.
  if (!navigator.serviceWorker.controller) navigator.serviceWorker.addEventListener("controllerchange", () => setTimeout(saveForOffline, 3000), { once: true });
  navigator.serviceWorker.register("sw.js").catch(e => console.error(e));
}
function saveForOffline() {
  const hosts = [location.host, "www.gstatic.com", "cdn.jsdelivr.net", "fonts.googleapis.com", "fonts.gstatic.com"];
  const loaded = performance.getEntriesByType("resource").map(r => r.name).filter(u => hosts.includes(new URL(u).host) && !u.includes("/sw.js"));
  const statues = ["columns", "rope", "stone", "boulder", "runner"].map(n => "images/statue-" + n + ".webp");   // one shows each day
  new Set(["./", ...loaded, ...statues, CHART_URL]).forEach(u => fetch(u).catch(() => {}));
}
startAccounts();
