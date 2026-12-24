import type { Recipe } from '../baker';

/**
 * Holle dakpannen op ware grootte: 22 cm breed en elke rij 33 cm hoger. v loopt omhoog over het dak.
 * De golf zelf zit in het reliëf, dus het dakvlak mag plat zijn.
 */
const pantiles = (dark: string, middle: string, light: string, moss: number): Recipe => ({
  metres: [1.76, 1.98],
  relief: 0.08,
  scale: 2,
  cavity: 1,
  glsl: /* glsl */`
    /** Doorsnede van een pan: links een brede holte, rechts een rol die over de buurman valt. */
    float wave(float x) {
      float hollow = 0.3 * (x - 0.36) * (x - 0.36) / 0.13;
      float roll = 1.15 * cos(clamp((x - 0.83) / 0.23, -1.3, 1.3) * 1.5707963) - 0.15;
      // Zacht in elkaar over laten lopen.
      float blend = clamp(0.5 + 0.5 * (roll - hollow) / 0.16, 0.0, 1.0);
      return mix(hollow, roll, blend) + 0.16 * blend * (1.0 - blend);
    }
    void paint(vec2 uv, inout Paint p) {
      vec2 grid = vec2(8.0, 6.0);
      vec2 q = uv * grid;
      // Pannen liggen nooit precies recht.
      float column = floor(q.x);
      vec2 loose = hash2(vec2(mod(column, grid.x), mod(floor(q.y), grid.y)) + 21.0) - 0.5;
      float hang = (hash(vec2(mod(column, grid.x), mod(floor(q.y), grid.y) + 60.0)) - 0.5) * 0.03;
      // De onderrand is een beetje rond, met braampjes van het bakken.
      float y = q.y + hang + (cloud(uv, vec2(40.0, 6.0), 3, 7.0) - 0.5) * 0.018 + 0.022 * cos((fract(q.x) - 0.37) * 6.28);
      float row = floor(y), up = fract(y);
      vec2 id = vec2(mod(column, grid.x), mod(row, grid.y));
      vec4 r = hash4(id + 3.0), s = hash4(id + 50.0);
      float x = fract(q.x) + loose.x * 0.02;
      float shape = wave(clamp(x, 0.0, 1.0));
      // Bij de overlap ligt elke pan boven op de rij eronder.
      float thick = (1.0 - up) * 0.25 * smoothstep(0.0, 0.02, up);
      float under = up;

      float big = cloud(uv, 7.0, 5, r.x * 30.0), mid = cloud(uv, vec2(34.0, 20.0), 4, r.y * 30.0), sand = cloud(uv, 420.0, 2, 3.0);
      float pits = dots(uv, 120.0, 0.16, 5.0);
      vec3 tone = mix(${dark}, ${middle}, smoothstep(0.0, 0.55, r.z));
      tone = mix(tone, ${light}, smoothstep(0.6, 1.0, r.z) * 0.8);
      tone = grade(tone, 0.85 + 0.3 * s.x, 0.94 + 0.12 * s.y) * (0.82 + 0.24 * big + 0.14 * mid + 0.14 * (sand - 0.5));
      // Roet en regen lopen door de holte omlaag; de rol blijft schoner.
      float gutter = 1.0 - smoothstep(0.0, 0.3, shape);
      float soot = smoothstep(0.3, 0.85, cloud(uv, vec2(22.0, 8.0), 6, 9.0) + gutter * 0.2 - 0.08);
      tone = mix(tone, tone * vec3(0.58, 0.58, 0.58), soot * 0.5);
      tone = mix(tone, vec3(0.5, 0.48, 0.43), smoothstep(0.62, 0.85, mid * 0.5 + big * 0.5) * 0.25);
      // Korstmos in ronde plekjes, en kussentjes mos bij de onderrand.
      vec2 ragged = vec2(cloud(uv, 150.0, 3, 17.0), cloud(uv, 150.0, 3, 18.0)) - 0.5;
      vec3 spot = cells(uv * fit(vec2(30.0)) + ragged * 0.6, fit(vec2(30.0)), 0.95);
      float lichen = step(spot.z, 0.13) * (1.0 - smoothstep(0.1, 0.24, spot.x)) * smoothstep(0.3, 0.6, big);
      tone = mix(tone, spot.z < 0.03 ? vec3(0.5, 0.44, 0.27) : vec3(0.53, 0.53, 0.47), lichen * 0.5);
      float tuft = cloud(uv, 60.0, 4, 13.0);
      float green = smoothstep(0.59, 0.69, tuft * 0.45 + cloud(uv, 5.0, 4, 14.0) * 0.5 + (1.0 - smoothstep(0.0, 0.16, up)) * 0.1 + gutter * 0.06) * ${moss.toFixed(2)};
      vec3 mossy = mix(vec3(0.16, 0.17, 0.09), vec3(0.34, 0.35, 0.19), cloud(uv, 260.0, 2, 15.0));
      p.color = mix(tone * (1.0 - 0.3 * pits), mossy, green);
      p.height = 0.04 + 0.62 * shape + thick + (r.w - 0.5) * 0.05 * up + 0.01 * (mid - 0.5) + 0.005 * (sand - 0.5) - 0.008 * pits + green * 0.045 * (0.4 + tuft);
      p.rough = 0.78 + 0.1 * sand + 0.08 * soot + 0.12 * green;
      // Vlak onder de rand van de pan erboven is het donker.
      float shadow = smoothstep(1.0, 0.9, under);
      p.ao = (0.25 + 0.75 * shadow) * (0.5 + 0.5 * smoothstep(0.0, 0.6, shape)) * (0.45 + 0.55 * smoothstep(0.0, 0.07, x));
      p.color *= (0.7 + 0.3 * shadow) * (0.7 + 0.3 * smoothstep(0.0, 0.04, x));
    }`,
});

