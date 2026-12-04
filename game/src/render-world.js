// Multi-layer HTML5 Canvas renderer for the star sector, planets, stations, scan echoes, and ship.

export const VIEWPORT = { width: 1280, height: 800 };

function worldToScreen(wx, wy, cam) {
  return {
    x: VIEWPORT.width * 0.5 + (wx - cam.x) * cam.zoom,
    y: VIEWPORT.height * 0.5 + (wy - cam.y) * cam.zoom,
  };
}

export function renderDeepSpaceBackdrop(ctx, sector, cam, time) {
  const grad = ctx.createRadialGradient(
    VIEWPORT.width * 0.5,
    VIEWPORT.height * 0.48,
    40,
    VIEWPORT.width * 0.5,
    VIEWPORT.height * 0.5,
    920,
  );
  grad.addColorStop(0, '#0c1c36');
  grad.addColorStop(0.55, '#061022');
  grad.addColorStop(1, '#02050d');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEWPORT.width, VIEWPORT.height);

  // Soft cosmic dust nebulae.
  for (let i = 0; i < sector.backdrop.nebulae.length; i += 1) {
    const neb = sector.backdrop.nebulae[i];
    const sx = VIEWPORT.width * 0.5 + (neb.x - cam.x * 0.45) * cam.zoom;
    const sy = VIEWPORT.height * 0.5 + (neb.y - cam.y * 0.45) * cam.zoom;
    const sr = neb.radius * cam.zoom;
    if (sx + sr < -40 || sx - sr > VIEWPORT.width + 40 || sy + sr < -40 || sy - sr > VIEWPORT.height + 40) {
      continue;
    }
    const nGrad = ctx.createRadialGradient(sx, sy, 0, sx, sy, sr);
    nGrad.addColorStop(0, neb.color);
    nGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = nGrad;
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, Math.PI * 2);
    ctx.fill();
  }

  // Parallax starfield.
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
  }
  ctx.globalAlpha = 1;

  // Cartographic orbital rings & sector labels.
  const starPos = worldToScreen(0, 0, cam);
  const ringLabels = ['INNER SHOALS', 'VELA DRIFT', 'HELIOPAUSE RIM'];
  for (let i = 0; i < sector.ringRadii.length; i += 1) {
    const r = sector.ringRadii[i] * cam.zoom;
    ctx.save();
    ctx.strokeStyle = 'rgba(116, 186, 232, 0.14)';
    ctx.lineWidth = 1.1;
    ctx.setLineDash([7, 9]);
    ctx.beginPath();
    ctx.arc(starPos.x, starPos.y, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = 'rgba(148, 206, 242, 0.34)';
    ctx.font = '600 11px ui-monospace, SFMono-Regular, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(ringLabels[i], starPos.x, starPos.y - r + 15);
    ctx.restore();
  }

  // Hazard pockets (ion storms & dust shoals).
  for (let i = 0; i < sector.hazards.length; i += 1) {
    const hz = sector.hazards[i];
    const pos = worldToScreen(hz.x, hz.y, cam);
    const r = hz.radius * cam.zoom;
    if (pos.x + r < -20 || pos.x - r > VIEWPORT.width + 20 || pos.y + r < -20 || pos.y - r > VIEWPORT.height + 20) {
      continue;
    }
    const hGrad = ctx.createRadialGradient(pos.x, pos.y, r * 0.1, pos.x, pos.y, r);
    if (hz.kind === 'ion-storm') {
      hGrad.addColorStop(0, 'rgba(64, 212, 235, 0.22)');
      hGrad.addColorStop(0.7, 'rgba(34, 130, 178, 0.11)');
      hGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    } else {
      hGrad.addColorStop(0, 'rgba(196, 138, 66, 0.18)');
      hGrad.addColorStop(0.7, 'rgba(128, 86, 44, 0.08)');
      hGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    }
    ctx.fillStyle = hGrad;
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = hz.kind === 'ion-storm' ? 'rgba(104, 228, 248, 0.24)' : 'rgba(220, 166, 94, 0.20)';
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 6]);
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, r * 0.88, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }
}

