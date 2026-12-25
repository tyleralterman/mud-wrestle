// One clay wrestler: loads the model, plays clips, and adds the squash, lean and knock-back on top.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';

self.createImageBitmap = undefined;      // makes the loader use <img>, which every host allows
const cache = new Map();
export function loadCharacter(cast, onProgress) {
  if (!cache.has(cast.id)) cache.set(cast.id, (async () => {
    for (const url of cast.files) {
      try { return await new GLTFLoader().loadAsync(url, e => onProgress?.(e.loaded)); } catch (e) { console.warn('model', url, e.message); }
    }
    throw new Error('no model for ' + cast.id);
  })());
  return cache.get(cast.id);
}

const FALLBACK = {                       // clip wanted -> what to use while it doesn't exist
  Ready: ['Ready', 'Idle'], Shove: ['Shove'], Grab: ['Grab'], Dodge: ['Dodge', 'DodgeL', 'Dodge_L', 'Hop'], Hit: ['Hit', 'Startled'],
  Flop: ['Flop'], Cheer: ['Win', 'Cheer', 'Dance'], Idle: ['Idle'], Travel: ['Travel', 'Run', 'Walk'], Taunt: ['Taunt', 'Wave', 'Philosophize', 'LookAround'],
};

export class Fighter {
  constructor(cast, gltf, side) {
    this.cast = cast; this.side = side;
    this.root = new THREE.Group();       // where they stand and how they lean
    this.root.rotation.order = 'YXZ';
    this.body = new THREE.Group();       // squash and stretch
    this.model = cloneSkinned(gltf.scene);
    this.body.add(this.model); this.root.add(this.body);
    this.mats = []; this.morphs = [];
    this.model.traverse(o => {
      if (!o.isMesh) return;
      o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false;
      o.material = o.material.clone(); if (cast.tint) o.material.color.set(cast.tint);
      this.mats.push({ m: o.material, c: o.material.color.clone(), r: o.material.roughness });
      const melt = o.morphTargetDictionary?.mud_pile ?? o.morphTargetDictionary?.melt;
      if (melt !== undefined) this.morphs.push([o, melt]);
    });
    this.mixer = new THREE.AnimationMixer(this.model);
    this.clips = new Map(gltf.animations.map(c => [c.name, c]));
    this.pos = new THREE.Vector3(); this.yaw = 0; this.pitch = 0; this.roll = 0; this.lift = 0;
    this.sq = 0; this.sqV = 0; this.sqGoal = 0; this.melt = 0; this.acc = 0; this.fps = 12; this.mud = 0;
    this.home();
  }
  home() {
    const d = this.side === 'me' ? -1 : 1;
    this.homeX = .8 * d; this.homeYaw = -d * (Math.PI / 2) + d * .42;    // turned a little toward the camera
    this.pos.set(this.homeX, 0, 0); this.yaw = this.homeYaw; this.pitch = this.roll = this.lift = 0; this.melt = 0;
  }
  has(n) { return (FALLBACK[n] || [n]).find(x => this.clips.has(x)); }
  hitTime(n) { const c = this.clips.get(this.has(n)); return c?.userData?.hit ?? .25; }
  play(n, { loop = false, speed = 1 } = {}) {
    const name = this.has(n), clip = this.clips.get(name);
    if (!clip) return 0;
    this.mixer.stopAllAction();
    const a = this.mixer.clipAction(clip); a.reset(); a.timeScale = speed;
    a.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce); a.clampWhenFinished = true; a.play(); this.action = a;
    this.now = n; this.force = true;
    return clip.duration / speed;
  }
  squash(v) { this.sqV += v; this.force = true; }     // + stretches tall, - flattens
  setMud(k) {
    this.mud = k;
    for (const { m, c, r } of this.mats) { m.color.copy(c).lerp(new THREE.Color(.34, .2, .12).multiply(c), k * .75); m.roughness = r * (1 - .6 * k); }
  }
  place() { this.root.position.set(this.pos.x, this.pos.y + this.lift, this.pos.z); this.root.rotation.set(this.pitch, this.yaw, this.roll); }
  update(dt) {
    for (let left = dt; left > 0; left -= 1 / 120) {
      const h = Math.min(left, 1 / 120);
      this.sqV += ((this.sqGoal - this.sq) * 420 - this.sqV * 13) * h; this.sq += this.sqV * h;
    }
    this.mixer.update(dt);
    // Stop motion: the pose only lands on whole frames, except when a hit forces a new one.
    this.acc += dt;
    if (this.smooth) this.place();         // walking: the camera follows, so only the pose steps
    const frame = 1 / this.fps;
    if (this.acc < frame && !this.force) return;
    this.acc %= frame; this.force = false;
    const s = Math.max(-.62, Math.min(.75, this.sq)), y = 1 + s, w = 1 / Math.sqrt(y);
    this.body.scale.set(w, y, w);
    this.place();
    if (this.melt > 0 || this.wasMelt) for (const [o, i] of this.morphs) o.morphTargetInfluences[i] = this.melt;
    this.wasMelt = this.melt > 0;
  }
}
