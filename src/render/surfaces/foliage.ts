import type { Recipe } from '../baker';

/**
 * Drie grote platen met uitgeknipte blaadjes, bloemen en takjes. Alle planten samen gebruiken alleen deze drie,
 * dus een hele border is in één keer getekend. Een vak staat hier als [links, onder, breed, hoog] in achtsten van de plaat.
 * De voet van een blad zit onderaan in het midden van zijn vak. Een smal blad vult zijn vak ook: de vorm maakt het weer smal.
 */
export const CELLS = {
  // Plaat `bladeren`: één blad of bloem per vak.
  esdoorn: [0, 0, 2, 2], beuk: [2, 0, 2, 2], appel: [4, 0, 2, 2], klimop: [6, 0, 2, 2],
  hosta: [0, 2, 2, 2], hortensia: [2, 2, 2, 2], kool: [4, 2, 2, 2], hartblad: [6, 2, 2, 2],
  sla: [0, 4, 2, 2], lelieblad: [2, 4, 2, 2], geranium: [4, 4, 2, 2], gatenplant: [6, 4, 2, 2],
  liguster: [0, 6, 1, 1], buxus: [1, 6, 1, 1], roos: [2, 6, 1, 1], berk: [3, 6, 1, 1],
  spriet: [4, 6, 1, 1], smal: [5, 6, 1, 1], steel: [6, 6, 1, 1], twijg: [7, 6, 1, 1],
  hortensiabloem: [0, 7, 1, 1], wilderoos: [1, 7, 1, 1], geraniumbloem: [2, 7, 1, 1], rozenblaadje: [3, 7, 1, 1],
  zonnehart: [4, 7, 1, 1], zonneblaadje: [5, 7, 1, 1], klokje: [6, 7, 1, 1], leliebloem: [7, 7, 1, 1],
} as const;

export const SPRAYS = {
  // Plaat `twijgen`: een heel takje per vak, voor wat verder weg of heel fijn is.
  esdoorntwijg: [0, 0, 2, 2], beukentwijg: [2, 0, 2, 2], volletwijg: [4, 0, 2, 2], berkentwijg: [6, 0, 2, 2],
  dennentwijg: [0, 2, 2, 2], sparrentwijg: [2, 2, 2, 2], varenveer: [4, 2, 2, 4], ligustertwijg: [6, 2, 2, 2],
  kaletwijg: [0, 4, 2, 2], graspol: [2, 4, 2, 2], braam: [6, 4, 2, 2],
  lavendelaar: [0, 6, 1, 2], bloemaar: [1, 6, 1, 2], strooisel: [2, 6, 2, 2], kruid: [4, 6, 2, 2],
} as const;

export const CLUMPS = {
  // Plaat `trossen`: een hele tak vol blad per vak, zo'n 80 cm breed, voor kruinen.
  beukentros: [0, 0, 4, 4], esdoorntros: [4, 0, 4, 4], berkentros: [0, 4, 4, 4], sparrentak: [4, 4, 2, 4], dennentak: [6, 4, 2, 4],
} as const;

const LEAF_GLSL = /* glsl */`
const vec2 FREE = vec2(8192.0);
float grainy(vec2 p, int layers) { return fbm(p + 300.0, FREE, layers); }

/** Een zachte rand van een paar beeldpunten. De shader maakt hem weer scherp, ook van heel dichtbij. */
float cover(float inside) { return clamp(0.5 + inside / max(length(vec2(dFdx(inside), dFdy(inside))), 1e-5) / 9.0, 0.0, 1.0); }

/** Hoe breed een blad is op hoogte y. Onder 1 is de voet (a) of de punt (b) rond, daarboven spits. Het breedst is 1. */
float wide(float y, float a, float b) {
  y = clamp(y, 0.0, 1.0);
  float m = a / (a + b);
  return pow(y / m, a) * pow((1.0 - y) / (1.0 - m), b);
}
/** Tandjes die naar de punt wijzen. */
float teeth(float y, float count) { return fract(y * count); }

/** Nerven als een veer. x: op een nerf, y: hoe bol het blad ertussen staat, z: op de hoofdnerf. */
vec3 feather(vec2 q, float count, float slope, float rib) {
  float ax = abs(q.x);
  float c = (q.y - slope * ax * (1.0 - 0.28 * ax)) * count + (q.x > 0.0 ? 0.5 : 0.0);
  float d = abs(fract(c) - 0.5) * 2.0;
  return vec3(smoothstep(0.86 + 0.08 * ax, 1.0, d) * smoothstep(0.02, 0.07, q.y), 1.0 - pow(d, 5.0), smoothstep(rib * (1.15 - q.y), 0.0, ax));
}

struct Leaf { vec3 deep; vec3 fresh; vec3 vein; float gloss; float bulge; };

/** Kleur, reliëf en glans van één blad. \`rim\` loopt van 0 op de rand naar binnen toe op. */
void tissue(vec2 q, float rim, vec3 veins, Leaf k, float seed, inout Paint p) {
  float tone = grainy(q * 2.6 + seed * 17.0, 3);
  float fine = grainy(q * 42.0 + seed * 31.0, 3);
  float net = ridged(q * 26.0 + seed * 7.0 + 300.0, FREE, 2);
  vec3 c = mix(k.deep, k.fresh, clamp(smoothstep(0.25, 0.75, tone) * 0.75 + (fine - 0.5) * 0.5 + 0.12, 0.0, 1.0));
  c *= 0.93 + 0.12 * veins.y;
  c = mix(c, k.vein, clamp(max(veins.x * 0.5, veins.z * 0.85) + net * 0.09, 0.0, 1.0));
  // Naar de rand toe geler, met hier en daar een bruin plekje.
  c = mix(c, c * vec3(1.22, 1.1, 0.72), smoothstep(0.1, 0.0, rim) * 0.6);
  float freckle = smoothstep(0.73, 0.82, grainy(q * 9.0 + seed * 53.0, 2)) * smoothstep(0.45, 0.7, tone);
  c = mix(c, vec3(0.36, 0.27, 0.13), freckle * 0.45);
  p.color = c;
  p.height = 0.5 + k.bulge * 0.2 * veins.y - 0.24 * veins.z - 0.05 * veins.x + 0.03 * fine + 0.02 * net;
  p.rough = clamp(k.gloss + 0.16 * (fine - 0.5) + 0.12 * veins.x + freckle * 0.3, 0.2, 1.0);
  p.ao = 1.0 - 0.2 * veins.z;
}`;

