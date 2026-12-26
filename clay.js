// Menus sculpted from clay. Every slab, button, icon and word is drawn as a lit, lumpy, thumbprinted relief.
// The real text stays in the page (invisible) for layout and for screen readers; a canvas behind it shows the clay.
//
// In style.css an element says what it is made of:
//   --slab colour of the slab it sits on     --round corner radius    --puff how fat the slab is
//   --face colour of its letters and icons   --back  darker clay behind loose letters, so they read on any background
import { clayTile, TILE } from './claytile.js?v=1798243174';

const DRESS = '.sheet,.move,.big,.plain,.pick,#labels button,#stake,#lost,#bubble,#status,#boom b,#boom span,h1,.ask,.side b,#inviteText,#url,#nextWait,.tell,.pips i,#finder i,#stick,#stick i,#bar,#bar i,.sign,.clay';
const PAD = 14, mk = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, w); c.height = Math.max(1, h); return c; };
const rgb = c => { const m = c.trim().match(/^#(..)(..)(..)$/); return m ? m.slice(1).map(v => parseInt(v, 16)) : [128, 80, 50]; };
const hash = s => { let h = 7; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };

/* distance to the nearest empty pixel (Felzenszwalb) */
function distance(a, w, h, cap) {
  const INF = 1e9, d = new Float32Array(w * h), n = Math.max(w, h), f = new Float32Array(n), v = new Int32Array(n), z = new Float32Array(n + 1);
  for (let i = 0; i < d.length; i++) d[i] = a[i] > 127 ? INF : 0;
  const line = (o, st, len) => {
    let k = 0, any = false; for (let q = 0; q < len; q++) { f[q] = d[o + q * st]; if (f[q] > 0) any = true; } if (!any) return;
    v[0] = 0; z[0] = -INF; z[1] = INF;
    for (let q = 1; q < len; q++) { let s; do { const r = v[k]; s = (f[q] + q * q - f[r] - r * r) / (2 * q - 2 * r); } while (s <= z[k] && --k > -1); k++; v[k] = q; z[k] = s; z[k + 1] = INF; }
    k = 0; for (let q = 0; q < len; q++) { while (z[k + 1] < q) k++; d[o + q * st] = (q - v[k]) ** 2 + f[v[k]]; }
  };
  for (let x = 0; x < w; x++) line(x, w, h); for (let y = 0; y < h; y++) line(y * w, 1, w);
  for (let i = 0; i < d.length; i++) d[i] = Math.min(cap, Math.sqrt(d[i])); return d;
}
function soften(a, w, h, r) {              // box blur, both ways
  const t = new Float32Array(a.length), k = 1 / (2 * r + 1);
  for (let y = 0; y < h; y++) { let s = 0; for (let x = -r; x < w; x++) { s += x + r < w ? a[y * w + x + r] : 0; if (x - r - 1 >= 0) s -= a[y * w + x - r - 1]; if (x >= 0) t[y * w + x] = s * k; } }
  for (let x = 0; x < w; x++) { let s = 0; for (let y = -r; y < h; y++) { s += y + r < h ? t[(y + r) * w + x] : 0; if (y - r - 1 >= 0) s -= t[(y - r - 1) * w + x]; if (y >= 0) a[y * w + x] = s * k; } }
}
/* Add one piece of clay to the canvas g. draw(ctx) fills its outline; puff is how round its edge is, in px. */
export function press(g, S, draw, { color, puff = 6, seed = 1, shadow = 4, prints = 1, wobble = 1 }) {
  const w = g.canvas.width, h = g.canvas.height, m = mk(w, h), q = m.getContext('2d', { willReadFrequently: true });
  q.scale(S, S); q.fillStyle = q.strokeStyle = '#000'; q.lineJoin = 'round'; draw(q);
  const src = q.getImageData(0, 0, w, h).data, A = new Uint8ClampedArray(w * h), T = clayTile(), ox = seed * 97 % TILE | 0, oy = seed * 53 % TILE | 0, wb = 1.5 * S * wobble, u = .055 / S;
  for (let y = 0; y < h; y++) { const by = Math.sin(y * u * 1.3 + seed) * wb * .6; for (let x = 0; x < w; x++) { const sx = Math.round(x + Math.sin(y * u + seed * 1.7 + x * u * .4) * wb * .6 + Math.sin(y * u * 2.7 + seed) * wb * .3), sy = Math.round(y + Math.sin(x * u * .9 + seed) * wb * .6 + by * .2 + Math.sin(x * u * 2.3) * wb * .3); if (sx >= 0 && sy >= 0 && sx < w && sy < h) A[y * w + x] = src[(sy * w + sx) * 4 + 3]; } }
  const R = Math.max(1.5, puff * S), H = distance(A, w, h, R); for (let i = 0; i < H.length; i++) { const k = 1 - H[i] / R; H[i] = R * Math.sqrt(Math.max(0, 1 - k * k)) * .8; }
  soften(H, w, h, Math.max(1, R * .16 | 0));
  if (shadow) { const c = mk(w, h), x = c.getContext('2d'), im = x.createImageData(w, h); for (let i = 0; i < A.length; i++) { im.data[i * 4] = 38; im.data[i * 4 + 1] = 12; im.data[i * 4 + 2] = 4; im.data[i * 4 + 3] = A[i]; } x.putImageData(im, 0, 0);
    g.save(); for (const [dy, a, sp] of [[.45, .55, 0], [1, .5, .012]]) { g.globalAlpha = a; g.drawImage(c, shadow * S * dy * .35 - w * sp / 2, shadow * S * dy, w * (1 + sp), h); } g.restore(); }
  const out = mk(w, h), x2 = out.getContext('2d'), im = x2.createImageData(w, h), D = im.data, [r, gr, b] = rgb(color), k = TILE / 250 / S, P = 5 * S * prints, near = .8 + .2 * prints;
  const tile = (x, y) => T[((y * k + oy) % TILE | 0) * TILE + ((x * k + ox) % TILE | 0)];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, a = A[i]; if (!a) continue;
    const xr = Math.min(w - 1, x + 1), xl = Math.max(0, x - 1), yd = Math.min(h - 1, y + 1), yu = Math.max(0, y - 1), t = tile(x, y);
    const dx = (H[y * w + xr] - H[y * w + xl]) * .5 + (tile(x + 1, y) - t) * P, dy = (H[yd * w + x] - H[yu * w + x]) * .5 + (tile(x, y + 1) - t) * P, l = 1 / Math.sqrt(dx * dx + dy * dy + 1);
    const nl = Math.max(0, (dx * .45 + dy * .62 + .66) * l), sp = Math.max(0, (dx * .25 + dy * .42 + .875) * l) ** 26 * .2 * near, lit = .3 + nl * 1.02 + (t - .6) * .28 * prints;
    // shadows go warm and deep instead of grey, like clay under a lamp
    D[i * 4] = r * Math.pow(lit, .82) + 255 * sp; D[i * 4 + 1] = gr * lit + 235 * sp; D[i * 4 + 2] = b * Math.pow(lit, 1.12) + 200 * sp; D[i * 4 + 3] = a;
  }
  x2.putImageData(im, 0, 0); g.drawImage(out, 0, 0);
}
export const slabPath = (q, x, y, w, h, r, seed = 1) => {      // a hand-cut slab: no edge quite straight, no two corners alike
  const j = i => ((seed * 13 + i * 7) % 10 / 10 - .5) * Math.min(5, h * .06), c = i => Math.min(h / 2, w / 2, r * (.82 + (seed + i * 3) % 7 / 16));
  q.beginPath(); q.moveTo(x + c(0), y + j(0)); q.quadraticCurveTo(x + w / 2, y + j(1), x + w - c(1), y + j(2)); q.quadraticCurveTo(x + w, y, x + w - j(3), y + c(1)); q.quadraticCurveTo(x + w + j(4), y + h / 2, x + w - j(5), y + h - c(2)); q.quadraticCurveTo(x + w, y + h, x + w - c(2), y + h - j(6)); q.quadraticCurveTo(x + w / 2, y + h + j(7), x + c(3), y + h - j(8)); q.quadraticCurveTo(x, y + h, x + j(9), y + h - c(3)); q.quadraticCurveTo(x + j(10), y + h / 2, x + j(3), y + c(0)); q.quadraticCurveTo(x, y, x + c(0), y + j(0)); q.closePath(); q.fill();
};
const lump = (q, x, y, r, seed, wild = .12) => { q.beginPath(); for (let i = 0; i <= 40; i++) { const a = i / 40 * 6.2832, k = r * (1 + wild * Math.sin(a * 3 + seed) + wild * .7 * Math.sin(a * 5 + seed * 2) + wild * .4 * Math.sin(a * 8 + seed * 3)); q.lineTo(x + Math.cos(a) * k, y + Math.sin(a) * k); } q.closePath(); q.fill(); };

/* ---------- laying out the words ---------- */
const ruler = mk(1, 1).getContext('2d');
function textBlock(str, cs, x, y, w, h) {
  str = str.replace(/\s+/g, ' ').trim(); if (!str) return null;
  let px = parseFloat(cs.fontSize); const font = p => `${cs.fontWeight} ${p}px ${cs.fontFamily}`, words = str.split(' '), lh = parseFloat(cs.lineHeight) / px || 1.25;
  ruler.font = font(px); const widest = Math.max(...words.map(v => ruler.measureText(v).width)); if (widest > w + 1) { px *= w / widest; ruler.font = font(px); }
  const lines = ['']; for (const v of words) { const t = lines.at(-1) ? lines.at(-1) + ' ' + v : v; if (lines.at(-1) && ruler.measureText(t).width > w + 1.5) lines.push(v); else lines[lines.length - 1] = t; }
  const al = cs.textAlign === 'right' || cs.textAlign === 'end' ? 1 : cs.textAlign === 'center' ? .5 : 0, top = y + h / 2 - (lines.length - 1) * px * lh / 2;
  return { px, draw: (q, grow = 0) => { q.font = font(px); q.textBaseline = 'alphabetic'; q.textAlign = al === 1 ? 'right' : al ? 'center' : 'left'; lines.forEach((t, i) => { const X = x + w * al, Y = top + i * px * lh + px * .35; if (grow) { q.lineWidth = grow * 2; q.strokeText(t, X, Y); } q.fillText(t, X, Y); }); } };
}
function icon(svg, x, y, w, h) { const p = [...svg.querySelectorAll('path')].map(e => new Path2D(e.getAttribute('d'))), vb = svg.viewBox.baseVal, k = Math.min(w / vb.width, h / vb.height); return { px: w, draw: (q, grow = 0) => { q.save(); q.translate(x + (w - vb.width * k) / 2, y + (h - vb.height * k) / 2); q.scale(k, k); if (grow) q.lineWidth = grow * 2 / k; for (const i of p) { if (grow) q.stroke(i); q.fill(i); } q.restore(); } }; }
const SHAPES = {                            // things that are neither slabs nor words
  arrow: (w, h) => ({ px: w, draw: (q, g = 0) => { q.beginPath(); [[.5, .04], [.92, .55], [.67, .55], [.65, .96], [.35, .96], [.33, .55], [.08, .55]].forEach(([a, b]) => q.lineTo(a * w, b * h)); q.closePath(); q.lineWidth = g * 2 + 4; q.stroke(); q.fill(); } }),
  ball: (w, h, s) => ({ px: w, draw: (q, g = 0) => lump(q, w / 2, h / 2, Math.min(w, h) / 2 + g, s, .035) }),
};

/* ---------- dressing the page ---------- */
const cache = new Map(), seen = new WeakSet(); let fonts = 0;
const own = n => n.nodeType === 1 && n.classList.contains('clay-face');
export function dress(el) {
  const w = el.offsetWidth, h = el.offsetHeight; if (!w || !h) return;
  const cs = getComputedStyle(el), v = n => cs.getPropertyValue(n).trim(), slab = v('--slab'), face = v('--face') || '#2b120a', back = v('--back'), shape = v('--shape'), seed = hash(el.id + el.className.replace(/ (on|go)\b/g, '') + (el.dataset.id || '')) % 97 + 1;
  const items = [], pl = parseFloat(cs.paddingLeft), pr = parseFloat(cs.paddingRight), pt = parseFloat(cs.paddingTop), pb = parseFloat(cs.paddingBottom);
  let key = [w, h, fonts, slab, face, back, shape, v('--round'), v('--puff'), v('--tail')].join();
  const direct = [...el.childNodes].filter(n => n.nodeType === 3).map(n => n.data).join(' ').trim();
  if (direct) { key += '|' + direct + cs.fontSize + cs.fontFamily[0]; items.push(() => textBlock(direct, cs, pl, pt, w - pl - pr, h - pt - pb)); }
  if (!el.matches('.sheet')) for (const c of el.children) {
    if (own(c) || c.matches(DRESS) || c.hidden) continue;
    const svg = c.matches('svg') ? c : c.querySelector('svg');
    if (svg) { const [x, y, a, b] = c === svg ? [pl, pt, w - pl - pr, h - pt - pb] : [c.offsetLeft, c.offsetTop, c.offsetWidth, c.offsetHeight]; if (!a || !b) continue; key += '|i' + svg.innerHTML.length + svg.innerHTML.slice(10, 40) + [x, y, a, b]; items.push(() => icon(svg, x, y, a, b)); }
    else if (c.textContent.trim()) { const s = getComputedStyle(c), [x, y, a, b] = [c.offsetLeft, c.offsetTop, c.offsetWidth, c.offsetHeight]; key += '|' + c.textContent + s.fontSize + [x, y, a, b]; items.push(() => textBlock(c.textContent, s, x, y, a, b)); }
  }
  let pic = cache.get(key);
  if (!pic) {
    const S = Math.min(2, devicePixelRatio || 1, Math.sqrt(420000 / ((w + PAD * 2) * (h + PAD * 2)))); pic = mk(Math.ceil((w + PAD * 2) * S), Math.ceil((h + PAD * 2) * S)); const g = pic.getContext('2d');
    const on = f => q => { q.translate(PAD, PAD); f(q); }, puff = +v('--puff') || 9;
    if (slab) press(g, S, on(q => { slabPath(q, 0, 0, w, h, +v('--round') || 24, seed); if (v('--tail')) { q.beginPath(); q.moveTo(w / 2 - 13, h - 8); q.quadraticCurveTo(w / 2 - 4, h + 4, w / 2 - 2, h + 13); q.quadraticCurveTo(w / 2 + 3, h + 4, w / 2 + 13, h - 8); q.fill(); } }), { color: slab, puff, seed, shadow: Math.min(8, puff * .7) });
    if (shape && SHAPES[shape]) items.push(() => SHAPES[shape](w, h, seed));
    const L = items.map(f => f()).filter(Boolean);
    if (L.length && back) press(g, S, on(q => L.forEach(l => l.draw(q, Math.min(6, 1.6 + l.px * .08)))), { color: back, puff: 4, seed: seed + 9, shadow: 3, prints: .5, wobble: .6 });
    if (L.length) { const big = Math.max(...L.map(l => l.px)); press(g, S, on(q => L.forEach(l => l.draw(q))), { color: face, puff: shape ? puff : Math.max(1.8, Math.min(8, big * .1)), seed: seed + 5, shadow: shape ? 4 : Math.min(3, .8 + big * .03), prints: Math.min(1, big / 44), wobble: Math.min(1, big / 50) }); }
    cache.set(key, pic); if (cache.size > 90) cache.delete(cache.keys().next().value);
  } else { cache.delete(key); cache.set(key, pic); }
  let c = [...el.children].find(own); if (c && c.k === key) return;
  if (!c) { c = mk(1, 1); c.className = 'clay-face'; c.setAttribute('aria-hidden', 'true'); el.prepend(c); }
  c.k = key; c.width = pic.width; c.height = pic.height; c.style.width = w + PAD * 2 + 'px'; c.style.height = h + PAD * 2 + 'px'; c.getContext('2d').drawImage(pic, 0, 0); el.classList.add('dressed');
}
const sizes = new ResizeObserver(l => l.forEach(e => dress(e.target)));
const adopt = root => { for (const el of [root, ...root.querySelectorAll(DRESS)]) if (el.matches?.(DRESS) && !seen.has(el)) { seen.add(el); sizes.observe(el); dress(el); } };
export function startClay() {
  adopt(document.body);
  new MutationObserver(list => {
    const dirty = new Set();
    for (const m of list) {
      if (m.type === 'childList') { const nodes = [...m.addedNodes, ...m.removedNodes]; if (nodes.length && nodes.every(own)) continue; m.addedNodes.forEach(n => n.nodeType === 1 && !own(n) && adopt(n)); }
      const el = (m.target.nodeType === 1 ? m.target : m.target.parentElement)?.closest(DRESS); if (el) dirty.add(el); if (m.type === 'attributes') m.target.querySelectorAll?.(DRESS).forEach(e => dirty.add(e));
    }
    dirty.forEach(dress);
  }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class', 'aria-pressed'] });
  const go = () => { fonts++; document.querySelectorAll('.dressed').forEach(dress); };
  document.fonts?.load("400 30px Chango").then(() => document.fonts.load("800 20px 'Baloo 2'")).then(go, () => {});
}
/* Sculpt words ahead of time while nothing is showing, so a big hit never waits for its lettering. */
export async function warm(el, words, idle) { for (const t of words) { while (!idle()) await new Promise(r => setTimeout(r, 400)); if (!el.isConnected) return; const was = el.textContent; el.textContent = t; dress(el); el.textContent = was; await new Promise(r => setTimeout(r, 90)); } }

/* A few loose lumps of mud, used for splats on the lens, the screen wipe and thumbprints. */
let lumps;
export function mudLumps() {
  return lumps ||= Array.from({ length: 5 }, (_, i) => { const c = mk(220, 220); press(c.getContext('2d'), 1, q => { lump(q, 110, 110, 74, i * 2.1 + 1, .13); for (let n = 0; n < 5; n++) { const a = n * 1.3 + i, r = 92 + n * 3 % 9; lump(q, 110 + Math.cos(a) * r, 110 + Math.sin(a) * r, 5 + (n * 5 + i) % 7, n); } }, { color: ['#7a4526', '#6b3a20', '#84502c', '#73401f', '#623519'][i], puff: 34, seed: i * 11 + 3, shadow: 6, prints: 1.5 }); return c; });
}
export function dripLump() { const c = mk(60, 200); press(c.getContext('2d'), 1, q => { q.beginPath(); q.moveTo(20, 10); q.quadraticCurveTo(24, 100, 14, 165); q.arc(30, 170, 17, Math.PI, 0, true); q.quadraticCurveTo(36, 100, 40, 10); q.fill(); }, { color: '#73401f', puff: 13, seed: 4, shadow: 3 }); return c; }
export function thumb() { const c = mk(120, 140); press(c.getContext('2d'), 2, q => { q.beginPath(); q.ellipse(30, 35, 21, 26, .1, 0, 7); q.fill(); }, { color: '#e8b98a', puff: 11, seed: 3, shadow: 2, prints: 2.5 }); return c; }
