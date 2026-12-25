import * as THREE from 'three';
import { garden, layout as gardenLayout } from '../maps/garden';
import { hideHouse } from '../maps/hideHouse';
import { orchard, orchardLayout } from '../maps/orchard';
import type { GameMap } from '../maps/types';
import { bake } from './bake';
import { isBaking } from './baker';
import { forgetDepth, SPREAD_GLSL, squeezedTarget } from './haze';
import { quality } from './quality';
import { drawsFloats } from './sky';

/**
 * Weerspiegelingen. Wat stilstaat wordt één keer rondom op een foto gezet: vanuit elke vijver, en vanuit het midden van
 * de tuin voor de ramen. Dat kost daarna niets meer. Wat beweegt of vlak bij het water staat, tekenen we elk beeld
 * opnieuw in spiegelbeeld. Op een telefoon is dat allebei te veel werk: daar spiegelt alleen de hemel.
 */

/** Wat hierop staat, komt elk beeld in het spiegelbeeld van het water. */
const MIRROR_LAYER = 1;
/** Verder dan dit van het water is een dier niet te zien in de spiegeling. */
const REACH = 5;
const FOOT_COUNT = 6;

type Bounds = Pick<GameMap['bounds'], 'minX' | 'maxX' | 'minZ' | 'maxZ'>;

/** Waar de schuttingen staan. Bij sommige tuinen hoort er buiten de schutting nog een huis of een schuur bij de map. */
const fencesOf = (map: GameMap): Bounds => (map === garden || map === hideHouse ? gardenLayout.bounds : map === orchard ? orchardLayout.bounds : map.bounds);

let drawsLight = true;
/** Of er foto's van de tuin zijn. Alleen met nabewerking, en als de videokaart het licht feller dan wit kan bewaren. */
export const canReflect = () => quality().post && drawsLight;

/** Een foto rondom, met de doos waar hij in past: zo klopt de spiegeling ook als je niet precies in het midden kijkt. */
export interface Surroundings {
  picture: { value: THREE.Texture | null };
  at: { value: THREE.Vector3 };
  /** minX, minZ, maxX, maxZ van de wanden om de tuin. */
  walls: { value: THREE.Vector4 };
}

const surroundings = (): Surroundings => ({ picture: { value: null }, at: { value: new THREE.Vector3(0, 1, 0) }, walls: { value: new THREE.Vector4(-8, -8, 8, 8) } });

/** De tuin waar je nu bent, gezien vanuit het midden. Voor ramen. */
export const GARDEN_VIEW = surroundings();

/**
 * `aroundFrom` kijkt vanaf een plek een kant op en geeft wat daar staat: 0 is scherp, elke stap verder half zo scherp.
 * Voor gebruik samen met `ownLight`.
 */
export const SURROUNDINGS_GLSL = /* glsl */`
#ifdef HAS_SURROUNDINGS
  ${SPREAD_GLSL}
  uniform samplerCube aroundPicture;
  uniform vec3 aroundAt;
  uniform vec4 aroundWalls;
  vec3 aroundFrom( vec3 place, vec3 dir, float blur ) {
    // Waar deze blik de rand van de tuin raakt. Vandaar kijken we terug naar het midden van de foto.
    vec2 safe = vec2( abs( dir.x ) < 0.0001 ? 0.0001 : dir.x, abs( dir.z ) < 0.0001 ? 0.0001 : dir.z );
    vec2 reach = ( mix( aroundWalls.xy, aroundWalls.zw, step( 0.0, safe ) ) - place.xz ) / safe;
    vec3 hit = place + dir * clamp( min( reach.x, reach.y ), 0.5, 60.0 );
    return min( spreadLight( textureLod( aroundPicture, hit - aroundAt, blur ).rgb ), vec3( 6.0 ) );
  }
#else
  // Zonder foto van de tuin: de hemel, met een donkere rand van schutting en struiken.
  vec3 aroundFrom( vec3 place, vec3 dir, float blur ) {
    float hedge = 0.2 + 0.16 * placeNoise( vec3( dir.xz * 5.0, 1.0 ) );
    float soft = 0.03 + blur * 0.04;
    return mix( vec3( 0.1, 0.105, 0.05 ) * ( skyAround( vec3( 0.0, 1.0, 0.0 ), 1.0 ) + 0.35 ), skyAround( dir, 0.06 ), smoothstep( hedge - soft, hedge + soft, dir.y ) );
  }
#endif`;

