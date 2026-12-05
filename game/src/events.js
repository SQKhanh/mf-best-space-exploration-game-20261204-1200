// Waystation docking, upgrade shop, mission clock tide, and interactive deep-space encounters.

import { UPGRADE_CATALOG, installShipUpgrade } from './ship.js';
import { recordDiscoveryEntry } from './scanner.js';

export const TIDE_LIMIT_SECONDS = 480;

export const ENCOUNTER_TEMPLATES = {
  derelict: {
    title: 'CSV Meridien — Salvage Deck',
    subtitle: 'Automated distress beacon repeats from a torn survey bay.',
    prompt: 'The cargo pod magnetic seals still hold, though static arcs across the hull.',
    options: [
      {
        key: '1',
        label: 'Cut into Cryo-Hold',
        effectText: '+28 Δv Fuel, +35 Survey Data, -8 Hull',
        apply(ship) {
          ship.fuel = Math.min(ship.maxFuel, ship.fuel + 28);
          ship.cargo.data += 35;
          ship.hull = Math.max(12, ship.hull - 8);
          return 'Tapped intact Meridien cryo-manifolds (+28 Δv, +35 Data).';
        },
      },
      {
        key: '2',
        label: 'Strip Hull Plating',
        effectText: '+32 Alloys, +140 CR, +12s Tide',
        apply(ship) {
          ship.cargo.alloys += 32;
          ship.cargo.credits += 140;
          return 'Cut high-grade titanium ribs (+32 Alloys, +140 CR).';
        },
      },
      {
        key: '3',
        label: 'Sync Nav-Core Only',
        effectText: '+50 Survey Data, Safe Departure',
        apply(ship) {
          ship.cargo.data += 50;
          return 'Downloaded encrypted star-charts safely (+50 Survey Data).';
        },
      },
    ],
  },
  obelisk: {
    title: 'Precursor Obelisk — Resonance Lock',
    subtitle: 'Crystalline harmonics align with your Deep-Core Spectrometer.',
    prompt: 'Three tuning spires hum in sequence. Choose how to attune the relay key.',
    options: [
      {
        key: '1',
        label: 'Feed Rare Isotopes',
        effectText: 'Safe Attunement · +180 CR Bonus',
        apply(ship) {
          if (ship.cargo.isotopes >= 8) {
            ship.cargo.isotopes -= 8;
            ship.cargo.credits += 180;
            return 'Clean isotopic resonance (+180 CR research grant).';
          }
          ship.cargo.data += 25;
          return 'Harmonic lock recorded via passive sweep (+25 Data).';
        },
      },
      {
        key: '2',
        label: 'Overdrive Sensor Array',
        effectText: '+45 Survey Data, -10 Δv Fuel',
        apply(ship) {
          ship.fuel = Math.max(0, ship.fuel - 10);
          ship.cargo.data += 45;
          return 'Overdrove resonance pulse (+45 Survey Data, -10 Δv).';
        },
      },
      {
        key: '3',
        label: 'Absorb Backscatter Energy',
        effectText: '+24 Δv Fuel, -6 Hull',
        apply(ship) {
          ship.fuel = Math.min(ship.maxFuel, ship.fuel + 24);
          ship.hull = Math.max(15, ship.hull - 6);
          return 'Captured plasma backscatter (+24 Δv Fuel, -6 Hull).';
        },
      },
    ],
  },
  geyser: {
    title: 'Nyx Ice Shelf — Cryo Plume',
    subtitle: 'High-pressure deuterium vents erupt along the cometary ridge.',
    prompt: 'Your tanks can skim the plume directly or harvest crystallized isotopes.',
    options: [
      {
        key: '1',
        label: 'Siphon Cryo-Jet',
        effectText: 'Full Refuel (+50 Δv), -5 Hull',
        apply(ship) {
          ship.fuel = Math.min(ship.maxFuel, ship.fuel + 50);
          ship.hull = Math.max(15, ship.hull - 5);
          return 'Pressurized cryo-jet filled Astrolabe tanks (+50 Δv).';
        },
      },
      {
        key: '2',
        label: 'Collect Surface Crystals',
        effectText: '+24 Isotopes, +220 CR',
        apply(ship) {
          ship.cargo.isotopes += 24;
          ship.cargo.credits += 220;
          return 'Harvested pure rim-ice isotopes (+24 Isotopes, +220 CR).';
        },
      },
      {
        key: '3',
        label: 'Deploy Thermal Probe',
        effectText: '+60 Survey Data, +15 Δv Fuel',
        apply(ship) {
          ship.cargo.data += 60;
          ship.fuel = Math.min(ship.maxFuel, ship.fuel + 15);
          return 'Core thermal profile transmitted (+60 Data, +15 Δv).';
        },
      },
    ],
  },
};

export function createMissionEventsState() {
  return {
    screen: 'start', // 'start' | 'play' | 'surface' | 'starchart' | 'dock' | 'encounter' | 'end'
    dockedStation: null,
    activeEncounter: null,
    activeSurface: null,
    outcome: null, // 'gate-victory' | 'extracted' | 'hull-lost' | 'fuel-stranded' | 'tide-expired'
    elapsed: 0,
    tideProgress: 0,
    score: 0,
  };
}

