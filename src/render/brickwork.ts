import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { slab } from './metric';
import { surface } from './surface';

/** Maten van een steen met zijn voeg in de oppervlakken van metselwerk: zie src/render/surfaces/masonry.ts. */
const [HALF, LAYER] = [0.105, 0.0625];
/** Zo ver staan stenen in een rollaag uit elkaar, en zo hoog zijn ze. */
const [PITCH, TALL] = [0.0615, 0.21];

/**
 * Een rollaag: stenen op hun kop, die boven een raam of deur de muur dragen. Het midden van de onderkant ligt op de oorsprong en
 * de stenen steken `proud` voor de muur (z = 0) uit. Voor `baksteenGrijs`: elke steen krijgt het plaatje van één hele steen.
 */
export function soldierCourse(width: number, random: () => number, proud = 0.004): THREE.BufferGeometry {
  const count = Math.max(2, Math.round(width / PITCH));
  const each = width / count;
  return mergeGeometries(Array.from({ length: count }, (_, i) => {
    const shape = slab(each - 0.0095, TALL - 0.004, 0.05, 'flat', 0.0035);
    const { position, uv } = shape.attributes;
    const [row, column] = [Math.floor(random() * 16), Math.floor(random() * 8)];
    const [u, v] = [(2 * column + 1 - (row % 2)) * HALF, (row + 0.5) * LAYER];
    // De lange kant van de steen in het plaatje staat hier rechtop, en de rand met specie blijft weg.
    for (let k = 0; k < uv!.count; k++) uv!.setXY(k, u + (position!.getY(k) / TALL) * 0.178, v + ((position!.getX(k) + position!.getZ(k) * 0.3) / each) * 0.036);
    return shape.rotateZ((random() - 0.5) * 0.012).translate((i + 0.5 - count / 2) * each, TALL / 2, proud - 0.025 + random() * 0.0025);
  }));
}

/** De voegen achter een rollaag. */
export const soldierJoints = (width: number): THREE.BufferGeometry => slab(width, TALL, 0.02, 'flat', 0.001).translate(0, TALL / 2, -0.009);

let painted: THREE.MeshStandardMaterial | null = null;

/** Muurverf over dezelfde steen als die van het huis: één kleur, met de steen en de voeg eronder nog te zien, en hier en daar kaal. */
export function paintedBrick(): THREE.MeshStandardMaterial {
  return (painted ??= surface('baksteenGrijs', {
    grime: 0.7,
    patches: 0.1,
    key: 'geverfde steen',
    extend: (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', /* glsl */`#include <map_fragment>
        float stoneLight = dot( diffuseColor.rgb, vec3( 0.3, 0.5, 0.2 ) );
        float peeling = placeNoise( vPlace * vec3( 7.0, 11.0, 7.0 ) ) * 0.45 + placeNoise( vPlace * 23.0 ) * 0.33 + placeNoise( vPlace * vec3( 60.0, 90.0, 60.0 ) ) * 0.22;
        // Onderaan en op de hoge kanten van de steen slijt de verf het eerst.
        peeling += 0.09 * ( 1.0 - smoothstep( 0.0, 0.55, vPlace.y ) ) + 0.5 * ( stoneLight - 0.2 );
        float washed = placeNoise( vPlace * vec3( 2.6, 0.7, 2.6 ) );
        vec3 coat = mix( vec3( 0.118, 0.155, 0.18 ), vec3( 0.165, 0.206, 0.23 ), washed ) * ( 0.62 + 1.75 * stoneLight );
        diffuseColor.rgb = mix( coat, diffuseColor.rgb * vec3( 1.0, 0.94, 0.86 ), smoothstep( 0.655, 0.685, peeling ) );`);
    },
  }));
}

let old: THREE.MeshStandardMaterial | null = null;

/** De steen van het huis: grijsbruin en verweerd, met regenstrepen onder de lijst en witte uitslag vlak boven de grond. */
export function oldBrick(): THREE.MeshStandardMaterial {
  return (old ??= surface('baksteenGrijs', {
    grime: 0.5,
    patches: 0.16,
    key: 'oude steen',
    extend: (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', /* glsl */`#include <map_fragment>
        float stoneLight = dot( diffuseColor.rgb, vec3( 0.3, 0.5, 0.2 ) );
        // Rustiger dan een nieuwe muur: donkere stenen iets lichter, en alles naar het bruin van klei.
        vec3 clay = mix( vec3( 0.14, 0.092, 0.062 ), vec3( 0.43, 0.31, 0.21 ), smoothstep( 0.02, 0.36, stoneLight ) );
        diffuseColor.rgb = mix( diffuseColor.rgb, clay, 0.74 );
        float strands = placeNoise( vec3( vPlace.x * 11.0, vPlace.y * 0.45, vPlace.z * 11.0 ) ) * 0.6 + placeNoise( vec3( vPlace.x * 34.0, vPlace.y * 1.1, vPlace.z * 34.0 ) ) * 0.4;
        float under = step( vPlace.y, 2.79 ) * exp( ( vPlace.y - 2.79 ) * 1.7 ) + step( vPlace.y, 5.4 ) * exp( ( vPlace.y - 5.4 ) * 0.9 ) * 0.5;
        diffuseColor.rgb *= 1.0 - 0.55 * under * smoothstep( 0.42, 0.75, strands );
        float salt = smoothstep( 0.56, 0.78, placeNoise( vPlace * vec3( 1.7, 2.6, 1.7 ) + 4.0 ) * 0.7 + placeNoise( vPlace * 19.0 ) * 0.3 ) * ( 1.0 - smoothstep( 0.5, 1.5, vPlace.y ) );
        diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.5, 0.47, 0.42 ), 0.4 * salt );`);
    },
  }));
}
