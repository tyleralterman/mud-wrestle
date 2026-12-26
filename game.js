import * as THREE from 'three';
import { Clock, Rig, ease, buzz } from './juice.js?v=1798244209';
import { Fighter, loadCharacter } from './fighter.js?v=1798244209';
import { watchGestures } from './gestures.js?v=1798244209';
import { Roam } from './roam.js?v=1798244209';
import { Explore } from './explore.js?v=1798244209';
import { startClay, dress, warm, mudLumps, dripLump, thumb } from './clay.js?v=1798244209';
import { newMatch, resolve, seeded, draw3, BEATS, TO_WIN } from './rules.js?v=1798244209';

const $ = id => document.getElementById(id), rnd = a => a[Math.floor(Math.random() * a.length)];
const pause = ms => new Promise(r => setTimeout(r, ms));

/* ---------- the cast ---------- */
const CAST = {
  clive: {
    id: 'clive', name: 'Clive', files: ['characters/clive-game.glb'],
    intro: ["What's over THAT hill?", 'Quick match, then we explore!', 'I bet there are caves back there!'],
    wait: ["Come on, the horizon's getting away!", 'Have you SEEN how much mud is out there?', 'Pick, pick, pick! Then: adventure!'],
    clash: ['We both explored the same idea!', 'Ooh, uncharted bonk!'], match_point: ['One more and I get to lead the way!'],
    win: ['Onward! To the far swamp!', 'I claim this puddle!'], lose: ['I found the bottom of the puddle!', 'Worth it. Great view of the sky.'],
  },
  thinker: {
    id: 'thinker', name: 'Thinker', files: ['characters/chocolate-thinker-game.glb'],
    intro: ['I think, therefore I splat.', 'The unexamined mud is not worth wrestling in.', 'Mud is only earth, dreaming of water.'],
    wait: ['Is not choosing also a choice?', 'Take your time. Time is also mud.', 'What is a shove, really?'],
    clash: ['Two minds. One thought. Ow.', 'We have met the enemy, and it is symmetrical.'], match_point: ['All mud flows toward an ending.'],
    win: ['You cannot step in the same mud twice. But I can step on you.', 'Victory is fleeting. Mud is forever.'], lose: ['I have been humbled. And moistened.', 'To fall is to know the floor.'],
  },
};
const LABEL = { shove: 'Shove', grab: 'Grab', dodge: 'Dodge' };
const BOOM = { shove: ['SPLORCH!', 'KA-SPLAT!', 'THWOMP!'], grab: ['SLAMMO!', 'GLOMP!', 'KER-SQUISH!'], dodge: ['WHOOPS!', 'FACEPLANT!', 'TOO SLOW!'] };

/* ---------- scene ---------- */
const canvas = $('stage');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(46, 1, .05, 60);
const clock = new Clock(), rig = new Rig(camera), sfx = window.createMudAudio({ baseUrl: 'audio' });
let world, dpr = Math.min(devicePixelRatio || 1, 2);
function size() { renderer.setPixelRatio(dpr); renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); const c = $('lens'); c.width = innerWidth; c.height = innerHeight; }
addEventListener('resize', size); size();

/* ---------- state ---------- */
const F = {};                             // F.me, F.them
let net = null, score = newMatch(), picked = false, theyPicked = false, phase = 'home', queue = [], running = false, mode = 'bot', myCast = 'clive', gen = 0;
let makeover = null, onMakeover = null, onOffer = null, offered = null, beat = null, nudge = 0, roam = null, lastMove = null, explore = null;

/* ---------- camera angles: upright phones need a deeper three-quarter view ---------- */
const VIEW = {
  lose: f => [[f.pos.x * .7 - .9, 1.7, f.pos.z + 3], [f.pos.x * .9, .25, f.pos.z], 46, 2.5],
  hero: f => [[f.homeX + (f.side === 'me' ? -.7 : .7), .75, 3.2], [f.homeX, .42, 0], 44, 3],
  hands: f => [[f.homeX * 1.3, 1.45, 4.1], [f.homeX, 1.05, 0], 46, 3],
};
const tall = () => innerHeight > innerWidth;
let tight = null;                          // set while the camera is keeping both fighters in frame
const view = (n, f) => { tight = n === 'ready' ? 1 : n === 'tense' ? .93 : null; if (tight === null) rig.to(...VIEW[n](f)); };
const AIM = new THREE.Vector3(), SIDE = new THREE.Vector3();
function frameBoth() {
  const p = F.me.pos, q = F.them.pos, t = tall(), az = t ? -.84 : -.38;
  AIM.set((p.x + q.x) / 2, 0, (p.z + q.z) / 2); SIDE.set(Math.cos(az), 0, -Math.sin(az));
  const half = Math.abs(SIDE.dot(p) - SIDE.dot(q)) / 2 + .66, high = Math.max(F.me.lift, F.them.lift);
  const fov = 44, tan = Math.tan(fov * Math.PI / 360), dist = Math.max(half / (tan * camera.aspect), t ? 3.9 : 3.1) * tight + high * .5;
  rig.to([AIM.x + Math.sin(az) * dist, .75 + dist * .19, AIM.z + Math.cos(az) * dist], [AIM.x, (t ? .3 : .4) + high * .3, AIM.z], fov, phase === 'fight' ? 7 : 3.5);
}

/* ---------- little UI helpers ---------- */
function pips() {
  for (const who of ['me', 'them']) [...$(who + 'Pips').children].forEach((p, i) => p.classList.toggle('on', i < score[who]));
  $('stake').hidden = score.stake < 2; $('stake').textContent = score.stake >= 3 ? 'Next hit ×3' : 'Next hit ×2';
}
function boom(text, small = '') {
  const b = $('boom'); b.replaceChildren(); const s = document.createElement('b'); s.textContent = text; b.append(s);
  if (small) { const p = document.createElement('span'); p.textContent = small; b.append(p); }
  b.classList.remove('go'); void b.offsetWidth; b.classList.add('go'); clearTimeout(b.t); b.t = setTimeout(() => b.classList.remove('go'), 1350);
}
function flash(a = .8) { const f = $('flash'); f.style.transition = 'none'; f.style.opacity = a; void f.offsetWidth; f.style.transition = 'opacity .22s'; f.style.opacity = 0; }
const head = new THREE.Vector3();
let talk = null;
function say(f, moment) {
  const spoken = sfx.say(f.cast.id, moment, { pan: f === F.me ? -.3 : .3 });
  const line = (spoken && spoken.text?.replace(/\s*[([][^)\]]*[)\]]\s*/g, ' ').trim()) || rnd(f.cast[moment] || f.cast.intro);
  const el = $('bubble'); el.textContent = line; el.classList.add('on'); clearTimeout(talk?.t);
  talk = { f, t: setTimeout(() => { el.classList.remove('on'); talk = null; }, 1600 + line.length * 45) };
}
function status(t) { $('status').textContent = t; $('status').classList.toggle('on', !!t); }
function show(id) { for (const s of document.querySelectorAll('.screen')) s.hidden = s.id !== id; $('hud').hidden = $('moves').hidden = !['', 'result'].includes(id || ''); $('moves').hidden = !!id; fitMoves(); }