/** Losse bladeren en bloemen, elk zo groot mogelijk in zijn vak. */
const leaves: Recipe = {
  metres: [1, 1],
  relief: 0.03,
  scale: 2,
  cavity: 0.35,
  glsl: /* glsl */`
    ${LEAF_GLSL}
    /** Een lob van een handvormig blad: van het midden \`from\` naar hoek \`angle\`. x: binnen, y: langs, z: dwars. */
    vec3 lobe(vec2 q, vec2 from, float angle, float reach, float width, float tip, float jag) {
      vec2 r = q - from;
      vec2 axis = vec2(sin(angle), cos(angle));
      float along = dot(r, axis) / reach, aside = dot(r, vec2(axis.y, -axis.x));
      float w = width * wide(along * 0.86 + 0.14, 0.75, tip) * (1.0 + jag * (teeth(along + 0.1, 4.0) - 0.4));
      return vec3((along < -0.16 ? -1.0 : w - abs(aside)), along, aside);
    }
    void palmate(vec2 q, vec2 from, vec4 angles, vec4 reaches, vec4 widths, float tip, float jag, Leaf k, float seed, inout Paint p) {
      float inside = -1.0;
      vec3 veins = vec3(0.0, 0.6, 0.0);
      for (int i = 0; i < 4; i++) for (int s = 0; s < 2; s++) {
        if (i == 0 && s == 1) continue;
        vec3 l = lobe(q, from, angles[i] * (s == 0 ? 1.0 : -1.0), reaches[i], widths[i], tip, jag);
        inside = max(inside, l.x);
        float on = smoothstep(0.02, 0.0, l.x > 0.0 ? 0.0 : 1.0);
        float rib = smoothstep(0.018 * (1.1 - l.y), 0.0, abs(l.z)) * step(0.0, l.y) * step(l.y, 0.94);
        float side = abs(fract((l.y - abs(l.z) / reaches[i] * 0.9) * 7.0 + (l.z > 0.0 ? 0.5 : 0.0)) - 0.5) * 2.0;
        veins.z = max(veins.z, rib);
        if (l.x > 0.0 && l.y > 0.0) { veins.x = max(veins.x, smoothstep(0.88, 1.0, side) * on * 0.8); veins.y = mix(veins.y, 1.0 - pow(side, 5.0), 0.6); }
      }
      p.alpha = cover(inside);
      tissue(q, inside * 3.0, veins, k, seed, p);
    }
    void pinnate(vec2 q, float a, float b, float jag, float jags, float count, float slope, Leaf k, float seed, inout Paint p) {
      float w = wide(q.y, a, b) * (1.0 - jag + jag * teeth(q.y - 0.12 * abs(q.x), jags));
      float inside = q.y < 0.0 || q.y > 1.0 ? -0.2 : w - abs(q.x);
      p.alpha = cover(inside);
      vec3 veins = feather(q, count, slope, 0.055);
      tissue(q, inside, veins, k, seed, p);
    }
    /** Een krans van bloemblaadjes. */
    void bloom(vec2 q, int count, float a, float b, float width, vec3 heart, vec3 middle, vec3 edge, float twist, inout Paint p) {
      float inside = -1.0;
      float r = length(q);
      p.color = edge; p.height = 0.5; p.rough = 0.6;
      for (int i = 0; i < count; i++) {
        float angle = (float(i) + 0.12 * hash(vec2(i, count))) * 6.2831853 / float(count) + 0.3;
        vec2 axis = vec2(sin(angle), cos(angle));
        float along = dot(q, axis) / (0.93 + 0.06 * hash(vec2(i, 4))), aside = dot(q, vec2(axis.y, -axis.x)) / width;
        aside += twist * along * along;
        float f = (along <= 0.0 || along >= 1.0 ? -0.3 : wide(along, a, b) * (1.0 - 0.05 * sin(along * 19.0 + aside * 6.0)) - abs(aside)) * width;
        if (f > 0.0) {
          float streak = grainy(vec2(aside * 9.0 + float(i) * 7.0, along * 1.6), 3);
          vec3 c = mix(middle, edge, smoothstep(0.1, 0.75, along));
          p.color = c * (0.86 + 0.2 * streak) * (1.0 - 0.1 * smoothstep(0.05, 0.0, abs(aside)));
          p.height = 0.45 + 0.25 * f + 0.25 * along * along + 0.08 * streak + 0.012 * float(i);
          p.ao = 1.0;
        } else if (inside > 0.0) p.ao *= 1.0 - 0.28 * smoothstep(-0.12, 0.0, f);
        inside = max(inside, f);
      }
      float core = smoothstep(0.16, 0.1, r);
      float dust = grainy(q * 30.0, 2);
      p.color = mix(p.color, heart * (0.7 + 0.6 * dust), core);
      p.height += core * (0.2 + 0.3 * dust);
      p.alpha = cover(max(inside, 0.13 - r));
    }
    void paint(vec2 uv, inout Paint p) {
      vec2 unit = uv * 8.0;
      bool isBig = unit.y < 6.0;
      vec2 grid = isBig ? uv * 4.0 : unit;
      vec2 f = fract(grid);
      int id = isBig ? int(floor(grid.x)) + 4 * int(floor(grid.y)) : 12 + int(floor(grid.x)) + 8 * int(floor(grid.y) - 6.0);
      // x loopt van -1 tot 1, y van de voet (0) naar de punt (1), met een randje vrij.
      vec2 q = vec2((f.x - 0.5) * 2.1, (f.y - 0.025) / 0.95);
      float seed = float(id) + 1.0;
      vec2 wavy = q + (vec2(grainy(q * 3.0 + seed * 5.0, 2), grainy(q * 3.0 + seed * 9.0, 2)) - 0.5) * vec2(0.09, 0.035) * smoothstep(0.0, 0.2, q.y);

      if (id == 0) // esdoorn
        palmate(vec2(wavy.x * 0.5, wavy.y), vec2(0.0, 0.2), vec4(0.0, 0.86, 1.72, 2.6), vec4(0.8, 0.62, 0.42, 0.2), vec4(0.17, 0.14, 0.1, 0.06), 1.15, 0.34,
          Leaf(hex(0x45581f), hex(0x748637), hex(0xa3b061), 0.5, 0.7), seed, p);
      else if (id == 1) pinnate(wavy, 0.62, 0.72, 0.03, 9.0, 9.0, 0.34, Leaf(hex(0x41551f), hex(0x6c8332), hex(0x9db05a), 0.4, 1.0), seed, p);
      else if (id == 2) pinnate(wavy, 0.55, 0.62, 0.075, 26.0, 7.0, 0.42, Leaf(hex(0x434f22), hex(0x6b7d3c), hex(0xa9b675), 0.46, 0.9), seed, p);
      else if (id == 3) // klimop
        palmate(vec2(wavy.x * 0.5, wavy.y), vec2(0.0, 0.24), vec4(0.0, 1.02, 2.1, 2.8), vec4(0.75, 0.52, 0.34, 0.2), vec4(0.27, 0.2, 0.18, 0.12), 0.95, 0.0,
          Leaf(hex(0x283a1b), hex(0x465c2a), hex(0xa7b684), 0.44, 0.6), seed, p);
      else if (id == 4) { // hosta, met een lichte rand en nerven die van voet naar punt lopen
        float w = wide(wavy.y, 0.42, 0.78);
        float notch = abs(wavy.x) - 1.2 * (0.1 - wavy.y);
        float inside = min(w - abs(wavy.x), notch);
        float lane = abs(wavy.x) / max(w, 0.05);
        float c = abs(fract(lane * 5.5 + 0.5) - 0.5) * 2.0;
        vec3 veins = vec3(smoothstep(0.8, 1.0, c) * 0.5, 1.0 - pow(c, 3.0), smoothstep(0.05 * (1.1 - q.y), 0.0, abs(wavy.x)));
        p.alpha = cover(inside);
        float cream = smoothstep(0.1, 0.03, 1.0 - lane - 0.16 * grainy(vec2(wavy.y * 7.0, sign(q.x) * 4.0), 3));
        tissue(wavy, inside, veins, Leaf(mix(hex(0x3b5f3a), hex(0xc2c27e), cream), mix(hex(0x5f8450), hex(0xdcd9a0), cream), hex(0x8ea56e), 0.42, 1.3), seed, p);
      }
      else if (id == 5) pinnate(wavy, 0.5, 0.74, 0.085, 19.0, 7.0, 0.36, Leaf(hex(0x3f5528), hex(0x667c3d), hex(0x9cae6c), 0.5, 1.1), seed, p);
      else if (id == 6) { // kool: blauwgroen, met dikke witte nerven en een gekrulde rand
        float curl = 0.05 * sin(wavy.y * 31.0 + sign(q.x)) + 0.05 * (grainy(q * 9.0, 2) - 0.5);
        float inside = (q.y < 0.0 || q.y > 1.0 ? -0.2 : wide(q.y, 0.34, 0.36) * 0.97 - abs(q.x) + curl);
        vec3 veins = feather(wavy, 5.0, 0.55, 0.13);
        veins.x = max(veins.x, smoothstep(0.8, 1.0, abs(fract((q.x * 2.2 - q.y * sign(q.x)) * 3.0) - 0.5) * 2.0) * 0.35 * smoothstep(0.2, 0.6, abs(q.x)));
        p.alpha = cover(inside);
        tissue(wavy, inside, veins, Leaf(hex(0x5d7f5c), hex(0x9cb87e), hex(0xd8e2b9), 0.55, 1.2), seed, p);
      }
      else if (id == 7) { // groot, ruw hartvormig blad: zonnebloem en pompoen
        float w = wide(wavy.y, 0.4, 0.85) * (0.95 + 0.05 * teeth(wavy.y, 11.0));
        float inside = min(w - abs(wavy.x), abs(wavy.x) - 1.3 * (0.12 - wavy.y));
        vec3 veins = feather(wavy, 5.0, 0.62, 0.06);
        p.alpha = cover(inside);
        tissue(wavy, inside, veins, Leaf(hex(0x3f5c26), hex(0x6a8a3a), hex(0xa9ba70), 0.72, 1.2), seed, p);
      }
      else if (id == 8) { // sla: licht, met een gegolfde rand
        float curl = 0.07 * sin(q.y * 38.0 + q.x * 5.0) + 0.05 * sin(q.y * 71.0);
        float inside = q.y < 0.0 || q.y > 1.0 ? -0.2 : wide(q.y, 0.5, 0.3) * 0.94 - abs(q.x) + curl * smoothstep(0.1, 0.4, q.y);
        vec3 veins = feather(wavy, 5.0, 0.8, 0.16);
        veins.y *= 0.4 + 0.9 * grainy(q * 11.0, 2);
        p.alpha = cover(inside);
        tissue(wavy, inside, veins, Leaf(mix(hex(0xc7d58a), hex(0x6d9a34), smoothstep(0.1, 0.8, q.y)), hex(0xa3c653), hex(0xdfe8ba), 0.45, 1.6), seed, p);
      }
      else if (id == 9) { // blad van een waterlelie, van boven
        vec2 c = (f - 0.5) * 2.08;
        float r = length(c), a = atan(c.x, -c.y);
        float inside = min(0.97 + 0.015 * sin(a * 5.0) - r, abs(a) * r - 0.05 - 0.24 * r);
        float ray = abs(fract(a * 3.2) - 0.5) * 2.0;
        vec3 veins = vec3(smoothstep(0.86, 1.0, ray) * smoothstep(0.98, 0.5, r) * 0.8, 1.0 - pow(ray, 4.0), 0.0);
        p.alpha = cover(inside);
        tissue(c, inside * 1.4, veins, Leaf(hex(0x3a5a2c), hex(0x6b8a40), hex(0x9cad62), 0.3, 0.5), seed, p);
        p.color = mix(p.color, hex(0x7a4a34), smoothstep(0.09, 0.0, 0.97 - r) * 0.55);
      }
      else if (id == 10) { // geranium: rond en geschulpt, met een donkere band
        vec2 c = vec2(q.x, (q.y - 0.42) * 1.8);
        float r = length(c), a = atan(c.x, c.y);
        float inside = min(0.95 + 0.05 * cos(a * 7.0) + 0.02 * cos(a * 35.0) - r, abs(c.x) + 1.4 * (c.y + 0.3));
        float ray = abs(fract(a * 7.0 / 6.2831853) - 0.5) * 2.0;
        vec3 veins = vec3(smoothstep(0.1 + 0.05 / max(r, 0.1), 0.0, 1.0 - ray) * 0.8 * smoothstep(1.0, 0.4, r), 1.0 - pow(ray, 4.0), 0.0);
        p.alpha = cover(inside);
        tissue(c, inside, veins, Leaf(hex(0x47682c), hex(0x7b9c46), hex(0xa9bd76), 0.72, 1.2), seed, p);
        p.color = mix(p.color, p.color * vec3(0.72, 0.56, 0.5), smoothstep(0.16, 0.05, abs(r - 0.58 - 0.06 * cos(a * 7.0))) * 0.6);
      }
      else if (id == 11) { // gatenplant: een groot hart met diepe inkepingen
        float w = wide(wavy.y, 0.36, 0.62);
        float lane = (wavy.y - 0.3 * abs(wavy.x)) * 7.0 + (q.x > 0.0 ? 0.4 : 0.0);
        float slot = abs(fract(lane) - 0.5) * 2.0;
        float cut = smoothstep(0.34, 0.5, abs(wavy.x) / max(w, 0.05)) * step(0.9, floor(lane)) * step(floor(lane), 5.1);
        float inside = min(min(w - abs(wavy.x), abs(wavy.x) - 1.4 * (0.1 - wavy.y)), mix(1.0, 0.3 * (0.74 - slot), cut));
        vec3 veins = feather(vec2(wavy.x, wavy.y - 0.5 / 7.0), 7.0, 0.3, 0.05);
        p.alpha = cover(inside);
        tissue(wavy, inside * 2.0, veins, Leaf(hex(0x2a441f), hex(0x47652d), hex(0x89a55c), 0.3, 0.8), seed, p);
      }
      else if (id == 12) pinnate(wavy, 0.62, 0.7, 0.0, 1.0, 7.0, 0.4, Leaf(hex(0x384c1d), hex(0x647a31), hex(0x9cae5c), 0.34, 0.5), seed, p);
      else if (id == 13) pinnate(wavy, 0.5, 0.4, 0.0, 1.0, 9.0, 0.3, Leaf(hex(0x33461b), hex(0x5f7430), hex(0x9bab5a), 0.36, 0.4), seed, p);
      else if (id == 14) pinnate(wavy, 0.55, 0.75, 0.1, 13.0, 6.0, 0.4, Leaf(hex(0x374a20), hex(0x5e7433), hex(0x94a65c), 0.36, 0.8), seed, p);
      else if (id == 15) pinnate(wavy, 0.4, 0.95, 0.14, 10.0, 6.0, 0.45, Leaf(hex(0x506427), hex(0x869641), hex(0xafbd6e), 0.46, 0.8), seed, p);
      else if (id == 16 || id == 17) { // een grasspriet en een smal blad, met nerven in de lengte
        float w = id == 16 ? pow(1.0 - q.y, 0.75) * (0.82 + 0.18 * smoothstep(0.0, 0.2, q.y)) : wide(q.y, 0.35, 0.6);
        float inside = q.y < 0.0 || q.y > 1.0 ? -0.2 : w - abs(q.x);
        float lane = abs(fract(q.x * 4.5) - 0.5) * 2.0;
        p.alpha = cover(inside);
        tissue(vec2(q.x, q.y * 0.4), inside, vec3(smoothstep(0.7, 1.0, lane) * 0.4, 1.0 - lane * lane, smoothstep(0.12, 0.0, abs(q.x)) * 0.5),
          Leaf(hex(0x4d6a2a), hex(0x82a046), hex(0xa9ba6c), 0.46, 0.5), seed, p);
        p.color = mix(p.color, hex(0xb3a25e), smoothstep(0.8, 1.0, q.y) * 0.7 * float(id == 16));
      }
      else if (id == 18 || id == 19) { // het bastje van een steel en van een twijg
        float ridge = grainy(vec2(f.x * 16.0, f.y * 2.0), 3);
        float knot = smoothstep(0.62, 0.75, grainy(vec2(f.x * 3.0, f.y * 9.0), 2));
        p.color = id == 18 ? mix(hex(0x55702f), hex(0x8ba04e), ridge) : mix(hex(0x4a3a2a), hex(0x8b7558), ridge);
        p.color = mix(p.color, p.color * vec3(0.7, 0.6, 0.55), knot * 0.6);
        p.height = 0.5 + 0.4 * ridge + knot * 0.3;
        p.rough = id == 18 ? 0.55 : 0.85;
      }
      else {
        vec2 c = (f - 0.5) * 2.08;
        if (id == 20) bloom(c * 1.12, 4, 1.1, 0.42, 0.52, vec3(0.72, 0.78, 0.6), vec3(0.8, 0.84, 0.74), vec3(0.97, 0.95, 0.97), 0.05, p);
        else if (id == 21) bloom(c, 5, 0.7, 0.28, 0.47, vec3(0.86, 0.68, 0.2), vec3(0.99, 0.99, 0.95), vec3(0.97, 0.95, 0.95), 0.0, p);
        else if (id == 22) bloom(c, 5, 0.75, 0.34, 0.5, vec3(0.75, 0.25, 0.28), vec3(0.72, 0.6, 0.62), vec3(0.95, 0.93, 0.93), 0.08, p);
        else if (id == 23) { // één blaadje van een roos
          float inside = q.y < 0.0 || q.y > 1.0 ? -0.2 : wide(q.y, 0.6, 0.24) * (0.97 + 0.03 * sin(q.x * 9.0)) - abs(q.x);
          float streak = grainy(vec2(q.x * 7.0 / (0.3 + q.y), q.y * 2.0), 3);
          p.alpha = cover(inside);
          p.color = vec3(0.95, 0.93, 0.93) * (0.62 + 0.38 * smoothstep(0.0, 0.7, q.y)) * (0.9 + 0.14 * streak);
          p.height = 0.5 + 0.12 * streak + 0.2 * smoothstep(0.1, 0.0, inside);
          p.rough = 0.62;
        }
        else if (id == 26) { // de buis van een klokje, van de voet (onder) naar de mond (boven)
          float mouth = smoothstep(0.55, 1.0, f.y);
          float dot1 = smoothstep(0.42, 0.25, cells(vec2(f.x * 9.0, f.y * 9.0) + 40.0, FREE, 0.9).x) * mouth * smoothstep(0.32, 0.18, abs(f.x - 0.5));
          float streak = grainy(vec2(f.x * 26.0, f.y * 3.0), 3);
          p.color = mix(vec3(0.95, 0.9, 0.95), vec3(0.98), mouth * smoothstep(0.34, 0.2, abs(f.x - 0.5))) * (0.88 + 0.16 * streak);
          p.color = mix(p.color, vec3(0.32, 0.08, 0.18), dot1 * 0.85);
          p.height = 0.5 + 0.2 * streak;
          p.rough = 0.6;
        }
        else if (id == 25) { // zonnebloemblaadje
          float inside = q.y < 0.0 || q.y > 1.0 ? -0.2 : wide(q.y, 0.42, 0.75) - abs(q.x);
          float groove = abs(fract(q.x * 1.6 + 0.5) - 0.5) * 2.0;
          p.alpha = cover(inside);
          p.color = mix(hex(0xc67a10), hex(0xf2b51c), smoothstep(0.0, 0.45, q.y)) * (0.86 + 0.2 * grainy(vec2(q.x * 12.0, q.y * 2.0), 3));
          p.height = 0.5 + 0.3 * groove;
          p.rough = 0.6;
        }
        else if (id == 24) { // zonnebloemhart: zaadjes in spiralen
          float r = length(c);
          float best = 9.0, which = 0.0;
          float around = r * r * 420.0;
          for (int i = -34; i <= 34; i++) {
            float n = max(0.0, floor(around) + float(i));
            float a = n * 2.39996, s = sqrt(n / 420.0);
            float d = distance(c, vec2(cos(a), sin(a)) * s);
            if (d < best) { best = d; which = n; }
          }
          float seedy = smoothstep(0.052, 0.012, best);
          p.color = mix(hex(0x1c120a), mix(hex(0x5a3a1a), hex(0xa56d1f), smoothstep(0.35, 0.8, r)), seedy);
          p.color = mix(p.color, hex(0x7c7a30), smoothstep(0.36, 0.1, r) * 0.7 * seedy);
          p.height = seedy * 0.9;
          p.rough = 0.85;
          p.ao = 0.45 + 0.55 * seedy;
          p.alpha = cover(0.96 - r);
        }
        else { // blaadje van een waterlelie
          float inside = q.y < 0.0 || q.y > 1.0 ? -0.2 : wide(q.y, 0.6, 0.6) - abs(q.x);
          float streak = grainy(vec2(q.x * 14.0, q.y * 1.5), 3);
          p.alpha = cover(inside);
          p.color = mix(vec3(0.96, 0.8, 0.86), vec3(0.99, 0.97, 0.97), smoothstep(0.0, 0.7, q.y)) * (0.9 + 0.12 * streak);
          p.height = 0.5 + 0.15 * streak;
          p.rough = 0.5;
        }
      }
      // Nooit tot in het vak van de buurman.
      vec2 border = min(f, 1.0 - f);
      if (id != 18 && id != 19 && id != 26) p.alpha *= smoothstep(0.0, 0.012, min(border.x, border.y));
    }`,
};

