import * as THREE from 'three';
import type { GameMap } from '../maps/types';
import { useHaze } from './haze';
import { quality } from './quality';
import { fitShadow, SUN_MAP, useSoftShadows } from './shadows';
import { bakeClouds, skyEnvironment, skyMaterial, SUN } from './sky';
import { WORLD } from './surface';

const SUN_COLOR = '#ffe8cc';
const SUN_STRENGTH = 5.2;
/** Hoe dik de nevel is: op 60 meter zie je ongeveer half zo veel. */
const HAZE = 0.014;
/** Zoveel lichter dan echt is het in de schaduw. */
const SHADE_LIGHT = 1.3;

WORLD.sunColor.value.set(SUN_COLOR).multiplyScalar(SUN_STRENGTH);

/** Zon, hemel en nevel. */
export class Daylight {
  readonly sun = new THREE.DirectionalLight(SUN_COLOR, SUN_STRENGTH);
  private readonly dome: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  private clouds: THREE.WebGLRenderTarget | null = null;

  constructor(private readonly renderer: THREE.WebGLRenderer, private readonly scene: THREE.Scene) {
    const { shadowTaps, tier } = quality();
    useSoftShadows(shadowTaps, tier !== 'laag');
    useHaze();
    const { sun } = this;
    sun.castShadow = true;
    sun.shadow.bias = -0.0001;
    sun.shadow.normalBias = 0.008;
    scene.add(sun, sun.target);

    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), skyMaterial(new THREE.Texture(), true));
    this.dome.name = 'hemel';
    this.dome.frustumCulled = false;
    // Na alles wat dicht is, dan hoeft de lucht alleen waar je hem ziet.
    this.dome.renderOrder = 900;
    scene.add(this.dome);
    scene.fog = new THREE.FogExp2('#ffffff', HAZE);
    // Een oog ziet in de schaduw meer dan een foto. Je moet er ook een dier kunnen vinden.
    scene.environmentIntensity = SHADE_LIGHT;
    this.light();
    // Een telefoon gooit het beeld soms weg als je even iets anders doet.
    renderer.domElement.addEventListener('webglcontextrestored', () => this.light());
  }

  private light(): void {
    const { renderer, scene, dome } = this;
    this.clouds?.dispose();
    scene.environment?.dispose();
    const low = quality().tier === 'laag';
    this.clouds = low ? bakeClouds(renderer, 1024, 0.03) : bakeClouds(renderer, 2048, 0.02);
    dome.material.uniforms.cloudMap!.value = this.clouds.texture;
    scene.environment = skyEnvironment(renderer, this.clouds.texture);
  }

  /** Vlak voor het tekenen. De schaduwkaart zelf is er pas na het eerste beeld. */
  update(): void {
    const { map, matrix } = this.sun.shadow;
    SUN_MAP.sunMap.value = map?.depthTexture ?? null;
    SUN_MAP.toSunMap.value = matrix;
  }

  /** Legt de schaduwkaart strak om de tuin, zodat er geen beeldpunt verloren gaat. */
  cover({ bounds: { minX, maxX, minZ, maxZ } }: GameMap): void {
    const { sun } = this;
    const [x, z] = [(minX + maxX) / 2, (minZ + maxZ) / 2];
    sun.target.position.set(x, 0, z);
    sun.position.copy(SUN).multiplyScalar(20).add(sun.target.position);
    sun.updateMatrixWorld();
    sun.target.updateMatrixWorld();
    const toLight = new THREE.Matrix4().lookAt(sun.position, sun.target.position, new THREE.Vector3(0, 1, 0)).setPosition(sun.position).invert();
    const box = new THREE.Box3();
    // Een stukje buiten de tuin zie je de schaduw nog, en gevels tot deze hoogte ook.
    const margin = 2;
    for (const px of [minX - margin, maxX + margin]) for (const py of [0, 3.2]) for (const pz of [minZ - margin, maxZ + margin]) box.expandByPoint(new THREE.Vector3(px, py, pz).applyMatrix4(toLight));
    fitShadow(sun.shadow, box, quality().shadow, this.renderer.capabilities.maxTextureSize);
  }
}
