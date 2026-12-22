import type { GameMap } from '../maps/types';
import { besideSmall, cameraDistance, type Point } from './camera';

const CAMERA_DISTANCE = 1.55;
const CAMERA_TARGET_HEIGHT = 0.4;
/** Zoveel meter staat de camera naast het dier, zodat je over zijn schouder kijkt. */
const SHOULDER_OFFSET = 0.36;
/** Naast een muur blijft de schouder hier vandaan. Zonder die ruimte zit de camera bij de kleinste draai al klem. */
const SHOULDER_ROOM = 0.1;
/** Zoveel van de plek recht achter het dier moet er achter zijn schouder ook zijn. */
const OPEN_SHARE = 0.8;
const SHOULDER_STEPS = 6;
/** De camera staat net scheef: op deze afstand kijkt hij precies naar waar het dier heen wijst. */
const AIM_DISTANCE = 6;
/**
 * De camera kijkt ook iets opzij of daar een muur aankomt. Hoe verder opzij, hoe minder dat telt.
 * Zo komt hij al rustig dichterbij voordat een hoek van een muur er echt tussen zit.
 */
const FEELERS = [
  { angle: 0.15, weight: 0.45 },
  { angle: 0.3, weight: 0.25 },
  { angle: 0.5, weight: 0.12 },
].flatMap(({ angle, weight }) => [{ angle, weight }, { angle: -angle, weight }]);
/** Midden in het dier. Daar is altijd plek. */
const BODY_HEIGHT = 0.2;

/** Welk deel van een verschil er na `dt` seconden bij is, bij elke beeldsnelheid even snel. */
const ease = (speed: number, dt: number) => 1 - Math.exp(-speed * dt);

/** Eenheidsvector vanaf het dier naar een camera die deze kant op kijkt. */
const facing = (yaw: number, pitch: number): Point => ({ x: Math.sin(yaw) * Math.cos(pitch), y: Math.sin(pitch), z: Math.cos(yaw) * Math.cos(pitch) });

/** Hoogstens zo ver als er plek is, en alvast iets minder als er vlak ernaast een muur begint. */
function calmDistance(map: GameMap, start: Point, yaw: number, pitch: number, wanted: number): number {
  let calm = cameraDistance(map, start, facing(yaw, pitch), wanted);
  for (const { angle, weight } of FEELERS) {
    const short = wanted - cameraDistance(map, start, facing(yaw + angle, pitch), wanted);
    calm = Math.min(calm, wanted - short * weight);
  }
  return calm;
}

/**
 * Hoe ver de camera opzij kan voordat er achter die schouder veel minder plek is dan recht
 * achter het dier. Naast een deurpost of schuine muur schuift hij zo achter het dier langs.
 */
function openShoulder(roomBehind: (offset: number) => number, widest: number): number {
  const enough = roomBehind(0) * OPEN_SHARE;
  let open = 0;
  for (let i = 1; i <= SHOULDER_STEPS; i++) {
    const next = (widest * i) / SHOULDER_STEPS;
    if (roomBehind(next) >= enough) {
      open = next;
      continue;
    }
    // Daar ergens tussenin ligt de rand. Precies zoeken, anders verspringt de camera.
    let blocked = next;
    for (let halving = 0; halving < 7; halving++) {
      const middle = (open + blocked) / 2;
      if (roomBehind(middle) >= enough) open = middle;
      else blocked = middle;
    }
    return open;
  }
  return open;
}

/** Laat de camera het dier volgen en houdt hem uit muren en voorwerpen. */
export class CameraRig {
  readonly position: Point = { x: 0, y: 0, z: 0 };
  yaw = 0;
  pitch = 0;
  private distance = CAMERA_DISTANCE;
  private lift = 0;
  /** Negatief is links van het dier, positief is rechts. */
  private shoulder = 0;

  /** Voor als je ineens ergens anders staat: de camera komt niet rustig bij, maar is er meteen. */
  jump(y: number): void {
    this.lift = y;
    this.distance = CAMERA_DISTANCE;
  }

  /** `side` is de schouder waar je overheen kijkt, van -1 voor links tot 1 voor rechts. 0 is recht erachter. */
  update(map: GameMap, { x, y, z }: Point, yaw: number, pitch: number, side: number, dt: number): void {
    // Loopt iets achter op een sprong, zodat je het dier echt ziet opspringen.
    this.lift += (y - this.lift) * ease(7, dt);
    const body = { x, y: y + BODY_HEIGHT, z };
    const rise = CAMERA_TARGET_HEIGHT + this.lift - body.y;
    // Een tafel of dak tussen het dier en het doel houdt ook het doel tegen.
    const target = { x, y: body.y + Math.sign(rise) * cameraDistance(map, body, { x: 0, y: Math.sign(rise), z: 0 }, Math.abs(rise)), z };
    const back = facing(yaw, pitch);

    this.shoulder += (side * SHOULDER_OFFSET - this.shoulder) * ease(10, dt);
    const sign = Math.sign(this.shoulder);
    const aside = facing(yaw + sign * Math.PI / 2, 0);
    const beside = (offset: number) => ({ x: target.x + aside.x * offset, y: target.y, z: target.z + aside.z * offset });
    const room = Math.max(0, calmDistance(map, target, yaw + sign * Math.PI / 2, 0, SHOULDER_OFFSET + SHOULDER_ROOM) - SHOULDER_ROOM);
    const offset = Math.min(Math.abs(this.shoulder), openShoulder((width) => cameraDistance(map, beside(width), back, CAMERA_DISTANCE), room));
    this.shoulder = sign * offset;

    const start = beside(offset);
    // Rustig dichterbij als er een muur aankomt, en meteen als hij er al is. Daarna rustig terug.
    const free = cameraDistance(map, start, back, CAMERA_DISTANCE);
    const wanted = besideSmall(map, start, back, calmDistance(map, start, yaw, pitch, CAMERA_DISTANCE));
    this.distance = Math.min(free, this.distance + (wanted - this.distance) * ease(wanted < this.distance ? 15 : 5, dt));
    this.position.x = start.x + back.x * this.distance;
    this.position.y = start.y + back.y * this.distance;
    this.position.z = start.z + back.z * this.distance;
    this.yaw = yaw + Math.atan(this.shoulder / AIM_DISTANCE);
    this.pitch = -pitch;
  }
}
