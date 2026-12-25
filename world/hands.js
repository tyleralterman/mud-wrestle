// Two giant hands. One holds out three parts on its palm, then both squeeze the chosen one into the character.
import * as THREE from 'three';
import { clayMaterial, sculpt, ball, roll, rope } from './clay3d.js';
const SKIN = '#c47b55', NAIL = '#dfa684';
// A left hand, palm up (+y), fingers toward +z. curl bends the fingers up.
function handGeometry(curl) {
  const L = [], seg = (x, z, a, len, r, n = 3) => { const pts = [[x, 0, z]]; let ang = curl * .25; for (let i = 0; i < n; i++) { const l = len * [.44, .32, .24][i], p = pts[i]; pts.push([p[0] + Math.sin(a) * Math.cos(ang) * l, p[1] + Math.sin(ang) * l, p[2] + Math.cos(a) * Math.cos(ang) * l]); ang += curl; } return pts; };
  L.push(ball(SKIN, [0, -.05, .05], .5, [1, .36, 1.02]), ball(SKIN, [-.24, .03, -.2], .27, [1, .62, 1.25], { k: .12 }), ball(SKIN, [.25, .02, -.18], .24, [1, .6, 1.3], { k: .12 }), ball(SKIN, [0, .0, .36], .4, [1.12, .36, .5], { k: .12 }));
  [[-.34, .42, -.13, .66, .125], [-.115, .5, -.03, .76, .13], [.115, .48, .06, .7, .125], [.32, .38, .17, .54, .108]].forEach(([x, z, a, l, r]) => { const p = seg(x, z, a, l, r); L.push(rope(SKIN, p, [r * 1.05, r, r * .96, r * .88], { k: .06 })); for (const j of [1, 2]) L.push(ball(SKIN, p[j], r * 1.1, [1, .95, .8], { k: .05 })); const t = p[3], q = p[2], d = [t[0] - q[0], t[1] - q[1], t[2] - q[2]], dl = Math.hypot(...d); L.push(ball(NAIL, [t[0] + d[0] / dl * .02, t[1] + d[1] / dl * .02 - r * .74 * d[2] / dl, t[2] + d[2] / dl * .02 + r * .74 * d[1] / dl], r * .55, [1, .5, 1.1], { k: .01 })); });
  L.push(rope(SKIN, [[-.36, .02, -.22], [-.62, .06 + curl * .06, .02], [-.72 + curl * .12, .1 + curl * .22, .32]], [.19, .145, .115], { k: .1 }), ball(NAIL, [-.78 + curl * .12, .04 + curl * .22, .37], .07, [.8, .7, 1.2], { k: .01 }));
  L.push(roll(SKIN, [0, -.04, -.35], [0, -.08, -4.4], .3, .46, { k: .2 }));
  return sculpt(L, { res: 178, k: .02, wob: .035 });
}
const ease = (a, b, k) => a + (b - a) * k;

