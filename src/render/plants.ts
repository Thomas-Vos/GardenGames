import * as THREE from 'three';
import { tub } from '../maps/gardenThings';
import { merge, triangles } from './shapes';
import { seededRandom } from './textures';

const { clamp, lerp, smoothstep } = THREE.MathUtils;
const UP = new THREE.Vector3(0, 1, 0);
const SOIL = tub.height - 0.045;

type Between = (from: number, to: number) => number;

interface Place { point: THREE.Vector3; side: THREE.Vector3; up: THREE.Vector3 }

/**
 * Een steel of blad dat vanuit de grond omhoog komt en onder zijn eigen gewicht doorbuigt.
 * `rise` is hoe steil hij begint en eindigt, in radialen; onder nul hangt hij naar beneden.
 */
function arch(from: THREE.Vector3, heading: number, rise: readonly [number, number], length: number): (t: number) => Place {
  const out = new THREE.Vector3(Math.sin(heading), 0, Math.cos(heading));
  const side = new THREE.Vector3(out.z, 0, -out.x);
  const [start, end] = rise;
  const bend = end - start;
  return (t) => {
    const angle = start + bend * t;
    return {
      point: from.clone()
        .addScaledVector(out, (length * (Math.sin(angle) - Math.sin(start))) / bend)
        .addScaledVector(UP, (length * (Math.cos(start) - Math.cos(angle))) / bend),
      side,
      up: UP.clone().multiplyScalar(Math.cos(angle)).addScaledVector(out, -Math.sin(angle)),
    };
  };
}

/** Verzamelt driehoeken met een kleur per hoek. */
class Shape {
  private readonly points: THREE.Vector3[] = [];
  private readonly colors: THREE.Color[] = [];

  triangle(corners: readonly THREE.Vector3[], colors: readonly THREE.Color[]): void {
    this.points.push(...corners);
    this.colors.push(...colors);
  }

  /** Vlak tussen twee randen: a en b onderaan, c en d erboven. */
  quad(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, low: THREE.Color, high = low): void {
    this.triangle([a, b, c, c, b, d], [low, low, high, high, low, high]);
  }

  /** Een driekantig steeltje langs een boog. */
  stalk(path: (t: number) => Place, to: number, thick: number, thin: number, color: THREE.Color, steps = 5): void {
    const ring = (t: number) => {
      const { point, side, up } = path(t * to);
      const r = lerp(thick, thin, t);
      return [0, 1, 2].map((i) => point.clone()
        .addScaledVector(side, Math.sin(i * 2.094) * r)
        .addScaledVector(up, -Math.cos(i * 2.094) * r));
    };
    for (let s = 0; s < steps; s++) {
      const [low, high] = [ring(s / steps), ring((s + 1) / steps)];
      for (let i = 0; i < 3; i++) this.quad(low[i]!, low[(i + 1) % 3]!, high[i]!, high[(i + 1) % 3]!, color);
    }
  }

  build(): THREE.BufferGeometry {
    return triangles(this.points, this.colors);
  }
}

const rgb = (hex: string) => new THREE.Color(hex);

/** Stroken van een hostablad, van links naar rechts: de lichte rand, en banen met een nerf ertussen. */
const STRIPS = [-1, -0.8, -0.5, -0.24, 0, 0.24, 0.5, 0.8, 1];

