import { glsl, type Recipe } from '../baker';

/**
 * Een plank uit een stam gezaagd. De jaarringen zijn een doorsnede van die stam, dus de vlammen in het midden en de
 * rechte nerf aan de kant komen vanzelf. De nerf loopt langs u en buigt om de noesten heen.
 */
const SAWN_GLSL = /* glsl */`
struct Plank {
  float late;   // het donkere, harde deel van een jaarring
  float fibre;  // fijne vezels
  float broad;  // brede banen in de kleur
  float knot;   // 1 in een noest
  float heart;  // afstand tot het midden van die noest, 0 tot 1
  float crack;  // droogscheurtjes
};
Plank sawn(vec2 uv, float rings, float knots, float cracky, float seed) {
  Plank w;
  w.knot = 0.0; w.heart = 1.0;
  float shift = (cloud(uv, vec2(1.3, 2.6), 2, seed) - 0.5) * 0.03;
  vec2 n = fit(vec2(2.4, 7.0)), q = uv * n + seed, i = floor(q);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 c = i + vec2(x, y);
    vec4 r = hash4(wrap(c, n) + seed + 19.0);
    if (r.w > knots) continue;
    vec2 d = (q - c - 0.2 - 0.6 * r.xy) / n * METRES;
    float size = mix(0.004, 0.015, r.z * r.z);
    float push = exp(-d.x * d.x / (size * size * 14.0) - d.y * d.y / (size * size * 6.0));
    shift -= d.y * push * 0.8;
    float k = length(d * vec2(0.8, 1.0)) / size + (cloud(uv, vec2(120.0), 2, seed) - 0.5) * 0.3;
    if (k < 1.1) { w.knot = max(w.knot, 1.0 - smoothstep(0.9, 1.08, k)); w.heart = min(w.heart, k); }
  }
  // Langs de nerf, dus met de bochten mee.
  vec2 along = vec2(uv.x, uv.y + shift / METRES.y);
  float side = (fract(along.y + 0.5) - 0.5) * METRES.y;
  float deep = 0.006 + 0.075 * noise(vec2(along.x * max(1.0, round(METRES.x * 1.3)), 0.4) + seed, vec2(max(1.0, round(METRES.x * 1.3)), 32.0));
  float r = sqrt(side * side + deep * deep) + (cloud(along, vec2(4.0, 40.0), 3, seed + 3.0) - 0.5) * 0.0035;
  float ring = fract(r * rings + 2.2 * noise(vec2(r * 22.0, 0.5) + seed, vec2(256.0)));
  w.late = smoothstep(0.25, 0.86, ring) * (1.0 - smoothstep(0.9, 1.0, ring));
  w.fibre = cloud(along, vec2(8.0, 620.0), 2, seed + 5.0) * 0.55 + cloud(along, vec2(5.0, 190.0), 3, seed + 6.0) * 0.45;
  w.broad = cloud(along, vec2(2.0, 24.0), 4, seed + 7.0);
  // Droogscheurtjes: dunne lijnen met de nerf mee, in het midden het wijdst.
  w.crack = 0.0;
  for (int i = 0; i < 2; i++) {
    vec2 lanes = fit(vec2(3.2 + 3.0 * float(i), 34.0 + 21.0 * float(i))), at = along * lanes + seed + float(i) * 9.0;
    vec4 c = hash4(wrap(floor(at), lanes) + seed + 60.0 + float(i) * 40.0);
    vec2 f = fract(at) - 0.5;
    f.y += (c.x - 0.5) * 0.5 + (cloud(along, vec2(22.0, 60.0), 2, seed + 8.0) - 0.5) * 0.24;
    float taper = 1.0 - pow(abs(f.x) / (0.12 + 0.36 * c.y), 2.0);
    float wide = max(0.0, taper) * (0.0003 + 0.0007 * c.z);
    w.crack = max(w.crack, step(c.w, 0.32 * cracky) * (1.0 - smoothstep(wide * 0.5, wide + 0.0002, abs(f.y) / lanes.y * METRES.y)) * step(0.0, taper));
  }
  // Een noest scheurt vanuit het midden.
  w.crack = max(w.crack, w.knot * (1.0 - smoothstep(0.02, 0.09, abs(cloud(uv, vec2(70.0, 160.0), 2, seed) - 0.5))) * 0.7 * min(1.0, cracky));
  return w;
}
`;

