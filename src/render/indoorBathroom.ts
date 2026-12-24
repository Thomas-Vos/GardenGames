import * as THREE from 'three';
import { rooms } from '../maps/hideHouseThings';
import { mirrorGlass } from './indoorHall';
import { drape, fine, join, knob, shaker, sheet, soft, STUFF, tube, turned, wobble, type Piece } from './interior';
import { inMetres, slab } from './metric';
import { plain } from './surface';

const WHITE = '#f0eee6';
const CHROME = '#e2e0dc';
const DARK = '#2b2b2c';
const { badkamer } = rooms;

/** Een wasmachine met een ronde deur. De voorkant kijkt naar -x. */
export function washer(p: Piece): void {
  const [w, h, face] = [0.6, 0.85, -0.29];
  const shell = STUFF.emaille();
  p.put(soft(0.58, h - 0.03, w, { round: 0.014, bulge: 0, step: 0.3 }), shell, [0.01, h / 2 + 0.013, 0], { color: WHITE });
  p.block(shell, [0.014, 0.115, w - 0.006], [face - 0.006, h - 0.125, 0], { color: '#e6e4dc', bevel: 0.005 });
  p.block(shell, [0.006, 0.0025, w - 0.01], [face - 0.0045, h - 0.132, 0], { color: '#8a8882', bevel: 0.001 });
  const toRoom = (geometry: THREE.BufferGeometry) => geometry.rotateY(-Math.PI / 2);
  const ring = (points: readonly (readonly [number, number])[], sides = 56) => toRoom(turned(points, sides).rotateX(Math.PI / 2));
  const y = 0.41;
  p.put(ring([[0.192, 0], [0.192, 0.012], [0.182, 0.024], [0.16, 0.028], [0.146, 0.02], [0.142, 0.006]]), STUFF.staal(), [face, y, 0], { color: '#d6d4cf' });
  // Een bolle ruit, met de donkere trommel en een beetje was erachter.
  p.put(ring([[0.143, 0.008], [0.13, 0.002], [0.09, -0.0], [0, 0]]), STUFF.mat(), [face, y, 0], { color: ({ y: at, z }) => (at < -0.04 + 0.02 * wobble(z * 30, 1, 0) ? (wobble(z * 24, at * 24, 2) > 0.1 ? '#6f8296' : '#b9b2a4') : '#232324') });
  const pane = plain('#0c0d0e', 0.05, 0, { patches: 0 });
  pane.transparent = true;
  pane.opacity = 0.35;
  p.put(ring([[0.144, 0.016], [0.12, 0.03], [0.07, 0.038], [0, 0.04]]), pane, [face, y, 0]);
  p.put(toRoom(slab(0.022, 0.07, 0.016, 'flat', 0.005)), STUFF.glad(), [face - 0.026, y, -0.172], { color: '#c4c2bb' });
  // Het bedieningspaneel: zeepbakje, knop, lampjes en een schermpje.
  p.put(toRoom(slab(0.17, 0.075, 0.008, 'flat', 0.003)), shell, [face - 0.014, h - 0.067, -0.195], { color: WHITE });
  p.put(toRoom(slab(0.09, 0.014, 0.006, 'flat', 0.002)), STUFF.mat(), [face - 0.018, h - 0.092, -0.195], { color: '#b5b3ab' });
  p.put(ring([[0.03, 0], [0.03, 0.006], [0.024, 0.01], [0.0225, 0.024], [0, 0.0245]], 32), STUFF.glad(), [face - 0.013, h - 0.067, 0.02], { color: '#cfcdc6' });
  p.put(toRoom(slab(0.004, 0.018, 0.003, 'flat', 0.001)), STUFF.mat(), [face - 0.038, h - 0.053, 0.02], { color: DARK });
  p.put(toRoom(slab(0.09, 0.036, 0.004, 'flat', 0.002)), STUFF.glad(), [face - 0.014, h - 0.067, 0.13], { color: '#101314' });
  for (let i = 0; i < 4; i++) p.put(ring([[0.007, 0], [0.006, 0.004], [0, 0.0045]], 14), STUFF.glad(), [face - 0.013, h - 0.067, 0.2 + i * 0.022], { color: '#dad8d0' });
  for (const x of [-1, 1]) for (const z of [-1, 1]) p.put(turned([[0.02, 0], [0.02, 0.016]], 14), STUFF.mat(), [0.01 + x * 0.25, 0, z * 0.25], { color: DARK });
  p.block(shell, [0.006, 0.075, w - 0.03], [face - 0.0035, 0.035, 0], { color: '#e6e4dc', bevel: 0.002 });
}

