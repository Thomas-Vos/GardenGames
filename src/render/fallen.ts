import type { AnimalModel } from './animals/animal';
import type { AnimalView } from './scene';

/** Zoveel seconden na de aanval verdwijnt het dier: eerst valt het om, dan ligt het nog anderhalve seconde. */
const LIE_TIME = 2.25;
/** Zo snel krimpt het weg in de wolk. */
const SHRINK_TIME = 0.16;

/** Een dier dat in de lobbytuin is omgevallen. Alleen beeld: de speler loopt allang ergens anders. */
export class Fallen {
  readonly pose: AnimalView;
  private time = 0;

  constructor(readonly model: AnimalModel, pose: AnimalView, private readonly floor: number) {
    // Vanaf hier ligt het op de grond, ook als het tijdens een sprong geraakt werd.
    this.pose = { ...pose, y: floor, dead: true };
    model.root.scale.setScalar(1);
  }

  get isGone(): boolean {
    return this.time >= LIE_TIME + SHRINK_TIME;
  }

  /** Geeft true terug op het moment dat er een wolk bij hoort. */
  update(dt: number): boolean {
    const lay = this.time < LIE_TIME;
    this.time += dt;
    this.model.update(this.pose, this.floor, dt);
    if (this.time < LIE_TIME) return false;
    this.model.root.scale.setScalar(Math.max(0.01, 1 - (this.time - LIE_TIME) / SHRINK_TIME));
    return lay;
  }
}
