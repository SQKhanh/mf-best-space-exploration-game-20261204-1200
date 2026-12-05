// High-contrast tactical HUD, untruncated Survey Chronicle, left Start console, and Side Engineering Bay.

import { UPGRADE_CATALOG, canAffordUpgrade, getUpgradeCost } from './ship.js';
import { TIDE_LIMIT_SECONDS } from './events.js';
import { formatMissionClock } from './scanner.js';
import { getPulsarTideRadius } from './route-planner.js';

const SCREEN_W = 1280;
const SCREEN_H = 800;

function drawPanel(ctx, x, y, w, h, borderColor = 'rgba(104, 198, 255, 0.44)', fillColor = 'rgba(6, 13, 27, 0.88)') {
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

function drawMeterBar(ctx, x, y, w, h, ratio, fillColor) {
  const clamped = Math.max(0, Math.min(1, ratio));
  ctx.save();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.10)';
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

/** Return active HUD panel rectangles so world labels never overlap or clip behind UI boxes. */
export function getActiveHudRects(events, scanner) {
  if (events.screen === 'start') {
    return [{ x: 16, y: 36, w: 416, h: 728 }];
  }
  const rects = [
    { x: 12, y: 12, w: 342, h: 204 },
    { x: SCREEN_W - 362, y: 12, w: 350, h: 206 },
    { x: 12, y: SCREEN_H - 84, w: 626, h: 74 },
    { x: SCREEN_W - 228, y: SCREEN_H - 226, w: 216, h: 216 },
  ];
  if (scanner && scanner.banner) {
    rects.push({ x: (SCREEN_W - 430) * 0.5, y: 12, w: 430, h: 60 });
  }
  if (events.screen === 'end' && events.outcome === 'gate-victory') {
    rects.push({ x: 290, y: 644, w: 700, h: 142 });
  }
  return rects;
}

export function renderFlightHud(ctx, ship, sector, events, routeOptions, nearestSite) {
  // Top-Left Telemetry & Resources Card.
  drawPanel(ctx, 18, 16, 330, 152);
  ctx.save();
  ctx.fillStyle = '#8ad8ff';
  ctx.font = '700 12px ui-monospace, SFMono-Regular, monospace';
  ctx.fillText('ISV ASTROLABE-9 · TELEMETRY', 32, 37);

  ctx.fillStyle = '#e8f4ff';
  ctx.font = '600 12px ui-sans-serif, system-ui, sans-serif';
  ctx.fillText('Cryo-Fuel (Δv)', 32, 59);
  ctx.fillStyle = ship.fuel < 25 ? '#ff7c66' : '#58f0e0';
  ctx.font = '700 12px ui-monospace, SFMono-Regular, monospace';
  ctx.textAlign = 'right';
  ctx.fillText(`${ship.fuel.toFixed(1)} / ${ship.maxFuel}`, 334, 59);
  ctx.textAlign = 'left';
  drawMeterBar(ctx, 32, 65, 302, 8, ship.fuel / ship.maxFuel, ship.fuel < 25 ? '#ff6b57' : '#3ee6d0');

  ctx.fillStyle = '#e8f4ff';
  ctx.font = '600 12px ui-sans-serif, system-ui, sans-serif';
  ctx.fillText('Hull Integrity', 32, 91);
  ctx.fillStyle = ship.hull < 30 ? '#ff7c66' : '#7ac8ff';
  ctx.font = '700 12px ui-monospace, SFMono-Regular, monospace';
  ctx.textAlign = 'right';
  ctx.fillText(`${Math.round(ship.hull)} / ${ship.maxHull}%`, 334, 91);
  ctx.textAlign = 'left';
  drawMeterBar(ctx, 32, 97, 302, 8, ship.hull / ship.maxHull, ship.hull < 30 ? '#ff6b57' : '#5bb6ff');

  const resources = [
    { label: 'ALLOYS', val: ship.cargo.alloys, color: '#f4b966' },
    { label: 'ISOTOPES', val: ship.cargo.isotopes, color: '#64f0d8' },
    { label: 'DATA', val: ship.cargo.data, color: '#84c8ff' },
    { label: 'KEYS', val: `${ship.cargo.keys}/3`, color: '#ffe078' },
    { label: 'CREDITS', val: ship.cargo.credits, color: '#a8f29e' },
  ];
  for (let i = 0; i < resources.length; i += 1) {
    const rx = 32 + i * 61;
    ctx.fillStyle = 'rgba(170, 204, 236, 0.75)';
    ctx.font = '700 9.5px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText(resources[i].label, rx, 126);
    ctx.fillStyle = resources[i].color;
    ctx.font = '700 14px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText(String(resources[i].val), rx, 145);
  }

  const remain = Math.max(0, TIDE_LIMIT_SECONDS - events.elapsed);
  drawPanel(ctx, 18, 176, 330, 34, 'rgba(244, 193, 94, 0.45)');
  ctx.fillStyle = '#ffd684';
  ctx.font = '700 11.5px ui-monospace, SFMono-Regular, monospace';
  ctx.fillText(`SOL ${formatMissionClock(events.elapsed)} · TIDE -${formatMissionClock(remain)}`, 32, 197);
  const surveyed = sector.sites.filter((s) => s.surveyed).length;
  ctx.textAlign = 'right';
  ctx.fillStyle = '#cde8ff';
  ctx.fillText(`SITES ${surveyed}/${sector.sites.length}`, 334, 197);
  ctx.restore();

  // Bottom-Left Controls & Active Target Strip (hidden on Victory Ribbon so nothing overlaps).
  const buttons = [];
  if (events.screen === 'end' && events.outcome === 'gate-victory') {
    return buttons;
  }
  const barY = SCREEN_H - 76;
  drawPanel(ctx, 18, barY, 610, 60);
  ctx.save();
  const activeOpt = routeOptions ? (ship.routeMode === 'fast' ? routeOptions.fast : routeOptions.safe) : null;
  let statusLine = 'CLICK ANY SITE TO PLOT TRANSFER COURSE';
  if (nearestSite) {
    const landHint = nearestSite.landable ? ' · [L] DEPLOY ROVER' : '';
    const actionWord = nearestSite.kind === 'station'
      ? 'DOCK'
      : nearestSite.kind === 'gate'
        ? 'OPEN GATE'
        : nearestSite.surveyed
          ? 'SURVEYED ✓'
          : 'PROBE';
    statusLine = nearestSite.surveyed && !nearestSite.landable
      ? `${nearestSite.name.toUpperCase()} — SITE SURVEYED ✓`
      : `ORBIT: ${nearestSite.name.toUpperCase()} — [E] ${actionWord}${landHint}`;
  } else if (ship.scooping) {
    statusLine = 'SOLAR CORONA SCOOPING ACTIVE (+7.5 Δv/s)';
  } else if (routeOptions && activeOpt) {
    statusLine = `${activeOpt.label}: ${routeOptions.targetName} (-${activeOpt.deltaV} Δv · ${activeOpt.etaSeconds}s)`;
  }

  ctx.fillStyle = nearestSite ? '#ffe078' : ship.scooping ? '#ffd166' : '#bce6ff';
  ctx.font = '700 11.5px ui-monospace, SFMono-Regular, monospace';
  ctx.fillText(statusLine, 32, barY + 21);

  const pills = [
    { id: 'scan', label: '[SPACE] SCAN' },
    { id: 'interact', label: nearestSite?.kind === 'station' ? '[E] DOCK' : '[E] PROBE' },
    { id: 'rover', label: '[L] ROVER', lit: Boolean(nearestSite?.landable) },
    { id: 'map', label: '[M] CHART' },
    { id: 'route', label: `[TAB] ${ship.routeMode === 'fast' ? 'SHORTCUT' : 'SAFE'}` },
    { id: 'audio', label: '[V] AUDIO' },
  ];
  let px = 32;
  for (let i = 0; i < pills.length; i += 1) {
    const p = pills[i];
    ctx.font = '700 10px ui-monospace, SFMono-Regular, monospace';
    const pw = ctx.measureText(p.label).width + 14;
    const py = barY + 31;
    const ph = 21;
    const highlight = p.lit || (p.id === 'interact' && nearestSite && !nearestSite.surveyed) || p.id === 'scan';
    ctx.fillStyle = highlight ? 'rgba(40, 122, 166, 0.58)' : 'rgba(20, 44, 78, 0.68)';
    ctx.strokeStyle = p.lit ? '#68f0b8' : p.id === 'interact' && nearestSite ? '#ffd166' : 'rgba(116, 200, 255, 0.45)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(px, py, pw, ph, 5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#eef7ff';
    ctx.fillText(p.label, px + 7, py + 14);
    buttons.push({ id: p.id, x: px, y: py, w: pw, h: ph });
    px += pw + 6;
  }
  ctx.restore();

  return buttons;
}

export function renderSurveyChronicle(ctx, scanner) {
  const x = SCREEN_W - 356;
  const y = 16;
  const w = 338;
  const shown = scanner.chronicle.slice(0, 4);
  const h = 44 + shown.length * 38;

  drawPanel(ctx, x, y, w, h, 'rgba(90, 228, 212, 0.45)');
  ctx.save();
  ctx.fillStyle = '#7bf5e2';
  ctx.font = '700 12px ui-monospace, SFMono-Regular, monospace';
  ctx.fillText('SURVEY CHRONICLE · LOG', x + 14, y + 23);

  for (let i = 0; i < shown.length; i += 1) {
    const entry = shown[i];
    const ey = y + 40 + i * 38;
    ctx.fillStyle = i === 0 ? '#ffd87a' : '#8ed6ff';
    ctx.font = '700 10.5px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText(`[${entry.sol}] ${entry.title}`, x + 14, ey + 10);

    ctx.fillStyle = '#d4e8fa';
    ctx.font = '500 10.5px ui-sans-serif, system-ui, sans-serif';
    ctx.fillText(entry.detail, x + 14, ey + 26);
  }
  ctx.restore();

  if (scanner.banner) {
    const bw = 416;
    const bx = (SCREEN_W - bw) * 0.5;
    const by = 16;
    drawPanel(ctx, bx, by, bw, 54, '#ffd166');
    ctx.save();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffe082';
    ctx.font = '700 12.5px ui-sans-serif, system-ui, sans-serif';
    ctx.fillText(scanner.banner.title.toUpperCase(), SCREEN_W * 0.5, by + 22);
    ctx.fillStyle = '#e8f6ff';
    ctx.font = '500 11.5px ui-sans-serif, system-ui, sans-serif';
    ctx.fillText(scanner.banner.detail, SCREEN_W * 0.5, by + 40);
    ctx.restore();
  }
}

export function renderSectorMinimap(ctx, sector, ship, events) {
  const size = 206;
  const x = SCREEN_W - size - 18;
  const y = SCREEN_H - size - 16;
  drawPanel(ctx, x, y, size, size, 'rgba(116, 206, 255, 0.50)');

  const cx = x + size * 0.5;
  const cy = y + size * 0.54;
  const scale = (size * 0.41) / 1750;

  ctx.save();
  ctx.fillStyle = '#8ad8ff';
  ctx.font = '700 10.5px ui-monospace, SFMono-Regular, monospace';
  ctx.fillText('SECTOR RADAR [M]', x + 12, y + 18);

  // Pulsar Tide wavefront ring on minimap.
  const tideR = getPulsarTideRadius(events) * scale;
  ctx.strokeStyle = 'rgba(255, 107, 114, 0.58)';
  ctx.lineWidth = 1.3;
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.arc(cx, cy, Math.max(10, tideR), 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.strokeStyle = 'rgba(120, 196, 240, 0.22)';
  ctx.lineWidth = 1;
  for (let i = 0; i < sector.ringRadii.length; i += 1) {
    ctx.beginPath();
    ctx.arc(cx, cy, sector.ringRadii[i] * scale, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.fillStyle = '#ffd166';
  ctx.beginPath();
  ctx.arc(cx, cy, 4.8, 0, Math.PI * 2);
  ctx.fill();

  const target = sector.sites.find((s) => s.id === ship.targetId);
  if (target) {
    ctx.strokeStyle = ship.routeMode === 'fast' ? 'rgba(255, 176, 92, 0.7)' : 'rgba(96, 236, 255, 0.65)';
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
    ctx.arc(sx, sy, site.id === ship.targetId ? 4.2 : 2.8, 0, Math.PI * 2);
    ctx.fill();
  }

  const shipX = cx + ship.x * scale;
  const shipY = cy + ship.y * scale;
  ctx.translate(shipX, shipY);
  ctx.rotate(ship.angle);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(6, 0);
  ctx.lineTo(-4, -3.6);
  ctx.lineTo(-4, 3.6);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/** Sleek left-docked Start Console leaving the right 830px orbital panorama unobstructed. */
export function renderStartConsole(ctx, seed) {
  const x = 22;
  const y = 40;
  const w = 404;
  const h = 720;
  drawPanel(ctx, x, y, w, h, 'rgba(92, 232, 255, 0.72)', 'rgba(6, 13, 27, 0.90)');

  ctx.save();
  ctx.fillStyle = '#7bf5e2';
  ctx.font = '700 11.5px ui-monospace, SFMono-Regular, monospace';
  ctx.fillText(`SECTOR #${seed} · DEEP RIM EXPEDITION`, x + 26, y + 38);

  ctx.fillStyle = '#ffffff';
  ctx.font = '800 30px ui-sans-serif, system-ui, sans-serif';
  ctx.fillText('HELIOPAUSE', x + 26, y + 78);
  ctx.fillStyle = '#ffd166';
  ctx.font = '700 18px ui-sans-serif, system-ui, sans-serif';
  ctx.fillText('DEEP RIM SURVEY', x + 26, y + 104);

  ctx.fillStyle = '#cce4ff';
  ctx.font = '500 13.5px ui-sans-serif, system-ui, sans-serif';
  const brief = [
    'Pilot ISV Astrolabe-9 across 3 orbital rings,',
    'deploy your 6-wheel Rover onto alien moons,',
    'balance Δv Fuel against the Pulsar Tide,',
    'and attune 3 Obelisks to wake the Astral Gate.',
  ];
  for (let i = 0; i < brief.length; i += 1) {
    ctx.fillText(brief[i], x + 26, y + 144 + i * 21);
  }

  drawPanel(ctx, x + 22, y + 242, w - 44, 344, 'rgba(255, 209, 102, 0.45)', 'rgba(9, 19, 38, 0.85)');
  ctx.fillStyle = '#ffd166';
  ctx.font = '700 12px ui-monospace, SFMono-Regular, monospace';
  ctx.fillText('CONTROLS & SYSTEMS', x + 38, y + 270);

  const controls = [
    ['[W A S D] / Arrows', 'Main thrust, RCS turn, brake'],
    ['[SPACE]', 'Harmonic scan / Rover seismic'],
    ['[E]', 'Probe site / Laser drill / Gate'],
    ['[L]', 'Deploy / Ascend Surface Rover'],
    ['[M]', 'Tactical Holo-Starchart'],
    ['[TAB]', 'Safe Slingshot vs Ion Shortcut'],
    ['[SHIFT] / [V]', 'Overdrive Boost / Web Audio'],
    ['[CLICK]', 'Click any planet to plot Δv'],
  ];
  for (let i = 0; i < controls.length; i += 1) {
    const cy = y + 302 + i * 33;
    ctx.fillStyle = '#7bf5e2';
    ctx.font = '700 11.5px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText(controls[i][0], x + 38, cy);
    ctx.fillStyle = '#e2f0ff';
    ctx.font = '500 12px ui-sans-serif, system-ui, sans-serif';
    ctx.fillText(controls[i][1], x + 178, cy);
  }

  const btnX = x + 26;
  const btnY = y + h - 78;
  const btnW = w - 52;
  const btnH = 50;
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
  ctx.fillText('[ ENTER / CLICK TO LAUNCH ]', btnX + btnW * 0.5, btnY + 31);
  ctx.restore();

  return [{ id: 'launch', x: btnX, y: btnY, w: btnW, h: btnH }];
}

/** Right-side Engineering Bay docked beside the Holo-Starchart without hiding space! */
export function renderSideEngineeringBay(ctx, ship, station) {
  const x = 928;
  const y = 16;
  const w = 334;
  const h = 768;
  drawPanel(ctx, x, y, w, h, 'rgba(255, 209, 102, 0.78)', 'rgba(6, 13, 27, 0.94)');

  const hitboxes = [];
  ctx.save();
  ctx.fillStyle = '#ffd166';
  ctx.font = '800 16px ui-sans-serif, system-ui, sans-serif';
  ctx.fillText(station.name.toUpperCase(), x + 18, y + 34);
  ctx.fillStyle = '#9dd8ff';
  ctx.font = '700 11px ui-monospace, SFMono-Regular, monospace';
  ctx.fillText('ORBITAL DRYDOCK & UPGRADES', x + 18, y + 54);

  // Resource summary grid.
  ctx.fillStyle = '#e8f5ff';
  ctx.font = '700 11.5px ui-monospace, SFMono-Regular, monospace';
  ctx.fillText(`FUEL ${ship.fuel.toFixed(0)}/${ship.maxFuel} Δv   HULL ${Math.round(ship.hull)}%`, x + 18, y + 82);
  ctx.fillStyle = '#ffe078';
  ctx.fillText(
    `${ship.cargo.credits} CR · ${ship.cargo.alloys} AL · ${ship.cargo.isotopes} ISO · ${ship.cargo.keys}/3 KEYS`,
    x + 18,
    y + 102,
  );

  const actions = [
    { id: 'refuel', label: '[F] Refuel & Hull' },
    { id: 'trade', label: `[T] Sell Data (+${ship.cargo.data * 3})` },
    { id: 'extract', label: '[X] Extract Run' },
    { id: 'undock', label: '[ESC] Undock' },
  ];
  for (let i = 0; i < actions.length; i += 1) {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const bx = x + 18 + col * 151;
    const by = y + 120 + row * 40;
    const bw = 143;
    const bh = 32;
    ctx.fillStyle = i === 3 ? 'rgba(56, 152, 194, 0.45)' : 'rgba(20, 44, 76, 0.88)';
    ctx.strokeStyle = i === 0 ? '#ffd166' : '#7ac8ff';
    ctx.lineWidth = 1.3;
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

  ctx.fillStyle = '#7bf5e2';
  ctx.font = '700 11.5px ui-monospace, SFMono-Regular, monospace';
  ctx.fillText('SYSTEM UPGRADES [1–4]', x + 18, y + 224);

  for (let i = 0; i < UPGRADE_CATALOG.length; i += 1) {
    const def = UPGRADE_CATALOG[i];
    const lvl = ship.upgrades[def.id];
    const cost = getUpgradeCost(def, lvl);
    const affordable = canAffordUpgrade(ship, def);
    const ry = y + 238 + i * 116;
    const rw = w - 36;
    const rh = 102;

    ctx.fillStyle = affordable ? 'rgba(18, 54, 72, 0.82)' : 'rgba(12, 22, 40, 0.82)';
    ctx.strokeStyle = lvl >= def.maxLevel ? '#68f0b8' : affordable ? '#58f0e0' : 'rgba(130, 170, 210, 0.30)';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.roundRect(x + 18, ry, rw, rh, 8);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = '700 14px ui-sans-serif, system-ui, sans-serif';
    ctx.fillText(`[${def.key}] ${def.name}`, x + 30, ry + 26);

    ctx.textAlign = 'right';
    ctx.fillStyle = lvl >= def.maxLevel ? '#68f0b8' : '#7bf5e2';
    ctx.font = '700 12px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText(`Lv.${lvl}/${def.maxLevel}`, x + 18 + rw - 12, ry + 26);
    ctx.textAlign = 'left';

    ctx.fillStyle = '#b4dcff';
    ctx.font = '500 12px ui-sans-serif, system-ui, sans-serif';
    ctx.fillText(def.summary, x + 30, ry + 52);

    ctx.fillStyle = lvl >= def.maxLevel ? '#68f0b8' : affordable ? '#ffe078' : '#8ea8c6';
    ctx.font = '700 11.5px ui-monospace, SFMono-Regular, monospace';
    const costText = lvl >= def.maxLevel
      ? 'INSTALLED MAX'
      : `COST: ${cost.credits} CR · ${cost.alloys} AL · ${cost.isotopes} ISO`;
    ctx.fillText(costText, x + 30, ry + 80);

    hitboxes.push({ id: `upgrade-${i}`, x: x + 18, y: ry, w: rw, h: rh });
  }
  ctx.restore();
  return hitboxes;
}

/** Compact bottom-center Tactical Comms card leaving center space completely visible. */
export function renderEncounterModal(ctx, encounter) {
  const w = 520;
  const h = 216;
  const x = (SCREEN_W - w) * 0.5;
  const y = SCREEN_H - h - 18;
  drawPanel(ctx, x, y, w, h, 'rgba(84, 240, 224, 0.78)', 'rgba(6, 13, 27, 0.94)');

  const hitboxes = [];
  ctx.save();
  ctx.fillStyle = '#7bf5e2';
  ctx.font = '800 15px ui-sans-serif, system-ui, sans-serif';
  ctx.fillText(encounter.title.toUpperCase(), x + 20, y + 28);

  ctx.fillStyle = '#dceeff';
  ctx.font = '500 12px ui-sans-serif, system-ui, sans-serif';
  ctx.fillText(encounter.prompt, x + 20, y + 48);

  for (let i = 0; i < encounter.options.length; i += 1) {
    const opt = encounter.options[i];
    const oy = y + 60 + i * 48;
    const ow = w - 40;
    const oh = 40;
    ctx.fillStyle = 'rgba(18, 44, 68, 0.88)';
    ctx.strokeStyle = 'rgba(104, 224, 248, 0.55)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(x + 20, oy, ow, oh, 6);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = '700 12.5px ui-sans-serif, system-ui, sans-serif';
    ctx.fillText(`[${opt.key}] ${opt.label}`, x + 32, oy + 17);
    ctx.fillStyle = '#8ef5d8';
    ctx.font = '600 11px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText(opt.effectText, x + 32, oy + 33);
    hitboxes.push({ id: `choice-${i}`, x: x + 20, y: oy, w: ow, h: oh });
  }
  ctx.restore();
  return hitboxes;
}

export function renderMissionDebrief(ctx, ship, sector, events) {
  const won = events.outcome === 'gate-victory' || events.outcome === 'extracted';
  const surveyed = sector.sites.filter((s) => s.surveyed).length;

  // For Astral Gate victory, dock a sleek bottom Triumph Ribbon so the glowing Gate shines unobstructed!
  if (events.outcome === 'gate-victory') {
    const w = 680;
    const h = 132;
    const x = (SCREEN_W - w) * 0.5;
    const y = SCREEN_H - h - 18;
    drawPanel(ctx, x, y, w, h, '#68f0b8', 'rgba(6, 13, 27, 0.90)');

    ctx.save();
    ctx.fillStyle = '#68f0b8';
    ctx.font = '800 22px ui-sans-serif, system-ui, sans-serif';
    ctx.fillText('ASTRAL GATE AWAKENED — CORRIDOR OPEN!', x + 24, y + 36);

    ctx.fillStyle = '#ffe078';
    ctx.font = '800 16px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText(
      `SCORE ${events.score}  ·  SITES ${surveyed}/${sector.sites.length}  ·  KEYS ${ship.cargo.keys}/3  ·  SOL ${formatMissionClock(events.elapsed)}`,
      x + 24,
      y + 66,
    );

    ctx.fillStyle = '#cde8ff';
    ctx.font = '600 12.5px ui-sans-serif, system-ui, sans-serif';
    ctx.fillText(
      `Alloys ${ship.cargo.alloys} · Isotopes ${ship.cargo.isotopes} · Survey Data ${ship.cargo.data} · Credits ${ship.cargo.credits} CR`,
      x + 24,
      y + 92,
    );

    const btnW = 210;
    const btnH = 38;
    const btnX = x + w - btnW - 22;
    const btnY = y + h - 50;
    ctx.fillStyle = '#24b4a8';
    ctx.beginPath();
    ctx.roundRect(btnX, btnY, btnW, btnH, 7);
    ctx.fill();
    ctx.fillStyle = '#04121b';
    ctx.font = '800 12.5px ui-monospace, SFMono-Regular, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('[R / CLICK] NEW RUN', btnX + btnW * 0.5, btnY + 24);
    ctx.restore();
    return [{ id: 'restart', x: btnX, y: btnY, w: btnW, h: btnH }];
  }

  const w = 520;
  const h = 290;
  const x = (SCREEN_W - w) * 0.5;
  const y = (SCREEN_H - h) * 0.5;
  drawPanel(ctx, x, y, w, h, won ? '#68f0b8' : '#ff7c66');

  ctx.save();
  ctx.textAlign = 'center';
  ctx.fillStyle = won ? '#68f0b8' : '#ff8c78';
  ctx.font = '800 24px ui-sans-serif, system-ui, sans-serif';
  const heading = events.outcome === 'extracted'
    ? 'SURVEY EXTRACTED'
    : events.outcome === 'hull-lost'
      ? 'HULL BREACH IN SECTOR'
      : events.outcome === 'fuel-stranded'
        ? 'ADRIFT — Δv DEPLETED'
        : 'PULSAR TIDE SURGED';
  ctx.fillText(heading, SCREEN_W * 0.5, y + 48);

  ctx.fillStyle = '#ffe078';
  ctx.font = '800 20px ui-monospace, SFMono-Regular, monospace';
  ctx.fillText(`EXPEDITION SCORE: ${events.score}`, SCREEN_W * 0.5, y + 92);

  ctx.fillStyle = '#dceeff';
  ctx.font = '600 13.5px ui-sans-serif, system-ui, sans-serif';
  ctx.fillText(
    `Sites ${surveyed}/${sector.sites.length} · Keys ${ship.cargo.keys}/3 · SOL ${formatMissionClock(events.elapsed)}`,
    SCREEN_W * 0.5,
    y + 136,
  );
  ctx.fillText(
    `${ship.cargo.alloys} Alloys · ${ship.cargo.isotopes} Isotopes · ${ship.cargo.credits} CR`,
    SCREEN_W * 0.5,
    y + 164,
  );

  const btnW = 240;
  const btnH = 42;
  const btnX = (SCREEN_W - btnW) * 0.5;
  const btnY = y + h - 68;
  ctx.fillStyle = '#24b4a8';
  ctx.beginPath();
  ctx.roundRect(btnX, btnY, btnW, btnH, 8);
  ctx.fill();
  ctx.fillStyle = '#04121b';
  ctx.font = '800 13.5px ui-monospace, SFMono-Regular, monospace';
  ctx.fillText('[R / CLICK] NEW EXPEDITION', SCREEN_W * 0.5, btnY + 27);
  ctx.restore();
  return [{ id: 'restart', x: btnX, y: btnY, w: btnW, h: btnH }];
}