/** Een linnenkast met twee deurtjes. Bovenop kan een dier zitten. */
export function linenCupboard(p: Piece): void {
  const [w, h, d] = [0.64, 1.4, 0.5];
  const lacquer = STUFF.verf();
  const paint = '#a9bab5';
  p.block(lacquer, [d - 0.022, h - 0.1, w - 0.006], [0.011, 0.075, 0], { color: '#6d7c78', bevel: 0.002 });
  p.block(lacquer, [d + 0.01, 0.026, w + 0.012], [0, h - 0.026, 0], { color: paint, bevel: 0.009 });
  p.block(lacquer, [d - 0.05, 0.075, w - 0.05], [0.02, 0, 0], { color: '#5b6865' });
  for (const s of [-1, 1]) p.block(lacquer, [d, h - 0.028, 0.026], [0, 0, s * (w / 2 - 0.012)], { color: paint });
  for (const [low, top] of [[0.08, 0.7], [0.705, 1.37]] as const) {
    for (const s of [-1, 1]) {
      p.put(shaker(w / 2 - 0.018, top - low - 0.006, 0.045).rotateY(-Math.PI / 2), lacquer, [-d / 2 + 0.01, (low + top) / 2, s * (w / 4 - 0.007)], { color: paint });
      p.put(knob(0.0145).rotateY(-Math.PI / 2), STUFF.glad(), [-d / 2, low === 0.08 ? top - 0.09 : low + 0.09, s * 0.036], { color: WHITE });
    }
  }
}

/** Een omgekeerd appelkistje van latten, met een stempel op de zijkant. */
export function crate(p: Piece): void {
  const [w, h, d] = [0.46, 0.42, 0.42];
  const wood = STUFF.eiken();
  const tone = (i: number) => new THREE.Color('#c0a27c').multiplyScalar(0.92 + 0.14 * wobble(i * 3.7, 1, 2));
  for (let i = 0; i < 4; i++) p.block(wood, [w, 0.012, d / 4 - 0.008], [0, h - 0.012, (i - 1.5) * (d / 4)], { color: tone(i), bevel: 0.003 });
  for (let i = 0; i < 3; i++) for (const s of [-1, 1]) {
    p.block(wood, [w, 0.118, 0.011], [0, 0.012 + i * 0.132, s * (d / 2 - 0.0055)], { color: tone(i * 2 + s), bevel: 0.003 });
    p.block(wood, [0.011, 0.118, d - 0.024], [s * (w / 2 - 0.0055), 0.012 + i * 0.132, 0], { color: tone(i * 3 + s + 9), bevel: 0.003 });
  }
  for (const x of [-1, 1]) for (const z of [-1, 1]) p.block(wood, [0.034, h - 0.014, 0.034], [x * (w / 2 - 0.029), 0, z * (d / 2 - 0.029)], { color: tone(x + z * 2 + 20) });
  p.block(STUFF.mat(), [w - 0.03, h - 0.03, d - 0.03], [0, 0.004, 0], { color: '#4a3d30', bevel: 0.001 });
  for (const s of [-1, 1]) p.put(new THREE.RingGeometry(0.034, 0.041, 32).rotateY((s * Math.PI) / 2), STUFF.mat(), [s * (w / 2 + 0.0008), 0.203, 0], { color: '#6b4a38' });
}

