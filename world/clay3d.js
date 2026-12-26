// Clay for the 3D world: a matte material with thumbprints pressed into it, and a small
// sculpting tool that fuses rolled and pinched lumps into one mesh.
import * as THREE from 'three';
import { clayTile, TILE } from '../claytile.js?v=1798243174';

let map;
function tileMap() {
  if (map) return map;
  const h = clayTile(), d = new Uint8Array(TILE * TILE * 4);
  for (let i = 0; i < h.length; i++) { d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = h[i] * 255; d[i * 4 + 3] = 255; }
  map = new THREE.DataTexture(d, TILE, TILE); map.wrapS = map.wrapT = THREE.RepeatWrapping; map.magFilter = THREE.LinearFilter; map.minFilter = THREE.LinearMipmapLinearFilter; map.generateMipmaps = true; map.anisotropy = 4; map.needsUpdate = true;
  return map;
}
/* scale: how many tiles per unit. depth: how deep the prints are. flat: cheap version for ground, seen from above. */
export function clayMaterial({ color = '#fff', scale = 1.3, depth = .02, flat = false, wet = 0, mottle = .5, ...rest } = {}) {
  const m = new (wet ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial)({ color, roughness: wet ? .55 : .74, ...(wet ? { clearcoat: wet, clearcoatRoughness: .35 } : {}), ...rest });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, { clayMap: { value: tileMap() }, clayK: { value: new THREE.Vector3(scale, depth, mottle) } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vClay, vClayN;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vClay = position; vClayN = normal;
        #ifdef USE_INSTANCING
          vClay = (instanceMatrix * vec4(position, 1.)).xyz; vClayN = mat3(instanceMatrix) * normal;
        #endif`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vClay, vClayN; uniform sampler2D clayMap; uniform vec3 clayK;
      float clayH(vec3 p, vec3 w) { ${flat ? 'return texture2D(clayMap, p.xz).r;' : 'return texture2D(clayMap, p.zy).r * w.x + texture2D(clayMap, p.xz + .37).r * w.y + texture2D(clayMap, p.xy + .71).r * w.z;'} }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 cw = pow(abs(normalize(vClayN)), vec3(5.)); cw /= cw.x + cw.y + cw.z;
        vec3 cp = vClay * clayK.x; float ch = clayH(cp, cw);
        diffuseColor.rgb *= 1. + (ch - .62) * clayK.z;`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { vec3 px = dFdx(cp), py = dFdy(cp); vec2 dh = vec2(clayH(cp + px, cw) - ch, clayH(cp + py, cw) - ch) * clayK.y * min(1., .012 / max(length(px), length(py)));
          vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1);
          normal = normalize(abs(det) * normal - sign(det) * (dh.x * r1 + dh.y * r2)); }`);
  };
  m.customProgramCacheKey = () => 'clay' + flat + !!wet;
  return m;
}

