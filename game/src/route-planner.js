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
  const cy = y + h * 0.47;
  const scale = (Math.min(w, h) * 0.37) / 1720;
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
  ctx.fillStyle = 'rgba(224, 52, 68, 0.22)';
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.arc(cx, cy, Math.max(40, tideR), 0, Math.PI * 2, true);
  ctx.fill();

  ctx.strokeStyle = '#ff6b72';
  ctx.lineWidth = 3.6;
  ctx.setLineDash([12, 7]);
  ctx.beginPath();
  ctx.arc(cx, cy, Math.max(40, tideR), 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Pulsar Tide bold callout pill on left edge of map.
  ctx.fillStyle = 'rgba(56, 12, 22, 0.92)';
  ctx.strokeStyle = '#ff6b72';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.roundRect(x + 18, y + 66, 252, 32, 6);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#ff9aa0';
  ctx.font = '800 14.5px ui-monospace, SFMono-Regular, monospace';
  ctx.textAlign = 'left';
  ctx.fillText(`⚠ PULSAR TIDE · R=${getPulsarTideRadius(events)}km`, x + 28, y + 87);

  // Orbital rings with reward-multiplier badges ("map that rewards going further").
  const ringBadges = [
    { label: '1× INNER', color: 'rgba(138, 212, 248, 0.72)' },
    { label: '2× DRIFT', color: 'rgba(116, 242, 220, 0.82)' },
    { label: '★ 4× DEEP RIM REWARDS', color: '#ffe078' },
  ];
  for (let i = 0; i < sector.ringRadii.length; i += 1) {
    const r = sector.ringRadii[i] * scale;
    ctx.strokeStyle = i === 2 ? 'rgba(255, 214, 102, 0.42)' : 'rgba(98, 198, 245, 0.28)';
    ctx.lineWidth = i === 2 ? 2 : 1.3;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = ringBadges[i].color;
    ctx.font = '800 13px ui-monospace, SFMono-Regular, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(ringBadges[i].label, cx, cy + r - 6);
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

  // Dual Route Trajectories to selected site (bold graphical SAFE vs RISK lines).
  const targetSite = sector.sites.find((s) => s.id === ship.targetId);
  if (targetSite && routeOptions) {
    const pShip = toMap(ship.x, ship.y);
    const pDst = toMap(targetSite.x, targetSite.y);
    const pCtrl = toMap(routeOptions.safe.ctrlX, routeOptions.safe.ctrlY);

    ctx.strokeStyle = '#5cf8e4';
    ctx.lineWidth = ship.routeMode === 'safe' ? 5 : 3;
    ctx.setLineDash([8, 5]);
    ctx.beginPath();
    ctx.moveTo(pShip.x, pShip.y);
    ctx.quadraticCurveTo(pCtrl.x, pCtrl.y, pDst.x, pDst.y);
    ctx.stroke();

    ctx.strokeStyle = '#ff8c42';
    ctx.lineWidth = ship.routeMode === 'fast' ? 5 : 3;
    ctx.beginPath();
    ctx.moveTo(pShip.x, pShip.y);
    ctx.lineTo(pDst.x, pDst.y);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Celestial sites + outer 4x unknown reward markers.
  for (let i = 0; i < sector.sites.length; i += 1) {
    const site = sector.sites[i];
    const sp = toMap(site.x, site.y);
    const r = site.kind === 'gate' ? 12 : site.kind === 'station' ? 9 : 8;
    if (!site.discovered) {
      ctx.fillStyle = 'rgba(28, 24, 12, 0.88)';
      ctx.strokeStyle = '#ffd166';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, 15, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffe078';
      ctx.font = '800 12px ui-monospace, SFMono-Regular, monospace';
      ctx.textAlign = 'center';
      ctx.fillText('★4×', sp.x, sp.y + 4);
      continue;
    }

    ctx.fillStyle = site.surveyed ? '#68f0b8' : site.kind === 'station' ? '#ffd166' : site.palette.rim;
    ctx.beginPath();
    ctx.arc(sp.x, sp.y, r, 0, Math.PI * 2);
    ctx.fill();

    if (site.id === ship.targetId) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, r + 6, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.fillStyle = '#e8f5ff';
    ctx.font = '700 11.5px ui-sans-serif, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(site.name, sp.x, sp.y + r + 14);
    hitboxes.push({ id: `map-site:${site.id}`, x: sp.x - 16, y: sp.y - 16, w: 32, h: 32 });
  }

  // Ship icon on Starchart.
  const pShip = toMap(ship.x, ship.y);
  ctx.save();
  ctx.translate(pShip.x, pShip.y);
  ctx.rotate(ship.angle);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(12, 0);
  ctx.lineTo(-8, -6.5);
  ctx.lineTo(-8, 6.5);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Bold 22px Header bar inside Starchart (readable at 256x160!).
  const surveyedCount = sector.sites.filter((s) => s.surveyed).length;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#7bf5e2';
  ctx.font = '800 22px ui-monospace, SFMono-Regular, monospace';
  ctx.fillText('TACTICAL STARCHART · SAFE vs RISK', x + 18, y + 32);
  ctx.fillStyle = '#ffd684';
  ctx.font = '800 16px ui-monospace, SFMono-Regular, monospace';
  ctx.fillText(
    `SOL ${formatMissionClock(events.elapsed)} · SITES ${surveyedCount}/${sector.sites.length} · FUEL ${ship.fuel.toFixed(0)}/${ship.maxFuel} Δv`,
    x + 18,
    y + 56,
  );

  // High-Contrast Bottom Dual Route Comparison Cards inside Starchart.
  if (routeOptions) {
    const cards = [
      { opt: routeOptions.safe, accent: '#5cf8e4', title: 'SAFE SLINGSHOT', sub: '0% Hull Risk · Curved Arc' },
      { opt: routeOptions.fast, accent: '#ff964f', title: 'RISK ION CUT', sub: `${routeOptions.fast.hullRisk}% Storm Risk · Direct` },
    ];
    for (let i = 0; i < cards.length; i += 1) {
      const c = cards[i];
      const active = ship.routeMode === c.opt.mode;
      const cw = Math.min(340, Math.floor((w - 52) * 0.5));
      const cxCard = x + 18 + i * (cw + 16);
      const cyCard = y + h - 94;
      ctx.fillStyle = active ? 'rgba(18, 48, 72, 0.96)' : 'rgba(9, 20, 38, 0.88)';
      ctx.strokeStyle = c.accent;
      ctx.lineWidth = active ? 2.6 : 1.6;
      ctx.beginPath();
      ctx.roundRect(cxCard, cyCard, cw, 78, 9);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = c.accent;
      ctx.font = '800 17px ui-monospace, SFMono-Regular, monospace';
      ctx.fillText(`${active ? '▶ ' : ''}${c.title}`, cxCard + 14, cyCard + 25);
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 16px ui-monospace, SFMono-Regular, monospace';
      ctx.fillText(`-${c.opt.deltaV} Δv · ${c.opt.etaSeconds}s ETA`, cxCard + 14, cyCard + 49);
      ctx.fillStyle = '#cde6ff';
      ctx.font = '600 13px ui-sans-serif, system-ui, sans-serif';
      ctx.fillText(c.sub, cxCard + 14, cyCard + 69);
      hitboxes.push({ id: `route-${c.opt.mode}`, x: cxCard, y: cyCard, w: cw, h: 78 });
    }
  }
  ctx.restore();
  return hitboxes;
}
