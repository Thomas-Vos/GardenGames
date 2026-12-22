import * as THREE from 'three';
import { ANIMALS, type AnimalKind } from '../sim/animals';
import { createAnimal } from './animals';

const WIDTH = 240;
const HEIGHT = 200;

let portraits: ReadonlyMap<AnimalKind, string> | null = null;

/** Van elk dier een plaatje voor in een menu. Wordt pas gemaakt als het nodig is. */
export function animalPortraits(): ReadonlyMap<AnimalKind, string> {
  return (portraits ??= draw());
}

function draw(): ReadonlyMap<AnimalKind, string> {
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  renderer.setSize(WIDTH, HEIGHT, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;

  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight('#dbe6ee', '#9a9078', 2.8));
  const sun = new THREE.DirectionalLight('#ffebcb', 3.2);
  sun.position.set(-1, 2, -1.5);
  scene.add(sun);
  const camera = new THREE.PerspectiveCamera(24, WIDTH / HEIGHT, 0.1, 10);
  const direction = new THREE.Vector3(-1, 0.4, -1).normalize();

  const result = new Map<AnimalKind, string>();
  for (const { kind } of ANIMALS) {
    const model = createAnimal(kind);
    // Genoeg tijd om te landen, zodat het dier gewoon staat.
    model.update({ x: 0, y: 0, z: 0, yaw: 0, speed: 0, pecks: 0 }, 0, 5);
    // De schaduw op de grond hoort niet op het plaatje.
    const flat: THREE.Object3D[] = [];
    model.root.traverse((part) => {
      if (part instanceof THREE.Mesh && !part.castShadow) flat.push(part);
    });
    for (const part of flat) part.removeFromParent();

    const { center, radius } = new THREE.Box3().setFromObject(model.root).getBoundingSphere(new THREE.Sphere());
    camera.position.copy(center).addScaledVector(direction, (radius * 0.76) / Math.sin(THREE.MathUtils.degToRad(camera.fov / 2)));
    camera.lookAt(center);
    scene.add(model.root);
    renderer.render(scene, camera);
    result.set(kind, renderer.domElement.toDataURL());
    scene.remove(model.root);
  }
  renderer.dispose();
  renderer.forceContextLoss();
  return result;
}
