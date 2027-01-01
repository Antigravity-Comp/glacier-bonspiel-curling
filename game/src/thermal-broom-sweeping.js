// Thermal Flash-Melt Broom Sweeping & Counterfactual Dual-Arc Trajectory Model.
// Models transient microscopic water-film lubrication from twin synthetic brooms scrubbing
// ahead of the running band, extending carry distance (+3.5..+4.8 ft) and holding line straighter.

import { WCF_SHEET_GEOMETRY, simulateStoneTrajectoryToRest } from './asymmetric-pebble-physics.js';

export function createThermalPebbleGrid(cols = 88, rows = 34) {
  return {
    cols,
    rows,
    minXFt: -29.0,
    maxXFt: 8.0,
    minYFt: -7.2,
    maxYFt: 7.2,
    cells: new Float32Array(cols * rows),
  };
}

export function applyThermalBroomFlashMelt(thermalGrid, stone, scrubIntensity, dtSec, brushMarks = null) {
  const clampedScrub = Math.max(0, Math.min(1, scrubIntensity));
  if (clampedScrub <= 0.01 || !stone || !stone.inPlay) return 0;

  const speed = Math.hypot(stone.vx, stone.vy);
  if (speed < 0.12) return 0;

  const dirX = stone.vx / speed;
  const dirY = stone.vy / speed;
  // Twin brooms scrub 0.65 ft to 1.35 ft immediately ahead of the leading granite striking band.
  const leadX = stone.x + dirX * 0.85;
  const leadY = stone.y + dirY * 0.85;

  const spanX = thermalGrid.maxXFt - thermalGrid.minXFt;
  const spanY = thermalGrid.maxYFt - thermalGrid.minYFt;
  const centerCol = Math.floor(((leadX - thermalGrid.minXFt) / spanX) * thermalGrid.cols);
  const centerRow = Math.floor(((leadY - thermalGrid.minYFt) / spanY) * thermalGrid.rows);

  const heatDeposit = clampedScrub * dtSec * 5.6;
  for (let dr = -1; dr <= 1; dr++) {
    const r = centerRow + dr;
    if (r < 0 || r >= thermalGrid.rows) continue;
    for (let dc = -1; dc <= 2; dc++) {
      const c = centerCol + dc;
      if (c < 0 || c >= thermalGrid.cols) continue;
      const falloff = dr === 0 && (dc === 0 || dc === 1) ? 1.0 : 0.52;
      const idx = r * thermalGrid.cols + c;
      thermalGrid.cells[idx] = Math.min(1.0, thermalGrid.cells[idx] + heatDeposit * falloff);
    }
  }

  if (brushMarks) {
    const last = brushMarks.length > 0 ? brushMarks[brushMarks.length - 1] : null;
    if (!last || Math.hypot(leadX - last.x, leadY - last.y) >= 0.24) {
      brushMarks.push({
        x: leadX,
        y: leadY,
        stoneX: stone.x,
        stoneY: stone.y,
        dirX,
        dirY,
        intensity: clampedScrub,
        phase: (brushMarks.length * 0.85) % (Math.PI * 2),
        life: 1.0,
      });
      if (brushMarks.length > 160) brushMarks.shift();
    }
  }

  return sampleThermalMeltAtStone(thermalGrid, leadX, leadY);
}

export function sampleThermalMeltAtStone(thermalGrid, xFt, yFt) {
  const spanX = thermalGrid.maxXFt - thermalGrid.minXFt;
  const spanY = thermalGrid.maxYFt - thermalGrid.minYFt;
  const c = Math.floor(((xFt - thermalGrid.minXFt) / spanX) * thermalGrid.cols);
  const r = Math.floor(((yFt - thermalGrid.minYFt) / spanY) * thermalGrid.rows);
  if (c < 0 || c >= thermalGrid.cols || r < 0 || r >= thermalGrid.rows) return 0;
  return thermalGrid.cells[r * thermalGrid.cols + c];
}

export function decayIcePebbleThermalTrail(thermalGrid, brushMarks, dtSec) {
  const refreezeFactor = Math.max(0, 1 - dtSec * 0.26);
  const cells = thermalGrid.cells;
  for (let i = 0; i < cells.length; i++) {
    if (cells[i] > 0.002) cells[i] *= refreezeFactor;
    else cells[i] = 0;
  }
  if (brushMarks) {
    for (let i = brushMarks.length - 1; i >= 0; i--) {
      brushMarks[i].life -= dtSec * 0.11;
      if (brushMarks[i].life <= 0.02) brushMarks.splice(i, 1);
    }
  }
}

export function computeSweptVsUnsweptCounterfactual(deliveryState, stationaryStones = []) {
  const baseStone = {
    x: deliveryState.x ?? WCF_SHEET_GEOMETRY.releaseXFt,
    y: deliveryState.y ?? 0,
    vx: deliveryState.vx,
    vy: deliveryState.vy,
    omega: deliveryState.omega ?? (deliveryState.handleTurn >= 0 ? 1.8 : -1.8),
    handleTurn: deliveryState.handleTurn ?? 1,
    team: deliveryState.team ?? 'crimson',
  };

  const unswept = simulateStoneTrajectoryToRest(baseStone, stationaryStones, () => 0);
  const swept = simulateStoneTrajectoryToRest(baseStone, stationaryStones, () => 0.96);

  const carryDeltaFt = Math.hypot(
    swept.restX - unswept.restX,
    swept.restY - unswept.restY,
  );
  const holdLineDeltaFt = Math.abs(unswept.restY - swept.restY);

  return {
    unswept,
    swept,
    carryDeltaFt,
    holdLineDeltaFt,
    tempRiseCelsius: 1.8,
    dragReductionPct: 24,
  };
}
