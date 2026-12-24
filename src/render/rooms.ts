import * as THREE from 'three';
import { quality } from './quality';

/**
 * Licht binnenshuis. Bij het laden van een map rekent de videokaart één keer uit hoeveel licht er op een raster van plekken in
 * elke kamer komt: rechtstreeks door de ramen, van lampen, van zonnevlekken op de vloer, en via muren en meubels weer verder.
 * Dat gaat in een driedimensionaal plaatje, en elk materiaal kijkt daarin. Zo is het onder een bed donkerder dan voor het raam,
 * en krijgt een dier dat daar loopt hetzelfde licht als de vloer.
 */

type Place = readonly [x: number, y: number, z: number];

export interface Room {
  min: Place;
  max: Place;
  /** Zo dik is de muur. Verder naar buiten schijnt de hemel weer gewoon. Standaard 0.25. */
  wall?: number;
  /** Kleur van muren en vloer, voor het licht dat ze terugkaatsen. */
  walls: THREE.ColorRepresentation;
  floor: THREE.ColorRepresentation;
}

/** Een raam of een open deur in de buitenmuur. */
export interface Daylight {
  /** Op welke as de muur staat, en waar. */
  axis: 'x' | 'z';
  at: number;
  /** Van links naar rechts, langs de muur. */
  from: number;
  to: number;
  bottom: number;
  top: number;
  /** Hoeveel licht er binnenkomt. 1 is een gewoon raam. */
  strength?: number;
  /** Hoe fel je hem in een glimmende vloer ziet spiegelen. Standaard 1. */
  shine?: number;
  /** Hier kan de zon naar binnen: zo diep zit het gat in de buitenmuur. */
  sunny?: number;
}

export interface Lamp {
  at: Place;
  color: THREE.ColorRepresentation;
  strength: number;
  /** De kap laat vooral licht naar beneden door. */
  isDown?: boolean;
}

/** Iets wat licht tegenhoudt en terugkaatst. */
export interface Solid {
  min: Place;
  max: Place;
  color: THREE.ColorRepresentation;
  /** Dit deel van het licht komt door de stof heen, zoals bij een gordijn. */
  through?: number;
}

export interface Indoors {
  rooms: readonly Room[];
  daylight: readonly Daylight[];
  lamps: readonly Lamp[];
  solids: readonly Solid[];
}

const MOST_ROOMS = 6;
const MOST_PANES = 10;
const MOST_LAMPS = 8;
/** De buitenste metingen zitten zo ver van de muur. */
const EDGE = 0.04;
/** Zo licht is het glas van een raam met `strength` 1. Veel feller dan in het echt, want een oog went aan een donkere kamer. */
const PANE_LIGHT = new THREE.Color(9.6, 9.7, 10);
/** En zo licht is het spiegelbeeld van dat raam op de vloer. */
const PANE_SHINE = 1.5;

const vectors = (count: number) => Array.from({ length: count }, () => new THREE.Vector4());

const ROOMS = {
  roomCount: { value: 0 },
  indoorMin: { value: new THREE.Vector3() },
  indoorMax: { value: new THREE.Vector3() },
  /** x, y, z en de dikte van de muur. */
  roomMin: { value: vectors(MOST_ROOMS) },
  roomMax: { value: vectors(MOST_ROOMS) },
  /** Hoeveel metingen er zijn in de breedte, hoogte en diepte, en vanaf welke kolom van het plaatje. */
  roomCells: { value: vectors(MOST_ROOMS) },
  roomMapSize: { value: new THREE.Vector3(1, 1, 1) },
  roomMap: { value: null as THREE.Texture | null },
  paneCount: { value: 0 },
  /** Van, onderkant, tot, bovenkant. */
  paneSpan: { value: vectors(MOST_PANES) },
  /** 0 als het raam op de x-as staat en anders 1, de plek op die as, bij welke kamer het hoort en hoe fel het spiegelt. */
  panePlane: { value: vectors(MOST_PANES) },
};

export const roomUniforms = () => ({ ...ROOMS });

