// 台に落ちる、やわらかい影。真下から見た高さを1枚の絵にし、ぼかして台に敷く。

import {
  CustomBlending,
  DoubleSide,
  HalfFloatType,
  MaxEquation,
  Mesh,
  NoBlending,
  type Object3D,
  OneFactor,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  Vector2,
  type WebGLRenderer,
  WebGLRenderTarget,
} from 'three';

/** これより高い所は、影を落とさない（mm） */
const REACH = 90;
/** ぼかす幅（mm）。2回に分けて、むらを消す */
const BLURS = [1.5, 0.62];

const isHidden = (object: Object3D, plane: Mesh): boolean => object instanceof Mesh && object.visible && (object === plane || Boolean(object.userData.noShadow));

export class ContactShadow {
  readonly plane: Mesh<PlaneGeometry, ShaderMaterial>;
  private readonly width: number;
  private readonly depth: number;
  private readonly front: WebGLRenderTarget;
  private readonly back: WebGLRenderTarget;
  private readonly below: OrthographicCamera;
  private readonly height: ShaderMaterial;
  private readonly blur: Mesh<PlaneGeometry, ShaderMaterial>;
  private readonly blurScene = new Scene();
  private readonly blurCamera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);

  /** width、depth：影を受ける台の大きさ（mm）。detail：1mm あたりの点の数 */
  constructor(width: number, depth: number, detail: number) {
    this.width = width;
    this.depth = depth;
    const options = { generateMipmaps: false, type: HalfFloatType };
    this.front = new WebGLRenderTarget(1, 1, options);
    this.back = new WebGLRenderTarget(1, 1, options);
    this.detail = detail;
    this.below = new OrthographicCamera(-width / 2, width / 2, depth / 2, -depth / 2, 0, REACH);
    this.below.rotation.x = Math.PI / 2;
    this.below.position.y = -0.2;
    this.below.updateMatrixWorld();
    this.plane = new Mesh(
      new PlaneGeometry(width, depth).rotateX(-Math.PI / 2),
      new ShaderMaterial({
        uniforms: { t: { value: this.front.texture }, k: { value: 1 } },
        transparent: true,
        depthWrite: false,
        vertexShader: 'varying vec2 u; void main() { u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
        fragmentShader: `uniform sampler2D t; uniform float k; varying vec2 u;
          void main() {
            vec2 e = smoothstep(vec2(0.), vec2(.12), u) * smoothstep(vec2(1.), vec2(.88), u);
            float a = texture2D(t, vec2(u.x, 1. - u.y)).a;
            gl_FragColor = vec4(.055, .055, .065, clamp(a, 0., 1.) * k * e.x * e.y);
          }`,
      }),
    );
    this.plane.renderOrder = -1;
    this.height = new ShaderMaterial({
      side: DoubleSide,
      depthTest: false,
      depthWrite: false,
      blending: CustomBlending,
      blendEquation: MaxEquation,
      blendSrc: OneFactor,
      blendDst: OneFactor,
      vertexShader: 'varying float y; void main() { vec4 w = modelMatrix * vec4(position, 1.); y = w.y; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: 'varying float y; void main() { if (y < -.02) discard; float n = clamp(1. - y / 80., 0., 1.); gl_FragColor = vec4(0., 0., 0., .17 * n * n + .40 * exp(-max(y, 0.) / 2.6)); }',
    });
    this.blur = new Mesh(
      new PlaneGeometry(2, 2),
      new ShaderMaterial({
        uniforms: { t: { value: null }, d: { value: new Vector2() } },
        depthTest: false,
        blending: NoBlending,
        vertexShader: 'varying vec2 u; void main() { u = uv; gl_Position = vec4(position.xy, 0., 1.); }',
        fragmentShader: `uniform sampler2D t; uniform vec2 d; varying vec2 u;
          void main() {
            float s = 0., w = 0.;
            for (int i = -8; i <= 8; i++) { float g = exp(-float(i * i) / 26.); s += texture2D(t, u + d * float(i)).a * g; w += g; }
            gl_FragColor = vec4(0., 0., 0., s / w);
          }`,
      }),
    );
    this.blurScene.add(this.blur);
  }

  set detail(value: number) {
    for (const target of [this.front, this.back]) target.setSize(Math.round(this.width * value), Math.round(this.depth * value));
  }

  /** 影の濃さ（0〜1） */
  set strength(value: number) {
    this.plane.material.uniforms.k.value = value;
  }

  render(renderer: WebGLRenderer, scene: Scene): void {
    const hidden: Object3D[] = [];
    scene.traverse((object) => {
      if (isHidden(object, this.plane)) hidden.push(object);
    });
    for (const object of hidden) object.visible = false;
    const target = renderer.getRenderTarget();
    scene.overrideMaterial = this.height;
    renderer.setRenderTarget(this.front);
    renderer.setClearColor(0, 0);
    renderer.clear();
    renderer.render(scene, this.below);
    scene.overrideMaterial = null;
    for (const object of hidden) object.visible = true;
    const pass = (from: WebGLRenderTarget, to: WebGLRenderTarget, x: number, y: number) => {
      const { uniforms } = this.blur.material;
      uniforms.t.value = from.texture;
      (uniforms.d.value as Vector2).set(x, y);
      renderer.setRenderTarget(to);
      renderer.render(this.blurScene, this.blurCamera);
    };
    for (const width of BLURS) {
      pass(this.front, this.back, width / this.width, 0);
      pass(this.back, this.front, 0, width / this.depth);
    }
    renderer.setRenderTarget(target);
  }
}
