// Deterministic PRNG utilities (Mulberry32 + FNV-1a seed hashing).
// Guarantees identical star sectors, encounters, and particle motion for any seed.

/** Hash an arbitrary string or integer into a 32-bit unsigned seed. */
export function hashSeedString(input) {
  const text = String(input ?? '42');
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0) || 1;
}

/** Create a deterministic PRNG returning floats in [0, 1). */
export function createSeededRandom(seedInput) {
  let state = typeof seedInput === 'number'
    ? ((seedInput >>> 0) || 1)
    : hashSeedString(seedInput);

  return function nextFloat() {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function randomRange(rng, min, max) {
  return min + (max - min) * rng();
}

export function randomInt(rng, min, maxInclusive) {
  return Math.floor(randomRange(rng, min, maxInclusive + 1));
}

export function randomChoice(rng, items) {
  if (!items || items.length === 0) return null;
  return items[Math.floor(rng() * items.length)];
}
