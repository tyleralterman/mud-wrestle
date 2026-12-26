// Other people out in the world: draws whoever is nearby, floats their clay name over them, and notices when you bump into one.
// Positions come from MudNet.world and are only ever numbers; names and parts are ones the game itself deals out.
import * as THREE from 'three';
import { Fighter, loadCharacter } from './fighter.js?v=1798244209';

const MOST = 4, NEAR = 45, BUMP = 1.1, APART = 2.6, SPEED = 1.55;     // how many are drawn, from how far, when they touch, how far before they can touch again
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), num = v => Number.isFinite(v);

const FIRST = ['Soggy', 'Lumpy', 'Wobbly', 'Muddy', 'Squishy', 'Drippy', 'Gloopy', 'Crusty', 'Wiggly', 'Grubby', 'Sticky', 'Dizzy', 'Mossy', 'Bouncy', 'Sleepy', 'Mighty', 'Droopy', 'Splatty', 'Wonky', 'Puddly'];
const LAST = ['Turnip', 'Boot', 'Bean', 'Kettle', 'Noodle', 'Biscuit', 'Pickle', 'Goblin', 'Teapot', 'Pancake', 'Badger', 'Button', 'Dumpling', 'Radish', 'Sock', 'Toad', 'Muffin', 'Spoon', 'Potato', 'Snail'];
/** How many names there are: deal profile.name as a whole number from 0 to NAMES - 1. */
export const NAMES = FIRST.length * LAST.length;
/** The silly name for a player. Only ever words from the lists above, whatever the other phone sends. */
export function clayName(profile) { const n = profile && Number.isSafeInteger(profile.name) ? Math.abs(profile.name) % NAMES : 0; return FIRST[n % FIRST.length] + ' ' + LAST[Math.floor(n / FIRST.length)]; }

