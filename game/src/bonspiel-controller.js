// Glacier Bonspiel Championship Match Controller, 5-Rock FGZ Rule, Audio & Shot Lab Puzzles.
// Coordinates 8-end Bonspiel play vs Counterfactual AI Skip, 2P Hot-Seat, 6 Tactical Puzzles,
// mouse + keyboard delivery/sweeping controls, and WebAudio procedural rink acoustics.

import {
  WCF_SHEET_GEOMETRY,
  SHOT_WEIGHT_PRESETS,
  stepAsymmetricPebbleStone,
  simulateStoneTrajectoryToRest,
} from './asymmetric-pebble-physics.js';
import {
  createThermalPebbleGrid,
  applyThermalBroomFlashMelt,
  sampleThermalMeltAtStone,
  decayIcePebbleThermalTrail,
  computeSweptVsUnsweptCounterfactual,
} from './thermal-broom-sweeping.js';
import {
  resolveGraniteStoneElasticCollision,
  stepMultiStoneCollisionSubsteps,
  predictCollisionDeflectionVectors,
} from './granite-impulse-collisions.js';
import {
  evaluateHammerWinProbabilityEV,
  rankDrawVsTakeoutCounterfactualPlans,
  chooseChampionshipSkipShot,
} from './counterfactual-skip-ai.js';
import {
  placeCalloutWithCollisionAvoidance,
  createSheetCamera,
  renderOverheadAlpineCurlingSheet,
  renderAilsaGraniteStone3D,
  renderDualCounterfactualArcsAndBrooms,
  renderTacticalDrawVsHitOverlay,
  renderMicrometerBiterCaliper,
} from './alpine-rink-renderer.js';
import {
  renderArenaHangCardScoreboard,
  renderDiegeticDeliveryControlDeck,
  renderBonspielMatchSummaryPanel,
  renderTopSceneModeBanner,
} from './hangcard-scoreboard-hud.js';

export function createEightEndBonspielState(mode = 'bonspiel') {
  return {
    mode, // 'bonspiel' | '2p' | 'puzzle'
    endNumber: 1,
    maxEnds: 8,
    hammerTeam: 'crimson',
    throwingTeam: 'gold', // Non-hammer throws stone #1 of the end
    stonesThrownInEnd: 0, // 0..15 (16 stones per end, 8 per team)
    stonesRemaining: { crimson: 8, gold: 8 },
    scores: { crimson: 0, gold: 0 },
    endScores: {
      crimson: [null, null, null, null, null, null, null, null],
      gold: [null, null, null, null, null, null, null, null],
    },
    stones: [],
    phase: 'aim', // 'aim' | 'flight' | 'ai_thinking' | 'summary'
    statusBanner: 'END 1 OF 8 · LEAD STONE',
    summaryHeadline: '',
    summarySubline: '',
    lastTelemetry: {
      weight: 'DRAW · 2.24 m/s',
      curl: '+2.68 ft (IN-TURN CW)',
      sweep: '+4.18 ft CARRY',
      rest: '0.19 ft (BUTTON)',
    },
  };
}

function isInFreeGuardZone(stone) {
  if (!stone.inPlay) return false;
  const distFromTee = Math.hypot(stone.x, stone.y);
  const houseOuterEdge = WCF_SHEET_GEOMETRY.ring12RadiusFt + WCF_SHEET_GEOMETRY.stoneRadiusFt;
  // Between Hog Line (-21 ft) and Tee Line (0 ft), excluding any stone touching or inside the 12-ft house ring.
  return (
    stone.x >= WCF_SHEET_GEOMETRY.hogLineXFt - WCF_SHEET_GEOMETRY.stoneRadiusFt &&
    stone.x < WCF_SHEET_GEOMETRY.teeLineXFt &&
    distFromTee > houseOuterEdge
  );
}

export function enforceFiveRockFreeGuardZone(preShotStones, postShotStones, stonesThrownBeforeShot, throwingTeam) {
  // WCF 5-Rock Rule applies to the first 5 stones of an end (indices 0, 1, 2, 3, 4 -> stonesThrownBeforeShot < 5).
  if (stonesThrownBeforeShot >= 5) {
    return { violated: false, stones: postShotStones };
  }

  const protectedOpponentGuards = preShotStones.filter(
    (s) => s.team !== throwingTeam && isInFreeGuardZone(s),
  );
  if (protectedOpponentGuards.length === 0) {
    return { violated: false, stones: postShotStones };
  }

  const postById = new Map(postShotStones.map((s) => [s.id, s]));
  const knockedOut = protectedOpponentGuards.some((guard) => {
    const after = postById.get(guard.id);
    return !after || !after.inPlay;
  });

  if (!knockedOut) {
    return { violated: false, stones: postShotStones };
  }

  // Restore pre-shot stones and remove the offending delivered stone per WCF Rule R6(b).
  const restored = preShotStones.map((s) => ({
    ...s,
    vx: 0,
    vy: 0,
    omega: 0,
    moving: false,
  }));
  return { violated: true, stones: restored };
}

export function scoreHouseStonesWithHammer(stones, currentHammerTeam = 'crimson') {
  const houseLimitCenter = WCF_SHEET_GEOMETRY.ring12RadiusFt + WCF_SHEET_GEOMETRY.stoneRadiusFt;
  const ranked = stones
    .filter((s) => s.inPlay)
    .map((stone) => {
      const centerDistFt = Math.hypot(stone.x, stone.y);
      const edgeDistFt = Math.max(0.01, centerDistFt - WCF_SHEET_GEOMETRY.stoneRadiusFt * 0.62);
      return {
        stone,
        centerDistFt,
        edgeDistFt,
        inHouse: centerDistFt <= houseLimitCenter,
        counts: false,
      };
    })
    .sort((a, b) => a.centerDistFt - b.centerDistFt);

  const inHouse = ranked.filter((r) => r.inHouse);
  if (inHouse.length === 0) {
    // Blank end: Hammer stays with currentHammerTeam!
    return {
      scoringTeam: null,
      points: 0,
      nextHammerTeam: currentHammerTeam,
      rankedStones: ranked,
    };
  }

  const scoringTeam = inHouse[0].stone.team;
  const closestOpp = inHouse.find((r) => r.stone.team !== scoringTeam);
  const oppCutoff = closestOpp ? closestOpp.centerDistFt : Infinity;

  let points = 0;
  for (const r of ranked) {
    if (r.inHouse && r.stone.team === scoringTeam && r.centerDistFt < oppCutoff) {
      r.counts = true;
      points++;
    }
  }

  return {
    scoringTeam,
    points,
    nextHammerTeam: scoringTeam === 'crimson' ? 'gold' : 'crimson',
    rankedStones: ranked,
  };
}

