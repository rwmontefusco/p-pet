/** RNG determinístico (mulberry32). A seed vai em todo log e bug report para reproduzir a partida. */
export interface Rng {
  readonly seed: number;
  /** Estado interno, salvo no snapshot para retomar a partida no mesmo ponto. */
  state: number;
  next(): number;
  int(minInclusive: number, maxInclusive: number): number;
  pick<T>(items: readonly T[]): T;
}

export function createRng(seed: number, state = seed): Rng {
  const rng: Rng = {
    seed,
    state: state >>> 0,
    next() {
      rng.state = (rng.state + 0x6d2b79f5) >>> 0;
      let t = rng.state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
    int(min, max) {
      return min + Math.floor(rng.next() * (max - min + 1));
    },
    pick(items) {
      if (items.length === 0) throw new Error("pick() em lista vazia");
      return items[Math.floor(rng.next() * items.length)]!;
    },
  };
  return rng;
}

export function randomSeed(): number {
  return Math.floor(Math.random() * 2 ** 31);
}
