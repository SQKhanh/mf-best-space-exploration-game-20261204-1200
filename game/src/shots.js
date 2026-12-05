// Deterministic simulation-driven screenshot staging for all 4 v2 showcase frames.
// Advances real simulation steps so SOL time and surveyed SITES increase monotonically.

import { updateExplorerShip, plotTargetRoute } from './ship.js';
import {
  triggerHarmonicScan,
  updateScanPulses,
  surveyCelestialSite,
  findNearestInteractable,
} from './scanner.js';
import {
  advanceMissionClock,
  openWaystationDock,
  refuelAndRepairAtDock,
  purchaseDockUpgrade,
  finishExpedition,
} from './events.js';
import {
  createSurfaceExpedition,
  updateSurfaceRover,
  triggerSeismicScan,
} from './surface-rover.js';
import { selectRouteVariant } from './route-planner.js';

const STEP = 1 / 60;

function steerToward(ship, tx, ty, boost = false) {
  const dx = tx - ship.x;
  const dy = ty - ship.y;
  const dist = Math.hypot(dx, dy);
  const desired = Math.atan2(dy, dx);
  let diff = desired - ship.angle;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;

  return {
    left: diff < -0.07,
    right: diff > 0.07,
    thrust: Math.abs(diff) < 0.95 && dist > 38,
    brake: dist <= 38,
    boost: boost && dist > 200,
  };
}

function stepWorld(sim, input, dt) {
  const { ship, sector, scanner, events, particles, cam } = sim;
  for (let i = 0; i < sector.sites.length; i += 1) {
    sector.sites[i].rotation += sector.sites[i].spinRate * dt;
  }
  if (events.screen === 'play' || events.screen === 'surface') {
    updateExplorerShip(ship, input, sector, dt, particles);
    updateScanPulses(scanner, sector, events.elapsed, dt, null);
    advanceMissionClock(events, ship, sector, scanner, dt, null);
  }
  for (let i = particles.length - 1; i >= 0; i -= 1) {
    const pt = particles[i];
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.life -= dt;
    if (pt.life <= 0) particles.splice(i, 1);
  }
  cam.x += (ship.x - cam.x) * Math.min(1, dt * 6);
  cam.y += (ship.y - cam.y) * Math.min(1, dt * 6);
}

function flyToAndSurvey(sim, siteId, maxSeconds) {
  const target = sim.sector.sites.find((s) => s.id === siteId);
  if (!target) return;
  plotTargetRoute(sim.ship, target.id);
  const steps = Math.round(maxSeconds / STEP);
  for (let s = 0; s < steps; s += 1) {
    const input = steerToward(sim.ship, target.x, target.y, true);
    stepWorld(sim, input, STEP);
    if (s % 180 === 40) triggerHarmonicScan(sim.ship, sim.scanner, null);
    const near = findNearestInteractable(sim.ship, sim.sector);
    if (near && near.id === target.id) {
      surveyCelestialSite(sim.ship, target, sim.sector, sim.scanner, sim.events.elapsed, sim.particles, null);
      break;
    }
  }
}

function padOrbitTime(sim, targetSeconds) {
  while (sim.events.elapsed < targetSeconds) {
    stepWorld(sim, { left: false, right: true, thrust: false, brake: true, boost: false }, STEP);
  }
}

