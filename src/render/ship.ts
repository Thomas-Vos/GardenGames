import * as THREE from 'three';
import { merge, painted, triangles } from './shapes';

/** De kleuren van een oud bronzen beeld, met wat groene aanslag. */
const TONES = { hull: '#5b4a39', band: '#b79a62', deck: '#8a7350', wood: '#6b5740', sail: '#cfc9b2', shade: '#aeb09a', dark: '#2b2621' };

const twice = [-1, 1] as const;
const at = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Een rondhout of touw tussen twee punten. */
function spar(from: THREE.Vector3, to: THREE.Vector3, r: number, color: string): THREE.BufferGeometry {
  const along = to.clone().sub(from);
  const middle = from.clone().add(to).multiplyScalar(0.5);
  const turn = new THREE.Quaternion().setFromUnitVectors(at(0, 1, 0), along.clone().normalize());
  return painted(new THREE.CylinderGeometry(r * 0.75, r, along.length(), 6).applyQuaternion(turn).translate(middle.x, middle.y, middle.z), color);
}

/** Een vlak uit rijen punten, met een eigen kleur per rij. Alle rijen zijn even lang. */
function sheet(rows: readonly (readonly THREE.Vector3[])[], colors: readonly string[]): THREE.BufferGeometry {
  const points: THREE.Vector3[] = [];
  const tones: THREE.Color[] = [];
  for (let i = 0; i < rows.length - 1; i++) {
    const tone = new THREE.Color(colors[i % colors.length]);
    for (let j = 0; j < rows[i]!.length - 1; j++) {
      const [a, b, c, d] = [rows[i]![j]!, rows[i]![j + 1]!, rows[i + 1]![j]!, rows[i + 1]![j + 1]!];
      points.push(a, b, c, b, d, c);
      for (let k = 0; k < 6; k++) tones.push(tone);
    }
  }
  const shape = triangles(points, tones);
  shape.setAttribute('uv', new THREE.Float32BufferAttribute(points.flatMap(({ x, y, z }) => [(x + z) * 0.35, y * 0.35]), 2));
  return shape;
}

/** Doorsneden van achter naar voren: plek, halve breedte, hoogte van de reling en van de kiel. */
const STATIONS = [
  [-0.6, 0.1, 0.36, 0.16], [-0.52, 0.135, 0.34, 0.05], [-0.3, 0.165, 0.3, 0.01], [0, 0.175, 0.28, 0],
  [0.28, 0.16, 0.29, 0], [0.46, 0.105, 0.32, 0.03], [0.56, 0.045, 0.345, 0.1], [0.61, 0.006, 0.36, 0.2],
] as const;

/**
 * Een brik als beeld: een zeilschip met twee masten, allebei met vierkante zeilen.
 * De boeg wijst naar +z en de kiel ligt op nul. De romp is 1,2 meter lang.
 */
export function brigStatue(): THREE.BufferGeometry {
  // De romp loopt van reling naar kiel, met een lichte band op de hoogte van de geschutspoorten.
  const sides = twice.map((side) => sheet(
    [[1, 1], [0.8, 1.03], [0.55, 1.02], [0.25, 0.72], [0, 0.1]].map(([up, out]) =>
      STATIONS.map(([z, w, rail, keel]) => at(side * w * out!, keel + (rail - keel) * up!, z))),
    [TONES.hull, TONES.band, TONES.hull, TONES.hull],
  ));
  const [stern] = STATIONS;
  const transom = sheet([1, 0.55, 0].map((up) => twice.map((side) => at(side * stern[1] * (0.1 + up * 0.9), stern[3] + (stern[2] - stern[3]) * up, stern[0]))), [TONES.band, TONES.hull]);
  // Het dek ligt iets onder de reling.
  const deck = sheet(STATIONS.map(([z, w, rail]) => [at(-w, rail - 0.035, z), at(w, rail - 0.035, z)]), [TONES.deck]);
  const ports = twice.flatMap((side) => [-0.38, -0.24, -0.1, 0.04, 0.18, 0.32].map((z) => {
    const w = 0.174 - Math.max(0, Math.abs(z) - 0.1) * 0.05;
    return painted(new THREE.BoxGeometry(0.02, 0.034, 0.04).translate(side * w, 0.195, z), TONES.dark);
  }));
  const keel = painted(new THREE.BoxGeometry(0.024, 0.06, 0.95).translate(0, 0, -0.06), TONES.dark);
  const rudder = painted(new THREE.BoxGeometry(0.02, 0.24, 0.07).translate(0, 0.12, -0.6), TONES.dark);
  const cabin = painted(new THREE.BoxGeometry(0.14, 0.06, 0.14).translate(0, 0.31, -0.41), TONES.wood);

  const masts = [{ z: 0.24, tall: 1.16 }, { z: -0.2, tall: 1.24 }].flatMap(({ z, tall }) => [
    spar(at(0, 0.2, z), at(0, tall, z), 0.018, TONES.wood),
    // Het platform halverwege de mast.
    painted(new THREE.CylinderGeometry(0.045, 0.032, 0.025, 8).translate(0, 0.72, z), TONES.wood),
    ...twice.flatMap((side) => [-0.07, 0, 0.07].map((back) => spar(at(side * 0.16, 0.29, z - 0.03 + back), at(side * 0.03, 0.72, z), 0.004, TONES.dark))),
    // Drie vierkante zeilen boven elkaar, elk aan een eigen ra en bol van de wind.
    ...([[0.42, 0.68, 0.25], [0.73, 0.94, 0.205], [0.97, 1.11, 0.15]] as const).flatMap(([low, high, half]) => [
      spar(at(-half - 0.02, high, z + 0.022), at(half + 0.02, high, z + 0.022), 0.011, TONES.wood),
      sheet(Array.from({ length: 5 }, (_, i) => {
        const down = i / 4;
        return Array.from({ length: 7 }, (_, j) => {
          const across = j / 3 - 1;
          const belly = Math.sin(down * Math.PI * 0.8) * (1 - across * across * 0.6) * 0.075;
          return at(across * half * (0.94 + down * 0.1), high - (high - low) * down + across * across * -0.012 * down, z + 0.026 + belly);
        });
      }), [TONES.sail, TONES.sail, TONES.shade, TONES.sail]),
    ]),
  ]);

  // De boegspriet met twee driehoekige zeilen, en achteraan een zeil in de lengte.
  const tip = at(0, 0.47, 0.84);
  const jib = (top: THREE.Vector3, front: THREE.Vector3, back: THREE.Vector3, color: string) => sheet([[top, top], [front, back]], [color]);
  const gaff = [at(0, 0.74, -0.22), at(0, 0.84, -0.47), at(0, 0.41, -0.22), at(0, 0.43, -0.6)] as const;
  return merge(
    ...sides, transom, deck, ...ports, keel, rudder, cabin, ...masts,
    spar(at(0, 0.31, 0.5), tip, 0.016, TONES.wood),
    spar(at(0, 1.08, 0.24), tip, 0.004, TONES.dark),
    jib(at(0, 1, 0.3), at(0, 0.5, 0.79), at(0.03, 0.47, 0.42), TONES.sail),
    jib(at(0, 0.82, 0.3), at(0, 0.44, 0.65), at(0.025, 0.42, 0.36), TONES.shade),
    sheet([[gaff[0], gaff[1]], [gaff[2], gaff[3]]], [TONES.sail]),
    spar(gaff[0], gaff[1], 0.009, TONES.wood),
    spar(gaff[2], gaff[3], 0.01, TONES.wood),
  );
}
