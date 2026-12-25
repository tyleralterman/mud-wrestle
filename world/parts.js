// Clay makeover parts. `list` is what the game offers; attach() hangs one on a character's sockets.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clayMaterial } from './clay.js?v=1798240920';

const file = await new GLTFLoader().loadAsync(new URL('./parts.glb?v=1798240920', import.meta.url).href);
const shapes = {}; file.scene.traverse(o => { if (o.isMesh) shapes[o.name] = o.geometry; });

const SIDES = ['socket_side_R', 'socket_side_L'], HANDS = ['socket_hand_R', 'socket_hand_L'];
const LIST = [
  { id: 'arm', name: 'Extra arms', kind: 'mighty', socket: SIDES },
  { id: 'fists', name: 'Giant fists', kind: 'mighty', socket: HANDS },
  { id: 'horns', name: 'Big horns', kind: 'mighty', socket: ['socket_top'] },
  { id: 'wings', name: 'Dragon wings', kind: 'mighty', socket: ['socket_back'] },
  { id: 'volcano', name: 'Volcano head', kind: 'mighty', socket: ['socket_top'] },
  { id: 'claw', name: 'Crab claw', kind: 'mighty', socket: ['socket_hand_L'] },
  { id: 'spikes', name: 'Back spikes', kind: 'mighty', socket: ['socket_back'] },
  { id: 'tentacles', name: 'Tentacles', kind: 'mighty', socket: ['socket_back'] },
  { id: 'human', name: 'Human face', kind: 'silly', socket: ['socket_face'] },
  { id: 'alien', name: 'Alien face', kind: 'silly', socket: ['socket_face'] },
  { id: 'duck', name: 'Duck bill', kind: 'silly', socket: ['socket_face'] },
  { id: 'banana', name: 'Banana nose', kind: 'silly', socket: ['socket_face'] },
  { id: 'clown', name: 'Honker nose', kind: 'silly', socket: ['socket_face'] },
  { id: 'hat', name: 'Tiny hat', kind: 'silly', socket: ['socket_top'] },
  { id: 'tash', name: 'Grand moustache', kind: 'silly', socket: ['socket_face'] },
  { id: 'bunny', name: 'Bunny ears', kind: 'silly', socket: ['socket_top'] },
];
// How each part sits on each character: s = size, p = nudge from the socket (character axes), r = turn in degrees.
const FIT = {
  clive: { fists: { s: 1.25 }, arm: { p: [0, .03, .02] }, human: { p: [0, -.01, .0] }, duck: { p: [0, -.05, -.01] }, tash: { p: [0, -.02, 0] } },
  thinker: {
    arm: { s: 1.3, socket: ['socket_side_R'] }, fists: { s: 1.7, p: [0, .03, 0] }, claw: { s: 1.15 }, horns: { s: 1.3, p: [0, -.03, 0] }, volcano: { s: 1.3, p: [0, -.04, 0] },
    wings: { s: 1.45, p: [0, .06, 0] }, spikes: { s: 1.1 }, tentacles: { s: 1.5 }, human: { s: 1.42, p: [0, .02, -.005] }, alien: { s: 1.4, p: [0, .02, -.02] },
    duck: { s: 1.35, p: [0, -.06, 0] }, banana: { s: 1.15 }, tash: { s: 1.2, p: [0, -.02, 0] }, hat: { s: 1.15, p: [0, -.01, 0] }, bunny: { s: 1.3, p: [0, -.02, 0] },
  },
};
const FACES = ['human', 'alien'];              // a new face replaces the old one, and covers the eye beneath

const clay = clayMaterial({ vertexColors: true, roughness: .66, size: .42, bump: 2.6, boil: .0022 });
const deg = Math.PI / 180, M = new THREE.Matrix4(), P = new THREE.Vector3(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), E = new THREE.Euler();

// The turn that makes a part upright and forward-facing when hung on a socket, read from the skeleton's rest pose.
function uprightTurn(ch, socket) {
  let skin; ch.traverse(o => { if (!skin && o.isSkinnedMesh) skin = o; });
  M.identity();
  let b = socket;
  while (b) {
    const i = skin ? skin.skeleton.bones.indexOf(b) : -1;
    if (i >= 0) { M.premultiply(skin.skeleton.boneInverses[i].clone().invert()); break; }
    b.updateMatrix(); M.premultiply(b.matrix); b = b.parent === ch ? null : b.parent;
  }
  M.decompose(P, Q, S);
  return Q.clone().invert();
}

export function createParts() {
  const make = id => { const m = new THREE.Mesh(shapes[id], clay); m.castShadow = true; m.receiveShadow = true; const g = new THREE.Group(); g.add(m); return g; };
  const list = LIST.map(d => ({ ...d, make: () => make(d.id) }));
  const eyes = (ch, on) => ch.traverse(o => { if (/^Clive_(Eye|Lid)/.test(o.name)) o.visible = on; });
  const api = {
    list,
    attach(ch, id) {
      const d = list.find(p => p.id === id); if (!d) return;
      api.remove(ch, id);
      if (FACES.includes(id)) { FACES.forEach(f => api.remove(ch, f)); eyes(ch, false); }
      const who = ch.getObjectByName('socket_hand_R') ? 'clive' : 'thinker';
      const f = FIT[who][id] || {};
      for (const name of f.socket || d.socket) {
        const o = ch.getObjectByName(name); if (!o) continue;
        const g = make(id), left = name.endsWith('_L'), turn = uprightTurn(ch, o), s = f.s || 1;
        g.name = 'part_' + id;
        const flip = (id === 'arm' && !left) || (id === 'fists' && left) ? -1 : 1;
        const p = f.p || [0, 0, 0], r = f.r || [0, 0, 0], side = left ? -1 : 1;
        g.position.set(p[0] * (id === 'arm' || id === 'fists' ? -side : 1), p[1], p[2]).applyQuaternion(turn);
        g.quaternion.copy(turn).multiply(Q.setFromEuler(E.set(r[0] * deg, r[1] * deg * flip, r[2] * deg * flip)));
        g.children[0].scale.set(s * flip, s, s);
        o.add(g);
      }
    },
    remove(ch, id) {
      const out = []; ch.traverse(o => { if (o.name === 'part_' + id) out.push(o); }); out.forEach(o => o.removeFromParent());
      if (out.length && FACES.includes(id)) eyes(ch, true);
    },
    clear(ch) { list.forEach(p => api.remove(ch, p.id)); },
  };
  return api;
}
