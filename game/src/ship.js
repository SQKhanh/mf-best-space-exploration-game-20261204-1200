// Explorer ship state, Newtonian thrust & drift physics, solar scooping, and ship upgrades.

import { SOLAR_CORE_RADIUS, SOLAR_SCOOP_RADIUS } from './galaxy.js';

export const UPGRADE_CATALOG = [
  {
    id: 'drive',
    key: '1',
    name: 'Plasma Thrusters',
    summary: '+18% thrust & -12% Δv burn',
    maxLevel: 3,
    baseCost: { credits: 140, alloys: 20, isotopes: 8 },
  },
  {
    id: 'tank',
    key: '2',
    name: 'Cryo-Fuel Cells',
    summary: '+30 max Δv capacity',
    maxLevel: 3,
    baseCost: { credits: 120, alloys: 18, isotopes: 10 },
  },
  {
    id: 'spectrometer',
    key: '3',
    name: 'Deep-Core Array',
    summary: '+140 scan range & +25% data',
    maxLevel: 3,
    baseCost: { credits: 150, alloys: 15, isotopes: 16 },
  },
  {
    id: 'hull',
    key: '4',
    name: 'Magneto-Shielding',
    summary: '+25 max Hull & ion resistance',
    maxLevel: 3,
    baseCost: { credits: 130, alloys: 26, isotopes: 6 },
  },
];

export function createExplorerShip() {
  return {
    name: 'ISV Astrolabe-9',
    x: -360,
    y: 160,
    vx: 18,
    vy: -12,
    angle: -0.45,
    angularVel: 0,
    radius: 17,
    thrusting: false,
    braking: false,
    boosting: false,
    rcsLeft: false,
    rcsRight: false,
    scooping: false,
    inHazard: false,
    fuel: 100,
    maxFuel: 100,
    hull: 100,
    maxHull: 100,
    scanRange: 470,
    maxSpeed: 295,
    cargo: {
      alloys: 12,
      isotopes: 6,
      data: 25,
      credits: 180,
      keys: 0,
    },
    upgrades: {
      drive: 0,
      tank: 0,
      spectrometer: 0,
      hull: 0,
    },
    targetId: 'thalassa-iv',
    routeMode: 'safe',
    wakeTrail: [],
    wakeTimer: 0,
  };
}

/** Predict curved inertial drift trajectory arc including solar gravity pull. */
export function predictDriftTrajectoryArc(ship, steps = 16, stepDt = 0.11) {
  const pts = [];
  let px = ship.x;
  let py = ship.y;
  let vx = ship.vx;
  let vy = ship.vy;
  const drag = Math.pow(0.86, stepDt);
  for (let i = 0; i < steps; i += 1) {
    const r = Math.max(120, Math.hypot(px, py));
    const pull = 3600 / (r * r);
    vx = vx * drag - (px / r) * pull * stepDt * 60;
    vy = vy * drag - (py / r) * pull * stepDt * 60;
    px += vx * stepDt;
    py += vy * stepDt;
    pts.push({ x: px, y: py });
  }
  return pts;
}

export function getUpgradeCost(def, currentLevel) {
  const mult = 1 + currentLevel * 0.65;
  return {
    credits: Math.round(def.baseCost.credits * mult),
    alloys: Math.round(def.baseCost.alloys * mult),
    isotopes: Math.round(def.baseCost.isotopes * mult),
  };
}

export function canAffordUpgrade(ship, def) {
  const lvl = ship.upgrades[def.id];
  if (lvl >= def.maxLevel) return false;
  const cost = getUpgradeCost(def, lvl);
  return (
    ship.cargo.credits >= cost.credits &&
    ship.cargo.alloys >= cost.alloys &&
    ship.cargo.isotopes >= cost.isotopes
  );
}

export function installShipUpgrade(ship, upgradeId) {
  const def = UPGRADE_CATALOG.find((item) => item.id === upgradeId);
  if (!def || !canAffordUpgrade(ship, def)) return { ok: false, reason: 'Insufficient resources or maxed' };

  const cost = getUpgradeCost(def, ship.upgrades[def.id]);
  ship.cargo.credits -= cost.credits;
  ship.cargo.alloys -= cost.alloys;
  ship.cargo.isotopes -= cost.isotopes;
  ship.upgrades[def.id] += 1;

  if (def.id === 'drive') {
    ship.maxSpeed = 295 + ship.upgrades.drive * 42;
  } else if (def.id === 'tank') {
    ship.maxFuel = 100 + ship.upgrades.tank * 30;
    ship.fuel = Math.min(ship.maxFuel, ship.fuel + 25);
  } else if (def.id === 'spectrometer') {
    ship.scanRange = 470 + ship.upgrades.spectrometer * 140;
  } else if (def.id === 'hull') {
    ship.maxHull = 100 + ship.upgrades.hull * 25;
    ship.hull = Math.min(ship.maxHull, ship.hull + 25);
  }
  return { ok: true, def, level: ship.upgrades[def.id] };
}

export function plotTargetRoute(ship, siteId) {
  ship.targetId = siteId;
}

