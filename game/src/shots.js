// Deterministic simulation-driven screenshot scene staging for ?shot=scan|start|dock|rim.
// Drives the real world rules step-by-step (1/60s) with an autopilot so every frame is genuine.

import { computeTransferRoute } from './galaxy.js';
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
  triggerSiteEncounter,
} from './events.js';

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
  if (events.screen === 'play') {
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
    if (s % 160 === 30) triggerHarmonicScan(sim.ship, sim.scanner, null);
    const near = findNearestInteractable(sim.ship, sim.sector);
    if (near && near.id === target.id) {
      surveyCelestialSite(sim.ship, target, sim.sector, sim.scanner, sim.events.elapsed, sim.particles, null);
      break;
    }
  }
}

/** Advance the real simulation into one of four showcase states for screenshot capture. */
export function stageScreenshotScene(shotName, sim) {
  if (shotName === 'start') {
    sim.events.screen = 'start';
    sim.cam.x = 240;
    sim.cam.y = -40;
    sim.cam.zoom = 0.84;
    for (let i = 0; i < 90; i += 1) {
      stepWorld(sim, { left: false, right: false, thrust: false, brake: false, boost: false }, STEP);
    }
    return;
  }

  sim.events.screen = 'play';

  if (shotName === 'dock') {
    flyToAndSurvey(sim, 'pyre-b', 14);
    flyToAndSurvey(sim, 'veridia-prime', 14);
    flyToAndSurvey(sim, 'cinder-k9', 14);
    const station = sim.sector.sites.find((s) => s.id === 'aegis-7');
    if (station) {
      plotTargetRoute(sim.ship, station.id);
      for (let i = 0; i < 16 / STEP; i += 1) {
        const input = steerToward(sim.ship, station.x, station.y, true);
        stepWorld(sim, input, STEP);
        if (Math.hypot(sim.ship.x - station.x, sim.ship.y - station.y) <= station.radius + 55) break;
      }
      sim.cam.x = station.x;
      sim.cam.y = station.y;
      refuelAndRepairAtDock(sim.ship, sim.scanner, sim.events.elapsed, null);
      purchaseDockUpgrade(sim.ship, 0, sim.scanner, sim.events.elapsed, null);
      openWaystationDock(sim.events, station, sim.scanner, null);
    }
    return;
  }

  if (shotName === 'rim') {
    flyToAndSurvey(sim, 'pyre-b', 14);
    flyToAndSurvey(sim, 'kharos-cluster', 16);
    flyToAndSurvey(sim, 'obelisk-west', 18);
    const north = sim.sector.sites.find((s) => s.id === 'obelisk-north');
    const gate = sim.sector.sites.find((s) => s.id === 'astral-gate');
    if (gate) gate.discovered = true;
    if (north) {
      plotTargetRoute(sim.ship, north.id);
      for (let i = 0; i < 20 / STEP; i += 1) {
        const input = steerToward(sim.ship, north.x, north.y, true);
        stepWorld(sim, input, STEP);
        if (Math.hypot(sim.ship.x - north.x, sim.ship.y - north.y) <= north.radius + 64) break;
      }
      surveyCelestialSite(sim.ship, north, sim.sector, sim.scanner, sim.events.elapsed, sim.particles, null);
      sim.cam.x = north.x + 170;
      sim.cam.y = north.y + 40;
      triggerSiteEncounter(sim.events, north);
    }
    return;
  }

  // Default hero cover: 'scan' — active flight near Helios-A, Pyre-B, and ringed Thalassa-IV with live scan echoes.
  flyToAndSurvey(sim, 'pyre-b', 12);
  flyToAndSurvey(sim, 'kestrel-hub', 12);
  refuelAndRepairAtDock(sim.ship, sim.scanner, sim.events.elapsed, null);

  const thalassa = sim.sector.sites.find((s) => s.id === 'thalassa-iv');
  if (thalassa) {
    plotTargetRoute(sim.ship, thalassa.id);
    const approachX = thalassa.x - 245;
    const approachY = thalassa.y + 125;
    for (let i = 0; i < 14 / STEP; i += 1) {
      const input = steerToward(sim.ship, approachX, approachY, false);
      stepWorld(sim, input, STEP);
      if (Math.hypot(sim.ship.x - approachX, sim.ship.y - approachY) < 42) break;
    }

    // Bank slightly off velocity vector so plasma flame, RCS plume, and drift arrow are distinct, then emit scan!
    triggerHarmonicScan(sim.ship, sim.scanner, null);
    for (let i = 0; i < 42; i += 1) {
      stepWorld(sim, { left: true, right: false, thrust: true, brake: false, boost: false }, STEP);
    }
    sim.cam.x = (sim.ship.x + thalassa.x) * 0.5 - 30;
    sim.cam.y = (sim.ship.y + thalassa.y) * 0.5 + 10;
    sim.cam.zoom = 0.88;
    computeTransferRoute(sim.ship, thalassa, sim.sector.hazards);
  }
}
