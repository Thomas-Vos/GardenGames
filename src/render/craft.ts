import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { scatter, type Spot } from './foliage';
import { markLoose } from './loose';
import { inMetres, slab, type Grain } from './metric';
import { quality } from './quality';
import { plain } from './surface';

/** Gereedschap om iets van losse stukken te timmeren: planken die elk anders zijn, touw, doek, balen en losse halmen stro. */

export type Point = readonly [x: number, y: number, z: number];

const { clamp } = THREE.MathUtils;

/** Een plank of blokje met afgeronde randen. Op een telefoon zijn die randen kleiner dan een beeldpunt, dan is het een gewoon blok. */
export const block = (w: number, h: number, d: number, grain: Grain = 'flat', bevel?: number): THREE.BufferGeometry =>
  quality().tier === 'laag' ? inMetres(new THREE.BoxGeometry(w, h, d), grain) : slab(w, h, d, grain, bevel);

/** Hangt een stuk aan `parent`. Het geeft schaduw en vangt schaduw. */
export function piece(parent: THREE.Object3D, geometry: THREE.BufferGeometry, material: THREE.Material, [x, y, z]: Point = [0, 0, 0]): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

/** Kleur per hoekpunt, voor een materiaal met `vertexColors`. Zo verschillen planken van elkaar en worden ze toch samen getekend. */
export function toned(geometry: THREE.BufferGeometry, tone: THREE.Color | ((x: number, y: number, z: number, i: number) => THREE.Color)): THREE.BufferGeometry {
  const { position } = geometry.attributes;
  const colors = new Float32Array(position!.count * 3);
  for (let i = 0; i < position!.count; i++) (tone instanceof THREE.Color ? tone : tone(position!.getX(i), position!.getY(i), position!.getZ(i), i)).toArray(colors, i * 3);
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geometry;
}

/** Een iets andere kleur dan zijn buurman: lichter of donkerder, warmer of grijzer. */
export function varied(random: () => number, spread = 0.16): THREE.Color {
  const [light, warm] = [1 - spread * 0.6 + (random() - 0.5) * 2 * spread, (random() - 0.5) * spread * 0.6];
  return new THREE.Color(light * (1 + warm), light, light * (1 - warm));
}

/** Een balk van het ene punt naar het andere. */
export function beam(parent: THREE.Object3D, material: THREE.Material, from: Point, to: Point, wide: number, thick: number, tone?: THREE.Color): THREE.Mesh {
  const [a, b] = [new THREE.Vector3(...from), new THREE.Vector3(...to)];
  const shape = block(wide, thick, a.distanceTo(b), 'long', 0.006);
  const mesh = piece(parent, tone ? toned(shape, tone) : shape, material, [(a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2]);
  mesh.lookAt(b);
  return mesh;
}

/** Laat de normalen over alle vlakken heen lopen, en zet daarna de uv in meters. */
function soften(geometry: THREE.BufferGeometry, move: (point: THREE.Vector3) => void, grain: Grain): THREE.BufferGeometry {
  geometry.deleteAttribute('uv');
  geometry.deleteAttribute('normal');
  const whole = mergeVertices(geometry, 1e-4);
  const position = whole.attributes.position!;
  const point = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    move(point.fromBufferAttribute(position, i));
    position.setXYZ(i, point.x, point.y, point.z);
  }
  whole.computeVertexNormals();
  return inMetres(whole, grain, true);
}

/** Een blok met ronde hoeken dat overal kan indeuken, zoals een baal of een zak. `dent` verschuift een punt naar binnen (of iets naar buiten). */
export function softBlock(size: Point, steps: Point, round: number, dent: (point: THREE.Vector3) => void = () => {}, grain: Grain = 'flat'): THREE.BufferGeometry {
  const half = size.map((n) => n / 2 - round) as [number, number, number];
  const [inner, out] = [new THREE.Vector3(), new THREE.Vector3()];
  return soften(new THREE.BoxGeometry(...size, ...steps), (point) => {
    inner.set(clamp(point.x, -half[0], half[0]), clamp(point.y, -half[1], half[1]), clamp(point.z, -half[2], half[2]));
    out.copy(point).sub(inner);
    if (out.lengthSq() > 0) point.copy(inner).addScaledVector(out.normalize(), round);
    dent(point);
  }, grain);
}

/** Een bol of klont die door `move` zijn vorm krijgt. */
export const softBall = (radius: number, detail: number, move: (point: THREE.Vector3) => void): THREE.BufferGeometry => soften(new THREE.IcosahedronGeometry(radius, detail), move, 'flat');

