const DEFAULT_NON_ZERO_SEED = 0x6d2b79f5;

export class SeededPrng {
  private stateValue: number;

  constructor(state: number) {
    this.stateValue = state >>> 0 || DEFAULT_NON_ZERO_SEED;
  }

  static fromSeed(seed: string): SeededPrng {
    return new SeededPrng(hashSeed(seed));
  }

  static restore(state: number): SeededPrng {
    return new SeededPrng(state);
  }

  get state(): number {
    return this.stateValue;
  }

  nextUint32(): number {
    let value = this.stateValue;
    value ^= value << 13;
    value ^= value >>> 17;
    value ^= value << 5;
    this.stateValue = value >>> 0;
    return this.stateValue;
  }

  nextFloat(): number {
    return this.nextUint32() / 0x1_0000_0000;
  }

  nextInt(minInclusive: number, maxExclusive: number): number {
    if (!Number.isInteger(minInclusive) || !Number.isInteger(maxExclusive)) {
      throw new Error('PRNG integer bounds must be integers.');
    }
    if (maxExclusive <= minInclusive) {
      throw new Error('PRNG maximum must be greater than minimum.');
    }
    return minInclusive + Math.floor(this.nextFloat() * (maxExclusive - minInclusive));
  }

  fork(namespace: string): SeededPrng {
    if (namespace.trim().length === 0) {
      throw new Error('PRNG namespace must not be empty.');
    }
    return SeededPrng.fromSeed(`${this.stateValue}:${namespace}`);
  }
}

function hashSeed(seed: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < seed.length; index += 1) {
    hash ^= seed.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}
