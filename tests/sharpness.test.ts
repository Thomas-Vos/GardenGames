import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { useHaze, useSqueezedLight } from '../src/render/haze';
import { COMPUTER_SLOW, COMPUTER_STEPS, Sharpness } from '../src/render/sharpness';
import { useSoftShadows } from '../src/render/shadows';

const computer = (deviceRatio = 2) => new Sharpness(deviceRatio, COMPUTER_STEPS, COMPUTER_SLOW);
const play = (sharpness: Sharpness, dt: number, frames = 90) => {
  let changes = 0;
  for (let i = 0; i < frames; i++) changes += Number(sharpness.frame(dt));
  return changes;
};

describe('tempo op een computer', () => {
  it('houdt alles aan zolang het vloeiend gaat, ook als er af en toe een beeld hapert', () => {
    const sharpness = computer();
    for (let i = 0; i < 2000; i++) sharpness.frame(i % 5 === 0 ? 0.05 : 1 / 60);
    expect(sharpness.step).toBe(COMPUTER_STEPS[0]);
  });

  it('wordt eerst grover, en zet daarna stralen, schaduw in hoeken en gladde randen uit', () => {
    const sharpness = computer();
    const seen = [sharpness.step];
    for (let i = 0; i < 20; i++) if (play(sharpness, 0.05)) seen.push(sharpness.step);
    expect(seen).toEqual(COMPUTER_STEPS);
    expect(seen.map(({ ratio }) => ratio)).toEqual([...seen.map(({ ratio }) => ratio)].sort((a, b) => b - a));
    const lost = (key: 'shafts' | 'occlusion' | 'lens') => seen.findIndex((step) => !step[key]);
    expect(lost('shafts')).toBeLessThan(lost('occlusion'));
    expect(lost('occlusion')).toBeLessThan(seen.findIndex(({ samples }) => samples === 2));
    expect(lost('lens')).toBe(seen.length - 1);
  });

  it('slaat stappen over die op dit scherm niets veranderen', () => {
    const sharpness = computer(1);
    play(sharpness, 0.03);
    expect(sharpness.ratio).toBe(1);
    expect(sharpness.step.shafts).toBe(false);
  });

  it('blijft staan waar het vloeiend wordt', () => {
    const sharpness = computer();
    play(sharpness, 0.03, 180);
    const { step } = sharpness;
    expect(step.ratio).toBe(1.25);
    expect(play(sharpness, 1 / 60, 2000)).toBe(0);
    expect(sharpness.step).toBe(step);
  });

  it('zet alles één keer terug als de browser zelf niet sneller wil, en daarna nooit meer', () => {
    const sharpness = computer();
    play(sharpness, 1 / 30, 90 * COMPUTER_STEPS.length);
    expect(sharpness.step).toBe(COMPUTER_STEPS[0]);
    expect(play(sharpness, 1 / 30, 3000)).toBe(0);
  });

  it('telt het laden van een tuin niet mee', () => {
    const sharpness = computer();
    play(sharpness, 0.08, 80);
    sharpness.rest();
    play(sharpness, 0.08, 45);
    play(sharpness, 1 / 60, 90);
    expect(sharpness.step).toBe(COMPUTER_STEPS[0]);
  });
});

it('past nog op de shaders van Three.js', () => {
  expect(() => useSoftShadows(12, true)).not.toThrow();
  // Een tweede tuinbeeld op dezelfde pagina mag niets dubbel doen.
  for (let i = 0; i < 2; i++) {
    useHaze();
    useSqueezedLight();
  }
  expect(THREE.ShaderChunk.tonemapping_fragment.split('throughHaze')).toHaveLength(2);
  expect(THREE.ShaderChunk.colorspace_fragment.split('PLAIN_LIGHT')).toHaveLength(2);
  expect(THREE.ShaderChunk.shadowmap_pars_fragment).toContain('vogelDiskSample( i, 12, phi )');
  expect(THREE.ShaderLib.standard.fragmentShader.indexOf('#include <tonemapping_fragment>')).toBeLessThan(THREE.ShaderLib.standard.fragmentShader.indexOf('#include <colorspace_fragment>'));
});
