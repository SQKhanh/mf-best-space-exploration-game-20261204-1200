// Active harmonic pulse scanning, spectrograph echoes, and the Survey Chronicle log.

export function createScannerState() {
  return {
    pulses: [],
    echoTags: [],
    chronicle: [
      {
        sol: '00:00',
        title: 'Astrolabe-9 Undocked',
        detail: 'SPACE Scan · E Probe · L Deploy Rover.',
        tone: 'info',
      },
    ],
    banner: null,
    cooldown: 0,
  };
}

export function formatMissionClock(elapsedSeconds) {
  const total = Math.max(0, Math.floor(elapsedSeconds));
  const mins = String(Math.floor(total / 60)).padStart(2, '0');
  const secs = String(total % 60).padStart(2, '0');
  return `${mins}:${secs}`;
}

export function recordDiscoveryEntry(scanner, elapsedSeconds, title, detail, tone = 'discovery') {
  scanner.chronicle.unshift({
    sol: formatMissionClock(elapsedSeconds),
    title,
    detail,
    tone,
  });
  if (scanner.chronicle.length > 10) scanner.chronicle.pop();
  scanner.banner = {
    title,
    detail,
    tone,
    timer: 4.5,
  };
}

/** Emit an expanding harmonic scan wave from the ship, costing 1.5 Δv fuel. */
export function triggerHarmonicScan(ship, scanner, audio) {
  if (scanner.cooldown > 0 || ship.fuel < 1.5) return false;
  ship.fuel = Math.max(0, ship.fuel - 1.5);
  scanner.cooldown = 0.85;
  scanner.pulses.push({
    x: ship.x,
    y: ship.y,
    radius: 18,
    maxRadius: ship.scanRange,
    speed: 440,
    hitIds: new Set(),
  });
  if (audio) audio.playScanPulse();
  return true;
}

/** Update active radar waves, detect celestial bodies, and spawn answering echo pulses. */
export function updateScanPulses(scanner, sector, elapsedSeconds, dt, audio) {
  if (scanner.cooldown > 0) scanner.cooldown = Math.max(0, scanner.cooldown - dt);
  if (scanner.banner) {
    scanner.banner.timer -= dt;
    if (scanner.banner.timer <= 0) scanner.banner = null;
  }

  for (let i = scanner.echoTags.length - 1; i >= 0; i -= 1) {
    scanner.echoTags[i].timer -= dt;
    if (scanner.echoTags[i].timer <= 0) scanner.echoTags.splice(i, 1);
  }

  for (let i = 0; i < sector.sites.length; i += 1) {
    const site = sector.sites[i];
    if (site.echoTimer > 0) site.echoTimer = Math.max(0, site.echoTimer - dt);
  }

  for (let p = scanner.pulses.length - 1; p >= 0; p -= 1) {
    const pulse = scanner.pulses[p];
    const prevR = pulse.radius;
    pulse.radius += pulse.speed * dt;

    for (let i = 0; i < sector.sites.length; i += 1) {
      const site = sector.sites[i];
      if (pulse.hitIds.has(site.id)) continue;
      const dist = Math.hypot(site.x - pulse.x, site.y - pulse.y);
      if (dist <= pulse.radius && dist >= prevR - 60) {
        pulse.hitIds.add(site.id);
        const firstReveal = !site.discovered;
        site.discovered = true;
        site.echoTimer = 3.2;
        if (site.kind === 'planet' || site.kind === 'station') {
          site.anomalyPings = [
            { ox: -site.radius * 0.72, oy: -site.radius * 0.44, tag: site.landable ? 'ROVER SITE [L]' : 'RESONANCE NODE' },
            { ox: site.radius * 0.68, oy: site.radius * 0.36, tag: site.yields.fuel ? `+${site.yields.fuel} Δv PLUME` : `+${site.yields.alloys || site.yields.credits} ORE` },
          ];
        }
        for (let t = scanner.echoTags.length - 1; t >= 0; t -= 1) {
          if (scanner.echoTags[t].siteId === site.id) scanner.echoTags.splice(t, 1);
        }
        scanner.echoTags.push({
          siteId: site.id,
          shipX: pulse.x,
          shipY: pulse.y,
          x: site.x,
          y: site.y - site.radius - 30,
          label: `${site.name} · ${site.scanTag}`,
          color: site.palette.rim,
          timer: 3.4,
        });
        if (firstReveal) {
          recordDiscoveryEntry(
            scanner,
            elapsedSeconds,
            `Echo: ${site.name}`,
            `${site.subtitle} charted on map.`,
            'echo',
          );
        }
        if (audio) audio.playEchoPing(site.ringBand);
      }
    }

    if (pulse.radius >= pulse.maxRadius) {
      scanner.pulses.splice(p, 1);
    }
  }
}

/** Find the nearest celestial body within interaction range of the ship. */
export function findNearestInteractable(ship, sector) {
  let closest = null;
  let bestDist = Infinity;
  for (let i = 0; i < sector.sites.length; i += 1) {
    const site = sector.sites[i];
    const dist = Math.hypot(site.x - ship.x, site.y - ship.y);
    const range = site.radius + 78;
    if (dist <= range && dist < bestDist) {
      bestDist = dist;
      closest = site;
    }
  }
  return closest;
}

/** Survey a planet/anomaly or trigger its site rewards, updating ship cargo and revealed coordinates. */
export function surveyCelestialSite(ship, site, sector, scanner, elapsedSeconds, particles, audio) {
  if (!site || site.surveyed) return { surveyed: false };

  site.discovered = true;
  site.surveyed = true;
  site.echoTimer = 2.4;

  const dataBonus = 1 + ship.upgrades.spectrometer * 0.25;
  const yields = site.yields || {};
  const alloysGain = yields.alloys || 0;
  const isoGain = yields.isotopes || 0;
  const dataGain = Math.round((yields.data || 0) * dataBonus);
  const creditGain = yields.credits || 0;
  const fuelGain = yields.fuel || 0;
  const keyGain = yields.key || 0;

  ship.cargo.alloys += alloysGain;
  ship.cargo.isotopes += isoGain;
  ship.cargo.data += dataGain;
  ship.cargo.credits += creditGain;
  ship.cargo.keys = Math.min(3, ship.cargo.keys + keyGain);
  if (fuelGain > 0) {
    ship.fuel = Math.min(ship.maxFuel, ship.fuel + fuelGain);
  }

  let revealedName = null;
  if (site.revealsId) {
    const target = sector.sites.find((s) => s.id === site.revealsId);
    if (target && !target.discovered) {
      target.discovered = true;
      target.echoTimer = 3.0;
      revealedName = target.name;
    }
  }

  if (particles) {
    for (let i = 0; i < 18; i += 1) {
      const ang = (i / 18) * Math.PI * 2;
      const spd = 65 + (i % 3) * 32;
      particles.push({
        x: site.x + Math.cos(ang) * (site.radius * 0.6),
        y: site.y + Math.sin(ang) * (site.radius * 0.6),
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        life: 0.85,
        maxLife: 0.85,
        size: 3.6,
        color: site.palette.rim,
      });
    }
  }

  const extra = revealedName ? ` Signal: ${revealedName}` : '';
  recordDiscoveryEntry(
    scanner,
    elapsedSeconds,
    `Surveyed ${site.name}`,
    `${site.discoveryText}${extra}`,
    'discovery',
  );
  if (audio) audio.playDiscoveryChord();

  return { surveyed: true, revealedName };
}
