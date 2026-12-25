import * as THREE from 'three';
import { ANIMALS, type AnimalKind } from '../sim/animals';
import { createAnimal } from './animals';
import type { AnimalModel } from './animals/animal';
import { whenBaked } from './baker';
import { EXPOSURE } from './film';
import { PortraitActor, type PortraitMode } from './portraitActor';
import { quality } from './quality';
import { fitShadow } from './shadows';
import { lightFromSky, SUN } from './sky';

/** Ruim twee beeldpunten per punt op het scherm: een plaatje is in het menu hoogstens 130 breed. */
const WIDTH = 300;
const HEIGHT = 250;
/** De dieren staan hoog in de lucht, ver van het licht in de kamers en het vuil bij de grond. */
const STUDIO = 60;

interface Portrait {
  canvas: HTMLCanvasElement;
  context: CanvasRenderingContext2D;
  model: AnimalModel;
  actor: PortraitActor;
  center: THREE.Vector3;
  distance: number;
}

/**
 * Bewegende plaatjes van alle dieren, voor in een menu. Eén onzichtbaar 3D-beeld tekent ze
 * om de beurt, want een browser staat maar een paar 3D-beelden tegelijk toe.
 */
export class AnimalPortraits {
  private readonly renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  private readonly scene = new THREE.Scene();
  private readonly studio = new THREE.Group();
  private readonly camera = new THREE.PerspectiveCamera(24, WIDTH / HEIGHT, 0.1, 10);
  private readonly direction = new THREE.Vector3(-1, 0.4, -1).normalize();
  private readonly portraits = new Map<AnimalKind, Portrait>();
  private frame = 0;

  constructor() {
    // Twee keer zo groot tekenen en daarna verkleinen. Anders spikkelt een vacht.
    const finer = quality().tier === 'laag' ? 1 : 2;
    this.renderer.setSize(WIDTH * finer, HEIGHT * finer, false);
    this.renderer.toneMapping = THREE.CustomToneMapping;
    this.renderer.toneMappingExposure = EXPOSURE;
    this.studio.position.y = STUDIO;
    this.scene.add(this.studio);
    // De zon staat schuin achter het dier en geeft een lichte rand. Van voren komt een grote, zachte lamp.
    this.light('#ffe2bd', 4.6, SUN);
    const lamp = this.light('#fff0dc', 4.1, new THREE.Vector3(-0.6, 1.15, -1.1));
    lamp.castShadow = true;
    Object.assign(lamp.shadow, { bias: -0.0002, normalBias: 0.01 });
    fitShadow(lamp.shadow, new THREE.Box3(new THREE.Vector3(-0.5, -0.5, -3), new THREE.Vector3(0.5, 0.5, 1)), 384, this.renderer.capabilities.maxTextureSize);
    // Een grote lamp vlakbij geeft veel zachtere schaduw dan de zon. Anders ligt er een donkere vlek van een oor op de rug.
    lamp.shadow.radius *= 14;
    lamp.shadow.intensity = 0.65;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.scene.environmentIntensity = 1.15;
    for (const { kind } of ANIMALS) this.portraits.set(kind, this.create(kind));
    this.relight();
    // Dieren die nog niet in de tuin liepen, hebben hun vacht of veren nog niet.
    void whenBaked().then(() => this.relight());
    this.renderer.domElement.addEventListener('webglcontextrestored', () => this.relight());
  }

  private light(color: string, strength: number, from: THREE.Vector3): THREE.DirectionalLight {
    const lamp = new THREE.DirectionalLight(color, strength);
    lamp.position.copy(from);
    this.studio.add(lamp, lamp.target);
    return lamp;
  }

  /** De hemel bestaat alleen op de videokaart, dus na een storing moet hij opnieuw. */
  private relight(): void {
    lightFromSky(this.renderer, this.scene);
    for (const portrait of this.portraits.values()) this.draw(portrait, 0);
  }

  canvas(kind: AnimalKind): HTMLCanvasElement {
    return this.portraits.get(kind)!.canvas;
  }

  /** Laat het dier een sprongetje maken. */
  hop(kind: AnimalKind): void {
    this.portraits.get(kind)!.actor.hop();
  }

  /** Laat de dieren bewegen tot `stop`. `mode` wordt voor elk beeldje opnieuw gevraagd. */
  start(mode: (kind: AnimalKind) => PortraitMode): void {
    this.stop();
    // Wie in zijn systeem beweging heeft uitgezet, houdt gewone plaatjes.
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let last = performance.now();
    const step = (now: number) => {
      const dt = Math.min(0.1, Math.max(0, now - last) / 1000);
      last = now;
      for (const [kind, portrait] of this.portraits) {
        portrait.actor.update(mode(kind), dt);
        if (portrait.actor.isMoving) this.draw(portrait, dt);
      }
      this.frame = requestAnimationFrame(step);
    };
    this.frame = requestAnimationFrame(step);
  }

  stop(): void {
    cancelAnimationFrame(this.frame);
  }

  private create(kind: AnimalKind): Portrait {
    const canvas = document.createElement('canvas');
    canvas.width = WIDTH;
    canvas.height = HEIGHT;
    const model = createAnimal(kind);
    // Genoeg tijd om te landen, zodat het dier gewoon staat.
    model.update({ x: 0, y: 0, z: 0, yaw: 0, speed: 0, pecks: 0 }, 0, 5);
    // De schaduw op de grond hoort niet op het plaatje.
    const flat: THREE.Object3D[] = [];
    model.root.traverse((part) => {
      if (part instanceof THREE.Mesh && !part.castShadow) flat.push(part);
    });
    for (const part of flat) part.removeFromParent();

    const { center, radius } = new THREE.Box3().setFromObject(model.root).getBoundingSphere(new THREE.Sphere());
    // Iets boven het midden kijken geeft ruimte voor een sprongetje.
    center.y += radius * 0.08;
    center.y += STUDIO;
    return {
      canvas,
      context: canvas.getContext('2d')!,
      model,
      actor: new PortraitActor(radius * 0.22),
      center,
      distance: (radius * 0.92) / Math.sin(THREE.MathUtils.degToRad(this.camera.fov / 2)),
    };
  }

  private draw({ context, model, actor, center, distance }: Portrait, dt: number): void {
    model.update(actor.pose, 0, dt);
    this.camera.position.copy(center).addScaledVector(this.direction, distance);
    this.camera.lookAt(center);
    this.studio.add(model.root);
    this.renderer.render(this.scene, this.camera);
    this.studio.remove(model.root);
    context.clearRect(0, 0, WIDTH, HEIGHT);
    context.drawImage(this.renderer.domElement, 0, 0, WIDTH, HEIGHT);
  }
}

let shared: AnimalPortraits | null = null;

/** Wordt pas gemaakt als het nodig is, en blijft daarna klaarstaan. */
export const animalPortraits = (): AnimalPortraits => (shared ??= new AnimalPortraits());
