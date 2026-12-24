import { scatter, type Recipe } from '../baker';

/** Zaden door elkaar: zonnebloempitten, tarwe en kleine ronde gierst. */
const SEEDS = scatter('seeds', /* glsl */`
    float kind = fract(r.w * 37.0);
    // Halve lengte en breedte in cellen van bijna een centimeter.
    vec2 size = kind < 0.2 ? vec2(0.62, 0.3) : kind < 0.6 ? vec2(0.36, 0.17) : vec2(0.16 + 0.05 * r.x);
    vec2 e = q / size;
    float point = kind < 0.2 ? 1.0 + 0.55 * max(0.0, e.x) : 1.0;
    float k = length(vec2(e.x, e.y * point));
    h = k < 1.0 ? (0.4 + 0.6 * r.w) * (0.45 + 0.55 * sqrt(1.0 - k * k)) : 0.0;`);

/** Kussentjes mos, met een bol dak. */
const CUSHIONS = scatter('cushions', /* glsl */`
    float size = 0.55 + 0.42 * fract(r.w * 13.0);
    float k = length(q * vec2(1.0, 1.0 + 0.3 * r.w)) / size;
    h = k < 1.0 ? (0.45 + 0.55 * r.w) * sqrt(1.0 - k * k) : 0.0;`);

/** Een laag verf of glazuur dat op zichzelf bijna wit is, zodat \`tint\` de kleur geeft. */
const COAT = 'vec3(0.89, 0.885, 0.87)';

