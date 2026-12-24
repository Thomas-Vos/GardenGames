import type { Recipe } from '../baker';

/** Metselwerk in halfsteensverband. Kleuren zijn van donker naar licht. */
const bricks = (joint: string, dark: string, middle: string, light: string): Recipe => ({
  // Acht lagen van 6,25 cm en vier stenen van 21 cm, zoals een Nederlandse waalsteen met voeg.
  metres: [0.84, 0.5],
  relief: 0.012,
  glsl: /* glsl */`
    void paint(vec2 uv, inout Paint p) {
      vec2 grid = vec2(4.0, 8.0);
      // De randen van stenen zijn niet kaarsrecht.
      vec2 wobble = (vec2(fbm(uv * 24.0, 24.0, 3), fbm(uv * 24.0 + 40.0, 24.0, 3)) - 0.5) * 0.05;
      vec2 q = uv * grid + wobble;
      float row = floor(q.y);
      q.x += 0.5 * mod(row, 2.0);
      vec2 id = vec2(mod(floor(q.x), grid.x), mod(row, grid.y));
      vec2 f = (fract(q) - 0.5) * vec2(0.21, 0.0625);
      vec3 r = hash3(id + 3.0);
      float edge = roundRect(f, vec2(0.1, 0.0262) - r.xy * 0.0016, 0.004);
      float stone = 1.0 - smoothstep(-0.0016, 0.0012, edge);
      float grain = fbm(uv * vec2(168.0, 100.0), vec2(168.0, 100.0), 4);
      float pits = smoothstep(0.62, 0.8, noise(uv * vec2(130.0, 78.0) + id * 7.0, vec2(130.0, 78.0)));
      float sweep = fbm(uv * vec2(20.0, 60.0) + r.z * 9.0, vec2(20.0, 60.0), 3);
      vec3 tone = mix(${dark}, ${middle}, smoothstep(0.0, 0.6, r.x));
      tone = mix(tone, ${light}, smoothstep(0.72, 1.0, r.x) * 0.8);
      tone *= 0.82 + 0.3 * sweep + (grain - 0.5) * 0.35;
      tone = mix(tone, tone * vec3(0.55, 0.5, 0.5), smoothstep(0.55, 0.9, r.y) * smoothstep(0.45, 0.75, sweep) * 0.7);
      float sandy = fbm(uv * vec2(210.0, 126.0), vec2(210.0, 126.0), 3);
      vec3 mortar = ${joint} * (0.78 + 0.42 * sandy);
      p.color = mix(mortar, tone, stone);
      // Kalkuitslag, hier en daar.
      float bloom = smoothstep(0.62, 0.85, fbm(uv * 5.0 + 11.0, 5.0, 4));
      p.color = mix(p.color, vec3(0.78, 0.76, 0.72), bloom * 0.16);
      p.height = mix(0.2 + sandy * 0.16, 0.72 + r.z * 0.12 + (grain - 0.5) * 0.22 - pits * 0.25, stone);
      p.rough = mix(0.96, 0.8 + 0.14 * grain, stone);
    }`,
});

export const masonry = {
  baksteenRood: bricks('hex(0xa39a8c)', 'hex(0x6b3527)', 'hex(0x96513b)', 'hex(0xb87557)'),
  baksteenGeel: bricks('hex(0x9d9584)', 'hex(0x8c7547)', 'hex(0xb39c6b)', 'hex(0xcdbb8d)'),
  baksteenGrijs: bricks('hex(0x8f8d87)', 'hex(0x63625f)', 'hex(0x84827c)', 'hex(0xa5a29a)'),
} satisfies Record<string, Recipe>;
