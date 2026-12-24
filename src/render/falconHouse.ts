import * as THREE from 'three';
import { falconLayout } from '../maps/falconLayout';
import { wallLamp } from './lamps';
import { clay, flagstone, soldierCourse, toned, wornRect } from './masonry';
import { bake } from './bake';
import { drum, inMetres, slab, type Grain } from './metric';
import { buildWindow, type WindowOptions } from './panes';
import { quality } from './quality';
import { plain, surface } from './surface';
import { seededRandom } from './textures';

const { bounds, house, start, passage } = falconLayout;
const { left, back, right, eaves, ridge, overhang } = house;
const { clamp, lerp } = THREE.MathUtils;

/** Geschilderd hout: roomwit voor wat vastzit, donkergroen voor wat beweegt. */
const CREAM = '#e6e0d0';
const GREEN = '#2c4034';
/** Dikte van een muur, en hoe ver een kozijn daarin terug ligt. */
const WALL = 0.2;
const RECESS = 0.075;
const PLINTH = 0.26;
const QUARTER = Math.PI / 2;

type Point = readonly [x: number, y: number, z: number];
/** Welke kant een muur op kijkt: naar +z, naar +x of naar -x. */
type Facing = 'z' | 'x' | '-x';
const TURN: Record<Facing, number> = { z: 0, x: QUARTER, '-x': -QUARTER };

interface Hole { from: number; to: number; bottom: number; top: number }

export interface Hinge { hinge: THREE.Group; side: number }

/** Hoe hoog een muur komt voordat hij het dak raakt, bij een vleugel van twee keer `half` breed. */
const under = (half: number) => eaves + (overhang * (ridge - eaves)) / (half + overhang) - 0.06;
const TOP = {
  left: under((left.maxX - left.minX) / 2),
  right: under((right.maxX - right.minX) / 2),
  back: under((back.maxZ - back.minZ) / 2),
};
const MIDDLE = { left: (left.minX + left.maxX) / 2, right: (right.minX + right.maxX) / 2, back: (back.minZ + back.maxZ) / 2 };

