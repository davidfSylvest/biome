// Seeded deterministic PRNG (mulberry32). Never use Math.random inside the sim.
export class Rng {
  constructor(seed) { this.s = seed >>> 0; }
  next() {
    let a = (this.s = (this.s + 0x6d2b79f5) >>> 0);
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (t ^ (t >>> 14)) >>> 0;
  }
  /** integer in [0, n) */
  int(n) { return n <= 0 ? 0 : this.next() % n; }
  /** integer in [a, b] */
  range(a, b) { return a + this.int(b - a + 1); }
  /** true with probability p/1000 */
  permille(p) { return this.int(1000) < p; }
}

/** Hash a string to a uint32 (FNV-1a) — used to derive seeds deterministically. */
export function hashStr(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}
