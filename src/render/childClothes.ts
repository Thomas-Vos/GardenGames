import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Clay, mix, smooth, type Net, type NetOptions, type Point } from './animals/clay';
import { order } from './baker';
import { finish, plain, surface } from './surface';
import { recipes } from './surfaces';

/** Hier zit de arm aan het lijf, rechts. */
export const SHOULDER = { x: 0.11, y: 0.752 };
/** De elleboog en de pols, gezien vanuit de schouder. */
export const ELBOW: Point = [0.01, -0.118, 0.004];
export const WRIST: Point = [0.006, -0.222, -0.02];
/** Midden van een been, en de bovenkant van een laars. */
const LEG = 0.056;
const BOOT = 0.185;

const KNIT = '#f4dfb6';
/** Eén plaatje wol is 40 cm breed. Een trui voor een kindje heeft kleinere steken dan een deken. */
const STITCHES = 1.7;

const isBack = (z: number) => smooth(-0.02, 0.03, z);

/** Losse stof valt in plooien. Hoeveel meter een plek daardoor naar buiten komt. */
function trouserFolds(x: number, y: number, z: number): number {
  if (y > 0.6 || y < 0.2) return 0;
  const side = Math.sign(x) || 1;
  const around = Math.atan2(z, Math.abs(x) - LEG);
  // Boven de laars zakt de stof op zichzelf, in de knieholte wordt hij gekreukt.
  const slumped = smooth(0.3, 0.215, y);
  const knee = smooth(0.09, 0.02, Math.abs(y - 0.3)) * (0.3 + 0.7 * isBack(z));
  const rings = Math.sin(y * 195 + Math.sin(around + side * 0.7) * 1.5 + Math.sin(around * 2 + side) * 0.7);
  // Van het kruis lopen plooien schuin naar de heup.
  const hip = smooth(0.4, 0.45, y) * smooth(0.55, 0.48, y);
  const rays = Math.sin((y - 0.43) * 130 - Math.abs(x) * 95 + side * 0.8) * smooth(0.01, 0.04, Math.abs(x));
  return Math.max(-0.4, rings) * 0.0034 * Math.max(slumped, knee) + rays * 0.0016 * hip;
}

function sleeveFolds(x: number, y: number, z: number): number {
  const around = Math.atan2(z, x);
  const elbow = smooth(0.05, 0.01, Math.abs(y - ELBOW[1])) * (0.45 + 0.55 * smooth(0.02, -0.03, z));
  // Boven de boord bloest de mouw op.
  const cuff = smooth(-0.15, -0.195, y) * smooth(-0.216, -0.205, y);
  return Math.max(-0.5, Math.sin(y * 210 + Math.sin(around + 0.5) * 1.6)) * 0.0024 * Math.max(elbow, cuff * 0.8);
}

/** Schuift elk punt naar buiten, en rekent opnieuw uit hoe het licht erop valt. */
function pleat(net: Net, folds: (x: number, y: number, z: number) => number): Net {
  const step = 0.0015;
  const positions: number[] = [];
  const normals: number[] = [];
  for (let i = 0; i < net.positions.length; i += 3) {
    const [x, y, z] = [net.positions[i]!, net.positions[i + 1]!, net.positions[i + 2]!];
    const n = new THREE.Vector3(net.normals[i]!, net.normals[i + 1]!, net.normals[i + 2]!);
    const up = folds(x, y, z);
    const slope = new THREE.Vector3(folds(x + step, y, z) - up, folds(x, y + step, z) - up, folds(x, y, z + step) - up).divideScalar(step);
    slope.addScaledVector(n, -slope.dot(n));
    positions.push(x + n.x * up, y + n.y * up, z + n.z * up);
    normals.push(...n.clone().sub(slope).normalize().toArray());
  }
  return { ...net, positions, normals };
}