export const ROOMS_GLSL = /* glsl */`
uniform int roomCount;
uniform vec3 indoorMin;
uniform vec3 indoorMax;
uniform vec4 roomMin[${MOST_ROOMS}];
uniform vec4 roomMax[${MOST_ROOMS}];
uniform vec4 roomCells[${MOST_ROOMS}];
uniform vec3 roomMapSize;
uniform highp sampler3D roomMap;
uniform int paneCount;
uniform vec4 paneSpan[${MOST_PANES}];
uniform vec4 panePlane[${MOST_PANES}];

/** Waar in het plaatje een plek in kamer \`i\` staat. */
vec3 roomSpot(int i, vec3 place) {
  vec3 cells = roomCells[i].xyz;
  vec3 at = clamp((place - roomMin[i].xyz - ${EDGE}) / (roomMax[i].xyz - roomMin[i].xyz - ${EDGE * 2}), 0.0, 1.0) * (cells - 1.0) + 0.5;
  return vec3(at.x + roomCells[i].w, at.z, at.y) / roomMapSize;
}
/** Licht van alle kanten samen. */
vec3 roomGlow(int i, vec3 place) {
  vec4 all = textureLod(roomMap, roomSpot(i, place), 0.0);
  vec3 light = all.rgb / max(all.a, 0.004);
  return light * light * 4.0;
}
/** Licht op een vlak dat naar \`normal\` kijkt. */
vec3 lightIn(int i, vec3 place, vec3 normal) {
  // Een stukje voor het vlak, want vlak erachter is niets gemeten.
  vec3 at = roomSpot(i, place + normal * 0.07);
  vec4 all = textureLod(roomMap, at, 0.0);
  float valid = max(all.a, 0.004);
  vec3 light = all.rgb / valid;
  vec3 way = textureLod(roomMap, at + vec3(0.5, 0.0, 0.0), 0.0).rgb / valid * 2.0 - 1.0;
  // Hoe meer het licht van één kant komt, hoe groter het verschil tussen de lichte en de donkere kant.
  float side = clamp(length(way), 0.001, 0.97);
  float facing = 0.5 + 0.5 * clamp(dot(way, normal) / side, -1.0, 1.0);
  float power = 1.0 + 2.0 * side, low = (1.0 - side) / (1.0 + side);
  return light * light * 4.0 * (low + (1.0 - low) * (power + 1.0) * pow(facing, power));
}
/** Hoe ver deze plek buiten kamer \`i\` ligt. Onder nul is erin. */
float awayFrom(int i, vec3 place) {
  vec3 away = max(roomMin[i].xyz - place, place - roomMax[i].xyz);
  return max(away.x, max(away.y, away.z));
}
/** Hoeveel hemellicht hier komt (1 is buiten) en welk licht er in de kamer zelf is. */
float skyShare(vec3 place, vec3 normal, out vec3 inside) {
  inside = vec3(0.0);
  if (roomCount == 0 || any(lessThan(place, indoorMin)) || any(greaterThan(place, indoorMax))) return 1.0;
  float outdoors = 1.0, total = 0.0;
  for (int i = 0; i < roomCount; i++) {
    float away = awayFrom(i, place), wall = roomMin[i].w;
    if (away >= wall) continue;
    float share = clamp(1.0 - away * 10.0, 0.001, 1.0);
    inside += lightIn(i, place, normal) * share;
    total += share;
    outdoors = min(outdoors, smoothstep(wall * 0.36, wall, away));
  }
  if (total > 0.0) inside *= (1.0 - outdoors) / total;
  return outdoors;
}
/** Wat er binnen spiegelt: de muren, en vooral de ramen. De kamer telt als een lege doos. */
vec3 roomMirror(vec3 place, vec3 ray, float rough) {
  int room = 0;
  float nearest = 99.0;
  for (int i = 0; i < roomCount; i++) {
    float away = awayFrom(i, place);
    if (away < nearest) { nearest = away; room = i; }
  }
  vec3 low = roomMin[room].xyz, high = roomMax[room].xyz;
  vec3 from = clamp(place, low + 0.01, high - 0.01);
  vec3 safe = mix(vec3(-0.0001), vec3(0.0001), step(0.0, ray)) + ray;
  vec3 far3 = (mix(low, high, step(0.0, safe)) - from) / safe;
  float far = min(far3.x, min(far3.y, far3.z));
  vec3 hit = from + ray * far;
  vec3 light = roomGlow(room, mix(from, hit, 0.85)) * 0.6;
  // Op iets ruws loopt het spiegelbeeld uit. Hoe verder weg het raam, hoe meer.
  float spread = 0.012 + rough * rough * far * 1.3;
  float open = 0.0;
  for (int i = 0; i < paneCount; i++) {
    vec4 plane = panePlane[i], span = paneSpan[i];
    if (int(plane.z) != room) continue;
    bool isX = plane.x < 0.5;
    if (abs((isX ? hit.x : hit.z) - plane.y) > 0.06) continue;
    vec2 at = vec2(isX ? hit.z : hit.x, hit.y);
    vec2 cover = clamp((min(at + spread, span.zw) - max(at - spread, span.xy)) / (2.0 * spread), 0.0, 1.0);
    open += cover.x * cover.y * plane.w;
  }
  return light + open * ${PANE_SHINE.toFixed(2)};
}`;

