import * as THREE from 'three';
import { merge } from './shapes';
import { seededRandom } from './textures';

/** Alles wat het uiterlijk van de heg bepaalt. Maten in meters. */
export interface HedgeStyle {
  /** Gemiddelde hoogte van het blad, en hoeveel de bovenkant op en neer gaat. */
  height: number;
  unevenness: number;
  /** Hoe diep de kuilen tussen de struiken zijn. */
  bulge: number;
  /** Hoogte waarop het blad begint. Daaronder zie je de stammetjes. */
  clearance: number;
  /** Aantal takken dat boven de heg uitsteekt. */
  shoots: number;
  /** Aantal bloemen, en hun kleuren. */
  blossoms: number;
  blossomColors: readonly string[];
  /** Bladkleuren van donker naar licht. */
  greens: readonly string[];
}

export const WILD_HEDGE: HedgeStyle = {
  height: 1.4,
  unevenness: 0.34,
  bulge: 0.26,
  clearance: 0.3,
  shoots: 52,
  blossoms: 250,
  blossomColors: ['#fff6f2', '#ffe3e6', '#f7b9c8', '#fffaf0'],
  greens: ['#4a5c38', '#5f7544', '#7d8f54', '#a3ad68'],
};

/** Zo ver steekt blad hooguit voor de heg uit. */
const OVERHANG = 0.05;
const BACK = 1;
/** Donkere achterwand onder het blad, achter de stammetjes. */
const UNDER_DEPTH = 0.62;

const { clamp, lerp, smoothstep } = THREE.MathUtils;

/** Vloeiende willekeur van 0 tot 1. Eén cel is één meter. */
function createNoise(random: () => number): (x: number, y: number) => number {
  const size = 32;
  const grid = Array.from({ length: size * size }, random);
  const at = (x: number, y: number) => grid[THREE.MathUtils.euclideanModulo(y, size) * size + THREE.MathUtils.euclideanModulo(x, size)]!;
  return (x, y) => {
    const [x0, y0] = [Math.floor(x), Math.floor(y)];
    const [tx, ty] = [smoothstep(x - x0, 0, 1), smoothstep(y - y0, 0, 1)];
    return lerp(lerp(at(x0, y0), at(x0 + 1, y0), tx), lerp(at(x0, y0 + 1), at(x0 + 1, y0 + 1), tx), ty);
  };
}

/** Losse driehoeken met een kleur per hoek. */
function triangles(points: readonly THREE.Vector3[], colors: readonly THREE.Color[]): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry().setFromPoints([...points]);
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors.flatMap(({ r, g, b }) => [r, g, b]), 3));
  geometry.computeVertexNormals();
  return geometry;
}

const grey = (light: number) => new THREE.Color(light, light, light);

/** Eén blad met een vouw over de nerf. Het wijst langs +y en de bovenkant kijkt naar +z. */
function leafShape(length: number, width: number): THREE.BufferGeometry {
  const base = new THREE.Vector3(0, 0, 0);
  const tip = new THREE.Vector3(0, length, -length * 0.12);
  const left = new THREE.Vector3(-width / 2, length * 0.45, width * 0.24);
  const right = new THREE.Vector3(width / 2, length * 0.45, width * 0.24);
  const [dark, middle, light] = [grey(0.5), grey(0.92), grey(1.12)];
  return triangles([base, right, tip, base, tip, left], [dark, middle, light, dark, light, middle.clone().multiplyScalar(0.82)]);
}

/** Een toefje blad rond een takje, dat naar +z groeit. */
function sprigShape(leaves: number, length: number): THREE.BufferGeometry {
  return merge(...Array.from({ length: leaves }, (_, i) => {
    const inner = i >= leaves - 2;
    const lean = inner ? 0.7 : 1.15 + (i % 3) * 0.16;
    const size = length * (inner ? 0.72 : 0.9 + (i % 2) * 0.2);
    // Eerst voorover naar +z, en dan rondom het takje.
    return leafShape(size, size * 0.62).rotateX(Math.PI / 2 - lean).translate(0, 0.012, inner ? 0.03 : 0).rotateZ(i * 2.4);
  }));
}

