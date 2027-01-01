// 物を、画面の外へ持ち出す（iPhone と iPad の AR）。閉じた姿を、実物の大きさの、ふつうの形と材質だけで作り直す。
// 画面の上の塗りは GLSL なので、そのままでは持ち出せない。直し方は、材質が持っている（materials.ts の plain）。

import { BufferAttribute, BufferGeometry, Color, Group, type Material, Matrix3, type Matrix4, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, type Object3D, Vector3 } from 'three';
import { USDZExporter } from 'three/examples/jsm/exporters/USDZExporter.js';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Thing } from '../thing';
import type { Actor } from './actor';
import type { Look, Plain } from './materials';

/** 1 mm を、AR の長さ（m）で */
const MM = 0.001;
/** 同じ点とみなす近さ（mm） */
const SAME = 0.002;

/** その材質の、塗る前の見た目 */
function lookOf(material: Material): Look {
  const look: Look = { color: new Color(1, 1, 1), emissive: new Color(0, 0, 0), roughness: 0.5, metalness: 0, clearcoat: 0, clearcoatRoughness: 0 };
  if (material instanceof MeshStandardMaterial) {
    const { color, emissive, emissiveIntensity, roughness, metalness } = material;
    Object.assign(look, { color, roughness, metalness, emissive: emissive.clone().multiplyScalar(Math.min(1, emissiveIntensity)) });
  }
  if (material instanceof MeshPhysicalMaterial) Object.assign(look, { clearcoat: material.clearcoat, clearcoatRoughness: material.clearcoatRoughness });
  return look;
}

/** 点と向きだけの形にして、置いてある所へ動かす */
function settle({ index, attributes }: BufferGeometry, matrix: Matrix4): BufferGeometry {
  const count = index ? index.count : attributes.position.count;
  const turn = new Matrix3().getNormalMatrix(matrix);
  const mirrored = matrix.determinant() < 0;
  const points = new Float32Array(count * 3);
  const sides = new Float32Array(count * 3);
  const spot = new Vector3();
  for (let k = 0; k < count; k += 1) {
    const from = index ? index.getX(k) : k;
    // 鏡にした形は、面の表と裏が入れ替わる。3つの点の回り方を、逆にする
    const to = (mirrored ? k + 2 - 2 * (k % 3) : k) * 3;
    spot.fromBufferAttribute(attributes.position, from).applyMatrix4(matrix).toArray(points, to);
    spot.fromBufferAttribute(attributes.normal, from).applyMatrix3(turn).normalize().toArray(sides, to);
  }
  return new BufferGeometry().setAttribute('position', new BufferAttribute(points, 3)).setAttribute('normal', new BufferAttribute(sides, 3));
}

/** 見えている物を、見た目ごとに1つの形にまとめる。床が 0、単位は m */
export function statueOf({ group }: Actor): Group {
  group.updateMatrixWorld(true);
  const looks = new Map<string, { look: Look; list: BufferGeometry[] }>();
  const walk = (node: Object3D): void => {
    if (!node.visible) return;
    if (node instanceof Mesh) {
      const material = node.material as Material;
      const geometry = node.geometry as BufferGeometry;
      const plain = material.userData.plain as Plain | undefined;
      const parts = plain?.(geometry) ?? (material instanceof MeshStandardMaterial ? [[geometry, {}] as const] : []);
      for (const [shape, over] of parts) {
        const look = { ...lookOf(material), ...over };
        const key = JSON.stringify(look);
        const same = looks.get(key) ?? { look, list: [] };
        same.list.push(settle(shape, node.matrixWorld));
        looks.set(key, same);
      }
    }
    node.children.forEach(walk);
  };
  walk(group);
  const statue = new Group();
  for (const { look, list } of looks.values()) statue.add(new Mesh(mergeVertices(mergeGeometries(list), SAME).scale(MM, MM, MM), new MeshPhysicalMaterial(look)));
  return statue;
}

/** AR で開くファイル。今の色と大きさの物が、まっすぐ前を向いて、床に立っている */
export async function usdzOf({ shape, tone, value }: Pick<Thing, 'shape' | 'tone' | 'value'>): Promise<Blob> {
  if (!shape) throw new Error('形のない物は、持ち出せない');
  // 台の上の役者は動いているので、別に1人呼ぶ
  const actor = await shape.load();
  actor.reset({ tone, value });
  actor.setSolid(true, { jump: true });
  actor.glow(true, true);
  actor.yaw.set(0, true);
  actor.update(0.001, 0);
  const file = await new USDZExporter().parseAsync(statueOf(actor), { quickLookCompatible: true });
  return new Blob([file as BlobPart], { type: 'model/vnd.usdz+zip' });
}
