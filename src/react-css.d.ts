import 'react';

declare module 'react' {
  /** style に、CSS の変数（--x）も書けるようにする */
  interface CSSProperties {
    [name: `--${string}`]: string | number | undefined;
  }
}