/** Advance Newtonian ship motion, fuel burn, solar scooping, and hazard drag by dt seconds. */
export function updateExplorerShip(ship, input, sector, dt, particles) {
  const turnRate = 3.15;
  ship.rcsLeft = Boolean(input.left);
  ship.rcsRight = Boolean(input.right);

  if (input.left) ship.angle -= turnRate * dt;
  if (input.right) ship.angle += turnRate * dt;

  const canBurn = ship.fuel > 0.05;
  const boosting = Boolean(input.boost && input.thrust && ship.fuel > 1.5);
  ship.boosting = boosting;
  ship.thrusting = Boolean(input.thrust && canBurn);
  ship.braking = Boolean(input.brake && canBurn);

  const driveFactor = 1 + ship.upgrades.drive * 0.18;
  const fuelSaving = 1 - ship.upgrades.drive * 0.12;
  const accel = (boosting ? 390 : 235) * driveFactor;

  if (ship.thrusting) {
    ship.vx += Math.cos(ship.angle) * accel * dt;
    ship.vy += Math.sin(ship.angle) * accel * dt;
    const burnRate = (boosting ? 3.4 : 1.5) * fuelSaving;
    ship.fuel = Math.max(0, ship.fuel - burnRate * dt);
  } else if (ship.braking) {
    const damp = Math.max(0, 1 - 3.1 * dt);
    ship.vx *= damp;
    ship.vy *= damp;
    if (Math.hypot(ship.vx, ship.vy) > 4) {
      ship.fuel = Math.max(0, ship.fuel - 0.8 * fuelSaving * dt);
    }
  }

  // Gentle space-drag keeps maneuvering responsive while preserving visible drift arcs.
  const spaceDrag = Math.pow(0.86, dt);
  ship.vx *= spaceDrag;
  ship.vy *= spaceDrag;

  const speed = Math.hypot(ship.vx, ship.vy);
  const cap = boosting ? ship.maxSpeed * 1.4 : ship.maxSpeed;
  if (speed > cap) {
    const scale = cap / speed;
    ship.vx *= scale;
    ship.vy *= scale;
  }

  ship.x += ship.vx * dt;
  ship.y += ship.vy * dt;

  // Keep ship inside sector boundary with soft outer-rim bounce.
  const distFromStar = Math.hypot(ship.x, ship.y);
  if (distFromStar > 1750) {
    const nx = ship.x / distFromStar;
    const ny = ship.y / distFromStar;
    ship.x = nx * 1750;
    ship.y = ny * 1750;
    const outward = ship.vx * nx + ship.vy * ny;
    if (outward > 0) {
      ship.vx -= nx * outward * 1.3;
      ship.vy -= ny * outward * 1.3;
    }
  }

  // Solar corona scoop & core heat damage.
  ship.scooping = distFromStar < SOLAR_SCOOP_RADIUS && distFromStar > SOLAR_CORE_RADIUS + 18;
  if (ship.scooping) {
    ship.fuel = Math.min(ship.maxFuel, ship.fuel + 7.5 * dt);
  }
  if (distFromStar < SOLAR_CORE_RADIUS + 20) {
    const nx = ship.x / Math.max(1, distFromStar);
    const ny = ship.y / Math.max(1, distFromStar);
    ship.vx += nx * 260 * dt;
    ship.vy += ny * 260 * dt;
    const heatResist = 1 - ship.upgrades.hull * 0.16;
    ship.hull = Math.max(0, ship.hull - 14 * heatResist * dt);
  }

  // Hazard pocket drag & ion hull drain.
  ship.inHazard = false;
  for (let i = 0; i < sector.hazards.length; i += 1) {
    const hz = sector.hazards[i];
    if (Math.hypot(ship.x - hz.x, ship.y - hz.y) < hz.radius) {
      ship.inHazard = true;
      ship.vx *= Math.pow(0.72, dt);
      ship.vy *= Math.pow(0.72, dt);
      if (hz.kind === 'ion-storm') {
        const resist = 1 - ship.upgrades.hull * 0.22;
        ship.hull = Math.max(0, ship.hull - 4.2 * resist * dt);
      }
      break;
    }
  }

  // Record wake trail points deterministically.
  ship.wakeTimer += dt;
  if (ship.wakeTimer >= 0.05) {
    ship.wakeTimer = 0;
    ship.wakeTrail.push({ x: ship.x, y: ship.y, speed: Math.hypot(ship.vx, ship.vy) });
    if (ship.wakeTrail.length > 34) ship.wakeTrail.shift();
  }

  // Emit exhaust particles when thrusting or using RCS.
  if (ship.thrusting && particles) {
    const backAngle = ship.angle + Math.PI;
    particles.push({
      x: ship.x + Math.cos(backAngle) * 16,
      y: ship.y + Math.sin(backAngle) * 16,
      vx: ship.vx * 0.35 + Math.cos(backAngle) * (boosting ? 170 : 115),
      vy: ship.vy * 0.35 + Math.sin(backAngle) * (boosting ? 170 : 115),
      life: 0.42,
      maxLife: 0.42,
      size: boosting ? 4.4 : 3.2,
      color: boosting ? '#6cf7ff' : '#ffb84d',
    });
  }
}
