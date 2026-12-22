import * as THREE from 'three';
import { loft, lumpy, merge, painted } from './shapes';
import { contactShadow } from './textures';

const SKIN = '#d9a98a';
const HAIR = '#5a3f2b';
const SHIRT = '#e4e0d6';
const SHORTS = '#2f6f9f';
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
  // Een ruim T-shirt over een korte broek, met blote benen en voeten.
  const parts = [
    loft([
      { y: 0.27, z: 0, w: 0.11, h: 0.09, color: SHORTS },
      { y: 0.31, z: 0, w: 0.143, h: 0.113, color: SHORTS },
      { y: 0.38, z: 0, w: 0.143, h: 0.113, color: SHORTS },
    ], 10, 1, 1),
    loft([
      { y: 0.35, z: 0, w: 0.158, h: 0.126, color: SHIRT },
      { y: 0.45, z: 0, w: 0.148, h: 0.118, color: SHIRT },
      { y: 0.56, z: 0, w: 0.142, h: 0.108, color: SHIRT },
      { y: 0.625, z: 0, w: 0.095, h: 0.078, color: SHIRT },
    ], 10, 1, 1),
    painted(new THREE.TorusGeometry(0.056, 0.011, 4, 10).rotateX(Math.PI / 2).translate(0, 0.632, 0), '#cfcabd'),
  ];
  for (const side of [-1, 1]) {
    parts.push(
      painted(new THREE.CylinderGeometry(0.066, 0.074, 0.13, 7).translate(side * 0.072, 0.25, 0), SHORTS),
      painted(new THREE.CylinderGeometry(0.046, 0.034, 0.2, 7).translate(side * 0.072, 0.12, 0), SKIN),
      painted(new THREE.IcosahedronGeometry(0.045, 1).scale(1, 0.65, 1.7).translate(side * 0.074, 0.03, -0.03), SKIN),
    );
  }
  return merge(...parts);
}

/** Het hoofd draait om de nek, dus nul is de onderkant van de kin. */
function face(): THREE.BufferGeometry {
  const parts = [
    painted(new THREE.CylinderGeometry(0.045, 0.05, 0.06, 7), SKIN),
    painted(new THREE.IcosahedronGeometry(0.15, 2).scale(1, 0.98, 0.95).translate(0, 0.155, 0), SKIN),
    // Kort haar over de kruin en het achterhoofd; het voorhoofd blijft vrij.
    painted(lumpy(0.152, 2, 0.04).scale(1, 0.92, 1).translate(0, 0.192, 0.026), HAIR),
    painted(new THREE.OctahedronGeometry(0.018, 1).translate(0, 0.145, -0.148), '#cf9576'),
  ];
  for (const side of [-1, 1]) {
    parts.push(
      painted(new THREE.IcosahedronGeometry(0.019, 1).scale(0.8, 1.15, 0.6).translate(side * 0.054, 0.17, -0.133), DARK),
      painted(new THREE.OctahedronGeometry(0.0055, 0).translate(side * 0.05, 0.178, -0.146), '#ffffff'),
      painted(new THREE.IcosahedronGeometry(0.024, 1).scale(1, 0.7, 0.4).translate(side * 0.088, 0.122, -0.112), '#d68a76'),
      painted(new THREE.IcosahedronGeometry(0.028, 1).scale(0.5, 1, 0.8).translate(side * 0.15, 0.15, 0), SKIN),
    );
  }
  return merge(...parts);
}

const arm = () => merge(
  painted(new THREE.CylinderGeometry(0.046, 0.058, 0.1, 7).translate(0, -0.04, 0), SHIRT),
  painted(new THREE.CylinderGeometry(0.034, 0.028, 0.12, 7).translate(0, -0.135, 0), SKIN),
  painted(new THREE.IcosahedronGeometry(0.035, 1).translate(0, -0.205, 0), SKIN),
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
