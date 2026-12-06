// Sector map generation, celestial sites, orbital waystations, and transfer route math.
// All world positions lie in a 3600x3600 star system centered on Helios-A at (0, 0).

import { createSeededRandom, randomRange } from './prng.js';

export const SECTOR_RADIUS = 1780;
export const SOLAR_SCOOP_RADIUS = 250;
export const SOLAR_CORE_RADIUS = 96;

export const SITE_DEFINITIONS = [
  {
    id: 'thalassa-iv',
    name: 'Thalassa-IV',
    subtitle: 'Ringed Cryo-Giant',
    kind: 'planet',
    biome: 'cryo-ringed',
    ringBand: 1,
    angleOffset: -0.48,
    orbitRadius: 560,
    radius: 76,
    hasRings: true,
    landable: true,
    palette: { core: '#3aa4d8', rim: '#a5ecff', glow: 'rgba(84, 206, 255, 0.32)', ring: '#78d8f7' },
    yields: { isotopes: 24, data: 38, fuel: 22, credits: 140 },
    scanTag: 'CRYO-RINGED · LANDABLE [L]',
    discoveryText: '+22 Δv Fuel, +24 Isotopes from rings.',
    revealsId: 'obelisk-north',
  },
  {
    id: 'pyre-b',
    name: 'Pyre-B',
    subtitle: 'Volcanic Forge Moon',
    kind: 'planet',
    biome: 'volcanic',
    ringBand: 1,
    angleOffset: 0.36,
    orbitRadius: 500,
    radius: 46,
    hasRings: false,
    landable: true,
    palette: { core: '#d95326', rim: '#ffbe6b', glow: 'rgba(255, 118, 48, 0.36)', fissure: '#ffd166' },
    yields: { alloys: 34, data: 28, credits: 120 },
    scanTag: 'VOLCANIC FORGE · LANDABLE [L]',
    discoveryText: '+34 Alloys, +28 Survey Data extracted.',
    revealsId: 'kestrel-hub',
  },
  {
    id: 'kestrel-hub',
    name: 'Waystation Kestrel',
    subtitle: 'Inner Drydock & Refuel',
    kind: 'station',
    biome: 'waystation',
    ringBand: 1,
    angleOffset: -1.32,
    orbitRadius: 615,
    radius: 30,
    hasRings: false,
    palette: { core: '#d8a648', rim: '#ffe099', glow: 'rgba(244, 193, 94, 0.35)' },
    yields: { credits: 60 },
    scanTag: 'ORBITAL DRYDOCK · FUEL & UPGRADES',
    discoveryText: 'Docked at Kestrel Hub — Telemetry uplink synced.',
  },
  {
    id: 'veridia-prime',
    name: 'Veridia-Prime',
    subtitle: 'Tidal Ocean Biosphere',
    kind: 'planet',
    biome: 'oceanic',
    ringBand: 1,
    angleOffset: 1.52,
    orbitRadius: 670,
    radius: 46,
    hasRings: false,
    landable: true,
    palette: { core: '#259e88', rim: '#88f7d9', glow: 'rgba(66, 224, 184, 0.30)', land: '#6ec47e' },
    yields: { isotopes: 18, data: 52, credits: 185 },
    scanTag: 'OCEAN BIOSPHERE · LANDABLE [L]',
    discoveryText: 'Abyssal sonar logged (+52 Data, +185 CR).',
    revealsId: 'csv-meridien',
  },
  {
    id: 'kharos-cluster',
    name: 'Kharos Cluster',
    subtitle: 'Crystalline Asteroid Drift',
    kind: 'anomaly',
    biome: 'crystal',
    ringBand: 2,
    angleOffset: -2.28,
    orbitRadius: 920,
    radius: 34,
    hasRings: false,
    palette: { core: '#43c9b0', rim: '#c4fff4', glow: 'rgba(104, 245, 220, 0.34)' },
    yields: { alloys: 38, isotopes: 22, credits: 165 },
    scanTag: 'QUARTZ BELT · HIGH-DENSITY ORE',
    discoveryText: 'Resonant prism shards mined (+38 Alloys, +22 Isotopes).',
    revealsId: 'obelisk-west',
  },
  {
    id: 'csv-meridien',
    name: 'CSV Meridien',
    subtitle: 'Adrift Survey Hulk',
    kind: 'encounter',
    biome: 'derelict',
    ringBand: 2,
    angleOffset: 2.38,
    orbitRadius: 1030,
    radius: 30,
    hasRings: false,
    palette: { core: '#8d9fb8', rim: '#dce9f8', glow: 'rgba(170, 206, 255, 0.32)' },
    yields: { alloys: 24, data: 48, fuel: 18, credits: 190 },
    scanTag: 'DISTRESS TRANSPONDER · DERELICT',
    discoveryText: 'Recovered Meridien black box (+48 Data, +18 Δv Fuel).',
    encounterType: 'derelict',
    revealsId: 'aegis-7',
  },
  {
    id: 'cinder-k9',
    name: 'Cinder-K9',
    subtitle: 'Fractured Iron Core',
    kind: 'planet',
    biome: 'shattered',
    ringBand: 2,
    angleOffset: 0.88,
    orbitRadius: 1080,
    radius: 40,
    hasRings: true,
    palette: { core: '#9c6852', rim: '#f5b882', glow: 'rgba(235, 152, 92, 0.30)', ring: '#d89b72' },
    yields: { alloys: 46, data: 34, credits: 175 },
    scanTag: 'SHATTERED MANTLE · RARE CORE',
    discoveryText: 'Core bore sampled pre-collapse strata (+46 Alloys, +34 Data).',
    revealsId: 'obelisk-east',
  },
  {
    id: 'aegis-7',
    name: 'Waystation Aegis-7',
    subtitle: 'Rim Supply Outpost',
    kind: 'station',
    biome: 'waystation',
    ringBand: 2,
    angleOffset: 1.72,
    orbitRadius: 1180,
    radius: 32,
    hasRings: false,
    palette: { core: '#e0a943', rim: '#fff0ad', glow: 'rgba(244, 198, 92, 0.36)' },
    yields: { credits: 80 },
    scanTag: 'OUTER DRYDOCK · FUEL & UPGRADES',
    discoveryText: 'Aegis-7 Outpost cleared docking clamps.',
  },
  {
    id: 'obelisk-north',
    name: 'Obelisk Borealis',
    subtitle: 'Precursor Relay I',
    kind: 'obelisk',
    biome: 'obelisk',
    ringBand: 3,
    angleOffset: -1.42,
    orbitRadius: 1360,
    radius: 32,
    hasRings: false,
    palette: { core: '#24d4c6', rim: '#bafff8', glow: 'rgba(56, 238, 224, 0.44)' },
    yields: { isotopes: 28, data: 65, key: 1, credits: 240 },
    scanTag: 'HARMONIC OBELISK · KEY NODE I',
    discoveryText: 'Precursor Key I attuned (+1 Key, +65 Survey Data).',
    encounterType: 'obelisk',
    revealsId: 'astral-gate',
  },
  {
    id: 'obelisk-west',
    name: 'Obelisk Vesper',
    subtitle: 'Precursor Relay II',
    kind: 'obelisk',
    biome: 'obelisk',
    ringBand: 3,
    angleOffset: -2.92,
    orbitRadius: 1440,
    radius: 32,
    hasRings: false,
    palette: { core: '#37d6b4', rim: '#c4ffef', glow: 'rgba(72, 236, 198, 0.44)' },
    yields: { isotopes: 30, data: 65, key: 1, credits: 240 },
    scanTag: 'HARMONIC OBELISK · KEY NODE II',
    discoveryText: 'Precursor Key II attuned (+1 Key, +65 Survey Data).',
    encounterType: 'obelisk',
  },
  {
    id: 'obelisk-east',
    name: 'Obelisk Solis',
    subtitle: 'Precursor Relay III',
    kind: 'obelisk',
    biome: 'obelisk',
    ringBand: 3,
    angleOffset: 0.42,
    orbitRadius: 1480,
    radius: 32,
    hasRings: false,
    palette: { core: '#45d4e8', rim: '#cefaff', glow: 'rgba(84, 226, 248, 0.44)' },
    yields: { isotopes: 32, data: 70, key: 1, credits: 260 },
    scanTag: 'HARMONIC OBELISK · KEY NODE III',
    discoveryText: 'Precursor Key III attuned (+1 Key, +70 Survey Data).',
    encounterType: 'obelisk',
  },
  {
    id: 'nyx-ice-shelf',
    name: 'Nyx Shelf',
    subtitle: 'Cometary Cryo-Core',
    kind: 'planet',
    biome: 'comet',
    ringBand: 3,
    angleOffset: 2.86,
    orbitRadius: 1410,
    radius: 38,
    hasRings: false,
    landable: true,
    palette: { core: '#4d82cf', rim: '#cfe4ff', glow: 'rgba(116, 168, 248, 0.34)' },
    yields: { fuel: 38, isotopes: 30, data: 46, credits: 210 },
    scanTag: 'COMET GEYSER · LANDABLE [L]',
    discoveryText: 'Geyser tapped (+38 Δv Fuel, +30 ISO).',
    encounterType: 'geyser',
  },
  {
    id: 'astral-gate',
    name: 'Heliopause Gate',
    subtitle: 'Astral Rim Threshold',
    kind: 'gate',
    biome: 'gate',
    ringBand: 3,
    angleOffset: -0.58,
    orbitRadius: 1620,
    radius: 88,
    hasRings: true,
    palette: { core: '#f0b84c', rim: '#fff2be', glow: 'rgba(255, 206, 98, 0.50)', ring: '#50e4d8' },
    yields: { data: 120, credits: 500 },
    scanTag: 'ASTRAL GATE · REQUIRES 3 KEYS',
    discoveryText: 'Heliopause Astral Gate stabilized — Corridor open!',
  },
];