/** Losse onderdelen van een takje: een blad, een stokje en naalden. */
const TWIG_GLSL = /* glsl */`
/** Binnen een blad met vijf punten, zoals van een esdoorn. */
float pointed(vec2 q) {
  vec2 c = q - vec2(0.0, 0.26);
  float a = atan(c.x, c.y), ax = abs(a);
  float tip = ax < 0.52 ? ax / 0.52 : ax < 1.55 ? abs(ax - 1.02) / 0.53 : abs(ax - 2.05) / 0.52;
  float far = ax < 0.52 ? 0.74 : ax < 1.55 ? 0.66 : 0.42;
  return ax > 2.75 ? -0.1 : mix(far, 0.27, pow(min(tip, 1.0), 0.72)) * (1.0 + 0.09 * sin(tip * 14.0)) - length(c);
}
/** Legt één blad over wat er al ligt. \`tall\` is lengte, \`thin\` de halve breedte als deel daarvan. Onder nul nerven is het een handvormig blad. */
void lay(vec2 at, vec2 foot, float angle, float tall, float thin, float a, float b, float jag, float veinCount, Leaf k, float seed, float level, inout Paint p, inout float inside) {
  vec2 r = (at - foot) / tall;
  vec2 axis = vec2(sin(angle), cos(angle));
  vec2 q = vec2(dot(r, vec2(axis.y, -axis.x)), dot(r, axis));
  // Een blad ligt nooit plat: één helft zie je smaller dan de andere.
  float roll = (hash(vec2(seed, 5.0)) - 0.5) * 1.1;
  float half1 = thin * (q.x > 0.0 ? 1.0 + roll * 0.55 : 1.0 - roll * 0.55);
  q.x += 0.12 * (hash(vec2(seed, 9.0)) - 0.5) * q.y * q.y;
  q.x /= half1;
  float w = wide(q.y, a, b) * (1.0 - jag + jag * teeth(q.y, 9.0));
  float f = (veinCount < 0.0 ? pointed(q * vec2(0.62, 1.0)) * 1.6 : q.y < 0.0 || q.y > 1.0 ? -0.25 : w - abs(q.x)) * half1 * tall;
  if (f > 0.0) {
    vec3 veins = feather(q, abs(veinCount), 0.5, 0.09);
    Paint own = p;
    float tint = hash(vec2(seed, 2.0));
    Leaf mine = k;
    mine.deep *= 0.8 + 0.45 * tint;
    mine.fresh *= mix(vec3(0.82, 0.88, 0.8), vec3(1.16, 1.08, 0.85), tint);
    tissue(q * 0.6, f * 8.0, veins, mine, seed, own);
    // De helften van het blad staan schuin op elkaar, en het blad zelf hangt.
    own.height = level + (own.height - 0.5) * 0.85 * tall + (abs(q.x) * 0.32 + q.x * roll * 0.5) * half1 * tall * 9.0 - 0.9 * tall * q.y * q.y * (hash(vec2(seed, 3.0)) - 0.2);
    own.color *= 0.78 + 0.3 * smoothstep(0.0, 0.5, q.y);
    own.alpha = p.alpha;
    p = own;
  } else if (inside > 0.0) p.ao = max(0.45, p.ao * (1.0 - 0.45 * smoothstep(-0.09 * tall, 0.0, f)));
  inside = max(inside, f);
}
void stick(vec2 at, vec2 from, vec2 to, float thick, vec3 color, inout Paint p, inout float inside) {
  vec2 d = to - from;
  float t = clamp(dot(at - from, d) / dot(d, d), 0.0, 1.0);
  float f = thick * (1.0 - 0.55 * t) - distance(at, from + d * t);
  if (f > 0.0) { p.color = color * (0.7 + 0.5 * f / thick); p.height = 0.3 + 0.2 * f / thick; p.rough = 0.8; p.ao = 1.0; }
  inside = max(inside, f);
}
/** Naalden langs een takje. */
void needles(vec2 at, vec2 from, vec2 to, float reach, float count, float thick, vec3 dark, vec3 light, float seed, inout Paint p, inout float inside) {
  vec2 d = to - from;
  float size = length(d);
  vec2 axis = d / size;
  vec2 r = at - from;
  float along = dot(r, axis), aside = dot(r, vec2(axis.y, -axis.x));
  float ax = abs(aside);
  for (int layer = 0; layer < 2; layer++) {
    float lean = layer == 0 ? 0.75 : 1.5;
    float c = (along - ax * lean) / size * count + (aside > 0.0 ? 0.5 : 0.0) + float(layer) * 0.33;
    float id = floor(c);
    float r1 = hash(vec2(id, seed + float(layer) * 7.0 + (aside > 0.0 ? 3.0 : 0.0)));
    float long1 = reach * (0.65 + 0.35 * r1) * smoothstep(-0.02, 0.12, id / count) * (1.0 - 0.45 * smoothstep(0.75, 1.0, id / count));
    float f = (id < 0.0 || id > count ? -1.0 : min((thick * (1.0 - ax / max(long1, 1e-4)) + 0.05 - abs(fract(c) - 0.5 + (r1 - 0.5) * 0.3)) * size / count, long1 - ax));
    if (f > 0.0) {
      p.color = mix(dark, light, 0.25 + 0.75 * r1) * (0.65 + 0.5 * ax / reach);
      p.height = 0.4 + 0.25 * float(layer) + f * 40.0;
      p.rough = 0.8;
      p.ao = 0.6 + 0.4 * ax / reach;
    }
    inside = max(inside, f);
  }
  stick(at, from, to, 0.006, hex(0x6b5236), p, inside);
}`;

