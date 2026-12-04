// Main entry point for Heliopause: Deep Rim Survey.
// Connects fixed-step simulation, keyboard/mouse controls, Web Audio, Canvas rendering, and ?shot= staging.

import { generateStarSector, computeTransferRoute } from './galaxy.js';
import { createExplorerShip, updateExplorerShip, plotTargetRoute } from './ship.js';
import {
  createScannerState,
  triggerHarmonicScan,
  updateScanPulses,
  findNearestInteractable,
  surveyCelestialSite,
  recordDiscoveryEntry,
} from './scanner.js';
import {
  createMissionEventsState,
  advanceMissionClock,
  openWaystationDock,
  refuelAndRepairAtDock,
  tradeSurveyDataAtDock,
  purchaseDockUpgrade,
  triggerSiteEncounter,
  resolveEncounterChoice,
  finishExpedition,
} from './events.js';
import { createSpaceAudioEngine } from './audio.js';
import {
  VIEWPORT,
  renderDeepSpaceBackdrop,
  renderCelestialSystem,
  renderTransferCorridor,
  renderHarmonicScans,
  renderSpaceParticles,
  renderAstrolabeShip,
} from './render-world.js';
import {
  renderFlightHud,
  renderSurveyChronicle,
  renderSectorMinimap,
  renderStartBriefing,
  renderWaystationModal,
  renderEncounterModal,
  renderMissionDebrief,
} from './render-hud.js';
import { stageScreenshotScene } from './shots.js';

const FIXED_STEP = 1 / 60;
const params = new URLSearchParams(window.location.search);
const shotParam = params.get('shot');
const seedParam = params.get('seed') || '42';

const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('sr-status');
const audio = createSpaceAudioEngine();

let sim = createSimulation(seedParam);
let hitboxes = [];
let mapExpanded = false;
let animTime = 0;

const keysDown = new Set();

function createSimulation(seed) {
  const sector = generateStarSector(seed);
  const ship = createExplorerShip();
  const scanner = createScannerState();
  const events = createMissionEventsState();
  return {
    seed,
    sector,
    ship,
    scanner,
    events,
    particles: [],
    cam: { x: ship.x, y: ship.y, zoom: 0.94 },
  };
}

function announceStatus(message) {
  if (statusEl) statusEl.textContent = message;
}

function resetExpedition() {
  sim = createSimulation(seedParam);
  sim.events.screen = 'play';
  mapExpanded = false;
  announceStatus('New expedition launched.');
}

function handleInteractAction() {
  if (sim.events.screen !== 'play') return;
  const site = findNearestInteractable(sim.ship, sim.sector);
  if (!site) {
    triggerHarmonicScan(sim.ship, sim.scanner, audio);
    return;
  }

  if (site.kind === 'station') {
    openWaystationDock(sim.events, site, sim.scanner, audio);
    announceStatus(`Docked at ${site.name}.`);
    return;
  }

  if (site.kind === 'gate') {
    if (sim.ship.cargo.keys >= 3) {
      surveyCelestialSite(sim.ship, site, sim.sector, sim.scanner, sim.events.elapsed, sim.particles, audio);
      finishExpedition(sim.events, sim.ship, sim.sector, 'gate-victory', sim.scanner, audio);
      announceStatus('Heliopause Astral Gate crossed!');
    } else {
      recordDiscoveryEntry(
        sim.scanner,
        sim.events.elapsed,
        'Astral Gate Locked',
        `Requires 3 Precursor Keys (${sim.ship.cargo.keys}/3 attuned).`,
        'info',
      );
      announceStatus(`Astral Gate needs 3 keys (${sim.ship.cargo.keys}/3).`);
    }
    return;
  }

  const res = surveyCelestialSite(
    sim.ship,
    site,
    sim.sector,
    sim.scanner,
    sim.events.elapsed,
    sim.particles,
    audio,
  );
  if (res.surveyed) {
    announceStatus(`Surveyed ${site.name}.`);
    if (site.encounterType) {
      triggerSiteEncounter(sim.events, site);
    }
  }
}

