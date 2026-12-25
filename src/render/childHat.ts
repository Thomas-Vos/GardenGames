import * as THREE from 'three';
import { mix, smooth, Clay, type Point } from './animals/clay';
import { HAIR_SHINE } from './animals/fur';
import { blendFor } from './animals/plumage';
import { rolled, type Garment } from './childClothes';
import { BRIM, SKULL, fromBrim, skull } from './childHead';
import { finish, surface } from './surface';
import { seededRandom } from './textures';

/** Zo hoog is de omgeslagen rand van de muts, en zoveel ribbels gaan er rondom in. */
const CUFF = 0.034;
const RIBS = 42;
/** Eromheen past het plaatje van de wol twee keer: grove steken, van dikke draad. */
const ROUNDS = 2;

const along = (far: number): Point => [BRIM.at[0] + BRIM.up[0] * far, BRIM.at[1] + BRIM.up[1] * far, BRIM.at[2] + BRIM.up[2] * far];

/** Een gebreide muts met een omgeslagen rand, die van achteren een beetje uitzakt. */
function hatShape(isFine: boolean): THREE.BufferGeometry {
  // Een heel grote bal snijdt bijna recht af.
  const clay = new Clay()
    .ball(0, [0, 0.158, SKULL[2] - 0.001], [0.0875, 0.09, 0.1055])
    .ball(0, along(CUFF + 0.5), 0.5, { cut: true, blend: 0.011 })
    .ball(0, [0, 0.164, SKULL[2] + 0.001], [0.0828, 0.0785, 0.0978], { blend: 0.0025 })
    .ball(0, [0.004, 0.2, 0.045], [0.052, 0.0415, 0.056], { blend: 0.05 })
    .ball(0, along(-0.5), 0.5, { cut: true, blend: 0.009 });
  const head = skull();
  const net = clay.net({ cell: isFine ? 0.0068 : 0.021, within: (x, y, z) => head.distance(x, y, z) + (isFine ? 0.004 : 0.009) });
  const shape = rolled(net, () => [0, SKULL[2]], ROUNDS);
  // Naar de top toe lopen de rijen steken naar elkaar toe. Hoe hoog een steek zit, meten we daarom over de bol.
  const [place, uv] = [shape.attributes.position!, shape.attributes.uv!];
  for (let i = 0; i < place.count; i++) {
    const [x, y, z] = [place.getX(i), place.getY(i) - 0.14, place.getZ(i) - SKULL[2]];
    uv.setY(i, Math.atan2(y, Math.hypot(x, z)) * 0.09 * 1.15);
  }
  return shape;
}

const wool = () => surface('wol', {
  tint: '#d8a24c',
  relief: 1.15,
  patches: 0.05,
  key: 'muts',
  extend: (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRoot;\nvarying vec3 vUpward;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvRoot = position; vUpward = normalMatrix * vec3( ${BRIM.up.map((c) => c.toFixed(4)).join(', ')} );`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRoot;\nvarying vec3 vUpward;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        float above = dot( vRoot - vec3( ${BRIM.at.map((c) => c.toFixed(4)).join(', ')} ), vec3( ${BRIM.up.map((c) => c.toFixed(4)).join(', ')} ) );
        float cuff = 1.0 - smoothstep( ${(CUFF - 0.003).toFixed(4)}, ${CUFF.toFixed(4)}, above );
        float turn = atan( vRoot.x, ${SKULL[2].toFixed(4)} - vRoot.z ) * ${RIBS}.0;
        diffuseColor.rgb *= 1.0 - 0.34 * cuff * ( 0.5 - 0.5 * cos( turn ) );
        // In de vouw boven de rand komt weinig licht.
        diffuseColor.rgb *= mix( 0.5, 1.0, max( cuff, smoothstep( ${CUFF.toFixed(4)}, ${(CUFF + 0.007).toFixed(4)}, above ) ) );`)
      .replace('#include <lights_physical_fragment>', `normal = normalize( normal + normalize( cross( normalize( vUpward ), normal ) ) * sin( turn ) * 0.6 * cuff );
        #include <lights_physical_fragment>`);
  },
});

/** Een pluk: een smal lint dat over het hoofd ligt, en waar de shader losse haren op tekent. */
interface Lock {
  root: THREE.Vector3;
  /** Hierheen valt het. */
  toward: THREE.Vector3;
  length: number;
  width: number;
  /** Zo hoog boven de huid ligt het. */
  rise: number;
}