/** Een net met een uv die er als een koker omheen loopt. `rounds` keer past het plaatje eromheen, dus het sluit precies aan. */
export function rolled({ positions, normals, index }: Net, axis: (y: number) => readonly [x: number, z: number], rounds: number): THREE.BufferGeometry {
  const [place, facing, uv] = [[...positions], [...normals], [] as number[]];
  for (let i = 0; i < positions.length; i += 3) {
    const [x, z] = axis(positions[i + 1]!);
    uv.push(Math.atan2(positions[i]! - x, z - positions[i + 2]!) / (Math.PI * 2) + 0.5, positions[i + 1]! * STITCHES);
  }
  // Waar de koker dicht gaat, hoort een punt aan de ene kant bij het begin en aan de andere kant bij het eind.
  const twins = new Map<number, number>();
  const corners = index.map((corner, i) => {
    const three = index.slice(i - (i % 3), i - (i % 3) + 3).map((other) => uv[other * 2]!);
    if (Math.max(...three) - Math.min(...three) < 0.5 || uv[corner * 2]! > 0.5) return corner;
    let twin = twins.get(corner);
    if (twin === undefined) {
      twins.set(corner, (twin = place.length / 3));
      place.push(...positions.slice(corner * 3, corner * 3 + 3));
      facing.push(...normals.slice(corner * 3, corner * 3 + 3));
      uv.push(uv[corner * 2]! + 1, uv[corner * 2 + 1]!);
    }
    return twin;
  });
  const shape = new THREE.BufferGeometry();
  shape.setAttribute('position', new THREE.Float32BufferAttribute(place, 3));
  shape.setAttribute('normal', new THREE.Float32BufferAttribute(facing, 3));
  shape.setAttribute('uv', new THREE.Float32BufferAttribute(uv.map((value, i) => (i % 2 ? value : value * rounds * recipes.wol.metres[0])), 2));
  return shape.setIndex(corners);
}

/** Trui en tuinbroek aan één stuk; de shader tekent waar de een ophoudt en de ander begint. */
function trunk(): Clay {
  const clay = new Clay()
    .ball(0, [0, 0.695, 0.004], [0.1, 0.088, 0.074])
    // Een kindje heeft een bol buikje en een holle rug.
    .ball(0, [0, 0.585, -0.01], [0.11, 0.095, 0.095], { blend: 0.06 })
    .ball(0, [0, 0.49, 0.008], [0.105, 0.074, 0.088], { blend: 0.05 })
    .ball(0, [0, 0.45, 0.034], [0.09, 0.062, 0.07], { blend: 0.04 })
    .limb(0, [0.03, 0.77, 0.004], [SHOULDER.x - 0.012, SHOULDER.y, 0.004], 0.04, 0.0385, { twin: 0, blend: 0.035 })
    .limb(0, [0.05, 0.46, 0.008], [LEG, 0.29, -0.004], 0.06, 0.05, { twin: 0, blend: 0.02 })
    .limb(0, [LEG, 0.29, -0.004], [LEG, 0.17, 0.006], 0.05, 0.043, { twin: 0, blend: 0.012 })
    // De boord van de trui, met een kuil waar de nek in zit.
    .limb(0, [0, 0.785, 0.004], [0, 0.812, 0.001], 0.053, 0.047, { blend: 0.014 })
    .ball(0, [0, 0.842, 0.001], [0.043, 0.036, 0.043], { cut: true, blend: 0.006 });
  return clay;
}

const sleeve = () => new Clay()
  .limb(0, [0, 0, 0], ELBOW, 0.0385, 0.0335, { blend: 0.01 })
  .limb(1, ELBOW, [mix(ELBOW[0], WRIST[0], 0.85), mix(ELBOW[1], WRIST[1], 0.85), mix(ELBOW[2], WRIST[2], 0.85)], 0.0335, 0.0295, { blend: 0.012 })
  .limb(1, [WRIST[0], WRIST[1] + 0.012, WRIST[2] + 0.003], [WRIST[0], WRIST[1] - 0.012, WRIST[2] - 0.003], 0.0245, 0.0235, { blend: 0.006 });

