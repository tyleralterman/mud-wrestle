// The clay everything is made of. One small tiling texture (thumbprints, scratches, pits) is wrapped
// around any shape from three sides, so models need no texture coordinates of their own.
import * as THREE from 'three';

const shared = { uClay: { value: null }, uBoil: { value: 0 } };
shared.uClay.value = new THREE.TextureLoader().load(new URL('./clay.jpg?v=1798243409', import.meta.url).href);
Object.assign(shared.uClay.value, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: 4 });

/**
 * color: tint, multiplied with the model's own vertex colours when `vertexColors` is on.
 * size:  how many world units one texture tile covers (small = fine detail). Fighters look right at .8.
 * bump:  depth of the prints. boil: how far the surface shifts between photographs, in model units.
 */
export function clayMaterial({ color = '#ffffff', roughness = .68, size = .8, bump = 1, boil = 0, vertexColors = false, contrast = 1, ...rest } = {}) {
  const m = new THREE.MeshStandardMaterial({ color, roughness, vertexColors, ...rest });
  const own = { uSize: { value: 1 / size }, uBump: { value: bump * size * .0042 }, uAmp: { value: boil }, uTone: { value: contrast } };
  m.userData.clay = own;
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, shared, own);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
varying vec3 vClayP; varying vec3 vClayN; uniform float uAmp, uBoil;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vClayP = position; vClayN = normal;
if (uAmp > 0.) { vec3 q = position * 9. / max(uAmp * 160., .25) + uBoil * vec3(3.1, 5.7, 2.3); transformed += normal * uAmp * (sin(q.x + 1.7 * sin(q.y)) * cos(q.z + q.y)); }`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vClayP; varying vec3 vClayN; uniform sampler2D uClay; uniform float uSize, uBump, uTone;
vec3 clayG; float clayT;
void readClay() {
  vec3 w = pow(abs(normalize(vClayN)), vec3(5.)); w /= w.x + w.y + w.z;
  vec3 p = vClayP * uSize;
  vec3 a = texture2D(uClay, p.zy).rgb - .5, b = texture2D(uClay, p.xz + .37).rgb - .5, c = texture2D(uClay, p.xy + .71).rgb - .5;
  clayG = w.x * vec3(0., -a.g, a.r) + w.y * vec3(b.r, 0., -b.g) + w.z * vec3(c.r, -c.g, 0.);
  clayT = dot(w, vec3(a.b, b.b, c.b));
}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
readClay(); diffuseColor.rgb *= 1. + uTone * 1.25 * clayT;`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
roughnessFactor = clamp(roughnessFactor - clayT * .35, .05, 1.);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{ vec3 g = clayG * uBump * uSize * 40.;
  vec2 dh = vec2(dot(g, dFdx(vClayP)), dot(g, dFdy(vClayP)));
  vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx);
  float det = dot(sx, r1) * faceDirection;
  normal = normalize(abs(det) * normal - sign(det) * (dh.x * r1 + dh.y * r2)); }`);
  };
  m.customProgramCacheKey = () => 'clay2';
  return m;
}

/** Call 12 times a second with a new number: every clay surface shifts as if it had been handled again. */
export function boilClay(frame) { shared.uBoil.value = frame % 7; }