/** Hele takjes in één plaatje. */
const sprays: Recipe = {
  metres: [1, 1],
  relief: 0.03,
  scale: 2,
  cavity: 0.5,
  glsl: /* glsl */`
    ${LEAF_GLSL}
    ${TWIG_GLSL}
    vec2 bough(float t, float seed) { return vec2(0.5 + 0.07 * sin(t * 3.4 + seed) * t, 0.02 + 0.76 * t); }
    void leafy(vec2 f, int count, float tall, float thin, float a, float b, float jag, float veinCount, float open, Leaf k, float seed, inout Paint p) {
      float inside = -1.0;
      p.color = k.deep;
      vec3 bark = hex(0x5d4c33);
      for (int i = 0; i < 6; i++) stick(f, bough(float(i) / 6.0, seed), bough(float(i + 1) / 6.0, seed), 0.012 - 0.0014 * float(i), bark, p, inside);
      for (int i = 0; i < count; i++) {
        float t = (float(i) + 0.8) / float(count);
        float n = seed * 13.0 + float(i);
        vec2 r = hash2(vec2(n, 1.0)) - 0.5;
        float side = i % 2 == 0 ? 1.0 : -1.0;
        float angle = i == count - 1 ? r.x * 0.5 : side * mix(open, open * 0.4, t * t) + r.x * 1.1;
        float length1 = tall * (0.72 + 0.42 * hash(vec2(n, 8.0))) * mix(1.0, 0.8, abs(t - 0.45));
        vec2 foot = bough(t * 0.97, seed);
        vec2 stalk = foot + vec2(sin(angle), cos(angle)) * tall * 0.13;
        stick(f, foot, stalk, 0.005, bark * 1.2, p, inside);
        lay(f, stalk, angle, length1, thin * (0.72 + 0.4 * hash(vec2(n, 6.0))), a, b, jag, veinCount, k, n, 0.35 + 0.4 * t, p, inside);
      }
      p.alpha = cover(inside);
    }
    void paint(vec2 uv, inout Paint p) {
      vec2 unit = uv * 8.0;
      ivec2 u = ivec2(floor(unit));
      vec2 f;
      int id;
      if (u.x >= 4 && u.x < 6 && u.y >= 2 && u.y < 6) { f = vec2(fract(uv.x * 4.0), (uv.y - 0.25) * 2.0); id = 100; }
      else if (u.x < 2 && u.y >= 6) { f = vec2(fract(unit.x), fract(uv.y * 4.0)); id = 101 + u.x; }
      else { f = fract(uv * 4.0); id = u.x / 2 + 4 * (u.y / 2); }
      float inside = -1.0;
      Leaf broad = Leaf(hex(0x40531f), hex(0x708434), hex(0x9fb160), 0.44, 0.9);

      if (id == 0) leafy(f, 10, 0.45, 0.5, 0.45, 0.85, 0.22, -4.0, 1.5, Leaf(hex(0x45581f), hex(0x748637), hex(0xa3b061), 0.5, 0.7), 3.0, p);
      else if (id == 1) leafy(f, 13, 0.41, 0.29, 0.6, 0.8, 0.0, 7.0, 1.45, broad, 11.0, p);
      else if (id == 2) leafy(f, 21, 0.38, 0.29, 0.55, 0.75, 0.05, 6.0, 1.6, broad, 23.0, p);
      else if (id == 3) leafy(f, 22, 0.27, 0.36, 0.42, 1.0, 0.14, 5.0, 1.5, Leaf(hex(0x506427), hex(0x869641), hex(0xafbd6e), 0.46, 0.8), 31.0, p);
      else if (id == 7) leafy(f, 26, 0.25, 0.25, 0.62, 0.8, 0.0, 6.0, 1.35, Leaf(hex(0x384c1d), hex(0x647a31), hex(0x9cae5c), 0.34, 0.5), 47.0, p);
      else if (id == 11) leafy(f, 14, 0.38, 0.36, 0.5, 0.9, 0.16, 6.0, 1.6, Leaf(hex(0x374a20), hex(0x627636), hex(0x94a65c), 0.55, 1.1), 59.0, p);
      else if (id == 4 || id == 5) { // den en spar
        bool isPine = id == 4;
        vec3 dark = isPine ? hex(0x2c4326) : hex(0x213a1f), light = isPine ? hex(0x6d8650) : hex(0x4f7038);
        p.color = dark;
        for (int i = 0; i < 9; i++) {
          float t = float(i) / 9.0;
          float side = i % 2 == 0 ? 1.0 : -1.0;
          vec2 r = hash2(vec2(i, id)) - 0.5;
          vec2 from = vec2(0.5 + 0.03 * sin(t * 4.0), 0.03 + 0.7 * t);
          float angle = side * (isPine ? 0.75 : 0.95) + r.x * 0.35;
          float size = (isPine ? 0.3 : 0.42) * (1.0 - 0.55 * t) + 0.04 * r.y;
          needles(f, from, from + vec2(sin(angle), cos(angle)) * size, isPine ? 0.11 : 0.045, isPine ? 20.0 : 26.0, 0.3, dark, light, float(i), p, inside);
        }
        needles(f, vec2(0.5, 0.02), vec2(0.5, 0.9), isPine ? 0.1 : 0.045, isPine ? 40.0 : 52.0, 0.3, dark, light, 77.0, p, inside);
        p.alpha = cover(inside);
      }
      else if (id == 100) { // een veer van een varen: blaadjes die zelf ook weer getand zijn
        vec2 q = vec2((f.x - 0.5) * 2.06, (f.y - 0.01) / 0.98);
        float count = 25.0;
        float ax = abs(q.x);
        float c = (q.y - 0.05 * ax) * count + (q.x > 0.0 ? 0.5 : 0.0);
        float row = floor(c), t = (row + 0.5) / count;
        float r1 = hash(vec2(row, q.x > 0.0 ? 1.0 : 2.0));
        float reach = min(1.0, 0.5 + t * 3.0) * pow(max(0.0, 1.0 - t), 0.72) * (0.92 + 0.12 * r1);
        float along = ax / max(reach, 0.01);
        float lobes = abs(fract(along * reach * 11.0 + 0.2) - 0.5) * 2.0;
        float half1 = 0.5 * (1.0 - 0.75 * pow(min(along, 1.0), 1.6)) * (1.0 - 0.32 * pow(lobes, 3.0) * smoothstep(0.02, 0.2, along));
        float f1 = along > 1.0 || t > 1.0 || q.y < 0.05 ? -0.1 : (half1 - abs(fract(c) - 0.5 + 0.12 * along)) / count;
        float stem = 0.022 * (1.1 - q.y) - ax;
        inside = max(f1, stem);
        float rib = smoothstep(0.09, 0.0, abs(fract(c) - 0.5 + 0.12 * along));
        float fine = grainy(q * vec2(14.0, 30.0), 3);
        p.color = mix(hex(0x3b5a1f), hex(0x7d9f3c), clamp(0.2 + 0.4 * fine + 0.35 * r1 + 0.2 * along, 0.0, 1.0)) * (0.8 + 0.25 * along);
        p.color = mix(p.color, hex(0xa9b966), rib * 0.45);
        p.color = mix(p.color, hex(0x8a7a3e), smoothstep(-0.002, 0.004, stem));
        p.height = 0.5 + 0.25 * (1.0 - lobes) - 0.2 * rib + 0.15 * r1;
        p.rough = 0.55;
        p.ao = 0.7 + 0.3 * along;
        p.alpha = cover(inside);
      }
      else if (id == 8) { // kaal: takjes in een struik
        p.color = hex(0x4a3b29);
        for (int i = 0; i < 13; i++) {
          vec2 r = hash2(vec2(i, 40)), s = hash2(vec2(i, 41));
          vec2 from = vec2(0.5 + (r.x - 0.5) * 0.25, 0.02 + 0.45 * r.y);
          float angle = (s.x - 0.5) * 2.2;
          stick(f, from, clamp(from + vec2(sin(angle), cos(angle)) * (0.25 + 0.4 * s.y), 0.03, 0.97), 0.009 - 0.0004 * float(i), mix(hex(0x55432e), hex(0x84704f), s.y), p, inside);
        }
        p.alpha = cover(inside);
      }
      else if (id == 9) { // een pol gras
        p.color = hex(0x5b7631);
        for (int i = 0; i < 26; i++) {
          vec2 r = hash2(vec2(i, 50)), s = hash2(vec2(i, 51));
          float tall = 0.5 + 0.46 * r.y;
          float t = clamp(f.y / tall, 0.0, 1.0);
          float x = 0.5 + (s.x - 0.5) * 0.2 + (r.x - 0.5) * 0.85 * t * t;
          float f1 = f.y > tall ? -0.1 : 0.011 * (1.0 - pow(t, 1.8)) - abs(f.x - x);
          if (f1 > 0.0) {
            p.color = mix(mix(hex(0x465f26), hex(0x8aa54a), s.y), hex(0xb7a566), step(0.82, r.x) * 0.7) * (0.55 + 0.55 * t);
            p.height = 0.3 + 0.02 * float(i) + (f.x - x) * 8.0;
            p.ao = 0.4 + 0.6 * t;
          }
          inside = max(inside, f1);
        }
        p.rough = 0.5;
        p.alpha = cover(inside);
      }
      else if (id == 101) { // lavendel
        vec2 q = vec2((f.x - 0.5) * 2.0, f.y);
        float ring = q.y * 11.0;
        float w = (0.72 - 0.35 * smoothstep(0.55, 1.0, q.y)) * (0.6 + 0.4 * sqrt(abs(sin(ring * 3.14159)))) * step(0.12, q.y) * step(q.y, 0.96);
        vec3 bud = cells(vec2(q.x * 4.0 / (0.7 + 0.3 * abs(q.x)), ring * 1.5) + 60.0, FREE, 0.85);
        inside = max((w - abs(q.x)) * 0.2, 0.05 - abs(q.x));
        float open = step(0.62, bud.z);
        p.color = mix(mix(hex(0x4b3f7a), hex(0x7a68ad), bud.z), hex(0xb4a2dc), open * smoothstep(0.5, 0.2, bud.x));
        p.color = mix(p.color, hex(0x7b8a56), smoothstep(0.02, 0.06, 0.05 - abs(q.x) + (q.y < 0.12 ? 0.1 : -1.0)));
        p.color *= 0.6 + 0.6 * smoothstep(0.0, 0.25, bud.y);
        p.height = 0.3 + 0.6 * smoothstep(0.7, 0.0, bud.x);
        p.rough = 0.8;
        p.ao = 0.5 + 0.5 * smoothstep(0.0, 0.3, bud.y);
        p.alpha = cover(inside);
      }
      else if (id == 102) { // een aar vol kleine open bloempjes, wit zodat hij elke kleur kan krijgen
        p.color = vec3(0.8);
        for (int i = 0; i < 30; i++) {
          vec2 r = hash2(vec2(i, 70));
          float t = float(i) / 30.0;
          vec2 at = vec2(0.5 + (r.x - 0.5) * 0.66 * (1.0 - 0.75 * t), 0.08 + 0.86 * t);
          vec2 d = (f - at) * vec2(1.0, 2.0);
          float a = atan(d.x, d.y) + r.y * 6.0, size = 0.17 * (1.0 - 0.6 * t);
          float f1 = size * (0.72 + 0.28 * cos(a * 5.0)) - length(d);
          if (f1 > 0.0) {
            p.color = mix(vec3(0.95, 0.9, 0.55), vec3(0.96, 0.94, 0.97), smoothstep(0.1, 0.4, length(d) / size)) * (0.8 + 0.25 * r.y);
            p.height = 0.3 + 0.015 * float(i) + length(d) * 1.4;
            p.ao = 1.0;
          } else p.ao *= 1.0 - 0.35 * smoothstep(-0.05, 0.0, f1);
          inside = max(inside, f1);
        }
        p.rough = 0.65;
        p.alpha = cover(inside);
      }
      else if (id == 13) { // dor blad op de grond
        p.color = hex(0x7a5a34);
        for (int i = 0; i < 9; i++) {
          vec2 at = vec2(float(i % 3), float(i / 3)) / 3.0 + 0.17 + (hash2(vec2(i, 80)) - 0.5) * 0.13;
          vec3 h = hash3(vec2(i, 81));
          vec3 tone = h.x < 0.4 ? hex(0x8c6334) : h.x < 0.7 ? hex(0x6b4a2b) : hex(0xa98a45);
          float angle = h.y * 6.28;
          lay(f, at - vec2(sin(angle), cos(angle)) * 0.12, angle, 0.24 * (0.8 + 0.4 * h.z), 0.32, 0.6, 0.75, 0.05, 6.0, Leaf(tone * 0.7, tone * 1.15, tone * 1.4, 0.8, 1.2), 90.0 + float(i), 0.4 + 0.3 * h.z, p, inside);
        }
        p.alpha = cover(inside);
      }
      else if (id == 14) leafy(f, 26, 0.15, 0.42, 0.45, 0.5, 0.12, 4.0, 1.4, Leaf(hex(0x43682a), hex(0x7da146), hex(0xa8bd70), 0.5, 1.0), 71.0, p);
      else p.alpha = 0.0;
      vec2 border = min(f, 1.0 - f);
      p.alpha *= smoothstep(0.0, 0.012, min(border.x, border.y));
    }`,
};

