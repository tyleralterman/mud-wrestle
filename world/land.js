// The big clay land around the Mud Pit. Plain on purpose until T-Dog picks a look: change COLOURS and the landmark makers.
// The pit itself (about 17 units round the origin), lights, sky and splats belong to the world module.
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

export const ZONES = {
  pit: { id: 'pit', name: 'Mud Pit', centre: [0, 0], radius: 10.6, spawns: [[-6.2, 3.4], [5.8, -4.2]], kinds: [], sign: 3.2 },
  swamp: { id: 'swamp', name: 'Swamp', centre: [14, -46], radius: 14, kinds: [], sign: 8 },
  dunes: { id: 'dunes', name: 'Worm Dunes', centre: [-23, -88], radius: 18, kinds: ['worm'], sign: 14 },
  flats: { id: 'flats', name: 'Giant Flats', centre: [22, -142], radius: 18, kinds: ['longlegs', 'gulp', 'choir', 'beak'], sign: 34 },
};
const COLOURS = { land: '#8a4a2a', low: '#6b351d', high: '#b0683c', pit: '#7a4226', swamp: '#6f7a3c', dunes: '#d59a4a', flats: '#a8452c' };
const PIT = 17, TAU = Math.PI * 2, step = THREE.MathUtils.smoothstep, mix = THREE.MathUtils.lerp;
const others = Object.values(ZONES).filter(z => z.id !== 'pit');
for (const z of others) { const [x, y] = z.centre, r = z.radius * .5; z.spawns = [[x - r * .8, y + r * .7], [x + r * .8, y + r * .2]]; }

// Lumpy hills, flat enough to stroll in the zones, with a raised lip so each one feels like a place.
function hills(x, z) {
  return 1.2 + 2.6 * Math.sin(x * .07 + 1) * Math.cos(z * .06) + 1.5 * Math.sin(x * .15 - z * .11) + .55 * Math.sin(x * .33 + z * .27) + step(Math.abs(x), 45, 95) * 9;
}
const POOLS = [[-3, 5, 2.1], [4, 1, 1.7], [-7, -2, 1.9], [9, 6, 1.6], [1, -5.5, 1.5], [-1, 10.5, 1.4]].map(([x, z, r]) => [ZONES.swamp.centre[0] + x, ZONES.swamp.centre[1] + z, r]);
const floor = {
  swamp: (x, z) => { let y = .25 * Math.sin(x * .8) * Math.cos(z * .7) + .1 * Math.sin(x * 2.1 + z); for (const [a, b, r] of POOLS) y = mix(-.32, y, step(Math.hypot(x - a, z - b), r * .55, r * 1.5)); return y; },
  dunes: (x, z) => .75 * Math.sin(x * .32 + Math.sin(z * .22) * 1.4) + .06 * Math.sin((x + z * .3) * 3.2),
  flats: (x, z) => .14 * Math.sin(x * .6) * Math.sin(z * .5) + .05 * Math.sin(x * 2 - z * 1.7),
};
export function ground(x, z) {
  let y = hills(x, z);
  const q = Math.hypot(x, z); y = mix(1.55, y, step(q, PIT - 1, PIT + 14));
  for (const o of others) {
    const d = Math.hypot(x - o.centre[0], z - o.centre[1]), r = o.radius; if (d > r + 14) continue;
    const lip = Math.exp(-(((d - r - 2.5) / 2) ** 2)) * (1.1 + .5 * Math.sin(Math.atan2(z - o.centre[1], x - o.centre[0]) * 7));
    y = mix(1.5 + floor[o.id](x, z), y, step(d, r + 1, r + 14)) + lip;
  }
  return y;
}

