// Counterfactual Skip AI & Hammer Win-Probability EV Planner.
// Evaluates last-stone (Hammer) advantage across end/score states and searches candidate
// curling draws around guards vs high-weight takeouts using deterministic physics rollouts.

import { WCF_SHEET_GEOMETRY, simulateStoneTrajectoryToRest } from './asymmetric-pebble-physics.js';
import { stepMultiStoneCollisionSubsteps, predictCollisionDeflectionVectors } from './granite-impulse-collisions.js';

export function evaluateHammerWinProbabilityEV(stones, endNumber, maxEnds, scoreDiffForTeam, teamHasHammer, evalTeam = 'crimson') {
  const houseLimit = WCF_SHEET_GEOMETRY.ring12RadiusFt + WCF_SHEET_GEOMETRY.stoneRadiusFt;
  const inHouse = stones
    .filter((s) => s.inPlay)
    .map((s) => ({ stone: s, dist: Math.hypot(s.x, s.y) }))
    .filter((entry) => entry.dist <= houseLimit)
    .sort((a, b) => a.dist - b.dist);

  let projectedEndPoints = 0;
  if (inHouse.length > 0) {
    const shotTeam = inHouse[0].stone.team;
    const firstOpp = inHouse.find((e) => e.stone.team !== shotTeam);
    const cutoff = firstOpp ? firstOpp.dist : Infinity;
    const count = inHouse.filter((e) => e.stone.team === shotTeam && e.dist < cutoff).length;
    projectedEndPoints = shotTeam === evalTeam ? count : -count;
  } else {
    // Blank end preserves hammer into the next end (+0.35 stone tactical value).
    projectedEndPoints = teamHasHammer ? 0.35 : -0.35;
  }

  const nextDiff = scoreDiffForTeam + projectedEndPoints;
  const endsRemaining = Math.max(0, maxEnds - endNumber);
  const nextHammerBonus =
    projectedEndPoints > 0
      ? -0.58
      : projectedEndPoints < 0
        ? 0.62
        : teamHasHammer
          ? 0.55
          : -0.55;

  const effectiveLead = nextDiff + (endsRemaining > 0 ? nextHammerBonus : 0);
  const scale = endsRemaining === 0 ? 2.15 : 1.15 / Math.sqrt(endsRemaining + 0.65);
  const winProb = 1 / (1 + Math.exp(-effectiveLead * scale));
  return {
    winProbability: Math.max(0.03, Math.min(0.98, winProb)),
    projectedEndPoints,
    shotStoneDistFt: inHouse[0]?.dist ?? null,
  };
}

function rolloutCandidateDelivery(candidate, existingStones, sweepFactor = 0.55) {
  const cloned = existingStones.map((s) => ({ ...s, moving: false, vx: 0, vy: 0, omega: 0 }));
  const thrown = {
    id: 'candidate-rock',
    team: candidate.team,
    x: WCF_SHEET_GEOMETRY.releaseXFt,
    y: candidate.startY ?? 0,
    vx: candidate.vx,
    vy: candidate.vy,
    omega: candidate.handleTurn >= 0 ? 1.8 : -1.8,
    handleTurn: candidate.handleTurn,
    angle: 0,
    inPlay: true,
    moving: true,
  };
  cloned.push(thrown);

  let firstImpact = null;
  const path = [{ x: thrown.x, y: thrown.y }];
  const dt = 1 / 30;
  for (let frame = 0; frame < 260; frame++) {
    const anyMoving = cloned.some((s) => s.inPlay && s.moving);
    if (!anyMoving) break;
    stepMultiStoneCollisionSubsteps(
      cloned,
      dt,
      (st) => (st.id === 'candidate-rock' ? sweepFactor : 0),
      (hit) => {
        if (!firstImpact) firstImpact = hit;
      },
    );
    if (thrown.inPlay && (frame % 2 === 0 || !thrown.moving)) {
      path.push({ x: thrown.x, y: thrown.y });
    }
  }

  return { settledStones: cloned, thrownFinal: thrown, path, firstImpact };
}

