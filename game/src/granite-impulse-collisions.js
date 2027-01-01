// Elastic Ailsa Granite Striking-Band Impulse Collisions & Spin-Gear Coupling.
// Resolves two-body momentum conservation, restitution (e = 0.93), and vulcanized
// striking-band tangential spin transfer across high-speed double-takeouts and freeze taps.

import { WCF_SHEET_GEOMETRY, stepAsymmetricPebbleStone } from './asymmetric-pebble-physics.js';

export const GRANITE_COLLISION_CONSTANTS = Object.freeze({
  restitution: 0.93,
  strikingBandFriction: 0.12,
  minImpactSpeedFtPerSec: 0.05,
});

export function resolveGraniteStoneElasticCollision(stoneA, stoneB) {
  if (!stoneA.inPlay || !stoneB.inPlay) return null;
  const rSum = WCF_SHEET_GEOMETRY.stoneRadiusFt * 2;
  const dx = stoneB.x - stoneA.x;
  const dy = stoneB.y - stoneA.y;
  const dist = Math.hypot(dx, dy);

  if (dist >= rSum || dist < 1e-6) return null;

  const nx = dx / dist;
  const ny = dy / dist;

  // Positional depenetration so stones never overlap on the ice.
  const overlap = rSum - dist + 0.0015;
  stoneA.x -= nx * overlap * 0.5;
  stoneA.y -= ny * overlap * 0.5;
  stoneB.x += nx * overlap * 0.5;
  stoneB.y += ny * overlap * 0.5;

  const rvx = stoneB.vx - stoneA.vx;
  const rvy = stoneB.vy - stoneA.vy;
  const relNormalSpeed = rvx * nx + rvy * ny;
  if (relNormalSpeed > 0) return null;

  const e = GRANITE_COLLISION_CONSTANTS.restitution;
  // Equal-mass Ailsa granite stones (mA = mB = 19.1 kg): j_n = -(1 + e) * v_rel_n / 2
  const normalImpulsePerMass = -(1 + e) * relNormalSpeed * 0.5;

  stoneA.vx -= normalImpulsePerMass * nx;
  stoneA.vy -= normalImpulsePerMass * ny;
  stoneB.vx += normalImpulsePerMass * nx;
  stoneB.vy += normalImpulsePerMass * ny;

  transferStrikingBandSpinImpulse(stoneA, stoneB, nx, ny, normalImpulsePerMass);

  stoneA.moving = Math.hypot(stoneA.vx, stoneA.vy) > 0.018;
  stoneB.moving = Math.hypot(stoneB.vx, stoneB.vy) > 0.018;

  return {
    contactX: (stoneA.x + stoneB.x) * 0.5,
    contactY: (stoneA.y + stoneB.y) * 0.5,
    normalX: nx,
    normalY: ny,
    impactSpeedFtPerSec: -relNormalSpeed,
    stoneAId: stoneA.id,
    stoneBId: stoneB.id,
  };
}

export function transferStrikingBandSpinImpulse(stoneA, stoneB, normalX, normalY, normalImpulsePerMass) {
  const tx = -normalY;
  const ty = normalX;
  const r = WCF_SHEET_GEOMETRY.stoneRadiusFt;

  // Relative peripheral velocity at the vulcanized striking-band contact point.
  const omegaA = stoneA.omega || 0;
  const omegaB = stoneB.omega || 0;
  const relTangentialVel =
    (stoneB.vx - stoneA.vx) * tx +
    (stoneB.vy - stoneA.vy) * ty -
    r * (omegaA + omegaB);

  const maxTangential = GRANITE_COLLISION_CONSTANTS.strikingBandFriction * Math.abs(normalImpulsePerMass);
  const jt = Math.max(-maxTangential, Math.min(maxTangential, -0.28 * relTangentialVel));

  stoneA.vx -= jt * tx;
  stoneA.vy -= jt * ty;
  stoneB.vx += jt * tx;
  stoneB.vy += jt * ty;

  // Cylinder moment of inertia I = 0.5 * m * r^2 -> delta_omega = (2 * jt) / r
  stoneA.omega = omegaA + (1.35 * jt) / r;
  stoneB.omega = omegaB + (1.35 * jt) / r;
  if (Math.abs(stoneB.omega) > 0.08) {
    stoneB.handleTurn = stoneB.omega >= 0 ? 1 : -1;
  }
}

