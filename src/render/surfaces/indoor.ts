import { scatter, type Recipe } from '../baker';

/** Korte, gekrulde haartjes voor de knuffelbeer. */
const HAIRS = scatter('hairs', /* glsl */`
    float bow = q.y + (fract(r.w * 7.0) - 0.5) * 0.9 * q.x * q.x;
    float across = abs(bow) / 0.11;
    h = across < 1.0 && abs(q.x) < 0.8 ? (0.35 + 0.65 * r.w) * (1.0 - 0.6 * across * across) * smoothstep(0.8, 0.3, abs(q.x)) : 0.0;`);

export const indoor = {
  /** Houtwerk dat binnen netjes in de lak staat: kastjes, kozijnen en deuren. Je ziet nog net de streken van de kwast. */
  lakwerk: {
    metres: [1.2, 0.4],
    relief: 0.0006,
    grain: 'long',
    cavity: 0.4,
    glsl: /* glsl */`
      void paint(vec2 uv, inout Paint p) {
        float brush = cloud(uv, vec2(3.0, 420.0), 3, 2.0) * 0.6 + cloud(uv, vec2(2.0, 130.0), 3, 3.0) * 0.4;
        float grain = cloud(uv, vec2(5.0, 90.0), 4, 5.0), handled = smoothstep(0.42, 0.8, cloud(uv, vec2(3.0, 5.0), 5, 8.0));
        // Haarfijne krasjes.
        float scratch = (1.0 - smoothstep(0.0, 0.01, abs(cloud(uv, vec2(4.0, 6.0), 3, 21.0) - 0.5))) * smoothstep(0.6, 0.75, cloud(uv, 24.0, 2, 22.0));
        p.color = vec3(0.9, 0.895, 0.88) * (0.965 + 0.05 * brush) * mix(vec3(1.0), vec3(0.94, 0.925, 0.89), handled * 0.7) * (1.0 + 0.03 * scratch);
        p.height = 0.55 + 0.3 * (brush - 0.5) + 0.22 * (grain - 0.5) - 0.06 * scratch;
        p.rough = 0.34 + 0.12 * brush + 0.14 * handled + 0.12 * scratch;
      }`,
  },
  /** Behang met wilgentakjes, ton sur ton. */
  behang: {
    metres: [0.53, 0.53],
    relief: 0.0006,
    cavity: 0.2,
    glsl: /* glsl */`
      void leaves(vec2 p, float shift, inout float leaf, inout float vein, inout float stem) {
        p.y = fract(p.y + shift);
        float bend = 0.055 * sin(6.2831853 * p.y);
        stem = max(stem, 1.0 - smoothstep(0.0028, 0.0048, abs(p.x - bend)));
        for (int i = nothing; i < 14; i++) {
          float at = (float(i) + 0.5) / 14.0, side = mod(float(i), 2.0) * 2.0 - 1.0;
          float dy = p.y - at;
          dy -= floor(dy + 0.5);
          vec2 q = vec2(p.x - 0.055 * sin(6.2831853 * at), dy);
          float r = hash(vec2(float(i), shift * 10.0 + 3.0));
          q = turn(-side * (0.62 + 0.4 * r)) * q;
          float long_ = 0.085 + 0.045 * r;
          float t = q.y / long_;
          if (t < 0.0 || t > 1.0) continue;
          q.x += side * 0.02 * t * t;
          float wide = 0.0165 * sin(3.14159 * pow(t, 0.72));
          float inside_ = 1.0 - smoothstep(wide - 0.0016, wide + 0.0008, abs(q.x));
          leaf = max(leaf, inside_ * (0.72 + 0.28 * r));
          vein = max(vein, inside_ * (1.0 - smoothstep(0.0006, 0.0018, abs(q.x))));
        }
      }
      void paint(vec2 uv, inout Paint p) {
        float leaf = 0.0, vein = 0.0, stem = 0.0;
        leaves(vec2(uv.x - 0.25, uv.y), 0.0, leaf, vein, stem);
        leaves(vec2(0.75 - uv.x, uv.y), 0.53, leaf, vein, stem);
        float berries = 0.0;
        for (int i = nothing; i < 5; i++) {
          vec2 at = vec2(i < 3 ? 0.02 : 0.51, fract(0.13 + 0.37 * float(i)));
          vec2 d = abs(uv - at);
          berries = max(berries, 1.0 - smoothstep(0.008, 0.011, length(min(d, 1.0 - d))));
        }
        float paper = cloud(uv, vec2(420.0, 300.0), 3, 2.0), faded = cloud(uv, 3.0, 4, 3.0);
        // Druk is nooit helemaal egaal.
        float ink = 0.8 + 0.25 * cloud(uv, 160.0, 3, 4.0);
        vec3 c = hex(0xcfccbd);
        c = mix(c, hex(0x8f9a88), leaf * ink * 0.85);
        c = mix(c, hex(0xc3c4b4), vein * 0.6);
        c = mix(c, hex(0x8d8a78), stem * ink * 0.6);
        c = mix(c, hex(0xb08f78), berries * ink * 0.7);
        // De naad tussen twee banen.
        float seam = 1.0 - smoothstep(0.0004, 0.0012, min(uv.x, 1.0 - uv.x));
        p.color = c * (0.96 + 0.05 * paper + 0.05 * (faded - 0.5)) * (1.0 - 0.18 * seam);
        p.height = 0.4 + 0.18 * (paper - 0.5) + 0.25 * leaf - 0.3 * seam;
        p.rough = 0.86 - 0.08 * leaf;
      }`,
  },
  /** Een geknoopt vloerkleed. Het hele kleed is één plaatje van 2,4 bij 1,1 meter. */
  kleed: {
    metres: [2.4, 1.1],
    relief: 0.004,
    fuzz: 0.5,
    cavity: 0.6,
    glsl: /* glsl */`
      float diamond(vec2 p, vec2 size) { return abs(p.x) / size.x + abs(p.y) / size.y; }
      /** Een rozet met acht bladeren. */
      float rosette(vec2 p, float r) { float a = atan(p.y, p.x); return length(p) / (r * (0.78 + 0.22 * cos(a * 8.0))); }
      void paint(vec2 uv, inout Paint p) {
        // Elke knoop heeft één kleur, dus het patroon loopt in kleine trapjes.
        vec2 knots = vec2(480.0, 220.0), knot = floor(uv * knots);
        vec2 m = (knot + 0.5) / knots * METRES;
        vec2 fromEdge = min(m, METRES - m);
        float edge = min(fromEdge.x, fromEdge.y);
        vec2 q = abs(m - METRES * 0.5);
        vec3 red = hex(0x7e3529), blue = hex(0x2c3a4d), cream = hex(0xc7b48f), ochre = hex(0xa9793f), rose = hex(0xa9634d);
        vec3 c = red;
        // Het middenveld: een ruit met een rozet, en ranken eromheen.
        float medal = diamond(q, vec2(0.62, 0.36));
        if (medal < 1.0) c = blue;
        if (abs(medal - 1.0) < 0.035) c = cream;
        if (abs(medal - 0.86) < 0.02) c = ochre;
        float rose_ = rosette(q, 0.17);
        if (rose_ < 1.0) c = rose_ < 0.35 ? ochre : rose_ < 0.62 ? red : rose_ < 0.8 ? cream : rose;
        vec2 grid = vec2(0.13, 0.12), cell = floor(m / grid), f = (fract(m / grid) - 0.5) * grid;
        float odd = mod(cell.x + cell.y, 2.0);
        if (medal > 1.1 && edge > 0.2) {
          float flower = rosette(f, odd > 0.5 ? 0.034 : 0.022);
          if (flower < 1.0) c = flower < 0.45 ? cream : odd > 0.5 ? ochre : blue;
          else if (abs(abs(f.x) - abs(f.y)) < 0.005 && odd < 0.5) c = rose;
        } else if (medal < 0.8 && rose_ > 1.15) {
          float flower = rosette(f, 0.024);
          if (flower < 1.0) c = flower < 0.45 ? red : odd > 0.5 ? cream : rose;
        }
        // De rand: een brede baan tussen twee smalle.
        float along = fromEdge.x < fromEdge.y ? m.y : m.x;
        if (edge < 0.2) {
          c = blue;
          float s = (fract(along / 0.11) - 0.5) * 0.11, t = edge - 0.12;
          float flower = rosette(vec2(s, t), 0.04);
          if (flower < 1.0) c = flower < 0.4 ? cream : flower < 0.7 ? red : ochre;
          else if (abs(t - 0.028 * sin(along / 0.11 * 6.2831853 + 1.57)) < 0.005) c = rose;
        }
        if (abs(edge - 0.19) < 0.012 || abs(edge - 0.052) < 0.012) c = mod(floor(along / 0.022), 2.0) < 0.5 ? cream : red;
        if (edge < 0.04) c = red;
        if (edge < 0.012) c = blue;
        // Wol die niet overal even goed geverfd is, en een looppad waar het kleed dun is.
        float dyed = noise(vec2(knot.y * 0.21, 3.0) + 0.5, vec2(9999.0)), r = hash(knot);
        float walked = smoothstep(0.45, 0.75, cloud(uv, vec2(1.6, 2.4), 5, 3.0));
        c = grade(c, 0.9 - 0.25 * walked, 0.86 + 0.2 * dyed + 0.12 * (r - 0.5) + 0.16 * walked);
        vec2 k = fract(uv * knots) - 0.5;
        float tuft = 1.0 - smoothstep(0.1, 0.55, length(k + (hash2(knot + 5.0) - 0.5) * 0.3));
        p.color = c * (0.7 + 0.34 * tuft);
        p.height = 0.3 + 0.3 * tuft + 0.12 * (r - 0.5) + 0.15 * (cloud(uv, 9.0, 3, 6.0) - 0.5) - 0.1 * walked;
        p.rough = 0.97;
      }`,
  },
  /** Een olieverfschilderij van een polder met een sloot en een hoge lucht, 68 bij 43 cm. */
  schilderij: {
    metres: [0.68, 0.43],
    relief: 0.0016,
    scale: 0.75,
    cavity: 0.5,
    glsl: /* glsl */`
      vec3 scene(vec2 s) {
        float horizon = 0.34;
        vec3 c;
        if (s.y > horizon) {
          float up = (s.y - horizon) / (1.0 - horizon);
          c = mix(hex(0xd9c9a4), hex(0x7f9cab), smoothstep(0.0, 0.85, up));
          // Wolken: wit van boven, grijs van onderen.
          vec2 w = vec2(s.x * 3.2, up * 3.4 + 0.3 / (up + 0.35));
          float cloud_ = fbm(w + 3.0, vec2(99.0), 5), above = fbm(w + vec2(3.1, 3.18), vec2(99.0), 5);
          float cover = smoothstep(0.44, 0.62, cloud_);
          c = mix(c, mix(hex(0x8d8f90), hex(0xefe4cb), clamp(0.55 + (cloud_ - above) * 5.0, 0.0, 1.0)), cover);
          // Een rij bomen, een kerktoren en een molen aan de einder.
          float trees = 0.016 + 0.026 * smoothstep(0.35, 0.7, noise(vec2(s.x * 26.0, 1.0), vec2(99.0))) * step(0.08, abs(s.x - 0.7));
          if (s.y < horizon + trees) c = hex(0x4c5748);
          float t = abs(s.x - 0.22);
          if (t < 0.0075 && s.y < horizon + 0.085 || t < 0.0075 * (1.0 - (s.y - horizon - 0.085) / 0.075) && s.y > horizon + 0.085) c = hex(0x5b5a57);
          vec2 m = s - vec2(0.7, horizon);
          if (m.y < 0.12 && abs(m.x) < 0.02 - m.y * 0.075) c = hex(0x4a3a30);
          vec2 v = turn(0.5) * ((m - vec2(0.0, 0.115)) * vec2(1.58, 1.0));
          if (min(abs(v.x), abs(v.y)) < 0.0035 && max(abs(v.x), abs(v.y)) < 0.085) c = hex(0x40332b);
        } else {
          float down = (horizon - s.y) / horizon;
          c = mix(hex(0x8f9358), hex(0x56632f), down + 0.35 * (fbm(vec2(s.x * 9.0, down * 30.0), vec2(99.0), 3) - 0.5));
          c = mix(c, hex(0xb7a862), smoothstep(0.55, 0.75, noise(vec2(s.x * 4.0, down * 22.0), vec2(99.0))) * 0.6);
          // De sloot spiegelt de lucht.
          float mid = 0.46 + 0.12 * down * down, wide = 0.012 + 0.16 * down;
          float ditch = 1.0 - smoothstep(wide - 0.012, wide, abs(s.x - mid));
          c = mix(c, mix(hex(0xd2c7ab), hex(0x7f97a0), down), ditch);
          c = mix(c, hex(0x3c4426), (1.0 - smoothstep(0.0, 0.02, abs(abs(s.x - mid) - wide))) * 0.7);
          // Twee koeien.
          for (int i = nothing; i < 2; i++) {
            vec2 k = (s - vec2(i == 0 ? 0.2 : 0.27, i == 0 ? 0.24 : 0.2)) * vec2(1.58, 1.0);
            if (length(k / vec2(0.026, 0.013)) < 1.0 || abs(abs(k.x) - 0.017) < 0.003 && k.y < 0.0 && k.y > -0.026 || length((k - vec2(0.029, 0.008)) / vec2(0.01, 0.007)) < 1.0) c = noise(k * 90.0 + 9.0, vec2(999.0)) > 0.5 ? hex(0xe2d9c4) : hex(0x3b2d27);
          }
        }
        return c;
      }
      void paint(vec2 uv, inout Paint p) {
        // De kwast neemt een stukje kleur mee, langs korte vegen.
        vec2 field = vec2(cloud(uv, 9.0, 2, 1.0), cloud(uv, 9.0, 2, 2.0)) - 0.5;
        vec2 brush = uv + field * vec2(0.012, 0.009) + (vec2(cloud(uv, vec2(26.0, 90.0), 2, 5.0), cloud(uv, vec2(26.0, 90.0), 2, 6.0)) - 0.5) * vec2(0.014, 0.007);
        vec3 c = scene(clamp(brush, 0.0, 1.0));
        float stroke = cloud(uv + field * 0.02, vec2(50.0, 520.0), 3, 7.0), craquelure = cracks(uv, vec2(26.0), 0.03, 8.0);
        p.color = grade(c, 0.92, 0.9 + 0.22 * (stroke - 0.5)) * (1.0 - 0.3 * craquelure);
        p.height = 0.5 + 0.5 * (stroke - 0.5) + 0.25 * (dot(c, vec3(0.33)) - 0.5) - 0.2 * craquelure;
        p.rough = 0.4 + 0.2 * stroke;
      }`,
  },
  /** Zeshoekige vloertegeltjes van vijf centimeter, wit met hier en daar een zwart bloemetje. */
  badkamervloer: {
    metres: [0.6, 0.51961524],
    relief: 0.0016,
    cavity: 0.5,
    glsl: /* glsl */`
      void paint(vec2 uv, inout Paint p) {
        vec2 period = vec2(12.0, 6.0);
        vec2 q = uv * period, step_ = vec2(1.0, 1.7320508);
        // Twee roosters door elkaar; de dichtstbijzijnde zeshoek wint.
        vec2 a = fract(q) - 0.5, b = fract(q + 0.5) - 0.5;
        bool isA = dot(a * step_, a * step_) < dot(b * step_, b * step_);
        vec2 f = (isA ? a : b) * step_;
        vec2 id = isA ? floor(q) * vec2(1.0, 2.0) + vec2(0.0, 1.0) : floor(q + 0.5) * vec2(1.0, 2.0);
        id = mod(id, vec2(12.0, 12.0));
        vec2 h = abs(f);
        float away = max(h.x, dot(h, vec2(0.5, 0.8660254)));
        vec4 r = hash4(id + 31.0);
        float tile = 1.0 - smoothstep(0.462, 0.474, away), dome = 1.0 - smoothstep(0.4, 0.47, away);
        // Elk zesde tegeltje in elke zesde rij is zwart, om en om verschoven.
        float row = mod(id.y, 6.0);
        float dark = row == 1.0 && mod(id.x - (id.y > 6.0 ? 3.0 : 0.0), 6.0) == 0.0 ? 1.0 : 0.0;
        float film = cloud(uv, 6.0, 5, 3.0), sand = cloud(uv, 420.0, 2, 4.0);
        vec3 glaze = mix(vec3(0.88, 0.875, 0.85) * (0.93 + 0.09 * r.z), hex(0x2f3436) * (0.9 + 0.3 * r.z), dark);
        vec3 grout = mix(hex(0xa39d90), hex(0x7b7567), film) * (0.85 + 0.25 * sand);
        p.color = mix(grout, glaze * (0.97 + 0.05 * (film - 0.5)), tile);
        p.height = mix(0.2 + 0.1 * sand, 0.62 + dot(f, r.xy - 0.5) * 0.16 + 0.03 * sand, dome);
        p.rough = mix(0.9, 0.24 + 0.16 * film, tile);
      }`,
  },
  /** Pluche van een oude knuffelbeer. */
  pluche: {
    metres: [0.2, 0.2],
    relief: 0.0035,
    fuzz: 1,
    cavity: 1,
    glsl: /* glsl */`
      ${HAIRS}
      void paint(vec2 uv, inout Paint p) {
        float bald = smoothstep(0.5, 0.85, cloud(uv, 11.0, 4, 9.0)), curl = cloud(uv, 40.0, 3, 8.0);
        float height = 0.1 + 0.12 * curl, light = 0.72;
        for (int i = 0; i < 4; i++) {
          Bit s = hairs(uv, 170.0 + 22.0 * float(i), 3.0 + float(i) * 11.0);
          float level = 0.12 + 0.13 * float(i) + 0.4 * s.height;
          if (s.height <= 0.0 || level < height) continue;
          height = level;
          light = 0.74 + 0.045 * float(i) + 0.08 * s.random.x + 0.06 * s.height;
        }
        height *= 1.0 - 0.35 * bald;
        p.color = vec3(0.92, 0.9, 0.86) * light * (0.88 + 0.24 * curl);
        p.height = height;
        p.rough = 0.98;
        p.ao = 0.75 + 0.25 * smoothstep(0.1, 0.6, height);
      }`,
  },
} satisfies Record<string, Recipe>;
