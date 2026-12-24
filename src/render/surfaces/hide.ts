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