/** Reward multiplier scales up steeply from Inner Shoals (1x) to Deep Rim (4x). */
export function computeRewardTierByRadius(ringBand) {
  return ringBand === 3 ? 4 : ringBand === 2 ? 2 : 1;
}

export function createCelestialSite(def, rng) {
  const angle = def.angleOffset + randomRange(rng, -0.11, 0.11);
  const dist = def.orbitRadius + randomRange(rng, -24, 24);
  return {
    ...def,
    rewardMultiplier: computeRewardTierByRadius(def.ringBand),
    x: Math.cos(angle) * dist,
    y: Math.sin(angle) * dist,
    angle,
    dist,
    rotation: randomRange(rng, 0, Math.PI * 2),
    spinRate: def.kind === 'station' ? 0.35 : def.kind === 'gate' ? 0.25 : 0.08,
    ringTilt: randomRange(rng, -0.45, 0.45),
    discovered: def.ringBand === 1,
    surveyed: false,
    echoTimer: 0,
    echoColor: def.palette.rim,
    anomalyPings: [],
  };
}

export function createHazardPockets(rng) {
  const pockets = [];
  const count = 9;
  for (let i = 0; i < count; i += 1) {
    const angle = (i / count) * Math.PI * 2 + randomRange(rng, -0.2, 0.2);
    const dist = i % 2 === 0 ? randomRange(rng, 720, 960) : randomRange(rng, 1180, 1520);
    pockets.push({
      id: `nebula-pocket-${i}`,
      x: Math.cos(angle) * dist,
      y: Math.sin(angle) * dist,
      radius: randomRange(rng, 95, 145),
      kind: i % 3 === 0 ? 'ion-storm' : 'dust-shoal',
      intensity: randomRange(rng, 0.7, 1.2),
    });
  }
  return pockets;
}

