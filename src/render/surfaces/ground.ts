import type { Recipe } from '../baker';

export const ground = {
  /** Wat je tussen de grassprieten ziet: mos, dood gras en aarde. */
  grasgrond: {
    metres: [1.6, 1.6],
    relief: 0.02,
    glsl: /* glsl */`
      void paint(vec2 uv, inout Paint p) {
        float clumps = fbm(uv * 9.0, 9.0, 5);
        float fine = fbm(uv * 90.0, 90.0, 4);
        // Sprietjes die alle kanten op liggen.
        float straw = 0.0;
        for (int i = 0; i < 5; i++) {
          float a = float(i) * 1.2566;
          vec2 dir = floor(vec2(cos(a), sin(a)) * 5.0 + 0.5);
          vec2 along = vec2(dot(uv, dir) * 6.0, dot(uv, vec2(-dir.y, dir.x)) * 26.0);
          straw = max(straw, smoothstep(0.72, 0.95, noise(along + float(i) * 13.0, vec2(4096.0))) * (0.6 + 0.4 * hash(vec2(i, 7))));
        }
        vec3 soil = mix(hex(0x2b2116), hex(0x4a3a27), fine);
        vec3 moss = mix(hex(0x2f4018), hex(0x5d7a2c), fine);
        vec3 dry = mix(hex(0x6f6a38), hex(0xa29a5c), fine);
        vec3 c = mix(soil, moss, smoothstep(0.3, 0.55, clumps + (fine - 0.5) * 0.3));
        c = mix(c, mix(moss * 1.25, dry, smoothstep(0.55, 0.75, clumps)), straw * 0.75);
        p.color = c;
        p.height = clumps * 0.5 + fine * 0.25 + straw * 0.25;
        p.rough = 0.93;
      }`,
  },
} satisfies Record<string, Recipe>;
