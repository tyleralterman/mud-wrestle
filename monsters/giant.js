// One giant: loads the clay model and poses it by code, twelve photos a second like everything else.
// Bones rest unrotated, so a bone's own axes match the giant's. +Y up, faces +Z.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { giantClay } from './clay.js?v=1798244209';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion();
export const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
export const smooth = (x, a = 0, b = 1) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const mix = (a, b, k) => a + (b - a) * k;

// reach: how far in front of itself it strikes. r: size of the danger spot. warn: seconds of warning. speed: units a second.
export const KINDS = {
  longlegs: { reach: 10, r: 2.4, warn: 3.0, speed: 2.7, turn: .5, legs: ['FL', 'BR', 'FR', 'BL'], stride: 4.6, lift: 4.5, stepTime: 1.05, wide: 1 },
  gulp: { reach: 9.5, r: 2.7, warn: 3.2, speed: 2.1, turn: .6, legs: ['L', 'R'], stride: 3.6, lift: 1.7, stepTime: 1.0 },
  beak: { reach: 13, r: 2.1, warn: 2.8, speed: 2.8, turn: .8, legs: ['L', 'R'], stride: 5, lift: 4, stepTime: .95 },
  choir: { reach: 21, r: 2.9, warn: 3.4, speed: 1.7, turn: .4, legs: [] },
  worm: { reach: 0, r: 3.1, warn: 3.6, speed: 3.4, turn: 1.4, legs: [], scale: .8 },
};
export const HOLD = .9, BACK = 1.7;                    // how long a strike stays down, and how long it takes to pull back

const cache = new Map(), base = new URL('.', import.meta.url).href;
export function loadGiant(kind) {
  if (!cache.has(kind)) { const p = new GLTFLoader().loadAsync(`${base}${kind}.glb`); cache.set(kind, p); p.catch(() => cache.delete(kind)); }
  return cache.get(kind);
}

const a = V(), b = V(), c = V(), d = V(), q = Q(), q2 = Q(), m = new THREE.Matrix4();

