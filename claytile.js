// One seamless tile of worked clay: soft dents, thumbprints with ridges, tool nicks and grain.
// Height only, 0 to 1. The 3D clay and the menu clay both use it, so they match.
export const TILE = 512;
let tile;
export function clayTile() {
  if (tile) return tile;
  const n = TILE, h = new Float32Array(n * n); let s = 11;
  const R = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  const R0 = (u, v) => .55 + .45 * Math.sin(u * 3 + 1) * Math.cos(v * 2.6 + 2);
  const patch = (cx, cy, r, f) => { for (let y = -r | 0; y <= r; y++) for (let x = -r | 0; x <= r; x++) { const v = f(x / r, y / r, x, y); if (v) h[((cy + y + n * 2 | 0) % n) * n + (cx + x + n * 2 | 0) % n] += v; } };
  for (let i = 0; i < 46; i++) { const k = (R() - .62) * .5; patch(R() * n, R() * n, 40 + R() * 80, (x, y) => { const q = x * x + y * y; return q < 1 ? k * (1 - q) ** 2 : 0; }); }
  for (let i = 0; i < 17; i++) {
    const a = R() * 6.28, c = Math.cos(a), d = Math.sin(a), k = .5 + R() * .7, off = 24 + R() * 30, w = 1 + R() * .25, ph = R() * 6;
    patch(R() * n, R() * n, 36 + R() * 14, (x, y, X, Y) => {
      const u = x * c + y * d, v = (y * c - x * d) / .74, q = u * u + v * v; if (q > 1) return 0;
      const f = (1 - q) ** 1.2, U = X * c + Y * d, V = Y * c - X * d, ridge = Math.sin(Math.hypot(U + off, V * (1 + .5 * Math.sin(off))) * w + ph + Math.sin(U * .07 + V * .05) * 1.8);
      return -f * k * .3 + f * ridge * .05 * k * (R0(u, v));
    });
  }
  for (let i = 0; i < 16; i++) { const a = R() * 6.28, c = Math.cos(a), d = Math.sin(a), l = 14 + R() * 40; patch(R() * n, R() * n, l, (x, y, X, Y) => { const u = X * c + Y * d, v = Y * c - X * d + Math.sin(u * .08) * 2; return Math.abs(v) < 2.4 ? -.1 * (1 - Math.abs(v) / 2.4) * (1 - (u / l) ** 2) : 0; }); }
  for (let i = 0; i < 700; i++) { const k = -.05 - R() * .08; patch(R() * n, R() * n, 1.5 + R() * 2.2, (x, y) => { const q = x * x + y * y; return q < 1 ? k * (1 - q) : 0; }); }
  let lo = 1e9, hi = -1e9; for (const v of h) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
  for (let i = 0; i < h.length; i++) h[i] = (h[i] - lo) / (hi - lo);
  return tile = h;
}