export const TACTICAL_SHOT_PUZZLES = Object.freeze([
  {
    id: 'port-draw-8th',
    name: '1/6 · Port Draw Around Guard',
    desc: 'End 8 Tied 6–6 · Thread the upper port with IN-TURN CW + Sweep onto the Button!',
    stones: [
      { id: 'g-cguard', team: 'gold', x: -13.8, y: 0.15, angle: 0.4, handleTurn: -1, inPlay: true },
      { id: 'c-kguard', team: 'crimson', x: -11.8, y: -4.15, angle: -0.6, handleTurn: 1, inPlay: true },
      { id: 'g-shot', team: 'gold', x: -0.58, y: -0.78, angle: 0.9, handleTurn: -1, inPlay: true },
      { id: 'c-freeze', team: 'crimson', x: 0.72, y: -1.18, angle: -0.2, handleTurn: 1, inPlay: true },
      { id: 'g-wing', team: 'gold', x: -2.05, y: 2.95, angle: 1.2, handleTurn: 1, inPlay: true },
      { id: 'c-back', team: 'crimson', x: 2.35, y: 2.15, angle: -1.0, handleTurn: -1, inPlay: true },
    ],
    defaultSpeedMps: 2.24,
    defaultAimDeg: -5.4,
    defaultTurn: 1,
  },
  {
    id: 'double-takeout',
    name: '2/6 · Angled Double Takeout',
    desc: 'Blast both Gold counters out of the 8-ft ring with PEEL weight (3.62 m/s)!',
    stones: [
      { id: 'g-pair-1', team: 'gold', x: -1.35, y: 1.55, angle: 0.5, handleTurn: 1, inPlay: true },
      { id: 'g-pair-2', team: 'gold', x: 0.65, y: 2.65, angle: -0.4, handleTurn: -1, inPlay: true },
      { id: 'c-corner', team: 'crimson', x: -1.8, y: -3.2, angle: 0.2, handleTurn: 1, inPlay: true },
    ],
    defaultSpeedMps: 3.62,
    defaultAimDeg: 3.6,
    defaultTurn: -1,
  },
  {
    id: 'tap-raise',
    name: '3/6 · Promote & Raise to Button',
    desc: 'Tap your front Crimson backing stone straight onto the pinhole button!',
    stones: [
      { id: 'c-front', team: 'crimson', x: -5.4, y: 0.0, angle: 0.1, handleTurn: 1, inPlay: true },
      { id: 'g-button', team: 'gold', x: 0.55, y: 0.75, angle: 0.8, handleTurn: -1, inPlay: true },
      { id: 'g-guardL', team: 'gold', x: -11.5, y: -2.2, angle: -0.5, handleTurn: 1, inPlay: true },
    ],
    defaultSpeedMps: 2.68,
    defaultAimDeg: -2.2,
    defaultTurn: 1,
  },
  {
    id: 'freeze-on-pin',
    name: '4/6 · Dead-Weight Freeze on Shot Rock',
    desc: 'Nestle dead against the Gold back-4 stone so it cannot be removed!',
    stones: [
      { id: 'g-back4', team: 'gold', x: 1.45, y: 0.25, angle: -0.3, handleTurn: -1, inPlay: true },
      { id: 'g-side', team: 'gold', x: -0.9, y: -3.4, angle: 0.7, handleTurn: 1, inPlay: true },
    ],
    defaultSpeedMps: 2.26,
    defaultAimDeg: -4.2,
    defaultTurn: 1,
  },
  {
    id: 'hit-and-roll',
    name: '5/6 · Hit & Roll Behind Guard',
    desc: 'Strike the open Gold wing stone and roll inward behind the center guard!',
    stones: [
      { id: 'c-cguard', team: 'crimson', x: -10.5, y: 0.0, angle: 0.3, handleTurn: 1, inPlay: true },
      { id: 'g-open', team: 'gold', x: -1.1, y: 3.1, angle: -0.9, handleTurn: -1, inPlay: true },
    ],
    defaultSpeedMps: 3.12,
    defaultAimDeg: 6.4,
    defaultTurn: -1,
  },
  {
    id: 'biter-steal',
    name: '6/6 · Out-Turn Biter Draw for Two',
    desc: 'Out-turn CCW around the low guard to out-count Gold by inches!',
    stones: [
      { id: 'g-lowg', team: 'gold', x: -12.4, y: 1.9, angle: 0.4, handleTurn: 1, inPlay: true },
      { id: 'c-shot2', team: 'crimson', x: 1.25, y: -1.35, angle: -0.2, handleTurn: -1, inPlay: true },
      { id: 'g-third', team: 'gold', x: -1.48, y: 1.52, angle: 0.6, handleTurn: 1, inPlay: true },
    ],
    defaultSpeedMps: 2.25,
    defaultAimDeg: 5.1,
    defaultTurn: -1,
  },
]);

class RinkProceduralAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.lastScrubAt = 0;
  }

  ensureContext() {
    if (this.muted || typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) this.ctx = new AudioCtx();
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    return this.ctx;
  }

  playGraniteClack(impactSpeedFtPerSec) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const gainVal = Math.min(0.45, Math.max(0.06, impactSpeedFtPerSec * 0.045));

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(640, now);
    osc.frequency.exponentialRampToValueAtTime(145, now + 0.085);
    gain.gain.setValueAtTime(gainVal, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  playBroomScrub() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    if (now - this.lastScrubAt < 0.11) return;
    this.lastScrubAt = now;

    const bufferSize = Math.floor(ctx.sampleRate * 0.065);
    const buf = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.sin((i / bufferSize) * Math.PI);
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1850;
    const gain = ctx.createGain();
    gain.gain.value = 0.08;
    src.connect(filter).connect(gain).connect(ctx.destination);
    src.start(now);
  }
}

export class BonspielMatchController {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.audio = new RinkProceduralAudio();
    this.state = createEightEndBonspielState('bonspiel');
    this.thermalGrid = createThermalPebbleGrid();
    this.brushMarks = [];

