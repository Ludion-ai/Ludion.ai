// 材質。まだ確かでない物は透け、確かな物は本物になる。
// どちらも、世界の高さ uCut で切れる。下から上へ動かすと、透けた形が本物に変わっていく。

import { BufferGeometry, type Color, DoubleSide, FrontSide, Group, Mesh, MeshPhysicalMaterial, type MeshPhysicalMaterialParameters, type MeshStandardMaterial, ShaderMaterial, type IUniform } from 'three';

export type Uniforms = Record<string, IUniform>;

/** 境目の光。青、紫、桃、白 */
const SPECTRUM = `
vec3 spectrum(float t) {
  t = clamp(t, 0., 1.);
  vec3 a = mix(vec3(.10, .28, 1.), vec3(.46, .28, 1.), smoothstep(0., .42, t));
  vec3 b = mix(a, vec3(1., .50, .86), smoothstep(.36, .76, t));
  return mix(b, vec3(1.), smoothstep(.72, 1., t));
}`;

/** ふつうの材質の見た目（数は three.js と同じ） */
export interface Look {
  color: Color;
  emissive: Color;
  roughness: number;
  metalness: number;
  clearcoat: number;
  clearcoatRoughness: number;
}

/** GLSL で塗った物を、ふつうの形と見た目に直す（statue.ts）。見た目は、材質と違う所だけ。色で分かれる物は、分けて返す */
export type Plain = (geometry: BufferGeometry) => readonly (readonly [BufferGeometry, Partial<Look>])[];

interface RealOptions {
  /** 色を塗る GLSL（diffuseColor、roughnessFactor、totalEmissiveRadiance を変えてよい） */
  paint?: string;
  /** 形を変える GLSL（transformed を変えてよい） */
  deform?: string;
  /** 上の2つが使う uniform と関数 */
  head?: string;
  /** 切り口を、中のつまった白い光に見せるか */
  fill?: boolean;
  /** paint や deform と同じ物を、ふつうの形と見た目で言う */
  plain?: Plain;
}

/** 本物の材質。uCut より下だけが見え、境目を細い光が通る。 */
export function real<T extends MeshStandardMaterial>(material: T, uniforms: Uniforms, { paint = '', deform = '', head = '', fill = material.side === FrontSide, plain }: RealOptions = {}): T {
  if (fill) material.side = DoubleSide;
  if (plain) material.userData.plain = plain;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vW; varying vec3 vL; ${head}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvL = position; ${deform}`)
      .replace('#include <project_vertex>', '#include <project_vertex>\nvW = (modelMatrix * vec4(transformed, 1.)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vW; varying vec3 vL; uniform float uCut, uGlow, uBand; ${head} ${SPECTRUM}`)
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (vW.y > uCut) discard;')
      .replace(
        '#include <metalnessmap_fragment>',
        `#include <metalnessmap_fragment>\n${paint}\n
        float edge = smoothstep(uCut - uBand, uCut, vW.y) * uGlow;
        diffuseColor.rgb *= 1. - edge * .85;
        totalEmissiveRadiance += spectrum(smoothstep(uCut - uBand, uCut, vW.y)) * edge * edge * 1.25;`,
      )
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>\nif (${fill} && !gl_FrontFacing && uGlow > .001) gl_FragColor = vec4(mix(vec3(.80, .78, 1.), vec3(1.), .55), 1.);`);
  };
  material.customProgramCacheKey = () => paint + deform + head + String(fill);
  return material;
}

interface GhostOptions {
  deform?: string;
  head?: string;
  /** 出さない所を決める GLSL（discard） */
  clip?: string;
  /** 色と濃さを足す GLSL（col、extra を変えてよい） */
  tint?: string;
  strength?: number;
}

/** まだ確かでない物の材質。uCut より上だけが見える。ふちが濃く、中は透ける。夜は、ふちが光る。 */
export function ghost(uniforms: Uniforms, { deform = '', head = '', clip = '', tint = '', strength = 1 }: GhostOptions = {}): ShaderMaterial {
  return new ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    side: FrontSide,
    defines: { K: strength.toFixed(2) },
    vertexShader: `varying vec3 vN, vV, vW, vL; varying float vUp; uniform float uTime; ${head}
      void main() {
        vec3 transformed = position; vL = position; ${deform}
        vec4 mv = modelViewMatrix * vec4(transformed, 1.);
        vN = normalMatrix * normal; vUp = normalize(mat3(modelMatrix) * normal).y; vV = -mv.xyz;
        vW = (modelMatrix * vec4(transformed, 1.)).xyz;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `varying vec3 vN, vV, vW, vL; varying float vUp; uniform float uCut, uGhost, uTime, uScan, uNight; ${head} ${SPECTRUM}
      void main() {
        if (vW.y < uCut) discard; ${clip}
        float f = 1. - abs(dot(normalize(vN), normalize(vV))), e = pow(f, 2.3), extra = 0.;
        vec3 film = mix(vec3(.60, .62, .68), spectrum(f * 1.1 + vW.y * .006 + uTime * .05), .16);
        float sh = .5 - .5 * vUp; vec3 col = mix(film * (1. - .35 * sh), mix(vec3(.16, .165, .19), vec3(.80, .85, 1.), uNight), e);
        float s = exp(-pow((vW.y - uScan) / 4., 2.)); col = mix(col, spectrum(.30 + .35 * sin(vW.x * .05)), s * .8); ${tint}
        gl_FragColor = vec4(col, min(1., (.055 + .085 * sh + .64 * e + s * .42 + extra) * uGhost * K));
        #include <colorspace_fragment>
      }`,
  });
}

/** 透けた物の形。手前の面だけが見えるように、奥行きを先に書く。 */
export function veil(geometry: BufferGeometry, material: ShaderMaterial, order = 10): Group {
  const group = new Group();
  const depth = new Mesh(geometry, material.clone());
  depth.material.uniforms = material.uniforms;
  depth.material.colorWrite = false;
  depth.material.depthWrite = true;
  depth.userData.noShadow = true;
  depth.renderOrder = order;
  const skin = new Mesh(geometry, material);
  skin.renderOrder = order + 1;
  group.add(depth, skin);
  return group;
}

export const plastic = (color: number, options: MeshPhysicalMaterialParameters = {}): MeshPhysicalMaterial => new MeshPhysicalMaterial({ color, roughness: 0.34, clearcoat: 0.55, clearcoatRoughness: 0.12, ...options });