/** Een gevlochten wasmand met een doek erin. Je kunt erin zitten. */
export function basket(p: Piece): void {
  const reed = STUFF.riet();
  const [half, h, round] = [0.335, 0.42, 0.07];
  const tone = ({ y, x, z }: THREE.Vector3) => new THREE.Color(y > h * 0.62 && y < h * 0.78 ? '#a98b62' : '#ecd9b4').multiplyScalar(1.12 + 0.08 * wobble(x * 12, y * 20, z * 12));
  /** Rondom langs een vierkant met ronde hoeken. */
  const rim = (t: number, r: number): [number, number] => {
    const a = t * Math.PI * 2;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const k = (Math.abs(c) ** 7 + Math.abs(s) ** 7) ** (-1 / 7);
    return [c * k * r, s * k * r];
  };
  for (const [r, isOuter] of [[half + 0.012, true], [half - 0.02, false]] as const) {
    p.put(sheet(fine(120), fine(10), [2.7, h], (u, v) => {
      const [x, z] = rim(isOuter ? -u : u, r - round * 0.12 + 0.012 * v + 0.004 * wobble(u * 40, v * 8, r * 20));
      return [x, 0.004 + v * (h - 0.012), z];
    }), reed, [0, 0, 0], { color: tone });
  }
  // Een dikke gevlochten rand, en twee handvatten.
  for (const phase of [0, Math.PI]) {
    p.put(tube(Array.from({ length: 121 }, (_, i): [number, number, number] => {
      const [x, z] = rim(i / 120, half + 0.004 + 0.011 * Math.cos(i * 0.95 + phase));
      return [x, h - 0.004 + 0.011 * Math.sin(i * 0.95 + phase), z];
    }), 0.0125, 7, 360), STUFF.mat(), [0, 0, 0], { color: '#b89866' });
  }
  for (const s of [-1, 1]) p.put(tube([[s * (half + 0.012), h - 0.03, -0.085], [s * (half + 0.03), h + 0.015, -0.07], [s * (half + 0.034), h + 0.036, 0], [s * (half + 0.03), h + 0.015, 0.07], [s * (half + 0.012), h - 0.03, 0.085]], 0.012, 8, 24), STUFF.mat(), [0, 0, 0], { color: '#a98b62' });
  p.put(sheet(fine(30), fine(30), [0.62, 0.62], (u, v) => {
    const edge = Math.min(1, 9 * Math.min(u, 1 - u, v, 1 - v));
    return [(u - 0.5) * 0.61, 0.03 + 0.012 * wobble(u * 8, 1, v * 8) + 0.03 * (1 - edge), (0.5 - v) * 0.61];
  }), STUFF.badstof(), [0, 0, 0], { color: ({ x }) => (Math.abs(Math.abs(x) - 0.2) < 0.018 ? '#7f97a5' : '#dcd7c9') });
  // Een handdoek die over de rand hangt.
  p.put(sheet(fine(20), fine(34), [0.34, 0.6], (u, v) => {
    const s = (v - 0.42) * 0.6;
    const r = 0.034;
    const turn = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, s / r));
    const down = Math.max(0, Math.abs(s) - (r * Math.PI) / 2);
    const fold = 0.008 * Math.sin(u * 14 + s * 4) * Math.min(1, down * 7);
    return [-0.05 + (u - 0.5) * (0.3 + down * 0.1), h + 0.012 + Math.cos(turn) * r - 0.012 - down, -(half - 0.004) - Math.sin(turn) * (r + fold)];
  }), STUFF.badstof(), [0, 0, 0], { color: ({ y }) => (Math.abs(y - 0.27) < 0.012 || Math.abs(y - 0.24) < 0.005 ? '#e8e2d2' : '#8fa6a0') });
}

