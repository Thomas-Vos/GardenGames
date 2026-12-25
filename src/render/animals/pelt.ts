import * as THREE from 'three';
import { Bones } from '../bones';
import { ABOVE_SHADOW } from '../groundShadow';
import type { Cast, Point } from './clay';
import { atOnce, pour, type Steps } from './steps';

/** Hoe de huid er op één plek uitziet. */
export interface Look {
  color: THREE.Color;
  /** Boven nul krijgt deze plek de tweede kleur van het materiaal. In meters tot de grens, dan is de grens haarscherp. */
  mark?: number;
  /** Hoe dun de huid is: door 1 schijnt de zon heen, zoals bij een oor. */
  thin?: number;
  /** Hoe nat kale huid glimt, van 0 tot 1, zoals een neus. */
  wet?: number;
  /** Lengte van het haar, in meters. */
  fur?: number;
  /** De kant op waar het haar ligt. Langer is platter; 0 staat rechtop. */
  comb?: Point;
  /** Twee vrije getallen voor de shader van één diersoort. */
  uv?: readonly [number, number];
}

/** Wat een kleurfunctie over een plek weet. */
export interface Spot {
  x: number;
  y: number;
  z: number;
  normal: Point;
  /** Hoeveel elk gewricht hier trekt. */
  pull(bone: number): number;
}

const NAMES = ['position', 'normal', 'color', 'uv', 'extra', 'fur', 'skinIndex', 'skinWeight'] as const;
const SIZES = { position: 3, normal: 3, color: 3, uv: 2, extra: 2, fur: 4, skinIndex: 4, skinWeight: 4 } as const;

/**
 * De hele huid van een dier, met alles wat de shaders erover moeten weten. De driehoeken zitten in lagen:
 * de huid zelf tekent ze allemaal, en elke vacht tekent alleen zijn eigen laag.
 */
export class Pelt {
  private readonly data = Object.fromEntries(NAMES.map((name) => [name, [] as number[]])) as Record<(typeof NAMES)[number], number[]>;
  private readonly layers = new Map<string, number[]>();
  private built: Record<string, THREE.BufferAttribute> | null = null;

  /** Voegt een punt toe en geeft zijn nummer terug. */
  point(at: Point, normal: Point, look: Look, bones: readonly number[], weights: readonly number[], uv: readonly [number, number] = look.uv ?? [0, 0]): number {
    const { data } = this;
    const { color, mark = -1, thin = 0, wet = 0, fur = 0, comb = [0, 0, 0] } = look;
    data.position.push(...at);
    data.normal.push(...normal);
    data.color.push(color.r, color.g, color.b);
    data.uv.push(...uv);
    data.extra.push(mark, thin - wet);
    // Haar ligt langs de huid, nooit erin.
    const into = comb[0] * normal[0] + comb[1] * normal[1] + comb[2] * normal[2];
    data.fur.push(comb[0] - normal[0] * into, comb[1] - normal[1] * into, comb[2] - normal[2] * into, fur);
    for (let i = 0; i < 4; i++) {
      data.skinIndex.push(bones[i] ?? 0);
      data.skinWeight.push(weights[i] ?? 0);
    }
    return data.position.length / 3 - 1;
  }

  triangle(layer: string, corners: readonly number[]): void {
    let list = this.layers.get(layer);
    if (!list) this.layers.set(layer, (list = []));
    for (const corner of corners) list.push(corner);
  }

  /** Een geboetseerd stuk. */
  cast(layer: string, cast: Cast, look: (spot: Spot) => Look): void {
    atOnce(this.castSteps(layer, cast, look));
  }

  *castSteps(layer: string, { positions, normals, index, bones, weights }: Cast, look: (spot: Spot) => Look): Steps<void> {
    const start = this.data.position.length / 3;
    for (let i = 0; i * 3 < positions.length; i++) {
      const [x, y, z] = [positions[i * 3]!, positions[i * 3 + 1]!, positions[i * 3 + 2]!];
      const normal: Point = [normals[i * 3]!, normals[i * 3 + 1]!, normals[i * 3 + 2]!];
      const pull = (bone: number) => {
        let sum = 0;
        for (let j = i * 4; j < i * 4 + 4; j++) if (bones[j] === bone) sum += weights[j]!;
        return sum;
      };
      this.point([x, y, z], normal, look({ x, y, z, normal, pull }), bones.slice(i * 4, i * 4 + 4), weights.slice(i * 4, i * 4 + 4));
      if (i % 64 === 0) yield;
    }
    this.triangle(layer, index.map((corner) => corner + start));
  }

