// Multi-layer HTML5 Canvas renderer for the star sector, 3D planets, stations, scan echoes, and ship.

import {
  renderNebulaVeils,
  renderSolarProminences,
  renderAsteroidBelt,
  renderAstralGateAwakening,
} from './celestial-art.js';
import { predictDriftTrajectoryArc } from './ship.js';

export const VIEWPORT = { width: 1280, height: 800 };

function worldToScreen(wx, wy, cam) {
  return {
    x: VIEWPORT.width * 0.5 + (wx - cam.x) * cam.zoom,
    y: VIEWPORT.height * 0.5 + (wy - cam.y) * cam.zoom,
  };
}

function rectsOverlap(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

function isBoxBlockedByHud(box, hudRects) {
  if (box.y < 14 || box.y + box.h > VIEWPORT.height - 14 || box.x < 12 || box.x + box.w > VIEWPORT.width - 12) {
    return true;
  }
  if (!hudRects) return false;
  for (let i = 0; i < hudRects.length; i += 1) {
    if (rectsOverlap(box, hudRects[i])) return true;
  }
  return false;
}

export function renderDeepSpaceBackdrop(ctx, sector, cam, time, atlas) {
  const nebImg = atlas ? atlas.get('__nebula__') : null;
  if (nebImg) {
    ctx.drawImage(nebImg, 0, 0, VIEWPORT.width, VIEWPORT.height);
  } else {
    ctx.fillStyle = '#07142b';
    ctx.fillRect(0, 0, VIEWPORT.width, VIEWPORT.height);
  }

  renderNebulaVeils(ctx, sector, cam, VIEWPORT);

  for (let i = 0; i < sector.backdrop.stars.length; i += 1) {
    const st = sector.backdrop.stars[i];
    const px = ((st.x - cam.x * st.parallax) * cam.zoom + VIEWPORT.width * 3.5) % VIEWPORT.width;
    const py = ((st.y - cam.y * st.parallax) * cam.zoom + VIEWPORT.height * 3.5) % VIEWPORT.height;
    const twinkle = 0.72 + 0.28 * Math.sin(time * 2.1 + st.twinklePhase);
    ctx.globalAlpha = st.alpha * twinkle;
    ctx.fillStyle = st.tint;
    ctx.beginPath();
    ctx.arc(px, py, st.size, 0, Math.PI * 2);
    ctx.fill();
    if (st.size > 2.2) {
      ctx.strokeStyle = st.tint;
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(px - 6, py);
      ctx.lineTo(px + 6, py);
      ctx.moveTo(px, py - 6);
      ctx.lineTo(px, py + 6);
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;

  // Cartographic orbital rings.
  const starPos = worldToScreen(0, 0, cam);
  const ringLabels = ['INNER SHOALS', 'VELA DRIFT', 'HELIOPAUSE RIM'];
  for (let i = 0; i < sector.ringRadii.length; i += 1) {
    const r = sector.ringRadii[i] * cam.zoom;
    ctx.save();
    ctx.strokeStyle = 'rgba(116, 196, 245, 0.17)';
    ctx.lineWidth = 1.2;
    ctx.setLineDash([7, 9]);
    ctx.beginPath();
    ctx.arc(starPos.x, starPos.y, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    const ly = starPos.y - r + 15;
    if (starPos.x > 460 && starPos.x < 920 && ly > 72 && ly < 720) {
      ctx.fillStyle = 'rgba(148, 212, 246, 0.38)';
      ctx.font = '600 10.5px ui-monospace, SFMono-Regular, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(ringLabels[i], starPos.x, ly);
    }
    ctx.restore();
  }

  renderAsteroidBelt(ctx, sector, cam, time, worldToScreen);

  for (let i = 0; i < sector.hazards.length; i += 1) {
    const hz = sector.hazards[i];
    const pos = worldToScreen(hz.x, hz.y, cam);
    const r = hz.radius * cam.zoom;
    if (pos.x + r < -20 || pos.x - r > VIEWPORT.width + 20 || pos.y + r < -20 || pos.y - r > VIEWPORT.height + 20) {
      continue;
    }
    const hGrad = ctx.createRadialGradient(pos.x, pos.y, r * 0.1, pos.x, pos.y, r);
    if (hz.kind === 'ion-storm') {
      hGrad.addColorStop(0, 'rgba(64, 212, 235, 0.24)');
      hGrad.addColorStop(0.7, 'rgba(34, 130, 178, 0.11)');
      hGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    } else {
      hGrad.addColorStop(0, 'rgba(214, 146, 72, 0.20)');
      hGrad.addColorStop(0.7, 'rgba(138, 92, 44, 0.09)');
      hGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    }
    ctx.fillStyle = hGrad;
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, r, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawPlanetWithAtlas(ctx, x, y, r, site, atlas) {
  const halo = ctx.createRadialGradient(x, y, r * 0.55, x, y, r * 1.72);
  halo.addColorStop(0, site.palette.glow);
  halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(x, y, r * 1.72, 0, Math.PI * 2);
  ctx.fill();

  if (site.hasRings) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(site.ringTilt);
    ctx.strokeStyle = site.palette.ring || '#8ce2ff';
    ctx.lineWidth = Math.max(4, r * 0.18);
    ctx.globalAlpha = 0.45;
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 2.15, r * 0.58, 0, Math.PI, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  const sprite = atlas ? atlas.get(site.id) : null;
  if (sprite) {
    const drawSize = r * (sprite.size / sprite.radius);
    ctx.drawImage(sprite.canvas, x - drawSize * 0.5, y - drawSize * 0.5, drawSize, drawSize);
  } else {
    ctx.fillStyle = site.palette.core;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  if (site.hasRings) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(site.ringTilt);
    ctx.strokeStyle = site.palette.ring || '#8ce2ff';
    ctx.lineWidth = Math.max(4, r * 0.2);
    ctx.globalAlpha = 0.88;
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 2.15, r * 0.58, 0, 0, Math.PI);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.42)';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.78, r * 0.45, 0, 0, Math.PI);
    ctx.stroke();
    ctx.restore();
  }
}

function drawWaystation(ctx, x, y, r, site, time) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(site.rotation);

  const glow = ctx.createRadialGradient(0, 0, r * 0.2, 0, 0, r * 1.9);
  glow.addColorStop(0, site.palette.glow);
  glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, r * 1.9, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#294c7a';
  ctx.strokeStyle = '#70c4ff';
  ctx.lineWidth = 1.2;
  ctx.fillRect(-r * 1.55, -4.5, r * 3.1, 9);
  ctx.strokeRect(-r * 1.55, -4.5, r * 3.1, 9);
  ctx.fillRect(-4.5, -r * 1.55, 9, r * 3.1);
  ctx.strokeRect(-4.5, -r * 1.55, 9, r * 3.1);

  ctx.strokeStyle = site.palette.rim;
  ctx.lineWidth = 3;
  ctx.beginPath();
  for (let i = 0; i < 8; i += 1) {
    const ang = (i / 8) * Math.PI * 2;
    const px = Math.cos(ang) * r * 0.84;
    const py = Math.sin(ang) * r * 0.84;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = '#1b2b42';
  ctx.fill();
  ctx.stroke();

  const beaconOn = Math.sin(time * 5) > -0.2;
  ctx.fillStyle = beaconOn ? '#ffd166' : '#5e4b22';
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.26, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawSpecialSite(ctx, x, y, r, site, time) {
  ctx.save();
  ctx.translate(x, y);

  const halo = ctx.createRadialGradient(0, 0, r * 0.15, 0, 0, r * 1.8);
  halo.addColorStop(0, site.palette.glow);
  halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(0, 0, r * 1.8, 0, Math.PI * 2);
  ctx.fill();

  if (site.biome === 'obelisk') {
    ctx.rotate(time * 0.45);
    ctx.strokeStyle = site.palette.rim;
    ctx.lineWidth = 2.4;
    ctx.fillStyle = '#0e3642';
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.98);
    ctx.lineTo(r * 0.66, 0);
    ctx.lineTo(0, r * 0.98);
    ctx.lineTo(-r * 0.66, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#9effef';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.26, 0, Math.PI * 2);
    ctx.fill();
  } else if (site.biome === 'crystal') {
    for (let i = 0; i < 6; i += 1) {
      const ang = (i / 6) * Math.PI * 2 + site.rotation;
      ctx.save();
      ctx.rotate(ang);
      ctx.fillStyle = i % 2 === 0 ? '#49d6bd' : '#8bf7e6';
      ctx.beginPath();
      ctx.moveTo(0, -4);
      ctx.lineTo(r * 0.92, 0);
      ctx.lineTo(r * 0.35, 8);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  } else {
    ctx.rotate(site.rotation);
    ctx.fillStyle = '#5c6e85';
    ctx.strokeStyle = '#c4d8ee';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-r * 0.9, -8);
    ctx.lineTo(r * 0.7, -14);
    ctx.lineTo(r * 0.9, 6);
    ctx.lineTo(-r * 0.6, 12);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    const strobe = Math.sin(time * 7) > 0;
    ctx.fillStyle = strobe ? '#ff6b6b' : '#552020';
    ctx.beginPath();
    ctx.arc(r * 0.35, -3, 4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export function renderCelestialSystem(ctx, sector, ship, cam, time, atlas, gateAwakened, hudRects) {
  renderSolarProminences(ctx, sector.star, cam, time, worldToScreen);
  const starPos = worldToScreen(sector.star.x, sector.star.y, cam);
  const starLabelBox = { x: starPos.x - 85, y: starPos.y + sector.star.radius * cam.zoom + 8, w: 170, h: 20 };
  if (!isBoxBlockedByHud(starLabelBox, hudRects)) {
    ctx.save();
    ctx.fillStyle = 'rgba(255, 224, 150, 0.88)';
    ctx.font = '700 11.5px ui-sans-serif, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('HELIOS-A · SOLAR SCOOP', starPos.x, starLabelBox.y + 12);
    ctx.restore();
  }

  for (let i = 0; i < sector.sites.length; i += 1) {
    const site = sector.sites[i];
    const pos = worldToScreen(site.x, site.y, cam);
    const r = site.radius * cam.zoom;
    if (pos.x + r * 3.5 < -40 || pos.x - r * 3.5 > VIEWPORT.width + 40 || pos.y + r * 3.5 < -40 || pos.y - r * 3.5 > VIEWPORT.height + 40) {
      continue;
    }

    if (site.biome === 'waystation') {
      drawWaystation(ctx, pos.x, pos.y, r, site, time);
    } else if (site.biome === 'gate') {
      renderAstralGateAwakening(ctx, pos, r, ship.cargo.keys, gateAwakened, cam, time);
    } else if (site.biome === 'obelisk' || site.biome === 'crystal' || site.biome === 'derelict') {
      drawSpecialSite(ctx, pos.x, pos.y, r, site, time);
    } else {
      drawPlanetWithAtlas(ctx, pos.x, pos.y, r, site, atlas);
    }

    if (site.echoTimer > 0) {
      const progress = 1 - (site.echoTimer % 1.4) / 1.4;
      const echoR = r * (1.15 + progress * 1.35);
      ctx.save();
      ctx.strokeStyle = site.echoColor;
      ctx.globalAlpha = Math.max(0.22, (1 - progress) * 0.92);
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, echoR, 0, Math.PI * 2);
      ctx.stroke();

      // Surface anomaly echo reticles on pinged planets ("a scan that answers").
      ctx.globalAlpha = 1;
      if (site.anomalyPings && site.anomalyPings.length > 0 && !site.surveyed) {
        const shipPos = worldToScreen(ship.x, ship.y, cam);
        for (let a = 0; a < site.anomalyPings.length; a += 1) {
          const anom = site.anomalyPings[a];
          const ax = pos.x + anom.ox * cam.zoom;
          const ay = pos.y + anom.oy * cam.zoom;
          ctx.strokeStyle = 'rgba(255, 216, 122, 0.72)';
          ctx.lineWidth = 1.5;
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.moveTo(ax, ay);
          ctx.lineTo(shipPos.x, shipPos.y);
          ctx.stroke();
          ctx.setLineDash([]);

          ctx.fillStyle = '#ffe680';
          ctx.beginPath();
          ctx.arc(ax, ay, 4.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#6cf7ff';
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.arc(ax, ay, 10 + progress * 5, 0, Math.PI * 2);
          ctx.stroke();

          ctx.font = '800 11.5px ui-monospace, SFMono-Regular, monospace';
          const tw = ctx.measureText(anom.tag).width + 14;
          const dir = anom.ox < 0 ? -1 : 1;
          const tx = dir < 0 ? ax - tw - 14 : ax + 14;
          const ty = ay - 11;
          ctx.fillStyle = 'rgba(6, 16, 32, 0.92)';
          ctx.strokeStyle = '#ffd87a';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.roundRect(tx, ty, tw, 22, 4);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#fff0b3';
          ctx.textAlign = 'center';
          ctx.fillText(anom.tag, tx + tw * 0.5, ty + 15);
        }
      }
      ctx.restore();
    }

    if (ship.targetId === site.id) {
      ctx.save();
      ctx.strokeStyle = '#6cf7ff';
      ctx.lineWidth = 1.8;
      const b = r + 14;
      const seg = 9;
      ctx.beginPath();
      ctx.moveTo(pos.x - b, pos.y - b + seg);
      ctx.lineTo(pos.x - b, pos.y - b);
      ctx.lineTo(pos.x - b + seg, pos.y - b);
      ctx.moveTo(pos.x + b - seg, pos.y - b);
      ctx.lineTo(pos.x + b, pos.y - b);
      ctx.lineTo(pos.x + b, pos.y - b + seg);
      ctx.moveTo(pos.x - b, pos.y + b - seg);
      ctx.lineTo(pos.x - b, pos.y + b);
      ctx.lineTo(pos.x - b + seg, pos.y + b);
      ctx.moveTo(pos.x + b - seg, pos.y + b);
      ctx.lineTo(pos.x + b, pos.y + b);
      ctx.lineTo(pos.x + b, pos.y + b - seg);
      ctx.stroke();
      ctx.restore();
    }

    const labelY = pos.y + r + (site.hasRings ? 24 : 18);
    const labelBox = { x: pos.x - 86, y: labelY - 12, w: 172, h: 30 };
    if (!isBoxBlockedByHud(labelBox, hudRects)) {
      ctx.save();
      ctx.font = '700 12px ui-sans-serif, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = site.discovered ? '#eef6ff' : 'rgba(180, 210, 240, 0.55)';
      ctx.fillText(site.discovered ? site.name : 'Uncharted Signal', pos.x, labelY);

      ctx.font = '600 10px ui-monospace, SFMono-Regular, monospace';
      ctx.fillStyle = site.surveyed ? '#68f0b8' : site.landable ? '#7bf5e2' : site.kind === 'station' ? '#ffd166' : 'rgba(155, 205, 245, 0.82)';
      const sub = site.surveyed
        ? (site.landable ? 'SURVEYED · ROVER [L]' : 'SURVEYED ✓')
        : site.discovered
          ? site.subtitle.toUpperCase()
          : 'SCAN WITH SPACE';
      ctx.fillText(sub, pos.x, labelY + 14);
      ctx.restore();
    }
  }
}

export function renderTransferCorridor(ctx, ship, targetSite, routeOptions, cam, hudRects) {
  if (!targetSite || !routeOptions) return;
  const start = worldToScreen(ship.x, ship.y, cam);
  const end = worldToScreen(targetSite.x, targetSite.y, cam);
  const active = ship.routeMode === 'fast' ? routeOptions.fast : routeOptions.safe;

  ctx.save();
  ctx.strokeStyle = ship.routeMode === 'fast' ? 'rgba(255, 176, 92, 0.65)' : 'rgba(92, 244, 228, 0.60)';
  ctx.lineWidth = 2.1;
  ctx.setLineDash([8, 7]);
  ctx.beginPath();
  ctx.moveTo(start.x, start.y);
  if (ship.routeMode === 'safe') {
    const ctrl = worldToScreen(routeOptions.safe.ctrlX, routeOptions.safe.ctrlY, cam);
    ctx.quadraticCurveTo(ctrl.x, ctrl.y, end.x, end.y);
  } else {
    ctx.lineTo(end.x, end.y);
  }
  ctx.stroke();
  ctx.setLineDash([]);

  const screenDist = Math.hypot(end.x - start.x, end.y - start.y);
  const mx = (start.x + end.x) * 0.5;
  const my = (start.y + end.y) * 0.5;
  const pillBox = { x: mx - 135, y: my - 15, w: 270, h: 30 };
  if (screenDist > 210 && !isBoxBlockedByHud(pillBox, hudRects)) {
    const label = `ROUTE: -${active.deltaV} Δv · ${active.etaSeconds}s · ${active.mode.toUpperCase()}`;
    ctx.font = '800 13px ui-monospace, SFMono-Regular, monospace';
    const w = ctx.measureText(label).width + 20;
    ctx.fillStyle = 'rgba(7, 15, 30, 0.92)';
    ctx.strokeStyle = ship.routeMode === 'fast' ? '#ffb05c' : '#5ae4ff';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(mx - w * 0.5, my - 14, w, 28, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = ship.routeMode === 'fast' ? '#ffd796' : '#baf4ff';
    ctx.textAlign = 'center';
    ctx.fillText(label, mx, my + 5);
  }
  ctx.restore();
}

export function renderHarmonicScans(ctx, scanner, ship, cam, hudRects) {
  const shipPos = worldToScreen(ship.x, ship.y, cam);
  const shipBox = { x: shipPos.x - 58, y: shipPos.y - 46, w: 116, h: 92 };
  const allBlocked = [...(hudRects || []), shipBox];

  for (let i = 0; i < scanner.pulses.length; i += 1) {
    const pulse = scanner.pulses[i];
    const pos = worldToScreen(pulse.x, pulse.y, cam);
    const r = pulse.radius * cam.zoom;
    const alpha = Math.max(0.25, 1 - pulse.radius / pulse.maxRadius);

    ctx.save();
    ctx.strokeStyle = `rgba(92, 244, 234, ${0.95 * alpha})`;
    ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, r, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = `rgba(120, 210, 255, ${0.34 * alpha})`;
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, Math.max(4, r - 7), 0, Math.PI * 2);
    ctx.stroke();

    // Bold ACTIVE SCAN PING callout on upper arc of wave.
    const lx = pos.x - r * 0.16;
    const ly = pos.y - r * 0.96;
    const tagBox = { x: lx - 74, y: ly - 13, w: 148, h: 26 };
    if (r > 70 && !isBoxBlockedByHud(tagBox, allBlocked)) {
      ctx.fillStyle = 'rgba(6, 20, 38, 0.92)';
      ctx.strokeStyle = '#6cf7ff';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(tagBox.x, tagBox.y, tagBox.w, tagBox.h, 5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#9effef';
      ctx.font = '800 12px ui-monospace, SFMono-Regular, monospace';
      ctx.textAlign = 'center';
      ctx.fillText('ACTIVE SCAN PING', lx, ly + 4);
    }
    ctx.restore();
  }

  for (let i = 0; i < scanner.echoTags.length; i += 1) {
    const tag = scanner.echoTags[i];
    const pos = worldToScreen(tag.x, tag.y, cam);
    ctx.save();
    ctx.font = '800 13px ui-monospace, SFMono-Regular, monospace';
    const w = ctx.measureText(tag.label).width + 20;
    const box = { x: pos.x - w * 0.5, y: pos.y - 14, w, h: 26 };
    if (!isBoxBlockedByHud(box, allBlocked)) {
      ctx.globalAlpha = Math.min(1, tag.timer * 0.85);
      ctx.fillStyle = 'rgba(6, 18, 34, 0.92)';
      ctx.strokeStyle = tag.color;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(box.x, box.y, box.w, box.h, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = tag.color;
      ctx.textAlign = 'center';
      ctx.fillText(tag.label, pos.x, pos.y + 4);
    }
    ctx.restore();
  }
}

export function renderSpaceParticles(ctx, particles, cam) {
  for (let i = 0; i < particles.length; i += 1) {
    const pt = particles[i];
    const pos = worldToScreen(pt.x, pt.y, cam);
    const alpha = Math.max(0, pt.life / pt.maxLife);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = pt.color;
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, pt.size * cam.zoom, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

export function renderAstrolabeShip(ctx, ship, cam, time) {
  if (ship.wakeTrail.length > 2) {
    ctx.save();
    for (let i = 1; i < ship.wakeTrail.length; i += 1) {
      const a = worldToScreen(ship.wakeTrail[i - 1].x, ship.wakeTrail[i - 1].y, cam);
      const b = worldToScreen(ship.wakeTrail[i].x, ship.wakeTrail[i].y, cam);
      const frac = i / ship.wakeTrail.length;
      ctx.strokeStyle = `rgba(92, 232, 255, ${frac * 0.45})`;
      ctx.lineWidth = 1.5 + frac * 2.2;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    ctx.restore();
  }

  const pos = worldToScreen(ship.x, ship.y, cam);
  const speed = Math.hypot(ship.vx, ship.vy);

  // Bold curved DRIFT trajectory arc + velocity vector arrow ("thrust and drift you can see").
  if (speed > 10) {
    const arcPts = predictDriftTrajectoryArc(ship, 16, 0.11);
    ctx.save();
    ctx.strokeStyle = 'rgba(72, 245, 200, 0.78)';
    ctx.lineWidth = 3;
    ctx.setLineDash([7, 5]);
    ctx.beginPath();
    ctx.moveTo(pos.x, pos.y);
    for (let i = 0; i < arcPts.length; i += 1) {
      const sp = worldToScreen(arcPts[i].x, arcPts[i].y, cam);
      ctx.lineTo(sp.x, sp.y);
    }
    ctx.stroke();
    ctx.setLineDash([]);

    const velAngle = Math.atan2(ship.vy, ship.vx);
    const len = Math.min(115, 42 + speed * 0.28);
    const vxEnd = pos.x + Math.cos(velAngle) * len;
    const vyEnd = pos.y + Math.sin(velAngle) * len;
    ctx.strokeStyle = '#52ffcf';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(pos.x, pos.y);
    ctx.lineTo(vxEnd, vyEnd);
    ctx.stroke();

    ctx.fillStyle = '#52ffcf';
    ctx.beginPath();
    ctx.moveTo(vxEnd, vyEnd);
    ctx.lineTo(vxEnd - Math.cos(velAngle - 0.42) * 11, vyEnd - Math.sin(velAngle - 0.42) * 11);
    ctx.lineTo(vxEnd - Math.cos(velAngle + 0.42) * 11, vyEnd - Math.sin(velAngle + 0.42) * 11);
    ctx.closePath();
    ctx.fill();

    ctx.font = '800 12px ui-monospace, SFMono-Regular, monospace';
    ctx.fillStyle = '#7effdc';
    ctx.fillText('DRIFT', vxEnd + 10, vyEnd + 4);
    ctx.restore();
  }

  if (ship.scooping) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 214, 102, 0.85)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, 40 + Math.sin(time * 8) * 3, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  ctx.save();
  ctx.translate(pos.x, pos.y);
  ctx.rotate(ship.angle);
  ctx.scale(1.65, 1.65);

  if (ship.thrusting) {
    const flicker = 0.88 + Math.sin(time * 42) * 0.12;
    const flameLen = (ship.boosting ? 42 : 30) * flicker;
    const flameGrad = ctx.createLinearGradient(-15, 0, -15 - flameLen, 0);
    flameGrad.addColorStop(0, '#ffffff');
    flameGrad.addColorStop(0.32, ship.boosting ? '#5cf6ff' : '#ffd166');
    flameGrad.addColorStop(1, 'rgba(255, 118, 42, 0)');
    ctx.fillStyle = flameGrad;
    ctx.beginPath();
    ctx.moveTo(-14, -6.5);
    ctx.lineTo(-15 - flameLen, 0);
    ctx.lineTo(-14, 6.5);
    ctx.closePath();
    ctx.fill();
  }

  if (ship.rcsLeft || ship.rcsRight) {
    ctx.fillStyle = 'rgba(136, 245, 255, 0.92)';
    const dir = ship.rcsLeft ? 1 : -1;
    ctx.beginPath();
    ctx.moveTo(9, dir * 5);
    ctx.lineTo(12, dir * 18);
    ctx.lineTo(4, dir * 13);
    ctx.closePath();
    ctx.fill();
  }

  // Swept explorer hull with twin forward prongs, radiator fins & dorsal dish.
  ctx.fillStyle = '#182b46';
  ctx.strokeStyle = '#a4e2ff';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(24, -2);
  ctx.lineTo(12, -5);
  ctx.lineTo(7, -7);
  ctx.lineTo(-10, -19);
  ctx.lineTo(-16, -15);
  ctx.lineTo(-11, -5);
  ctx.lineTo(-16, 0);
  ctx.lineTo(-11, 5);
  ctx.lineTo(-16, 15);
  ctx.lineTo(-10, 19);
  ctx.lineTo(7, 7);
  ctx.lineTo(12, 5);
  ctx.lineTo(24, 2);
  ctx.lineTo(16, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#ffd166';
  ctx.fillRect(-13, -16, 5, 3.2);
  ctx.fillRect(-13, 12.8, 5, 3.2);

  ctx.fillStyle = '#e6f4ff';
  ctx.beginPath();
  ctx.moveTo(20, 0);
  ctx.lineTo(3, -4);
  ctx.lineTo(-11, -3);
  ctx.lineTo(-11, 3);
  ctx.lineTo(3, 4);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#52f0e0';
  ctx.beginPath();
  ctx.ellipse(7, 0, 5.5, 2.7, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  if (ship.thrusting) {
    ctx.save();
    ctx.font = '800 12px ui-monospace, SFMono-Regular, monospace';
    ctx.fillStyle = '#ffd670';
    ctx.textAlign = 'right';
    ctx.fillText('THRUST', pos.x - Math.cos(ship.angle) * 44 - 8, pos.y - Math.sin(ship.angle) * 44 + 14);
    ctx.restore();
  }
}
