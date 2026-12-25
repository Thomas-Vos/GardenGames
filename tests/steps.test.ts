import { expect, it } from 'vitest';
import { Gradual, atOnce, pour, type Steps } from '../src/render/animals/steps';

/** Telt tot `end`, met na elk getal een pauze. */
function* count(end: number, log: number[]): Steps<number> {
  for (let i = 1; i <= end; i++) {
    log.push(i);
    yield;
  }
  return end;
}

it('doet per keer één stukje', () => {
  const log: number[] = [];
  const slow = new Gradual(() => count(3, log));
  expect(slow.advance()).toBe(false);
  expect(log).toEqual([1]);
  while (!slow.advance());
  expect(log).toEqual([1, 2, 3]);
});

it('maakt de rest meteen af als iemand erom vraagt, en maakt niets twee keer', () => {
  const log: number[] = [];
  const slow = new Gradual(() => count(5, log));
  slow.advance();
  expect(slow.get()).toBe(5);
  expect(slow.get()).toBe(5);
  expect(slow.advance()).toBe(true);
  expect(log).toEqual([1, 2, 3, 4, 5]);
});

it('laat ander werk erop wachten, ook als dat werk eerder klaar moet zijn', () => {
  const log: number[] = [];
  const shared = new Gradual(() => count(4, log));
  const double = () => new Gradual(function* () {
    return (yield* shared.wait()) * 2;
  });
  const [first, second] = [double(), double()];
  first.advance();
  expect(second.get()).toBe(8);
  expect(first.get()).toBe(8);
  expect(log).toEqual([1, 2, 3, 4]);
});

it('giet lijsten achter elkaar', () => {
  expect([...atOnce(pour(new Uint16Array(5), [1, 2], [], [3, 4, 5]))]).toEqual([1, 2, 3, 4, 5]);
});
