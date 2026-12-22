/** Een vast rekenwerkje van ongeveer 3 milliseconden op een MacBook. */
function yardstick(): number {
  let sum = 0;
  for (let i = 0; i < 100_000; i++) sum += Math.sin(i * 0.013 + sum * 1e-6);
  return sum;
}

function timeOf(run: () => unknown): number {
  const start = performance.now();
  run();
  return performance.now() - start;
}

/**
 * Hoeveel keer zo lang iets duurt als het vaste rekenwerkje. Zo telt niet hoe snel deze computer is.
 * De snelste van een paar keer telt, want de computer kan net met iets anders bezig zijn.
 */
export function effort(render: (seed: number) => unknown, seeds: readonly number[]): number {
  let fastest = Infinity;
  let reference = Infinity;
  for (const seed of seeds) {
    fastest = Math.min(fastest, timeOf(() => render(seed)));
    reference = Math.min(reference, timeOf(yardstick));
  }
  return fastest / reference;
}