/** Breed, hartvormig blad met een lichte rand en nerven die van de steel naar de punt lopen. */
function hostaLeaf(shape: Shape, path: (t: number) => Place, stem: number, width: number, wave: number, green: THREE.Color, rim: THREE.Color): void {
  const steps = 8;
  const row = (step: number) => {
    const t = step / steps;
    const { point, side, up } = path(lerp(stem, 1, t));
    // Loopt snel breed uit bij de steel en spits toe naar de punt.
    const half = width * (t < 0.3 ? Math.sqrt(1 - (1 - t / 0.3) ** 2) : Math.cos(((t - 0.3) / 0.7) * Math.PI * 0.5) ** 0.85);
    return STRIPS.map((u, i) => {
      const cup = Math.abs(u) * 0.32 - (i % 2 ? 0 : 0.045);
      const ripple = Math.abs(u) === 1 ? Math.sin(t * 13 + wave + u) * 0.07 : 0;
      return point.clone().addScaledVector(side, u * half).addScaledVector(up, half * (cup + ripple));
    });
  };
  const shade = (i: number, t: number) => {
    const edge = i === 0 || i === STRIPS.length - 2;
    const base = edge ? rim : green;
    return base.clone().multiplyScalar(lerp(0.6, 1.1, smoothstep(t, 0, 0.7)) * (edge || i % 2 ? 1 : 0.86));
  };
  let low = row(0);
  for (let s = 1; s <= steps; s++) {
    const high = row(s);
    for (let i = 0; i < STRIPS.length - 1; i++) {
      shape.quad(low[i]!, low[i + 1]!, high[i]!, high[i + 1]!, shade(i, (s - 1) / steps), shade(i, s / steps));
    }
    low = high;
  }
}

/** Een volle hosta: grote bladeren die naar buiten vallen, jong blad in het midden en stengels met lila klokjes. */
function hosta(between: Between): THREE.BufferGeometry {
  const shape = new Shape();
  const [old, young, rim, stalk] = [rgb('#56805a'), rgb('#8db05e'), rgb('#dcdda4'), rgb('#7d9455')];
  const count = 36;
  for (let i = 0; i < count; i++) {
    // Van buiten naar binnen: steeds steiler, kleiner en lichter.
    const inner = i / (count - 1);
    const heading = i * 2.4 + between(-0.25, 0.25);
    const root = new THREE.Vector3(Math.sin(heading), 0, Math.cos(heading)).multiplyScalar(lerp(0.1, 0.02, inner)).setY(SOIL);
    const length = lerp(0.58, 0.56, inner) * between(0.92, 1.06);
    const start = lerp(1.32, 1.5, inner);
    const end = lerp(-1.05, 0.8, inner ** 0.9) + between(-0.15, 0.15);
    const path = arch(root, heading, [start, end], length);
    const green = old.clone().lerp(young, clamp(inner + between(-0.25, 0.2), 0, 1)).multiplyScalar(between(0.88, 1.08));
    const stem = lerp(0.28, 0.36, inner);
    shape.stalk(path, stem + 0.03, 0.013, 0.008, stalk, 3);
    hostaLeaf(shape, path, stem, lerp(0.15, 0.095, inner) * between(0.92, 1.1), between(0, 6), green, rim);
  }
  const lilac = [rgb('#b79fd0'), rgb('#cbb7de'), rgb('#a88cc4')];
  for (let i = 0; i < 4; i++) {
    const heading = 0.5 + i * 1.75 + between(-0.3, 0.3);
    const root = new THREE.Vector3(Math.sin(heading) * 0.04, SOIL, Math.cos(heading) * 0.04);
    const path = arch(root, heading, [1.5, 0.95], between(0.82, 1));
    shape.stalk(path, 1, 0.008, 0.004, stalk);
    const bells = 11;
    for (let j = 0; j < bells; j++) {
      const t = j / (bells - 1);
      bell(shape, path(lerp(0.68, 1, t)).point, heading + j * 2.1, lerp(1, 0.45, t) * 0.05, lilac[j % 3]!);
    }
  }
  return shape.build();
}

