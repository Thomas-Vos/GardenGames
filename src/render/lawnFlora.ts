import * as THREE from 'three';
import { shadeShare } from './air';
import type { LawnMap, Rect } from './lawnMap';
import { quality } from './quality';
import { MOST_FEET, WORLD, finish } from './surface';
import { seededRandom } from './textures';
import { markLoose } from './things';

/** Wat er tussen het gras staat en ligt. Aantallen per vierkante meter; 0 is niets. */
export interface Flora {
  /** Plekken met klaver. */
  clover?: number;
  /** Groepjes madeliefjes. */
  daisies?: number;
  /** Losse blaadjes, het meest in de buurt van `trees`. */
  leaves?: number;
  trees?: readonly { x: number; z: number }[];
  /** Stukken waar extra blad ligt, ook op kale grond. */
  litter?: readonly (Rect & { count: number })[];
}

export const SHADE_GLSL = /* glsl */`
/** Hoeveel licht een dier overlaat, op zoveel keer zijn eigen breedte ervandaan. */
float lawnShade( float reach, float height ) {
  return 1.0 - 0.45 * ( 1.0 - smoothstep( 0.35, 1.35, reach ) ) * ( 1.0 - smoothstep( 0.05, 0.4, height ) );
}`;

type Triangle = readonly [number, number, number][];

/** Losse driehoeken met een kleur per hoek, uit platte lijsten. */
class Shape {
  private readonly points: number[] = [];
  private readonly colors: number[] = [];

  add(corners: Triangle, colors: readonly THREE.Color[]): this {
    corners.forEach((corner, i) => {
      this.points.push(...corner);
      const { r, g, b } = colors[i % colors.length]!;
      this.colors.push(r, g, b);
    });
    return this;
  }

  build(): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.points, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    geometry.computeVertexNormals();
    // Naar boven gebogen, zoals bij het gras: dan valt het licht er zacht op.
    const normal = geometry.attributes.normal!;
    const at = new THREE.Vector3();
    for (let i = 0; i < normal.count; i++) {
      at.fromBufferAttribute(normal, i);
      if (at.y < 0) at.negate();
      at.y += 0.6;
      at.normalize();
      normal.setXYZ(i, at.x, at.y, at.z);
    }
    return geometry;
  }
}

const color = (hex: string) => new THREE.Color(hex);
/** Draait een punt om de steel. */
const around = (x: number, y: number, z: number, turn: number): [number, number, number] => [x * Math.cos(turn) + z * Math.sin(turn), y, z * Math.cos(turn) - x * Math.sin(turn)];

/** Drie ronde blaadjes met een vouw en een lichte vlek. De onderkant van de steel is de oorsprong. */
function cloverShape(): THREE.BufferGeometry {
  const shape = new Shape();
  const [heart, pale, edge] = [color('#35581f'), color('#587f35'), color('#446f27')];
  const [high, size] = [0.034, 0.0125];
  for (let i = 0; i < 3; i++) {
    const turn = (i * Math.PI * 2) / 3;
    const outline = [[-0.36, 0.3, 0.1], [-0.46, 0.7, 0.16], [-0.24, 1, 0.12], [0, 0.88, 0.02], [0.24, 1, 0.12], [0.46, 0.7, 0.16], [0.36, 0.3, 0.1]] as const;
    const at = ([x, z, lift]: readonly [number, number, number]) => around(x * size, high + lift * size + z * size * 0.12, z * size, turn);
    const [base, middle] = [at([0, 0.04, 0]), at([0, 0.55, 0])];
    for (let k = 0; k < outline.length - 1; k++) shape.add([middle, at(outline[k]!), at(outline[k + 1]!)], [pale, edge, edge]);
    shape.add([base, at(outline[0]!), middle, base, middle, at(outline[6]!)], [heart, edge, pale, heart, pale, edge]);
  }
  shape.add([[-0.0006, 0, 0], [0.0006, 0, 0], [0, high, 0]], [heart]);
  return shape.build();
}

