import type { Recipe } from '../baker';

/** Nerf langs u. Geeft hoogte in x en een tint in y. */
export const GRAIN_GLSL = /* glsl */`
vec2 woodGrain(vec2 uv, vec2 period, float seed) {
  // Ringen die lang uitgerekt zijn, met een golf erin.
  float bend = fbm(uv * vec2(3.0, 6.0) * period / period.y + seed, vec2(3.0, 6.0) * period / period.y, 3);
  float across = uv.y * period.y + bend * 2.2;
  float rings = 0.5 + 0.5 * sin(6.2831853 * (across * 1.0));
  float fibre = fbm(vec2(uv.x * period.x, uv.y * period.y * 14.0) + seed * 3.0, vec2(period.x, period.y * 14.0), 4);
  return vec2(rings * 0.35 + fibre * 0.65, rings * 0.55 + bend * 0.45);
}`;

const wood = (dark: string, light: string, weather: number): Recipe => ({
  metres: [1.2, 0.3],
  relief: 0.0035,
  grain: 'long',
  glsl: /* glsl */`
    ${GRAIN_GLSL}
    void paint(vec2 uv, inout Paint p) {
      vec2 g = woodGrain(uv, vec2(6.0, 8.0), 4.0);
      float crack = smoothstep(0.8, 0.97, ridged(uv * vec2(5.0, 34.0), vec2(5.0, 34.0), 3)) * smoothstep(0.45, 0.7, noise(uv * vec2(4.0, 7.0) + 5.0, vec2(4.0, 7.0)));
      vec3 c = mix(${dark}, ${light}, clamp(g.y * 0.55 + g.x * 0.5, 0.0, 1.0));
      // Oud hout wordt zilvergrijs in de zon.
      float bleached = ${weather.toFixed(2)} * smoothstep(0.25, 0.8, fbm(uv * vec2(4.0, 6.0) + 21.0, vec2(4.0, 6.0), 4));
      c = mix(c, vec3(dot(c, vec3(0.33))) * vec3(1.12, 1.08, 1.02) + 0.04, bleached);
      p.color = c * (1.0 - crack * 0.7);
      p.height = 0.55 + (g.x - 0.5) * 0.55 - crack * 0.5;
      p.rough = 0.74 + 0.2 * g.x + crack * 0.1;
    }`,
});

export const timber = {
  hout: wood('hex(0x5f432b)', 'hex(0xa9825a)', 0.35),
  houtDonker: wood('hex(0x33241a)', 'hex(0x6b4d36)', 0.3),
  houtLicht: wood('hex(0x9c7a50)', 'hex(0xd6b688)', 0.1),
} satisfies Record<string, Recipe>;
