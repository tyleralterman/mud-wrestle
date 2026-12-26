// Plain stand-in arena with the same functions as the real mudworld.js.
import * as THREE from 'three';
import { clayMaterial, sculpt, ball } from './clay3d.js?v=1798243409';
import { createParts } from './parts.js?v=1798243409';
import { createHands } from './hands.js?v=1798243409';
const N = 72, SIZE = 5.2; let sunFollow = false;

export async function createMudWorld({ scene, camera }) {
  scene.background = new THREE.Color('#e9a35f'); scene.fog = new THREE.Fog('#e6a468', 7, 34);
  scene.add(new THREE.HemisphereLight('#ffe3bd', '#a8623a', 2.1));
  const rim = new THREE.DirectionalLight('#ffb070', 1.1); rim.position.set(2, 4, -3); const fill = new THREE.DirectionalLight('#ffd9b8', 1.1); fill.position.set(-3, 1.2, 3); scene.add(rim, fill);
  const sun = new THREE.DirectionalLight('#fff0d8', 2.6); sun.position.set(-2.5, 5, 3.5); sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024); Object.assign(sun.shadow.camera, { left: -2.6, right: 2.6, top: 2.6, bottom: -2.6 }); sun.shadow.bias = -.0006; sun.shadow.normalBias = .02;
  scene.add(sun);

  // The sky is a backdrop smeared with clay, with rolled clouds stuck on. It moves with the camera.
  const sky = new THREE.Group(), dome = new THREE.SphereGeometry(24, 40, 24), dc = [], c0 = new THREE.Color('#eab27a'), c1 = new THREE.Color('#a9b48f'), c2 = new THREE.Color('#4f8f94'), cc = new THREE.Color();
  for (let i = 0, a = dome.attributes.position; i < a.count; i++) { const y = a.getY(i) / 24 + .03 * Math.sin(a.getX(i) * .7) * Math.cos(a.getZ(i) * .5); cc.copy(c0).lerp(c1, THREE.MathUtils.smoothstep(y, .02, .13)).lerp(c2, THREE.MathUtils.smoothstep(y, .1, .42)); dc.push(cc.r, cc.g, cc.b); }
  dome.setAttribute('color', new THREE.Float32BufferAttribute(dc, 3));
  const skyMat = clayMaterial({ vertexColors: true, scale: .12, depth: .22, mottle: .4, side: THREE.BackSide, fog: false, depthWrite: false }), wall = new THREE.Mesh(dome, skyMat); wall.renderOrder = -3; sky.add(wall);
  const puff = sculpt([ball('#f6dcb4', [0, 0, 0], .5, [1.5, .55, .5]), ball('#f6dcb4', [-.5, .12, 0], .36, [1, .8, .6]), ball('#ecc698', [.42, .16, .04], .42, [1, .8, .6]), ball('#f6dcb4', [0, .28, .02], .36, [1, .8, .6]), ball('#ecc698', [.95, -.03, 0], .24, [1.3, .6, .6])], { res: 20, k: .05, wob: .12 });
  const clouds = new THREE.InstancedMesh(puff, clayMaterial({ vertexColors: true, scale: .16, depth: .24, fog: false, depthWrite: false }), 15), CM = new THREE.Object3D(); clouds.renderOrder = -2; clouds.frustumCulled = false;
  for (let i = 0; i < 15; i++) { const a = i * .419 + .3, y = 3 + (i * 7 % 5) * 1.35; CM.position.set(Math.cos(a) * 20, y, Math.sin(a) * 20); CM.lookAt(0, y * .6, 0); CM.scale.setScalar(1.5 + (i * 5 % 4) * .4); CM.updateMatrix(); clouds.setMatrixAt(i, CM.matrix); }
  sky.add(clouds); scene.add(sky);

  // Mud: a small height field that dents, ripples and slowly oozes flat again.
  const geo = new THREE.PlaneGeometry(SIZE, SIZE, N - 1, N - 1).rotateX(-Math.PI / 2), pos = geo.attributes.position;
  const base = new Float32Array(N * N), h = new Float32Array(N * N), vel = new Float32Array(N * N);
  for (let i = 0; i < N * N; i++) { const x = pos.getX(i), z = pos.getZ(i), r = Math.hypot(x, z); base[i] = -.03 + .02 * Math.sin(x * 5 + z * 3) * Math.cos(z * 6 - x) + .3 * THREE.MathUtils.smoothstep(r, 1.75, 2.15) * (1 + .3 * Math.sin(Math.atan2(z, x) * 9)); }
  const mud = new THREE.Mesh(geo, clayMaterial({ color: '#6b3a20', flat: true, wet: .32, scale: 1.1, depth: .035, mottle: .7 }));
  mud.receiveShadow = true; scene.add(mud);
  const land = (x, z) => { const q = Math.hypot(x, z); return .1 + THREE.MathUtils.smoothstep(q, 2.6, 5) * (.16 * Math.sin(x * 1.1 + 1) * Math.cos(z * .9) + .1 * Math.sin(z * 2.1 - x * .7)) + THREE.MathUtils.smoothstep(q, 10, 14) * 1.6; };
  const plain = new THREE.RingGeometry(2.05, 18, 96, 30).rotateX(-Math.PI / 2); { const a = plain.attributes.position; for (let i = 0; i < a.count; i++) a.setY(i, land(a.getX(i), a.getZ(i))); plain.computeVertexNormals(); }
  const ground = new THREE.Mesh(plain, clayMaterial({ color: '#a65c34', flat: true, scale: .62, depth: .06, mottle: .7 })); ground.receiveShadow = true; scene.add(ground);
  const solid = [];
  // Rocks: four hand-rolled lumps, instanced.
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), rockMat = clayMaterial({ vertexColors: true, scale: .85, depth: .045 });
  const lumps = [['#c0713f', '#a85a34'], ['#8f4f33', '#b36b3e'], ['#d08a4c', '#b8683a'], ['#7f6a4a', '#97804f']].map(([a, b], i) => sculpt([ball(a, [0, 0, 0], .8, [1, .85 + i * .08, .95]), ball(b, [.42, -.25, .3], .5), ball(a, [-.4, .3 - i * .12, -.25], .46, [1, 1, 1], { k: .16 }), ball(b, [-.2 + i * .15, -.3, .5], .4), ball(a, [.3, .62, .1], .3, [1, .8, 1], { cut: 1, k: .2 })], { res: 12, k: .07, wob: .16, seed: i * 3 + 1 }));
  const rocks = lumps.map(g => { const m = new THREE.InstancedMesh(g, rockMat, 10); m.castShadow = m.receiveShadow = true; scene.add(m); return m; });      // culled as a group, so far-off places don't pay for them
  for (let i = 0; i < 40; i++) { const a = i * 2.4, r = 3.9 + (i % 7) * 1.15, s = i % 7 > 5 ? 1.1 + (i % 3) * .5 : .22 + (i * 37 % 10) / 9 * .6; solid.push([Math.cos(a) * r, Math.sin(a) * r, s * .92]); M.compose(new THREE.Vector3(Math.cos(a) * r, .05, Math.sin(a) * r), Q.setFromEuler(E.set(0, i * 2, 0)), new THREE.Vector3(s, s * (.7 + i % 3 * .4), s)); rocks[i % 4].setMatrixAt(i >> 2, M); }
  const press = (x, z, r, d, rim = .6) => { for (let i = 0; i < N * N; i++) { const q = Math.hypot(pos.getX(i) - x, pos.getZ(i) - z) / r; if (q < 2) { h[i] -= d * Math.exp(-q * q * 2.4); h[i] += d * rim * Math.exp(-((q - 1.15) ** 2) * 14); vel[i] -= d * 4 * Math.exp(-q * q * 3); } } };

  // Flying blobs, one draw call.
  const MAX = 260, blobs = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 8), clayMaterial({ color: '#74401f', wet: .3, scale: 6, depth: .004 }), MAX); { const q = blobs.geometry.attributes.position; for (let i = 0; i < q.count; i++) { const k = 1 + .22 * Math.sin(q.getX(i) * 5 + 1) * Math.cos(q.getY(i) * 4 + q.getZ(i) * 5); q.setXYZ(i, q.getX(i) * k, q.getY(i) * k, q.getZ(i) * k); } blobs.geometry.computeVertexNormals(); } blobs.castShadow = true; blobs.frustumCulled = false; scene.add(blobs);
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

  const parts = createParts({ scene }), hands = createHands({ scene, camera, parts, emit });

  return {
    splat, parts, hands, mudY: 0, spawns: [[-6.2, 3.4], [5.8, -4.2]],
    groundAt: null,
    setMode(m) { [scene.fog.near, scene.fog.far] = m === 'roam' ? [6, 34] : [7, 34]; sunFollow = m === 'roam'; if (!sunFollow) { sun.position.set(-2.5, 5, 3.5); sun.target.position.set(0, 0, 0); sun.target.updateMatrixWorld(); } },
    follow(p) { sun.position.set(p.x - 2.5, p.y + 5, p.z + 3.5); sun.target.position.copy(p); sun.target.updateMatrixWorld(); },
    walk(p, rad = .35) {
      for (const [x, z, s] of solid) { const dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz) || 1e-3, m = s + rad; if (d < m) { p.x = x + dx / d * m; p.z = z + dz / d * m; } }
      const q = Math.hypot(p.x, p.z); if (q > 10.6) { p.x *= 10.6 / q; p.z *= 10.6 / q; }
      p.y = q > 2.05 ? land(p.x, p.z) : -.03 + .3 * THREE.MathUtils.smoothstep(q, 1.75, 2.15); return p;
    },
    on(n, f) { (events[n] ||= []).push(f); },
    update(dt) {
      hands.update(dt); sky.position.copy(camera.position);
      if (dt > 0) {
        for (let y = 1; y < N - 1; y++) for (let x = 1; x < N - 1; x++) { const i = y * N + x; vel[i] += ((h[i - 1] + h[i + 1] + h[i - N] + h[i + N]) * .25 - h[i]) * 160 * dt - h[i] * 1.2 * dt; vel[i] *= 1 - 5 * dt; }
        for (let i = 0; i < N * N; i++) { h[i] += vel[i] * dt; pos.setY(i, base[i] + h[i]); }
        pos.needsUpdate = true; geo.computeVertexNormals();
      }
      let live = 0;                         // only blobs in play are drawn
      P.forEach(b => {
        if (b.life > 0) {
          b.life -= dt;
          if (!b.flat) { b.v.y -= 9 * dt; b.p.addScaledVector(b.v, dt); const g = this.groundAt ? this.groundAt(b.p.x, b.p.z) : b.p.x * b.p.x + b.p.z * b.p.z > 4.2 ? land(b.p.x, b.p.z) : 0; if (b.p.y < g + .02 && b.v.y < 0) { b.flat = 1; b.p.y = g + .015; } const l = b.v.length(); Q.setFromUnitVectors(up, tmp.copy(b.v).normalize()); S.set(b.s, b.s * (1 + l * .12), b.s); }
          else { Q.identity(); const k = Math.min(1, b.life); S.set(b.s * 1.9 * k, b.s * .3 * k, b.s * 1.9 * k); }
          M.compose(b.p, Q, S); blobs.setMatrixAt(live++, M);
        }
      }); blobs.count = live; blobs.instanceMatrix.needsUpdate = true;
    },
  };
}
