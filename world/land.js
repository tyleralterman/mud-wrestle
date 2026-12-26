// The big clay land around the Mud Pit, at lantern night: cool slate clay, with candles, lit windows and lantern paths.
// Nothing here is a real light. Candlelight is worked out once, when the land is made, and stored in the clay (see bake).
// The pit itself (about 17 units round the origin), lights, sky and splats belong to the world module.
import * as THREE from 'three';
import { clayMaterial } from './clay.js?v=1798243613';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

export const ZONES = {
  pit: { id: 'pit', name: 'Mud Pit', centre: [0, 0], radius: 10.6, spawns: [[-6.2, 3.4], [5.8, -4.2]], kinds: [], sign: 3.2 },
  swamp: { id: 'swamp', name: 'Swamp', centre: [14, -46], radius: 14, kinds: [], sign: 8 },
  dunes: { id: 'dunes', name: 'Worm Dunes', centre: [-23, -88], radius: 18, kinds: ['worm'], sign: 14 },
  flats: { id: 'flats', name: 'Giant Flats', centre: [22, -142], radius: 18, kinds: ['longlegs', 'gulp', 'choir', 'beak'], sign: 34 },
};
const COLOURS = { land: '#4f4e57', low: '#3c4152', high: '#59606f', pit: '#545259', swamp: '#46554d', dunes: '#6b6358', flats: '#5a4c55', path: '#6d6660' };
const STONE = ['#3c4a5e', '#4c5c70'], WOOD = ['#5d4a44', '#74594c'], WAX = ['#d9c49a', '#ead9b4'], FIRE = ['#ff9a3c', '#ffb850', '#ffd070'];
const PIT = 17, TAU = Math.PI * 2, step = THREE.MathUtils.smoothstep, mix = THREE.MathUtils.lerp;
const others = Object.values(ZONES).filter(z => z.id !== 'pit');
for (const z of others) { const [x, y] = z.centre, r = z.radius * .5; z.spawns = [[x - r * .8, y + r * .7], [x + r * .8, y + r * .2]]; }