/** Takken vol blad, met de blaadjes op ware grootte. Van een meter of twee af zie je geen verschil met losse blaadjes. */
const clumps: Recipe = {
  metres: [1, 1],
  relief: 0.03,
  scale: 2,
  cavity: 0.35,
  glsl: /* glsl */`
    ${LEAF_GLSL}
    ${TWIG_GLSL}
    /** Zijtakjes in een waaier, elk met blad van voet tot punt. \`size\` is hoe groot één blad is. */
    void clump(vec2 f, int twigs, int count, float size, float thin, float a, float b, float jag, float veinCount, Leaf k, float seed, inout Paint p) {
      float inside = -1.0;
      vec3 bark = hex(0x5d4c33);
      p.color = k.deep;
      stick(f, vec2(0.5, 0.0), vec2(0.5, 0.62), 0.008, bark, p, inside);
      for (int i = 0; i < twigs; i++) {
        vec2 r = hash2(vec2(float(i), seed)), s = hash2(vec2(float(i), seed + 3.0));
        float t = (float(i) + 0.5) / float(twigs);
        float side = i % 2 == 0 ? 1.0 : -1.0;
        float angle = side * mix(1.5, 0.25, t) + (r.x - 0.5) * 0.7;
        vec2 from = vec2(0.5, 0.05 + 0.5 * t);
        float reach = (0.27 + 0.13 * r.y) * (1.0 + 0.12 * sin(t * 3.14));
        vec2 axis = vec2(sin(angle), cos(angle));
        vec2 middle = from + axis * reach * 0.5;
        // Wat ver weg ligt hoeft niet uitgerekend te worden.
        if (distance(f, middle) > reach * 0.5 + size * 1.5) continue;
        stick(f, from, from + axis * reach, 0.0045, bark * 1.1, p, inside);
        for (int j = 0; j < count; j++) {
          float n = seed * 13.0 + float(i) * 31.0 + float(j);
          float along = (float(j) + 0.7) / float(count);
          vec2 h = hash2(vec2(n, 1.0));
          vec2 foot = from + axis * reach * along + (h - 0.5) * size * 0.35;
          float lean = angle + (j % 2 == 0 ? 1.0 : -1.0) * mix(1.25, 0.35, along) + (h.x - 0.5) * 1.3;
          lay(f, foot, lean, size * (0.7 + 0.5 * h.y), thin * (0.6 + 0.55 * hash(vec2(n, 6.0))), a, b, jag, veinCount, k, n, 0.2 + 0.35 * t + 0.25 * s.x, p, inside);
        }
      }
      p.alpha = cover(inside);
    }
    /** Een hele tak met naalden, met zijtakjes die zelf weer vertakken. */
    void boughs(vec2 f, bool isPine, vec3 dark, vec3 light, float seed, inout Paint p) {
      float inside = -1.0;
      // Het vak is twee keer zo hoog als breed.
      vec2 at = vec2(f.x * 0.5, f.y);
      p.color = dark;
      int count = isPine ? 15 : 17;
      for (int i = 0; i < count; i++) {
        float t = float(i) / float(count);
        float side = i % 2 == 0 ? 1.0 : -1.0;
        vec2 r = hash2(vec2(i, seed));
        vec2 from = vec2(0.25 + 0.012 * sin(t * 7.0), 0.03 + 0.8 * t);
        float angle = side * (isPine ? 0.7 : 0.95) + (r.x - 0.5) * 0.45;
        float reach = (isPine ? 0.17 : 0.25) * (1.0 - 0.62 * t * t) * min(1.0, 0.55 + t * 3.0) * (isPine ? 0.85 + 0.25 * r.y : 0.55 + 0.5 * r.y);
        vec2 axis = vec2(sin(angle), cos(angle));
        for (int j = 0; j < 4; j++) {
          float u = 0.25 + 0.2 * float(j);
          float turned = angle + (j % 2 == 0 ? 0.75 : -0.75);
          needles(at, from + axis * reach * u, from + axis * reach * u + vec2(sin(turned), cos(turned)) * reach * (0.62 - 0.45 * u), isPine ? 0.036 : 0.016, isPine ? 11.0 : 10.0, 0.42, dark * 0.9, light * 0.92, float(i * 5 + j) + seed, p, inside);
        }
        needles(at, from, from + axis * reach, isPine ? 0.04 : 0.019, isPine ? 17.0 : 22.0, 0.42, dark, light, float(i) + 90.0 + seed, p, inside);
      }
      needles(at, vec2(0.25, 0.0), vec2(0.25, 0.94), isPine ? 0.04 : 0.018, isPine ? 70.0 : 84.0, 0.42, dark, light, 77.0, p, inside);
      p.alpha = cover(inside);
    }
    void paint(vec2 uv, inout Paint p) {
      vec2 f = fract(uv * 2.0);
      int id = int(uv.x > 0.5) + 2 * int(uv.y > 0.5);
      if (id == 0) clump(f, 13, 11, 0.135, 0.31, 0.58, 0.78, 0.03, 7.0, Leaf(hex(0x40531f), hex(0x708434), hex(0x9fb160), 0.44, 0.9), 3.0, p);
      else if (id == 1) clump(f, 12, 9, 0.16, 0.5, 0.45, 0.85, 0.22, -4.0, Leaf(hex(0x45581f), hex(0x748637), hex(0xa3b061), 0.5, 0.7), 9.0, p);
      else if (id == 2) clump(f, 13, 15, 0.085, 0.38, 0.42, 1.0, 0.14, 5.0, Leaf(hex(0x506427), hex(0x869641), hex(0xafbd6e), 0.46, 0.8), 17.0, p);
      else {
        bool isPine = f.x > 0.5;
        f.x = fract(f.x * 2.0);
        if (isPine) boughs(f, true, hex(0x2c4326), hex(0x6d8650), 5.0, p);
        else boughs(f, false, hex(0x1f361b), hex(0x4a6833), 2.0, p);
      }
      vec2 border = min(f, 1.0 - f);
      p.alpha *= smoothstep(0.0, 0.008, min(border.x, border.y));
    }`,
};