/** Een madeliefje: smalle witte blaadjes met een roze puntje, om een geel hartje. */
function daisyShape(): THREE.BufferGeometry {
  const shape = new Shape();
  const [white, tip, yellow, orange, green] = [color('#f3f1ea'), color('#efe2e4'), color('#e8b92e'), color('#c98d1c'), color('#5d7d3c')];
  const [high, reach] = [0.046, 0.0115];
  const petals = 17;
  for (let i = 0; i < petals; i++) {
    const turn = (i * Math.PI * 2) / petals;
    const lift = (i % 2) * 0.0008 + (i % 5) * 0.0003;
    const at = (x: number, y: number, z: number) => around(x, high + y + lift, z, turn);
    const [low, wide, end] = [0.0032, 0.0013, reach * (0.92 + (i % 3) * 0.05)];
    const [a, b, c, d, e] = [at(-0.0007, 0, low), at(0.0007, 0, low), at(-wide, 0.0014, reach * 0.62), at(wide, 0.0014, reach * 0.62), at(0, 0.0009, end)];
    shape.add([a, b, c, b, d, c], [white]).add([c, d, e], [white, white, tip]);
  }
  for (let i = 0; i < 8; i++) {
    const [from, to] = [(i * Math.PI) / 4, ((i + 1) * Math.PI) / 4];
    shape.add([[0, high + 0.0034, 0], around(0, high + 0.0008, 0.0039, from), around(0, high + 0.0008, 0.0039, to)], [yellow, orange, orange]);
  }
  shape.add([[-0.0009, 0, 0], [0.0009, 0, 0], [0.0007, high, 0], [-0.0009, 0, 0], [0.0007, high, 0], [-0.0007, high, 0]], [green]);
  return shape.build();
}

/** Een gevallen blad: ovaal met een punt, om de nerf gevouwen en aan de randen opgekruld. Wit, want elk blad krijgt zijn eigen kleur. */
function leafShape(): THREE.BufferGeometry {
  const shape = new Shape();
  const [vein, flesh, rim] = [color('#d8c8a8'), color('#ffffff'), color('#b9a78e')];
  const [length, wide] = [0.052, 0.017];
  const rows = [0, 0.2, 0.45, 0.72, 1].map((t) => ({ z: (t - 0.5) * length, half: wide * Math.sin(Math.PI * t ** 0.8) * (1 - 0.25 * t), arch: Math.sin(t * Math.PI) * 0.005 + t * t * 0.007 }));
  for (let i = 0; i < rows.length - 1; i++) {
    const [low, high] = [rows[i]!, rows[i + 1]!];
    for (const side of [-1, 1]) {
      const [a, b] = [[0, low.arch, low.z], [0, high.arch, high.z]] as [number, number, number][];
      const [c, d] = [[side * low.half, low.arch + low.half * 0.42, low.z], [side * high.half, high.arch + high.half * 0.3, high.z]] as [number, number, number][];
      shape.add([a!, c!, b!, b!, c!, d!], [vein, rim, vein, vein, rim, flesh]);
    }
  }
  shape.add([[-0.0008, rows[0]!.arch, rows[0]!.z], [0.0008, rows[0]!.arch, rows[0]!.z], [0.002, 0.004, rows[0]!.z - 0.017]], [vein]);
  return shape.build();
}

/** Laat bloemen en blaadjes meebuigen: plat en in de schaduw onder een dier, en zachtjes in de wind. */
function floraMaterial(through: string, sway: number): THREE.MeshStandardMaterial {
  return finish(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, side: THREE.DoubleSide }), {
    patches: 0.05,
    thin: true,
    outdoors: true,
    through,
    key: `gazonbloem ${sway}`,
    extend: (shader) => {
      shader.uniforms.lawnFeet = WORLD.feet;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>
          uniform float worldTime;
          uniform vec2 worldWind;
          uniform vec4 lawnFeet[ ${MOST_FEET} ];
          ${SHADE_GLSL}`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          #ifdef USE_INSTANCING
            vec3 foot = instanceMatrix[ 3 ].xyz;
            float pressed = 0.0, under = 1.0;
            for ( int i = 0; i < ${MOST_FEET}; i ++ ) {
              if ( lawnFeet[ i ].w <= 0.0 ) break;
              float reach = distance( foot.xz, lawnFeet[ i ].xz ) / lawnFeet[ i ].w, height = lawnFeet[ i ].y - foot.y;
              pressed = max( pressed, ( 1.0 - smoothstep( 0.5, 1.2, reach ) ) * ( 1.0 - smoothstep( 0.04, 0.16, height ) ) );
              under *= lawnShade( reach, height );
            }
            vColor.rgb *= under;
            transformed.y *= 1.0 - 0.75 * pressed;
            transformed.x += ${sway.toFixed(3)} * transformed.y * sin( worldTime * 2.1 + foot.x * 5.0 + foot.z * 3.0 ) * length( worldWind );
          #endif`);
      // De normaal wijst al omhoog, ook aan de onderkant.
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <opaque_fragment>', shadeShare('0.0'))
        .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize( vNormal );\nvec3 nonPerturbedNormal = normal;');
    },
  });
}

const FALLEN = ['#8a6a3a', '#a98442', '#7b5a36', '#b79a4e', '#7f8446', '#94713f'].map(color);

