// Continuous deterministic simulation timeline for all 4 v3 showcase checkpoints.
// Checkpoints 1 -> 2 -> 3 -> 4 execute sequentially on one expedition so SOL, SITES, KEYS, and upgrades stay 100% consistent.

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

/** Stage one of the 4 sequential checkpoints along a single continuous run. */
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

  // ---- CHECKPOINT 1 (Cover): SOL ~01:20, SITES 3/13, KEYS 0/3 ----
  flyToAndSurvey(sim, 'pyre-b', 14);
  flyToAndSurvey(sim, 'veridia-prime', 15);
  flyToAndSurvey(sim, 'kestrel-hub', 15);
  refuelAndRepairAtDock(sim.ship, sim.scanner, sim.events.elapsed, null);
  padOrbitTime(sim, 78);

  const thalassa = sim.sector.sites.find((s) => s.id === 'thalassa-iv');
  if (shotName === 'cover' || shotName === 'scan') {
    if (thalassa) {
      plotTargetRoute(sim.ship, thalassa.id);
      const ax = thalassa.x - 320;
      const ay = thalassa.y + 85;
      for (let i = 0; i < 16 / STEP; i += 1) {
        const input = steerToward(sim.ship, ax, ay, false);
        stepWorld(sim, input, STEP);
        if (Math.hypot(sim.ship.x - ax, sim.ship.y - ay) < 42) break;
      }
      for (let i = 0; i < 60; i += 1) {
        if (i === 4) triggerHarmonicScan(sim.ship, sim.scanner, null);
        stepWorld(sim, { left: true, right: false, thrust: true, brake: false, boost: false }, STEP);
      }
      sim.cam.x = (sim.ship.x + thalassa.x) * 0.5 - 35;
      sim.cam.y = (sim.ship.y + thalassa.y) * 0.5 + 15;
      sim.cam.zoom = 0.86;
    }
    return;
  }

  // ---- CHECKPOINT 2 (Surface Rover + Discovery Landed): SOL ~02:45, SITES 6/13, KEYS 1/3 ----
  flyToAndSurvey(sim, 'thalassa-iv', 15);
  flyToAndSurvey(sim, 'kharos-cluster', 17);
  flyToAndSurvey(sim, 'csv-meridien', 17);
  padOrbitTime(sim, 160);

  const veridia = sim.sector.sites.find((s) => s.id === 'veridia-prime');
  const surface = createSurfaceExpedition(veridia, sim.ship, sim.seed);
  sim.events.activeSurface = surface;
  sim.events.screen = 'surface';
  for (let i = 0; i < 245; i += 1) {
    const moveRight = surface.rover.x < 245;
    updateSurfaceRover(
      surface,
      { left: false, right: moveRight, interact: i > 130 },
      sim.ship,
      sim.scanner,
      sim.events.elapsed,
      STEP,
      null,
    );
    advanceMissionClock(sim.events, sim.ship, sim.sector, sim.scanner, STEP, null);
    if (i === 185) triggerSeismicScan(surface, null);
  }
  if (shotName === 'rover') {
    const monolith = surface.nodes.find((n) => n.kind === 'precursor-monolith');
    if (monolith) surface.rover.drillingNodeId = monolith.id;
    return;
  }

  // Ascend back to orbit cleanly with Cipher Key I & excavated cargo intact.
  sim.events.activeSurface = null;
  sim.events.screen = 'play';

  // ---- CHECKPOINT 3 (Holo-Starchart & Safe vs Risk): SOL ~04:30, SITES 9/13, KEYS 2/3, maxFuel 130 ----
  flyToAndSurvey(sim, 'cinder-k9', 18);
  flyToAndSurvey(sim, 'obelisk-north', 18);
  flyToAndSurvey(sim, 'aegis-7', 18);
  padOrbitTime(sim, 268);

  const aegis = sim.sector.sites.find((s) => s.id === 'aegis-7');
  refuelAndRepairAtDock(sim.ship, sim.scanner, sim.events.elapsed, null);
  purchaseDockUpgrade(sim.ship, 1, sim.scanner, sim.events.elapsed, null); // Cryo-Cells Lv.1 (maxFuel=130)
  purchaseDockUpgrade(sim.ship, 0, sim.scanner, sim.events.elapsed, null); // Plasma Thrusters Lv.1
  purchaseDockUpgrade(sim.ship, 0, sim.scanner, sim.events.elapsed, null); // Plasma Thrusters Lv.2
  refuelAndRepairAtDock(sim.ship, sim.scanner, sim.events.elapsed, null);

  if (shotName === 'starchart' || shotName === 'dock') {
    plotTargetRoute(sim.ship, 'obelisk-east');
    selectRouteVariant(sim.ship, 'safe');
    openWaystationDock(sim.events, aegis, sim.scanner, null);
    return;
  }

  // ---- CHECKPOINT 4 (Astral Gate Awakening Climax): SOL ~06:15, SITES 13/13, KEYS 3/3 ----
  flyToAndSurvey(sim, 'obelisk-west', 20);
  flyToAndSurvey(sim, 'obelisk-east', 20);
  flyToAndSurvey(sim, 'nyx-ice-shelf', 20);
  padOrbitTime(sim, 368);

  const gate = sim.sector.sites.find((s) => s.id === 'astral-gate');
  if (gate) {
    gate.discovered = true;
    plotTargetRoute(sim.ship, gate.id);
    const gx = gate.x - 240;
    const gy = gate.y + 10;
    for (let i = 0; i < 20 / STEP; i += 1) {
      const input = steerToward(sim.ship, gx, gy, true);
      stepWorld(sim, input, STEP);
      if (Math.hypot(sim.ship.x - gx, sim.ship.y - gy) < 34) break;
    }
    // Aim directly toward the Gate portal aperture so DRIFT arrow leads cleanly into the vortex.
    const desired = Math.atan2(gate.y - sim.ship.y, gate.x - sim.ship.x);
    sim.ship.angle = desired;
    for (let i = 0; i < 18; i += 1) {
      stepWorld(sim, { left: false, right: false, thrust: true, brake: false, boost: true }, STEP);
    }
    gate.surveyed = true;
    sim.cam.x = (sim.ship.x + gate.x) * 0.5 + 10;
    sim.cam.y = (sim.ship.y + gate.y) * 0.5 + 14;
    sim.cam.zoom = 0.88;
    finishExpedition(sim.events, sim.ship, sim.sector, 'gate-victory', sim.scanner, null);
  }
}