const boots = () => new Clay()
  .limb(0, [LEG, BOOT - 0.01, 0.006], [LEG + 0.001, 0.07, 0.01], 0.0535, 0.0385, { twin: 0 })
  .limb(0, [LEG + 0.001, 0.044, 0.014], [LEG + 0.006, 0.034, -0.06], 0.0405, 0.0325, { twin: 0, blend: 0.02 })
  .ball(0, [LEG + 0.007, 0.034, -0.068], [0.0375, 0.0305, 0.04], { twin: 0, blend: 0.018 })
  // Van boven recht afgesneden; daar verdwijnt de broekspijp erin.
  .ball(0, [LEG, BOOT + 0.52, 0.006], 0.5, { twin: 0, cut: true, blend: 0.005 });

const EDGES = /* glsl */`
/** Hoe ver binnen een rechthoek met ronde hoeken, in meters. */
float within2( vec2 p, vec2 halfSize, float radius ) {
  vec2 q = abs( p ) - halfSize + radius;
  return radius - length( max( q, 0.0 ) ) - min( max( q.x, q.y ), 0.0 );
}
/** Hoe ver binnen de rand van de tuinbroek. Onder nul is het trui. */
float denimAt( vec3 p ) {
  float x = abs( p.x );
  // Opzij loopt de rand met een bocht omhoog naar het voorpand.
  float waist = 0.542 + 0.03 * smoothstep( 0.1, 0.05, x ) - p.y;
  float bib = p.z < 0.0 ? within2( vec2( x, p.y - 0.6 ), vec2( 0.066 - 0.12 * max( 0.0, p.y - 0.62 ), 0.088 ), 0.014 )
    : within2( vec2( x, p.y - 0.57 ), vec2( 0.074 - 0.5 * max( 0.0, p.y - 0.58 ), 0.085 ), 0.014 );
  float strap = p.y < 0.6 ? - 1.0 : 0.0125 - abs( x - mix( p.z < 0.0 ? 0.046 : 0.03, 0.068, smoothstep( 0.64, 0.775, p.y ) ) );
  return max( max( waist, bib ), strap );
}
/** Afstand tot de rand van de zak op de borst, een lap op de knie of een naad. */
float seamAt( vec3 p ) {
  float x = abs( p.x );
  float seam = min( p.y < 0.52 ? x : 1.0, x > 0.075 && p.y < 0.54 ? abs( p.z - 0.004 ) : 1.0 );
  if ( p.y < 0.44 ) seam = min( seam, x < ${LEG} ? abs( p.z - 0.004 ) : 1.0 );
  if ( p.z < 0.0 ) {
    seam = min( seam, abs( within2( p.xy - vec2( 0.0, 0.606 ), vec2( 0.037, 0.034 ), 0.012 ) ) );
    seam = min( seam, abs( within2( vec2( x - ${LEG}, p.y - 0.3 ), vec2( 0.031, 0.034 ), 0.009 ) ) );
    // Steekzakken op de heupen.
    if ( p.y > 0.46 && p.y < 0.542 ) seam = min( seam, abs( ( x - 0.066 ) * 0.86 - ( 0.535 - p.y ) * 0.5 ) );
  } else if ( p.y > 0.42 && p.y < 0.53 ) seam = min( seam, abs( within2( vec2( x - 0.045, p.y - 0.478 ), vec2( 0.028, 0.031 ), 0.008 ) ) );
  return seam;
}`;