/** Stage one of the 4 showcase scenes from real simulation state. */
export function stageScreenshotScene(shotName, sim) {
  if (shotName === 'start') {
    sim.events.screen = 'start';
    sim.cam.x = -120;
    sim.cam.y = 40;
    sim.cam.zoom = 0.90;
    for (let i = 0; i < 90; i += 1) {
      stepWorld(sim, { left: false, right: false, thrust: false, brake: false, boost: false }, STEP);
    }
    return;
  }

  sim.events.screen = 'play';

  // Shot 1 (Cover): SOL ~01:15, SITES 3/13, KEYS 0/3 — active orbital scan near Thalassa-IV & Helios-A.
  if (shotName === 'cover' || shotName === 'scan') {
    flyToAndSurvey(sim, 'pyre-b', 14);
    flyToAndSurvey(sim, 'veridia-prime', 15);
    flyToAndSurvey(sim, 'kestrel-hub', 15);
    refuelAndRepairAtDock(sim.ship, sim.scanner, sim.events.elapsed, null);
    padOrbitTime(sim, 72);

    const thalassa = sim.sector.sites.find((s) => s.id === 'thalassa-iv');
    if (thalassa) {
      plotTargetRoute(sim.ship, thalassa.id);
      const ax = thalassa.x - 245;
      const ay = thalassa.y + 115;
      for (let i = 0; i < 16 / STEP; i += 1) {
        const input = steerToward(sim.ship, ax, ay, false);
        stepWorld(sim, input, STEP);
        if (Math.hypot(sim.ship.x - ax, sim.ship.y - ay) < 42) break;
      }
      triggerHarmonicScan(sim.ship, sim.scanner, null);
      for (let i = 0; i < 42; i += 1) {
        stepWorld(sim, { left: true, right: false, thrust: true, brake: false, boost: false }, STEP);
      }
      sim.cam.x = (sim.ship.x + thalassa.x) * 0.5 - 30;
      sim.cam.y = (sim.ship.y + thalassa.y) * 0.5 + 15;
      sim.cam.zoom = 0.88;
    }
    return;
  }

  // Shot 2 (Surface Rover): SOL ~02:40, SITES 6/13, KEYS 1/3 — Rover drilling Precursor Monolith on Veridia-Prime.
  if (shotName === 'rover') {
    const inner = ['pyre-b', 'kestrel-hub', 'thalassa-iv', 'kharos-cluster', 'obelisk-north', 'veridia-prime'];
    for (let i = 0; i < inner.length; i += 1) {
      flyToAndSurvey(sim, inner[i], 18);
    }
    padOrbitTime(sim, 152);
    const veridia = sim.sector.sites.find((s) => s.id === 'veridia-prime');
    const surface = createSurfaceExpedition(veridia, sim.ship, sim.seed);
    sim.events.activeSurface = surface;
    sim.events.screen = 'surface';

    // Drive rover toward the Precursor Monolith, emit seismic wave, and fire mining laser beam!
    for (let i = 0; i < 200; i += 1) {
      const targetX = 248;
      const moveRight = surface.rover.x < targetX - 10;
      updateSurfaceRover(
        surface,
        { left: false, right: moveRight, interact: i > 135 },
        sim.ship,
        sim.scanner,
        sim.events.elapsed,
        STEP,
        null,
      );
      advanceMissionClock(sim.events, sim.ship, sim.sector, sim.scanner, STEP, null);
      if (i === 145) triggerSeismicScan(surface, null);
    }
    return;
  }

  // Shot 3 (Holo-Starchart + Side Engineering Bay): SOL ~04:15, SITES 9/13, KEYS 2/3.
  if (shotName === 'starchart' || shotName === 'dock') {
    const route = [
      'pyre-b', 'kestrel-hub', 'thalassa-iv', 'veridia-prime', 'kharos-cluster',
      'csv-meridien', 'cinder-k9', 'obelisk-north', 'obelisk-west',
    ];
    for (let i = 0; i < route.length; i += 1) {
      flyToAndSurvey(sim, route[i], 18);
      if (i === 3) refuelAndRepairAtDock(sim.ship, sim.scanner, sim.events.elapsed, null);
    }
    padOrbitTime(sim, 255);
    const aegis = sim.sector.sites.find((s) => s.id === 'aegis-7');
    if (aegis) {
      for (let i = 0; i < 16 / STEP; i += 1) {
        const input = steerToward(sim.ship, aegis.x, aegis.y, true);
        stepWorld(sim, input, STEP);
        if (Math.hypot(sim.ship.x - aegis.x, sim.ship.y - aegis.y) <= aegis.radius + 52) break;
      }
      refuelAndRepairAtDock(sim.ship, sim.scanner, sim.events.elapsed, null);
      purchaseDockUpgrade(sim.ship, 1, sim.scanner, sim.events.elapsed, null);
      purchaseDockUpgrade(sim.ship, 0, sim.scanner, sim.events.elapsed, null);
      refuelAndRepairAtDock(sim.ship, sim.scanner, sim.events.elapsed, null);
      plotTargetRoute(sim.ship, 'astral-gate');
      selectRouteVariant(sim.ship, 'safe');
      openWaystationDock(sim.events, aegis, sim.scanner, null);
    }
    return;
  }

  // Shot 4 (Astral Gate Awakening): SOL ~06:10, SITES 12/13, KEYS 3/3 — 3 resonance beams + portal vortex!
  const preOuter = [
    'pyre-b', 'kestrel-hub', 'thalassa-iv', 'veridia-prime', 'kharos-cluster',
    'csv-meridien', 'cinder-k9', 'aegis-7', 'obelisk-north', 'obelisk-west',
  ];
  for (let i = 0; i < preOuter.length; i += 1) {
    flyToAndSurvey(sim, preOuter[i], 19);
    if (i === 7) refuelAndRepairAtDock(sim.ship, sim.scanner, sim.events.elapsed, null);
  }
  padOrbitTime(sim, 330);
  flyToAndSurvey(sim, 'obelisk-east', 20);
  flyToAndSurvey(sim, 'nyx-ice-shelf', 20);
  padOrbitTime(sim, 370);
  const gate = sim.sector.sites.find((s) => s.id === 'astral-gate');
  if (gate) {
    gate.discovered = true;
    plotTargetRoute(sim.ship, gate.id);
    const gx = gate.x - 245;
    const gy = gate.y + 30;
    for (let i = 0; i < 22 / STEP; i += 1) {
      const input = steerToward(sim.ship, gx, gy, true);
      stepWorld(sim, input, STEP);
      if (Math.hypot(sim.ship.x - gx, sim.ship.y - gy) < 38) break;
    }
    for (let i = 0; i < 24; i += 1) {
      stepWorld(sim, { left: false, right: false, thrust: true, brake: false, boost: true }, STEP);
    }
    sim.cam.x = (sim.ship.x + gate.x) * 0.5 + 15;
    sim.cam.y = (sim.ship.y + gate.y) * 0.5 + 15;
    sim.cam.zoom = 0.90;
    finishExpedition(sim.events, sim.ship, sim.sector, 'gate-victory', sim.scanner, null);
  }
}