const VERTEX = 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }';

/** Rekent één laag van het raster uit. `roomMap` is het vorige rondje: daaruit komt het licht dat muren en meubels terugkaatsen. */
const TRACE = /* glsl */`
${ROOMS_GLSL}
uniform sampler2D solidMap;
/** Per kamer een doos om alle muren en meubels daar, met in w welke dat zijn. Mist een straal de doos, dan ook alles erin. */
uniform vec4 groupMin[${MOST_ROOMS}];
uniform vec4 groupMax[${MOST_ROOMS}];
uniform highp sampler3D directMap;
uniform sampler2D spotMap;
uniform int spotCount;
uniform vec3 roomWalls[${MOST_ROOMS}];
uniform vec3 roomFloor[${MOST_ROOMS}];
uniform vec4 lampAt[${MOST_LAMPS}];
uniform vec3 lampLight[${MOST_LAMPS}];
uniform float paneStrength[${MOST_PANES}];
uniform vec3 paneLight;
uniform int lampCount;
uniform float layer;
uniform bool isFirst;
const float NONE = 1e9;

/** Raakt deze straal de doos om de spullen van kamer g, dichterbij dan \`far\`? */
bool nears(int g, vec3 from, vec3 inverse_, float far) {
  vec3 a = (groupMin[g].xyz - from) * inverse_, b = (groupMax[g].xyz - from) * inverse_;
  vec3 low = min(a, b), high = max(a, b);
  return max(0.0, max(low.x, max(low.y, low.z))) < min(far, min(high.x, min(high.y, high.z)));
}

/** Is er niets tussen deze plek en \`far\` meter verderop? */
bool sees(vec3 from, vec3 dir, float far) {
  vec3 inverse_ = 1.0 / dir;
  for (int g = 0; g < roomCount; g++) {
    if (!nears(g, from, inverse_, far)) continue;
    for (int i = int(groupMin[g].w); i < int(groupMax[g].w); i++) {
      vec3 a = (texelFetch(solidMap, ivec2(i, 0), 0).xyz - from) * inverse_, b = (texelFetch(solidMap, ivec2(i, 1), 0).xyz - from) * inverse_;
      vec3 low = min(a, b), high = max(a, b);
      float enter = max(low.x, max(low.y, low.z));
      if (enter > 0.0 && enter < far && enter < min(high.x, min(high.y, high.z))) return false;
    }
  }
  return true;
}
/** Een pijl die nergens precies langs een as loopt, want dan deel je door nul. */
vec3 safely(vec3 dir) { return dir + vec3(0.00013, 0.00017, 0.00011); }

/** Het licht dat uit deze richting komt, van een muur of een meubel. */
vec3 bounced(vec3 from, vec3 dir) {
  vec3 inverse_ = 1.0 / dir;
  vec3 low = indoorMin + 0.25, high = indoorMax - 0.25;
  vec3 out3 = (mix(low, high, step(0.0, dir)) - from) * inverse_;
  float far = min(out3.x, min(out3.y, out3.z));
  vec3 normal = far == out3.y ? vec3(0.0, -sign(dir.y), 0.0) : far == out3.x ? vec3(-sign(dir.x), 0.0, 0.0) : vec3(0.0, 0.0, -sign(dir.z));
  int which = -1;
  for (int g = 0; g < roomCount; g++) {
    if (!nears(g, from, inverse_, far)) continue;
    for (int i = int(groupMin[g].w); i < int(groupMax[g].w); i++) {
      vec3 a = (texelFetch(solidMap, ivec2(i, 0), 0).xyz - from) * inverse_, b = (texelFetch(solidMap, ivec2(i, 1), 0).xyz - from) * inverse_;
      vec3 near3 = min(a, b), far3 = max(a, b);
      float enter = max(near3.x, max(near3.y, near3.z));
      if (enter > 0.0 && enter < far && enter < min(far3.x, min(far3.y, far3.z))) {
        far = enter;
        which = i;
        normal = enter == near3.y ? vec3(0.0, -sign(dir.y), 0.0) : enter == near3.x ? vec3(-sign(dir.x), 0.0, 0.0) : vec3(0.0, 0.0, -sign(dir.z));
      }
    }
  }
  vec3 hit = from + dir * far, light, behind = vec3(0.0);
  skyShare(hit, normal, light);
  if (which >= 0) {
    vec4 color = texelFetch(solidMap, ivec2(which, 2), 0);
    if (color.a > 0.0) skyShare(hit - normal * 0.25, -normal, behind);
    return color.rgb * (light + behind * color.a);
  }
  // Door een raam komt het licht al rechtstreeks binnen.
  for (int i = 0; i < paneCount; i++) {
    bool isX = panePlane[i].x < 0.5;
    if (abs((isX ? hit.x : hit.z) - panePlane[i].y) > 0.05) continue;
    vec2 at = vec2(isX ? hit.z : hit.x, hit.y);
    if (all(greaterThan(at, paneSpan[i].xy)) && all(lessThan(at, paneSpan[i].zw))) return vec3(0.0);
  }
  int room = 0;
  float nearest = NONE;
  for (int i = 0; i < roomCount; i++) {
    float away = awayFrom(i, hit);
    if (away < nearest) { nearest = away; room = i; }
  }
  return light * (normal.y > 0.5 ? roomFloor[room] : normal.y < -0.5 ? vec3(0.74, 0.73, 0.7) : roomWalls[room]);
}

vec3 light = vec3(0.0);
vec3 way = vec3(0.0);
void shine(vec3 amount, vec3 dir) {
  light += amount;
  way += dir * dot(amount, vec3(0.3, 0.59, 0.11));
}

/** Het licht dat rechtstreeks van de ramen, de lampen en de zonneplekken komt. */
void direct(vec3 place) {
  for (int i = 0; i < paneCount; i++) {
    bool isX = panePlane[i].x < 0.5;
    vec4 span = paneSpan[i];
    float piece = (span.z - span.x) * (span.w - span.y) / float(SPLIT * SPLIT);
    for (int k = 0; k < SPLIT * SPLIT; k++) {
      vec2 on = mix(span.xy, span.zw, (vec2(k % SPLIT, k / SPLIT) + 0.5) / float(SPLIT));
      vec3 to = (isX ? vec3(panePlane[i].y, on.y, on.x) : vec3(on.x, on.y, panePlane[i].y)) - place;
      float d2 = dot(to, to), d = sqrt(d2);
      vec3 dir = safely(to / d);
      float share = piece * abs(isX ? dir.x : dir.z) / (d2 + piece * 0.4) / 12.566;
      if (share < 0.00002 || !sees(place, dir, d - 0.03)) continue;
      // Schuin omhoog zie je de hemel, naar beneden het groen van de tuin.
      vec3 tint = mix(vec3(0.66, 0.67, 0.55), vec3(1.0, 1.08, 1.2), smoothstep(-0.15, 0.4, dir.y));
      shine(paneLight * paneStrength[i] * tint * share, dir);
    }
  }
  for (int i = 0; i < lampCount; i++) {
    vec3 to = lampAt[i].xyz - place;
    float d2 = dot(to, to), d = sqrt(d2);
    vec3 dir = safely(to / d);
    float down = mix(1.0, 0.12 + 0.88 * smoothstep(0.25, 0.8, dir.y), lampAt[i].w);
    if (sees(place, dir, d - 0.1)) shine(lampLight[i] * down / (d2 + 0.06), dir);
  }
  for (int i = 0; i < spotCount; i++) {
    vec3 to = texelFetch(spotMap, ivec2(i, 0), 0).xyz - place;
    float d2 = dot(to, to), d = sqrt(d2);
    vec3 dir = safely(to / d);
    float facing = -dot(dir, texelFetch(spotMap, ivec2(i, 1), 0).xyz);
    if (facing > 0.0 && sees(place, dir, d - 0.02)) shine(texelFetch(spotMap, ivec2(i, 2), 0).rgb * facing / (d2 + 0.03) / 12.566, dir);
  }
}

void main() {
  ivec2 at = ivec2(gl_FragCoord.xy);
  int half_ = int(roomMapSize.x) / 2;
  bool isWay = at.x >= half_;
  if (isWay) at.x -= half_;
  gl_FragColor = vec4(0.0);
  int room = -1;
  for (int i = 0; i < roomCount; i++) {
    int first = int(roomCells[i].w);
    if (at.x >= first && at.x < first + int(roomCells[i].x) && at.y < int(roomCells[i].z)) room = i;
  }
  if (room < 0 || layer >= roomCells[room].y) return;
  vec3 cell = vec3(float(at.x) - roomCells[room].w, layer, float(at.y)) / (roomCells[room].xyz - 1.0);
  vec3 place = mix(roomMin[room].xyz + ${EDGE}, roomMax[room].xyz - ${EDGE}, cell);
  // Midden in een meubel valt niets te meten.
  for (int i = 0; i < int(groupMax[roomCount - 1].w); i++) {
    if (all(greaterThan(place, texelFetch(solidMap, ivec2(i, 0), 0).xyz - 0.012)) && all(lessThan(place, texelFetch(solidMap, ivec2(i, 1), 0).xyz + 0.012))) return;
  }

  if (isFirst) direct(place);
  else {
    // Wat rechtstreeks van ramen, lampen en zonneplekken komt, is het eerste rondje al uitgerekend.
    vec3 root = texelFetch(directMap, ivec3(at, int(layer)), 0).rgb;
    light = root * root * 4.0;
    way = (texelFetch(directMap, ivec3(at.x + half_, at.y, int(layer)), 0).rgb * 2.0 - 1.0) * dot(light, vec3(0.3, 0.59, 0.11));
    for (int i = 0; i < RAYS; i++) {
      // Gelijk verdeeld over een bol.
      float up = 1.0 - (2.0 * float(i) + 1.0) / float(RAYS), turn = 2.39996323 * float(i);
      vec3 dir = safely(vec3(vec2(cos(turn), sin(turn)) * sqrt(1.0 - up * up), up).xzy);
      shine(bounced(place, dir) / float(RAYS), dir);
    }
  }
  float total = dot(light, vec3(0.3, 0.59, 0.11));
  gl_FragColor = vec4(isWay ? way / max(total, 0.00001) * 0.5 + 0.5 : sqrt(light * 0.25), 1.0);
}`;

