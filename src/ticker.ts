/**
 * Roept `onTick` regelmatig aan, ook als het tabblad op de achtergrond staat.
 * Een gewone timer wordt daar afgeknepen, een timer in een worker niet. Zo valt
 * een tuin niet stil als de host even een ander tabblad opent.
 */
export function startTicker(intervalMs: number, onTick: () => void): void {
  const source = `setInterval(() => postMessage(0), ${intervalMs});`;
  const url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
  try {
    const worker = new Worker(url);
    worker.onmessage = onTick;
    worker.onerror = () => {
      worker.terminate();
      setInterval(onTick, intervalMs);
    };
  } catch {
    setInterval(onTick, intervalMs);
  }
}