export class Giant {
  constructor(kind, gltf, ground, on = {}) {
    this.kind = kind; this.K = KINDS[kind]; this.ground = ground; this.on = on; this.size = this.K.scale || 1;
    // The file is used by one giant at a time, so it needs no copy.
    this.root = gltf.scene; this.root.scale.setScalar(this.size); this.bones = {}; this.rest = {};
    this.root.traverse(o => { if (o.isMesh) { o.material = this.clay = giantClay({ wet: kind === 'worm' ? .05 : .3, lift: .16 }); o.frustumCulled = false; o.castShadow = false; o.receiveShadow = false; } if (o.isBone) this.bones[o.name] = o; });
    this.at0 ||= gltf.userData.rest ||= (() => { this.root.position.set(0, 0, 0); this.root.rotation.set(0, 0, 0); this.root.scale.setScalar(1); this.root.updateMatrixWorld(true); const r = {}; for (const n in this.bones) r[n] = { w: this.bones[n].getWorldPosition(V()), p: this.bones[n].position.clone() }; return r; })();
    this.root.scale.setScalar(this.size);
    this.pos = V(); this.yaw = 0; this.t = Math.random() * 9; this.acc = 1; this.frames = 0; this.strike = null; this.look = null; this.jaw = 0; this.jawGoal = 0; this.up = kind === 'worm' ? 0 : 1; this.upGoal = this.up; this.feet = {}; this.pace = 0; this.nod = 0; this.surge = 0;
  }
  rot(v, yaw = this.yaw) { const s = Math.sin(yaw), k = Math.cos(yaw), x = v.x; v.x = x * k + v.z * s; v.z = v.z * k - x * s; return v; }
  footHome(n, out) { out.copy(this.at0['foot' + n].w); out.y = 0; this.rot(out); out.x += this.pos.x; out.z += this.pos.z; return out; }
  place(x, z, yaw) {
    this.pos.set(x, this.ground(x, z), z); this.yaw = yaw;
    for (const n of this.K.legs) { const f = this.feet[n] = { at: V(), from: V(), to: V(), k: 1 }; this.footHome(n, f.at); f.at.y = this.ground(f.at.x, f.at.z); }
    this.acc = 1;
  }
  hit(s) { this.strike = s; if (this.kind === 'worm') return; const l = this.K.legs; if (this.kind === 'longlegs') this.limb = l.reduce((p, n) => this.feet[n].at.distanceToSquared(s.at) < this.feet[p].at.distanceToSquared(s.at) ? n : p, l[0]); else { a.copy(s.at).sub(this.pos); this.rot(a, -this.yaw); this.limb = a.x > 0 ? 'L' : 'R'; } }
  // 0 to 1 raise, then 1 to 2 falling, 2 down, back to 0. s.t runs from the start of the warning.
  beat() {
    const s = this.strike; if (!s) return { raise: 0, down: 0 }; const w = this.K.warn;
    return { raise: smooth(s.t, 0, w * .75) * (1 - smooth(s.t, w - .22, w)), down: clamp((s.t - (w - .22)) / .22) ** 2 * (1 - smooth(s.t, w + HOLD, w + HOLD + BACK)) };
  }
  update(dt) {
    this.t += dt; this.acc += dt;
    const moved = Math.hypot(this.pos.x - (this.px ?? this.pos.x), this.pos.z - (this.pz ?? this.pos.z)); this.px = this.pos.x; this.pz = this.pos.z;
    this.pace += ((dt > 0 ? moved / dt : 0) - this.pace) * Math.min(1, dt * 3); this.surge += moved;
    this.pos.y += (this.ground(this.pos.x, this.pos.z) - this.pos.y) * Math.min(1, dt * 2);
    this.up += clamp(this.upGoal - this.up, -dt * .45, dt * (this.strike ? 3.6 : .5));
    this.jaw += (this.jawGoal - this.jaw) * Math.min(1, dt * 7);
    if (this.kind === 'choir' && this.surge > 2.6) { this.surge = 0; this.on.step?.(this.pos, .7); }
    this.walk(dt);
    const landed = this.strike && this.strike.t >= this.K.warn && !this.strike.shown; if (landed) this.strike.shown = true;
    if (this.acc < 1 / 12 && !landed) return;
    this.acc = Math.min(this.acc % (1 / 12), 1 / 12); this.frames++; if (this.frames % 2 === 0) (this.clay.userData.boil ||= { value: 0 }).value = this.frames / 2 % 3;
    this.pose();
  }
  walk(dt) {
    const K = this.K, L = K.legs; if (!L.length) return;
    let moving = 0; for (const n of L) { const f = this.feet[n]; if (f.k < 1) { moving++; f.k = Math.min(1, f.k + dt / K.stepTime); const e = smooth(f.k); f.at.lerpVectors(f.from, f.to, e); f.at.y += Math.sin(Math.min(1, f.k * 1.08) * Math.PI) * K.lift; if (f.k >= 1) { f.at.copy(f.to); this.on.step?.(f.at, 1); } } }
    if (moving || this.strike) return;
    // the foot that has fallen furthest behind goes next
    let far = K.stride * (this.pace > .3 ? .5 : .28), best = null;
    for (const n of L) { const e = this.footHome(n, a).distanceTo(b.set(this.feet[n].at.x, 0, this.feet[n].at.z)); if (e > far) { far = e; best = n; } }
    if (!best) return;
    const f = this.feet[best]; f.k = 0; f.from.copy(f.at); this.footHome(best, f.to);
    c.set(this.pos.x - f.at.x, 0, this.pos.z - f.at.z); const v = this.vel; if (v) { f.to.x += v.x * K.stepTime * .9; f.to.z += v.z * K.stepTime * .9; }
    this.on.avoid?.(f.to); f.to.y = this.ground(f.to.x, f.to.z);
  }
  /* ----- posing ----- */
  set(n, x = 0, y = 0, z = 0) { this.bones[n]?.rotation.set(x, y, z, 'YXZ'); }
  shift(n, x, y, z) { const r = this.at0[n].p; this.bones[n].position.set(r.x + x, r.y + y, r.z + z); }
  world(n, out) { return out.setFromMatrixPosition(this.bones[n].matrixWorld); }
  // Swing bone n so its child points along dir. Clay has no hinges: always the shortest way round.
  aim(n, child, dir) {
    const o = this.bones[n]; o.parent.getWorldQuaternion(q); const r = d.copy(this.at0[child].w).sub(this.at0[n].w).normalize().applyQuaternion(q);
    q2.setFromUnitVectors(r, dir).multiply(q); o.quaternion.copy(q.invert().multiply(q2)); o.updateMatrixWorld(true);
  }
  limbTo(u, l, e, to, pole, flat) {                     // two-part leg or arm that ends at `to`
    const P = this.world(u, V()), l1 = this.at0[u].w.distanceTo(this.at0[l].w) * this.size, l2 = this.at0[l].w.distanceTo(this.at0[e].w) * this.size;
    const D = to.clone().sub(P), L = clamp(D.length(), Math.abs(l1 - l2) + .05, (l1 + l2) * .998); D.normalize();
    const x = (l1 * l1 - l2 * l2 + L * L) / (2 * L), h = Math.sqrt(Math.max(0, l1 * l1 - x * x)), n = pole.clone().addScaledVector(D, -pole.dot(D)).normalize();
    const k = P.clone().addScaledVector(D, x).addScaledVector(n, h), end = P.clone().addScaledVector(D, L);
    this.aim(u, l, k.clone().sub(P).normalize()); this.aim(l, e, end.sub(k).normalize());
    if (flat) { const o = this.bones[e]; o.parent.getWorldQuaternion(q); o.quaternion.copy(q.invert().multiply(q2.setFromAxisAngle(a.set(0, 1, 0), this.yaw))); }
  }
  // Bend a chain until its tip touches `to`, spreading the bend over every piece.
  bend(names, tip, to, most, k = 1) {
    if (k <= 0) return; const last = this.bones[names[names.length - 1]], start = names.map(n => this.bones[n].quaternion.clone());
    for (let r = 0; r < 14; r++) for (let i = names.length - 1; i >= 0; i--) {
      const o = this.bones[names[i]], T = last.localToWorld(a.copy(tip)), O = b.setFromMatrixPosition(o.matrixWorld); if (T.distanceTo(to) < .15) break;
      T.sub(O).normalize(); const G = c.copy(to).sub(O).normalize(); let an = Math.acos(clamp(T.dot(G), -1, 1)); if (an < 1e-3) continue;
      const ax = d.crossVectors(T, G).normalize(); an = Math.min(an, .16); o.parent.getWorldQuaternion(q); const w = o.getWorldQuaternion(Q()).premultiply(q2.setFromAxisAngle(ax, an)); const loc = q.invert().multiply(w);
      const lim = most, t = 2 * Math.acos(clamp(Math.abs(loc.w), 0, 1)); if (t > lim) loc.slerpQuaternions(Q(), loc.clone(), lim / t); o.quaternion.copy(loc); o.updateMatrixWorld(true);
    }
    if (k < 1) names.forEach((n, i) => this.bones[n].quaternion.slerpQuaternions(start[i], this.bones[n].quaternion.clone(), k));
    this.bones[names[0]].updateMatrixWorld(true);
  }
  pose() {
    const t = this.t, B = this.beat(), S = this.strike, K = this.K, g = this.root, sway = Math.sin(t * .9), breathe = Math.sin(t * 1.6);
    g.position.copy(this.pos); g.rotation.set(0, this.yaw, 0); g.scale.setScalar(this.size);
    const gaze = this.look ? clamp(wrap(Math.atan2(this.look.x - this.pos.x, this.look.z - this.pos.z) - this.yaw), -.9, .9) : Math.sin(t * .35) * .5;
    this.gaze = (this.gaze || 0) + clamp(gaze - (this.gaze || 0), -.09, .09);
    const twitch = Math.random() < .06 ? (Math.random() - .5) * .16 : 0;              // little wrong movements
    this[this.kind](t, B, S, K, sway, breathe, twitch); g.updateMatrixWorld(true);
  }
  footMean() { let y = 0; for (const n of this.K.legs) y += this.feet[n].at.y; return y / this.K.legs.length - this.pos.y; }
  longlegs(t, B, S, K, sway, breathe, tw) {
    const bob = breathe * .35 + this.footMean() * .25 - B.down * 2.2 + B.raise * 1.2; let lx = 0, lz = 0;
    if (S) { a.copy(S.at).sub(this.pos); this.rot(a, -this.yaw); lx = -a.x * .1 * B.raise + a.x * .14 * B.down; lz = -a.z * .1 * B.raise + a.z * .14 * B.down; }
    this.shift('body', sway * .5 + lx, bob, Math.sin(t * .7) * .4 + lz); this.set('body', lz * .05 + Math.sin(t * .8) * .03, this.gaze * .3, sway * .04 - lx * .05);
    this.set('head', .32 + breathe * .04 + B.raise * .2, this.gaze * .8, Math.sin(t * .5) * .14 + tw); this.set('jaw', .12 + .4 * this.jaw + breathe * .05);
    this.root.updateMatrixWorld(true);
    for (const n of K.legs) {
      const to = this.feet[n].at.clone(); to.y += 1.5;
      if (S && n === this.limb) { const up = V(mix(to.x, S.at.x, .85), to.y + 11, mix(to.z, S.at.z, .85)), dn = S.at.clone(); dn.y += 1.35; to.lerp(up, B.raise); if (S.t > K.warn - .22) to.lerpVectors(S.t < K.warn + HOLD ? up : to, dn, B.down); }
      const pole = this.at0['knee' + n].w.clone().sub(this.at0['hip' + n].w).setY(0).normalize(); this.rot(pole); pole.y = 1.1; this.limbTo('hip' + n, 'knee' + n, 'foot' + n, to, pole.normalize(), true);
    }
  }
  gulp(t, B, S, K, sway, breathe, tw) {
    let lift = 0; for (const n of K.legs) lift += (this.feet[n].at.y - this.pos.y) * (n === 'L' ? -1 : 1);
    this.shift('pelvis', lift * .35, breathe * .2 - 1 * B.down - .3 + Math.min(.5, Math.abs(lift) * .2), B.down * 2.4 - B.raise * .8); this.set('pelvis', B.down * .22 - B.raise * .06, this.gaze * .2, lift * .05);
    this.set('chest', B.down * .5 - B.raise * .16 + breathe * .025, this.gaze * .3, -lift * .04 + sway * .03); this.set('head', .28 - B.down * .3, this.gaze, tw * 2 + sway * .1);
    this.set('jaw', .06 + this.jaw * .3 + breathe * .03); this.root.updateMatrixWorld(true);
    for (const n of K.legs) {
      const s = n === 'L' ? 1 : -1, to = this.feet[n].at.clone(); to.y += 1.5; this.limbTo('hip' + n, 'knee' + n, 'foot' + n, to, this.rot(V(s * .3, 0, 1)), true);
      const f = this.rot(V(s * (9.4 + sway * .3), 4.6 + breathe * .4, 2 + Math.sin(t * 1.1 + s) * .5 - (this.feet[n].at.y - this.pos.y) * .8)).add(this.pos);
      if (S && n === this.limb) { const up = this.rot(V(s * 6.5, 30, 1)).add(this.pos), dn = S.at.clone(); dn.y += 3.4; f.lerp(up, B.raise); if (S.t > K.warn - .22) f.lerpVectors(S.t < K.warn + HOLD ? up : f, dn, B.down); }
      this.limbTo('arm' + n, 'fore' + n, 'fist' + n, f, this.rot(V(s, .1, -.7)).normalize()); const o = this.bones['fist' + n]; o.quaternion.identity();
    }
  }
  beak(t, B, S, K, sway, breathe, tw) {
    const crouch = 5.2 * B.down - .8 * B.raise; this.shift('body', sway * .25, breathe * .2 - .4 - crouch + this.footMean() * .15, B.down * 2.5 - B.raise * 1.2); this.set('body', .62 * B.down - .16 * B.raise + Math.sin(t * 1.1) * .02, this.gaze * .15, sway * .03);
    const N = ['n0', 'n1', 'n2', 'n3'], step = Math.sin(this.surge * .9) * .1; N.forEach((n, i) => this.set(n, [.35, .1, -.1, -.1][i] + step * (i < 2 ? 1 : -1) - B.raise * [.35, .3, .2, .1][i] + Math.sin(t * .9 - i * .6) * .05, this.gaze * .18, Math.sin(t * .6 - i * .5) * .05));
    this.set('n4', .38 + B.raise * .5, this.gaze * .3 + tw, Math.sin(t * .45) * .16 + tw * 2); this.set('jaw', .06 + .42 * this.jaw);
    const flap = .12 + B.raise * .9 + Math.abs(Math.sin(t * 1.3)) * .06; this.set('wingL', 0, 0, flap); this.set('wingR', 0, 0, -flap); this.root.updateMatrixWorld(true);
    if (S && B.down > 0) { const to = S.at.clone(); to.y += .1; this.bend([...N, 'n4'], V(0, -1, 10.6), to, 1.25, B.down); }
    for (const n of K.legs) { const to = this.feet[n].at.clone(); to.y += 1.3; this.limbTo('hip' + n, 'knee' + n, 'foot' + n, to, this.rot(V(0, 0, -1)), true); }
  }
  choir(t, B, S, K, sway, breathe, tw) {
    const N = ['c1', 'c2', 'c3', 'c4'], go = Math.sin(clamp(this.surge / 2.6) * Math.PI) * clamp(this.pace);
    this.set('c0', go * .06, 0, sway * .02); N.forEach((n, i) => this.set(n, .05 + go * .05 - B.raise * .16 + Math.sin(t * .8 - i * .8) * .045, this.gaze * .25 + Math.sin(t * (.4 + i * .13) + i * 2) * .22 + (i === 2 ? tw * 2 : 0), Math.sin(t * .7 - i * .9) * .07));
    this.root.updateMatrixWorld(true);
    if (S && B.down > 0) { const to = S.at.clone(); to.y += 2.4; this.bend(['c1', 'c2', 'c3', 'c4'], V(0, 4.4, .6), to, .75, B.down); }
  }
  worm(t, B, S, K, sway, breathe) {
    // up: 0 underground, 1 standing out of the sand
    this.root.position.y = this.pos.y - 34 * this.size * (1 - smooth(this.up)); const n = 9, wild = S && S.t > K.warn ? 1 : 0, curl = this.up * (wild ? .06 : .19), wave = S ? .05 : .07;
    for (let i = 0; i < n; i++) this.set('s' + i, i < 4 ? 0 : curl * (i > 4 ? 1.15 : .4) + Math.sin(t * 1.3 - i * .7) * wave * .5, i === 4 ? this.gaze : 0, Math.sin(t * 1.0 - i * .8) * wave);
    const open = .12 + this.jaw * .75 + breathe * .05; for (let j = 0; j < 4; j++) { const an = j * Math.PI / 2 + .4; this.bones['j' + j].quaternion.setFromAxisAngle(a.set(Math.sin(an), 0, -Math.cos(an)), open + Math.sin(t * 2 + j) * .04); }
  }
}
