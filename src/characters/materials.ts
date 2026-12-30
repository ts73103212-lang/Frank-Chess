import * as THREE from 'three';

/** 犬に当たる光の見え方。街ごとに焼き込み済みの背景と色を合わせるための共有値 */
export const dogLook = {
  rimColor: { value: new THREE.Color('#ffd9a0') },
  rimStrength: { value: 0.85 },
  wrap: { value: 0.45 },
  /** 視点空間での太陽の向き。逆光側の輪郭だけを光らせる */
  sunView: { value: new THREE.Vector3(0.3, 0.6, -0.7) },
};

/** 鼻・革ひも・金具・ペンダント。頂点色のアルファがつや。つやの弱い所ほど光を広くぼかす */
export function makeHardMaterial(sunVis = { value: 1 }): THREE.MeshPhongMaterial {
  const m = new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 70, specular: 0xffffff });
  m.onBeforeCompile = (s) => {
    s.uniforms.uSunVis = sunVis;
    s.fragmentShader = s.fragmentShader
      .replace('#include <lights_phong_fragment>', '#include <lights_phong_fragment>\nmaterial.specularShininess = mix( 9.0, 90.0, vColor.a * vColor.a );')
      .replace('#include <common>', '#include <common>\nuniform float uSunVis;')
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directDiffuse *= 0.25 + 0.75 * uSunVis; reflectedLight.directSpecular *= 0.3 + 0.7 * uSunVis;')
      .replace('#include <specularmap_fragment>', 'float specularStrength = vColor.a * 0.85;')
      .replace('#include <opaque_fragment>', 'diffuseColor.a = 1.0;\n#include <opaque_fragment>');
  };
  return m;
}