export const surroundingsUniforms = ({ picture, at, walls }: Surroundings) => ({ aroundPicture: picture, aroundAt: at, aroundWalls: walls });
/** Zet deze in `defines` van het materiaal. */
export const surroundingsDefines = (): Record<string, string> => (canReflect() ? { HAS_SURROUNDINGS: '' } : {});

/** Water dat meedoet met de spiegeling. */
export class Mirror {
  readonly around: Surroundings;
  readonly picture: { value: THREE.Texture | null } = { value: null };
  /** Van een plek in de wereld naar een plek in `picture`. */
  readonly matrix = { value: new THREE.Matrix4() };
  /** De dieren die het dichtst bij het water zijn: x, z en hoe sterk ze golfjes maken. */
  readonly feet = { value: Array.from({ length: FOOT_COUNT }, () => new THREE.Vector3(0, 0, 0)) };
  readonly centre = new THREE.Vector3();

  /** `reach` is de afstand van het midden tot de verste rand. Zonder `own` spiegelt alleen de tuin, zoals bij een raam. */
  constructor(readonly surface: THREE.Object3D, readonly reach: number, readonly own: boolean) {
    this.around = own ? surroundings() : GARDEN_VIEW;
    mirrors.push(this);
  }

  /** Dingen vlak bij het water, zoals stenen en riet. In `home` komt een kopie die je alleen in het spiegelbeeld ziet. */
  add(home: THREE.Object3D, objects: readonly THREE.Object3D[]): void {
    if (!canReflect() || !this.own) return;
    home.updateWorldMatrix(true, false);
    const inwards = home.matrixWorld.clone().invert();
    /** Bij elkaar wat om dezelfde reden los is, want na het samenvoegen is dat niet meer per stuk te zien. */
    const alike = new Map<unknown, THREE.Group>();
    const copies = new THREE.Group();
    for (const object of objects) {
      object.updateWorldMatrix(true, true);
      const copy = object.clone();
      copy.matrixAutoUpdate = false;
      copy.matrix.multiplyMatrices(inwards, object.matrixWorld);
      const { loose } = object.userData;
      if (object instanceof THREE.InstancedMesh) copies.add(copy);
      else alike.set(loose, (alike.get(loose) ?? new THREE.Group()).add(copy));
    }
    for (const [loose, group] of alike) {
      const baked = bake(group);
      for (const part of baked.children) if (loose !== undefined) part.userData.loose = loose;
      copies.add(baked);
    }
    copies.traverse((part) => {
      part.layers.set(MIRROR_LAYER);
      part.castShadow = false;
    });
    home.add(copies);
  }
}

const mirrors: Mirror[] = [];

/** Neemt een beeld punt voor punt over. */
const copier = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
  uniforms: { picture: { value: null } }, depthTest: false, depthWrite: false,
  vertexShader: 'void main() { gl_Position = vec4( position.xy, 0.0, 1.0 ); }',
  fragmentShader: 'uniform sampler2D picture;\nvoid main() { gl_FragColor = texelFetch( picture, ivec2( gl_FragCoord.xy ), 0 ); }',
}));
copier.frustumCulled = false;

/** Is dit nu in de tuin te zien? Een andere tuin staat uit. */
function isShown(object: THREE.Object3D, scene: THREE.Scene): boolean {
  let at: THREE.Object3D | null = object;
  while (at && at !== scene) {
    if (!at.visible) return false;
    at = at.parent;
  }
  return at === scene;
}

interface Walker { x: number; z: number; strength: number }

