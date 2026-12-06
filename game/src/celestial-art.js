// Pre-baked deterministic 3D planet textures, multi-layer nebula veils, solar prominences,
// asteroid belt crystals, and the Heliopause Astral Gate awakening sequence.

import { fbmNoise2D, hashSeedString } from './prng.js';

function parseHexRgb(hex) {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function clampByte(v) {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

/** Pre-bake a 3D-shaded spherical planet sprite onto an offscreen canvas. */
export function bakePlanetSprite(site, seed) {
  const spriteR = Math.max(40, Math.min(74, Math.round(site.radius * 1.4)));
  const size = spriteR * 2 + 16;
  const off = document.createElement('canvas');
  off.width = size;
  off.height = size;
  const octx = off.getContext('2d');
  const img = octx.createImageData(size, size);
  const data = img.data;

  const cx = size * 0.5;
  const cy = size * 0.5;
  const siteSeed = hashSeedString(`${seed}:${site.id}`);
  const coreRgb = parseHexRgb(site.palette.core);
  const rimRgb = parseHexRgb(site.palette.rim);
  const landRgb = parseHexRgb(site.palette.land || site.palette.fissure || '#7be69e');

  for (let py = 0; py < size; py += 1) {
    const ny = (py - cy) / spriteR;
    for (let px = 0; px < size; px += 1) {
      const nx = (px - cx) / spriteR;
      const rSq = nx * nx + ny * ny;
      const idx = (py * size + px) * 4;
      if (rSq > 1.0) {
        data[idx + 3] = 0;
        continue;
      }

      const nz = Math.sqrt(Math.max(0, 1 - rSq));
      // Spherical UV distortion for banded atmospheres & continents.
      const u = nx * 2.2 + nz * 0.5;
      const v = ny * 2.4;
      const n = fbmNoise2D(siteSeed, u + 4.2, v + 4.2, 4);
      const band = Math.sin((ny * 6.5 + n * 2.1) * Math.PI) * 0.5 + 0.5;

      let r = coreRgb[0];
      let g = coreRgb[1];
      let b = coreRgb[2];
      let emissive = 0;

      if (site.biome === 'cryo-ringed' || site.biome === 'comet') {
        const mix = band * 0.55 + n * 0.45;
        r = coreRgb[0] * (1 - mix) + rimRgb[0] * mix;
        g = coreRgb[1] * (1 - mix) + rimRgb[1] * mix;
        b = coreRgb[2] * (1 - mix) + rimRgb[2] * mix;
      } else if (site.biome === 'oceanic') {
        if (n > 0.53) {
          const t = Math.min(1, (n - 0.53) * 3.1);
          r = coreRgb[0] * (1 - t) + landRgb[0] * t;
          g = coreRgb[1] * (1 - t) + landRgb[1] * t;
          b = coreRgb[2] * (1 - t) + landRgb[2] * t;
        }
        const cloud = fbmNoise2D(siteSeed + 313, u * 1.4 + 2.0, v * 2.1, 3);
        if (cloud > 0.58) {
          const ca = (cloud - 0.58) * 1.8;
          r = r * (1 - ca) + 236 * ca;
          g = g * (1 - ca) + 250 * ca;
          b = b * (1 - ca) + 255 * ca;
        }
      } else if (site.biome === 'volcanic') {
        const crack = Math.abs(n - 0.5);
        if (crack < 0.065) {
          emissive = 1.0 - crack / 0.065;
          r = 255;
          g = 178 + emissive * 55;
          b = 64 + emissive * 40;
        } else {
          r = 46 + n * 58;
          g = 24 + n * 24;
          b = 28 + n * 20;
        }
      } else {
        const crater = Math.abs(n - 0.48) * 2.4;
        r = coreRgb[0] * (0.65 + crater * 0.4) + rimRgb[0] * 0.15;
        g = coreRgb[1] * (0.65 + crater * 0.4) + rimRgb[1] * 0.15;
        b = coreRgb[2] * (0.65 + crater * 0.4) + rimRgb[2] * 0.15;
      }

      // Lambertian light from upper-left + soft ambient + Fresnel rim glow.
      const diff = Math.max(0.08, nx * -0.58 + ny * -0.45 + nz * 0.68);
      const fresnel = Math.pow(1 - nz, 2.7);
      const shade = Math.min(1.18, diff + emissive * 0.9);
      const outR = r * shade + rimRgb[0] * fresnel * 0.65;
      const outG = g * shade + rimRgb[1] * fresnel * 0.65;
      const outB = b * shade + rimRgb[2] * fresnel * 0.65;

      // Smooth edge anti-aliasing.
      const edgeAlpha = rSq > 0.96 ? (1.0 - rSq) / 0.04 : 1.0;
      data[idx] = clampByte(outR);
      data[idx + 1] = clampByte(outG);
      data[idx + 2] = clampByte(outB);
      data[idx + 3] = clampByte(edgeAlpha * 255);
    }
  }

  octx.putImageData(img, 0, 0);
  return { canvas: off, radius: spriteR, size };
}

/** Pre-bake a rich multi-layer deep nebula backdrop on an offscreen 640x400 canvas (<40ms). */
export function bakeDeepNebulaCanvas(seed) {
  const w = 640;
  const h = 400;
  const off = document.createElement('canvas');
  off.width = w;
  off.height = h;
  const octx = off.getContext('2d');
  const img = octx.createImageData(w, h);
  const d = img.data;
  const nSeed = hashSeedString(`${seed}:nebula`);

  for (let py = 0; py < h; py += 1) {
    const ny = py / h;
    for (let px = 0; px < w; px += 1) {
      const nx = px / w;
      const f1 = fbmNoise2D(nSeed, nx * 3.8 + 1.1, ny * 2.6 + 0.7, 3);
      const f2 = fbmNoise2D(nSeed + 503, nx * 5.2 + f1 * 1.1, ny * 3.4 + 2.3, 3);
      const ridge = Math.pow(Math.max(0, 1 - Math.abs(f2 - 0.5) * 4.4), 1.8);
      const mist = Math.max(0, f1 - 0.40) * 1.35;
      const idx = (py * w + px) * 4;
      d[idx] = clampByte(4 + mist * 28 + ridge * 68);
      d[idx + 1] = clampByte(11 + mist * 72 + ridge * 58);
      d[idx + 2] = clampByte(24 + mist * 98 + ridge * 44);
      d[idx + 3] = 255;
    }
  }
  octx.putImageData(img, 0, 0);
  return off;
}

/** Pre-bake sprites and deep nebula canvas once on load. */
export function bakeCelestialAtlas(sector) {
  const atlas = new Map();
  for (let i = 0; i < sector.sites.length; i += 1) {
    const site = sector.sites[i];
    if (site.kind === 'planet' || site.biome === 'comet') {
      atlas.set(site.id, bakePlanetSprite(site, sector.seed));
    }
  }
  atlas.set('__nebula__', bakeDeepNebulaCanvas(sector.seed));
  return atlas;
}

/** Render layered teal Vela Viridian Nebula and Crimson Heliopause Veil clouds. */
export function renderNebulaVeils(ctx, sector, cam, viewport) {
  for (let i = 0; i < sector.backdrop.nebulae.length; i += 1) {
    const neb = sector.backdrop.nebulae[i];
    const sx = viewport.width * 0.5 + (neb.x - cam.x * 0.5) * cam.zoom;
    const sy = viewport.height * 0.5 + (neb.y - cam.y * 0.5) * cam.zoom;
    const sr = neb.radius * cam.zoom;
    if (sx + sr < -50 || sx - sr > viewport.width + 50 || sy + sr < -50 || sy - sr > viewport.height + 50) {
      continue;
    }
    const g = ctx.createRadialGradient(sx, sy, sr * 0.06, sx, sy, sr);
    g.addColorStop(0, neb.color);
    g.addColorStop(0.55, neb.edgeColor || neb.color);
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** Render blazing Helios-A star with animated solar prominences and scoop ring. */
export function renderSolarProminences(ctx, star, cam, time, worldToScreen) {
  const pos = worldToScreen(star.x, star.y, cam);
  const coreR = star.radius * cam.zoom;
  const scoopR = star.scoopRadius * cam.zoom;

  ctx.save();
  // Solar Scoop harvest ring.
  ctx.strokeStyle = 'rgba(255, 208, 96, 0.34)';
  ctx.lineWidth = 1.4;
  ctx.setLineDash([6, 6]);
  ctx.beginPath();
  ctx.arc(pos.x, pos.y, scoopR, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Outer multi-stop corona.
  const corona = ctx.createRadialGradient(pos.x, pos.y, coreR * 0.3, pos.x, pos.y, scoopR * 1.25);
  corona.addColorStop(0, 'rgba(255, 250, 215, 0.96)');
  corona.addColorStop(0.28, 'rgba(255, 192, 72, 0.72)');
  corona.addColorStop(0.62, 'rgba(240, 102, 34, 0.22)');
  corona.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = corona;
  ctx.beginPath();
  ctx.arc(pos.x, pos.y, scoopR * 1.25, 0, Math.PI * 2);
  ctx.fill();

  // Magnetic solar prominence loops around rim.
  ctx.strokeStyle = 'rgba(255, 168, 66, 0.75)';
  ctx.lineWidth = 2.4;
  for (let i = 0; i < 5; i += 1) {
    const a = (i / 5) * Math.PI * 2 + time * 0.14;
    const lx = pos.x + Math.cos(a) * coreR * 0.94;
    const ly = pos.y + Math.sin(a) * coreR * 0.94;
    const archR = coreR * (0.24 + 0.06 * Math.sin(time * 2 + i));
    ctx.beginPath();
    ctx.arc(lx, ly, archR, a - 1.1, a + 1.1);
    ctx.stroke();
  }

  // Photosphere disk.
  const pulse = 1 + Math.sin(time * 2.4) * 0.03;
  const disk = ctx.createRadialGradient(pos.x - coreR * 0.22, pos.y - coreR * 0.22, coreR * 0.1, pos.x, pos.y, coreR * pulse);
  disk.addColorStop(0, '#fffef2');
  disk.addColorStop(0.62, '#ffd15c');
  disk.addColorStop(1, '#eb721c');
  ctx.fillStyle = disk;
  ctx.beginPath();
  ctx.arc(pos.x, pos.y, coreR * pulse, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** Render faceted glowing crystalline asteroid stream orbiting between Ring 1 and Ring 2. */
export function renderAsteroidBelt(ctx, sector, cam, time, worldToScreen) {
  const belt = sector.asteroidBelt;
  if (!belt) return;
  ctx.save();
  for (let i = 0; i < belt.length; i += 1) {
    const rock = belt[i];
    const ang = rock.angle + time * rock.orbitSpeed;
    const wx = Math.cos(ang) * rock.orbitRadius;
    const wy = Math.sin(ang) * rock.orbitRadius;
    const pos = worldToScreen(wx, wy, cam);
    if (pos.x < -16 || pos.x > 1296 || pos.y < -16 || pos.y > 816) continue;
    const sz = rock.size * cam.zoom * 1.45;
    ctx.globalAlpha = rock.alpha;
    ctx.fillStyle = rock.crystalline ? '#6ef8e4' : '#b2c8de';
    ctx.beginPath();
    ctx.moveTo(pos.x, pos.y - sz);
    ctx.lineTo(pos.x + sz * 0.9, pos.y - sz * 0.2);
    ctx.lineTo(pos.x + sz * 0.5, pos.y + sz);
    ctx.lineTo(pos.x - sz * 0.8, pos.y + sz * 0.4);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

/** Render the monumental Heliopause Astral Gate with 3 relay pylons & resonance beams. */
export function renderAstralGateAwakening(ctx, gatePos, radius, keysHeld, awakened, cam, time) {
  ctx.save();
  ctx.translate(gatePos.x, gatePos.y);

  const outerGlow = ctx.createRadialGradient(0, 0, radius * 0.2, 0, 0, radius * (awakened ? 3.4 : 2.1));
  outerGlow.addColorStop(0, awakened ? 'rgba(155, 255, 248, 0.96)' : 'rgba(255, 206, 98, 0.42)');
  outerGlow.addColorStop(0.45, awakened ? 'rgba(255, 198, 92, 0.55)' : 'rgba(62, 186, 210, 0.18)');
  outerGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = outerGlow;
  ctx.beginPath();
  ctx.arc(0, 0, radius * (awakened ? 3.4 : 2.1), 0, Math.PI * 2);
  ctx.fill();

  if (awakened || keysHeld >= 3) {
    const beamAngles = [-2.22, 2.32, -0.32];
    for (let i = 0; i < beamAngles.length; i += 1) {
      const a = beamAngles[i];
      const bx = Math.cos(a) * radius * 5.2;
      const by = Math.sin(a) * radius * 5.2;
      const px = Math.cos(a) * radius * 1.15;
      const py = Math.sin(a) * radius * 1.15;

      const beamGrad = ctx.createLinearGradient(bx, by, px, py);
      beamGrad.addColorStop(0, 'rgba(72, 248, 226, 0.12)');
      beamGrad.addColorStop(0.5, 'rgba(92, 246, 232, 0.95)');
      beamGrad.addColorStop(1, '#fff3b8');
      ctx.strokeStyle = beamGrad;
      ctx.lineWidth = awakened ? 9.5 : 4;
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.lineTo(px, py);
      ctx.stroke();

      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.lineTo(px, py);
      ctx.stroke();

      // Relay Pylon diamond node along the beam.
      ctx.fillStyle = '#78fff0';
      ctx.beginPath();
      ctx.arc(px, py, 6.5 * cam.zoom, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Outer counter-rotating geometric ring + 8 glyph pylons.
  ctx.save();
  ctx.rotate(time * 0.25);
  ctx.strokeStyle = '#ffd166';
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.arc(0, 0, radius * 1.15, 0, Math.PI * 2);
  ctx.stroke();
  for (let i = 0; i < 8; i += 1) {
    const pa = (i / 8) * Math.PI * 2;
    const gx = Math.cos(pa) * radius * 1.18;
    const gy = Math.sin(pa) * radius * 1.18;
    ctx.fillStyle = i < keysHeld * 2 + 2 ? '#68fff0' : '#ffcf6e';
    ctx.beginPath();
    ctx.arc(gx, gy, 4.2 * cam.zoom, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Inner rotating vortex aperture.
  ctx.save();
  ctx.rotate(-time * 0.52);
  ctx.strokeStyle = '#5cf6e8';
  ctx.lineWidth = 3;
  ctx.setLineDash([14, 8]);
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.86, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();

  const portalGrad = ctx.createRadialGradient(0, 0, 2, 0, 0, radius * 0.82);
  portalGrad.addColorStop(0, '#ffffff');
  portalGrad.addColorStop(0.35, awakened ? '#72fff2' : 'rgba(92, 236, 224, 0.72)');
  portalGrad.addColorStop(0.75, awakened ? '#ffb84d' : 'rgba(32, 112, 162, 0.35)');
  portalGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = portalGrad;
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.82, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}