export function computeExpeditionScore(ship, sector, events) {
  const surveyedCount = sector.sites.filter((s) => s.surveyed).length;
  const discoveredCount = sector.sites.filter((s) => s.discovered).length;
  const upgradeCount = Object.values(ship.upgrades).reduce((a, b) => a + b, 0);
  const victoryBonus = events.outcome === 'gate-victory' ? 900 : events.outcome === 'extracted' ? 350 : 0;
  return Math.round(
    ship.cargo.data * 4 +
    ship.cargo.credits +
    ship.cargo.alloys * 5 +
    ship.cargo.isotopes * 8 +
    ship.cargo.keys * 250 +
    surveyedCount * 120 +
    discoveredCount * 40 +
    upgradeCount * 110 +
    victoryBonus,
  );
}

export function openWaystationDock(events, station, scanner, audio) {
  events.screen = 'dock';
  events.dockedStation = station;
  if (!station.surveyed) {
    station.surveyed = true;
    station.discovered = true;
  }
  recordDiscoveryEntry(
    scanner,
    events.elapsed,
    `Docked: ${station.name}`,
    'Drydock synced. Refuel or install gear.',
    'station',
  );
  if (audio) audio.playStationChime();
}

export function refuelAndRepairAtDock(ship, scanner, elapsedSeconds, audio) {
  const fuelNeeded = Math.max(0, Math.ceil(ship.maxFuel - ship.fuel));
  const hullNeeded = Math.max(0, Math.ceil(ship.maxHull - ship.hull));
  const fuelCost = Math.min(ship.cargo.credits, Math.ceil(fuelNeeded * 1.1));
  if (fuelNeeded > 0 && ship.cargo.credits >= 5) {
    const affordableFuel = Math.min(fuelNeeded, Math.floor(ship.cargo.credits / 1.1));
    ship.fuel = Math.min(ship.maxFuel, ship.fuel + affordableFuel);
    ship.cargo.credits -= Math.min(ship.cargo.credits, Math.ceil(affordableFuel * 1.1));
  }
  if (hullNeeded > 0 && ship.cargo.alloys >= 4) {
    const alloyUsed = Math.min(ship.cargo.alloys, Math.ceil(hullNeeded / 6));
    ship.cargo.alloys -= alloyUsed;
    ship.hull = Math.min(ship.maxHull, ship.hull + alloyUsed * 6);
  }
  recordDiscoveryEntry(
    scanner,
    elapsedSeconds,
    'Drydock Service',
    `Cryo-tanks at ${Math.round(ship.fuel)} Δv, Hull at ${Math.round(ship.hull)}%.`,
    'station',
  );
  if (audio) audio.playUpgradePing();
  return fuelCost;
}

export function tradeSurveyDataAtDock(ship, scanner, elapsedSeconds, audio) {
  if (ship.cargo.data < 10) return 0;
  const traded = ship.cargo.data;
  const earned = traded * 3;
  ship.cargo.data = 0;
  ship.cargo.credits += earned;
  recordDiscoveryEntry(
    scanner,
    elapsedSeconds,
    'Telemetry Sold',
    `Uplinked ${traded} Survey Data for +${earned} CR.`,
    'station',
  );
  if (audio) audio.playUpgradePing();
  return earned;
}

export function purchaseDockUpgrade(ship, index, scanner, elapsedSeconds, audio) {
  const def = UPGRADE_CATALOG[index];
  if (!def) return false;
  const result = installShipUpgrade(ship, def.id);
  if (!result.ok) return false;
  recordDiscoveryEntry(
    scanner,
    elapsedSeconds,
    `Upgraded ${def.name}`,
    `Installed Tier ${result.level} (${def.summary}).`,
    'upgrade',
  );
  if (audio) audio.playUpgradePing();
  return true;
}

export function triggerSiteEncounter(events, site) {
  const template = ENCOUNTER_TEMPLATES[site.encounterType];
  if (!template) return false;
  events.screen = 'encounter';
  events.activeEncounter = {
    siteId: site.id,
    ...template,
  };
  return true;
}

export function resolveEncounterChoice(events, ship, optionIndex, scanner, audio) {
  const encounter = events.activeEncounter;
  if (!encounter) return false;
  const opt = encounter.options[optionIndex];
  if (!opt) return false;
  const summary = opt.apply(ship);
  recordDiscoveryEntry(scanner, events.elapsed, encounter.title, summary, 'discovery');
  events.activeEncounter = null;
  events.screen = 'play';
  if (audio) audio.playDiscoveryChord();
  return true;
}

export function finishExpedition(events, ship, sector, outcome, scanner, audio) {
  events.outcome = outcome;
  events.screen = 'end';
  events.score = computeExpeditionScore(ship, sector, events);
  const label = outcome === 'gate-victory'
    ? 'Astral Gate Crossed'
    : outcome === 'extracted'
      ? 'Expedition Extracted'
      : 'Expedition Lost';
  recordDiscoveryEntry(scanner, events.elapsed, label, `Final Survey Score: ${events.score}`, 'discovery');
  if (audio) audio.playDiscoveryChord();
}

export function advanceMissionClock(events, ship, sector, scanner, dt, audio) {
  if (events.screen !== 'play' && events.screen !== 'surface') return;
  events.elapsed += dt;
  events.tideProgress = Math.min(1, events.elapsed / TIDE_LIMIT_SECONDS);

  if (ship.hull <= 0) {
    finishExpedition(events, ship, sector, 'hull-lost', scanner, audio);
  } else if (ship.fuel <= 0 && Math.hypot(ship.vx, ship.vy) < 4 && !ship.scooping) {
    finishExpedition(events, ship, sector, 'fuel-stranded', scanner, audio);
  } else if (events.elapsed >= TIDE_LIMIT_SECONDS) {
    finishExpedition(events, ship, sector, 'tide-expired', scanner, audio);
  }
}