/**
 * Een vel dat rondloopt: een mouw, een kuip of een zak. `at` geeft de plek bij `t` (0 tot 1, in de lengte) en een hoek.
 * De uv is in meters, met v in de lengte. De buitenkant is buiten als de hoek van x naar z loopt terwijl `t` omhoog gaat.
 */
export function hull(rows: number, sides: number, at: (t: number, angle: number) => Point): THREE.BufferGeometry {
  const [position, uv, index]: [number[], number[], number[]] = [[], [], []];
  const ring = (t: number) => Array.from({ length: sides + 1 }, (_, s) => new THREE.Vector3(...at(t, ((s % sides) / sides) * Math.PI * 2)));
  const middle = ring(0.5);
  const girth = middle.reduce((sum, p, s) => sum + (s ? p.distanceTo(middle[s - 1]!) : 0), 0);
  let far = 0;
  let before: THREE.Vector3[] | null = null;
  for (let row = 0; row <= rows; row++) {
    const points = ring(row / rows);
    if (before) far += points[0]!.distanceTo(before[0]!);
    before = points;
    points.forEach((p, s) => {
      position.push(p.x, p.y, p.z);
      uv.push((s / sides) * girth, far);
      if (row < rows && s < sides) {
        const a = row * (sides + 1) + s;
        index.push(a, a + sides + 1, a + 1, a + 1, a + sides + 1, a + sides + 2);
      }
    });
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  // De naad, waar het vel zichzelf weer raakt.
  const normal = geometry.attributes.normal!;
  const [n, m] = [new THREE.Vector3(), new THREE.Vector3()];
  for (let row = 0; row <= rows; row++) {
    const [a, b] = [row * (sides + 1), row * (sides + 1) + sides];
    n.fromBufferAttribute(normal, a).add(m.fromBufferAttribute(normal, b)).normalize();
    normal.setXYZ(a, n.x, n.y, n.z);
    normal.setXYZ(b, n.x, n.y, n.z);
  }
  return geometry;
}

/** Touw, draad of een gebogen buis langs punten, met een uv in meters. */
export function cord(points: readonly Point[], radius: number, { closed = false, sides = 6, steps = points.length * 6, tension = 0.5 }: { closed?: boolean; sides?: number; steps?: number; tension?: number } = {}): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), closed, 'catmullrom', tension);
  const geometry = new THREE.TubeGeometry(curve, steps, radius, sides, closed);
  const { uv } = geometry.attributes;
  const long = curve.getLength();
  for (let i = 0; i < uv!.count; i++) uv!.setXY(i, uv!.getX(i) * long, uv!.getY(i) * Math.PI * 2 * radius);
  return geometry;
}

let halm: THREE.BufferGeometry | null = null;
/** Eén halm van 14 cm met een knik erin, die naar +y groeit. */
function strawShape(): THREE.BufferGeometry {
  if (halm) return halm;
  const [position, normal]: [number[], number[]] = [[], []];
  const rows = [[0, 0, 1], [0.05, 0.002, 1.1], [0.1, 0.009, 0.9], [0.14, 0.022, 0.5]] as const;
  // Een smal strookje. De normalen wijzen uit elkaar, dus het licht valt erop als op een rond halmpje.
  for (const [y, bend, wide] of rows) for (const side of [-1, 1]) {
    position.push(side * 0.0019 * wide, y, bend);
    normal.push(side * 0.75, 0.1, 0.65);
  }
  halm = new THREE.BufferGeometry();
  halm.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  halm.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  halm.setIndex(rows.slice(1).flatMap((_, row) => [row * 2, row * 2 + 1, row * 2 + 2, row * 2 + 1, row * 2 + 3, row * 2 + 2]));
  return halm;
}

/** Losse halmen stro. Ze buigen mee, dus je loopt er gewoon doorheen. */
export function straws(spots: readonly Spot[], casts = true): THREE.InstancedMesh {
  const kept = spots.filter((_, i) => i % 20 < 20 * quality().detail);
  return markLoose(scatter(strawShape(), plain('#ffffff', 0.55, 0, { side: THREE.DoubleSide, through: '#6b5426', patches: 0 }), kept, casts), 'grass');
}

/** De kleur van één halm: meestal goudgeel, soms bruin of bijna wit. */
export function strawTone(random: () => number, light = 1): THREE.Color {
  const kind = random();
  const tone = new THREE.Color(kind < 0.12 ? '#8f7444' : kind < 0.3 ? '#e0cd98' : '#c9ab66');
  return tone.multiplyScalar(light * (0.75 + 0.4 * random()));
}
