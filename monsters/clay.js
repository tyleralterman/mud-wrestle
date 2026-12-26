// Clay for the giants: painted colour on the model, plus one small fingerprint tile pressed in at three sizes.
// Giants fade into the haze later than everything else, so they loom.
import * as THREE from 'three';

let tile;
function prints() {
  if (tile) return tile;
  const n = 256, h = new Float32Array(n * n); let q = 11; const R = () => (q = (q * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 46; i++) {                       // thumb dents; some keep the ridges of the thumb
    const cx = R() * n, cy = R() * n, r = 14 + R() * 34, ridged = R() < .55, a = R() * 6.28, k = .5 + R() * .8, c = Math.cos(a), s = Math.sin(a);
    for (let y = -r | 0; y < r; y++) for (let x = -r | 0; x < r; x++) {
      const d = Math.hypot(x, y * 1.3) / r; if (d > 1) continue; const X = x * c + y * s, Y = y * c - x * s, f = (1 - d * d) ** 2;
      h[((cy + y + n | 0) % n) * n + (cx + x + n | 0) % n] -= f * k * 2.6 + (ridged ? f * .5 * Math.sin(Math.hypot(X, Y * 1.5 + 9) * 1.35) : 0);
    }
  }
  for (let i = 0; i < 26; i++) {                       // scratches from a wooden tool
    let x = R() * n, y = R() * n, a = R() * 6.28; const l = 20 + R() * 60, d = .5 + R() * .9;
    for (let j = 0; j < l; j++) { a += (R() - .5) * .12; x += Math.cos(a); y += Math.sin(a); for (let k = -1; k < 2; k++) h[((y + k + n * 9 | 0) % n) * n + (x + n * 9 | 0) % n] -= d * (k ? .4 : 1) * Math.sin(j / l * 3.14); }
  }
  for (let i = 0; i < n * n; i++) h[i] += (R() - .5) * .3;
  const px = new Uint8Array(n * n * 4), at = (x, y) => h[((y + n) % n) * n + (x + n) % n];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const o = (y * n + x) * 4, u = at(x + 1, y) - at(x - 1, y), v = at(x, y + 1) - at(x, y - 1);
    px[o] = 128 + Math.max(-127, Math.min(127, u * 70)); px[o + 1] = 128 + Math.max(-127, Math.min(127, v * 70)); px[o + 2] = Math.max(0, Math.min(255, 190 + at(x, y) * 26)); px[o + 3] = 255;
  }
  tile = new THREE.DataTexture(px, n, n); tile.wrapS = tile.wrapT = THREE.RepeatWrapping; tile.magFilter = THREE.LinearFilter; tile.minFilter = THREE.LinearMipmapLinearFilter; tile.generateMipmaps = true; tile.anisotropy = 2; tile.needsUpdate = true;
  return tile;
}

export function giantClay({ tint = '#ffffff', wet = .25, lift = 0 } = {}) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .82 - wet * .3, color: tint });
  m.customProgramCacheKey = () => 'giant-clay';
  m.onBeforeCompile = s => {
    s.uniforms.prints = { value: prints() }; s.uniforms.boil = m.userData.boil ||= { value: 0 }; s.uniforms.lift = { value: lift };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest, vRestN; varying mat3 vTurn; uniform float boil;')
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        vRest = position; vRestN = normal; vTurn = normalMatrix;
        #ifdef USE_INSTANCING
          vTurn = normalMatrix * mat3( instanceMatrix );
        #endif
        #ifdef USE_SKINNING
          vTurn = normalMatrix * mat3( bindMatrixInverse * ( skinWeight.x * getBoneMatrix( skinIndex.x ) + skinWeight.y * getBoneMatrix( skinIndex.y ) + skinWeight.z * getBoneMatrix( skinIndex.z ) + skinWeight.w * getBoneMatrix( skinIndex.w ) ) * bindMatrix );
        #endif`)
      // the animator's hands touched it again between photos
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed += normal * .075 * sin( dot( position, vec3( 1.1, .8, 1.3 ) ) + boil * 2.4 ) * sin( dot( position, vec3( -.7, 1.5, .6 ) ) + boil * 1.7 );');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vRest, vRestN; varying mat3 vTurn; uniform sampler2D prints; uniform float boil, lift; float glow = 0.;
        vec4 press( vec3 p, vec3 w ) {
          vec3 a = texture2D( prints, p.zy ).xyz, b = texture2D( prints, p.xz + .37 ).xyz, c = texture2D( prints, p.xy + .71 ).xyz;
          vec3 g = vec3( 0., a.y - .502, a.x - .502 ) * w.x + vec3( b.x - .502, 0., b.y - .502 ) * w.y + vec3( c.x - .502, c.y - .502, 0. ) * w.z;
          return vec4( g, a.z * w.x + b.z * w.y + c.z * w.z );
        }`)
      .replace('#include <color_fragment>', `vec3 rn = normalize( vRestN ), w3 = rn * rn; w3 *= w3; w3 /= w3.x + w3.y + w3.z;
        float close = 1. - smoothstep( 5., 26., vViewPosition.z );
        vec4 big = press( vRest * .105 + floor( boil ) * .0008, w3 ), mid = press( vRest * .34, w3 ), fine = close > 0. ? press( vRest * 1.15, w3 ) : vec4( 0., 0., 0., .74 );
        vec3 paint = vColor.rgb * vColor.rgb; float pit = ( big.w * .5 + mid.w * .5 ) / .74;
        
        #ifdef USE_COLOR_ALPHA
          glow = 1. - vColor.a;                        // eyes are marked in the colour's alpha
        #endif
        diffuseColor.a = 1.; diffuseColor.rgb *= paint * mix( .55, 1.12, clamp( pit * pit, 0., 1.15 ) ) * mix( 1., clamp( fine.w / .74, .55, 1.15 ), close * .6 );`)
      .replace('#include <normal_fragment_maps>', 'vec3 dent = big.xyz * 1.25 + mid.xyz * 1.15 + fine.xyz * 1.1 * close; normal = normalize( vTurn * ( rn - ( dent - rn * dot( dent, rn ) ) ) );')
      // a little blue night light in the shadows, so faces stay readable on a dim phone
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vec3( .62, .74, 1. ) * lift;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness * mix( .72, 1.12, clamp( pit * .8, 0., 1. ) );')
      .replace('#include <fog_fragment>', `float haze = 0.;
        #ifdef USE_FOG
          haze = smoothstep( fogNear * .5 + 8., max( fogFar * 1.3, 150. ), vFogDepth ) * .9; gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, haze );
        #endif
        // Eyes are lamps: no shading, and the haze only half hides them.
        gl_FragColor.rgb = mix( gl_FragColor.rgb, mix( vec3( 1., .816, .44 ), gl_FragColor.rgb, haze * .5 ), smoothstep( .35, .8, glow ) );
        `);
  };
  return m;
}
