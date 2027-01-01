import test from 'node:test';
import assert from 'node:assert/strict';

import {
  WCF_SHEET_GEOMETRY,
  computeLeftRightNipFrictionAsymmetry,
  simulateStoneTrajectoryToRest,
} from '../game/src/asymmetric-pebble-physics.js';
import {
  createThermalPebbleGrid,
  applyThermalBroomFlashMelt,
  computeSweptVsUnsweptCounterfactual,
} from '../game/src/thermal-broom-sweeping.js';
import {
  resolveGraniteStoneElasticCollision,
  predictCollisionDeflectionVectors,
} from '../game/src/granite-impulse-collisions.js';
import {
  evaluateHammerWinProbabilityEV,
  rankDrawVsTakeoutCounterfactualPlans,
} from '../game/src/counterfactual-skip-ai.js';
import { placeCalloutWithCollisionAvoidance } from '../game/src/alpine-rink-renderer.js';
import {
  enforceFiveRockFreeGuardZone,
  scoreHouseStonesWithHammer,
} from '../game/src/bonspiel-controller.js';

test('1. Asymmetric pebble-nip curl bends IN-TURN CW (+y) and OUT-TURN CCW (-y) symmetrically', () => {
  const cwRun = simulateStoneTrajectoryToRest({
    x: WCF_SHEET_GEOMETRY.releaseXFt,
    y: 0,
    vx: 7.35,
    vy: 0,
    omega: 1.85,
    handleTurn: 1,
  });
  const ccwRun = simulateStoneTrajectoryToRest({
    x: WCF_SHEET_GEOMETRY.releaseXFt,
    y: 0,
    vx: 7.35,
    vy: 0,
    omega: -1.85,
    handleTurn: -1,
  });

  assert.ok(cwRun.restY > 1.2, `Expected CW stone to curl > +1.2 ft (+y), got ${cwRun.restY}`);
  assert.ok(ccwRun.restY < -1.2, `Expected CCW stone to curl < -1.2 ft (-y), got ${ccwRun.restY}`);
  assert.ok(Math.abs(cwRun.restX - ccwRun.restX) < 0.02, 'Longitudinal stopping distance should match');
  assert.ok(Math.abs(cwRun.restY + ccwRun.restY) < 0.02, 'Lateral curl magnitude should be symmetric');
});

test('2. High-weight takeout holds a much flatter line than finesse draw weight', () => {
  const drawForces = computeLeftRightNipFrictionAsymmetry(2.5, 1.8, 0);
  const peelForces = computeLeftRightNipFrictionAsymmetry(11.8, 1.8, 0);
  assert.ok(
    Math.abs(peelForces.lateralCurlAccel) < Math.abs(drawForces.lateralCurlAccel) * 0.65,
    'High-speed takeout must experience weaker lateral curl acceleration than draw speed',
  );
});

test('3. Thermal flash-melt broom sweeping extends stone carry by > 3.5 ft and straightens curl', () => {
  const grid = createThermalPebbleGrid();
  const stone = { x: -15, y: 0, vx: 7.2, vy: 0, inPlay: true };
  const melt = applyThermalBroomFlashMelt(grid, stone, 1.0, 0.25);
  assert.ok(melt > 0.1, 'Thermal grid should record positive flash-melt lubrication ahead of stone');

  const cf = computeSweptVsUnsweptCounterfactual({
    x: WCF_SHEET_GEOMETRY.releaseXFt,
    y: 0,
    vx: 7.35,
    vy: 0,
    omega: 1.85,
    handleTurn: 1,
  });
  assert.ok(cf.carryDeltaFt > 3.5, `Expected swept carry extension > 3.5 ft, got ${cf.carryDeltaFt}`);
  assert.ok(cf.swept.restX > cf.unswept.restX + 3.2, 'Swept stone must travel farther down the sheet');
  assert.ok(Math.abs(cf.swept.restY) < Math.abs(cf.unswept.restY) + 0.5, 'Sweeping holds a straighter line');
});

test('4. Elastic Ailsa granite head-on collision conserves momentum with high restitution', () => {
  const r = WCF_SHEET_GEOMETRY.stoneRadiusFt;
  const striker = { id: 'a', inPlay: true, moving: true, x: -r * 0.96, y: 0, vx: 10.0, vy: 0, omega: 0 };
  const target = { id: 'b', inPlay: true, moving: false, x: r * 0.96, y: 0, vx: 0, vy: 0, omega: 0 };

  const initialMomentumX = striker.vx + target.vx;
  const hit = resolveGraniteStoneElasticCollision(striker, target);
  assert.ok(hit !== null, 'Overlapping approaching stones must resolve collision');

  const finalMomentumX = striker.vx + target.vx;
  assert.ok(Math.abs(finalMomentumX - initialMomentumX) < 1e-6, 'Total linear momentum must be conserved');
  assert.ok(target.vx > 9.4, `Target stone should take nearly full velocity, got ${target.vx}`);
  assert.ok(striker.vx < 0.6, `Striker stone should nearly stop on nose hit, got ${striker.vx}`);
});

