import * as THREE from 'three';

/** Grove, in code getekende textures. Een vaste seed geeft overal hetzelfde beeld. */
export function seededRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 48271) % 2147483647;
    return state / 2147483647;
  };
}

type Painter = (ctx: CanvasRenderingContext2D, random: () => number, size: number) => void;

function pixelTexture(size: number, seed: number, paint: Painter): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  paint(canvas.getContext('2d')!, seededRandom(seed), size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.NearestFilter;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  return texture;
}

function speckle(ctx: CanvasRenderingContext2D, random: () => number, size: number, colors: string[]): void {
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      ctx.fillStyle = colors[Math.floor(random() * colors.length)]!;
      ctx.fillRect(x, y, 1, 1);
    }
  }
}

export const grass = () =>
  pixelTexture(32, 11, (ctx, random, size) => {
    speckle(ctx, random, size, ['#6fa544', '#69a040', '#76ac49', '#6fa544', '#64983c']);
    for (let i = 0; i < 26; i++) {
      ctx.fillStyle = random() > 0.5 ? '#86ba55' : '#588a36';
      ctx.fillRect(Math.floor(random() * size), Math.floor(random() * size), 1, 2);
    }
  });

/** Vier verticale planken per texture. */
export const planks = (base: 'fence' | 'gate' | 'sign') =>
  pixelTexture(32, base === 'fence' ? 23 : 29, (ctx, random, size) => {
    const tones = {
      fence: ['#a9764a', '#b18052', '#a06f45', '#b5875a'],
      gate: ['#8f5f3b', '#986741', '#885936', '#9d6d47'],
      sign: ['#c89a63', '#cfa26b', '#c3945d', '#d2a772'],
    }[base];
    const width = size / 4;
    for (let plank = 0; plank < 4; plank++) {
      ctx.fillStyle = tones[plank]!;
      ctx.fillRect(plank * width, 0, width, size);
      for (let i = 0; i < 9; i++) {
        ctx.fillStyle = random() > 0.5 ? 'rgba(60,30,10,0.16)' : 'rgba(255,230,190,0.14)';
        ctx.fillRect(plank * width + 1 + Math.floor(random() * (width - 2)), Math.floor(random() * size), 1, 3 + Math.floor(random() * 9));
      }
      ctx.fillStyle = 'rgba(45,24,10,0.6)';
      ctx.fillRect(plank * width, 0, 1, size);
    }
  });

export const bricks = (tone: 'shed' | 'house') =>
  pixelTexture(32, tone === 'shed' ? 41 : 43, (ctx, random, size) => {
    const tones =
      tone === 'shed'
        ? { joint: '#5d6b78', stones: ['#7c8e9e', '#8496a6', '#748696', '#8b9dac'] }
        : { joint: '#8b8a86', stones: ['#a9a8a3', '#b1b0ab', '#a2a19c', '#b7b6b1'] };
    ctx.fillStyle = tones.joint;
    ctx.fillRect(0, 0, size, size);
    for (let row = 0; row < 4; row++) {
      const shift = row % 2 ? -8 : 0;
      for (let column = 0; column < 3; column++) {
        ctx.fillStyle = tones.stones[(row * 3 + (column % 2) + Math.floor(random() * 2)) % 4]!;
        ctx.fillRect(shift + column * 16 + 1, row * 8 + 1, 15, 7);
      }
    }
  });

export const rug = () =>
  pixelTexture(32, 53, (ctx, random, size) => {
    speckle(ctx, random, size, ['#f1efe6', '#ebe9df', '#f5f3eb']);
    for (let x = 0; x < size; x += 8) {
      ctx.fillStyle = '#3d6ea8';
      ctx.fillRect(x, 0, 4, size);
      ctx.fillStyle = '#34608f';
      for (let y = x % 16 ? 0 : 2; y < size; y += 4) ctx.fillRect(x + 1, y, 2, 2);
    }
  });

export const stripes = () =>
  pixelTexture(16, 59, (ctx, _random, size) => {
    ['#d9553f', '#f3e6c8', '#e6a23c', '#f3e6c8', '#3f8f8b', '#f3e6c8', '#d9553f', '#f3e6c8'].forEach((color, i) => {
      ctx.fillStyle = color;
      ctx.fillRect(0, i * 2, size, 2);
    });
  });

export const wicker = () =>
  pixelTexture(16, 61, (ctx, _random, size) => {
    for (let y = 0; y < size; y += 2) {
      for (let x = 0; x < size; x += 2) {
        ctx.fillStyle = (x + y) % 4 ? '#b98d57' : '#94693b';
        ctx.fillRect(x, y, 2, 2);
      }
    }
  });

export const leaves = () =>
  pixelTexture(16, 67, (ctx, random, size) => {
    speckle(ctx, random, size, ['#3f7a37', '#47853d', '#376e31', '#549447']);
  });

export const feathers = () =>
  pixelTexture(16, 71, (ctx, random, size) => {
    speckle(ctx, random, size, ['#8f9bab', '#97a3b2', '#8994a4', '#929eae']);
  });

export const seeds = () =>
  pixelTexture(16, 73, (ctx, random, size) => {
    speckle(ctx, random, size, ['#e0b354', '#c8923a', '#efd08a', '#a87434', '#f4dfa8']);
  });

/** Een getekend vlak met tekst dat je later opnieuw kunt beschrijven. */
export class TextBoard {
  readonly texture: THREE.CanvasTexture;
  private readonly canvas = document.createElement('canvas');
  private last = '';

  constructor(width: number, height: number, private readonly background: string, private readonly ink: string) {
    this.canvas.width = width;
    this.canvas.height = height;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 8;
  }

  /** Regels van boven naar beneden. `size` is een deel van de hoogte. */
  write(lines: { text: string; size: number }[]): void {
    const key = JSON.stringify(lines);
    if (key === this.last) return;
    this.last = key;
    const { width, height } = this.canvas;
    const ctx = this.canvas.getContext('2d')!;
    ctx.fillStyle = this.background;
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = this.ink;
    ctx.lineWidth = height * 0.03;
    ctx.strokeRect(height * 0.05, height * 0.05, width - height * 0.1, height * 0.9);
    ctx.fillStyle = this.ink;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const total = lines.reduce((sum, line) => sum + line.size * 1.2, 0);
    let y = height * (0.5 - total / 2);
    for (const { text, size } of lines) {
      y += height * size * 0.6;
      ctx.font = `bold ${height * size}px "Trebuchet MS", Verdana, sans-serif`;
      ctx.fillText(text, width / 2, y, width * 0.86);
      y += height * size * 0.6;
    }
    this.texture.needsUpdate = true;
  }
}
