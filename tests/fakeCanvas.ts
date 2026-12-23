/** Net genoeg canvas om de tuin zonder browser op te bouwen. De plaatjes zelf blijven leeg. */
export function fakeCanvas() {
  const canvas = { width: 0, height: 0, style: {}, getContext: () => context };
  const context: object = new Proxy({} as Record<string, unknown>, {
    get(own, key: string) {
      if (key in own) return own[key];
      if (key === 'canvas') return canvas;
      if (key === 'getImageData' || key === 'createImageData') {
        return (...size: number[]) => {
          const [width, height] = size.slice(-2) as [number, number];
          return { width, height, data: new Uint8ClampedArray(width * height * 4) };
        };
      }
      if (key === 'measureText') return () => ({ width: 1 });
      if (key.startsWith('create')) return () => ({ addColorStop() {} });
      return () => undefined;
    },
    set(own, key: string, value) {
      own[key] = value;
      return true;
    },
  });
  return canvas;
}
