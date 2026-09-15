/**
 * Seeded deterministic PRNG (mulberry32) — the ONLY source of randomness
 * anywhere in the Simulation Engine. Mission section 14's requirement
 * ("si el seed es igual, debe producir el mismo resultado") is enforced by
 * construction: every stochastic element (sensor reading jitter/confidence)
 * pulls from a generator seeded once from `SimulationConfig.seed`, never
 * from `Math.random()`. Core agent movement/zone/event logic needs no
 * randomness at all and stays fully deterministic without touching this.
 */
function hashSeed(seed: string): number {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return h >>> 0;
}

export interface SeededRng {
  /** Next float in [0, 1). */
  next(): number;
}

export function createSeededRng(seed: string): SeededRng {
  let a = hashSeed(seed) || 1; // mulberry32 requires a non-zero state
  return {
    next(): number {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
  };
}