/** Witte bast van een berk, met zwarte dwarsstreepjes en ruwe plekken waar takken zaten. u loopt omhoog. */
const birch: Recipe = {
  metres: [1.2, 0.6],
  relief: 0.005,
  grain: 'up',
  glsl: /* glsl */`
    void paint(vec2 uv, inout Paint p) {
      float big = cloud(uv, vec2(5.0, 4.0), 5, 1.0), band = cloud(uv, vec2(60.0, 3.0), 4, 2.0), fine = cloud(uv, vec2(260.0, 70.0), 3, 3.0);
      vec3 c = mix(hex(0xb9b2a4), hex(0xdcd8cd), big * 0.6 + band * 0.5);
      c = mix(c, hex(0xc9a98c), smoothstep(0.58, 0.8, band) * 0.4);
      float mark = 0.0;
      for (int i = 0; i < 2; i++) {
        vec2 n = fit(vec2(34.0, 9.0) * (1.0 + 0.7 * float(i))), q = uv * n + float(i) * 5.0;
        vec4 r = hash4(wrap(floor(q), n) + float(i) * 33.0);
        vec2 f = (fract(q) - vec2(0.3 + 0.4 * r.x, 0.5)) / vec2(0.05 + 0.1 * r.z * r.z, 0.16 + 0.32 * r.y);
        mark = max(mark, step(r.w, 0.5) * (1.0 - smoothstep(0.55, 1.0, length(f) + (fine - 0.5) * 0.7)));
      }
      // Oude, opengebarsten plekken.
      float rough = smoothstep(0.62, 0.7, cloud(uv, vec2(5.0, 6.0), 5, 9.0) + 0.1 * (fine - 0.5));
      c = mix(c, hex(0x3a332c) * (0.7 + 0.8 * fine), max(mark * 0.85, rough * 0.8));
      p.color = c * (0.94 + 0.1 * fine);
      p.height = 0.5 + 0.2 * (big - 0.5) + 0.16 * (band - 0.5) - 0.2 * mark + rough * (fine - 0.3) * 0.7;
      p.rough = 0.72 + 0.2 * max(mark, rough);
    }`,
};

