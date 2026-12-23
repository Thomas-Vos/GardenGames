import * as THREE from 'three';
import { FONT } from './palette';

/** Korrelige, in code getekende textures. Een vaste seed geeft overal hetzelfde beeld. */
export function seededRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 48271) % 2147483647;
    return state / 2147483647;
  };
}

type Random = () => number;
type Painter = (ctx: CanvasRenderingContext2D, random: Random, size: number) => void;

const pick = (random: Random, colors: readonly string[]) => colors[Math.floor(random() * colors.length)]!;

function createCanvas(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return { canvas, ctx: canvas.getContext('2d', { willReadFrequently: true })! };
}

function pixelTexture(size: number, seed: number, paint: Painter): THREE.CanvasTexture {
  const { canvas, ctx } = createCanvas(size, size);
  paint(ctx, seededRandom(seed), size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.NearestFilter;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 8;
  return texture;
}

/** Vloeiende ruis die aan de randen op zichzelf aansluit. */
function tileNoise(random: Random, cells: number, size: number): (x: number, y: number) => number {
  const grid = Array.from({ length: cells * cells }, random);
  const at = (x: number, y: number) => grid[(y % cells) * cells + (x % cells)]!;
  const smooth = (t: number) => t * t * (3 - 2 * t);
  return (px, py) => {
    const x = (px / size) * cells;
    const y = (py / size) * cells;
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const tx = smooth(x - x0);
    const ty = smooth(y - y0);
    const top = at(x0, y0) * (1 - tx) + at(x0 + 1, y0) * tx;
    const bottom = at(x0, y0 + 1) * (1 - tx) + at(x0 + 1, y0 + 1) * tx;
    return top * (1 - ty) + bottom * ty;
  };
}

/** Vlekken, vuil en korrel over een getekende texture. Elke laag is [aantal vlekken, sterkte]. */
function weather(ctx: CanvasRenderingContext2D, random: Random, size: number, layers: readonly (readonly [number, number])[]): void {
  const image = ctx.getImageData(0, 0, size, size);
  const noises = layers.map(([cells, strength]) => ({ noise: tileNoise(random, cells, size), strength }));
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let light = 1;
      for (const { noise, strength } of noises) light += (noise(x, y) - 0.5) * 2 * strength;
      const i = (y * size + x) * 4;
      for (let c = 0; c < 3; c++) image.data[i + c] = image.data[i + c]! * light;
    }
  }
  ctx.putImageData(image, 0, 0);
}

export const grass = () =>
  pixelTexture(256, 11, (ctx, random, size) => {
    ctx.fillStyle = '#5d6b41';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 13000; i++) {
      ctx.fillStyle = pick(random, ['#505f36', '#66764a', '#727f52', '#46552f', '#7f8059', '#586b3d']);
      ctx.fillRect(Math.floor(random() * size), Math.floor(random() * size), 1, 2 + Math.floor(random() * 3));
    }
    weather(ctx, random, size, [[5, 0.09], [16, 0.1], [size, 0.1]]);
  });

const PLANK_TONES = {
  fence: ['#8c7155', '#977a5c', '#81674c', '#a08363'],
  gate: ['#6d5340', '#765b47', '#634a39', '#7d624d'],
  sign: ['#a5845b', '#ae8d63', '#9c7c55', '#b4946b'],
};