export function createStarBackdrop(rng) {
  const stars = [];
  for (let i = 0; i < 400; i += 1) {
    stars.push({
      x: randomRange(rng, -2400, 2400),
      y: randomRange(rng, -2400, 2400),
      size: i % 15 === 0 ? 2.5 : i % 4 === 0 ? 1.55 : 0.9,
      parallax: i % 3 === 0 ? 0.28 : i % 2 === 0 ? 0.52 : 0.82,
      tint: i % 7 === 0 ? '#ffd8a4' : i % 5 === 0 ? '#9de7ff' : '#e6f0ff',
      alpha: randomRange(rng, 0.35, 0.96),
      twinklePhase: randomRange(rng, 0, Math.PI * 2),
    });
  }
  const nebulae = [];
  const innerHues = [
    ['rgba(24, 168, 178, 0.20)', 'rgba(16, 88, 132, 0.06)'],
    ['rgba(44, 138, 196, 0.18)', 'rgba(22, 72, 130, 0.05)'],
    ['rgba(218, 152, 62, 0.15)', 'rgba(130, 74, 28, 0.04)'],
  ];
  for (let i = 0; i < 16; i += 1) {
    const angle = randomRange(rng, 0, Math.PI * 2);
    const dist = randomRange(rng, 220, 1180);
    const pair = innerHues[i % innerHues.length];
    nebulae.push({
      x: Math.cos(angle) * dist,
      y: Math.sin(angle) * dist,
      radius: randomRange(rng, 250, 480),
      color: pair[0],
      edgeColor: pair[1],
    });
  }
  // Crimson Heliopause Veil in the Outer Rim around the Astral Gate.
  nebulae.push({
    x: 1350,
    y: -880,
    radius: 560,
    color: 'rgba(208, 56, 84, 0.28)',
    edgeColor: 'rgba(92, 22, 58, 0.08)',
  });
  for (let i = 0; i < 8; i += 1) {
    const angle = -0.58 + randomRange(rng, -0.9, 0.9);
    const dist = randomRange(rng, 1280, 1760);
    nebulae.push({
      x: Math.cos(angle) * dist,
      y: Math.sin(angle) * dist,
      radius: randomRange(rng, 320, 540),
      color: i % 2 === 0 ? 'rgba(204, 54, 78, 0.26)' : 'rgba(236, 122, 64, 0.20)',
      edgeColor: 'rgba(84, 24, 58, 0.07)',
    });
  }
  return { stars, nebulae };
}