export function createLand({ scene }) {
  const root = new THREE.Group(); scene.add(root);
  let seed = 11; const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  // Thumbprints pressed into everything, as one repeating normal map.
  const n = 256, H = new Float32Array(n * n);
  for (let i = 0; i < 34; i++) {
    const cx = R() * n, cy = R() * n, r = 16 + R() * 40, a = R() * TAU, k = .5 + R(), ridges = R() < .4;
    for (let y = -r | 0; y < r; y++) for (let x = -r | 0; x < r; x++) {
      const q = Math.hypot(x, y * 1.3) / r; if (q > 1) continue; const f = (1 - q * q) ** 2, X = x * Math.cos(a) + y * Math.sin(a), Y = y * Math.cos(a) - x * Math.sin(a);
      H[((cy + y + n | 0) % n) * n + (cx + x + n | 0) % n] -= f * k * 5 - (ridges ? f * .5 * Math.sin(Math.hypot(X, Y * 1.5 + 9) * 1.2) : 0);
    }
  }
  const px = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x, dx = H[i] - H[y * n + (x + 1) % n], dy = H[i] - H[((y + 1) % n) * n + x], l = Math.hypot(dx, dy, 1.1);
    px.set([128 + dx / l * 127, 128 + dy / l * 127, 128 + 1.1 / l * 127, 255], i * 4);
  }
  const prints = new THREE.DataTexture(px, n, n); prints.wrapS = prints.wrapT = THREE.RepeatWrapping; prints.magFilter = THREE.LinearFilter; prints.minFilter = THREE.LinearMipmapLinearFilter; prints.generateMipmaps = true; prints.anisotropy = 4; prints.needsUpdate = true;
  const clay = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .78, normalMap: prints, normalScale: new THREE.Vector2(.8, .8) });
  const wet = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: .32, clearcoat: .5, clearcoatRoughness: .3, normalMap: prints, normalScale: new THREE.Vector2(.35, .35) });

  const c = new THREE.Color(), c2 = new THREE.Color(), K = Object.fromEntries(Object.entries(COLOURS).map(([k, v]) => [k, new THREE.Color(v)]));
  function tint(x, z, y) {
    c.copy(K.land).lerp(K.low, step(-y, -1.5, 2) * .8).lerp(K.high, step(y, 2.5, 8));
    c.lerp(K.pit, 1 - step(Math.hypot(x, z), PIT, PIT + 12));
    for (const o of others) c.lerp(K[o.id], 1 - step(Math.hypot(x - o.centre[0], z - o.centre[1]), o.radius, o.radius + 13));
    return c.multiplyScalar(.93 + .1 * Math.sin(x * .9 + Math.sin(z * .7) * 2));
  }
  // A sheet of ground. keep(x, z) leaves out cells, which is how the pit and the finer zone floors get their room.
  function sheet(x0, x1, z0, z1, cell, keep, uv) {
    const w = Math.round((x1 - x0) / cell), d = Math.round((z1 - z0) / cell), P = [], C = [], U = [], I = [];
    for (let j = 0; j <= d; j++) for (let i = 0; i <= w; i++) { const x = x0 + i * cell, z = z0 + j * cell, y = ground(x, z); P.push(x, y, z); tint(x, z, y); C.push(c.r, c.g, c.b); U.push(x / uv, -z / uv); }
    for (let j = 0; j < d; j++) for (let i = 0; i < w; i++) { if (!keep(x0 + (i + .5) * cell, z0 + (j + .5) * cell)) continue; const a = j * (w + 1) + i, b = a + 1, e = a + w + 1, f = e + 1; I.push(a, e, b, b, e, f); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals();
    const m = new THREE.Mesh(g, clay); m.receiveShadow = true; root.add(m); return m;
  }
  const cellIn = (x, z, o) => Math.abs(x - o.centre[0]) < o.radius + 4 && Math.abs(z - o.centre[1]) < o.radius + 4;
  sheet(-120, 120, -220, 60, 2, (x, z) => Math.hypot(x, z) > PIT - 1 && !others.some(o => cellIn(x, z, o)), 9);
  for (const o of others) { const [x, z] = o.centre, r = o.radius + 4; sheet(x - r, x + r, z - r, z + r, .5, () => true, 3.2); }   // even centres and radii keep the edges on the big sheet's grid

  /* ---------- lumps: every prop is a squashed, dented ball or roll of clay, merged into one mesh per place ---------- */
  const round = g => { g.deleteAttribute('uv'); g.deleteAttribute('normal'); return mergeVertices(g, 1e-3); };
  const ball = round(new THREE.IcosahedronGeometry(1, 4)), bead = round(new THREE.IcosahedronGeometry(1, 2)), roll = round(new THREE.CapsuleGeometry(1, 2, 6, 14)), v = new THREE.Vector3(), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler();
  const bin = {}, solids = Object.fromEntries(Object.keys(ZONES).map(k => [k, []]));
  function lump(where, shape, [x, y, z], [sx, sy, sz], colour, rot = [0, 0, 0], dent = .12) {
    const b = bin[where] ||= { P: [], C: [], U: [], I: [] }, a = shape.attributes.position, k = R() * 9, base = b.P.length / 3;
    M.compose(v.set(x, y, z).clone(), Q.setFromEuler(E.set(...rot)), new THREE.Vector3(sx, sy, sz)); c2.set(colour);
    for (let i = 0; i < a.count; i++) {
      v.fromBufferAttribute(a, i); const q = 1 + dent * (Math.sin(v.x * 3.1 + k) * Math.cos(v.y * 2.7 - k) + .5 * Math.sin(v.z * 5.3 + v.y * 3 + k * 2)), shade = .72 + .28 * step(v.y, -1.2, .5);
      v.multiplyScalar(q).applyMatrix4(M); b.P.push(v.x, v.y, v.z); b.C.push(c2.r * shade, c2.g * shade, c2.b * shade); b.U.push((v.x + v.z) * .22, (v.y + (v.x - v.z) * .3) * .22);
    }
    if (shape.index) for (const i of shape.index.array) b.I.push(base + i); else for (let i = 0; i < a.count; i++) b.I.push(base + i);
  }
  const at = (o, a, r) => { const x = o.centre[0] + Math.cos(a) * r, z = o.centre[1] + Math.sin(a) * r; return [x, ground(x, z), z]; };
  const solid = (id, x, z, r) => solids[id].push([x, z, r]);
  const rock = (o, a, r, s, colour) => { const [x, y, z] = at(o, a, r); lump(o.id, ball, [x, y + s * .3, z], [s, s * (.7 + R() * .7), s * (.8 + R() * .4)], colour, [R(), R() * 6, R() * .5], .2); solid(o.id, x, z, s * .95); };

  { // Swamp: fat drooping mushrooms round shiny pools, one of them enormous.
    const o = ZONES.swamp, shroom = (x, z, h, cap, colour, lean) => {
      const y = ground(x, z); lump('swamp', roll, [x + lean * .3, y + h * .42, z], [h * .1, h * .27, h * .1], '#e0c08a', [0, 0, -lean / h * .8], .1);
      lump('swamp', ball, [x + lean, y + h, z], [cap, cap * .5, cap], colour, [.1, 0, -lean * .06], .12);
      for (let i = 0; i < 6; i++) { const a = R() * TAU, q = cap * (.3 + R() * .5); lump('swamp', bead, [x + lean + Math.cos(a) * q, y + h + cap * .5 * Math.sqrt(1 - (q / cap) ** 2) * .95, z + Math.sin(a) * q], [cap * .13, cap * .07, cap * .13], '#f3dca6'); }
      solid('swamp', x, z, h * .14 + .1);
    };
    shroom(o.centre[0] + 2, o.centre[1] - 10.5, 12, 6.2, '#c4552f', 1); shroom(o.centre[0] - 9, o.centre[1] - 7, 6.5, 3.2, '#d9803a', -.8); shroom(o.centre[0] + 11, o.centre[1] - 3, 5, 2.6, '#8f4a63', .7);
    for (let i = 0; i < 9; i++) { const a = R() * TAU, r = 4 + R() * 9; const [x, , z] = at(o, a, r); if (POOLS.some(p => Math.hypot(x - p[0], z - p[1]) < p[2] + .5)) continue; shroom(x, z, .9 + R() * 1.8, .5 + R() * .7, ['#c4552f', '#d9803a', '#8f4a63'][i % 3], (R() - .5) * .4); }
    for (const [x, z, r] of POOLS) lump('pools', ball, [x, 1.26, z], [r * 1.35, .07, r * 1.35], '#5a3a20', [0, r, 0], .06);
  }
  { // Worm Dunes: ribs of something that got eaten, and a coil of clay as tall as a tower.
    const o = ZONES.dunes, [x, z] = o.centre;
    for (let i = 0; i < 26; i++) { const k = i / 25, a = k * TAU * 3.2, r = 5.4 * (1 - k * .82); lump('dunes', ball, [x - 6 + Math.cos(a) * r, 2.2 + k * 13, z - 25 + Math.sin(a) * r], [2.1 - k, 1.5 - k * .5, 2.1 - k], i % 2 ? '#c47b3a' : '#e0a95a', [0, a, 0], .1); }
    for (let i = 0; i < 5; i++) for (const s of [-1, 1]) for (let j = 0; j < 6; j++) { const a = j / 5 * 1.5, X = x + 3 + i * 2.4, Z = z - 6 + s * Math.cos(a) * 3.2; lump('dunes', bead, [X, 1.3 + Math.sin(a) * 4.6, Z], [.36, .62, .5], '#f2dcae', [s * (a - .2), 0, 0], .1); if (!j) solid('dunes', X, Z, .5); }
    for (let i = 0; i < 9; i++) rock(o, i * 2.4 + .6, 7 + (i % 4) * 2.7, .5 + R() * 1.1, i % 2 ? '#b8743a' : '#e0a95a');
  }
  { // Giant Flats: finger towers scraped up by something huge, and its footprints.
    const o = ZONES.flats, tower = (x, z, h, w) => { const y = ground(x, z); for (let i = 0; i < 6; i++) { const k = i / 5; lump('flats', ball, [x + Math.sin(k * 3 + x) * w * .22, y + h * k * .9, z + Math.cos(k * 4 + z) * w * .2], [w * (1 - k * .45), h * .14, w * (1 - k * .45)], i % 2 ? '#8f3522' : '#c0563a', [R() * .2, R() * 6, R() * .2], .13); } };
    for (const [a, r, h, w] of [[-1.9, 24, 30, 5], [-1.35, 27, 21, 4], [-2.5, 26, 16, 4.4], [-.7, 26, 24, 4.6], [.1, 25, 13, 3.6], [3.3, 25, 14, 4]]) tower(o.centre[0] + Math.cos(a) * r, o.centre[1] + Math.sin(a) * r, h, w);
    for (let i = 0; i < 10; i++) rock(o, i * 2.4 + 1, 6 + (i % 5) * 2.4, .6 + R() * 1.5, i % 2 ? '#8f3522' : '#c0563a');
  }
  for (let i = 0; i < 70; i++) {               // lumps strewn between places, only ever seen from the air
    const x = -60 + R() * 120, z = 20 - R() * 210; if (Math.hypot(x, z) < 21 || others.some(o => Math.hypot(x - o.centre[0], z - o.centre[1]) < o.radius + 5)) continue;
    const s = .8 + R() ** 2 * 3.6; lump('wild', s > 2 ? ball : bead, [x, ground(x, z) + s * .2, z], [s, s * (.5 + R() * .9), s], ['#9c5a33', '#7d4022', '#c07a48'][i % 3], [0, R() * 6, 0], .2);
  }
  for (const [k, b] of Object.entries(bin)) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(b.P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(b.C, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(b.U, 2)); g.setIndex(b.I); g.computeVertexNormals();
    const m = new THREE.Mesh(g, k === 'pools' ? wet : clay); m.castShadow = k !== 'wild'; m.receiveShadow = true; root.add(m);
  }

  // Clouds: fat clay dollops the flight passes between.
  const cg = bead.clone(); { const a = cg.attributes.position; for (let i = 0; i < a.count; i++) { v.fromBufferAttribute(a, i); v.multiplyScalar(1 + .16 * Math.sin(v.x * 4) * Math.cos(v.y * 5 + v.z * 3)); a.setXYZ(i, v.x, v.y, v.z); } cg.computeVertexNormals(); }
  const clouds = new THREE.InstancedMesh(cg, new THREE.MeshStandardMaterial({ color: '#ffe6c2', roughness: .8 }), 60); clouds.frustumCulled = false;
  for (let i = 0; i < 12; i++) { const x = (i % 2 ? 1 : -1) * (11 + R() * 30), y = 19 + R() * 9, z = 10 - i * 16; for (let j = 0; j < 5; j++) { const s = 1.4 + R() * 1.8; M.compose(v.set(x + (j - 2) * 1.9, y + R(), z + R() * 2), Q.identity(), new THREE.Vector3(s * 1.2, s * .8, s)); clouds.setMatrixAt(i * 5 + j, M); } }
  root.add(clouds);
  return { root, solids, clouds };
}
