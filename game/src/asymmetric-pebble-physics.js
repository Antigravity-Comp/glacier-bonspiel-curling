// Asymmetric Pebble-Nip Curl Physics (WCF 1:1 Sheet Geometry & Tribology).
// Models running-band friction asymmetry across micro-pebbled ice crowns so draws curl
// smoothly with late finish while high-weight takeouts hold a true line.

export const WCF_SHEET_GEOMETRY = Object.freeze({
  releaseXFt: -27.0,
  hogLineXFt: -21.0,
  teeLineXFt: 0.0,
  backLineXFt: 6.0,
  hackXFt: 9.25,
  sheetHalfWidthFt: 7.1,
  ring12RadiusFt: 6.0,
  ring8RadiusFt: 4.0,
  ring4RadiusFt: 2.0,
  buttonRadiusFt: 0.5,
  pinholeRadiusFt: 0.09,
  stoneRadiusFt: 0.475,
  stoneMassKg: 19.1,
  gravityFtPerSec2: 32.174,
});

export const SHOT_WEIGHT_PRESETS = Object.freeze([
  { id: 'GUARD', label: 'GUARD', speedMps: 1.96, speedFtPerSec: 6.43, zoneDesc: 'FGZ Guard (-12 ft)' },
  { id: 'DRAW', label: 'DRAW', speedMps: 2.24, speedFtPerSec: 7.35, zoneDesc: 'Tee / Button (0 ft)' },
  { id: 'CONTROL', label: 'CONTROL', speedMps: 2.95, speedFtPerSec: 9.68, zoneDesc: 'Hit & Stay' },
  { id: 'PEEL', label: 'PEEL', speedMps: 3.62, speedFtPerSec: 11.88, zoneDesc: 'Double Takeout' },
]);

export function computeLeftRightNipFrictionAsymmetry(speedFtPerSec, spinRateRad, sweepMeltFactor = 0) {
  const clampedMelt = Math.max(0, Math.min(1, sweepMeltFactor));
  const safeSpeed = Math.max(0.04, speedFtPerSec);

  // Base pebble drag increases gently at low velocity as the granite running band settles onto pebble peaks.
  const lowSpeedSink = 1 + 0.16 / (0.55 + safeSpeed * 0.85);
  const baseDecelFtPerSec2 = 1.075 * lowSpeedSink * (1 - 0.195 * clampedMelt);

  // Lateral asymmetric nip-and-pivot acceleration curls the stone in the direction of its leading-edge turn:
  // handleTurn = +1 (IN-TURN CW) curls toward +y when moving +x; handleTurn = -1 (OUT-TURN CCW) curls toward -y.
  const spinSign = spinRateRad >= 0 ? 1 : -1;
  const spinMag = Math.min(4.5, Math.max(0.15, Math.abs(spinRateRad)));
  const curlAccelFtPerSec2 =
    spinSign *
    0.268 *
    (1 - 0.39 * clampedMelt) *
    Math.pow(spinMag, 0.28) /
    Math.pow(safeSpeed + 1.05, 0.48);

  const angularDragRadPerSec2 = 0.22 * (1 - 0.15 * clampedMelt);

  return {
    longitudinalDecel: baseDecelFtPerSec2,
    lateralCurlAccel: curlAccelFtPerSec2,
    angularDecel: angularDragRadPerSec2,
  };
}

