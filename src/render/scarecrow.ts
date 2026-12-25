import * as THREE from 'three';
import { orchardLayout } from '../maps/orchard';
import { block, cord, hull, piece, softBall, straws, strawTone, toned, varied, type Point } from './craft';
import type { Spot } from './foliage';
import { drum } from './metric';
import { quality } from './quality';
import { plain, surface } from './surface';
import { seededRandom } from './textures';

const { lerp, smoothstep } = THREE.MathUtils;

/** Een houthakkersruit van twintig draden breed, over geweven stof heen. De uv is in meters. */
function checked(): THREE.MeshStandardMaterial {
  return surface('linnen', {
    tint: '#ffffff', vertexColors: true, side: THREE.DoubleSide, key: 'ruit', relief: 1.3, through: '#40150f',
    extend: (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', /* glsl */`#include <map_fragment>
        // Een plaatje van linnen is 32 cm breed.
        vec2 cloth = vMapUv * 0.32;
        vec2 wide = smoothstep( 0.2, 0.24, abs( fract( cloth / 0.074 ) - 0.5 ) );
        vec2 fine = 1.0 - smoothstep( 0.02, 0.04, abs( fract( cloth / 0.074 + 0.5 ) - 0.5 ) );
        vec3 plaid = mix( vec3( 0.36, 0.055, 0.04 ), vec3( 0.045, 0.05, 0.075 ), ( wide.x + wide.y ) * 0.5 );
        plaid = mix( plaid, vec3( 0.5, 0.42, 0.28 ), max( fine.x, fine.y ) * 0.4 );
        // Jaren in de zon: verschoten tot bijna roze.
        diffuseColor.rgb *= mix( plaid, vec3( 0.42, 0.3, 0.25 ), 0.24 );`);
    },
  });
}

/** Hoogte van de zoom en van de kraag van zijn hemd. */
const [HEM, COLLAR] = [0.684, 1.225];

/**
 * De vogelverschrikker: een oud geruit overhemd aan een kruis van twee latten, volgestopt met stro. Zijn hoofd is een
 * jutezak met knopen als ogen. Hij lacht, want hij doet niemand kwaad.
 */
export function scarecrow(): THREE.Group {
  const { x, z, turn } = orchardLayout.scarecrow;
  const root = new THREE.Group();
  root.name = 'vogelverschrikker';
  root.position.set(x, 0, z);
  root.rotation.y = turn;
  const random = seededRandom(404);
  const between = (from: number, to: number) => lerp(from, to, random());
  const fine = quality().tier !== 'laag';
  const [rows, sides] = fine ? [38, 60] : [14, 24];

  const wood = surface('houtOud', { vertexColors: true, grime: 0.25 });
  piece(root, toned(cord([[0, -0.03, 0], [0.004, 0.5, 0.003], [-0.004, 1, 0], [0, 1.36, 0]], 0.034, { sides: 12 }), varied(random)), wood);
  piece(root, toned(block(1.2, 0.045, 0.034, 'long', 0.006), varied(random)), wood, [0, 1.115, 0]);

  const shirt = checked();
  /** Plooien die van de schouders naar het touw om zijn middel lopen, en daaronder weer uitwaaieren. */
  const waist = 0.89;
  const body = (t: number, angle: number): Point => {
    const y = lerp(HEM + 0.012 * Math.sin(angle * 3 + 1) + 0.008 * Math.sin(angle * 7), COLLAR, t);
    const pinch = Math.exp(-(((y - waist) / 0.05) ** 2));
    const shoulder = smoothstep(y, 1.1, 1.225);
    const [c, s] = [Math.cos(angle), Math.sin(angle)];
    const half = lerp(lerp(0.205, 0.188, t), 0.075, shoulder ** 1.7);
    const deep = lerp(lerp(0.118, 0.108, t), 0.07, shoulder ** 1.4);
    const fold = (0.011 * Math.sin(angle * 9 + y * 4) + 0.007 * Math.sin(angle * 17 - y * 9)) * (0.35 + 1.1 * smoothstep(Math.abs(y - waist), 0.16, 0.01) + 0.6 * smoothstep(y, 0.8, 0.67))
      + 0.008 * Math.sin(y * 34 + 2.4 * Math.sin(angle * 2 + 0.6)) * smoothstep(Math.abs(y - 1.0), 0.13, 0.02) * (1 - shoulder);
    const belly = 0.02 * Math.max(0, s) * Math.exp(-(((y - 0.97) / 0.08) ** 2));
    const wide = 1 - 0.22 * pinch;
    return [c * (half * wide + fold), y, s * (deep * wide + fold * 0.8 + belly)];
  };
  /** Verkleurd op de schouders, en vuil in de plooien. */
  const worn = (px: number, py: number, pz: number) => {
    const tone = 0.92 + 0.12 * Math.sin(px * 13 + py * 7) * Math.cos(pz * 17 + py * 11) + 0.24 * smoothstep(py, 1.05, 1.2) - 0.18 * smoothstep(py, 0.8, 0.66);
    return new THREE.Color(tone, tone * 0.99, tone * 0.97);
  };
  piece(root, toned(hull(rows, sides, body), worn), shirt);
  for (const side of [-1, 1]) {
    // Slappe mouwen: om de lat heen strak, eronder hangt de stof door.
    const sleeve = (t: number, angle: number): Point => {
      const along = lerp(0.12, 0.53 + 0.012 * Math.sin(angle * 3 + side), t);
      const [c, s] = [Math.cos(angle), Math.sin(angle)];
      const r = lerp(0.078, 0.056, t) * (1 + 0.13 * Math.exp(-(((t - 0.97) / 0.05) ** 2)) - 0.16 * Math.exp(-(((t - 0.87) / 0.04) ** 2)));
      const wrinkle = 0.0075 * Math.sin(along * 58 + 1.9 * Math.sin(angle + side) + side) + 0.005 * Math.sin(along * 31 - angle * 3);
      const sag = -0.028 * Math.max(0, -c) * Math.sin(t * Math.PI) - 0.012 * t;
      return [side * along, 1.125 + c * (r + wrinkle) + sag - 0.012, -side * s * (r * 0.92 + wrinkle)];
    };
    piece(root, toned(hull(fine ? 32 : 12, fine ? 28 : 14, sleeve), worn), shirt);
  }
  // De knoopjes, een lap op zijn borst en een touw als riem.
  for (const y of [0.98, 1.055, 1.13]) {
    const front = body((y - HEM) / (COLLAR - HEM), Math.PI / 2);
    piece(root, drum(0.0085, 0.0085, 0.004, 14).rotateX(Math.PI / 2), plain('#d8cdb2', 0.4), [0.006, y, front[2] + 0.002]);
  }
  const patch = new THREE.PlaneGeometry(0.085, 0.09, 8, 8);
  const spot = patch.attributes.position!;
  for (let i = 0; i < spot.count; i++) {
    const [px, py] = [spot.getX(i) - 0.1, spot.getY(i) * 1 + 1.03];
    const angle = Math.acos(Math.max(-1, Math.min(1, px / 0.19)));
    const at = body((py - HEM) / (COLLAR - HEM), angle);
    spot.setXYZ(i, at[0], at[1], at[2] + 0.0045);
  }
  const { uv: patchUv } = patch.attributes;
  for (let i = 0; i < patchUv!.count; i++) patchUv!.setXY(i, patchUv!.getX(i) * 0.085, patchUv!.getY(i) * 0.09);
  patch.computeVertexNormals();
  piece(root, toned(patch, new THREE.Color(1, 1, 1)), surface('canvas', { tint: '#5f7894', vertexColors: true }));
  const hemp = surface('touw');
  const ring = (y: number, out: number) => Array.from({ length: 22 }, (_, i): Point => {
    const at = body((y + 0.004 * Math.sin(i * 1.7) - HEM) / (COLLAR - HEM), (i / 22) * Math.PI * 2);
    return [at[0] * out, at[1], at[2] * out];
  });
  piece(root, cord(ring(waist, 1.035), 0.0075, { closed: true, steps: 90 }), hemp);
  const knot = body((waist - HEM) / (COLLAR - HEM), Math.PI / 2);
  piece(root, softBall(0.015, 2, (p) => { p.x *= 1.35; }), hemp, [0.012, waist, knot[2] + 0.012]);
  for (const side of [-1, 1]) piece(root, cord([[0.012, waist, knot[2] + 0.014], [0.012 + side * 0.022, waist - 0.04, knot[2] + 0.02], [0.012 + side * 0.03, waist - 0.115 - side * 0.02, knot[2] + 0.012]], 0.0058), hemp);

  buildHead();
  buildStraw();
  return root;

  function buildHead(): void {
    const middle = 1.4;
    const jute = surface('linnen', { tint: '#c39a62', relief: 2.4, vertexColors: true });
    /** De zak: bol waar het stro zit, onderaan dichtgebonden, met een rafelige rand over de kraag. */
    const sack = (t: number, angle: number): Point => {
      const y = lerp(1.225, 1.55, t);
      const [c, s] = [Math.cos(angle), Math.sin(angle)];
      const round = Math.sqrt(Math.max(0, 1 - ((y - middle) / 0.152) ** 2));
      const neck = 0.05 + 0.034 * smoothstep(y, 1.262, 1.225);
      const r = y < 1.27 ? neck : Math.max(neck * (1 - smoothstep(y, 1.4, 1.5)), 0.133 * round ** 0.8);
      const pleats = 0.0065 * Math.sin(angle * 13 + 2) * smoothstep(y, 1.36, 1.26) + 0.005 * Math.sin(angle * 5 + y * 23) + 0.0035 * Math.sin(y * 47 + angle * 2) + 0.0022 * Math.sin(y * 90 - angle * 4);
      return [c * (r * 1.02 + pleats), y, s * (r * 0.96 + pleats)];
    };
    const head = hull(fine ? 32 : 14, fine ? 44 : 20, sack);
    piece(root, toned(head, (px, py, pz) => {
      const stain = 0.96 + 0.1 * Math.sin(px * 21 + py * 9) * Math.cos(py * 17 - pz * 13) - 0.22 * smoothstep(py, 1.3, 1.25);
      return new THREE.Color(stain, stain * 0.98, stain * 0.93);
    }), jute);
    const tie = Array.from({ length: 16 }, (_, i): Point => [Math.cos((i / 16) * Math.PI * 2) * 0.062, 1.264 + 0.003 * Math.sin(i * 2), Math.sin((i / 16) * Math.PI * 2) * 0.06]);
    piece(root, cord(tie, 0.007, { closed: true, steps: 48 }), hemp);

    /** Een plek op het gezicht, `a` opzij en `y` omhoog, met een beetje ruimte ervoor. */
    const onFace = (a: number, y: number, out = 0.002): Point => {
      const [px, , pz] = sack((y - 1.225) / 0.325, Math.PI / 2 - a);
      const far = Math.hypot(px, pz);
      return [px * (1 + out / far), y, pz * (1 + out / far)];
    };
    const thread = plain('#2a1c14', 0.85);
    // Twee knopen als ogen, niet van hetzelfde hemd.
    for (const [a, y, r, color] of [[-0.35, 1.432, 0.0195, '#1d1a19'], [0.36, 1.428, 0.022, '#2f1c12']] as const) {
      const eye = new THREE.Group();
      eye.position.set(...onFace(a, y, 0.004));
      eye.rotation.set(0.02, a, 0, 'YXZ');
      root.add(eye);
      piece(eye, drum(r, r, 0.005, 24).rotateX(Math.PI / 2), plain(color, 0.22));
      piece(eye, new THREE.TorusGeometry(r * 0.86, r * 0.13, 8, 28), plain(color, 0.22), [0, 0, 0.0025]);
      for (const slope of [-1, 1]) piece(eye, cord([[-0.0065, -0.0065 * slope, 0.0025], [0, 0, 0.0048], [0.0065, 0.0065 * slope, 0.0025]], 0.0014, { sides: 5 }), plain('#cdbb94', 0.8));
    }
    // Een lapje als neus.
    const nose = [onFace(-0.13, 1.378, 0.004), onFace(0.13, 1.378, 0.004), onFace(0, 1.422, 0.005)] as const;
    const tip = onFace(0, 1.392, 0.017);
    const cloth = new THREE.BufferGeometry().setFromPoints(([[nose[0], nose[1], tip], [nose[1], nose[2], tip], [nose[2], nose[0], tip]] as const).flat().map((p) => new THREE.Vector3(...p)));
    cloth.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 0.04, 0, 0.02, 0.01, 0.04, 0, 0.02, 0.04, 0.02, 0.01, 0.02, 0.04, 0, 0, 0.02, 0.01], 2));
    cloth.computeVertexNormals();
    piece(root, cloth, surface('canvas', { tint: '#b4552f' }));
    // Een scheve lach van een dikke draad, met een steekje in elke mondhoek, en twee vragende wenkbrauwen.
    const smile = Array.from({ length: 13 }, (_, i) => {
      const a = lerp(-0.5, 0.56, i / 12);
      return onFace(a, 1.322 + 0.042 * ((a - 0.02) / 0.54) ** 2 + 0.006 * a, 0.0028);
    });
    piece(root, cord(smile, 0.0034, { sides: 7 }), thread);
    for (const [a, y] of [[-0.51, 1.361], [0.575, 1.368]] as const) piece(root, cord([onFace(a - 0.05, y + 0.012, 0.003), onFace(a, y, 0.004), onFace(a + 0.05, y - 0.008, 0.003)].reverse(), 0.0026, { sides: 6 }), thread);
    for (const [a, tilt] of [[-0.37, 0.007], [0.38, -0.004]] as const) piece(root, cord([onFace(a - 0.13, 1.468 - tilt, 0.003), onFace(a, 1.477, 0.003), onFace(a + 0.13, 1.468 + tilt, 0.003)], 0.0026, { sides: 6 }), thread);
    // Rode wangen, erop gedept.
    for (const a of [-0.7, 0.7]) {
      const cheek = new THREE.CircleGeometry(0.021, 18);
      const points = cheek.attributes.position!;
      const at = new THREE.Vector3();
      for (let i = 0; i < points.count; i++) {
        at.set(...onFace(a + points.getX(i) / 0.125, 1.383 + points.getY(i), 0.0022));
        points.setXYZ(i, at.x, at.y, at.z);
      }
      cheek.computeVertexNormals();
      piece(root, toned(cheek, new THREE.Color(1, 1, 1)), surface('linnen', { tint: '#b05a45', relief: 2.4, vertexColors: true })).castShadow = false;
    }

    // De strohoed: een golvende rand die hier en daar rafelt, een bol met een deuk en een band.
    const weave = surface('riet', { tint: '#ecd9a6', vertexColors: true, side: THREE.DoubleSide, relief: 0.7 });
    const droop = (angle: number, far: number) => 1.512 + far * far * (0.012 * Math.sin(angle * 2 + 0.7) - 0.022 + 0.008 * Math.sin(angle * 5));
    const hat = new THREE.Group();
    hat.rotation.set(-0.05, 0.3, 0.05);
    hat.position.y = 0.072;
    root.add(hat);
    const brim = hull(fine ? 12 : 4, fine ? 64 : 24, (t, angle) => {
      const r = lerp(0.118, 0.262 + 0.005 * Math.sin(angle * 11) + 0.004 * Math.sin(angle * 23), t);
      return [Math.cos(angle) * r, droop(angle, t) - 0.07, -Math.sin(angle) * r];
    });
    const crown = hull(fine ? 14 : 6, fine ? 48 : 20, (t, angle) => {
      const r = 0.121 * (1 - 0.1 * t) * Math.sqrt(Math.max(0.0001, 1 - Math.max(0, (t - 0.62) / 0.38) ** 2.4));
      const top = 1.442 + 0.14 * Math.min(1, t * 1.25) - 0.022 * smoothstep(t, 0.7, 1) * (1 + Math.cos(angle * 2));
      return [Math.cos(angle) * r, top, Math.sin(angle) * r];
    });
    const faded = (px: number, py: number, pz: number) => new THREE.Color(1, 0.97, 0.9).multiplyScalar(0.92 + 0.12 * Math.sin(px * 19 + pz * 7) * Math.cos(pz * 23) + 0.6 * (py - 1.5));
    piece(hat, toned(brim, faded), weave);
    piece(hat, toned(crown, faded), weave);
    piece(hat, hull(2, fine ? 48 : 20, (t, angle) => [Math.cos(angle) * 0.1235, 1.446 + t * 0.034, Math.sin(angle) * 0.1235]), surface('canvas', { tint: '#4b5a3c', side: THREE.DoubleSide }));
    if (!fine) return;
    // Rafels langs de rand.
    const frays = Array.from({ length: 46 }, () => {
      const angle = random() * 6.28;
      const r = 0.257;
      const [px, pz] = [Math.cos(angle) * r, Math.sin(angle) * r];
      return { at: new THREE.Vector3(px, droop(-angle, 1) - 0.07, pz), grow: new THREE.Vector3(px / r + between(-0.7, 0.7), between(-0.4, 0.2), pz / r + between(-0.7, 0.7)).normalize(), spin: random() * 6, size: between(0.12, 0.26), tint: strawTone(random, 0.9) };
    });
    hat.add(straws(frays, false));
  }

  /** Stro dat uit de mouwen, de kraag, de zoom en onder de hoed vandaan steekt. */
  function buildStraw(): void {
    const spots: Spot[] = [];
    const push = (at: THREE.Vector3, grow: THREE.Vector3, size: number) => spots.push({ at, grow: grow.normalize(), spin: random() * 6.28, size, tint: strawTone(random) });
    for (const side of [-1, 1]) for (let i = 0; i < 110; i++) {
      const [angle, r] = [random() * 6.28, 0.04 * Math.sqrt(random())];
      const [dy, dz] = [Math.cos(angle) * r, Math.sin(angle) * r];
      push(new THREE.Vector3(side * between(0.47, 0.52), 1.098 + dy, dz), new THREE.Vector3(side, dy * 9 + between(-0.45, 0.2), dz * 11 + between(-0.3, 0.3)), between(0.6, 1.05));
    }
    for (let i = 0; i < 120; i++) {
      const at = body(0, random() * 6.28);
      const r = between(0.35, 0.96);
      push(new THREE.Vector3(at[0] * r, 0.7, at[2] * r), new THREE.Vector3(at[0] * 2.2 + between(-0.3, 0.3), -1, at[2] * 3 + between(-0.3, 0.3)), between(0.5, 0.95));
    }
    for (let i = 0; i < 64; i++) {
      const angle = random() * 6.28;
      push(new THREE.Vector3(Math.cos(angle) * 0.07, 1.215, Math.sin(angle) * 0.066), new THREE.Vector3(Math.cos(angle) + between(-0.4, 0.4), between(-0.2, 0.8), Math.sin(angle) + between(-0.4, 0.4)), between(0.35, 0.72));
    }
    // Een pluk als haar.
    for (let i = 0; i < 130; i++) {
      const angle = lerp(-0.4, Math.PI + 0.4, random()) + Math.PI;
      push(new THREE.Vector3(Math.cos(angle) * 0.112, 1.49 + between(-0.012, 0.01), Math.sin(angle) * 0.105), new THREE.Vector3(Math.cos(angle) * 0.55 + between(-0.25, 0.25), -1, Math.sin(angle) * 0.55 + between(-0.25, 0.25)), between(0.6, 1.05));
    }
    for (const a of [-0.5, -0.32, -0.12, 0.1, 0.26, 0.45]) for (let i = 0; i < 4; i++) {
      push(new THREE.Vector3(Math.sin(a) * 0.112, 1.494, Math.cos(a) * 0.106), new THREE.Vector3(Math.sin(a) * 0.5 + between(-0.3, 0.3), -1, Math.cos(a) * 0.75), between(0.22, 0.34));
    }
    root.add(straws(spots, false));
    // Wat er al uitviel ligt aan zijn voet.
    root.add(straws(Array.from({ length: 60 }, () => {
      const [angle, r] = [random() * 6.28, 0.5 * random() ** 0.7];
      return { at: new THREE.Vector3(Math.sin(angle) * r, 0.03 + 0.03 * random(), Math.cos(angle) * r), grow: new THREE.Vector3(between(-1, 1), between(0, 0.3), between(-1, 1)).normalize(), face: new THREE.Vector3(0, 1, 0), size: between(0.5, 1.2), tint: strawTone(random, 0.9) };
    }), false));
  }
}