interface Wood {
  /** Kleur van het zachte en van het harde hout in een jaarring. */
  soft: string;
  hard: string;
  /** Hoe ver het al vergrijsd is, van 0 tot 1. */
  grey?: number;
  /** Deel van de plekken waar een noest zit. */
  knots?: number;
  cracks?: number;
  /** Hoe diep de zachte nerf is uitgesleten, in meters. */
  relief?: number;
  rough?: number;
  /** Groene aanslag, van 0 tot 1. */
  green?: number;
  seed?: number;
}

const wood = ({ soft, hard, grey = 0, knots = 0.3, cracks = 1, relief = 0.0022, rough = 0.8, green = 0, seed = 4 }: Wood): Recipe => ({
  metres: [1.6, 0.4],
  relief,
  grain: 'long',
  glsl: /* glsl */`
    ${SAWN_GLSL}
    void paint(vec2 uv, inout Paint p) {
      Plank w = sawn(uv, 260.0, ${glsl(knots)}, ${glsl(cracks)}, ${glsl(seed)});
      vec3 c = mix(${soft}, ${hard}, w.late * 0.72 + (w.broad - 0.5) * 0.35);
      c *= 0.86 + 0.28 * w.fibre;
      vec3 knot = mix(${hard} * 0.5, ${hard} * 0.85, 0.5 + 0.5 * sin(w.heart * 26.0)) * (0.8 + 0.3 * w.fibre);
      c = mix(c, knot, w.knot * (0.75 + 0.2 * smoothstep(0.6, 1.0, w.heart)));
      // Zon en regen maken hout grijs, het zachte deel het eerst.
      float bleached = ${glsl(grey)} * smoothstep(0.15, 0.7, w.broad * 0.5 + cloud(uv, vec2(3.0, 7.0), 4, 21.0) * 0.6 - w.late * 0.12) * (1.0 - 0.5 * w.knot);
      c = mix(c, vec3(dot(c, vec3(0.35, 0.45, 0.2))) * vec3(1.06, 1.03, 0.97) * 1.1 + 0.025, bleached);
      c = mix(c, c * vec3(0.88, 0.93, 0.78), ${glsl(green)} * smoothstep(0.4, 0.75, cloud(uv, vec2(4.0, 9.0), 5, 31.0)));
      // Vuil blijft in de groefjes zitten.
      c *= 1.0 - ${glsl(0.22 * Math.min(1, relief / 0.002))} * smoothstep(0.6, 0.3, w.fibre) * (1.0 - w.late * 0.5);
      p.color = mix(c, c * 0.28, w.crack);
      p.height = 0.55 + 0.26 * (w.late - 0.4) + 0.5 * (w.fibre - 0.5) + 0.12 * w.knot - 0.5 * w.crack;
      p.rough = ${glsl(rough)} + 0.12 * (w.fibre - 0.5) - 0.06 * w.late - 0.08 * w.knot + 0.1 * w.crack;
    }`,
});

const BARK_LICHEN = /* glsl */`
      vec2 ragged = vec2(cloud(uv, 90.0, 4, 41.0), cloud(uv, 90.0, 4, 42.0)) - 0.5;
      vec3 spot = cells(uv * fit(vec2(17.0)) + ragged * 0.9, fit(vec2(17.0)), 1.0);
      float lichen = step(spot.z, 0.16) * (1.0 - smoothstep(0.12, 0.3, spot.x));`;

