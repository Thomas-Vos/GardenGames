import { glsl, type Recipe } from '../baker';

/** Eén laag stenen met de voeg erboven, en een halve steen met zijn voeg (waalformaat), in meters. */
const LAYER = 0.0625;
const HALF = 0.105;

interface Brick {
  joint: string;
  /** Vier kleuren stenen door elkaar, van donker naar licht. */
  tones: readonly [string, string, string, string];
  /** Hoe rimpelig de steen is. Een handgevormde steen heeft plooien, een geperste is vlak. */
  folds?: number;
  /** Hoeveel de kleur binnen één steen verloopt, van de oven. */
  burnt?: number;
  /** Kopse stenen ertussen, zoals in wildverband. Anders ligt elke laag een halve steen op. */
  wild?: boolean;
  rough?: number;
  /** Laatste stukje GLSL, met alles van hieronder. */
  extra?: string;
}

/** Metselwerk van 1,68 bij 1 meter: zestien lagen met ruim honderd verschillende stenen. */
const bricks = ({ joint, tones, folds = 1, burnt = 1, wild = false, rough = 0.86, extra = '' }: Brick): Recipe => ({
  metres: [1.68, 1],
  relief: 0.014,
  scale: 2,
  glsl: /* glsl */`
    /** Zoekt de steen op: x is de plek vanaf het midden in halve stenen, y de halve breedte, z het nummer in de laag. */
    vec3 stoneAt(float x, float row) {
      ${wild ? /* glsl */`
      float at = mod(x + floor(hash(vec2(row, 77.0)) * 8.0) + 0.5 * mod(row, 2.0), 16.0), start = 0.0;
      int one = int(hash(vec2(row, 5.0)) * 9.0), two = int(hash(vec2(row, 9.0)) * 9.0);
      if (one == two) two = (one + 4) % 9;
      for (int i = 0; i < 9; i++) {
        float wide = i == one || i == two ? 1.0 : 2.0;
        if (at < start + wide || i == 8) return vec3(at - start - wide * 0.5, wide * 0.5, float(i));
        start += wide;
      }
      return vec3(0.0);` : /* glsl */`
      float at = mod(x + mod(row, 2.0), 16.0);
      return vec3(mod(at, 2.0) - 1.0, 1.0, floor(at / 2.0));`}
    }
    void paint(vec2 uv, inout Paint p) {
      // Geen laag ligt kaarsrecht.
      vec2 m = uv * METRES + (vec2(cloud(uv, 5.0, 2, 3.0), cloud(uv, 5.0, 2, 47.0)) - 0.5) * 0.007;
      float row = mod(floor(m.y / ${glsl(LAYER)}), 16.0);
      vec3 at = stoneAt(m.x / ${glsl(HALF)}, row);
      vec2 id = vec2(at.z, row);
      vec4 r = hash4(id + 3.0), s = hash4(id + 40.0);
      vec2 f = vec2(at.x * ${glsl(HALF)}, (fract(m.y / ${glsl(LAYER)}) - 0.5) * ${glsl(LAYER)});
      // Elke steen is net iets anders van maat en ligt een beetje scheef.
      f = turn((s.x - 0.5) * 0.016) * f + (s.yz - 0.5) * 0.0016;
      vec2 halfSize = vec2(at.y * ${glsl(HALF)} - 0.0055, ${glsl(LAYER / 2 - 0.0053)}) - r.xy * 0.0014;
      float crumble = cloud(uv, 85.0, 3, 9.0);
      float edge = roundRect(f, halfSize, 0.005) + (crumble - 0.5) * 0.0055 + (cloud(uv, 420.0, 2, 5.0) - 0.5) * 0.0016;
      float stone = 1.0 - smoothstep(-0.0009, 0.0009, edge);
      float dome = 1.0 - smoothstep(-0.0065, 0.0004, edge);

      // De huid van de steen: plooien van het vormen, zandkorrels en gaatjes.
      float fold = ridged(uv * fit(vec2(26.0, 70.0)) + cloud(uv, 30.0, 2, 60.0) * 1.4 + s.w * 40.0, fit(vec2(26.0, 70.0)), 3);
      float lumpy = cloud(uv, vec2(45.0, 80.0), 3, r.w * 50.0);
      float grain = cloud(uv, 700.0, 2, 1.0);
      float pits = dots(uv, 210.0, 0.3, 4.0) + dots(uv, 90.0, 0.12, 14.0);
      float crease = smoothstep(0.64, 0.98, fold) * ${glsl(folds)} * (0.35 + 0.65 * r.z);

      float pick = r.x * 3.0;
      vec3 tone = mix(mix(${tones[0]}, ${tones[1]}, smoothstep(0.0, 0.8, pick)), mix(${tones[2]}, ${tones[3]}, smoothstep(2.1, 3.0, pick)), smoothstep(0.9, 1.7, pick));
      tone = grade(tone, 0.85 + 0.3 * r.y, 0.93 + 0.14 * s.x);
      // Uit de oven: de ene kant is donkerder dan de andere, en sommige stenen zijn bijna zwart gesinterd.
      float heat = smoothstep(0.3, 0.75, cloud(uv, vec2(9.0, 14.0), 3, r.z * 90.0) + (s.y - 0.5) * 0.5);
      tone = mix(tone, tone * vec3(0.66, 0.62, 0.66), heat * ${glsl(0.55 * burnt)} * smoothstep(0.35, 0.8, s.z));
      tone *= 0.9 + 0.2 * lumpy + (grain - 0.5) * 0.26;
      tone = mix(tone, tone * 0.62, clamp(crease * 0.45 + pits * 0.5, 0.0, 1.0));

      float sand = cloud(uv, 480.0, 3, 21.0);
      vec3 mortar = ${joint} * (0.74 + 0.36 * sand + 0.2 * cloud(uv, 14.0, 3, 31.0));
      mortar = mix(mortar, mortar * vec3(0.5, 0.52, 0.46), smoothstep(0.56, 0.8, cloud(uv, 7.0, 3, 71.0)) * 0.6);
      // Een restje specie dat op de rand van de steen bleef zitten.
      float smear = smoothstep(0.6, 0.82, cloud(uv, 55.0, 3, 81.0)) * smoothstep(-0.008, 0.0, edge);
      p.color = mix(mortar, mix(tone, mortar, smear * 0.6), stone);
      p.height = mix(0.16 + sand * 0.14 + 0.1 * crumble, 0.62 + 0.12 * r.w + (lumpy - 0.5) * 0.16 + (grain - 0.5) * 0.05 - crease * 0.14 - pits * 0.1, dome);
      p.height += dot(f, (s.zw - 0.5) * vec2(1.6, 3.0)) * stone;
      p.rough = mix(0.95, ${glsl(rough)} + 0.1 * (grain - 0.5) - heat * 0.08, stone);
      ${extra}
      // Kalk die uit de muur komt, en vuil dat de regen meeneemt.
      float bloom = smoothstep(0.55, 0.85, cloud(uv, 4.0, 4, 11.0)) * (0.5 + 0.5 * lumpy);
      p.color = mix(p.color, vec3(0.74, 0.72, 0.68), bloom * 0.14);
      p.color *= 1.0 - 0.1 * smoothstep(0.45, 0.9, cloud(uv, vec2(6.0, 3.0), 4, 91.0));
    }`,
});