/** Gebreide wol, en met `trousers` ook spijkerstof met naden, stiksels en slijtage. */
function clothes(trousers: boolean): THREE.MeshStandardMaterial {
  const twill = order('spijkerstof', recipes.spijkerstof);
  const cuff = trousers ? 'p.y - 0.786' : `${(WRIST[1] + 0.012).toFixed(4)} - p.y`;
  return surface('wol', {
    tint: KNIT,
    relief: 0.9,
    patches: 0.05,
    key: `kindje ${trousers}`,
    extend: (shader) => {
      Object.assign(shader.uniforms, { twill: { value: twill.color }, twillDetail: { value: twill.detail } });
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vRoot; varying vec3 vOut; varying vec3 vUpward;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRoot = position; vOut = normal; vUpward = normalMatrix * vec3( 0.0, 1.0, 0.0 );');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <shadowmap_pars_fragment>', `#include <shadowmap_pars_fragment>
          uniform sampler2D twill;
          uniform sampler2D twillDetail;
          varying vec3 vRoot;
          varying vec3 vOut;
          varying vec3 vUpward;
          ${trousers ? EDGES : 'float denimAt( vec3 p ) { return - 1.0; }\nfloat seamAt( vec3 p ) { return 1.0; }'}
          /** Ribbels van een boord: 1 is midden op een ribbel. */
          float ribAt( vec3 p, float turn ) {
            return smoothstep( 0.0, 0.004, ${cuff} ) * ( 0.5 + 0.5 * cos( turn * ${trousers ? '46.0' : '26.0'} * 6.2831853 ) );
          }
          /** Hoe hoog de stof hier ligt, in meters: zomen, naden, stiksels en kreukels. */
          float reliefAt( vec3 p ) {
            float inside = denimAt( p );
            float seam = seamAt( p );
            float isDenim = smoothstep( - 0.0004, 0.0012, inside );
            float up = isDenim * 0.0021;
            up += isDenim * 0.0008 * ( 1.0 - smoothstep( 0.0008, 0.0026, seam ) );
            float thread = min( abs( inside - 0.0075 ), abs( seam - 0.0042 ) );
            up -= isDenim * 0.0005 * ( 1.0 - smoothstep( 0.0004, 0.0016, thread ) );
            float crease = placeNoise( p * vec3( 34.0, 62.0, 34.0 ) + 3.0 ) + 0.5 * placeNoise( p * vec3( 90.0, 120.0, 90.0 ) );
            return up + crease * mix( 0.0016, 0.0026, isDenim ) ;
          }
          vec3 raised( vec3 normal ) {
            vec3 sx = dFdx( - vViewPosition ), sy = dFdy( - vViewPosition );
            vec3 rx = cross( sy, normal ), ry = cross( normal, sx );
            float det = dot( sx, rx ), here = reliefAt( vRoot );
            float bx = reliefAt( vRoot + dFdx( vRoot ) ) - here, by = reliefAt( vRoot + dFdy( vRoot ) ) - here;
            return normalize( abs( det ) * normal - sign( det ) * ( bx * rx + by * ry ) );
          }`)
        .replace('#include <map_fragment>', `
          float inside = denimAt( vRoot );
          float seam = seamAt( vRoot );
          float isDenim = smoothstep( - 0.0003, 0.0003, inside );
          float turn = vMapUv.x;
          vec3 wool = texture2D( map, vMapUv ).rgb * diffuseColor.rgb;
          float rib = ribAt( vRoot, atan( vRoot.x, - vRoot.z ) / 6.2831853 );
          wool *= 1.0 - 0.3 * smoothstep( 0.0, 0.004, ${cuff.replaceAll('p.', 'vRoot.')} ) * ( 1.0 - rib );
          // Onder de rand van de broek valt schaduw op de trui.
          wool *= mix( 0.55, 1.0, smoothstep( 0.0, 0.007, - inside ) );
          // Spijkerstof wordt van voren en van opzij recht op de stof geplakt.
          float side = smoothstep( 0.55, 0.75, abs( vOut.x ) );
          vec2 frontUv = vRoot.xy / ${recipes.spijkerstof.metres[0]}, sideUv = vRoot.zy / ${recipes.spijkerstof.metres[0]};
          vec3 denim = mix( texture2D( twill, frontUv ).rgb, texture2D( twill, sideUv ).rgb, side );
          // Op randen, naden en knieën is de kleur er een beetje af.
          float grain = placeNoise( vRoot * 160.0 ) * 0.6 + placeNoise( vRoot * 60.0 ) * 0.4;
          float knee = vRoot.z < 0.0 ? smoothstep( 0.07, 0.0, length( ( vRoot.xy - vec2( sign( vRoot.x ) * ${LEG}, 0.3 ) ) * vec2( 1.3, 0.8 ) ) ) : 0.0;
          float worn = max( 1.0 - smoothstep( 0.0002, 0.0022, inside ), 1.0 - smoothstep( 0.0004, 0.0028, seam ) ) * grain * 1.1 + knee * ( 0.25 + 0.5 * grain );
          denim = mix( denim, denim * 1.1 + vec3( 0.07, 0.085, 0.1 ), saturate( worn ) );
          denim *= 0.86 + 0.28 * placeNoise( vRoot * vec3( 26.0, 40.0, 26.0 ) + 3.0 );
          // Okergeel stiksel, steek voor steek.
          float thread = min( abs( inside - 0.0075 ), abs( seam - 0.0042 ) );
          float dash = smoothstep( 0.2, 0.32, abs( fract( ( vRoot.x + vRoot.y + vRoot.z ) * 260.0 ) - 0.5 ) * 2.0 );
          denim *= mix( 0.72, 1.0, smoothstep( 0.0005, 0.0018, thread ) );
          denim = mix( denim, vec3( 0.52, 0.3, 0.1 ), dash * ( 1.0 - smoothstep( 0.00045, 0.0008, thread ) ) );
          diffuseColor.rgb = mix( wool, denim, isDenim );`)
        .replace('normal = normalize( tbn * vec3( bend * normalScale, sqrt( saturate( 1.0 - dot( bend, bend ) ) ) ) );', `
          vec4 twillShape = mix( texture2D( twillDetail, frontUv ), texture2D( twillDetail, sideUv ), side );
          vec2 twillBend = twillShape.xy * 2.0 - 1.0;
          vec3 upright = normalize( vUpward ), aside = normalize( cross( upright, normal ) );
          vec3 woven = normalize( normal + ( aside * twillBend.x + upright * twillBend.y ) * 0.8 );
          vec3 knitted = normalize( tbn * vec3( bend * normalScale, sqrt( saturate( 1.0 - dot( bend, bend ) ) ) ) );
          packed.a = mix( packed.a, twillShape.a, isDenim );
          normal = raised( normalize( mix( knitted, woven, isDenim ) ) );
          vec3 ribbed = aside * sin( atan( vRoot.x, - vRoot.z ) * ${trousers ? '46.0' : '26.0'} ) * 0.55 * smoothstep( 0.0, 0.004, ${cuff.replaceAll('p.', 'vRoot.')} );
          normal = normalize( normal + ribbed );`);
    },
  });
}