/** Vier verticale planken per texture. */
export const planks = (base: keyof typeof PLANK_TONES) =>
  pixelTexture(128, base === 'fence' ? 23 : 29, (ctx, random, size) => {
    const width = size / 4;
    for (let plank = 0; plank < 4; plank++) {
      const left = plank * width;
      ctx.fillStyle = PLANK_TONES[base][plank]!;
      ctx.fillRect(left, 0, width, size);
      for (let i = 0; i < 46; i++) {
        ctx.fillStyle = random() > 0.4 ? 'rgba(40,26,14,0.13)' : 'rgba(255,240,215,0.1)';
        ctx.fillRect(left + 2 + Math.floor(random() * (width - 3)), Math.floor(random() * size), 1, 10 + Math.floor(random() * 50));
      }
      for (let i = 0; i < 2; i++) {
        const x = left + 7 + random() * (width - 14);
        const y = random() * size;
        for (const [radius, color] of [[3.4, 'rgba(50,32,18,0.3)'], [1.8, 'rgba(40,24,12,0.55)']] as const) {
          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.ellipse(x, y, radius, radius * 1.5, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.fillStyle = 'rgba(24,16,10,0.75)';
      ctx.fillRect(left, 0, 2, size);
      ctx.fillStyle = 'rgba(255,240,215,0.16)';
      ctx.fillRect(left + 2, 0, 1, size);
      ctx.fillStyle = '#45423e';
      for (const y of [12, size - 14]) ctx.fillRect(left + width / 2, y, 2, 2);
    }
    if (base !== 'sign') {
      // Opspattend vuil en groene aanslag onderaan.
      const dirt = ctx.createLinearGradient(0, size, 0, size * 0.6);
      dirt.addColorStop(0, 'rgba(44,48,26,0.55)');
      dirt.addColorStop(1, 'rgba(44,48,26,0)');
      ctx.fillStyle = dirt;
      ctx.fillRect(0, 0, size, size);
    }
    weather(ctx, random, size, [[6, 0.12], [24, 0.07], [size, 0.07]]);
  });

const BRICK_TONES = {
  shed: { joint: '#535b63', stones: ['#6a7783', '#74808b', '#626e79', '#7b8690'] },
  house: { joint: '#77746d', stones: ['#94918a', '#9c9992', '#89867f', '#a4a199'] },
  red: { joint: '#8a7d72', stones: ['#8d5a48', '#96614e', '#825140', '#9d6a56'] },
  yellow: { joint: '#8f8776', stones: ['#a8976f', '#b09f77', '#9e8d66', '#b7a681'] },
};
export type BrickTone = keyof typeof BRICK_TONES;

function paintBricks(ctx: CanvasRenderingContext2D, random: Random, size: number, tone: BrickTone, rows: number): void {
  const { joint, stones } = BRICK_TONES[tone];
  const height = size / rows;
  const width = height * 2;
  const columns = size / width;
  ctx.fillStyle = joint;
  ctx.fillRect(0, 0, size, size);
  for (let row = 0; row < rows; row++) {
    const colors = Array.from({ length: columns }, () => pick(random, stones));
    for (let column = 0; column <= columns; column++) {
      const x = column * width - (row % 2 ? width / 2 : 0);
      const y = row * height;
      ctx.fillStyle = colors[column % columns]!;
      ctx.fillRect(x + 1, y + 1, width - 2, height - 2);
      ctx.fillStyle = 'rgba(255,255,255,0.09)';
      ctx.fillRect(x + 1, y + 1, width - 2, 1);
      ctx.fillStyle = 'rgba(0,0,0,0.16)';
      ctx.fillRect(x + 1, y + height - 2, width - 2, 1);
    }
  }
}

/** Acht rijen stenen per texture. */
export const bricks = (tone: BrickTone) =>
  pixelTexture(128, tone === 'shed' ? 41 : 43, (ctx, random, size) => {
    paintBricks(ctx, random, size, tone, 8);
    weather(ctx, random, size, [[4, 0.1], [20, 0.09], [size, 0.09]]);
  });

/** Gevel met vier ramen, voor huizen in de verte. */
export const facade = (tone: BrickTone) =>
  pixelTexture(128, 47, (ctx, random, size) => {
    paintBricks(ctx, random, size, tone, 32);
    weather(ctx, random, size, [[4, 0.1], [size, 0.06]]);
    for (const x of [14, 78]) {
      for (const y of [14, 76]) {
        ctx.fillStyle = '#c9c5ba';
        ctx.fillRect(x, y, 36, 34);
        ctx.fillStyle = '#3c4a56';
        ctx.fillRect(x + 3, y + 3, 14, 28);
        ctx.fillRect(x + 19, y + 3, 14, 28);
        ctx.fillStyle = 'rgba(190,212,226,0.35)';
        ctx.fillRect(x + 3, y + 3, 14, 9);
        ctx.fillRect(x + 19, y + 3, 14, 9);
        ctx.fillStyle = '#8b877d';
        ctx.fillRect(x - 2, y + 34, 40, 3);
      }
    }
  });

/** Ruit met gordijnen erachter en de lucht erin weerspiegeld. */
export const windowPane = () =>
  pixelTexture(64, 97, (ctx, random, size) => {
    const fade = ctx.createLinearGradient(0, 0, 0, size);
    fade.addColorStop(0, '#5f7482');
    fade.addColorStop(0.5, '#38474f');
    fade.addColorStop(1, '#263036');
    ctx.fillStyle = fade;
    ctx.fillRect(0, 0, size, size);
    for (const left of [true, false]) {
      for (let i = 0; i < 11; i++) {
        ctx.fillStyle = i % 3 ? '#a39e90' : '#878376';
        ctx.fillRect(left ? i : size - 1 - i, 0, 1, size);
      }
    }
    ctx.fillStyle = 'rgba(205,222,232,0.13)';
    for (const [x, w] of [[20, 13], [38, 5]] as const) {
      ctx.beginPath();
      ctx.moveTo(x + 14, 0);
      ctx.lineTo(x + 14 + w, 0);
      ctx.lineTo(x + w - 14, size);
      ctx.lineTo(x - 14, size);
      ctx.fill();
    }
    weather(ctx, random, size, [[4, 0.08], [size, 0.04]]);
  });

export const kitchenFloor = () =>
  pixelTexture(64, 101, (ctx, random, size) => {
    for (let y = 0; y < 4; y++) {
      for (let x = 0; x < 4; x++) {
        ctx.fillStyle = (x + y) % 2 ? '#c9c1ad' : '#7c6a58';
        ctx.fillRect(x * 16, y * 16, 16, 16);
        ctx.fillStyle = 'rgba(0,0,0,0.25)';
        ctx.fillRect(x * 16, y * 16, 16, 1);
        ctx.fillRect(x * 16, y * 16, 1, 16);
      }
    }
    weather(ctx, random, size, [[5, 0.08], [size, 0.05]]);
  });

export const roofTiles = () =>
  pixelTexture(64, 49, (ctx, random, size) => {
    for (let y = 0; y < size; y += 8) {
      for (let x = 0; x < size; x += 8) {
        ctx.fillStyle = pick(random, ['#6b4a40', '#735046', '#62433a', '#7a574b']);
        ctx.fillRect(x, y, 8, 8);
        ctx.fillStyle = 'rgba(0,0,0,0.35)';
        ctx.fillRect(x, y + 6, 8, 2);
        ctx.fillRect(x, y, 1, 8);
      }
    }
    weather(ctx, random, size, [[4, 0.12], [size, 0.08]]);
  });

export const rug = () =>
  pixelTexture(128, 53, (ctx, random, size) => {
    ctx.fillStyle = '#d9d5c8';
    ctx.fillRect(0, 0, size, size);
    for (let x = 0; x < size; x += 32) {
      ctx.fillStyle = '#4a6d92';
      ctx.fillRect(x, 0, 16, size);
      ctx.fillStyle = '#3d5c7e';
      for (let y = x % 64 ? 0 : 8; y < size; y += 16) ctx.fillRect(x + 4, y, 8, 8);
    }
    // Weefsel
    ctx.fillStyle = 'rgba(30,28,22,0.12)';
    for (let y = 0; y < size; y += 2) ctx.fillRect(0, y, size, 1);
    weather(ctx, random, size, [[5, 0.08], [size, 0.08]]);
  });

export const stripes = () =>
  pixelTexture(64, 59, (ctx, random, size) => {
    ['#a4503f', '#cfc4a8', '#b58842', '#cfc4a8', '#4a7773', '#cfc4a8', '#a4503f', '#cfc4a8'].forEach((color, i) => {
      ctx.fillStyle = color;
      ctx.fillRect(0, i * 8, size, 8);
    });
    weather(ctx, random, size, [[6, 0.1], [size, 0.1]]);
  });

export const wicker = () =>
  pixelTexture(32, 61, (ctx, random, size) => {
    for (let y = 0; y < size; y += 4) {
      for (let x = 0; x < size; x += 4) {
        ctx.fillStyle = (x + y) % 8 ? '#77644f' : '#594a3a';
        ctx.fillRect(x, y, 4, 4);
        ctx.fillStyle = 'rgba(20,14,8,0.45)';
        ctx.fillRect(x, y + 3, 4, 1);
      }
    }
    weather(ctx, random, size, [[size, 0.12]]);
  });

export const leaves = () =>
  pixelTexture(64, 67, (ctx, random, size) => {
    ctx.fillStyle = '#34482a';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 620; i++) {
      ctx.fillStyle = pick(random, ['#48583a', '#546644', '#3f4e34', '#61734c', '#6e7d55', '#323f2b']);
      ctx.fillRect(Math.floor(random() * size), Math.floor(random() * size), 2 + Math.floor(random() * 2), 2);
    }
    weather(ctx, random, size, [[5, 0.14], [size, 0.08]]);
  });

/** Korte haren van kop naar staart; de kleur zelf komt uit het model. */
export const fur = () =>
  pixelTexture(128, 79, (ctx, random, size) => {
    ctx.fillStyle = '#dcdcdc';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 3600; i++) {
      ctx.fillStyle = pick(random, ['#f2f2f2', '#e6e6e6', '#cbcbcb', '#d8d8d8', '#bdbdbd']);
      ctx.fillRect(Math.floor(random() * size), Math.floor(random() * size), 1, 3 + Math.floor(random() * 5));
    }
    weather(ctx, random, size, [[7, 0.1], [size, 0.06]]);
    // Effen hoekje, zie `feathers`.
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, size - 4, 4, 4);
  });

