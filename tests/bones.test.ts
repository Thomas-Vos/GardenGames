import * as THREE from 'three';
import { expect, it } from 'vitest';
import { Bones, withBones } from '../src/render/bones';

const joint = () => new THREE.Object3D() as THREE.Bone;
const wearer = (bones: Bones) => {
  const mesh = new THREE.SkinnedMesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial());
  mesh.bind(bones, new THREE.Matrix4());
  return new THREE.Group().add(mesh);
};
const renderer = { initTexture: () => {} } as unknown as THREE.WebGLRenderer;
const at = (bones: Bones) => bones.boneMatrices![12];

it('rekent een skelet één keer per beeld uit, en elk beeld opnieuw', () => {
  const bone = joint();
  const bones = new Bones([bone]);
  const root = wearer(bones);
  for (const x of [1, 2]) {
    bone.matrixWorld.makeTranslation(x, 0, 0);
    withBones(renderer, [root], () => {
      expect(at(bones)).toBe(x);
      // Three.js vraagt hier nog een keer om, voor de schaduw en voor het spiegelbeeld.
      bone.matrixWorld.makeTranslation(9, 0, 0);
      bones.update();
      expect(at(bones)).toBe(x);
    });
  }
});

it('laat een skelet dat niet meegegeven is gewoon bewegen', () => {
  const bone = joint();
  const stranger = new Bones([bone]);
  bone.matrixWorld.makeTranslation(3, 0, 0);
  withBones(renderer, [], () => stranger.update());
  expect(at(stranger)).toBe(3);
});

it('laat na een fout in het tekenen niets vaststaan', () => {
  const bone = joint();
  const bones = new Bones([bone]);
  expect(() => withBones(renderer, [wearer(bones)], () => { throw new Error('kapot'); })).toThrow('kapot');
  bone.matrixWorld.makeTranslation(4, 0, 0);
  bones.update();
  expect(at(bones)).toBe(4);
});