const rubber = () => finish(new THREE.MeshPhysicalMaterial({ color: '#a83226', roughness: 0.46, clearcoat: 0.35, clearcoatRoughness: 0.3 }), {
  patches: 0.05,
  grime: 0.5,
  key: 'laarsje',
  extend: (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRoot;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRoot = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRoot;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        // Een lichte zool, en een streep langs de bovenrand.
        float pale = max( 1.0 - smoothstep( 0.0125, 0.0133, vRoot.y ), smoothstep( ${(BOOT + 0.004).toFixed(4)}, ${(BOOT + 0.0048).toFixed(4)}, vRoot.y ) );
        diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.62, 0.55, 0.42 ), pale );
        diffuseColor.rgb *= mix( 0.45, 1.0, smoothstep( 0.0, 0.0016, abs( vRoot.y - 0.0129 ) ) );
        // Opgedroogde modder.
        float mud = placeNoise( vRoot * 95.0 ) * 0.55 + placeNoise( vRoot * 240.0 ) * 0.45;
        float dirt = smoothstep( 0.52, 0.8, mud + 0.42 * smoothstep( 0.06, 0.0, vRoot.y ) - 0.2 );
        diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.13, 0.085, 0.045 ), dirt * 0.7 );`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix( roughnessFactor, 0.95, max( dirt, pale * 0.6 ) );`)
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoat *= 1.0 - max( dirt, pale );');
  },
});

/** Geen punt onder de grond: een zool is plat. */
function flatten(net: Net): Net {
  return { ...net, positions: net.positions.map((value, i) => (i % 3 === 1 ? Math.max(0.001, value) : value)) };
}