/** Gladde huid met donkere vlekken. */
export const frogSkin = () =>
  pixelTexture(128, 89, (ctx, random, size) => {
    ctx.fillStyle = '#ececec';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 34; i++) {
      ctx.fillStyle = pick(random, ['rgba(40,48,24,0.42)', 'rgba(40,48,24,0.3)', 'rgba(255,255,255,0.4)']);
      ctx.beginPath();
      ctx.ellipse(8 + random() * (size - 16), 8 + random() * (size - 16), 3 + random() * 5, 3 + random() * 5, random() * 3, 0, Math.PI * 2);
      ctx.fill();
    }
    weather(ctx, random, size, [[8, 0.08], [size, 0.07]]);
    // Effen hoekje, zie `feathers`.
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, size - 4, 4, 4);
  });

/** Licht verenpatroon; de kleur zelf komt uit het model. */
export const feathers = () =>
  pixelTexture(128, 71, (ctx, random, size) => {
    ctx.fillStyle = '#dedede';
    ctx.fillRect(0, 0, size, size);
    // Van kop naar staart, zodat elke rij veren onder de vorige vandaan komt.
    for (let row = 16; row >= -1; row--) {
      const tones = Array.from({ length: 8 }, () => pick(random, ['#f0f0f0', '#e2e2e2', '#d6d6d6', '#e9e9e9']));
      for (let column = 0; column <= 8; column++) {
        const x = column * 16 + (row % 2 ? 8 : 0);
        for (const [offset, color] of [[0, '#b9b9b9'], [-1.5, tones[column % 8]!]] as const) {
          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.ellipse(x, row * 8 + offset, 8, 10, 0, 0, Math.PI);
          ctx.fill();
        }
      }
    }
    weather(ctx, random, size, [[8, 0.09], [32, 0.06], [size, 0.06]]);
    // Dit hoekje gebruiken onderdelen zonder veren, zoals snavel en poten.
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, size - 4, 4, 4);
  });