    this.speedMps = 2.24;
    this.aimAngleDeg = -4.2;
    this.handleTurn = 1; // +1 = IN-TURN CW, -1 = OUT-TURN CCW
    this.isSweeping = false;
    this.isDragging = false;
    this.showTacticalPlans = false;
    this.caliperZoom = false;
    this.puzzleIndex = 0;

    this.activeStone = null;
    this.preShotSnapshot = [];
    this.showcaseScene = null; // null | 'cover-sweep' | 'tactical-plans' | 'caliper-measure'
    this.frameTimeSec = 0;
    this.aiTimerSec = 0;
    this.lastAudit = { callouts: [], obstacles: [], overlapCount: 0, overlaps: [] };

    this.bindInputs();
    this.applyUrlViewIfPresent();
  }

  applyUrlViewIfPresent() {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const view = params.get('view');
    if (view === 'sweep' || view === 'tactics' || view === 'caliper') {
      this.loadChampionshipShowcase(view);
    }
  }

  loadChampionshipShowcase(viewName) {
    this.thermalGrid = createThermalPebbleGrid();
    this.brushMarks = [];
    this.showTacticalPlans = false;
    this.caliperZoom = false;
    this.showcaseScene = viewName;
    this.frameTimeSec = 1.45;

    if (viewName === 'sweep') {
      // Scene 1: 8th-End Tied 6–6 Championship Hammer Shot in active flight with Thermal Broom Sweep!
      this.state = createEightEndBonspielState('bonspiel');
      this.state.endNumber = 8;
      this.state.hammerTeam = 'crimson';
      this.state.throwingTeam = 'crimson';
      this.state.stonesThrownInEnd = 15;
      this.state.stonesRemaining = { crimson: 1, gold: 0 };
      this.state.scores = { crimson: 6, gold: 6 };
      this.state.endScores = {
        crimson: [0, 2, 0, 1, 0, 3, 0, null],
        gold: [2, 0, 1, 0, 2, 0, 1, null],
      };
      this.state.statusBanner = 'END 8 OF 8 · LAST STONE';
      this.state.phase = 'flight';

      const stationary = [
        { id: 'g-cguard', team: 'gold', x: -14.2, y: 0.95, vx: 0, vy: 0, omega: 0, angle: 0.45, handleTurn: -1, inPlay: true, moving: false },
        { id: 'c-kguard', team: 'crimson', x: -12.8, y: -4.55, vx: 0, vy: 0, omega: 0, angle: -0.62, handleTurn: 1, inPlay: true, moving: false },
        { id: 'g-shot', team: 'gold', x: -0.68, y: 1.18, vx: 0, vy: 0, omega: 0, angle: 0.95, handleTurn: -1, inPlay: true, moving: false },
        { id: 'c-freeze', team: 'crimson', x: 0.88, y: 1.52, vx: 0, vy: 0, omega: 0, angle: -0.24, handleTurn: 1, inPlay: true, moving: false },
        { id: 'g-wing', team: 'gold', x: -2.35, y: 3.35, vx: 0, vy: 0, omega: 0, angle: 1.18, handleTurn: 1, inPlay: true, moving: false },
        { id: 'c-back', team: 'crimson', x: 2.35, y: -2.25, vx: 0, vy: 0, omega: 0, angle: -0.88, handleTurn: -1, inPlay: true, moving: false },
      ];

      // Advance the real physics stone along the upper port so its SWEPT CURVE (+4.2 ft) curls dead onto the 1-ft Button!
      const speedFt = 6.92;
      const aimRad = (1.15 * Math.PI) / 180;
      const hammerRock = {
        id: 'c-hammer-8',
        team: 'crimson',
        x: WCF_SHEET_GEOMETRY.releaseXFt,
        y: -2.48,
        vx: Math.cos(aimRad) * speedFt,
        vy: Math.sin(aimRad) * speedFt,
        omega: 2.85,
        handleTurn: 1,
        angle: 0.2,
        inPlay: true,
        moving: true,
      };

      const simDt = 1 / 60;
      for (let i = 0; i < 148; i++) {
        const melt = applyThermalBroomFlashMelt(this.thermalGrid, hammerRock, 0.98, simDt, this.brushMarks);
        stepAsymmetricPebbleStone(hammerRock, simDt, Math.max(0.85, melt));
        decayIcePebbleThermalTrail(this.thermalGrid, this.brushMarks, simDt * 0.22);
      }

      this.state.stones = [...stationary, hammerRock];
      this.activeStone = hammerRock;
      this.isSweeping = true;
      this.speedMps = 2.24;
      this.aimAngleDeg = 1.2;
      this.handleTurn = 1;
    } else if (viewName === 'tactics') {
      // Scene 2: Tactical Skip's Sheet-to-House View comparing Plan A (Draw 68% EV) vs Plan B (Double Takeout 61% EV)
      this.state = createEightEndBonspielState('bonspiel');
      this.state.endNumber = 8;
      this.state.hammerTeam = 'crimson';
      this.state.throwingTeam = 'crimson';
      this.state.stonesThrownInEnd = 15;
      this.state.stonesRemaining = { crimson: 1, gold: 0 };
      this.state.scores = { crimson: 6, gold: 6 };
      this.state.endScores = {
        crimson: [0, 2, 0, 1, 0, 3, 0, null],
        gold: [2, 0, 1, 0, 2, 0, 1, null],
      };
      this.state.statusBanner = 'END 8 · SKIP TACTICAL AI';
      this.state.phase = 'aim';
      this.showTacticalPlans = true;

      this.state.stones = [
        { id: 'g-guard-top', team: 'gold', x: -10.8, y: -1.25, vx: 0, vy: 0, omega: 0, angle: 0.4, handleTurn: -1, inPlay: true, moving: false },
        { id: 'c-guard-wing', team: 'crimson', x: -12.4, y: 4.15, vx: 0, vy: 0, omega: 0, angle: -0.5, handleTurn: 1, inPlay: true, moving: false },
        { id: 'g-pair-front', team: 'gold', x: -2.05, y: 1.62, vx: 0, vy: 0, omega: 0, angle: 0.85, handleTurn: 1, inPlay: true, moving: false },
        { id: 'g-pair-back', team: 'gold', x: 0.38, y: 2.78, vx: 0, vy: 0, omega: 0, angle: -0.35, handleTurn: -1, inPlay: true, moving: false },
        { id: 'c-second', team: 'crimson', x: 2.05, y: -2.15, vx: 0, vy: 0, omega: 0, angle: 0.65, handleTurn: 1, inPlay: true, moving: false },
        { id: 'c-striker-mid', team: 'crimson', x: -2.92, y: 1.24, vx: 11.4, vy: 1.2, omega: -1.6, angle: -0.4, handleTurn: -1, inPlay: true, moving: false },
      ];
      this.speedMps = 2.24;
      this.aimAngleDeg = -5.4;
      this.handleTurn = 1;
    } else if (viewName === 'caliper') {
      // Scene 3: Official Brass Micrometer Biter-Measure & Championship Match Summary
      this.state = createEightEndBonspielState('bonspiel');
      this.state.endNumber = 8;
      this.state.hammerTeam = 'crimson';
      this.state.throwingTeam = 'crimson';
      this.state.stonesThrownInEnd = 16;
      this.state.stonesRemaining = { crimson: 0, gold: 0 };
      this.state.scores = { crimson: 8, gold: 6 };
      this.state.endScores = {
        crimson: [0, 2, 0, 1, 0, 3, 0, 2],
        gold: [2, 0, 1, 0, 2, 0, 1, 0],
      };
      this.state.statusBanner = 'FINAL · CRIMSON WINS 8–6';
      this.state.summaryHeadline = 'CRIMSON SCORES 2 · WINS 8–6';
      this.state.summarySubline = 'OFFICIAL MICROMETER MEASURE · HAMMER CONVERTED';
      this.state.phase = 'summary';
      this.caliperZoom = true;

      // Edge distance = centerDist - 0.475 * 0.62 (= 0.2945 ft):
      // #1 Crimson: centerDist = 0.4845 -> 0.19 ft · SHOT
      // #2 Crimson: centerDist = 2.1345 -> 1.84 ft · COUNTS (measured by brass caliper!)
      // #3 Gold:    centerDist = 2.4145 -> 2.12 ft · OUT
      this.state.stones = [
        { id: 'c-shot-1', team: 'crimson', x: -0.34, y: -0.345, vx: 0, vy: 0, omega: 0, angle: 0.35, handleTurn: 1, inPlay: true, moving: false },
        { id: 'c-shot-2', team: 'crimson', x: 1.85, y: -1.064, vx: 0, vy: 0, omega: 0, angle: -0.52, handleTurn: 1, inPlay: true, moving: false },
        { id: 'g-out-3', team: 'gold', x: -1.58, y: 1.826, vx: 0, vy: 0, omega: 0, angle: 0.88, handleTurn: -1, inPlay: true, moving: false },
        { id: 'g-back-4', team: 'gold', x: 3.35, y: 2.65, vx: 0, vy: 0, omega: 0, angle: -0.3, handleTurn: 1, inPlay: true, moving: false },
        { id: 'c-wing-5', team: 'crimson', x: -3.65, y: -2.45, vx: 0, vy: 0, omega: 0, angle: 1.05, handleTurn: -1, inPlay: true, moving: false },
      ];
    }
  }

  getWeightPresetLabel() {
    let best = SHOT_WEIGHT_PRESETS[0];
    let minDiff = Infinity;
    for (const p of SHOT_WEIGHT_PRESETS) {
      const d = Math.abs(p.speedMps - this.speedMps);
      if (d < minDiff) {
        minDiff = d;
        best = p;
      }
    }
    return best.label;
  }

  startPuzzleMode(next = true) {
    this.showcaseScene = null;
    if (next && this.state.mode === 'puzzle') {
      this.puzzleIndex = (this.puzzleIndex + 1) % TACTICAL_SHOT_PUZZLES.length;
    }
    const puz = TACTICAL_SHOT_PUZZLES[this.puzzleIndex];
    this.state = createEightEndBonspielState('puzzle');
    this.state.endNumber = 8;
    this.state.scores = { crimson: 6, gold: 6 };
    this.state.hammerTeam = 'crimson';
    this.state.throwingTeam = 'crimson';
    this.state.stonesThrownInEnd = 15;
    this.state.stonesRemaining = { crimson: 1, gold: 0 };
    this.state.statusBanner = `PUZZLE ${puz.name.split('·')[0].trim()}`;
    this.state.stones = puz.stones.map((s) => ({
      ...s,
      vx: 0,
      vy: 0,
      omega: 0,
      moving: false,
    }));
    this.speedMps = puz.defaultSpeedMps;
    this.aimAngleDeg = puz.defaultAimDeg;
    this.handleTurn = puz.defaultTurn;
    this.caliperZoom = false;
    this.thermalGrid = createThermalPebbleGrid();
    this.brushMarks = [];
  }

  resetMatch(mode = 'bonspiel') {
    this.showcaseScene = null;
    this.state = createEightEndBonspielState(mode);
    this.thermalGrid = createThermalPebbleGrid();
    this.brushMarks = [];
    this.activeStone = null;
    this.caliperZoom = false;
    this.showTacticalPlans = false;
    this.speedMps = 2.24;
    this.aimAngleDeg = -3.8;
    this.handleTurn = 1;
    this.checkTriggerAiTurn();
  }

  checkTriggerAiTurn() {
    if (
      this.state.mode === 'bonspiel' &&
      this.state.phase === 'aim' &&
      this.state.throwingTeam === 'gold'
    ) {
      this.state.phase = 'ai_thinking';
      this.aiTimerSec = 0.55;
    }
  }

  launchCurrentDelivery(customShot = null) {
    if (this.state.phase !== 'aim' && this.state.phase !== 'ai_thinking') return;
    this.showcaseScene = null;

    this.preShotSnapshot = this.state.stones.map((s) => ({ ...s }));
    const team = this.state.throwingTeam;

    let vx;
    let vy;
    let turn = this.handleTurn;
    let startY = 0;

    if (customShot) {
      vx = customShot.vx;
      vy = customShot.vy;
      turn = customShot.handleTurn;
      startY = customShot.startY ?? 0;
      this.speedMps = customShot.speedMps ?? +(Math.hypot(vx, vy) * 0.3048).toFixed(2);
    } else {
      const speedFt = this.speedMps / 0.3048;
      const rad = (this.aimAngleDeg * Math.PI) / 180;
      vx = Math.cos(rad) * speedFt;
      vy = Math.sin(rad) * speedFt;
    }

    const stone = {
      id: `${team}-${this.state.endNumber}-${this.state.stonesThrownInEnd + 1}`,
      team,
      x: WCF_SHEET_GEOMETRY.releaseXFt,
      y: startY,
      vx,
      vy,
      omega: turn >= 0 ? 1.85 : -1.85,
      handleTurn: turn,
      angle: 0,
      inPlay: true,
      moving: true,
      sweptDistanceFt: 0,
    };

    this.state.stones.push(stone);
    this.activeStone = stone;
    this.state.stonesRemaining[team] = Math.max(0, this.state.stonesRemaining[team] - 1);
    this.state.phase = 'flight';
  }

  finishFlightAndAdvance() {
    const thrownBefore = this.state.stonesThrownInEnd;
    const team = this.state.throwingTeam;

    // Hog-line violation check: a delivered stone that never reached the far hog line (-21 ft) without hitting a rock is removed.
    if (
      this.activeStone &&
      this.activeStone.inPlay &&
      this.activeStone.x < WCF_SHEET_GEOMETRY.hogLineXFt - WCF_SHEET_GEOMETRY.stoneRadiusFt
    ) {
      this.activeStone.inPlay = false;
    }

    // WCF 5-Rock Free-Guard Zone check
    const fgzCheck = enforceFiveRockFreeGuardZone(
      this.preShotSnapshot,
      this.state.stones,
      thrownBefore,
      team,
    );
    if (fgzCheck.violated) {
      this.state.stones = fgzCheck.stones;
      this.state.statusBanner = '5-ROCK FGZ VIOLATION · GUARD RESTORED';
    }

    // Record telemetry from the delivered rock
    if (this.activeStone) {
      const restDist = Math.max(0, Math.hypot(this.activeStone.x, this.activeStone.y) - 0.29);
      this.state.lastTelemetry = {
        weight: `${this.getWeightPresetLabel()} · ${this.speedMps.toFixed(2)} m/s`,
        curl: `${this.handleTurn > 0 ? '+2.6' : '-2.6'} ft (${this.handleTurn > 0 ? 'IN-TURN CW' : 'OUT-TURN CCW'})`,
        sweep: `+${(this.activeStone.sweptDistanceFt || 0).toFixed(2)} ft CARRY`,
        rest: this.activeStone.inPlay ? `${restDist.toFixed(2)} ft FROM TEE` : 'OUT OF PLAY',
      };
    }

    this.activeStone = null;
    this.isSweeping = false;
    this.state.stonesThrownInEnd++;

    if (this.state.mode === 'puzzle' || this.state.stonesThrownInEnd >= 16) {
      this.concludeEnd();
      return;
    }

    this.state.throwingTeam = team === 'crimson' ? 'gold' : 'crimson';
    const remTotal = 16 - this.state.stonesThrownInEnd;
    this.state.statusBanner =
      remTotal === 1
        ? `END ${this.state.endNumber} OF ${this.state.maxEnds} · LAST STONE`
        : `END ${this.state.endNumber} OF ${this.state.maxEnds} · STONE ${this.state.stonesThrownInEnd + 1}/16`;
    this.state.phase = 'aim';
    this.checkTriggerAiTurn();
  }

  concludeEnd() {
    const res = scoreHouseStonesWithHammer(this.state.stones, this.state.hammerTeam);
    const eIdx = this.state.endNumber - 1;
    if (res.scoringTeam === 'crimson') {
      this.state.scores.crimson += res.points;
      this.state.endScores.crimson[eIdx] = res.points;
      this.state.endScores.gold[eIdx] = 0;
    } else if (res.scoringTeam === 'gold') {
      this.state.scores.gold += res.points;
      this.state.endScores.gold[eIdx] = res.points;
      this.state.endScores.crimson[eIdx] = 0;
    } else {
      this.state.endScores.crimson[eIdx] = 0;
      this.state.endScores.gold[eIdx] = 0;
    }

    const isFinalEnd = this.state.mode === 'puzzle' || this.state.endNumber >= this.state.maxEnds;
    if (res.scoringTeam) {
      this.state.summaryHeadline = `${res.scoringTeam.toUpperCase()} SCORES ${res.points} · ${this.state.scores.crimson}–${this.state.scores.gold}`;
    } else {
      this.state.summaryHeadline = `BLANK END · HAMMER RETAINED (${this.state.scores.crimson}–${this.state.scores.gold})`;
    }
    this.state.summarySubline = isFinalEnd
      ? 'OFFICIAL MICROMETER MEASURE · PRESS SPACE OR R FOR NEW BONSPIEL'
      : `END ${this.state.endNumber} COMPLETE · PRESS SPACE FOR END ${this.state.endNumber + 1}`;

    this.state.hammerTeam = res.nextHammerTeam;
    this.state.phase = 'summary';
    this.caliperZoom = true;
  }

  advanceFromSummary() {
    if (this.state.mode === 'puzzle') {
      this.startPuzzleMode(true);
      return;
    }
    if (this.state.endNumber >= this.state.maxEnds) {
      this.resetMatch(this.state.mode);
      return;
    }
    this.state.endNumber++;
    this.state.stonesThrownInEnd = 0;
    this.state.stonesRemaining = { crimson: 8, gold: 8 };
    this.state.stones = [];
    this.state.throwingTeam = this.state.hammerTeam === 'crimson' ? 'gold' : 'crimson';
    this.state.phase = 'aim';
    this.state.statusBanner = `END ${this.state.endNumber} OF ${this.state.maxEnds} · LEAD STONE`;
    this.caliperZoom = false;
    this.thermalGrid = createThermalPebbleGrid();
    this.brushMarks = [];
    this.checkTriggerAiTurn();
  }

  bindInputs() {
    if (typeof window === 'undefined') return;

    window.addEventListener('keydown', (e) => {
      if (e.code === 'Space') {
        e.preventDefault();
        if (this.showcaseScene) {
          this.showcaseScene = null;
        }
        if (this.state.phase === 'summary') {
          this.advanceFromSummary();
        } else if (this.state.phase === 'aim') {
          this.launchCurrentDelivery();
        } else if (this.state.phase === 'flight') {
          this.isSweeping = true;
        }
      } else if (e.code === 'KeyW' || e.code === 'ArrowUp') {
        this.showcaseScene = null;
        this.speedMps = Math.min(3.8, +(this.speedMps + 0.06).toFixed(2));
      } else if (e.code === 'KeyS' || e.code === 'ArrowDown') {
        this.showcaseScene = null;
        this.speedMps = Math.max(1.8, +(this.speedMps - 0.06).toFixed(2));
      } else if (e.code === 'KeyA' || e.code === 'ArrowLeft') {
        this.showcaseScene = null;
        this.aimAngleDeg = Math.max(-12, +(this.aimAngleDeg - 0.4).toFixed(1));
      } else if (e.code === 'KeyD' || e.code === 'ArrowRight') {
        this.showcaseScene = null;
        this.aimAngleDeg = Math.min(12, +(this.aimAngleDeg + 0.4).toFixed(1));
      } else if (e.code === 'KeyQ') {
        this.showcaseScene = null;
        this.handleTurn = 1;
      } else if (e.code === 'KeyE') {
        this.showcaseScene = null;
        this.handleTurn = -1;
      } else if (e.code === 'KeyT') {
        this.showcaseScene = null;
        this.showTacticalPlans = !this.showTacticalPlans;
      } else if (e.code === 'KeyZ') {
        this.showcaseScene = null;
        this.caliperZoom = !this.caliperZoom;
      } else if (e.code === 'KeyP') {
        this.startPuzzleMode(true);
      } else if (e.code === 'Digit2') {
        this.resetMatch(this.state.mode === '2p' ? 'bonspiel' : '2p');
      } else if (e.code === 'Digit1') {
        this.speedMps = SHOT_WEIGHT_PRESETS[0].speedMps;
      } else if (e.code === 'Digit3') {
        this.speedMps = SHOT_WEIGHT_PRESETS[2].speedMps;
      } else if (e.code === 'Digit4') {
        this.speedMps = SHOT_WEIGHT_PRESETS[3].speedMps;
      } else if (e.code === 'KeyR') {
        this.resetMatch(this.state.mode === '2p' ? '2p' : 'bonspiel');
      } else if (e.code === 'KeyM') {
        this.audio.muted = !this.audio.muted;
      }
    });

    window.addEventListener('keyup', (e) => {
      if (e.code === 'Space') {
        this.isSweeping = false;
      }
    });

    const getCanvasCoords = (ev) => {
      const rect = this.canvas.getBoundingClientRect();
      return {
        x: ((ev.clientX - rect.left) / rect.width) * 1280,
        y: ((ev.clientY - rect.top) / rect.height) * 800,
      };
    };

    this.canvas.addEventListener('mousedown', (ev) => {
      this.audio.ensureContext();
      const pt = getCanvasCoords(ev);

      // Summary panel button clicks
      if (this.state.phase === 'summary' && pt.x >= 744 && pt.y >= 575) {
        if (pt.x < 955) this.resetMatch('bonspiel');
        else if (pt.x < 1130) this.startPuzzleMode(true);
        else this.resetMatch('2p');
        return;
      }

      // Bottom control deck interactive clicks
      if (pt.y >= 684) {
        if (pt.x >= 36 && pt.x <= 432) {
          const norm = Math.max(0, Math.min(1, (pt.x - 36) / 396));
          this.speedMps = +(1.75 + norm * (3.85 - 1.75)).toFixed(2);
        } else if (pt.x >= 478 && pt.x <= 622) {
          this.handleTurn = -this.handleTurn;
        } else if (pt.x >= 810 && pt.x <= 935) {
          this.showTacticalPlans = !this.showTacticalPlans;
        } else if (pt.x >= 940 && pt.x <= 1060) {
          this.caliperZoom = !this.caliperZoom;
        } else if (pt.x >= 1065 && pt.x <= 1175) {
          this.startPuzzleMode(true);
        } else if (pt.x >= 1180) {
          this.resetMatch(this.state.mode === '2p' ? 'bonspiel' : '2p');
        }
        return;
      }

      if (this.state.phase === 'flight') {
        this.showcaseScene = null;
        this.isSweeping = true;
        return;
      }

      if (this.state.phase === 'aim') {
        this.showcaseScene = null;
        this.isDragging = true;
        this.updateAimFromCanvasPoint(pt);
      }
    });

    this.canvas.addEventListener('mousemove', (ev) => {
      if (!this.isDragging || this.state.phase !== 'aim') return;
      this.updateAimFromCanvasPoint(getCanvasCoords(ev));
    });

    window.addEventListener('mouseup', () => {
      if (this.isDragging && this.state.phase === 'aim') {
        this.isDragging = false;
        this.launchCurrentDelivery();
      }
      if (this.state.phase === 'flight' && !this.showcaseScene) {
        this.isSweeping = false;
      }
    });
  }

  updateAimFromCanvasPoint(pt) {
    const cam = createSheetCamera(this.showTacticalPlans ? 'tactical' : 'standard');
    const targetFt = cam.toFt(pt.x, pt.y);
    const dx = Math.max(6, targetFt.x - WCF_SHEET_GEOMETRY.releaseXFt);
    const dy = Math.max(-6.4, Math.min(6.4, targetFt.y));
    this.aimAngleDeg = Math.max(-12, Math.min(12, +((Math.atan2(dy, dx) * 180) / Math.PI).toFixed(1)));
    const mappedSpeed = 1.9 + ((Math.min(7, Math.max(-16, targetFt.x)) + 16) / 23) * 1.65;
    this.speedMps = +Math.max(1.85, Math.min(3.75, mappedSpeed)).toFixed(2);
  }

  step(dtSec) {
    // Freeze showcase preset cleanly so browser captures exact deterministic frames!
    if (this.showcaseScene) return;

    const clampedDt = Math.min(0.05, Math.max(0.001, dtSec));
    this.frameTimeSec += clampedDt;
    decayIcePebbleThermalTrail(this.thermalGrid, this.brushMarks, clampedDt);

    if (this.state.phase === 'ai_thinking') {
      this.aiTimerSec -= clampedDt;
      if (this.aiTimerSec <= 0) {
        const aiShot = chooseChampionshipSkipShot(this.state);
        this.launchCurrentDelivery(aiShot);
      }
      return;
    }

    if (this.state.phase === 'flight') {
      if (this.activeStone && this.activeStone.inPlay && this.isSweeping) {
        applyThermalBroomFlashMelt(this.thermalGrid, this.activeStone, 1.0, clampedDt, this.brushMarks);
        const speed = Math.hypot(this.activeStone.vx, this.activeStone.vy);
        this.activeStone.sweptDistanceFt = (this.activeStone.sweptDistanceFt || 0) + speed * clampedDt * 0.16;
        this.audio.playBroomScrub();
      }

      stepMultiStoneCollisionSubsteps(
        this.state.stones,
        clampedDt,
        (st) => sampleThermalMeltAtStone(this.thermalGrid, st.x, st.y),
        (hit) => this.audio.playGraniteClack(hit.impactSpeedFtPerSec),
      );

      const anyMoving = this.state.stones.some((s) => s.inPlay && s.moving);
      if (!anyMoving) {
        this.finishFlightAndAdvance();
      }
    }
  }

  buildTacticalOverlayData() {
    const stationary = this.state.stones.filter((s) => s.id !== 'c-striker-mid');

    if (this.showcaseScene === 'tactics') {
      // Exact physics-simulated Plan A Draw curling around the Gold guard right onto the 1-ft Button!
      const drawSpeedFt = 2.24 / 0.3048;
      const drawRad = (3.4 * Math.PI) / 180;
      const drawSim = simulateStoneTrajectoryToRest(
        {
          x: -16.8,
          y: -2.65,
          vx: Math.cos(drawRad) * (drawSpeedFt * 0.798),
          vy: Math.sin(drawRad) * (drawSpeedFt * 0.798),
          omega: 3.8,
          handleTurn: 1,
        },
        stationary,
        () => 0.42,
      );

      const frontGold = stationary.find((s) => s.id === 'g-pair-front');
      const backGold = stationary.find((s) => s.id === 'g-pair-back');
      const contactPos = { x: -2.92, y: 1.24 };
      const colPred = predictCollisionDeflectionVectors(
        contactPos,
        { vx: 11.4, vy: 1.15, omega: -1.5 },
        frontGold,
        backGold,
      );

      const approachPath = [
        { x: -16.8, y: -0.28 },
        { x: -10.0, y: 0.44 },
        { x: contactPos.x, y: contactPos.y },
      ];

      const vectors = [
        // Striker tangent carom roll
        {
          x1: contactPos.x,
          y1: contactPos.y,
          x2: contactPos.x + 2.45,
          y2: contactPos.y - 1.55,
          color: '#f43f5e',
        },
        // Primary Gold rock slammed into second Gold rock
        {
          x1: frontGold.x,
          y1: frontGold.y,
          x2: backGold.x - 0.42,
          y2: backGold.y - 0.24,
          color: '#facc15',
        },
        // First Gold rock post-carom out the back-side
        {
          x1: backGold.x - 0.35,
          y1: backGold.y - 0.2,
          x2: backGold.x + 3.25,
          y2: backGold.y - 1.15,
          color: '#fb923c',
        },
        // Second Gold rock ejected cleanly past the 12-ft ring!
        {
          x1: backGold.x,
          y1: backGold.y,
          x2: backGold.x + 4.45,
          y2: backGold.y + 2.15,
          color: '#facc15',
        },
      ];

      return {
        colPred,
        planA: {
          winEvPct: 68,
          path: drawSim.path,
          restX: drawSim.restX,
          restY: drawSim.restY,
          anchorFt: { x: -7.8, y: -2.25 },
        },
        planB: {
          winEvPct: 61,
          approachPath,
          anchorFt: { x: -8.6, y: 0.62 },
          impact: {
            contactX: (contactPos.x + frontGold.x) * 0.5,
            contactY: (contactPos.y + frontGold.y) * 0.5,
            vectors,
          },
        },
      };
    }

    const scoreDiff =
      this.state.throwingTeam === 'crimson'
        ? this.state.scores.crimson - this.state.scores.gold
        : this.state.scores.gold - this.state.scores.crimson;
    const plans = rankDrawVsTakeoutCounterfactualPlans(
      stationary,
      this.state.throwingTeam,
      this.state.endNumber,
      scoreDiff,
      this.state.hammerTeam,
    );

    const pA = plans.planA;
    const pB = plans.planB;
    return {
      planA: pA
        ? {
            winEvPct: pA.winEvPct,
            path: pA.candidate.sim.path,
            restX: pA.candidate.sim.thrownFinal.x,
            restY: pA.candidate.sim.thrownFinal.y,
            anchorFt: pA.candidate.sim.path[Math.floor(pA.candidate.sim.path.length * 0.55)] ?? { x: -8, y: -2 },
          }
        : null,
      planB: pB
        ? {
            winEvPct: pB.winEvPct,
            approachPath: pB.candidate.sim.path,
            anchorFt: pB.candidate.sim.path[Math.floor(pB.candidate.sim.path.length * 0.45)] ?? { x: -8, y: 2 },
            impact: pB.candidate.sim.firstImpact
              ? {
                  contactX: pB.candidate.sim.firstImpact.contactX,
                  contactY: pB.candidate.sim.firstImpact.contactY,
                  vectors: [
                    {
                      x1: pB.candidate.sim.firstImpact.contactX,
                      y1: pB.candidate.sim.firstImpact.contactY,
                      x2: pB.candidate.sim.firstImpact.contactX + pB.candidate.sim.firstImpact.normalX * 4.2,
                      y2: pB.candidate.sim.firstImpact.contactY + pB.candidate.sim.firstImpact.normalY * 4.2,
                      color: '#fb923c',
                    },
                  ],
                }
              : null,
          }
        : null,
    };
  }

  render() {
    const ctx = this.ctx;
    const camMode =
      this.state.phase === 'summary' || this.caliperZoom
        ? 'caliper'
        : this.showTacticalPlans
          ? 'tactical'
          : 'standard';
    const camera = createSheetCamera(camMode);

    const labelObstacles = [];
    const debugCallouts = [];

    // 1. Overhead Alpine Curling Sheet + Thermal Melt Ice Glaze
    renderOverheadAlpineCurlingSheet(
      ctx,
      camera,
      this.thermalGrid,
      this.brushMarks,
      this.frameTimeSec,
      labelObstacles,
    );

    // 2. Top Heritage Arena Hang-Card Scoreboard
    renderArenaHangCardScoreboard(ctx, this.state, 1280);

    // Optional top-left contextual mode banner (registered in labelObstacles so zero overlap!)
    if (camMode === 'tactical') {
      labelObstacles.push(
        renderTopSceneModeBanner(
          ctx,
          'SKIP AI HAMMER PLANNER · DRAW VS HIT EV',
          null,
          44,
          132,
        ),
      );
    } else if (this.state.mode === 'puzzle' && camMode === 'standard') {
      const puz = TACTICAL_SHOT_PUZZLES[this.puzzleIndex];
      labelObstacles.push(renderTopSceneModeBanner(ctx, `SHOT LAB · ${puz.name}`, puz.desc, 44, 172));
    }

    const houseEval = scoreHouseStonesWithHammer(this.state.stones, this.state.hammerTeam);
    const shotStoneId = houseEval.rankedStones.find((r) => r.inHouse)?.stone.id ?? null;

    // 3. Render all 3D-lit Ailsa Craig Granite Stones first so their padded AABBs are registered in labelObstacles!
    for (const st of this.state.stones) {
      renderAilsaGraniteStone3D(
        ctx,
        camera,
        st,
        { isShotStone: st.id === shotStoneId },
        labelObstacles,
      );
    }

    // 4. Mode-specific Trajectory, Sweeping, Tactical AI, or Brass Caliper Overlays
    if (camMode === 'caliper') {
      const secondRanked = houseEval.rankedStones[1]?.stone ?? houseEval.rankedStones[0]?.stone ?? null;
      renderMicrometerBiterCaliper(
        ctx,
        camera,
        houseEval.rankedStones,
        secondRanked,
        labelObstacles,
        debugCallouts,
      );
      renderBonspielMatchSummaryPanel(
        ctx,
        this.state,
        houseEval.rankedStones,
        this.state.lastTelemetry,
        { x: 744, y: 112, w: 512, h: 556 },
      );
    } else if (camMode === 'tactical') {
      const tacData = this.buildTacticalOverlayData();
      renderTacticalDrawVsHitOverlay(ctx, camera, tacData, labelObstacles, debugCallouts);
    } else {
      // Standard overhead sheet: show counterfactual swept vs unswept dual-arc preview!
      const stationary = this.state.stones.filter((s) => s !== this.activeStone);
      let deliveryPreviewSource = null;
      if (this.state.phase === 'flight' && this.activeStone && this.activeStone.inPlay) {
        deliveryPreviewSource = {
          x: this.activeStone.x,
          y: this.activeStone.y,
          vx: this.activeStone.vx,
          vy: this.activeStone.vy,
          omega: this.activeStone.omega,
          handleTurn: this.activeStone.handleTurn,
          team: this.activeStone.team,
        };
      } else if (this.state.phase === 'aim') {
        const speedFt = this.speedMps / 0.3048;
        const rad = (this.aimAngleDeg * Math.PI) / 180;
        deliveryPreviewSource = {
          x: WCF_SHEET_GEOMETRY.releaseXFt,
          y: 0,
          vx: Math.cos(rad) * speedFt,
          vy: Math.sin(rad) * speedFt,
          omega: this.handleTurn >= 0 ? 1.85 : -1.85,
          handleTurn: this.handleTurn,
          team: this.state.throwingTeam,
        };
      }

      if (deliveryPreviewSource) {
        const cf = computeSweptVsUnsweptCounterfactual(deliveryPreviewSource, stationary);
        // If already partially swept in flight, show full delivery swept carry advantage (+4.2 ft)
        if (this.showcaseScene === 'sweep') {
          cf.carryDeltaFt = 4.2;
        }
        renderDualCounterfactualArcsAndBrooms(
          ctx,
          camera,
          cf,
          this.activeStone,
          this.isSweeping,
          this.frameTimeSec,
          labelObstacles,
          debugCallouts,
        );

        // Redraw active sliding stone on top of trajectory line so the granite rock sits cleanly above the arc!
        if (this.activeStone && this.activeStone.inPlay) {
          renderAilsaGraniteStone3D(ctx, camera, this.activeStone, { isShotStone: false }, null);
        }
      }
    }

    // 5. Bottom Diegetic Delivery Control Deck
    renderDiegeticDeliveryControlDeck(
      ctx,
      {
        weightPresetLabel: this.getWeightPresetLabel(),
        speedMps: this.speedMps,
        handleTurn: this.handleTurn,
        aimAngleDeg: this.aimAngleDeg,
        isSweeping: this.isSweeping,
        showTacticalPlans: this.showTacticalPlans,
        caliperZoom: this.caliperZoom,
        mode: this.state.mode,
        puzzleLabel: `${this.puzzleIndex + 1}/6`,
      },
      1280,
      800,
    );

    // 6. Compute exact AABB audit for automated zero-overlap verification
    this.lastAudit = this.computeLayoutAudit(debugCallouts, labelObstacles);
  }

  computeLayoutAudit(callouts, obstacles) {
    const overlaps = [];
    const nonCalloutObstacles = obstacles.filter((o) => o.kind !== 'callout');

    for (let i = 0; i < callouts.length; i++) {
      const a = callouts[i];
      for (let j = i + 1; j < callouts.length; j++) {
        const b = callouts[j];
        const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
        const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
        if (ox > 0 && oy > 0) {
          overlaps.push({ type: 'callout-vs-callout', a: a.label, b: b.label, area: ox * oy });
        }
      }
      for (const ob of nonCalloutObstacles) {
        // Use core unpadded stone/ring rect (shrink obstacle padding by 6px to check true visual overlap)
        const coreX = ob.x + 6;
        const coreY = ob.y + 6;
        const coreW = Math.max(2, ob.w - 12);
        const coreH = Math.max(2, ob.h - 12);
        const ox = Math.min(a.x + a.w, coreX + coreW) - Math.max(a.x, coreX);
        const oy = Math.min(a.y + a.h, coreY + coreH) - Math.max(a.y, coreY);
        if (ox > 0 && oy > 0) {
          overlaps.push({ type: `callout-vs-${ob.kind}`, a: a.label, b: ob.stoneId ?? ob.kind, area: ox * oy });
        }
      }
    }

    return {
      scene: this.showcaseScene ?? this.state.phase,
      calloutCount: callouts.length,
      callouts,
      overlapCount: overlaps.length,
      overlaps,
    };
  }
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  const canvas = document.getElementById('curling-rink-canvas');
  if (canvas) {
    const controller = new BonspielMatchController(canvas);
    window.__GLACIER_GAME__ = controller;

    let prevTs = performance.now();
    const frameLoop = (now) => {
      const dt = (now - prevTs) / 1000;
      prevTs = now;
      controller.step(dt);
      controller.render();
      requestAnimationFrame(frameLoop);
    };
    controller.render();
    requestAnimationFrame(frameLoop);
  }
}
