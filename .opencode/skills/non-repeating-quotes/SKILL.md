---
name: non-repeating-quotes
description: Enforce a Fisher-Yates shuffle-bag queue for both the 20+ Full-Effort Pillar quotes and 20+ Bird/Under-Effort reflection quotes so no quote ever repeats back-to-back in Tenacity Gravity.
---

# Non-Repeating Quotes

Use this skill whenever you create, edit or consume motivational quotes: `src/data/quotes.ts`,
`QuoteBanner.tsx`, `QuotesVaultDrawer.tsx`, the victory summary, or any engine callback that triggers
a quote. Covers FR-06 and `Rules.md` §3 ("No Repeated Quotes") and `Phasis.md` Phase 5.

## Hard Rules

### 1. Two separate pools, 20+ quotes each
- **Pillar pool** (`PILLAR_QUOTES`, 20+ entries): celebrates full-effort attempts — giving everything,
  rising after a fall, effort over outcome. Shown on a Rising Pillar rescue (`effort >= 0.85`).
- **Reflection pool** (`REFLECTION_QUOTES`, 20+ entries): honest, encouraging reminder that assuming
  failure before trying holds you back. Shown on bird collision or under-effort fall (`effort < 0.85`).
- The pools never mix and never share a single bag. Pillar rescues only draw from the pillar bag;
  reflections only draw from the reflection bag.
- Tone rules: encouraging, specific, non-preachy, age-appropriate for students; no shaming, no sarcasm,
  no repetition of the same sentence template. Each quote must be distinct.
- Types: keep quotes in `src/data/quotes.ts` as `readonly string[]` (or objects with `id` + `text`);
  IDs, if used, must be stable and unique within their pool.

### 2. Fisher-Yates shuffle bag only
- Never pick a quote with raw `Math.random()` indexing.
- Each pool owns its own bag: shuffle a full copy of the pool with Fisher-Yates, serve items from the
  end/front until exhausted, then reshuffle a fresh copy.
- **No back-to-back repeats even across resets:** when reshuffling for a new cycle, if the first item
  would equal the last item served from the previous cycle, swap it with another index (e.g. the last
  or a random different index). This guarantees the contract "no quote repeats until the entire pool
  has been shown" **and** "never the same quote twice in a row".
- Inject the RNG (default `Math.random`) so the bag is deterministic and testable.

```ts
export interface ShuffleBag<T> {
  next(): T;
  reset(): void;
  readonly remaining: number;
}

export function createShuffleBag<T>(items: readonly T[], rng: () => number = Math.random): ShuffleBag<T> {
  if (items.length === 0) throw new Error('ShuffleBag requires at least one item');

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
    // Prevent a repeat across the cycle boundary: the item that will be served next
    // (pool[pool.length - 1]) must not equal the last served item.
    if (pool.length > 1 && pool[pool.length - 1] === lastServed) {
      const swapIndex = pool.length - 1 - (1 + Math.floor(rng() * (pool.length - 1)));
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
```

### 3. App-level wiring (Phase 5)
- Create **one** pillar bag and **one** reflection bag for the whole app session (module singletons or
  refs created once), not one per event or per render.
- On `onPillarTriggered`: draw `pillarBag.next()`, push into the unlocked-quotes list, show the
  Amber-Gold `QuoteBanner` (~4.5s, non-blocking, `top: 76px`, frosted card, 4px accent bar).
- On `onReflectionTriggered` (bird hit or under-effort fall): draw `reflectionBag.next()`, push into the
  unlocked list, show the Indigo/Coral accented reflection banner.
- The same quote must never be displayed twice simultaneously or re-triggered by repeated events for
  one fall. Deduplicate by event instance (engine fires once per rescue / reset).
- **Play Again / New Run** resets both bags (`bag.reset()`); within a single run, never reset a bag on
  checkpoint reset, pause, or banner dismiss.
- Quotes Vault drawer lists unlocked quotes in reveal order; persist unlocked IDs with the existing
  namespaced storage helper (`src/lib/storage.ts`, `STORAGE_KEYS.unlockedQuotes`) — guarded read/write only.
- Victory screen may reference the check-in struggle plus counts of pillars/reflections; do not re-draw
  pool quotes there (use dedicated victory copy).

### 4. Randomness hygiene
- Only Fisher-Yates inside the bag may use randomness; every served quote comes from the shuffled bag.
- The bag copy must never mutate the original `items` array.
- Guard against duplicate entries in a source pool (each pool must contain distinct quotes).

## Anti-Patterns (do not do)

- `quotes[Math.floor(Math.random() * quotes.length)]` anywhere in the codebase.
- "Just avoid the last one" by rerolling randomly (can loop or bias) or by filtering only the last quote
  on every draw.
- One shared bag/pool for both pillar and reflection quotes.
- Resetting the bag on every trigger, every render, or when a banner closes.
- Showing a pillar quote on a bird hit or an under-effort fall (or vice versa).
- Blocking player controls while a quote banner is visible.

## Verification Checklist

- [ ] `PILLAR_QUOTES.length >= 20` and `REFLECTION_QUOTES.length >= 20`; all entries distinct and on-tone.
- [ ] Each pool has its own independent Fisher-Yates bag; no `Math.random()` quote picking outside the bag.
- [ ] Across `2 * pool.length` consecutive draws, every full cycle shows all items exactly once and no
      adjacent draws (including across the cycle boundary) are equal.
- [ ] Both bags verified independently, including cycle-boundary safety.
- [ ] Pillar trigger draws only pillar quotes; bird hit / under-effort fall draws only reflection quotes.
- [ ] `Play Again` resets both bags; pause/dismiss does not.
- [ ] Banner is non-blocking and accessible (`role="status"` / `aria-live="polite"` is fine for one line).
- [ ] `npm run build` passes with zero errors.
