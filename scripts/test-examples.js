// テストの「まだ公開していない例」（src/examples/more.ts）。本物は、このリポジトリに置かない。
// 幅を変えられる、ただの箱。足りない答えと、つまみを通る道を確かめる。

const WIDTH = 60;

export default (tools) => {
  const { Mesh } = tools.three;
  const { RoundedBoxGeometry } = tools['three/examples/jsm/geometries/RoundedBoxGeometry.js'];
  const { Actor } = tools['stage/actor'];
  const { ghost, plastic, real, veil } = tools['stage/materials'];

  class TestBox extends Actor {
    constructor() {
      super({ el: 24, span: 100, at: 14, top: 30 });
      const shape = new RoundedBoxGeometry(WIDTH, 30, 40, 4, 6).translate(0, 15, 0);
      this.hard = new Mesh(shape, real(plastic(0xffffff), this.uniforms));
      this.soft = veil(shape, ghost(this.uniforms));
      this.body.add(this.hard, this.soft);
    }

    fit(width) {
      for (const one of [this.hard, this.soft]) one.scale.x = (width || WIDTH) / WIDTH;
    }

    update(dt) {
      const live = this.base(dt);
      this.hard.visible = this.solid || this.mixed;
      this.soft.visible = !this.solid || this.mixed;
      return live;
    }
  }

  const shape = { key: 'test-box', load: async () => new TestBox() };
  const words = 'とにかく小さい、ためしの箱';
  return {
    ideas: { ja: [{ words, shape }], en: [{ words: 'The smallest test box possible', shape }] },
    kinds: {
      testBox: {
        words,
        name: 'ためしの箱',
        line: '6 × 4 × 3 cm。動きません。',
        match: /ためし/,
        price: 14800,
        maker: '見本さん',
        path: `/requests/${'7'.repeat(32)}`,
        shape,
        size: [WIDTH, 40, 30],
        ruler: { from: 50, to: WIDTH, step: 1, pitch: 9, label: '横の幅', show: (value) => `${(value / 10).toFixed(1)} cm`, goal: '作れる' },
        lack: (value) => ({ big: `${WIDTH - Math.round(value)} mm 足りません。`, sub: '中の物が、入りきりません。' }),
        facts: [['大きさ', '6 × 4 × 3 cm']],
        sure: 'ためしの、確かめたこと。',
        notYet: 'ためしの、まだのこと。',
        talk: ['夜にして'],
        change: ['黒くして', 'もっと小さく'],
        commands: [],
      },
    },
  };
};