/* ---------- pressed-clay texture for menus and lettering: thumbprints lit from the top left ---------- */
{
  const n = 256, c = document.createElement('canvas'), h = new Float32Array(n * n), R = seeded(7); c.width = c.height = n;
  for (let i = 0; i < 26; i++) {                 // everything wraps, so the tile has no seams
    const cx = R() * n, cy = R() * n, r = 18 + R() * 34, d = R() < .45 ? 1 : 0, a = R() * 6.28, k = .5 + R() * .8;
    for (let y = -r | 0; y < r; y++) for (let x = -r | 0; x < r; x++) {
      const q = Math.hypot(x, y * 1.25) / r; if (q > 1) continue;
      const X = x * Math.cos(a) + y * Math.sin(a), Y = y * Math.cos(a) - x * Math.sin(a), f = (1 - q * q) ** 2;
      h[((cy + y + n | 0) % n) * n + (cx + x + n | 0) % n] -= f * k * 2.2 + (d ? f * .55 * Math.sin(Math.hypot(X, Y * 1.5 + 9) * 1.25) : 0);
    }
  }
  const g = c.getContext('2d'), im = g.createImageData(n, n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x, l = (h[i] - h[y * n + (x + 1) % n]) + (h[i] - h[((y + 1) % n) * n + x]) + (R() - .5) * .16, v = 128 + l * 105, o = i * 4;
    im.data[o] = v > 128 ? 255 : 60; im.data[o + 1] = v > 128 ? 246 : 22; im.data[o + 2] = v > 128 ? 222 : 8; im.data[o + 3] = Math.min(150, Math.abs(v - 128) * 1.5);
  }
  g.putImageData(im, 0, 0); document.documentElement.style.setProperty('--clay', `url(${c.toDataURL()})`);
}

/* Move names fill their button, and "beats X" is set to exactly the same width underneath. */
function fitMoves() {
  if ($('moves').hidden) return;
  for (const b of document.querySelectorAll('.move')) {
    const cs = getComputedStyle(b), w = Math.min(150, b.clientWidth - parseFloat(cs.paddingLeft) * 2), nm = b.querySelector('b'), bt = b.querySelector('small');
    const size = (el, want, max) => { el.style.fontSize = '20px'; const k = want / el.offsetWidth; el.style.fontSize = Math.min(max, 20 * k) + 'px'; return el.offsetWidth; };
    size(bt, size(nm, w, 34), 40); dress(b);
  }
}
addEventListener('resize', fitMoves); document.fonts?.ready.then(fitMoves);

/* ---------- mud on the lens ---------- */
const lensCtx = $('lens').getContext('2d'); let drips = [], drop = null;
addEventListener('lens-mud', e => {
  const k = e.detail, n = Math.round(3 + 7 * k), W = innerWidth, H = innerHeight;
  for (let i = 0; i < n; i++) {
    const edge = Math.random() < .75, a = Math.random() * 6.28;       // mostly at the edges, so the fight stays visible
    const x = edge ? W * (.5 + .52 * Math.cos(a)) : Math.random() * W, y = edge ? H * (.42 + .42 * Math.sin(a)) : H * (.1 + .4 * Math.random()), r = (10 + 40 * Math.random() ** 2 * (.5 + k)) * (edge ? 1 : .5);
    drips.push({ x, y, r, v: 4 + Math.random() * 26, life: 1.4 + Math.random() * 1.4, t: 0, y0: y, kind: Math.floor(Math.random() * 5), a: Math.random() * 6.28 });
  }
});
function drawLens(dt) {
  if (!drips.length) return;
  lensCtx.clearRect(0, 0, innerWidth, innerHeight);
  drips = drips.filter(d => (d.t += dt) < d.life);
  for (const d of drips) {
    const pop = Math.min(1, d.t * 14), fade = Math.min(1, (d.life - d.t) * 1.6); d.y += d.v * dt;
    lensCtx.globalAlpha = fade * .94;
    const r = d.r * pop, run = d.y - d.y0 + r * .6;           // the lump, with a run of mud sliding down from it
    drop ||= dripLump(); if (run > r * .8) lensCtx.drawImage(drop, d.x - r * .4, d.y0, r * .8, run * 1.15);
    lensCtx.save(); lensCtx.translate(d.x, d.y0 + (d.y - d.y0) * .35); lensCtx.rotate(Math.round(d.a)); lensCtx.scale(r / 74, r / 74); lensCtx.drawImage(mudLumps()[d.kind], -110, -110); lensCtx.restore();
  }
  lensCtx.globalAlpha = 1; if (!drips.length) lensCtx.clearRect(0, 0, innerWidth, innerHeight);
}

