// Authentic Heritage Arena Hang-Card Scoreboard, Diegetic Control Deck & Match Summary HUD.
// Renders traditional curling club end-by-end hang-cards, Hammer badge, remaining stone pips,
// exact weight/turn/sweep telemetry, and end-of-match physics summary panel.

function fillRoundRect(ctx, x, y, w, h, r, fill, stroke = null, lineW = 1.5) {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.lineWidth = lineW;
    ctx.strokeStyle = stroke;
    ctx.stroke();
  }
}

function drawHammerIcon(ctx, cx, cy, scale = 1) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);
  ctx.rotate(-0.42);
  // Wooden handle
  fillRoundRect(ctx, -2.5, -2, 5, 17, 2, '#d97706', '#451a03', 1.2);
  // Forged gold hammer head
  fillRoundRect(ctx, -9.5, -9, 19, 8.5, 2.2, '#facc15', '#422006', 1.4);
  ctx.restore();
}

export function renderArenaHangCardScoreboard(ctx, matchState, viewportWidth = 1280) {
  ctx.save();

  // Dark Alpine Spruce & Brushed Brass Backboard Frame
  const boardGrad = ctx.createLinearGradient(0, 0, 0, 102);
  boardGrad.addColorStop(0, '#121f30');
  boardGrad.addColorStop(0.88, '#0c1623');
  boardGrad.addColorStop(1, '#1e293b');
  ctx.fillStyle = boardGrad;
  ctx.fillRect(0, 0, viewportWidth, 102);

  ctx.fillStyle = '#c59b38';
  ctx.fillRect(0, 100, viewportWidth, 2.5);

  // Left: Heritage Club Crest & End Status Banner
  fillRoundRect(ctx, 20, 11, 316, 80, 10, 'rgba(15, 27, 45, 0.95)', '#c59b38', 1.8);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = '900 19px system-ui, -apple-system, sans-serif';
  ctx.fillStyle = '#f8fafc';
  ctx.fillText('GLACIER BONSPIEL', 36, 33);

  const statusLine = matchState.statusBanner || `END ${matchState.endNumber} OF ${matchState.maxEnds} · LAST STONE`;
  fillRoundRect(ctx, 34, 50, 286, 30, 6, '#172a45', '#38bdf8', 1.4);
  ctx.font = '800 14px system-ui, -apple-system, sans-serif';
  ctx.fillStyle = '#7dd3fc';
  ctx.fillText(statusLine, 46, 65.5);

  // Center: Authentic 8-End + TOT Hang-Card Scoreboard
  const tableX = 352;
  const colW = 42;
  const totW = 58;
  const teamLabelW = 152;
  const totalTableW = teamLabelW + colW * 8 + totW + 20;

  fillRoundRect(ctx, tableX, 8, totalTableW, 86, 10, '#0a1320', '#475569', 1.5);

  // Column headers: TEAM | 1..8 | TOT
  ctx.font = '800 12px system-ui, -apple-system, sans-serif';
  ctx.fillStyle = '#94a3b8';
  ctx.textAlign = 'center';
  for (let e = 1; e <= 8; e++) {
    const cx = tableX + teamLabelW + (e - 0.5) * colW;
    ctx.fillStyle = e === matchState.endNumber ? '#38bdf8' : '#94a3b8';
    ctx.fillText(String(e), cx, 20);
  }
  ctx.fillStyle = '#facc15';
  ctx.fillText('TOT', tableX + teamLabelW + 8 * colW + totW * 0.5 + 4, 20);

  const rows = [
    { key: 'crimson', name: 'CRIMSON', dotColor: '#ef4444', rowY: 31 },
    { key: 'gold', name: 'GOLD', dotColor: '#eab308', rowY: 61 },
  ];

  for (const row of rows) {
    const y = row.rowY;
    // Team stone emblem
    ctx.beginPath();
    ctx.arc(tableX + 20, y + 13, 8.5, 0, Math.PI * 2);
    ctx.fillStyle = row.dotColor;
    ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = '#f8fafc';
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.font = '800 15px system-ui, -apple-system, sans-serif';
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(row.name, tableX + 35, y + 13.5);

    // Hammer Icon next to the team holding Last-Stone Advantage!
    if (matchState.hammerTeam === row.key) {
      fillRoundRect(ctx, tableX + 111, y + 2, 34, 22, 5, 'rgba(250, 204, 21, 0.18)', '#facc15', 1.3);
      drawHammerIcon(ctx, tableX + 128, y + 13, 0.78);
    }

    // Physical Hang-Cards for Ends 1..8
    ctx.textAlign = 'center';
    for (let e = 0; e < 8; e++) {
      const cardX = tableX + teamLabelW + e * colW + 4;
      const val = matchState.endScores?.[row.key]?.[e];
      const isCurrent = e + 1 === matchState.endNumber && val === null;

      if (val !== null && val !== undefined) {
        const scored = val > 0;
        fillRoundRect(
          ctx,
          cardX,
          y + 1,
          colW - 8,
          24,
          4,
          scored ? '#f8fafc' : '#1e293b',
          scored ? '#cbd5e1' : '#334155',
          1.2,
        );
        // Hang-card brass pin hole
        ctx.fillStyle = scored ? '#64748b' : '#475569';
        ctx.beginPath();
        ctx.arc(cardX + (colW - 8) * 0.5, y + 4.5, 1.4, 0, Math.PI * 2);
        ctx.fill();

        ctx.font = '900 15px system-ui, -apple-system, sans-serif';
        ctx.fillStyle = scored ? '#0f172a' : '#94a3b8';
        ctx.fillText(String(val), cardX + (colW - 8) * 0.5, y + 15);
      } else if (isCurrent) {
        fillRoundRect(ctx, cardX, y + 1, colW - 8, 24, 4, 'rgba(56, 189, 248, 0.16)', '#38bdf8', 1.4);
        ctx.font = '800 12px system-ui, -apple-system, sans-serif';
        ctx.fillStyle = '#7dd3fc';
        ctx.fillText('•', cardX + (colW - 8) * 0.5, y + 14);
      } else {
        fillRoundRect(ctx, cardX, y + 1, colW - 8, 24, 4, '#111c2d', '#1e293b', 1);
      }
    }

    // Total Score Card
    const totCardX = tableX + teamLabelW + 8 * colW + 8;
    fillRoundRect(ctx, totCardX, y + 1, totW - 8, 24, 5, '#fef9c3', '#ca8a04', 1.6);
    ctx.font = '900 17px system-ui, -apple-system, sans-serif';
    ctx.fillStyle = '#0f172a';
    ctx.fillText(String(matchState.scores[row.key]), totCardX + (totW - 8) * 0.5, y + 14);
  }

  // Right: Remaining Stones Rack & Hammer Advantage Indicator
  const rackX = tableX + totalTableW + 14;
  const rackW = viewportWidth - rackX - 20;
  fillRoundRect(ctx, rackX, 11, rackW, 80, 10, 'rgba(15, 27, 45, 0.95)', '#475569', 1.5);

  ctx.textAlign = 'left';
  ctx.font = '800 13px system-ui, -apple-system, sans-serif';
  ctx.fillStyle = '#facc15';
  ctx.fillText(`HAMMER: ${matchState.hammerTeam.toUpperCase()}`, rackX + 14, 28);

  const remC = matchState.stonesRemaining?.crimson ?? 0;
  const remG = matchState.stonesRemaining?.gold ?? 0;
  const pipRows = [
    { label: 'CRM', count: remC, color: '#ef4444', y: 50 },
    { label: 'GLD', count: remG, color: '#eab308', y: 73 },
  ];
  for (const pr of pipRows) {
    ctx.font = '800 12px system-ui, -apple-system, sans-serif';
    ctx.fillStyle = '#cbd5e1';
    ctx.fillText(pr.label, rackX + 14, pr.y);
    for (let i = 0; i < 8; i++) {
      const px = rackX + 56 + i * 19;
      ctx.beginPath();
      ctx.arc(px, pr.y - 1, 6.2, 0, Math.PI * 2);
      if (i < pr.count) {
        ctx.fillStyle = pr.color;
        ctx.fill();
        ctx.strokeStyle = '#f8fafc';
        ctx.lineWidth = 1.2;
        ctx.stroke();
      } else {
        ctx.fillStyle = 'rgba(51, 65, 85, 0.45)';
        ctx.fill();
      }
    }
  }

  ctx.restore();
}

