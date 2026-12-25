// Plain stand-in arena with the same functions as the real mudworld.js.
import * as THREE from 'three';
const N = 72, SIZE = 5.2; let sunFollow = false;

export async function createMudWorld({ scene, camera }) {
  scene.background = new THREE.Color('#e9a35f'); scene.fog = new THREE.Fog('#e9a35f', 6, 15);
  scene.add(new THREE.HemisphereLight('#ffe3bd', '#a8623a', 2.1));
  const rim = new THREE.DirectionalLight('#ffb070', 1.1); rim.position.set(2, 4, -3); const fill = new THREE.DirectionalLight('#ffd9b8', 1.1); fill.position.set(-3, 1.2, 3); scene.add(rim, fill);
  const sun = new THREE.DirectionalLight('#fff0d8', 2.6); sun.position.set(-2.5, 5, 3.5); sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024); Object.assign(sun.shadow.camera, { left: -2.6, right: 2.6, top: 2.6, bottom: -2.6 }); sun.shadow.bias = -.0006; sun.shadow.normalBias = .02;
  scene.add(sun);

  // Mud: a small height field that dents, ripples and slowly oozes flat again.
  const geo = new THREE.PlaneGeometry(SIZE, SIZE, N - 1, N - 1).rotateX(-Math.PI / 2), pos = geo.attributes.position;
  const base = new Float32Array(N * N), h = new Float32Array(N * N), vel = new Float32Array(N * N);
  for (let i = 0; i < N * N; i++) { const x = pos.getX(i), z = pos.getZ(i), r = Math.hypot(x, z); base[i] = -.03 + .02 * Math.sin(x * 5 + z * 3) * Math.cos(z * 6 - x) + .3 * THREE.MathUtils.smoothstep(r, 1.75, 2.15) * (1 + .3 * Math.sin(Math.atan2(z, x) * 9)); }
  const mud = new THREE.Mesh(geo, new THREE.MeshPhysicalMaterial({ color: '#5b321d', roughness: .62, clearcoat: .3, clearcoatRoughness: .38 }));
  mud.receiveShadow = true; scene.add(mud);
  const land = (x, z) => { const q = Math.hypot(x, z); return .1 + THREE.MathUtils.smoothstep(q, 2.6, 5) * (.16 * Math.sin(x * 1.1 + 1) * Math.cos(z * .9) + .1 * Math.sin(z * 2.1 - x * .7)) + THREE.MathUtils.smoothstep(q, 10, 14) * 1.6; };
  const plain = new THREE.RingGeometry(2.05, 18, 96, 30).rotateX(-Math.PI / 2); { const a = plain.attributes.position; for (let i = 0; i < a.count; i++) a.setY(i, land(a.getX(i), a.getZ(i))); plain.computeVertexNormals(); }
  const ground = new THREE.Mesh(plain, new THREE.MeshStandardMaterial({ color: '#7a4226', roughness: 1 })); ground.receiveShadow = true; scene.add(ground);
  const solid = [];
  const lump = new THREE.IcosahedronGeometry(1, 2), rocks = new THREE.InstancedMesh(lump, new THREE.MeshStandardMaterial({ color: '#9c5a33', roughness: 1 }), 40), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler();
  for (let i = 0; i < 40; i++) { const a = i * 2.4, r = 3.9 + (i % 7) * 1.15, s = i % 7 > 5 ? 1.1 + (i % 3) * .5 : .22 + (i * 37 % 10) / 9 * .6; solid.push([Math.cos(a) * r, Math.sin(a) * r, s * .92]); M.compose(new THREE.Vector3(Math.cos(a) * r, .05, Math.sin(a) * r), Q.setFromEuler(E.set(i, i * 2, 0)), new THREE.Vector3(s, s * (.7 + i % 3 * .4), s)); rocks.setMatrixAt(i, M); }
  rocks.castShadow = rocks.receiveShadow = true;
  scene.add(rocks);
  const press = (x, z, r, d, rim = .6) => { for (let i = 0; i < N * N; i++) { const q = Math.hypot(pos.getX(i) - x, pos.getZ(i) - z) / r; if (q < 2) { h[i] -= d * Math.exp(-q * q * 2.4); h[i] += d * rim * Math.exp(-((q - 1.15) ** 2) * 14); vel[i] -= d * 4 * Math.exp(-q * q * 3); } } };

  // Flying blobs, one draw call.
  const MAX = 260, blobs = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 8), new THREE.MeshPhysicalMaterial({ color: '#5b321d', roughness: .55 }), MAX); { const q = blobs.geometry.attributes.position; for (let i = 0; i < q.count; i++) { const k = 1 + .22 * Math.sin(q.getX(i) * 5 + 1) * Math.cos(q.getY(i) * 4 + q.getZ(i) * 5); q.setXYZ(i, q.getX(i) * k, q.getY(i) * k, q.getZ(i) * k); } blobs.geometry.computeVertexNormals(); } blobs.castShadow = true; blobs.frustumCulled = false; scene.add(blobs);
  const P = Array.from({ length: MAX }, () => ({ life: 0, p: new THREE.Vector3(), v: new THREE.Vector3(), s: 0 })); let next = 0;
  const up = new THREE.Vector3(0, 1, 0), tmp = new THREE.Vector3(), S = new THREE.Vector3();
  const spray = (at, dir, n, speed, spread, size) => { for (let i = 0; i < n; i++) { const b = P[next++ % MAX]; b.p.copy(at); b.v.copy(dir).multiplyScalar(speed * (.35 + Math.random())); b.v.x += (Math.random() - .5) * spread; b.v.y += Math.random() * spread * .7; b.v.z += (Math.random() - .5) * spread; b.s = size * (.3 + Math.random() ** 2); b.life = 3; b.flat = 0; } };
  const events = {}, emit = (n, d) => (events[n] || []).forEach(f => f(d));

  const splat = {
    hit(p, d, k = .7) { spray(p, d, 14 + 40 * k, 2 + 3 * k, 2.2 + 2.5 * k, .035 + .04 * k); emit('splat', { power: k }); },
    stomp(p, k = .5) { press(p.x, p.z, .22 + .2 * k, .06 + .1 * k); spray(tmp.set(p.x, p.y + .04, p.z), up, 6 + 18 * k, 1 + 2 * k, 1.6, .03); },
    slide(p, d) { press(p.x, p.z, .18, .035); spray(tmp.set(p.x, .04, p.z), d, 3, 1.4, 1.2, .028); },
    crown(p) { press(p.x, p.z, .55, .24, .8); for (let i = 0; i < 60; i++) { const a = i / 60 * 6.28; spray(tmp.set(p.x + Math.cos(a) * .3, .06, p.z + Math.sin(a) * .3), new THREE.Vector3(Math.cos(a) * .55, 1, Math.sin(a) * .55), 2, 3.6, .7, .06); } emit('splat', { power: 1 }); },
    lens(k = .6) { window.dispatchEvent(new CustomEvent('lens-mud', { detail: k })); },
  };

  // Simple parts, only so the rules can be played before the real ones arrive.
  const clay = c => new THREE.MeshStandardMaterial({ color: c, roughness: .8 }), mesh = (g, c, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(g, clay(c)); m.position.set(x, y, z); m.castShadow = true; return m; };
  const cone = (r, l) => new THREE.ConeGeometry(r, l, 10), ball = r => new THREE.SphereGeometry(r, 14, 10), grp = (...m) => { const g = new THREE.Group(); g.add(...m); return g; };
  const parts = {
    list: [
      { id: 'horns', name: 'Big horns', kind: 'mighty', socket: ['socket_top'], make: () => { const a = mesh(cone(.05, .26), '#f1dfb8', .1, .06), b = mesh(cone(.05, .26), '#f1dfb8', -.1, .06); a.rotation.z = -.6; b.rotation.z = .6; return grp(a, b); } },
      { id: 'fists', name: 'Giant fists', kind: 'mighty', socket: ['socket_hand_L', 'socket_hand_R'], make: () => grp(mesh(ball(.15), '#c96a3b')) },
      { id: 'volcano', name: 'Volcano head', kind: 'mighty', socket: ['socket_top'], make: () => grp(mesh(cone(.16, .24), '#4a2a1c', 0, .1), mesh(ball(.06), '#ff6a1f', 0, .21)) },
      { id: 'spikes', name: 'Back spikes', kind: 'mighty', socket: ['socket_back'], make: () => grp(...[0, 1, 2].map(i => { const m = mesh(cone(.05, .2), '#6fae5a', 0, .12 - i * .11, -.06); m.rotation.x = -1.5; return m; })) },
      { id: 'duck', name: 'Duck bill', kind: 'silly', socket: ['socket_face'], make: () => { const m = mesh(ball(.09), '#f5b01e', 0, -.05, .07); m.scale.set(1.3, .35, 1.3); return grp(m); } },
      { id: 'clown', name: 'Honker nose', kind: 'silly', socket: ['socket_face'], make: () => grp(mesh(ball(.08), '#e2402f', 0, -.02, .05)) },
      { id: 'hat', name: 'Tiny hat', kind: 'silly', socket: ['socket_top'], make: () => grp(mesh(new THREE.CylinderGeometry(.09, .09, .02, 16), '#3b6fb5', 0, .01), mesh(new THREE.CylinderGeometry(.05, .055, .12, 16), '#3b6fb5', 0, .07)) },
      { id: 'tash', name: 'Grand moustache', kind: 'silly', socket: ['socket_face'], make: () => { const a = mesh(ball(.07), '#2c1a12', .06, -.06, .04), b = mesh(ball(.07), '#2c1a12', -.06, -.06, .04); a.scale.set(1.3, .45, .5); b.scale.set(1.3, .45, .5); a.rotation.z = -.3; b.rotation.z = .3; return grp(a, b); } },
    ],
    attach(ch, id) { const d = this.list.find(p => p.id === id); if (!d) return; for (const s of d.socket) { const o = ch.getObjectByName(s); if (o) { const g = d.make(); g.name = 'part_' + id; o.add(g); } } },
    remove(ch, id) { const out = []; ch.traverse(o => o.name === 'part_' + id && out.push(o)); out.forEach(o => o.removeFromParent()); },
    clear(ch) { this.list.forEach(p => this.remove(ch, p.id)); },
  };

  // A mitten of a hand that slides in from above.
  const hand = new THREE.Group(), skin = '#e8ae86'; hand.visible = false;
  hand.add(mesh(ball(.42), skin, 0, .1), mesh(new THREE.CapsuleGeometry(.3, 2.4, 6, 14), skin, 0, 1.7));
  for (let i = 0; i < 4; i++) { const f = mesh(new THREE.CapsuleGeometry(.1, .4, 6, 10), skin, -.27 + i * .18, -.28, .08); f.rotation.x = .25; hand.add(f); }
  scene.add(hand);
  const held = []; let goal = 4, at = new THREE.Vector3();
  const ray = [];
  const hands = {
    offer(ids, ch) { hands.dismiss(); ch.getWorldPosition(at); hand.visible = true; hand.position.set(at.x, 5, at.z); goal = 2.1; ids.forEach((id, i) => { const d = parts.list.find(p => p.id === id), g = d.make(); g.userData.i = i; g.scale.setScalar(1.5); held.push(g); scene.add(g); }); emit('grab'); },
    pick(rc) { ray.length = 0; for (const g of held) if (rc.ray.distanceToPoint(g.position) < .22) return g.userData.i; return -1; },
    async mold(i, ch) { const id = held[i] ? parts.list.find(p => p.id === hands.ids[i])?.id : null; goal = 1; await hands.wait(.35); for (let k = 0; k < 4; k++) { emit('squish'); await hands.wait(.2); } if (id) parts.attach(ch, id); emit('reveal'); goal = 5; },
    dismiss() { held.splice(0).forEach(g => g.removeFromParent()); goal = 5; },
    wait: s => new Promise(r => waits.push({ s, r })), ids: [],
  };
  const offer0 = hands.offer; hands.offer = (ids, ch) => { offer0(ids, ch); hands.ids = ids; };
  const waits = [], right = new THREE.Vector3(); let t = 0;

  return {
    splat, parts, hands, mudY: 0, spawns: [[-6.2, 3.4], [5.8, -4.2]],
    setMode(m) { scene.fog.near = m === 'roam' ? 5 : 6; sunFollow = m === 'roam'; if (!sunFollow) { sun.position.set(-2.5, 5, 3.5); sun.target.position.set(0, 0, 0); sun.target.updateMatrixWorld(); } },
    follow(p) { sun.position.set(p.x - 2.5, p.y + 5, p.z + 3.5); sun.target.position.copy(p); sun.target.updateMatrixWorld(); },
    walk(p, rad = .35) {
      for (const [x, z, s] of solid) { const dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz) || 1e-3, m = s + rad; if (d < m) { p.x = x + dx / d * m; p.z = z + dz / d * m; } }
      const q = Math.hypot(p.x, p.z); if (q > 10.6) { p.x *= 10.6 / q; p.z *= 10.6 / q; }
      p.y = q > 2.05 ? land(p.x, p.z) : -.03 + .3 * THREE.MathUtils.smoothstep(q, 1.75, 2.15); return p;
    },
    on(n, f) { (events[n] ||= []).push(f); },
    update(dt) {
      t += dt;
      for (const w of [...waits]) if ((w.s -= dt) <= 0) { waits.splice(waits.indexOf(w), 1); w.r(); }
      hand.position.y += (goal - hand.position.y) * Math.min(1, dt * 7); if (goal === 5 && hand.position.y > 4.5) hand.visible = false;
      right.setFromMatrixColumn(camera.matrixWorld, 0);
      held.forEach((g, i) => { g.position.copy(at).addScaledVector(right, (i - 1) * .42); g.position.y = hand.position.y - .75 + Math.sin(t * 3 + i) * .02; g.rotation.y = t + i; });
      if (dt > 0) {
        for (let y = 1; y < N - 1; y++) for (let x = 1; x < N - 1; x++) { const i = y * N + x; vel[i] += ((h[i - 1] + h[i + 1] + h[i - N] + h[i + N]) * .25 - h[i]) * 160 * dt - h[i] * 1.2 * dt; vel[i] *= 1 - 5 * dt; }
        for (let i = 0; i < N * N; i++) { h[i] += vel[i] * dt; pos.setY(i, base[i] + h[i]); }
        pos.needsUpdate = true; geo.computeVertexNormals();
      }
      P.forEach((b, i) => {
        if (b.life > 0) {
          b.life -= dt;
          if (!b.flat) { b.v.y -= 9 * dt; b.p.addScaledVector(b.v, dt); const g = b.p.x * b.p.x + b.p.z * b.p.z > 4.2 ? land(b.p.x, b.p.z) : 0; if (b.p.y < g + .02 && b.v.y < 0) { b.flat = 1; b.p.y = g + .015; } const l = b.v.length(); Q.setFromUnitVectors(up, tmp.copy(b.v).normalize()); S.set(b.s, b.s * (1 + l * .12), b.s); }
          else { Q.identity(); const k = Math.min(1, b.life); S.set(b.s * 1.9 * k, b.s * .3 * k, b.s * 1.9 * k); }
          M.compose(b.p, Q, S);
        } else M.makeScale(0, 0, 0);
        blobs.setMatrixAt(i, M);
      }); blobs.instanceMatrix.needsUpdate = true;
    },
  };
}
