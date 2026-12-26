// Exploring: the view over the clay land where the winner picks a place, the flight there, and which place you are in.
import * as THREE from 'three';
import { ease } from './juice.js?v=1798243174';
import { createLand, ground, ZONES } from './world/land.js?v=1798243174';

const $ = id => document.getElementById(id), smooth = THREE.MathUtils.smoothstep, mix = THREE.MathUtils.lerp;
const HAZE = { roam: [26, 210], high: [90, 330] };

export class Explore {
  constructor(o) {                           // { scene, camera, world, rig, clock, sfx, F, buzz, flash }
    Object.assign(this, o); this.zones = ZONES; this.zone = ZONES.pit; this.land = createLand(o); this.far = o.camera.far; this.land.root.visible = false;
    this.world.groundAt = null; this.busy = false;
  }
  get cast() { return [this.F.me, this.F.them].filter(Boolean); }      // one of you, when exploring alone
  get solids() { return this.land.solids[this.zone.id]; }
  ground(x, z) { return Math.hypot(x, z) < 16 ? this.world.walk((this.tmp ||= new THREE.Vector3()).set(x, 0, z), 0).y : ground(x, z); }
  walk(p, r = .35) {
    if (this.zone.id === 'pit') return this.world.walk(p, r);
    for (const [x, z, s] of this.solids) { const dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz) || 1e-3, m = s + r; if (d < m) { p.x = x + dx / d * m; p.z = z + dz / d * m; } }
    const [cx, cz] = this.zone.centre, dx = p.x - cx, dz = p.z - cz, q = Math.hypot(dx, dz), R = this.zone.radius; if (q > R) { p.x = cx + dx / q * R; p.z = cz + dz / q * R; }
    p.y = ground(p.x, p.z); return p;
  }
  /** What the walking code sees: the same calls as the pit's world, for whichever place you are in. */
  get place() {
    const e = this, w = this.world;
    return { splat: w.splat, spawns: this.zone.spawns, centre: this.zone.centre, walk: (p, r) => e.walk(p, r), follow: p => w.follow?.(p), setMode: m => { w.setMode?.(m); if (m === 'roam') e.open(); else e.shut(); } };
  }
  haze(k) { const f = this.scene.fog; if (f) [f.near, f.far] = HAZE[k]; }
  open(k = 'roam') {                         // show the whole land
    this.land.root.visible = true; this.world.groundAt = (x, z) => this.ground(x, z); this.haze(k);
    if (this.camera.far !== 260) { this.camera.far = 260; this.camera.updateProjectionMatrix(); }
  }
  shut() {                                   // back to the wrestling pit
    this.land.root.visible = false; this.world.groundAt = null; this.camera.far = this.far; this.camera.updateProjectionMatrix();
  }
  set(id) { this.zone = ZONES[id] || ZONES.pit; }
  /** Which giant is out there. Same key, same answer, so both phones and the view over the land agree. Never the one you met last. */
  kindFor(id, key = 0) { const k = ZONES[id].kinds, left = k.filter(x => x !== this.lastKind); const list = left.length ? left : k; return list[Math.abs(Math.floor(key)) % list.length] || null; }

  /* ---------- choosing ---------- */
  signs() { return Object.values(ZONES).filter(z => this.alone || z.id !== this.zone.id); }      // alone, you may also just go back to where you were
  /** Rise up and look over the land. With pick, resolves to the tapped place. */
  look(pick, onPick) {
    this.world.setMode?.('roam'); this.open('high'); this.looking = true; this.view();
    const box = $('signs'); box.replaceChildren(); box.hidden = false; box.classList.toggle('idle', !pick);
    for (const z of this.signs()) {
      const b = document.createElement('button'); b.textContent = z.name; b.dataset.id = z.id; b.disabled = !pick; b.className = 'big sign ' + z.id;
      b.onclick = () => { if (this.chosen) return; this.choose(z.id); onPick(z.id); }; box.append(b);
    }
    this.chosen = null; const [x, z] = this.zone.centre;             // two figurines mark where you are
    for (const f of this.cast) { const s = this.cast.length < 2 ? 0 : f === this.F.me ? -1 : 1; f.pos.set(x + s * 2.1, this.ground(x, z), z); f.yaw = Math.PI; f.pitch = f.roll = f.lift = 0; f.smooth = true; f.root.scale.setScalar(4.6); f.play('LookAround', { loop: true }); }
  }
  view() {                                   // one fixed postcard of the land, so places are always where you left them
    const tall = innerHeight > innerWidth; this.rig.to(tall ? [2, 33, 40] : [2, 26, 34], tall ? [1, 1, -40] : [1, 2, -48], tall ? 58 : 48, 2.6);
  }
  choose(id) { this.chosen = id; for (const b of $('signs').children) b.classList.add(b.dataset.id === id ? 'yes' : 'no'); }
  close() { if (this.looking) for (const f of this.cast) f.root.scale.setScalar(1); this.looking = false; $('signs').hidden = true; }
  update() {                                 // keep the signs standing over their places
    this.land.update(this.clock.t);
    if (!this.looking) return; const v = this.v ||= new THREE.Vector3(), used = [];
    if (innerWidth > innerHeight) {          // held sideways there is no room to stack them, so set them in a row, left to right as on the land
      const row = [...$('signs').children].sort((a, b) => v.set(ZONES[a.dataset.id].centre[0], 1.5, ZONES[a.dataset.id].centre[1]).project(this.camera).x - v.set(ZONES[b.dataset.id].centre[0], 1.5, ZONES[b.dataset.id].centre[1]).project(this.camera).x);
      return row.forEach((b, i) => { b.style.left = innerWidth / 2 + (i - (row.length - 1) / 2) * Math.min(270, innerWidth / row.length) + 'px'; b.style.top = innerHeight * .36 + 'px'; });
    }
    for (const b of $('signs').children) {
      const z = ZONES[b.dataset.id], w = b.offsetWidth / 2 + 12, h = b.offsetHeight;
      v.set(z.centre[0], 1.5, z.centre[1]).project(this.camera);
      const x = Math.max(w, Math.min(innerWidth - w, (v.x + 1) / 2 * innerWidth)); let y = Math.max(90, Math.min(innerHeight - 70, (1 - v.y) / 2 * innerHeight));
      for (const u of used) if (Math.abs(u - y) < h + 14) y = u + (y < u ? -1 : 1) * (h + 14);
      used.push(y); b.style.left = x + 'px'; b.style.top = y + 'px';
    }
  }

  /* ---------- the flight: crouch, flung over the land, splat ---------- */
  async travel(to, host, alive = () => true) {
    const { me, them } = this.F, { clock, rig, sfx, world } = this, zone = ZONES[to] || ZONES.pit, i = host ? 0 : 1;
    this.close(); this.busy = true; this.open('roam'); const solo = this.alone;
    const ends = [[me, zone.spawns[i], solo ? 0 : -.6], [them, zone.spawns[1 - i], .6]], start = new THREE.Vector3(this.zone.centre[0], 0, this.zone.centre[1]);
    const goal = new THREE.Vector3(zone.centre[0], 0, zone.centre[1]), dir = goal.clone().sub(start).setY(0), dist = Math.max(1, dir.length()); dir.normalize();
    const side = new THREE.Vector3(-dir.z, 0, dir.x), yaw = Math.atan2(dir.x, dir.z), top = 10 + dist * .1, dur = 3 + dist * .017;
    const path = ends.map(([f, [x, z], s]) => { const a = start.clone().addScaledVector(side, s); a.y = this.ground(a.x, a.z); const b = new THREE.Vector3(x, 0, z); b.y = to === 'pit' ? world.walk(b.clone()).y : ground(x, z); f.pos.copy(a); f.yaw = yaw; f.pitch = f.roll = f.lift = 0; f.smooth = true; f.play('Ready', { loop: true }); return { f, a, b, s }; });
    // Behind them, close, while they wind up.
    const mid = path[0].a.clone().lerp(path[1].a, solo ? 0 : .5);
    rig.to([mid.x - dir.x * 4.4, mid.y + 1.5, mid.z - dir.z * 4.4], [mid.x + dir.x * 4, mid.y + 1.5, mid.z + dir.z * 4], 56, 6); rig.cut(); world.follow?.(mid);
    for (const p of path) { p.f.sqGoal = -.42; p.f.force = true; }
    sfx.play('mudpile', { power: .7 }); await clock.wait(.75); if (!alive()) return this.end();
    sfx.play('whoosh', { power: 1 }); sfx.play('slam', { power: .6 }); rig.shake(.7); this.flash(.5); this.buzz([30, 20, 60]);
    for (const p of path) { p.f.sqGoal = .3; p.f.squash(9); world.splat.crown(p.a); p.f.play('Dodge'); }
    const at = new THREE.Vector3(), look = new THREE.Vector3(); let whoosh = 0;
    await clock.tween(dur, (_, r) => {
      const k = mix(r, ease.io(r), .55), up = Math.sin(Math.PI * Math.min(1, k)) ** .8, fan = smooth(k, .7, 1);
      for (const { f, a, b, s } of path) {
        const swirl = Math.sin(r * 9 + s * 2.6) * .45 * up; f.pos.lerpVectors(a, goal, k).addScaledVector(side, swirl + s * mix(0, .9, k)).lerp(b, fan);
        f.pos.y = mix(a.y, b.y, k) + top * up + Math.sin(r * 7 + s * 3) * .5 * up;
        f.yaw = yaw; f.pitch = 1.25 * smooth(r, .02, .2) - smooth(r, .82, 1) * 1.25; f.roll = Math.sin(r * 9 + s * 2.6 + 1.4) * .5 * up + (s < 0 ? -1 : 1) * smooth(r, .4, .62) * Math.PI * 2; f.sqGoal = .3 * (1 - fan);
      }
      // The camera trails behind and a little above, then drops in for the landing.
      at.copy(me.pos).lerp(them.pos, solo ? 0 : .5 * (1 - smooth(fan, 0, .3))); const back = mix(7, 3.6, fan) , high = mix(1.5 + up * 1.3, 1.65, fan);
      look.copy(at).addScaledVector(dir, 5); look.y -= up * 1.5 * (1 - fan); rig.goal.speed = 7;
      rig.to([at.x - dir.x * back, Math.max(at.y + high, this.ground(at.x - dir.x * back, at.z - dir.z * back) + 1), at.z - dir.z * back], [look.x, look.y + .5, look.z], mix(58 + up * 8, 56, fan), 9); rig.cut();
      world.follow?.(me.pos); if (r > whoosh) { whoosh += .24; sfx.play('whoosh', { power: .7 }); }
    }, ease.line);
    if (!alive()) return this.end();
    this.set(to); for (const { f } of path) { f.sqGoal = 0; f.pitch = f.roll = f.lift = 0; f.squash(-14); world.splat.crown(f.pos); f.play('Hit'); }
    clock.freeze(.12); sfx.play('slam', { power: 1 }); rig.shake(.9); rig.punch(2); this.flash(.6); world.splat.lens(.8); this.buzz([60, 30, 90]);
    await clock.wait(.5); this.end();
  }
  end() { this.busy = false; }
}