function handleButtonAction(id) {
  audio.unlock();
  if (id === 'launch') {
    sim.events.screen = 'play';
    audio.playStationChime();
    announceStatus('Astrolabe-9 launched.');
  } else if (id === 'restart') {
    resetExpedition();
  } else if (id === 'scan') {
    triggerHarmonicScan(sim.ship, sim.scanner, audio);
  } else if (id === 'interact') {
    handleInteractAction();
  } else if (id === 'map') {
    mapExpanded = !mapExpanded;
  } else if (id === 'audio') {
    const muted = audio.toggleMute();
    announceStatus(muted ? 'Audio muted.' : 'Audio unmuted.');
  } else if (id === 'undock') {
    sim.events.screen = 'play';
    sim.events.dockedStation = null;
  } else if (id === 'refuel') {
    refuelAndRepairAtDock(sim.ship, sim.scanner, sim.events.elapsed, audio);
  } else if (id === 'trade') {
    tradeSurveyDataAtDock(sim.ship, sim.scanner, sim.events.elapsed, audio);
  } else if (id === 'extract') {
    finishExpedition(sim.events, sim.ship, sim.sector, 'extracted', sim.scanner, audio);
  } else if (id.startsWith('upgrade-')) {
    const idx = Number(id.slice('upgrade-'.length));
    purchaseDockUpgrade(sim.ship, idx, sim.scanner, sim.events.elapsed, audio);
  } else if (id.startsWith('choice-')) {
    const idx = Number(id.slice('choice-'.length));
    resolveEncounterChoice(sim.events, sim.ship, idx, sim.scanner, audio);
  }
}

function screenToCanvasCoords(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  const scaleX = VIEWPORT.width / Math.max(1, rect.width);
  const scaleY = VIEWPORT.height / Math.max(1, rect.height);
  return {
    x: (clientX - rect.left) * scaleX,
    y: (clientY - rect.top) * scaleY,
  };
}

function findClickedWorldSite(cx, cy) {
  const wx = sim.cam.x + (cx - VIEWPORT.width * 0.5) / sim.cam.zoom;
  const wy = sim.cam.y + (cy - VIEWPORT.height * 0.5) / sim.cam.zoom;
  let best = null;
  let bestDist = Infinity;
  for (let i = 0; i < sim.sector.sites.length; i += 1) {
    const site = sim.sector.sites[i];
    const dist = Math.hypot(site.x - wx, site.y - wy);
    if (dist <= site.radius + 36 && dist < bestDist) {
      best = site;
      bestDist = dist;
    }
  }
  return best;
}

window.addEventListener('keydown', (ev) => {
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(ev.code)) {
    ev.preventDefault();
  }
  audio.unlock();
  keysDown.add(ev.code);

  if (sim.events.screen === 'start') {
    if (ev.code === 'Enter' || ev.code === 'Space') {
      handleButtonAction('launch');
    }
    return;
  }
  if (sim.events.screen === 'end') {
    if (ev.code === 'KeyR' || ev.code === 'Enter') {
      resetExpedition();
    }
    return;
  }
  if (sim.events.screen === 'dock') {
    if (ev.code === 'Escape') handleButtonAction('undock');
    else if (ev.code === 'KeyF') handleButtonAction('refuel');
    else if (ev.code === 'KeyT') handleButtonAction('trade');
    else if (ev.code === 'KeyX') handleButtonAction('extract');
    else if (ev.code === 'Digit1') handleButtonAction('upgrade-0');
    else if (ev.code === 'Digit2') handleButtonAction('upgrade-1');
    else if (ev.code === 'Digit3') handleButtonAction('upgrade-2');
    else if (ev.code === 'Digit4') handleButtonAction('upgrade-3');
    return;
  }
  if (sim.events.screen === 'encounter') {
    if (ev.code === 'Digit1') handleButtonAction('choice-0');
    else if (ev.code === 'Digit2') handleButtonAction('choice-1');
    else if (ev.code === 'Digit3') handleButtonAction('choice-2');
    return;
  }

  if (ev.code === 'Space') triggerHarmonicScan(sim.ship, sim.scanner, audio);
  else if (ev.code === 'KeyE') handleInteractAction();
  else if (ev.code === 'KeyM') mapExpanded = !mapExpanded;
  else if (ev.code === 'KeyV') handleButtonAction('audio');
});

window.addEventListener('keyup', (ev) => {
  keysDown.delete(ev.code);
});

canvas.addEventListener('pointerdown', (ev) => {
  audio.unlock();
  const pt = screenToCanvasCoords(ev.clientX, ev.clientY);
  for (let i = hitboxes.length - 1; i >= 0; i -= 1) {
    const box = hitboxes[i];
    if (pt.x >= box.x && pt.x <= box.x + box.w && pt.y >= box.y && pt.y <= box.y + box.h) {
      handleButtonAction(box.id);
      return;
    }
  }
  if (sim.events.screen === 'play') {
    const site = findClickedWorldSite(pt.x, pt.y);
    if (site) {
      plotTargetRoute(sim.ship, site.id);
      announceStatus(`Course plotted to ${site.name}.`);
    }
  }
});