/** Een foto rondom is zes foto's van zoveel beeldpunten breed. */
export const PHOTO_SIZE = 384;
const LAST_SIDE = 5;
/** Zoveel kanten maken we per beeld als er nog een sluier voor de tuin hangt. Daar merk je het niet. */
const SIDES_AT_ONCE = 3;

/** Eén kant van een foto die nog gemaakt moet worden. */
interface Exposure {
  into: Surroundings;
  at: THREE.Vector3;
  walls: Bounds;
  target: THREE.WebGLCubeRenderTarget;
  camera: THREE.PerspectiveCamera;
  side: number;
}

/** Maakt voor elk beeld de weerspiegelingen klaar. Moet vóór het tekenen van de tuin. */
export class Reflections {
  private readonly camera = new THREE.PerspectiveCamera();
  private readonly picture: THREE.WebGLRenderTarget | null;
  private readonly size = new THREE.Vector2();
  private readonly seen = new WeakSet<THREE.Object3D>();
  private readonly walkers = new Map<THREE.Object3D, Walker>();
  private map: GameMap | null = null;
  /** De camera staat pas goed na het eerste beeld, en dan zijn ook de schaduwen er. */
  private frames = 0;
  /** Van deze tuin zijn er nog geen foto's. */
  isMissing = false;
  /** Op de foto's ontbrak nog iets, dus ze moeten later over. */
  private isPartial = false;
  /** De foto's die nog gemaakt moeten worden. Elke kant kost net zo veel werk als een heel beeld, dus ze gaan om de beurt. */
  private film: Exposure[] = [];
  private flat: THREE.WebGLRenderTarget | null = null;

  /** Moet er zijn voordat de eerste tuin gebouwd wordt, want water en glas willen weten of er iets te spiegelen valt. */
  constructor(private readonly renderer: THREE.WebGLRenderer, private readonly scene: THREE.Scene) {
    drawsLight = drawsFloats(renderer);
    this.picture = canReflect() ? forgetDepth(squeezedTarget()) : null;
    renderer.domElement.addEventListener('webglcontextrestored', () => this.forget());
  }

  /** Een andere tuin: de foto's moeten opnieuw. */
  cover(map: GameMap): void {
    this.map = map;
    this.forget();
  }

  private forget(): void {
    this.frames = 0;
    this.isMissing = canReflect();
    this.isPartial = false;
    for (const { target, side } of this.film) if (side === 0) target.dispose();
    this.film = [];
  }

  /**
   * `adrift` is wat door de lucht zweeft: dat hoort niet stil op een foto te staan. `absent` zijn de materialen die de
   * videokaart nog niet klaar heeft: die laten we weg, en dan komt er later een betere foto. Zolang het null is wachten we.
   * Zonder `moves` blijft het bewegende spiegelbeeld van het vorige beeld staan.
   */
  update(camera: THREE.PerspectiveCamera, dt: number, adrift: THREE.Object3D, absent: readonly THREE.Material[] | null, moves: boolean): void {
    const { scene, map } = this;
    if (!map) return;
    const shown = mirrors.filter(({ surface }) => isShown(surface, scene));
    this.follow(shown, dt);
    if (!canReflect()) return;
    const isPartial = absent !== null && (absent.length > 0 || isBaking());
    if (this.frames++ > 0 && absent && this.film.length === 0 && (this.isMissing || (this.isPartial && !isPartial))) {
      this.isPartial = isPartial;
      this.film = this.plan(map, shown);
    }
    if (absent && this.film.length > 0) {
      for (const material of absent) material.visible = false;
      const hidden = [adrift, ...this.movers(), ...shown.map(({ surface }) => surface)];
      for (let i = 0; i < (this.isMissing ? SIDES_AT_ONCE : 1); i++) this.shoot(hidden);
      for (const material of absent) material.visible = true;
      if (this.film.length === 0) {
        this.isMissing = false;
        this.flat?.depthTexture?.dispose();
        this.flat?.dispose();
        this.flat = null;
      }
    }
    if (!moves) return;
    camera.updateMatrixWorld();
    const frustum = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const near = shown.find(({ own, centre, reach }) => own && frustum.intersectsSphere(new THREE.Sphere(centre, reach)));
    if (near) this.reflect(near, camera);
  }