let old: THREE.MeshStandardMaterial | null = null;
/** Metselwerk van een oud huis: vochtig en groen aan de voet, grauw onder de dakrand, en met strepen van de regen. */
const oldBrick = () => (old ??= surface('baksteenRood', {
  tint: '#f2dcd0', patches: 0.16, key: 'oud metselwerk',
  extend: (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', /* glsl */`#include <color_fragment>
      vec3 outside = inverseTransformDirection( normalize( vNormal ), viewMatrix );
      float cloudy = placeNoise( vPlace * vec3( 1.7, 1.1, 1.7 ) ), fine = placeNoise( vPlace * 11.0 );
      float runs = placeNoise( vec3( vPlace.x * 7.0, vPlace.y * 0.55, vPlace.z * 7.0 ) );
      // Naar de zon toe droogt een muur sneller.
      float shade = 0.45 + 0.55 * smoothstep( 0.35, - 0.3, dot( outside, worldSun ) );
      float damp = ( 1.0 - smoothstep( 0.12, 0.95, vPlace.y + ( cloudy - 0.5 ) * 0.7 + ( fine - 0.5 ) * 0.25 ) ) * shade;
      diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * vec3( 0.5, 0.58, 0.4 ) + vec3( 0.006, 0.011, 0.002 ), damp * 0.8 );
      float soot = smoothstep( 1.75, 2.75, vPlace.y + ( runs - 0.5 ) * 1.3 );
      diffuseColor.rgb *= 1.0 - 0.34 * soot;
      diffuseColor.rgb *= 1.0 - 0.26 * smoothstep( 0.62, 0.86, runs ) * smoothstep( 0.4, 1.2, vPlace.y );
// Hier en daar slaat zout uit de muur, het meest uit de voegen.
      float salt = smoothstep( 0.66, 0.9, placeNoise( vPlace * 1.35 + 31.0 ) + ( placeNoise( vPlace * 23.0 ) - 0.5 ) * 0.3 );
      diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.34, 0.31, 0.28 ), salt * 0.24 );`);
  },
}));

/** De golf van een holle pan, zoals in het recept `dakpan`: links een brede holte, rechts een rol. */
function pantile(x: number): number {
  const hollow = (0.3 * (x - 0.36) ** 2) / 0.13;
  const roll = 1.15 * Math.cos(clamp((x - 0.83) / 0.23, -1.3, 1.3) * QUARTER) - 0.15;
  const blend = clamp(0.5 + (0.5 * (roll - hollow)) / 0.16, 0, 1);
  return lerp(hollow, roll, blend) + 0.16 * blend * (1 - blend);
}

/** Bouwt het huis en geeft de twee garagedeuren terug, die los moeten blijven om open te kunnen. */
export function buildHouse(root: THREE.Object3D): Hinge[] {
  const random = seededRandom(613);
  const spread = (size: number) => (random() - 0.5) * 2 * size;
  const fine = quality().tier !== 'laag';
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, castShadow = true, parent = root) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };
  const brick = oldBrick();
  const cream = surface('geverfdHout', { tint: CREAM });
  const zinc = surface('zink');
  const oak = surface('houtDonker');
  const iron = plain('#26272a', 0.55, 0.7);
  /** Een blok tussen twee hoeken. */
  const block = (material: THREE.Material, [x0, x1]: readonly [number, number], [y0, y1]: readonly [number, number], [z0, z1]: readonly [number, number], grain: Grain = 'flat', castShadow = true) =>
    add(slab(x1 - x0, y1 - y0, z1 - z0, grain).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), material, castShadow);
  /** Zet iets dat naar +z kijkt tegen een muur. `at` is de plek langs de muur in de wereld. */
  const against = (object: THREE.Object3D, facing: Facing, plane: number, at: number, y: number, out = 0) => {
    const [x, z] = facing === 'z' ? [at, plane + out] : [plane + (facing === 'x' ? out : -out), at];
    object.position.set(x, y, z);
    object.rotation.y = TURN[facing];
    root.add(object);
    return object;
  };

  buildWalls();
  buildRoof();
  buildDetails();
  buildPassage();
  return buildGarage();

  /**
   * Een muur met gaten erin, met de buitenkant op `plane`. Op de hoek bij `corner` begint elke laag met een hele of een
   * kwart steen, zoals een metselaar het doet.
   */
  function facade(facing: Facing, plane: number, from: number, to: number, top: number, holes: readonly Hole[] = [], corner = to): void {
    const along = (v: number) => (facing === 'x' ? -v : v);
    const [a, b] = [along(from), along(to)].sort((p, q) => p - q) as [number, number];
    /** Links en rechts van een gat, zoals je de muur van buiten ziet. */
    const sides = (hole: Hole) => [along(hole.from), along(hole.to)].sort((p, q) => p - q) as [number, number];
    // Een gat tot op de grond hoort bij de omtrek, anders blijft er een dun drempeltje staan.
    const doors = holes.filter(({ bottom }) => bottom <= 0).map((hole) => ({ top: hole.top, x: sides(hole) })).sort((p, q) => p.x[0] - q.x[0]);
    const outline = [[a, 0], ...doors.flatMap(({ x, top: high }) => [[x[0], 0], [x[0], high], [x[1], high], [x[1], 0]]), [b, 0], [b, top], [a, top]];
    const shape = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
    for (const hole of holes.filter(({ bottom }) => bottom > 0)) {
      const [x0, x1] = sides(hole);
      shape.holes.push(new THREE.Path([[x0, hole.bottom], [x0, hole.top], [x1, hole.top], [x1, hole.bottom]].map(([x, y]) => new THREE.Vector2(x!, y!))));
    }
    const geometry = inMetres(new THREE.ExtrudeGeometry(shape, { depth: WALL, bevelEnabled: false }).translate(0, 0, -WALL));
    const uv = geometry.attributes.uv!;
    const shift = 0.004 * (along(corner) === a ? 1 : -1) - along(corner);
    for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) + shift);
    const wall = add(geometry, brick);
    against(wall, facing, plane, 0, 0);
  }

  /** Een raam in een gat, met een rollaag erboven. */
  function opening(facing: Facing, plane: number, at: number, bottom: number, top: number, options: Omit<WindowOptions, 'height'>, hasLintel = true): Hole {
    const { width } = options;
    against(buildWindow({ color: CREAM, sash: GREEN, ...options, height: top - bottom }), facing, plane, at, (bottom + top) / 2, -RECESS);
    if (hasLintel) lintel(facing, plane, at, width + 0.13, top);
    return { from: at - width / 2, to: at + width / 2, bottom, top };
  }

  function lintel(facing: Facing, plane: number, at: number, width: number, y: number): void {
    const bricks = new THREE.Group();
    add(slab(width, 0.21, 0.006, 'flat', 0.001).translate(0, 0.104, 0.001), surface('pleister', { tint: '#a39c90' }), false, bricks);
    for (const geometry of soldierCourse(width, random)) add(geometry.translate(-width / 2, 0, 0), clay(), false, bricks);
    against(bricks, facing, plane, at, y);
  }

  function buildWalls(): void {
    const [near, far] = [passage.maxZ, passage.minZ];
    const way: Hole = { from: far, to: near, bottom: 0, top: passage.height };
    const doors = { from: start.door.x - start.door.width / 2 - 0.09, to: start.door.x + start.door.width / 2 + 0.09, bottom: 0, top: start.door.height + 0.09 };
    facade('-x', left.minX, bounds.minZ - 0.6, left.maxZ, TOP.left, [
      way,
      opening('-x', left.minX, 1.3, 1, 2.1, { width: 1.2, columns: 2, bars: [1, 2], style: 'slaapkamer', seed: 3, curtains: 0.35 }),
      opening('-x', left.minX, -1.3, 1, 2.1, { width: 1.2, columns: 2, bars: [1, 2], style: 'slaapkamer', seed: 8, curtains: 0.6 }),
    ]);
    facade('x', left.maxX, back.maxZ, left.maxZ, TOP.left, [
      way,
      opening('x', left.maxX, 1, 0.95, 2.1, { width: 1.3, columns: 2, bars: [1, 2], style: 'woonkamer', seed: 5, curtains: 0.25, lit: true }),
    ]);
    facade('z', left.maxZ, left.minX, left.maxX, TOP.left, [
      opening('z', left.maxZ, MIDDLE.left, 0.95, 2.15, { width: 1.6, columns: 2, bars: [1, 2], style: 'woonkamer', seed: 11, curtains: 0.3 }),
    ]);
    facade('z', back.maxZ, left.maxX - WALL, right.minX + WALL, TOP.back, [
      opening('z', back.maxZ, house.doors.x, 0.14, 2.2, { width: house.doors.width, columns: 3, bars: [1, 3], sill: false, style: 'keuken', seed: 4, curtains: 0.1, lit: true }),
      opening('z', back.maxZ, 2.95, 0.95, 2.1, { width: 1.2, columns: 2, bars: [1, 2], style: 'keuken', seed: 9, curtains: 0.2 }),
    ], left.maxX);
    facade('-x', right.minX, back.maxZ, right.maxZ, TOP.right, [
      opening('-x', right.minX, -2.1, 0.95, 2.1, { width: 1.1, columns: 2, bars: [1, 2], style: 'schuur', seed: 6, curtains: 0 }),
    ]);
    facade('z', right.maxZ, right.minX, right.maxX, TOP.right, [doors], right.minX);
    lintel('z', right.maxZ, start.door.x, doors.to - doors.from + 0.1, doors.top + 0.01);

    // Een gladde, donkere plint houdt het opspattende water van de muur.
    const plinth = surface('pleister', { tint: '#6d6b66', grime: 0.75 });
    const strip = (facing: Facing, plane: number, from: number, to: number) => {
      const length = to - from;
      against(add(slab(length, PLINTH, 0.03, 'flat', 0.012).translate(0, PLINTH / 2, 0), plinth, false), facing, plane, (from + to) / 2, 0, 0.004);
    };
    strip('-x', left.minX, near + 0.06, left.maxZ + 0.018);
    strip('-x', left.minX, bounds.minZ - 0.2, far - 0.06);
    strip('x', left.maxX, near + 0.06, left.maxZ + 0.018);
    strip('x', left.maxX, back.maxZ, far - 0.06);
    strip('z', left.maxZ, left.minX - 0.018, left.maxX + 0.018);
    strip('z', back.maxZ, left.maxX, house.doors.x - house.doors.width / 2);
    strip('z', back.maxZ, house.doors.x + house.doors.width / 2, right.minX);
    strip('-x', right.minX, back.maxZ, right.maxZ + 0.018);
    strip('z', right.maxZ, right.minX - 0.018, doors.from);
    strip('z', right.maxZ, doors.to, right.maxX);

    gable(left, TOP.left, { width: 0.7, columns: 1, bars: [2, 2], style: 'slaapkamer', seed: 14, curtains: 0.5 }, 3.05, 3.7);
    gable(right, TOP.right, { width: 1, columns: 2, bars: [1, 2], style: 'schuur', seed: 15, curtains: 0 }, 2.95, 3.7);
  }

  /** Een puntgevel van staande planken met een latje over elke naad. */
  function gable({ minX, maxX, maxZ }: { minX: number; maxX: number; maxZ: number }, base: number, options: Omit<WindowOptions, 'height'>, bottom: number, top: number): void {
    const half = (maxX - minX) / 2;
    const middle = (minX + maxX) / 2;
    /** Hoe hoog de planken op deze plek komen. */
    const reach = (x: number) => base - 0.1 + (ridge - base) * (1 - Math.abs(x - middle) / (half + 0.03));
    const count = Math.round((maxX - minX) / 0.17);
    const each = (maxX - minX) / count;
    add(slab(maxX - minX, 0.05, 0.08, 'long').translate(middle, base + 0.01, maxZ + 0.015), cream);
    for (let i = 0; i < count; i++) {
      const [x0, x1] = [minX + i * each + 0.002, minX + (i + 1) * each - 0.002];
      const [y0, y1] = [reach(x0), reach(x1)];
      if (Math.min(y0, y1) < base + 0.05) continue;
      const shape = new THREE.Shape([[x0, base], [x1, base], [x1, y1], [x0, y0]].map(([x, y]) => new THREE.Vector2(x, y)));
      add(inMetres(new THREE.ExtrudeGeometry(shape, { depth: 0.022, bevelEnabled: false }).translate(0, 0, maxZ - 0.02 + random() * 0.004), 'up'), oak);
      if (fine) add(slab(0.036, y1 - base - 0.02, 0.016, 'up', 0.004).translate(x1, (base + y1) / 2, maxZ + 0.01), oak, false);
    }
    const pane = buildWindow({ color: CREAM, sash: GREEN, sill: false, ...options, height: top - bottom });
    pane.position.set(middle, (bottom + top) / 2, maxZ + 0.012);
    root.add(pane);
    add(slab(options.width + 0.14, 0.035, 0.1, 'long').translate(middle, bottom - 0.02, maxZ + 0.05), cream);
  }

  /** Het dak, vlak voor vlak: eerst de goot, dan de nok erboven. */
  function buildRoof(): void {
    const [x0, x1, x2, x3] = [left.minX - overhang, left.maxX + overhang, right.minX - overhang, right.maxX + overhang];
    const [z0, z1] = [back.minZ - overhang, back.maxZ + overhang];
    const [endLeft, endRight] = [left.maxZ + overhang, right.maxZ + overhang];
    const low = (x: number, z: number): Point => [x, eaves, z];
    const high = (x: number, z: number): Point => [x, ridge, z];
    const [cornerLeft, cornerRight] = [high(MIDDLE.left, MIDDLE.back), high(MIDDLE.right, MIDDLE.back)];
    const [tipLeft, tipRight] = [high(MIDDLE.left, endLeft), high(MIDDLE.right, endRight)];
    slope([low(x0, z0), low(x0, endLeft)], [cornerLeft, tipLeft], true);
    slope([low(x1, z1), low(x1, endLeft)], [cornerLeft, tipLeft], true);
    slope([low(x0, z0), low(x3, z0)], [cornerLeft, cornerRight], false);
    slope([low(x1, z1), low(x2, z1)], [cornerLeft, cornerRight], true);
    slope([low(x2, z1), low(x2, endRight)], [cornerRight, tipRight], true);
    slope([low(x3, z0), low(x3, endRight)], [cornerRight, tipRight], false);

    for (const [from, to] of [[cornerLeft, tipLeft], [cornerLeft, cornerRight], [cornerRight, tipRight], [low(x0, z0), cornerLeft], [low(x3, z0), cornerRight]] as const) ridgeTiles(from, to);
    // Een loden kilgoot waar twee dakvlakken elkaar onderaan raken.
    for (const [from, to] of [[low(x1, z1), cornerLeft], [low(x2, z1), cornerRight]] as const) beam(from, to, 0.24, 0.012, surface('zink', { tint: '#8c9094' }), 0.03, false);
    for (const [from, to] of [[low(x0, endLeft), tipLeft], [low(x1, endLeft), tipLeft], [low(x2, endRight), tipRight], [low(x3, endRight), tipRight]] as const) {
      // Windveren langs de puntgevels, met een smalle deklat erop.
      beam(from, to, 0.026, 0.2, cream, -0.03);
      beam(from, to, 0.05, 0.03, cream, 0.085);
    }
    for (const [x, , z] of [tipLeft, tipRight]) add(slab(0.075, 0.5, 0.032, 'up', 0.008).translate(x, ridge - 0.17, z + 0.026), cream);

    gutter(left.minX - overhang, z0, endLeft, -1);
    gutter(left.maxX + overhang, z1, endLeft, 1);
    gutter(right.minX - overhang, z1, endRight, -1);
    gutterAcross(x1, x2, z1);
  }

  function slope(edge: readonly [Point, Point], top: readonly [Point, Point], isSeen: boolean): void {
    const [a, b, c, d] = [edge[0], edge[1], top[1], top[0]].map((p) => new THREE.Vector3(...p)) as [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3];
    let along = b.clone().sub(a).normalize();
    let normal = along.clone().cross(d.clone().sub(a)).normalize();
    let from = a;
    if (normal.y < 0) {
      // Van buiten gezien loopt `along` altijd naar rechts.
      [along, normal, from] = [along.negate(), normal.negate(), b];
    }
    const up = normal.clone().cross(along);
    const place = (s: number, t: number, lift: number) => from.clone().addScaledVector(along, s).addScaledVector(up, t).addScaledVector(normal, lift);
    const corners = [a, b, c, d].map((p) => ({ s: p.clone().sub(from).dot(along), t: p.clone().sub(from).dot(up) }));
    const long = corners[2]!.t;
    const [lowEnds, highEnds] = [[corners[0]!.s, corners[1]!.s], [corners[3]!.s, corners[2]!.s]].map((pair) => pair.sort((p, q) => p - q)) as [[number, number], [number, number]];
    const leftAt = (t: number) => lerp(lowEnds[0], highEnds[0], t / long);
    const rightAt = (t: number) => lerp(lowEnds[1], highEnds[1], t / long);

    // De onderkant is een vlak van planken, en maakt ook de schaduw.
    const sheet = new THREE.BufferGeometry().setFromPoints([[leftAt(0), 0], [rightAt(long), long], [rightAt(0), 0], [leftAt(0), 0], [leftAt(long), long], [rightAt(long), long]].map(([s, t]) => place(s!, t!, -0.1)));
    sheet.setAttribute('uv', new THREE.Float32BufferAttribute([[leftAt(0), 0], [rightAt(long), long], [rightAt(0), 0], [leftAt(0), 0], [leftAt(long), long], [rightAt(long), long]].flat(), 2));
    sheet.computeVertexNormals();
    add(sheet, cream);

    const pans = surface('dakpanAntraciet', { relief: isSeen && fine ? 0.55 : 1, patches: 0.2 });
    const rows = Math.round(long / 0.33);
    const each = long / rows;
    if (!isSeen || !fine) {
      const flat = new THREE.BufferGeometry();
      const spots = [[leftAt(0), 0], [rightAt(0), 0], [rightAt(long), long], [leftAt(long), long]] as const;
      flat.setFromPoints(spots.map(([s, t]) => place(s, t, 0.03)));
      flat.setAttribute('uv', new THREE.Float32BufferAttribute(spots.flatMap(([s, t]) => [s, (t / each) * 0.33]), 2));
      flat.setIndex([0, 1, 2, 0, 2, 3]);
      flat.computeVertexNormals();
      add(flat, pans, false);
      return;
    }
    const profile = [0, 0.2, 0.42, 0.6, 0.7, 0.78, 0.86, 0.94];
    const position: number[] = [];
    const uv: number[] = [];
    const index: number[] = [];
    const put = (s: number, t: number, lift: number, v: number) => {
      const p = place(s, t, lift);
      position.push(p.x, p.y, p.z);
      uv.push(s, v);
      return position.length / 3 - 1;
    };
    for (let row = 0; row < rows; row++) {
      const [t0, t1] = [row * each - (row ? 0.012 : 0.045), (row + 1) * each];
      const first = Math.floor(Math.min(leftAt(t0), leftAt(t1)) / 0.22);
      const last = Math.ceil(Math.max(rightAt(t0), rightAt(t1)) / 0.22);
      const strips: [number, number, number, number][] = [];
      for (let column = first; column < last; column++) {
        // Pannen liggen nooit precies in het vlak.
        const [loose, sunk] = [spread(0.004), spread(0.006)];
        for (const share of profile) {
          const s = (column + share) * 0.22;
          const wave = pantile(share) * 0.046 + loose;
          const [s0, s1] = [clamp(s, leftAt(t0), rightAt(t0)), clamp(s, leftAt(t1), rightAt(t1))];
          strips.push([
            put(s0, t0 + sunk, wave + 0.026, row * 0.33 + 0.004), put(s1, t1, wave, row * 0.33 + 0.328),
            put(s0, t0 + sunk, wave + 0.026, row * 0.33 + 0.004), put(s0, t0 + sunk + 0.004, wave - 0.012, row * 0.33 + 0.02),
          ]);
        }
      }
      for (let i = 1; i < strips.length; i++) {
        const [p, q] = [strips[i - 1]!, strips[i]!];
        index.push(p[0], q[0], p[1], p[1], q[0], q[1], p[3], q[3], p[2], p[2], q[3], q[2]);
      }
    }
    const shape = new THREE.BufferGeometry();
    shape.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    shape.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    shape.setIndex(index);
    shape.computeVertexNormals();
    add(shape, pans, false);
  }

  /** Halfronde vorsten over een nok, elk een stukje over de vorige. */
  function ridgeTiles(from: Point, to: Point): void {
    const [a, b] = [new THREE.Vector3(...from), new THREE.Vector3(...to)];
    const count = Math.round(a.distanceTo(b) / 0.34);
    for (let i = 0; i < count; i++) {
      const tile = drum(0.118, 0.132, 0.39, fine ? 12 : 6, true, QUARTER, Math.PI).rotateX(QUARTER).rotateZ(spread(0.03)).rotateX(-0.02);
      const mesh = add(toned(tile, new THREE.Color('#565a60').multiplyScalar(0.75 + 0.45 * random())), surface('gebakkenKlei', { vertexColors: true, side: THREE.DoubleSide }), false);
      mesh.position.copy(a).lerp(b, (i + 0.5) / count);
      mesh.lookAt(b);
      mesh.position.y += 0.015 + spread(0.004);
    }
  }

  /** Een balk van het ene punt naar het andere, `lift` hoger. */
  function beam(from: Point, to: Point, wide: number, tall: number, material: THREE.Material, lift: number, castShadow = true): void {
    const [a, b] = [new THREE.Vector3(...from), new THREE.Vector3(...to)];
    const mesh = add(slab(wide, tall, a.distanceTo(b), 'long', 0.004), material, castShadow);
    mesh.position.copy(a).lerp(b, 0.5);
    mesh.position.y += lift;
    mesh.lookAt(b.x, b.y + lift, b.z);
  }

  /** Halfronde zinken goot langs z, met beugels. `out` is de kant waar het water valt. */
  function gutter(x: number, from: number, to: number, out: number): void {
    const at = x + out * 0.045;
    const long = to - from - 0.02;
    trough(long).rotateY(QUARTER).position.set(at, eaves - 0.005, (from + to) / 2);
    beam([x - out * 0.012, eaves - 0.03, from], [x - out * 0.012, eaves - 0.03, to], 0.024, 0.16, cream, 0);
    for (let z = from + 0.3; z < to; z += 0.62) bracket().position.set(at, eaves - 0.005, z);
  }
  function gutterAcross(from: number, to: number, z: number): void {
    trough(to - from + 0.1).position.set((from + to) / 2, eaves - 0.005, z + 0.045);
    beam([from, eaves - 0.03, z - 0.012], [to, eaves - 0.03, z - 0.012], 0.024, 0.16, cream, 0);
    for (let x = from + 0.3; x < to; x += 0.62) bracket().rotateY(QUARTER).position.set(x, eaves - 0.005, z + 0.045);
  }
  /** Een stuk goot langs x, met een kraal langs de rand en een dicht uiteinde. */
  function trough(long: number): THREE.Group {
    const group = new THREE.Group();
    root.add(group);
    const shell = surface('zink', { side: THREE.DoubleSide });
    add(drum(0.062, 0.062, long, fine ? 16 : 8, true, -QUARTER, Math.PI).rotateX(QUARTER).rotateY(QUARTER), shell, false, group);
    for (const side of [-1, 1]) {
      add(drum(0.0075, 0.0075, long, 6).rotateZ(QUARTER).translate(0, 0.002, side * 0.063), zinc, false, group);
      add(new THREE.CircleGeometry(0.062, 12, Math.PI, Math.PI).rotateY((side * Math.PI) / 2).translate((side * long) / 2, 0, 0), shell, false, group);
    }
    return group;
  }
  function bracket(): THREE.Mesh {
    return add(new THREE.TorusGeometry(0.066, 0.0055, 5, 14, Math.PI).rotateZ(Math.PI), zinc, false);
  }

  function buildDetails(): void {
    // Regenpijpen op de hoeken, met een zwanenhals onder de goot en beugels aan de muur.
    for (const [wallX, out, z] of [[left.minX, -1, left.maxZ - 0.16], [left.maxX, 1, left.maxZ - 0.16], [right.minX, -1, right.maxZ - 0.16]] as const) {
      const x = wallX + out * 0.05;
      const top = wallX + out * (overhang + 0.045);
      const neck = new THREE.CatmullRomCurve3([[top, eaves - 0.05], [top, eaves - 0.12], [x + out * 0.03, eaves - 0.3], [x, eaves - 0.38], [x, eaves - 0.48]].map(([px, py]) => new THREE.Vector3(px, py, z)));
      add(inMetres(new THREE.TubeGeometry(neck, 16, 0.035, 12)), zinc).geometry.computeVertexNormals();
      add(drum(0.035, 0.035, eaves - 0.56, 14).translate(x, (eaves - 0.4) / 2 + 0.04, z), zinc);
      add(drum(0.04, 0.047, 0.09, 14).translate(x, 0.05, z), iron);
      for (const y of [0.42, 1.24, eaves - 0.5]) {
        add(drum(0.04, 0.04, 0.026, 14).translate(x, y, z), zinc, false);
        add(slab(0.05, 0.014, 0.014).translate(x - out * 0.03, y, z), iron, false);
      }
    }

    // De schoorsteen: twee uitgemetselde lagen, een afdekplaat, lood om de voet en twee potten.
    const [cx, cz] = [2.65, MIDDLE.back];
    const stack = (w: number, y0: number, y1: number) => add(inMetres(new THREE.BoxGeometry(w, y1 - y0, w).translate(cx, (y0 + y1) / 2, cz)), brick);
    stack(0.7, ridge - 0.7, ridge + 0.78);
    stack(0.75, ridge + 0.56, ridge + 0.6225);
    stack(0.8, ridge + 0.6225, ridge + 0.75);
    add(slab(0.9, 0.06, 0.9, 'flat', 0.014).translate(cx, ridge + 0.79, cz), surface('hardsteen'));
    const lead = surface('zink', { tint: '#8c9094' });
    for (const side of [-1, 1]) add(slab(0.78, 0.02, 0.62, 'flat').rotateX(side * 0.76).translate(cx, ridge - 0.17, cz + side * 0.36), lead, false);
    add(slab(0.73, 0.5, 0.73, 'flat').translate(cx, ridge - 0.13, cz), lead, false);
    for (const dx of [-0.17, 0.17]) add(toned(drum(0.085, 0.115, 0.36, 18).translate(cx + dx, ridge + 0.99, cz), '#a8604a'), clay());

    // Lampen naast de tuindeuren, boven de garage en bij de doorgang, onder de dakrand.
    for (const [facing, plane, at] of [['z', back.maxZ, house.doors.x - 1.12], ['z', right.maxZ, start.door.x], ['x', left.maxX, passage.maxZ + 0.42]] as const) {
      against(wallLamp(), facing, plane, at, facing === 'z' && plane === right.maxZ ? 2.3 : 2.1);
    }

    // Klinken op de tuindeuren, en gietijzeren roosters in de muur.
    for (const side of [-1, 1]) {
      add(slab(0.03, 0.17, 0.008, 'flat', 0.003).translate(house.doors.x + side * 0.295, 1.08, back.maxZ - 0.026), iron, false);
      add(drum(0.008, 0.008, 0.1, 10).rotateZ(QUARTER).translate(house.doors.x + side * 0.25, 1.1, back.maxZ + 0.004), iron, false);
    }
    for (const [facing, plane, at] of [['z', back.maxZ, 2.3], ['x', left.maxX, 0], ['-x', left.minX, 0.2], ['-x', left.minX, -5], ['z', left.maxZ, -2.6]] as const) {
      const grille = new THREE.Group();
      add(slab(0.2, 0.125, 0.014, 'flat', 0.004), iron, false, grille);
      for (let i = 0; i < 7; i++) add(slab(0.012, 0.085, 0.016, 'flat', 0.004).translate((i - 3) * 0.024, 0, 0.008), iron, false, grille);
      against(grille, facing, plane, at, 0.42);
    }

    // Een buitenkraan bij het terras, met een koperen kop.
    const tap = new THREE.Group();
    const brass = plain('#a07a3c', 0.35, 0.9);
    add(slab(0.09, 0.5, 0.016, 'up').translate(0, 0.42, 0.008), oak, false, tap);
    add(drum(0.011, 0.011, 0.06, 10).rotateX(QUARTER).translate(0, 0.58, 0.04), brass, false, tap);
    add(drum(0.013, 0.013, 0.05, 10).translate(0, 0.565, 0.07), brass, false, tap);
    add(drum(0.009, 0.011, 0.04, 10).translate(0, 0.525, 0.072), brass, false, tap);
    add(slab(0.055, 0.008, 0.014).translate(0, 0.6, 0.066), brass, false, tap);
    against(tap, '-x', right.minX, -3.85, 0);
  }

  /** De doorgang door de linkervleugel: gemetselde wanden, een zoldering van balken en een lampje. */
  function buildPassage(): void {
    const { minZ, maxZ, height } = passage;
    const [from, to] = [left.minX + WALL - 0.01, left.maxX - WALL + 0.01];
    for (const [z, turn] of [[minZ, 0], [maxZ, Math.PI]] as const) {
      const wall = inMetres(new THREE.PlaneGeometry(to - from, height + 0.1).translate(0, height / 2 + 0.05, 0));
      add(wall.rotateY(turn).translate((from + to) / 2, 0, z), brick);
      block(surface('pleister', { tint: '#6d6b66', grime: 0.75 }), [left.minX + 0.02, left.maxX - 0.02], [0, PLINTH - 0.04], turn ? [z - 0.016, z + 0.01] : [z - 0.01, z + 0.016], 'flat', false);
    }
    // Planken met balken eronder.
    for (let x = left.minX + 0.12, i = 0; x < left.maxX - 0.02; x += 0.2, i++) block(oak, [x - 0.098, x + 0.098], [height + 0.03 + (i % 2) * 0.003, height + 0.06], [minZ, maxZ], 'long', false);
    for (let i = 0; i < 5; i++) {
      const x = lerp(left.minX + 0.45, left.maxX - 0.45, i / 4);
      block(oak, [x - 0.05, x + 0.05], [height - 0.055, height + 0.04], [minZ, maxZ], 'long', false);
    }
    // Een zwaar eiken kozijn om elke opening.
    for (const [x, out] of [[left.minX, -1], [left.maxX, 1]] as const) {
      const span = out < 0 ? [x - 0.045, x + 0.1] as const : [x - 0.1, x + 0.045] as const;
      block(oak, span, [height - 0.02, height + 0.17], [minZ - 0.17, maxZ + 0.17], 'long');
      for (const z of [minZ, maxZ]) block(oak, span, [0.05, height - 0.02], [z - 0.055, z + 0.055], 'up');
      for (const z of [minZ, maxZ]) block(surface('hardsteen'), [span[0] - 0.008, span[1] + 0.008], [0, 0.055], [z - 0.064, z + 0.064], 'flat', false);
    }
  }

  /** De garage in de rechtervleugel, waar elke ronde begint. */
  function buildGarage(): Hinge[] {
    const { door, wall } = start;
    const [doorLeft, doorRight] = [door.x - door.width / 2, door.x + door.width / 2];
    const inside = start.maxZ - wall;
    const [west, east, north] = [start.minX + wall, start.maxX - wall, start.minZ + wall];
    const boards = surface('hout', { tint: '#c9b9a4' });

    // Binnen: een muur opzij, planken achter en boven, en een betonnen vloer.
    add(inMetres(new THREE.PlaneGeometry(inside - start.minZ, start.height + 0.1).translate(0, start.height / 2, 0)).rotateY(-QUARTER).translate(east, 0.05, (inside + start.minZ) / 2), brick);
    block(brick, [start.maxX, right.maxX], [0, TOP.right], [start.minZ, right.maxZ]);
    for (let i = 0, count = Math.round((east - west) / 0.16); i < count; i++) {
      const each = (east - west) / count;
      const x = west + (i + 0.5) * each;
      block(boards, [x - each / 2 + 0.003, x + each / 2 - 0.003], [0.02, start.height], [north - 0.03, north - 0.004 + random() * 0.004], 'up', false);
    }
    block(plain('#17130f', 1), [west, east], [0, start.height], [start.minZ, north - 0.03]);
    for (let i = 0, count = Math.round((inside - north) / 0.19); i < count; i++) {
      const each = (inside - north) / count;
      block(boards, [west, east], [start.height + 0.002, start.height + 0.028], [north + i * each + 0.002, north + (i + 1) * each - 0.002], 'long', false);
    }
    block(plain('#17130f', 1), [west, east], [start.height + 0.028, start.height + 0.1], [start.minZ, inside]);
    for (const x of [west + 0.7, door.x - 0.35, door.x + 1.1, east - 0.5]) block(oak, [x - 0.04, x + 0.04], [start.height - 0.13, start.height + 0.01], [north, inside], 'long', false);
    const floor = new THREE.PlaneGeometry(start.maxX - start.minX - 0.02, start.maxZ - start.minZ - 0.02).rotateX(-QUARTER);
    add(inMetres(floor).translate((start.minX + start.maxX) / 2, 0.014, (start.minZ + start.maxZ) / 2), surface('beton', { tint: '#a29d94', patches: 0.35 }), false);
    hangTools(east, north);

    // Het kozijn, in het gat in de muur.
    const frontZ = start.maxZ;
    for (const [x0, x1] of [[doorLeft - 0.09, doorLeft - 0.004], [doorRight + 0.004, doorRight + 0.09]] as const) block(cream, [x0, x1], [0.05, door.height + 0.09], [frontZ - 0.14, frontZ + 0.012], 'up');
    for (const x of [doorLeft - 0.047, doorRight + 0.047]) block(surface('hardsteen'), [x - 0.052, x + 0.052], [0, 0.055], [frontZ - 0.14, frontZ + 0.022], 'flat', false);
    block(cream, [doorLeft - 0.004, doorRight + 0.004], [door.height + 0.004, door.height + 0.09], [frontZ - 0.14, frontZ + 0.012], 'long');
    // Een versleten dorpel van hardsteen, plat genoeg om overheen te lopen.
    add(inMetres(flagstone(wornRect(door.width, 0.26, random, 6, 0.004), 0.03, 0.01).translate(door.x, 0.024, frontZ - 0.05)), surface('hardsteen'), false);

    // Twee deuren die naar buiten openslaan.
    return [-1, 1].map((side): Hinge => {
      const hinge = new THREE.Group();
      hinge.position.set(side < 0 ? doorLeft : doorRight, 0, frontZ - 0.04);
      root.add(hinge);
      hinge.add(garageDoor(side, door.width / 2 - 0.008, door.height));
      return { hinge, side };
    });
  }

  /** Eén deur van staande planken met klampen en smeedijzeren gehengen. Het scharnier zit op x = 0. */
  function garageDoor(side: number, width: number, height: number): THREE.Group {
    const leaf = new THREE.Group();
    const paint = surface('geverfdHout', { tint: '#6d7f6c', grime: 0.6, patches: 0.18 });
    const across = (x: number) => -side * x;
    const count = 6;
    const each = (width - 0.004) / count;
    for (let i = 0; i < count; i++) {
      add(slab(each - 0.004, height - 0.045, 0.032, 'up', 0.007).translate(across((i + 0.5) * each), 0.03 + (height - 0.045) / 2, -0.004 + spread(0.0015)), paint, true, leaf);
    }
    add(slab(width - 0.02, height - 0.08, 0.006).translate(across(width / 2), height / 2, -0.004), plain('#1b1a17', 1), false, leaf);
    // Een Z van klampen aan de binnenkant, gehengen en een klink aan de buitenkant.
    for (const y of [0.3, height - 0.3]) {
      add(slab(width - 0.08, 0.12, 0.025, 'long').translate(across(width / 2), y, -0.036), paint, false, leaf);
      add(slab(width * 0.72, 0.042, 0.007, 'flat', 0.003).translate(across(width * 0.37), y, 0.0165), iron, false, leaf);
      add(drum(0.03, 0.03, 0.007, 14).rotateX(QUARTER).translate(across(width * 0.74), y, 0.0165), iron, false, leaf);
      add(drum(0.013, 0.013, 0.075, 10).translate(across(0.012), y, 0.018), iron, false, leaf);
      for (const x of [0.08, 0.24, 0.42, 0.58]) add(new THREE.SphereGeometry(0.0085, 8, 5).scale(1, 1, 0.6).translate(across(x), y, 0.02), iron, false, leaf);
    }
    const brace = add(slab(0.1, Math.hypot(width - 0.16, height - 0.72), 0.024, 'up'), paint, false, leaf);
    brace.position.set(across(width / 2), height / 2, -0.036);
    brace.rotation.z = -side * Math.atan2(width - 0.16, height - 0.72);
    add(slab(0.035, 0.2, 0.008, 'flat', 0.003).translate(across(width - 0.075), 1, 0.0165), iron, false, leaf);
    const ring = new THREE.TorusGeometry(0.036, 0.0055, 8, 24).rotateX(-0.12).translate(across(width - 0.075), 0.975, 0.027);
    add(ring, iron, false, leaf);
    if (side > 0) add(slab(0.05, height - 0.05, 0.016, 'up').translate(across(width - 0.002), height / 2 + 0.005, 0.019), paint, false, leaf);
    const whole = bake(leaf);
    for (const mesh of whole.children) mesh.castShadow = true;
    return whole;
  }

  /** Gereedschap plat tegen de wand, en een smalle plank met potten verf. */
  function hangTools(east: number, north: number): void {
    const handle = surface('houtLicht', { tint: '#c9ab84' });
    const steel = surface('roest', { tint: '#b9aca4' });
    const wallZ = north + 0.012;
    const stick = (x: number, y0: number, y1: number, r: number, lean: number) => add(drum(r, r * 0.9, y1 - y0, 10).rotateZ(lean).translate(x, (y0 + y1) / 2, wallZ + 0.024), handle, false);
    const blade = (outline: readonly (readonly [number, number])[], x: number, y: number, lean: number, depth = 0.008) =>
      add(inMetres(new THREE.ExtrudeGeometry(new THREE.Shape(outline.map(([px, py]) => new THREE.Vector2(px, py))), { depth, bevelEnabled: true, bevelThickness: 0.001, bevelSize: 0.0015, bevelSegments: 1 }).rotateZ(lean).translate(x, y, wallZ + 0.016)), steel, false);

    // Een schep, een hark, een schoffel en een bezem.
    stick(4.5, 0.42, 1.55, 0.016, 0.03);
    blade([[-0.1, 0], [-0.1, -0.2], [-0.05, -0.28], [0, -0.31], [0.05, -0.28], [0.1, -0.2], [0.1, 0]], 4.518, 0.44, 0.03);
    add(slab(0.13, 0.03, 0.03, 'long').translate(4.482, 1.56, wallZ + 0.024), handle, false);
    stick(4.95, 0.2, 1.62, 0.013, -0.02);
    add(slab(0.4, 0.03, 0.022).translate(4.94, 1.63, wallZ + 0.024), steel, false);
    for (let i = 0; i < 12; i++) add(slab(0.007, 0.08, 0.009).translate(4.94 + (i - 5.5) * 0.034, 1.69, wallZ + 0.024), steel, false);
    stick(5.4, 0.25, 1.58, 0.014, 0.015);
    blade([[-0.09, 0], [0.09, 0], [0.08, 0.05], [0.015, 0.075], [0.012, 0.16], [-0.012, 0.16], [-0.015, 0.075], [-0.08, 0.05]], 5.392, 1.6, 0.015);
    // Een zaag en een opgerold touw.
    blade([[0, 0], [0.5, 0.02], [0.5, 0.075], [0, 0.14]], 7.9, 1.36, 0.08, 0.002);
    add(new THREE.TorusGeometry(0.052, 0.016, 8, 20).scale(1, 1.15, 0.7).translate(7.84, 1.43, wallZ + 0.02), handle, false);
    for (let i = 0; i < 4; i++) add(new THREE.TorusGeometry(0.13 + spread(0.012), 0.009, 7, 30).scale(1, 1.15, 1).translate(8.75 + spread(0.012), 1.3 - i * 0.012, wallZ + 0.014 + i * 0.012), surface('touw'), false);
    // De plank.
    block(handle, [5.9, 7.4], [1.5, 1.522], [wallZ - 0.01, wallZ + 0.086], 'long', false);
    for (const x of [6.05, 7.25]) block(iron, [x - 0.01, x + 0.01], [1.38, 1.5], [wallZ - 0.008, wallZ + 0.01], 'flat', false);
    const tins = ['#8c3b2f', '#d6cfbd', '#3f5f72', '#5d7a68', '#b08a3e', '#6b6f73', '#c7c2b4'];
    let x = 5.98;
    for (let i = 0; x < 7.34; i++) {
      const [r, h] = [0.028 + random() * 0.014, 0.06 + random() * 0.07];
      x += r;
      if (random() > 0.18) {
        add(drum(r, r, h, 16).translate(x, 1.523 + h / 2, wallZ + 0.04), surface('verfMetaal', { tint: tins[i % tins.length]! }), false);
        add(drum(r * 1.03, r * 1.03, 0.006, 16).translate(x, 1.523 + h, wallZ + 0.04), zinc, false);
      }
      x += r + 0.012 + random() * 0.05;
    }
    // Een oud fietswiel aan de zijmuur.
    const wheel = new THREE.Group();
    add(new THREE.TorusGeometry(0.31, 0.016, 8, 48), plain('#1d1c1b', 0.9), false, wheel);
    add(new THREE.TorusGeometry(0.292, 0.008, 6, 48), steel, false, wheel);
    add(drum(0.018, 0.018, 0.07, 10).rotateX(QUARTER), steel, false, wheel);
    for (let i = 0; i < 18; i++) add(drum(0.0012, 0.0012, 0.28, 3).translate(0, 0.146, 0).rotateZ((i * Math.PI) / 9), steel, false, wheel);
    against(wheel, '-x', east, -0.9, 1.3, 0.045);
  }
}