/* ---------- sculpting ---------- */
const V = (x, y, z) => [x, y, z];
export const ball = (c, at, r, sq = [1, 1, 1], o = {}) => ({ c, o, lo: at.map((v, i) => v - r * sq[i]), hi: at.map((v, i) => v + r * sq[i]), d(x, y, z) { const X = (x - at[0]) / sq[0], Y = (y - at[1]) / sq[1], Z = (z - at[2]) / sq[2]; const k0 = Math.hypot(X, Y, Z), k1 = Math.hypot(X / sq[0], Y / sq[1], Z / sq[2]); return k0 < 1e-6 ? -r * Math.min(...sq) : k0 * (k0 - r) / k1; } });
export const roll = (c, a, b, r, r2 = r, o = {}) => ({ c, o, lo: a.map((v, i) => Math.min(v - r, b[i] - r2)), hi: a.map((v, i) => Math.max(v + r, b[i] + r2)), d(x, y, z) { const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], px = x - a[0], py = y - a[1], pz = z - a[2], t = Math.max(0, Math.min(1, (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz || 1))); return Math.hypot(px - bx * t, py - by * t, pz - bz * t) - (r + (r2 - r) * t); } });
export const ring = (c, at, R, r, o = {}) => ({ c, o, lo: [at[0] - R - r, at[1] - r, at[2] - R - r], hi: [at[0] + R + r, at[1] + r, at[2] + R + r], d(x, y, z) { return Math.hypot(Math.hypot(x - at[0], z - at[2]) - R, y - at[1]) - r; } });
export const rope = (c, pts, rs, o) => pts.slice(1).map((p, i) => roll(c, pts[i], p, rs[i], rs[i + 1], o));       // a bent coil
/* o.k = how smoothly this lump is blended into the ones before it; o.cut = press it in instead of adding it */
export function sculpt(list, { res = 40, wob = .06, seed = 1, k = .012 } = {}) {
  const P = list.flat(), lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const p of P) if (!p.o?.cut) for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], p.lo[i]); hi[i] = Math.max(hi[i], p.hi[i]); }
  const big = Math.max(...hi.map((v, i) => v - lo[i])), h = big / res, N = V(0, 0, 0); for (let i = 0; i < 3; i++) { lo[i] -= h * 3; N[i] = Math.ceil((hi[i] - lo[i]) / h) + 4; }
  const f1 = 9 / big, w = wob * big * .22, lumps = (x, y, z) => w * (Math.sin(x * f1 + seed) * Math.sin(y * f1 * 1.2 + seed * 2.1) * Math.sin(z * f1 + seed * .7) + .45 * Math.sin(x * f1 * 2.3 + z * f1 * 1.1 + seed) * Math.cos(y * f1 * 2.1 - x * f1 + seed));
  const field = (x, y, z) => { let d = 1e9; const n = lumps(x, y, z); for (const p of P) { const q = p.o?.k ?? k, box = Math.max(p.lo[0] - x, x - p.hi[0], p.lo[1] - y, y - p.hi[1], p.lo[2] - z, z - p.hi[2]); if (box > (p.o?.cut ? q - d : d + q + w * 1.5)) continue; const e = p.d(x, y, z) + (p.o?.cut ? 0 : n); if (p.o?.cut) { const t = Math.max(q - Math.abs(-e - d), 0) / q; d = Math.max(d, -e) + t * t * q * .25; } else if (d > 1e8) d = e; else { const t = Math.max(q - Math.abs(d - e), 0) / q; d = Math.min(d, e) - t * t * q * .25; } } return d; };
  const [nx, ny, nz] = N, F = new Float32Array(nx * ny * nz), id = (x, y, z) => x + nx * (y + ny * z);
  const S = 4;                              // work in blocks, and skip the ones nowhere near the surface
  for (let Z = 0; Z < nz; Z += S) for (let Y = 0; Y < ny; Y += S) for (let X = 0; X < nx; X += S) {
    const m = field(lo[0] + (X + 1.5) * h, lo[1] + (Y + 1.5) * h, lo[2] + (Z + 1.5) * h), far = Math.abs(m) > h * S * 1.5;
    for (let z = Z; z < Math.min(nz, Z + S); z++) for (let y = Y; y < Math.min(ny, Y + S); y++) for (let x = X; x < Math.min(nx, X + S); x++) F[id(x, y, z)] = far ? m : field(lo[0] + x * h, lo[1] + y * h, lo[2] + z * h);
  }
  const vi = new Int32Array(nx * ny * nz).fill(-1), pos = [], nor = [], col = [], idx = [], C = P.map(p => new THREE.Color(p.c));
  for (let z = 0; z < nz - 1; z++) for (let y = 0; y < ny - 1; y++) for (let x = 0; x < nx - 1; x++) {
    let sx = 0, sy = 0, sz = 0, n = 0; const v = (a, b, c) => F[id(x + a, y + b, z + c)];
    const edge = (a, b) => { const p = v(...a), q = v(...b); if ((p < 0) !== (q < 0)) { const t = p / (p - q); sx += a[0] + (b[0] - a[0]) * t; sy += a[1] + (b[1] - a[1]) * t; sz += a[2] + (b[2] - a[2]) * t; n++; } };
    let m = 0; for (let i = 0; i < 8; i++) if (v(i & 1, i >> 1 & 1, i >> 2) < 0) m++; if (!m || m === 8) continue;
    for (const a of [0, 1]) for (const b of [0, 1]) { edge([0, a, b], [1, a, b]); edge([a, 0, b], [a, 1, b]); edge([a, b, 0], [a, b, 1]); }
    const X = lo[0] + (x + sx / n) * h, Y = lo[1] + (y + sy / n) * h, Z = lo[2] + (z + sz / n) * h, e = h * .5;
    const gx = field(X + e, Y, Z) - field(X - e, Y, Z), gy = field(X, Y + e, Z) - field(X, Y - e, Z), gz = field(X, Y, Z + e) - field(X, Y, Z - e), l = Math.hypot(gx, gy, gz) || 1;
    let best = 0, bd = 1e9; P.forEach((p, i) => { if (p.o?.cut && !p.o.paint) return; const d = p.o?.cut ? Math.abs(p.d(X, Y, Z)) - h : p.d(X, Y, Z); if (d < bd) { bd = d; best = i; } });
    vi[id(x, y, z)] = pos.length / 3; pos.push(X, Y, Z); nor.push(gx / l, gy / l, gz / l); col.push(C[best].r, C[best].g, C[best].b);
  }
  const quad = (a, b, c, d, f) => f ? idx.push(a, b, c, a, c, d) : idx.push(a, c, b, a, d, c);
  for (let z = 1; z < nz - 1; z++) for (let y = 1; y < ny - 1; y++) for (let x = 1; x < nx - 1; x++) {
    const a = F[id(x, y, z)] < 0;
    if (a !== F[id(x + 1, y, z)] < 0) quad(vi[id(x, y - 1, z - 1)], vi[id(x, y, z - 1)], vi[id(x, y, z)], vi[id(x, y - 1, z)], a);
    if (a !== F[id(x, y + 1, z)] < 0) quad(vi[id(x - 1, y, z - 1)], vi[id(x - 1, y, z)], vi[id(x, y, z)], vi[id(x, y, z - 1)], a);
    if (a !== F[id(x, y, z + 1)] < 0) quad(vi[id(x - 1, y - 1, z)], vi[id(x, y - 1, z)], vi[id(x, y, z)], vi[id(x - 1, y, z)], a);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx);
  return g;
}