/* ---------- hits ---------- */
const at = (f, y = .5) => new THREE.Vector3(f.pos.x, f.pos.y + f.lift + y, f.pos.z);
const vec = (x, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const flair = f => Math.min(.35, (f.parts?.length || 0) * .09);        // remolded fighters LOOK stronger; the rules never change
function impact(k, pos, dir, { sound = 'hit_heavy', stop = .1 + .14 * k, lens = k > .6 } = {}) {
  clock.freeze(stop); sfx.duck(stop * 1000 + 120);
  sfx.play(sound, { power: k, pan: pos.x * .5 });
  rig.shake(.35 + .6 * k); rig.punch(1.2 + 2.6 * k); rig.shove(dir.x * .22 * k, .05, 0);
  world.splat.hit(pos, dir, k); if (lens) world.splat.lens(k);
  flash(.25 + .5 * k); buzz(k > .8 ? [60, 30, 90] : [35, 20, 30]);
}
const step = (f, k = .3) => { world.splat.stomp(at(f, 0), k); };
const steer = (f, to, dur, e = ease.io, extra) => { const a = f.pos.clone(); return clock.tween(dur, (k, r) => { f.pos.lerpVectors(a, to, k); extra?.(k, r); }, e); };
const turn = (f, o, dur, e = ease.out) => { const a = { yaw: f.yaw, pitch: f.pitch, roll: f.roll, lift: f.lift }; return clock.tween(dur, k => { for (const n in o) f[n] = a[n] + (o[n] - a[n]) * k; }, e); };
const facing = f => f.side === 'me' ? Math.PI / 2 : -Math.PI / 2;

async function windup(f, move) {           // big readable tell: lean away, squash down
  f.fps = 24; f.sqGoal = move === 'dodge' ? -.24 : -.16; f.squash(-2.5);
  const back = f.side === 'me' ? -1 : 1;
  turn(f, { pitch: move === 'dodge' ? .06 : -.3, yaw: facing(f) }, .3);
  await steer(f, vec(f.homeX + back * (move === 'dodge' ? .02 : .2)), .34, ease.out);
}
async function flop(f, dir, power) {        // land flat in the mud
  const own = f.has('Flop'), onFace = dir === 'face';
  if (own && !onFace) f.play('Flop', { speed: 1.7 });
  else turn(f, { pitch: onFace ? 1.45 : -1.45 }, .22, ease.in);
  await clock.wait(own && !onFace ? .4 : .2);
  world.splat.crown(at(f, 0)); f.squash(-9); f.setMud(Math.min(1, f.mud + .34));
  impact(power, at(f, .1), vec(0, 1), { sound: 'slam', stop: .1 + .08 * power, lens: true });
}
async function getUp(f) {
  sfx.play('slurp_up', { power: .7 }); f.fps = 24; f.sqGoal = .2;
  await clock.wait(.12); f.play('Ready', { loop: true });
  await turn(f, { pitch: 0, roll: 0, lift: 0, yaw: f.homeYaw }, .3, ease.back);
  f.squash(5); f.sqGoal = 0; world.splat.stomp(at(f, 0), .5);
  await steer(f, vec(f.homeX), .28); f.fps = 12;
}
async function reset(f) { f.sqGoal = 0; f.play('Ready', { loop: true }); turn(f, { pitch: 0, roll: 0, lift: 0, yaw: f.homeYaw }, .3); await steer(f, vec(f.homeX), .35); f.fps = 12; }

/* ---------- the five ways a round can go ---------- */
async function shoveBeatsGrab(A, B, k) {
  const d = A.side === 'me' ? 1 : -1;
  B.play('Grab', { speed: .8 }); steer(B, vec(d * .5), .2, ease.in);
  await clock.wait(.05); sfx.play('whoosh', { power: 1 });
  A.sqGoal = .28; A.play('Shove', { speed: A.hitTime('Shove') / .16 }); turn(A, { pitch: .34 }, .14, ease.in);
  await steer(A, vec(-d * .26), .16, ease.in);
  A.sqGoal = 0; A.squash(-5); B.squash(-11); sfx.play('shove', { power: 1 });
  impact(.6 + .2 * k + flair(A), at(B, .6).add(vec(-d * .22, 0, .15)), vec(d, .55)); boom(rnd(BOOM.shove), 'Shove beats grab');
  B.play('Hit'); B.squash(7);
  turn(B, { roll: d * .25 }, .4); clock.tween(.42, (_, r) => { B.lift = Math.sin(r * Math.PI) * .75; }, ease.line);
  await steer(B, vec(d * 1.35, 0, -.1), .42, ease.line, (_, r) => { B.yaw += .0; if (r > .1) B.squash(.12); });
  B.lift = 0; await flop(B, 'back', .85);
}
async function grabBeatsDodge(A, B, k) {
  const d = A.side === 'me' ? 1 : -1;
  B.play('Dodge'); sfx.play('dodge', { power: .6 }); B.sqGoal = .3; steer(B, vec(B.homeX, 0, .35), .24, ease.out); clock.tween(.3, (_, r) => { B.lift = Math.sin(r * Math.PI * .6) * .3; }, ease.line);
  await clock.wait(.08); sfx.play('whoosh', { power: .8 });
  A.sqGoal = .3; A.play('Grab', { speed: A.hitTime('Grab') / .16 }); turn(A, { pitch: .3 }, .14, ease.in);
  await steer(A, vec(B.homeX - d * .62, 0, .3), .18, ease.in);
  sfx.play('grab', { power: 1 }); impact(.35, at(B, .4), vec(0, .5), { sound: 'hit_light', stop: .1, lens: false }); A.squash(-6); B.squash(-8); B.sqGoal = -.18; A.sqGoal = -.1;
  await clock.wait(.12);
  // up, over, and down
  A.sqGoal = .25; turn(A, { pitch: -.45 }, .26, ease.out); B.play('Hit', { speed: .6 });
  const from = B.pos.clone(), l0 = B.lift, over = vec(A.pos.x - d * .1, 0, .3); rig.punch(-1);
  turn(B, { roll: d * 1.4 }, .28);
  await clock.tween(.3, k => { B.pos.lerpVectors(from, over, k); B.lift = l0 + (1.02 - l0) * k; }, ease.out);
  await clock.wait(.1); sfx.play('whoosh', { power: 1 });
  A.sqGoal = -.2; turn(A, { pitch: .5 }, .15, ease.in); const end = vec(A.pos.x + d * .75, 0, .25);
  turn(B, { roll: 0, pitch: B.has('Flop') ? 0 : -1.45 }, .16, ease.in); B.play('Flop', { speed: 5 });
  await clock.tween(.16, k => { B.pos.lerpVectors(over, end, k); B.lift = 1.02 * (1 - k); }, ease.in);
  B.lift = 0; B.sqGoal = 0; B.squash(-14); A.squash(-7); world.splat.crown(at(B, 0)); B.setMud(Math.min(1, B.mud + .34));
  impact(.7 + .2 * k + flair(A), at(B, .1), vec(d * .3, 1), { sound: 'slam', lens: true }); boom(rnd(BOOM.grab), 'Grab beats dodge');
  A.sqGoal = 0; await clock.wait(.15);
}
async function dodgeBeatsShove(A, B, k) {
  const d = A.side === 'me' ? 1 : -1;      // B charges at A, A slips aside
  sfx.play('whoosh', { power: 1 }); B.play('Shove', { speed: .9 }); B.sqGoal = .3; turn(B, { pitch: .45 }, .16, ease.in);
  const run = steer(B, vec(A.homeX + d * .3, 0, 0), .2, ease.in);
  await clock.wait(.07); A.play('Dodge', { speed: 1.4 }); A.squash(7); sfx.play('dodge', { power: 1 }); buzz(15);
  clock.tween(.34, (_, r) => { A.lift = Math.sin(r * Math.PI) * .42; }, ease.line);
  steer(A, vec(A.homeX + d * .15, 0, -.62), .3, ease.out); turn(A, { yaw: A.yaw + d * Math.PI * 2 }, .42);
  await run; clock.slow = .3; rig.punch(1); await clock.wait(.07); clock.slow = 1;       // the near miss, stretched out
  await steer(B, vec(A.homeX - d * .12, 0, .1), .1, ease.line);
  turn(B, { pitch: 1.45 }, .17, ease.in); B.play('Startled'); B.sqGoal = 0;
  await steer(B, vec(A.homeX - d * .3, 0, .15), .17, ease.line);
  B.squash(-10); world.splat.crown(at(B, 0)); B.setMud(Math.min(1, B.mud + .34));
  impact(.6 + .2 * k + flair(A), vec(B.pos.x - d * .3, .1, .15), vec(-d, .6), { sound: 'slam', lens: true }); boom(rnd(BOOM.dodge), 'Dodge beats shove');
  A.yaw = A.homeYaw; let n = 0;
  await steer(B, vec(A.homeX - d * .62, 0, .22), .4, ease.out, (_, r) => { if (r * 8 > n) { n++; world.splat.slide(at(B, 0), vec(-d)); } });
}
async function clash(move) {
  const both = [F.me, F.them], stake = score.stake;
  if (move === 'dodge') {
    both.forEach(f => { const d = f.side === 'me' ? -1 : 1; f.play('Dodge'); f.squash(7); steer(f, vec(f.homeX + d * .22, 0, -d * .4), .3, ease.out); clock.tween(.34, (_, r) => { f.lift = Math.sin(r * Math.PI) * .4; }, ease.line); });
    sfx.play('dodge', { power: .9 }); await clock.wait(.34); both.forEach(f => { f.squash(-7); step(f, .7); });
    sfx.play('splat', { power: .6 }); rig.shake(.3); sfx.play('clash_double', { power: .6 }); boom('Eh?', stake >= 3 ? 'Next hit ×3' : 'Next hit ×2');
  } else {
    sfx.play('whoosh', { power: 1 });
    both.forEach(f => { f.sqGoal = .3; f.play(move === 'shove' ? 'Shove' : 'Grab', { speed: 1.5 }); turn(f, { pitch: .4 }, .14, ease.in); });
    await Promise.all(both.map(f => steer(f, vec(f.side === 'me' ? -.37 : .37), .17, ease.in)));
    both.forEach(f => { f.sqGoal = 0; f.squash(-13); });
    impact(.75, vec(0, .55, .1), vec(0, 1), { sound: 'clash_double', stop: .24 }); boom(move === 'shove' ? 'BONK!' : 'TANGLED!', stake >= 3 ? 'Next hit ×3' : 'Next hit ×2');
    if (move === 'grab') {               // locked together, spinning
      let n = 0; await clock.tween(.7, (k, r) => { const a = k * Math.PI * 2; both.forEach(f => { const s = f.side === 'me' ? Math.PI : 0; f.pos.set(Math.cos(a + s) * .36, 0, Math.sin(a + s) * .36); f.yaw = facing(f) - a; f.roll = Math.sin(r * 30) * .1; }); if (r * 7 > n) { n++; step(both[n % 2], .4); sfx.play('splat', { power: .4 }); } }, ease.io);
      both.forEach(f => { f.yaw = facing(f); f.roll = 0; }); impact(.5, vec(0, .5), vec(0, 1), { sound: 'hit_heavy', stop: .1, lens: false });
    }
    both.forEach(f => { f.play('Hit'); turn(f, { pitch: -.45 }, .2); clock.tween(.36, (_, r) => { f.lift = Math.sin(r * Math.PI) * .35; }, ease.line); });
    await Promise.all(both.map(f => steer(f, vec(f.homeX * 1.35), .36, ease.out)));
    both.forEach(f => { step(f, .8); f.squash(-6); });
  }
  await clock.wait(.35); await Promise.all(both.map(reset));
}

/* ---------- a round ---------- */
function ready() {
  phase = 'ready'; picked = false; $('moves').classList.remove('locked'); document.querySelectorAll('.move').forEach(b => b.classList.remove('on'));
  view('ready'); show(''); pips();
  const point = Math.max(score.me, score.them) + score.stake >= TO_WIN;
  if (point && !beat) beat = sfx.play('heartbeat'); if (!point) { beat?.stop?.(); beat = null; }
  $('hud').classList.toggle('danger', point);
  status(theyPicked ? "They're ready!" : 'Your move');
  nudge = clock.t + 9;
}
function choose(move, x, y) {
  if (phase !== 'ready' || picked || !net) return;
  picked = true; net.pick(move);
  sfx.play('lock_in', { power: .8 }); buzz(18, true); rig.punch(.5); print(x, y, true);
  F.me.squash(-7); step(F.me, .35); view('tense');
  $('moves').classList.add('locked'); $('move-' + move).classList.add('on');
  status(theyPicked ? '' : 'Waiting…');
}
function print(x, y, big) {                 // a clay thumbprint under the finger
  if (x === undefined) return; const p = document.createElement('i'); p.className = 'print' + (big ? ' big' : ''); p.style.left = x + 'px'; p.style.top = y + 'px'; $('prints').append(p); setTimeout(() => p.remove(), 700);
}
async function playRound({ me, them }, my) {
  phase = 'fight'; theyPicked = false; status(''); $('bubble').classList.remove('on'); $('moves').classList.add('locked');
  view('tense'); sfx.play('round_start', { power: .4 });
  const r = resolve(score, me, them);
  reveal(me, them); await Promise.all([windup(F.me, me), windup(F.them, them)]);
  if (r.ko) { clock.slow = .55; }
  score = r.score;
  if (!r.winner) { await clash(me); }
  else {
    const [A, B, move] = r.winner === 'me' ? [F.me, F.them, me] : [F.them, F.me, them];
    await ({ shove: shoveBeatsGrab, grab: grabBeatsDodge, dodge: dodgeBeatsShove })[move](A, B, r.points / 3);
    if (my !== gen) return;
    pips(); if (r.points > 1) boom(r.points > 2 ? 'TRIPLE!' : 'DOUBLE!', `+${r.points}`);
    if (r.ko) return knockout(A, B, my);
    await clock.wait(.25); A.squash(5); step(A, .4);
    await Promise.all([clock.wait(.45).then(() => getUp(B)), reset(A)]);
  }
  if (my !== gen) return;
  const lead = Math.max(score.me, score.them);
  if (Math.random() < .5) say(!r.winner ? rnd([F.me, F.them]) : r.winner === 'me' ? F.me : F.them, !r.winner ? 'clash' : lead + score.stake >= TO_WIN ? 'match_point' : 'taunt');
  ready();
}
function reveal(me, them) {
  for (const [f, m] of [['me', me], ['them', them]]) { const e = $(f + 'Tell'); e.replaceChildren($('icon-' + m).content.cloneNode(true)); e.className = 'tell ' + m; void e.offsetWidth; e.classList.add('go'); }
}
async function knockout(A, B, my) {
  phase = 'ko'; beat?.stop?.(); beat = null; $('hud').classList.remove('danger');
  clock.slow = .22; sfx.play('ko', { power: 1 }); rig.shake(1); rig.punch(4); flash(1); world.splat.lens(1); world.splat.crown(at(B, 0)); buzz([120, 40, 160]);
  B.setMud(1); view('lose', B); rig.goal.speed = 6; boom(A === F.me ? 'YOU WIN!' : 'SQUASHED!');
  await clock.wait(.28); clock.slow = 1;
  sfx.play('mudpile', { power: .9 }); hideParts(B, true); clock.tween(.9, k => { B.melt = k; }, ease.io);
  await clock.wait(1); if (my !== gen) return;
  clock.slow = 1; A.sqGoal = 0; A.play('Cheer', { loop: true }); A.fps = 12; turn(A, { yaw: A.side === 'me' ? .35 : -.35, pitch: 0, roll: 0 }, .35); steer(A, vec(A.homeX), .3); view('hero', A);
  sfx.play(A === F.me ? 'win' : 'lose', { power: .9 }); say(A, 'win'); 
  await clock.wait(1.9); if (my !== gen) return;
  await remold(A, B, my);
}
const hideParts = (f, h) => f.model.traverse(o => { if (o.name.startsWith('socket_')) o.visible = !h; });
async function reform(B) { sfx.play('slurp_up', { power: 1 }); await clock.tween(.7, k => { B.melt = 1 - k; }, ease.io); hideParts(B, false); B.setMud(.25); B.play('Ready', { loop: true }); B.squash(8); await turn(B, { pitch: 0, roll: 0, lift: 0, yaw: B.homeYaw }, .2); await steer(B, vec(B.homeX), .25); }

/* ---------- giant hands ---------- */
const partName = id => world.parts.list.find(p => p.id === id)?.name || 'something new';
async function remold(A, B, my) {
  phase = 'remold'; await reform(B); if (my !== gen) return;
  const mine = A === F.me, rand = seeded((net.seed || 1) + (net.round || 0) * 7919);
  const menu = { self: draw3(fresh(A, 'mighty'), rand), other: draw3(fresh(B, 'silly'), rand) };
  view('hero', A);
  if (mine) {
    show('who'); $('whoThem').textContent = `Prank ${B.cast.name}`;
    const who = await new Promise(r => { $('whoMe').onclick = () => r('self'); $('whoThem').onclick = () => r('other'); });
    if (my !== gen) return; sfx.play('ui_tap', { power: .7 }); show('none');
    const f = who === 'self' ? A : B, ids = menu[who]; net.send('offer', { who, ids });
    await present(f, ids); status('Pick one'); $('labels').hidden = false;
    const i = await pickPart(ids); if (my !== gen) return;
    status(''); $('labels').hidden = true; net.pickMakeover({ self: who === 'self' ? ids[i] : null, other: who === 'other' ? ids[i] : null });
    await makeoverArrives(); if (my !== gen) return;
    await mold(f, i, ids[i]);
  } else {
    show('none'); status('They\'re choosing…'); B.play('Startled'); 
    if (net.local) { const who = Math.random() < .5 ? 'self' : 'other'; offered = { who, ids: menu[who] }; }
    const o = offered || await new Promise(r => { onOffer = r; }); offered = null; onOffer = null; if (my !== gen) return; if (!o) return afterRemold(A, mine);
    const f = o.who === 'self' ? A : B; status(f === F.me ? 'Uh oh…' : 'They\'re upgrading…');
    await present(f, o.ids);
    if (net.local) { await clock.wait(1.2); net.botMakeover(o.ids.map(id => ({ self: o.who === 'self' ? id : null, other: o.who === 'other' ? id : null }))); }
    const m = await makeoverArrives(); if (my !== gen) return;
    if (!m) { world.hands.dismiss(); return afterRemold(A, mine); }
    const id = m.self || m.other; status(''); await mold(f, Math.max(0, o.ids.indexOf(id)), id);
  }
  if (my === gen) await afterRemold(A, mine);
}
async function afterRemold(A, mine) {
  status(''); await clock.wait(1.1); if (net.stranger) return void backAlone(net.stranger.zone);
  $('resultTitle').textContent = mine ? 'You won!' : `${A.cast.name} won!`;
  if (!mine) say(F.me, 'lose'); view('ready'); F.me.play('Ready', { loop: true }); F.them.play('Ready', { loop: true });
  for (const f of [F.me, F.them]) turn(f, { yaw: f.homeYaw, pitch: 0, roll: 0 }, .3);
  show('result'); phase = 'result'; const pick = mine || net.local;
  $('nextButtons').hidden = !pick; $('nextWait').hidden = pick;
  if (nextGo) { const to = nextGo; nextGo = null; go(to); }
}
const fresh = (f, kind) => { const all = world.parts.list.filter(p => p.kind === kind).map(p => p.id), left = all.filter(id => !f.parts.includes(id)); return left.length >= 3 ? left : all; };
async function present(f, ids) { $('bubble').classList.remove('on'); talk = null; view('hands', f); sfx.play('hands_arrive', { power: 1 }); await clock.wait(.35); world.hands.offer(ids, f.model); await clock.wait(1.1); rig.shake(.5); f.squash(-6); f.play('LookAround', { loop: true }); [...$('labels').children].forEach((b, i) => { b.textContent = partName(ids[i]); }); }
function pickPart(ids) {
  return new Promise(done => {
    const end = i => { canvas.removeEventListener('pointerdown', tap); done(i); };
    const tap = e => { const rc = new THREE.Raycaster(); rc.setFromCamera(new THREE.Vector2(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2), camera); const i = world.hands.pick(rc); if (i >= 0 && i < ids.length) end(i); };
    canvas.addEventListener('pointerdown', tap); [...$('labels').children].forEach((b, i) => { b.hidden = i >= ids.length; b.onclick = () => end(i); });
  });
}
const makeoverArrives = () => new Promise(r => { if (makeover) { r(makeover); makeover = null; } else onMakeover = m => { onMakeover = null; r(m); }; });
let molding = null;
async function mold(f, i, id) {
  molding = f; sfx.play('ui_tap', { power: 1 });
  await world.hands.mold(i, f.model); molding = null; f.parts.push(id); if (f === F.me) keepLook(id);
  sfx.play('remold_pop', { power: 1 }); flash(.7); rig.shake(.6); rig.punch(2.5); f.sqGoal = 0; f.squash(10); world.splat.stomp(at(f, 0), 1); buzz([30, 30, 70]);
  boom(partName(id).toUpperCase() + '!'); f.play('Cheer', { loop: true }); world.hands.dismiss(); view('hero', f); turn(f, { yaw: f.side === 'me' ? .35 : -.35 }, .3); say(f, 'remold'); await clock.wait(1.4);
}
CAST.clive.remold = ['Now I can explore EVERYTHING!', 'Ooh! New bits!']; CAST.thinker.remold = ['Am I still me? Yes. But more.', 'I contain multitudes. And this.'];
CAST.clive.taunt = ['I saw a whole swamp on the way down!', 'Follow me! After I squish you!']; CAST.thinker.taunt = ['Gravity is just mud being persuasive.', 'You were mud. You are mud. You will be mud.'];

/* ---------- start, connect, rematch ---------- */
async function pump() {
  if (running) return; running = true;
  while (queue.length && phase === 'ready') await playRound(queue.shift(), gen);
  running = false;
}
/* ---------- add-ons ----------
   A file listed in ADDONS exports  create(game)  and returns any of these. All are optional.
     update(dt, phase)          every frame; dt is already slowed by hit-stop. Phases: home look moving roam bump ready fight ko remold result
     phase(now, before)         when the phase changes
     message(type, data)        what the other phone sent with game.send(type, data). Saved, so keep these rare
     restore(type, data, mine)  the same messages again after a page reload
   and, while walking about:
     roam(dt, { me, them, vMe, vThem, local })   after both characters have moved
     stuck(who)                 'me' or 'them' can't walk, hop or bump
     busy()                     nobody can bump right now
     wire() / read(data)        small state sent with every position update, about 8 a second, never saved
     frame(rig)                 after the walking camera has been aimed
     enter(zone) / leave()      landed in a place { id, name, centre, radius, spawns, kinds, kind }; about to wrestle, choose or fly
     botGoal()                  [x, z] the practice partner should walk to, or null
   An add-on that throws is switched off and the game carries on. */
const ADDONS = ['./monsters/monsters.js'];                         // such as './monsters/monsters.js'
const mods = [], off = (m, e) => { console.error('add-on', m.id, e); mods.splice(mods.indexOf(m), 1); };
const each = (fn, ...a) => { const out = []; for (const m of [...mods]) if (m[fn]) try { out.push([m, m[fn](...a)]); } catch (e) { off(m, e); } return out; };
const hooks = {
  moved: (dt, s) => each('roam', dt, s), stuck: w => each('stuck', w).some(r => r[1]), busy: () => each('busy').some(r => r[1]), frame: rig => each('frame', rig), goal: () => each('botGoal').find(r => r[1])?.[1],
  wire: () => { const o = {}; for (const [m, d] of each('wire')) if (d) o[m.id] = d; return Object.keys(o).length ? o : undefined; },
  read: o => { if (o && typeof o === 'object') for (const m of [...mods]) if (m.read && o[m.id]) try { m.read(o[m.id]); } catch (e) { off(m, e); } },
};
const game = {
  THREE, scene, camera, canvas, clock, rig, sfx, buzz, boom, flash, status, say, wipe: on => wipe(on), hideParts,
  F, get world() { return world; }, get net() { return net; }, get phase() { return phase; }, get host() { return !net || net.local || net.side === 'host'; }, get solo() { return !!net?.local; },
  send: (type, data) => net?.send('x-' + type, data), get explore() { return explore; }, roam: () => toRoam({ fly: false }), match: () => toMatch(),
  tall, get alone() { return !!net?.alone; },
  /** Fly both players somewhere, such as home after both are splatted. Call it on the host only. */
  travel: (zone = 'pit') => { if (phase === 'roam') { const p = { to: 'roam', zone, kind: null, home: true }; net.send('next', p); go(p); } },
};
async function loadAddons() {
  for (const path of ADDONS) try { const m = await (await import(path + (BUILD === 'dev' ? '' : '?v=' + BUILD))).create(game); if (m) { m.id = path.split('/').pop().slice(0, -3); mods.push(m); } } catch (e) { console.error('add-on', path, e); }
}
let shownPhase = 'home';

let nextGo = null;                         // the winner chose before this phone finished its animation
const plan = d => d?.to === 'again' ? { to: 'again' } : d?.to === 'look' ? { to: 'look' } : { to: 'roam', zone: explore.zones[d?.zone] ? d.zone : 'pit', kind: explore.zones[d?.zone]?.kinds.includes(d.kind) ? d.kind : null };
function go(p) { if (p.to === 'again') toMatch(); else if (p.to === 'look') toLook(false); else toRoam(p); }
const tell = p => { net.send('next', p); go(p); };
/* The winner looks over the land and picks where both go next. The other phone sees the same view. */
async function toLook(mine) {
  if (phase === 'look') return; const my = gen; phase = 'look'; $('alone').hidden = true; $('finder').hidden = true; tight = null; each('leave'); $('bubble').classList.remove('on'); talk = null; show('none'); status('');
  sfx.play('mudpile', { power: .8 }); await wipe(true); if (my !== gen || phase !== 'look') return; roam?.end(); roam = null;
  explore.look(mine, zone => { sfx.play('lock_in', { power: 1 }); buzz(18, true); rig.punch(1); const p = { to: 'roam', zone, kind: explore.kindFor(zone, (net.seed || 0) + (net.round || 0)) }; net.send('next', p); clock.wait(.6).then(() => { if (my === gen && phase === 'look') go(p); }); });
  rig.cut(); rig.pos.y += 9; await wipe(false); if (my !== gen || phase !== 'look') return;
  status(mine ? 'Where next?' : `${F.them.cast.name} is choosing…`);
}
function mudWall() {                      // lumps of mud that slap over the whole screen
  const big = Math.max(innerWidth, innerHeight), d = big * .125, W = Math.ceil(innerWidth / d) + 1, H = Math.ceil(innerHeight / d) + 1, box = $('wipe'); if (box.dataset.n === W + 'x' + H) return;
  box.dataset.n = W + 'x' + H; box.replaceChildren(...Array.from({ length: W * H }, (_, i) => { const e = document.createElement('i'), x = i % W, y = i / W | 0, k = (i * 7919) % 97 / 97; e.style.cssText = `left:${(x - .5 + (y % 2) * .5 + k * .2) * d}px;top:${(y - .3 + k * .2) * d}px;width:${d * 2.5}px;height:${d * 2.5}px;--a:${k * 360 | 0}deg;transition-delay:${(k * .16).toFixed(3)}s;background-image:var(--m${i % 5})`; return e; }));
}
mudLumps().forEach((c, i) => document.documentElement.style.setProperty('--m' + i, `url(${c.toDataURL()})`)); document.documentElement.style.setProperty('--thumb', `url(${thumb().toDataURL()})`);
mudWall(); addEventListener('resize', mudWall);
const wipe = async on => { $('wipe').classList.toggle('on', on); await clock.wait(on ? .42 : .1); };
async function toRoam({ zone = 'pit', kind = null, fly = true } = {}) {
  const alone = !!net.alone; if (alone && zone === explore.zone.id) fly = false;
  const my = gen; phase = 'moving'; tight = null; status(''); lastMove = null;
  if ($('signs').hidden === false && explore.chosen !== zone) { explore.choose(zone); sfx.play('lock_in', { power: .8 }); await clock.wait(.7); if (my !== gen) return; }
  sfx.play('mudpile', { power: .8 }); await wipe(true); if (my !== gen) return;
  explore.close(); each('leave'); roam?.end(); beat?.stop?.(); beat = null; $('hud').classList.remove('danger');
  for (const f of [F.me, F.them]) { f.home(); f.setMud(0); f.smooth = true; f.fps = 12; hideParts(f, false); }
  F.them.root.visible = !alone;
  $('bubble').classList.remove('on'); show('none'); $('finder').hidden = alone;
  if (fly) {
    $('finder').hidden = true; const trip = explore.travel(zone, net.side === 'host', () => my === gen); await wipe(false); await trip; if (my !== gen) return;
  } else explore.set(zone);
  $('finder').hidden = alone; const place = explore.zone; each('enter', { ...place, kind: place.kinds.includes(kind) ? kind : place.kinds[0] || null });
  roam = new Roam({ hooks, el: canvas, F, world: explore.place, rig, sfx, net, host: net.side === 'host', buzz, zone, scatter: alone && !fly, closest: () => crowd?.nearest?.(), onBump: () => { net.send('bump'); bumped(); } }); if (lastMove) roam.remote(lastMove);
  phase = 'roam'; await wipe(false); boom(fly || alone && place.id !== 'pit' ? place.name.toUpperCase() : 'EXPLORE!'); $('alone').hidden = !alone;
  if (nextGo) { const p = nextGo; nextGo = null; return go(p); }          // they bumped or moved on while this phone was still flying
  if (fly) return; status('Drag to walk');
  await clock.wait(4); if (phase === 'roam' && my === gen) status(alone ? '' : `Find ${F.them.cast.name}`);
  await clock.wait(4); if (phase === 'roam' && my === gen) { status(''); say(F.me, 'intro'); }
}
async function bumped() {
  if (phase !== 'roam') { if (phase === 'result' || phase === 'remold' || phase === 'look') { onOffer?.(null); onMakeover?.(null); toMatch(); } else if (phase === 'moving') nextGo = { to: 'again' }; return; }
  const my = gen; phase = 'bump'; status(''); roam.over = true; each('leave');
  for (const f of [F.me, F.them]) { f.play('Hit'); f.squash(-12); f.lift = 0; }
  const mid = at(F.me, .5).lerp(at(F.them, .5), .5); clock.freeze(.16); rig.shake(.8); rig.punch(3); flash(.7); world.splat.hit(mid, vec(0, 1), .9); world.splat.lens(.8); sfx.play('clash', { power: 1 }); buzz([40, 20, 60]); boom('BUMP!');
  await clock.wait(.65); if (my === gen) toMatch();
}
async function toMatch() {
  F.them.root.visible = true; $('alone').hidden = true;
  const my = gen; phase = 'moving'; nextGo = null; status(''); await wipe(true); if (my !== gen) return;
  explore.close(); each('leave'); roam?.end(); roam = null; world.setMode?.('fight'); explore.shut(); score = newMatch(); makeover = offered = null; theyPicked = false; pips();
  for (const f of [F.me, F.them]) { f.smooth = false; f.home(); f.setMud(0); f.sqGoal = 0; f.play('Ready', { loop: true }); f.lift = 3.2; f.force = true; }
  show('none'); $('hud').hidden = false; view('ready'); frameBoth(); rig.cut(); await wipe(false);
  for (const f of [F.them, F.me]) {        // drop into the pit
    f.sqGoal = .3; sfx.play('whoosh', { power: .6 }); await clock.tween(.3, k => { f.lift = 3.2 * (1 - k); }, ease.in); if (my !== gen) return;
    f.sqGoal = 0; f.squash(-13); world.splat.crown(at(f, 0)); impact(.6, at(f, .1), vec(0, 1), { sound: 'slam', lens: false }); await clock.wait(.35);
  }
  boom('WRESTLE!'); sfx.play('round_start', { power: 1 }); say(rnd([F.me, F.them]), 'taunt'); await clock.wait(.5); if (my !== gen) return;
  ready(); pump();
}
function wire(n) {
  n.on('opponent', o => { if (Number(o.build) > Number(window.BUILD) && goToBuild(String(o.build))) return; if (!n.stranger && (o.isNew || !F.them)) begin(CAST[o.character] ? o.character : other(), n); });
  n.on('theyPicked', () => { theyPicked = true; if (phase === 'ready') { F.them?.squash(6); step(F.them, .3); sfx.play('lock_in', { power: .4, pan: .5 }); if (!picked) status("They're ready!"); } });
  n.on('reveal', r => { queue.push({ ...r, me: LABEL[r.me] ? r.me : 'dodge', them: LABEL[r.them] ? r.them : 'dodge' }); pump(); });
  n.on('opponentMove', m => { lastMove = m; roam?.remote(m); });
  n.on('makeover', m => { if (onMakeover) onMakeover(m); else makeover = m; });
  n.on('message', ({ type, data }) => { if (String(type).startsWith('x-')) return void each('message', type.slice(2), data); if (type === 'bump') return void bumped(); if (type === 'next' && data) { const p = plan(data); if (phase === 'result' || phase === 'look' || (phase === 'roam' && (p.to === 'again' || data.home))) return void go(p); if (phase === 'roam') return; nextGo = p; onOffer?.(null); onMakeover?.(null); return; } if (type === 'offer' && data && Array.isArray(data.ids)) { const o = { who: data.who === 'self' ? 'self' : 'other', ids: data.ids.filter(id => world.parts.list.some(p => p.id === id)).slice(0, 3) }; if (onOffer) onOffer(o); else offered = o; } });
  n.on('status', s => { if (n !== net) return; if (n.stranger && ['left', 'lost', 'full', 'replaced'].includes(s)) return void backAlone(n.stranger.zone, true); $('lost').hidden = !['reconnecting', 'lost', 'full', 'replaced'].includes(s); $('lost').textContent = s === 'full' ? 'This match is full' : s === 'replaced' ? 'Open in another tab' : s === 'lost' ? 'They left. Waiting…' : 'Reconnecting…'; });
}
let where = { to: 'roam', zone: 'pit' };   // where a reloaded phone should carry on
// After a page reload: run the old rounds through the rules without showing them.
function restore(history) {
  let last = null, fighting = false; explore.set('pit'); where = { to: 'roam', zone: 'pit' };
  for (const { event, data } of history) {
    if ((event === 'message' || event === 'sent') && String(data?.type).startsWith('x-')) { each('restore', data.type.slice(2), data.data, event === 'sent'); continue; }
    if (event === 'reveal') { last = resolve(score, data.me, data.them); score = last.score; if (last.ko) { fighting = false; last.open = true; } }
    else if ((event === 'message' || event === 'sent') && (data?.type === 'bump' || data?.type === 'next')) { fighting = data.type === 'bump' || data.data?.to === 'again'; if (data.type === 'next' && !fighting) { if (data.data?.to !== 'look') explore.set(plan(data.data).zone); where = { ...plan(data.data), mine: event === 'sent' }; } last = null; score = newMatch(); }
    else if (event === 'makeover') for (const [to, id] of [['self', data.self], ['other', data.other]]) {
      const f = (data.by === 'me') === (to === 'self') ? F.me : F.them;
      if (id && world.parts.list.some(p => p.id === id)) { world.parts.attach(f.model, id); f.parts.push(id); }
    }
  }
  if (last?.open && last.winner === 'me') { where = { to: 'look', mine: true }; net.send('next', { to: 'look' }); }      // don't leave the other phone waiting for a choice
  for (const f of [F.me, F.them]) f.setMud(.34 * score[f === F.me ? 'them' : 'me']);
  return fighting;
}
/* ---------- exploring alone ----------
   The same game with nobody on the other end. What you were made into stays with you on this phone. */
let looks = []; try { looks = JSON.parse(localStorage.getItem('mud-looks') || '[]').filter(x => typeof x === 'string').slice(-6); } catch {}
const wear = (f, id) => { if (world.parts.list.some(p => p.id === id) && !f.parts.includes(id)) { world.parts.attach(f.model, id); f.parts.push(id); } };
const keepLook = id => { looks = [...looks.filter(x => x !== id), id].slice(-6); try { localStorage.setItem('mud-looks', JSON.stringify(looks)); } catch {} };
async function backAlone(zone, left) {        // after wrestling somebody met in the world
  const my = ++gen; world.hands.dismiss(); $('labels').hidden = true; show('none'); if (left) { status('They left'); await clock.wait(1.6); if (my !== gen) return; } status(''); goAlone(zone);
}
function goAlone(zone = 'pit') {
  net?.close?.(); $('lost').hidden = true; explore.set(zone);
  net = { alone: true, local: true, side: 'host', zone, seed: Math.floor(Math.random() * 1e6), round: 0, send() {}, move() {}, pick() {}, on() {}, close() {} };
  if (online) { try { online.setProfile({ character: myCast, parts: looks }); } catch {} }           // the hands may have changed you
  goOnline(); return begin(other(), net);
}
/* ---------- other people who are exploring right now ----------
   net/mudnet.js says who is around and pairs you up; crowd.js draws them. Without either, or offline, you simply explore alone. */
let online = null, crowd = null, asking = 0;
async function goOnline() {
  if (online || !window.MudNet?.world) return;
  try {
    const { createCrowd, clayName } = await import('./crowd.js?v=1798244209'); if (online) return;
    const name = Math.floor(Math.random() * 1e5), known = { character: Object.keys(CAST), parts: world.parts.list.map(p => p.id), move: Object.keys(LABEL) };
    online = MudNet.world({ character: myCast, parts: looks, name }, { known });
    crowd = createCrowd({ scene, camera, explore, world: online, F, CAST, parts: world.parts, canBump: () => met() && !asking, onBump: p => { asking = clock.t + 3; F.me.squash(-6); sfx.play('hit_light', { power: .6 }); online.bump(p.id); } });
    online.on('nomatch', () => { asking = 0; });
    online.on('match', ({ net: n, player }) => {
      asking = 0; if (!met()) return void n.close();
      const who = CAST[player.profile.character] ? player.profile.character : other(); F.them.pos.copy(F.me.pos);
      phase = 'bump'; roam.over = true; crowd.hide(); each('leave'); $('alone').hidden = true; F.me.play('Hit'); F.me.squash(-12); clock.freeze(.16); rig.shake(.8); rig.punch(3); flash(.7); world.splat.hit(at(F.me, .5), vec(0, 1), .9); world.splat.lens(.8); sfx.play('clash', { power: 1 }); buzz([40, 20, 60]); boom('BUMP!');
      challenge(n, { character: who, name: clayName(player.profile), parts: (player.profile.parts || []).slice(-6) });
    });
  } catch (e) { console.warn('exploring alone', e); goOffline(); }
}
function goOffline() { try { crowd?.close(); online?.leave(); } catch {} online = crowd = null; asking = 0; }
const met = () => phase === 'roam' && !!net?.alone && !(mods.some(m => { try { return m.stuck?.('me'); } catch { return false; } }));     // free to meet somebody
/* Wrestle somebody met in the world. n is a net object as host() or join() give; who is { character, name, parts }. Both walk on alone afterwards. */
async function challenge(n, who) {
  const zone = explore.zone.id; net = n; n.stranger = { ...who, zone }; wire(n);
  const id = CAST[who.character] ? who.character : other(); if (net === n) begin(id, n);
}
async function begin(themId, n) {
  show('loading'); $('alone').hidden = true; explore.alone = !!n.alone; const my = ++gen;
    const got = [0, 0]; const bar = (i, b) => { got[i] = b; $('loadBar').style.width = Math.min(100, (got[0] + got[1]) / 39e3) + '%'; };
  const [a, b] = await Promise.all([loadCharacter(CAST[myCast], x => bar(0, x)), loadCharacter(CAST[themId], x => themId !== myCast && bar(1, x))]);
  if (my !== gen) return;
  for (const f of [F.me, F.them, model]) f && scene.remove(f.root); model = null;
  F.me = new Fighter(CAST[myCast], a, 'me'); F.them = new Fighter({ ...CAST[themId], tint: themId === myCast ? '#b9c7a0' : undefined }, b, 'them');
  for (const f of [F.me, F.them]) { f.parts = []; scene.add(f.root); f.play('Ready', { loop: true }); }
  if (n.alone || n.stranger) for (const id of looks) wear(F.me, id);
  if (n.stranger) for (const id of n.stranger.parts || []) wear(F.them, id);
  F.them.root.visible = !n.alone; $('meName').textContent = 'You'; $('themName').textContent = n.stranger?.name || F.them.cast.name;
  score = newMatch(); queue = []; theyPicked = false; picked = false; nextGo = lastMove = null; roam?.end(); roam = null;
  if (n.resumed && n.history?.length && restore(n.history)) {
    pips(); ready(); frameBoth(); rig.cut();
    if (n.myPick) { picked = true; $('moves').classList.add('locked'); $('move-' + n.myPick)?.classList.add('on'); status('Waiting…'); }
    return pump();
  }
  if (n.resumed && where.to === 'look') return toLook(where.mine);
  if (n.stranger) return toMatch();
  if (n.alone) return toRoam({ zone: n.zone, fly: false });
  if (!n.resumed) where = {}; toRoam({ ...where, fly: false });
}
const wake = () => { sfx.unlock().then(() => sfx.play('ambience')); };
async function start(made) { net = await made;
  if (net.code && window.BUILD !== 'dev') Object.defineProperty(net, 'shareUrl', { get: () => `${location.origin}${location.pathname}?v=${BUILD}#room=${net.code}` });   // invites carry the version
  wire(net); return net; }
$('solo').onclick = () => { wake(); goAlone(); };
$('map').onclick = () => { if (phase !== 'roam') return; sfx.play('ui_tap', { power: .7 }); toLook(true); };
$('menu').onclick = () => { sfx.play('ui_tap', { power: .7 }); home(); };
function home() {                           // leave whatever is going on and show the menu
  goOffline();
  gen++; net?.close?.(); net = null; each('leave'); roam?.end(); roam = null; explore.close(); explore.shut(); explore.set('pit'); world.setMode?.('fight'); status(''); $('bubble').classList.remove('on'); talk = null; tight = null; $('alone').hidden = $('finder').hidden = true;
  for (const w of ['me', 'them']) { if (F[w]) scene.remove(F[w].root); delete F[w]; } phase = 'home'; model = null; $('boom').classList.remove('go'); show('home'); rig.to([0, 1, 3.6], [0, tall() ? .02 : .3, 0], 48, 3); rig.cut(); poser();
}
$('practice').onclick = () => { wake(); goOffline(); mode = 'bot'; net?.close?.(); start(MudNet.local({ name: 'You', character: myCast }, { opponent: { name: CAST[other()].name, character: other() } })); };
const other = () => myCast === 'clive' ? 'thinker' : 'clive';
$('play').onclick = async () => {
  wake(); goOffline(); const code = MudNet.codeFromUrl?.(); show('invite'); if (await checkBuild()) return; $('inviteText').textContent = 'Connecting…'; $('copy').hidden = true;
  try {
    net?.close?.(); const me = { name: CAST[myCast].name, character: myCast, build: window.BUILD };
    await start(code ? MudNet.join(code, me) : MudNet.host(me));
    $('inviteText').textContent = code ? 'Joining…' : 'Invite your opponent'; $('copy').hidden = !!code || !net.shareUrl; $('url').textContent = '';
  } catch (e) { console.warn(e); $('inviteText').textContent = "Can't connect. Check your internet."; }
};
$('quit').onclick = () => { if (!net?.stranger) return; sfx.play('ui_tap', { power: .7 }); backAlone(net.stranger.zone); };
$('copy').onclick = async () => { try { const r = await net.share(); if (r === 'failed') $('url').textContent = net.shareUrl; else $('inviteText').textContent = 'Waiting for them…'; $('copy').textContent = r === 'copied' ? 'Link copied' : r === 'failed' ? 'Copy the link above' : 'Send the link'; } catch {} };
$('back').onclick = () => { net?.close?.(); net = null; history.replaceState(null, '', location.pathname); $('play').textContent = 'Invite a friend'; home(); };
$('again').onclick = () => { sfx.play('ui_tap', { power: .7 }); tell({ to: 'again' }); };
$('explore').onclick = () => { sfx.play('ui_tap', { power: .7 }); net.send('next', { to: 'look' }); toLook(true); };
for (const b of document.querySelectorAll('.pick')) b.onclick = () => { myCast = b.dataset.id; document.querySelectorAll('.pick').forEach(x => x.setAttribute('aria-pressed', x === b)); sfx.unlock(); sfx.play('ui_tap'); poser(); };
for (const m of ['shove', 'grab', 'dodge']) $('move-' + m).onclick = e => choose(m, e.clientX, e.clientY);
watchGestures(canvas, {
  onMove: choose, onTouch: (x, y) => { if (phase === 'ready' && !picked) { print(x, y); F.me.sqGoal = -.14; F.me.squash(-2); } }, onHold: () => {}, onEnd: () => { if (F.me && phase === 'ready') F.me.sqGoal = 0; },
});

/* ---------- main loop ---------- */
let last = performance.now(), slowFrames = 0; const still = { t: 0 };
function frame(now) {
  const real = Math.min(.05, (now - last) / 1000); last = now; tick(real); renderer.render(scene, camera);
  slowFrames = real > .024 ? slowFrames + 1 : Math.max(0, slowFrames - 2);          // struggling phone: draw fewer pixels
  if (slowFrames > 90 && dpr > 1) { dpr = Math.max(1, dpr - .35); slowFrames = 0; size(); }
  if (!window.__manual) requestAnimationFrame(frame);
}
function tick(real) {
  const dt = clock.step(real); F.me?.update(dt); model?.update(dt); F.them?.update(dt); world.update(dt); if (shownPhase !== phase) { const was = shownPhase; shownPhase = phase; each('phase', phase, was); }
  if (crowd) { const on = phase === 'roam' && !!net?.alone; if (on !== crowd.on) { crowd.on = on; on ? crowd.show() : crowd.hide(); } if (on) { crowd.update(dt); if (asking && clock.t > asking) asking = 0; }
    if (roam && on) online.move({ ...roam.state(), mode: met() ? 'walk' : 'puddle' }); else if (F.me && net?.alone) online.move({ x: F.me.pos.x, z: F.me.pos.z, yaw: 0, v: 0, h: 0, q: explore.zone.id, mode: 'fly' }); }
  if (shownPhase !== still.phase || picked !== still.picked) Object.assign(still, { phase: shownPhase, picked, t: clock.t }); $('quit').hidden = !(net?.stranger && clock.t - still.t > 14);      // never stuck with somebody who wandered off
  each('update', dt, phase); if (roam && phase === 'roam') roam.update(dt, camera); rig.step(real); explore?.update(); drawLens(real);
  if (tight !== null && F.me) frameBoth();
  if (phase === 'home') { const a = Math.sin(clock.t * .3) * .35; rig.to([Math.sin(a) * 3.6, 1, Math.cos(a) * 3.6], [0, tall() ? .02 : .3, 0], 48, 3); }
  if (phase === 'ready' && !picked && clock.t > nudge) { nudge = clock.t + 16; say(F.me, 'wait'); }
  if (talk) { head.copy(talk.f.root.position); head.y += 1.12; head.project(camera); const el = $('bubble'), w = el.offsetWidth / 2 + 10; el.style.left = Math.max(w, Math.min(innerWidth - w, (head.x + 1) / 2 * innerWidth)) + 'px'; el.style.top = Math.max($('boom').classList.contains('go') ? innerHeight * .17 + 210 : 170, (1 - head.y) / 2 * innerHeight - 6) + 'px'; }
  for (const w of ['me', 'them']) if (F[w]) { head.copy(F[w].root.position); head.y += 1.2; head.project(camera); const e = $(w + 'Tell'); e.style.left = (head.x + 1) / 2 * innerWidth + 'px'; e.style.top = (1 - head.y) / 2 * innerHeight + 'px'; }
}
// The chosen wrestler shows off behind the menu.
let model = null;
async function poser() {
  if (phase !== 'home') return;
  const id = myCast, g = await loadCharacter(CAST[id]).catch(() => null);
  if (!g || phase !== 'home' || id !== myCast || model?.cast.id === id) return;
  if (model) scene.remove(model.root);
  model = new Fighter(CAST[id], g, 'me'); scene.add(model.root); model.pos.set(0, 0, 0); model.yaw = .1; model.lift = 1.6; model.play('Cheer', { loop: true });
  const m = model; await clock.tween(.32, k => { m.lift = 1.6 * (1 - k); }, ease.in); if (model !== m) return;
  m.squash(-12); world.splat.stomp(at(m, 0), 1); sfx.play('splat', { power: .8 }); rig.shake(.35); await clock.wait(2.4); if (model === m && phase === 'home') m.play('Idle', { loop: true });
}
async function boot() {
  startClay();
  for (const m of ['shove', 'grab', 'dodge']) $('move-' + m).firstElementChild.append($('icon-' + m).content.cloneNode(true));
  let make; try { make = (await import('./world/mudworld.js?v=1798244209')).createMudWorld; } catch { make = (await import('./world/standin.js?v=1798244209')).createMudWorld; }
  world = await make({ scene, renderer, camera, base: 'world/' });
  explore = new Explore({ scene, camera, world, rig, clock, sfx, F, buzz, flash });
  await loadAddons();
  world.on('squish', () => { molding?.squash(-9); sfx.play('remold_squish', { power: 1 }); rig.shake(.4); rig.punch(.8); buzz(25); });
  requestAnimationFrame(t => { last = t; frame(t); });
  if (window.MUD_SOLO) $('play').hidden = true;
  // Sculpt the big words now, so a hit never waits for its lettering.
  document.fonts?.ready.then(() => { boom(''); $('boom').classList.remove('go'); const b = document.createElement('b'); $('boom').replaceChildren(b); warm(b, ['EXPLORE!', 'WRESTLE!', 'BUMP!', 'BONK!', 'TANGLED!', 'Eh?', ...Object.values(BOOM).flat(), 'YOU WIN!', 'SQUASHED!'], () => b.isConnected ? phase === 'home' || phase === 'roam' : (b.gone = true)); });
  show('home'); if (window.MudNet?.codeFromUrl?.()) { $('play').textContent = 'Join'; $('play').classList.remove('alt'); $('solo').classList.add('alt'); $('solo').before($('play')); document.querySelector('.pick[data-id=thinker]').click(); }
  for (const id of ['clive', 'thinker']) { try { await loadCharacter(CAST[id]); poser(); } catch {} }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && ['home', 'result', 'roam'].includes(phase)) checkBuild(); });
window.mud = { F, clock, rig, tick, get world() { return world; }, get phase() { return phase; }, get score() { return score; }, get roam() { return roam; }, get explore() { return explore; }, choose, challenge, goAlone, renderer, scene, camera, get net() { return net; } };
boot();
