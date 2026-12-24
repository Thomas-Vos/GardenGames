import * as THREE from 'three';
import { drum, inMetres, slab } from './metric';
import { buildWindow } from './panes';
import { quality } from './quality';
import { plain, surface } from './surface';
import type { SurfaceName } from './surfaces';
import { seededRandom } from './textures';

export interface NeighbourOptions {
  /** Breed langs de nok, en diep van voor naar achter. */
  width: number;
  depth: number;
  /** Hoogte van de muren, en hoeveel het dak daar nog bovenuit komt. */
  eaves: number;
  rise: number;
  brick?: Extract<SurfaceName, 'baksteenRood' | 'baksteenGeel' | 'baksteenGrijs' | 'baksteenAntraciet' | 'baksteenWit' | 'betonsteen' | 'pleister'>;
  roof?: 'dakpan' | 'dakpanAntraciet';
  /** Geverfde rabatdelen in deze kleur, in plaats van steen. */
  boards?: THREE.ColorRepresentation;
  /** Kleur van kozijnen en dakranden. */
  trim?: THREE.ColorRepresentation;
  /** Alleen de bovenverdieping krijgt ramen, als er een schutting voor de rest staat. */
  upstairsOnly?: boolean;
  seed?: number;
}

const DOORS = ['#2f4a3c', '#24384f', '#6e2b26', '#38322c', '#8b8f8a'] as const;

/**
 * Een huis buiten de tuin, om overheen de schutting te zien. De nok loopt langs x, de voorkant kijkt naar +z en het midden
 * staat op de oorsprong. De achterkant is kaal. Voeg hem met `bakeGarden` samen met de rest van de tuin.
 */
