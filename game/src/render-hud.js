// High-contrast tactical HUD, Survey Chronicle log, Sector Minimap, and interactive modals.

import { VIEWPORT } from './render-world.js';
import { UPGRADE_CATALOG, canAffordUpgrade, getUpgradeCost } from './ship.js';
import { TIDE_LIMIT_SECONDS } from './events.js';
import { formatMissionClock } from './scanner.js';

function drawPanel(ctx, x, y, w, h, borderColor = 'rgba(104, 198, 255, 0.42)', fillColor = 'rgba(6, 13, 27, 0.88)') {
  ctx.save();
  ctx.fillStyle = fillColor;
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 10);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawMeterBar(ctx, x, y, w, h, ratio, fillColor, bgColor = 'rgba(255, 255, 255, 0.10)') {
  const clamped = Math.max(0, Math.min(1, ratio));
  ctx.save();
  ctx.fillStyle = bgColor;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 4);
  ctx.fill();
  if (clamped > 0) {
    ctx.fillStyle = fillColor;
    ctx.beginPath();
    ctx.roundRect(x, y, Math.max(6, w * clamped), h, 4);
    ctx.fill();
  }
  ctx.restore();
}

export function renderFlightHud(ctx, ship, sector, events, route, nearestSite) {
  // Top-Left Telemetry & Resources Card.
  drawPanel(ctx, 18, 16, 326, 152);
  ctx.save();
  ctx.fillStyle = '#8ad8ff';
  ctx.font = '700 12px ui-monospace, SFMono-Regular, monospace';
  ctx.fillText('ISV ASTROLABE-9 · TELEMETRY', 32, 37);

  // Fuel Δv bar.
  ctx.fillStyle = '#e8f4ff';
  ctx.font = '600 12px ui-sans-serif, system-ui, sans-serif';
  ctx.fillText('Cryo-Fuel (Δv)', 32, 59);
  ctx.fillStyle = ship.fuel < 25 ? '#ff7c66' : '#58f0e0';
  ctx.font = '700 12px ui-monospace, SFMono-Regular, monospace';
  ctx.textAlign = 'right';
  ctx.fillText(`${ship.fuel.toFixed(1)} / ${ship.maxFuel}`, 330, 59);
  ctx.textAlign = 'left';
  drawMeterBar(ctx, 32, 65, 298, 8, ship.fuel / ship.maxFuel, ship.fuel < 25 ? '#ff6b57' : '#3ee6d0');

  // Hull bar.
  ctx.fillStyle = '#e8f4ff';
  ctx.font = '600 12px ui-sans-serif, system-ui, sans-serif';
  ctx.fillText('Hull Integrity', 32, 91);
  ctx.fillStyle = ship.hull < 30 ? '#ff7c66' : '#7ac8ff';
  ctx.font = '700 12px ui-monospace, SFMono-Regular, monospace';
  ctx.textAlign = 'right';
  ctx.fillText(`${Math.round(ship.hull)} / ${ship.maxHull}%`, 330, 91);
  ctx.textAlign = 'left';
  drawMeterBar(ctx, 32, 97, 298, 8, ship.hull / ship.maxHull, ship.hull < 30 ? '#ff6b57' : '#5bb6ff');

  // Resource figures strip.
  const resources = [
    { label: 'ALLOYS', val: ship.cargo.alloys, color: '#f4b966' },
    { label: 'ISOTOPES', val: ship.cargo.isotopes, color: '#64f0d8' },
    { label: 'DATA', val: ship.cargo.data, color: '#84c8ff' },
    { label: 'KEYS', val: `${ship.cargo.keys}/3`, color: '#ffe078' },
    { label: 'CREDITS', val: ship.cargo.credits, color: '#a8f29e' },
  ];
  for (let i = 0; i < resources.length; i += 1) {
    const rx = 32 + i * 60;
    ctx.fillStyle = 'rgba(170, 204, 236, 0.72)';
    ctx.font = '700 9.5px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText(resources[i].label, rx, 126);
    ctx.fillStyle = resources[i].color;
    ctx.font = '700 14px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText(String(resources[i].val), rx, 145);
  }

  // Mission Clock & Tide bar right below.
  const remain = Math.max(0, TIDE_LIMIT_SECONDS - events.elapsed);
  drawPanel(ctx, 18, 176, 326, 34, 'rgba(244, 193, 94, 0.42)');
  ctx.fillStyle = '#ffd684';
  ctx.font = '700 11.5px ui-monospace, SFMono-Regular, monospace';
  ctx.fillText(`SOL ${formatMissionClock(events.elapsed)} · TIDE -${formatMissionClock(remain)}`, 32, 197);
  const surveyed = sector.sites.filter((s) => s.surveyed).length;
  ctx.textAlign = 'right';
  ctx.fillStyle = '#cde8ff';
  ctx.fillText(`SITES ${surveyed}/${sector.sites.length}`, 330, 197);
  ctx.restore();

  // Bottom-Left Controls & Active Target / Proximity Action Bar.
  const buttons = [];
  const barY = VIEWPORT.height - 76;
  drawPanel(ctx, 18, barY, 540, 60);
  ctx.save();
  const statusLine = nearestSite
    ? `ORBIT RANGE: ${nearestSite.name.toUpperCase()} — PRESS [E] TO ${nearestSite.kind === 'station' ? 'DOCK' : 'PROBE'}`
    : ship.scooping
      ? 'SOLAR CORONA SCOOPING ACTIVE (+7.5 Δv/s)'
      : route
        ? `COURSE: ${route.targetName} (${route.distance} km · -${route.estimatedDeltaV} Δv · ${route.etaSeconds}s)`
        : 'CLICK ANY SITE TO PLOT COURSE';
  ctx.fillStyle = nearestSite ? '#ffe078' : ship.scooping ? '#ffd166' : '#bce6ff';
  ctx.font = '700 11.5px ui-monospace, SFMono-Regular, monospace';
  ctx.fillText(statusLine, 32, barY + 21);

  const pills = [
    { id: 'scan', label: '[SPACE] SCAN' },
    { id: 'interact', label: nearestSite ? `[E] ${nearestSite.kind === 'station' ? 'DOCK' : 'PROBE'}` : '[E] PROBE' },
    { id: 'boost', label: '[SHIFT] BOOST' },
    { id: 'map', label: '[M] MAP' },
    { id: 'audio', label: '[V] AUDIO' },
  ];
  let px = 32;
  for (let i = 0; i < pills.length; i += 1) {
    const p = pills[i];
    ctx.font = '700 10.5px ui-monospace, SFMono-Regular, monospace';
    const pw = ctx.measureText(p.label).width + 16;
    const py = barY + 31;
    const ph = 21;
    const highlight = (p.id === 'interact' && nearestSite) || (p.id === 'scan');
    ctx.fillStyle = highlight ? 'rgba(42, 118, 162, 0.55)' : 'rgba(20, 44, 78, 0.65)';
    ctx.strokeStyle = p.id === 'interact' && nearestSite ? '#ffd166' : 'rgba(116, 200, 255, 0.45)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(px, py, pw, ph, 5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#e8f5ff';
    ctx.fillText(p.label, px + 8, py + 14);
    buttons.push({ id: p.id, x: px, y: py, w: pw, h: ph });
    px += pw + 8;
  }
  ctx.restore();

  return buttons;
}