export function renderDiegeticDeliveryControlDeck(ctx, controlsState, viewportWidth = 1280, viewportHeight = 800) {
  const deckY = 682;
  const deckH = viewportHeight - deckY;
  ctx.save();

  const bg = ctx.createLinearGradient(0, deckY, 0, viewportHeight);
  bg.addColorStop(0, '#0f1c2e');
  bg.addColorStop(1, '#08101b');
  ctx.fillStyle = bg;
  ctx.fillRect(0, deckY, viewportWidth, deckH);
  ctx.fillStyle = '#334155';
  ctx.fillRect(0, deckY, viewportWidth, 2);

  // Card 1: Delivery Weight Gauge & Preset Bar (x = 20..448)
  fillRoundRect(ctx, 20, deckY + 12, 428, 94, 10, '#132338', '#38bdf8', 1.6);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = '800 12px system-ui, -apple-system, sans-serif';
  ctx.fillStyle = '#94a3b8';
  ctx.fillText('WEIGHT [DRAG / W·S]', 36, deckY + 30);

  ctx.textAlign = 'right';
  ctx.font = '900 17px system-ui, -apple-system, sans-serif';
  ctx.fillStyle = '#38bdf8';
  ctx.fillText(`${controlsState.weightPresetLabel} · ${controlsState.speedMps.toFixed(2)} m/s`, 432, deckY + 30);

  // Segmented Weight Meter (GUARD 1.96 | DRAW 2.24 | CONTROL 2.95 | PEEL 3.62)
  const barX = 36;
  const barY = deckY + 48;
  const barW = 396;
  fillRoundRect(ctx, barX, barY, barW, 18, 6, '#091320', '#475569', 1.2);

  const mapSpeedToNorm = (s) => Math.max(0.05, Math.min(0.98, (s - 1.8) / (3.8 - 1.8)));
  const normWeight = mapSpeedToNorm(controlsState.speedMps);
  const meterGrad = ctx.createLinearGradient(barX, 0, barX + barW, 0);
  meterGrad.addColorStop(0, '#38bdf8');
  meterGrad.addColorStop(0.45, '#22d3ee');
  meterGrad.addColorStop(0.75, '#facc15');
  meterGrad.addColorStop(1, '#fb7185');
  fillRoundRect(ctx, barX + 2, barY + 2, (barW - 4) * normWeight, 14, 4, meterGrad);

  // Marker needle aligned cleanly to exact preset positions
  const needleX = barX + 2 + (barW - 4) * normWeight;
  fillRoundRect(ctx, needleX - 3, barY - 3, 6, 24, 2, '#ffffff', '#0f172a', 1.4);

  const zones = [
    { x: barX + 2 + (barW - 4) * mapSpeedToNorm(1.96), t: 'GUARD' },
    { x: barX + 2 + (barW - 4) * mapSpeedToNorm(2.24), t: 'DRAW' },
    { x: barX + 2 + (barW - 4) * mapSpeedToNorm(2.95), t: 'CONTROL' },
    { x: barX + 2 + (barW - 4) * mapSpeedToNorm(3.62), t: 'PEEL' },
  ];
  ctx.textAlign = 'center';
  ctx.font = '800 11px system-ui, -apple-system, sans-serif';
  for (const z of zones) {
    ctx.fillStyle = z.t === controlsState.weightPresetLabel ? '#f8fafc' : '#64748b';
    ctx.fillText(z.t, z.x, deckY + 84);
  }

  // Card 2: Handle Curl Turn & Broom Line Aim (x = 462..784)
  fillRoundRect(ctx, 462, deckY + 12, 322, 94, 10, '#132338', '#475569', 1.5);
  ctx.textAlign = 'left';
  ctx.font = '800 13px system-ui, -apple-system, sans-serif';
  ctx.fillStyle = '#94a3b8';
  ctx.fillText('HANDLE TURN [Q·E] & AIM [A·D]', 478, deckY + 30);

  const isCW = controlsState.handleTurn >= 0;
  fillRoundRect(
    ctx,
    478,
    deckY + 46,
    144,
    44,
    8,
    isCW ? 'rgba(34, 211, 238, 0.2)' : 'rgba(250, 204, 21, 0.2)',
    isCW ? '#22d3ee' : '#facc15',
    1.8,
  );
  ctx.font = '900 16px system-ui, -apple-system, sans-serif';
  ctx.fillStyle = '#f8fafc';
  ctx.fillText(isCW ? 'IN-TURN CW ↻' : 'OUT-TURN CCW ↺', 490, deckY + 69);

  fillRoundRect(ctx, 632, deckY + 46, 136, 44, 8, '#0b1626', '#334155', 1.4);
  ctx.font = '800 14px system-ui, -apple-system, sans-serif';
  ctx.fillStyle = '#cbd5e1';
  const aimSign = controlsState.aimAngleDeg >= 0 ? '+' : '';
  ctx.fillText(`AIM ${aimSign}${controlsState.aimAngleDeg.toFixed(1)}°`, 646, deckY + 69);

  // Card 3: Thermal Broom Sweep & Tactical Mode Controls (x = 798..1260)
  const sweeping = controlsState.isSweeping;
  fillRoundRect(
    ctx,
    798,
    deckY + 12,
    462,
    94,
    10,
    sweeping ? 'rgba(8, 47, 73, 0.92)' : '#132338',
    sweeping ? '#22d3ee' : '#475569',
    sweeping ? 2.2 : 1.5,
  );
  ctx.textAlign = 'left';
  ctx.font = '800 12px system-ui, -apple-system, sans-serif';
  ctx.fillStyle = sweeping ? '#67e8f9' : '#94a3b8';
  ctx.fillText('BROOM SWEEP [SPACE]', 814, deckY + 30);

  ctx.textAlign = 'right';
  ctx.font = '900 14px system-ui, -apple-system, sans-serif';
  ctx.fillStyle = sweeping ? '#22d3ee' : '#e2e8f0';
  ctx.fillText(
    sweeping ? 'ACTIVE · DRAG −24% · +4.2 ft' : 'HOLD SPACE IN FLIGHT',
    1244,
    deckY + 30,
  );

  const pills = [
    { txt: `[T] AI: ${controlsState.showTacticalPlans ? 'ON' : 'OFF'}`, active: controlsState.showTacticalPlans },
    { txt: `[Z] CALIPER`, active: controlsState.caliperZoom },
    { txt: `[P] PUZZLE ${controlsState.puzzleLabel}`, active: controlsState.mode === 'puzzle' },
    { txt: `[2] ${controlsState.mode === '2p' ? '2P MODE' : 'VS AI'}`, active: controlsState.mode === '2p' },
  ];
  const slotW = (462 - 28 - 24) / 4;
  ctx.textAlign = 'center';
  ctx.font = '800 11px system-ui, -apple-system, sans-serif';
  pills.forEach((p, idx) => {
    const px = 812 + idx * (slotW + 8);
    fillRoundRect(
      ctx,
      px,
      deckY + 52,
      slotW,
      36,
      7,
      p.active ? 'rgba(56, 189, 248, 0.24)' : '#0b1626',
      p.active ? '#38bdf8' : '#334155',
      1.4,
    );
    ctx.fillStyle = p.active ? '#f8fafc' : '#cbd5e1';
    ctx.fillText(p.txt, px + slotW * 0.5, deckY + 70.5);
  });

  ctx.restore();
}

