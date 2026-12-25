import { scatter, type Recipe } from '../baker';

/** Draden die om en om over elkaar gaan. \`threads\` is het aantal in het plaatje, en moet even zijn. */
const WEAVE_GLSL = /* glsl */`
struct Weave {
  float height;
  float isUp;    // 1 als hier de draad langs v boven ligt
  float thread;  // willekeurig getal per draad
  float edge;    // 0 midden op de draad, 1 aan de rand
};
Weave weave(vec2 uv, vec2 threads, float loose) {
  vec2 q = uv * threads + (vec2(noise(uv * threads / 4.0, threads / 4.0), noise(uv * threads / 4.0 + 50.0, threads / 4.0)) - 0.5) * loose;
  vec2 i = mod(floor(q), threads), f = fract(q) - 0.5;
  bool isUp = mod(i.x + i.y, 2.0) < 0.5;
  vec2 g = isUp ? f : f.yx;
  float id = isUp ? hash(vec2(i.x, 7.0)) : hash(vec2(i.y, 91.0));
  float across = min(1.0, abs(g.x) * (2.0 + 0.3 * (id - 0.5)));
  return Weave(sqrt(1.0 - across * across * 0.95) * (0.55 + 0.45 * cos(g.y * 3.14159265)), isUp ? 1.0 : 0.0, id, across);
}
`;

const TUFTS = scatter('tufts', /* glsl */`
    vec2 e = q * vec2(1.0, 1.5 + r.w);
    float k = length(e) / (0.5 + 0.16 * fract(r.w * 13.0));
    h = k < 1.0 ? (0.5 + 0.5 * r.w) * (0.45 + 0.55 * sqrt(1.0 - k * k)) : 0.0;`);

/** Een lusje garen: een boogje dat rechtop uit de stof komt. */
const LOOPS = scatter('loops', /* glsl */`
    vec2 e = q * vec2(1.0, 1.0 + 0.5 * r.w) + vec2(0.0, 0.12);
    float k = abs(length(e) - 0.3) / 0.2;
    h = k < 1.0 && e.y > -0.24 ? (0.5 + 0.5 * r.w) * sqrt(1.0 - k * k) * (0.62 + 0.38 * smoothstep(-0.3, 0.3, e.y)) : 0.0;`);

const STALKS = scatter('stalks', /* glsl */`
    float wide = 0.036 + 0.03 * fract(r.w * 17.0);
    float bow = q.y + (fract(r.w * 7.0) - 0.5) * 0.16 * q.x * q.x;
    float across = bow / wide;
    h = abs(across) < 1.0 && abs(q.x) < 0.6 + 0.38 * fract(r.w * 41.0) ? (0.3 + 0.7 * r.w) * (0.5 + 0.5 * sqrt(1.0 - across * across)) : 0.0;`);