/** Vijf open blaadjes met een geel hart, plat op een takje dat naar +z groeit. */
function blossomShape(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 5; i++) {
    // Breed en stomp aan het eind, anders wordt het een ster.
    const [inner, left, right] = [new THREE.Vector3(), new THREE.Vector3(-0.0125, 0.021, 0.004), new THREE.Vector3(0.0125, 0.021, 0.004)];
    const [endLeft, endRight] = [new THREE.Vector3(-0.008, 0.032, 0.002), new THREE.Vector3(0.008, 0.032, 0.002)];
    const [near, far] = [grey(0.86), grey(1)];
    const petal = triangles(
      [inner, right, left, left, right, endLeft, right, endRight, endLeft],
      [near, far, far, far, far, far, far, far, far],
    );
    parts.push(petal.rotateX(0.3).rotateZ((i * Math.PI * 2) / 5));
  }
  const heart = new THREE.OctahedronGeometry(0.008).translate(0, 0, 0.006);
  const { r, g, b } = new THREE.Color('#e0a82c');
  heart.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: heart.attributes.position!.count }, () => [r, g, b]).flat(), 3));
  heart.deleteAttribute('uv');
  return merge(...parts, heart);
}

/** Een krom, taps takje van `from` naar `to`. */
function twig(from: THREE.Vector3, to: THREE.Vector3, thick: number, thin: number, bend: number, color: THREE.Color): THREE.BufferGeometry {
  const sides = 5;
  const steps = 4;
  const ring = (step: number) => {
    const t = step / steps;
    const center = from.clone().lerp(to, t);
    center.x += Math.sin(t * Math.PI) * bend;
    center.z += Math.sin(t * Math.PI * 1.7) * bend * 0.6;
    const radius = lerp(thick, thin, t);
    return Array.from({ length: sides }, (_, s) => {
      const angle = (s / sides) * Math.PI * 2;
      return new THREE.Vector3(center.x + Math.cos(angle) * radius, center.y, center.z + Math.sin(angle) * radius);
    });
  };
  const points: THREE.Vector3[] = [];
  for (let step = 0; step < steps; step++) {
    const [low, high] = [ring(step), ring(step + 1)];
    for (let s = 0; s < sides; s++) {
      const n = (s + 1) % sides;
      points.push(low[s]!, high[s]!, low[n]!, low[n]!, high[s]!, high[n]!);
    }
  }
  return triangles(points, points.map((p) => color.clone().multiplyScalar(0.75 + 0.5 * clamp(p.y, 0, 0.5))));
}