/** Een emaillen bad met een ronde rand, en een badeendje op de hoek. */
export function bathtub(p: Piece): void {
  const [w, d] = [1.4, 0.75];
  const glaze = STUFF.emaille();
  const steps = fine(96);
  /** Een rechthoek met ronde hoeken. `corner` 1 is bijna een ovaal. */
  const around = (t: number, rx: number, rz: number, power: number): [number, number] => {
    const a = t * Math.PI * 2;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const k = (Math.abs(c) ** power + Math.abs(s) ** power) ** (-1 / power);
    return [c * k * rx, s * k * rz];
  };
  // Van buiten omhoog, over de rand en langs de binnenkant omlaag naar de bodem.
  const profile: readonly (readonly [inset: number, y: number, power: number])[] = [
    [0.012, 0, 26], [0.012, 0.44, 26], [0.004, 0.452, 26], [0, 0.468, 26], [0.004, 0.487, 24], [0.018, 0.499, 22], [0.04, 0.501, 20], [0.058, 0.495, 16], [0.07, 0.478, 13], [0.078, 0.44, 11],
    [0.09, 0.32, 9], [0.105, 0.2, 8], [0.125, 0.14, 7], [0.165, 0.11, 6], [0.24, 0.102, 5], [0.3749, 0.1, 4],
  ];
  const rows = profile.length - 1;
  p.put(sheet(steps, rows, [3.6, 1.4], (u, v) => {
    const [inset, y, power] = profile[Math.round(v * rows)]!;
    const [x, z] = around(-u, w / 2 - inset, Math.max(0.0001, d / 2 - inset), power);
    return [x, y, z];
  }), glaze, [0, 0, 0], { color: ({ y }) => (y < 0.44 && y > 0.0001 ? WHITE : '#f4f2ec') });
  p.put(turned([[0.024, 0.004], [0.022, 0.001], [0, 0.001]].reverse() as [number, number][], 22), STUFF.chroom(), [0.42, 0.103, 0], { color: CHROME });
  // Een randje kit waar het bad de tegels raakt.
  p.block(glaze, [w, 0.012, 0.016], [0, 0.494, d / 2 - 0.016], { color: '#f4f2ec', casts: false });
  p.block(glaze, [0.016, 0.012, d], [w / 2 - 0.016, 0.494, 0], { color: '#f4f2ec', casts: false });
  // De voorkant is betegeld.
  p.put(inMetres(new THREE.PlaneGeometry(w - 0.03, 0.4).translate(0.7, 0.2, 0)), STUFF.tegel(), [0.7, 0.02, -d / 2 + 0.0095], { turn: [0, Math.PI, 0], color: '#a9bfbd', casts: false });
  p.put(inMetres(new THREE.PlaneGeometry(d - 0.03, 0.4).translate(0.4, 0.2, 0)), STUFF.tegel(), [-w / 2 + 0.0095, 0.02, -0.4 + 0.015], { turn: [0, -Math.PI / 2, 0], color: '#a9bfbd', casts: false });

  // Het badeendje.
  const yellow = STUFF.glad();
  const duck: readonly [number, number, number] = [-0.636, 0.5, -0.31];
  const put = (geometry: THREE.BufferGeometry, color: string, x: number, y: number, z: number) => p.put(geometry.translate(x, y, z).rotateY(0.7), yellow, duck, { color, casts: false });
  put(new THREE.SphereGeometry(0.024, 20, 16).scale(1.25, 0.82, 1), '#e2b23a', 0, 0.02, 0);
  put(new THREE.SphereGeometry(0.016, 18, 14), '#e2b23a', 0.018, 0.047, 0);
  put(new THREE.ConeGeometry(0.009, 0.02, 12).rotateZ(1.9), '#e2b23a', -0.032, 0.028, 0);
  put(new THREE.SphereGeometry(0.008, 12, 8).scale(1.3, 0.4, 1), '#cf6b2c', 0.036, 0.045, 0);
  for (const s of [-1, 1]) put(new THREE.SphereGeometry(0.0026, 8, 6), '#1c1614', 0.029, 0.053, s * 0.0095);
}

export function bathTap(p: Piece): void {
  const chrome = STUFF.chroom();
  p.put(turned([[0.026, 0], [0.026, 0.006], [0.018, 0.012], [0.0165, 0.19], [0.02, 0.2], [0.02, 0.245], [0.014, 0.252], [0, 0.253]], 24), chrome, [0, 0.498, 0], { color: CHROME });
  p.put(tube([[0, 0.725, 0], [-0.05, 0.735, 0], [-0.11, 0.735, 0], [-0.142, 0.72, 0], [-0.147, 0.695, 0]], 0.0125, 14, 26), chrome, [0, 0, 0], { color: CHROME });
  for (const s of [-1, 1]) {
    p.put(tube([[0, 0.722, 0], [0, 0.722, s * 0.055]], 0.009, 10, 2), chrome, [0, 0, 0], { color: CHROME });
    for (const turn of [0.3, 0.3 + Math.PI / 2]) p.put(tube([[-0.02, 0, 0], [0, 0, 0], [0.02, 0, 0]], 0.0045, 8, 3).rotateZ(turn), chrome, [0, 0.722, s * 0.062], { color: CHROME });
  }
}

