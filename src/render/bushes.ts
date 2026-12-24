import * as THREE from 'three';
import { coreMaterial, leafMaterial, scatter, sprig, withShadow, type Spot, type SprigShape } from './foliage';
import { BLOOMS, onBall, toward, vary, type BloomKind } from './flowers';
import { inMetres } from './metric';
import { quality } from './quality';
import { seededRandom } from './textures';
import { markLoose } from './loose';

/** Struiken: een donkere kern waar je tegenaan botst, met daaromheen los blad en bloemen. */
export type ShrubKind = 'buxus' | 'hortensia' | 'roos' | 'laurier' | 'struik';

interface Shrub {
  sprig: Omit<SprigShape, 'seed'>;
  /** Afstand tussen de twijgjes. */
  every: number;
  /** Hoe grillig de omtrek is: 0 is strak geknipt. */
  wild: number;
  tint?: readonly [number, number, number];
  bloom?: BloomKind;
  /** Bloemen per vierkante meter. */
  blooms?: number;
}

const SHRUBS: Record<ShrubKind, Shrub> = {
  buxus: { sprig: { leaf: 'buxus', leaves: 11, twig: 0.052, leafLength: 0.024, leafWidth: 0.014, paired: true, open: 1.1, soft: 0.5, droop: 0.2 }, every: 0.048, wild: 0.12 },
  hortensia: { sprig: { leaf: 'hortensia', leaves: 7, twig: 0.08, leafLength: 0.1, leafWidth: 0.068, paired: true, open: 1.35, soft: 0.35, rows: 2, droop: 0.8 }, every: 0.083, wild: 0.6, bloom: 'hortensia', blooms: 22 },
  roos: { sprig: { leaf: 'roos', leaves: 9, twig: 0.11, leafLength: 0.042, leafWidth: 0.029, open: 1.25, soft: 0.35 }, every: 0.066, wild: 0.9, bloom: 'roos', blooms: 26 },
  laurier: { sprig: { leaf: 'liguster', leaves: 8, twig: 0.12, leafLength: 0.09, leafWidth: 0.036, open: 1.15, soft: 0.35, rows: 2 }, every: 0.08, wild: 0.7, bloom: 'wilderoos', blooms: 40 },
  struik: { sprig: { leaf: 'beuk', leaves: 9, twig: 0.13, leafLength: 0.062, leafWidth: 0.041, open: 1.2, soft: 0.35 }, every: 0.076, wild: 1, bloom: 'wilderoos', blooms: 40 },
};

export interface ShrubOptions {
  kind: ShrubKind;
  radius: number;
  /** Standaard even hoog als breed. */
  height?: number;
  /** Kleur van de bloemen. Zonder kleur bloeit de struik niet. */
  bloom?: THREE.ColorRepresentation;
  seed?: number;
  /** Deel van het blad dat er staat, van 0 tot 1. Minder twijgjes zijn groter, dus de struik blijft dicht. Voor struiken in een volle tuin. */
  fullness?: number;
}

/**
 * Blad en bloemen rond een bol met het midden op nul. Alles is los blad; de kern (`core`) is wat je tegenhoudt en
 * blijft binnen de straal.
 */
export function ballOfLeaves({ kind, radius, height = radius * 2, bloom, seed = 1, fullness = 1 }: ShrubOptions): { core: THREE.Mesh; leaves: THREE.InstancedMesh[] } {
  const { sprig: shape, every, wild, bloom: flower, blooms = 0 } = SHRUBS[kind];
  const random = seededRandom(Math.round(seed * 137 + radius * 1000));
  const between = (from: number, to: number) => THREE.MathUtils.lerp(from, to, random());
  const tall = height / 2;
  const area = 4 * Math.PI * ((2 * (radius * tall) ** 1.6 + radius ** 3.2) / 3) ** (1 / 1.6);
  const spread = (quality().detail * fullness) ** -0.5;
  // Een kleine struik heeft ook kleinere blaadjes, anders zie je alleen losse bladeren.
  const small = Math.min(1, (radius / 0.24) ** 0.5);
  const count = Math.max(24, Math.round((area * 1.25) / (every * small * spread) ** 2));

  const spots: Spot[][] = [[], []];
  const phase = random() * 9;
  const bulge = (p: THREE.Vector3) => 1 + 0.12 * wild * (Math.sin(p.x * 3.1 + phase) + Math.sin(p.y * 4.3 + phase * 2) * Math.cos(p.z * 3.7 + phase));
  // De kern volgt dezelfde deuken als het blad, anders komt hij er daar doorheen.
  const inside = new THREE.IcosahedronGeometry(1, 3);
  const { position } = inside.attributes;
  const point = new THREE.Vector3();
  for (let i = 0; i < position!.count; i++) {
    point.fromBufferAttribute(position!, i);
    point.multiplyScalar(0.79 * bulge(point));
    position!.setXYZ(i, point.x * radius, point.y * tall, point.z * radius);
  }
  inside.computeVertexNormals();
  const core = withShadow(new THREE.Mesh(inMetres(inside), coreMaterial()));
  const surface = (heading: number, lean: number, far: number) => {
    const out = toward(heading, lean);
    return { out, at: out.clone().multiply(new THREE.Vector3(radius, tall, radius)).multiplyScalar(far * bulge(out)) };
  };
  for (let i = 0; i < count; i++) {
    const [heading, lean] = onBall(i, count, 0.93);
    // Een deel zit dieper: dat is donker en maakt de struik dicht.
    const deep = random() ** 1.5;
    // Hier en daar steekt een lange loot uit.
    const { out, at } = surface(heading + between(-0.1, 0.1), lean + between(-0.06, 0.06), random() < 0.06 ? 1 + 0.16 * wild : 1);
    const size = between(0.78, 1.25) * small * spread ** 0.5;
    at.addScaledVector(out, -((shape.twig + shape.leafLength * 0.6) * size * 0.8 + deep * every * 0.9));
    const light = THREE.MathUtils.lerp(0.62, 1.08, out.y * 0.5 + 0.5) * THREE.MathUtils.lerp(1.06, 0.6, deep) * between(0.86, 1.1);
    const warm = between(-0.1, 0.12);
    spots[i % 2]!.push({
      at, grow: out.clone().add(new THREE.Vector3(between(-0.5, 0.5), between(-0.1, 0.75), between(-0.5, 0.5)).multiplyScalar(0.35 + 0.65 * wild)).normalize(),
      spin: random() * 6.28, size, tint: new THREE.Color(light * (1 + warm), light, light * (0.96 - warm)),
    });
  }
  // De kern geeft de meeste schaduw al. Eén van de twee helften maakt de rand van die schaduw rafelig.
  const leaves = spots.map((half, i) => scatter(sprig({ ...shape, seed: i + 1 }), leafMaterial(), half, i === 0));

  if (bloom !== undefined && flower) {
    const { shape: head, radius: wide } = BLOOMS[flower];
    const amount = Math.max(5, Math.round(area * blooms * fullness ** 0.8));
    const heads = Array.from({ length: amount }, (_, i): Spot => {
      const [heading, lean] = onBall(i, amount, 0.68);
      const { out, at } = surface(heading + between(-0.3, 0.3), lean + between(-0.15, 0.15), 1);
      return { at: at.addScaledVector(out, wide * between(-0.5, 0.1)), grow: out.addScaledVector(new THREE.Vector3(between(-0.4, 0.4), between(0, 0.6), between(-0.4, 0.4)), 1).normalize(), spin: random() * 6.28, size: between(0.78, 1.15) * Math.max(0.55, small) * fullness ** -0.15, tint: vary(bloom, 0.14, random) };
    });
    leaves.push(scatter(head(0), leafMaterial(), heads.filter((_, i) => i % 2 === 0)), scatter(head(1), leafMaterial(), heads.filter((_, i) => i % 2)));
  }
  return { core, leaves: leaves.map((mesh) => markLoose(mesh, 'leaves')) };
}

