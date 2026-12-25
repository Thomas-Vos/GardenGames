import { scatter, type Recipe } from '../baker';

/** Een dor grassprietje of strootje: lang, dun en een beetje krom. */
const STRAWS = scatter('straws', /* glsl */`
    float bow = q.y + (r.w - 0.5) * 0.5 * q.x * q.x;
    float wide = 0.05 + 0.05 * fract(r.w * 17.0);
    h = (1.0 - smoothstep(0.55, 0.95, abs(q.x))) * sqrt(max(0.0, 1.0 - bow * bow / (wide * wide))) * (0.55 + 0.45 * r.w);`);

/** Steentjes: ronde keien van allerlei maten, een beetje ovaal. */
const PEBBLES = scatter('pebbles', /* glsl */`
    float size = 0.34 + 0.3 * fract(r.w * 13.0);
    vec2 e = q / vec2(size, size * (0.62 + 0.34 * fract(r.w * 29.0)));
    // Niet helemaal rond: een paar afgeplatte kanten.
    float k = length(e) * (1.0 + 0.09 * sin(atan(e.y, e.x) * 3.0 + r.w * 40.0));
    h = k < 1.0 ? (0.35 + 0.65 * r.w) * (0.3 + 0.7 * sqrt(1.0 - k * k)) : 0.0;`);

/** Kruimels aarde, hoekiger dan een steentje. */
const CRUMBS = scatter('crumbs', /* glsl */`
    float size = 0.25 + 0.4 * r.w * r.w;
    float k = length(q * vec2(1.0, 1.25)) / size * (1.0 + 0.16 * sin(atan(q.y, q.x) * 3.0 + r.w * 50.0) + 0.1 * sin(atan(q.y, q.x) * 7.0 + r.w * 90.0));
    h = k < 1.0 ? (0.3 + 0.7 * r.w) * pow(1.0 - k * k, 0.6) : 0.0;`);

/** Een blad: spits aan de punt, met een nerf in het midden en een krul in de rand. `at.x` loopt van steel naar punt. */
const LEAVES = scatter('leaves', /* glsl */`
    float size = 0.55 + 0.35 * fract(r.w * 19.0);
    vec2 e = q / size;
    float t = e.x * 0.5 + 0.5;
    float wide = (0.34 + 0.2 * fract(r.w * 41.0)) * pow(max(0.0, sin(3.14159265 * pow(clamp(t, 0.0, 1.0), 0.8))), 0.75);
    wide *= 1.0 + 0.035 * sin(e.x * 46.0) + 0.06 * sin(e.x * 9.0 + r.w * 50.0);
    if (t > 0.0 && t < 1.0 && abs(e.y) < wide) {
      float across = abs(e.y) / wide;
      h = (0.3 + 0.62 * r.w) + 0.1 * across * across * (fract(r.w * 7.0) - 0.2) + 0.07 * sin(t * 5.0 + r.w * 20.0) - 0.05 * (1.0 - smoothstep(0.0, 0.07, across));
      top.at = q;
    } else if (abs(e.y) < 0.018 && t > -0.28 && t <= 0.0) h = 0.3 + 0.6 * r.w;`);

/** Houtsnippers: platte, hoekige stukjes met een nerf. */
const CHIPS = scatter('chips', /* glsl */`
    vec2 halfSize = vec2(0.42 + 0.36 * fract(r.w * 13.0), 0.09 + 0.17 * fract(r.w * 31.0));
    vec2 e = q + vec2(q.y * (fract(r.w * 23.0) - 0.5) * 0.9, 0.0);
    e.y *= 1.0 + 0.5 * (fract(r.w * 37.0) - 0.5) * q.x;
    float inside = -roundRect(e, halfSize, 0.03) + 0.014 * sin(q.x * 12.0 + r.w * 80.0) + 0.03 * smoothstep(0.7, 1.0, abs(e.x) / halfSize.x) * sin(q.y * 41.0 + r.w * 50.0);
    h = inside > 0.0 ? (0.28 + 0.66 * r.w) + 0.18 * dot(q, vec2(fract(r.w * 5.0), fract(r.w * 11.0)) - 0.5) - 0.12 * (1.0 - smoothstep(0.0, 0.05, inside)) : 0.0;`);