/** Kalkverf over de muur: vult de voegen en slijt van de randen af. */
const whitewash = /* glsl */`
      float worn = smoothstep(0.66, 0.8, cloud(uv, 34.0, 4, 101.0) * 0.6 + cloud(uv, 5.0, 3, 111.0) * 0.4 + smoothstep(-0.007, 0.0, edge) * stone * 0.09);
      vec3 lime = vec3(0.86, 0.85, 0.815) * (0.94 + 0.08 * crumble) * (0.97 + 0.05 * s.x);
      lime = mix(lime, vec3(0.6, 0.59, 0.52), smoothstep(0.45, 0.9, cloud(uv, vec2(9.0, 3.0), 4, 121.0)) * 0.3 + (1.0 - dome) * 0.16);
      p.color = mix(lime, p.color, worn * 0.72);
      p.height = mix(mix(p.height, 0.66, 0.3), p.height, worn);
      p.rough = mix(0.9, p.rough, worn);`;

/** Groene aanslag, voor steen dat buiten ligt. */
const ALGAE = 'vec3(0.29, 0.31, 0.17)';

export const masonry = {
  /** Metselwerk. In meters 1,68 bij 1, dus uv in meters geeft vanzelf stenen op ware grootte. */
  baksteenRood: bricks({ joint: 'hex(0x9c968b)', tones: ['hex(0x59403a)', 'hex(0x784f42)', 'hex(0x875b4b)', 'hex(0x9b7463)'], wild: true }),
  baksteenGeel: bricks({ joint: 'hex(0x9a9484)', tones: ['hex(0x85735a)', 'hex(0xa39071)', 'hex(0xb19f81)', 'hex(0xc0b196)'], wild: true, burnt: 0.7 }),
  baksteenGrijs: bricks({ joint: 'hex(0x8d8a83)', tones: ['hex(0x5f5c57)', 'hex(0x7d7972)', 'hex(0x8e8a82)', 'hex(0xa29d93)'], burnt: 0.6 }),
  /** Blauwgrijs geglazuurd: gladder dan de andere. */
  baksteenAntraciet: bricks({ joint: 'hex(0x646668)', tones: ['hex(0x3f474e)', 'hex(0x4f5a64)', 'hex(0x5b6771)', 'hex(0x6b7680)'], folds: 0.5, burnt: 0.5, rough: 0.6 }),
  baksteenWit: bricks({ joint: 'hex(0x9c968b)', tones: ['hex(0x6b4a40)', 'hex(0x865a4a)', 'hex(0x94664f)', 'hex(0xa47a63)'], extra: whitewash }),
  /** Grijze betonnen metselsteen: strak, met grove korrels. */
  betonsteen: bricks({
    joint: 'hex(0x7f7d78)', tones: ['hex(0x787570)', 'hex(0x86837d)', 'hex(0x928f88)', 'hex(0x9d9992)'], folds: 0, burnt: 0,
    extra: /* glsl */`
      float stones = dots(uv, 160.0, 0.5, 131.0) * stone;
      p.color = mix(p.color, vec3(0.42, 0.41, 0.39) + (hash3(floor(uv * fit(vec2(160.0)) + 131.0)) - 0.5) * 0.22, stones * 0.6);`,
  }),

  /** Gestort beton. */
  beton: {
    metres: [1.8, 1.8],
    relief: 0.006,
    glsl: /* glsl */`
      void paint(vec2 uv, inout Paint p) {
        float big = cloud(uv, 2.2, 6, 1.0), mid = cloud(uv, 14.0, 5, 2.0), sand = cloud(uv, 420.0, 2, 3.0);
        vec3 c = mix(vec3(0.53, 0.52, 0.5), vec3(0.62, 0.61, 0.585), smoothstep(0.25, 0.75, big * 0.5 + mid * 0.5));
        c *= 0.93 + 0.14 * sand;
        // Luchtbelletjes tegen de bekisting, en korrels die eruit slijten.
        float holes = max(dots(uv, 45.0, 0.05, 5.0), max(dots(uv, 110.0, 0.12, 6.0), dots(uv, 230.0, 0.2, 7.0)));
        float stones = dots(uv, 190.0, 0.5, 13.0);
        c *= 1.0 + 0.16 * stones * (hash(floor(uv * fit(vec2(190.0)) + 13.0)) - 0.6);
        float crack = cracks(uv, vec2(1.7), 0.012, 8.0);
        // Water trekt erin en laat kringen achter.
        float wet = cloud(uv, vec2(5.0, 3.5), 6, 10.0);
        c = mix(c, c * vec3(0.74, 0.745, 0.72), smoothstep(0.42, 0.75, wet) * 0.42);
        c = mix(c, vec3(0.72, 0.71, 0.68), smoothstep(0.03, 0.0, abs(wet - 0.45)) * 0.16);
        p.color = mix(c, c * 0.5, clamp(holes * 0.5 + crack * 0.7, 0.0, 1.0));
        p.height = 0.6 + 0.2 * (big - 0.5) + 0.2 * (mid - 0.5) + 0.12 * (sand - 0.5) - holes * 0.25 - crack * 0.25;
        p.rough = 0.88 + 0.08 * sand - smoothstep(0.46, 0.7, wet) * 0.1;
      }`,
  },
  /** Ruwe kalkpleister op een buitenmuur. Met een tint wordt het geverfd. */
  pleister: {
    metres: [1.8, 1.8],
    relief: 0.006,
    painted: true,
    glsl: /* glsl */`
      void paint(vec2 uv, inout Paint p) {
        float big = cloud(uv, 2.2, 5, 1.0);
        // Halen van de spaan: vlakken die elkaar overlappen.
        vec2 bent = uv + (vec2(cloud(uv, 5.0, 2, 4.0), cloud(uv, 5.0, 2, 5.0)) - 0.5) * 0.08;
        float trowel = noise(bent * vec2(11.0, 16.0), vec2(11.0, 16.0));
        float grit = cloud(uv, 150.0, 4, 2.0), sand = cloud(uv, 480.0, 2, 3.0);
        float bump = smoothstep(0.42, 0.72, grit);
        vec3 c = vec3(0.87, 0.855, 0.825) * (0.92 + 0.05 * sand + 0.05 * bump);
        // Stof en regen in de putjes.
        float dirt = smoothstep(0.35, 0.8, cloud(uv, vec2(6.0, 4.0), 6, 7.0)) * (1.0 - 0.6 * bump);
        c = mix(c, c * vec3(0.76, 0.745, 0.69), dirt * 0.5);
        float crack = cracks(uv, vec2(1.2), 0.008, 8.0);
        p.color = mix(c, c * 0.6, crack * 0.6);
        p.height = 0.35 + 0.25 * (big - 0.5) + 0.3 * bump + 0.14 * sand + 0.3 * (trowel - 0.5) - 0.2 * crack;
        p.rough = 0.93;
        p.alpha = 1.0 - 0.2 * dirt;
      }`,
  },
  /** Glad gestuukte binnenmuur. */
  stucwerk: {
    metres: [2, 2],
    relief: 0.002,
    glsl: /* glsl */`
      void paint(vec2 uv, inout Paint p) {
        vec2 bent = uv + (vec2(cloud(uv, 3.0, 2, 4.0), cloud(uv, 3.0, 2, 5.0)) - 0.5) * 0.12;
        float sweep = noise(bent * vec2(10.0, 7.0), vec2(10.0, 7.0));
        float roller = cloud(uv, 330.0, 3, 2.0);
        p.color = vec3(0.905, 0.9, 0.885) * (0.975 + 0.02 * sweep + 0.02 * cloud(uv, 2.0, 4, 1.0));
        p.height = 0.5 + 0.5 * (sweep - 0.5) + 0.22 * (roller - 0.5);
        p.rough = 0.82 + 0.08 * roller - 0.05 * sweep;
      }`,
    cavity: 0.2,
  },
  /** Verweerde natuursteen van een oud beeld, met korstmos. */
  natuursteen: {
    metres: [0.8, 0.8],
    relief: 0.009,
    glsl: /* glsl */`
      void paint(vec2 uv, inout Paint p) {
        float big = cloud(uv, 5.0, 5, 1.0), mid = cloud(uv, 28.0, 4, 2.0), sand = cloud(uv, 620.0, 2, 3.0);
        float holes = smoothstep(0.6, 0.78, cloud(uv, 60.0, 3, 5.0)) * smoothstep(0.3, 0.7, big);
        vec3 c = mix(vec3(0.52, 0.49, 0.43), vec3(0.7, 0.67, 0.59), smoothstep(0.25, 0.75, mid * 0.6 + big * 0.4)) * (0.86 + 0.24 * sand);
        // Zwarte korst waar de regen niet komt.
        float crust = smoothstep(0.35, 0.85, cloud(uv, 11.0, 6, 6.0));
        c = mix(c, vec3(0.33, 0.325, 0.3) * (0.8 + 0.4 * sand), crust * 0.42);
        c = mix(c, ${ALGAE} * (0.8 + 0.5 * mid), smoothstep(0.55, 0.8, cloud(uv, 9.0, 4, 16.0)) * 0.4);
        // Korstmos groeit in ronde plekken met een gekartelde rand.
        vec2 bent = uv * 12.0 + (vec2(cloud(uv, 70.0, 3, 8.0), cloud(uv, 70.0, 3, 9.0)) - 0.5) * 0.55;
        vec3 spot = cells(bent, vec2(12.0), 0.9);
        float size = 0.1 + 0.3 * fract(spot.z * 17.0);
        float lichen = step(spot.z, 0.42) * (1.0 - smoothstep(size - 0.05, size, spot.x));
        float rim = lichen * smoothstep(size - 0.16, size - 0.04, spot.x);
        vec3 crusty = spot.z < 0.03 ? vec3(0.62, 0.5, 0.27) : mix(vec3(0.63, 0.65, 0.56), vec3(0.75, 0.75, 0.68), rim);
        c = mix(c, crusty * (0.8 + 0.3 * sand), lichen * 0.8);
        p.color = mix(c, c * 0.5, holes * 0.7);
        p.height = 0.55 + 0.3 * (big - 0.5) + 0.28 * (mid - 0.5) + 0.12 * (sand - 0.5) - 0.35 * holes + 0.08 * lichen * (0.6 + rim);
        p.rough = 0.92 - 0.06 * crust;
      }`,
  },
  /** Belgisch hardsteen voor dorpels en vensterbanken: blauwgrijs, met witte fossielen. */
  hardsteen: {
    metres: [0.8, 0.8],
    relief: 0.0016,
    glsl: /* glsl */`
      void paint(vec2 uv, inout Paint p) {
        float big = cloud(uv, 4.0, 5, 1.0), sand = cloud(uv, 640.0, 2, 3.0), mid = cloud(uv, 34.0, 4, 2.0);
        vec3 c = mix(vec3(0.36, 0.375, 0.39), vec3(0.47, 0.485, 0.495), big * 0.6 + mid * 0.4) * (0.92 + 0.16 * sand);
        // Stukjes schelp en zeelelie: kleine, lichte boogjes.
        float shells = 0.0;
        for (int i = 0; i < 3; i++) {
          vec2 n = fit(vec2(55.0 + 38.0 * float(i))), q = uv * n + float(i) * 7.3;
          vec4 r = hash4(wrap(floor(q), n) + float(i) * 91.0);
          vec2 f = turn(r.z * 6.28) * (fract(q) - 0.35 - 0.3 * r.xy);
          float bow = abs(length(f * vec2(1.0, 1.0 + r.w)) - 0.12 - 0.12 * r.x);
          shells = max(shells, step(r.w, 0.3) * (1.0 - smoothstep(0.02, 0.07, bow)) * smoothstep(-0.05, 0.08, f.x));
        }
        shells = max(shells, dots(uv, 190.0, 0.1, 6.0) * 0.6);
        c = mix(c, vec3(0.66, 0.67, 0.67), shells * 0.42);
        c = mix(c, c * 0.8, smoothstep(0.4, 0.75, cloud(uv, 7.0, 6, 12.0)) * 0.5);
        c = mix(c, ${ALGAE}, smoothstep(0.5, 0.9, cloud(uv, 10.0, 6, 13.0)) * 0.2);
        p.color = c;
        // Fijn gefrijnd: smalle, evenwijdige groefjes van de beitel.
        float chisel = 0.5 + 0.5 * sin(uv.x * 6.2831853 * 110.0 + mid * 2.0);
        p.height = 0.5 + 0.22 * (big - 0.5) + 0.2 * (sand - 0.5) + 0.35 * (chisel - 0.5) * (0.35 + mid) - 0.1 * shells;
        p.rough = 0.66 + 0.14 * sand + 0.1 * (big - 0.5);
      }`,
  },
  /** Veldkei: gespikkeld graniet, rondgeslepen. */
  kei: {
    metres: [0.7, 0.7],
    relief: 0.012,
    glsl: /* glsl */`
      void paint(vec2 uv, inout Paint p) {
        float big = cloud(uv, 4.0, 4, 1.0), mid = cloud(uv, 22.0, 4, 2.0), sand = cloud(uv, 700.0, 2, 3.0);
        vec3 crystal = cells(uv * fit(vec2(340.0)), fit(vec2(340.0)), 0.95), coarse = cells(uv * fit(vec2(190.0)) + 0.5, fit(vec2(190.0)), 0.95);
        vec3 c = mix(vec3(0.45, 0.43, 0.4), vec3(0.54, 0.52, 0.48), smoothstep(0.25, 0.75, big));
        c = mix(c, vec3(0.66, 0.63, 0.58), step(0.72, crystal.z) * 0.5);
        c = mix(c, vec3(0.2, 0.195, 0.19), step(crystal.z, 0.14) * 0.5);
        c = mix(c, vec3(0.58, 0.47, 0.41), step(0.8, coarse.z) * 0.35);
        c *= 0.88 + 0.2 * mid + 0.08 * sand;
        // Een ader van kwarts, vuil in de deuken en wat korstmos.
        c = mix(c, vec3(0.7, 0.68, 0.64), cracks(uv, vec2(3.0, 2.0), 0.05, 5.0) * 0.4);
        float dent = smoothstep(0.52, 0.76, cloud(uv, 13.0, 4, 7.0));
        c = mix(c, vec3(0.28, 0.27, 0.22), dent * 0.26);
        float lichen = smoothstep(0.66, 0.7, cloud(uv, 15.0, 6, 8.0)) * smoothstep(0.3, 0.5, cloud(uv, 160.0, 2, 9.0));
        c = mix(c, vec3(0.6, 0.61, 0.53) * (0.8 + 0.4 * sand), lichen * 0.5);
        p.color = c;
        p.height = 0.55 + 0.5 * (big - 0.5) + 0.32 * (mid - 0.5) + 0.05 * (crystal.y - 0.3) + 0.05 * (sand - 0.5) - 0.12 * dent + 0.03 * lichen;
        p.rough = 0.84 + 0.1 * sand - 0.12 * step(0.72, crystal.z) + 0.06 * lichen;
      }`,
  },
  /** Gebakken straatklinkers in keperverband, van 20 bij 10 cm, met zand en mos in de voegen. */
  klinkers: {
    metres: [1.6, 1.6],
    relief: 0.016,
    scale: 2,
    glsl: /* glsl */`
      void paint(vec2 uv, inout Paint p) {
        vec2 m = uv * 16.0 + (vec2(cloud(uv, 3.0, 2, 3.0), cloud(uv, 3.0, 2, 47.0)) - 0.5) * 0.12;
        vec2 cell = floor(m);
        // Om en om een liggende en een staande steen van twee vakjes.
        float turnOf = mod(cell.x - cell.y, 4.0);
        bool lies = turnOf < 1.5;
        vec2 first = lies ? cell - vec2(turnOf, 0.0) : cell - vec2(0.0, 3.0 - turnOf);
        vec2 f = (m - first - (lies ? vec2(1.0, 0.5) : vec2(0.5, 1.0))) * 0.1;
        if (!lies) f = vec2(f.y, -f.x);
        vec2 id = wrap(first, vec2(16.0));
        vec4 r = hash4(id + 3.0), s = hash4(id + 60.0);
        f = turn((s.x - 0.5) * 0.03) * f + (s.yz - 0.5) * 0.002;
        float crumble = cloud(uv, 70.0, 3, 9.0), grain = cloud(uv, 650.0, 2, 1.0), lumpy = cloud(uv, 38.0, 4, r.w * 50.0);
        float edge = roundRect(f, vec2(0.0965, 0.0465) - r.xy * 0.0012, 0.004) + (crumble - 0.5) * 0.004 + (cloud(uv, 380.0, 2, 5.0) - 0.5) * 0.0014;
        float stone = 1.0 - smoothstep(-0.0008, 0.0008, edge), dome = 1.0 - smoothstep(-0.009, 0.0, edge);
        float chips = smoothstep(0.66, 0.8, cloud(uv, 48.0, 3, 15.0)) * smoothstep(-0.02, -0.002, edge);
        float pits = dots(uv, 170.0, 0.25, 4.0);
        vec3 tone = mix(vec3(0.345, 0.25, 0.225), vec3(0.475, 0.345, 0.3), smoothstep(0.0, 0.7, r.x));
        tone = mix(tone, vec3(0.53, 0.415, 0.35), smoothstep(0.8, 1.0, r.x));
        tone = mix(tone, vec3(0.31, 0.27, 0.27), smoothstep(0.72, 0.95, r.y) * 0.8);
        tone *= 0.84 + 0.28 * lumpy + 0.2 * (grain - 0.5);
        // Glad gelopen in het midden, vuil langs de randen.
        tone = mix(tone, tone * 0.7, smoothstep(-0.014, 0.0, edge) * 0.55 + pits * 0.4);
        tone = mix(tone, vec3(0.45, 0.4, 0.33), smoothstep(0.5, 0.8, cloud(uv, 6.0, 4, 23.0)) * 0.3);
        float sand = cloud(uv, 300.0, 3, 21.0);
        float moss = smoothstep(0.42, 0.62, cloud(uv, 7.0, 4, 71.0) + (cloud(uv, 120.0, 2, 72.0) - 0.5) * 0.25);
        vec3 joint = mix(vec3(0.36, 0.31, 0.24) * (0.7 + 0.5 * sand), mix(vec3(0.165, 0.175, 0.1), vec3(0.31, 0.32, 0.195), sand), moss);
        // Mos kruipt een stukje over de rand.
        float creep = moss * smoothstep(-0.006, -0.001, edge + (sand - 0.5) * 0.012);
        p.color = mix(joint, mix(tone, joint, creep), stone);
        float top = 0.66 + 0.14 * (r.w - 0.5) + dot(f, (s.zw - 0.5) * vec2(1.6, 3.0)) + 0.12 * (lumpy - 0.5) + 0.05 * (grain - 0.5) - 0.12 * pits - 0.25 * chips;
        p.height = mix(0.22 + 0.12 * sand + 0.18 * moss * (0.5 + sand), top + creep * 0.06, dome);
        p.rough = mix(0.95, 0.78 + 0.12 * grain + 0.08 * creep, stone);
      }`,
  },
  /** Gebakken klei zonder voegen, voor wat steen voor steen getekend wordt: een rollaag, losse klinkers, een nokvorst. De tint geeft de kleur. */
  gebakkenKlei: {
    metres: [0.8, 0.8],
    relief: 0.005,
    glsl: /* glsl */`
      void paint(vec2 uv, inout Paint p) {
        float big = cloud(uv, 6.0, 5, 1.0), mid = cloud(uv, 38.0, 4, 2.0), sand = cloud(uv, 620.0, 2, 3.0);
        float fold = ridged(uv * fit(vec2(24.0, 60.0)) + cloud(uv, 30.0, 2, 60.0) * 1.4, fit(vec2(24.0, 60.0)), 3);
        float crease = smoothstep(0.66, 0.98, fold), pits = dots(uv, 190.0, 0.3, 4.0) + dots(uv, 85.0, 0.12, 14.0);
        vec3 c = vec3(0.8, 0.775, 0.75) * (0.74 + 0.22 * big + 0.2 * mid + 0.2 * (sand - 0.5));
        // Zwart gebakken plekken, kalk, en aanslag van de regen.
        c = mix(c, c * vec3(0.56, 0.54, 0.56), smoothstep(0.52, 0.8, cloud(uv, 9.0, 4, 7.0)) * 0.6);
        c = mix(c, vec3(0.86, 0.85, 0.82), smoothstep(0.6, 0.86, cloud(uv, 12.0, 5, 11.0)) * smoothstep(0.3, 0.6, mid) * 0.3);
        c = mix(c, vec3(0.42, 0.44, 0.28), smoothstep(0.58, 0.84, cloud(uv, 8.0, 5, 16.0)) * 0.35);
        p.color = mix(c, c * 0.55, clamp(crease * 0.4 + pits * 0.5, 0.0, 1.0));
        p.height = 0.6 + 0.3 * (big - 0.5) + 0.25 * (mid - 0.5) + 0.1 * (sand - 0.5) - 0.2 * crease - 0.2 * pits;
        p.rough = 0.86 + 0.1 * (sand - 0.5);
      }`,
  },
  /** Het vlak van één betontegel, zonder voegen: elke tegel is een eigen blok. */
  tegel: {
    metres: [1.2, 1.2],
    relief: 0.003,
    painted: true,
    glsl: /* glsl */`
      void paint(vec2 uv, inout Paint p) {
        float big = cloud(uv, 3.0, 6, 1.0), mid = cloud(uv, 24.0, 5, 2.0), sand = cloud(uv, 480.0, 2, 3.0);
        vec3 grit = cells(uv * fit(vec2(260.0)), fit(vec2(260.0)), 0.9);
        vec3 c = vec3(0.7, 0.69, 0.665) * (0.87 + 0.08 * big + 0.12 * mid);
        // Zand en steentjes die uit het beton slijten.
        c = mix(c, c * (0.55 + 0.85 * fract(grit.z * 13.0)), step(grit.z, 0.55) * 0.5);
        c *= 0.93 + 0.14 * sand;
        float holes = max(dots(uv, 210.0, 0.16, 5.0), dots(uv, 95.0, 0.05, 6.0));
        float stain = smoothstep(0.36, 0.78, cloud(uv, 8.0, 6, 8.0));
        c = mix(c, c * vec3(0.76, 0.75, 0.7), stain * 0.5);
        c = mix(c, vec3(0.8, 0.79, 0.76), smoothstep(0.55, 0.9, cloud(uv, 9.0, 5, 9.0)) * 0.24);
        float green = smoothstep(0.5, 0.85, cloud(uv, 10.0, 6, 12.0)) * 0.35;
        c = mix(c, ${ALGAE} * 1.25, green * 0.6);
        p.color = mix(c, c * 0.6, holes * 0.6);
        p.height = 0.55 + 0.3 * (big - 0.5) + 0.22 * (mid - 0.5) + 0.2 * (sand - 0.5) + 0.12 * (grit.y - 0.3) - 0.3 * holes;
        p.rough = 0.88 + 0.08 * sand - 0.06 * stain;
        p.alpha = 1.0 - green * 0.6;
      }`,
  },
  /** Leisteen: gekloofd, dus in dunne laagjes met scherpe randjes. */
  leisteen: {
    metres: [1.2, 1.2],
    relief: 0.012,
    glsl: /* glsl */`
      /** Eén breukvlak: schollen met elk hun eigen hoogte. */
      vec2 flake(vec2 uv, vec2 perMetre, float seed) {
        vec2 n = fit(perMetre);
        vec2 jag = vec2(cloud(uv, perMetre * 3.0, 4, seed + 4.0), cloud(uv, perMetre * 3.0, 4, seed + 5.0)) - 0.5;
        vec3 c = cells(uv * n + jag * 0.8 + seed, n, 1.0);
        return vec2(c.z, 1.0 - smoothstep(0.0, 0.06, c.y));
      }
      void paint(vec2 uv, inout Paint p) {
        vec2 a = flake(uv, vec2(3.0, 2.2), 1.0), b = flake(uv, vec2(8.0, 5.0), 11.0), d = flake(uv, vec2(21.0, 13.0), 23.0);
        float wave = cloud(uv, vec2(5.0, 3.0), 3, 31.0), ripple = cloud(uv, vec2(20.0, 75.0), 4, 6.0), sand = cloud(uv, 600.0, 2, 3.0);
        float level = a.x * 0.4 + b.x * 0.28 * step(0.45, a.x) + d.x * 0.12 * step(0.5, b.x);
        float edge = max(a.y, max(b.y * step(0.45, a.x), d.y * step(0.5, b.x)) * 0.7);
        vec3 c = mix(vec3(0.235, 0.25, 0.262), vec3(0.33, 0.342, 0.346), level * 0.6 + ripple * 0.45) * (0.9 + 0.2 * sand);
        // Roest uit het ijzer in de steen, en een groenige gloed.
        c = mix(c, vec3(0.36, 0.31, 0.25), smoothstep(0.5, 0.85, cloud(uv, 6.0, 6, 8.0)) * 0.45);
        c = mix(c, vec3(0.3, 0.325, 0.285), smoothstep(0.4, 0.8, cloud(uv, 8.0, 5, 9.0)) * 0.4);
        p.color = c * (1.0 + 0.18 * edge * (sand - 0.2));
        p.height = 0.08 + level + 0.25 * (wave - 0.5) + 0.09 * (ripple - 0.5) + 0.03 * (sand - 0.5);
        p.rough = 0.62 + 0.2 * ripple + 0.1 * (sand - 0.5);
      }`,
  },
} satisfies Record<string, Recipe>;
