import * as THREE from 'three';

const LENGTH = 0.24;
const WIDTH = 0.1;
const ROWS = 7;
const COLUMNS = 6;
const RIB = new THREE.Color('#d5dfa6');
const GREEN = new THREE.Color('#7fb23c');
const EDGE = new THREE.Color('#5a9430');

/** Een gegolfd slablad. De steel zit op nul en het blad staat rechtop. */
function leafShape(): THREE.BufferGeometry {
  const point = (row: number, column: number) => {
    const along = row / ROWS;
    const across = (column / COLUMNS) * 2 - 1;
    const width = WIDTH * (0.16 + 0.84 * Math.sin(Math.min(1, along * 1.15 + 0.02) * Math.PI * 0.62)) * (along > 0.85 ? 0.8 : 1);
    const edge = Math.abs(across);
    return {
      place: new THREE.Vector3(
        across * width,
        along * LENGTH - edge ** 2 * 0.02 * along,
        // De randen golven, en het blad buigt een beetje door.
        Math.sin(along * 15 + across * 2) * 0.016 * edge - edge * 0.02 - along ** 2 * 0.03,
      ),
      color: edge < 0.2 ? RIB : GREEN.clone().lerp(EDGE, edge * along),
    };
  };
  const positions: number[] = [];
  const colors: number[] = [];
  const push = (row: number, column: number) => {
    const { place, color } = point(row, column);
    positions.push(place.x, place.y, place.z);
    colors.push(color.r, color.g, color.b);
  };
  for (let row = 0; row < ROWS; row++) {
    for (let column = 0; column < COLUMNS; column++) {
      for (const [r, c] of [[0, 0], [0, 1], [1, 0], [0, 1], [1, 1], [1, 0]] as const) push(row + r, column + c);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

let parts: { shape: THREE.BufferGeometry; material: THREE.Material } | null = null;

/** Het slablaadje van Petryk, voor in een bek of los op het gras. */
export function createLeaf(): THREE.Mesh {
  parts ??= {
    shape: leafShape(),
    // Geeft zelf een beetje licht, zodat het ook in de schaduw opvalt.
    material: new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide, emissive: '#2c4a12' }),
  };
  const mesh = new THREE.Mesh(parts.shape, parts.material);
  mesh.name = 'slablaadje';
  mesh.castShadow = true;
  return mesh;
}
