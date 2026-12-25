// Game clock with hit-stop and slow motion, a camera that shakes, and phone buzz.
import * as THREE from 'three';

export const ease = {
  out: t => 1 - (1 - t) ** 3, in: t => t * t * t, io: t => (t < .5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2),
  back: t => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2, line: t => t,
};

export class Clock {
  constructor() { this.t = 0; this.stop = 0; this.slow = 1; this.jobs = new Set(); }
  step(real) {
    this.stop = Math.max(0, this.stop - real);
    const dt = this.stop > 0 ? 0 : real * this.slow;
    this.t += dt;
    for (const j of [...this.jobs]) {
      const k = Math.min(1, (this.t - j.t0) / j.dur);
      j.fn?.(j.ease(k), k);
      if (k >= 1) { this.jobs.delete(j); j.done(); }
    }
    return dt;
  }
  tween(dur, fn, e = ease.io) { return new Promise(done => this.jobs.add({ t0: this.t, dur: Math.max(dur, 1e-4), fn, ease: e, done })); }
  wait(s) { return this.tween(s); }
  freeze(s) { this.stop = Math.max(this.stop, s); }
}

const v = new THREE.Vector3();
export class Rig {
  constructor(camera) {
    this.cam = camera; this.trauma = 0; this.t = 0; this.kick = 0; this.kickV = 0;
    this.pos = new THREE.Vector3(-2.6, 1.9, 3.4); this.look = new THREE.Vector3(0, .45, 0);
    this.goal = { pos: this.pos.clone(), look: this.look.clone(), fov: 46, speed: 4 }; this.fov = 46;
    this.push = new THREE.Vector3(); this.roll = 0;
  }
  to(pos, look, fov = 46, speed = 4) { this.goal.pos.set(...pos); this.goal.look.set(...look); this.goal.fov = fov; this.goal.speed = speed; }
  cut() { this.pos.copy(this.goal.pos); this.look.copy(this.goal.look); this.fov = this.goal.fov; }
  shake(a) { this.trauma = Math.min(1, this.trauma + a); }
  punch(a) { this.kickV -= a; }                       // quick zoom in that springs back
  shove(x, y, z) { this.push.set(x, y, z); }          // camera is knocked along the hit
  step(real) {                                        // real time: shaking carries on through hit-stop
    this.t += real;
    const k = 1 - Math.exp(-this.goal.speed * real);
    this.pos.lerp(this.goal.pos, k); this.look.lerp(this.goal.look, k); this.fov += (this.goal.fov - this.fov) * k;
    this.kickV += (-this.kick * 320 - this.kickV * 20) * real; this.kick += this.kickV * real;
    this.push.multiplyScalar(Math.exp(-9 * real));
    this.trauma = Math.max(0, this.trauma - 1.7 * real);
    const s = this.trauma ** 2, n = (a, b) => Math.sin(this.t * a + b) * .6 + Math.sin(this.t * a * 1.7 + b * 2) * .4;
    this.cam.position.copy(this.pos).add(this.push).add(v.set(n(61, 1), n(73, 4), n(67, 7)).multiplyScalar(.2 * s));
    this.cam.lookAt(this.look); this.cam.rotateZ(n(53, 2) * .07 * s);
    const f = Math.max(18, this.fov + this.kick * 60);
    if (Math.abs(f - this.cam.fov) > .01) { this.cam.fov = f; this.cam.updateProjectionMatrix(); }
  }
}

// Android has vibrate(). iPhones only click for a native switch, and only inside a touch.
let label;
export function buzz(pattern, fromTouch = false) {
  try {
    if (navigator.vibrate) { navigator.vibrate(pattern); return; }
    if (!fromTouch) return;
    if (!label) {
      label = document.createElement('label'); label.setAttribute('aria-hidden', 'true');
      label.style.cssText = 'position:fixed;left:-99px;top:0;width:1px;height:1px;opacity:0;pointer-events:none';
      const i = document.createElement('input'); i.type = 'checkbox'; i.setAttribute('switch', ''); i.tabIndex = -1;
      label.append(i); document.body.append(label);
    }
    label.click();
  } catch {}
}