test('5. Angled double-takeout collision prediction computes primary and secondary carom vectors', () => {
  const pred = predictCollisionDeflectionVectors(
    { x: -2.92, y: 1.24 },
    { vx: 11.4, vy: 1.15, omega: -1.5 },
    { id: 'g1', x: -2.05, y: 1.62 },
    { id: 'g2', x: 0.38, y: 2.78 },
  );
  assert.ok(pred.impact !== null, 'Primary impact should trigger');
  assert.ok(pred.targetPostVel.vx > 4.0 && pred.targetPostVel.vy > 1.5, 'Target stone deflects toward second stone');
  assert.ok(pred.secondaryCarom !== null, 'Angled hit on aligned pair should trigger secondary double-takeout carom');
});

test('6. WCF 5-Rock Free-Guard Zone rule restores opponent FGZ guard removed before 6th stone', () => {
  const preStones = [
    { id: 'opp-guard', team: 'gold', x: -12.5, y: 0.2, inPlay: true },
  ];
  const postStonesRemoved = [
    { id: 'opp-guard', team: 'gold', x: -8.0, y: 7.5, inPlay: false },
    { id: 'my-peel', team: 'crimson', x: -11.8, y: 0.4, inPlay: true },
  ];

  const earlyCheck = enforceFiveRockFreeGuardZone(preStones, postStonesRemoved, 2, 'crimson');
  assert.equal(earlyCheck.violated, true, 'Removing FGZ guard on 3rd rock of end violates 5-rock rule');
  assert.equal(earlyCheck.stones.length, 1);
  assert.equal(earlyCheck.stones[0].id, 'opp-guard');
  assert.equal(earlyCheck.stones[0].inPlay, true);

  const sixthRockCheck = enforceFiveRockFreeGuardZone(preStones, postStonesRemoved, 5, 'crimson');
  assert.equal(sixthRockCheck.violated, false, '6th stone (index 5) is allowed to peel FGZ guards');
});

test('7. House scoring and blank-end Hammer retention follow official WCF rules', () => {
  const stones = [
    { id: 'c1', team: 'crimson', x: 0.25, y: -0.2, inPlay: true },
    { id: 'c2', team: 'crimson', x: 1.6, y: -0.9, inPlay: true },
    { id: 'g1', team: 'gold', x: -1.5, y: 1.7, inPlay: true },
    { id: 'c3', team: 'crimson', x: 3.1, y: 1.2, inPlay: true },
  ];
  const res = scoreHouseStonesWithHammer(stones, 'crimson');
  assert.equal(res.scoringTeam, 'crimson');
  assert.equal(res.points, 2, 'Crimson has two stones closer than Gold closest stone');
  assert.equal(res.nextHammerTeam, 'gold', 'Hammer transfers to non-scoring team after score');

  const blankRes = scoreHouseStonesWithHammer(
    [{ id: 'guard-only', team: 'gold', x: -13.0, y: 0, inPlay: true }],
    'crimson',
  );
  assert.equal(blankRes.points, 0);
  assert.equal(blankRes.nextHammerTeam, 'crimson', 'Blank end retains Hammer with current holder');
});

test('8. Counterfactual Skip AI evaluates Hammer EV and ranks Draw vs Takeout plans', () => {
  const evWithHammer = evaluateHammerWinProbabilityEV([], 8, 8, 0, true, 'crimson');
  const evWithoutHammer = evaluateHammerWinProbabilityEV([], 8, 8, 0, false, 'crimson');
  assert.ok(
    evWithHammer.winProbability > evWithoutHammer.winProbability,
    'Holding Hammer in tied 8th end must yield higher win probability',
  );

  const board = [
    { id: 'g-guard', team: 'gold', x: -12.0, y: 0, inPlay: true },
    { id: 'g-shot', team: 'gold', x: 0.9, y: 1.1, inPlay: true },
  ];
  const plans = rankDrawVsTakeoutCounterfactualPlans(board, 'crimson', 8, 0, 'crimson');
  assert.ok(plans.planA !== null, 'Skip AI must produce best Draw counterfactual plan');
  assert.ok(plans.planB !== null, 'Skip AI must produce best Takeout counterfactual plan');
});

test('9. AABB collision-avoidance solver places multiple callout pills with zero overlap', () => {
  const obstacles = [
    { kind: 'stone', x: 480, y: 360, w: 48, h: 48 },
    { kind: 'stone', x: 525, y: 375, w: 48, h: 48 },
  ];
  const bounds = { x: 40, y: 120, w: 1200, h: 520 };
  const r1 = placeCalloutWithCollisionAvoidance({ x: 504, y: 384 }, { w: 220, h: 38 }, obstacles, bounds);
  const r2 = placeCalloutWithCollisionAvoidance({ x: 548, y: 398 }, { w: 220, h: 38 }, obstacles, bounds);

  const overlapX = Math.min(r1.x + r1.w, r2.x + r2.w) - Math.max(r1.x, r2.x);
  const overlapY = Math.min(r1.y + r1.h, r2.y + r2.h) - Math.max(r1.y, r2.y);
  assert.ok(overlapX <= 0 || overlapY <= 0, 'Placed callout pills must never overlap each other');
});