/** Een hangend klokje aan een kort steeltje. */
function bell(shape: Shape, at: THREE.Vector3, heading: number, length: number, color: THREE.Color): void {
  const path = arch(at, heading, [0.2, -1.2], length);
  const ring = (t: number, r: number) => {
    const { point, side, up } = path(t);
    return Array.from({ length: 5 }, (_, i) => point.clone()
      .addScaledVector(side, Math.sin(i * 1.2566) * r)
      .addScaledVector(up, Math.cos(i * 1.2566) * r));
  };
  const [top, belly, mouth] = [ring(0, length * 0.06), ring(0.55, length * 0.2), ring(1, length * 0.34)];
  const dark = color.clone().multiplyScalar(0.75);
  for (let i = 0; i < 5; i++) {
    const n = (i + 1) % 5;
    shape.quad(top[i]!, top[n]!, belly[i]!, belly[n]!, dark, color);
    shape.quad(belly[i]!, belly[n]!, mouth[i]!, mouth[n]!, color);
  }
}

/** Een varen: overhangende veren met blaadjes aan twee kanten, en in het hart nog opgerold jong blad. */
function fern(between: Between): THREE.BufferGeometry {
  const shape = new Shape();
  const [old, young, stalk] = [rgb('#527a3c'), rgb('#96b653'), rgb('#7a7a3e')];
  const count = 32;
  const pairs = 19;
  for (let i = 0; i < count; i++) {
    const inner = i / (count - 1);
    const heading = i * 2.4 + between(-0.2, 0.2);
    const root = new THREE.Vector3(Math.sin(heading), 0, Math.cos(heading)).multiplyScalar(lerp(0.1, 0.02, inner)).setY(SOIL);
    const path = arch(root, heading, [lerp(1.3, 1.52, inner), lerp(-0.95, 0.4, inner) + between(-0.2, 0.2)], lerp(0.66, 0.7, inner) * between(0.9, 1.06));
    shape.stalk(path, 0.96, 0.009, 0.0012, stalk, 7);
    const green = old.clone().lerp(young, clamp(inner * 0.8 + between(-0.2, 0.25), 0, 1));
    const widest = lerp(0.135, 0.095, inner) * between(0.9, 1.1);
    for (let p = 0; p < pairs; p++) {
      const share = p / pairs;
      const t = lerp(0.2, 0.985, share);
      const size = widest * Math.min(1, 0.45 + share * 2.6) * (1 - share ** 2.2) + 0.012;
      const { point, side, up } = path(t);
      const forward = path(Math.min(1, t + 0.02)).point.sub(point).normalize();
      for (const hand of [-1, 1]) {
        const out = side.clone().multiplyScalar(hand).addScaledVector(forward, 0.38).normalize();
        const wide = lerp(0.019, 0.01, share);
        const tip = point.clone().addScaledVector(out, size).addScaledVector(up, -size * 0.22);
        const middle = point.clone().addScaledVector(out, size * 0.35).addScaledVector(up, size * 0.06);
        const front = middle.clone().addScaledVector(forward, wide).addScaledVector(up, -0.004);
        const back = middle.clone().addScaledVector(forward, -wide).addScaledVector(up, -0.004);
        const [dark, light] = [green.clone().multiplyScalar(0.72), green.clone().multiplyScalar(lerp(1, 1.25, share))];
        shape.triangle([point, front, tip], [dark, light, light]);
        shape.triangle([point, tip, back], [dark, light, light].map((c) => c.clone().multiplyScalar(0.88)));
      }
    }
  }
  // Jong blad komt als een krul uit de grond.
  for (let i = 0; i < 5; i++) {
    const heading = i * 1.3 + between(-0.3, 0.3);
    const root = new THREE.Vector3(Math.sin(heading) * 0.09, SOIL, Math.cos(heading) * 0.09);
    const height = between(0.16, 0.3);
    const [stem, curl] = [arch(root, heading, [1.45, 1.35], height), young.clone().multiplyScalar(1.1)];
    shape.stalk(stem, 1, 0.01, 0.009, curl, 3);
    const top = stem(1).point;
    const spiral = (t: number): Place => {
      const angle = t * 9;
      const r = 0.032 * (1 - t * 0.8);
      const out = new THREE.Vector3(Math.sin(heading), 0, Math.cos(heading));
      const up = out.clone().multiplyScalar(-Math.cos(angle)).addScaledVector(UP, Math.sin(angle));
      return { point: top.clone().addScaledVector(out, 0.032).addScaledVector(up, r), side: new THREE.Vector3(out.z, 0, -out.x), up };
    };
    shape.stalk(spiral, 1, 0.011, 0.005, curl, 12);
  }
  return shape.build();
}

