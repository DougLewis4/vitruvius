// The home page's living background: a cloth of fine points that swells slowly behind the figure.
// Patches of it sink into the dark and come back. Decoration only: it never takes a tap or holds data.
const cv = document.createElement("canvas"), g = cv.getContext("2d");
cv.className = "vh-mesh"; cv.setAttribute("aria-hidden", "true");
const clear = document.createElement("canvas"), k = clear.getContext("2d");       // where points mustn't show: him, his lines, the words
const still = matchMedia("(prefers-reduced-motion: reduce)"), TAU = Math.PI * 2;
let host = null, showing = false, on = false, next = 0, stale = true, last = 0, ripples = [], W = 0, H = 0, F = null, inks = [];

// The statue's outline, taken from the light in his picture, so points pass behind him
let outline = null;
const pic = new Image();
pic.onload = () => {
  const w = 96, h = 99, c = document.createElement("canvas"); c.width = w; c.height = h;
  const x2 = c.getContext("2d", { willReadFrequently: true }); x2.drawImage(pic, 0, 0, w, h);
  const d = x2.getImageData(0, 0, w, h), px = d.data, lit = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) lit[i] = Math.max(0, Math.min(1, (Math.max(px[i * 4], px[i * 4 + 1], px[i * 4 + 2]) - 34) / 26));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {        // spread a little, to close the shadows on him
    let m = 0;
    for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) {
      const at = Math.max(0, Math.min(h - 1, y + j)) * w + Math.max(0, Math.min(w - 1, x + i));
      m = Math.max(m, lit[at] * (Math.abs(i) + Math.abs(j) > 3 ? .5 : 1));
    }
    px[(y * w + x) * 4 + 3] = m * 255;
  }
  x2.putImageData(d, 0, 0); outline = c; refreshMesh();
};
pic.src = "images/figure.webp";

// Every shade from white to orange, so the colour warms gradually as a wave rises
const HUES = 12;
function blend(from, to) {
  const rgb = c => { g.fillStyle = c; return [1, 3, 5].map(i => parseInt(g.fillStyle.slice(i, i + 2), 16)); }, a = rgb(from), b = rgb(to);
  return Array.from({ length: HUES }, (_, i) => "rgb(" + a.map((v, n) => Math.round(v + (b[n] - v) * i / (HUES - 1))).join() + ")");
}

// Measure the page and work out the clear areas: only when something has moved or changed
function measure() {
  const fig = host.querySelector(".vh-figure"), h1 = host.querySelector("h1"), doors = [...host.querySelectorAll(".vh-door")];
  if (!fig || !host.clientWidth) return false;
  cv.style.height = "0"; W = host.clientWidth; H = host.scrollHeight; cv.style.height = H + "px";
  const dpr = Math.min(2, devicePixelRatio || 1), base = host.getBoundingClientRect();
  const box = n => { const r = n.getBoundingClientRect(); return { x: r.left - base.left, y: r.top - base.top + host.scrollTop, w: r.width, h: r.height }; };
  for (const c of [cv, clear]) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); c.getContext("2d").setTransform(dpr, 0, 0, dpr, 0, 0); }
  const css = getComputedStyle(host); inks = blend(css.getPropertyValue("--text-primary").trim(), css.getPropertyValue("--accent").trim());
  const f = box(fig), u = f.w / 204; F = { x: f.x + 102 * u, y: f.y + 101 * u, r: 95 * u };

  const soft = (b, rx, ry, a) => {
    k.save(); k.translate(b.x + b.w / 2, b.y + b.h / 2); k.scale(rx, ry);
    const s = k.createRadialGradient(0, 0, 0, 0, 0, 1); s.addColorStop(0, "rgba(0,0,0," + a + ")"); s.addColorStop(.55, "rgba(0,0,0," + a * .8 + ")"); s.addColorStop(1, "rgba(0,0,0,0)");
    k.fillStyle = s; k.fillRect(-1, -1, 2, 2); k.restore();
  };
  const shade = (y0, y1, stops, top, bottom) => { const s = k.createLinearGradient(0, y0, 0, y1); stops.forEach(([p, a]) => s.addColorStop(p, "rgba(0,0,0," + a + ")")); k.fillStyle = s; k.fillRect(0, top, W, bottom - top); };
  const h = box(h1); soft(h, Math.min(h.w, 330) * .68, h.h * 1.5, .92);
  shade(0, 84, [[0, 1], [.6, .85], [1, 0]], 0, 84);
  const d = doors.map(box);
  if (d[0].y > f.y + f.h * .8) shade(d[0].y - 46, d[0].y + 6, [[0, 0], [1, 1]], d[0].y - 46, H);      // doors along the bottom
  else d.forEach(b => soft(b, b.w * .6, b.h * .8, .92));                                              // doors either side of him
  k.lineWidth = 3.2; k.strokeStyle = "#000";
  k.beginPath(); k.arc(F.x, F.y, F.r, 0, TAU); k.stroke(); k.strokeRect(f.x + 24 * u, f.y + 38 * u, 156 * u, 158 * u);
  if (outline) for (let i = 0; i < 2; i++) k.drawImage(outline, 0, 0, 96, 93, f.x + 9.4 * u, f.y + 16.4 * u, 185.3 * u, 179.6 * u);
  return true;
}

