import * as THREE from 'three';
import { house, tableLegs } from '../maps/house';
import { box, lambert } from './shapes';
import * as tex from './textures';

/** De keuken achter de keukendeur. Maten komen uit de map, zodat je botst op wat je ziet. */
export function buildKitchen(): THREE.Group {
  const root = new THREE.Group();
  const { front, wall, door, kitchen } = house;
  const { minX, maxX, minZ, maxZ, height, counter, cupboards, fridge, table, chair, bin, innerDoor } = kitchen;
  const length = maxX - minX;
  const width = maxZ - minZ;
  const [midX, midZ] = [(minX + maxX) / 2, (minZ + maxZ) / 2];

  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = root) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };
  /** Binnen komt geen zon, dus geven de materialen zelf een beetje licht. */
  const lit = (color: string, map: THREE.Texture | null = null) => {
    const material = lambert(color, map);
    material.emissive.set(color).multiplyScalar(0.3);
    material.emissiveMap = map;
    return material;
  };
  const wood = (x: number, y: number, color = '#ffffff') => {
    const texture = tex.planks('sign');
    texture.repeat.set(x, y);
    return lit(color, texture);
  };

  const plaster = lit('#d8c9a4');
  const white = lit('#d9d4c8');
  const cupboard = lit('#7f957f');
  const groove = lit('#55665a');
  const brass = lit('#c9b27a');
  const steel = lit('#9aa1a3');
  const dark = lit('#303335');
  const red = lit('#a4483a');
  const glow = new THREE.MeshBasicMaterial({ color: '#ffe2a0' });
  const tableWood = wood(1.5, 1);

  // Zachte donkere randen langs de muren en onder de meubels.
  const edgeMaterial = new THREE.MeshBasicMaterial({ map: tex.wallShadow(), transparent: true, opacity: 0.45, depthWrite: false });
  const spotMaterial = new THREE.MeshBasicMaterial({ map: tex.contactShadow(), transparent: true, opacity: 0.5, depthWrite: false });
  const edge = (x: number, z: number, size: number, turn: number) => {
    const plane = new THREE.PlaneGeometry(size, 0.4).rotateX(-Math.PI / 2).translate(0, 0, 0.2).rotateY(turn);
    const mesh = new THREE.Mesh(plane, edgeMaterial);
    mesh.position.set(x, 0.003, z);
    root.add(mesh);
  };
  const spot = (x: number, z: number, w: number, d = w) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), spotMaterial);
    mesh.position.set(x, 0.004, z);
    root.add(mesh);
  };

  // --- Vloer, muren en plafond ---
  const floorTexture = tex.kitchenFloor();
  floorTexture.repeat.set(length / 1.2, width / 1.2);
  add(box(length, 0.02, width), lit('#ffffff', floorTexture), midX, -0.01, midZ);
  add(box(wall, 0.02, door.width), lit('#8d8a84'), front + wall / 2, -0.01, door.z);
  add(box(length, 0.05, width), white, midX, height + 0.025, midZ);
  add(box(0.05, height, width), plaster, maxX + 0.025, height / 2, midZ);
  add(box(length, height, 0.05), plaster, midX, height / 2, minZ - 0.025);
  const skin = 0.02;
  add(box(length, height, skin), plaster, midX, height / 2, maxZ - skin / 2);
  const doorLeft = door.z - door.width / 2;
  const doorRight = door.z + door.width / 2;
  for (const [from, to] of [[minZ, doorLeft], [doorRight, maxZ]] as const) {
    add(box(skin, height, to - from), plaster, minX + skin / 2, height / 2, (from + to) / 2);
    add(box(0.03, 0.12, to - from), white, minX + skin + 0.015, 0.06, (from + to) / 2);
    edge(minX, (from + to) / 2, to - from, Math.PI / 2);
  }
  add(box(skin, height - door.height, door.width), plaster, minX + skin / 2, (height + door.height) / 2, door.z);
  add(box(length, 0.12, 0.03), white, midX, 0.06, maxZ - skin - 0.015);
  const innerLeft = innerDoor.x - innerDoor.width / 2;
  const innerRight = innerDoor.x + innerDoor.width / 2;
  for (const [from, to] of [[minX, innerLeft], [innerRight, maxX]] as const) add(box(to - from, 0.12, 0.03), white, (from + to) / 2, 0.06, minZ + 0.015);
  edge(midX, minZ, length, 0);
  edge(midX, maxZ, length, Math.PI);

  // --- Dichte deur naar de rest van het huis ---
  add(box(innerDoor.width, innerDoor.height, 0.03), white, innerDoor.x, innerDoor.height / 2, minZ + 0.015);
  add(box(innerDoor.width - 0.16, innerDoor.height - 0.1, 0.03), wood(1, 1, '#d8b48c'), innerDoor.x, innerDoor.height / 2 - 0.05, minZ + 0.03);
  for (const y of [0.55, 1.45]) add(box(innerDoor.width - 0.4, 0.7, 0.02), wood(1, 0.5, '#c39f78'), innerDoor.x, y, minZ + 0.05);
  add(new THREE.SphereGeometry(0.035, 8, 6), brass, innerDoor.x + innerDoor.width / 2 - 0.15, 1, minZ + 0.08);

  // --- Aanrecht en bovenkastjes langs de achterwand ---
  const counterLength = counter.endZ - minZ;
  const counterZ = (minZ + counter.endZ) / 2;
  const face = maxX - counter.depth + 0.04;
  add(box(counter.depth - 0.04, counter.top - 0.15, counterLength), cupboard, (face + maxX) / 2, (counter.top - 0.15) / 2 + 0.1, counterZ);
  add(box(counter.depth - 0.12, 0.1, counterLength), dark, maxX - (counter.depth - 0.12) / 2, 0.05, counterZ);
  add(box(counter.depth, 0.05, counterLength), wood(1, 3), maxX - counter.depth / 2, counter.top - 0.025, counterZ);
  add(box(0.02, cupboards.bottom - counter.top, counterLength), lit('#c6d2cf'), maxX - 0.01, (cupboards.bottom + counter.top) / 2, counterZ);
  const upperHeight = cupboards.top - cupboards.bottom;
  add(box(cupboards.depth, upperHeight, counterLength), cupboard, maxX - cupboards.depth / 2, cupboards.bottom + upperHeight / 2, counterZ);
  edge(face, counterZ, counterLength, -Math.PI / 2);

  const stoveZ = minZ + 1.15;
  const sinkZ = minZ + 2.3;
  const doors = 6;
  for (let i = 0; i < doors; i++) {
    const z = minZ + ((i + 0.5) * counterLength) / doors;
    const line = minZ + (i * counterLength) / doors;
    if (i) add(box(0.012, 0.68, 0.015), groove, face - 0.004, 0.48, line);
    if (i) add(box(0.012, upperHeight - 0.06, 0.015), groove, maxX - cupboards.depth - 0.004, cupboards.bottom + upperHeight / 2, line);
    add(new THREE.SphereGeometry(0.02, 6, 5), brass, face - 0.015, 0.74, z);
    add(new THREE.SphereGeometry(0.02, 6, 5), brass, maxX - cupboards.depth - 0.015, cupboards.bottom + 0.1, z);
  }
  // Fornuis met een pan
  add(box(0.03, 0.74, 0.62), steel, face - 0.012, 0.49, stoveZ);
  add(box(0.02, 0.4, 0.48), dark, face - 0.032, 0.42, stoveZ);
  add(box(0.03, 0.03, 0.5), steel, face - 0.05, 0.68, stoveZ);
  for (let i = 0; i < 4; i++) add(new THREE.CylinderGeometry(0.022, 0.022, 0.03, 8).rotateZ(Math.PI / 2), dark, face - 0.035, 0.79, stoveZ - 0.2 + i * 0.13);
  add(box(0.5, 0.012, 0.58), dark, maxX - 0.33, counter.top + 0.006, stoveZ);
  add(new THREE.CylinderGeometry(0.13, 0.12, 0.16, 12), red, maxX - 0.24, counter.top + 0.09, stoveZ - 0.13);
  add(new THREE.CylinderGeometry(0.135, 0.135, 0.02, 12), red, maxX - 0.24, counter.top + 0.18, stoveZ - 0.13);
  add(new THREE.SphereGeometry(0.022, 6, 5), dark, maxX - 0.24, counter.top + 0.205, stoveZ - 0.13);
  // Gootsteen met kraan
  add(box(0.4, 0.014, 0.52), steel, maxX - 0.34, counter.top + 0.007, sinkZ);
  add(box(0.32, 0.006, 0.42), lit('#5d6466'), maxX - 0.34, counter.top + 0.016, sinkZ);
  add(new THREE.CylinderGeometry(0.018, 0.022, 0.26, 8), steel, maxX - 0.09, counter.top + 0.13, sinkZ);
  add(box(0.2, 0.028, 0.028), steel, maxX - 0.18, counter.top + 0.26, sinkZ);
  // Potjes op het aanrecht
  for (const [i, color] of ['#c9b27a', '#8c5f4a', '#6f8aa0'].entries()) {
    add(new THREE.CylinderGeometry(0.055, 0.055, 0.15 + i * 0.03, 8), lit(color), maxX - 0.13, counter.top + 0.075 + i * 0.015, counter.endZ - 0.2 - i * 0.15);
  }

  // --- Koelkast ---
  const fridgeX = maxX - fridge.depth / 2;
  add(box(fridge.depth, fridge.height - 0.04, fridge.width), lit('#cfd6d2'), fridgeX, fridge.height / 2 + 0.02, fridge.z);
  add(box(0.012, 0.015, fridge.width), groove, maxX - fridge.depth - 0.002, 1.25, fridge.z);
  for (const [y, h] of [[1.5, 0.3], [0.95, 0.4]] as const) add(box(0.03, h, 0.03), steel, maxX - fridge.depth - 0.025, y, fridge.z - fridge.width / 2 + 0.08);
  for (const [y, z, color] of [[1.52, 0.05, '#d9c26a'], [1.42, 0.16, '#b5705c'], [1.05, 0.1, '#7fa3b8']] as const) {
    add(box(0.008, 0.1, 0.08), lit(color), maxX - fridge.depth - 0.004, y, fridge.z + z);
  }

  // --- Eettafel met stoelen ---
  spot(table.x, table.z, table.width * 1.35, table.depth * 1.6);
  add(box(table.width, table.thickness, table.depth), tableWood, table.x, table.top - table.thickness / 2, table.z);
  add(box(table.width - 0.2, 0.07, table.depth - 0.2), tableWood, table.x, table.top - table.thickness - 0.03, table.z);
  for (const { x, z } of tableLegs()) add(box(0.07, table.top - table.thickness, 0.07), tableWood, x, (table.top - table.thickness) / 2, z);
  // Fruitschaal
  add(new THREE.CylinderGeometry(0.17, 0.09, 0.07, 12), white, table.x, table.top + 0.035, table.z);
  for (const [x, z, color] of [[-0.06, 0.02, '#b0503c'], [0.06, 0.05, '#c79a3f'], [0.01, -0.07, '#8aa04a']] as const) {
    add(new THREE.IcosahedronGeometry(0.055, 1), lit(color), table.x + x, table.top + 0.095, table.z + z);
  }
  const { size, seat, back } = chair;
  const chairWood = wood(0.6, 0.6, '#d3a678');
  for (const { x, z, turn } of kitchen.chairs) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = turn;
    root.add(g);
    spot(x, z, size * 1.8);
    add(box(size, 0.04, size), chairWood, 0, seat - 0.02, 0, g);
    const leg = size / 2 - 0.025;
    for (const a of [-1, 1]) {
      add(box(0.04, seat - 0.04, 0.04), chairWood, a * leg, (seat - 0.04) / 2, leg, g);
      add(box(0.04, back, 0.04), chairWood, a * leg, back / 2, -leg, g);
    }
    for (const y of [0.64, 0.86]) add(box(size - 0.06, 0.1, 0.025), chairWood, 0, y, -leg, g);
    add(box(size - 0.08, 0.03, 0.025), chairWood, 0, 0.2, leg, g);
  }

  // --- Lamp boven de tafel ---
  add(new THREE.CylinderGeometry(0.006, 0.006, 0.75, 4), dark, table.x, height - 0.375, table.z);
  const shade = lambert('#a4483a');
  shade.side = THREE.DoubleSide;
  shade.emissive.set('#5a231a');
  add(new THREE.CylinderGeometry(0.07, 0.24, 0.2, 12, 1, true), shade, table.x, height - 0.8, table.z).castShadow = false;
  add(new THREE.IcosahedronGeometry(0.06, 1), glow, table.x, height - 0.85, table.z).castShadow = false;
  // Kort bereik, zodat het licht binnen blijft.
  const light = new THREE.PointLight('#ffcf8f', 2.2, 3, 1.4);
  light.position.set(table.x, height - 0.95, table.z);
  root.add(light);

  // --- Prullenbak ---
  spot(bin.x, bin.z, bin.r * 3.4);
  add(new THREE.CylinderGeometry(bin.r, bin.r * 0.88, bin.height - 0.06, 12), steel, bin.x, (bin.height - 0.06) / 2, bin.z);
  add(new THREE.CylinderGeometry(bin.r * 0.8, bin.r, 0.06, 12), dark, bin.x, bin.height - 0.03, bin.z);

  // --- Klok en plank aan de muur ---
  add(new THREE.CylinderGeometry(0.17, 0.17, 0.03, 16).rotateX(Math.PI / 2), dark, table.x, 1.95, maxZ - 0.035);
  add(new THREE.CylinderGeometry(0.145, 0.145, 0.01, 16).rotateX(Math.PI / 2), white, table.x, 1.95, maxZ - 0.052);
  add(box(0.012, 0.1, 0.006), dark, table.x, 1.99, maxZ - 0.06);
  add(box(0.075, 0.012, 0.006), dark, table.x - 0.035, 1.95, maxZ - 0.06);
  add(box(0.9, 0.035, 0.16), chairWood, 9.2, 1.4, minZ + 0.08);
  for (const [i, color] of ['#d9d4c8', '#7fa3b8', '#d9d4c8', '#b5705c'].entries()) {
    add(new THREE.CylinderGeometry(0.05, 0.04, 0.1, 8), lit(color), 8.88 + i * 0.21, 1.467, minZ + 0.09);
  }
  return root;
}
