// まだ形のない考え。ゆっくり揺れる、透けたしずく。1つの考えごとに、揺れ方が少し違う。

import { Mesh, SphereGeometry, Vector3 } from 'three';
import { Actor } from './actor';
import { ghost, plastic, real } from './materials';

const WAVE = 'transformed += normal * (sin(position.x * uWave.x + uTime * 1.5) + sin(position.y * uWave.y + uTime * 1.15) + sin(position.z * uWave.z + uTime * 1.8)) * 2.5;';

/** 文字から、いつも同じ3つの数（0〜1）を作る */
function seedOf(text: string): [number, number, number] {
  let hash = 2166136261;
  for (const letter of text) hash = Math.imul(hash ^ (letter.codePointAt(0) ?? 0), 16777619) >>> 0;
  return [(hash & 1023) / 1023, ((hash >>> 10) & 1023) / 1023, ((hash >>> 20) & 1023) / 1023];
}

export class Blob extends Actor {
  private readonly film: Mesh;
  private readonly skin: Mesh;
  private readonly wave = new Vector3(0.085, 0.1, 0.095);
  private readonly waveTo = this.wave.clone();
  private readonly shape = new Vector3(1, 1, 1);
  private readonly shapeTo = this.shape.clone();

  constructor() {
    super({ el: 11, span: 112, at: 34, top: 74 });
    this.uniforms.uWave = { value: this.wave };
    const sphere = new SphereGeometry(30, 96, 64);
    this.film = new Mesh(sphere, ghost(this.uniforms, { head: 'uniform vec3 uWave;', deform: WAVE }));
    this.skin = new Mesh(sphere, real(plastic(0xe6e6e8), this.uniforms, { head: 'uniform vec3 uWave; uniform float uTime;', deform: WAVE }));
    for (const mesh of [this.film, this.skin]) mesh.position.y = 36;
    this.body.add(this.film, this.skin);
  }

  /** その言葉の形になる。jump なら、すぐに */
  become(words: string, jump = false): void {
    const [a, b, c] = seedOf(words);
    this.waveTo.set(0.065 + a * 0.05, 0.075 + b * 0.05, 0.07 + c * 0.05);
    this.shapeTo.set(0.94 + b * 0.1, 0.92 + c * 0.12, 0.94 + a * 0.1);
    if (!jump) return;
    this.wave.copy(this.waveTo);
    this.shape.copy(this.shapeTo);
  }

  update(dt: number): boolean {
    this.base(dt);
    const near = 1 - Math.exp(-dt * 2.4);
    this.wave.lerp(this.waveTo, near);
    this.shape.lerp(this.shapeTo, near);
    this.film.visible = !this.solid || this.mixed;
    this.skin.visible = this.solid || this.mixed;
    for (const mesh of [this.film, this.skin]) mesh.scale.copy(this.shape);
    return true;
  }
}