export const seeds = () =>
  pixelTexture(32, 73, (ctx, random, size) => {
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        ctx.fillStyle = pick(random, ['#b08d4c', '#957038', '#c5a768', '#7b5a2d', '#cdb989']);
        ctx.fillRect(x, y, 1, 1);
      }
    }
  });

/** Korrelig zand met kuiltjes waar een kip lag, en krassen van haar poten. */
export const sand = () =>
  pixelTexture(256, 83, (ctx, random, size) => {
    ctx.fillStyle = '#cdb07c';
    ctx.fillRect(0, 0, size, size);
    // Een kuiltje is donker aan de kant van de zon en heeft aan de andere kant een lichte rand.
    for (const [x, y, r] of [[70, 96, 36], [168, 150, 42], [196, 58, 26], [96, 196, 28]] as const) {
      for (const [dx, dy, size2, color] of [[-3, -3, 1.16, '236,214,168'], [0, 0, 1, '96,70,38'], [5, 6, 0.72, '205,176,124']] as const) {
        const fade = ctx.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r * size2);
        fade.addColorStop(0, `rgba(${color},0.55)`);
        fade.addColorStop(0.65, `rgba(${color},0.42)`);
        fade.addColorStop(1, `rgba(${color},0)`);
        ctx.fillStyle = fade;
        ctx.fillRect(0, 0, size, size);
      }
    }
    // Steeds drie krassen naast elkaar: de tenen van een poot.
    for (let i = 0; i < 26; i++) {
      const [x, y, angle, length] = [random() * size, random() * size, random() * Math.PI, 9 + random() * 12];
      for (const toe of [-4, 0, 4]) {
        for (const [shift, color] of [[0, 'rgba(98,72,40,0.5)'], [1.5, 'rgba(240,221,180,0.45)']] as const) {
          ctx.strokeStyle = color;
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(x - Math.sin(angle) * toe + shift, y + Math.cos(angle) * toe + shift);
          ctx.lineTo(x - Math.sin(angle) * toe * 1.5 + Math.cos(angle) * length + shift, y + Math.cos(angle) * toe * 1.5 + Math.sin(angle) * length + shift);
          ctx.stroke();
        }
      }
    }
    weather(ctx, random, size, [[6, 0.07], [40, 0.06], [size, 0.13]]);
  });

