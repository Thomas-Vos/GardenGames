import type { Recipe } from '../baker';

/** Zoveel vakjes telt het vel met veren, in de breedte en in de hoogte. Een vakje is dus twee keer zo hoog als breed. */
export const PLUMAGE_GRID = [8, 4] as const;

/**
 * In welk vakje wat staat. Een veer staat rechtop: onderin de pen, bovenin de punt. Waar er meer van zijn, kies je er
 * willekeurig een, zodat twee veren naast elkaar niet gelijk zijn.
 */
export const CELLS = {
  /** Gewone dekveren. */
  plain: [0, 1, 2],
  /** Met een donkere zoom. */
  laced: [3, 4],
  /** Met fijne lijntjes evenwijdig aan de rand, zoals bij een patrijs. */
  pencilled: [5, 6],
  /** Alleen de punt heeft een andere kleur. */
  tipped: [7],
  /** Donzige veren zonder scherpe rand, voor buik en dijen. */
  downy: [8, 9, 10],
  /** Heel kleine veertjes op de kop. */
  tiny: [11, 12],
  /** Smalle, spitse veren voor de kraag van een kip of haan. */
  hackle: [13],
  /** Zo'n smalle veer met een donkere streep in het midden. */
  streaked: [14, 15],
  primary: [16, 17],
  secondary: [18],
  /** Slagpen met een donkere band bij de punt. */
  barred: [19],
  tail: [20],
  banded: [21],
  sickle: [22],
  /** Dekveer met een brede donkere punt. */
  barTip: [23],
  /** Vanaf hier geen veren: wat eronder zit en alles wat kaal is. */
  skin: [24],
  comb: [25],
  scutes: [26],
  toe: [27],
  horn: [28],
  eye: [29],
  face: [30],
  flat: [31],
} as const satisfies Record<string, readonly number[]>;

export type Cell = keyof typeof CELLS;

/**
 * Alles van een vogel staat in één plaatje, dan is een vogel één tekenopdracht. De kleur zelf komt uit de vorm. Hier staan
 * in rood de lichtheid (0,75 is gewoon) en in groen waar de tweede kleur komt.
 */
