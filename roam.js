// Walking about. Drag anywhere to walk, tap to hop. Bump into the other player to wrestle.
import * as THREE from 'three';
const SPEED = 1.55, BUMP = 1.05, wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

export class Roam {
  constructor({ hooks, el, F, world, rig, sfx, net, host, onBump, buzz, closest, scatter, zone = 'pit' }) {
    Object.assign(this, { hooks, el, F, world, rig, sfx, net, host, onBump, buzz, closest, zone });
    this.stick = null; this.v = { me: 0, them: 0 }; this.hops = 0; this.sent = 0; this.t = 0; this.stepAt = { me: 0, them: 0 }; this.air = { me: 0, them: 0 }; this.gait = {};
    this.far = null; this.off = [];
    const on = (n, f) => { el.addEventListener(n, f); this.off.push(() => el.removeEventListener(n, f)); };
    on('pointerdown', e => { if (this.stick) return; this.stick = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: 0, y: 0, t: performance.now(), far: 0 }; this.pad(e); });
    on('pointermove', e => { const s = this.stick; if (!s || s.id !== e.pointerId) return; const dx = e.clientX - s.x0, dy = e.clientY - s.y0, d = Math.hypot(dx, dy); s.far = Math.max(s.far, d); const k = Math.min(1, d / 56) / (d || 1); s.x = dx * k; s.y = dy * k; if (d > 90) { s.x0 += dx * (1 - 90 / d); s.y0 += dy * (1 - 90 / d); } this.pad(e); });
    const up = e => { const s = this.stick; if (!s || s.id !== e.pointerId) return; if (e.type === 'pointerup' && s.far < 12 && performance.now() - s.t < 320) this.hop('me'); this.stick = null; document.getElementById('stick').hidden = true; };
    on('pointerup', up); on('pointercancel', up);
    this.keys = new Set(); this.kd = e => { this.keys.add(e.key); if (e.key === ' ') this.hop('me'); }; this.ku = e => this.keys.delete(e.key);
    addEventListener('keydown', this.kd); addEventListener('keyup', this.ku);
    const sp = world.spawns, [cx, cz] = world.centre || [0, 0], i = host ? 0 : 1;
    for (const [w, p] of [['me', sp[i]], ['them', sp[1 - i]]]) {
      const f = F[w]; f.pos.set(p[0], 0, p[1]); if (scatter && w === 'me') { const a = Math.random() * 6.283, r = 1.5 + Math.random() * 1.5; f.pos.x += Math.sin(a) * r; f.pos.z += Math.cos(a) * r; } world.walk(f.pos); f.yaw = Math.atan2(cx - p[0], cz - p[1]) + .5; f.pitch = f.roll = f.lift = 0; f.sqGoal = 0; f.play('Idle', { loop: true }); this.gait[w] = false; f.force = true;
    }
    this.alone = !!net.alone; this.camYaw = F.me.yaw; this.near = false;
    world.setMode?.('roam'); this.camera(true); this.brain = { t: 0, yaw: F.them.yaw };
  }
  pad(e) { const s = this.stick, p = document.getElementById('stick'); p.hidden = false; p.style.left = s.x0 + 'px'; p.style.top = s.y0 + 'px'; p.firstElementChild.style.transform = `translate(${s.x * 44}px, ${s.y * 44}px)`; }
  hop(w) {
    if (this.air[w] > 0 || this.hooks.stuck(w)) return;
    if (w === 'me') { this.hops++; this.buzz(12, true); }
    this.air[w] = .46; this.F[w].squash(8); this.sfx.play('dodge', { power: w === 'me' ? .5 : .25 });
  }
  remote(s) { if ((s?.q || 'pit') !== this.zone) return; if (s && [s.x, s.z, s.yaw, s.v].every(Number.isFinite)) { if (this.far && s.h > this.far.h) this.hop('them'); this.far = s; this.hooks.read(s.m); } }
  state() { const p = this.F.me.pos; return { x: +p.x.toFixed(2), z: +p.z.toFixed(2), yaw: +wrap(this.F.me.yaw).toFixed(2), v: +this.v.me.toFixed(2), h: this.hops, q: this.zone }; }
  walk(w, yaw, amount, dt) {
    const f = this.F[w]; this.v[w] += (amount - this.v[w]) * (1 - Math.exp(-9 * dt)); const v = this.v[w];
    if (amount > .05) f.yaw += wrap(yaw - f.yaw) * (1 - Math.exp(-9 * dt));
    if (v > .02) { f.pos.x += Math.sin(f.yaw) * v * SPEED * dt; f.pos.z += Math.cos(f.yaw) * v * SPEED * dt; }
    this.pose(w, dt);
  }
  pose(w, dt) {
    const f = this.F[w], v = this.v[w], moving = v > .08; this.world.walk(f.pos);
    if (moving !== this.gait[w]) { this.gait[w] = moving; f.play(moving ? 'Travel' : 'Idle', { loop: true }); if (!moving) f.squash(-3); }
    if (moving && f.action) f.action.timeScale = Math.max(.4, v * SPEED / (f.action.getClip().userData.speed || .6));
    f.pitch = v * .1;
    if (this.air[w] > 0) { this.air[w] -= dt; const k = 1 - Math.max(0, this.air[w]) / .46; f.lift = Math.sin(k * Math.PI) * .55; if (this.air[w] <= 0) { f.lift = 0; f.squash(-9); this.world.splat.stomp(f.pos, .7); this.sfx.play('splat', { power: w === 'me' ? .7 : .3 }); if (w === 'me') this.rig.shake(.22); } }
    this.stepAt[w] += v * SPEED * dt;
    if (moving && this.air[w] <= 0 && this.stepAt[w] > .52) { this.stepAt[w] = 0; f.squash(-2.2); this.world.splat.stomp(f.pos, .12); this.sfx.play('hit_light', { power: w === 'me' ? .16 : .06 }); }
  }
  camera(cut) {
    const f = this.F.me, tall = innerHeight > innerWidth, d = tall ? 3.3 : 2.9;
    this.rig.to([f.pos.x - Math.sin(this.camYaw) * d, f.pos.y + 1.65, f.pos.z - Math.cos(this.camYaw) * d], [f.pos.x + Math.sin(this.camYaw) * .7, f.pos.y + .62, f.pos.z + Math.cos(this.camYaw) * .7], tall ? 56 : 46, 6);
    if (cut) this.rig.cut();
  }
  update(dt, camera) {
    if (this.over) return; this.t += dt;
    const { me, them } = this.F, k = this.keys, s = this.stick;
    let x = s?.x || 0, y = s?.y || 0;
    if (k.size) { x = (k.has('ArrowRight') || k.has('d') ? 1 : 0) - (k.has('ArrowLeft') || k.has('a') ? 1 : 0); y = (k.has('ArrowDown') || k.has('s') ? 1 : 0) - (k.has('ArrowUp') || k.has('w') ? 1 : 0); }
    const amount = this.hooks.stuck('me') ? 0 : Math.min(1, Math.hypot(x, y)), turn = Math.atan2(-x, -y);
    this.walk('me', this.camYaw + turn, amount < .15 ? 0 : amount, dt);
    // The camera swings round behind you, but not when you walk straight at it.
    if (amount > .15) this.camYaw += wrap(turn) * Math.max(0, Math.cos(turn / 2)) * amount * 1.5 * dt;
    if (this.alone) them.pos.set(me.pos.x, -50, me.pos.z);            // nobody else here
    else if (this.net.local) this.wander(dt);
    else if (this.far) {                    // glide toward where the other phone says they are
      const p = this.far, q = 1 - Math.exp(-8 * dt); this.v.them = Math.max(0, Math.min(1, p.v));
      const ax = p.x + Math.sin(p.yaw) * p.v * SPEED * .12, az = p.z + Math.cos(p.yaw) * p.v * SPEED * .12;
      them.pos.x += (ax - them.pos.x) * q; them.pos.z += (az - them.pos.z) * q; them.yaw += wrap(p.yaw - them.yaw) * q; this.pose('them', dt);
    }
    if (!this.net.local && this.t - this.sent > .12) { this.sent = this.t; this.net.move?.({ ...this.state(), m: this.hooks.wire() }); }
    this.hooks.moved(dt, { me, them, vMe: this.v.me, vThem: this.v.them, local: !!this.net.local, alone: this.alone });
    this.world.follow?.(me.pos); this.camera(); this.hooks.frame(this.rig);
    if (this.alone) { const n = this.closest?.(), el = document.getElementById('finder'); el.hidden = !n; if (n) this.arrow(camera, Math.hypot(n.x - me.pos.x, n.z - me.pos.z), n); return; }
    const gap = Math.hypot(me.pos.x - them.pos.x, me.pos.z - them.pos.z);
    this.gap = gap; if (gap < BUMP && this.t > 1 && (this.host || this.net.local) && !this.hooks.busy() && !this.hooks.stuck('me') && !this.hooks.stuck('them')) this.onBump();
    this.arrow(camera, gap);
  }
  wander(dt) {                               // the computer strolls, then comes looking for you
    const b = this.brain, { me, them } = this.F; b.t -= dt;
    if (b.t <= 0) { b.t = 1 + Math.random() * 1.8; const to = Math.atan2(me.pos.x - them.pos.x, me.pos.z - them.pos.z); b.go = Math.random() < .8 ? .55 + Math.random() * .35 : 0; b.yaw = to + (Math.random() - .5) * (this.t < 6 ? 2.6 : 1.1); if (Math.random() < .25) this.hop('them'); }
    const goal = this.hooks.goal(); if (goal) { const dx = goal[0] - them.pos.x, dz = goal[1] - them.pos.z; b.yaw = Math.atan2(dx, dz); b.go = Math.hypot(dx, dz) > .3 ? .95 : 0; b.t = .3; }
    this.walk('them', b.yaw, this.hooks.stuck('them') ? 0 : b.go || 0, dt);
  }
  arrow(camera, gap, at = this.F.them.pos) {                       // a clay arrow that points to the other player
    const el = document.getElementById('finder'), p = this.p ||= new THREE.Vector3(); p.set(at.x, at.y ?? this.F.me.pos.y, at.z); p.y += 1.25; const q = p.clone().applyMatrix4(camera.matrixWorldInverse), behind = q.z > 0; p.project(camera);
    let x = p.x, y = p.y; if (behind) { x = -x * 9; y = -Math.abs(y) * 9 - 1; }
    const inside = !behind && Math.abs(x) < .86 && Math.abs(y) < .7, m = inside ? 1 : Math.max(Math.abs(x) / .84, Math.abs(y) / .66);
    const sx = x / m, sy = y / m; el.style.left = (sx + 1) / 2 * innerWidth + 'px'; el.style.top = (1 - sy) / 2 * innerHeight + 'px';
    el.firstElementChild.style.rotate = (inside ? 180 : Math.atan2(sx * innerWidth, sy * innerHeight) * 180 / Math.PI) + 'deg'; el.classList.toggle('close', gap < 3); if (inside && this.alone) el.hidden = true;      // their name is already there
  }
  end() { this.over = true; this.off.forEach(f => f()); removeEventListener('keydown', this.kd); removeEventListener('keyup', this.ku); document.getElementById('stick').hidden = document.getElementById('finder').hidden = true; this.world.setMode?.('fight'); for (const f of [this.F.me, this.F.them]) f.lift = 0; }
}