/** De heg langs de voorkant van de tuin. `z` is de voorkant; de heg groeit van de tuin af. */
export function buildHedge(minX: number, maxX: number, z: number, style = WILD_HEDGE): THREE.Group {
  const root = new THREE.Group();
  root.position.z = z;
  const random = seededRandom(4127);
  const between = (from: number, to: number) => lerp(from, to, random());
  const noise = createNoise(random);

  /** Bovenkant en onderkant van het blad, en hoe ver de struik op die plek naar achteren ligt. */
  const top = (x: number) => style.height + ((noise(x * 0.8, 3.5) - 0.5) * 1.5 + (noise(x * 2.3, 9.5) - 0.5) * 0.7) * style.unevenness;
  const bottom = (x: number) => Math.max(0.03, style.clearance * (0.65 + noise(x * 1.7, 15.5) * 0.75));
  const depth = (x: number, y: number) => {
    const share = clamp((y - bottom(x)) / (top(x) - bottom(x)), 0, 1);
    const hollow = noise(x * 1.35 + 40, y * 1.7) * 0.7 + noise(x * 3.1, y * 3.4 + 20) * 0.3;
    const rounding = 0.2 * smoothstep(share, 0.72, 1) + 0.1 * (1 - smoothstep(share, 0, 0.3));
    return 0.02 + style.bulge * smoothstep(hollow, 0.25, 0.8) + rounding;
  };

  addCore();
  const wood = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const foliage = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide });
  const greens = style.greens.map((color) => new THREE.Color(color));
  const place = new THREE.Object3D();
  const color = new THREE.Color();

  /** Kleur uit de reeks: 0 is het donkerste blad, 1 het lichtste. */
  const green = (light: number) => {
    const spot = clamp(light, 0, 0.999) * (greens.length - 1);
    const index = Math.floor(spot);
    return color.copy(greens[index]!).lerp(greens[index + 1]!, spot - index);
  };

  interface Item { position: THREE.Vector3; direction: THREE.Vector3; size: number; color: THREE.Color }
  const scatter = (geometry: THREE.BufferGeometry, items: readonly Item[], castShadow: boolean) => {
    if (items.length === 0) return;
    const mesh = new THREE.InstancedMesh(geometry, foliage, items.length);
    items.forEach((item, i) => {
      place.position.copy(item.position);
      place.lookAt(item.position.clone().add(item.direction));
      place.rotateZ(random() * Math.PI * 2);
      place.scale.setScalar(item.size);
      place.updateMatrix();
      mesh.setMatrixAt(i, place.matrix);
      mesh.setColorAt(i, item.color);
    });
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    root.add(mesh);
  };

  const sprig = sprigShape(8, 0.105);
  addFront();
  addTop();
  addStems();
  addBlossoms();
  addSoil();
  return root;

  /** Dichte, donkere kern. Daardoor kijk je nergens door de heg heen. */
  function addCore(): void {
    const columns = Math.ceil((maxX - minX) * 9);
    const rows = 9;
    const shade = new THREE.Color('#364229');
    const inside = new THREE.Color('#50653c');
    const profile = (x: number) => {
      const [low, high] = [bottom(x), top(x) - 0.07];
      const line: [y: number, z: number, light: number][] = [[-0.03, UNDER_DEPTH, 0], [low + 0.12, UNDER_DEPTH, 0]];
      for (let r = 0; r <= rows; r++) {
        const y = lerp(low + 0.04, high, r / rows);
        line.push([y, depth(x, y) + 0.09, 0.15 + (r / rows) * 0.85]);
      }
      line.push([high, 0.7, 1], [high - 0.12, BACK, 1], [-0.03, BACK, 0]);
      return line.map(([y, zz, light]) => ({ point: new THREE.Vector3(x, y, zz), color: shade.clone().lerp(inside, light) }));
    };
    const points: THREE.Vector3[] = [];
    const colors: THREE.Color[] = [];
    let left = profile(minX);
    for (let c = 1; c <= columns; c++) {
      const right = profile(lerp(minX, maxX, c / columns));
      for (let r = 0; r < left.length - 1; r++) {
        for (const corner of [left[r]!, left[r + 1]!, right[r]!, right[r]!, left[r + 1]!, right[r + 1]!]) {
          points.push(corner.point);
          colors.push(corner.color);
        }
      }
      left = right;
    }
    // Zijkanten, anders kijk je in de hoeken onder het blad door naar buiten.
    for (const x of [minX, maxX]) {
      const high = top(x) - 0.25;
      const [a, b, c, d] = [[-0.03, 0.02], [high, 0.02], [-0.03, BACK], [high, BACK]].map(([y, zz]) => new THREE.Vector3(x, y, zz));
      points.push(a!, b!, c!, c!, b!, d!);
      colors.push(...new Array<THREE.Color>(6).fill(shade));
    }
    const core = new THREE.Mesh(
      triangles(points, colors),
      new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide }),
    );
    core.castShadow = core.receiveShadow = true;
    root.add(core);
  }

  function addFront(): void {
    const items: Item[] = [];
    const step = 0.098;
    for (let x = minX + 0.05; x < maxX - 0.05; x += step) {
      const [low, high] = [bottom(x), top(x)];
      for (let y = low; y < high; y += step) {
        const px = clamp(x + between(-0.06, 0.06), minX + 0.05, maxX - 0.05);
        const py = y + between(-0.05, 0.05);
        const back = depth(px, py);
        const layer = random() * 0.09;
        // Blad in een kuil of laag bij de grond vangt weinig licht.
        const open = 1 - clamp((back - 0.02) / (style.bulge + 0.12), 0, 1);
        const share = (py - low) / (high - low);
        const patch = noise(px * 0.55 + 70, py * 0.6 + 50);
        const light = 0.42 * open + 0.3 * share + 0.4 * (patch - 0.4) + between(-0.14, 0.14) - layer * 1.5;
        const size = between(0.8, 1.25);
        items.push({
          position: new THREE.Vector3(px, py, Math.max(0.1 * size - OVERHANG, back + layer)),
          direction: new THREE.Vector3(between(-0.6, 0.6), between(-0.1, 0.75), -1),
          size,
          color: green(light).clone().multiplyScalar(lerp(0.64, 1.38, clamp(open * 0.7 + share * 0.4, 0, 1))),
        });
      }
    }
    scatter(sprig, items, false);
  }

  function addTop(): void {
    const items: Item[] = [];
    for (let x = minX + 0.05; x < maxX - 0.05; x += 0.13) {
      for (let zz = 0.2; zz < BACK; zz += 0.13) {
        const px = clamp(x + between(-0.07, 0.07), minX + 0.05, maxX - 0.05);
        items.push({
          position: new THREE.Vector3(px, top(px) - 0.06 - 0.12 * smoothstep(zz, 0.7, 1) + between(-0.03, 0.05), zz + between(-0.05, 0.05)),
          direction: new THREE.Vector3(between(-0.5, 0.5), 1, between(-0.7, 0.3)),
          size: between(0.85, 1.35),
          color: green(0.55 + between(-0.2, 0.35)).clone(),
        });
      }
    }
    const twigs: THREE.BufferGeometry[] = [];
    const bark = new THREE.Color('#6d6a3c');
    for (let i = 0; i < style.shoots; i++) {
      const x = lerp(minX + 0.2, maxX - 0.2, (i + between(0.1, 0.9)) / style.shoots);
      const from = new THREE.Vector3(x, top(x) - 0.12, between(0.2, 0.6));
      const to = new THREE.Vector3(x + between(-0.12, 0.12), top(x) + between(0.06, 0.24), from.z + between(-0.12, 0.08));
      twigs.push(twig(from, to, 0.007, 0.003, between(-0.03, 0.03), bark));
      // Jong blad langs de tak, naar boven toe steeds kleiner en lichter.
      for (let j = 0; j < 4; j++) {
        const t = 0.35 + j * 0.22;
        items.push({
          position: from.clone().lerp(to, t),
          direction: new THREE.Vector3(between(-0.6, 0.6), 1, between(-0.8, 0.4)),
          size: 0.95 - t * 0.4,
          color: green(0.75 + t * 0.3).clone().multiplyScalar(1.1),
        });
      }
    }
    scatter(sprig, items, true);
    if (twigs.length) root.add(new THREE.Mesh(merge(...twigs), wood));
  }

  /** Kale aarde die rafelig in het gras overgaat, met wat dood blad erop. */
  function addSoil(): void {
    const points: THREE.Vector3[] = [];
    const columns = Math.ceil((maxX - minX) * 8);
    const edge = (c: number) => {
      const x = lerp(minX, maxX, c / columns);
      return new THREE.Vector3(x, 0.012, -0.02 - 0.2 * noise(x * 2.7, 60) * noise(x * 0.9, 64));
    };
    const back = (point: THREE.Vector3) => new THREE.Vector3(point.x, 0.012, UNDER_DEPTH + 0.1);
    for (let c = 0; c < columns; c++) {
      const [left, right] = [edge(c), edge(c + 1)];
      points.push(left, back(left), right, right, back(left), back(right));
    }
    const brown = new THREE.Color('#6a5641');
    const soil = new THREE.Mesh(triangles(points, points.map((p) => brown.clone().multiplyScalar(p.z > 0.3 ? 0.55 : 1))), wood);
    soil.receiveShadow = true;
    root.add(soil);

    const litter = ['#8a6f45', '#7a5a3a', '#9a8a4e', '#5f6b3c'].map((c) => new THREE.Color(c));
    const items = Array.from({ length: 210 }, (): Item => ({
      position: new THREE.Vector3(between(minX + 0.1, maxX - 0.1), 0.017, lerp(-0.2, 0.55, random() ** 0.8)),
      direction: new THREE.Vector3(between(-0.25, 0.25), 1, between(-0.25, 0.25)),
      size: between(0.5, 1),
      color: litter[Math.floor(random() * litter.length)]!,
    }));
    scatter(leafShape(0.07, 0.042), items, false);
  }

  function addStems(): void {
    const parts: THREE.BufferGeometry[] = [];
    const barks = ['#6f5a43', '#5d4a37', '#7c6950'].map((c) => new THREE.Color(c));
    for (let x = minX + 0.2; x < maxX - 0.1; x += between(0.24, 0.5)) {
      const bark = barks[Math.floor(random() * barks.length)]!;
      const foot = new THREE.Vector3(x, -0.02, between(0.2, 0.44));
      const fork = foot.clone().add(new THREE.Vector3(between(-0.07, 0.07), between(0.12, 0.26), between(-0.03, 0.05)));
      const thick = between(0.018, 0.036);
      parts.push(twig(foot, fork, thick * 1.25, thick, between(-0.02, 0.02), bark));
      for (const side of [-1, 1]) {
        // Begint iets onder de vork, zodat er geen naad te zien is.
        const start = fork.clone().lerp(foot, 0.2);
        const end = fork.clone().add(new THREE.Vector3(side * between(0.05, 0.18), between(0.2, 0.36), between(0.05, 0.14)));
        parts.push(twig(start, end, thick * 0.8, thick * 0.45, side * between(0, 0.04), bark));
      }
    }
    const stems = new THREE.Mesh(merge(...parts), wood);
    stems.castShadow = stems.receiveShadow = true;
    root.add(stems);
  }

  function addBlossoms(): void {
    const colors = style.blossomColors.map((c) => new THREE.Color(c));
    const items: Item[] = [];
    const bloom = (x: number, y: number, zz: number, up: number, size: number) => items.push({
      position: new THREE.Vector3(x, y, zz),
      direction: new THREE.Vector3(between(-0.5, 0.5), up + between(-0.3, 0.3), up > 1 ? 0 : -1),
      size,
      color: colors[Math.floor(random() * colors.length)]!,
    });
    // Bloemen groeien in trosjes, en op sommige struiken veel meer dan op andere.
    while (items.length < style.blossoms) {
      const x = between(minX + 0.15, maxX - 0.15);
      const y = lerp(bottom(x) + 0.15, top(x) - 0.02, Math.sqrt(random()));
      if (noise(x * 0.7 + 11, y * 0.8 + 90) < between(0.34, 0.72)) continue;
      const count = 2 + Math.floor(random() * 4);
      for (let i = 0; i < count; i++) {
        const [px, py] = [x + between(-0.07, 0.07), y + between(-0.06, 0.06)];
        bloom(px, py, Math.max(-OVERHANG + 0.012, depth(px, py) - between(0.045, 0.075)), 0.35, between(0.85, 1.35));
      }
    }
    // Een paar afgevallen blaadjes op de grond.
    for (let i = 0; i < style.blossoms / 6; i++) bloom(between(minX + 0.2, maxX - 0.2), 0.022, between(-0.22, 0.35), 8, between(0.5, 0.8));
    scatter(blossomShape(), items, false);
  }
}