/** Plekken in een meubel krijgen een heel klein beetje mee van hun buren. Zo is er nergens een zwart gat. */
const FILL = /* glsl */`
uniform highp sampler3D roomMap;
uniform float layer;
void main() {
  ivec3 at = ivec3(ivec2(gl_FragCoord.xy), int(layer)), last = textureSize(roomMap, 0) - 1;
  vec4 own = texelFetch(roomMap, at, 0);
  if (own.a < 0.5) {
    int edge = (last.x + 1) / 2;
    for (int z = -2; z <= 2; z++) for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) {
      ivec3 to = at + ivec3(x, y, z);
      if (any(lessThan(to, ivec3(0))) || any(greaterThan(to, last)) || (to.x < edge) != (at.x < edge)) continue;
      vec4 there = texelFetch(roomMap, to, 0);
      if (there.a > 0.5) own += vec4(there.rgb, 1.0) * exp(-float(x * x + y * y + z * z));
    }
    own *= 0.02 / max(own.a, 0.0001);
  }
  gl_FragColor = own;
}`;

/** Een plek waar de zon op de vloer of een meubel valt. Van daar kaatst het licht de kamer in. */
interface Spot { place: THREE.Vector3; normal: THREE.Vector3; light: THREE.Color }

const AXES = ['x', 'y', 'z'] as const;