export function renderSurveyChronicle(ctx, scanner) {
  const x = VIEWPORT.width - 348;
  const y = 16;
  const w = 330;
  const shown = scanner.chronicle.slice(0, 5);
  const h = 44 + shown.length * 36;

  drawPanel(ctx, x, y, w, h, 'rgba(90, 228, 212, 0.42)');
  ctx.save();
  ctx.fillStyle = '#7bf5e2';
  ctx.font = '700 12px ui-monospace, SFMono-Regular, monospace';
  ctx.fillText('SURVEY CHRONICLE · LOG', x + 14, y + 23);

  for (let i = 0; i < shown.length; i += 1) {
    const entry = shown[i];
    const ey = y + 40 + i * 36;
    ctx.fillStyle = i === 0 ? '#ffd87a' : '#8ed6ff';
    ctx.font = '700 10.5px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText(`[${entry.sol}] ${entry.title}`, x + 14, ey + 9);

    ctx.fillStyle = '#d4e8fa';
    ctx.font = '500 10.5px ui-sans-serif, system-ui, sans-serif';
    const text = entry.detail.length > 46 ? `${entry.detail.slice(0, 44)}...` : entry.detail;
    ctx.fillText(text, x + 14, ey + 24);
  }
  ctx.restore();

  // Top-center Discovery Banner when active.
  if (scanner.banner) {
    const bw = 440;
    const bx = (VIEWPORT.width - bw) * 0.5;
    const by = 16;
    drawPanel(ctx, bx, by, bw, 56, '#ffd166');
    ctx.save();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffe082';
    ctx.font = '700 13px ui-sans-serif, system-ui, sans-serif';
    ctx.fillText(scanner.banner.title.toUpperCase(), VIEWPORT.width * 0.5, by + 22);
    ctx.fillStyle = '#e8f6ff';
    ctx.font = '500 11.5px ui-sans-serif, system-ui, sans-serif';
    ctx.fillText(scanner.banner.detail, VIEWPORT.width * 0.5, by + 42);
    ctx.restore();
  }
}