const LEVELS = 10, groups = Array.from({ length: LEVELS * HUES }, () => []);
function draw(t) {
  const s = W >= 900 ? 12 : 9, nx = Math.ceil(W / s) + 5, ny = Math.ceil(H / s) + 5;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const x = (i - 2) * s, y = (j - 2) * s, u = (x - F.x) / F.r, v = (y - F.y) / F.r;
    // The swell
    let z = Math.sin(u * 1.9 + t * .55) * .5 + Math.sin(v * 1.5 - t * .42 + u) * .5 + Math.sin((u * .8 + v * 1.3) * 2.1 + t * .33) * .4;
    // The fade: slow drifting patches, from nothing (0) to fully there (1)
    let f = (Math.sin(u * 1.7 + t * .29) + Math.sin(v * 1.6 - t * .23 + Math.sin(u * .9 + t * .13) * 1.3) + Math.sin((u - v) * 1.1 + t * .17)) / 3;
    f = Math.max(0, Math.min(1, (f + .32) / .8)); f = f * f * (3 - 2 * f);
    for (const p of ripples) {
      const e = (Math.hypot(x - p.x, y - p.y) - (t - p.t) * 210) / 38, r = Math.exp(-e * e) * Math.max(0, 1 - (t - p.t) / 3);
      z += 1.3 * r; f = Math.min(1, f + r * .8);
    }
    const a = Math.max(0, Math.min(1, (z + 1.1) / 2.4)) * .8 + .2, n = Math.round(a * f * LEVELS) - 1;
    let w = Math.max(0, Math.min(1, (z - .05) / .85)); w = w * w * (3 - 2 * w);      // how warm: starts low on the slope, full at the crest
    if (n >= 0) groups[n + Math.round(w * (HUES - 1)) * LEVELS].push(x + z * 9 + Math.sin(v * 2 + t * .4) * 6, y - z * 13);
  }
  g.clearRect(0, 0, W, H);
  groups.forEach((p, n) => {
    if (!p.length) return;
    const l = (n % LEVELS + 1) / LEVELS, r = .42 + l * .36;
    g.fillStyle = inks[Math.floor(n / LEVELS)]; g.globalAlpha = l * .74; g.beginPath();
    for (let i = 0; i < p.length; i += 2) { g.moveTo(p[i] + r, p[i + 1]); g.arc(p[i], p[i + 1], r, 0, TAU); }
    g.fill(); p.length = 0;
  });
  g.globalAlpha = 1; g.globalCompositeOperation = "destination-out"; g.drawImage(clear, 0, 0, W, H); g.globalCompositeOperation = "source-over";
}

// About 30 pictures a second, only while the home page is showing. With Reduce Motion on: one still picture
function frame(now) {
  if (!on) return;
  if (!still.matches || stale) next = requestAnimationFrame(frame); else { on = false; return; }
  if (now - last < 31) return;
  last = now;
  if (stale) { if (!measure()) return; stale = false; }
  const t = still.matches ? 12 : now / 1000;
  ripples = ripples.filter(p => t - p.t < 3); draw(t);
}
function run() { if (!on && host) { on = true; next = requestAnimationFrame(frame); } }

export function startMesh(el) {
  if (!host) {
    new ResizeObserver(refreshMesh).observe(el);
    document.fonts?.ready.then(refreshMesh);
    still.addEventListener("change", refreshMesh);
    // A tap on empty space sends a ripple through the cloth
    el.addEventListener("pointerdown", e => {
      if (!on || still.matches || e.target.closest("[data-door]")) return;
      const b = el.getBoundingClientRect(); ripples = [...ripples.slice(-3), { x: e.clientX - b.left, y: e.clientY - b.top + el.scrollTop, t: performance.now() / 1000 }];
    });
  }
  host = el; showing = true;
  if (!cv.isConnected) el.append(cv);
  refreshMesh();
}
export function stopMesh() { showing = on = false; cancelAnimationFrame(next); ripples = []; }
export function refreshMesh() { stale = true; if (showing) run(); }