/** Volgt de zon door de ramen tot waar hij iets raakt. */
function sunSpots({ rooms, daylight, solids }: Indoors, sunDirection: THREE.Vector3, sunColor: THREE.Color): Spot[] {
  const spots: Spot[] = [];
  const shell = new THREE.Box3();
  for (const { min, max } of rooms) shell.expandByPoint(new THREE.Vector3(...min)).expandByPoint(new THREE.Vector3(...max));
  const boxes = solids.map(({ min, max, color }) => ({ box: new THREE.Box3(new THREE.Vector3(...min), new THREE.Vector3(...max)), color: new THREE.Color(color) }));
  const down = sunDirection.clone().negate();
  const away = new THREE.Vector3();
  for (const { axis, at, from, to, bottom, top, sunny } of daylight) {
    if (!sunny) continue;
    const slope = sunDirection.clone().multiplyScalar(sunny / Math.abs(sunDirection[axis]));
    const other = axis === 'x' ? 'z' : 'x';
    const [across, up] = [Math.max(2, Math.round((to - from) / 0.14)), Math.max(2, Math.round((top - bottom) / 0.14))];
    for (let i = 0; i < across; i++) for (let j = 0; j < up; j++) {
      const start = new THREE.Vector3();
      start[axis] = at;
      start[other] = from + ((i + 0.5) * (to - from)) / across;
      start.y = bottom + ((j + 0.5) * (top - bottom)) / up;
      // De dagkant van het raam houdt schuine stralen tegen.
      const outside = start.clone().add(slope);
      if (outside[other] < from || outside[other] > to || outside.y < bottom || outside.y > top) continue;
      let far = Infinity;
      let normal = new THREE.Vector3();
      for (const a of AXES) {
        const t = ((down[a] > 0 ? shell.max[a] : shell.min[a]) - start[a]) / down[a];
        if (t > 0.001 && t < far) [far, normal] = [t, new THREE.Vector3().setComponent(AXES.indexOf(a), -Math.sign(down[a]))];
      }
      let color = new THREE.Color(rooms[0]!.floor);
      const landed = start.clone().addScaledVector(down, far);
      const room = rooms.find(({ min, max }) => landed.x >= min[0] - 0.01 && landed.x <= max[0] + 0.01 && landed.z >= min[2] - 0.01 && landed.z <= max[2] + 0.01);
      if (room) color = new THREE.Color(normal.y > 0.5 ? room.floor : room.walls);
      for (const solid of boxes) {
        let [enter, leave, side] = [-Infinity, Infinity, 0];
        AXES.forEach((a, n) => {
          const [p, q] = [(solid.box.min[a] - start[a]) / down[a], (solid.box.max[a] - start[a]) / down[a]];
          if (Math.min(p, q) > enter) [enter, side] = [Math.min(p, q), n];
          leave = Math.min(leave, Math.max(p, q));
        });
        if (enter <= 0 || enter >= leave || enter >= far) continue;
        [far, color] = [enter, solid.color];
        normal = new THREE.Vector3().setComponent(side, -Math.sign(down.getComponent(side)));
      }
      const area = ((to - from) / across) * ((top - bottom) / up) * Math.abs(sunDirection[axis]);
      away.copy(down).multiplyScalar(far - 0.01);
      spots.push({ place: start.add(away).clone(), normal, light: color.clone().multiply(sunColor).multiplyScalar(area / Math.PI) });
    }
  }
  return spots;
}

