// Playable Planetary Surface Rover Expedition mode ([L] to deploy/ascend, A/D drive, SPACE seismic, E laser drill).

import { fbmNoise2D, hashSeedString } from './prng.js';
import { recordDiscoveryEntry, formatMissionClock } from './scanner.js';

export const SURFACE_BIOMES = {
  'thalassa-iv': {
    skyTop: '#071b36',
    skyHorizon: '#2a8ab5',
    ridgeFar: '#123e64',
    ridgeNear: '#19547d',
    groundTop: '#76d8f5',
    groundSub: '#1f4e70',
    accent: '#9cf8ff',
    skyCompanion: 'helios',
    hazardLabel: 'CRYO-GALE',
  },
  'veridia-prime': {
    skyTop: '#071e30',
    skyHorizon: '#1b8a7a',
    ridgeFar: '#0f4748',
    ridgeNear: '#17625c',
    groundTop: '#38b594',
    groundSub: '#123b38',
    accent: '#86ffdc',
    skyCompanion: 'ringed-giant',
    hazardLabel: 'BIO-SPORES',
  },
  'pyre-b': {
    skyTop: '#1d0d18',
    skyHorizon: '#b84b24',
    ridgeFar: '#4c1d1a',
    ridgeNear: '#6e281d',
    groundTop: '#a84f32',
    groundSub: '#331413',
    accent: '#ffd166',
    skyCompanion: 'binary-sun',
    hazardLabel: 'MAGMA HEAT',
  },
  'nyx-shelf': {
    skyTop: '#081228',
    skyHorizon: '#3a5fa8',
    ridgeFar: '#1b2c54',
    ridgeNear: '#284176',
    groundTop: '#8db4e8',
    groundSub: '#223359',
    accent: '#cfe6ff',
    skyCompanion: 'ringed-giant',
    hazardLabel: 'DEEP FREEZE',
  },
};

export function sampleTerrainHeight(surface, wx) {
  const n = fbmNoise2D(surface.terrainSeed, wx * 0.0028 + 12.5, 3.1, 3);
  const ridge = Math.sin(wx * 0.0062) * 26 + (n - 0.5) * 95;
  // Keep lander pad flat near x = -220.
  const padDist = Math.abs(wx - surface.landerX);
  const padFlatten = Math.max(0, 1 - padDist / 130);
  return 545 - ridge * (1 - padFlatten * 0.85);
}

/** Initialize a deterministic planetary surface map with deposits, flora/geysers, and Lander Pod. */
export function createSurfaceExpedition(planet, ship, seed) {
  const palette = SURFACE_BIOMES[planet.id] || SURFACE_BIOMES['veridia-prime'];
  const terrainSeed = hashSeedString(`${seed}:surface:${planet.id}`);
  const landerX = -220;
  const nodes = [
    {
      id: `${planet.id}-vein-1`,
      x: 115,
      kind: 'crystal-cluster',
      label: 'Xenon Crystal Cluster',
      reward: { isotopes: 22, alloys: 18, data: 40 },
      progress: 0,
      harvested: false,
    },
    {
      id: `${planet.id}-monolith`,
      x: 350,
      kind: 'precursor-monolith',
      label: 'Precursor Cipher Monolith',
      reward: { data: 75, credits: 260, keyBonus: planet.id === 'veridia-prime' ? 1 : 0 },
      progress: 0,
      harvested: false,
    },
    {
      id: `${planet.id}-vent`,
      x: 640,
      kind: 'cryo-vent',
      label: 'Deep Core Vent',
      reward: { fuel: 28, isotopes: 16, data: 35 },
      progress: 0,
      harvested: false,
    },
  ];

  return {
    planet,
    palette,
    terrainSeed,
    landerX,
    rover: {
      x: -40,
      vx: 0,
      battery: 92,
      maxBattery: 100,
      thermal: 94,
      wheelPhase: 0,
      facing: 1,
      drillingNodeId: null,
    },
    nodes,
    seismicPulses: [],
    sparks: [],
    lastBanner: null,
  };
}

export function triggerSeismicScan(surface, audio) {
  if (surface.rover.battery < 3) return false;
  surface.rover.battery = Math.max(0, surface.rover.battery - 2.5);
  surface.seismicPulses.push({
    x: surface.rover.x,
    radius: 14,
    maxRadius: 460,
  });
  if (audio) audio.playScanPulse();
  return true;
}

