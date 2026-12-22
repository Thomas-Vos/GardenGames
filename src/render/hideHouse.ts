import * as THREE from 'three';
import { hideHouseThings, rooms, type HouseLook } from '../maps/hideHouseThings';
import { box, lambert } from './shapes';
import * as tex from './textures';
import { buildThing, type Looks } from './things';

/** Zoveel licht geven de materialen zelf. Binnen komt geen zon, en je moet overal goed kunnen zien. */
const GLOW = 0.42;

/** De kamers die er alleen bij Hide & seek zijn. Plekken en maten komen uit de map. */
export function buildHideHouse(): THREE.Group {
  const root = new THREE.Group();
  root.name = 'de rest van het huis';
  const lit = (color: string, map: THREE.Texture | null = null) => {
    const material = lambert(color, map);
    material.emissive.set(color).multiplyScalar(GLOW);
    material.emissiveMap = map;
    return material;
  };
  const planks = (color: string, x = 1, y = 1) => {
    const texture = tex.planks('sign');
    texture.repeat.set(x, y);
    return lit(color, texture);
  };
  const looks: Looks<HouseLook> = {
    plaster: lit('#d8c9a4'), warmPlaster: lit('#cdb893'), coolPlaster: lit('#a9b8ae'), tilePlaster: lit('#a8c0c6'),
    white: lit('#d9d4c8'), wood: planks('#d3a678', 0.6, 0.6), darkWood: planks('#96714f', 0.6, 0.6),
    brick: lit('#ffffff', tex.bricks('house')), soot: lit('#2a2725'),
    glow: new THREE.MeshBasicMaterial({ color: '#ffe2a0' }), glass: new THREE.MeshBasicMaterial({ color: '#b9d5e2' }),
    sofa: lit('#5f7d72'), cushion: lit('#c79a4f'), curtain: lit('#a4553f'), curtainDark: lit('#8c4635'),
    blanket: lit('#6b7fa3'), sheet: lit('#d6d8d2'), carton: lit('#b58a58'), wicker: lit('#ffffff', tex.wicker()),
    leaf: lit('#ffffff', tex.leaves()), terracotta: lit('#a8694f'), dark: lit('#303335'), steel: lit('#9aa1a3'),
    bear: lit('#8c5f3f'), bearLight: lit('#cba77c'), coatRed: lit('#a4483a'), coatBlue: lit('#4f6d8c'), coatYellow: lit('#c9a63f'),
    bookRed: lit('#9c4a3b'), bookBlue: lit('#4a6d86'), bookGreen: lit('#5f7a4c'), water: lit('#8fb6c4'),
  };
  for (const thing of hideHouseThings) root.add(buildThing(thing, looks));

  // --- Vloeren ---
  const carpet = lit('#8b7f97');
  const floors: Record<keyof typeof rooms, () => THREE.Material> = {
    hal: () => planks('#c79c74', 5, 1.2),
    woonkamer: () => planks('#dcb48a', 3, 3),
    slaapkamer: () => carpet,
    badkamer: () => {
      const tiles = tex.kitchenFloor();
      tiles.repeat.set(2, 3.6);
      return lit('#c9dde0', tiles);
    },
  };
  const flat = (material: THREE.Material, minX: number, maxX: number, minZ: number, maxZ: number, y: number) => {
    const mesh = new THREE.Mesh(box(maxX - minX, 0.02, maxZ - minZ), material);
    mesh.position.set((minX + maxX) / 2, y, (minZ + maxZ) / 2);
    root.add(mesh);
  };
  for (const [name, { minX, maxX, minZ, maxZ }] of Object.entries(rooms)) flat(floors[name as keyof typeof rooms](), minX, maxX, minZ, maxZ, -0.01);
  const { hal, woonkamer, slaapkamer, badkamer } = rooms;
  // De drempels onder de muren.
  const sill = lit('#8d8a84');
  flat(sill, hal.minX, hal.maxX, hal.maxZ, badkamer.minZ, -0.01);
  flat(sill, hal.minX, hal.maxX, woonkamer.maxZ, hal.minZ, -0.01);
  flat(sill, woonkamer.maxX, slaapkamer.minX, woonkamer.minZ, woonkamer.maxZ, -0.01);
  // Kleden, zo dun dat je er gewoon overheen loopt.
  flat(lit('#8a4f42'), 7.1, 9.5, -4.2, -3.1, 0);
  flat(lit('#c9b27a'), 7.24, 9.36, -4.06, -3.24, 0.002);
  flat(lit('#b9a7c4'), 11.1, 12, -3, -1.6, 0);
  flat(lit('#7f9aa8'), 11.75, 12.5, 4.05, 4.6, 0);

  // --- Zachte donkere randen langs de muren ---
  const edgeMaterial = new THREE.MeshBasicMaterial({ map: tex.wallShadow(), transparent: true, opacity: 0.4, depthWrite: false });
  const edge = (x: number, z: number, length: number, turn: number) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(length, 0.4).rotateX(-Math.PI / 2).translate(0, 0, 0.2).rotateY(turn), edgeMaterial);
    mesh.position.set(x, 0.015, z);
    root.add(mesh);
  };
  for (const { minX, maxX, minZ, maxZ } of Object.values(rooms)) {
    edge((minX + maxX) / 2, minZ, maxX - minX, 0);
    edge((minX + maxX) / 2, maxZ, maxX - minX, Math.PI);
    edge(minX, (minZ + maxZ) / 2, maxZ - minZ, Math.PI / 2);
    edge(maxX, (minZ + maxZ) / 2, maxZ - minZ, -Math.PI / 2);
  }

  // Binnen valt geen zon, dus schaduw van losse spullen kost alleen tekentijd.
  root.traverse((object) => (object.castShadow = false));
  return root;
}