export function rankDrawVsTakeoutCounterfactualPlans(stones, activeTeam = 'crimson', endNumber = 8, scoreDiffForTeam = 0, hammerTeam = 'crimson') {
  const hasHammer = hammerTeam === activeTeam;
  const drawCandidates = [];
  const takeoutCandidates = [];

  // Search curling draw ports (both IN-TURN CW and OUT-TURN CCW across aim lanes and draw speeds).
  for (const handleTurn of [1, -1]) {
    for (let aimY = -4.2; aimY <= 4.2; aimY += 0.7) {
      for (const speedFt of [7.15, 7.42, 7.68]) {
        const dx = 27.0;
        const mag = Math.hypot(dx, aimY);
        const cand = {
          kind: 'DRAW',
          team: activeTeam,
          startY: 0,
          vx: (dx / mag) * speedFt,
          vy: (aimY / mag) * speedFt,
          handleTurn,
          speedMps: +(speedFt * 0.3048).toFixed(2),
        };
        const sim = rolloutCandidateDelivery(cand, stones, 0.65);
        const ev = evaluateHammerWinProbabilityEV(sim.settledStones, endNumber, 8, scoreDiffForTeam, hasHammer, activeTeam);
        // Penalize hitting a guard early when attempting a clean finesse draw.
        const guardPenalty = sim.firstImpact && sim.firstImpact.contactX < -5.5 ? 0.22 : 0;
        drawCandidates.push({
          ...cand,
          sim,
          winEv: Math.max(0.05, ev.winProbability - guardPenalty),
          projectedPoints: ev.projectedEndPoints,
        });
      }
    }
  }

  // Search high-weight takeout & double-takeout angles against opponent stones in or near the house.
  const oppTargets = stones.filter((s) => s.inPlay && s.team !== activeTeam && s.x > -7.0);
  for (const target of oppTargets) {
    for (const noseOffset of [-0.52, -0.26, 0, 0.26, 0.52]) {
      for (const handleTurn of [1, -1]) {
        const aimX = target.x - WCF_SHEET_GEOMETRY.releaseXFt;
        const aimY = target.y + noseOffset - handleTurn * 0.38;
        const mag = Math.hypot(aimX, aimY);
        const speedFt = 11.78;
        const cand = {
          kind: 'TAKEOUT',
          team: activeTeam,
          targetStone: target,
          startY: 0,
          vx: (aimX / mag) * speedFt,
          vy: (aimY / mag) * speedFt,
          handleTurn,
          speedMps: +(speedFt * 0.3048).toFixed(2),
        };
        const sim = rolloutCandidateDelivery(cand, stones, 0.25);
        const ev = evaluateHammerWinProbabilityEV(sim.settledStones, endNumber, 8, scoreDiffForTeam, hasHammer, activeTeam);
        takeoutCandidates.push({
          ...cand,
          sim,
          winEv: ev.winProbability,
          projectedPoints: ev.projectedEndPoints,
        });
      }
    }
  }

  drawCandidates.sort((a, b) => b.winEv - a.winEv);
  takeoutCandidates.sort((a, b) => b.winEv - a.winEv);

  const bestDraw = drawCandidates[0] ?? null;
  const bestTakeout = takeoutCandidates[0] ?? null;

  let deflectionPreview = null;
  if (bestTakeout && bestTakeout.targetStone) {
    const preSim = simulateStoneTrajectoryToRest(
      {
        x: WCF_SHEET_GEOMETRY.releaseXFt,
        y: 0,
        vx: bestTakeout.vx,
        vy: bestTakeout.vy,
        omega: bestTakeout.handleTurn * 1.8,
        handleTurn: bestTakeout.handleTurn,
      },
      stones,
      () => 0.25,
    );
    if (preSim.firstContact) {
      const otherOpp = oppTargets.find((o) => o.id !== preSim.firstContact.targetStone.id) ?? null;
      deflectionPreview = predictCollisionDeflectionVectors(
        { x: preSim.firstContact.x, y: preSim.firstContact.y },
        { vx: preSim.firstContact.vx, vy: preSim.firstContact.vy, omega: bestTakeout.handleTurn * 1.5 },
        preSim.firstContact.targetStone,
        otherOpp,
      );
    }
  }

  return {
    planA: bestDraw
      ? {
          title: `PLAN A: ${bestDraw.handleTurn > 0 ? 'IN-TURN' : 'OUT-TURN'} DRAW AROUND GUARD`,
          winEvPct: Math.round(bestDraw.winEv * 100),
          candidate: bestDraw,
        }
      : null,
    planB: bestTakeout
      ? {
          title: 'PLAN B: DOUBLE TAKEOUT ON PAIR',
          winEvPct: Math.round(bestTakeout.winEv * 100),
          candidate: bestTakeout,
          deflectionPreview,
        }
      : null,
  };
}

export function chooseChampionshipSkipShot(matchState) {
  const activeTeam = matchState.throwingTeam;
  const scoreDiff =
    activeTeam === 'crimson'
      ? matchState.scores.crimson - matchState.scores.gold
      : matchState.scores.gold - matchState.scores.crimson;

  const plans = rankDrawVsTakeoutCounterfactualPlans(
    matchState.stones,
    activeTeam,
    matchState.endNumber,
    scoreDiff,
    matchState.hammerTeam,
  );

  const a = plans.planA;
  const b = plans.planB;
  if (a && (!b || a.winEvPct >= b.winEvPct)) return a.candidate;
  if (b) return b.candidate;

  // Opening guard or center draw fallback on empty ice.
  return {
    kind: 'DRAW',
    team: activeTeam,
    startY: 0,
    vx: 7.34,
    vy: -0.45,
    handleTurn: 1,
    speedMps: 2.24,
  };
}
