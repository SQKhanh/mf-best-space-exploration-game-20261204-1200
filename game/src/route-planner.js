// Tactical Holo-Starchart, Pulsar Radiation Tide wavefront, and Dual Route Comparator.

import { TIDE_LIMIT_SECONDS } from './events.js';
import { formatMissionClock } from './scanner.js';

/** Compute encroaching Pulsar Radiation Tide wavefront radius from outer rim inward. */
export function getPulsarTideRadius(events) {
  const frac = Math.max(0, Math.min(1, events.elapsed / TIDE_LIMIT_SECONDS));
  return Math.round(1820 - frac * 1180);
}

/** Toggle active route variant between Safe Slingshot and Direct Ion Shortcut. */
export function selectRouteVariant(ship, variant) {
  ship.routeMode = variant === 'fast' ? 'fast' : 'safe';
}

/** Compute both Safe Slingshot and Direct Ion Shortcut route options to targetSite. */
export function computeRouteOptions(ship, targetSite, sector, events) {
  if (!targetSite) return null;
  const dx = targetSite.x - ship.x;
  const dy = targetSite.y - ship.y;
  const directDist = Math.hypot(dx, dy);
  const fuelSaving = 1 - ship.upgrades.drive * 0.12;

  // Determine hazard exposure along straight line.
  let hazardHits = 0;
  for (let i = 0; i < sector.hazards.length; i += 1) {
    const hz = sector.hazards[i];
    const lenSq = dx * dx + dy * dy;
    if (lenSq < 1) continue;
    const t = Math.max(0, Math.min(1, ((hz.x - ship.x) * dx + (hz.y - ship.y) * dy) / lenSq));
    const nx = ship.x + dx * t;
    const ny = ship.y + dy * t;
    if (Math.hypot(nx - hz.x, ny - hz.y) < hz.radius + 22) hazardHits += 1;
  }

  // Safe corridor bows slightly inward/tangent around storms; Fast corridor cuts straight.
  const perpX = directDist > 1 ? -dy / directDist : 0;
  const perpY = directDist > 1 ? dx / directDist : 0;
  const bow = Math.min(260, directDist * 0.28);
  const safeCtrlX = (ship.x + targetSite.x) * 0.5 + perpX * bow;
  const safeCtrlY = (ship.y + targetSite.y) * 0.5 + perpY * bow;

  const safeDist = Math.round(directDist * 1.18);
  const safeDeltaV = Number(((safeDist / 48) * fuelSaving).toFixed(1));
  const safeEta = Math.max(2, Math.round(safeDist / Math.max(150, ship.maxSpeed * 0.72)));

  const fastDist = Math.round(directDist);
  const fastDeltaV = Number(((fastDist / 64) * fuelSaving).toFixed(1));
  const fastEta = Math.max(1, Math.round(fastDist / Math.max(185, ship.maxSpeed * 0.96)));
  const fastRisk = hazardHits > 0 ? Math.min(28, 9 + hazardHits * 7) : 6;

  const tideR = getPulsarTideRadius(events);

  return {
    targetId: targetSite.id,
    targetName: targetSite.name,
    tideRadius: tideR,
    safe: {
      mode: 'safe',
      label: 'SAFE SLINGSHOT',
      distance: safeDist,
      deltaV: safeDeltaV,
      etaSeconds: safeEta,
      hullRisk: 0,
      ctrlX: safeCtrlX,
      ctrlY: safeCtrlY,
    },
    fast: {
      mode: 'fast',
      label: 'ION SHORTCUT',
      distance: fastDist,
      deltaV: fastDeltaV,
      etaSeconds: fastEta,
      hullRisk: fastRisk,
    },
  };
}

