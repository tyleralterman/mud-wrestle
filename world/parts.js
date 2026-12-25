// Add-on parts, sculpted from lumps of clay. Attached to the sockets on the character models.
import * as THREE from 'three';
import { clayMaterial, sculpt, ball, roll, ring, rope } from './clay3d.js';
const mirror = f => [...f(1), ...f(-1)], arc = (n, f) => Array.from({ length: n }, (_, i) => f(i / (n - 1)));

const down = (y, l) => l.map(p => ({ ...p, lo: [p.lo[0], p.lo[1] + y, p.lo[2]], hi: [p.hi[0], p.hi[1] + y, p.hi[2]], d: (X, Y, Z) => p.d(X, Y - y, Z) }));
const SHAPES = {
  horns: () => [mirror(s => [...rope('#cda56a', arc(7, t => [s * (.07 + .2 * Math.sin(t * 1.7)), .02 + .3 * t - .05 * Math.sin(t * 3), .02 + .05 * t]), arc(7, t => .058 * (1 - t) + .013), { k: .02 }), ball('#b9793f', [s * .075, .015, .02], .07, [1, .62, 1]), roll('#a8743f', [s * .1, .085, -.03], [s * .2, .075, .07], .016)]), { res: 46, k: .018 }],
  fists: () => [[ball('#b8512f', [0, 0, 0], .135, [1, .95, 1]), ...[-1.5, -.5, .5, 1.5].map(i => ball('#c5623a', [i * .062, -.045 - .012 * (i * i), .105], .05, [.92, 1.25, .95])), roll('#c5623a', [.11, .06, .03], [.03, .03, .14], .044, .04), ring('#d9a23a', [0, .125, 0], .072, .03)], { res: 44, k: .014 }],
  volcano: () => [[roll('#59331f', [0, -.02, 0], [0, .17, 0], .17, .085), ring('#6d4129', [0, .2, 0], .068, .034), ball('#eda02a', [0, .215, 0], .062, [1, .6, 1]), ...[[.1, .5, .0], [-.02, .1, 2.1], [.05, .32, 4.2]].map(([d, l, a]) => roll('#d94e26', [Math.cos(a) * .075, .215, Math.sin(a) * .075], [Math.cos(a) * (.13 + d * .3), .16 - l * .3, Math.sin(a) * (.13 + d * .3)], .027, .034)), ball('#d94e26', [.04, .27, .01], .026), ball('#eda02a', [-.03, .31, -.01], .019)], { res: 48, k: .016, wob: .09 }],
  spikes: () => [[...[.15, .04, -.08, -.18].flatMap((y, i) => rope(['#5b8f55', '#d79a33', '#5b8f55', '#d79a33'][i], [[0, y, -.01], [0, y + .015, -.09 - .02 * (i % 2)], [0, y + .06, -.19 - .035 * (1 - Math.abs(i - 1.2) * .5)]], [.066, .046, .012], { k: .025 }))], { res: 46, k: .01 }],
  duck: () => [[ball('#dd9022', [0, -.03, .085], .115, [1.12, .3, 1.15]), ball('#dd9022', [0, .0, .02], .07, [1.15, .85, .8], { k: .05 }), ball('#c27016', [0, -.085, .07], .1, [1, .24, 1.05]), ball('#8c4a10', [.035, .025, .1], .013, [1, 1, 1.4], { cut: 1, k: .01 }), ball('#8c4a10', [-.035, .025, .1], .013, [1, 1, 1.4], { cut: 1, k: .01 })], { res: 46, k: .01 }],
  clown: () => [[ball('#c23a2b', [0, -.02, .065], .095, [1, .96, .95]), ball('#fff', [.055, .02, .14], .05, [1, 1, 1], { cut: 1, k: .04 })], { res: 34, wob: .1 }],
  hat: () => [down(-.045, [ball('#41699c', [0, .012, 0], .15, [1, .17, 1]), roll('#41699c', [0, .05, 0], [.02, .16, 0], .075, .088), ring('#c23a2b', [.004, .058, 0], .078, .021), ball('#e0ac34', [.035, .085, .088], .02), ...arc(6, t => t * 5.236).map(a => ball('#ecd9b8', [.035 + Math.cos(a) * .031, .085 + Math.sin(a) * .031, .083], .018)), ball('#41699c', [.022, .275, 0], .07, [1, .5, 1], { cut: 1, k: .02 })]), { res: 50, k: .012 }],
  tash: () => [mirror(s => rope('#4a2a1a', arc(8, t => [s * (.012 + .21 * t - .03 * t * t * t), -.06 - .05 * Math.sin(t * 2.6) + .13 * t * t * t, .06 - .03 * t]), [.034, .048, .052, .046, .036, .027, .02, .014], { k: .02 })), { res: 50, k: .014 }],
};
const LIST = [['horns', 'Big horns', 1, 'socket_top'], ['fists', 'Giant fists', 1, 'socket_hand_L', 'socket_hand_R'], ['volcano', 'Volcano head', 1, 'socket_top'], ['spikes', 'Back spikes', 1, 'socket_back'],
  ['duck', 'Duck bill', 0, 'socket_face'], ['clown', 'Honker nose', 0, 'socket_face'], ['hat', 'Tiny hat', 0, 'socket_top'], ['tash', 'Grand moustache', 0, 'socket_face']];

export function createParts() {
  const mat = clayMaterial({ vertexColors: true, scale: 2.5, depth: .026, mottle: .9 }), geo = {};
  const make = id => () => { const g = geo[id] ||= sculpt(...SHAPES[id]()), m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true; const o = new THREE.Group(); o.add(m); return o; };
  return {
    list: LIST.map(([id, name, mighty, ...socket]) => ({ id, name, kind: mighty ? 'mighty' : 'silly', socket, make: make(id) })),
    attach(ch, id) { const d = this.list.find(p => p.id === id); if (!d) return; for (const s of d.socket) { const o = ch.getObjectByName(s); if (o) { const g = d.make(); g.name = 'part_' + id; o.add(g); } } },
    remove(ch, id) { const out = []; ch.traverse(o => o.name === 'part_' + id && out.push(o)); out.forEach(o => o.removeFromParent()); },
    clear(ch) { this.list.forEach(p => this.remove(ch, p.id)); },
  };
}