export const fabric = {
  /** Geweven linnen met ongelijke draden, voor lakens, kussens en gordijnen. */
  linnen: {
    metres: [0.32, 0.32],
    relief: 0.0008,
    fuzz: 0.3,
    glsl: /* glsl */`
      ${WEAVE_GLSL}
      void paint(vec2 uv, inout Paint p) {
        Weave w = weave(uv, vec2(240.0), 0.55);
        // Hier en daar is een draad dikker.
        vec2 along = w.isUp > 0.5 ? vec2(240.0, 9.0) : vec2(9.0, 240.0);
        float slub = smoothstep(0.62, 0.85, noise(uv * along + 0.5, along));
        float tone = 0.86 + 0.1 * w.thread + 0.06 * slub - 0.16 * w.edge * w.edge + 0.03 * (cloud(uv, 900.0, 1, 3.0) - 0.5);
        p.color = vec3(0.9, 0.89, 0.865) * tone;
        p.height = 0.2 + 0.6 * w.height + 0.2 * slub;
        p.rough = 0.92;
      }`,
  },
  /** Zwaar doek voor buiten: tuinstoelen, parasols en tenten. */
  canvas: {
    metres: [0.5, 0.5],
    relief: 0.0012,
    fuzz: 0.15,
    glsl: /* glsl */`
      ${WEAVE_GLSL}
      void paint(vec2 uv, inout Paint p) {
        Weave w = weave(uv, vec2(240.0, 200.0), 0.3);
        float faded = cloud(uv, 9.0, 5, 2.0), dust = cloud(uv, 40.0, 4, 3.0);
        float tone = 0.88 + 0.06 * w.thread - 0.2 * w.edge * w.edge + 0.08 * (faded - 0.5) + 0.06 * (dust - 0.5);
        p.color = vec3(0.89, 0.88, 0.86) * tone;
        p.height = 0.2 + 0.7 * w.height + 0.1 * (dust - 0.5);
        p.rough = 0.84 + 0.08 * dust;
      }`,
  },
  /** Gebreide wol. v loopt omhoog, met de steken mee. */
  wol: {
    metres: [0.4, 0.4],
    relief: 0.004,
    fuzz: 1,
    glsl: /* glsl */`
      void paint(vec2 uv, inout Paint p) {
        vec2 grid = vec2(44.0, 56.0);
        vec2 q = uv * grid + (vec2(cloud(uv, 45.0, 2, 1.0), cloud(uv, 45.0, 2, 2.0)) - 0.5) * 0.55;
        // Elke steek is een V van twee schuine draadjes.
        float x = fract(q.x) - 0.5, side = abs(x);
        float y = q.y - side * 1.5;
        vec2 id = vec2(mod(floor(q.x), grid.x), mod(floor(y), grid.y));
        float along = fract(y) - 0.5, across = (side - 0.25) / 0.25;
        float yarn = sqrt(max(0.0, 1.0 - across * across * 0.95)) * (0.55 + 0.45 * cos(along * 3.14159265));
        // Het garen is zelf ook gedraaid.
        float twist = 0.5 + 0.5 * sin((side * 9.0 * sign(x) + q.y * 3.0) * 6.2831853);
        float fluff = cloud(uv, 700.0, 3, 4.0), hair = ridged(uv * fit(vec2(160.0)) + fluff, fit(vec2(160.0)), 2);
        float r = hash(id + 3.0);
        p.color = vec3(0.88, 0.87, 0.85) * (0.6 + 0.3 * yarn + 0.05 * twist + 0.08 * r + 0.14 * (fluff - 0.5));
        p.color += smoothstep(0.7, 1.0, hair) * 0.04;
        p.height = 0.12 + 0.62 * yarn + 0.07 * twist * yarn + 0.14 * (fluff - 0.5) + 0.05 * hair;
        p.rough = 0.97;
      }`,
  },
  /** Hoogpolig tapijt van losse plukjes. */
  tapijt: {
    metres: [0.7, 0.7],
    relief: 0.006,
    cavity: 0.6,
    fuzz: 0.8,
    glsl: /* glsl */`
      ${TUFTS}
      void paint(vec2 uv, inout Paint p) {
        float fibre = cloud(uv, 600.0, 2, 3.0), trodden = cloud(uv, 7.0, 4, 2.0);
        Bit a = tufts(uv, 170.0, 3.0), b = tufts(uv, 150.0, 17.0);
        Bit t = b;
        if (a.height > b.height) t = a;
        // Elk plukje bestaat uit draadjes.
        float strand = 0.5 + 0.5 * sin(t.at.y * 30.0 + t.random.w * 40.0);
        float up = t.height * (0.85 + 0.3 * fibre);
        p.color = vec3(0.89, 0.88, 0.86) * (0.77 + 0.17 * up + 0.05 * strand + 0.1 * (t.random.x - 0.5) + 0.09 * (trodden - 0.5));
        p.height = 0.32 + 0.4 * up + 0.05 * strand + 0.16 * (trodden - 0.5);
        p.rough = 0.98;
      }`,
  },
  /** Handdoek met lusjes. */
  badstof: {
    metres: [0.32, 0.32],
    relief: 0.003,
    cavity: 1,
    fuzz: 0.7,
    glsl: /* glsl */`
      ${LOOPS}
      void paint(vec2 uv, inout Paint p) {
        Bit a = loops(uv, 330.0, 3.0), b = loops(uv, 300.0, 17.0);
        float up = max(a.height, b.height), fibre = cloud(uv, 900.0, 2, 3.0);
        p.color = vec3(0.9, 0.89, 0.87) * (0.68 + 0.3 * up + 0.08 * (fibre - 0.5) + 0.05 * (cloud(uv, 30.0, 3, 5.0) - 0.5));
        p.height = 0.1 + 0.75 * up + 0.12 * fibre;
        p.rough = 0.97;
      }`,
  },
  /** Mand van gevlochten riet. u loopt opzij en v omhoog. */
  riet: {
    metres: [0.42, 0.28],
    relief: 0.006,
    cavity: 1,
    glsl: /* glsl */`
      void paint(vec2 uv, inout Paint p) {
        float y = uv.y * 48.0 + (cloud(uv, vec2(12.0, 30.0), 2, 1.0) - 0.5) * 0.5;
        float row = floor(y), id = mod(row, 48.0), post = uv.x * 14.0;
        vec4 r = hash4(vec2(id, 3.0));
        float swing = cos(3.14159265 * (post + row)), across = (fract(y) - 0.5) * 2.0;
        float reed = sqrt(max(0.0, 1.0 - across * across * (0.92 + 0.1 * r.x)));
        float px = (fract(post + 0.5) - 0.5) * 0.03, pole = sqrt(max(0.0, 1.0 - pow(px / 0.0042, 2.0)));
        float fibre = cloud(uv, vec2(40.0, 1500.0), 3, r.y * 30.0), blotch = cloud(uv, vec2(18.0, 60.0), 3, r.z * 30.0);
        vec3 c = mix(mix(hex(0x74604a), hex(0x998063), r.x), mix(hex(0x836c51), hex(0xac9777), r.y), blotch) * (0.8 + 0.34 * fibre);
        float front = 0.5 + 0.3 * swing + 0.4 * (reed - 1.0), stake = 0.24 + 0.3 * pole;
        float isStake = step(front, stake) * step(0.02, pole);
        c = mix(c, hex(0x8b7457) * (0.75 + 0.35 * cloud(uv, vec2(1500.0, 40.0), 3, 9.0)), isStake);
        float height = max(front, isStake * stake);
        p.color = c * (0.38 + 0.62 * smoothstep(0.0, 0.42, height));
        p.height = height + 0.03 * (fibre - 0.5);
        p.rough = 0.6 + 0.2 * fibre;
        p.ao = 0.45 + 0.55 * smoothstep(0.05, 0.45, height);
      }`,
  },
  /** Los stro of hooi, alle kanten op. */
  stro: {
    metres: [1, 1],
    relief: 0.024,
    cavity: 1,
    glsl: /* glsl */`
      ${STALKS}
      void paint(vec2 uv, inout Paint p) {
        // Onderop ligt fijn, gebroken stro.
        float under = max(ridged(uv * vec2(70.0, 38.0), vec2(70.0, 38.0), 3), ridged(uv * vec2(32.0, 80.0) + 5.0, vec2(32.0, 80.0), 3));
        vec3 c = mix(hex(0x6e5f43), hex(0xa8946c), smoothstep(0.2, 0.7, under));
        float height = 0.12 + 0.2 * under;
        for (int i = 0; i < 9; i++) {
          Bit s = stalks(uv, 10.0 + 1.5 * float(i), 3.0 + float(i) * 13.0);
          float level = 0.16 + 0.06 * float(i) + 0.36 * s.height;
          if (s.height <= 0.0 || level < height) continue;
          vec3 tone = mix(hex(0x927e58), hex(0xbcaa80), s.random.x);
          tone = mix(tone, hex(0x7d6a48), step(0.82, fract(s.random.w * 23.0)) * 0.7);
          tone = mix(tone, hex(0x8e8a58), step(0.88, fract(s.random.w * 31.0)) * 0.6);
          // Knopen in de halm, en fijne streepjes in de lengte.
          float knot = 1.0 - smoothstep(0.0, 0.02, abs(abs(s.at.x) - 0.2 - 0.3 * s.random.y));
          float line = noise(vec2(s.at.x * 3.0, s.at.y * 190.0) + s.random.w * 90.0, vec2(9999.0));
          c = tone * (0.76 + 0.32 * line) * (1.0 - 0.3 * knot);
          height = level + 0.02 * knot;
        }
        p.color = c * (0.62 + 0.38 * smoothstep(0.08, 0.5, height));
        p.height = height;
        p.rough = 0.74 + 0.12 * cloud(uv, 300.0, 2, 5.0);
        p.ao = 0.4 + 0.6 * smoothstep(0.05, 0.6, height);
      }`,
  },
  /** Gedraaid touw. De strengen lopen onder 45 graden, dus het maakt niet uit welke kant van de uv langs het touw loopt. */
  touw: {
    metres: [0.1, 0.1],
    relief: 0.004,
    scale: 0.5,
    fuzz: 0.5,
    glsl: /* glsl */`
      void paint(vec2 uv, inout Paint p) {
        float q = (uv.x + uv.y) * 5.0 + (cloud(uv, 60.0, 2, 1.0) - 0.5) * 0.1;
        float strand = fract(q) - 0.5, round = sqrt(max(0.0, 1.0 - strand * strand * 3.9));
        // In elke streng liggen de draden de andere kant op gedraaid.
        float yarn = (uv.x - uv.y * 2.0) * 13.0 + strand * 1.6;
        float line = abs(fract(yarn) - 0.5) * 2.0;
        float fibre = cloud(uv, 1300.0, 3, 3.0), hair = ridged(uv * 40.0 + fibre * 0.8, vec2(40.0), 2);
        vec3 c = mix(hex(0x8b7551), hex(0xbca67e), fibre * 0.6 + 0.4 * hash(vec2(mod(floor(yarn), 13.0), mod(floor(q), 5.0))));
        p.color = c * (0.45 + 0.55 * round) * (0.76 + 0.24 * sqrt(line)) + smoothstep(0.75, 1.0, hair) * 0.06;
        p.height = 0.1 + 0.66 * round + 0.14 * sqrt(line) * round + 0.1 * (fibre - 0.5) + 0.04 * hair;
        p.rough = 0.95;
      }`,
  },
  /** Blauw met gebroken wit, vier banen per 90 cm, en in elke blauwe baan een ingeweven blokpatroon. De banen lopen langs v. */
  picknickkleed: {
    metres: [0.9, 0.9],
    relief: 0.0016,
    fuzz: 0.35,
    glsl: /* glsl */`
      ${WEAVE_GLSL}
      void paint(vec2 uv, inout Paint p) {
        Weave w = weave(uv, vec2(360.0), 0.4);
        // De baan verspringt per draad, zoals bij echt weefwerk.
        vec2 q = (floor(uv * 360.0) + 0.5) / 360.0;
        float lane = q.x * 4.0, at = fract(lane);
        float blue = step(at, 0.5);
        float block = step(0.125, at) * step(at, 0.375) * step(0.5, fract(q.y * 8.0 + 0.5 * mod(floor(lane), 2.0)));
        // Smalle biesjes op de rand van een baan.
        float line = step(abs(at - 0.56), 0.008) + step(abs(at - 0.94), 0.008);
        vec3 c = mix(hex(0xd9d3c4), mix(hex(0x466e98), hex(0x34587f), block), blue);
        c = mix(c, hex(0x54799e), line);
        // Kettingdraden zijn overal licht: die zie je er een beetje doorheen.
        c = mix(c, hex(0xc8c4b8), (1.0 - w.isUp) * blue * 0.12);
        float worn = cloud(uv, 12.0, 5, 2.0);
        p.color = c * (0.88 + 0.12 * w.thread - 0.2 * w.edge * w.edge + 0.1 * (worn - 0.5)) + 0.01;
        p.height = 0.2 + 0.55 * w.height + 0.12 * block + 0.12 * (worn - 0.5);
        p.rough = 0.94;
      }`,
  },
  /** Hangmat: banen van acht centimeter in rood, geel en groen, met gebroken wit ertussen. De banen lopen langs u. */
  hangmatdoek: {
    metres: [0.64, 0.64],
    relief: 0.0016,
    fuzz: 0.25,
    glsl: /* glsl */`
      ${WEAVE_GLSL}
      void paint(vec2 uv, inout Paint p) {
        Weave w = weave(uv, vec2(256.0), 0.4);
        float y = (floor(uv.y * 256.0) + 0.5) / 32.0, lane = floor(y), at = fract(y);
        float cream = mod(lane, 2.0);
        vec3 tone = lane < 1.0 || lane > 5.5 ? hex(0x944f42) : lane < 3.0 ? hex(0xa98350) : hex(0x4f7370);
        vec3 c = mix(tone, hex(0xc9bfa7), cream);
        // Een dun, donker lijntje waar twee kleuren elkaar raken.
        c = mix(c, c * 0.62, step(at, 0.07));
        float worn = cloud(uv, 14.0, 5, 2.0);
        p.color = c * (0.88 + 0.12 * w.thread - 0.22 * w.edge * w.edge + 0.1 * (worn - 0.5)) + 0.01 * worn;
        p.height = 0.2 + 0.65 * w.height + 0.14 * (worn - 0.5);
        p.rough = 0.94;
      }`,
  },
  /** Gordijn met zachte plooien die langs v vallen. */
  gordijn: {
    metres: [1.2, 1.2],
    relief: 0.03,
    cavity: 0.5,
    fuzz: 0.3,
    glsl: /* glsl */`
      void paint(vec2 uv, inout Paint p) {
        // De plooien zijn ongelijk en waaieren onderaan een beetje uit.
        float sway = (cloud(uv, vec2(3.0, 0.9), 2, 1.0) - 0.5) * 0.16;
        float fold = 0.5 + 0.5 * cos(6.2831853 * (uv.x * 11.0 + sway * 6.0 + 0.5 * sin(6.2831853 * uv.x * 2.0)));
        float small = 0.5 + 0.5 * cos(6.2831853 * (uv.x * 23.0 + sway * 9.0));
        float shape = pow(fold, 0.8) * 0.75 + small * 0.12;
        float thread = cloud(uv, vec2(700.0, 60.0), 2, 3.0) * 0.5 + cloud(uv, vec2(60.0, 700.0), 2, 4.0) * 0.5;
        p.color = vec3(0.89, 0.88, 0.855) * (0.9 + 0.12 * (thread - 0.5) + 0.08 * shape);
        p.height = 0.05 + 0.9 * shape + 0.01 * (thread - 0.5);
        p.rough = 0.93;
        p.ao = 0.7 + 0.3 * shape;
      }`,
  },
} satisfies Record<string, Recipe>;