/** Een wit douchegordijn met een blauwe bies onderaan, aan ringen. */
export function showerCurtain(p: Piece, cloth: THREE.Material): void {
  const [from, to, z, top] = [10.92, 11.37, 4.62, 2.03];
  p.put(drape(to - from, top - 0.022, { folds: 5, depth: 0.034, seed: 9, rows: 70 }), cloth, [(from + to) / 2, top, z], { color: ({ y }) => (y < -1.78 && y > -1.86 ? '#7f97a5' : y < -1.88 && y > -1.9 ? '#7f97a5' : '#e8e6dd') });
  p.put(tube([[from - 0.02, 0, 0], [(from + to) / 2, 0, 0], [to + 0.05, 0, 0]], 0.0115, 12, 2), STUFF.chroom(), [0, 2.055, z], { color: CHROME });
  p.put(new THREE.SphereGeometry(0.02, 16, 12), STUFF.chroom(), [to + 0.055, 2.055, z], { color: CHROME });
  for (let i = 0; i < 6; i++) p.put(new THREE.TorusGeometry(0.0165, 0.002, 8, 18).rotateY(Math.PI / 2), STUFF.chroom(), [from + 0.035 + i * 0.076, 2.048, z], { color: CHROME });
}

/** Een wastafel op een zuil, met een spiegel en wat er op het plankje staat. */
export function washbasin(p: Piece): void {
  const glaze = STUFF.emaille();
  const [w, d, top] = [0.38, 0.5, 0.82];
  const around = (t: number, rx: number, rz: number, power: number): [number, number] => {
    const a = t * Math.PI * 2;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const k = (Math.abs(c) ** power + Math.abs(s) ** power) ** (-1 / power);
    return [c * k * rx, s * k * rz];
  };
  // De bak, van de zuil naar buiten, over de rand en weer naar binnen. De kom ligt wat naar voren.
  const profile: readonly (readonly [rx: number, rz: number, y: number, power: number, shift: number])[] = [
    [0.07, 0.08, 0.655, 2.4, -0.05], [0.12, 0.16, 0.675, 2.8, -0.03], [0.172, 0.228, 0.72, 4, -0.004], [0.188, 0.248, 0.775, 6, 0], [w / 2, d / 2, 0.8, 7, 0], [0.187, 0.247, 0.816, 7, 0], [0.178, 0.238, top, 6, 0],
    [0.142, 0.205, 0.818, 3.4, 0.022], [0.133, 0.196, 0.806, 3, 0.024], [0.12, 0.178, 0.76, 2.6, 0.024], [0.085, 0.13, 0.722, 2.2, 0.022], [0.03, 0.04, 0.71, 2, 0.02], [0.0001, 0.0001, 0.709, 2, 0.02],
  ];
  const rows = profile.length - 1;
  p.put(sheet(fine(72), rows, [1.5, 0.8], (u, v) => {
    const [rx, rz, y, power, shift] = profile[Math.round(v * rows)]!;
    const [x, z] = around(-u, rx, rz, power);
    return [x + shift, y, z];
  }), glaze, [0, 0, 0], { color: WHITE });
  p.put(turned([[0.098, 0], [0.1, 0.012], [0.086, 0.04], [0.066, 0.12], [0.06, 0.4], [0.072, 0.62], [0.088, 0.67]], 32), glaze, [-0.055, 0, 0], { color: WHITE });
  p.put(turned([[0, 0.002], [0.017, 0.002], [0.019, 0]].map(([a, b]) => [a!, b!] as const).reverse(), 18), STUFF.chroom(), [0.02, 0.711, 0], { color: CHROME });
  // Een ouderwetse kraan met twee knoppen.
  const chrome = STUFF.chroom();
  p.put(turned([[0.022, 0], [0.022, 0.004], [0.014, 0.01], [0.012, 0.055], [0.015, 0.07], [0, 0.078]], 20), chrome, [-0.145, top - 0.003, 0], { color: CHROME });
  p.put(tube([[0, 0.055, 0], [0.04, 0.072, 0], [0.085, 0.066, 0], [0.1, 0.045, 0]], 0.009, 12, 20), chrome, [-0.145, top, 0], { color: CHROME });
  for (const s of [-1, 1]) {
    p.put(turned([[0.017, 0], [0.017, 0.004], [0.009, 0.009], [0.009, 0.024], [0, 0.026]], 18), chrome, [-0.145, top - 0.003, s * 0.085], { color: CHROME });
    for (const turn of [0, Math.PI / 2]) p.put(tube([[-0.019, 0, 0], [0, 0, 0], [0.019, 0, 0]], 0.0042, 8, 3), chrome, [-0.145, top + 0.027, s * 0.085], { turn: [0, turn + 0.4, 0], color: CHROME });
  }
  // Een stuk zeep.
  p.put(soft(0.042, 0.02, 0.065, { round: 0.009, bulge: 0.002, step: 0.01 }), STUFF.glad(), [-0.125, top + 0.009, 0.185], { turn: [0, 0.3, 0], color: '#c9d2b4' });

  const wall = badkamer.minX - p.root.position.x;
  // De spiegel, met een smalle lijst van messing.
  const [mw, mh, my] = [0.46, 0.6, 1.47];
  p.put(new THREE.PlaneGeometry(mw, mh).rotateY(Math.PI / 2), mirrorGlass(), [wall + 0.016, my, 0]);
  p.block(STUFF.mat(), [0.013, mh, mw], [wall + 0.0075, my - mh / 2, 0], { color: '#6d6a64' });
  for (const s of [-1, 1]) {
    p.put(slab(0.02, mh + 0.024, 0.012, 'flat', 0.004), chrome, [wall + 0.012, my, s * (mw / 2 + 0.005)], { color: '#b8935a' });
    p.put(slab(0.02, 0.012, mw + 0.024, 'flat', 0.004), chrome, [wall + 0.012, my + s * (mh / 2 + 0.005), 0], { color: '#b8935a' });
  }
  // Een glazen plankje met een beker en tandenborstels, dicht tegen de muur.
  const shelf = 1.08;
  p.block(plain('#b9cfc8', 0.06, 0, { patches: 0 }), [0.09, 0.008, 0.46], [wall + 0.047, shelf, 0], { bevel: 0.002 });
  for (const s of [-1, 1]) p.put(slab(0.05, 0.012, 0.012, 'flat', 0.003), chrome, [wall + 0.026, shelf - 0.006, s * 0.19], { color: CHROME });
  p.put(turned([[0, 0.003], [0.026, 0], [0.031, 0.085], [0.0285, 0.085], [0.025, 0.006], [0, 0.006]], 24), STUFF.glad(), [wall + 0.05, shelf + 0.008, 0.13], { color: '#7f97a5' });
  [['#b5584a', 0.12], ['#e6dcc4', -0.1]].forEach(([color, lean]) => p.put(join([slab(0.007, 0.16, 0.009, 'flat', 0.003), slab(0.012, 0.024, 0.01, 'flat', 0.003).translate(0.006, 0.075, 0)]), STUFF.glad(), [wall + 0.05, shelf + 0.095, 0.13 + (lean as number) * 0.1], { turn: [lean as number, 0.5, 0], color: ({ x, y }) => (x > 0.006 && y > 0.05 ? '#f0eee6' : (color as string)) }));
  p.put(turned([[0, 0], [0.02, 0], [0.022, 0.006], [0.022, 0.07], [0.012, 0.082], [0.012, 0.1], [0, 0.101]], 22), STUFF.glad(), [wall + 0.05, shelf + 0.008, -0.12], { color: ({ y }) => (y > 0.083 ? '#c9c5bb' : y > 0.02 && y < 0.055 ? '#ece7da' : '#a9735c') });
}

