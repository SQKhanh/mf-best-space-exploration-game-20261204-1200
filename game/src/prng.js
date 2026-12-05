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

function hashGrid(seed, ix, iy) {
  let h = (seed ^ Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Smooth 2D value noise in [0, 1] for deterministic planet textures and terrain. */
export function valueNoise2D(seed, x, y) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hashGrid(seed, ix, iy);
  const b = hashGrid(seed, ix + 1, iy);
  const c = hashGrid(seed, ix, iy + 1);
  const d = hashGrid(seed, ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

/** Multi-octave fractal Brownian motion noise in [0, 1]. */
export function fbmNoise2D(seed, x, y, octaves = 4) {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let freq = 1;
  for (let i = 0; i < octaves; i += 1) {
    sum += valueNoise2D(seed + i * 97, x * freq, y * freq) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.02;
  }
  return norm > 0 ? sum / norm : 0;
}
