import type { Channel } from '../src/net/room';

export type Side = Channel & { closed: boolean; got: { type: string; [key: string]: unknown }[] };
/** Twee kanten van een lijn die meteen aankomt. */
export function line(): [Side, Side] {
  const make = () => ({ onMessage: null, onClose: null, closed: false, got: [] }) as unknown as Side;
  const [a, b] = [make(), make()];
  for (const [from, to] of [[a, b], [b, a]] as const) {
    from.send = (message) => {
      if (from.closed) return;
      to.got.push(message as Side['got'][number]);
      to.onMessage?.(message);
    };
    from.close = () => {
      if (from.closed) return;
      from.closed = to.closed = true;
      to.onClose?.();
    };
  }
  return [a, b];
}
