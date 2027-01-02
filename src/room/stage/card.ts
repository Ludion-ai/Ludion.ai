// 大きさを比べるための、ふつうのカード（85.6 × 54 × 0.76 mm。ID-1 の決まり）。台の上に、寝かせて置く。

import { ExtrudeGeometry, Mesh, MeshStandardMaterial, PlaneGeometry, Shape } from 'three';
import { Actor } from './actor';
import { markTexture } from './mark';
import { plastic } from './materials';

export const CARD = { width: 85.6, depth: 54, thick: 0.76, corner: 3.18 } as const;

/** 角の丸い四角 */
export function rounded(width: number, height: number, radius: number): Shape {
  const x = width / 2;
  const y = height / 2;
  const shape = new Shape();
  shape.moveTo(-x + radius, -y);
  shape.lineTo(x - radius, -y).absarc(x - radius, -y + radius, radius, -Math.PI / 2, 0, false);
  shape.lineTo(x, y - radius).absarc(x - radius, y - radius, radius, 0, Math.PI / 2, false);
  shape.lineTo(-x + radius, y).absarc(-x + radius, y - radius, radius, Math.PI / 2, Math.PI, false);
  shape.lineTo(-x, -y + radius).absarc(-x + radius, -y + radius, radius, Math.PI, Math.PI * 1.5, false);
  return shape;
}

const slab = (shape: Shape, thick: number) => new ExtrudeGeometry(shape, { depth: thick, bevelEnabled: false, curveSegments: 10 }).rotateX(-Math.PI / 2);

export class Card extends Actor {
  constructor() {
    super({ el: 24, span: 110, at: 4, top: 2 });
    this.solid = true;
    const { width, depth, thick, corner } = CARD;
    const card = new Mesh(slab(rounded(width, depth, corner), thick), plastic(0x17171a, { roughness: 0.42, clearcoat: 0.5, clearcoatRoughness: 0.3 }));
    const chip = new Mesh(slab(rounded(11.8, 9.2, 1.8), 0.05), new MeshStandardMaterial({ color: 0xd8d9de, metalness: 1, roughness: 0.32 }));
    chip.position.set(-width / 2 + 17, thick, -3);
    const mark = new Mesh(new PlaneGeometry(13, 13).rotateX(-Math.PI / 2), new MeshStandardMaterial({ color: 0xffffff, alphaMap: markTexture(), transparent: true, roughness: 0.4, polygonOffset: true, polygonOffsetFactor: -2 }));
    mark.position.set(width / 2 - 13, thick + 0.02, depth / 2 - 12.5);
    // 薄いので、影はほとんど出ない
    for (const part of [card, chip, mark]) part.userData.noShadow = true;
    this.body.add(card, chip, mark);
  }

  update(dt: number): boolean {
    return this.base(dt);
  }
}
