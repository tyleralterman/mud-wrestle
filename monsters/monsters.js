// Giants that hunt players. Made so nobody needs fast fingers:
//   walk and it chases you; a big shadow grows for about 3 seconds before every strike, so stroll out of it;
//   stand still and you melt into a mud pile it can't see;
//   if you are hit you are a puddle until your partner stands beside you. Both puddles: back to the start.
// The host phone moves the giant. Each phone decides only whether its own player was hit.
import * as THREE from 'three';
import { Giant, KINDS, HOLD, BACK, loadGiant, clamp, smooth, wrap } from './giant.js?v=1798243409';
import { Dirt } from './dirt.js?v=1798243409';

const HIDE_AFTER = 1.1, RESCUE_NEAR = 1.7, RESCUE_TIME = .8, SAFE_AFTER = 5, ALONE = 25, SOLO = 4, MODES = ['far', 'hunt', 'search', 'fed'];
const dist = (p, q) => Math.hypot(p.x - q.x, p.z - q.z);

export function create(game) {
  const { scene, camera, rig, clock, sfx, F, buzz } = game;
  let zone = null, giant = null, dirt = null, breath = null, token = 0, both = 0, T = 0, distant = [], far0 = null;
  const P = { me: null, them: null };                   // up, hide or down
  const ai = {}; let cur = null, seen = 0, guest = null, near = 0, room = 0, step = 0; const lastSpot = new THREE.Vector3();
  const ground = (x, z) => { const w = (api.explore || game.explore)?.ground || game.world?.ground; if (w) return w(x, z); const p = { x, y: 0, z }; game.world.walk(p, -99); return p.y; };
  const snd = (n, o) => { try { return sfx.play(n, o); } catch { return null; } };
  const pan = p => { const v = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0); return clamp((v.x * (p.x - camera.position.x) + v.z * (p.z - camera.position.z)) / 14, -.8, .8); };
  const rumble = (p, k) => { const d = F.me ? dist(p, F.me.pos) : 30, w = k * Math.exp(-d / 17); rig.shake(w); return w; };
  const who = () => game.alone ? ['me'] : ['me', 'them'];       // exploring by yourself, the partner is hidden and doesn't count
  const fresh = () => ({ s: 'up', still: 0, t: 0, help: 0, safe: 0, k: 0, bold: Math.random() });

  /* ---------- what players do ---------- */
  const melt = (w, to, sec) => { const p = P[w], f = F[w], my = ++p.k, from = f.melt; return clock.tween(sec, k => { if (P[w] === p && p.k === my) f.melt = from + (to - from) * k; }); };
  function turnTo(w, s, quiet) {
    const p = P[w], f = F[w], was = p.s; if (was === s) return; p.s = s; p.t = 0; p.still = 0; p.help = 0;
    const loud = w === 'me' ? 1 : .5;
    if (s === 'up') {
      if (was === 'down') { p.safe = SAFE_AFTER; if (!quiet) snd('rescue', { power: loud }); }
      else if (!quiet) snd('hide_pop', { power: loud * .7 });
      melt(w, 0, was === 'down' ? .7 : .22).then(() => { if (P[w] === p && p.s === 'up') game.hideParts?.(f, false); });
      f.sqGoal = 0; f.setMud(was === 'down' ? .35 : .15); f.play(p.v > .08 ? 'Travel' : 'Idle', { loop: true }); f.squash(was === 'down' ? 11 : 7); game.world.splat.stomp(f.pos, was === 'down' ? 1 : .5);
    } else {
      game.hideParts?.(f, true); f.play('MudNap', { loop: true }); f.lift = 0; f.pitch = 0;
      if (s === 'hide') { melt(w, 1, .5); f.squash(-6); if (!quiet) snd('hide_melt', { power: loud * .7 }); }
      else { melt(w, 1, .12); f.sqGoal = -.45; f.squash(-16); f.setMud(1); }
    }
    if (w === 'me') { buzz(s === 'down' ? [90, 40, 160] : 15); }
  }
  function splatted(w) {
    turnTo(w, 'down'); const f = F[w]; game.world.splat.crown(f.pos); game.world.splat.hit(new THREE.Vector3(f.pos.x, f.pos.y + .3, f.pos.z), new THREE.Vector3(0, 1, 0), 1);
    if (w === 'me') { game.world.splat.lens(1); game.flash?.(.9); clock.freeze(.16); rig.punch(4); game.boom?.('SPLAT!'); }
    note();
  }
  function note() {                                      // the only words: who needs a hand
    const name = F.them?.cast.name; if (!zone || game.alone) return;
    game.status?.(P.me.s === 'down' ? P.them.s === 'down' ? '' : `${name} can save you` : P.them.s === 'down' ? `Go save ${name}!` : '');
  }
  function players(dt, s) {
    for (const w of who()) {
      const p = P[w], q = P[w === 'me' ? 'them' : 'me'], f = F[w], v = w === 'me' ? s.vMe : s.vThem; p.v = v; p.t += dt; p.safe = Math.max(0, p.safe - dt);
      if (w === 'them' && !s.local) continue;            // the other phone tells us
      if (p.s === 'up') { p.still = v < .06 && f.lift <= 0 ? p.still + dt : 0; if (p.still > HIDE_AFTER && T > 3) turnTo(w, 'hide'); }
      else if (p.s === 'hide') { if (v > .1 || f.lift > 0) turnTo(w, 'up'); }
      else {
        p.help = !game.alone && q.s !== 'down' && dist(F.me.pos, F.them.pos) < RESCUE_NEAR && p.t > .8 ? p.help + dt : Math.max(0, p.help - dt);
        if (p.help > 0) f.squash(Math.sin(T * 26) * .5);      // wobbles while being pulled out
        if (p.help > RESCUE_TIME || p.t > (game.alone ? SOLO : ALONE)) { turnTo(w, 'up'); note(); if (!game.alone && (w === 'me' || s.local)) game.boom?.('SAVED!'); }
      }
    }
    if (!game.alone && P.me.s === 'down' && P.them.s === 'down') {
      both += dt; if (both > 1.8 && (game.host || s.local)) { both = -99; if (api.onBothSplatted) api.onBothSplatted(); else if (game.travel && game.explore) game.travel('pit'); else home(); }
    } else both = 0;
  }
  function home() {                                      // no travel add-on: just pop up at the start of this place
    const sp = game.world.spawns; for (const [w, i] of [['me', game.host ? 0 : 1], ['them', game.host ? 1 : 0]]) { F[w].pos.set(sp[i][0], 0, sp[i][1]); turnTo(w, 'up'); }
    ai.mode = 'fed'; ai.left = 10; note();
  }

  /* ---------- how the giant thinks (host only) ---------- */
  const awake = w => P[w].s === 'up' && P[w].safe <= 0;
  const goMode = (m, left) => { ai.mode = m; ai.left = left; };
  function away(from, r) { const a = Math.atan2(giant.pos.x - from.x, giant.pos.z - from.z) + (Math.random() - .5) * 1.4; return { x: zone.centre[0] + Math.sin(a) * r, z: zone.centre[1] + Math.cos(a) * r }; }
  function think(dt) {
    const K = giant.K, S = cur; ai.left -= dt; ai.cool -= dt; giant.vel = null;
    if (S) return;                                       // committed to a strike
    let prey = null, best = 1e9; for (const w of who()) if (awake(w)) { const d = dist(F[w].pos, giant.pos) - (w === ai.prey ? 5 : 0); if (d < best) { best = d; prey = w; } }
    if (ai.mode === 'far' || ai.mode === 'fed') { if (ai.left <= 0 && prey) { goMode('hunt', 99); ai.prey = prey; ai.cool = 2; call(); } }
    else if (ai.mode === 'hunt') { if (!prey) { goMode('search', 5 + Math.random() * 2); } else { ai.prey = prey; ai.seen = { x: F[prey].pos.x, z: F[prey].pos.z }; } }
    else if (ai.mode === 'search') { if (prey && ai.left < 4.4) { goMode('hunt', 99); ai.cool = Math.max(ai.cool, 1.4); } else if (ai.left <= 0) { goMode('far', 9 + Math.random() * 4); ai.goal = away(ai.seen || giant.pos, zone.radius + 14); } }
    const goal = ai.mode === 'hunt' || ai.mode === 'search' ? ai.seen : ai.goal; if (!goal) return;
    const dx = goal.x - giant.pos.x, dz = goal.z - giant.pos.z, d = Math.hypot(dx, dz), want = ai.mode === 'hunt' || ai.mode === 'search' ? K.reach : 0, to = Math.atan2(dx, dz), off = wrap(to - giant.yaw);
    giant.yaw = wrap(giant.yaw + clamp(off, -K.turn * dt, K.turn * dt));
    const gap = d - (giant.kind === 'worm' && want === 0 && ai.mode !== 'far' && ai.mode !== 'fed' ? 6.5 : want), v = K.speed * clamp(Math.abs(gap) / 3) * Math.sign(gap) * (ai.mode === 'search' ? .3 : 1) * (K.legs.length ? clamp(1.25 - Math.abs(off)) : 1);
    if (Math.abs(gap) > .6) { giant.vel = { x: dx / d * v, z: dz / d * v }; giant.pos.x += giant.vel.x * dt; giant.pos.z += giant.vel.z * dt; }
    if (ai.mode === 'hunt' && ai.cool <= 0 && T > 6 && Math.abs(gap) < 3.2 && (Math.abs(off) < .3 || giant.kind === 'worm')) {
      const f = F[ai.prey], lead = P[ai.prey].v * 1.55 * .7, x = f.pos.x + Math.sin(f.yaw) * lead, z = f.pos.z + Math.cos(f.yaw) * lead;
      ai.cool = K.warn + HOLD + BACK + 2 + Math.random() * 1.6; begin({ n: ++seen, x, z, t: 0 });
    }
  }
  function call() { const p = giant.pos; giant.jawGoal = 1; clock.wait(1.6).then(() => { if (giant && !cur) giant.jawGoal = 0; }); snd('giant_call_' + giant.kind, { power: .9, pan: pan(p) }); rumble(p, .8); }

  /* ---------- a strike, the same on both phones ---------- */
  function begin(s) {
    cur = { ...s, at: new THREE.Vector3(s.x, ground(s.x, s.z), s.z), warned: false, done: false }; seen = s.n;
    if (giant.kind === 'worm') giant.upGoal = 0;
    giant.hit(cur); dirt.shadow(cur.at, giant.K.r);
  }
  function strike(dt, s) {
    const S = cur, K = giant.K; if (!S) return; S.t += dt;
    if (!S.warned && S.t > K.warn - 2.5) { S.warned = true; snd('giant_warn', { power: clamp(1.2 - dist(S.at, F.me.pos) / 30, .25, 1), pan: pan(S.at) }); }
    if (S.t < K.warn) { giant.jawGoal = smooth(S.t, 0, K.warn * .6); dirt.grow(S.t / K.warn, dt); if (S.t > .4) rig.shake(dt * 1.9 * (S.t / K.warn) * Math.exp(-dist(S.at, F.me.pos) / 6)); }
    if (giant.kind === 'worm' && !S.done) { if (S.t > .5 && giant.up < .05 || S.t > K.warn - .3) { giant.pos.x = S.at.x; giant.pos.z = S.at.z; } if (S.t > K.warn - .16) giant.upGoal = 1; }
    if (S.t >= K.warn && !S.done) {
      S.done = true; dirt.land(S.at, K.r); giant.jawGoal = giant.kind === 'worm' || giant.kind === 'beak' ? 0 : .5;
      const w = rumble(S.at, 1.3); if (w > .3) { rig.punch(3 * w); buzz([50, 30, 80]); if (dist(S.at, F.me.pos) < 7) { game.world.splat.lens(.7); clock.freeze(.07); } }
      snd('giant_slam', { power: clamp(1.25 - dist(S.at, F.me.pos) / 26, .3, 1), pan: pan(S.at) });
      let got = false;
      for (const w of s.local ? who() : ['me']) {
        const d = dist(F[w].pos, S.at); if (d > K.r) continue; const p = P[w];
        if (p.s === 'up' && p.safe <= 0) { splatted(w); got = true; } else if (p.s === 'hide') F[w].squash(-10);      // a mud pile only gets flatter
      }
      if (got) ate();
      else if (dist(F.me.pos, S.at) < K.r + 3 && P.me.s !== 'down') F.me.squash(6);
    }
    if (S.done) dirt.fade(dt);
    if (giant.kind === 'worm' && S.t > K.warn + HOLD + .4) giant.upGoal = 0;
    if (S.t > K.warn + HOLD + BACK) { cur = giant.strike = null; giant.jawGoal = 0; dirt.clear(); }
  }
  const ate = () => { if (ai.mode !== 'fed') { goMode('fed', 14); ai.goal = away(cur?.at || giant.pos, zone.radius + 12); } };   // it wanders off, so there is time to help

  /* ---------- where the camera looks ---------- */
  function frame(r = rig) {
    if (!zone || !giant || !F.me) return; const p = F.me.pos, g = r.goal, dx = giant.pos.x - p.x, dz = giant.pos.z - p.z, d = Math.hypot(dx, dz) || 1, lx = g.look.x - g.pos.x, lz = g.look.z - g.pos.z, l = Math.hypot(lx, lz) || 1;
    const front = giant.kind === 'worm' && giant.up < .1 ? .2 : clamp(.45 + (dx * lx + dz * lz) / (d * l)), want = smooth(75 - d, 0, 45) * front, down = P.me.s === 'down' ? .5 : 0;
    near += (want - near) * .04; const k = Math.min(1, near); g.pos.y -= .75 * k; g.look.y += 1.5 * k - down; g.fov += 15 * k; // Step back so a landing limb, or the worm, never fills the camera.
    const S = cur, spot = S && S.t > giant.K.warn - .7 ? S.at : giant.kind === 'worm' && giant.up > .05 ? giant.pos : null; room += ((spot ? 1 : 0) - room) * .12; if (spot) lastSpot.copy(spot);
    if (room > .02) { const R = (giant.kind === 'worm' ? 11.5 : giant.kind === 'choir' ? 10 : 9.5) * room, X = g.pos.x - lastSpot.x, Z = g.pos.z - lastSpot.z, q = Math.hypot(X, Z) || .01; if (q < R) { g.pos.x += X / q * (R - q); g.pos.z += Z / q * (R - q); g.pos.y += .34 * (R - q); } }
    g.pos.y = Math.max(g.pos.y, ground(g.pos.x, g.pos.z) + .35);
  }

  /* ---------- every frame ---------- */
  function roam(dt, s) {
    if (!zone || !giant) return; T += dt; players(dt, s);
    const own = game.host || s.local;
    if (own) think(dt);
    else if (guest) {
      const g = guest, k = 1 - Math.exp(-5 * dt); g.age += dt; const ox = giant.pos.x, oz = giant.pos.z; giant.pos.x += (g.x - giant.pos.x) * k; giant.pos.z += (g.z - giant.pos.z) * k; giant.yaw = wrap(giant.yaw + wrap(g.yaw - giant.yaw) * k);
      giant.vel = dt > 0 ? { x: (giant.pos.x - ox) / dt, z: (giant.pos.z - oz) / dt } : null;
      if (ai.mode !== g.mode) { if (g.mode === 'hunt' && ai.mode !== 'search') call(); ai.mode = g.mode; }
    }
    if (ai.mode === 'fed' && giant.kind === 'worm' && !cur) giant.upGoal = 0;
    if (ai.mode === 'far' && giant.kind === 'worm' && !cur) giant.upGoal = T < 5 || ai.left < 5 && ai.left > 1.2 ? 1 : 0;      // rears up far off, looks for you, then dives
    const prey = game.alone || awake('me') || !awake('them') ? F.me : F.them; giant.look = ai.mode === 'far' || ai.mode === 'search' && Math.sin(T * 1.1) > 0 ? null : prey.pos;
    strike(dt, s); giant.update(dt); dirt.update(dt, giant, camera);
    if (giant.kind === 'worm' && giant.up < .1) { step += Math.hypot(giant.vel?.x || 0, giant.vel?.z || 0) * dt; if (step > 1.6) { step = 0; rumble(giant.pos, .25); } }
    breath?.set?.(clamp(1.1 - dist(giant.pos, F.me.pos) / 34) * .8, pan(giant.pos));
  }

  const api = {
    explore: null, onBothSplatted: null, KINDS: Object.keys(KINDS),
    preload: k => loadGiant(k).catch(() => {}),
    async enter(z) {
      api.leave(); const my = ++token, kind = z.kind || z.kinds?.[0]; if (!KINDS[kind]) return;
      if (game.explore) game.explore.lastKind = kind;
      if (game.alone) game.net.round += 1 + Math.floor(Math.random() * 97);   // alone there are no matches to count, so each visit stirs the choice of giant
      const gltf = await loadGiant(kind); if (my !== token) return;
      api.horizon(null);
      zone = { ...z, centre: z.centre || z.center || [0, 0], radius: z.radius || 18 }; T = 0; both = 0; seen = 0; cur = guest = null; near = 0;
      P.me = fresh(); P.them = fresh();
      giant = new Giant(kind, gltf, ground, {
        step: (p, k) => { const w = rumble(p, .75 * k); snd('giant_step', { power: clamp(1.1 - dist(p, F.me.pos) / 45, .12, 1) * k, pan: pan(p) }); dirt?.foot(p, k); if (w > .3) F.me.squash(-2.5); },
        avoid: p => { for (const w of who()) { const d = dist(p, F[w].pos); if (d < 3.4) { const k = 3.4 / (d || 1); p.x = F[w].pos.x + (p.x - F[w].pos.x) * k; p.z = F[w].pos.z + (p.z - F[w].pos.z) * k; } } },
      });
      dirt = new Dirt(scene, ground, kind, z.ground); const a = Math.atan2(who().reduce((n, w) => n + F[w].pos.x - zone.centre[0], 0), who().reduce((n, w) => n + F[w].pos.z - zone.centre[1], 0)) + Math.PI + (z.turn || 0), r = zone.radius + 9;
      giant.place(zone.centre[0] + Math.sin(a) * r, zone.centre[1] + Math.cos(a) * r, a + Math.PI); if (kind === 'worm') giant.up = giant.upGoal = 1;
      Object.assign(ai, { mode: 'far', left: 5, cool: 3, prey: null, seen: null, goal: null }); scene.add(giant.root); giant.pose();
      far0 = camera.far; if (camera.far < 160) { camera.far = 160; camera.updateProjectionMatrix(); }
      breath = snd('giant_near', { power: 0, pan: 0 }); call();
    },
    leave() {
      token++; if (!zone) return;
      for (const w of ['me', 'them']) if (P[w] && F[w]) { P[w].k++; if (P[w].s !== 'up') { F[w].melt = 0; F[w].sqGoal = 0; F[w].setMud(0); game.hideParts?.(F[w], false); F[w].play('Idle', { loop: true }); } P[w].s = 'up'; }
      zone = null; scene.remove(giant.root); giant.clay.dispose(); giant = null; dirt.dispose(); dirt = null; cur = null; breath?.stop?.(); breath = null; if (far0) { camera.far = far0; camera.updateProjectionMatrix(); } game.status?.('');
    },
    // Giants idling far away: horizon([{ kind, x, z }]), or null to clear them.
    async horizon(list) {
      const my = api.hz = (api.hz || 0) + 1; for (const d of distant) scene.remove(d.root); distant = [];
      for (const h of list || []) {
        if (!KINDS[h.kind]) continue; const g = await loadGiant(h.kind); if (my !== api.hz || zone) return;
        const d = new Giant(h.kind, g, ground); d.place(h.x, h.z, h.yaw ?? Math.atan2(camera.position.x - h.x, camera.position.z - h.z)); d.up = d.upGoal = 1; distant.push(d); scene.add(d.root); d.pose();
      }
    },
    phase(now) {                                         // while someone picks a place, its giants stand there in the distance
      const Z = game.explore?.zones; if (now !== 'look') { if (now === 'ready' || now === 'home') api.horizon(null); return; } if (!Z) return;
      const list = []; for (const z of Object.values(Z)) if (z.kinds?.length) list.push({ kind: game.explore.kindFor(z.id, (game.net?.seed || 0) + (game.net?.round || 0)), x: z.centre[0], z: z.centre[1] }); api.horizon(list).catch(() => {});
    },
    isDown: w => !!zone && P[w].s === 'down', get down() { return { me: api.isDown('me'), them: api.isDown('them') }; }, get active() { return !!zone; }, get hunting() { return !!zone && ai.mode === 'hunt'; },
    /* hooks the game calls */
    roam, frame,
    update(dt, phase) { for (const d of distant) d.update(dt); if (zone && phase && !['roam', 'moving', 'bump', 'fly', 'travel'].includes(phase)) api.leave(); },
    stuck: w => api.isDown(w),
    // Finding each other ends the hunt with a wrestle, but not in the first moments, mid-strike or right after a rescue.
    busy: () => !!zone && !game.alone && (T < 25 || !!cur && cur.t < giant.K.warn + 1 || P.me.safe > SAFE_AFTER - 3 || P.them.safe > SAFE_AFTER - 3),
    wire() {
      if (!zone || !giant) return undefined; const p = ['up', 'hide', 'down'].indexOf(P.me.s), r = x => +x.toFixed(2); if (!game.host) return [p];
      return [p, r(giant.pos.x), r(giant.pos.z), r(giant.yaw), MODES.indexOf(ai.mode), ...(cur ? [cur.n, r(cur.x), r(cur.z), r(cur.t)] : [])];
    },
    read(m) {
      if (!zone || !giant || !Array.isArray(m) || !m.every(Number.isFinite)) return;
      const s = ['up', 'hide', 'down'][m[0]]; if (s && s !== P.them.s) { const was = P.them.s; if (s === 'down') { splatted('them'); if (game.host) ate(); } else turnTo('them', s); if (was === 'down') { note(); game.boom?.('SAVED!'); } }
      if (game.host || m.length < 5) return;
      if (!guest) giant.place(m[1], m[2], m[3]); guest = { x: m[1], z: m[2], yaw: m[3], mode: MODES[m[4]] || 'far', age: 0 };
      if (m.length > 8 && m[5] > seen && m[8] < giant.K.warn - .8) begin({ n: m[5], x: m[6], z: m[7], t: m[8] + .07 });
      else if (cur && m[5] === cur.n && !cur.done && m[8] < giant.K.warn - .3 && Math.abs(m[8] + .07 - cur.t) > .3) cur.t = m[8] + .07;
    },
    botGoal() {                                          // practice partner: comes to help, and usually minds the shadow
      if (!zone || game.alone) return null; const b = F.them.pos;
      if (cur && !cur.done && P.them.bold > .3 && dist(b, cur.at) < giant.K.r + 1) { const d = dist(b, cur.at) || 1; return [cur.x + (b.x - cur.x) / d * (giant.K.r + 3), cur.z + (b.z - cur.z) / d * (giant.K.r + 3)]; }
      if (cur?.done) P.them.bold = Math.random();
      if (P.me.s === 'down') return cur && dist(F.me.pos, cur.at) < giant.K.r + 1 && !cur.done ? [b.x, b.z] : [F.me.pos.x, F.me.pos.z];
      return null;
    },
    debug: { get giant() { return giant; }, get ai() { return ai; }, get strike() { return cur; }, P, splat: w => splatted(w), begin: s => begin({ n: ++seen, t: 0, ...s }) },
  };
  api.game = game; window.giants = api;                                    // for tests, like window.mud
  return api;
}