  /** Dieren maken kringen in het water, sterker als ze lopen. */
  private follow(shown: readonly Mirror[], dt: number): void {
    for (const mirror of shown) {
      mirror.surface.getWorldPosition(mirror.centre);
      const near: THREE.Vector3[] = [];
      for (const child of this.movers()) {
        const { x, y, z } = child.position;
        const distance = Math.hypot(x - mirror.centre.x, z - mirror.centre.z);
        const walker = this.walkers.get(child) ?? { x, z, strength: 0 };
        this.walkers.set(child, walker);
        const speed = dt > 0 ? Math.hypot(x - walker.x, z - walker.z) / dt : 0;
        const wanted = Math.min(1, 0.25 + speed * 0.8);
        walker.strength += (wanted - walker.strength) * Math.min(1, dt * (wanted > walker.strength ? 6 : 0.9));
        [walker.x, walker.z] = [x, z];
        // Alleen wie echt in het water staat: niet op een steen, en niet midden in een sprong.
        if (distance < mirror.reach + 0.1 && y < mirror.centre.y + 0.02) near.push(new THREE.Vector3(x, z, walker.strength));
      }
      near.sort((a, b) => b.z - a.z);
      mirror.feet.value.forEach((foot, i) => foot.copy(near[i] ?? foot.set(0, 0, 0)));
    }
    for (const child of this.walkers.keys()) if (child.parent !== this.scene) this.walkers.delete(child);
  }

  /** Alles wat los door de tuinen beweegt hangt direct in de scene. De tuinen zelf zijn groepen zonder eigen plek. */
  private movers(): THREE.Object3D[] {
    return this.scene.children.filter((child) => child.visible && !(child instanceof THREE.Light) && child.name !== 'hemel' && child.position.lengthSq() > 0);
  }

  /** Welke foto's er van deze tuin nodig zijn. */
  private plan(map: GameMap, shown: readonly Mirror[]): Exposure[] {
    const walls = fencesOf(map);
    const { minX, maxX, minZ, maxZ } = walls;
    const middle = new THREE.Vector3((minX + maxX) / 2, 1.2, (minZ + maxZ) / 2);
    return [
      ...this.around(GARDEN_VIEW, middle, walls, 0.4),
      // Wat vlak bij het water staat, zit al in het bewegende spiegelbeeld.
      ...shown.filter(({ own }) => own).flatMap(({ around, centre, reach }) => this.around(around, centre.clone().setY(centre.y + 0.04), walls, reach * 0.55)),
    ];
  }

