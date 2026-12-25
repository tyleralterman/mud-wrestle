// The growing shadow, jumping pebbles, flying clods and footprints around a giant.
import * as THREE from 'three';
import { giantClay } from './clay.js?v=1798243174';

const lumpy = (geo, k, f) => { const p = geo.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), s = 1 + k * (Math.sin(x * f + 1.3) * Math.cos(y * f * .9 + z * f) + .5 * Math.sin(z * f * 2.1 + x)); p.setXYZ(i, x * s, y * s, z * s); } geo.computeVertexNormals(); return paint(geo); };
const paint = geo => { const n = geo.attributes.position.count; geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3)); return geo; };
const RINGS = 9, SEG = 40, PEB = 34, CLODS = 70, PRINTS = 10;

export class Dirt {
  constructor(scene, ground, kind, color = kind === 'worm' ? '#c98d42' : '#9c4229') {
    this.scene = scene; this.ground = ground; this.kind = kind; this.g = new THREE.Group(); scene.add(this.g); this.t = 0;
    this.clay = giantClay({ tint: color, wet: .2 });
    // shadow: a disc laid over the bumps of the ground
    const pos = new Float32Array((RINGS * SEG + 1) * 3), al = new Float32Array(RINGS * SEG + 1), ix = []; al[0] = 1;
    for (let r = 0; r < RINGS; r++) for (let s = 0; s < SEG; s++) { const i = 1 + r * SEG + s, j = 1 + r * SEG + (s + 1) % SEG; al[i] = r > RINGS - 2 ? 0 : 1; if (!r) ix.push(0, j, i); else ix.push(i - SEG, j - SEG, i, i, j - SEG, j); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('al', new THREE.BufferAttribute(al, 1)); geo.setIndex(ix);
    this.dark = new THREE.Mesh(geo, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6, side: THREE.DoubleSide, uniforms: { k: { value: 0 } }, vertexShader: 'attribute float al; varying float a; void main(){ a = al; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1. ); }', fragmentShader: 'uniform float k; varying float a; void main(){ gl_FragColor = vec4( .035, .008, .004, k * smoothstep( 0., .75, a ) ); }' }));
    this.dark.frustumCulled = false; this.dark.visible = false; this.dark.renderOrder = 2; this.g.add(this.dark);
    const inst = (geo, n) => { const m = new THREE.InstancedMesh(geo, this.clay, n); m.frustumCulled = false; m.castShadow = false; for (let i = 0; i < n; i++) m.setMatrixAt(i, ZERO); this.g.add(m); return m; };
    const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
    this.lumps = inst(lumpy(new THREE.SphereGeometry(1, 11, 8), .2, 2.4), PEB + CLODS);
    this.P = Array.from({ length: PEB }, (_, i) => ({ a: i / PEB * 6.283 + Math.random() * .15, s: .07 + Math.random() * .1, h: 0, v: 0, r: .95 + Math.random() * .2 })); this.C = Array.from({ length: CLODS }, () => ({ life: 0, p: new THREE.Vector3(), v: new THREE.Vector3(), s: 0, r: 0 })); this.ci = 0;
    this.prints = inst(lumpy(new THREE.TorusGeometry(1, .3, 7, 22).rotateX(-Math.PI / 2), .16, 3.1), PRINTS); this.R = Array.from({ length: PRINTS }, () => ({ life: 0 })); this.ri = 0;
    if (kind === 'worm') { this.mound = new THREE.Mesh(lumpy(new THREE.SphereGeometry(1, 26, 14), .13, 3.4), this.clay); this.g.add(this.mound); }
    this.M = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(); this.s = new THREE.Vector3(); this.v = new THREE.Vector3();
  }
  shadow(at, r) { this.at = at; this.r = r; this.k = 0; this.fading = 1; this.dark.visible = true; this.drape(.25); }
  drape(size) {
    const p = this.dark.geometry.attributes.position, { x, z } = this.at; p.setXYZ(0, x, this.ground(x, z) + .05, z);
    for (let r = 0; r < RINGS; r++) for (let s = 0; s < SEG; s++) { const a = s / SEG * 6.283, q = (r + 1) / RINGS * this.r * size * 1.1 * (1 + .06 * Math.sin(a * 3 + 1) + .035 * Math.sin(a * 7)), X = x + Math.cos(a) * q, Z = z + Math.sin(a) * q; p.setXYZ(1 + r * SEG + s, X, this.ground(X, Z) + .05, Z); }
    p.needsUpdate = true;
  }
  grow(k, dt) { this.k = k; this.tick = (this.tick || 0) + dt; if (this.tick > 1 / 12) { this.tick = 0; this.drape(.35 + .65 * Math.min(1, k * 1.6)); } this.dark.material.uniforms.k.value = .28 + .5 * k; for (const p of this.P) if (p.h <= 0 && Math.random() < dt * (2 + 12 * k)) p.v = 1 + 2.4 * k * Math.random(); }
  fade(dt) { this.fading = Math.max(0, this.fading - dt * 1.4); this.dark.material.uniforms.k.value = .78 * this.fading; }
  clear() { this.dark.visible = false; this.at = null; }
  clods(p, n, speed, size, ring) { for (let i = 0; i < n; i++) { const c = this.C[this.ci++ % CLODS], a = Math.random() * 6.283; c.p.set(p.x + Math.cos(a) * ring, p.y + .1, p.z + Math.sin(a) * ring); const o = speed * (.35 + Math.random() * .6); c.v.set(Math.cos(a) * o * .62, o * (.7 + Math.random() * .6), Math.sin(a) * o * .62); c.s = size * (.35 + Math.random() ** 2); c.r = Math.random() * 6; c.life = 3.2; } }
  print(p, r, h) { const o = this.R[this.ri++ % PRINTS]; Object.assign(o, { life: 22, x: p.x, y: p.y, z: p.z, r, h, a: Math.random() * 6 }); }
  land(p, r) { this.clods(p, 46, 8.5, .34, r * .8); this.print(p, r * 1.05, .55); for (const q of this.P) q.v = 5; }
  foot(p, k) { this.clods(p, Math.round(9 * k), 4, .26, 1.9); this.print(p, 2.2 * k, .3); }
  update(dt, giant) {
    const { M, q, e, s, v } = this; this.t += dt;
    this.P.forEach((p, i) => {
      if (!this.at) return this.lumps.setMatrixAt(i, M.makeScale(0, 0, 0)); p.v -= 11 * dt; p.h = Math.max(0, p.h + p.v * dt); if (p.h <= 0) p.v = 0;
      const X = this.at.x + Math.cos(p.a) * this.r * p.r, Z = this.at.z + Math.sin(p.a) * this.r * p.r, z = p.s * Math.min(1, this.k * 6) * Math.min(1, this.fading * 2); this.lumps.setMatrixAt(i, M.compose(v.set(X, this.ground(X, Z) + p.h + p.s * .4, Z), q.setFromEuler(e.set(p.h * 5 + i, i, 0)), s.setScalar(z)));
    });
    this.C.forEach((c, i) => {
      if (c.life > 0) { c.life -= dt; if (!c.flat || c.v.y > 0) { c.flat = false; c.v.y -= 13 * dt; c.p.addScaledVector(c.v, dt); c.r += dt * 5; const g = this.ground(c.p.x, c.p.z); if (c.p.y < g + c.s * .3 && c.v.y < 0) { c.p.y = g + c.s * .2; c.flat = true; c.v.set(0, 0, 0); } } const k = Math.min(1, c.life * 1.2); M.compose(c.p, q.setFromEuler(e.set(c.flat ? 0 : c.r, c.r, 0)), s.set(c.s * k * (c.flat ? 1.35 : 1), c.s * k * (c.flat ? .5 : 1.1), c.s * k * (c.flat ? 1.35 : 1))); } else M.makeScale(0, 0, 0);
      this.lumps.setMatrixAt(PEB + i, M);
    }); this.lumps.instanceMatrix.needsUpdate = true;
    this.R.forEach((o, i) => { if (o.life > 0) { o.life -= dt; const k = Math.min(1, o.life / 4); M.compose(v.set(o.x, o.y - .1, o.z), q.setFromEuler(e.set(0, o.a, 0)), s.set(o.r, o.h * k * 2, o.r)); } else M.makeScale(0, 0, 0); this.prints.setMatrixAt(i, M); }); this.prints.instanceMatrix.needsUpdate = true;
    if (this.mound) { const under = 1 - giant.up, g = giant, w = (3 + Math.sin(this.t * 5) * .15) * (giant.strike && !giant.strike.done ? Math.max(.01, 1 - giant.strike.t * 2) : 1); this.mound.position.set(g.pos.x, g.pos.y - .35, g.pos.z); this.mound.rotation.y = g.yaw; this.mound.scale.set(w, (1.3 + .2 * Math.sin(this.t * 7) * under) * Math.min(1, w / 3), w * (1 + .5 * Math.min(1, g.pace / 3) * under)); if (under > .9 && g.pace > .6 && Math.random() < dt * 9) this.clods({ x: g.pos.x, y: g.pos.y + .9, z: g.pos.z }, 1, 3.4, .28, 1.4); }
  }
  dispose() { this.scene.remove(this.g); this.g.traverse(o => o.geometry?.dispose()); this.clay.dispose(); this.dark.material.dispose(); }
}