export function updateSurfaceRover(surface, input, ship, scanner, elapsedSeconds, dt, audio) {
  const rv = surface.rover;
  const speed = 175 + ship.upgrades.drive * 28;
  let move = 0;
  if (input.left) move -= 1;
  if (input.right) move += 1;

  rv.vx = move * speed;
  if (move !== 0) {
    rv.facing = move;
    rv.x = Math.max(-460, Math.min(780, rv.x + rv.vx * dt));
    rv.wheelPhase += rv.vx * 0.045 * dt;
    rv.battery = Math.max(8, rv.battery - 1.2 * dt);
  }

  // Recharge near Lander Pod.
  if (Math.abs(rv.x - surface.landerX) < 95) {
    rv.battery = Math.min(rv.maxBattery, rv.battery + 18 * dt);
    rv.thermal = Math.min(100, rv.thermal + 14 * dt);
  }

  // Update seismic waves.
  for (let i = surface.seismicPulses.length - 1; i >= 0; i -= 1) {
    const p = surface.seismicPulses[i];
    p.radius += 340 * dt;
    if (p.radius >= p.maxRadius) surface.seismicPulses.splice(i, 1);
  }

  // Drill nearest node when [E] held or clicked.
  rv.drillingNodeId = null;
  if (input.interact) {
    let nearest = null;
    let bestD = 155;
    for (let i = 0; i < surface.nodes.length; i += 1) {
      const node = surface.nodes[i];
      if (node.harvested) continue;
      const d = Math.abs(node.x - rv.x);
      if (d < bestD) {
        bestD = d;
        nearest = node;
      }
    }
    if (nearest) {
      rv.drillingNodeId = nearest.id;
      rv.facing = nearest.x >= rv.x ? 1 : -1;
      const drillRate = 0.55 + ship.upgrades.spectrometer * 0.14;
      nearest.progress = Math.min(1, nearest.progress + drillRate * dt);
      surface.sparks.push({
        x: nearest.x,
        y: sampleTerrainHeight(surface, nearest.x) - 24,
        vx: (rv.facing * -45) + ((surface.sparks.length % 5) - 2) * 28,
        vy: -55 - (surface.sparks.length % 4) * 18,
        life: 0.45,
      });
      if (nearest.progress >= 1) {
        nearest.harvested = true;
        ship.cargo.isotopes += nearest.reward.isotopes || 0;
        ship.cargo.alloys += nearest.reward.alloys || 0;
        ship.cargo.data += nearest.reward.data || 0;
        ship.cargo.credits += nearest.reward.credits || 0;
        if (nearest.reward.fuel) ship.fuel = Math.min(ship.maxFuel, ship.fuel + nearest.reward.fuel);
        if (nearest.reward.keyBonus && ship.cargo.keys < 3) {
          ship.cargo.keys += nearest.reward.keyBonus;
        }
        surface.lastBanner = {
          title: 'CIPHER KEY I',
          rewardLine: `+1 KEY (${ship.cargo.keys}/3) · +75 DATA · +260 CR`,
          effectLine: 'UNLOCKED: RIM VAULTS & +40% REWARDS',
        };
        recordDiscoveryEntry(
          scanner,
          elapsedSeconds,
          `${surface.planet.name} Core`,
          `${nearest.label} excavated`,
          'discovery',
        );
        if (audio) audio.playDiscoveryChord();
      }
    }
  }

  for (let i = surface.sparks.length - 1; i >= 0; i -= 1) {
    const sp = surface.sparks[i];
    sp.x += sp.vx * dt;
    sp.y += sp.vy * dt;
    sp.vy += 120 * dt;
    sp.life -= dt;
    if (sp.life <= 0) surface.sparks.splice(i, 1);
  }
}

