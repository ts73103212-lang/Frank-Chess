import * as THREE from 'three';

/**
 * 口のまわりを、なめらかに曲げる。口角の骨は、口角のすぐ近くの皮しか引けない。頬まで回った口は、骨で下げると筋が出て、への字に見えない。
 * ここでは、口の線に沿った広い範囲を、頂点の位置だけから動かす。皮・毛・歯・舌に同じ式を掛けるので、すき間はあかない。
 * looks.ts に lips を書いた犬だけに働く。
 */
export interface LipShape {
  /** 口角から、曲げの軸までの前後の長さ。軸は、口の奥の点を通る縦の線。単位は身長 */
  axis: number;
  /** 口の線の、まん中が口角より低い量 */
  drop: number;
  /** すぼめた口角を、鼻先の側へ運ぶ量。0 で軸のまわりに回すだけ。鼻づらの長い犬ほど大きい */
  reach: number;
  /** すぼめたとき、口角の横まで来る色のある毛を、fur.mouth の色で塗る度合い 0..1 */
  paint: number;
  /** 下くちびるのまん中が、上へ出ている高さ。すぼめるとき平らにして、丸い口にする。出ていない犬は 0 */
  hill: number;
}

export interface LipUniforms {
  /** 軸の前後の位置, 軸から見た口角の向き(rad), 線のまん中の高さ, 口角の高さ */
  uLips: { value: THREE.Vector4 };
  /** 身長, reach, paint, hill(m) */
  uLipK: { value: THREE.Vector4 };
  /** への字(m), すぼめ 0..1, 歯を見せる 0..1 */
  uLipMove: { value: THREE.Vector3 };
}

export function lipUniforms(corner: THREE.Vector3, s: LipShape, k: number): LipUniforms {
  return {
    uLips: { value: new THREE.Vector4(corner.z - s.axis * k, Math.atan2(corner.x, s.axis * k), corner.y - s.drop * k, corner.y) },
    uLipK: { value: new THREE.Vector4(k, s.reach, s.paint, s.hill * k) },
    uLipMove: { value: new THREE.Vector3() },
  };
}

/** lipAt: x=口の線に沿った位置(0=まん中 1=口角), y=線からの高さ(m), z=効き具合。lipMove: 動く量 */
export const LIP_GLSL = /* glsl */ `
uniform vec4 uLips; uniform vec4 uLipK; uniform vec3 uLipMove;
vec3 lipAt( vec3 p ) {
  float t = atan( abs( p.x ), p.z - uLips.x ) / uLips.y, y = p.y - mix( uLips.z, uLips.w, pow( min( t, 1.0 ), 2.5 ) );
  float w = y > 0.0 ? 1.0 - smoothstep( 0.006, 0.040, y / uLipK.x ) : 1.0 - smoothstep( 0.0, 0.140, - y / uLipK.x );
  return vec3( t, y, w * ( 1.0 - smoothstep( 1.08, 1.8, t ) ) );
}
vec3 lipMove( vec3 p ) {
  if ( uLipMove.x == 0.0 && uLipMove.y == 0.0 ) return vec3( 0.0 );
  vec3 l = lipAt( p );
  if ( l.z <= 0.0 ) return vec3( 0.0 );
  float s = l.z * uLipMove.y, t = min( l.x, 1.0 ), a = l.x * uLips.y * ( 1.0 - s ), r = length( vec2( p.x, p.z - uLips.x ) ) * ( 1.0 + uLipK.y * s * t );
  float low = uLipK.w > 0.0 ? 1.4 * s * uLipK.w * exp( - pow( l.x / 0.30, 2.0 ) ) * ( 1.0 - smoothstep( 0.6, 1.2, l.y / uLipK.w ) ) : 0.0;
  return vec3( sign( p.x ) * r * sin( a ), p.y - l.z * uLipMove.x * t * t - low, uLips.x + r * cos( a ) ) - p;
}
// 歯を見せて笑う: 細く開けた口の中の赤い所を、並んだ歯の色に塗る
vec3 lipTeeth( vec3 c, vec3 p ) {
  vec3 l = lipAt( p );
  float red = smoothstep( 2.0, 2.8, c.r / max( c.g, 0.004 ) ) * smoothstep( 0.50, 0.70, c.b / max( c.g, 0.004 ) ) * smoothstep( 0.055, 0.080, c.r ), u = abs( fract( l.x * 6.0 ) - 0.5 );
  vec3 ivory = vec3( 0.88, 0.80, 0.70 ) * ( 1.0 - 0.45 * smoothstep( 0.42, 0.49, u ) );
  return mix( c, ivory, uLipMove.z * red * step( abs( l.y + 0.03 * uLipK.x ), 0.06 * uLipK.x ) * step( uLips.x - 0.05 * uLipK.x, p.z ) );
}`;