function readActiveInput() {
  return {
    left: keysDown.has('KeyA') || keysDown.has('ArrowLeft'),
    right: keysDown.has('KeyD') || keysDown.has('ArrowRight'),
    thrust: keysDown.has('KeyW') || keysDown.has('ArrowUp'),
    brake: keysDown.has('KeyS') || keysDown.has('ArrowDown'),
    boost: keysDown.has('ShiftLeft') || keysDown.has('ShiftRight'),
  };
}

function stepSimulation(dt) {
  animTime += dt;
  for (let i = 0; i < sim.sector.sites.length; i += 1) {
    sim.sector.sites[i].rotation += sim.sector.sites[i].spinRate * dt;
  }
  if (sim.events.screen === 'play') {
    const input = readActiveInput();
    updateExplorerShip(sim.ship, input, sim.sector, dt, sim.particles);
    audio.setThrust(sim.ship.thrusting, sim.ship.boosting);
    updateScanPulses(sim.scanner, sim.sector, sim.events.elapsed, dt, audio);
    advanceMissionClock(sim.events, sim.ship, sim.sector, sim.scanner, dt, audio);
  } else {
    audio.setThrust(false, false);
  }

  for (let i = sim.particles.length - 1; i >= 0; i -= 1) {
    const pt = sim.particles[i];
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.life -= dt;
    if (pt.life <= 0) sim.particles.splice(i, 1);
  }

  const targetX = sim.events.screen === 'start' ? -120 : sim.ship.x;
  const targetY = sim.events.screen === 'start' ? 40 : sim.ship.y;
  sim.cam.x += (targetX - sim.cam.x) * Math.min(1, dt * 5.5);
  sim.cam.y += (targetY - sim.cam.y) * Math.min(1, dt * 5.5);
}

function renderFrame() {
  const { sector, ship, scanner, events, particles, cam } = sim;
  const targetSite = sector.sites.find((s) => s.id === ship.targetId) || null;
  const route = computeTransferRoute(ship, targetSite, sector.hazards);
  const nearestSite = findNearestInteractable(ship, sector);

  renderDeepSpaceBackdrop(ctx, sector, cam, animTime);
  renderTransferCorridor(ctx, ship, targetSite, route, cam);
  renderCelestialSystem(ctx, sector, ship, cam, animTime);
  renderHarmonicScans(ctx, scanner, cam);
  renderSpaceParticles(ctx, particles, cam);
  renderAstrolabeShip(ctx, ship, cam, animTime);

  hitboxes = [];
  if (events.screen === 'start') {
    hitboxes.push(...renderStartBriefing(ctx, seedParam));
  } else {
    hitboxes.push(...renderFlightHud(ctx, ship, sector, events, route, nearestSite));
    renderSurveyChronicle(ctx, scanner);
    renderSectorMinimap(ctx, sector, ship, mapExpanded);

    if (events.screen === 'dock' && events.dockedStation) {
      hitboxes.push(...renderWaystationModal(ctx, ship, events.dockedStation));
    } else if (events.screen === 'encounter' && events.activeEncounter) {
      hitboxes.push(...renderEncounterModal(ctx, events.activeEncounter));
    } else if (events.screen === 'end') {
      hitboxes.push(...renderMissionDebrief(ctx, ship, sector, events));
    }
  }

  window.__HELIOPAUSE_STATE__ = {
    screen: events.screen,
    x: Number(ship.x.toFixed(1)),
    y: Number(ship.y.toFixed(1)),
    fuel: Number(ship.fuel.toFixed(1)),
    hull: Number(ship.hull.toFixed(1)),
    pulses: scanner.pulses.length,
    chronicle: scanner.chronicle.length,
    mapExpanded,
    targetId: ship.targetId,
  };
}

if (shotParam) {
  stageScreenshotScene(shotParam, sim);
  animTime = 12.4;
  renderFrame();
} else {
  let lastTs = performance.now();
  let accumulator = 0;
  function frame(now) {
    const delta = Math.min(0.05, Math.max(0, (now - lastTs) / 1000));
    lastTs = now;
    accumulator += delta;
    while (accumulator >= FIXED_STEP) {
      stepSimulation(FIXED_STEP);
      accumulator -= FIXED_STEP;
    }
    renderFrame();
    requestAnimationFrame(frame);
  }
  renderFrame();
  requestAnimationFrame(frame);
}