/** Render the interactive Holo-Starchart inside layoutRect (full screen or beside Sidebay). */
export function renderHoloStarchart(ctx, sector, ship, events, routeOptions, layoutRect) {
  const { x, y, w, h } = layoutRect;
  const cx = x + w * 0.5;
  const cy = y + h * 0.53;
  const scale = (Math.min(w, h) * 0.43) / 1720;
  const toMap = (wx, wy) => ({ x: cx + wx * scale, y: cy + wy * scale });

  const hitboxes = [];
  ctx.save();
  ctx.fillStyle = 'rgba(5, 13, 28, 0.94)';
  ctx.strokeStyle = 'rgba(92, 224, 248, 0.58)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 12);
  ctx.fill();
  ctx.stroke();

  ctx.beginPath();
  ctx.roundRect(x + 2, y + 2, w - 4, h - 4, 10);
  ctx.clip();

  // Subtle blueprint grid.
  ctx.strokeStyle = 'rgba(66, 152, 208, 0.10)';
  ctx.lineWidth = 1;
  for (let gx = x + 48; gx < x + w; gx += 64) {
    ctx.beginPath();
    ctx.moveTo(gx, y);
    ctx.lineTo(gx, y + h);
    ctx.stroke();
  }
  for (let gy = y + 48; gy < y + h; gy += 64) {
    ctx.beginPath();
    ctx.moveTo(x, gy);
    ctx.lineTo(x + w, gy);
    ctx.stroke();
  }

  // Encroaching Pulsar Tide crimson radiation zone outside tideRadius.
  const tideR = getPulsarTideRadius(events) * scale;
  ctx.fillStyle = 'rgba(214, 58, 72, 0.14)';
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.arc(cx, cy, Math.max(40, tideR), 0, Math.PI * 2, true);
  ctx.fill();

  ctx.strokeStyle = '#ff6b72';
  ctx.lineWidth = 2.2;
  ctx.setLineDash([10, 6]);
  ctx.beginPath();
  ctx.arc(cx, cy, Math.max(40, tideR), 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.fillStyle = '#ff8c92';
  ctx.font = '700 10.5px ui-monospace, SFMono-Regular, monospace';
  ctx.textAlign = 'left';
  ctx.fillText(`PULSAR TIDE WAVEFRONT · R=${getPulsarTideRadius(events)}km`, x + 18, y + 66);

  // Orbital rings.
  const ringNames = ['INNER SHOALS', 'VELA DRIFT', 'HELIOPAUSE RIM'];
  for (let i = 0; i < sector.ringRadii.length; i += 1) {
    const r = sector.ringRadii[i] * scale;
    ctx.strokeStyle = 'rgba(98, 198, 245, 0.24)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(138, 212, 248, 0.55)';
    ctx.font = '600 10px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText(ringNames[i], cx, cy + r - 5);
  }

  // Hazard ion pockets.
  for (let i = 0; i < sector.hazards.length; i += 1) {
    const hz = sector.hazards[i];
    const hp = toMap(hz.x, hz.y);
    const hr = hz.radius * scale;
    ctx.fillStyle = hz.kind === 'ion-storm' ? 'rgba(255, 118, 86, 0.22)' : 'rgba(216, 158, 72, 0.16)';
    ctx.strokeStyle = hz.kind === 'ion-storm' ? 'rgba(255, 134, 96, 0.48)' : 'rgba(232, 178, 92, 0.36)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(hp.x, hp.y, hr, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Central Star Helios-A.
  const starG = ctx.createRadialGradient(cx, cy, 2, cx, cy, 22);
  starG.addColorStop(0, '#fffbe6');
  starG.addColorStop(0.55, '#ffd15c');
  starG.addColorStop(1, 'rgba(240, 120, 32, 0)');
  ctx.fillStyle = starG;
  ctx.beginPath();
  ctx.arc(cx, cy, 22, 0, Math.PI * 2);
  ctx.fill();

  // Dual Route Trajectories to selected site.
  const targetSite = sector.sites.find((s) => s.id === ship.targetId);
  if (targetSite && routeOptions) {
    const pShip = toMap(ship.x, ship.y);
    const pDst = toMap(targetSite.x, targetSite.y);
    const pCtrl = toMap(routeOptions.safe.ctrlX, routeOptions.safe.ctrlY);

    // Safe curved slingshot path (cyan).
    ctx.strokeStyle = ship.routeMode === 'safe' ? '#5cf8e4' : 'rgba(92, 248, 228, 0.42)';
    ctx.lineWidth = ship.routeMode === 'safe' ? 3.2 : 1.6;
    ctx.setLineDash([7, 5]);
    ctx.beginPath();
    ctx.moveTo(pShip.x, pShip.y);
    ctx.quadraticCurveTo(pCtrl.x, pCtrl.y, pDst.x, pDst.y);
    ctx.stroke();

    // Fast direct shortcut path (amber-coral).
    ctx.strokeStyle = ship.routeMode === 'fast' ? '#ffb05c' : 'rgba(255, 176, 92, 0.45)';
    ctx.lineWidth = ship.routeMode === 'fast' ? 3.2 : 1.6;
    ctx.beginPath();
    ctx.moveTo(pShip.x, pShip.y);
    ctx.lineTo(pDst.x, pDst.y);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Celestial sites + Fog-of-War shroud for undiscovered sites.
  for (let i = 0; i < sector.sites.length; i += 1) {
    const site = sector.sites[i];
    const sp = toMap(site.x, site.y);
    const r = site.kind === 'gate' ? 9 : site.kind === 'station' ? 7 : 6;
    if (!site.discovered) {
      ctx.fillStyle = 'rgba(12, 26, 48, 0.82)';
      ctx.strokeStyle = 'rgba(130, 172, 212, 0.38)';
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = 'rgba(160, 198, 232, 0.72)';
      ctx.font = '700 10px ui-monospace, SFMono-Regular, monospace';
      ctx.textAlign = 'center';
      ctx.fillText('?', sp.x, sp.y + 3.5);
      continue;
    }

    ctx.fillStyle = site.surveyed ? '#68f0b8' : site.kind === 'station' ? '#ffd166' : site.palette.rim;
    ctx.beginPath();
    ctx.arc(sp.x, sp.y, r, 0, Math.PI * 2);
    ctx.fill();

    if (site.id === ship.targetId) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, r + 5, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.fillStyle = '#e2f2ff';
    ctx.font = '600 10px ui-sans-serif, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(site.name, sp.x, sp.y + r + 12);
    hitboxes.push({ id: `map-site:${site.id}`, x: sp.x - 16, y: sp.y - 16, w: 32, h: 32 });
  }

  // Ship icon on Starchart.
  const pShip = toMap(ship.x, ship.y);
  ctx.save();
  ctx.translate(pShip.x, pShip.y);
  ctx.rotate(ship.angle);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(10, 0);
  ctx.lineTo(-7, -5.5);
  ctx.lineTo(-7, 5.5);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Header bar inside Starchart.
  ctx.textAlign = 'left';
  ctx.fillStyle = '#7bf5e2';
  ctx.font = '800 14px ui-monospace, SFMono-Regular, monospace';
  ctx.fillText('TACTICAL HOLO-STARCHART · ROUTE DECISION', x + 18, y + 28);
  ctx.fillStyle = '#ffd684';
  ctx.font = '700 11.5px ui-monospace, SFMono-Regular, monospace';
  ctx.fillText(
    `SOL ${formatMissionClock(events.elapsed)}  ·  FUEL ${ship.fuel.toFixed(1)}/${ship.maxFuel} Δv  ·  [TAB] SWITCH ROUTE  ·  [M] CLOSE`,
    x + 18,
    y + 48,
  );

  // Bottom Dual Route Comparison Cards inside Starchart.
  if (routeOptions) {
    const cards = [
      { opt: routeOptions.safe, accent: '#5cf8e4', sub: '0% Hull Risk · Slingshot Arc' },
      { opt: routeOptions.fast, accent: '#ffb05c', sub: `${routeOptions.fast.hullRisk}% Ion Risk · Direct Cut` },
    ];
    for (let i = 0; i < cards.length; i += 1) {
      const c = cards[i];
      const active = ship.routeMode === c.opt.mode;
      const cw = Math.min(285, Math.floor((w - 52) * 0.5));
      const cxCard = x + 18 + i * (cw + 16);
      const cyCard = y + h - 78;
      ctx.fillStyle = active ? 'rgba(18, 48, 72, 0.94)' : 'rgba(9, 20, 38, 0.84)';
      ctx.strokeStyle = active ? c.accent : 'rgba(130, 175, 215, 0.35)';
      ctx.lineWidth = active ? 2 : 1.2;
      ctx.beginPath();
      ctx.roundRect(cxCard, cyCard, cw, 62, 8);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = c.accent;
      ctx.font = '800 12px ui-monospace, SFMono-Regular, monospace';
      ctx.fillText(`${active ? '▶ ' : ''}${c.opt.label}`, cxCard + 12, cyCard + 21);
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 12px ui-monospace, SFMono-Regular, monospace';
      ctx.fillText(`-${c.opt.deltaV} Δv  ·  ${c.opt.etaSeconds}s ETA  ·  ${c.opt.distance}km`, cxCard + 12, cyCard + 39);
      ctx.fillStyle = '#bcd8f2';
      ctx.font = '500 11px ui-sans-serif, system-ui, sans-serif';
      ctx.fillText(c.sub, cxCard + 12, cyCard + 55);
      hitboxes.push({ id: `route-${c.opt.mode}`, x: cxCard, y: cyCard, w: cw, h: 62 });
    }
  }
  ctx.restore();
  return hitboxes;
}
