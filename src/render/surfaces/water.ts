import type { Recipe } from '../baker';

/** Een blad met een punt aan beide kanten. Negatief is binnen. `r.x` is de halve lengte. */
const LEAF_GLSL = /* glsl */`
float leafEdge(vec2 q, vec2 r) {
  float taper = 1.0 - pow(abs(q.x) / r.x, 1.7);
  return abs(q.y) - r.y * max(taper, 0.0) + step(r.x, abs(q.x));
}`;

/** Wat er bij een vijver hoort: de bodem, de rimpels, de oever, kroos en een veldkei. */
export const pondside = {
  /** Slib met kiezels die er half in liggen, algen en oud blad. */
  vijverbodem: {
    metres: [1.1, 1.1],
    relief: 0.03,
    glsl: /* glsl */`
      ${LEAF_GLSL}
      void paint(vec2 uv, inout Paint p) {
        float silt = fbm(uv * 6.0, 6.0, 5);
        float fine = fbm(uv * 70.0, 70.0, 4);
        vec3 c = mix(hex(0x3d3524), hex(0x77694a), silt * 0.75 + fine * 0.35);
        float h = 0.22 + silt * 0.16 + fine * 0.05;
        float rough = 0.9;
        float shade = 1.0;
        // Kiezels in drie maten. De kleinste liggen het diepst in het slib.
        for (int layer = 0; layer < 3; layer++) {
          float count = layer == 0 ? 46.0 : layer == 1 ? 25.0 : 13.0;
          vec2 q = uv * count + (vec2(noise(uv * count * 2.0, count * 2.0), noise(uv * count * 2.0 + 9.0, count * 2.0)) - 0.5) * 0.35;
          vec3 cell = cells(q, vec2(count), 0.75);
          float keep = step(layer == 0 ? 0.12 : layer == 1 ? 0.42 : 0.66, fract(cell.z * 7.31));
          // Rond waar er ruimte is, en plat tegen elkaar waar het dringt.
          float dome = min(smoothstep(0.03, 0.4, cell.y), smoothstep(0.62, 0.12, cell.x)) * keep;
          float top = (layer == 0 ? 0.3 : layer == 1 ? 0.46 : 0.68) + 0.2 * sqrt(dome) + (fract(cell.z * 13.7) - 0.5) * 0.12 - silt * 0.12;
          float edge = smoothstep(0.0, 0.05, top - h) * step(0.001, dome);
          vec3 tone = mix(hex(0x736d63), hex(0xb8afa0), fract(cell.z * 3.17));
          tone = mix(tone, hex(0x8a5f41), smoothstep(0.7, 0.9, fract(cell.z * 5.91)) * 0.8);
          tone = mix(tone, hex(0x4b4d4e), smoothstep(0.74, 0.9, fract(cell.z * 9.13)));
          tone *= 0.78 + 0.4 * fbm(uv * count * 7.0, count * 7.0, 3);
          c = mix(c, tone * (0.55 + 0.5 * dome), edge);
          h = mix(h, top, edge);
          rough = mix(rough, 0.55, edge);
        }
        // Slib is overal overheen gezakt, algen vooral op de hoge delen.
        float dust = smoothstep(0.35, 0.75, fbm(uv * 11.0 + 4.0, 11.0, 4));
        c = mix(c, mix(hex(0x5b5038), hex(0x857552), fine), dust * 0.5);
        float algae = smoothstep(0.5, 0.72, fbm(uv * 7.0 + 31.0, 7.0, 5)) * (0.5 + 0.5 * fine);
        c = mix(c, mix(hex(0x2f4016), hex(0x6d7d2c), fine), algae * 0.62);
        // Bladeren van vorig jaar.
        for (int i = 0; i < 2; i++) {
          float grid = 7.0 + float(i) * 2.0;
          vec2 q = uv * grid + float(i) * 0.5;
          vec2 id = floor(q);
          for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
            vec2 cell = wrap(id + vec2(x, y), vec2(grid));
            vec3 r = hash3(cell + float(i) * 57.0);
            if (r.z > 0.34) continue;
            vec2 f = turn(r.x * 6.28) * (fract(q) - vec2(x, y) - 0.5 - (r.xy - 0.5) * 0.7);
            float d = leafEdge(f, vec2(0.36 + r.y * 0.12, 0.13 + r.x * 0.05));
            float inside = 1.0 - smoothstep(-0.02, 0.01, d);
            float vein = smoothstep(0.02, 0.0, abs(f.y)) + 0.6 * smoothstep(0.05, 0.0, abs(fract(f.x * 9.0 - abs(f.y) * 7.0) - 0.5) * 0.14);
            vec3 brown = mix(hex(0x2a1c10), hex(0x7a4f28), r.y) * (0.75 + 0.5 * fine);
            c = mix(c, brown * (1.0 - vein * 0.25), inside * 0.9);
            h = mix(h, max(h, 0.5) + 0.08 + f.y * f.y * 1.5 - vein * 0.02, inside * 0.7);
            rough = mix(rough, 0.6, inside);
          }
        }
        p.color = c;
        p.height = clamp(h, 0.0, 1.0);
        p.rough = rough;
        p.ao = shade;
      }`,
  },

  /** Alleen de hoogte telt: golfjes die vooral met de wind mee lopen. */
  rimpels: {
    metres: [1.6, 1.6],
    // Veel te hoog, zodat de helling het hele bereik van het plaatje gebruikt. De shader deelt dat er weer af.
    relief: 0.07,
    scale: 0.5,
    cavity: 0,
    glsl: /* glsl */`
      void paint(vec2 uv, inout Paint p) {
        vec2 q = uv + (vec2(fbm(uv * 3.0, 3.0, 3), fbm(uv * 3.0 + 7.0, 3.0, 3)) - 0.5) * 0.09;
        float sum = 0.0, total = 0.0;
        for (int i = 0; i < 56; i++) {
          vec3 r = hash3(vec2(i, 11));
          float length_ = 7.0 + pow(r.x, 1.2) * 52.0;
          float angle = (r.y + r.z - 1.0) * 2.1 + 0.35;
          vec2 k = floor(vec2(cos(angle), sin(angle)) * length_ + 0.5);
          float weight = pow(length_, -0.85);
          float wave = sin(6.2831853 * (dot(k, q) + hash(vec2(i, 3))));
          sum += weight * (exp(wave - 1.0) * 1.4 - 0.5);
          total += weight;
        }
        p.height = clamp(0.5 + sum / total * 1.6, 0.0, 1.0);
        p.color = vec3(p.height);
      }`,
  },

  /** Natte tuinaarde met steentjes, en mos in kussentjes. */
  oever: {
    metres: [0.8, 0.8],
    relief: 0.022,
    glsl: /* glsl */`
      void paint(vec2 uv, inout Paint p) {
        float broad = fbm(uv * 5.0, 5.0, 4);
        float crumbs = fbm(uv * 38.0, 38.0, 5);
        float grit = fbm(uv * 150.0, 150.0, 3);
        vec3 c = mix(hex(0x2b1f14), hex(0x5e4a33), crumbs * 0.7 + grit * 0.45);
        float h = 0.25 + crumbs * 0.3 + grit * 0.06;
        float rough = 0.95;
        vec3 stone = cells(uv * 26.0, vec2(26.0), 0.8);
        float pebble = smoothstep(0.1, 0.5, stone.y) * step(0.8, fract(stone.z * 7.3));
        c = mix(c, mix(hex(0x6c655a), hex(0xa79d8c), fract(stone.z * 3.1)) * (0.7 + 0.4 * grit), smoothstep(0.0, 0.25, pebble));
        h = max(h, step(0.001, pebble) * (0.38 + 0.25 * sqrt(pebble)));
        // Mos: kleine bolletjes op grotere kussens.
        vec3 tuft = cells(uv * 64.0, vec2(64.0), 0.9);
        float cushion = smoothstep(0.44, 0.6, broad + (crumbs - 0.5) * 0.3);
        float tips = 1.0 - smoothstep(0.0, 0.75, tuft.x);
        vec3 moss = mix(hex(0x232e12), hex(0x6d7a3a), clamp(tips * 0.75 + grit * 0.45 - 0.12, 0.0, 1.0));
        moss = mix(moss, hex(0x9a8f45), smoothstep(0.62, 0.8, fbm(uv * 9.0 + 3.0, 9.0, 3)) * 0.5);
        c = mix(c, moss, cushion);
        h = mix(h, 0.52 + tips * 0.22 + (broad - 0.5) * 0.7, cushion);
        // Dood gras en wortels.
        float straw = smoothstep(0.86, 0.97, ridged(uv * vec2(8.0, 30.0) + noise(uv * 6.0, 6.0) * 2.0, vec2(8.0, 30.0), 2));
        c = mix(c, hex(0x8c7a4e), straw * 0.6);
        p.color = c;
        p.height = clamp(h + straw * 0.08, 0.0, 1.0);
        p.rough = rough;
      }`,
  },

  /** Drijvend eendenkroos: ronde blaadjes van een paar millimeter, met hier en daar stof ertussen. */
  kroos: {
    metres: [0.42, 0.42],
    relief: 0.004,
    glsl: /* glsl */`
      void paint(vec2 uv, inout Paint p) {
        vec3 c = hex(0x55691f);
        float alpha = 0.0, h = 0.0;
        for (int layer = 0; layer < 3; layer++) {
          float count = 52.0 + float(layer) * 9.0;
          vec2 q = uv * count + float(layer) * 0.37;
          vec2 id = floor(q);
          for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
            vec2 cell = wrap(id + vec2(x, y), vec2(count));
            vec3 r = hash3(cell + float(layer) * 91.0);
            vec2 f = fract(q) - vec2(x, y) - 0.5 - (r.xy - 0.5) * 0.8;
            float size = 0.3 + r.z * 0.2;
            float leaf = length(f * vec2(1.0, 1.0 + r.x * 0.35)) - size;
            float inside = 1.0 - smoothstep(-0.06, 0.02, leaf);
            float bulge = clamp(-leaf / size, 0.0, 1.0);
            vec3 green = mix(hex(0x34461a), hex(0x7f9145), r.x * 0.6 + bulge * 0.4);
            green = mix(green, hex(0xa79a4a), step(0.93, r.y));
            c = mix(c, green * (0.62 + 0.45 * smoothstep(0.0, 0.35, bulge)), inside);
            h = mix(h, 0.35 + float(layer) * 0.12 + 0.3 * sqrt(bulge), inside);
            alpha = max(alpha, inside);
          }
        }
        p.color = c;
        p.height = h;
        p.alpha = alpha;
        p.rough = 0.45;
      }`,
  },
} satisfies Record<string, Recipe>;