const drop = (net: Net): THREE.BufferGeometry => {
  const shape = new THREE.BufferGeometry();
  shape.setAttribute('position', new THREE.Float32BufferAttribute(net.positions, 3));
  shape.setAttribute('normal', new THREE.Float32BufferAttribute(net.normals, 3));
  return shape.setIndex(net.index);
};

/** Twee koperen knopen, op de borst waar de banden vastzitten. */
function buttons(clay: Clay, sides: number): THREE.BufferGeometry {
  return mergeGeometries([-1, 1].map((side) => {
    const [x, y, z] = clay.land([side * 0.0475, 0.664, -0.2], [0, 0, 1]);
    const [nx, ny, nz] = clay.normal(x, y, z, 0.004);
    const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(nx, ny, nz));
    const profile = [[0, 0.0042], [0.0045, 0.004], [0.0058, 0.0046], [0.0078, 0.0044], [0.0086, 0.003], [0.0082, 0]] as const;
    return new THREE.LatheGeometry(profile.map(([r, up]) => new THREE.Vector2(r, up)).reverse(), sides).applyQuaternion(turn).translate(x, y, z);
  }));
}

export interface Garment {
  shape: THREE.BufferGeometry;
  material: THREE.Material;
}

let fabrics: { body: THREE.Material; sleeve: THREE.Material; boots: THREE.Material } | null = null;
const materials = () => (fabrics ??= { body: clothes(true), sleeve: clothes(false), boots: rubber() });

/** Wat om het lijf en de benen zit. `isFine` is voor dichtbij. */
export function bodyClothes(isFine: boolean): Garment[] {
  const clay = trunk();
  const net = (from: Clay, options: NetOptions, folds: (x: number, y: number, z: number) => number) => pleat(from.net(options), folds);
  const collar = (_x: number, y: number) => y - 0.768;
  const cell = (near: number, far: number) => (isFine ? near : far);
  const wool = (shape: Net) => rolled(shape, () => [0, 0.004], 3);
  return [
    { shape: mergeGeometries([
      wool(net(clay, { cell: cell(0.0138, 0.04), within: (x, y) => -collar(x, y) }, trouserFolds)),
      wool(net(clay, { cell: cell(0.0095, 0.018), within: collar }, () => 0)),
    ]), material: materials().body },
    { shape: drop(flatten(boots().net({ cell: cell(0.0125, 0.035) }))), material: materials().boots },
    { shape: buttons(clay, cell(18, 6)), material: plain('#b98f4e', 0.36, 1) },
  ];
}

/** Eén mouw, met zijn schouder op nul. Buigt bij de elleboog: gewricht 0 is de schouder, 1 de onderarm. */
export function sleeveClothes(isFine: boolean): Garment {
  const cast = sleeve().cast({ cell: isFine ? 0.012 : 0.026 }, 0.01);
  const axis = (y: number) => {
    const t = Math.max(0, Math.min(1, (y - ELBOW[1]) / (WRIST[1] - ELBOW[1])));
    return [mix(ELBOW[0], WRIST[0], t), mix(ELBOW[2], WRIST[2], t)] as const;
  };
  const shape = rolled(pleat(cast, sleeveFolds), axis, 1);
  // Punten op de naad staan er twee keer in, dus de buiging rekenen we op hun hoogte uit.
  const place = shape.attributes.position!;
  const bones = new Uint8Array(place.count * 4);
  const weights = new Float32Array(place.count * 4);
  for (let i = 0; i < place.count; i++) {
    const lower = smooth(ELBOW[1] + 0.03, ELBOW[1] - 0.03, place.getY(i));
    bones[i * 4 + 1] = 1;
    weights.set([1 - lower, lower], i * 4);
  }
  shape.setAttribute('skinIndex', new THREE.BufferAttribute(bones, 4));
  shape.setAttribute('skinWeight', new THREE.BufferAttribute(weights, 4));
  return { shape, material: materials().sleeve };
}
