import * as THREE from 'three';
import { loft, merge, painted, type Ring } from './shapes';

export interface FalconPose {
  /** Hoe ver de kop opzij staat, in radialen. */
  head: number;
  /** Hoe ver hij voorover zit, in radialen. */
  lean: number;
  /** Voor vlakken in de zon, in de schaduw, en voor ogen, snavelpunt en groeven. */
  light: string;
  dark: string;
  groove: string;
  /** Hoeveel van de texture er over een meter gaat, en waar in de breedte hij begint. */
  grain: { width: number; from: number };
}

const twice = [-1, 1] as const;

/**
 * Een zittende valk als beeld: een meter van klauw tot kruin, met zijn borst naar +z en zijn klauwen op nul.
 * Hout en steen krijgen dezelfde vorm; het materiaal maakt het verschil.
 */
export function falconStatue({ head: turn, lean, light, dark, groove, grain }: FalconPose): THREE.BufferGeometry {
  const skin = (rings: readonly Omit<Ring, 'color'>[], color: string, under: string, sides = 8) =>
    loft(rings.map((ring) => ({ ...ring, color, under })), sides, 1, 1);

  // Smal bij de poten en breed bij de borst.
  const body = skin([
    { y: 0.1, z: -0.02, w: 0.08, h: 0.075 },
    { y: 0.19, z: -0.02, w: 0.135, h: 0.125 },
    { y: 0.33, z: 0, w: 0.172, h: 0.16 },
    { y: 0.49, z: 0.025, w: 0.192, h: 0.18 },
    { y: 0.61, z: 0.02, w: 0.18, h: 0.158 },
    { y: 0.7, z: 0.01, w: 0.135, h: 0.122 },
    { y: 0.77, z: 0.01, w: 0.112, h: 0.108 },
  ], light, dark, 10);

  const wings = twice.flatMap((side) => {
    const wing = (shift: number, share: number, color: string) => skin([
      { x: side * (0.13 + shift), y: 0.68, z: -0.01, w: 0.045, h: 0.06 },
      { x: side * (0.175 + shift), y: 0.59, z: -0.02, w: 0.05, h: 0.13 },
      { x: side * (0.176 + shift), y: 0.59 - 0.17 * share, z: -0.055, w: 0.046, h: 0.135 },
      { x: side * (0.136 + shift), y: 0.59 - 0.36 * share, z: -0.12, w: 0.036, h: 0.09 },
      { x: side * (0.08 + shift), y: 0.59 - 0.52 * share, z: -0.18, w: 0.026, h: 0.045 },
      { x: side * (0.035 + shift), y: 0.59 - 0.6 * share, z: -0.215, w: 0.007, h: 0.01 },
    ], color, dark, 6);
    // De korte dekveren liggen als een schub over de lange slagpennen.
    return [wing(0, 1, dark), wing(0.014, 0.6, light)];
  });

  const tail = skin([
    { y: 0.24, z: -0.13, w: 0.08, h: 0.035 },
    { y: 0.1, z: -0.2, w: 0.078, h: 0.026 },
    { y: -0.03, z: -0.255, w: 0.07, h: 0.014 },
  ], dark, dark, 6);

  const legs = twice.flatMap((side) => {
    const x = side * 0.085;
    return [
      painted(new THREE.CylinderGeometry(0.075, 0.042, 0.15, 7).translate(x, 0.125, 0.035), light),
      ...[-0.42, 0, 0.42].flatMap((angle) => [
        painted(new THREE.BoxGeometry(0.03, 0.036, 0.105).translate(0, 0.018, 0.055).rotateY(angle).translate(x, 0, 0.045), light),
        painted(new THREE.ConeGeometry(0.015, 0.055, 5).rotateX(Math.PI / 2 + 0.55).translate(0, 0.014, 0.125).rotateY(angle).translate(x, 0, 0.045), groove),
      ]),
    ];
  });

  // De kop met zijn platte kruin, zware wenkbrauw, donkere baardstreep en kromme snavel.
  const head = merge(
    skin([
      { y: -0.04, z: 0, w: 0.112, h: 0.11 },
      { y: 0.03, z: 0.012, w: 0.13, h: 0.132 },
      { y: 0.1, z: 0.016, w: 0.13, h: 0.138 },
      { y: 0.165, z: 0.006, w: 0.105, h: 0.115 },
      { y: 0.21, z: -0.004, w: 0.055, h: 0.062 },
      { y: 0.225, z: -0.006, w: 0.008, h: 0.008 },
    ], light, dark, 10),
    skin([
      { y: 0.1, z: 0.12, w: 0.056, h: 0.05 },
      { y: 0.098, z: 0.18, w: 0.044, h: 0.044 },
      { y: 0.08, z: 0.228, w: 0.03, h: 0.034 },
    ], light, light, 6),
    // De punt hangt als een haak naar beneden.
    skin([
      { y: 0.086, z: 0.218, w: 0.031, h: 0.035 },
      { y: 0.054, z: 0.26, w: 0.021, h: 0.025 },
      { y: -0.012, z: 0.262, w: 0.004, h: 0.005 },
    ], groove, groove, 6),
    ...twice.flatMap((side) => [
      painted(new THREE.IcosahedronGeometry(0.026, 0).translate(side * 0.098, 0.108, 0.095), groove),
      painted(new THREE.BoxGeometry(0.036, 0.022, 0.1).rotateX(0.22).rotateY(side * 0.5).translate(side * 0.095, 0.142, 0.09), dark),
      painted(new THREE.BoxGeometry(0.02, 0.095, 0.034).rotateY(side * 0.75).translate(side * 0.102, 0.035, 0.082), groove),
    ]),
  ).rotateY(turn).translate(0, 0.775, 0.01);

  const upper = merge(body, ...wings, tail, head).translate(0, -0.12, 0).rotateX(lean).translate(0, 0.12, 0);
  const statue = merge(upper, ...legs);
  // Eén nerf of korrel over het hele beeld, alsof het uit één stuk gehakt is.
  const { position, uv } = statue.attributes;
  for (let i = 0; i < position!.count; i++) uv!.setXY(i, (position!.getX(i) + position!.getZ(i) * 0.7) * grain.width + grain.from, position!.getY(i) * 0.9);
  statue.computeVertexNormals();
  return statue;
}
