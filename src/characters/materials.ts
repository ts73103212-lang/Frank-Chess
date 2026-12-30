import { LIP_GLSL, type LipUniforms } from './mouth';
import * as THREE from 'three';

/** 犬に当たる光の見え方。街ごとに焼き込み済みの背景と色を合わせるための共有値 */
export const dogLook = {
  rimColor: { value: new THREE.Color('#ffd9a0') },
  rimStrength: { value: 0.85 },
  wrap: { value: 0.45 },
  /** 視点空間での太陽の向き。逆光側の輪郭だけを光らせる */
  sunView: { value: new THREE.Vector3(0.3, 0.6, -0.7) },
};

/**
 * 鼻・革ひも・金具・ペンダント。頂点色のアルファがつや。つやの弱い所ほど光を広くぼかす。
 * アルファ 1 は、みがいた金属（銀の駒）。まわりの空と地面が映りこんだように、面の向きで明るさを変える。
 * その計算は、アルファ 1 の点がある形だけに入れる（無い犬の絵は、ふちの1画素も変わらない）
 */
export function makeHardMaterial(sunVis = { value: 1 }, of?: THREE.BufferGeometry, lips?: LipUniforms): THREE.MeshPhongMaterial {
  const m = new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 70, specular: 0xffffff });
  const c = of?.getAttribute('color'), polished = !!c && c.itemSize === 4 && Array.from({ length: c.count }, (_, i) => c.getW(i)).some((w) => w > 0.995);
  m.customProgramCacheKey = () => (polished ? 'hard-polished' : 'hard') + (lips ? '-lips' : '');
  m.onBeforeCompile = (s) => {
    s.uniforms.uSunVis = sunVis;
    if (lips) {
      Object.assign(s.uniforms, lips);
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${LIP_GLSL}\nvarying vec3 vMouth;`).replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed += lipMove( position ); vMouth = position;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${LIP_GLSL}\nvarying vec3 vMouth;`).replace('#include <color_fragment>', '#include <color_fragment>\nif ( uLipMove.z > 0.0 ) diffuseColor.rgb = lipTeeth( diffuseColor.rgb, vMouth );');
    }
    s.fragmentShader = s.fragmentShader
      .replace('#include <lights_phong_fragment>', '#include <lights_phong_fragment>\nmaterial.specularShininess = mix( 9.0, 90.0, vColor.a * vColor.a );')
      .replace('#include <common>', '#include <common>\nuniform float uSunVis;')
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directDiffuse *= 0.25 + 0.75 * uSunVis; reflectedLight.directSpecular *= 0.3 + 0.7 * uSunVis;')
      .replace('#include <specularmap_fragment>', 'float specularStrength = vColor.a * 0.85;')
      .replace(
        '#include <opaque_fragment>',
        /* glsl */ `
        #if ${polished ? 'NUM_DIR_LIGHTS' : 0} > 0
        if ( vColor.a > 0.985 ) {
          vec3 rf = reflect( - normalize( vViewPosition ), normal );
          float env = 0.20 + 0.75 * smoothstep( -0.05, 0.75, rf.y ) + 0.22 * smoothstep( -0.25, -0.85, rf.y )
            + 1.15 * exp( - pow( ( rf.x + 0.48 ) / 0.17, 2.0 ) ) * smoothstep( -0.75, 0.1, rf.y ) + 0.45 * exp( - pow( ( rf.x - 0.62 ) / 0.10, 2.0 ) );
          vec3 lit = reflectedLight.indirectDiffuse + diffuseColor.rgb * RECIPROCAL_PI * directionalLights[ 0 ].color * ( 0.25 + 0.75 * uSunVis ) * 0.55;
          outgoingLight = lit * env * 1.35 + reflectedLight.directSpecular * 0.6;
        }
        #endif
        diffuseColor.a = 1.0;
        #include <opaque_fragment>`,
      );
  };
  return m;
}
