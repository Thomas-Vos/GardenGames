import type { Recipe } from '../baker';

/** Huid, stof en blad van alles wat leeft. */
export const hide = {
  /** De binnenkant van een konijnenoor: roze vel met een ader in het midden en takjes naar de rand. Eén plaatje per oor. */
  konijnenoor: {
    metres: [1, 1],
    relief: 0.002,
    scale: 0.5,
    shared: true,
    glsl: /* glsl */`
      float vein(vec2 uv, float side) {
        float dark = 0.0;
        for (int i = 0; i < 9; i++) {
          float from = 0.12 + float(i) * 0.088 + (hash(vec2(i, side + 3.0)) - 0.5) * 0.05;
          float x = abs(uv.x - 0.5) * 2.0;
          // Takken lopen schuin omhoog en buigen bij de rand weer mee met het oor.
          float y = from + x * (0.24 + 0.1 * hash(vec2(i, side))) - x * x * 0.06;
          y += (noise(vec2(x * 7.0 + float(i) * 5.0, side * 9.0), vec2(4096.0)) - 0.5) * 0.045;
          float w = mix(0.0075, 0.002, x);
          if (sign(uv.x - 0.5) == side) dark = max(dark, smoothstep(w, w * 0.25, abs(uv.y - y)) * (1.0 - x * 0.5) * step(0.03, x) * (0.5 + 0.5 * hash(vec2(i, side + 8.0))));
        }
        return dark;
      }
      void paint(vec2 uv, inout Paint p) {
        float bend = (noise(uv * vec2(3.0, 6.0), vec2(3.0, 6.0)) - 0.5) * 0.05;
        vec2 q = vec2(uv.x + bend, uv.y);
        float x = abs(q.x - 0.5) * 2.0;
        float middle = smoothstep(0.03, 0.008, abs(q.x - 0.5)) * smoothstep(0.96, 0.7, uv.y);
        float edge = smoothstep(0.022, 0.006, abs(x - 0.8 + uv.y * 0.12)) * 0.5 * smoothstep(0.05, 0.3, uv.y);
        float veins = max(max(middle, edge), max(vein(q, -1.0), vein(q, 1.0)));
        float mottled = fbm(uv * vec2(7.0, 12.0), vec2(7.0, 12.0), 4);
        vec3 skin = mix(hex(0xe2b3a6), hex(0xd49a8e), mottled);
        p.color = mix(skin, hex(0xa1484c), veins * 0.72);
        p.height = 0.4 + veins * 0.4 + mottled * 0.2;
        p.rough = 0.55;
      }`,
  },
  /** Een slablad: een witte nerf met takken, en daartussen bobbels van knapperig groen. Eén plaatje per blad, met de steel onder. */
  slablad: {
    metres: [1, 1],
    relief: 0.035,
    scale: 0.5,
    shared: true,
    glsl: /* glsl */`
      float branch(vec2 uv, float side) {
        float pale = 0.0;
        float x = abs(uv.x - 0.5) * 2.0;
        if (sign(uv.x - 0.5) != side) return 0.0;
        for (int i = 0; i < 8; i++) {
          float from = 0.06 + float(i) * 0.105 + (hash(vec2(i, side + 3.0)) - 0.5) * 0.05;
          float y = from + x * (0.34 - 0.1 * from) - x * x * 0.1 + (noise(vec2(x * 6.0 + float(i) * 7.0, side * 11.0), vec2(4096.0)) - 0.5) * 0.06;
          float w = mix(0.012, 0.0028, sqrt(x)) * (1.1 - from * 0.5);
          pale = max(pale, smoothstep(w, w * 0.2, abs(uv.y - y)) * (1.0 - x * 0.45));
          // Elke tak splitst nog een keer.
          float y2 = y + (x - 0.42) * 0.42;
          if (x > 0.42) pale = max(pale, smoothstep(w * 0.7, w * 0.1, abs(uv.y - y2)) * 0.6);
        }
        return pale;
      }
      void paint(vec2 uv, inout Paint p) {
        vec2 q = uv + vec2((noise(uv * vec2(4.0, 5.0), vec2(4.0, 5.0)) - 0.5) * 0.03, 0.0);
        float x = abs(q.x - 0.5) * 2.0;
        float rib = smoothstep(1.0, 0.35, x / mix(0.2, 0.022, pow(uv.y, 0.55)));
        float veins = max(branch(q, -1.0), branch(q, 1.0));
        vec3 mesh = cells(q * vec2(26.0, 30.0) + (fbm(uv * 12.0, 12.0, 3) - 0.5) * 1.5, vec2(26.0, 30.0), 0.95);
        float net = 1.0 - smoothstep(0.0, 0.16, mesh.y);
        vec3 blister = cells(q * vec2(9.0, 10.0), vec2(9.0, 10.0), 0.9);
        float bulge = smoothstep(0.0, 0.5, blister.y);
        float mottle = fbm(uv * 6.0, 6.0, 5);
        // Onderaan bijna wit, naar de rand toe steeds groener.
        float green = clamp(uv.y * 0.75 + x * 0.55 + (mottle - 0.5) * 0.7 - 0.12, 0.0, 1.0);
        vec3 c = mix(hex(0xc9d98a), hex(0x7ba347), smoothstep(0.0, 0.55, green));
        c = mix(c, hex(0x4d7f2f), smoothstep(0.5, 1.05, green));
        c *= 0.9 + 0.16 * bulge;
        c = mix(c, hex(0xc3d58c), clamp(net * 0.22 + veins * 0.75, 0.0, 1.0));
        c = mix(c, hex(0xe6ead0), rib * 0.92);
        p.color = c;
        p.height = 0.3 + 0.34 * bulge * (1.0 - rib) - 0.12 * net * (1.0 - rib) - 0.16 * veins * (1.0 - rib) + 0.12 * rib + 0.05 * mottle;
        p.rough = 0.42 + 0.16 * mottle;
      }`,
  },
  /** Spijkerstof: blauwe draden met schuin daartussen de witte. v loopt omhoog. */
  spijkerstof: {
    metres: [0.12, 0.12],
    relief: 0.0006,
    scale: 0.5,
    fuzz: 0.25,
    glsl: /* glsl */`
      void paint(vec2 uv, inout Paint p) {
        vec2 threads = vec2(132.0, 108.0);
        vec2 q = uv * threads;
        vec2 i = mod(floor(q), threads), f = fract(q) - 0.5;
        // Om de drie draden komt er een witte boven, elke rij één draad verder. Dat geeft de schuine lijntjes.
        float white = step(mod(i.x + i.y, 3.0), 0.5);
        float blue = noise(vec2(q.x, uv.y * 9.0), vec2(threads.x, 9.0)), pale = noise(vec2(uv.x * 9.0, q.y), vec2(9.0, threads.y));
        float faded = fbm(uv * 5.0, 5.0, 4);
        vec3 dyed = mix(hex(0x2b3b52), hex(0x546b86), clamp(blue * 0.9 + (faded - 0.5) * 0.7, 0.0, 1.0));
        p.color = mix(dyed, mix(hex(0x7d93ad), hex(0xb9c4cf), pale), white * 0.72);
        float round1 = 1.0 - 2.0 * abs(mix(f.x, f.y, white));
        p.color *= 0.82 + 0.26 * round1;
        p.height = 0.25 + 0.5 * round1 * mix(1.0, 0.7, white) + 0.25 * mix(blue, pale, white);
        p.rough = 0.9;
      }`,
  },
} satisfies Record<string, Recipe>;