/** Een rijtje getallen per ding, om in een shader op te zoeken. */
function table(rows: readonly (readonly (readonly [number, number, number, number])[])[]): THREE.DataTexture {
  const width = Math.max(1, rows[0]!.length);
  const data = new Float32Array(width * rows.length * 4);
  rows.forEach((row, y) => row.forEach((values, x) => data.set(values, (y * width + x) * 4)));
  const texture = new THREE.DataTexture(data, width, rows.length, THREE.RGBAFormat, THREE.FloatType);
  texture.needsUpdate = true;
  return texture;
}

const numbers = (color: THREE.ColorRepresentation, scale = 1): [number, number, number] => {
  const { r, g, b } = new THREE.Color(color);
  return [r * scale, g * scale, b * scale];
};

let current: Indoors | null = null;
/** Het licht dat al uitgerekend is, per huis. */
const lit = new Map<Indoors, THREE.WebGL3DRenderTarget>();

/** Zet de kamers van deze map klaar. Het licht zelf komt van `lightRooms`. */
export function setRooms(indoors: Indoors | null): void {
  current = indoors;
  ROOMS.roomMap.value = (indoors && lit.get(indoors)?.texture) ?? null;
  ROOMS.roomCount.value = 0;
  if (!indoors) return;
  const { rooms, daylight } = indoors;
  if (rooms.length > MOST_ROOMS || daylight.length > MOST_PANES || indoors.lamps.length > MOST_LAMPS) throw new Error('Te veel kamers, ramen of lampen voor de shader');
  const step = quality().tier === 'laag' ? 0.3 : 0.17;
  ROOMS.roomCount.value = rooms.length;
  ROOMS.indoorMin.value.setScalar(Infinity);
  ROOMS.indoorMax.value.setScalar(-Infinity);
  let column = 0;
  const most = new THREE.Vector3();
  rooms.forEach(({ min, max, wall = 0.25 }, i) => {
    const [low, high] = [new THREE.Vector3(...min), new THREE.Vector3(...max)];
    ROOMS.roomMin.value[i]!.set(low.x, low.y, low.z, wall);
    ROOMS.roomMax.value[i]!.set(high.x, high.y, high.z, 0);
    ROOMS.indoorMin.value.min(low);
    ROOMS.indoorMax.value.max(high);
    const cells = high.clone().sub(low).subScalar(EDGE * 2).divideScalar(step).round().addScalar(1).max(new THREE.Vector3(2, 2, 2));
    ROOMS.roomCells.value[i]!.set(cells.x, cells.y, cells.z, column);
    // Eén kolom ertussen, dan lekt het licht van de ene kamer niet in de andere.
    column += cells.x + 1;
    most.max(cells);
  });
  ROOMS.roomMapSize.value.set(column * 2, most.z, most.y);
  ROOMS.indoorMin.value.subScalar(0.25);
  ROOMS.indoorMax.value.addScalar(0.25);
  ROOMS.paneCount.value = daylight.length;
  daylight.forEach(({ axis, at, from, to, bottom, top, shine = 1 }, i) => {
    ROOMS.paneSpan.value[i]!.set(from, bottom, to, top);
    const middle = (from + to) / 2;
    const [x, z] = axis === 'x' ? [at, middle] : [middle, at];
    const room = rooms.findIndex(({ min, max }) => x > min[0] - 0.05 && x < max[0] + 0.05 && z > min[2] - 0.05 && z < max[2] + 0.05);
    ROOMS.panePlane.value[i]!.set(axis === 'x' ? 0 : 1, at, room, shine);
  });
}