function drawCentralStar(ctx, star, cam, time) {
  const pos = worldToScreen(star.x, star.y, cam);
  const coreR = star.radius * cam.zoom;
  const scoopR = star.scoopRadius * cam.zoom;

  // Solar scoop harvest ring.
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 206, 102, 0.25)';
  ctx.lineWidth = 1.25;
  ctx.setLineDash([5, 6]);
  ctx.beginPath();
  ctx.arc(pos.x, pos.y, scoopR, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Outer corona glow.
  const corona = ctx.createRadialGradient(pos.x, pos.y, coreR * 0.4, pos.x, pos.y, scoopR * 1.12);
  corona.addColorStop(0, 'rgba(255, 246, 206, 0.98)');
  corona.addColorStop(0.32, 'rgba(255, 194, 78, 0.65)');
  corona.addColorStop(0.62, 'rgba(244, 118, 36, 0.16)');
  corona.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = corona;
  ctx.beginPath();
  ctx.arc(pos.x, pos.y, scoopR * 1.12, 0, Math.PI * 2);
  ctx.fill();

  // Animated solar flare rays.
  const flarePulse = 1 + Math.sin(time * 2.4) * 0.04;
  const sphere = ctx.createRadialGradient(
    pos.x - coreR * 0.22,
    pos.y - coreR * 0.22,
    coreR * 0.12,
    pos.x,
    pos.y,
    coreR * flarePulse,
  );
  sphere.addColorStop(0, '#fffdf0');
  sphere.addColorStop(0.65, '#ffcf5c');
  sphere.addColorStop(1, '#f07b22');
  ctx.fillStyle = sphere;
  ctx.beginPath();
  ctx.arc(pos.x, pos.y, coreR * flarePulse, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = 'rgba(255, 224, 150, 0.85)';
  ctx.font = '700 12px ui-sans-serif, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('HELIOS-A · SOLAR SCOOP', pos.x, pos.y + coreR + 20);
  ctx.restore();
}

function drawPlanetSphere(ctx, x, y, r, site, starDirX, starDirY) {
  // Atmospheric halo.
  const halo = ctx.createRadialGradient(x, y, r * 0.6, x, y, r * 1.65);
  halo.addColorStop(0, site.palette.glow);
  halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(x, y, r * 1.65, 0, Math.PI * 2);
  ctx.fill();

  // Back ring half if ringed.
  if (site.hasRings) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(site.ringTilt);
    ctx.strokeStyle = site.palette.ring || '#8ce2ff';
    ctx.lineWidth = Math.max(3, r * 0.16);
    ctx.globalAlpha = 0.45;
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 2.05, r * 0.56, 0, Math.PI, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Main planet body with star-facing lit side.
  const litX = x + starDirX * r * 0.36;
  const litY = y + starDirY * r * 0.36;
  const bodyGrad = ctx.createRadialGradient(litX, litY, r * 0.14, x, y, r * 1.05);
  bodyGrad.addColorStop(0, site.palette.rim);
  bodyGrad.addColorStop(0.58, site.palette.core);
  bodyGrad.addColorStop(1, '#09111f');

  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = bodyGrad;
  ctx.fill();
  ctx.clip();

  // Biome surface detail inside clipped sphere.
  if (site.biome === 'cryo-ringed' || site.biome === 'comet') {
    ctx.strokeStyle = 'rgba(218, 248, 255, 0.25)';
    ctx.lineWidth = Math.max(2, r * 0.12);
    for (let b = -2; b <= 2; b += 1) {
      ctx.beginPath();
      ctx.moveTo(x - r, y + b * r * 0.26);
      ctx.quadraticCurveTo(x, y + b * r * 0.22 + 5, x + r, y + b * r * 0.26);
      ctx.stroke();
    }
  } else if (site.biome === 'volcanic') {
    ctx.strokeStyle = site.palette.fissure || '#ffd166';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x - r * 0.65, y - r * 0.2);
    ctx.lineTo(x - r * 0.1, y + r * 0.12);
    ctx.lineTo(x + r * 0.52, y - r * 0.18);
    ctx.moveTo(x - r * 0.2, y + r * 0.5);
    ctx.lineTo(x + r * 0.24, y + r * 0.1);
    ctx.stroke();
  } else if (site.biome === 'oceanic') {
    ctx.fillStyle = 'rgba(130, 224, 152, 0.45)';
    ctx.beginPath();
    ctx.ellipse(x - r * 0.22, y - r * 0.12, r * 0.36, r * 0.22, 0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(x + r * 0.28, y + r * 0.25, r * 0.28, r * 0.16, -0.3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Front ring half.
  if (site.hasRings) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(site.ringTilt);
    ctx.strokeStyle = site.palette.ring || '#8ce2ff';
    ctx.lineWidth = Math.max(3, r * 0.18);
    ctx.globalAlpha = 0.85;
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 2.05, r * 0.56, 0, 0, Math.PI);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.38)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.72, r * 0.44, 0, 0, Math.PI);
    ctx.stroke();
    ctx.restore();
  }
}

