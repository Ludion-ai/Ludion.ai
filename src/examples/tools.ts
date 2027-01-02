// 置き場の例（more.ts）に渡す道具。名前は、もとの module の名前。例の側が、2つ目の three.js を持ちこまないようにする。

import {
  BufferAttribute,
  BufferGeometry,
  CatmullRomCurve3,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  LatheGeometry,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  ShaderMaterial,
  SphereGeometry,
  TorusGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { storedShape } from '../room/shapes';
import { Actor } from '../room/stage/actor';
import { readShape } from '../room/stage/file';
import { markTexture } from '../room/stage/mark';
import { ghost, plastic, real, veil } from '../room/stage/materials';
import { clamp, Spring } from '../room/stage/spring';

export const TOOLS = {
  three: {
    BufferAttribute,
    BufferGeometry,
    CatmullRomCurve3,
    CircleGeometry,
    Color,
    CylinderGeometry,
    DoubleSide,
    Float32BufferAttribute,
    Group,
    LatheGeometry,
    Mesh,
    MeshPhysicalMaterial,
    MeshStandardMaterial,
    PlaneGeometry,
    ShaderMaterial,
    SphereGeometry,
    TorusGeometry,
    TubeGeometry,
    Vector2,
    Vector3,
  },
  'three/examples/jsm/geometries/RoundedBoxGeometry.js': { RoundedBoxGeometry },
  shapes: { storedShape },
  'stage/actor': { Actor },
  'stage/file': { readShape },
  'stage/mark': { markTexture },
  'stage/materials': { ghost, plastic, real, veil },
  'stage/spring': { clamp, Spring },
} as const;

export type Tools = typeof TOOLS;