export function stepMultiStoneCollisionSubsteps(stones, dtSec, getSweepFactorFn = () => 0, onImpactCallback = null) {
  const substeps = 6;
  const subDt = dtSec / substeps;
  const impacts = [];

  for (let s = 0; s < substeps; s++) {
    for (let i = 0; i < stones.length; i++) {
      const st = stones[i];
      if (!st.inPlay || !st.moving) continue;
      const sweep = getSweepFactorFn(st);
      stepAsymmetricPebbleStone(st, subDt, sweep);
    }

    for (let i = 0; i < stones.length; i++) {
      const a = stones[i];
      if (!a.inPlay) continue;
      for (let j = i + 1; j < stones.length; j++) {
        const b = stones[j];
        if (!b.inPlay) continue;
        if (!a.moving && !b.moving) continue;
        const hit = resolveGraniteStoneElasticCollision(a, b);
        if (hit && hit.impactSpeedFtPerSec > GRANITE_COLLISION_CONSTANTS.minImpactSpeedFtPerSec) {
          impacts.push(hit);
          if (onImpactCallback) onImpactCallback(hit);
        }
      }
    }
  }
  return impacts;
}

export function predictCollisionDeflectionVectors(strikerContactPos, strikerVel, targetStone, secondStone = null) {
  const a = {
    id: 'striker',
    inPlay: true,
    moving: true,
    x: strikerContactPos.x,
    y: strikerContactPos.y,
    vx: strikerVel.vx,
    vy: strikerVel.vy,
    omega: strikerVel.omega ?? 1.4,
    handleTurn: (strikerVel.omega ?? 1) >= 0 ? 1 : -1,
  };
  const b = {
    id: targetStone.id ?? 'target1',
    inPlay: true,
    moving: false,
    x: targetStone.x,
    y: targetStone.y,
    vx: 0,
    vy: 0,
    omega: 0,
    handleTurn: 1,
  };

  const hit1 = resolveGraniteStoneElasticCollision(a, b);
  let secondaryCarom = null;

  if (secondStone) {
    // Advance b along its post-impact line to see if it strikes the second stone of the pair!
    const speedB = Math.hypot(b.vx, b.vy);
    if (speedB > 0.4) {
      const dirBX = b.vx / speedB;
      const dirBY = b.vy / speedB;
      const toC_X = secondStone.x - b.x;
      const toC_Y = secondStone.y - b.y;
      const proj = toC_X * dirBX + toC_Y * dirBY;
      const perpDist = Math.abs(toC_X * (-dirBY) + toC_Y * dirBX);
      const twoR = WCF_SHEET_GEOMETRY.stoneRadiusFt * 2;
      if (proj > 0 && perpDist < twoR * 0.98) {
        const travel = Math.max(0, proj - Math.sqrt(Math.max(0, twoR * twoR - perpDist * perpDist)));
        const bAtC = {
          ...b,
          x: b.x + dirBX * travel,
          y: b.y + dirBY * travel,
        };
        const c = {
          id: secondStone.id ?? 'target2',
          inPlay: true,
          moving: false,
          x: secondStone.x,
          y: secondStone.y,
          vx: 0,
          vy: 0,
          omega: 0,
          handleTurn: -1,
        };
        const hit2 = resolveGraniteStoneElasticCollision(bAtC, c);
        if (hit2) {
          secondaryCarom = {
            contactX: bAtC.x,
            contactY: bAtC.y,
            primaryPostVx: bAtC.vx,
            primaryPostVy: bAtC.vy,
            secondVx: c.vx,
            secondVy: c.vy,
          };
        }
      }
    }
  }

  return {
    impact: hit1,
    strikerPostVel: { vx: a.vx, vy: a.vy },
    targetPostVel: { vx: b.vx, vy: b.vy },
    secondaryCarom,
  };
}