function drawWaystation(ctx, x, y, r, site, time) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(site.rotation);

  const glow = ctx.createRadialGradient(0, 0, r * 0.2, 0, 0, r * 1.8);
  glow.addColorStop(0, site.palette.glow);
  glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, r * 1.8, 0, Math.PI * 2);
  ctx.fill();

  // Cross solar wings.
  ctx.fillStyle = '#294c7a';
  ctx.strokeStyle = '#70c4ff';
  ctx.lineWidth = 1.2;
  ctx.fillRect(-r * 1.45, -4, r * 2.9, 8);
  ctx.strokeRect(-r * 1.45, -4, r * 2.9, 8);
  ctx.fillRect(-4, -r * 1.45, 8, r * 2.9);
  ctx.strokeRect(-4, -r * 1.45, 8, r * 2.9);

  // Octagonal docking ring.
  ctx.strokeStyle = site.palette.rim;
  ctx.lineWidth = 3;
  ctx.beginPath();
  for (let i = 0; i < 8; i += 1) {
    const ang = (i / 8) * Math.PI * 2;
    const px = Math.cos(ang) * r * 0.82;
    const py = Math.sin(ang) * r * 0.82;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = '#1b2b42';
  ctx.fill();
  ctx.stroke();

  // Blinking docking beacon.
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
    ctx.lineWidth = 2.2;
    ctx.fillStyle = '#0e3642';
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.95);
    ctx.lineTo(r * 0.65, 0);
    ctx.lineTo(0, r * 0.95);
    ctx.lineTo(-r * 0.65, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#9effef';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.24, 0, Math.PI * 2);
    ctx.fill();
  } else if (site.biome === 'gate') {
    ctx.rotate(time * 0.25);
    ctx.strokeStyle = '#ffd166';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.92, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = '#58f0e0';
    ctx.lineWidth = 2.4;
    ctx.setLineDash([12, 8]);
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.24, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    const core = ctx.createRadialGradient(0, 0, 2, 0, 0, r * 0.72);
    core.addColorStop(0, '#fffbe0');
    core.addColorStop(0.5, 'rgba(84, 240, 224, 0.75)');
    core.addColorStop(1, 'rgba(24, 80, 120, 0)');
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.72, 0, Math.PI * 2);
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
    // Derelict survey ship wreck.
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

