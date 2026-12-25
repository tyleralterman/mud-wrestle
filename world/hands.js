// The giant clay hands. One sculpted hand with a skeleton, mirrored for the left, moved like a puppet:
// every pose is held for a twelfth of a second. offer() brings a tray of parts, mold() squeezes one on.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { clayMaterial, boilClay } from './clay.js?v=1798240920';

const file = await new GLTFLoader().loadAsync(new URL('./hand.glb?v=1798240920', import.meta.url).href);
const FPS = 12, CM = 1 / 7.6;                       // the hand is modelled in centimetres, 7.6 to a unit
const info = (() => { let u; file.scene.traverse(o => { if (o.userData.poses) u = o.userData; }); return u; })();
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const ease = t => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
const pop = t => t >= 1 ? 1 : 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2;      // arrives a little too far, then settles
const mBasis = new THREE.Matrix4(), q1 = new THREE.Quaternion(), X = V(), Y = V(), Z = V(), v1 = V(), v2 = V();

class Hand {
  constructor(scene, material, left) {
    this.root = new THREE.Group(); this.left = left;
    this.body = clone(file.scene); this.body.scale.x = left ? -1 : 1;
    this.body.traverse(o => { if (o.isMesh) { o.material = material; o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; } });
    this.bones = info.bones.map(n => this.body.getObjectByName(n));
    this.root.add(this.body); this.root.visible = false; scene.add(this.root);
  }
  /** Blend two named finger poses. */
  pose(a, b = a, t = 0) {
    this.bones.forEach((o, i) => { o.quaternion.fromArray(info.poses[a][i]); if (t) o.quaternion.slerp(q1.fromArray(info.poses[b][i]), t); });
  }
  /** Aim: fingers along `f`, palm facing `p`. `at` is where the palm point `grip` (cm, thumb side +x) ends up. */
  place(at, f, p, scale, grip) {
    Y.copy(f).normalize(); Z.copy(p).addScaledVector(Y, -p.dot(Y)).normalize(); X.crossVectors(Y, Z);
    this.root.quaternion.setFromRotationMatrix(mBasis.makeBasis(X, Y, Z)); this.root.scale.setScalar(scale);
    v1.set(grip[0] * (this.left ? -1 : 1), grip[1], grip[2]).multiplyScalar(CM * scale).applyQuaternion(this.root.quaternion);
    this.root.position.copy(at).sub(v1);
  }
}