  /**
   * Een vel van `columns` bij `rows` vakjes, zoals een oor of een vlies. `make` krijgt (u, v) van 0 tot 1 en geeft de plek.
   * De voorkant is waar u naar rechts en v omhoog loopt.
   */
  sheet(layer: string, columns: number, rows: number, make: (u: number, v: number) => Point, dress: (u: number, v: number, normal: Point) => { look: Look; bones: readonly number[]; weights: readonly number[] }): void {
    const start = this.data.position.length / 3;
    const [along, across, out] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    const small = 1e-3;
    for (let row = 0; row <= rows; row++) for (let column = 0; column <= columns; column++) {
      const [u, v] = [column / columns, row / rows];
      along.set(...make(Math.min(1, u + small), v)).sub(out.set(...make(Math.max(0, u - small), v)));
      across.set(...make(u, Math.min(1, v + small))).sub(out.set(...make(u, Math.max(0, v - small))));
      out.crossVectors(along, across).normalize();
      const normal: Point = [out.x, out.y, out.z];
      const { look, bones, weights } = dress(u, v, normal);
      this.point(make(u, v), normal, look, bones, weights, look.uv ?? [u, v]);
    }
    const width = columns + 1;
    for (let row = 0; row < rows; row++) for (let column = 0; column < columns; column++) {
      const a = start + row * width + column;
      this.triangle(layer, [a, a + 1, a + width + 1, a, a + width + 1, a + width]);
    }
  }

  /** Een sliert van `from` langs de punten, die spits toeloopt: een snorhaar, een nagel. */
  spike(layer: string, points: readonly Point[], radius: number, look: Look, bones: readonly number[], weights: readonly number[], sides = 3): void {
    const place = points.map((p) => new THREE.Vector3(...p));
    const last = place.length - 1;
    let before: number[] | null = null;
    for (let i = 0; i <= last; i++) {
      const along = place[Math.min(last, i + 1)]!.clone().sub(place[Math.max(0, i - 1)]!).normalize();
      const side = new THREE.Vector3(0, 1, 0).cross(along);
      if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
      side.normalize();
      const up = along.clone().cross(side);
      const thick = radius * (1 - i / last) ** 0.7;
      const ring = i === last ? 1 : sides;
      const now: number[] = [];
      for (let s = 0; s < ring; s++) {
        const angle = (s / sides) * Math.PI * 2;
        const normal = side.clone().multiplyScalar(Math.cos(angle)).addScaledVector(up, Math.sin(angle));
        const at = place[i]!.clone().addScaledVector(normal, thick);
        now.push(this.point([at.x, at.y, at.z], [normal.x, normal.y, normal.z], look, bones, weights));
      }
      if (before) for (let s = 0; s < sides; s++) {
        const [a, b] = [before[s]!, before[(s + 1) % sides]!];
        if (ring === 1) this.triangle(layer, [a, b, now[0]!]);
        else this.triangle(layer, [a, b, now[(s + 1) % sides]!, a, now[(s + 1) % sides]!, now[s]!]);
      }
      before = now;
    }
  }

  /** Alle punten groter of kleiner, vanaf de grond gezien. */
  scale(factor: number): this {
    for (const name of ['position', 'extra'] as const) this.data[name].forEach((value, i, all) => (all[i] = value * (name === 'extra' && i % 2 ? 1 : factor)));
    this.data.fur.forEach((value, i, all) => { if (i % 4 === 3) all[i] = value * factor; });
    return this;
  }

  private *attributes(): Steps<Record<string, THREE.BufferAttribute>> {
    if (this.built) return this.built;
    const built: Record<string, THREE.BufferAttribute> = {};
    for (const name of NAMES) {
      const values = this.data[name];
      built[name] = new THREE.BufferAttribute(yield* pour(name === 'skinIndex' ? new Uint8Array(values.length) : new Float32Array(values.length), values), SIZES[name]);
    }
    return (this.built = built);
  }