export function renderCelestialSystem(ctx, sector, ship, cam, time) {
  drawCentralStar(ctx, sector.star, cam, time);

  for (let i = 0; i < sector.sites.length; i += 1) {
    const site = sector.sites[i];
    const pos = worldToScreen(site.x, site.y, cam);
    const r = site.radius * cam.zoom;
    if (pos.x + r * 3 < -40 || pos.x - r * 3 > VIEWPORT.width + 40 || pos.y + r * 3 < -40 || pos.y - r * 3 > VIEWPORT.height + 40) {
      continue;
    }

    const toStarDist = Math.max(1, Math.hypot(site.x, site.y));
    const starDirX = -site.x / toStarDist;
    const starDirY = -site.y / toStarDist;

    if (site.biome === 'waystation') {
      drawWaystation(ctx, pos.x, pos.y, r, site, time);
    } else if (site.biome === 'obelisk' || site.biome === 'gate' || site.biome === 'crystal' || site.biome === 'derelict') {
      drawSpecialSite(ctx, pos.x, pos.y, r, site, time);
    } else {
      drawPlanetSphere(ctx, pos.x, pos.y, r, site, starDirX, starDirY);
    }

    // Answering radar echo ripple when pinged.
    if (site.echoTimer > 0) {
      const progress = 1 - (site.echoTimer % 1.4) / 1.4;
      const echoR = r * (1.2 + progress * 1.45);
      ctx.save();
      ctx.strokeStyle = site.echoColor;
      ctx.globalAlpha = Math.max(0.15, (1 - progress) * 0.85);
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, echoR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Target selection bracket.
    const isTarget = ship.targetId === site.id;
    if (isTarget) {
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

    // Site nameplate + surveyed status dot.
    ctx.save();
    ctx.font = '700 12px ui-sans-serif, system-ui, sans-serif';
    ctx.textAlign = 'center';
    const labelY = pos.y + r + (site.hasRings ? 24 : 18);
    ctx.fillStyle = site.discovered ? '#eef6ff' : 'rgba(180, 210, 240, 0.55)';
    const title = site.discovered ? site.name : 'Uncharted Signal';
    ctx.fillText(title, pos.x, labelY);

    ctx.font = '500 10.5px ui-monospace, SFMono-Regular, monospace';
    ctx.fillStyle = site.surveyed ? '#68f0b8' : site.kind === 'station' ? '#ffd166' : 'rgba(155, 205, 245, 0.8)';
    const sub = site.surveyed ? 'SURVEYED ✓' : site.discovered ? site.subtitle.toUpperCase() : 'SCAN WITH SPACE';
    ctx.fillText(sub, pos.x, labelY + 14);
    ctx.restore();
  }
}

export function renderTransferCorridor(ctx, ship, targetSite, route, cam) {
  if (!targetSite || !route) return;
  const start = worldToScreen(ship.x, ship.y, cam);
  const end = worldToScreen(targetSite.x, targetSite.y, cam);

  ctx.save();
  ctx.strokeStyle = route.hazardCrossing ? 'rgba(255, 180, 82, 0.65)' : 'rgba(94, 232, 255, 0.55)';
  ctx.lineWidth = 2;
  ctx.setLineDash([8, 7]);
  ctx.beginPath();
  ctx.moveTo(start.x, start.y);
  ctx.lineTo(end.x, end.y);
  ctx.stroke();
  ctx.setLineDash([]);

  // Midpoint route Δv & ETA badge (only when ship and target have room between them).
  const screenDist = Math.hypot(end.x - start.x, end.y - start.y);
  const mx = (start.x + end.x) * 0.5;
  const my = (start.y + end.y) * 0.5;
  if (screenDist > 210 && mx > 180 && mx < VIEWPORT.width - 180 && my > 90 && my < VIEWPORT.height - 90) {
    const label = `${route.targetName} · -${route.estimatedDeltaV} Δv · ${route.etaSeconds}s`;
    ctx.font = '600 11px ui-monospace, SFMono-Regular, monospace';
    const w = ctx.measureText(label).width + 18;
    ctx.fillStyle = 'rgba(7, 15, 30, 0.85)';
    ctx.strokeStyle = route.hazardCrossing ? '#ffb84d' : '#5ae4ff';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(mx - w * 0.5, my - 12, w, 24, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = route.hazardCrossing ? '#ffd796' : '#baf4ff';
    ctx.textAlign = 'center';
    ctx.fillText(label, mx, my + 4);
  }
  ctx.restore();
}

export function renderHarmonicScans(ctx, scanner, cam) {
  for (let i = 0; i < scanner.pulses.length; i += 1) {
    const pulse = scanner.pulses[i];
    const pos = worldToScreen(pulse.x, pulse.y, cam);
    const r = pulse.radius * cam.zoom;
    const alpha = Math.max(0, 1 - pulse.radius / pulse.maxRadius);

    ctx.save();
    ctx.strokeStyle = `rgba(92, 244, 234, ${0.85 * alpha})`;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, r, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = `rgba(120, 200, 255, ${0.32 * alpha})`;
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, Math.max(4, r - 6), 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  for (let i = 0; i < scanner.echoTags.length; i += 1) {
    const tag = scanner.echoTags[i];
    const pos = worldToScreen(tag.x, tag.y, cam);
    if (pos.x < 80 || pos.x > VIEWPORT.width - 80 || pos.y < 60 || pos.y > VIEWPORT.height - 60) continue;
    ctx.save();
    ctx.font = '700 10.5px ui-monospace, SFMono-Regular, monospace';
    const w = ctx.measureText(tag.label).width + 16;
    ctx.globalAlpha = Math.min(1, tag.timer * 0.7);
    ctx.fillStyle = 'rgba(6, 18, 34, 0.88)';
    ctx.strokeStyle = tag.color;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(pos.x - w * 0.5, pos.y - 11, w, 22, 5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = tag.color;
    ctx.textAlign = 'center';
    ctx.fillText(tag.label, pos.x, pos.y + 4);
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
  // Draw inertial wake trail.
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

  // Visible drift velocity vector arrow ("thrust and drift you can see").
  if (speed > 10) {
    const velAngle = Math.atan2(ship.vy, ship.vx);
    const len = Math.min(82, 24 + speed * 0.22);
    const vxEnd = pos.x + Math.cos(velAngle) * len;
    const vyEnd = pos.y + Math.sin(velAngle) * len;

    ctx.save();
    ctx.strokeStyle = '#48f5c8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(pos.x, pos.y);
    ctx.lineTo(vxEnd, vyEnd);
    ctx.stroke();

    ctx.fillStyle = '#48f5c8';
    ctx.beginPath();
    ctx.moveTo(vxEnd, vyEnd);
    ctx.lineTo(vxEnd - Math.cos(velAngle - 0.42) * 8, vyEnd - Math.sin(velAngle - 0.42) * 8);
    ctx.lineTo(vxEnd - Math.cos(velAngle + 0.42) * 8, vyEnd - Math.sin(velAngle + 0.42) * 8);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Solar scoop halo when recharging near Helios-A.
  if (ship.scooping) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 214, 102, 0.82)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, 26 + Math.sin(time * 8) * 3, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Ship hull silhouette.
  ctx.save();
  ctx.translate(pos.x, pos.y);
  ctx.rotate(ship.angle);

  // Main thruster flame plume.
  if (ship.thrusting) {
    const flicker = 0.85 + Math.sin(time * 42) * 0.15;
    const flameLen = (ship.boosting ? 34 : 23) * flicker;
    const flameGrad = ctx.createLinearGradient(-14, 0, -14 - flameLen, 0);
    flameGrad.addColorStop(0, '#ffffff');
    flameGrad.addColorStop(0.35, ship.boosting ? '#5cf6ff' : '#ffd166');
    flameGrad.addColorStop(1, 'rgba(255, 118, 42, 0)');
    ctx.fillStyle = flameGrad;
    ctx.beginPath();
    ctx.moveTo(-13, -5.5);
    ctx.lineTo(-14 - flameLen, 0);
    ctx.lineTo(-13, 5.5);
    ctx.closePath();
    ctx.fill();
  }

  // RCS side puffs.
  if (ship.rcsLeft || ship.rcsRight) {
    ctx.fillStyle = 'rgba(136, 245, 255, 0.85)';
    const dir = ship.rcsLeft ? 1 : -1;
    ctx.beginPath();
    ctx.moveTo(8, dir * 5);
    ctx.lineTo(10, dir * 16);
    ctx.lineTo(4, dir * 13);
    ctx.closePath();
    ctx.fill();
  }

  // Swept explorer wings + fuselage.
  ctx.fillStyle = '#182b46';
  ctx.strokeStyle = '#92d8ff';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(20, 0);
  ctx.lineTo(6, -6);
  ctx.lineTo(-9, -17);
  ctx.lineTo(-15, -13);
  ctx.lineTo(-10, -5);
  ctx.lineTo(-15, 0);
  ctx.lineTo(-10, 5);
  ctx.lineTo(-15, 13);
  ctx.lineTo(-9, 17);
  ctx.lineTo(6, 6);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Inner hull spine & glowing canopy.
  ctx.fillStyle = '#dcefff';
  ctx.beginPath();
  ctx.moveTo(19, 0);
  ctx.lineTo(2, -4);
  ctx.lineTo(-11, -3);
  ctx.lineTo(-11, 3);
  ctx.lineTo(2, 4);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#52f0e0';
  ctx.beginPath();
  ctx.ellipse(6, 0, 5, 2.5, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}