/** Zoveel lagen van het raster per beeld. Een heel huis in één keer zou het beeld bijna een seconde laten stilstaan. */
const LAYERS_AT_ONCE = 4;
/** Een stap krijgt mee of er haast is. */
type Steps = Generator<void, void, boolean>;
let job: { indoors: Indoors; steps: Steps } | null = null;

/** Is het licht van deze kamers nog niet klaar? */
export const isLighting = (): boolean => current !== null && !lit.has(current);

/** Rekent elk beeld een stukje van het licht in de kamers uit, tot het klaar is. Met `hurry` alles meteen. */
export function lightRooms(renderer: THREE.WebGLRenderer, sunDirection: THREE.Vector3, sunColor: THREE.Color, hurry = false): void {
  if (!current || lit.has(current)) return;
  if (job?.indoors !== current) {
    job?.steps.return();
    job = { indoors: current, steps: calculate(current, renderer, sunDirection, sunColor) };
  }
  const was = { target: renderer.getRenderTarget(), autoClear: renderer.autoClear };
  renderer.autoClear = false;
  for (let i = 0; (hurry || i < LAYERS_AT_ONCE) && job; i++) if (job.steps.next(hurry).done) job = null;
  renderer.autoClear = was.autoClear;
  renderer.setRenderTarget(was.target);
}

/** Zet de muren en meubels op volgorde van kamer, met een doos om elke groep. */
function grouped({ rooms, solids }: Indoors): { sorted: Solid[]; groupMin: THREE.Vector4[]; groupMax: THREE.Vector4[] } {
  const groups = rooms.map((): Solid[] => []);
  for (const solid of solids) {
    const away = rooms.map(({ min, max }) => Math.hypot(...[0, 2].map((a) => {
      const middle = (solid.min[a]! + solid.max[a]!) / 2;
      return Math.max(0, min[a]! - middle, middle - max[a]!);
    })));
    groups[away.indexOf(Math.min(...away))]!.push(solid);
  }
  const groupMin = Array.from({ length: MOST_ROOMS }, () => new THREE.Vector4());
  const groupMax = Array.from({ length: MOST_ROOMS }, () => new THREE.Vector4());
  let first = 0;
  groups.forEach((group, i) => {
    const box = new THREE.Box3();
    for (const { min, max } of group) box.expandByPoint(new THREE.Vector3(...min)).expandByPoint(new THREE.Vector3(...max));
    groupMin[i]!.set(box.min.x, box.min.y, box.min.z, first);
    first += group.length;
    groupMax[i]!.set(box.max.x, box.max.y, box.max.z, first);
  });
  return { sorted: groups.flat(), groupMin, groupMax };
}