/** Handdoeken aan een rek, de douche achter het gordijn en de badmat. */
export function bathroomWalls(p: Piece): void {
  const chrome = STUFF.chroom();
  // Aan de muur van de keuken, tussen wastafel en wasmand.
  const wall = badkamer.minX;
  const [y, middle] = [1.12, 2.95];
  for (const s of [-1, 1]) p.put(tube([[wall, 0, 0], [wall + 0.055, 0, 0]], 0.008, 10, 2), chrome, [0, y, middle + s * 0.24], { color: CHROME });
  p.put(tube([[0, 0, -0.27], [0, 0, 0], [0, 0, 0.27]], 0.0085, 12, 2), chrome, [wall + 0.055, y, middle], { color: CHROME });
  const towel = (z: number, w: number, long: number, color: string, band: string) => p.put(sheet(fine(16), fine(34), [w, long * 1.7], (u, v) => {
    const s = (v - 0.4) * long * 1.7;
    const r = 0.012;
    const turn = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, s / r));
    const down = Math.max(0, Math.abs(s) - (r * Math.PI) / 2);
    const fold = 0.006 * Math.sin(u * 11 + z * 9) * Math.min(1, down * 6);
    return [wall + 0.055 + Math.sin(turn) * (r + (s > 0 ? fold + 0.006 : 0.004)), y + Math.cos(turn) * r - down, z + (0.5 - u) * w];
  }), STUFF.badstof(), [0, 0, 0], { casts: true, color: ({ y: at }) => (Math.abs(at - (y - long + 0.1)) < 0.02 ? band : color) });
  towel(middle - 0.125, 0.22, 0.52, '#8fa6a0', '#e4dfd0');
  towel(middle + 0.125, 0.22, 0.44, '#dcd3c0', '#a9735c');

  // De douche: een glijstang met een handdouche, een kraan en een putje in de vloer.
  const [x, z] = [11.16, badkamer.maxZ];
  p.put(tube([[x, 1.15, z - 0.045], [x, 1.6, z - 0.045], [x, 2.05, z - 0.045]], 0.0095, 12, 2), chrome, [0, 0, 0], { color: CHROME });
  for (const at of [1.18, 2.02]) p.put(tube([[x, at, z], [x, at, z - 0.045]], 0.012, 10, 2), chrome, [0, 0, 0], { color: CHROME });
  p.put(turned([[0, 0.03], [0.012, 0.028], [0.02, 0.012], [0.048, 0.004], [0.05, -0.004], [0.046, -0.008], [0, -0.008]].map(([a, b]) => [a!, b!] as const).reverse(), 28), chrome, [x, 1.98, z - 0.052], { turn: [0.95, 0, 0], color: CHROME });
  p.put(tube([[x, 0.98, z - 0.05], [x + 0.06, 0.86, z - 0.055], [x + 0.13, 1.1, z - 0.05], [x + 0.05, 1.7, z - 0.055], [x, 1.94, z - 0.07]], 0.0065, 8, 60), chrome, [0, 0, 0], { color: '#c4c2bd' });
  p.put(tube([[x - 0.1, 1, z - 0.045], [x, 1, z - 0.045], [x + 0.1, 1, z - 0.045]], 0.019, 14, 2), chrome, [0, 0, 0], { color: CHROME });
  for (const s of [-1, 1]) p.put(turned([[0.023, 0], [0.023, 0.026], [0, 0.028]], 20).rotateZ((-s * Math.PI) / 2), chrome, [x + s * 0.1, 1, z - 0.045], { color: CHROME });
  p.put(turned([[0.05, 0], [0.048, 0.003], [0, 0.003]], 28), chrome, [11.12, 0, 5.1], { color: '#b9b7b2' });
  for (let i = 0; i < 5; i++) p.put(slab(0.06 - Math.abs(i - 2) * 0.012, 0.001, 0.005, 'flat', 0.0003), STUFF.mat(), [11.12, 0.0035, 5.08 + i * 0.01], { color: DARK });

  // De badmat, met een golvende rand.
  const [w, d] = [0.75, 0.55];
  p.put(sheet(fine(36), fine(28), [w, d], (u, v) => {
    const edge = Math.min(u * w, (1 - u) * w, v * d, (1 - v) * d);
    return [(u - 0.5) * w + 0.004 * wobble(v * 14, 1, 0), 0.002 + 0.014 * Math.min(1, edge * 55) + 0.004 * Math.max(0, wobble(u * 8, 5, v * 7)), (0.5 - v) * d];
  }), STUFF.badstof(), [12.12, 0, 4.32], { casts: true, turn: [0, 0.07, 0], color: ({ x: at, z: across }) => {
    const ring = Math.max(Math.abs(at) / (w / 2), Math.abs(across) / (d / 2));
    return ring > 0.76 && ring < 0.84 ? '#e8e2d2' : '#8fa6a0';
  } });
}
