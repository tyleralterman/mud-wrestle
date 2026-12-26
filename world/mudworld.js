// Lantern night: the mud pit, its candles, the crooked village around it, the sky, the lights and all flying mud.
// Covers about 17 units round the origin; world/land.js carries on from there.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clayMaterial } from './clay.js?v=1798244209';
import { createParts } from './parts.js?v=1798244209';
import { createHands } from './hands.js?v=1798244209';

export const NIGHT = { haze: '#22345a', low: '#34507c', high: '#111a38', ground: '#43444f', ground2: '#595a64', mud: '#2c211f', mud2: '#46342d', candle: '#ffb878', moon: '#9db8ff' };
const step = THREE.MathUtils.smoothstep, mix = THREE.MathUtils.lerp, TAU = Math.PI * 2, FPS = 12;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

const file = await new GLTFLoader().loadAsync(new URL('./world.glb?v=1798244209', import.meta.url).href);
const shape = {}; file.scene.traverse(o => { if (o.isMesh) shape[o.name] = o.geometry; });
const clayTile = new THREE.TextureLoader().load(new URL('./clay.jpg?v=1798244209', import.meta.url).href);
clayTile.wrapS = clayTile.wrapT = THREE.RepeatWrapping;

// Repeatable scatter, the same on both phones.
let seed = 1225; const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const wob = (x, z) => Math.sin(x * 1.3 + 1.7 * Math.sin(z * .9)) * Math.cos(z * 1.1 - .8 * Math.sin(x * .7));

/* ---------- ground ---------- */
const PIT = 2.05;                               // radius of the crest of the mud wall
function land(x, z) {
  const q = Math.hypot(x, z);
  return mix(.04 + step(q, 2.7, 6) * (.12 + .15 * wob(x * .8, z * .8)) + .02 * wob(x * 3, z * 3) + step(q, 8, 15) * (.9 + .5 * wob(x * .33 + 2, z * .33)), 1.55, step(q, 14, 16));
}
/** The pit's rim: a coil of mud pressed down with a thumb all the way round, like a pie. */
function wall(x, z) {
  const a = Math.atan2(z, x), q = Math.hypot(x, z) + .05 * Math.sin(3 * a + 1) + .03 * Math.sin(7 * a);
  const k = Math.max(0, 1 - ((q - PIT) / .36) ** 2), thumb = Math.max(0, .5 + .5 * Math.cos(a * 22 + .6 * Math.sin(5 * a) + (q - PIT) * 3.2)) ** 1.6;
  return .33 * k ** .62 * (1 - .42 * thumb * Math.min(1, k * 1.5)) * (1 + .06 * wob(x * 5, z * 5));
}
const floorAt = (x, z) => { const q = Math.hypot(x, z); return q < 2.5 ? Math.max(wall(x, z), q > PIT ? land(x, z) * step(q, PIT, 2.45) : -.02) : land(x, z); };

/* ---------- where everything stands. North (-z) stays open, so far-off places show ---------- */
const candles = [], houses = [], trees = [], rocks = [], solid = [];
const SPAWNS = [[-6.2, 3.4], [5.8, -4.2]];
const free = (x, z, r) => SPAWNS.every(([a, b]) => Math.hypot(x - a, z - b) > r + 1.1) && solid.every(([a, b, s]) => Math.hypot(x - a, z - b) > r + s + .15);
const north = (x, z) => z < 0 && Math.abs(x) < -z * .62;
const candle = (x, z, size, s = 1) => { candles.push({ x, z, size, s, turn: R() * 6 }); solid.push([x, z, .15 * s]); };
for (const [a, size, s] of [[20, 1, .95], [52, 0, 1], [92, 0, .9], [128, 1, .9], [172, 2, .95], [214, 1, 1.05], [240, 0, 1], [302, 0, .95], [330, 2, 1]]) { const t = a * Math.PI / 180; candle(Math.cos(t) * 2.62, Math.sin(t) * 2.62, size, s); }
for (const [x, z, s, kind] of [[-8.4, -4.6, 1.0, 0], [7.2, -9.0, 1.0, 1], [8.3, 3.2, 1.05, 1], [-5.6, 8.0, 1.0, 1], [12.6, -5.5, 1.35, 0], [-13.2, -8.0, 1.5, 1], [-13.2, 3.4, 1.35, 0], [5.6, 12.6, 1.4, 0], [13.2, 8.2, 1.5, 1], [-9.8, 11.2, 1.5, 0], [-2.0, 14.4, 1.3, 1]]) { houses.push({ x, z, s, kind }); solid.push([x, z, .95 * s]); }
for (const [x, z, s] of [[4.4, 5.6, 1.0], [-4.9, -5.6, 1.1], [9.4, -1.6, .95], [9.2, -6.6, 1.0], [-9.6, .2, 1.15], [.4, 9.2, 1.1]]) { trees.push({ x, z, s, turn: R() * 6 }); solid.push([x, z, .3 * s]); }
for (const [x, z] of [[-3.9, 2.6], [3.8, -2.7], [-6.9, 5.5], [6.9, -6.1], [2.2, 4.4], [-3.2, -3.4], [5.9, 2.3], [-6.9, -1.7]])   // little gatherings of candles along the ways in
  for (let i = 0, n = 2 + (R() * 2 | 0); i < n; i++) { const a = i / n * TAU + R(), X = x + Math.cos(a) * .36, Z = z + Math.sin(a) * .36; if (free(X, Z, 0)) candle(X, Z, (i + (R() * 3 | 0)) % 3, .7 + R() * .35); }
