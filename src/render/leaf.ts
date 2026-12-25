import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mix, smooth } from './animals/clay';
import { SUN_THROUGH } from './animals/fur';
import { surface } from './surface';

const LENGTH = 0.24;
/** Halve breedte op het breedste stuk, en hoe ver dat van de steel is, als deel van de lengte. */
const WIDTH = 0.092;
const WIDEST = 0.62;
const ROWS = 50;
const COLUMNS = 32;

/** Halve breedte zo ver langs het blad: een smalle steel, en een ronde top. */
const widthAt = (along: number) => (along < WIDEST
  ? mix(0.011, WIDTH, Math.sin((along / WIDEST) ** 1.15 * (Math.PI / 2)) ** 1.25)
  : WIDTH * Math.sqrt(Math.max(0, 1 - ((along - WIDEST) / (1 - WIDEST)) ** 2.3)));

/** Een plek op het blad. `across` loopt van -1 tot 1, `along` van de steel tot de top. */
function place(across: number, along: number): THREE.Vector3 {
  const x = across * widthAt(along);
  const y = along * LENGTH;
  // De rand is langer dan er plek voor is, dus die gaat in plooien staan: hoe dichter bij de rand, hoe hoger.
  const edge = Math.max(Math.abs(across), smooth(0.7, 1, along)) ** 2.6 * smooth(0.12, 0.5, along);
  const around = Math.atan2(x, y - WIDEST * 0.7 * LENGTH);
  const frill = Math.sin(around * 8.5 + 0.8) + 0.65 * Math.sin(around * 15 + 2.1 + across) + 0.14 * Math.sin(around * 25);
  // Het hele blad is een beetje hol en buigt bij de top om.
  return new THREE.Vector3(
    x * (1 + 0.05 * edge * Math.sin(around * 15 + 0.4)),
    y - across ** 2 * 0.016 * along + edge * 0.006 * Math.sin(around * 11),
    frill * 0.0125 * edge - across ** 2 * 0.02 - along ** 2 * 0.03 + Math.sin(along * 5) * 0.004,
  );
}

function blade(): THREE.BufferGeometry {
  const [positions, uv, index] = [[] as number[], [] as number[], [] as number[]];
  for (let row = 0; row <= ROWS; row++) for (let column = 0; column <= COLUMNS; column++) {
    // Bij de top en langs de rand liggen de vakjes dichter bij elkaar.
    const along = Math.sin((row / ROWS) * Math.PI * 0.5) ** 1.2;
    const across = Math.sin(((column / COLUMNS) * 2 - 1) * Math.PI * 0.5 * 0.92) / Math.sin(Math.PI * 0.5 * 0.92);
    positions.push(...place(across, along).toArray());
    uv.push(across / 2 + 0.5, along * 0.985 + 0.005);
    if (row === ROWS || column === COLUMNS) continue;
    const a = row * (COLUMNS + 1) + column;
    index.push(a, a + 1, a + COLUMNS + 2, a, a + COLUMNS + 2, a + COLUMNS + 1);
  }
  const shape = new THREE.BufferGeometry();
  shape.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  shape.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  shape.setIndex(index);
  shape.computeVertexNormals();
  return shape;
}

/** De dikke nerf achterop, die bij de steel het breedst is. */
function rib(): THREE.BufferGeometry {
  const rows = 12;
  const sides = 8;
  const shape = new THREE.CylinderGeometry(1, 1, 1, sides, rows);
  const position = shape.attributes.position!;
  const uv = shape.attributes.uv!;
  for (let i = 0; i < position.count; i++) {
    const along = (position.getY(i) + 0.5) * 0.72;
    const thick = mix(0.0085, 0.0008, (along / 0.72) ** 0.6);
    const at = place(0, along);
    uv.setXY(i, 0.5 + position.getX(i) * 0.05, along);
    position.setXYZ(i, at.x + position.getX(i) * thick * 1.15, at.y, at.z + position.getZ(i) * thick * 0.7);
  }
  shape.computeVertexNormals();
  return shape;
}

let parts: { shape: THREE.BufferGeometry; material: THREE.Material } | null = null;

/** Het slablaadje van Petryk, voor in een bek of los op het gras. De steel zit op nul en het blad staat rechtop. */
export function createLeaf(): THREE.Mesh {
  parts ??= {
    shape: mergeGeometries([blade(), rib()]),
    material: surface('slablad', {
      side: THREE.DoubleSide,
      patches: 0,
      // Het zit in een bek, dus het lost samen met het dier op.
      alive: 'kop',
      key: 'slablad',
      extend: (shader) => {
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <shadowmap_pars_fragment>', `#include <shadowmap_pars_fragment>\n${SUN_THROUGH}`)
          // Geeft zelf een beetje licht, zodat het ook in de schaduw opvalt.
          .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * vec3( 0.16, 0.2, 0.08 );')
          .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
            reflectedLight.directDiffuse += sunThrough( geometryNormal, geometryViewDir ) * diffuseColor.rgb * vec3( 1.3, 1.35, 0.5 );`);
      },
    }),
  };
  const mesh = new THREE.Mesh(parts.shape, parts.material);
  mesh.name = 'slablaadje';
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}
