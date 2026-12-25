import * as THREE from 'three';

/** Zoveel dieren tegelijk krijgen al hun haren en veren. */
const MOST = 5;
/** Tot zoveel meter zie je losse haren, en zo dichtbij wil je ze altijd zien. */
const FARTHEST = 3.5;
const NEAREST = 1.1;

/**
 * Binnen `reach` meter tekenen we een dier in alle fijnheid, daarbuiten een eenvoudige versie. In een volle schuur schuift
 * die grens naar je toe: honderden haarlagen over elkaar zijn het zwaarste wat er is, en in de drukte zie je ze niet.
 */
export const closeUp = { reach: FARTHEST };

/** Hoe ver alle dieren van de camera staan. De grens schuift rustig, anders verspringen er dieren. */
export function crowdAt(distances: number[], dt: number): void {
  const next = [...distances].sort((a, b) => a - b)[MOST] ?? FARTHEST;
  const wanted = THREE.MathUtils.clamp(next - 0.05, NEAREST, FARTHEST);
  closeUp.reach = wanted < closeUp.reach ? wanted : Math.min(wanted, closeUp.reach + dt * 1.5);
}

/** Wisselt tussen een fijne en een eenvoudige versie op de grens die voor alle dieren geldt. */
export class CloseUp extends THREE.LOD {
  override update(camera: THREE.Camera): void {
    const far = this.levels[1];
    if (far) far.distance = closeUp.reach;
    super.update(camera);
  }
}