/** De bak met een dikke rand en de aarde erin. De maten komen uit de map, waar ook de botsvorm vandaan komt. */
function tubShape(between: Between): THREE.BufferGeometry {
  const { top, bottom, height } = tub;
  const lip = 0.055;
  const profile = [
    [bottom - 0.02, 0], [bottom, 0.015], [top - 0.035, height - lip - 0.012], [top - 0.004, height - lip], [top, height - 0.008],
    [top - 0.008, height], [top - 0.034, height], [top - 0.042, height - 0.01], [top - 0.05, SOIL - 0.03],
  ] as const;
  const wall = new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), 18).toNonIndexed();
  const points = wall.attributes.position!;
  const [clay, moss] = [rgb('#7d8489'), rgb('#66704f')];
  const colors: number[] = [];
  for (let i = 0; i < points.count; i++) {
    const [x, y, z] = [points.getX(i), points.getY(i), points.getZ(i)];
    const angle = Math.atan2(x, z);
    // Onderaan is de bak vochtig en groen, met een grillige rand.
    const damp = 1 - smoothstep(y, 0, 0.17 + 0.07 * Math.sin(angle * 3) + 0.05 * Math.sin(angle * 7 + 1));
    const { r, g, b } = clay.clone().lerp(moss, damp * 0.75).multiplyScalar(y > height - lip - 0.005 ? 1.12 : lerp(0.82, 1, y / height));
    colors.push(r, g, b);
  }
  wall.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  wall.deleteAttribute('uv');

  const soil = new Shape();
  const brown = rgb('#5a4635');
  const rings = [0, 0.09, 0.17, 0.235, top - 0.042].map((r, ring, all) => Array.from({ length: 14 }, (_, i) => {
    const angle = ((i + (ring % 2) / 2) / 14) * Math.PI * 2;
    // In het midden iets bol, met kluiten.
    const y = SOIL + 0.02 * (1 - r / top) + (ring && ring < all.length - 1 ? between(-0.008, 0.012) : 0);
    return new THREE.Vector3(Math.sin(angle) * r, y, Math.cos(angle) * r);
  }));
  for (let ring = 1; ring < rings.length; ring++) {
    for (let i = 0; i < 14; i++) {
      const n = (i + 1) % 14;
      soil.quad(rings[ring]![i]!, rings[ring]![n]!, rings[ring - 1]![i]!, rings[ring - 1]![n]!, brown.clone().multiplyScalar(between(0.75, 1.2)));
    }
  }
  return merge(wall, soil.build());
}

const SPECIES = [hosta, fern];

/** Een plant in een bak, met de onderkant op y = 0. `index` bepaalt de soort en hoe hij gegroeid is. */
export function buildPlant(index: number): { tub: THREE.Mesh; leaves: THREE.Mesh } {
  const random = seededRandom(811 + index * 97);
  const between: Between = (from, to) => lerp(from, to, random());
  const mesh = (geometry: THREE.BufferGeometry, side: THREE.Side) => {
    const result = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, side }));
    result.castShadow = result.receiveShadow = true;
    return result;
  };
  const pot = mesh(tubShape(between), THREE.FrontSide);
  pot.name = 'plant';
  const leaves = mesh(SPECIES[index % SPECIES.length]!(between), THREE.DoubleSide);
  // Dun blad werpt anders strepen schaduw op zichzelf; zo ligt zijn schaduw er net achter.
  leaves.customDepthMaterial = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 3, polygonOffsetUnits: 8 });
  return { tub: pot, leaves };
}