/** Een stukje schelp: een waaier met ribbels, vaak gebroken. */
const SHELLS = scatter('shells', /* glsl */`
    float size = 0.36 + 0.34 * fract(r.w * 13.0);
    vec2 e = q / size + vec2(0.0, 0.45);
    float far = length(e), angle = atan(e.x, e.y);
    float broken = fract(r.w * 53.0) < 0.6 ? 0.35 + 0.55 * fract(r.w * 71.0) : 1.0;
    float open = 0.95 * (0.55 + 0.45 * broken);
    if (far < 1.25 && far > 0.12 + 0.5 * (1.0 - broken) * (0.5 + 0.5 * sin(angle * 5.0 + r.w * 30.0)) && abs(angle) < open) {
      float dome = sqrt(max(0.0, 1.0 - pow(far / 1.35, 2.0))) * (1.0 - 0.4 * pow(abs(angle) / open, 2.0));
      h = 0.22 + 0.38 * r.w + 0.4 * (fract(r.w * 97.0) < 0.5 ? dome : 0.75 - 0.7 * dome) + 0.035 * sin(angle * 34.0) * smoothstep(0.2, 0.6, far);
    }`);

export const ground = {
  /** Wat je tussen de grassprieten ziet: kort mos, dood gras en een beetje aarde. Rustig van kleur, zodat het niet op kale plekken lijkt. */
  grasgrond: {
    metres: [2.4, 2.4],
    relief: 0.022,
    scale: 2,
    cavity: 1,
    fuzz: 0.4,
    glsl: /* glsl */`
      ${STRAWS}
      void paint(vec2 uv, inout Paint p) {
        float big = cloud(uv, 3.0, 5, 1.0), tuft = cloud(uv, 26.0, 4, 2.0), fine = cloud(uv, 230.0, 3, 3.0);
        // Mos bestaat uit kleine kussentjes.
        vec3 cushion = cells(uv * fit(vec2(80.0)) + (fine - 0.5) * 0.5, fit(vec2(80.0)), 1.0);
        float mossy = smoothstep(0.34, 0.56, tuft * 0.75 + big * 0.35 + (cushion.z - 0.5) * 0.12);
        vec3 soil = mix(hex(0x2c251b), hex(0x4b3f2f), fine);
        vec3 moss = mix(hex(0x35361f), hex(0x5f623a), fine * 0.65 + 0.35 * (1.0 - cushion.x)) * (0.88 + 0.24 * cushion.z);
        vec3 c = mix(soil, moss, 0.25 + 0.75 * mossy);
        float height = 0.18 + 0.2 * tuft + 0.26 * mossy * (1.0 - cushion.x * 0.8) + 0.12 * fine;
        // Drie lagen dood en levend gras dat plat ligt.
        for (int i = 0; i < 4; i++) {
          Bit s = straws(uv, 34.0 + 9.0 * float(i), 3.0 + float(i) * 11.0);
          float on = smoothstep(0.0, 0.25, s.height) * step(fract(s.random.w * 43.0), 0.72);
          vec3 dry = mix(hex(0x6f6544), hex(0x968b63), s.random.x), green = mix(hex(0x474c2c), hex(0x696f45), s.random.y);
          vec3 blade = mix(green, dry, step(0.52, fract(s.random.w * 7.0))) * (0.6 + 0.45 * s.height);
          c = mix(c * (1.0 - 0.16 * on), blade, on * (0.55 + 0.1 * float(i)));
          height = mix(height, 0.36 + 0.1 * float(i) + 0.2 * s.height, on * 0.8);
        }
        p.color = c * (0.9 + 0.2 * big);
        p.height = height;
        p.rough = 0.9 + 0.08 * fine;
        p.ao = 0.55 + 0.45 * smoothstep(0.2, 0.6, height);
      }`,
  },
  /** Donkere tuinaarde met kruimels, los en vochtig. */
  aarde: {
    metres: [1.2, 1.2],
    relief: 0.022,
    cavity: 1,
    glsl: /* glsl */`
      ${CRUMBS}
      ${STRAWS}
      void paint(vec2 uv, inout Paint p) {
        float big = cloud(uv, 4.0, 5, 1.0), mid = cloud(uv, 30.0, 4, 2.0), fine = cloud(uv, 330.0, 3, 3.0);
        float height = 0.12 + 0.24 * big + 0.16 * mid + 0.08 * fine;
        float tone = 0.4 * mid + 0.4 * fine;
        for (int i = 0; i < 3; i++) {
          float per = i == 0 ? 26.0 : i == 1 ? 62.0 : 130.0;
          Bit b = crumbs(uv, per, 5.0 + float(i) * 13.0);
          float lump = b.height * (i == 0 ? 0.34 : i == 1 ? 0.2 : 0.12) * (i == 0 ? step(0.45, b.random.w) : 1.0);
          tone = mix(tone, 0.25 + 0.5 * b.random.x + 0.25 * fine, smoothstep(0.0, 0.05, lump));
          height += lump;
        }
        vec3 c = mix(hex(0x231b14), hex(0x4f4031), clamp(tone, 0.0, 1.0));
        // Vochtig in de diepte, droger bovenop.
        c = mix(c, c * 1.32 + 0.015, smoothstep(0.42, 0.8, height) * 0.7);
        // Worteltjes en een enkel steentje.
        Bit s = straws(uv, 34.0, 40.0);
        float on = smoothstep(0.2, 0.6, s.height) * step(fract(s.random.w * 43.0), 0.09);
        c = mix(c, mix(hex(0x54442f), hex(0x7c6b4e), s.random.x) * (0.7 + 0.5 * fine), on * 0.75);
        Bit g = crumbs(uv, 48.0, 61.0);
        float stone = g.height * step(fract(g.random.w * 47.0), 0.05);
        c = mix(c, mix(hex(0x564e44), hex(0x746c60), g.random.x) * (0.8 + 0.3 * fine), smoothstep(0.02, 0.2, stone));
        p.color = c;
        p.height = height + 0.05 * on + 0.16 * stone;
        p.rough = 0.97 - 0.14 * (1.0 - smoothstep(0.25, 0.5, height)) - 0.2 * stone;
      }`,
  },
  /** Roodbruine grond die hard gelopen is. */
  roodzand: {
    metres: [1.8, 1.8],
    relief: 0.014,
    glsl: /* glsl */`
      ${CRUMBS}
      ${PEBBLES}
      void paint(vec2 uv, inout Paint p) {
        float big = cloud(uv, 3.0, 5, 1.0), mid = cloud(uv, 18.0, 5, 2.0), sand = cloud(uv, 420.0, 2, 3.0);
        float worn = smoothstep(0.35, 0.65, big * 0.6 + mid * 0.4);
        vec3 c = mix(hex(0x5f473a), hex(0x856653), worn * 0.6 + mid * 0.3) * (0.84 + 0.3 * sand);
        c = mix(c, hex(0x9b8770) * (0.85 + 0.25 * sand), smoothstep(0.55, 0.8, cloud(uv, 7.0, 5, 6.0)) * 0.4);
        float height = 0.35 + 0.3 * (big - 0.5) + 0.22 * (mid - 0.5) + 0.05 * (sand - 0.5);
        // Barstjes waar het vast zit, los gruis eromheen.
        float dry = cracks(uv, vec2(9.0), 0.06, 7.0) * worn;
        Bit b = crumbs(uv, 75.0, 5.0);
        float loose = b.height * step(fract(b.random.w * 31.0), 0.65 - 0.5 * worn);
        c = mix(c, c * (0.75 + 0.6 * b.random.x), smoothstep(0.0, 0.1, loose) * 0.8);
        Bit g = pebbles(uv, 44.0, 21.0);
        float stone = g.height * step(fract(g.random.w * 43.0), 0.09);
        float on = smoothstep(0.0, 0.08, stone);
        c = mix(c, mix(mix(hex(0x6f6156), hex(0x94877a), g.random.x), hex(0x7a5545), step(0.7, g.random.y)) * (0.85 + 0.3 * sand), on);
        p.color = mix(c, c * 0.5, dry * 0.7);
        p.height = height + 0.16 * loose + 0.2 * stone - 0.14 * dry;
        p.rough = 0.95 - 0.2 * on;
      }`,
  },
  /** Afgevallen blad op de bosgrond, laag op laag, met takjes en een beetje mos. */
  bosgrond: {
    metres: [1.8, 1.8],
    relief: 0.03,
    cavity: 1,
    glsl: /* glsl */`
      ${LEAVES}
      ${STRAWS}
      ${CRUMBS}
      void paint(vec2 uv, inout Paint p) {
        float fine = cloud(uv, 260.0, 3, 3.0), mid = cloud(uv, 24.0, 4, 2.0), big = cloud(uv, 3.0, 4, 1.0);
        Bit b = crumbs(uv, 70.0, 5.0);
        vec3 c = mix(hex(0x281e16), hex(0x4a3a2b), fine * 0.6 + b.random.x * 0.4);
        float height = 0.06 + 0.1 * mid + 0.1 * b.height;
        for (int i = 0; i < 5; i++) {
          float per = 11.0 + 2.5 * float(i);
          Bit l = leaves(uv, per, 3.0 + float(i) * 17.0);
          float on = step(0.001, l.height) * step(fract(l.random.w * 61.0), i < 3 ? 1.0 : 0.62);
          // Oude blaadjes onderop zijn donker, de verse bovenop hebben nog kleur.
          float fresh = float(i) / 4.0;
          vec3 brown = mix(hex(0x4f3a29), hex(0x7d5f43), l.random.x), warm = mix(hex(0x7f6748), hex(0xa08a67), l.random.y);
          vec3 tone = mix(brown, warm, fresh * step(0.45, fract(l.random.w * 23.0)));
          tone = mix(tone, hex(0x7f5341), fresh * step(0.86, fract(l.random.w * 29.0)) * 0.7);
          // Zijnerven en vlekken.
          float vein = abs(fract(l.at.x * 9.0 + abs(l.at.y) * 7.0) - 0.5) * 2.0;
          tone *= (0.78 + 0.3 * mid + 0.22 * (fine - 0.5)) * (0.9 + 0.14 * smoothstep(0.1, 0.5, vein)) * (0.72 + 0.28 * fresh);
          tone = mix(tone, tone * 0.45, smoothstep(0.62, 0.75, cloud(uv, 60.0, 3, float(i) * 7.0)) * 0.6);
          tone = mix(tone, tone * 1.25 + 0.03, 1.0 - smoothstep(0.004, 0.02, abs(l.at.y)));
          c = mix(c, tone, on);
          height = mix(height, 0.08 + 0.12 * float(i) + 0.3 * l.height + 0.015 * (vein - 0.5) + 0.02 * (fine - 0.5), on);
        }
        Bit s = straws(uv, 7.0, 71.0);
        float twig = smoothstep(0.05, 0.3, s.height) * step(fract(s.random.w * 43.0), 0.3);
        c = mix(c, mix(hex(0x43362b), hex(0x75655a), fine), twig);
        height = mix(height, 0.7 + 0.25 * s.height, twig);
        c = mix(c, mix(hex(0x3a4220), hex(0x666f3a), fine), smoothstep(0.6, 0.76, big * 0.5 + mid * 0.5) * 0.5 * (1.0 - twig));
        p.color = c;
        p.height = height;
        p.rough = 0.82 + 0.12 * fine;
        p.ao = 0.4 + 0.6 * smoothstep(0.1, 0.55, height);
      }`,
  },
  /** Speelzand: rul, met kuiltjes, voetstappen en wat fijne ribbeltjes. */
  zand: {
    metres: [2.4, 2.4],
    relief: 0.03,
    cavity: 0.35,
    glsl: /* glsl */`
      ${scatter('dents', /* glsl */`
    float size = 0.3 + 0.32 * r.w;
    float k = length(q * vec2(1.0, 1.4)) / size + 0.12 * sin(atan(q.y, q.x) * 2.0 + r.w * 30.0);
    // 1 is het gewone zand, 2 is de bodem. Rond de kuil ligt een opgeduwd randje.
    h = r.w < 0.3 ? 0.0 : 1.0 + 0.9 * (1.0 - smoothstep(0.0, 1.0, k)) - 0.22 * exp(-pow((k - 1.1) / 0.22, 2.0));`)}
      void paint(vec2 uv, inout Paint p) {
        float big = cloud(uv, 2.5, 4, 1.0), mid = cloud(uv, 11.0, 5, 2.0), lump = cloud(uv, 42.0, 4, 7.0), sand = cloud(uv, 380.0, 2, 3.0);
        float speck = hash(floor(uv * fit(vec2(850.0))));
        vec2 bent = uv + (vec2(cloud(uv, 2.5, 2, 4.0), cloud(uv, 2.5, 2, 5.0)) - 0.5) * 0.06;
        float ripples = (0.5 + 0.5 * sin(6.2831853 * (bent.x * 7.0 + bent.y * 62.0))) * smoothstep(0.42, 0.62, cloud(uv, 3.0, 3, 6.0));
        Bit d = dents(uv, 6.0, 3.0), e = dents(uv, 17.0, 9.0);
        float deep = max(-0.3, d.height - 1.0) * step(0.001, d.height), small = max(-0.3, e.height - 1.0) * step(0.001, e.height) * step(fract(e.random.w * 17.0), 0.6);
        vec3 c = mix(hex(0xa3917a), hex(0xbfae93), 0.25 * big + 0.35 * mid + 0.4 * sand);
        // Losse donkere en lichte korrels.
        c = mix(c, hex(0x77654f), step(0.95, speck) * 0.45);
        c = mix(c, hex(0xd8cfbb), step(speck, 0.05) * 0.45);
        // Onderin een kuil is het zand nog een beetje vochtig.
        p.color = c * (1.0 - 0.05 * max(0.0, deep) - 0.03 * max(0.0, small));
        p.height = 0.5 + 0.2 * (big - 0.5) + 0.2 * (mid - 0.5) + 0.13 * (lump - 0.5) + 0.05 * ripples - 0.25 * deep - 0.11 * small + 0.03 * (sand - 0.5);
        p.rough = 0.95;
      }`,
  },
  /** Schelpenpad: gebroken kokkels op een laag fijn gruis. */
  schelpenpad: {
    metres: [1.6, 1.6],
    relief: 0.014,
    scale: 2,
    cavity: 1,
    glsl: /* glsl */`
      ${SHELLS}
      ${CRUMBS}
      void paint(vec2 uv, inout Paint p) {
        float big = cloud(uv, 3.0, 5, 1.0), sand = cloud(uv, 420.0, 3, 3.0), mid = cloud(uv, 20.0, 4, 2.0);
        Bit b = crumbs(uv, 150.0, 5.0), k = crumbs(uv, 90.0, 25.0);
        vec3 c = mix(hex(0x8f8573), hex(0xb5ab98), sand * 0.6 + b.random.x * 0.4);
        c = mix(c, mix(hex(0xa59a88), hex(0xd3cbbb), k.random.y), smoothstep(0.1, 0.3, k.height) * 0.8);
        float height = 0.1 + 0.08 * mid + 0.1 * b.height + 0.12 * k.height;
        for (int i = 0; i < 4; i++) {
          Bit s = shells(uv, i < 2 ? 62.0 + 9.0 * float(i) : 40.0 - 6.0 * float(i - 2), 3.0 + float(i) * 13.0);
          float on = step(0.001, s.height) * step(fract(s.random.w * 61.0), i < 2 ? 0.85 : 0.5);
          // Wit, beige of blauwgrijs, met banden die met de schelp meegroeiden.
          vec3 tone = mix(hex(0xc9bfae), hex(0xded8cb), s.random.x);
          tone = mix(tone, hex(0x9a9895), step(0.7, s.random.y) * 0.75);
          tone = mix(tone, hex(0xb99a7c), step(0.86, fract(s.random.w * 29.0)) * 0.6);
          tone *= 0.88 + 0.1 * sand + 0.09 * sin(length(s.at + vec2(0.0, 0.2)) * 44.0);
          c = mix(c, tone, on);
          height = mix(height, 0.16 + 0.1 * float(i) + 0.48 * s.height, on);
        }
        // Stof in de kieren, en platgelopen plekken.
        c = mix(c, hex(0x857a67) * (0.8 + 0.4 * sand), smoothstep(0.4, 0.72, big * 0.6 + mid * 0.4) * 0.4);
        p.color = c * (0.7 + 0.3 * smoothstep(0.1, 0.5, height));
        p.height = height;
        p.rough = 0.8 + 0.14 * sand;
      }`,
  },
  /** Rond grind van een halve tot twee centimeter, in lagen. */
  grind: {
    metres: [1.2, 1.2],
    relief: 0.02,
    cavity: 1,
    glsl: /* glsl */`
      ${PEBBLES}
      void paint(vec2 uv, inout Paint p) {
        float sand = cloud(uv, 420.0, 2, 3.0), mid = cloud(uv, 60.0, 3, 2.0);
        vec3 c = hex(0x5f5546) * (0.6 + 0.6 * sand);
        float height = 0.05 + 0.05 * sand, on = 0.0;
        for (int i = 0; i < 4; i++) {
          Bit b = pebbles(uv, i == 0 ? 110.0 : i == 1 ? 78.0 : i == 2 ? 58.0 : 50.0, 3.0 + float(i) * 13.0);
          float level = 0.08 + 0.11 * float(i) + 0.52 * b.height;
          if (b.height <= 0.0 || level < height || (i == 3 && b.random.w < 0.4)) continue;
          vec3 tone = mix(hex(0x877a69), hex(0xaba08d), b.random.x);
          float kind = fract(b.random.w * 83.0);
          tone = kind < 0.22 ? mix(hex(0x5f5d5b), hex(0x7d7b77), b.random.x) : kind < 0.4 ? mix(hex(0x9c7f63), hex(0xb29778), b.random.y) : kind < 0.52 ? hex(0xc9c1b2) : kind < 0.6 ? hex(0x7d5c4c) : tone;
          float band = smoothstep(0.35, 0.65, noise(b.at * vec2(1.5, 5.0) + b.random.w * 60.0, 999.0));
          c = tone * (0.86 + 0.14 * band + 0.18 * (sand - 0.5) + 0.12 * (mid - 0.5));
          height = level; on = 1.0;
        }
        p.color = c * (0.45 + 0.55 * smoothstep(0.05, 0.42, height));
        p.height = height + 0.01 * (sand - 0.5);
        p.rough = mix(0.95, 0.66 + 0.16 * sand, on);
        p.ao = 0.35 + 0.65 * smoothstep(0.05, 0.5, height);
      }`,
  },
  /** Houtsnippers onder een speeltoestel of tussen de struiken. */
  houtsnippers: {
    metres: [1.2, 1.2],
    relief: 0.026,
    cavity: 1,
    glsl: /* glsl */`
      ${CHIPS}
      void paint(vec2 uv, inout Paint p) {
        float fine = cloud(uv, 330.0, 3, 3.0), mid = cloud(uv, 26.0, 4, 2.0);
        vec3 c = mix(hex(0x2f241a), hex(0x54412f), fine);
        float height = 0.05 + 0.1 * fine;
        for (int i = 0; i < 6; i++) {
          Bit b = chips(uv, 30.0 - 2.4 * float(i), 3.0 + float(i) * 13.0);
          if (b.height <= 0.0) continue;
          float level = 0.05 + 0.1 * float(i) + 0.36 * b.height;
          if (level < height) continue;
          vec3 tone = mix(hex(0x786350), hex(0xa08a6d), b.random.x);
          float kind = fract(b.random.w * 83.0);
          tone = kind < 0.25 ? mix(hex(0x4c3a2b), hex(0x6b5542), b.random.y) : kind < 0.42 ? mix(hex(0x857b6e), hex(0x9d9486), b.random.y) : kind < 0.52 ? hex(0xb39d7c) : tone;
          float grain = noise(b.at * vec2(6.0, 70.0) + b.random.w * 90.0, 9999.0);
          c = tone * (0.7 + 0.34 * grain + 0.14 * mid + 0.1 * (fine - 0.5));
          height = level + 0.012 * (grain - 0.5);
        }
        p.color = c * (0.42 + 0.58 * smoothstep(0.08, 0.5, height));
        p.height = height;
        p.rough = 0.86 + 0.08 * fine;
        p.ao = 0.4 + 0.6 * smoothstep(0.05, 0.5, height);
      }`,
  },
} satisfies Record<string, Recipe>;