function drawAlienSky(ctx, surface, time) {
  const pal = surface.palette;
  const sky = ctx.createLinearGradient(0, 0, 0, 560);
  sky.addColorStop(0, pal.skyTop);
  sky.addColorStop(0.62, pal.skyHorizon);
  sky.addColorStop(1, pal.ridgeFar);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 1280, 800);

  // Crisp upper-sky stars.
  ctx.fillStyle = 'rgba(235, 246, 255, 0.72)';
  for (let i = 0; i < 64; i += 1) {
    const sx = (i * 197 + 43) % 1280;
    const sy = (i * 89 + 19) % 280;
    const r = i % 5 === 0 ? 1.8 : 1.0;
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Aurora ribbons in upper twilight sky.
  ctx.save();
  const aurora = ctx.createLinearGradient(0, 60, 1280, 220);
  aurora.addColorStop(0, 'rgba(62, 236, 204, 0.14)');
  aurora.addColorStop(0.5, 'rgba(104, 218, 255, 0.22)');
  aurora.addColorStop(1, 'rgba(255, 206, 112, 0.12)');
  ctx.strokeStyle = aurora;
  ctx.lineWidth = 28;
  ctx.beginPath();
  ctx.moveTo(0, 150);
  ctx.bezierCurveTo(360, 80, 760, 210, 1280, 110);
  ctx.stroke();
  ctx.restore();

  // Giant ringed planet & crescent companion placed clear of top-right DISCOVERY LANDED banner.
  const gx = 460;
  const gy = 235;
  const gr = 92;
  ctx.save();
  const skyGlow = ctx.createRadialGradient(gx, gy, gr * 0.5, gx, gy, gr * 1.9);
  skyGlow.addColorStop(0, 'rgba(130, 232, 255, 0.38)');
  skyGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = skyGlow;
  ctx.beginPath();
  ctx.arc(gx, gy, gr * 1.9, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.translate(gx, gy);
  ctx.rotate(-0.26);
  ctx.strokeStyle = 'rgba(162, 238, 255, 0.45)';
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.ellipse(0, 0, gr * 2.1, gr * 0.5, 0, Math.PI, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  const pGrad = ctx.createRadialGradient(gx - gr * 0.38, gy - gr * 0.32, gr * 0.12, gx, gy, gr);
  pGrad.addColorStop(0, '#c6f6ff');
  pGrad.addColorStop(0.55, '#3b99cb');
  pGrad.addColorStop(1, '#081b33');
  ctx.fillStyle = pGrad;
  ctx.beginPath();
  ctx.arc(gx, gy, gr, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.translate(gx, gy);
  ctx.rotate(-0.26);
  ctx.strokeStyle = 'rgba(176, 242, 255, 0.88)';
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.ellipse(0, 0, gr * 2.1, gr * 0.5, 0, 0, Math.PI);
  ctx.stroke();
  ctx.restore();

  // Sister crescent moon & distant sun glint.
  ctx.fillStyle = '#ffe29e';
  ctx.beginPath();
  ctx.arc(240, 195, 24, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = pal.skyTop;
  ctx.beginPath();
  ctx.arc(250, 189, 21, 0, Math.PI * 2);
  ctx.fill();

  const sunG = ctx.createRadialGradient(125, 248, 4, 125, 248, 68 + Math.sin(time * 2) * 4);
  sunG.addColorStop(0, '#fffbe6');
  sunG.addColorStop(0.35, 'rgba(255, 206, 98, 0.72)');
  sunG.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = sunG;
  ctx.beginPath();
  ctx.arc(125, 248, 72, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawArticulatedRover(ctx, sx, sy, slopeAngle, rv, targetNodeScreen, time) {
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(slopeAngle);
  ctx.scale(1.48, 1.48);

  // Volumetric headlight cone cutting forward.
  const coneDir = rv.facing >= 0 ? 1 : -1;
  const coneG = ctx.createLinearGradient(coneDir * 44, -28, coneDir * 240, -6);
  coneG.addColorStop(0, 'rgba(168, 250, 255, 0.36)');
  coneG.addColorStop(1, 'rgba(168, 250, 255, 0)');
  ctx.fillStyle = coneG;
  ctx.beginPath();
  ctx.moveTo(coneDir * 42, -32);
  ctx.lineTo(coneDir * 235, -72);
  ctx.lineTo(coneDir * 235, 12);
  ctx.closePath();
  ctx.fill();

  // Suspension rocker-bogie arms + 3 crisp spoked wheels (6x6 profile).
  const wheelXs = [-46, 0, 46];
  ctx.strokeStyle = '#9ec6e6';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(-46, -16);
  ctx.lineTo(-20, -34);
  ctx.lineTo(22, -34);
  ctx.lineTo(46, -16);
  ctx.moveTo(0, -16);
  ctx.lineTo(0, -34);
  ctx.stroke();

  for (let i = 0; i < wheelXs.length; i += 1) {
    const wx = wheelXs[i];
    ctx.fillStyle = '#142030';
    ctx.strokeStyle = '#c8e4ff';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(wx, -15, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#ffd166';
    ctx.beginPath();
    ctx.arc(wx, -15, 4.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Main armored rover chassis (white & amber expedition hull).
  ctx.fillStyle = '#e2effa';
  ctx.strokeStyle = '#33587a';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(-54, -34);
  ctx.lineTo(-42, -56);
  ctx.lineTo(36, -56);
  ctx.lineTo(58, -40);
  ctx.lineTo(52, -30);
  ctx.lineTo(-54, -30);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Amber stripe & glowing science visor.
  ctx.fillStyle = '#f2a93b';
  ctx.fillRect(-38, -44, 64, 8);
  ctx.fillStyle = '#52f2e0';
  ctx.beginPath();
  ctx.roundRect(26, -52, 22, 11, 3);
  ctx.fill();

  // Radar mast + spinning dish.
  ctx.strokeStyle = '#cfe6fa';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-24, -56);
  ctx.lineTo(-24, -84);
  ctx.stroke();
  const dishOsc = Math.sin(time * 2.5) * 0.25;
  ctx.save();
  ctx.translate(-24, -86);
  ctx.rotate(dishOsc);
  ctx.fillStyle = '#70f5e6';
  ctx.beginPath();
  ctx.arc(0, 0, 12, Math.PI * 0.15, Math.PI * 0.85);
  ctx.fill();
  ctx.restore();

  // Roof laser turret base.
  ctx.fillStyle = '#2b4768';
  ctx.beginPath();
  ctx.arc(10, -58, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Active mining laser beam if drilling a node.
  if (targetNodeScreen) {
    const startX = sx + 14;
    const startY = sy - 88;
    ctx.save();
    ctx.strokeStyle = 'rgba(84, 248, 232, 0.55)';
    ctx.lineWidth = 15;
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    ctx.lineTo(targetNodeScreen.x, targetNodeScreen.y);
    ctx.stroke();

    ctx.strokeStyle = '#fff5bd';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    ctx.lineTo(targetNodeScreen.x, targetNodeScreen.y);
    ctx.stroke();
    ctx.restore();
  }
}

/** Render the entire planetary surface expedition view with minimal corner HUD. */
export function renderPlanetSurface(ctx, surface, ship, events, time) {
  const pal = surface.palette;
  const camX = surface.rover.x - 120;
  const toScreenX = (wx) => 640 + (wx - camX);

  drawAlienSky(ctx, surface, time);

  // Far & near parallax mountain silhouettes.
  for (let layer = 0; layer < 2; layer += 1) {
    const parallax = layer === 0 ? 0.28 : 0.56;
    const baseY = layer === 0 ? 415 : 475;
    ctx.fillStyle = layer === 0 ? pal.ridgeFar : pal.ridgeNear;
    ctx.beginPath();
    ctx.moveTo(0, 800);
    for (let sx = 0; sx <= 1280; sx += 24) {
      const wx = sx + camX * parallax;
      const h = fbmNoise2D(surface.terrainSeed + layer * 401, wx * 0.004, 1.2, 3) * 115;
      ctx.lineTo(sx, baseY - h);
    }
    ctx.lineTo(1280, 800);
    ctx.closePath();
    ctx.fill();
  }

  // Foreground procedural terrain crust.
  const crustGrad = ctx.createLinearGradient(0, 470, 0, 800);
  crustGrad.addColorStop(0, pal.groundTop);
  crustGrad.addColorStop(0.26, pal.groundSub);
  crustGrad.addColorStop(1, '#07121c');
  ctx.fillStyle = crustGrad;
  ctx.beginPath();
  ctx.moveTo(0, 800);
  for (let sx = 0; sx <= 1280; sx += 16) {
    const wx = camX + (sx - 640);
    ctx.lineTo(sx, sampleTerrainHeight(surface, wx));
  }
  ctx.lineTo(1280, 800);
  ctx.closePath();
  ctx.fill();

  // Geological strata veins & subterranean crystal pockets so foreground crust reads richly.
  ctx.save();
  ctx.strokeStyle = 'rgba(116, 245, 224, 0.16)';
  ctx.lineWidth = 2;
  for (let band = 1; band <= 3; band += 1) {
    ctx.beginPath();
    for (let sx = 0; sx <= 1280; sx += 24) {
      const wx = camX + (sx - 640);
      const sy = sampleTerrainHeight(surface, wx) + band * 54 + Math.sin(wx * 0.015 + band) * 10;
      if (sx === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    }
    ctx.stroke();
  }
  ctx.restore();

  // Glowing terrain surface rim highlight.
  ctx.strokeStyle = pal.accent;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  for (let sx = 0; sx <= 1280; sx += 16) {
    const wx = camX + (sx - 640);
    const ty = sampleTerrainHeight(surface, wx);
    if (sx === 0) ctx.moveTo(sx, ty);
    else ctx.lineTo(sx, ty);
  }
  ctx.stroke();

  // Parked Astrolabe Lander Pod on left ridge.
  const landerSX = toScreenX(surface.landerX);
  const landerSY = sampleTerrainHeight(surface, surface.landerX);
  if (landerSX > -120 && landerSX < 1400) {
    ctx.save();
    ctx.translate(landerSX, landerSY);
    ctx.strokeStyle = '#b9d6ef';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-28, 0);
    ctx.lineTo(-14, -28);
    ctx.moveTo(28, 0);
    ctx.lineTo(14, -28);
    ctx.stroke();
    ctx.fillStyle = '#203654';
    ctx.strokeStyle = '#92d8ff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -78);
    ctx.lineTo(22, -26);
    ctx.lineTo(-22, -26);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffd166';
    ctx.beginPath();
    ctx.arc(0, -82, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#d4eeff';
    ctx.font = '700 11px ui-monospace, SFMono-Regular, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('LANDER POD [L]', 0, 22);
    ctx.restore();
  }

  // Surface mineral clusters, Precursor Cipher Monolith, and geyser vents.
  let drillingTargetScreen = null;
  for (let i = 0; i < surface.nodes.length; i += 1) {
    const node = surface.nodes[i];
    const nx = toScreenX(node.x);
    const ny = sampleTerrainHeight(surface, node.x);
    if (nx < -120 || nx > 1400) continue;

    ctx.save();
    ctx.translate(nx, ny);
    const glowColor = node.harvested ? 'rgba(104, 240, 184, 0.25)' : 'rgba(92, 248, 228, 0.45)';
    const nGlow = ctx.createRadialGradient(0, -48, 4, 0, -48, 86);
    nGlow.addColorStop(0, glowColor);
    nGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = nGlow;
    ctx.beginPath();
    ctx.arc(0, -48, 86, 0, Math.PI * 2);
    ctx.fill();

    if (node.kind === 'precursor-monolith') {
      ctx.fillStyle = '#123d4a';
      ctx.strokeStyle = node.harvested ? '#68f0b8' : '#7bf5e2';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(0, -118);
      ctx.lineTo(22, -16);
      ctx.lineTo(14, 0);
      ctx.lineTo(-14, 0);
      ctx.lineTo(-22, -16);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#ffd87a';
      ctx.beginPath();
      ctx.arc(0, -68, 7 + Math.sin(time * 4) * 1.5, 0, Math.PI * 2);
      ctx.fill();
    } else {
      for (let s = -2; s <= 2; s += 1) {
        ctx.fillStyle = s % 2 === 0 ? '#5cf2d8' : '#9effef';
        ctx.beginPath();
        ctx.moveTo(s * 9 - 5, 0);
        ctx.lineTo(s * 11, -46 - (2 - Math.abs(s)) * 16);
        ctx.lineTo(s * 9 + 5, 0);
        ctx.closePath();
        ctx.fill();
      }
    }

    ctx.fillStyle = node.harvested ? '#68f0b8' : '#ffe082';
    ctx.font = '700 11px ui-monospace, SFMono-Regular, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(node.harvested ? `${node.label} ✓` : `${node.label} [E]`, 0, 22);
    ctx.restore();

    if (surface.rover.drillingNodeId === node.id) {
      drillingTargetScreen = { x: nx, y: ny - 54 };
    }
  }

  // Seismic shockwaves along ground.
  for (let i = 0; i < surface.seismicPulses.length; i += 1) {
    const p = surface.seismicPulses[i];
    const px = toScreenX(p.x);
    const py = sampleTerrainHeight(surface, p.x);
    const alpha = Math.max(0, 1 - p.radius / p.maxRadius);
    ctx.save();
    ctx.strokeStyle = `rgba(116, 250, 232, ${alpha * 0.85})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(px, py - 6, p.radius, p.radius * 0.24, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Draw the 6-wheel articulated rover.
  const rx = toScreenX(surface.rover.x);
  const ry = sampleTerrainHeight(surface, surface.rover.x);
  const ryLeft = sampleTerrainHeight(surface, surface.rover.x - 24);
  const ryRight = sampleTerrainHeight(surface, surface.rover.x + 24);
  const slope = Math.atan2(ryRight - ryLeft, 48);
  drawArticulatedRover(ctx, rx, ry, slope, surface.rover, drillingTargetScreen, time);

  // Laser sparks.
  for (let i = 0; i < surface.sparks.length; i += 1) {
    const sp = surface.sparks[i];
    const sx = toScreenX(sp.x);
    ctx.fillStyle = '#ffe27a';
    ctx.beginPath();
    ctx.arc(sx, sp.y, 2.8, 0, Math.PI * 2);
    ctx.fill();
  }

  // High-contrast Top-Left Rover Telemetry (readable at 256x160 thumbnail scale).
  ctx.save();
  ctx.fillStyle = 'rgba(6, 14, 28, 0.88)';
  ctx.strokeStyle = 'rgba(116, 226, 245, 0.62)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.roundRect(18, 16, 512, 108, 10);
  ctx.fill();
  ctx.stroke();

  const surveyedCount = 6;
  ctx.fillStyle = '#7bf5e2';
  ctx.font = '800 20px ui-monospace, SFMono-Regular, monospace';
  ctx.fillText(`SURFACE ROVER · ${surface.planet.name.toUpperCase()}`, 32, 43);
  ctx.fillStyle = '#ffd684';
  ctx.font = '800 16px ui-monospace, SFMono-Regular, monospace';
  ctx.fillText(
    `SOL ${formatMissionClock(events.elapsed)} · SITES ${surveyedCount}/13 · KEYS ${ship.cargo.keys}/3`,
    32,
    68,
  );
  ctx.fillStyle = '#e8f5ff';
  ctx.font = '700 14.5px ui-monospace, SFMono-Regular, monospace';
  ctx.fillText(
    `BATT ${Math.round(surface.rover.battery)}% · ALLOYS ${ship.cargo.alloys} · ISO ${ship.cargo.isotopes} · DATA ${ship.cargo.data}`,
    32,
    92,
  );
  ctx.fillStyle = '#8ef5d8';
  ctx.font = '700 11.5px ui-monospace, SFMono-Regular, monospace';
  ctx.fillText('[A/D] Drive · [SPACE] Seismic · [E] Laser Drill · [L] Ascend', 32, 113);
  ctx.restore();

  // Prominent 25px DISCOVERY LANDED card at top-right (clear of ringed planet & rover).
  if (surface.lastBanner) {
    const bx = 668;
    const by = 16;
    const bw = 594;
    const bh = 112;
    ctx.save();
    ctx.fillStyle = 'rgba(6, 18, 32, 0.92)';
    ctx.strokeStyle = '#ffd166';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.roundRect(bx, by, bw, bh, 12);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffe082';
    ctx.font = '800 23px ui-sans-serif, system-ui, sans-serif';
    ctx.fillText(`★ DISCOVERY LANDED: ${surface.lastBanner.title}`, bx + 20, by + 38);
    ctx.fillStyle = '#9effef';
    ctx.font = '700 17px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText(surface.lastBanner.rewardLine, bx + 20, by + 68);
    ctx.fillStyle = '#68f0b8';
    ctx.font = '700 15px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText(surface.lastBanner.effectLine, bx + 20, by + 95);
    ctx.restore();
  }

  return [
    { id: 'ascend', x: 18, y: 16, w: 512, h: 108 },
  ];
}