/** Zachte schaduw waar iets de grond raakt. */
export function contactShadow(): THREE.CanvasTexture {
  const { canvas, ctx } = createCanvas(64, 64);
  const fade = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  fade.addColorStop(0, 'rgba(0,0,0,1)');
  fade.addColorStop(0.5, 'rgba(0,0,0,0.65)');
  fade.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(canvas);
}

/** Donkere rand langs de voet van een muur; donker zit aan de bovenkant van het vlak. */
export function wallShadow(): THREE.CanvasTexture {
  const { canvas, ctx } = createCanvas(4, 64);
  const fade = ctx.createLinearGradient(0, 0, 0, 64);
  fade.addColorStop(0, 'rgba(0,0,0,1)');
  fade.addColorStop(0.35, 'rgba(0,0,0,0.4)');
  fade.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, 4, 64);
  return new THREE.CanvasTexture(canvas);
}

/** Rondom doorlopende lucht met zachte wolken en nevel boven de horizon. */
export function sky(): THREE.CanvasTexture {
  const width = 2048;
  const height = 1024;
  const { canvas, ctx } = createCanvas(width, height);
  const random = seededRandom(5);
  const fade = ctx.createLinearGradient(0, 0, 0, height);
  fade.addColorStop(0, '#5583ad');
  fade.addColorStop(0.3, '#86abc8');
  fade.addColorStop(0.47, '#c4d3da');
  fade.addColorStop(0.52, SKY_HORIZON);
  fade.addColorStop(1, SKY_HORIZON);
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, width, height);
  for (let i = 0; i < 34; i++) {
    const high = random();
    const cloudX = random() * width;
    const cloudY = height * (0.45 - high * 0.28);
    const scale = 0.45 + high;
    const length = (110 + random() * 170) * scale;
    for (let j = 0; j < 46; j++) {
      const along = random() * 2 - 1;
      const x = cloudX + along * length;
      const y = cloudY + (random() - 0.5) * 34 * scale * (1.1 - Math.abs(along));
      const radius = (14 + random() * 34) * scale * (1.15 - Math.abs(along) * 0.7);
      // Ook links en rechts van de rand, zodat er geen naad ontstaat.
      for (const shift of [-width, 0, width]) {
        const puff = ctx.createRadialGradient(x + shift, y, 0, x + shift, y, radius);
        puff.addColorStop(0, 'rgba(246,247,246,0.15)');
        puff.addColorStop(1, 'rgba(246,247,246,0)');
        ctx.fillStyle = puff;
        ctx.fillRect(x + shift - radius, y - radius, radius * 2, radius * 2);
      }
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.mapping = THREE.EquirectangularReflectionMapping;
  return texture;
}

export const SKY_HORIZON = '#d3dbdb';
/** Een getekend vlak met tekst dat je later opnieuw kunt beschrijven. */
export interface BoardLine {
  text: string;
  /** Deel van de hoogte van het bord. */
  size: number;
}

/** Zoveel smaller mogen letters worden voordat een regel in tweeën gaat. */
const SQUEEZE = 1.12;
/** Hoogte van een regel, vergeleken met de letters. */
const LINE = 1.1;

export class TextBoard {
  readonly texture: THREE.CanvasTexture;
  private readonly canvas = document.createElement('canvas');
  private last = '';
  private lines: readonly BoardLine[] = [];

  constructor(width: number, height: number, private readonly background: string, private readonly ink: string) {
    this.canvas.width = width;
    this.canvas.height = height;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 8;
    // Een canvas wacht niet op een lettertype, dus daarna nog een keer schrijven.
    if (document.fonts) void Promise.all([600, 700].map((weight) => document.fonts.load(`${weight} 20px Fredoka`))).then(() => this.draw(), () => {});
  }

  /** Regels van boven naar beneden. De eerste is de titel. */
  write(lines: readonly BoardLine[]): void {
    const key = JSON.stringify(lines);
    if (key === this.last) return;
    this.last = key;
    this.lines = lines;
    this.draw();
  }

  private draw(): void {
    const { width, height } = this.canvas;
    const ctx = this.canvas.getContext('2d')!;
    ctx.fillStyle = this.background;
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = this.ink;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const room = width * 0.92;
    const rows = this.lines.flatMap(({ text, size }, i) => {
      const weight = i ? 600 : 700;
      ctx.font = `${weight} ${height * size}px ${FONT}`;
      const words = text.split(' ');
      if (words.length === 1 || ctx.measureText(text).width <= room * SQUEEZE) return [{ text, size, weight }];
      const half = Math.ceil(words.length / 2);
      return [words.slice(0, half), words.slice(half)].map((part) => ({ text: part.join(' '), size, weight }));
    });
    // Past het samen niet, dan wordt alles even veel kleiner.
    const wanted = rows.reduce((sum, { size }) => sum + size * LINE, 0);
    const scale = Math.min(1, 0.94 / wanted);
    let y = height * (0.5 - (wanted * scale) / 2);
    for (const { text, size, weight } of rows) {
      const tall = height * size * scale;
      y += (tall * LINE) / 2;
      ctx.font = `${weight} ${tall}px ${FONT}`;
      ctx.fillText(text, width / 2, y, room);
      y += (tall * LINE) / 2;
    }
    this.texture.needsUpdate = true;
  }
}
