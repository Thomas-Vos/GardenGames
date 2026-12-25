import type { GameMap } from '../maps/types';
import { besideSmall, cameraDistance, Nearby, outside, type Point } from './camera';

const CAMERA_DISTANCE = 1.55;
const CAMERA_TARGET_HEIGHT = 0.4;
/** Zoveel meter staat de camera naast het dier, zodat je over zijn schouder kijkt. */
const SHOULDER_OFFSET = 0.36;
/** Naast een muur blijft de schouder hier vandaan. Zonder die ruimte zit de camera bij de kleinste draai al klem. */
const SHOULDER_ROOM = 0.1;
/** Zoveel van de plek recht achter het dier moet er achter zijn schouder ook zijn. */
const OPEN_SHARE = 0.8;
const SHOULDER_STEPS = 6;
/** Zoveel blijft hij van die rand vandaan. Precies erop schiet hij bij de kleinste beweging dichterbij en weer terug. */
const EDGE = 0.04;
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

const UP: Point = { x: 0, y: 1, z: 0 };
const DOWN: Point = { x: 0, y: -1, z: 0 };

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
    return Math.max(0, open - EDGE);
  }
  return open;
}

/**
 * Zoveel seconden kijkt de camera vooruit, langs de weg die je loopt en draait. Komt er straks iets tussen hem en je dier,
 * dan schuift hij nu al rustig dichterbij. Zonder dat springt hij op het moment dat het zover is, soms wel een meter.
 */
const AHEAD = [0.05, 0.1, 0.16, 0.23, 0.31, 0.4];
/** En zoveel meter ver kan dat zijn, met de camera erbij. */
const REACH = 4;
/** Zo snel gaat de camera hoogstens dichterbij en weer verder weg, in meters per seconde. */
const COMES = 3.6;
const GOES = 2.2;
/** En zo snel schuift hij achter de schouder langs. */
const SLIDES = 1.4;
/** Zoveel seconden blijft de camera nog dichtbij als de weg weer vrij is. Anders gaat hij langs een hek of een rij stoelen steeds heen en weer. */
const PATIENCE = 0.25;
/** Hoe snel de camera op gang komt en weer afremt. */
const STARTS = 22;
/**
 * Stap je om een hoek of onder een tafel, dan zit er ineens iets tussen de camera en je dier. Zoveel seconden mag dat:
 * de camera schiet er dan in deze vaart naartoe, in meters per seconde. In één beeld verspringen ziet eruit als een storing.
 */
const HIDDEN = 0.12;
const RUSH = 9;
/** Sneller dan dit loopt niemand. Dan is het dier ergens anders neergezet. */
const FASTEST = 12;
/** Verder dan zoveel radialen vooruit zegt de draai van je muis niets meer. */
const MOST_TURN = 0.45;

/** Bij `isKey` rekent de camera de schouder precies uit. Dat is meer werk, dus niet elke keer. */
interface Later { after: number; body: Point; yaw: number; isKey: boolean }

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/** Een afstand die rustig op gang komt, afremt, en even wacht voordat hij weer groter wordt. */
class Glide {
  private pace = 0;
  private wait = 0;
  /** Hoeveel seconden er al iets tussen zit. */
  private hidden = Infinity;

  constructor(public value: number, private readonly down: number, private readonly up: number, private readonly eager: number, private readonly lazy: number) {}

  toward(wanted: number, dt: number): number {
    const shrinks = wanted < this.value - 1e-4;
    this.wait = shrinks ? PATIENCE : Math.max(0, this.wait - dt);
    const speed = shrinks ? Math.max(-this.down, (wanted - this.value) * this.eager) : this.wait > 0 ? 0 : Math.min(this.up, (wanted - this.value) * this.lazy);
    this.pace += (speed - this.pace) * ease(STARTS, dt);
    this.value += this.pace * dt;
    return this.value;
  }

  /** Verder dan dit kan nu echt niet. */
  stop(most: number): number {
    if (this.value > most) {
      this.value = most;
      this.pace = Math.min(0, this.pace);
    }
    return this.value;
  }

