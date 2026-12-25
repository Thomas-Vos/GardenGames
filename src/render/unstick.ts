import * as THREE from 'three';

/**
 * Liggen twee vlakken precies op dezelfde plek, zoals bij twee muren die samen een hoek vormen, dan kiest de videokaart per
 * beeldpunt en per beeld een andere van de twee. Dat flikkert. `unstick` zoekt zulke vlakken en maakt het grootste ding aan
 * die kant een haartje kleiner. Het kleinste ligt dan altijd bovenop, zoals een kozijn op een muur.
 */

/** Zoveel meter schuift een vlak op. Van dichtbij zie je dat niet, en van twintig meter afstand is het nog genoeg. */
const STEP = 0.0015;
/** Vlakken die minder dan dit uit elkaar liggen, tellen als dezelfde plek. */
const CLOSE = 0.0008;
/** Wat dunner is dan dit, schuift in zijn geheel op. Aan een dun plaatje zou je zien dat het nog dunner wordt. */
const THIN = 0.012;
/** Zoveel meter moeten twee vlakken elkaar minstens overlappen. */
const OVERLAP = 0.01;
/** Zo vaak kan een vlak hoogstens opschuiven. */
const MOST = 4;

const AXES = ['x', 'y', 'z'] as const;
type Axis = (typeof AXES)[number];

interface Item { mesh: THREE.Mesh; box: THREE.Box3; volume: number }

/** Staat dit recht, dus alleen in kwartslagen gedraaid? Alleen dan liggen de zijkanten precies op de rand van zijn doos. */
function isStraight({ elements: e }: THREE.Matrix4): boolean {
  for (let column = 0; column < 3; column++) {
    const sizes = [0, 1, 2].map((row) => Math.abs(e[column * 4 + row]!));
    const most = Math.max(...sizes);
    if (sizes.filter((size) => size > most * 1e-4).length !== 1) return false;
  }
  return true;
}

/** De vormen mogen gedeeld zijn: er verandert alleen iets aan `matrix` van de meshes, die in de wereld staan. */
export function unstick(meshes: readonly THREE.Mesh[]): void {
  const items: Item[] = [];
  const size = new THREE.Vector3();
  for (const mesh of meshes) {
    if (!isStraight(mesh.matrix)) continue;
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    const box = mesh.geometry.boundingBox!.clone().applyMatrix4(mesh.matrix);
    box.getSize(size);
    items.push({ mesh, box, volume: size.x * size.y * size.z });
  }
  // Van klein naar groot: wat al geteld is, ligt erbovenop.
  items.sort((a, b) => a.volume - b.volume);
  for (const axis of AXES) for (const side of ['min', 'max'] as const) settle(items, axis, side);
}

function settle(items: readonly Item[], axis: Axis, side: 'min' | 'max'): void {
  const [u, v] = AXES.filter((other) => other !== axis) as [Axis, Axis];
  /** Alle vlakken bij elkaar die ongeveer even ver liggen, met hoe vaak ze al opgeschoven zijn. */
  const planes = new Map<number, { item: Item; at: number; steps: number }[]>();
  for (const item of items) {
    const at = item.box[side][axis];
    const slot = Math.round(at / CLOSE);
    let steps = 0;
    for (const near of [slot - 1, slot, slot + 1]) {
      for (const other of planes.get(near) ?? []) {
        if (Math.abs(other.at - at) > CLOSE || other.steps < steps) continue;
        const [a, b] = [item.box, other.item.box];
        const isOver = [u, v].every((along) => Math.min(a.max[along], b.max[along]) - Math.max(a.min[along], b.min[along]) > OVERLAP);
        if (isOver) steps = other.steps + 1;
      }
    }
    const thick = item.box.max[axis] - item.box.min[axis];
    // Een los vel heeft geen dikte, en ligt dus vanzelf al bovenop.
    if (steps > MOST || thick < 1e-5) steps = 0;
    planes.set(slot, [...(planes.get(slot) ?? []), { item, at, steps }]);
    if (steps > 0) retreat(item, axis, side, steps * STEP, thick);
  }
}

const [move, scale, back] = [new THREE.Matrix4(), new THREE.Matrix4(), new THREE.Matrix4()];

/** Schuift één kant zoveel meter naar binnen. De kant ertegenover blijft waar hij is. */
function retreat({ mesh, box }: Item, axis: Axis, side: 'min' | 'max', by: number, thick: number): void {
  const at = new THREE.Vector3();
  if (thick < THIN) {
    at[axis] = side === 'min' ? by : -by;
    mesh.matrix.premultiply(move.makeTranslation(at));
    return;
  }
  at[axis] = box[side === 'min' ? 'max' : 'min'][axis];
  const size = new THREE.Vector3(1, 1, 1);
  size[axis] = 1 - by / thick;
  move.makeTranslation(at);
  scale.makeScale(size.x, size.y, size.z);
  back.makeTranslation(at.negate());
  mesh.matrix.premultiply(back).premultiply(scale).premultiply(move);
}
