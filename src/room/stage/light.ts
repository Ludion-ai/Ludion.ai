// 光。撮影の部屋（白い天井、左上の大きな布、右の細い光、後ろの光）を、コードで作る。絵のファイルは使わない。

import { BackSide, Color, DoubleSide, Mesh, MeshBasicMaterial, PlaneGeometry, PMREMGenerator, Scene, ShaderMaterial, SphereGeometry, type Texture, type WebGLRenderer } from 'three';

export function studioLight(renderer: WebGLRenderer): Texture {
  const scene = new Scene();
  scene.add(
    new Mesh(
      new SphereGeometry(40, 48, 24),
      new ShaderMaterial({
        side: BackSide,
        vertexShader: 'varying vec3 p; void main() { p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
        // 上は白い天井、地平線は少し暗く（白い物のふちを立てる）、下は白い台の照り返し
        fragmentShader: `varying vec3 p;
          void main() {
            vec3 d = normalize(p); float y = d.y;
            float v = mix(.34, .98, smoothstep(.02, .75, y)); v = mix(v, .80, smoothstep(-.02, -.35, y));
            v *= 1. - .55 * smoothstep(.55, 1., abs(d.x)) * (1. - smoothstep(.0, .6, abs(y)));
            gl_FragColor = vec4(vec3(v) * vec3(1., 1., 1.012), 1.);
          }`,
      }),
    ),
  );
  const panel = (width: number, height: number, power: number, x: number, y: number, z: number) => {
    const mesh = new Mesh(new PlaneGeometry(width, height), new MeshBasicMaterial({ color: new Color(power, power, power), side: DoubleSide }));
    mesh.position.set(x, y, z);
    mesh.lookAt(0, 0, 0);
    scene.add(mesh);
  };
  panel(16, 12, 5.2, -6, 21, 6);
  panel(5, 18, 3.6, 22, 9, 8);
  panel(22, 3, 2.6, 0, 9, -22);
  const generator = new PMREMGenerator(renderer);
  const { texture } = generator.fromScene(scene, 0.012);
  generator.dispose();
  return texture;
}