// Lumpy hills, flat enough to stroll in the zones, with a raised lip so each one feels like a place.
function hills(x, z) {
  return 1.2 + 2.6 * Math.sin(x * .07 + 1) * Math.cos(z * .06) + 1.5 * Math.sin(x * .15 - z * .11) + .55 * Math.sin(x * .33 + z * .27) + step(Math.abs(x), 40, 85) * 9;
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

/* Lantern paths, as the points they wander through. */
const PATHS = [[[4, -17], [9, -24], [13, -31]], [[3, -52], [-6, -60], [-14, -69]], [[-8, -98], [2, -107], [9, -116], [15, -124]], [[17, -61], [24, -76], [19, -94], [25, -110], [23, -123]], [[-4, -17], [-13, -32], [-12, -50], [-20, -69]]];
const along = [];                            // every path as short steps, for the trodden ground and the lantern posts
for (const p of PATHS) for (let i = 1; i < p.length; i++) { const [a, b] = p[i - 1], [c, d] = p[i], n = Math.round(Math.hypot(c - a, d - b)); for (let j = 0; j < n; j++) along.push([a + (c - a) * j / n, b + (d - b) * j / n, Math.atan2(d - b, c - a)]); }
const offPath = (x, z) => { let m = 99; for (const p of along) m = Math.min(m, Math.hypot(x - p[0], z - p[1])); return m; };

export function createLand({ scene }) {
  const root = new THREE.Group(); scene.add(root);
  let seed = 11; const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  const glowK = { value: 1 };                // one flicker for all the baked candlelight
  const lit = o => { const m = clayMaterial({ vertexColors: true, ...o }), was = m.onBeforeCompile; m.onBeforeCompile = s => {
    was(s); s.uniforms.glowK = glowK;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 candle; varying vec3 vCandle;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvCandle = candle;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vCandle; uniform float glowK;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vCandle * diffuseColor.rgb * glowK;');
  }; m.customProgramCacheKey = () => 'clay2lit'; return m; };
  const floorClay = lit({ size: 2.2, bump: 1.2 }), far = lit({ size: 7, bump: 1.2 }), clay = lit({ size: 2.4, bump: 1.2 }), wet = lit({ size: 2, roughness: .22, bump: .5 });

  // Candlelight: [x, y, z, strength, reach]. bake() adds what each flame gives to each point of clay.
  const flames = [], fire = (x, y, z, size, power = 5, reach = 2.2) => flames.push([x, y, z, power, reach, size]);
  const meshes = [];
  function bake() {
    const warm = new THREE.Color('#ffa85c');
    for (const g of meshes) {
      const p = g.attributes.position, n = g.attributes.normal, L = new Float32Array(p.count * 3); g.computeBoundingBox(); const b = g.boundingBox;
      for (const [x, y, z, k, r] of flames) {
        const far = r * 5; if (x < b.min.x - far || x > b.max.x + far || z < b.min.z - far || z > b.max.z + far) continue;
        for (let i = 0; i < p.count; i++) {
          const dx = x - p.getX(i), dz = z - p.getZ(i); if (Math.abs(dx) > far || Math.abs(dz) > far) continue;
          const dy = y - p.getY(i), d = Math.hypot(dx, dy, dz); if (d > far) continue;
          const face = .3 + .7 * Math.max(0, (dx * n.getX(i) + dy * n.getY(i) + dz * n.getZ(i)) / (d || 1)), e = k * face * (1 - d / far) ** 2 / (1 + (d / r) ** 2);
          L[i * 3] += e * warm.r; L[i * 3 + 1] += e * warm.g; L[i * 3 + 2] += e * warm.b;
        }
      }
      g.setAttribute('candle', new THREE.BufferAttribute(L, 3));
    }
  }

  const c = new THREE.Color(), c2 = new THREE.Color(), K = Object.fromEntries(Object.entries(COLOURS).map(([k, v]) => [k, new THREE.Color(v)]));
  function tint(x, z, y) {
    c.copy(K.land).lerp(K.low, step(-y, -1.5, 2) * .8).lerp(K.high, step(y, 2.5, 8));
    c.lerp(K.pit, 1 - step(Math.hypot(x, z), PIT, PIT + 12));
    for (const o of others) c.lerp(K[o.id], 1 - step(Math.hypot(x - o.centre[0], z - o.centre[1]), o.radius, o.radius + 13));
    c.lerp(K.path, (1 - step(offPath(x, z), .7, 2.6)) * .8);
    return c.multiplyScalar(.93 + .1 * Math.sin(x * .9 + Math.sin(z * .7) * 2));
  }
  // A sheet of ground. keep(x, z) leaves out cells, which is how the pit and the finer zone floors get their room.
  function sheet(x0, x1, z0, z1, cell, keep, mat) {
    const w = Math.round((x1 - x0) / cell), d = Math.round((z1 - z0) / cell), P = [], C = [], I = [];
    for (let j = 0; j <= d; j++) for (let i = 0; i <= w; i++) { const x = x0 + i * cell, z = z0 + j * cell, y = ground(x, z); P.push(x, y, z); tint(x, z, y); C.push(c.r, c.g, c.b); }
    for (let j = 0; j < d; j++) for (let i = 0; i < w; i++) { if (!keep(x0 + (i + .5) * cell, z0 + (j + .5) * cell)) continue; const a = j * (w + 1) + i, b = a + 1, e = a + w + 1, f = e + 1; I.push(a, e, b, b, e, f); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I); g.computeVertexNormals();
    meshes.push(g); const m = new THREE.Mesh(g, mat); m.receiveShadow = true; root.add(m); return m;
  }
  const cellIn = (x, z, o) => Math.abs(x - o.centre[0]) < o.radius + 1 && Math.abs(z - o.centre[1]) < o.radius + 1;   // the two sheets overlap, so no gap shows
  sheet(-90, 90, -204, 48, 2, (x, z) => Math.hypot(x, z) > PIT - 1 && !others.some(o => cellIn(x, z, o)), far);
  for (const o of others) { const [x, z] = o.centre, r = o.radius + 4; sheet(x - r, x + r, z - r, z + r, .8, () => true, floorClay); }

  /* ---------- lumps: every prop is a squashed, dented ball or roll of clay, merged into one mesh per place ---------- */
  const round = g => { g.deleteAttribute('uv'); g.deleteAttribute('normal'); return mergeVertices(g, 1e-3); };
  const ball = round(new THREE.IcosahedronGeometry(1, 3)), knob = round(new THREE.IcosahedronGeometry(1, 2)), bead = round(new THREE.IcosahedronGeometry(1, 1)), nub = round(new THREE.OctahedronGeometry(1, 1)), roll = round(new THREE.CapsuleGeometry(1, 2, 4, 9)), box = round(new THREE.BoxGeometry(2, 2, 2, 2, 3, 2)), cone = round(new THREE.ConeGeometry(1, 2, 7, 3)), v = new THREE.Vector3(), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler();
  const bin = {}, solids = Object.fromEntries(Object.keys(ZONES).map(k => [k, []]));
  function lump(where, shape, [x, y, z], [sx, sy, sz], colour, rot = [0, 0, 0], dent = .12) {
    const b = bin[where] ||= { P: [], C: [], I: [] }, a = shape.attributes.position, k = R() * 9, base = b.P.length / 3;
    M.compose(v.set(x, y, z).clone(), Q.setFromEuler(E.set(...rot)), new THREE.Vector3(sx, sy, sz)); c2.set(colour);
    for (let i = 0; i < a.count; i++) {
      v.fromBufferAttribute(a, i); const q = 1 + dent * (Math.sin(v.x * 3.1 + k) * Math.cos(v.y * 2.7 - k) + .5 * Math.sin(v.z * 5.3 + v.y * 3 + k * 2)), shade = .72 + .28 * step(v.y, -1.2, .5);
      v.multiplyScalar(q).applyMatrix4(M); b.P.push(v.x, v.y, v.z); b.C.push(c2.r * shade, c2.g * shade, c2.b * shade);
    }
    if (shape.index) for (const i of shape.index.array) b.I.push(base + i); else for (let i = 0; i < a.count; i++) b.I.push(base + i);
  }
  const at = (o, a, r) => { const x = o.centre[0] + Math.cos(a) * r, z = o.centre[1] + Math.sin(a) * r; return [x, ground(x, z), z]; };
  const solid = (id, x, z, r) => solids[id].push([x, z, r]);
  const rock = (o, a, r, s, colour) => { const [x, y, z] = at(o, a, r); lump(o.id, ball, [x, y + s * .3, z], [s, s * (.7 + R() * .7), s * (.8 + R() * .4)], colour, [R(), R() * 6, R() * .5], .2); solid(o.id, x, z, s * .95); };

  const pick = (a, i) => a[Math.abs(i) % a.length];
  /* A dollop of light: a window, an eye or a lantern. It ignores the night, so it glows. */
  const glow = (x, y, z, sx, sy, sz, colour, rot) => lump('glow', nub, [x, y, z], [sx, sy, sz], colour, rot, .1);
  /* Where people walk, keep candles knee high (h up to about .6): the camera follows 1.65 above the ground, and a tall one can hide the player. */
  const candle = (where, x, y, z, h, power = 5, reach = 2.2) => {
    const w = h * .17; lump(where, roll, [x, y + h * .42, z], [w, h * .24, w], pick(WAX, x * 7 | 0), [0, 0, (R() - .5) * .12], .12);
    for (let i = 0; i < 3; i++) { const a = R() * TAU; lump(where, nub, [x + Math.cos(a) * w * .8, y + h * (.62 + R() * .22), z + Math.sin(a) * w * .8], [w * .35, h * .12, w * .35], WAX[1]); }
    fire(x, y + h * 1.04, z, h * .2, power, reach);
  };
  /* A crooked little house, leaning, with windows lit on the side that faces the pit. */
  const house = (where, x, z, s, tall = 1.5) => {
    const y = ground(x, z), lean = (R() - .5) * .3, turn = (R() - .5) * .7, h = s * tall, X = k => x - Math.sin(lean) * k, Z = z;
    lump(where, box, [X(h), y + h * .92, Z], [s, h, s * .85], pick(WOOD, x | 0), [0, turn, lean], .1); lump(where, cone, [X(h * 2.3), y + h * 1.9 + s * .7, Z], [s * 1.45, s, s * 1.35], pick(STONE, x | 0), [.06, turn, lean * 1.8], .12);
    lump(where, box, [X(h * 2.3) + s * .6, y + h * 1.9 + s * .95, Z - s * .2], [s * .16, s * .55, s * .16], STONE[1], [0, turn, lean], .1);
    for (const [a, b, q] of [[-.42, 1.3, .2], [.4, 1.22, .23], [-.02, .42, .26]]) { const u = a * s, f = s * .93; glow(X(h * b) + u * Math.cos(turn) + Math.sin(turn) * f, y + h * b, Z - u * Math.sin(turn) + Math.cos(turn) * f, s * q, s * q * (b < .5 ? 1.7 : 1.15), s * .07, pick(FIRE, 1 + (b * 10 | 0)), [0, turn, lean]); }
    flames.push([x + Math.sin(turn) * s * 1.7, y + h * .7, z + Math.cos(turn) * s * 1.7, 5, s * 1.3, 0]);
  };

  { // Swamp: fat drooping mushrooms round shiny pools. The enormous one is somebody's home. Things blink in the dark.
    const o = ZONES.swamp, [cx, cz] = o.centre, CAPS = ['#6b4656', '#55506e', '#7a5548'], shroom = (x, z, h, cap, colour, lean) => {
      const y = ground(x, z); lump('swamp', roll, [x + lean * .3, y + h * .42, z], [h * .1, h * .27, h * .1], '#a3977f', [0, 0, -lean / h * .8], .1);
      lump('swamp', cap > 1.4 ? ball : knob, [x + lean, y + h, z], [cap, cap * .5, cap], colour, [.1, 0, -lean * .06], .12);
      for (let i = 0; i < 6; i++) { const a = R() * TAU, q = cap * (.3 + R() * .5); lump('swamp', nub, [x + lean + Math.cos(a) * q, y + h + cap * .5 * Math.sqrt(1 - (q / cap) ** 2) * .95, z + Math.sin(a) * q], [cap * .13, cap * .07, cap * .13], WAX[0]); }
      solid('swamp', x, z, h * .14 + .1); return y;
    };
    { const x = cx + 2, z = cz - 10.5, y = shroom(x, z, 12, 6.2, '#74484f', 1);
      for (const [dx, h, q] of [[-.35, 3.1, .3], [.35, 4.6, .34], [-.1, 6.4, .3], [.5, 8, .28]]) glow(x + dx + h * .04, y + h, z + 1.12, q, q * 1.25, .16, pick(FIRE, h * 3 | 0));
      glow(x, y + 1, z + 1.2, .42, .8, .16, FIRE[0]); flames.push([x, y + 2.5, z + 3.2, 7, 3, 0], [x + 1, y + 8, z + 3, 5, 3.4, 0]);
      for (let i = 0; i < 7; i++) { const a = i / 7 * TAU + .3, X = x + 1 + Math.cos(a) * 5, Z = z + Math.sin(a) * 5; lump('swamp', roll, [X, y + 10.4, Z], [.04, .45, .04], STONE[0]); glow(X, y + 9.3, Z, .3, .38, .3, FIRE[i % 3]); flames.push([X, y + 9.4, Z, 4, 1.5, 0]); } }
    shroom(cx - 9, cz - 7, 6.5, 3.2, CAPS[1], -.8); shroom(cx + 11, cz - 3, 5, 2.6, CAPS[2], .7);
    for (let i = 0; i < 9; i++) { const a = R() * TAU, r = 4 + R() * 9; const [x, , z] = at(o, a, r); if (POOLS.some(p => Math.hypot(x - p[0], z - p[1]) < p[2] + .5)) continue; shroom(x, z, .9 + R() * 1.8, .5 + R() * .7, CAPS[i % 3], (R() - .5) * .4); }
    for (const [x, z, r] of POOLS) lump('pools', knob, [x, 1.26, z], [r * 1.35, .07, r * 1.35], '#33211d', [0, r, 0], .06);
    for (const [i, [x, z, r]] of POOLS.entries()) { const a = i * 2.1, X = x + Math.cos(a) * r * .4, Z = z + Math.sin(a) * r * .4, s = .13 + i % 3 * .05; lump('swamp', bead, [X, 1.3, Z], [s * 3.4, s * 2.6, s * 3], '#39483f'); for (const d of [-1, 1]) glow(X + d * s * 1.4, 1.36 + s * 2.1, Z + s * 1.7, s, s * 1.1, s, FIRE[2]); }        // eyes, just above the mud
    for (let i = 0; i < 9; i++) { const a = i * 2.4 + 1, [x, y, z] = at(o, a, 14.8 + i % 3), s = .12 + i % 2 * .07; for (const d of [-1, 1]) glow(x + d * s * 1.5, y + .7 + i % 3 * .5, z, s, s * (i % 3 ? 1.1 : .5), s, FIRE[2]); }
    for (const [dx, dz, h] of [[-5, 8, .5], [2.5, 6.6, .4], [6.6, -2.2, .55], [-3.4, -5, .45], [10.2, 1.6, .4], [-10, 3.4, .6]]) { const x = cx + dx, z = cz + dz; candle('swamp', x, ground(x, z), z, h, 6, 1.8); solid('swamp', x, z, h * .2); }
  }
  { // Worm Dunes: ribs of something that got eaten, and a coil as tall as a tower with a lantern on every turn.
    const o = ZONES.dunes, [x, z] = o.centre;
    for (let i = 0; i < 26; i++) { const k = i / 25, a = k * TAU * 3.2, r = 5.4 * (1 - k * .82), X = x - 6 + Math.cos(a) * r, Y = 2.2 + k * 13, Z = z - 25 + Math.sin(a) * r; lump('dunes', knob, [X, Y, Z], [2.1 - k, 1.5 - k * .5, 2.1 - k], i % 2 ? '#6e6052' : '#83755f', [0, a, 0], .1); if (i % 2) { const q = r + 2 - k * .7; glow(x - 6 + Math.cos(a) * q, Y, z - 25 + Math.sin(a) * q, .34, .42, .34, FIRE[i % 3]); flames.push([x - 6 + Math.cos(a) * (q + .8), Y, z - 25 + Math.sin(a) * (q + .8), 5, 1.8, 0]); } }
    fire(x - 6, 17.2, z - 25, .9, 9, 4);
    for (let i = 0; i < 5; i++) for (const s of [-1, 1]) for (let j = 0; j < 6; j++) { const a = j / 5 * 1.5, X = x + 3 + i * 2.4, Z = z - 6 + s * Math.cos(a) * 3.2; lump('dunes', bead, [X, 1.3 + Math.sin(a) * 4.6, Z], [.36, .62, .5], '#8f7d62', [s * (a - .2), 0, 0], .1); if (!j) solid('dunes', X, Z, .5); }
    for (let i = 0; i < 5; i++) candle('dunes', x + 3 + i * 2.4, 5.9, z - 6, .7 + i % 2 * .3, 7, 2.6);
    for (let i = 0; i < 9; i++) rock(o, i * 2.4 + .6, 7 + (i % 4) * 2.7, .5 + R() * 1.1, STONE[i % 2]);
    for (let i = 0; i < 8; i++) { const [X, Y, Z] = at(o, i * 2.4 + 1.7, 5 + (i % 4) * 3), h = .36 + i % 3 * .12; candle('dunes', X, Y, Z, h, 6, 1.9); solid('dunes', X, Z, h * .2); }
  }
  { // Giant Flats: a city of finger towers, windows lit all the way up, where the giants come looking.
    const o = ZONES.flats, tower = (x, z, h, w) => {
      const y = ground(x, z), mid = k => [x + Math.sin(k * 3 + x) * w * .22, y + h * k * .9, z + Math.cos(k * 4 + z) * w * .2, w * (1 - k * .45)];
      for (let i = 0; i < 6; i++) { const [X, Y, Z, W] = mid(i / 5); lump('flats', ball, [X, Y, Z], [W, h * .14, W], STONE[i % 2], [R() * .2, R() * 6, R() * .2], .13); }
      const face = Math.atan2(o.centre[1] - z, o.centre[0] - x);                      // windows look in over the flats, and south to the pit
      for (let i = 0; i < 6; i++) for (const a of [face - .5, face + .35, Math.PI / 2 + .1]) { if (R() < .3) continue; const [X, Y, Z, W] = mid(i / 5), b = a + (R() - .5) * .3, q = (.3 + R() * .22) * Math.max(1, w / 4.4); glow(X + Math.cos(b) * W * 1.0, Y + (R() - .5) * h * .06, Z + Math.sin(b) * W * 1.0, q, q * 1.3, q * .55, FIRE[i % 3], [0, Math.PI / 2 - b, 0]); flames.push([X + Math.cos(b) * (W + 1), Y, Z + Math.sin(b) * (W + 1), 4, 1.7, 0]); }
    };
    for (const [a, r, h, w] of [[-1.9, 24, 30, 5], [-1.35, 27, 21, 4], [-2.5, 26, 16, 4.4], [-.7, 26, 24, 4.6], [.1, 25, 13, 3.6], [3.3, 25, 14, 4]]) tower(o.centre[0] + Math.cos(a) * r, o.centre[1] + Math.sin(a) * r, h, w);
    for (let i = 0; i < 10; i++) rock(o, i * 2.4 + 1, 6 + (i % 5) * 2.4, .6 + R() * 1.5, STONE[i % 2]);
    for (let i = 0; i < 9; i++) { const [X, Y, Z] = at(o, i * 2.4 + 2.2, 4.5 + (i % 5) * 2.6), h = .36 + i % 3 * .12; candle('flats', X, Y, Z, h, 6, 2); solid('flats', X, Z, h * .2); }
  }
  // Lanterns on bent posts along the paths, and crooked houses beside them.
  along.forEach(([x, z, a], i) => {
    if (i % 5 !== 2 || Math.hypot(x, z) < PIT + 1) return; const s = i % 2 ? 1 : -1, X = x - Math.sin(a) * 1.5 * s, Z = z + Math.cos(a) * 1.5 * s, y = ground(X, Z);
    lump('paths', roll, [X, y + .9, Z], [.09, .62, .09], WOOD[i % 2], [0, 0, .12 * s], .1); lump('paths', bead, [X - .1 * s, y + 2.45, Z], [.3, .12, .3], STONE[0]); glow(X - .1 * s, y + 2.1, Z, .24, .3, .24, FIRE[i % 3]); flames.push([X, y + 1.8, Z, 7, 2.2, 0]);
  });
  for (const [x, z, s, t] of [[19, -24, 1.5, 1.5], [22, -29, 1.1, 1.2], [-7, -26, 1.3, 1.7], [-19, -40, 1.8, 1.4], [-6, -44, 1.2, 1.9], [-4, -68, 1.6, 1.4], [3, -64, 1.1, 1.7], [30, -68, 1.7, 1.7], [29, -84, 2, 1.4], [13, -86, 1.4, 1.8], [4, -118, 2.1, 1.5], [-3, -112, 1.5, 1.9], [31, -112, 1.7, 1.6], [-29, -56, 2, 1.6], [-33, -50, 1.4, 1.3]]) house('houses', x, z, s, t);
  for (let i = 0; i < 60; i++) {               // lumps strewn between places, only ever seen from the air
    const x = -60 + R() * 120, z = 20 - R() * 210; if (Math.hypot(x, z) < 21 || offPath(x, z) < 5.5 || others.some(o => Math.hypot(x - o.centre[0], z - o.centre[1]) < o.radius + 5)) continue;
    const s = .8 + R() ** 2 * 3.6; lump('wild', s > 2 ? knob : bead, [x, ground(x, z) + s * .2, z], [s, s * (.5 + R() * .9), s], STONE[i % 2], [0, R() * 6, 0], .2);
  }
  for (const [k, b] of Object.entries(bin)) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(b.P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(b.C, 3)); g.setIndex(b.I); g.computeVertexNormals();
    if (k === 'glow') { root.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(1.7, 1.6, 1.5) }))); continue; }
    meshes.push(g); const m = new THREE.Mesh(g, k === 'pools' ? wet : clay); m.castShadow = ZONES[k] !== undefined; m.receiveShadow = true; root.add(m);
  }
  bake();

  // Candle flames, and a soft halo round everything that burns.
  const burning = flames.filter(f => f[5]), tear = new THREE.SphereGeometry(1, 6, 5); { const a = tear.attributes.position; for (let i = 0; i < a.count; i++) { const y = a.getY(i), q = y > 0 ? 1 - y * .75 : 1; a.setXYZ(i, a.getX(i) * q, y > 0 ? y * 2 : y, a.getZ(i) * q); } }
  const fires = new THREE.InstancedMesh(tear, new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 2.3, 1.3) }), burning.length); fires.frustumCulled = false; root.add(fires);
  const dot = new Uint8Array(64 * 64 * 4); for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) { const q = Math.max(0, 1 - Math.hypot(x - 31.5, y - 31.5) / 31); dot.set([255, 255, 255, 255 * q ** 2.6], (y * 64 + x) * 4); }
  const soft = new THREE.DataTexture(dot, 64, 64); soft.magFilter = soft.minFilter = THREE.LinearFilter; soft.needsUpdate = true;
  const hg = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(flames.flatMap(f => f.slice(0, 3)), 3));
  const halo = new THREE.PointsMaterial({ map: soft, color: '#ff9440', size: 3.4, transparent: true, opacity: .34, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }), halos = new THREE.Points(hg, halo); halos.frustumCulled = false; root.add(halos);
  let frame = -1;
  function update(t) {                       // flames move on whole frames, like everything filmed by hand
    const f = Math.floor(t * 12); if (f === frame || !root.visible) return; frame = f;
    const n = i => Math.sin(f * 1.9 + i * 2.7) * .6 + Math.sin(f * 3.1 + i) * .4; glowK.value = 1 + .05 * n(0); halo.opacity = .34 + .03 * n(4);
    burning.forEach(([x, y, z, , , s], i) => { const k = n(i); M.compose(v.set(x + s * .08 * k, y, z), Q.setFromEuler(E.set(0, 0, k * .14)), new THREE.Vector3(s * .62, s * (.95 + .12 * k), s * .62)); fires.setMatrixAt(i, M); }); fires.instanceMatrix.needsUpdate = true;
  }
  update(0);

  return { root, solids, update };
}