  /**
   * Er is ineens nog maar plek tot `free`. Dan schiet hij daarheen, maar blijft hij onderweg nergens in steken:
   * `outside` geeft een plek die nergens in zit.
   */
  rush(free: number, dt: number, speed: number, outside: (distance: number) => number): number {
    this.hidden = this.value > free ? this.hidden + dt : 0;
    if (this.hidden === 0 || this.hidden > HIDDEN) return this.stop(free);
    return this.stop(Math.max(free, outside(Math.max(free, this.value - speed * dt))));
  }

  jump(value: number): void {
    this.value = value;
    this.pace = this.wait = 0;
    this.hidden = Infinity;
  }

  /** Geen haast maken om iets heen: sta er meteen. */
  hurry(): void {
    this.hidden = Infinity;
  }
}

/** Laat de camera het dier volgen en houdt hem uit muren en voorwerpen. */
export class CameraRig {
  readonly position: Point = { x: 0, y: 0, z: 0 };
  yaw = 0;
  pitch = 0;
  private readonly nearby = new Nearby(REACH);
  private readonly distance = new Glide(CAMERA_DISTANCE, COMES, GOES, 15, 5);
  private lift = 0;
  /** Hoe ver het punt waar de camera naar kijkt boven het midden van het dier zit. */
  private readonly rise = new Glide(CAMERA_TARGET_HEIGHT - BODY_HEIGHT, SLIDES, SLIDES, 18, 12);
  /** Zoveel meter staat de camera opzij, en aan welke kant: -1 is links van het dier, 1 is rechts. */
  private readonly aside = new Glide(0, SLIDES, SLIDES, 10, 10);
  private sign = 1;
  /** Waar het dier net stond en heen keek, en hoe snel dat verandert. */
  private last: { x: number; z: number; yaw: number } | null = null;
  private speedX = 0;
  private speedZ = 0;
  private spin = 0;

  /** Voor als je ineens ergens anders staat: de camera komt niet rustig bij, maar is er meteen. */
  jump(y: number): void {
    this.lift = y;
    this.distance.jump(CAMERA_DISTANCE);
    this.aside.hurry();
    this.last = null;
  }