/** Het haar dat onder de muts uit komt: een pony die opzij valt, plukjes bij de oren en krulletjes in de nek. */
function hairShape(isFine: boolean): THREE.BufferGeometry {
  const clay = skull();
  const random = seededRandom(41);
  const data = { position: [] as number[], normal: [] as number[], uv: [] as number[], strand: [] as number[], tone: [] as number[] };
  const index: number[] = [];
  const normalAt = (p: THREE.Vector3) => new THREE.Vector3(...clay.normal(p.x, p.y, p.z, 0.006));
  const steps = isFine ? 4 : 2;

  const add = ({ root, toward, length, width, rise }: Lock) => {
    const start = data.position.length / 3;
    const place = root.clone();
    const way = toward.clone();
    const tone = [random(), random()];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const out = normalAt(place);
      way.addScaledVector(out, -way.dot(out)).normalize();
      const side = way.clone().cross(out).normalize();
      const half = (width / 2) * (1 - 0.75 * t ** 1.5);
      for (const edge of [-1, 1]) {
        data.position.push(...place.clone().addScaledVector(side, edge * half).toArray());
        data.normal.push(...out.clone().addScaledVector(side, edge * 0.35).normalize().toArray());
        data.uv.push((edge + 1) / 2, t);
        data.strand.push(...way.toArray());
        data.tone.push(...tone);
      }
      if (i === steps) break;
      const row = start + i * 2;
      index.push(row, row + 1, row + 3, row, row + 3, row + 2);
      // Een stap verder: langs de huid, steeds meer naar beneden, en bij de punt tegen de huid aan.
      place.addScaledVector(way, length / steps);
      place.addScaledVector(normalAt(place), rise * (1 - 0.7 * t) - clay.distance(place.x, place.y, place.z));
      way.y -= 0.16;
    }
  };

  const count = isFine ? 520 : 72;
  for (let i = 0; i < count; i++) {
    /** 0 is het voorhoofd, 1.57 het oor en 3.14 de nek. */
    const turn = ((i + random()) / count) * Math.PI * 2 - Math.PI;
    const [side, around] = [Math.sign(turn), Math.abs(turn)];
    const isAtEar = around > 1.3 && around < 1.95;
    if (isAtEar && random() < 0.6) continue;
    // Net onder de muts beginnen, zodat je de wortels niet ziet.
    const under = 0.004 + random() * 0.012;
    let root = new THREE.Vector3();
    let height: number = BRIM.at[1];
    for (let step = 0; step < 4; step++) {
      root = new THREE.Vector3(...clay.land([Math.sin(turn) * 0.2, height, SKULL[2] - Math.cos(turn) * 0.2], [-Math.sin(turn), 0, Math.cos(turn)]));
      height += (under - fromBrim(root.x, root.y, root.z)) / BRIM.up[1];
    }
    const front = smooth(1.15, 0.8, around);
    const back = smooth(1.9, 2.4, around);
    // Van voren valt het haar naar links, met wat lucht ertussen; opzij recht omlaag langs het oor.
    const toward = new THREE.Vector3(front * mix(0.95, 0.45, random()) + side * (random() - 0.5) * 0.3, -mix(1, 0.62, front), (1 - front) * (random() - 0.35) * 0.35);
    toward.x += (random() - 0.5) * mix(0.35, 0.5, back);
    const length = mix(mix(0.034, 0.046, back), 0.04, front) * (0.7 + random() * 0.5) * (isAtEar ? 0.55 : 1);
    add({ root, toward, length: length + under, width: mix(0.0022, 0.0042, random()) * (isFine ? 1 : 3.5), rise: mix(0.0008, 0.0038, random()) });
  }
  const shape = new THREE.BufferGeometry();
  for (const [name, values] of Object.entries(data)) shape.setAttribute(name, new THREE.Float32BufferAttribute(values, name === 'uv' || name === 'tone' ? 2 : 3));
  return shape.setIndex(index);
}

function hairMaterial(): THREE.MeshStandardMaterial {
  // Net als bij een vacht vult een half haar een deel van de beeldpunten.
  const material = new THREE.MeshStandardMaterial({ color: '#9a7450', roughness: 0.9, side: THREE.DoubleSide, alphaToCoverage: true, blending: THREE.CustomBlending });
  material.onBeforeRender = blendFor;
  return finish(material, {
    behind: true,
    patches: 0,
    key: 'haar',
    extend: (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>
          attribute vec3 strand;
          attribute vec2 tone;
          varying vec3 vStrand;
          varying vec2 vTone;
          varying vec2 vLock;`)
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvStrand = normalMatrix * strand; vTone = tone; vLock = uv;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
          varying vec3 vStrand;
          varying vec2 vTone;
          varying vec2 vLock;
          ${HAIR_SHINE}`)
        .replace('#include <color_fragment>', `
          // Een paar dunne haren naast elkaar, de ene iets korter dan de andere.
          float across = vLock.x + ( placeNoise( vec3( vLock.y * 2.0, vTone * 60.0 ) ) - 0.5 ) * 0.2;
          float hair = placeNoise( vec3( across * 6.5, vLock.y * 0.8, vTone.x * 90.0 ) );
          float edge = 1.0 - abs( vLock.x - 0.5 ) * 2.0;
          float left = edge * 0.9 + hair * 1.9 - 0.75 - smoothstep( 0.25, 1.05, vLock.y ) * 1.35;
          float dense = clamp( left / max( fwidth( left ), 0.05 ) + 0.5, 0.0, 1.0 );
          if ( dense < 0.05 ) discard;
          #include <color_fragment>
          diffuseColor.a = dense;
          diffuseColor.rgb *= ( 0.72 + 0.5 * hair ) * ( 0.82 + 0.36 * vTone.x ) * mix( 0.7, 1.0, smoothstep( 0.0, 0.45, vLock.y ) );`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          // Een lint heeft geen achterkant: het haar volgt overal de ronding van het hoofd.
          normal = normalize( vNormal );
          vec3 strandAt = normalize( vStrand + ( vec3( hair, fract( hair * 5.0 ), fract( hair * 7.0 ) ) - 0.5 ) * 0.2 );`)
        .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
          #if NUM_DIR_LIGHTS > 0
            vec3 toSun = directionalLights[ 0 ].direction;
            float facing = saturate( dot( normal, toSun ) * 0.8 + 0.2 );
            reflectedLight.directSpecular = directLight.color * facing * hair * 0.4 * hairShine( strandAt, normal, toSun, geometryViewDir, diffuseColor.rgb );
          #endif`)
        .replace('#include <aomap_fragment>', `#include <aomap_fragment>
          reflectedLight.indirectSpecular *= 0.1;`);
    },
  });
}

/** De muts met het haar dat eronderuit komt. */
export const childHat = (isFine: boolean): Garment => ({ shape: hatShape(isFine), material: wool() });
export const childHair = (isFine: boolean): Garment => ({ shape: hairShape(isFine), material: hairMaterial() });