export const hard = {
  /** Bloempot van gebakken klei, met kalkuitslag. */
  terracotta: {
    metres: [0.6, 0.6],
    relief: 0.002,
    scale: 0.5,
    glsl: /* glsl */`
      void paint(vec2 uv, inout Paint p) {
        float big = cloud(uv, 7.0, 5, 1.0), mid = cloud(uv, 34.0, 4, 2.0), sand = cloud(uv, 420.0, 2, 3.0);
        // Ringen van het draaien op de schijf.
        float ring = cloud(uv, vec2(1.7, 150.0), 3, 4.0);
        vec3 c = mix(hex(0x8d6250), hex(0xaa7e68), 0.4 * mid + 0.4 * ring + 0.2 * big) * (0.9 + 0.2 * sand);
        float lime = smoothstep(0.4, 0.8, cloud(uv, 12.0, 6, 5.0)) * smoothstep(0.25, 0.65, cloud(uv, 130.0, 3, 8.0));
        c = mix(c, hex(0xbfafa0), lime * 0.45);
        c = mix(c, c * vec3(0.66, 0.68, 0.6), smoothstep(0.4, 0.85, cloud(uv, vec2(14.0, 10.0), 6, 6.0)) * 0.4);
        float chips = dots(uv, 170.0, 0.06, 7.0);
        p.color = mix(c, c * 0.75, chips);
        p.height = 0.5 + 0.4 * (ring - 0.5) + 0.25 * (mid - 0.5) + 0.12 * (sand - 0.5) - 0.25 * chips;
        p.rough = 0.88 + 0.08 * sand;
      }`,
  },
  /** Geglazuurd aardewerk. De tint is de kleur van het glazuur. */
  keramiek: {
    metres: [0.5, 0.5],
    relief: 0.0012,
    scale: 0.5,
    cavity: 0.3,
    glsl: /* glsl */`
      void paint(vec2 uv, inout Paint p) {
        float pool = cloud(uv, vec2(9.0, 5.0), 4, 1.0), wave = cloud(uv, 16.0, 2, 2.0);
        vec3 net = cells(uv * fit(vec2(70.0)) + wave * 1.5, fit(vec2(70.0)), 1.0);
        // Haarfijne barstjes in het glazuur, en speldenprikken.
        float craze = (1.0 - smoothstep(0.0, 0.05, net.y)) * smoothstep(0.45, 0.7, cloud(uv, 6.0, 3, 3.0));
        float pin = dots(uv, 190.0, 0.02, 4.0);
        p.color = ${COAT} * (0.86 + 0.16 * pool) * (1.0 - 0.14 * craze - 0.3 * pin);
        p.height = 0.5 + 0.6 * (wave - 0.5) + 0.2 * (pool - 0.5) - 0.2 * pin;
        p.rough = 0.13 + 0.1 * pool + 0.25 * pin + 0.06 * cloud(uv, 200.0, 2, 5.0);
      }`,
  },
  /** Wandtegels van 15 cm. De tint kleurt het glazuur, niet de voeg. */
  wandtegel: {
    metres: [0.6, 0.6],
    relief: 0.003,
    painted: true,
    cavity: 0.6,
    glsl: /* glsl */`
      void paint(vec2 uv, inout Paint p) {
        vec2 q = uv * 4.0, id = floor(q), f = (fract(q) - 0.5) * 0.15;
        vec4 r = hash4(id + 5.0);
        float edge = roundRect(f, vec2(0.0735) - 0.0003 * r.x, 0.0015);
        float tile = 1.0 - smoothstep(-0.0003, 0.0004, edge), dome = 1.0 - smoothstep(-0.0045, 0.0, edge);
        float wave = cloud(uv, 13.0, 2, r.y * 9.0), sand = cloud(uv, 500.0, 2, 3.0), damp = cloud(uv, 7.0, 4, 6.0);
        vec3 glaze = vec3(0.9, 0.895, 0.88) * (0.97 + 0.03 * r.z + 0.02 * (wave - 0.5));
        vec3 grout = mix(hex(0xb5b0a6), hex(0x8d887d), smoothstep(0.35, 0.75, damp)) * (0.88 + 0.2 * sand);
        p.color = mix(grout, glaze, tile);
        // Geen tegel zit precies recht, dus elke tegel spiegelt net iets anders.
        p.height = mix(0.12 + 0.12 * sand, 0.62 + 0.1 * (wave - 0.5) + dot(f, r.zw - 0.5) * 2.4, dome);
        p.rough = mix(0.92, 0.1 + 0.07 * cloud(uv, 24.0, 4, 8.0), tile);
        p.alpha = tile;
      }`,
  },
  /** Dambord van gezoete steen: roomwit en bruin, tegels van 30 cm. */
  keukenvloer: {
    metres: [1.2, 1.2],
    relief: 0.002,
    glsl: /* glsl */`
      void paint(vec2 uv, inout Paint p) {
        vec2 q = uv * 4.0, id = floor(q), f = (fract(q) - 0.5) * 0.3;
        vec4 r = hash4(id + 5.0);
        float light = mod(id.x + id.y, 2.0);
        float edge = roundRect(f, vec2(0.1484), 0.002) + (cloud(uv, 160.0, 2, 9.0) - 0.5) * 0.0008;
        float tile = 1.0 - smoothstep(-0.0005, 0.0006, edge), dome = 1.0 - smoothstep(-0.004, 0.0, edge);
        // Aderen en wolken in de steen, in elke tegel anders.
        vec2 own = uv + r.xy;
        float cloudy = cloud(own, 9.0, 5, 1.0), grain = cloud(own, 260.0, 3, 2.0);
        float vein = cracks(own, vec2(4.0, 7.0), 0.05, 3.0);
        vec3 cream = mix(hex(0xb8ad97), hex(0xd3cab6), cloudy) * (0.93 + 0.12 * grain), brown = mix(hex(0x5f4f41), hex(0x85715d), cloudy) * (0.88 + 0.22 * grain);
        cream = mix(cream, hex(0x9c8a6e), vein * 0.4);
        brown = mix(brown, hex(0xa3917b), vein * 0.4);
        vec3 c = mix(brown, cream, light) * (0.94 + 0.1 * r.z);
        float pits = dots(own, 85.0, 0.07, 6.0) * tile;
        float walked = cloud(uv, 4.0, 5, 7.0), sand = cloud(uv, 500.0, 2, 8.0);
        c = mix(c, c * vec3(0.8, 0.78, 0.74), smoothstep(-0.02, 0.0, edge) * 0.35 * walked + pits * 0.5);
        p.color = mix(hex(0x7c7365) * (0.75 + 0.35 * sand), c, tile);
        p.height = mix(0.2 + 0.15 * sand, 0.66 + 0.04 * (grain - 0.5) + dot(f, r.zw - 0.5) * 0.9 - 0.2 * pits, dome);
        p.rough = mix(0.94, 0.3 + 0.2 * walked + 0.1 * grain + 0.3 * pits, tile);
      }`,
  },
  /** Glanzend email, zoals op een oud fornuis of een pan. */
  emaille: {
    metres: [0.6, 0.6],
    relief: 0.0008,
    scale: 0.5,
    painted: true,
    cavity: 0.3,
    glsl: /* glsl */`
      void paint(vec2 uv, inout Paint p) {
        float wave = cloud(uv, 11.0, 2, 1.0), peel = cloud(uv, 85.0, 2, 2.0), film = cloud(uv, 9.0, 5, 3.0);
        vec2 ragged = vec2(cloud(uv, 120.0, 2, 4.0), cloud(uv, 120.0, 2, 5.0)) - 0.5;
        vec3 spot = cells(uv * 9.0 + ragged * 0.12, vec2(9.0), 1.0);
        // Een enkel plekje waar het eraf gestoten is.
        float chip = step(spot.z, 0.05) * (1.0 - smoothstep(0.035, 0.05, spot.x));
        p.color = mix(vec3(0.89, 0.885, 0.87) * (0.97 + 0.03 * film), hex(0x3a332f), chip);
        p.height = 0.6 + 0.4 * (wave - 0.5) + 0.12 * (peel - 0.5) - 0.4 * chip;
        p.rough = mix(0.08 + 0.12 * film, 0.8, chip);
        p.alpha = 1.0 - chip;
      }`,
  },
  /** Geborsteld staal. De strepen lopen langs u. */
  metaalGeborsteld: {
    metres: [0.6, 0.6],
    relief: 0.0005,
    grain: 'long',
    metal: 1,
    cavity: 0.2,
    glsl: /* glsl */`
      void paint(vec2 uv, inout Paint p) {
        float brush = cloud(uv, vec2(5.0, 800.0), 3, 1.0), broad = cloud(uv, vec2(2.0, 90.0), 3, 2.0), touched = cloud(uv, 8.0, 5, 3.0);
        p.color = vec3(0.72, 0.715, 0.7) * (0.9 + 0.14 * brush + 0.05 * (broad - 0.5));
        p.height = 0.5 + 0.7 * (brush - 0.5) + 0.2 * (broad - 0.5);
        p.rough = 0.32 + 0.12 * brush + 0.07 * smoothstep(0.3, 0.9, touched);
      }`,
  },
  /** Gietijzer: donker, korrelig van de zandvorm, met roest in de putjes. */
  gietijzer: {
    metres: [0.6, 0.6],
    relief: 0.0022,
    scale: 0.5,
    metal: 0.55,
    glsl: /* glsl */`
      void paint(vec2 uv, inout Paint p) {
        float grit = cloud(uv, 210.0, 3, 1.0), mid = cloud(uv, 30.0, 4, 2.0), big = cloud(uv, 8.0, 5, 3.0);
        vec3 c = mix(hex(0x2f3032), hex(0x47484a), mid * 0.5 + grit * 0.5);
        float rusty = smoothstep(0.52, 0.8, big) * smoothstep(0.65, 0.35, grit);
        c = mix(c, hex(0x5f4030) * (0.8 + 0.4 * mid), rusty * 0.7);
        p.color = c;
        p.height = 0.5 + 0.55 * (grit - 0.5) + 0.3 * (mid - 0.5);
        p.rough = 0.55 + 0.16 * grit + 0.25 * rusty;
      }`,
  },
  /** Verzinkt staal van een emmer of gieter, met de bekende bloemen van zink. */
  zink: {
    metres: [0.6, 0.6],
    relief: 0.0008,
    metal: 0.85,
    cavity: 0.3,
    glsl: /* glsl */`
      void paint(vec2 uv, inout Paint p) {
        vec2 bent = (vec2(cloud(uv, 60.0, 3, 1.0), cloud(uv, 60.0, 3, 2.0)) - 0.5) * 0.9;
        vec3 big = cells(uv * fit(vec2(55.0)) + bent, fit(vec2(55.0)), 1.0), small = cells(uv * fit(vec2(120.0)) + bent + 3.0, fit(vec2(120.0)), 1.0);
        float dull = cloud(uv, 7.0, 6, 4.0), sand = cloud(uv, 500.0, 2, 5.0), dent = cloud(uv, 9.0, 2, 6.0);
        // Elk kristal weerkaatst een andere kant op.
        float facet = big.z * 0.65 + small.z * 0.35;
        vec3 c = mix(vec3(0.59, 0.605, 0.62), vec3(0.71, 0.725, 0.735), facet) * (0.94 + 0.1 * sand);
        float white = smoothstep(0.52, 0.8, dull);
        c = mix(c, vec3(0.66, 0.67, 0.665), white * 0.6);
        c = mix(c, c * vec3(0.72, 0.69, 0.64), smoothstep(0.55, 0.85, cloud(uv, 10.0, 5, 7.0)) * 0.4);
        p.color = c;
        p.height = 0.5 + 0.5 * (dent - 0.5) + 0.06 * facet + 0.06 * (sand - 0.5);
        p.rough = 0.3 + 0.2 * big.z + 0.3 * white;
      }`,
  },
  /** Doorgeroest ijzer, met schilfers. */
  roest: {
    metres: [0.6, 0.6],
    relief: 0.003,
    glsl: /* glsl */`
      void paint(vec2 uv, inout Paint p) {
        float big = cloud(uv, 7.0, 6, 1.0), mid = cloud(uv, 34.0, 4, 2.0), sand = cloud(uv, 380.0, 3, 3.0);
        vec3 c = mix(hex(0x402f28), hex(0x72503d), smoothstep(0.15, 0.8, big * 0.5 + mid * 0.5));
        c = mix(c, hex(0x8f6748), smoothstep(0.45, 0.85, cloud(uv, 26.0, 5, 4.0)) * 0.6) * (0.75 + 0.5 * sand);
        float flake = smoothstep(0.52, 0.56, cloud(uv, 24.0, 4, 5.0)), rim = flake * (1.0 - smoothstep(0.56, 0.62, cloud(uv, 24.0, 4, 5.0)));
        c = mix(c, hex(0x35271f) * (0.8 + 0.4 * sand), flake * 0.45);
        p.color = c + rim * 0.03;
        p.height = 0.35 + 0.2 * (big - 0.5) + 0.25 * (mid - 0.5) + 0.3 * (sand - 0.5) + 0.16 * flake;
        p.rough = 0.92;
      }`,
  },
  /** Brons van een tuinbeeld: bijna zwart, met groen in de diepte en glans waar handen komen. */
  brons: {
    metres: [0.6, 0.6],
    relief: 0.002,
    scale: 0.5,
    metal: 0.7,
    glsl: /* glsl */`
      void paint(vec2 uv, inout Paint p) {
        float big = cloud(uv, 7.0, 5, 1.0), mid = cloud(uv, 40.0, 4, 2.0), sand = cloud(uv, 330.0, 2, 3.0);
        float streak = cloud(uv, vec2(38.0, 5.0), 4, 4.0);
        vec3 c = mix(hex(0x3f3529), hex(0x6b5638), smoothstep(0.2, 0.85, big * 0.35 + mid * 0.65) * 0.7) * (0.9 + 0.2 * sand);
        // Kopergroen zit het meest in de putjes.
        float green = smoothstep(0.4, 0.85, streak * 0.55 + big * 0.25 + (0.5 - mid) * 0.4 + (sand - 0.5) * 0.3 + 0.08);
        c = mix(c, mix(hex(0x50635a), hex(0x74887d), sand), green * 0.42);
        p.color = c;
        p.height = 0.5 + 0.4 * (mid - 0.5) + 0.25 * (big - 0.5) + 0.1 * (sand - 0.5);
        p.rough = 0.36 + 0.14 * mid + 0.4 * green;
      }`,
  },
  /** Gemoffeld of geverfd metaal. Een heel enkel krasje laat roest zien. */
  verfMetaal: {
    metres: [0.6, 0.6],
    relief: 0.0008,
    scale: 0.5,
    painted: true,
    cavity: 0.3,
    glsl: /* glsl */`
      void paint(vec2 uv, inout Paint p) {
        float peel = cloud(uv, 170.0, 2, 1.0), dust = cloud(uv, 11.0, 5, 2.0), wave = cloud(uv, 9.0, 2, 3.0);
        vec2 ragged = vec2(cloud(uv, 110.0, 3, 4.0), cloud(uv, 110.0, 3, 5.0)) - 0.5;
        vec3 spot = cells(uv * 13.0 + ragged * 0.2, vec2(13.0), 1.0);
        float size = 0.03 + 0.05 * fract(spot.z * 90.0);
        float chip = step(spot.z, 0.06) * (1.0 - smoothstep(size, size + 0.015, spot.x)), halo = step(spot.z, 0.06) * (1.0 - smoothstep(size, size + 0.1, spot.x));
        vec3 c = ${COAT} * (0.95 + 0.04 * peel) * mix(vec3(1.0), vec3(0.88, 0.87, 0.83), smoothstep(0.3, 0.9, dust) * 0.45);
        p.color = mix(mix(c, hex(0x9c7355), halo * 0.35), hex(0x5e3d2b), chip);
        p.height = 0.55 + 0.35 * (peel - 0.5) + 0.3 * (wave - 0.5) - 0.35 * chip;
        p.rough = mix(0.36 + 0.12 * peel + 0.08 * smoothstep(0.3, 0.9, dust), 0.9, chip);
        p.alpha = 1.0 - chip;
      }`,
  },
  /** Golfkarton. De golven lopen langs v en schijnen er vaag doorheen. */
  karton: {
    metres: [0.7, 0.7],
    relief: 0.0012,
    glsl: /* glsl */`
      void paint(vec2 uv, inout Paint p) {
        float flute = 0.5 + 0.5 * sin(uv.x * 6.2831853 * 100.0 + 2.0 * cloud(uv, 3.0, 2, 1.0));
        float pulp = cloud(uv, vec2(130.0, 300.0), 4, 2.0), big = cloud(uv, 5.0, 5, 3.0), dent = cloud(uv, 8.0, 3, 4.0);
        float specks = dots(uv, 130.0, 0.12, 5.0), fibre = smoothstep(0.78, 0.92, ridged(uv * fit(vec2(90.0, 50.0)), fit(vec2(90.0, 50.0)), 2));
        vec3 c = mix(hex(0xa08564), hex(0xb89d7a), 0.5 * pulp + 0.3 * big + 0.1 * flute);
        c = mix(c, hex(0x7d6548), specks * 0.4);
        p.color = c * (1.0 + 0.05 * fibre);
        p.height = 0.5 + 0.22 * (flute - 0.5) + 0.12 * (pulp - 0.5) + 0.7 * (dent - 0.5);
        p.rough = 0.9 + 0.06 * pulp;
      }`,
  },
  /** De crèmekleurige verf op een bord, met heel licht de nerf van het hout erdoorheen. */
  perkament: {
    metres: [1, 1],
    relief: 0.0008,
    cavity: 0.3,
    glsl: /* glsl */`
      void paint(vec2 uv, inout Paint p) {
        float grain = cloud(uv, vec2(4.0, 260.0), 4, 1.0), brush = cloud(uv, vec2(9.0, 420.0), 2, 2.0), stain = cloud(uv, 5.0, 5, 3.0);
        vec3 c = hex(0xf2ebe0) * (0.965 + 0.03 * grain + 0.03 * brush);
        p.color = mix(c, c * vec3(0.965, 0.95, 0.915), smoothstep(0.3, 0.9, stain) * 0.7);
        p.height = 0.5 + 0.5 * (grain - 0.5) + 0.3 * (brush - 0.5);
        p.rough = 0.72 + 0.12 * brush;
      }`,
  },
  /** Vogelvoer. */
  zaad: {
    metres: [0.3, 0.3],
    relief: 0.006,
    cavity: 1,
    glsl: /* glsl */`
      ${SEEDS}
      void paint(vec2 uv, inout Paint p) {
        vec3 c = hex(0x4f3e28);
        float height = 0.05, husk = cloud(uv, 900.0, 2, 1.0);
        for (int i = 0; i < 7; i++) {
          Bit s = seeds(uv, 125.0 - 5.0 * float(i), 3.0 + float(i) * 13.0);
          float level = 0.06 + 0.075 * float(i) + 0.42 * s.height;
          if (s.height <= 0.0 || level < height) continue;
          float kind = fract(s.random.w * 37.0);
          // Zwart-witte pitten, blonde tarwe, gele en rode gierst.
          float stripe = smoothstep(0.3, 0.6, 0.5 + 0.5 * sin(s.at.y * 55.0 + s.random.x * 6.0));
          vec3 wheat = mix(hex(0x9b7747), hex(0xbf9e6c), s.random.x) * (1.0 - 0.4 * (1.0 - smoothstep(0.0, 0.035, abs(s.at.y))));
          vec3 millet = mix(hex(0xb8964f), s.random.y > 0.7 ? hex(0x8f5335) : hex(0xcdb67f), s.random.x);
          c = kind < 0.2 ? mix(hex(0x2b2826), hex(0xb3aa9a), stripe * 0.7) : kind < 0.6 ? wheat : millet;
          c *= 0.85 + 0.25 * husk;
          height = level;
        }
        p.color = c * (0.45 + 0.55 * smoothstep(0.05, 0.5, height));
        p.height = height;
        p.rough = 0.6 + 0.2 * husk;
      }`,
  },
  /** Kussentjesmos. */
  mos: {
    metres: [0.8, 0.8],
    relief: 0.02,
    fuzz: 1,
    cavity: 1,
    glsl: /* glsl */`
      ${CUSHIONS}
      void paint(vec2 uv, inout Paint p) {
        float fine = cloud(uv, 420.0, 3, 3.0), mid = cloud(uv, 40.0, 4, 2.0), big = cloud(uv, 5.0, 5, 1.0);
        float height = 0.06 + 0.1 * mid, tone = 0.2;
        for (int i = 0; i < 3; i++) {
          Bit b = cushions(uv, 13.0 + 9.0 * float(i), 3.0 + float(i) * 13.0);
          float level = 0.08 + 0.66 * b.height - 0.07 * float(i);
          if (b.height > 0.0 && level > height) { height = level; tone = 0.35 + 0.5 * b.random.x; }
        }
        // Duizenden kleine sterretjes.
        vec3 star = cells(uv * fit(vec2(330.0)) + (fine - 0.5), fit(vec2(330.0)), 1.0);
        float tip = 1.0 - smoothstep(0.0, 0.6, star.x);
        vec3 c = mix(hex(0x2f3a1a), hex(0x67713a), clamp(0.2 + 0.4 * tone + 0.45 * (tip - 0.3) + 0.25 * (height - 0.4), 0.0, 1.0));
        c = mix(c, hex(0x7d7546), smoothstep(0.55, 0.85, big) * 0.45 * tip);
        p.color = c * (0.55 + 0.45 * smoothstep(0.08, 0.5, height));
        p.height = height + 0.1 * tip * (0.5 + star.z) + 0.05 * (fine - 0.5);
        p.rough = 0.95;
        p.ao = 0.4 + 0.6 * smoothstep(0.05, 0.5, height);
      }`,
  },
  /**
   * Eén blad per plaatje: u van 0 tot 1 over de breedte (de hoofdnerf zit op 0.5) en v van steel naar punt.
   * Bijna wit, dus de tint geeft de kleur. Herhaalt ook netjes, voor losse stukken blad.
   */
  blad: {
    metres: [1, 1],
    relief: 0.02,
    scale: 0.5,
    glsl: /* glsl */`
      void paint(vec2 uv, inout Paint p) {
        float x = uv.x - 0.5 + 0.012 * sin(uv.y * 6.2831853), side = abs(x);
        // Zijnerven gaan schuin omhoog en buigen naar de punt toe.
        float rib = (uv.y - side * 0.62 - 0.25 * side * side) * 9.0 + (x < 0.0 ? 0.42 : 0.0);
        float at = abs(fract(rib) - 0.5) * 2.0;
        float vein = smoothstep(0.93 + 0.04 * side, 1.0, at) * smoothstep(0.5, 0.42, side);
        float bulge = sqrt(max(0.0, 1.0 - at * at));
        float main = 1.0 - smoothstep(0.006, 0.02 * (1.25 - uv.y * 0.6), side);
        // Het fijne net tussen de nerven.
        vec3 mesh = cells(uv * 34.0, vec2(34.0), 0.9);
        float net = 1.0 - smoothstep(0.0, 0.14, mesh.y);
        float mottle = cloud(uv, 7.0, 5, 1.0), skin = cloud(uv, 130.0, 2, 2.0);
        vec3 c = vec3(0.76, 0.775, 0.72) * (0.86 + 0.2 * mottle + 0.06 * (skin - 0.5)) * (0.9 + 0.12 * bulge);
        c = mix(c, vec3(0.93, 0.93, 0.8), clamp(net * 0.14 + vein * 0.55 + main * 0.8, 0.0, 1.0));
        // Een bruin randje of een vlekje van een beestje.
        c = mix(c, vec3(0.6, 0.5, 0.36), dots(uv, 11.0, 0.1, 4.0) * 0.5);
        p.color = c;
        p.height = 0.34 + 0.4 * bulge * smoothstep(0.0, 0.1, side) - 0.12 * main - 0.018 * net + 0.02 * (skin - 0.5);
        p.rough = 0.42 + 0.12 * mottle + 0.1 * skin + 0.12 * vein;
      }`,
  },
  /** Kaarsvet: melkachtig, met gestolde druipers langs v. */
  kaarsvet: {
    metres: [0.3, 0.3],
    relief: 0.003,
    scale: 0.25,
    cavity: 0.3,
    glsl: /* glsl */`
      void paint(vec2 uv, inout Paint p) {
        float drip = cloud(uv, vec2(50.0, 7.0), 2, 1.0), soft = cloud(uv, 24.0, 3, 2.0);
        p.color = mix(hex(0xe2d8c2), hex(0xece5d5), drip * 0.6 + soft * 0.4);
        p.height = 0.3 + 0.55 * smoothstep(0.45, 0.8, drip) + 0.15 * soft;
        p.rough = 0.36 + 0.16 * soft;
      }`,
  },
} satisfies Record<string, Recipe>;
