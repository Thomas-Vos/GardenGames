import * as THREE from 'three';
import { ANIMALS, type AnimalKind } from '../sim/animals';
import { createAnimal } from './animals';
import type { AnimalModel } from './animals/animal';
import { PortraitActor, type PortraitMode } from './portraitActor';

const WIDTH = 240;
const HEIGHT = 200;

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
  private readonly camera = new THREE.PerspectiveCamera(24, WIDTH / HEIGHT, 0.1, 10);
  private readonly direction = new THREE.Vector3(-1, 0.4, -1).normalize();
  private readonly portraits = new Map<AnimalKind, Portrait>();
  private frame = 0;

  constructor() {
    this.renderer.setSize(WIDTH, HEIGHT, false);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.scene.add(new THREE.HemisphereLight('#dbe6ee', '#9a9078', 2.8));
    const sun = new THREE.DirectionalLight('#ffebcb', 3.2);
    sun.position.set(-1, 2, -1.5);
    this.scene.add(sun);
    for (const { kind } of ANIMALS) this.portraits.set(kind, this.create(kind));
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
    const portrait: Portrait = {
      canvas,
      context: canvas.getContext('2d')!,
      model,
      actor: new PortraitActor(radius * 0.22),
      center,
      distance: (radius * 0.92) / Math.sin(THREE.MathUtils.degToRad(this.camera.fov / 2)),
    };
    this.draw(portrait, 0);
    return portrait;
  }

  private draw({ context, model, actor, center, distance }: Portrait, dt: number): void {
    model.update(actor.pose, 0, dt);
    this.camera.position.copy(center).addScaledVector(this.direction, distance);
    this.camera.lookAt(center);
    this.scene.add(model.root);
    this.renderer.render(this.scene, this.camera);
    this.scene.remove(model.root);
    context.clearRect(0, 0, WIDTH, HEIGHT);
    context.drawImage(this.renderer.domElement, 0, 0);
  }
}

let shared: AnimalPortraits | null = null;

/** Wordt pas gemaakt als het nodig is, en blijft daarna klaarstaan. */
export const animalPortraits = (): AnimalPortraits => (shared ??= new AnimalPortraits());