  /** Deze lagen als vorm. Alle vormen van één huid delen hun punten op de videokaart. Met `shells` wordt het een vacht van zoveel laagjes. */
  shape(layers?: readonly string[], shells?: number): THREE.BufferGeometry {
    return atOnce(this.shapeSteps(layers, shells));
  }

  *shapeSteps(layers: readonly string[] = [...this.layers.keys()], shells?: number): Steps<THREE.BufferGeometry> {
    const shape = shells === undefined ? new THREE.BufferGeometry() : new THREE.InstancedBufferGeometry();
    if (shape instanceof THREE.InstancedBufferGeometry) shape.instanceCount = shells!;
    for (const [name, attribute] of Object.entries(yield* this.attributes())) shape.setAttribute(name, attribute);
    // Op kale huid hoeft geen vacht.
    const { fur } = this.data;
    const isHairy = (corner: number) => shells === undefined || fur[corner * 4 + 3]! > 0.0005;
    const index: number[] = [];
    for (const layer of layers) {
      const corners = this.layers.get(layer) ?? [];
      for (let i = 0; i < corners.length; i += 3) {
        const a = corners[i]!, b = corners[i + 1]!, c = corners[i + 2]!;
        if (isHairy(a) || isHairy(b) || isHairy(c)) index.push(a, b, c);
      }
      yield;
    }
    shape.setIndex(new THREE.BufferAttribute(yield* pour(new Uint16Array(index.length), index), 1));
    shape.computeBoundingSphere();
    yield;
    shape.computeBoundingBox();
    return shape;
  }
}

/** Zoveel ruimer dan stilstaand kijken we of een dier in beeld is: een sprong of een zwaaiend oor hoort er ook bij. */
const ROOM = 1.5;

/** Zoveel punten van een vorm zijn genoeg om te weten hoe een omgevallen dier ligt. */
const ENOUGH = 400;

function outlineOf(shape: THREE.BufferGeometry): Float32Array {
  // Een vacht heeft dezelfde punten als de huid eronder.
  if (shape instanceof THREE.InstancedBufferGeometry) return new Float32Array(0);
  const at = shape.attributes.position!;
  const step = Math.ceil(at.count / ENOUGH);
  return new Float32Array(Array.from({ length: Math.ceil(at.count / step) }, (_, i) => [at.getX(i * step), at.getY(i * step), at.getZ(i * step)]).flat());
}

/** Een laag om te tekenen: de huid zelf, of een vacht van laagjes. */
export interface Layer {
  shape: THREE.BufferGeometry;
  material: THREE.Material;
}

/** Hangt een huid met alles erop aan gewrichten. */
export function dress(layers: readonly Layer[], skeleton: THREE.Skeleton): THREE.Object3D {
  const whole = new THREE.Object3D();
  for (const { shape, material } of layers) {
    shape.userData.outline ??= outlineOf(shape);
    const mesh = new THREE.SkinnedMesh(shape, material);
    mesh.bind(skeleton, new THREE.Matrix4());
    // Anders rekent Three.js bij elk nieuw dier alle punten na.
    const { center, radius } = shape.boundingSphere!;
    mesh.boundingSphere = new THREE.Sphere(center.clone(), radius * ROOM);
    mesh.boundingBox = shape.boundingBox!.clone();
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.renderOrder = ABOVE_SHADOW;
    if (shape instanceof THREE.InstancedBufferGeometry) {
      // De huid eronder geeft al schaduw. De laagjes van de vacht slaan we daar over.
      const { instanceCount } = shape;
      mesh.onBeforeShadow = () => { shape.instanceCount = 0; };
      mesh.onAfterShadow = () => { shape.instanceCount = instanceCount; };
    }
    whole.add(mesh);
  }
  return whole;
}

/** Een skelet van gewone draaipunten. `inverses` is hoe ze in rust staan: gelijk voor elk dier van dezelfde soort. */
export function skeletonOf(root: THREE.Object3D, joints: readonly THREE.Object3D[], inverses: THREE.Matrix4[]): THREE.Skeleton {
  if (inverses.length === 0) {
    root.updateMatrixWorld(true);
    inverses.push(...joints.map(({ matrixWorld }) => matrixWorld.clone().invert()));
  }
  // Three.js vraagt om botten, maar gebruikt er alleen de plek in de wereld van.
  return new Bones(joints as unknown as THREE.Bone[], inverses);
}
