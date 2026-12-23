import type { GameMap } from '../maps/types';
import type { Pose } from '../net/room';
import { strideScale } from '../render/animals/animal';
import type { AnimalKind } from '../sim/animals';
import { groundHeight } from '../sim/pigeon';
import { restInSand, shakeCount } from '../sim/sandBath';
import { CENTER, heardFrom, type Ear, type Heard } from './hearing';
import type { Sounds } from './sounds';

/** Zoveel meter per hoorbare pas. */
const STRIDE = 0.28;

/** Wat er van een dier te zien is. Meer mag het geluid niet weten. */
export type Creature = Pose & { kind: AnimalKind };

/** Hoe een dier er bij het vorige beeld bij stond. Uit het verschil volgt welk geluid erbij hoort. */
interface Trail {
  pose: Pose;
  flying: boolean;
  /** Meters sinds de vorige hoorbare pas. */
  walked: number;
  heard: Heard;
  /** Seconden stil in het zand, zie src/sim/sandBath.ts. */
  rest: number;
}

/**
 * Maakt geluid van wat je de dieren ziet doen.
 *
 * In een ronde mag geluid nooit verraden wie een speler is. Daarom komt hier alleen
 * binnen wat voor elk dier zichtbaar is, en geldt voor elk dier hetzelfde. Alleen je
 * eigen dier klinkt anders, en dat hoort niemand behalve jij.
 */
export class GardenSounds {
  private readonly trails = new Map<number, Trail>();

  constructor(private readonly sounds: Sounds) {}

  /** Bij elk beeld. `selfId` is het dier waar je mee loopt of dat je volgt. */
  update(creatures: readonly Creature[], selfId: number, ear: Ear, map: GameMap, dt: number): void {
    const { animals } = this.sounds;
    const audible = creatures.map((creature) => ({ ...creature, heard: creature.id === selfId ? CENTER : heardFrom(ear, creature) }));
    animals.update(audible.filter(({ dead }) => !dead), selfId, dt);
    for (const { heard, ...pose } of audible) this.follow(pose, heard, map, dt);
  }

  /** Een dier komt de tuin binnen. */
  arrived(id: number): void {
    this.sounds.animals.greet(id);
  }

  /** Een dier verandert in een ander dier. Na `delay` seconden is de stofwolk weg. */
  changed(id: number, delay: number): void {
    const trail = this.trails.get(id);
    if (!trail) return;
    this.sounds.transform(trail.heard);
    this.sounds.animals.greet(id, delay);
  }

  gone(id: number): void {
    this.trails.delete(id);
    this.sounds.animals.forget(id);
  }

  /** Voor een andere tuin: alles wat bij de vorige hoorde telt niet meer. */
  clear(): void {
    this.trails.clear();
    this.sounds.animals.clear();
  }

  private follow(pose: Creature, heard: Heard, map: GameMap, dt: number): void {
    const { sounds } = this;
    const { id } = pose;
    const floor = groundHeight(pose.x, pose.z, pose.y, map);
    const flying = pose.y - floor > 0.03;
    let before = this.trails.get(id) ?? { pose, flying, walked: 0, heard, rest: 0 };
    if (pose.life !== before.pose.life) {
      // Omgevallen waar hij net nog was. Het nieuwe dier begint zonder iets van daarvoor.
      if (before.heard.gain > 0) sounds.fall(before.heard);
      before = { pose, flying, walked: 0, heard, rest: 0 };
    }
    if (pose.dead && !before.pose.dead) sounds.animals.forget(id);
    if (heard.gain > 0) {
      if (pose.attacks > before.pose.attacks) sounds.hit();
      if (pose.angry && !before.pose.angry) sounds.angry();
    }
    if (flying && !before.flying) sounds.animals.jump(id);
    if (!flying && before.flying) sounds.land(heard);
    if (pose.pecks > before.pose.pecks) sounds.animals.play(id, 'eat');
    let { walked } = before;
    if (!flying) walked += Math.min(0.1, Math.hypot(pose.x - before.pose.x, pose.z - before.pose.z));
    if (walked > STRIDE * strideScale(pose.speed)) {
      walked = 0;
      sounds.animals.play(id, 'step');
    }
    const rest = restInSand(before.rest, pose.kind, before.pose, pose, floor, map, dt);
    if (heard.gain > 0 && shakeCount(rest) > shakeCount(before.rest)) sounds.sand(heard);
    this.trails.set(id, { pose, flying, walked, heard, rest });
  }
}
