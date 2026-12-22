import * as THREE from 'three';
import { loft, lumpy, merge, painted, type Ring } from './shapes';
import { contactShadow } from './textures';

const SKIN = '#d9a98a';
const HAIR = '#7a4a2a';
const CREAM = '#e2d6b4';
const RED = '#b5533f';
const JEANS = '#4f6682';
const BOOT = '#d0a033';
const DARK = '#2a2220';
const SHOULDER = { x: 0.135, y: 0.6 };
/** Hoe ver de arm omhoog gaat bij het zwaaien, in radialen vanaf recht naar beneden. */
const WAVE = 2.75;

export interface ChildView {
  root: THREE.Group;
  /** `calling` is waar zolang het kindje roept. */
  update(dt: number, calling: boolean): void;
}

function trunk(): THREE.BufferGeometry {
  // Een gestreepte trui boven een tuinbroek.
  const sweater = Array.from({ length: 9 }, (_, i): Ring[] => {
    const y = 0.4 + i * 0.028;
    const w = 0.142 - Math.max(0, i - 5) * 0.012;
    const color = i % 2 ? RED : CREAM;
    return [{ y, z: 0, w, h: w * 0.78, color }, { y: y + 0.0279, z: 0, w, h: w * 0.78, color }];
  }).flat();
  const parts = [
    loft([
      { y: 0.27, z: 0, w: 0.11, h: 0.09, color: JEANS },
      { y: 0.32, z: 0, w: 0.15, h: 0.12, color: JEANS },
      { y: 0.42, z: 0, w: 0.15, h: 0.12, color: JEANS },
    ], 10, 1, 1),
    loft(sweater, 10, 1, 1),
    painted(new THREE.BoxGeometry(0.15, 0.13, 0.02).translate(0, 0.46, -0.112), JEANS),
    painted(new THREE.BoxGeometry(0.05, 0.05, 0.01).translate(0, 0.46, -0.126), '#5d7896'),
  ];
  for (const side of [-1, 1]) {
    parts.push(
      painted(new THREE.CylinderGeometry(0.058, 0.055, 0.2, 7).translate(side * 0.07, 0.22, 0), JEANS),
      painted(new THREE.CylinderGeometry(0.062, 0.058, 0.13, 7).translate(side * 0.07, 0.085, 0), BOOT),
      painted(new THREE.IcosahedronGeometry(0.06, 1).scale(1, 0.75, 1.5).translate(side * 0.07, 0.04, -0.035), BOOT),
      painted(new THREE.BoxGeometry(0.024, 0.15, 0.012).translate(side * 0.055, 0.575, -0.1), JEANS),
    );
  }
  return merge(...parts);
}

/** Het hoofd draait om de nek, dus nul is de onderkant van de kin. */
function face(): THREE.BufferGeometry {
  const parts = [
    painted(new THREE.CylinderGeometry(0.045, 0.05, 0.06, 7), SKIN),
    painted(new THREE.IcosahedronGeometry(0.15, 2).scale(1, 0.98, 0.95).translate(0, 0.155, 0), SKIN),
    // Haar over het achterhoofd, met een pony en twee knotjes.
    painted(lumpy(0.16, 2, 0.05).translate(0, 0.185, 0.03), HAIR),
    painted(new THREE.OctahedronGeometry(0.018, 1).translate(0, 0.145, -0.148), '#cf9576'),
  ];
  for (const side of [-1, 1]) {
    parts.push(
      painted(lumpy(0.055, 1, 0.12).translate(side * 0.135, 0.275, 0.03), HAIR),
      painted(new THREE.TorusGeometry(0.03, 0.01, 4, 8).rotateY(Math.PI / 2 - side * 0.7).translate(side * 0.105, 0.25, 0.02), RED),
      painted(new THREE.IcosahedronGeometry(0.019, 1).scale(0.8, 1.15, 0.6).translate(side * 0.054, 0.17, -0.133), DARK),
      painted(new THREE.OctahedronGeometry(0.0055, 0).translate(side * 0.05, 0.178, -0.146), '#ffffff'),
      painted(new THREE.IcosahedronGeometry(0.024, 1).scale(1, 0.7, 0.4).translate(side * 0.088, 0.122, -0.112), '#d68a76'),
      painted(new THREE.IcosahedronGeometry(0.028, 1).scale(0.5, 1, 0.8).translate(side * 0.15, 0.15, 0), SKIN),
    );
  }
  return merge(...parts);
}

const arm = () => merge(
  painted(new THREE.CylinderGeometry(0.036, 0.042, 0.18, 7).translate(0, -0.08, 0), CREAM),
  painted(new THREE.CylinderGeometry(0.044, 0.044, 0.035, 7).translate(0, -0.165, 0), RED),
  painted(new THREE.IcosahedronGeometry(0.037, 1).translate(0, -0.205, 0), SKIN),
);

/** Het kindje dat om het slablaadje roept. Kijkt net als de dieren naar -z. */
export function createChild(): ChildView {
  const root = new THREE.Group();
  root.name = 'kindje';
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const joint = (parent: THREE.Object3D, geometry: THREE.BufferGeometry, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'kindje';
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(0.75, 0.75).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: contactShadow(), transparent: true, opacity: 0.5, depthWrite: false }),
  );
  shadow.position.y = 0.012;
  const body = new THREE.Group();
  root.add(shadow, body);
  joint(body, trunk(), 0, 0, 0);
  const head = joint(body, face(), 0, 0.665, 0);
  const mouth = joint(head, painted(new THREE.IcosahedronGeometry(0.03, 1).scale(1, 1, 0.4), '#8c3a34'), 0, 0.09, -0.133);
  const left = joint(body, arm(), -SHOULDER.x, SHOULDER.y, 0);
  const right = joint(body, arm(), SHOULDER.x, SHOULDER.y, 0);

  let time = 0;
  let excited = 0;
  return {
    root,
    update(dt, calling) {
      time += dt;
      excited += (Number(calling) - excited) * Math.min(1, dt * 8);
      body.position.y = Math.abs(Math.sin(time * 7)) * 0.045 * excited;
      right.rotation.z = 0.2 + (WAVE - 0.2 + Math.sin(time * 11) * 0.22) * excited;
      left.rotation.z = -0.2 - Math.sin(time * 1.6) * 0.03;
      head.rotation.z = Math.sin(time * 1.3) * 0.05 + Math.sin(time * 7) * 0.06 * excited;
      head.rotation.y = Math.sin(time * 0.7) * 0.25 * (1 - excited);
      // Dicht is een smalle glimlach, open is roepen.
      mouth.scale.y = 0.25 + (0.45 + 0.4 * Math.abs(Math.sin(time * 9))) * excited;
    },
  };
}
