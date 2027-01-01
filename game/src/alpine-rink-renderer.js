// Alpine Olympic & Heritage Curling Arena Renderer + Zero-Overlap Callout Solver.
// Renders overhead pebbled ice, concentric WCF house rings, 3D-shaded Ailsa granite stones,
// counterfactual sweep arcs, mid-impact collision vectors, and brass micrometer caliper.

import { WCF_SHEET_GEOMETRY } from './asymmetric-pebble-physics.js';

export function placeCalloutWithCollisionAvoidance(anchorPx, boxSizePx, obstacles, boundsRect, preferredOffsets = null) {
  const baseCandidates = [
    { dx: 0, dy: -74 },
    { dx: 96, dy: -68 },
    { dx: -96, dy: -68 },
    { dx: 0, dy: 74 },
    { dx: 110, dy: 68 },
    { dx: -110, dy: 68 },
    { dx: 150, dy: 0 },
    { dx: -150, dy: 0 },
    { dx: 70, dy: -112 },
    { dx: -70, dy: -112 },
    { dx: 70, dy: 112 },
    { dx: -70, dy: 112 },
    { dx: 165, dy: -96 },
    { dx: -165, dy: -96 },
    { dx: 165, dy: 96 },
    { dx: -165, dy: 96 },
    { dx: 0, dy: -146 },
    { dx: 0, dy: 146 },
    { dx: -185, dy: -135 },
    { dx: 185, dy: -135 },
    { dx: -185, dy: 135 },
    { dx: 185, dy: 135 },
  ];
  const candidates = preferredOffsets ? [...preferredOffsets, ...baseCandidates] : baseCandidates;

  const pad = 6;
  let bestRect = null;
  let bestScore = Infinity;

  for (let i = 0; i < candidates.length; i++) {
    const off = candidates[i];
    const cx = anchorPx.x + off.dx;
    const cy = anchorPx.y + off.dy;
    const x = Math.max(boundsRect.x + 6, Math.min(boundsRect.x + boundsRect.w - boxSizePx.w - 6, cx - boxSizePx.w * 0.5));
    const y = Math.max(boundsRect.y + 6, Math.min(boundsRect.y + boundsRect.h - boxSizePx.h - 6, cy - boxSizePx.h * 0.5));

    const rect = { x, y, w: boxSizePx.w, h: boxSizePx.h };
    let overlapArea = 0;
    let minClearance = 999;

    for (let j = 0; j < obstacles.length; j++) {
      const ob = obstacles[j];
      const ox1 = Math.max(rect.x - pad, ob.x);
      const oy1 = Math.max(rect.y - pad, ob.y);
      const ox2 = Math.min(rect.x + rect.w + pad, ob.x + ob.w);
      const oy2 = Math.min(rect.y + rect.h + pad, ob.y + ob.h);
      if (ox2 > ox1 && oy2 > oy1) {
        overlapArea += (ox2 - ox1) * (oy2 - oy1);
        minClearance = 0;
      } else {
        const gapX = Math.max(0, ob.x - (rect.x + rect.w), rect.x - (ob.x + ob.w));
        const gapY = Math.max(0, ob.y - (rect.y + rect.h), rect.y - (ob.y + ob.h));
        minClearance = Math.min(minClearance, Math.hypot(gapX, gapY));
      }
    }

    const distCost = Math.hypot(x + rect.w * 0.5 - anchorPx.x, y + rect.h * 0.5 - anchorPx.y) * 0.42;
    const preferenceCost = i * 6.5;
    const clearancePenalty = minClearance < 14 ? (14 - minClearance) * 18 : 0;
    const totalScore = overlapArea * 25000 + distCost + preferenceCost + clearancePenalty;

    if (totalScore < bestScore) {
      bestScore = totalScore;
      bestRect = rect;
      if (overlapArea === 0 && i === 0 && minClearance >= 14) break;
    }
  }

  obstacles.push({
    kind: 'callout',
    x: bestRect.x - 4,
    y: bestRect.y - 4,
    w: bestRect.w + 8,
    h: bestRect.h + 8,
  });
  return bestRect;
}

let cachedPebbleCanvas = null;
function getPebbleIcePatternCanvas() {
  if (cachedPebbleCanvas && typeof document !== 'undefined') return cachedPebbleCanvas;
  if (typeof document === 'undefined') return null;

  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#e5f0f8';
  g.fillRect(0, 0, 64, 64);

  // Deterministic structured pebble sheen & keen longitudinal scrape lines (compresses cleanly in lossless PNG).
  let seed = 0x5f3759df;
  const nextRand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  g.fillStyle = 'rgba(255, 255, 255, 0.35)';
  g.fillRect(0, 12, 64, 1);
  g.fillRect(0, 44, 64, 1);
  g.fillStyle = 'rgba(176, 204, 226, 0.22)';
  g.fillRect(0, 28, 64, 1);

  for (let i = 0; i < 14; i++) {
    const x = (i * 19 + 5) % 60;
    const y = (i * 29 + 7) % 60;
    g.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.55)' : 'rgba(182,208,230,0.32)';
    g.fillRect(x, y, 2, 1);
  }

  cachedPebbleCanvas = c;
  return c;
}