/** Eerst het rechtstreekse licht, dan een paar rondjes langs muren en meubels. Na elke laag mag er een beeld getekend worden. */
function* calculate(indoors: Indoors, renderer: THREE.WebGLRenderer, sunDirection: THREE.Vector3, sunColor: THREE.Color): Steps {
  const { rooms, daylight, lamps } = indoors;
  const spots = sunSpots(indoors, sunDirection, sunColor);
  const { sorted, groupMin, groupMax } = grouped(indoors);
  const { x, y, z } = ROOMS.roomMapSize.value;
  const isLow = quality().tier === 'laag';
  const type = renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float') ? THREE.HalfFloatType : THREE.UnsignedByteType;
  const volume = () => {
    const target = new THREE.WebGL3DRenderTarget(x, y, z, { type, depthBuffer: false });
    target.texture.minFilter = target.texture.magFilter = THREE.LinearFilter;
    return target;
  };
  const direct = volume();
  let [to, from] = [volume(), volume()];
  const pad = <T>(list: T[], count: number, empty: () => T) => [...list, ...Array.from({ length: count - list.length }, empty)];
  const before = { value: null as THREE.Texture | null };
  const layer = { value: 0 };
  const isFirst = { value: true };
  const solidMap = table([sorted.map(({ min }) => [...min, 0]), sorted.map(({ max }) => [...max, 0]), sorted.map(({ color, through = 0 }) => [...numbers(color), through])]);
  const spotMap = table([spots.map(({ place }) => [...place.toArray(), 0]), spots.map(({ normal }) => [...normal.toArray(), 0]), spots.map(({ light: { r, g, b } }) => [r, g, b, 0])]);
  const quad = { depthTest: false, depthWrite: false, toneMapped: false, vertexShader: VERTEX };
  const directMap = { value: null as THREE.Texture | null };
  const trace = new THREE.ShaderMaterial({
    ...quad, fragmentShader: TRACE, defines: { RAYS: isLow ? 64 : 160, SPLIT: isLow ? 2 : 4 },
    uniforms: {
      ...ROOMS, roomMap: before, directMap, layer, isFirst, solidMap: { value: solidMap }, groupMin: { value: groupMin }, groupMax: { value: groupMax },
      spotMap: { value: spotMap }, spotCount: { value: spots.length },
      roomWalls: { value: pad(rooms.map(({ walls }) => new THREE.Vector3(...numbers(walls))), MOST_ROOMS, () => new THREE.Vector3()) },
      roomFloor: { value: pad(rooms.map(({ floor }) => new THREE.Vector3(...numbers(floor))), MOST_ROOMS, () => new THREE.Vector3()) },
      lampCount: { value: lamps.length },
      lampAt: { value: pad(lamps.map(({ at, isDown }) => new THREE.Vector4(...at, isDown ? 1 : 0)), MOST_LAMPS, () => new THREE.Vector4()) },
      lampLight: { value: pad(lamps.map(({ color, strength }) => new THREE.Vector3(...numbers(color, strength))), MOST_LAMPS, () => new THREE.Vector3()) },
      paneLight: { value: PANE_LIGHT },
      paneStrength: { value: pad(daylight.map(({ strength = 1 }) => strength), MOST_PANES, () => 0) },
    },
  });
  const fill = new THREE.ShaderMaterial({ ...quad, fragmentShader: FILL, uniforms: { roomMap: before, layer } });
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), trace);
  screen.frustumCulled = false;
  const eye = new THREE.Camera();
  function* draw(material: THREE.ShaderMaterial, target: THREE.WebGL3DRenderTarget): Steps {
    for (let at = 0; at < z; at++) {
      screen.material = material;
      layer.value = at;
      renderer.setRenderTarget(target, at);
      renderer.render(screen, eye);
      yield;
    }
  }
  let isDone = false;
  try {
    // De browser vertaalt de shaders naast het spel. Alleen wie haast heeft, wacht daar niet op.
    let isReady = false;
    renderer.setRenderTarget(direct, 0);
    const jobs = [trace, fill].map((material) => {
      screen.material = material;
      return renderer.compileAsync(screen, eye);
    });
    void Promise.all(jobs).then(() => { isReady = true; });
    while (!isReady) if (yield) break;
    yield* draw(trace, direct);
    // Zonder terugkaatsing is het al te gebruiken, voor als de sluier niet op de rest kan wachten.
    ROOMS.roomMap.value = before.value = directMap.value = direct.texture;
    isFirst.value = false;
    for (let bounce = 1; bounce < (isLow ? 3 : 4); bounce++) {
      yield* draw(trace, to);
      [from, to] = [to, from];
      before.value = from.texture;
    }
    yield* draw(fill, to);
    lit.set(indoors, to);
    ROOMS.roomMap.value = to.texture;
    isDone = true;
  } finally {
    for (const done of [direct, from, ...(isDone ? [] : [to]), trace, fill, screen.geometry, solidMap, spotMap]) done.dispose();
  }
}

/** De videokaart is alles kwijt. */
export function relightRooms(): void {
  job?.steps.return();
  job = null;
  for (const target of lit.values()) target.dispose();
  lit.clear();
  ROOMS.roomMap.value = null;
}