export function createAsteroidBelt(rng) {
  const belt = [];
  for (let i = 0; i < 140; i += 1) {
    belt.push({
      angle: randomRange(rng, 0, Math.PI * 2),
      orbitRadius: randomRange(rng, 835, 955),
      orbitSpeed: randomRange(rng, 0.004, 0.011),
      size: i % 6 === 0 ? 3.2 : 1.7,
      crystalline: i % 4 === 0,
      alpha: randomRange(rng, 0.45, 0.92),
    });
  }
  return belt;
}

/** Build the complete deterministic star sector for a given seed. */
export function generateStarSector(seed) {
  const rng = createSeededRandom(seed);
  const sites = SITE_DEFINITIONS.map((def) => createCelestialSite(def, rng));
  const hazards = createHazardPockets(rng);
  const backdrop = createStarBackdrop(rng);
  const asteroidBelt = createAsteroidBelt(rng);

  const star = {
    id: 'helios-a',
    name: 'Helios-A',
    subtitle: 'G2V Solar Scoop Core',
    x: 0,
    y: 0,
    radius: SOLAR_CORE_RADIUS,
    scoopRadius: SOLAR_SCOOP_RADIUS,
  };

  return {
    seed,
    star,
    sites,
    hazards,
    backdrop,
    asteroidBelt,
    ringRadii: [600, 1080, 1540],
  };
}

/** Calculate fuel Δv estimate, flight ETA, and corridor hazard rating to a target site. */
export function computeTransferRoute(ship, targetSite, hazards) {
  if (!targetSite) return null;
  const dx = targetSite.x - ship.x;
  const dy = targetSite.y - ship.y;
  const distance = Math.hypot(dx, dy);
  const effectiveSpeed = Math.max(135, ship.maxSpeed * 0.72);
  const etaSeconds = Math.max(1, Math.round(distance / effectiveSpeed));
  const fuelEfficiency = 1 - ship.upgrades.drive * 0.12;
  const estimatedDeltaV = Number(((distance / 42) * fuelEfficiency).toFixed(1));

  let hazardCrossing = false;
  for (let i = 0; i < hazards.length; i += 1) {
    const hz = hazards[i];
    const segLenSq = dx * dx + dy * dy;
    if (segLenSq < 1) continue;
    const t = Math.max(0, Math.min(1, ((hz.x - ship.x) * dx + (hz.y - ship.y) * dy) / segLenSq));
    const nearX = ship.x + dx * t;
    const nearY = ship.y + dy * t;
    if (Math.hypot(nearX - hz.x, nearY - hz.y) < hz.radius + 16) {
      hazardCrossing = true;
      break;
    }
  }

  return {
    targetId: targetSite.id,
    targetName: targetSite.name,
    distance: Math.round(distance),
    estimatedDeltaV,
    etaSeconds,
    hazardCrossing,
    bearing: Math.atan2(dy, dx),
  };
}