export function createSheetCamera(mode = 'standard') {
  if (mode === 'tactical') {
    // Zoomed Skip's Sheet-to-House View (Guard Zone x=-17.5 ft through Back Line x=+7.2 ft).
    const scale = 42.5;
    const teePxX = 905;
    const teePxY = 392;
    return {
      mode,
      scale,
      teePxX,
      teePxY,
      sheetViewport: { x: 28, y: 108, w: 1224, h: 566 },
      toPx: (xFt, yFt) => ({ x: teePxX + xFt * scale, y: teePxY + yFt * scale }),
      toFt: (pxX, pxY) => ({ x: (pxX - teePxX) / scale, y: (pxY - teePxY) / scale }),
    };
  }
  if (mode === 'caliper') {
    // Official Micrometer Biter-Measure Split View: Left zoomed house, Right match summary.
    const scale = 39.5;
    const teePxX = 376;
    const teePxY = 420;
    return {
      mode,
      scale,
      teePxX,
      teePxY,
      sheetViewport: { x: 24, y: 112, w: 700, h: 564 },
      toPx: (xFt, yFt) => ({ x: teePxX + xFt * scale, y: teePxY + yFt * scale }),
      toFt: (pxX, pxY) => ({ x: (pxX - teePxX) / scale, y: (pxY - teePxY) / scale }),
    };
  }

  // Standard 1:1 WCF Overhead Championship Sheet (-29.5 ft Delivery to +11.2 ft Hack).
  const scale = 29.4;
  const teePxX = 912;
  const teePxY = 390;
  return {
    mode: 'standard',
    scale,
    teePxX,
    teePxY,
    sheetViewport: { x: 34, y: 146, w: 1212, h: 488 },
    toPx: (xFt, yFt) => ({ x: teePxX + xFt * scale, y: teePxY + yFt * scale }),
    toFt: (pxX, pxY) => ({ x: (pxX - teePxX) / scale, y: (pxY - teePxY) / scale }),
  };
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function drawStyledCalloutPill(ctx, rect, anchorPx, options, debugList) {
  const {
    text,
    subtext = null,
    borderColor = '#38bdf8',
    bgColor = 'rgba(10, 20, 34, 0.93)',
    textColor = '#f8fafc',
    subtextColor = '#bae6fd',
    fontPx = 18,
    drawLeader = true,
  } = options;

  ctx.save();
  if (drawLeader && anchorPx) {
    const nearX = Math.max(rect.x + 8, Math.min(rect.x + rect.w - 8, anchorPx.x));
    const nearY = Math.max(rect.y + 6, Math.min(rect.y + rect.h - 6, anchorPx.y));
    if (Math.hypot(nearX - anchorPx.x, nearY - anchorPx.y) > 8) {
      ctx.strokeStyle = borderColor;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(anchorPx.x, anchorPx.y);
      ctx.lineTo(nearX, nearY);
      ctx.stroke();

      ctx.fillStyle = borderColor;
      ctx.beginPath();
      ctx.arc(anchorPx.x, anchorPx.y, 4.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Drop shadow & high-contrast body
  ctx.shadowColor = 'rgba(2, 8, 18, 0.58)';
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 3;
  drawRoundedRect(ctx, rect.x, rect.y, rect.w, rect.h, 9);
  ctx.fillStyle = bgColor;
  ctx.fill();

  ctx.shadowColor = 'transparent';
  ctx.lineWidth = 2.2;
  ctx.strokeStyle = borderColor;
  ctx.stroke();

  // Accent left bar
  drawRoundedRect(ctx, rect.x + 3, rect.y + 4, 4.5, rect.h - 8, 2);
  ctx.fillStyle = borderColor;
  ctx.fill();

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = `800 ${fontPx}px system-ui, -apple-system, "Segoe UI", sans-serif`;
  ctx.fillStyle = textColor;
  if (subtext) {
    ctx.fillText(text, rect.x + 15, rect.y + rect.h * 0.36);
    ctx.font = `700 ${Math.max(12, Math.round(fontPx * 0.74))}px system-ui, -apple-system, "Segoe UI", sans-serif`;
    ctx.fillStyle = subtextColor;
    ctx.fillText(subtext, rect.x + 15, rect.y + rect.h * 0.73);
  } else {
    ctx.fillText(text, rect.x + 15, rect.y + rect.h * 0.52);
  }
  ctx.restore();

  if (debugList) {
    debugList.push({ label: text, x: rect.x, y: rect.y, w: rect.w, h: rect.h });
  }
}

export function renderOverheadAlpineCurlingSheet(ctx, camera, thermalGrid, brushMarks, frameTimeSec = 0, ringObstacles = null) {
  const W = 1280;
  const H = 800;

  // 1. Deep Alpine Arena timber & slate architectural surround
  const arenaGrad = ctx.createLinearGradient(0, 0, 0, H);
  arenaGrad.addColorStop(0, '#0c1624');
  arenaGrad.addColorStop(0.5, '#122133');
  arenaGrad.addColorStop(1, '#0b1420');
  ctx.fillStyle = arenaGrad;
  ctx.fillRect(0, 0, W, H);

  const vp = camera.sheetViewport;
  const topIceY = camera.toPx(0, -WCF_SHEET_GEOMETRY.sheetHalfWidthFt).y;
  const botIceY = camera.toPx(0, WCF_SHEET_GEOMETRY.sheetHalfWidthFt).y;
  const iceTop = Math.max(vp.y + 22, topIceY);
  const iceBot = Math.min(vp.y + vp.h - 22, botIceY);
  const iceH = iceBot - iceTop;

  // Varnished Canadian Cedar & Brushed Brass Arena Sideboards
  const boardPad = 20;
  drawRoundedRect(ctx, vp.x - 6, iceTop - boardPad, vp.w + 12, iceH + boardPad * 2, 12);
  const woodGrad = ctx.createLinearGradient(0, iceTop - boardPad, 0, iceBot + boardPad);
  woodGrad.addColorStop(0, '#5e3a22');
  woodGrad.addColorStop(0.08, '#7c4d2d');
  woodGrad.addColorStop(0.5, '#3b2415');
  woodGrad.addColorStop(0.92, '#7c4d2d');
  woodGrad.addColorStop(1, '#4c2e1b');
  ctx.fillStyle = woodGrad;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#c59b45';
  ctx.stroke();

  // Clip inside the clean overhead ice sheet
  ctx.save();
  ctx.beginPath();
  ctx.rect(vp.x, iceTop, vp.w, iceH);
  ctx.clip();

  // 2. Specular Pebbled Ice Surface + Subtle Overhead Arena Rink Sheen
  const baseIce = ctx.createLinearGradient(0, iceTop, 0, iceBot);
  baseIce.addColorStop(0, '#ddebf6');
  baseIce.addColorStop(0.5, '#eef6fc');
  baseIce.addColorStop(1, '#dae9f5');
  ctx.fillStyle = baseIce;
  ctx.fillRect(vp.x, iceTop, vp.w, iceH);

  const pebbleTile = getPebbleIcePatternCanvas();
  if (pebbleTile) {
    const pat = ctx.createPattern(pebbleTile, 'repeat');
    if (pat) {
      ctx.globalAlpha = 0.5;
      ctx.fillStyle = pat;
      ctx.fillRect(vp.x, iceTop, vp.w, iceH);
      ctx.globalAlpha = 1;
    }
  }

  // Crisp subtle overhead arena light pools glinting softly across the pebbled glaze
  for (const spotXFt of [-19, -8.5, 1.2]) {
    const sp = camera.toPx(spotXFt, -1.0);
    const rad = camera.scale * 5.2;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.beginPath();
    ctx.ellipse(sp.x, sp.y, rad * 1.15, rad * 0.72, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.18)';
    ctx.beginPath();
    ctx.ellipse(sp.x, sp.y, rad * 0.62, rad * 0.38, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // 3. Sub-ice Painted Championship House Rings (12-ft Blue, 8-ft White, 4-ft Crimson, 1-ft Button)
  const tee = camera.toPx(0, 0);
  const r12 = WCF_SHEET_GEOMETRY.ring12RadiusFt * camera.scale;
  const r8 = WCF_SHEET_GEOMETRY.ring8RadiusFt * camera.scale;
  const r4 = WCF_SHEET_GEOMETRY.ring4RadiusFt * camera.scale;
  const r1 = WCF_SHEET_GEOMETRY.buttonRadiusFt * camera.scale;

  const rings = [
    { r: r12, fill: '#1d5ea8', stroke: '#134078' },
    { r: r8, fill: '#f3f8fd', stroke: '#b8cde0' },
    { r: r4, fill: '#c92434', stroke: '#8f1622' },
    { r: r1, fill: '#ffffff', stroke: '#cbd5e1' },
  ];
  for (const ring of rings) {
    ctx.beginPath();
    ctx.arc(tee.x, tee.y, ring.r, 0, Math.PI * 2);
    ctx.fillStyle = ring.fill;
    ctx.fill();
    ctx.lineWidth = 1.8;
    ctx.strokeStyle = ring.stroke;
    ctx.stroke();
  }

  // Translucent ice depth glaze over painted rings so stones clearly sit ON TOP of a real ice sheet
  ctx.fillStyle = 'rgba(232, 244, 252, 0.16)';
  ctx.beginPath();
  ctx.arc(tee.x, tee.y, r12 + 2, 0, Math.PI * 2);
  ctx.fill();

  // Brass pinhole center
  ctx.beginPath();
  ctx.arc(tee.x, tee.y, Math.max(3.2, WCF_SHEET_GEOMETRY.pinholeRadiusFt * camera.scale), 0, Math.PI * 2);
  ctx.fillStyle = '#c59b38';
  ctx.fill();
  ctx.lineWidth = 1.4;
  ctx.strokeStyle = '#422006';
  ctx.stroke();

  // Ring diameter stencils along back-right 45-degree radial (registered as obstacles so callouts never touch them!)
  ctx.font = '800 13px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const ringTags = [
    { r: (r12 + r8) * 0.5, txt: "12'", color: 'rgba(255,255,255,0.88)' },
    { r: (r8 + r4) * 0.5, txt: "8'", color: 'rgba(20,45,76,0.82)' },
    { r: (r4 + r1) * 0.5, txt: "4'", color: 'rgba(255,255,255,0.92)' },
  ];
  const diag = Math.SQRT1_2;
  for (const rt of ringTags) {
    const lx = tee.x + rt.r * diag;
    const ly = tee.y - rt.r * diag;
    if (lx > vp.x + 16 && lx < vp.x + vp.w - 16) {
      ctx.fillStyle = rt.color;
      ctx.fillText(rt.txt, lx, ly);
      if (ringObstacles) {
        ringObstacles.push({ kind: 'ringLabel', x: lx - 16, y: ly - 10, w: 32, h: 20 });
      }
    }
  }

  // 4. Precision WCF Sheet Lines: Hog Line, Center Line, Tee Line, Back Line, Rubber Foot-Hacks
  const hogPxX = camera.toPx(WCF_SHEET_GEOMETRY.hogLineXFt, 0).x;
  const backPxX = camera.toPx(WCF_SHEET_GEOMETRY.backLineXFt, 0).x;
  const hackPxX = camera.toPx(WCF_SHEET_GEOMETRY.hackXFt, 0).x;

  // Center Line & Tee Line hairlines
  ctx.strokeStyle = 'rgba(19, 46, 79, 0.58)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(vp.x, tee.y);
  ctx.lineTo(Math.min(vp.x + vp.w, hackPxX), tee.y);
  ctx.moveTo(tee.x, iceTop);
  ctx.lineTo(tee.x, iceBot);
  ctx.stroke();

  // Back Line
  if (backPxX >= vp.x && backPxX <= vp.x + vp.w) {
    ctx.strokeStyle = 'rgba(20, 48, 82, 0.74)';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(backPxX, iceTop);
    ctx.lineTo(backPxX, iceBot);
    ctx.stroke();
  }

  // Thick Crimson Hog Line
  if (hogPxX >= vp.x && hogPxX <= vp.x + vp.w) {
    ctx.fillStyle = 'rgba(200, 35, 51, 0.85)';
    ctx.fillRect(hogPxX - 4, iceTop, 8, iceH);
    ctx.strokeStyle = 'rgba(120, 18, 28, 0.7)';
    ctx.lineWidth = 1;
    ctx.strokeRect(hogPxX - 4, iceTop, 8, iceH);
  }

  // Subtle Heritage Ice Watermark in Free-Guard Zone (low contrast so trajectories pop cleanly)
  if (camera.mode === 'standard') {
    const wmPos = camera.toPx(-13.6, 5.55);
    ctx.font = '800 13px system-ui, -apple-system, sans-serif';
    ctx.fillStyle = 'rgba(29, 78, 137, 0.34)';
    ctx.textAlign = 'center';
    ctx.fillText('GLACIER BONSPIEL · ST. MORITZ SHEET B · 5-ROCK FREE GUARD ZONE', wmPos.x, wmPos.y);
  }

  // Twin Molded Rubber Foot-Hacks behind the Back Line
  if (hackPxX >= vp.x && hackPxX <= vp.x + vp.w - 10) {
    for (const sign of [-1, 1]) {
      const hy = tee.y + sign * camera.scale * 0.58;
      ctx.fillStyle = '#1e293b';
      drawRoundedRect(ctx, hackPxX - 7, hy - 11, 16, 22, 4);
      ctx.fill();
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(hackPxX - 3, hy - 8, 7, 16);
    }
  }

  // 5. Thermal Flash-Melt Brush Trail & Bristle Chevrons on the Ice
  if (thermalGrid) {
    const spanX = thermalGrid.maxXFt - thermalGrid.minXFt;
    const spanY = thermalGrid.maxYFt - thermalGrid.minYFt;
    const cellWFt = spanX / thermalGrid.cols;
    const cellHFt = spanY / thermalGrid.rows;
    for (let r = 0; r < thermalGrid.rows; r++) {
      for (let c = 0; c < thermalGrid.cols; c++) {
        const val = thermalGrid.cells[r * thermalGrid.cols + c];
        if (val <= 0.04) continue;
        const xFt = thermalGrid.minXFt + (c + 0.5) * cellWFt;
        const yFt = thermalGrid.minYFt + (r + 0.5) * cellHFt;
        const p = camera.toPx(xFt, yFt);
        const rad = Math.max(8, cellWFt * camera.scale * 0.95);
        const g = ctx.createRadialGradient(p.x, p.y, 1, p.x, p.y, rad);
        g.addColorStop(0, `rgba(34, 211, 238, ${(val * 0.34).toFixed(3)})`);
        g.addColorStop(1, 'rgba(34, 211, 238, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(p.x, p.y, rad, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  if (brushMarks && brushMarks.length > 0) {
    for (let i = 0; i < brushMarks.length; i++) {
      const bm = brushMarks[i];
      const p = camera.toPx(bm.x, bm.y);
      const perpX = -bm.dirY;
      const perpY = bm.dirX;
      const sweepSpan = camera.scale * 0.62;
      const osc = Math.sin(bm.phase + frameTimeSec * 8) * 0.28;
      const alpha = Math.max(0, Math.min(0.75, bm.life * bm.intensity * 0.72));

      ctx.strokeStyle = `rgba(14, 165, 233, ${alpha.toFixed(3)})`;
      ctx.lineWidth = 3.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(p.x - perpX * sweepSpan * (0.85 - osc), p.y - perpY * sweepSpan * (0.85 - osc));
      ctx.lineTo(p.x + perpX * sweepSpan * (0.85 + osc), p.y + perpY * sweepSpan * (0.85 + osc));
      ctx.stroke();
    }
  }

  // Subtle sideboard inner shadow on top & bottom edges of ice
  const topEdgeShadow = ctx.createLinearGradient(0, iceTop, 0, iceTop + 14);
  topEdgeShadow.addColorStop(0, 'rgba(10, 22, 38, 0.32)');
  topEdgeShadow.addColorStop(1, 'rgba(10, 22, 38, 0)');
  ctx.fillStyle = topEdgeShadow;
  ctx.fillRect(vp.x, iceTop, vp.w, 14);

  ctx.restore();

  // 6. Carved Brass Sideboard Distance Plaques along Top Cedar Rail
  ctx.save();
  ctx.font = '800 11px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const markers = [
    { xFt: -21.0, label: 'HOG LINE' },
    { xFt: -6.0, label: "12' RING" },
    { xFt: 0.0, label: 'TEE LINE' },
    { xFt: 6.0, label: 'BACK LINE' },
  ];
  for (const m of markers) {
    const px = camera.toPx(m.xFt, 0).x;
    if (px < vp.x + 38 || px > vp.x + vp.w - 38) continue;
    drawRoundedRect(ctx, px - 35, iceTop - 17, 70, 14, 4);
    ctx.fillStyle = '#1e293b';
    ctx.fill();
    ctx.strokeStyle = '#d4af37';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(m.label, px, iceTop - 9.5);
  }
  ctx.restore();

  return { iceTop, iceBot, iceH };
}

export function renderAilsaGraniteStone3D(ctx, camera, stone, highlightState = null, labelObstacles = null) {
  if (!stone || !stone.inPlay) return;
  const pos = camera.toPx(stone.x, stone.y);
  // Visual clarity factor 1.14x makes rotating handles & striking bands crisp even on shrunk thumbnails
  const r = Math.max(14, WCF_SHEET_GEOMETRY.stoneRadiusFt * camera.scale * 1.14);

  if (labelObstacles) {
    labelObstacles.push({
      kind: 'stone',
      stoneId: stone.id,
      x: pos.x - r - 8,
      y: pos.y - r - 8,
      w: (r + 8) * 2,
      h: (r + 8) * 2,
    });
  }

  ctx.save();

  // Optional shot-stone golden halo
  if (highlightState?.isShotStone) {
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, r + 6, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.92)';
    ctx.lineWidth = 3;
    ctx.stroke();
  }

  // 1. Cast elliptical shadow on ice
  ctx.beginPath();
  ctx.ellipse(pos.x + r * 0.18, pos.y + r * 0.24, r * 1.04, r * 0.98, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(12, 26, 44, 0.36)';
  ctx.fill();

  // 2. Vulcanized charcoal striking band
  ctx.beginPath();
  ctx.arc(pos.x, pos.y, r, 0, Math.PI * 2);
  ctx.fillStyle = '#28323e';
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = '#0f172a';
  ctx.stroke();

  // 3. Polished 3D-lit Scottish Ailsa Craig granite dome
  const domeR = r * 0.85;
  const domeGrad = ctx.createRadialGradient(
    pos.x - domeR * 0.34,
    pos.y - domeR * 0.36,
    domeR * 0.08,
    pos.x,
    pos.y,
    domeR,
  );
  domeGrad.addColorStop(0, '#dde4ec');
  domeGrad.addColorStop(0.42, '#9aa6b4');
  domeGrad.addColorStop(0.84, '#647180');
  domeGrad.addColorStop(1, '#475361');
  ctx.beginPath();
  ctx.arc(pos.x, pos.y, domeR, 0, Math.PI * 2);
  ctx.fillStyle = domeGrad;
  ctx.fill();

  // Subtle mineral speckles rotated with the stone
  const ang = stone.angle || 0;
  ctx.fillStyle = 'rgba(30, 41, 59, 0.35)';
  for (let k = 0; k < 5; k++) {
    const a = ang + k * 1.256;
    const sr = domeR * (0.58 + (k % 2) * 0.14);
    ctx.beginPath();
    ctx.arc(pos.x + Math.cos(a) * sr, pos.y + Math.sin(a) * sr, 1.3, 0, Math.PI * 2);
    ctx.fill();
  }

  // 4. Team-colored anodized top cap (Crimson vs Gold)
  const capR = r * 0.56;
  const isCrimson = stone.team === 'crimson';
  const capGrad = ctx.createRadialGradient(
    pos.x - capR * 0.3,
    pos.y - capR * 0.3,
    1,
    pos.x,
    pos.y,
    capR,
  );
  if (isCrimson) {
    capGrad.addColorStop(0, '#ff5c6c');
    capGrad.addColorStop(0.55, '#dc2638');
    capGrad.addColorStop(1, '#991b1b');
  } else {
    capGrad.addColorStop(0, '#fef08a');
    capGrad.addColorStop(0.55, '#eab308');
    capGrad.addColorStop(1, '#a16207');
  }
  ctx.beginPath();
  ctx.arc(pos.x, pos.y, capR, 0, Math.PI * 2);
  ctx.fillStyle = capGrad;
  ctx.fill();
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = isCrimson ? '#450a0a' : '#422006';
  ctx.stroke();

  // 5. Rotating ergonomic handle bar + goose-neck grip orientation
  ctx.translate(pos.x, pos.y);
  ctx.rotate(ang);
  drawRoundedRect(ctx, -capR * 0.74, -capR * 0.24, capR * 1.48, capR * 0.48, capR * 0.22);
  ctx.fillStyle = isCrimson ? '#fff1f2' : '#1e293b';
  ctx.fill();
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = isCrimson ? '#881337' : '#fef9c3';
  ctx.stroke();

  // Goose-neck directional nose pip on handle
  ctx.beginPath();
  ctx.arc(capR * 0.46, 0, capR * 0.14, 0, Math.PI * 2);
  ctx.fillStyle = isCrimson ? '#dc2638' : '#facc15';
  ctx.fill();

  ctx.restore();

  // Specular dome highlight crescent (top-left arena light)
  ctx.save();
  ctx.beginPath();
  ctx.arc(pos.x - r * 0.28, pos.y - r * 0.3, r * 0.22, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.34)';
  ctx.fill();
  ctx.restore();
}

export function renderTwinScrubbingBrooms(ctx, camera, stone, frameTimeSec = 0) {
  if (!stone || !stone.inPlay) return;
  const speed = Math.hypot(stone.vx, stone.vy);
  const dirX = speed > 0.05 ? stone.vx / speed : 1;
  const dirY = speed > 0.05 ? stone.vy / speed : 0;
  const perpX = -dirY;
  const perpY = dirX;

  // Twin sweepers scrubbing vigorously immediately ahead of the stone's leading edge
  const scrubConfigs = [
    { aheadFt: 0.92, sideSign: -1, phase: 0 },
    { aheadFt: 1.52, sideSign: 1, phase: Math.PI * 0.85 },
  ];

  ctx.save();
  for (const sc of scrubConfigs) {
    const osc = Math.sin(frameTimeSec * 16 + sc.phase) * 0.32;
    const headXFt = stone.x + dirX * sc.aheadFt + perpX * osc;
    const headYFt = stone.y + dirY * sc.aheadFt + perpY * osc;
    const headPx = camera.toPx(headXFt, headYFt);

    // Glow under active thermal brush pad
    const glow = ctx.createRadialGradient(headPx.x, headPx.y, 2, headPx.x, headPx.y, 20);
    glow.addColorStop(0, 'rgba(56, 189, 248, 0.62)');
    glow.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(headPx.x, headPx.y, 20, 0, Math.PI * 2);
    ctx.fill();

    // Broom head pad aligned across the path
    const headAngle = Math.atan2(dirY, dirX) + Math.PI * 0.5 + osc * 0.25;
    ctx.save();
    ctx.translate(headPx.x, headPx.y);
    ctx.rotate(headAngle);
    drawRoundedRect(ctx, -15, -4.5, 30, 9, 4);
    ctx.fillStyle = '#facc15';
    ctx.fill();
    ctx.lineWidth = 1.8;
    ctx.strokeStyle = '#0f172a';
    ctx.stroke();

    // Bristle stripe
    ctx.fillStyle = '#dc2638';
    ctx.fillRect(-11, -1.5, 22, 3);
    ctx.restore();

    // Carbon-fiber broom shaft angled out toward sweeper on the side of the stone's path
    const shaftEndPx = camera.toPx(
      headXFt - dirX * 0.35 + perpX * sc.sideSign * 1.85,
      headYFt - dirY * 0.35 + perpY * sc.sideSign * 1.85,
    );
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 5.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(headPx.x, headPx.y);
    ctx.lineTo(shaftEndPx.x, shaftEndPx.y);
    ctx.stroke();

    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.moveTo(headPx.x, headPx.y);
    ctx.lineTo(shaftEndPx.x, shaftEndPx.y);
    ctx.stroke();

    // Sweeper glove grip knob
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.arc(shaftEndPx.x, shaftEndPx.y, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }
  ctx.restore();
}

export function renderDualCounterfactualArcsAndBrooms(ctx, camera, counterfactual, activeStone, isSweeping, frameTimeSec, labelObstacles, debugCallouts) {
  if (!counterfactual) return;
  const { unswept, swept, carryDeltaFt } = counterfactual;
  const bounds = {
    x: camera.sheetViewport.x + 12,
    y: camera.sheetViewport.y + 24,
    w: camera.sheetViewport.w - 24,
    h: camera.sheetViewport.h - 48,
  };

  ctx.save();

  // 1. Unswept Counterfactual Arc (Amber-Ivory Dashed Curve stopping shorter & curling earlier)
  if (unswept?.path?.length > 1) {
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.92)';
    ctx.lineWidth = 3.2;
    ctx.setLineDash([9, 7]);
    ctx.beginPath();
    unswept.path.forEach((pt, idx) => {
      const p = camera.toPx(pt.x, pt.y);
      if (idx === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.stroke();
    ctx.setLineDash([]);

    const uEnd = camera.toPx(unswept.restX, unswept.restY);
    const ghostR = WCF_SHEET_GEOMETRY.stoneRadiusFt * camera.scale * 0.95;
    ctx.beginPath();
    ctx.arc(uEnd.x, uEnd.y, ghostR, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.92)';
    ctx.lineWidth = 2.4;
    ctx.setLineDash([5, 4]);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // 2. Swept Counterfactual Curve (Luminous Cyan-Emerald Glow + Crisp Core onto the Button)
  if (swept?.path?.length > 1) {
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.34)';
    ctx.lineWidth = 11;
    ctx.lineCap = 'round';
    ctx.beginPath();
    swept.path.forEach((pt, idx) => {
      const p = camera.toPx(pt.x, pt.y);
      if (idx === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.stroke();

    ctx.strokeStyle = '#22d3ee';
    ctx.lineWidth = 4.0;
    ctx.beginPath();
    swept.path.forEach((pt, idx) => {
      const p = camera.toPx(pt.x, pt.y);
      if (idx === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.stroke();

    const sEnd = camera.toPx(swept.restX, swept.restY);
    const ghostR = WCF_SHEET_GEOMETRY.stoneRadiusFt * camera.scale * 1.02;
    ctx.beginPath();
    ctx.arc(sEnd.x, sEnd.y, ghostR, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(34, 211, 238, 0.22)';
    ctx.fill();
    ctx.strokeStyle = '#22d3ee';
    ctx.lineWidth = 2.8;
    ctx.stroke();
  }

  ctx.restore();

  if (activeStone && isSweeping) {
    renderTwinScrubbingBrooms(ctx, camera, activeStone, frameTimeSec);
  }

  // 3. Collision-free Callout Pills for SWEPT CURVE vs UNSWEPT LINE
  if (swept?.path?.length > 4) {
    const midIdx = Math.floor(swept.path.length * 0.52);
    const anchorSwept = camera.toPx(swept.path[midIdx].x, swept.path[midIdx].y);
    const carryTxt = `SWEPT CURVE +${carryDeltaFt.toFixed(1)} ft`;
    ctx.font = '800 17px system-ui, -apple-system, sans-serif';
    const wSwept = Math.ceil(ctx.measureText(carryTxt).width) + 28;
    const rectSwept = placeCalloutWithCollisionAvoidance(
      anchorSwept,
      { w: wSwept, h: 34 },
      labelObstacles,
      bounds,
      [
        { dx: -18, dy: -62 },
        { dx: 40, dy: -72 },
        { dx: -85, dy: -68 },
        { dx: 0, dy: 68 },
      ],
    );
    drawStyledCalloutPill(
      ctx,
      rectSwept,
      anchorSwept,
      {
        text: carryTxt,
        borderColor: '#22d3ee',
        textColor: '#ecfeff',
        fontPx: 17,
      },
      debugCallouts,
    );
  }

  if (unswept?.path?.length > 4) {
    const uIdx = Math.floor(unswept.path.length * 0.72);
    const anchorUnswept = camera.toPx(unswept.path[uIdx].x, unswept.path[uIdx].y);
    const unsweptTxt = 'UNSWEPT LINE';
    ctx.font = '800 16px system-ui, -apple-system, sans-serif';
    const wUnswept = Math.ceil(ctx.measureText(unsweptTxt).width) + 28;
    const rectUnswept = placeCalloutWithCollisionAvoidance(
      anchorUnswept,
      { w: wUnswept, h: 32 },
      labelObstacles,
      bounds,
      [
        { dx: -95, dy: 58 },
        { dx: -115, dy: 34 },
        { dx: -60, dy: 76 },
        { dx: 0, dy: 82 },
      ],
    );
    drawStyledCalloutPill(
      ctx,
      rectUnswept,
      anchorUnswept,
      {
        text: unsweptTxt,
        borderColor: '#fbbf24',
        textColor: '#fef3c7',
        fontPx: 16,
      },
      debugCallouts,
    );
  }
}

function drawArrowPx(ctx, x1, y1, x2, y2, color, width = 3.8) {
  const angle = Math.atan2(y2 - y1, x2 - x1);
  const head = 12;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(x2 - head * Math.cos(angle - 0.45), y2 - head * Math.sin(angle - 0.45));
  ctx.lineTo(x2 - head * Math.cos(angle + 0.45), y2 - head * Math.sin(angle + 0.45));
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

export function renderTacticalDrawVsHitOverlay(ctx, camera, tacticalData, labelObstacles, debugCallouts) {
  if (!tacticalData) return;
  const bounds = {
    x: camera.sheetViewport.x + 14,
    y: camera.sheetViewport.y + 26,
    w: camera.sheetViewport.w - 28,
    h: camera.sheetViewport.h - 52,
  };

  const { planA, planB } = tacticalData;
  ctx.save();

  // 1. PLAN A: Smooth curling draw arc around guard onto the pinhole button
  if (planA?.path?.length > 1) {
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.3)';
    ctx.lineWidth = 12;
    ctx.lineCap = 'round';
    ctx.beginPath();
    planA.path.forEach((pt, i) => {
      const p = camera.toPx(pt.x, pt.y);
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.stroke();

    ctx.strokeStyle = '#22d3ee';
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    planA.path.forEach((pt, i) => {
      const p = camera.toPx(pt.x, pt.y);
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.stroke();

    const endA = camera.toPx(planA.restX, planA.restY);
    const ghostR = WCF_SHEET_GEOMETRY.stoneRadiusFt * camera.scale * 1.05;
    ctx.beginPath();
    ctx.arc(endA.x, endA.y, ghostR, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(220, 38, 56, 0.34)';
    ctx.fill();
    ctx.strokeStyle = '#22d3ee';
    ctx.lineWidth = 3.2;
    ctx.stroke();
    labelObstacles.push({ kind: 'ghostA', x: endA.x - ghostR - 6, y: endA.y - ghostR - 6, w: (ghostR + 6) * 2, h: (ghostR + 6) * 2 });
  }

  // 2. PLAN B: High-weight Takeout Line + Mid-Impact Granite Collision Vectors & Frost Spray
  if (planB?.approachPath?.length > 1) {
    ctx.strokeStyle = 'rgba(251, 113, 133, 0.28)';
    ctx.lineWidth = 11;
    ctx.beginPath();
    planB.approachPath.forEach((pt, i) => {
      const p = camera.toPx(pt.x, pt.y);
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.stroke();

    ctx.strokeStyle = '#fb923c';
    ctx.lineWidth = 4.4;
    ctx.setLineDash([12, 6]);
    ctx.beginPath();
    planB.approachPath.forEach((pt, i) => {
      const p = camera.toPx(pt.x, pt.y);
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.stroke();
    ctx.setLineDash([]);
  }

  if (planB?.impact) {
    const imp = planB.impact;
    const cp = camera.toPx(imp.contactX, imp.contactY);

    // Granite impact shockwave & frost spray burst
    const burst = ctx.createRadialGradient(cp.x, cp.y, 2, cp.x, cp.y, 38);
    burst.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
    burst.addColorStop(0.45, 'rgba(251, 146, 60, 0.65)');
    burst.addColorStop(1, 'rgba(251, 146, 60, 0)');
    ctx.fillStyle = burst;
    ctx.beginPath();
    ctx.arc(cp.x, cp.y, 38, 0, Math.PI * 2);
    ctx.fill();

    // Crisp crystalline frost-spray particles radiating along collision tangent/normal
    for (let k = 0; k < 14; k++) {
      const a = -0.9 + k * 0.44;
      const dist = 14 + (k % 3) * 10;
      const fx = cp.x + Math.cos(a) * dist;
      const fy = cp.y + Math.sin(a) * dist;
      ctx.fillStyle = k % 2 === 0 ? '#ffffff' : '#bae6fd';
      ctx.beginPath();
      ctx.arc(fx, fy, 2.3 + (k % 2), 0, Math.PI * 2);
      ctx.fill();
    }

    // Deflection vectors (striker roll + primary & secondary double-takeout ejection arrows)
    for (const vec of imp.vectors) {
      const p1 = camera.toPx(vec.x1, vec.y1);
      const p2 = camera.toPx(vec.x2, vec.y2);
      drawArrowPx(ctx, p1.x, p1.y, p2.x, p2.y, vec.color, 4.2);
    }
  }

  ctx.restore();

  // 3. Bold, Large Callout Pills readable at 382x238 contact-sheet scale with ZERO overlap!
  if (planA) {
    const aAnchor = camera.toPx(planA.anchorFt.x, planA.anchorFt.y);
    const txtA = `PLAN A: IN-TURN DRAW AROUND GUARD [${planA.winEvPct}% WIN EV]`;
    ctx.font = '800 17px system-ui, -apple-system, sans-serif';
    const wA = Math.ceil(ctx.measureText(txtA).width) + 30;
    const rectA = placeCalloutWithCollisionAvoidance(
      aAnchor,
      { w: wA, h: 38 },
      labelObstacles,
      bounds,
      [
        { dx: -115, dy: -64 },
        { dx: -145, dy: -78 },
        { dx: -65, dy: -82 },
      ],
    );
    drawStyledCalloutPill(
      ctx,
      rectA,
      aAnchor,
      {
        text: txtA,
        borderColor: '#22d3ee',
        textColor: '#ecfeff',
        fontPx: 17,
      },
      debugCallouts,
    );
  }

  if (planB) {
    const bAnchor = camera.toPx(planB.anchorFt.x, planB.anchorFt.y);
    const txtB = `PLAN B: DOUBLE TAKEOUT ON PAIR [${planB.winEvPct}% WIN EV]`;
    ctx.font = '800 17px system-ui, -apple-system, sans-serif';
    const wB = Math.ceil(ctx.measureText(txtB).width) + 30;
    const rectB = placeCalloutWithCollisionAvoidance(
      bAnchor,
      { w: wB, h: 38 },
      labelObstacles,
      bounds,
      [
        { dx: -135, dy: 72 },
        { dx: -110, dy: 88 },
        { dx: -60, dy: 92 },
      ],
    );
    drawStyledCalloutPill(
      ctx,
      rectB,
      bAnchor,
      {
        text: txtB,
        borderColor: '#fb923c',
        textColor: '#fff7ed',
        fontPx: 17,
      },
      debugCallouts,
    );
  }
}

export function renderMicrometerBiterCaliper(ctx, camera, rankedStones, caliperTargetStone, labelObstacles, debugCallouts) {
  const tee = camera.toPx(0, 0);
  const vp = camera.sheetViewport;
  const bounds = {
    x: vp.x + 10,
    y: vp.y + 24,
    w: vp.w - 20,
    h: vp.h - 48,
  };

  // 1. Official Brass Tee-Pin Micrometer Caliper Arm
  const target = caliperTargetStone ?? rankedStones[1]?.stone ?? rankedStones[0]?.stone;
  if (target) {
    const tp = camera.toPx(target.x, target.y);
    const ang = Math.atan2(tp.y - tee.y, tp.x - tee.x);
    const distPx = Math.hypot(tp.x - tee.x, tp.y - tee.y);
    const stoneVisualR = WCF_SHEET_GEOMETRY.stoneRadiusFt * camera.scale * 1.14;
    const jawTouchDist = Math.max(20, distPx - stoneVisualR);
    const armLen = Math.min(vp.w * 0.44, Math.max(jawTouchDist + 48, 128));

    ctx.save();
    ctx.translate(tee.x, tee.y);
    ctx.rotate(ang);

    // Swept dashed measurement arc showing exact comparison radius!
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.85)';
    ctx.lineWidth = 2.5;
    ctx.setLineDash([7, 5]);
    ctx.beginPath();
    ctx.arc(0, 0, jawTouchDist, -0.75, 0.75);
    ctx.stroke();
    ctx.setLineDash([]);

    // Brass caliper beam
    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = 6;
    drawRoundedRect(ctx, -8, -5.5, armLen, 11, 3);
    const brass = ctx.createLinearGradient(0, -6, 0, 6);
    brass.addColorStop(0, '#fef08a');
    brass.addColorStop(0.5, '#d4af37');
    brass.addColorStop(1, '#854d0e');
    ctx.fillStyle = brass;
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = '#422006';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // Engraved vernier tick marks along brass beam
    ctx.strokeStyle = '#422006';
    ctx.lineWidth = 1.1;
    for (let tick = 16; tick < armLen - 10; tick += 10) {
      ctx.beginPath();
      ctx.moveTo(tick, -5);
      ctx.lineTo(tick, tick % 20 === 6 ? 1.5 : -1.5);
      ctx.stroke();
    }

    // Sliding micrometer jaw + dial indicator at stone's inner striking band
    drawRoundedRect(ctx, jawTouchDist - 5, -18, 10, 28, 2);
    ctx.fillStyle = '#e2e8f0';
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.stroke();

    // Dial gauge face
    ctx.beginPath();
    ctx.arc(jawTouchDist, -24, 13, 0, Math.PI * 2);
    ctx.fillStyle = '#f8fafc';
    ctx.fill();
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = '#ca8a04';
    ctx.stroke();
    ctx.strokeStyle = '#dc2638';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(jawTouchDist, -24);
    ctx.lineTo(jawTouchDist + 7, -29);
    ctx.stroke();

    // Brass center tee-pin hub
    ctx.beginPath();
    ctx.arc(0, 0, 9, 0, Math.PI * 2);
    ctx.fillStyle = '#eab308';
    ctx.fill();
    ctx.strokeStyle = '#422006';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();

    // Register entire caliper beam + dial corridor as obstacles so callout pills never touch them!
    for (const frac of [0.35, 0.7, 1.0]) {
      const bx = tee.x + Math.cos(ang) * (jawTouchDist * frac);
      const by = tee.y + Math.sin(ang) * (jawTouchDist * frac);
      labelObstacles.push({ kind: 'caliperArm', x: bx - 16, y: by - 16, w: 32, h: 32 });
    }
    const dialWorldX = tee.x + Math.cos(ang) * jawTouchDist - Math.sin(ang) * (-24);
    const dialWorldY = tee.y + Math.sin(ang) * jawTouchDist + Math.cos(ang) * (-24);
    labelObstacles.push({ kind: 'caliperDial', x: dialWorldX - 24, y: dialWorldY - 24, w: 48, h: 48 });
  }

  // 2. Non-overlapping Distance Callout Pills for Top 3 Stones in House
  const preferredSets = [
    [
      { dx: -135, dy: -112 },
      { dx: -155, dy: -88 },
      { dx: 0, dy: -128 },
    ],
    [
      { dx: 78, dy: 96 },
      { dx: 96, dy: 118 },
      { dx: 115, dy: -115 },
    ],
    [
      { dx: -125, dy: 82 },
      { dx: -95, dy: 108 },
      { dx: 0, dy: 112 },
    ],
  ];

  const topThree = rankedStones.slice(0, 3);
  topThree.forEach((entry, idx) => {
    const st = entry.stone;
    const sp = camera.toPx(st.x, st.y);
    const teamUp = st.team === 'crimson' ? 'CRIMSON' : 'GOLD';
    const statusTag = idx === 0 ? 'SHOT' : entry.counts ? 'COUNTS' : 'OUT';
    const labelText = `#${idx + 1} ${teamUp} ${entry.edgeDistFt.toFixed(2)} ft · ${statusTag}`;

    ctx.font = '800 17px system-ui, -apple-system, sans-serif';
    const pillW = Math.ceil(ctx.measureText(labelText).width) + 28;
    const rect = placeCalloutWithCollisionAvoidance(
      sp,
      { w: pillW, h: 36 },
      labelObstacles,
      bounds,
      preferredSets[idx] ?? null,
    );

    const borderColor = entry.counts
      ? st.team === 'crimson'
        ? '#f43f5e'
        : '#facc15'
      : '#94a3b8';

    drawStyledCalloutPill(
      ctx,
      rect,
      sp,
      {
        text: labelText,
        borderColor,
        textColor: entry.counts ? '#ffffff' : '#e2e8f0',
        fontPx: 17,
      },
      debugCallouts,
    );
  });
}