export function createHands({ scene, camera, parts, emit = () => {} }) {
  const skin = clayMaterial({ vertexColors: true, roughness: .62, size: .75, bump: 2.4, boil: .006 });
  const tray = new Hand(scene, skin, true), pinch = new Hand(scene, skin, false);
  const items = [];                                 // parts on offer: { id, g, home, size }
  let mode = 'off', clock = 0, t = 0, frame = -1, who = null, chosen = -1, done = null, fired = {};
  const right = V(), up = V(), out = V(), centre = V(), foot = V(), anchor = V(), a = V(), b = V(), f = V(), p = V();
  let W = 1, k = 1;

  function look() {                                 // everything is laid out in the camera's own frame, so it always fits
    camera.updateMatrixWorld();
    right.setFromMatrixColumn(camera.matrixWorld, 0); up.setFromMatrixColumn(camera.matrixWorld, 1); out.setFromMatrixColumn(camera.matrixWorld, 2);
    who.getWorldPosition(foot);
    const s = who.getWorldScale(v1).y;
    centre.copy(foot); centre.y += .5 * s;
    const far = Math.max(1.6, v2.copy(centre).sub(camera.position).dot(out) * -1), d = far * .8;
    const tan = Math.tan(camera.fov * Math.PI / 360) / camera.zoom;
    W = 2 * d * tan * Math.min(camera.aspect, .8); k = W * .30;                    // k: gap between offered parts
    const mid = camera.aspect < .8 ? .30 : .38;                                       // height on screen, 0 middle to 1 top
    anchor.copy(camera.position).addScaledVector(out, -d).addScaledVector(up, mid * d * tan);
  }
  const slot = (i, v) => v.copy(anchor).addScaledVector(right, (i - (items.length - 1) / 2) * k);
  const clear = () => { items.splice(0).forEach(i => i.g.removeFromParent()); };

  function layTray(slide, sway) {                   // slide 0 = off screen, 1 = in place
    const s = k / (6.0 * CM);                         // the three parts sit on fingers, palm and wrist
    a.copy(anchor).addScaledVector(up, -k * .47 + sway * k * .03).addScaledVector(right, (1 - slide) * W * 1.6).addScaledVector(up, (1 - slide) * W * .25);
    f.copy(right).multiplyScalar(-1).addScaledVector(up, .05 + sway * .02);
    p.copy(up).addScaledVector(out, .55);
    tray.place(a, f, p, s, [0, 8.2, .8]);
  }
  function layItems(slide, sway, skip = -1) {
    items.forEach((it, i) => {
      if (i === skip) return;
      slot(i, a).addScaledVector(right, (1 - slide) * W * 1.6).addScaledVector(up, (1 - slide) * W * .25 + sway * k * .03);
      it.g.position.copy(a).addScaledVector(out, k * .12);
      // turned to face the player, rocking so its shape reads
      it.g.quaternion.copy(camera.quaternion).multiply(q1.setFromEuler(new THREE.Euler(.18, .5 * Math.sin(clock * 1.7 + i * 1.3), .05 * Math.sin(clock * 2.3 + i))));
      it.g.scale.setScalar(it.size * k * .82);
    });
  }
  function once(name, when, fn) { if (t >= when && !fired[name]) { fired[name] = 1; fn(); } }

  const SQUEEZES = [.98, 1.28, 1.58, 1.88], ATTACH = 1.6, OPEN = 2.12, END = 2.75;
  function molding() {
    const it = items[chosen], sway = Math.sin(clock * 2);
    const home = slot(chosen, b).clone();
    // 1. the tray leaves while finger and thumb take the chosen part
    const gone = ease((t - .42) / .35);
    layTray(1 - gone, sway); layItems(1 - gone, sway, chosen);
    const come = pop(Math.min(1, t / .30)), carry = ease((t - .42) / .42);
    const head = v2.copy(centre).addScaledVector(up, .45); const target = V().lerpVectors(home, head, carry); target.addScaledVector(out, .25 * Math.sin(Math.PI * carry));
    if (it) { it.g.visible = t < 1.02; it.g.position.copy(target); it.g.quaternion.copy(camera.quaternion); it.g.scale.setScalar(it.size * (k * .82 * (1 - carry) + .42 * carry)); }
    // 2. both hands close round the character and knead
    const close = ease((t - .74) / .26), open = pop(THREE.MathUtils.clamp((t - OPEN) / .30, 0, 1)), away = ease((t - OPEN - .18) / .42);
    let press = 0; for (const s of SQUEEZES) press = Math.max(press, 1 - Math.min(1, Math.abs(t - s - .05) / .15));
    const s = .66 * who.getWorldScale(v1).y, twist = Math.sin(t * 21) * .14 * close * (1 - open);
    for (const h of [pinch, tray]) {
      const side = h === pinch ? -1 : 1;
      if (h === tray && t < .80) continue;
      const gap = .40 - .15 * press + .8 * open;
      const hold = V().copy(centre).addScaledVector(right, side * gap).addScaledVector(up, .12 + side * twist * .5 + .4 * open + 4.2 * away).addScaledVector(out, .16);
      const fd = V(0, -1, 0).addScaledVector(right, -side * (.62 + .10 * press - .5 * open)).addScaledVector(out, side * twist - .12);
      const pd = V().copy(right).multiplyScalar(-side).addScaledVector(up, -.45).addScaledVector(out, -.25 + .5 * open);
      if (h === pinch) {
        const from = V().copy(target).addScaledVector(up, (1 - come) * W * 1.3).addScaledVector(right, -(1 - come) * W * .6);
        const pf = V(0, -1, 0).addScaledVector(right, .45).addScaledVector(out, -.12), pp = V().copy(right).addScaledVector(up, .45).addScaledVector(out, .25);
        const tip = [2.9, 11.6, 5.1], c = close;
        h.place(from.lerp(hold, c), pf.lerp(fd, c), pp.lerp(pd, c), THREE.MathUtils.lerp(Math.min(1, k / .62), s, c), tip.map((x, i) => x * (1 - c) + [.4, 8.2, 2.2][i] * c));
        if (open > 0) h.pose('squeeze', 'splay', Math.min(1, open)); else if (c > 0) h.pose(c < 1 ? 'pinch' : 'grab', c < 1 ? 'grab' : 'squeeze', c < 1 ? c : press); else h.pose('grab', 'pinch', ease((t - .16) / .16));
      } else {
        hold.addScaledVector(right, (1 - ease((t - .80) / .20)) * W * 1.1);
        h.root.visible = true; h.place(hold, fd, pd, s, [.4, 8.2, 2.2]);
        if (open > 0) h.pose('squeeze', 'splay', Math.min(1, open)); else h.pose('grab', 'squeeze', press);
      }
    }
    once('grab', .28, () => emit('grab'));
    SQUEEZES.forEach((x, i) => once('s' + i, x, () => emit('squish')));
    once('attach', ATTACH, () => { if (it) { parts.attach(who, it.id); it.g.removeFromParent(); } });
    once('reveal', OPEN + .04, () => { emit('reveal'); const d = done; done = null; d && d(); });
    if (t >= END) { mode = 'off'; clear(); tray.root.visible = pinch.root.visible = false; }
  }

  function draw() {
    if (mode === 'off') return;
    look();
    if (mode === 'offer') {
      const s = pop(Math.min(1, t / .42)), sway = Math.sin(clock * 2);
      layTray(s, sway); layItems(s, sway); tray.pose('flat', 'rest', .35 + .25 * Math.sin(clock * 1.6));
      once('grab', .33, () => emit('grab'));
    } else if (mode === 'leave') {
      const s = 1 - ease(t / .35); layTray(s, 0); layItems(s, 0);
      if (t > .36) { mode = 'off'; clear(); tray.root.visible = pinch.root.visible = false; }
    } else if (mode === 'mold') molding();
  }

  const go = m => { mode = m; t = 0; frame = -1; fired = {}; };
  const api = {
    ids: [],
    offer(ids, character) {
      const waiting = done; done = null; waiting && waiting();
      clear(); who = character; api.ids = ids; chosen = -1;
      ids.forEach((id, i) => {
        const d = parts.list.find(x => x.id === id); if (!d) return;
        const g = new THREE.Group(), m = d.make(); g.add(m); g.userData.i = i;
        const box = new THREE.Box3().setFromObject(m), size = box.getSize(v1), mid = box.getCenter(v2);
        m.position.copy(mid).negate(); items.push({ id, g, size: 1 / Math.max(size.x, size.y, size.z * .7) }); scene.add(g);
      });
      pinch.root.visible = false; tray.root.visible = true; go('offer'); draw();
    },
    /** Which offered part a tap hits: 0, 1, 2, or -1. */
    pick(raycaster) {
      if (mode !== 'offer') return -1;
      let best = -1, near = k * .52;
      items.forEach((it, i) => { const d = raycaster.ray.distanceToPoint(it.g.position); if (d < near) { near = d; best = i; } });
      return best;
    },
    /** Where each part is on screen, 0..1 from the top left, for drawing name tags. */
    screen: () => items.map(it => { v1.copy(it.g.position).project(camera); return { id: it.id, x: v1.x / 2 + .5, y: .5 - v1.y / 2 }; }),
    /** Resolves when the hands open and the new look shows. They finish leaving on their own. */
    mold(i, character) {
      if (character) who = character;
      chosen = i; pinch.root.visible = true; go('mold');
      return new Promise(r => { done = r; });
    },
    dismiss() { if (mode === 'offer') go('leave'); },
    update(dt) {
      clock += dt; t += dt;
      const n = Math.floor(clock * FPS);
      if (n !== frame) { frame = n; boilClay(n); draw(); }
    },
  };
  return api;
}
