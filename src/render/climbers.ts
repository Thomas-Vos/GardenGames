import * as THREE from 'three';
import { Weave, leafMaterial, scatter, withShadow, type Spot } from './foliage';
import { once } from './flowers';
import { markLoose } from './loose';
import { quality } from './quality';
import { seededRandom } from './textures';

const { clamp, lerp, smoothstep } = THREE.MathUtils;
const UP = new THREE.Vector3(0, 1, 0);

export interface IvyOptions {
  width: number;
  height: number;
  seed?: number;
  /** Hoeveel van het vlak begroeid is, van 0 tot 1. */
  coverage?: number;
  /** Hangt de klimop van boven naar beneden, zoals over een muurtje of dakrand? */
  hanging?: boolean;
  /** Eenvoudig blad, voor een muur waar je nooit met je neus tegenaan staat. Scheelt de helft van de driehoeken. */
  simple?: boolean;
}

/** Eén klimopblad van een meter groot, dat naar +y groeit en met zijn bovenkant naar +z kijkt. */
const ivyLeaf = (simple: boolean) => once(`klimopblad ${simple}`, () => new Weave().leaf('klimop', {
  at: new THREE.Vector3(), along: UP, up: new THREE.Vector3(0, 0, 1), length: 1, width: 1.02, heel: 0.22, rows: quality().detail > 0.5 && !simple ? 2 : 1, fold: 0.16, droop: 0.45,
  // Dit is in echte meters, hoe klein het blad ook wordt: een blad van zes centimeter wiebelt maar een paar millimeter.
  outward: new THREE.Vector3(0, 0, 0.12), loose: 0.005,
}).build());

/**
 * Klimop tegen een muur. De muur is het vlak z = 0 en de klimop groeit naar +z, hooguit een paar centimeter dik. Het
 * midden van de onderrand zit op nul. Alles is los blad.
 */
export function ivy({ width, height, seed = 1, coverage = 0.75, hanging = false, simple = false }: IvyOptions): THREE.Group {
  const root = new THREE.Group();
  root.name = 'klimop';
  const random = seededRandom(seed * 379 + 11);
  const between = (from: number, to: number) => lerp(from, to, random());
  const { detail } = quality();
  const half = width / 2;
  /** Hoe hoog het op deze plek reikt: grillig, met uitschieters. */
  const reach = (x: number) => height * clamp(0.25 + coverage * 0.75 + 0.22 * Math.sin(x * 2.9 + seed) + 0.13 * Math.sin(x * 7.3 + seed * 2.1), 0.15, 1) * (1 - 0.45 * smoothstep(Math.abs(x) / half, 0.62, 1));

  const stems = new Weave();
  const nodes: { at: THREE.Vector3; way: number; age: number }[] = [];
  const bark = new THREE.Color(0.95, 0.88, 0.8);
  const step = 0.055;
  const every = detail > 0.5 ? 2 : 4;
  const climb = (x: number, y: number, way: number, thick: number, depth: number): void => {
    const path = [new THREE.Vector3(x, y, 0.006)];
    const top = reach(x) * between(0.75, 1.02);
    for (let i = 0; i < 80 && path.at(-1)!.y < top; i++) {
      way = clamp(way + between(-0.32, 0.32) - way * 0.07, -1.35, 1.35);
      const at = path.at(-1)!.clone().add(new THREE.Vector3(Math.sin(way) * step, Math.cos(way) * step, 0)).setZ(between(0.004, 0.012));
      if (Math.abs(at.x) > half) way = -way;
      at.x = clamp(at.x, -half, half);
      path.push(at);
      nodes.push({ at, way, age: 1 - at.y / height });
      if (depth < 2 && random() < 0.17) climb(at.x, at.y, way + (random() < 0.5 ? -1 : 1) * between(0.5, 1.1), thick * 0.6, depth + 1);
    }
    // Onder het blad zie je weinig van de ranken. Een paar punten zijn genoeg, en de dunste laat een telefoon weg.
    const line = path.filter((_, i) => i % every === 0 || i === path.length - 1);
    if (line.length > 2 && (detail > 0.5 || depth < 2)) stems.stem(line, thick, 0.0012, bark, 'twijg', depth ? 3 : 4);
  };
  const starts = Math.max(2, Math.round(width * (2 + 4 * coverage)));
  for (let i = 0; i < starts; i++) climb(lerp(-half, half, (i + between(0.2, 0.8)) / starts) * 0.94, 0, between(-0.3, 0.3), between(0.004, 0.0085), 0);

  // Blad over blad: de onderste laag is donker, de bovenste vangt licht. Alle bladeren hangen met de punt omlaag.
  const wanted = Math.round(width * height * coverage * 620 * lerp(0.4, 1, detail));
  const spots: Spot[] = [];
  for (let i = 0; i < wanted && nodes.length; i++) {
    const { at, way, age } = nodes[Math.floor(random() * nodes.length)]!;
    const layer = random();
    const place = at.clone().add(new THREE.Vector3(between(-0.08, 0.08), between(-0.06, 0.06), lerp(0.008, 0.055, layer)));
    if (place.y < 0.015) place.y = 0.015 + random() * 0.05;
    const isYoung = place.y > reach(place.x) * 0.86;
    const size = lerp(0.036, 0.082, random() ** 1.3) * (isYoung ? 0.62 : 1) * lerp(1.25, 1, detail);
    const light = lerp(0.55, 1.08, layer) * between(0.86, 1.1) * (isYoung ? 1.22 : lerp(1, 0.88, age));
    const warm = isYoung ? between(0.05, 0.22) : between(-0.12, 0.08);
    const face = new THREE.Vector3(between(-0.45, 0.45), between(0.1, 0.65), 1).normalize();
    spots.push({
      at: place, face, grow: new THREE.Vector3(Math.sin(way) * 0.5 + between(-0.9, 0.9), -1, between(0.05, 0.35)).normalize(), size,
      tint: new THREE.Color(light * (1 + warm), light, light * (0.95 - warm)),
    });
  }
  const leaves = scatter(ivyLeaf(simple), leafMaterial(), spots);
  if (hanging) {
    // Ondersteboven groeien de ranken omlaag, maar het blad blijft gewoon hangen.
    const [matrix, turn, size, at] = [new THREE.Matrix4(), new THREE.Quaternion(), new THREE.Vector3(), new THREE.Vector3()];
    for (let i = 0; i < leaves.count; i++) {
      leaves.getMatrixAt(i, matrix);
      matrix.decompose(at, turn, size);
      leaves.setMatrixAt(i, matrix.compose(at.setY(height - at.y), turn, size));
    }
  }
  const vines = withShadow(new THREE.Mesh(stems.build(), leafMaterial()), false);
  if (hanging) vines.rotation.z = Math.PI;
  if (hanging) vines.position.y = height;
  root.add(markLoose(vines, 'leaves'), markLoose(leaves, 'leaves'));
  return root;
}