export function renderSectorMinimap(ctx, sector, ship, expanded) {
  const size = expanded ? 300 : 206;
  const x = VIEWPORT.width - size - 18;
  const y = VIEWPORT.height - size - 16;
  drawPanel(ctx, x, y, size, size, 'rgba(116, 206, 255, 0.50)');

  const cx = x + size * 0.5;
  const cy = y + size * 0.54;
  const scale = (size * 0.42) / 1750;

  ctx.save();
  ctx.fillStyle = '#8ad8ff';
  ctx.font = '700 10.5px ui-monospace, SFMono-Regular, monospace';
  ctx.fillText(expanded ? 'TACTICAL SECTOR MAP [M]' : 'SECTOR RADAR [M]', x + 12, y + 18);

  // Orbital rings.
  ctx.strokeStyle = 'rgba(120, 196, 240, 0.20)';
  ctx.lineWidth = 1;
  for (let i = 0; i < sector.ringRadii.length; i += 1) {
    ctx.beginPath();
    ctx.arc(cx, cy, sector.ringRadii[i] * scale, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Central star.
  ctx.fillStyle = '#ffd166';
  ctx.beginPath();
  ctx.arc(cx, cy, 5, 0, Math.PI * 2);
  ctx.fill();

  // Sites & plotted route line.
  const target = sector.sites.find((s) => s.id === ship.targetId);
  if (target) {
    ctx.strokeStyle = 'rgba(96, 236, 255, 0.55)';
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(cx + ship.x * scale, cy + ship.y * scale);
    ctx.lineTo(cx + target.x * scale, cy + target.y * scale);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  for (let i = 0; i < sector.sites.length; i += 1) {
    const site = sector.sites[i];
    const sx = cx + site.x * scale;
    const sy = cy + site.y * scale;
    ctx.fillStyle = site.surveyed
      ? '#68f0b8'
      : site.kind === 'station'
        ? '#ffd166'
        : site.discovered
          ? '#66c8ff'
          : 'rgba(160, 190, 220, 0.35)';
    ctx.beginPath();
    ctx.arc(sx, sy, site.id === ship.targetId ? 4.4 : 3, 0, Math.PI * 2);
    ctx.fill();

    if (expanded && site.discovered) {
      ctx.fillStyle = '#d4ecff';
      ctx.font = '600 9px ui-sans-serif, system-ui, sans-serif';
      ctx.fillText(site.name, sx + 6, sy + 3);
    }
  }

  // Ship triangle marker.
  const shipX = cx + ship.x * scale;
  const shipY = cy + ship.y * scale;
  ctx.translate(shipX, shipY);
  ctx.rotate(ship.angle);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(6, 0);
  ctx.lineTo(-4, -3.8);
  ctx.lineTo(-4, 3.8);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

export function renderStartBriefing(ctx, seed) {
  const w = 640;
  const h = 440;
  const x = (VIEWPORT.width - w) * 0.5;
  const y = (VIEWPORT.height - h) * 0.5;
  drawPanel(ctx, x, y, w, h, 'rgba(92, 232, 255, 0.72)', 'rgba(6, 13, 27, 0.94)');

  ctx.save();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#7bf5e2';
  ctx.font = '700 13px ui-monospace, SFMono-Regular, monospace';
  ctx.fillText(`SECTOR SEED #${seed} · OFFLINE SURVEY EXPEDITION`, VIEWPORT.width * 0.5, y + 38);

  ctx.fillStyle = '#ffffff';
  ctx.font = '800 34px ui-sans-serif, system-ui, sans-serif';
  ctx.fillText('HELIOPAUSE: DEEP RIM SURVEY', VIEWPORT.width * 0.5, y + 78);

  ctx.fillStyle = '#c8e4ff';
  ctx.font = '500 14.5px ui-sans-serif, system-ui, sans-serif';
  ctx.fillText(
    'Pilot ISV Astrolabe-9 across 3 orbital rings, balance Δv Fuel & Pulsar Tide,',
    VIEWPORT.width * 0.5,
    y + 112,
  );
  ctx.fillText(
    'upgrade at Waystations, and attune 3 Precursor Obelisks to unlock the Astral Gate.',
    VIEWPORT.width * 0.5,
    y + 134,
  );

  // Controls guide box inside Start screen.
  drawPanel(ctx, x + 36, y + 158, w - 72, 180, 'rgba(255, 209, 102, 0.45)');
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd166';
  ctx.font = '700 12.5px ui-monospace, SFMono-Regular, monospace';
  ctx.fillText('FLIGHT & SURVEY CONTROLS', x + 56, y + 184);

  const lines = [
    ['[W / A / S / D] or Arrows', 'Main plasma thrust, RCS turn, retro-brake'],
    ['[SPACE]', 'Emit Harmonic Scan wave (reveals outer sites)'],
    ['[E]', 'Probe planet / Dock at Waystation / Open Gate'],
    ['[SHIFT]', 'Overdrive thruster boost (higher Δv burn)'],
    ['[MOUSE CLICK]', 'Click any planet/site to plot Δv & ETA course'],
    ['[M] / [V]', 'Expand Sector Map / Toggle procedural Web Audio'],
  ];
  for (let i = 0; i < lines.length; i += 1) {
    const ly = y + 210 + i * 21;
    ctx.fillStyle = '#7bf5e2';
    ctx.font = '700 12px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText(lines[i][0], x + 56, ly);
    ctx.fillStyle = '#e2f0ff';
    ctx.font = '500 12px ui-sans-serif, system-ui, sans-serif';
    ctx.fillText(lines[i][1], x + 266, ly);
  }

  // Launch CTA button.
  const btnW = 300;
  const btnH = 48;
  const btnX = (VIEWPORT.width - btnW) * 0.5;
  const btnY = y + h - 72;
  ctx.fillStyle = '#24b4a8';
  ctx.strokeStyle = '#9effef';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(btnX, btnY, btnW, btnH, 8);
  ctx.fill();
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#04121b';
  ctx.font = '800 15px ui-monospace, SFMono-Regular, monospace';
  ctx.fillText('[ ENTER / CLICK TO LAUNCH ]', VIEWPORT.width * 0.5, btnY + 30);
  ctx.restore();

  return [{ id: 'launch', x: btnX, y: btnY, w: btnW, h: btnH }];
}

export function renderWaystationModal(ctx, ship, station) {
  const w = 580;
  const h = 426;
  const x = (VIEWPORT.width - w) * 0.5;
  const y = 218;
  drawPanel(ctx, x, y, w, h, 'rgba(255, 209, 102, 0.78)', 'rgba(6, 13, 27, 0.94)');

  const hitboxes = [];
  ctx.save();
  ctx.fillStyle = '#ffd166';
  ctx.font = '800 20px ui-sans-serif, system-ui, sans-serif';
  ctx.fillText(`${station.name.toUpperCase()} — ORBITAL DRYDOCK`, x + 24, y + 36);

  ctx.fillStyle = '#cde6ff';
  ctx.font = '500 12px ui-monospace, SFMono-Regular, monospace';
  ctx.fillText(
    `CREDITS: ${ship.cargo.credits} CR  |  ALLOYS: ${ship.cargo.alloys}  |  ISOTOPES: ${ship.cargo.isotopes}  |  DATA: ${ship.cargo.data}`,
    x + 24,
    y + 60,
  );

  // Action buttons row: Refuel/Repair, Trade Data, Extract, Undock.
  const actions = [
    { id: 'refuel', label: '[F] Refuel' },
    { id: 'trade', label: `[T] Sell Data (+${ship.cargo.data * 3})` },
    { id: 'extract', label: '[X] Extract' },
    { id: 'undock', label: '[ESC] Undock' },
  ];
  for (let i = 0; i < actions.length; i += 1) {
    const bx = x + 24 + i * 135;
    const by = y + 76;
    const bw = 127;
    const bh = 32;
    ctx.fillStyle = i === 3 ? 'rgba(56, 152, 194, 0.45)' : 'rgba(22, 46, 78, 0.85)';
    ctx.strokeStyle = i === 0 ? '#ffd166' : '#7ac8ff';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect(bx, by, bw, bh, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#eef8ff';
    ctx.font = '700 11px ui-monospace, SFMono-Regular, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(actions[i].label, bx + bw * 0.5, by + 20);
    ctx.textAlign = 'left';
    hitboxes.push({ id: actions[i].id, x: bx, y: by, w: bw, h: bh });
  }

  // Upgrade rows 1..4.
  for (let i = 0; i < UPGRADE_CATALOG.length; i += 1) {
    const def = UPGRADE_CATALOG[i];
    const lvl = ship.upgrades[def.id];
    const cost = getUpgradeCost(def, lvl);
    const affordable = canAffordUpgrade(ship, def);
    const ry = y + 124 + i * 71;
    const rw = w - 48;
    const rh = 60;

    ctx.fillStyle = affordable ? 'rgba(20, 56, 72, 0.78)' : 'rgba(14, 24, 42, 0.78)';
    ctx.strokeStyle = lvl >= def.maxLevel ? '#68f0b8' : affordable ? '#58f0e0' : 'rgba(130, 170, 210, 0.30)';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.roundRect(x + 24, ry, rw, rh, 8);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = '700 14.5px ui-sans-serif, system-ui, sans-serif';
    ctx.fillText(`[${def.key}] ${def.name} — Tier ${lvl}/${def.maxLevel}`, x + 40, ry + 24);

    ctx.fillStyle = '#9dd8ff';
    ctx.font = '500 12px ui-sans-serif, system-ui, sans-serif';
    ctx.fillText(def.summary, x + 40, ry + 44);

    ctx.textAlign = 'right';
    ctx.fillStyle = lvl >= def.maxLevel ? '#68f0b8' : affordable ? '#ffe078' : '#8ea8c6';
    ctx.font = '700 11.5px ui-monospace, SFMono-Regular, monospace';
    const costText = lvl >= def.maxLevel
      ? 'MAXED'
      : `${cost.credits} CR · ${cost.alloys} AL · ${cost.isotopes} ISO`;
    ctx.fillText(costText, x + 24 + rw - 16, ry + 35);
    ctx.textAlign = 'left';

    hitboxes.push({ id: `upgrade-${i}`, x: x + 24, y: ry, w: rw, h: rh });
  }
  ctx.restore();
  return hitboxes;
}

export function renderEncounterModal(ctx, encounter) {
  const w = 560;
  const h = 340;
  const x = (VIEWPORT.width - w) * 0.5;
  const y = 230;
  drawPanel(ctx, x, y, w, h, 'rgba(84, 240, 224, 0.78)', 'rgba(6, 13, 27, 0.94)');

  const hitboxes = [];
  ctx.save();
  ctx.fillStyle = '#7bf5e2';
  ctx.font = '800 20px ui-sans-serif, system-ui, sans-serif';
  ctx.fillText(encounter.title.toUpperCase(), x + 28, y + 40);

  ctx.fillStyle = '#ffd684';
  ctx.font = '600 13px ui-sans-serif, system-ui, sans-serif';
  ctx.fillText(encounter.subtitle, x + 28, y + 66);

  ctx.fillStyle = '#dceeff';
  ctx.font = '500 13.5px ui-sans-serif, system-ui, sans-serif';
  ctx.fillText(encounter.prompt, x + 28, y + 96);

  for (let i = 0; i < encounter.options.length; i += 1) {
    const opt = encounter.options[i];
    const oy = y + 124 + i * 70;
    const ow = w - 56;
    const oh = 56;
    ctx.fillStyle = 'rgba(18, 44, 68, 0.85)';
    ctx.strokeStyle = 'rgba(104, 224, 248, 0.55)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect(x + 28, oy, ow, oh, 8);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = '700 14.5px ui-sans-serif, system-ui, sans-serif';
    ctx.fillText(`[${opt.key}] ${opt.label}`, x + 44, oy + 24);
    ctx.fillStyle = '#8ef5d8';
    ctx.font = '600 12px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText(opt.effectText, x + 44, oy + 44);
    hitboxes.push({ id: `choice-${i}`, x: x + 28, y: oy, w: ow, h: oh });
  }
  ctx.restore();
  return hitboxes;
}

export function renderMissionDebrief(ctx, ship, sector, events) {
  const w = 560;
  const h = 330;
  const x = (VIEWPORT.width - w) * 0.5;
  const y = (VIEWPORT.height - h) * 0.5;
  const won = events.outcome === 'gate-victory' || events.outcome === 'extracted';
  drawPanel(ctx, x, y, w, h, won ? '#68f0b8' : '#ff7c66');

  ctx.save();
  ctx.textAlign = 'center';
  ctx.fillStyle = won ? '#68f0b8' : '#ff8c78';
  ctx.font = '800 28px ui-sans-serif, system-ui, sans-serif';
  const heading = events.outcome === 'gate-victory'
    ? 'ASTRAL GATE CROSSED!'
    : events.outcome === 'extracted'
      ? 'SURVEY EXTRACTED'
      : events.outcome === 'hull-lost'
        ? 'HULL BREACH IN SECTOR'
        : events.outcome === 'fuel-stranded'
          ? 'ADRIFT — Δv DEPLETED'
          : 'PULSAR TIDE SURGED';
  ctx.fillText(heading, VIEWPORT.width * 0.5, y + 54);

  ctx.fillStyle = '#ffe078';
  ctx.font = '800 22px ui-monospace, SFMono-Regular, monospace';
  ctx.fillText(`FINAL EXPEDITION SCORE: ${events.score}`, VIEWPORT.width * 0.5, y + 102);

  const surveyed = sector.sites.filter((s) => s.surveyed).length;
  ctx.fillStyle = '#dceeff';
  ctx.font = '600 14px ui-sans-serif, system-ui, sans-serif';
  ctx.fillText(
    `Sites Surveyed: ${surveyed}/${sector.sites.length}  ·  Keys Attuned: ${ship.cargo.keys}/3  ·  Time: ${formatMissionClock(events.elapsed)}`,
    VIEWPORT.width * 0.5,
    y + 148,
  );
  ctx.fillText(
    `Cargo Returned: ${ship.cargo.alloys} Alloys · ${ship.cargo.isotopes} Isotopes · ${ship.cargo.credits} CR`,
    VIEWPORT.width * 0.5,
    y + 176,
  );

  const btnW = 250;
  const btnH = 44;
  const btnX = (VIEWPORT.width - btnW) * 0.5;
  const btnY = y + h - 76;
  ctx.fillStyle = '#24b4a8';
  ctx.beginPath();
  ctx.roundRect(btnX, btnY, btnW, btnH, 8);
  ctx.fill();

  ctx.fillStyle = '#04121b';
  ctx.font = '800 14px ui-monospace, SFMono-Regular, monospace';
  ctx.fillText('[R / CLICK] NEW EXPEDITION', VIEWPORT.width * 0.5, btnY + 28);
  ctx.restore();

  return [{ id: 'restart', x: btnX, y: btnY, w: btnW, h: btnH }];
}