export function stepAsymmetricPebbleStone(stone, dtSec, sweepMeltFactor = 0) {
  if (!stone.inPlay) return stone;
  const speed = Math.hypot(stone.vx, stone.vy);
  if (speed < 0.018) {
    stone.vx = 0;
    stone.vy = 0;
    stone.omega = 0;
    stone.moving = false;
    return stone;
  }

  stone.moving = true;
  const { longitudinalDecel, lateralCurlAccel, angularDecel } =
    computeLeftRightNipFrictionAsymmetry(speed, stone.omega || stone.handleTurn * 1.6, sweepMeltFactor);

  const dirX = stone.vx / speed;
  const dirY = stone.vy / speed;
  // Right-hand perpendicular to velocity in screen/sheet coords (+x right, +y down) is (-dirY, dirX).
  const perpX = -dirY;
  const perpY = dirX;

  const nextSpeed = Math.max(0, speed - longitudinalDecel * dtSec);
  if (nextSpeed <= 0.015) {
    stone.x += dirX * speed * 0.5 * dtSec;
    stone.y += dirY * speed * 0.5 * dtSec;
    stone.vx = 0;
    stone.vy = 0;
    stone.omega = 0;
    stone.moving = false;
  } else {
    const dvPerp = lateralCurlAccel * dtSec;
    const rawVx = dirX * nextSpeed + perpX * dvPerp;
    const rawVy = dirY * nextSpeed + perpY * dvPerp;
    const rawMag = Math.hypot(rawVx, rawVy) || 1;
    stone.vx = (rawVx / rawMag) * nextSpeed;
    stone.vy = (rawVy / rawMag) * nextSpeed;
    stone.x += stone.vx * dtSec;
    stone.y += stone.vy * dtSec;

    const omegaSign = stone.omega >= 0 ? 1 : -1;
    const omegaMag = Math.max(0.18, Math.abs(stone.omega) - angularDecel * dtSec);
    stone.omega = omegaSign * omegaMag;
    stone.angle = (stone.angle || 0) + stone.omega * dtSec;
  }

  // WCF boundary checks: sideboard contact or completely over the back line removes the stone from play.
  const maxY = WCF_SHEET_GEOMETRY.sheetHalfWidthFt - WCF_SHEET_GEOMETRY.stoneRadiusFt;
  if (Math.abs(stone.y) > maxY || stone.x > WCF_SHEET_GEOMETRY.backLineXFt + WCF_SHEET_GEOMETRY.stoneRadiusFt) {
    stone.inPlay = false;
    stone.vx = 0;
    stone.vy = 0;
    stone.moving = false;
  }
  return stone;
}

export function simulateStoneTrajectoryToRest(initialStone, existingStones = [], sweepScheduleFn = () => 0) {
  const sim = {
    id: initialStone.id ?? 'preview',
    team: initialStone.team ?? 'crimson',
    x: initialStone.x,
    y: initialStone.y,
    vx: initialStone.vx,
    vy: initialStone.vy,
    omega: initialStone.omega ?? (initialStone.handleTurn >= 0 ? 1.8 : -1.8),
    handleTurn: initialStone.handleTurn ?? 1,
    angle: initialStone.angle ?? 0,
    inPlay: true,
    moving: true,
  };

  const path = [{ x: sim.x, y: sim.y, speed: Math.hypot(sim.vx, sim.vy), t: 0 }];
  const dt = 1 / 60;
  const hitRadius = WCF_SHEET_GEOMETRY.stoneRadiusFt * 2;
  let firstContact = null;
  let t = 0;

  for (let step = 0; step < 900; step++) {
    const sweep = sweepScheduleFn(sim, t);
    stepAsymmetricPebbleStone(sim, dt, sweep);
    t += dt;

    if (step % 3 === 0 || !sim.moving || !sim.inPlay) {
      path.push({ x: sim.x, y: sim.y, speed: Math.hypot(sim.vx, sim.vy), t });
    }

    for (let i = 0; i < existingStones.length; i++) {
      const other = existingStones[i];
      if (!other.inPlay) continue;
      const dx = other.x - sim.x;
      const dy = other.y - sim.y;
      const dist = Math.hypot(dx, dy);
      if (dist <= hitRadius) {
        firstContact = {
          stoneId: other.id,
          targetStone: other,
          x: sim.x,
          y: sim.y,
          vx: sim.vx,
          vy: sim.vy,
          t,
        };
        break;
      }
    }
    if (firstContact || !sim.moving || !sim.inPlay) break;
  }

  const startY = initialStone.y;
  const startSlopeY = initialStone.vy / Math.max(0.2, initialStone.vx);
  const projectedLinearY = startY + startSlopeY * (sim.x - initialStone.x);
  const lateralCurlFt = sim.y - projectedLinearY;

  return {
    finalStone: sim,
    path,
    firstContact,
    restX: sim.x,
    restY: sim.y,
    distFromTeeFt: Math.hypot(sim.x, sim.y),
    lateralCurlFt,
    durationSec: t,
  };
}