/** Een struik op de grond, met de voet op nul. */
export function shrub(options: ShrubOptions): THREE.Group {
  const { radius, height = radius * 2 } = options;
  const root = new THREE.Group();
  root.name = 'struik';
  const { core, leaves } = ballOfLeaves(options);
  // De onderkant zakt een stukje in de grond, zoals bij een struik die daar groeit.
  for (const part of [core, ...leaves]) part.position.y = height * 0.47;
  root.add(core, ...leaves);
  return root;
}

/**
 * Een uiterlijk voor `bush` in een map: dan tekent `buildThing` geen bal maar een echte struik van dit soort. Voor een
 * losse kleine bal (een bloem) gebruik je `blooming`.
 */
export function leafy(kind: ShrubKind, bloom?: THREE.ColorRepresentation): THREE.Material {
  const material = coreMaterial().clone();
  material.userData.foliage = { kind, bloom };
  return material;
}

/** Een uiterlijk voor een kleine losse `bush`: een bloem in deze kleur in plaats van een balletje. */
export function blooming(kind: BloomKind, color: THREE.ColorRepresentation): THREE.Material {
  const material = coreMaterial().clone();
  material.userData.bloom = { kind, color };
  return material;
}

type Foliage = Pick<ShrubOptions, 'kind' | 'bloom'>;
interface Bloom { kind: BloomKind; color: THREE.ColorRepresentation }
export const foliageOf = (look: THREE.Material) => look.userData.foliage as Foliage | undefined;
export const bloomOf = (look: THREE.Material) => look.userData.bloom as Bloom | undefined;

/** Tekent een bal uit de map als struik, met het midden op nul. */
export function growBush(look: THREE.Material, radius: number, seed: number): THREE.Group {
  const { core, leaves } = ballOfLeaves({ ...foliageOf(look)!, radius, seed });
  return new THREE.Group().add(core, ...leaves);
}

export interface Bud { look: THREE.Material; at: THREE.Vector3; radius: number }

/** Tekent balletjes uit de map als bloemen. Ze kijken van het midden van het voorwerp af. */
export function growBlooms(buds: readonly Bud[]): THREE.InstancedMesh[] {
  if (!buds.length) return [];
  const middle = buds.reduce((sum, { at }) => sum.add(at), new THREE.Vector3()).divideScalar(buds.length);
  const lowest = Math.min(...buds.map(({ at }) => at.y));
  const byLook = new Map<THREE.Material, Spot[]>();
  buds.forEach(({ look, at, radius }, i) => {
    const { kind, color } = bloomOf(look)!;
    const random = seededRandom(i * 91 + Math.round(at.x * 1000));
    const grow = at.clone().sub(middle.clone().setY(lowest - 0.12)).normalize();
    const spots = byLook.get(look) ?? [];
    byLook.set(look, spots);
    spots.push({ at, grow, spin: random() * 6.28, size: (radius * 1.25) / BLOOMS[kind].radius, tint: vary(color, 0.14, random) });
  });
  return [...byLook].map(([look, spots]) => markLoose(scatter(BLOOMS[bloomOf(look)!.kind].shape(0), leafMaterial(), spots), 'leaves'));
}