export function neighbourHouse({
  width, depth, eaves, rise, brick = 'baksteenRood', roof = 'dakpan', boards, trim = '#e4e0d4', upstairsOnly = false, seed = 1,
}: NeighbourOptions): THREE.Group {
  const random = seededRandom(seed * 733 + Math.round(width * 10));
  const fine = quality().tier !== 'laag';
  const root = new THREE.Group();
  root.name = 'huis van de buren';
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, castShadow = false) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    root.add(mesh);
    return mesh;
  };
  const wall = surface(brick, { grime: 0.4 });
  const paint = surface('geverfdHout', { tint: trim });
  const [halfW, halfD] = [width / 2, depth / 2];
  const slope = Math.atan2(rise, halfD);

  // --- Muren: een doos met twee puntgevels ---
  const outline = new THREE.Shape([[-halfD, 0], [halfD, 0], [halfD, eaves], [0, eaves + rise], [-halfD, eaves]].map(([x, y]) => new THREE.Vector2(x, y)));
  const body = new THREE.ExtrudeGeometry(outline, { depth: width, bevelEnabled: false }).rotateY(Math.PI / 2).translate(-halfW, 0, 0);
  add(inMetres(body), boards === undefined ? wall : plain('#2a2622', 1), true);

  if (boards !== undefined) {
    // Rabatdelen: elke plank hangt een stukje over de plank eronder. Een stenen plint houdt ze droog.
    const cladding = surface('geverfdHout', { tint: boards, grime: 0.3 });
    const step = 0.17;
    add(slab(width + 0.05, 0.36, depth + 0.05).translate(0, 0.18, 0), wall);
    const plank = (long: number, y: number, put: (g: THREE.BufferGeometry) => THREE.BufferGeometry) => {
      const geometry = fine ? slab(long, step + 0.03, 0.018, 'long', 0.004) : inMetres(new THREE.BoxGeometry(long, step + 0.03, 0.018), 'long');
      add(put(geometry.rotateX(-0.07 + (random() - 0.5) * 0.008).translate(0, y + step / 2, 0.018)), cladding);
    };
    for (let y = 0.36; y < eaves + rise - 0.1; y += step) {
      if (y < eaves) plank(width + 0.04, y, (g) => g.translate(0, 0, halfD));
      const long = Math.min(depth, (2 * (eaves + rise - y) * halfD) / rise);
      for (const side of [-1, 1]) plank(long, y, (g) => g.rotateY((side * Math.PI) / 2).translate(side * halfW, 0, 0));
    }
    for (const x of [-1, 1]) add(slab(0.1, eaves - 0.3, 0.1, 'up').translate(x * halfW, 0.3 + (eaves - 0.3) / 2, halfD), paint);
  }

  // --- Dak ---
  const over = { front: 0.32, side: 0.14 };
  const long = Math.hypot(halfD, rise) + over.front;
  const tiles = surface(roof);
  const [cos, sin] = [Math.cos(slope), Math.sin(slope)];
  /** Van het dakvlak naar de tuin: `up` is langs het dak vanaf de nok naar beneden, `out` haaks erop. */
  const onRoof = (geometry: THREE.BufferGeometry, side: number, down: number, out: number, x = 0) =>
    geometry.rotateX(slope).translate(x, eaves + rise - down * sin + out * cos, down * cos + out * sin).rotateY(side > 0 ? 0 : Math.PI);
  for (const side of [1, -1]) {
    // v loopt omhoog over het dak.
    add(onRoof(inMetres(new THREE.PlaneGeometry(width + over.side * 2, long)).rotateX(-Math.PI / 2), side, long / 2, 0.075), tiles, true);
    // De onderkant, en de gebogen voet van de onderste pannen.
    add(onRoof(slab(width + over.side * 2 - 0.02, 0.06, long - 0.03, 'long'), side, long / 2 - 0.01, 0.035), paint);
    // Boeiboord en goot.
    const [edgeY, edgeZ] = [eaves + rise - long * sin, long * cos];
    const put = (g: THREE.BufferGeometry) => (side > 0 ? g : g.rotateY(Math.PI));
    add(put(slab(width + over.side * 2, 0.2, 0.025, 'long').translate(0, edgeY - 0.05, edgeZ - 0.02)), paint);
    if (side > 0) {
      const gutter = drum(0.065, 0.065, width + over.side * 2, 14, true, Math.PI / 2, Math.PI).rotateZ(Math.PI / 2).rotateX(-Math.PI / 2);
      add(gutter.translate(0, edgeY + 0.045, edgeZ + 0.065), surface('zink', { side: THREE.DoubleSide }));
      const x = (random() < 0.5 ? -1 : 1) * (halfW - 0.16);
      const pipe = surface('zink');
      add(drum(0.04, 0.04, eaves - 0.25, 12).translate(x, (eaves - 0.25) / 2, halfD + 0.07), pipe);
      const run = edgeZ + 0.06 - halfD - 0.07;
      add(drum(0.04, 0.04, Math.hypot(run, 0.3), 12).rotateX(Math.atan2(run, 0.3)).translate(x, eaves - 0.12, halfD + 0.07 + run / 2), pipe);
      for (let y = 0.5; y < eaves - 0.4; y += 1.4) add(drum(0.047, 0.047, 0.03, 12).translate(x, y, halfD + 0.07), pipe);
    }
  }
  // Windveren langs de puntgevels.
  for (const side of [1, -1]) for (const end of [1, -1]) {
    add(onRoof(slab(0.028, 0.19, long, 'long'), side, long / 2, 0.012, end * (halfW + over.side)), paint);
  }
  // Nokvorsten, elk een stukje over de vorige.
  const caps = Math.round((width + over.side * 2) / 0.36);
  for (let i = 0; i < caps; i++) {
    const x = -halfW - over.side + ((i + 0.5) * (width + over.side * 2)) / caps;
    add(drum(0.115, 0.128, 0.4, fine ? 12 : 6, true, Math.PI, Math.PI).rotateZ(Math.PI / 2 + 0.012).rotateX(Math.PI).translate(x, eaves + rise + 0.045, 0), surface(roof, { side: THREE.DoubleSide, relief: 0.15 }), i === 0);
  }

  // --- Schoorsteen, met lood om de voet en een pot erop ---
  const [chimneyX, chimneyZ] = [(random() < 0.5 ? -1 : 1) * width * (0.22 + 0.1 * random()), -0.35];
  const chimneyWall = boards === undefined ? wall : surface('baksteenRood');
  add(slab(0.72, 1.5, 0.52, 'flat', 0.004).translate(chimneyX, eaves + rise + 0.32, chimneyZ), chimneyWall, true);
  add(slab(0.82, 0.07, 0.62).translate(chimneyX, eaves + rise + 1.1, chimneyZ), surface('beton'), true);
  add(slab(0.78, 0.3, 0.6, 'flat', 0.01).translate(chimneyX, eaves + rise - 0.2, chimneyZ), plain('#5c6166', 0.6, 0.4));
  for (const dx of [-0.17, 0.17]) add(drum(0.085, 0.11, 0.32, 14).translate(chimneyX + dx, eaves + rise + 1.28, chimneyZ), surface('terracotta'), true);

  // --- Op het dak: een dakraam of zonnepanelen ---
  if (random() < 0.45 && width > 6) {
    const [columns, rows] = [3 + Math.floor(random() * 3), long > 3.4 ? 2 : 1];
    const left = -Math.sign(chimneyX) * width * 0.16;
    for (let i = 0; i < columns; i++) for (let j = 0; j < rows; j++) {
      const [x, down] = [left + (i - (columns - 1) / 2) * 1.04, 0.95 + j * 1.3];
      add(onRoof(slab(1.01, 0.035, 1.27, 'flat', 0.004), 1, down, 0.17, x), plain('#c3c7ca', 0.35, 0.9));
      add(onRoof(new THREE.PlaneGeometry(0.95, 1.21).rotateX(-Math.PI / 2), 1, down, 0.19, x), plain('#0c1524', 0.12, 0.3, { patches: 0.05 }));
    }
  } else {
    const count = random() < 0.5 ? 1 : 2;
    for (let i = 0; i < count; i++) {
      const x = -Math.sign(chimneyX) * (0.6 + i * 2.1);
      const pane = buildWindow({ width: 0.8, height: 1.1, color: '#4b4f52', sill: false, proud: 0.09, style: 'slaapkamer', seed: seed + i, curtains: 0.1 });
      pane.position.set(x, eaves + rise - 1.5 * sin + 0.08 * cos, 1.5 * cos + 0.08 * sin);
      pane.rotation.x = slope - Math.PI / 2;
      root.add(pane);
    }
  }

  // --- Ramen en een achterdeur ---
  /** Boven elk raam een rollaag: stenen op hun kant. */
  const lintel = (x: number, y: number, wide: number, turn = 0, z = halfD) => {
    if (boards !== undefined || brick === 'pleister') return;
    add(slab(wide + 0.2, 0.21, 0.02, 'flat', 0.003).translate(x, y + 0.105, 0).rotateY(turn).translate(turn ? Math.sign(turn) * z : 0, 0, turn ? 0 : z), surface(brick, { tint: '#d8d0c8', relief: 0.8 }));
  };
  const put = (options: Parameters<typeof buildWindow>[0], x: number, y: number) => {
    const pane = buildWindow({ color: trim, sill: boards === undefined ? 'hardsteen' : false, ...options });
    pane.position.set(x, y, halfD + (boards === undefined ? 0 : 0.035));
    pane.traverse((part) => { part.castShadow = false; });
    root.add(pane);
    lintel(x, y + options.height / 2, options.width);
  };
  const bays = Math.max(1, Math.round(width / 2.9));
  const upper = Math.min(eaves - 0.95, 3.75);
  const bars: readonly [number, number] = random() < 0.4 ? [2, 2] : [1, 1];
  for (let i = 0; i < bays; i++) {
    const x = (i - (bays - 1) / 2) * (width / bays);
    const wide = i % 2 ? 0.95 : 1.55;
    put({ width: wide, height: 1.2, columns: wide > 1.2 ? 2 : 1, bars, style: 'slaapkamer', seed: seed * 7 + i, curtains: 0.25 + 0.45 * random() }, x, upper);
    if (upstairsOnly) continue;
    if (i % 3 === 1) {
      // De achterdeur, met een ruit erin en een stoepje ervoor.
      const color = DOORS[Math.floor(random() * DOORS.length)]!;
      add(slab(0.92, 1.05, 0.05, 'up').translate(x, 0.6, halfD + 0.02), surface('geverfdHout', { tint: color }));
      put({ width: 0.98, height: 1.15, color, sill: false, style: 'keuken', seed: seed * 7 + i + 50, curtains: 0 }, x, 1.68);
      add(slab(1.3, 0.12, 0.6).translate(x, 0.06, halfD + 0.3), surface('beton', { grime: 0.5 }));
    } else {
      put({ width: 1.95, height: 1.5, columns: 2, rows: 2, style: i ? 'keuken' : 'woonkamer', seed: seed * 7 + i + 50, curtains: 0.15 + 0.3 * random() }, x, 1.6);
    }
  }
  // In elke puntgevel een zolderraam.
  for (const side of [1, -1]) {
    const pane = buildWindow({ width: 0.8, height: 1, color: trim, sill: boards === undefined ? 'hardsteen' : false, bars, style: 'slaapkamer', seed: seed * 7 + 90 + side, curtains: 0.4 });
    pane.position.set(side * (halfW + (boards === undefined ? 0 : 0.035)), eaves + rise * 0.28, 0);
    pane.rotation.y = (side * Math.PI) / 2;
    pane.traverse((part) => { part.castShadow = false; });
    root.add(pane);
    lintel(0, eaves + rise * 0.28 + 0.5, 0.8, (side * Math.PI) / 2, halfW);
  }
  return root;
}