/** Strooit klaver, madeliefjes en blaadjes in groepjes over het gazon, zoals het in het echt ook groeit. */
export function scatterFlora(map: LawnMap, { clover = 0.09, daisies = 0.05, leaves = 0.25, trees = [], litter = [] }: Flora, seed: number): THREE.InstancedMesh[] {
  const random = seededRandom(seed * 7 + 3);
  const { minX, maxX, minZ, maxZ } = map.bounds;
  const area = (maxX - minX) * (maxZ - minZ);
  const { detail } = quality();
  const spot = () => [minX + random() * (maxX - minX), minZ + random() * (maxZ - minZ)] as const;
  const place = new THREE.Object3D();
  const made: THREE.InstancedMesh[] = [];

  const plant = (geometry: THREE.BufferGeometry, material: THREE.Material, places: readonly { x: number; z: number; lift: number; size: number; tilt: number }[], tones: () => THREE.Color, why: 'grass' | 'leaves') => {
    if (places.length === 0) return;
    const mesh = markLoose(new THREE.InstancedMesh(geometry, material, places.length), why);
    places.forEach(({ x, z, lift, size, tilt }, i) => {
      place.position.set(x, map.floorAt(x, z) + lift, z);
      place.rotation.set((random() - 0.5) * tilt, random() * Math.PI * 2, (random() - 0.5) * tilt);
      place.scale.setScalar(size);
      place.updateMatrix();
      mesh.setMatrixAt(i, place.matrix);
      mesh.setColorAt(i, tones());
    });
    mesh.receiveShadow = true;
    made.push(mesh);
  };
  /** Groepjes: in het midden dicht op elkaar, naar buiten toe ijler. */
  const groups = (count: number, spread: readonly [number, number], most: number, needs: number) => Array.from({ length: Math.round(count) }, () => {
    const [x, z] = spot();
    const wide = spread[0] + random() * (spread[1] - spread[0]);
    return Array.from({ length: Math.round(most * detail * (0.35 + 0.65 * random())) }, () => {
      const [turn, off] = [random() * Math.PI * 2, wide * random() ** 0.8];
      return { x: x + Math.sin(turn) * off, z: z + Math.cos(turn) * off * 0.8 };
    }).filter((at) => map.densityAt(at.x, at.z) > needs && map.heightAt(at.x, at.z) < 0.055);
  }).flat();
  const shade = new THREE.Color();
  const lighter = (low: number, high: number) => () => shade.setScalar(low + random() * (high - low));

  plant(cloverShape(), floraMaterial('#2c4a10', 0.05), groups(area * clover, [0.22, 0.6], 130, 0.5)
    .map((at) => ({ ...at, lift: 0, size: (0.75 + random() * 0.55) * Math.min(1.25, map.heightAt(at.x, at.z) / 0.034), tilt: 0.5 })), lighter(0.72, 1.12), 'grass');
  plant(daisyShape(), floraMaterial('#8a8460', 0.12), groups(area * daisies, [0.2, 0.75], 15, 0.5)
    .map((at) => ({ ...at, lift: 0, size: 0.8 + random() * 0.45, tilt: 0.6 })), lighter(0.9, 1.02), 'grass');
  const drop = (): readonly [number, number] => {
    const tree = random() < 0.75 ? trees[Math.floor(random() * trees.length)] : undefined;
    if (!tree) return spot();
    const [turn, off] = [random() * Math.PI * 2, 0.3 + 2.4 * random() ** 0.7];
    return [tree.x + Math.sin(turn) * off, tree.z + Math.cos(turn) * off];
  };
  const few = 0.4 + 0.6 * detail;
  const blown = litter.flatMap(({ count, ...rect }) => Array.from({ length: Math.round(count * few) }, () => [rect.minX + random() * (rect.maxX - rect.minX), rect.minZ + random() * (rect.maxZ - rect.minZ)] as const));
  plant(leafShape(), floraMaterial('#4a3a1c', 0), [...Array.from({ length: Math.round(area * leaves * few) }, drop), ...blown]
    .filter(([x, z]) => map.densityAt(x, z) > 0.05)
    .map(([x, z]) => {
      // Een blad blijft op de punten van het gras liggen, en ligt op kale grond gewoon op de aarde.
      const thick = Math.min(1, map.densityAt(x, z) * 1.5);
      return { x, z, lift: 0.004 + thick * Math.min(0.026, map.heightAt(x, z) * 0.6), size: 0.7 + random() * 0.6, tilt: 0.25 + 0.75 * thick };
    }), () => shade.copy(FALLEN[Math.floor(random() * FALLEN.length)]!).multiplyScalar(0.8 + random() * 0.4), 'leaves');
  return made;
}
