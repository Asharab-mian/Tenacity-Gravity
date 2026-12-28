/**
 * Fisher-Yates shuffle bag.
 *
 * Items are served in a shuffled order until the pool is exhausted, then the
 * pool is reshuffled. Across a cycle boundary the first item of the fresh
 * shuffle is swapped away from the last item served, so no item ever repeats
 * back-to-back — even when the pool wraps around.
 */

export interface ShuffleBag<T> {
  next(): T;
  reset(): void;
  readonly remaining: number;
}

export function createShuffleBag<T>(items: readonly T[], rng: () => number = Math.random): ShuffleBag<T> {
  if (items.length === 0) throw new Error('ShuffleBag requires at least one item.');

  let pool: T[] = [];
  let lastServed: T | undefined;

  function shuffle(source: readonly T[]): T[] {
    const copy = [...source];
    for (let i = copy.length - 1; i > 0; i -= 1) {
      const j = Math.floor(rng() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  function refill(): void {
    pool = shuffle(items);
    // The next value served is pool[pool.length - 1]; keep it different from
    // the previous cycle's final value.
    if (pool.length > 1 && pool[pool.length - 1] === lastServed) {
      const swapIndex = Math.floor(rng() * (pool.length - 1));
      [pool[pool.length - 1], pool[swapIndex]] = [pool[swapIndex], pool[pool.length - 1]];
    }
  }

  refill();

  return {
    next(): T {
      if (pool.length === 0) refill();
      const value = pool.pop() as T;
      lastServed = value;
      return value;
    },
    reset(): void {
      lastServed = undefined;
      refill();
    },
    get remaining(): number {
      return pool.length;
    },
  };
}