export const roof = {
  dakpan: pantiles('hex(0x553a32)', 'hex(0x70493b)', 'hex(0x875c4a)', 0.85),
  dakpanAntraciet: pantiles('hex(0x32353a)', 'hex(0x43474d)', 'hex(0x575b60)', 0.7),
  /** Dakleer met leislag: banen van een meter die elkaar overlappen. v loopt omhoog. */
  bitumen: {
    metres: [1.5, 1],
    relief: 0.007,
    glsl: /* glsl */`
      void paint(vec2 uv, inout Paint p) {
        vec2 n = fit(vec2(330.0));
        vec3 grit = cells(uv * n, n, 0.95), fine = cells(uv * n * 1.6 + 0.5, floor(n * 1.6), 0.95);
        float big = cloud(uv, 3.0, 6, 1.0), sag = cloud(uv, vec2(3.0, 5.0), 3, 2.0);
        vec3 chip = mix(vec3(0.2, 0.21, 0.215), vec3(0.42, 0.43, 0.425), grit.z * grit.z);
        chip = mix(chip, vec3(0.3, 0.32, 0.3), step(0.8, fract(grit.z * 9.0)));
        // Hier en daar zijn de korrels weg.
        float bald = smoothstep(0.62, 0.8, cloud(uv, 26.0, 4, 6.0) * 0.6 + big * 0.42);
        vec3 c = mix(chip * (0.75 + 0.5 * fine.z), vec3(0.13, 0.13, 0.13), bald * 0.75);
        c = mix(c, c * vec3(0.72, 0.74, 0.68), smoothstep(0.45, 0.8, cloud(uv, vec2(7.0, 5.0), 5, 7.0)) * 0.5);
        c = mix(c, vec3(0.27, 0.28, 0.16), smoothstep(0.58, 0.8, cloud(uv, 8.0, 6, 8.0)) * 0.35);
        // De naad, met een randje gesmolten teer eronder.
        float seam = uv.y + (cloud(uv, vec2(9.0, 1.0), 4, 9.0) - 0.5) * 0.012;
        float y = fract(seam + 0.5) - 0.5;
        float tar = smoothstep(-0.02 - 0.012 * cloud(uv, vec2(40.0, 1.0), 3, 12.0), -0.012, y) * (1.0 - smoothstep(-0.001, 0.001, y));
        c = mix(c, vec3(0.1, 0.1, 0.105), tar);
        p.color = c;
        float grains = (1.0 - smoothstep(0.1, 0.6, grit.x)) * (1.0 - bald) * (1.0 - tar);
        p.height = 0.2 + 0.32 * (sag - 0.5) + 0.16 * grains + 0.45 * (1.0 - fract(seam)) + 0.06 * tar;
        p.rough = mix(0.9, 0.5, max(tar, bald * 0.6));
      }`,
  },
  /** Zinken dak met een staande naad om de 60 cm. v loopt omhoog. */
  zinkdak: {
    metres: [1.2, 1.6],
    relief: 0.026,
    metal: 0.75,
    glsl: /* glsl */`
      void paint(vec2 uv, inout Paint p) {
        float x = (fract(uv.x * 2.0 + 0.5) - 0.5) * 0.6 + (cloud(uv, vec2(1.0, 3.0), 2, 3.0) - 0.5) * 0.004;
        float side = floor(uv.x * 2.0 + 0.5);
        float seam = 1.0 - smoothstep(0.004, 0.0075, abs(x));
        float foot = 1.0 - smoothstep(0.006, 0.03, abs(x));
        // Verweerd zink is dof blauwgrijs, met lichte wolken en strepen van de regen.
        float cloudy = cloud(uv, 7.0, 6, 1.0), streak = cloud(uv, vec2(60.0, 3.0), 5, 2.0), sand = cloud(uv, 520.0, 2, 4.0);
        vec3 c = mix(vec3(0.52, 0.545, 0.57), vec3(0.62, 0.64, 0.655), smoothstep(0.2, 0.8, cloudy * 0.7 + streak * 0.3));
        c *= 0.95 + 0.1 * sand + 0.05 * (hash(vec2(mod(side, 2.0), 8.0)) - 0.5);
        c = mix(c, vec3(0.75, 0.76, 0.75), smoothstep(0.55, 0.9, streak) * 0.25);
        c = mix(c, c * vec3(0.62, 0.62, 0.6), foot * (1.0 - seam) * (0.35 + 0.4 * streak));
        float oil = cloud(uv, vec2(2.0, 3.0), 2, 6.0);
        p.color = c;
        // Dun plaatwerk is nooit helemaal vlak.
        p.height = 0.1 + 0.07 * (oil - 0.5) + 0.82 * seam + 0.004 * (sand - 0.5);
        p.rough = 0.5 + 0.2 * cloudy + 0.12 * (streak - 0.5) + 0.12 * foot;
      }`,
  },
} satisfies Record<string, Recipe>;