export function createHands({ scene, camera, parts, emit }) {
  const mat = clayMaterial({ vertexColors: true, scale: .8, depth: .06, mottle: .8 }), open = handGeometry(.13), cup = handGeometry(.42);
  const mk = (g, mir) => { const m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true; m.visible = false; if (mir) { m.scale.x = -1; } scene.add(m); return m; };
  const tray = mk(open), left = mk(cup), right = mk(cup, true), held = [], waits = [];
  const at = new THREE.Vector3(), R = new THREE.Vector3(), B = new THREE.Vector3(), U = new THREE.Vector3(0, 1, 0), M = new THREE.Matrix4(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), Q = new THREE.Quaternion();
  let ids = [], out = 1, outGoal = 1, gap = 3, gapGoal = 3, t = 0;
  const wait = s => new Promise(r => waits.push({ s, r })), base = [];
  const aim = () => { R.setFromMatrixColumn(camera.matrixWorld, 0); R.y = 0; R.normalize(); B.crossVectors(U, R); };          // B points from the camera into the scene
  const pose = (m, x, y, z) => { M.makeBasis(X.copy(x), Y.copy(y), Z.copy(z)); m.quaternion.setFromRotationMatrix(M); };
  return {
    offer(list, ch) {
      held.splice(0).forEach(g => g.removeFromParent()); ids = list; ch.getWorldPosition(at); aim(); out = 1; outGoal = 0;
      list.forEach((id, i) => { const g = parts.list.find(p => p.id === id).make(); g.scale.setScalar(1.35); g.userData.i = i; held.push(g); scene.add(g); }); emit('grab');
    },
    pick(rc) { let best = -1, bd = .3; for (const g of held) { const d = rc.ray.distanceToPoint(g.position); if (d < bd) { bd = d; best = g.userData.i; } } return best; },
    async mold(i, ch) {
      const id = ids[i], chosen = held.find(g => g.userData.i === i); held.forEach(g => { if (g !== chosen) g.visible = false; }); if (chosen) chosen.userData.drop = 0;
      outGoal = 1; ch.getWorldPosition(at); aim(); gap = 3; gapGoal = .62; await wait(.42);
      if (chosen) chosen.visible = false;
      for (let k = 0; k < 4; k++) { gapGoal = .34; emit('squish'); await wait(.11); gapGoal = .56; await wait(.1); }
      if (id) parts.attach(ch, id); emit('reveal'); gapGoal = 3.4;
    },
    dismiss() { held.splice(0).forEach(g => g.removeFromParent()); outGoal = 1; gapGoal = 3.4; },
    update(dt) {
      t += dt; for (const w of [...waits]) if ((w.s -= dt) <= 0) { waits.splice(waits.indexOf(w), 1); w.r(); }
      out = ease(out, outGoal, 1 - Math.exp(-6 * dt)); gap = ease(gap, gapGoal, 1 - Math.exp(-16 * dt));
      const s = Math.floor(t * 12) / 12;                                       // stop motion, like the characters
      tray.visible = out < .97; left.visible = right.visible = gap < 3;
      if (tray.visible) {                                                      // palm tipped toward the camera, arm reaching in from behind and above
        aim(); const tip = .62 + Math.sin(s * 2) * .02; Z.copy(B).multiplyScalar(-Math.cos(tip)).addScaledVector(U, -Math.sin(tip)); Y.copy(U).multiplyScalar(Math.cos(tip)).addScaledVector(B, -Math.sin(tip)); X.crossVectors(Y, Z);
        pose(tray, X, Y, Z); tray.scale.setScalar(1.12); tray.position.copy(at).addScaledVector(U, 1.62 + out * 2.6 + Math.sin(s * 2.4) * .012).addScaledVector(B, .55 + out * 1.4);
        held.forEach((g, i) => { if (!g.visible) return; if (g.userData.drop !== undefined) { g.userData.drop += dt * 3; g.position.y -= dt * 2.2; return; } g.position.copy(tray.position).addScaledVector(R, (i - 1) * .4).addScaledVector(Y, .24).addScaledVector(Z, .16 - Math.abs(i - 1) * .1); g.rotation.set(0, Math.atan2(-B.x, -B.z) + Math.sin(s * 1.6 + i * 2) * .5, 0); });
      }
      if (left.visible) for (const [m, d] of [[left, -1], [right, 1]]) {      // cupped round the character from both sides
        Y.copy(R).multiplyScalar(-d); Z.copy(U).multiplyScalar(-.86).addScaledVector(B, -.35).normalize(); Y.addScaledVector(Z, -Y.dot(Z)).normalize(); X.crossVectors(Y, Z); if (d > 0) { M.makeBasis(X, Y, Z); m.quaternion.setFromRotationMatrix(M); m.scale.set(-1, 1, 1); } else { pose(m, X, Y, Z); m.scale.setScalar(1); }
        m.position.copy(at).addScaledVector(R, d * gap).addScaledVector(U, .82 + (gap > .7 ? (gap - .7) * .5 : 0)).addScaledVector(B, .02);
      }
    },
  };
}