  /** `side` is de schouder waar je overheen kijkt, van -1 voor links tot 1 voor rechts. 0 is recht erachter. */
  update(garden: GameMap, { x, y, z }: Point, yaw: number, pitch: number, side: number, dt: number): void {
    const map = this.nearby.around(garden, { x, y, z });
    this.follow(x, z, yaw, dt);
    // Loopt iets achter op een sprong, zodat je het dier echt ziet opspringen.
    this.lift += (y - this.lift) * ease(7, dt);
    const body = { x, y: y + BODY_HEIGHT, z };
    const back = facing(yaw, pitch);
    const coming = this.coming(map, body, yaw);
    /** Zo groot mag iets nu zijn als het straks, op tijd, klein genoeg moet zijn. */
    const soon = (now: number, speed: number, then: (at: Later) => number) => coming.reduce((most, at) => Math.min(most, then(at) + speed * at.after), now);

    // Een tafel of dak tussen het dier en het doel houdt ook het doel tegen. Een sprong mag er meteen bij.
    const high = Math.max(0, CAMERA_TARGET_HEIGHT + this.lift - body.y);
    const low = Math.min(0, CAMERA_TARGET_HEIGHT + this.lift - body.y);
    const roof = (from: Point) => cameraDistance(map, from, UP, CAMERA_TARGET_HEIGHT);
    const above = roof(body);
    this.rise.toward(soon(above, SLIDES * 0.8, (then) => roof(then.body)), dt);
    const target = { x, y: body.y + (low < 0 ? -cameraDistance(map, body, DOWN, -low) : Math.min(high, this.rise.stop(above))), z };

    // Van schouder wisselen gaat langs het midden.
    const wantedSide = Math.sign(side);
    if (this.aside.value < 0.005 && wantedSide) this.sign = wantedSide;
    const width = wantedSide === this.sign ? Math.abs(side) * SHOULDER_OFFSET : 0;
    const besideAt = (from: Point, heading: number, offset: number): Point => {
      const out = facing(heading + this.sign * Math.PI / 2, 0);
      return { x: from.x + out.x * offset, y: target.y, z: from.z + out.z * offset };
    };
    const openAt = (from: Point, heading: number, room: number) =>
      openShoulder((offset) => cameraDistance(map, besideAt(from, heading, offset), facing(heading, pitch), CAMERA_DISTANCE), Math.min(width, Math.max(0, room)));
    const besideWall = (from: Point, heading: number) => cameraDistance(map, { ...from, y: target.y }, facing(heading + this.sign * Math.PI / 2, 0), SHOULDER_OFFSET + SHOULDER_ROOM) - SHOULDER_ROOM;
    const across = facing(yaw + this.sign * Math.PI / 2, 0);
    const room = calmDistance(map, target, yaw + this.sign * Math.PI / 2, 0, SHOULDER_OFFSET + SHOULDER_ROOM) - SHOULDER_ROOM;
    this.aside.toward(Math.max(0, soon(openAt(body, yaw, room), SLIDES * 0.8, (then) => {
      const wall = besideWall(then.body, then.yaw);
      return then.isKey ? openAt(then.body, then.yaw, wall) : wall;
    })), dt);
    // Alleen een echte muur ernaast telt meteen.
    const offset = Math.max(0, this.aside.rush(Math.max(0, besideWall(body, yaw) + SHOULDER_ROOM / 2), dt, RUSH / 3, (at) => outside(map, target, across, at)));

    const start = besideAt(body, yaw, offset);
    // Rustig dichterbij als er een muur aankomt, en meteen als hij er al is. Daarna rustig terug.
    const free = cameraDistance(map, start, back, CAMERA_DISTANCE);
    const calm = besideSmall(map, start, back, calmDistance(map, start, yaw, pitch, CAMERA_DISTANCE));
    this.distance.toward(soon(calm, COMES * 0.8, (then) => cameraDistance(map, besideAt(then.body, then.yaw, offset), facing(then.yaw, pitch), CAMERA_DISTANCE)), dt);
    const distance = this.distance.rush(free, dt, RUSH * (1 + Math.abs(this.spin)), (at) => outside(map, start, back, at));
    this.position.x = start.x + back.x * distance;
    this.position.y = start.y + back.y * distance;
    this.position.z = start.z + back.z * distance;
    this.yaw = yaw + Math.atan((this.sign * offset) / AIM_DISTANCE);
    this.pitch = -pitch;
  }

  /** Waar het dier straks is en heen kijkt, zolang daar niets staat. */
  private coming(map: GameMap, body: Point, yaw: number): Later[] {
    const result: Later[] = [];
    for (const [i, after] of AHEAD.entries()) {
      const then = { x: body.x + this.speedX * after, y: body.y, z: body.z + this.speedZ * after };
      if (cameraDistance(map, then, UP, 0.05) === 0) break;
      result.push({ after, body: then, yaw: yaw + clamp(this.spin * after, -MOST_TURN, MOST_TURN), isKey: i === 1 || i === 4 });
    }
    return result;
  }

  /** Houdt bij hoe snel het dier loopt en de camera draait. */
  private follow(x: number, z: number, yaw: number, dt: number): void {
    const { last } = this;
    this.last = { x, z, yaw };
    if (dt <= 0) return;
    const [speedX, speedZ] = last ? [(x - last.x) / dt, (z - last.z) / dt] : [0, 0];
    if (!last || Math.hypot(speedX, speedZ) > FASTEST) {
      this.speedX = this.speedZ = this.spin = 0;
      this.distance.hurry();
      this.aside.hurry();
      return;
    }
    const share = ease(14, dt);
    this.speedX += (speedX - this.speedX) * share;
    this.speedZ += (speedZ - this.speedZ) * share;
    this.spin += ((yaw - last.yaw) / dt - this.spin) * share;
  }
}
