import { CanvasTexture, type Texture } from 'three';
import { MARK_PATH } from '../../components/LudionMark';

let texture: Texture | null = null;

/** Ludion の印を、1枚の絵に（箱のふたに使う）。 */
export function markTexture(): Texture {
  if (texture) return texture;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const paint = canvas.getContext('2d');
  if (paint) {
    paint.fillStyle = '#000';
    paint.fillRect(0, 0, 512, 512);
    paint.scale(16, 16);
    paint.strokeStyle = '#fff';
    paint.lineWidth = 3.4;
    paint.stroke(new Path2D(MARK_PATH));
  }
  texture = new CanvasTexture(canvas);
  texture.anisotropy = 8;
  return texture;
}