export const plumage = {
  veren: {
    metres: [1, 1],
    relief: 0.0065,
    cavity: 0.35,
    shared: true,
    glsl: /* glsl */`
      struct Quill {
        float belly;   // hoogte van het breedste stuk
        float root;    // breedte onderaan, als deel van het breedste stuk
        vec2 round;    // hoe rond de punt is
        float shaft;   // hoe ver de pen uit het midden staat
        float aspect;  // lengte gedeeld door de halve breedte
        float fray;    // hoe rafelig de rand is
        float down;    // tot hier is de veer donzig
        float barbs;   // aantal baarden per halve breedte
        float rib;     // hoe duidelijk je de pen ziet
      };
      float halfWidth(Quill f, float y) {
        if (y < f.belly) return mix(f.root, 1.0, smoothstep(0.0, 1.0, y / f.belly));
        float k = clamp((y - f.belly) / (1.0 - f.belly), 0.0, 1.0);
        return pow(max(0.0, 1.0 - pow(k, f.round.x)), f.round.y);
      }
      /** Hoe ver een punt van de pen af ligt: 0 op de pen, 1 op de rand. */
      float across(Quill f, vec2 q) {
        float w = halfWidth(f, q.y) + 0.0001;
        float at = f.shaft * w * (1.0 - 0.45 * q.y);
        float x = q.x - at;
        return x > 0.0 ? x / (w - at) : -x / (w + at);
      }
      /** Tekent een veer. pattern: 0 effen, 1 zoom, 2 lijntjes, 3 punt, 4 streep, 5 band bij de punt, 6 brede donkere punt, 7 smalle lichte rand. */
      void quill(vec2 q, Quill f, int pattern, float seed, vec2 uv, inout Paint p) {
        q.x /= 0.94;
        float y = q.y / 0.985;
        q.y = y;
        float w = halfWidth(f, y);
        float x = q.x - f.shaft * w * (1.0 - 0.45 * y);
        float side = x > 0.0 ? 1.0 : 0.0;
        float ax = y > 0.0 && y < 1.0 ? across(f, q) : 2.0;
        float wave = fbm(uv * vec2(40.0, 20.0) + seed * 5.0, vec2(4096.0), 3) - 0.5;
        // Baarden lopen schuin naar de punt toe.
        float phase = (y * f.aspect - abs(x) * mix(0.75, 1.5, y)) * f.barbs + wave * 1.1 + side * 0.5;
        float id = floor(phase), fr = fract(phase);
        float loose = hash(vec2(id, side * 40.0 + seed * 91.0));
        // Hier en daar zijn baarden uit elkaar gewaaid.
        float bundle = phase / (7.0 + 5.0 * hash(vec2(seed, side)));
        float split = step(0.62, hash(vec2(floor(bundle) + 17.0, side * 13.0 + seed * 57.0)));
        float gap = split * smoothstep(0.25, 1.0, ax) * (0.1 + 0.4 * f.fray);
        float open = smoothstep(gap * 0.5, gap * 0.5 + 0.05, abs(fract(bundle) - 0.5));
        float edge = 1.0 - f.fray * (0.06 + 0.34 * loose * loose);
        float vane = (1.0 - smoothstep(edge - 0.05, edge + 0.01, ax)) * mix(1.0, open, step(0.001, gap));
        // Bij de rand laten de baarden elkaar los.
        float apart = smoothstep(0.72, 1.0, ax + f.fray * 0.25) * f.fray;
        vane *= 1.0 - apart * smoothstep(0.2, 0.42, abs(fr - 0.5));
        // Dons: losse, golvende draadjes.
        float fluff = 1.0 - smoothstep(f.down - 0.12, f.down + 0.1, y + wave * 0.15);
        float strand = noise(vec2(phase * 0.9 + noise(uv * 60.0 + seed, 4096.0) * 3.0, abs(x) * 5.0 + seed), vec2(4096.0));
        float strands = smoothstep(0.34, 0.5, strand + (1.0 - ax) * 0.55 - 0.22) * (1.0 - smoothstep(0.9, 1.05, ax));
        float alpha = mix(vane, strands, fluff);
        float thick = 0.05 * (1.0 - 0.75 * y) * (0.7 + 6.0 / f.aspect);
        float rib = 1.0 - smoothstep(thick * 0.45, thick, abs(x));
        rib *= (1.0 - smoothstep(0.93, 0.97, y)) * f.rib;
        alpha = max(alpha, smoothstep(0.3, 0.6, rib) * step(0.0, y));

        float barb = 0.5 + 0.5 * cos((fr - 0.5) * 6.2831853);
        float light = 0.75 * (0.92 + 0.08 * barb + wave * 0.24 + (loose - 0.5) * 0.09);
        light = mix(light, 0.72 * (0.7 + 0.45 * strand), fluff);
        light *= mix(0.7, 1.0, smoothstep(0.08, 0.5, y));
        light *= 1.0 + 0.05 * smoothstep(0.7, 1.0, max(ax, (y - 0.7) / 0.3));
        light = mix(light, 0.84, rib * 0.55);

        float mark = 0.0;
        Quill inner = f;
        vec2 shrunk = vec2(q.x / 0.8, y / 0.875);
        float rim = shrunk.y < 1.0 ? across(inner, shrunk) : 2.0;
        if (pattern == 1) mark = smoothstep(0.88, 1.06, rim + wave * 0.12) * smoothstep(0.3, 0.5, y);
        if (pattern == 2) {
          float ring = max(rim, smoothstep(0.35, 1.0, y) * 1.08);
          mark = smoothstep(0.1, 0.45, sin(ring * 15.0 + wave * 2.6)) * smoothstep(0.25, 0.45, y) * smoothstep(0.1, 0.25, ax);
        }
        if (pattern == 3) mark = smoothstep(0.7, 0.86, y + wave * 0.12 - ax * ax * 0.06);
        if (pattern == 4) mark = (1.0 - smoothstep(0.34, 0.62, ax + wave * 0.35 + y * y * 0.35)) * smoothstep(0.06, 0.2, y);
        if (pattern == 5) mark = smoothstep(0.7, 0.735, y + wave * 0.05) * (1.0 - smoothstep(0.93, 0.965, y + wave * 0.05));
        if (pattern == 7) mark = smoothstep(0.86, 0.97, max(ax, (y - 0.9) * 8.0)) * 0.8;
        if (pattern == 5) mark = max(mark, smoothstep(0.9, 0.99, ax) * 0.25);
        if (pattern == 6) mark = smoothstep(0.4, 0.46, y + wave * 0.08);

        p.color = pow(vec3(light, mark, fluff), vec3(1.0 / 2.2));
        p.alpha = alpha;
        p.height = 0.3 + (1.0 - ax * ax) * 0.35 + (barb - 0.5) * 0.055 + rib * 0.2 + fluff * (strand - 0.5) * 0.5;
        p.rough = mix(0.58 - 0.08 * barb, 0.92, fluff);
        p.ao = mix(0.75, 1.0, smoothstep(0.0, 0.5, y));
      }

      void bare(int cell, vec2 at, vec2 uv, inout Paint p) {
        float fine = fbm(uv * vec2(400.0, 200.0), vec2(4096.0), 4);
        float light = 0.75, mark = 0.0;
        p.height = 0.5;
        p.rough = 0.6;
        if (cell == 24) {
          // De huid onder de veren: rijen zachte veertjes, voor wie van ver kijkt.
          vec2 g = at * vec2(13.0, 26.0);
          g.x += 0.5 * mod(floor(g.y), 2.0);
          vec2 f = fract(g) - vec2(0.5, 0.0);
          float scale = length(vec2(f.x * 1.1, f.y * 0.85));
          float tone = hash(floor(g) + 3.0);
          light = 0.75 * (0.8 + 0.26 * smoothstep(0.75, 0.2, scale) + (tone - 0.5) * 0.22 + (fine - 0.5) * 0.3);
          mark = smoothstep(0.5, 0.62, scale) * 0.7;
          p.height = 0.7 - scale * 0.5 + fine * 0.2;
          p.rough = 0.86;
        } else if (cell == 25) {
          // Kam en lellen: dicht op elkaar staande bobbeltjes.
          vec3 c = cells(at * vec2(24.0, 48.0), vec2(4096.0), 0.8);
          vec3 d = cells(at * vec2(11.0, 22.0) + 4.0, vec2(4096.0), 0.9);
          float bump = 1.0 - smoothstep(0.1, 0.62, c.x);
          light = 0.75 * (0.8 + 0.22 * bump + (fine - 0.5) * 0.22 + (d.z - 0.5) * 0.12);
          p.height = 0.25 + bump * 0.45 + (1.0 - d.x) * 0.2;
          p.rough = 0.44 + 0.16 * (1.0 - bump);
        } else if (cell == 26 || cell == 27) {
          // Poten: grote, overlappende platen van voren en fijne schubjes van achteren.
          bool isToe = cell == 27;
          float round_ = abs(at.x - 0.5) * 2.0;
          float rows = isToe ? 17.0 : 19.0;
          float half_ = !isToe && at.x > 0.5 ? 0.5 : 0.0;
          float yy = at.y * rows + half_ + (isToe ? 0.0 : (at.x - 0.5) * 2.2 * (half_ > 0.0 ? 1.0 : -1.0)) + (noise(at * vec2(6.0, 12.0), 4096.0) - 0.5) * 0.5;
          float f = fract(yy);
          float seam = min(smoothstep(0.0, 0.12, f), smoothstep(1.0, 0.94, f));
          if (!isToe) seam *= smoothstep(0.0, 0.05, abs(at.x - 0.5 + (noise(at * vec2(3.0, 30.0), 4096.0) - 0.5) * 0.05));
          vec3 c = cells(at * vec2(16.0, 40.0), vec2(4096.0), 0.7);
          float small = smoothstep(0.02, 0.22, c.y);
          float front = 1.0 - smoothstep(isToe ? 0.42 : 0.5, isToe ? 0.52 : 0.6, round_);
          float plate = mix(small, seam, front);
          float tone = mix(c.z, hash(vec2(floor(yy), half_)), front);
          light = 0.75 * (0.5 + 0.5 * plate + (tone - 0.5) * 0.2 + (fine - 0.5) * 0.2);
          mark = (1.0 - plate) * 0.75 + smoothstep(0.62, 0.85, fbm(at * vec2(5.0, 10.0) + 3.0, vec2(4096.0), 3)) * 0.35;
          p.height = plate * (0.45 + 0.3 * mix(1.0 - c.x, 1.0 - f * 0.7, front));
          p.rough = 0.5 + 0.25 * (1.0 - plate);
        } else if (cell == 28) {
          // Hoorn van snavel en nagels: fijne groeilijnen in de lengte.
          float lines = fbm(at * vec2(26.0, 5.0), vec2(4096.0), 4);
          light = 0.75 * (0.84 + 0.3 * (lines - 0.5) + (fine - 0.5) * 0.12);
          mark = smoothstep(0.5, 0.8, lines) * 0.4;
          p.height = 0.5 + (lines - 0.5) * 0.35;
          p.rough = 0.42 + 0.16 * lines;
        } else if (cell == 29) {
          // Oog, recht van voren. Tweede kleur is de pupil.
          vec2 e = at * 2.0 - 1.0;
          float r = length(e);
          float a = atan(e.y, e.x) / 6.2831853 + 0.5;
          float rays = fbm(vec2(a * 46.0, r * 3.0), vec2(46.0, 4096.0), 3);
          float flecks = noise(vec2(a * 14.0, r * 9.0), vec2(14.0, 4096.0));
          light = 0.75 * (0.7 + 0.55 * (rays - 0.4) + 0.25 * flecks);
          light *= mix(1.25, 0.8, smoothstep(0.42, 0.8, r));
          mark = 1.0 - smoothstep(0.39, 0.43, r + (rays - 0.5) * 0.02);
          mark = max(mark, smoothstep(0.8, 0.95, r));
          p.rough = 0.04;
        } else if (cell == 30) {
          // Kale huid op de kop: plooitjes en poriën.
          float folds = ridged(at * vec2(9.0, 18.0) + 2.0, vec2(4096.0), 3);
          light = 0.75 * (0.8 + 0.22 * folds + (fine - 0.5) * 0.3);
          p.height = 0.3 + folds * 0.45 + fine * 0.2;
          p.rough = 0.6;
        }
        p.color = pow(vec3(light, mark, 0.0), vec3(1.0 / 2.2));
        p.alpha = 1.0;
      }

      void paint(vec2 uv, inout Paint p) {
        vec2 grid = vec2(${PLUMAGE_GRID[0]}.0, ${PLUMAGE_GRID[1]}.0);
        vec2 c = floor(uv * grid);
        vec2 at = fract(uv * grid);
        int cell = int(c.x + c.y * grid.x + 0.5);
        float seed = float(cell) + 1.0;
        vec2 q = vec2(at.x * 2.0 - 1.0, at.y);
        Quill body = Quill(0.52, 0.5, vec2(2.0, 0.5), 0.0, 2.7, 0.85, 0.2, 13.0, 0.08);
        Quill soft = Quill(0.55, 0.62, vec2(2.0, 0.55), 0.0, 2.6, 1.0, 0.95, 7.0, 0.0);
        Quill small = Quill(0.45, 0.55, vec2(1.8, 0.6), 0.0, 2.8, 0.75, 0.2, 6.0, 0.0);
        Quill cape = Quill(0.24, 0.6, vec2(1.25, 0.72), 0.0, 6.5, 0.6, 0.12, 6.0, 0.25);
        Quill wing = Quill(0.4, 0.62, vec2(2.4, 0.6), -0.52, 10.0, 0.16, 0.04, 6.5, 1.0);
        Quill arm = Quill(0.5, 0.7, vec2(3.4, 0.5), -0.3, 7.0, 0.2, 0.05, 6.5, 0.6);
        Quill rump = Quill(0.6, 0.55, vec2(4.2, 0.5), -0.08, 7.0, 0.2, 0.06, 6.5, 0.8);
        Quill sword = Quill(0.35, 0.6, vec2(2.0, 0.6), 0.05, 13.0, 0.3, 0.04, 6.0, 0.7);
        if (cell <= 2) { body.round.x += float(cell) * 0.2; body.fray += float(cell) * 0.12; quill(q, body, 0, seed, uv, p); }
        else if (cell <= 4) quill(q, body, 1, seed, uv, p);
        else if (cell <= 6) quill(q, body, 2, seed, uv, p);
        else if (cell == 7) quill(q, body, 3, seed, uv, p);
        else if (cell <= 10) quill(q, soft, 0, seed, uv, p);
        else if (cell <= 12) quill(q, small, 0, seed, uv, p);
        else if (cell == 13) quill(q, cape, 0, seed, uv, p);
        else if (cell <= 15) { cape.fray += float(cell - 14) * 0.2; quill(q, cape, 4, seed, uv, p); }
        else if (cell <= 17) { wing.fray += float(cell - 16) * 0.1; quill(q, wing, 7, seed, uv, p); }
        else if (cell == 18) quill(q, arm, 0, seed, uv, p);
        else if (cell == 19) quill(q, arm, 5, seed, uv, p);
        else if (cell == 20) quill(q, rump, 0, seed, uv, p);
        else if (cell == 21) quill(q, rump, 5, seed, uv, p);
        else if (cell == 22) quill(q, sword, 0, seed, uv, p);
        else if (cell == 23) quill(q, body, 6, seed, uv, p);
        else bare(cell, at, uv, p);
      }`,
  },
} satisfies Record<string, Recipe>;