/** world: MudNet.world, whose 'players' event keeps this up to date; or leave it out and call set(players) with a list or Map of { id, profile: { name, character, parts }, state, busy }. F and CAST are the game's own. canBump(): false while you can't wrestle. onBump(player): once per meeting. */
export function createCrowd({ scene, camera, explore, world, F, CAST, parts, canBump = () => true, onBump }) {
  const here = new Map(), out = new Map(), v = new THREE.Vector3(), signs = document.createElement('div'); signs.id = 'tags'; document.body.append(signs);
  let shown = true, closed = false, pickAt = 0;

  const gap = p => Math.hypot(p.state.x - F.me.pos.x, p.state.z - F.me.pos.z);
  const real = p => p.state && num(p.state.x) && num(p.state.z) && Object.hasOwn(CAST, p.profile?.character);
  async function add(p) {
    const one = { id: p.id, f: null, tag: null, v: 0, hop: 0, hops: p.state.h || 0, step: 0, near: gap(p) < APART, parts: '', moving: null }; here.set(p.id, one);
    let g; try { g = await loadCharacter(CAST[p.profile.character]); } catch { here.delete(p.id); return; }
    if (closed || here.get(p.id) !== one) return;                    // they left while the model was loading
    const s = out.get(p.id)?.state || p.state, f = one.f = new Fighter(CAST[p.profile.character], g, 'them');
    f.smooth = true; f.pos.set(s.x, 0, s.z); f.pos.y = explore.ground(s.x, s.z); f.yaw = num(s.yaw) ? s.yaw : 0; f.pitch = f.roll = f.lift = 0; f.play('Idle', { loop: true }); scene.add(f.root);
    one.tag = document.createElement('b'); one.tag.className = 'tag'; one.tag.textContent = clayName(p.profile); signs.append(one.tag);
  }
  function drop(id) { const o = here.get(id); here.delete(id); if (!o) return; if (o.f) { scene.remove(o.f.root); o.f.mats.forEach(({ m }) => m.dispose()); } o.tag?.remove(); }
  function dress(o, p) {                     // put on whatever the giant hands have given them
    const list = (Array.isArray(p.profile.parts) ? p.profile.parts : []).filter(id => parts.list.some(q => q.id === id)).slice(0, 6), key = list.join(); if (key === o.parts) return;
    o.parts = key; parts.clear(o.f.model); for (const id of list) parts.attach(o.f.model, id);
  }
  function choose() {                        // the nearest few; someone already drawn gets a head start, so nobody flickers in and out
    const want = [...out.values()].filter(p => real(p) && gap(p) < NEAR).sort((a, b) => gap(a) - gap(b) - (here.has(a.id) ? 2 : 0) + (here.has(b.id) ? 2 : 0)).slice(0, MOST), ids = new Set(want.map(p => p.id));
    for (const id of [...here.keys()]) if (!ids.has(id)) drop(id);
    for (const p of want) if (!here.has(p.id)) add(p);
  }

  function update(dt) {
    if (closed || !F.me) return; pickAt -= dt; if (pickAt <= 0) { pickAt = .4; choose(); }
    const taken = [];                        // where names already stand on the screen
    for (const [id, o] of [...here].sort((a, b) => (a[1].away ?? 99) - (b[1].away ?? 99))) {
      const p = out.get(id); if (!p || !real(p)) { drop(id); continue; } const f = o.f, s = p.state; if (!f) continue;
      const mode = p.busy ? 'fight' : s.mode || 'walk', flat = mode !== 'walk' && mode !== 'fly', q = 1 - Math.exp(-8 * dt), d = Math.hypot(s.x - f.pos.x, s.z - f.pos.z);
      if (d > 12) f.pos.set(s.x, 0, s.z);    // they flew here: don't slide them across the land
      else { const lead = flat ? 0 : (s.v || 0) * SPEED * .12; f.pos.x += (s.x + Math.sin(f.yaw) * lead - f.pos.x) * q; f.pos.z += (s.z + Math.cos(f.yaw) * lead - f.pos.z) * q; }
      f.pos.y = explore.ground(f.pos.x, f.pos.z); if (num(s.yaw)) f.yaw += wrap(s.yaw - f.yaw) * q;
      o.v = flat ? 0 : Math.max(0, Math.min(1, s.v || 0)); const moving = o.v > .08;
      if (moving !== o.moving) { o.moving = moving; f.play(moving ? 'Travel' : 'Idle', { loop: true }); }
      if (moving && f.action) f.action.timeScale = Math.max(.4, o.v * SPEED / (f.action.getClip().userData.speed || .6)); f.pitch = o.v * .1;
      if ((s.h || 0) > o.hops && !o.hop) { o.hop = .46; f.squash(8); } o.hops = s.h || 0;
      if (o.hop) { o.hop = Math.max(0, o.hop - dt); f.lift = Math.sin((1 - o.hop / .46) * Math.PI) * .55; if (!o.hop) { f.lift = 0; f.squash(-9); } }
      const melt = flat ? 1 : 0; if (f.melt !== melt) { f.melt += Math.sign(melt - f.melt) * Math.min(Math.abs(melt - f.melt), dt * 3); f.model.traverse(n => { if (n.name.startsWith('socket_')) n.visible = f.melt < .3; }); }
      dress(o, p); f.update(dt);
      const away = Math.hypot(f.pos.x - F.me.pos.x, f.pos.z - F.me.pos.z), show = shown && mode !== 'fly'; o.away = away; f.root.visible = show;
      if (o.shade !== away < 4) { o.shade = away < 4; f.model.traverse(n => { if (n.isMesh) n.castShadow = o.shade; }); }   // only close neighbours are drawn twice, for their shadow
      v.copy(f.root.position); v.y += flat ? .75 : 1.35; v.project(camera); const on = show && v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1 && away < 22;
      o.tag.hidden = !on;
      if (on) {                              // nearest first: a name that would cover another moves up, and none leaves the screen
        const k = Math.max(.7, Math.min(1, 7 / (away + 3))), w = (o.wide ||= o.tag.offsetWidth) * k / 2, x = Math.max(w + 8, Math.min(innerWidth - w - 8, (v.x + 1) / 2 * innerWidth)); let y = (1 - v.y) / 2 * innerHeight;
        for (const t of taken) if (Math.abs(t.x - x) < t.w + w + 8 && Math.abs(t.y - y) < 26) y = t.y - 26;
        taken.push({ x, y, w }); o.tag.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%) scale(${k})`;
      }
      if (away > APART) o.near = false;
      else if (away < BUMP && !o.near && shown && !p.busy && (mode === 'walk' || mode === 'pile') && canBump()) { o.near = true; f.squash(-12); onBump(p); }
    }
  }
  const away = () => { for (const o of here.values()) { if (o.f) o.f.root.visible = false; if (o.tag) o.tag.hidden = true; } };
  const set = players => { out.clear(); for (const p of players?.values?.() || []) if (p?.id) out.set(p.id, p); };
  if (world) { set(world.players); world.on('players', set); }
  return {
    set, update, hide() { shown = false; away(); }, show() { shown = true; pickAt = 0; for (const o of here.values()) o.near = true; },   // after a wrestle, step apart before the next bump
    /** The closest player being drawn, for the arrow: { x, z, away } or null. */
    nearest() { let best = null; for (const o of here.values()) if (o.f?.root.visible) { const { x, z } = o.f.pos, a = Math.hypot(x - F.me.pos.x, z - F.me.pos.z); if (!best || a < best.away) best = { x, z, away: a, id: o.id }; } return best; },
    get size() { return here.size; }, close() { closed = true; for (const id of [...here.keys()]) drop(id); signs.remove(); },
  };
}