/** Een dichte wand van donker blad, voor het binnenste van heggen en struiken. Dat zie je tussen de echte blaadjes door. */
const thicket: Recipe = {
  metres: [0.5, 0.5],
  relief: 0.02,
  cavity: 1,
  glsl: /* glsl */`
    void paint(vec2 uv, inout Paint p) {
      p.color = hex(0x11160a);
      p.height = 0.0;
      p.rough = 0.9;
      for (int layer = 0; layer < 6; layer++) {
        float deep = float(layer) / 5.0;
        vec2 n = vec2(9.0), q = uv * n + vec2(0.37, 0.61) * float(layer);
        for (int k = 0; k < 9; k++) {
          vec2 spot = floor(q) + vec2(float(k % 3), float(k / 3)) - 1.0;
          vec4 r = hash4(wrap(spot, n) + float(layer) * 19.0);
          if (r.w > 0.72) continue;
          float turn = r.z * 6.2831853;
          vec2 at = q - spot - r.xy, along = vec2(cos(turn), sin(turn));
          at = vec2(dot(at, along), dot(at, vec2(-along.y, along.x))) / (0.62 + 0.3 * r.w);
          float wide = 0.44 * (1.0 - at.x * at.x) * (1.0 - 0.3 * at.x), side = abs(at.y) / max(wide, 0.001);
          if (abs(at.x) > 1.0 || side > 1.0) continue;
          float vein = max(1.0 - smoothstep(0.0, 0.07, abs(at.y)), 0.5 * smoothstep(0.8, 1.0, abs(fract((at.x - abs(at.y) * 0.7) * 4.0) - 0.5) * 2.0));
          vec3 c = mix(hex(0x33461c), hex(0x55692c), fract(r.x * 7.0 + r.y * 3.0)) * mix(0.35, 1.0, deep);
          p.color = mix(c * (1.05 - 0.35 * side), c * 1.5, vein * 0.35);
          p.height = 0.12 + 0.66 * deep + 0.14 * (1.0 - side) - 0.05 * vein;
          p.rough = 0.62 - 0.12 * deep;
        }
      }
    }`,
};

export const foliage = { berkenbast: birch, struikgewas: thicket, bladeren: leaves, twijgen: sprays, trossen: clumps } satisfies Record<string, Recipe>;