export const timber = {
  /** Geïmpregneerd hout dat al jaren buiten staat. */
  hout: wood({ soft: 'hex(0x8f7d69)', hard: 'hex(0x655343)', grey: 0.7, green: 0.45, relief: 0.0026, rough: 0.86 }),
  houtDonker: wood({ soft: 'hex(0x5f4b3e)', hard: 'hex(0x3b2c24)', grey: 0.35, green: 0.2, relief: 0.002, rough: 0.78, seed: 11 }),
  /** Geschaafd grenen, voor binnen. */
  houtLicht: wood({ soft: 'hex(0xc4ae8c)', hard: 'hex(0xa1835e)', knots: 0.22, cracks: 0, relief: 0.0004, rough: 0.55, seed: 17 }),
  /** Zilvergrijs, met diepe scheuren. */
  houtOud: wood({ soft: 'hex(0x8d877f)', hard: 'hex(0x5e5852)', grey: 0.95, knots: 0.36, cracks: 2, green: 0.08, relief: 0.0042, rough: 0.92, seed: 23 }),

  /** Geverfde planken. De tint kleurt alleen de verf, niet het hout waar die af is. */
  geverfdHout: {
    metres: [1.6, 0.4],
    relief: 0.0018,
    grain: 'long',
    painted: true,
    glsl: /* glsl */`
      ${SAWN_GLSL}
      void paint(vec2 uv, inout Paint p) {
        Plank w = sawn(uv, 260.0, 0.22, 0.6, 29.0);
        // Streken van de kwast, met hier en daar een aanzet.
        float brush = cloud(uv, vec2(5.0, 420.0), 3, 2.0) * 0.6 + cloud(uv, vec2(3.0, 120.0), 3, 3.0) * 0.4;
        float worn = cloud(uv, vec2(26.0, 70.0), 5, 5.0) * 0.55 + cloud(uv, vec2(3.0, 8.0), 4, 6.0) * 0.5 + w.crack * 0.14 + w.knot * 0.03;
        float bare = smoothstep(0.745, 0.757, worn), lifted = smoothstep(0.71, 0.745, worn) * (1.0 - bare);
        float craze = cracks(uv, vec2(16.0, 60.0), 0.05, 7.0) * 0.6;
        vec3 paintColor = vec3(0.885, 0.88, 0.86) * (0.955 + 0.05 * brush) * (0.97 + 0.03 * w.late);
        float dirt = smoothstep(0.45, 0.85, cloud(uv, vec2(4.0, 12.0), 5, 8.0));
        paintColor = mix(paintColor, paintColor * vec3(0.84, 0.82, 0.75), dirt * 0.4 + lifted * 0.3);
        vec3 wooden = mix(hex(0x8d7d69), hex(0x5d4f42), w.late * 0.7) * (0.75 + 0.45 * w.fibre);
        p.color = mix(mix(paintColor, paintColor * 0.55, max(craze, w.crack * 0.7)), mix(wooden, wooden * 0.35, w.crack), bare);
        p.height = mix(0.62 + 0.2 * (brush - 0.5) + 0.1 * (w.late - 0.4) - 0.25 * w.crack - 0.15 * craze + 0.12 * lifted, 0.36 + 0.4 * (w.fibre - 0.5) + 0.15 * w.late - 0.3 * w.crack, bare);
        p.rough = mix(0.46 + 0.16 * brush + 0.16 * dirt, 0.88, bare);
        p.alpha = 1.0 - bare;
      }`,
  },
  /** Vloerdelen van 15 cm breed met naden ertussen. */
  parket: {
    metres: [2.4, 0.9],
    relief: 0.002,
    grain: 'long',
    glsl: /* glsl */`
      ${SAWN_GLSL}
      void paint(vec2 uv, inout Paint p) {
        float row = floor(uv.y * 6.0);
        // Twee delen per rij, elke rij verspringt.
        float along = uv.x * 2.0 + hash(vec2(row, 4.0)) * 2.0;
        vec2 id = vec2(mod(floor(along), 2.0), row);
        vec4 r = hash4(id + 9.0);
        vec2 f = vec2((fract(along) - 0.5) * 1.2, (fract(uv.y * 6.0) - 0.5) * 0.15);
        // Elk deel komt uit een andere plank.
        Plank w = sawn(uv + r.xy, 300.0, 0.16, 0.4, 37.0);
        vec3 c = mix(hex(0xa58a69), hex(0x7b6149), w.late * 0.6 + (w.broad - 0.5) * 0.4);
        c = grade(c, 0.85 + 0.25 * r.z, 0.86 + 0.24 * r.w) * (0.88 + 0.24 * w.fibre);
        c = mix(c, hex(0x5c4028) * (0.8 + 0.3 * w.fibre), w.knot * 0.8);
        // Poriën van eikenhout: korte donkere streepjes.
        float pores = smoothstep(0.66, 0.8, cloud(uv + r.xy, vec2(45.0, 900.0), 2, 6.0));
        c *= 1.0 - 0.28 * pores;
        float gap = max(abs(f.y) - 0.0745, abs(f.x) - 0.5994);
        float seam = smoothstep(-0.0009, 0.0002, gap), rounded = smoothstep(-0.0035, 0.0, gap);
        // Krasjes en dof gelopen banen.
        float scratch = (1.0 - smoothstep(0.0, 0.012, abs(cloud(uv, vec2(3.0, 5.0), 3, 51.0) - 0.5))) * smoothstep(0.5, 0.7, cloud(uv, 30.0, 2, 52.0));
        float walked = cloud(uv, vec2(2.0, 5.0), 4, 53.0);
        p.color = mix(c * (0.95 + 0.08 * scratch), vec3(0.09, 0.065, 0.045), seam * 0.9);
        p.height = 0.7 + 0.08 * (w.fibre - 0.5) - 0.12 * pores + (r.z - 0.5) * 0.08 - 0.12 * rounded - 0.5 * seam - 0.05 * scratch;
        p.rough = 0.36 + 0.22 * walked + 0.1 * (w.fibre - 0.5) + 0.1 * scratch + 0.4 * seam;
      }`,
  },

  /** Ruwe schors van een oude boom. u loopt omhoog langs de stam. */
  schors: {
    metres: [1.2, 0.6],
    relief: 0.017,
    grain: 'up',
    cavity: 1,
    glsl: /* glsl */`
      void paint(vec2 uv, inout Paint p) {
        // Schubben die langs de stam uitgerekt zijn, met kronkelende groeven ertussen.
        vec2 bent = vec2(cloud(uv, vec2(9.0, 14.0), 4, 1.0), cloud(uv, vec2(7.0, 16.0), 4, 2.0)) - 0.5;
        vec2 big = fit(vec2(9.0, 28.0)), small = fit(vec2(26.0, 62.0));
        vec3 plate = cells(uv * big + bent * vec2(1.3, 1.7), big, 0.95);
        vec3 flake = cells(uv * small + bent * 2.6 + 4.0, small, 0.95);
        float ridge = smoothstep(0.02, 0.42, plate.y);
        float furrow = 1.0 - smoothstep(0.0, 0.2, plate.y);
        float layer = smoothstep(0.0, 0.18, flake.y);
        float fine = cloud(uv, vec2(60.0, 240.0), 4, 6.0), grain = cloud(uv, 420.0, 2, 7.0);
        vec3 c = mix(hex(0x544d46), hex(0x7d756b), plate.z * 0.35 + flake.z * 0.3 + fine * 0.4);
        c = mix(c, hex(0x665648), step(0.7, flake.z) * 0.5);
        c *= 0.78 + 0.22 * layer + 0.2 * grain;
        c = mix(c, hex(0x2c231c), furrow * 0.85);
        // Groene aanslag en korstmos op wat uitsteekt.
        float algae = smoothstep(0.42, 0.75, cloud(uv, vec2(3.0, 5.0), 5, 31.0)) * (1.0 - 0.6 * furrow);
        c = mix(c, hex(0x55593d) * (0.7 + 0.6 * fine), algae * 0.42);
        ${BARK_LICHEN}
        lichen *= ridge;
        c = mix(c, mix(hex(0x9ba08a), hex(0xb3b5a3), grain), lichen * 0.6);
        p.color = c;
        p.height = 0.14 + 0.46 * ridge + 0.12 * (plate.z - 0.5) + 0.14 * layer * (0.4 + flake.z) + 0.16 * (fine - 0.5) + 0.05 * (grain - 0.5) + 0.03 * lichen;
        p.rough = 0.93;
      }`,
  },
  /** Gladde schors van jong hout, met dwarse streepjes. u loopt omhoog. */
  schorsGlad: {
    metres: [0.8, 0.4],
    relief: 0.004,
    grain: 'up',
    glsl: /* glsl */`
      void paint(vec2 uv, inout Paint p) {
        float big = cloud(uv, vec2(5.0, 7.0), 5, 1.0), fold = cloud(uv, vec2(34.0, 9.0), 4, 2.0), fine = cloud(uv, vec2(140.0, 260.0), 3, 3.0);
        vec3 c = mix(hex(0x5a5249), hex(0x7f766b), big * 0.55 + fold * 0.3 + fine * 0.25);
        // Kurkporiën liggen dwars op de stam.
        float pore = 0.0;
        for (int i = 0; i < 2; i++) {
          vec2 n = fit(vec2(70.0, 24.0) * (1.0 + 0.6 * float(i))), q = uv * n + float(i) * 5.0;
          vec4 r = hash4(wrap(floor(q), n) + float(i) * 33.0);
          vec2 f = (fract(q) - vec2(0.3 + 0.4 * r.x, 0.5)) / vec2(0.16, 0.18 + 0.3 * r.y);
          pore = max(pore, step(r.w, 0.4) * (1.0 - smoothstep(0.6, 1.0, length(f))));
        }
        c = mix(c, mix(hex(0x9a8a74), hex(0x4a3c30), step(0.55, fine)), pore * 0.6);
        float split = cracks(uv, vec2(4.0, 26.0), 0.06, 8.0) * 0.7;
        c = mix(c, hex(0x3a2f26), split * 0.7);
        float algae = smoothstep(0.42, 0.78, cloud(uv, vec2(3.0, 5.0), 5, 31.0));
        c = mix(c, hex(0x5b6045), algae * 0.36);
        ${BARK_LICHEN}
        c = mix(c, hex(0xa3a693) * (0.85 + 0.25 * fine), lichen * 0.5);
        p.color = c * (0.92 + 0.14 * fine);
        p.height = 0.5 + 0.3 * (big - 0.5) + 0.24 * (fold - 0.5) + 0.12 * (fine - 0.5) + 0.22 * pore - 0.35 * split + 0.05 * lichen;
        p.rough = 0.8 + 0.12 * fine - 0.06 * pore;
      }`,
  },
  /**
   * De kopse kant van een stam, tot 25 cm van het midden. Het hart zit op uv (0, 0), dus een schijf met zijn uv in meters
   * vanaf zijn eigen midden klopt vanzelf. Zo zijn ook de deksels van `drum`.
   */
  kopshout: {
    metres: [0.5, 0.5],
    relief: 0.003,
    glsl: /* glsl */`
      void paint(vec2 uv, inout Paint p) {
        vec2 d = (fract(uv + 0.5) - 0.5) * METRES;
        float far = length(d), around = atan(d.y, d.x) / 6.2831853;
        // Een stam is niet precies rond.
        float r = far * (1.0 + 0.1 * (cloud(uv, 5.0, 2, 1.0) - 0.5)) + (cloud(uv, 24.0, 3, 2.0) - 0.5) * 0.003;
        float ring = fract(r * 190.0 + 3.0 * noise(vec2(r * 40.0, 0.5), 64.0));
        float late = smoothstep(0.3, 0.9, ring) * (1.0 - smoothstep(0.92, 1.0, ring));
        float grain = cloud(uv, 620.0, 2, 3.0), mid = cloud(uv, 26.0, 4, 4.0);
        // Zaagsneden, allemaal dezelfde kant op.
        vec2 s = turn(0.5) * d;
        float saw = 0.5 + 0.5 * sin(s.x * 2600.0 + 3.0 * cloud(uv, 9.0, 2, 5.0));
        // Droogscheuren lopen van het hart naar buiten en worden daar wijder.
        float split = 0.0;
        for (int i = 0; i < 7; i++) {
          vec4 k = hash4(vec2(i, 12.0));
          float a = around - (float(i) + 0.7 * k.x) / 7.0 + (cloud(uv, 11.0, 3, 6.0 + float(i)) - 0.5) * 0.03;
          a = abs(fract(a + 0.5) - 0.5) * 6.2831853 * far;
          float wide = (i == 2 ? 0.0026 : 0.0011) * smoothstep(0.01 + 0.05 * k.y, 0.16, far) + 0.0003;
          split = max(split, (1.0 - smoothstep(wide * 0.5, wide, a)) * step(0.008 + 0.05 * k.y, far) * step(far, i == 2 ? 1.0 : 0.07 + 0.2 * k.z));
        }
        vec3 c = mix(hex(0xa39478), hex(0x5f4933), late * 0.95 + (mid - 0.5) * 0.3);
        // Het kernhout is donkerder dan de rand, en alles vergrijst.
        c = mix(c * vec3(0.9, 0.84, 0.77), c, smoothstep(0.05, 0.11, r + (mid - 0.5) * 0.03));
        c = mix(c, vec3(dot(c, vec3(0.33))) * vec3(1.08, 1.03, 0.95), 0.3 + 0.4 * smoothstep(0.35, 0.75, mid));
        c *= 0.85 + 0.24 * grain + 0.03 * saw;
        c = mix(c, hex(0x3c2c1f), 1.0 - smoothstep(0.001, 0.004, far));
        p.color = mix(c, vec3(0.09, 0.07, 0.05), split * 0.9);
        p.height = 0.6 + 0.16 * (late - 0.4) + 0.2 * (grain - 0.5) + 0.06 * (saw - 0.5) - 0.55 * split;
        p.rough = 0.88 + 0.08 * grain;
      }`,
  },
  /** Gevlochten wilgentenen om staanders heen. u loopt opzij en v omhoog, dus zonder `grain`. */
  vlechthout: {
    metres: [1.2, 0.6],
    relief: 0.022,
    cavity: 1,
    glsl: /* glsl */`
      void paint(vec2 uv, inout Paint p) {
        // Twijgen van bijna twee centimeter, elk met zijn eigen bochtje. Elke rij gaat andersom om de staanders.
        float y = uv.y * 32.0 + (cloud(uv, vec2(3.0, 6.0), 2, 1.0) - 0.5) * 1.6 + (cloud(uv, vec2(9.0, 24.0), 2, 11.0) - 0.5) * 0.7;
        float row = floor(y), id = mod(row, 32.0);
        float post = uv.x * 6.0 + 0.25;
        float swing = cos(3.14159265 * (post + row));
        vec4 r = hash4(vec2(id, 3.0));
        float across = (fract(y) - 0.5) * 2.0;
        float thin = 0.96 + 0.14 * r.x + 0.1 * (cloud(uv, vec2(12.0, 1.0), 2, r.y * 30.0) - 0.5);
        float twig = sqrt(max(0.0, 1.0 - pow(across / thin, 2.0)));
        float bark = cloud(uv, vec2(16.0, 420.0), 3, r.z * 40.0), blotch = cloud(uv, vec2(9.0, 30.0), 4, r.w * 40.0);
        vec3 c = mix(mix(hex(0x54463a), hex(0x7a6853), r.x), mix(hex(0x6b5b4a), hex(0x8f836f), r.y), blotch);
        c = mix(c, hex(0x6d6a5e), smoothstep(0.5, 0.8, blotch) * 0.5) * (0.78 + 0.4 * bark);
        // Knoppen en zijtakjes die eraf gesneden zijn.
        vec2 bud = vec2(fract(uv.x * 7.0 + r.z * 7.0) - 0.5, across * 0.5) * vec2(9.0, 3.2);
        float scar = 1.0 - smoothstep(0.35, 0.6, length(bud - vec2(0.0, r.w - 0.5)));
        c = mix(c, hex(0xa08c6a), scar * 0.6);
        // De staander zie je waar de twijg erachterlangs gaat.
        float px = (fract(post + 0.5) - 0.5) / 6.0 * METRES.x;
        float pole = sqrt(max(0.0, 1.0 - pow(px / 0.014, 2.0)));
        float front = 0.54 + 0.24 * swing + 0.42 * (twig - 1.0);
        float stake = 0.26 + 0.3 * pole;
        float isStake = step(front, stake) * step(0.02, pole);
        float grain = cloud(uv, vec2(420.0, 14.0), 3, 9.0);
        c = mix(c, mix(hex(0x5a4a3a), hex(0x7d6c57), grain), isStake);
        float height = max(front, isStake * stake);
        p.color = c * (0.45 + 0.55 * smoothstep(0.0, 0.36, height));
        p.height = height + 0.03 * (bark - 0.5) + 0.03 * scar;
        p.rough = 0.8 + 0.12 * bark;
        p.ao = 0.4 + 0.6 * smoothstep(0.1, 0.5, height);
      }`,
  },
} satisfies Record<string, Recipe>;
