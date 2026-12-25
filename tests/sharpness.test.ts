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

describe('tempo op een snel scherm', () => {
  const swift = (deviceRatio = 2) => new Sharpness(deviceRatio, COMPUTER_STEPS, COMPUTER_SLOW, true);
  /** Net als in het spel: eerst kijken hoe snel het scherm is, dan het tempo beoordelen. */
  const show = (sharpness: Sharpness, dts: readonly number[], frames = 90) => {
    let changes = 0;
    for (let i = 0; i < frames; i++) {
      const dt = dts[i % dts.length]!;
      sharpness.watch(dt);
      changes += Number(sharpness.frame(dt));
    }
    return changes;
  };

  it('herkent een scherm van 120 beelden per seconde, en noemt 60 niet snel', () => {
    const [fast, plain] = [swift(), swift()];
    show(fast, [1 / 120], 20);
    show(plain, [1 / 60], 20);
    expect(fast.isSwift).toBe(true);
    expect(plain.isSwift).toBe(false);
  });

  it('laat zich niet foppen door één kort beeld na een lang beeld', () => {
    const sharpness = swift();
    show(sharpness, [0.03, 0.004, 1 / 60, 1 / 60, 1 / 60, 1 / 60, 1 / 60, 1 / 60], 200);
    expect(sharpness.isSwift).toBe(false);
  });

  it('wordt grover als het 120 net niet haalt, maar houdt licht en schaduw', () => {
    const sharpness = swift();
    show(sharpness, [1 / 120], 90);
    expect(sharpness.step).toBe(COMPUTER_STEPS[0]);
    show(sharpness, [1 / 120, 1 / 60], 90 * 20);
    expect(sharpness.ratio).toBe(1);
    expect(sharpness.step).toMatchObject({ shafts: true, occlusion: true, samples: 4, lens: true });
  });

  it('blijft scherp op een scherm van 60, ook als het 60 is dat de computer net haalt', () => {
    const sharpness = swift();
    expect(show(sharpness, [1 / 60], 2000)).toBe(0);
  });

  it('zakt daarna alleen nog verder als het echt hapert', () => {
    const sharpness = swift();
    show(sharpness, [1 / 120], 20);
    show(sharpness, [1 / 120, 1 / 60], 90 * 20);
    expect(show(sharpness, [1 / 60], 900)).toBe(0);
    expect(show(sharpness, [0.03], 90)).toBe(1);
    expect(sharpness.step.shafts).toBe(false);
  });

  it('houdt alles aan als het venster een tijd niet te zien is', () => {
    const sharpness = swift();
    show(sharpness, [1 / 120], 90);
    // De browser tekent dan één beeld per seconde. Het spel rekent met hooguit een tiende.
    for (let i = 0; i < 2000; i++) {
      sharpness.watch(1);
      expect(sharpness.frame(0.1)).toBe(false);
    }
    expect(show(sharpness, [1 / 120], 300)).toBe(0);
    expect(sharpness.step).toBe(COMPUTER_STEPS[0]);
  });

  it('tekent nooit meer beeldpunten dan de grens', () => {
    const sharpness = swift();
    sharpness.most = 1.3;
    expect(sharpness.ratio).toBe(1.3);
    show(sharpness, [0.03], 90);
    expect(sharpness.ratio).toBe(1.25);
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
  expect(THREE.ShaderChunk.shadowmap_pars_fragment).toContain('const vec2 SPOTS[ 12 ]');
  expect(THREE.ShaderLib.standard.fragmentShader.indexOf('#include <tonemapping_fragment>')).toBeLessThan(THREE.ShaderLib.standard.fragmentShader.indexOf('#include <colorspace_fragment>'));
});