for (let i = 0; i < 120 && rocks.length < 34; i++) { const a = R() * TAU, r = 3.6 + R() * 11.5, x = Math.cos(a) * r, z = Math.sin(a) * r, s = .16 + R() ** 2 * (north(x, z) ? .4 : r > 11.5 ? 1.1 : .5); if (!free(x, z, s)) continue; rocks.push({ x, z, s, turn: R() * 6, kind: i % 3, tall: .7 + R() * .7 }); solid.push([x, z, s * .95]); }

// Candlelight painted into the clay: real lamps are costly on a phone, and these never move.
const fires = [...candles.map(c => [c.x, c.z, .85 + .3 * c.size, .9]), ...houses.map(h => { const l = Math.hypot(h.x, h.z), k = 1.2 * h.s; return [h.x - h.x / l * k, h.z - h.z / l * k, 1.9 * h.s, 1.1]; }), ...trees.map(t => [t.x, t.z, 1.9, .8])];
const lit = (x, z) => { let s = 0; for (const [a, b, r, k] of fires) { const d = ((x - a) ** 2 + (z - b) ** 2) / (r * r); if (d < 6) s += k * Math.exp(-d); } return Math.min(1.7, s); };

export async function createMudWorld({ scene, renderer, camera }) {
  const events = {}, emit = (n, d) => (events[n] || []).forEach(f => f(d));
  const root = new THREE.Group(); scene.add(root);
  scene.background = new THREE.Color(NIGHT.low); scene.fog = new THREE.Fog(NIGHT.haze, 9, 40);

  /* ---------- light: warm from the front, moon from behind, and a flicker that follows the players ---------- */
  scene.add(new THREE.HemisphereLight('#7f9ae6', '#3c2a34', 1.15));
  const key = new THREE.DirectionalLight('#ffd9b4', 1.9), moonlight = new THREE.DirectionalLight(NIGHT.moon, 2.9), KEY = V(-2.5, 5, 3.5);
  key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -.0006; key.shadow.normalBias = .02;
  Object.assign(key.shadow.camera, { left: -2.7, right: 2.7, top: 2.7, bottom: -2.7, near: .5, far: 12 }); moonlight.position.set(-4, 4.5, -6);
  const lamp = new THREE.PointLight('#ffbe88', 3, 6.5, 1.8); lamp.position.set(.2, 1.1, 1.5);
  scene.add(key, key.target, moonlight, lamp);

  /* ---------- sky: a clay wall smeared upward by thumb, with a stuck-on moon and stars ---------- */
  const sky = new THREE.Group(); scene.add(sky);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(24, 48, 28), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false,
    uniforms: { t: { value: clayTile }, a: { value: new THREE.Vector3(...hex(NIGHT.haze)) }, b: { value: new THREE.Vector3(...hex(NIGHT.low)) }, c: { value: new THREE.Vector3(...hex(NIGHT.high)) } },
    vertexShader: 'varying vec3 p; void main(){ p = position / 24.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `varying vec3 p; uniform sampler2D t; uniform vec3 a, b, c;
void main(){ float s = atan(p.z, p.x) / 6.28318, y = p.y; vec3 k = texture2D(t, vec2(s * 5., y * 1.1)).rgb - .5, m = texture2D(t, vec2(s * 2., y * .5 + .3)).rgb - .5;
float h = y + .10 * m.b + .03 * sin(s * 25.13) ; vec3 q = mix(a, b, smoothstep(.0, .16, h)); q = mix(q, c, smoothstep(.14, .75, h));
float r = (k.g * .9 - k.r * .5) + (m.g - m.r) * .5; gl_FragColor = vec4(q * (1. + smoothstep(.0, .1, y) * (r * .75 + m.b * .7)), 1.); }`,
  })); dome.renderOrder = -5;
  const flat = (o = {}) => new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, depthWrite: false, toneMapped: false, ...o });
  const moon = new THREE.Mesh(shape.glow_moon, flat({ depthWrite: true })); moon.renderOrder = -3; moon.scale.setScalar(1.05); const moons = [moon, moon.clone()];
  moons[0].position.set(14.9, 2.35, -13.3); moons[1].position.set(-13, 3.6, 14); moons[1].scale.setScalar(1.6); moons.forEach(m => m.lookAt(0, 0, 0));
  const stars = new THREE.InstancedMesh(shape.blob, new THREE.MeshBasicMaterial({ fog: false, depthWrite: false, toneMapped: false }), 90); stars.renderOrder = -4; stars.frustumCulled = false;
  const O = new THREE.Object3D(), C = new THREE.Color();
  for (let i = 0; i < 90; i++) { const a = R() * TAU, y = .05 + R() ** 1.6 * .85, r = Math.sqrt(1 - y * y) * 23; O.position.set(Math.cos(a) * r, y * 23, Math.sin(a) * r); O.rotation.set(R() * 6, R() * 6, 0); O.scale.setScalar(.06 + R() ** 3 * .16); O.updateMatrix(); stars.setMatrixAt(i, O.matrix); stars.setColorAt(i, C.set(i % 5 ? '#d5def5' : '#ffc27a').multiplyScalar(.75 + R() * .25)); }
  sky.add(dome, stars, ...moons);

  /* ---------- ground and mud wall: one sheet, fine near the pit and coarse far off ---------- */
  const paint = (g, tint) => { const p = g.attributes.position, c = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { tint(p.getX(i), p.getZ(i), p.getY(i)); c.set([C.r, C.g, C.b], i * 3); } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g; };
  const warm = new THREE.Color('#ff9a4a'), c1 = new THREE.Color(), glow = (x, z, k = 1) => { const l = lit(x, z) * k; C.r += C.r * l * 1.7 + warm.r * l * .07; C.g += C.g * l * .85 + warm.g * l * .05; C.b += C.b * l * .1; };
  const g1 = new THREE.Color(NIGHT.ground), g2 = new THREE.Color(NIGHT.ground2), m1 = new THREE.Color(NIGHT.mud), m2 = new THREE.Color(NIGHT.mud2), beyond = new THREE.Color('#545259');
  const rings = [1.62, 1.74, 1.8, 1.86, 1.92, 1.98, 2.04, 2.1, 2.16, 2.22, 2.28, 2.34, 2.4, 2.48, 2.6, 2.8, 3.1, 3.5, 4, 4.6, 5.3, 6.1, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17], SEG = 176, P = [], I = [];
  rings.forEach((r, j) => { for (let i = 0; i < SEG; i++) { const a = i / SEG * TAU, x = Math.cos(a) * r, z = Math.sin(a) * r; P.push(x, j ? floorAt(x, z) : -.12, z); if (j) { const n = (i + 1) % SEG, a0 = (j - 1) * SEG; I.push(a0 + i, a0 + n, j * SEG + i, a0 + n, j * SEG + n, j * SEG + i); } } });
  const soil = (x, z, y) => { const q = Math.hypot(x, z) + .10 * wob(x * 4, z * 4); C.copy(m1).lerp(m2, step(y, .02, .3) * .9 + .1).multiplyScalar(1.25); c1.copy(g1).lerp(g2, .5 + .5 * wob(x, z)).lerp(beyond, step(q, 11, 17)); const o = step(q, 2.35, 2.75); C.lerp(c1, o); glow(x, z, .4 + .6 * o); };
  const sheet = new THREE.BufferGeometry(); sheet.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); sheet.setIndex(I); sheet.computeVertexNormals();
  paint(sheet, soil);
  const earth = new THREE.Mesh(sheet, clayMaterial({ vertexColors: true, roughness: .72, size: 1.5, bump: 2.6 })); earth.receiveShadow = true; root.add(earth);
  // A hem laid over the land beyond, fading out, so no edge shows from the air. The land has no gaps from 17.4 on.
  const hem = new THREE.RingGeometry(15.5, 23, 88, 12).rotateX(-Math.PI / 2), hp = hem.attributes.position; for (let i = 0; i < hp.count; i++) hp.setY(i, floorAt(hp.getX(i), hp.getZ(i)));
  hem.computeVertexNormals(); paint(hem, soil); const rgb = hem.attributes.color, rgba = new Float32Array(rgb.count * 4); for (let i = 0; i < rgb.count; i++) rgba.set([rgb.getX(i), rgb.getY(i), rgb.getZ(i), 1 - step(Math.hypot(hp.getX(i), hp.getZ(i)), 17.4, 23)], i * 4);
  hem.setAttribute('color', new THREE.BufferAttribute(rgba, 4));
  const fade = new THREE.Mesh(hem, clayMaterial({ vertexColors: true, roughness: .72, size: 1.5, bump: 2.6, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 })); fade.receiveShadow = true; fade.visible = false; root.add(fade);
  let laid = false; const drape = () => { laid = true; for (let i = 0; i < hp.count; i++) { const x = hp.getX(i), z = hp.getZ(i); hp.setY(i, Math.max(floorAt(x, z), api.groundAt(x, z)) + .07 * step(Math.hypot(x, z), 15.5, 16.2)); } hp.needsUpdate = true; hem.computeVertexNormals(); hem.computeBoundingSphere(); };

  // Wet mud inside the ring: a sheet that dents, ripples and slowly oozes flat again.
  const N = 64, SIZE = 4.0, geo = new THREE.PlaneGeometry(SIZE, SIZE, N - 1, N - 1).rotateX(-Math.PI / 2), pos = geo.attributes.position;
  const base = new Float32Array(N * N), h = new Float32Array(N * N), vel = new Float32Array(N * N);
  for (let i = 0; i < N * N; i++) { const x = pos.getX(i), z = pos.getZ(i), q = Math.hypot(x, z); base[i] = -.025 + .016 * wob(x * 2.6, z * 2.6) + .008 * wob(x * 7, z * 7) - step(q, 1.95, 2.2) * .3; pos.setY(i, base[i]); }
  geo.computeVertexNormals(); paint(geo, (x, z) => { C.copy(m1).lerp(m2, .5 + .4 * wob(x * 1.5, z * 1.5)).multiplyScalar(1.1); glow(x, z, .3); });
  const sheen = reflections(renderer), wet = { envMap: sheen, envMapIntensity: 1.1, roughness: .24 };
  const mud = new THREE.Mesh(geo, clayMaterial({ vertexColors: true, size: 1.7, bump: 1.5, ...wet })); mud.receiveShadow = true; root.add(mud);
  let calm = 1;                                   // seconds since the mud last moved; the sheet rests when it is still
  const press = (x, z, r, d, rim = .6) => { if (Math.hypot(x, z) > 2.1 + r) return; calm = 0; for (let i = 0; i < N * N; i++) { const q = Math.hypot(pos.getX(i) - x, pos.getZ(i) - z) / r; if (q < 2) { h[i] += -d * Math.exp(-q * q * 2.4) + d * rim * Math.exp(-((q - 1.15) ** 2) * 14); vel[i] -= d * 4 * Math.exp(-q * q * 3); } } };

  /* ---------- standing things, each kind one draw call ---------- */
  const clay = clayMaterial({ vertexColors: true, roughness: .7, size: .9, bump: 2.6 }), glows = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const stand = (name, list, put, { mat = clay, shadow = true, tint } = {}) => {
    const m = new THREE.InstancedMesh(shape[name], mat, list.length); m.castShadow = shadow; m.receiveShadow = mat === clay;
    list.forEach((o, i) => { O.position.set(o.x, floorAt(o.x, o.z), o.z); O.rotation.set(0, o.turn || 0, 0); O.scale.setScalar(o.s || 1); put?.(o); O.updateMatrix(); m.setMatrixAt(i, O.matrix); if (tint) { tint(o); m.setColorAt(i, C); } });
    m.computeBoundingSphere(); root.add(m); return m;
  };
  const TALL = [.42, .72, 1.08], home = o => { O.rotation.y = Math.atan2(-o.x, -o.z) + .25 * Math.sin(o.x); O.position.y -= .06; };
  const wax = [0, 1, 2].map(k => stand('candle' + k, candles.filter(c => c.size === k)));
  const lits = [0, 1, 2].flatMap(k => candles.filter(c => c.size === k)); lits.forEach(c => { c.y = floorAt(c.x, c.z) + (TALL[c.size] + .07) * c.s; });
  const flame = stand('glow_flame', lits, null, { mat: glows, shadow: false });
  for (const k of [0, 1]) { const list = houses.filter(o => o.kind === k); stand('house' + k, list, home, { shadow: false }); stand('glow_house' + k, list, home, { mat: glows, shadow: false }); }
  const sink = o => { O.position.y -= .04; };
  stand('tree', trees, sink); stand('glow_tree', trees, sink, { mat: glows, shadow: false });
  for (const k of [0, 1, 2]) stand('rock' + k, rocks.filter(o => o.kind === k), o => { O.scale.y *= o.tall; }, { tint: o => { C.setRGB(1, 1, 1); const l = lit(o.x, o.z); C.setRGB(1 + l * 1.0, 1 + l * .35, 1); } });

  // Soft halos round the flames and windows.
  const halo = document.createElement('canvas'); halo.width = halo.height = 64; { const c = halo.getContext('2d'), g = c.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,190,110,.75)'); g.addColorStop(.25, 'rgba(255,140,60,.28)'); g.addColorStop(1, 'rgba(255,110,40,0)'); c.fillStyle = g; c.fillRect(0, 0, 64, 64); }
  const puffs = (list, size) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(list.flat(), 3)); const m = new THREE.Points(g, new THREE.PointsMaterial({ map: new THREE.CanvasTexture(halo), size, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); root.add(m); return m; };
  const small = puffs(lits.map(c => [c.x, c.y + .06, c.z]), 1.0);
  puffs([...houses.map(o => { const a = Math.atan2(-o.x, -o.z); return [o.x + Math.sin(a) * o.s * .9, floorAt(o.x, o.z) + 1.5 * o.s, o.z + Math.cos(a) * o.s * .9]; }), ...trees.map(t => [t.x, floorAt(t.x, t.z) + 1.6 * t.s, t.z])], 3.4);

  /* ---------- flying mud ---------- */
  const MAX = 260, mudClay = clayMaterial({ vertexColors: true, size: 5, bump: 1, ...wet, roughness: .3 }), blobs = new THREE.InstancedMesh(shape.blob, mudClay, MAX); blobs.castShadow = true; blobs.frustumCulled = false; blobs.count = 0; scene.add(blobs);
  const bits = Array.from({ length: MAX }, () => ({ life: 0, p: V(), v: V(), s: 0, flat: 0, spin: 0 })); let next = 0;
  const up = V(0, 1, 0), tmp = V(), S = V(), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), rnd = Math.random;
  const spray = (at, dir, n, speed, spread, size) => { for (let i = 0; i < n; i++) { const b = bits[next++ % MAX]; b.p.copy(at); b.v.copy(dir).multiplyScalar(speed * (.35 + rnd())); b.v.x += (rnd() - .5) * spread; b.v.y += rnd() * spread * .7; b.v.z += (rnd() - .5) * spread; b.s = size * (.35 + rnd() ** 2); b.life = 3.5; b.flat = 0; b.spin = rnd() * 6; } };
  // The big splash is a row of six sculpted models swapped one after another, the way puppet films do it.
  const FRAMES = [0, 1, 2, 3, 4, 5].map(i => shape['crown' + i]), splashes = Array.from({ length: 4 }, () => { const m = new THREE.Mesh(FRAMES[0], mudClay); m.visible = false; m.castShadow = true; m.userData.t = 9; scene.add(m); return m; }); let turn = 0;
  const splash = (p, size) => { const m = splashes[turn++ % 4]; m.position.set(p.x, api.ground(p.x, p.z), p.z); m.rotation.y = rnd() * 6; m.userData = { t: 0, size }; m.scale.setScalar(size); m.geometry = FRAMES[0]; m.visible = true; };
  const splat = {
    hit(p, d, k = .7) { spray(p, d, 14 + 40 * k, 2 + 3 * k, 2.2 + 2.5 * k, .035 + .04 * k); emit('splat', { power: k }); },
    stomp(p, k = .5) { const big = Math.max(1, k); press(p.x, p.z, .22 + .2 * k, .06 + .1 * Math.min(1, k)); spray(tmp.set(p.x, p.y + .04, p.z), up, Math.min(90, 6 + 18 * k), (1 + 2 * Math.min(1, k)) * Math.sqrt(big), 1.6 * big, .03 * big); if (k > .6) splash(p, .3 + .35 * k); },
    slide(p, d) { press(p.x, p.z, .18, .035); spray(tmp.set(p.x, p.y > .1 ? p.y : .04, p.z), d, 3, 1.4, 1.2, .028); },
    crown(p) { press(p.x, p.z, .55, .24, .8); splash(p, 1); for (let i = 0; i < 44; i++) { const a = i / 44 * TAU; spray(tmp.set(p.x + Math.cos(a) * .3, api.ground(p.x, p.z) + .06, p.z + Math.sin(a) * .3), V(Math.cos(a) * .55, 1, Math.sin(a) * .55), 2, 3.6, .7, .055); } emit('splat', { power: 1 }); },
    lens(k = .6) { window.dispatchEvent(new CustomEvent('lens-mud', { detail: k })); },
  };

  const parts = createParts({ scene }), hands = createHands({ scene, camera, parts, emit });
  let t = 0, frame = -1, mode = 'fight'; const focus = V(), eye = V(), side = V(), ahead = V();
  function photograph() {                          // twelve times a second: flames are swapped, lights waver
    const f = (a, b) => { const s = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return s - Math.floor(s); };
    key.intensity = 1.85 + .14 * f(frame, 1); lamp.intensity = 2.5 + .9 * f(frame, 2); small.material.size = .94 + .14 * f(frame, 3);
    // candles standing between the camera and the players duck out of the shot
    camera.getWorldPosition(eye); ahead.set(focus.x - eye.x, 0, focus.z - eye.z); const far = ahead.length() || 1; ahead.divideScalar(far); side.set(-ahead.z, 0, ahead.x);
    const at = small.geometry.attributes.position; const seen = [0, 0, 0];
    lits.forEach((c, i) => {
      const dx = c.x - eye.x, dz = c.z - eye.z, z = dx * ahead.x + dz * ahead.z, x = Math.abs(dx * side.x + dz * side.z);
      const hide = mode === 'fight' ? z < far - .9 && Math.hypot(c.x, c.z) < 5 && (z < .8 || x / z < .34)
        : Math.abs(c.y - eye.y) < 3 && (dx * dx + dz * dz < 3.2 || z > 0 && z < far - .25 && x < .55 && c.y + .15 > mix(eye.y, focus.y, z / far)), s = hide ? 0 : c.s, k = c.size, n = seen[k]++;
      O.position.set(c.x, c.y, c.z); O.rotation.set(.16 * (f(frame, i) - .5), f(frame, i + 9) * 6, .22 * (f(i, frame) - .5)); O.scale.set(s, s * (.85 + .4 * f(frame, i + 40)), s); O.updateMatrix(); flame.setMatrixAt(i, O.matrix);
      if (c.hidden !== hide) { c.hidden = hide; O.position.y = floorAt(c.x, c.z); O.rotation.set(0, c.turn, 0); O.scale.setScalar(s); O.updateMatrix(); wax[k].setMatrixAt(n, O.matrix); wax[k].instanceMatrix.needsUpdate = true; at.setY(i, hide ? -50 : c.y + .06); at.needsUpdate = true; }
    });
    flame.instanceMatrix.needsUpdate = true;
  }

  const api = {
    splat, parts, hands, mudY: 0, spawns: SPAWNS, groundAt: null, palette: NIGHT,
    /** Height of the ground, ignoring anything standing on it. */
    ground(x, z) { return api.groundAt ? api.groundAt(x, z) : floorAt(x, z); },
    setMode(m) { mode = m; [scene.fog.near, scene.fog.far] = [9, 40]; frame = -1; if (m !== 'roam') api.follow(V()); },
    follow(p) { focus.copy(p); key.position.copy(p).add(KEY); key.target.position.copy(p); key.target.updateMatrixWorld(); lamp.position.set(p.x + .2, p.y + 1.15, p.z + 1.4); },
    walk(p, rad = .35) {
      if (rad > 0) {
        for (const [x, z, s] of solid) { const dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz) || 1e-3, m = s + rad; if (d < m) { p.x = x + dx / d * m; p.z = z + dz / d * m; } }
        const q = Math.hypot(p.x, p.z); if (q > 10.6) { p.x *= 10.6 / q; p.z *= 10.6 / q; }
      }
      p.y = floorAt(p.x, p.z); return p;
    },
    on(n, f) { (events[n] ||= []).push(f); },
    update(dt) {
      hands.update(dt); fade.visible = !!api.groundAt; if (fade.visible && !laid) drape(); sky.position.copy(camera.position); t += dt;
      const n = Math.floor(t * FPS); if (n !== frame) { frame = n; photograph(); }
      if (dt > 0 && calm < 4) {
        calm += dt;
        for (let y = 1; y < N - 1; y++) for (let x = 1; x < N - 1; x++) { const i = y * N + x; vel[i] += ((h[i - 1] + h[i + 1] + h[i - N] + h[i + N]) * .25 - h[i]) * 150 * dt - h[i] * 1.1 * dt; vel[i] *= 1 - 5 * dt; }
        for (let i = 0; i < N * N; i++) { h[i] += vel[i] * dt; pos.setY(i, base[i] + h[i]); }
        pos.needsUpdate = true; geo.computeVertexNormals();
      }
      for (const m of splashes) if (m.visible) { const u = m.userData; u.t += dt; const i = Math.floor(u.t * FPS / 1.25); if (i > 5) m.visible = false; else m.geometry = FRAMES[i]; }
      let live = 0;                              // only blobs in play are drawn
      for (const b of bits) {
        if (b.life <= 0) continue; b.life -= dt;
        if (!b.flat) {
          b.v.y -= 9 * dt; b.p.addScaledVector(b.v, dt); const g = api.ground(b.p.x, b.p.z);
          if (b.p.y < g + .02 && b.v.y < 0) { b.flat = 1; b.p.y = g + .008; if (b.p.x ** 2 + b.p.z ** 2 < 4) b.life = Math.min(b.life, .5 + rnd() * .5); if (b.s > .05) press(b.p.x, b.p.z, .12, .02); }
          const l = b.v.length(); Q.setFromUnitVectors(up, tmp.copy(b.v).divideScalar(l || 1)); S.set(b.s, b.s * (1 + l * .13), b.s);
        } else { const k = Math.min(1, b.life); Q.setFromAxisAngle(up, b.spin); S.set(b.s * 1.9 * k, b.s * .24 * k, b.s * 1.7 * k); }
        M.compose(b.p, Q, S); blobs.setMatrixAt(live++, M);
      }
      blobs.count = live; if (live) blobs.instanceMatrix.needsUpdate = true;
    },
  };
  return api;
}

function hex(s) { return [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16) / 255); }

// What wet mud mirrors: a blue night with a row of candles in it.
function reflections(renderer) {
  const s = new THREE.Scene(), add = (g, c, x, y, z, k = 1) => { const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide })); m.position.set(x, y, z); s.add(m); };
  add(new THREE.SphereGeometry(20, 16, 12), '#27406e', 0, 0, 0, .8); add(new THREE.CircleGeometry(20, 16).rotateX(-Math.PI / 2), '#2a1a16', 0, -1.5, 0);
  add(new THREE.SphereGeometry(2.4, 12, 8), '#cfdcff', -8, 9, -12, 7);
  for (let i = 0; i < 9; i++) { const a = i / 9 * TAU + .3; add(new THREE.SphereGeometry(.7, 8, 6), '#ff9a48', Math.cos(a) * 9, 1.6 + (i % 3) * 1.1, Math.sin(a) * 9, 16); }
  const p = new THREE.PMREMGenerator(renderer), t = p.fromScene(s, .03).texture; p.dispose(); return t;
}