export function renderBonspielMatchSummaryPanel(ctx, matchState, rankedStones, telemetry, panelRect = { x: 744, y: 112, w: 512, h: 564 }) {
  const { x, y, w, h } = panelRect;
  ctx.save();

  fillRoundRect(ctx, x, y, w, h, 14, 'rgba(12, 23, 38, 0.97)', '#c59b38', 2.2);

  // Header Banner: Championship Outcome
  fillRoundRect(ctx, x + 18, y + 18, w - 36, 86, 10, '#172b46', '#f43f5e', 2);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = '900 24px system-ui, -apple-system, sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(matchState.summaryHeadline || 'CRIMSON SCORES 2 · WINS 8–6', x + 32, y + 46);

  ctx.font = '800 13px system-ui, -apple-system, sans-serif';
  ctx.fillStyle = '#fda4af';
  ctx.fillText(matchState.summarySubline || 'OFFICIAL MICROMETER MEASURE · HAMMER CONVERTED', x + 32, y + 80);

  // Section 1: Official Micrometer Stone Standings
  ctx.font = '800 14px system-ui, -apple-system, sans-serif';
  ctx.fillStyle = '#94a3b8';
  ctx.fillText('OFFICIAL TEE-PIN MICROMETER STANDINGS', x + 22, y + 128);

  const topRows = rankedStones.slice(0, 3);
  topRows.forEach((entry, i) => {
    const ry = y + 146 + i * 44;
    const isCounting = entry.counts;
    fillRoundRect(
      ctx,
      x + 20,
      ry,
      w - 40,
      38,
      8,
      isCounting ? 'rgba(225, 29, 72, 0.18)' : '#0d192b',
      isCounting ? '#fb7185' : '#334155',
      1.4,
    );
    ctx.beginPath();
    ctx.arc(x + 40, ry + 19, 8.5, 0, Math.PI * 2);
    ctx.fillStyle = entry.stone.team === 'crimson' ? '#ef4444' : '#eab308';
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.font = '800 16px system-ui, -apple-system, sans-serif';
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(`#${i + 1} ${entry.stone.team.toUpperCase()}`, x + 58, ry + 19.5);

    ctx.textAlign = 'right';
    ctx.fillStyle = isCounting ? '#fde047' : '#94a3b8';
    const badge = i === 0 ? 'SHOT (+1)' : isCounting ? 'COUNTS (+1)' : 'OUTSIDE';
    ctx.fillText(`${entry.edgeDistFt.toFixed(2)} ft · ${badge}`, x + w - 34, ry + 19.5);
  });

  // Section 2: Last-Stone Shot Physics Telemetry Breakdown
  const telY = y + 292;
  ctx.textAlign = 'left';
  ctx.font = '800 14px system-ui, -apple-system, sans-serif';
  ctx.fillStyle = '#94a3b8';
  ctx.fillText('LAST-STONE TRIBOLOGY & SHOT TELEMETRY', x + 22, telY);

  const metrics = [
    { label: 'RELEASE WEIGHT', val: telemetry?.weight ?? 'DRAW · 2.24 m/s' },
    { label: 'PEBBLE CURL', val: telemetry?.curl ?? '+2.68 ft (IN-TURN CW)' },
    { label: 'THERMAL SWEEP', val: telemetry?.sweep ?? '+4.18 ft CARRY' },
    { label: 'FINAL TEE REST', val: telemetry?.rest ?? '0.19 ft (BUTTON)' },
  ];
  metrics.forEach((m, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const cw = (w - 52) * 0.5;
    const cx = x + 20 + col * (cw + 12);
    const cy = telY + 16 + row * 64;
    fillRoundRect(ctx, cx, cy, cw, 54, 8, '#0d192b', '#334155', 1.4);
    ctx.textAlign = 'left';
    ctx.font = '800 11px system-ui, -apple-system, sans-serif';
    ctx.fillStyle = '#64748b';
    ctx.fillText(m.label, cx + 12, cy + 17);
    ctx.font = '900 16px system-ui, -apple-system, sans-serif';
    ctx.fillStyle = '#38bdf8';
    ctx.fillText(m.val, cx + 12, cy + 38);
  });

  // Section 3: Crisp Action Buttons
  const btnY = y + h - 76;
  const btns = [
    { label: 'NEW MATCH [SPACE / R]', bg: '#dc2638', border: '#fda4af', w: 164 },
    { label: 'CHALLENGE PUZZLES [P]', bg: '#0f2942', border: '#38bdf8', w: 168 },
    { label: '2P HOT-SEAT [2]', bg: '#0f2942', border: '#facc15', w: 124 },
  ];
  let bx = x + 20;
  ctx.textAlign = 'center';
  ctx.font = '800 10.5px system-ui, -apple-system, sans-serif';
  for (const b of btns) {
    fillRoundRect(ctx, bx, btnY, b.w, 54, 9, b.bg, b.border, 1.8);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(b.label, bx + b.w * 0.5, btnY + 27.5);
    bx += b.w + 8;
  }

  ctx.restore();
}

export function renderTopSceneModeBanner(ctx, title, subtitle, x = 38, y = 116) {
  ctx.save();
  ctx.font = '900 18px system-ui, -apple-system, sans-serif';
  const w1 = ctx.measureText(title).width;
  ctx.font = '700 13px system-ui, -apple-system, sans-serif';
  const w2 = subtitle ? ctx.measureText(subtitle).width : 0;
  const boxW = Math.ceil(Math.max(w1, w2)) + 34;
  const boxH = subtitle ? 52 : 34;

  fillRoundRect(ctx, x, y, boxW, boxH, 9, 'rgba(10, 20, 34, 0.92)', '#facc15', 2);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = '900 18px system-ui, -apple-system, sans-serif';
  ctx.fillStyle = '#fef9c3';
  ctx.fillText(title, x + 16, subtitle ? y + 19 : y + 17);
  if (subtitle) {
    ctx.font = '700 13px system-ui, -apple-system, sans-serif';
    ctx.fillStyle = '#cbd5e1';
    ctx.fillText(subtitle, x + 16, y + 38);
  }
  ctx.restore();
  return { kind: 'banner', x: x - 6, y: y - 6, w: boxW + 12, h: boxH + 12 };
}
