// 届く箱。白い、ふたの深い箱。ふたを持ち上げると、低い台の上に物がいる。

import { BufferGeometry, Group, type Material, Mesh, MeshStandardMaterial, PlaneGeometry } from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { Actor } from './actor';
import { markTexture } from './mark';
import { plastic } from './materials';
import { Spring } from './spring';

/** 大きさ（幅、奥行き、高さ。mm） */
export type Size = readonly [number, number, number];

const TRAY = 5;

/** 台より下は、見せない（台が沈んで消えるため） */
function onlyAbove<T extends Material>(material: T): T {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying float vY;').replace('#include <project_vertex>', '#include <project_vertex>\nvY = (modelMatrix * vec4(transformed, 1.)).y;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vY;').replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (vY < 0.) discard;');
  };
  return material;
}

export class Box extends Actor {
  /** ふたの高さ（mm） */
  readonly lift = new Spring(0, 70, 15);
  /** 台の沈み（0〜1） */
  readonly sink = new Spring(0, 30, 11);
  private readonly lid = new Group();
  private readonly shell: Mesh;
  private readonly tray: Mesh;
  private readonly mark: Mesh;
  private width = 60;
  private height = 60;
  private depth = 60;

  constructor() {
    super({ el: 13, span: 130, at: 40, yaw: -0.42, top: 90 });
    this.solid = true;
    const paper = plastic(0xededee, { roughness: 0.62, clearcoat: 0.12, clearcoatRoughness: 0.5, emissive: 0xffffff, emissiveIntensity: 0.13 });
    this.shell = new Mesh(new BufferGeometry(), paper);
    this.tray = new Mesh(new BufferGeometry(), onlyAbove(plastic(0xdededf, { roughness: 0.7, clearcoat: 0 })));
    this.mark = new Mesh(new PlaneGeometry(1, 1), new MeshStandardMaterial({ color: 0xa9a9ae, alphaMap: markTexture(), transparent: true, roughness: 0.35, metalness: 0.2, polygonOffset: true, polygonOffsetFactor: -2 }));
    this.mark.userData.noShadow = true;
    this.lid.add(this.shell, this.mark);
    this.body.add(this.tray, this.lid);
    this.hold([52, 52, 44]);
  }

  /** 中に入る物の大きさに合わせる */
  hold([width, depth, height]: Size): void {
    this.width = width + 12;
    this.depth = depth + 12;
    this.height = height + 10;
    this.shell.geometry.dispose();
    this.shell.geometry = new RoundedBoxGeometry(this.width, this.height, this.depth, 5, 2.6);
    this.shell.position.y = this.height / 2 + 1.6;
    this.tray.geometry.dispose();
    this.tray.geometry = new RoundedBoxGeometry(this.width - 1.2, TRAY, this.depth - 1.2, 4, 1.4);
    const size = Math.min(this.width, this.height) * 0.26;
    this.mark.scale.set(size, size, 1);
    this.mark.position.set(0, this.height / 2 + 1.6, this.depth / 2 + 0.06);
  }

  override framing() {
    return { el: 13, span: Math.hypot(this.width, this.depth) * 1.3, at: this.height * 0.5 };
  }

  /** 閉じた箱に戻す */
  close(): void {
    this.lift.set(0, true);
    this.sink.set(0, true);
    this.yaw.set(this.view.yaw, true);
    this.group.position.set(0, 0, 0);
    this.group.visible = true;
  }

  /** 台の、今の高さ（物は、この上に立つ） */
  get floor(): number {
    return TRAY * (1 - this.sink.x);
  }

  update(dt: number): boolean {
    let live = this.base(dt);
    for (const spring of [this.lift, this.sink]) {
      if (spring.busy) live = true;
      spring.step(dt);
    }
    this.lid.position.y = Math.max(0, this.lift.x);
    this.tray.position.y = TRAY / 2 - (TRAY + 0.4) * this.sink.x;
    this.tray.visible = this.sink.x < 0.999;
    return live;
  }
}