  /** De zes kanten van één foto. */
  private around(into: Surroundings, at: THREE.Vector3, walls: Bounds, near: number): Exposure[] {
    const target = new THREE.WebGLCubeRenderTarget(PHOTO_SIZE, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    const eye = new THREE.CubeCamera(near, 90, target);
    eye.position.copy(at);
    eye.coordinateSystem = this.renderer.coordinateSystem;
    eye.updateCoordinateSystem();
    eye.updateMatrixWorld();
    return (eye.children as THREE.PerspectiveCamera[]).map((camera, side) => ({ into, at, walls, target, camera, side }));
  }

  /** Maakt één kant van een foto. Bij de laatste kant komt de hele foto in de plaats van de vorige. */
  private shoot(hidden: readonly THREE.Object3D[]): void {
    const { renderer, scene } = this;
    const next = this.film.shift();
    if (!next) return;
    const { into, at, walls, target, camera, side } = next;
    const were = hidden.map(({ visible }) => visible);
    for (const object of hidden) object.visible = false;
    const { autoUpdate } = renderer.shadowMap;
    renderer.shadowMap.autoUpdate = false;
    // Een kubus kan niet op dezelfde manier getekend worden als het gewone beeld, en dan maakt de videokaart elk materiaal
    // nog een keer klaar. Dat duurt seconden. Daarom eerst naar een vlak beeld van dezelfde soort, en dat overnemen.
    const flat = (this.flat ??= forgetDepth(squeezedTarget(PHOTO_SIZE, PHOTO_SIZE)));
    const before = renderer.getRenderTarget();
    copier.material.uniforms.picture!.value = flat.texture;
    renderer.setRenderTarget(flat);
    renderer.render(scene, camera);
    target.texture.generateMipmaps = side === LAST_SIDE;
    renderer.setRenderTarget(target, side);
    renderer.render(copier, camera);
    renderer.setRenderTarget(before);
    renderer.shadowMap.autoUpdate = autoUpdate;
    hidden.forEach((object, i) => (object.visible = were[i]!));
    if (side < LAST_SIDE) return;
    into.picture.value?.dispose();
    into.picture.value = target.texture;
    into.at.value.copy(at);
    into.walls.value.set(walls.minX, walls.minZ, walls.maxX, walls.maxZ);
  }

  /** Tekent wat beweegt en wat vlak bij het water staat, gezien van onder het wateroppervlak. */
  private reflect(mirror: Mirror, eye: THREE.PerspectiveCamera): void {
    const { renderer, scene, camera, size, picture } = this;
    if (!picture) return;
    renderer.getDrawingBufferSize(size);
    const share = 0.35;
    const [width, height] = [Math.round(size.x * share), Math.round(size.y * share)];
    if (picture.width !== width || picture.height !== height) picture.setSize(width, height);

    const level = mirror.centre.y;
    const position = eye.getWorldPosition(new THREE.Vector3());
    if (position.y <= level) return;
    const ahead = eye.getWorldDirection(new THREE.Vector3());
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(eye.quaternion);
    camera.position.set(position.x, 2 * level - position.y, position.z);
    camera.up.set(-up.x, up.y, -up.z);
    camera.lookAt(camera.position.x + ahead.x, camera.position.y - ahead.y, camera.position.z + ahead.z);
    camera.far = eye.far;
    camera.updateMatrixWorld();
    camera.projectionMatrix.copy(eye.projectionMatrix);
    mirror.matrix.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(camera.projectionMatrix).multiply(camera.matrixWorldInverse);
    clipBelow(camera, level);
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    camera.layers.set(MIRROR_LAYER);

    const far: THREE.Object3D[] = [];
    for (const child of this.movers()) {
      if (Math.hypot(child.position.x - mirror.centre.x, child.position.z - mirror.centre.z) > mirror.reach + REACH) {
        child.visible = false;
        far.push(child);
      } else if (!this.seen.has(child)) {
        this.seen.add(child);
        child.traverse((part) => part.layers.enable(MIRROR_LAYER));
      }
    }
    // Zonder zon en hemel zou alles zwart zijn.
    for (const child of scene.children) if (child instanceof THREE.Light) child.layers.enable(MIRROR_LAYER);
    const { autoUpdate } = renderer.shadowMap;
    const before = renderer.getRenderTarget();
    const alpha = renderer.getClearAlpha();
    renderer.shadowMap.autoUpdate = false;
    renderer.setClearAlpha(0);
    renderer.setRenderTarget(picture);
    renderer.render(scene, camera);
    renderer.setRenderTarget(before);
    renderer.setClearAlpha(alpha);
    renderer.shadowMap.autoUpdate = autoUpdate;
    for (const child of far) child.visible = true;
    mirror.picture.value = picture.texture;
  }
}

/** Laat alles onder het water weg, met de voorste grens van de camera precies op het water. Zie http://www.terathon.com/code/oblique.html */
function clipBelow(camera: THREE.PerspectiveCamera, level: number): void {
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -level - 0.002).applyMatrix4(camera.matrixWorldInverse);
  const e = camera.projectionMatrix.elements;
  const clip = new THREE.Vector4(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
  const q = new THREE.Vector4((Math.sign(clip.x) + e[8]!) / e[0]!, (Math.sign(clip.y) + e[9]!) / e[5]!, -1, (1 + e[10]!) / e[14]!);
  clip.multiplyScalar(2 / clip.dot(q));
  [e[2], e[6], e[10], e[14]] = [clip.x, clip.y, clip.z + 1, clip.w];
}
