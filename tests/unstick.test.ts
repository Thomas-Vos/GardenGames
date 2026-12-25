import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { unstick } from '../src/render/unstick';

const block = (size: readonly [number, number, number], at: readonly [number, number, number], turn = 0) => {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size));
  mesh.matrix.makeRotationY(turn).setPosition(...at);
  return mesh;
};
const boxOf = (mesh: THREE.Mesh) => new THREE.Box3().setFromObject(new THREE.Mesh(mesh.geometry.clone().applyMatrix4(mesh.matrix)));

describe('vlakken op dezelfde plek', () => {
  it('gaan bij een hoek van twee muren uit elkaar, zonder dat er een kier ontstaat', () => {
    // De lange muur loopt door tot de buitenkant van de korte.
    const long = block([6, 3, 0.2], [0, 1.5, 0]);
    const short = block([0.2, 3, 4], [2.9, 1.5, 1.9], 0);
    unstick([long, short]);
    const [a, b] = [boxOf(long), boxOf(short)];
    expect(Math.abs(a.max.x - b.max.x)).toBeGreaterThan(0.001);
    expect(Math.abs(a.min.z - b.min.z)).toBeGreaterThan(0.001);
    expect(Math.abs(a.max.x - 3)).toBeLessThan(0.005);
    expect(a.min.x).toBeCloseTo(-3, 6);
  });

  it('laten het kleinste ding bovenop liggen', () => {
    const wall = block([6, 3, 0.2], [0, 1.5, 0]);
    const frame = block([1, 1, 0.1], [0, 1.5, 0.05]);
    unstick([wall, frame]);
    expect(boxOf(frame).max.z).toBeCloseTo(0.1, 6);
    expect(boxOf(wall).max.z).toBeLessThan(0.099);
  });

  it('blijven liggen als ze elkaar niet raken, of schuin staan', () => {
    const [left, right] = [block([1, 1, 1], [0, 0, 0]), block([1, 1, 1], [3, 0, 0])];
    const [straight, crooked] = [block([1, 1, 1], [9, 0, 0]), block([1, 1, 1], [9, 0, 0], 0.3)];
    const before = [left, right, straight, crooked].map(({ matrix }) => matrix.clone());
    unstick([left, right]);
    unstick([crooked]);
    expect([left, right, straight, crooked].every(({ matrix }, i) => matrix.equals(before[i]!))).toBe(true);
  });
});
