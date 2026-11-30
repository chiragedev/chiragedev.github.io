(() => {
  'use strict';

  const TAU = Math.PI * 2;
  const STEP_DT = 1 / 60;
  const SUBSTEPS = 2;
  const SUB_DT = STEP_DT / SUBSTEPS;

  const config = Object.freeze({
    seconds: 24,
    width: 360,
    canonHeight: 420,
    edgeMargin: 26,
    tapSlop: 22,
    wallLeft: 27,
    wallRight: 333,
    laneCount: 9,
    laneWidth: 34,
    dropMinX: 44,
    dropMaxX: 316,
    dropY: 14,
    gravity: 540,
    maxSpeed: 480,
    orbRadius: 5.8,
    pegRadius: 3.8,
    bumperRadius: 9,
    spinnerX: 180,
    spinnerY: 218,
    spinnerLen: 14.5,
    spinnerCapRadius: 2.4,
    dividerTopY: 352,
    dividerBotY: 414,
    dividerRadius: 2.4,
    catchY: 396,
    maxStamina: 5,
    staminaRegenPerSec: 0.90,
    cooldownSteps: 21, // 0.35s
    maxActiveOrbs: 8,
    orbPoolSize: 10,
    trailLength: 8,
    particlePoolSize: 64,
    ringPoolSize: 16,
    haloRadius: 20,
    haloAmp: 114,
    bumperActivationTime: 8,
    frenzyTime: 16,
    bumperBonus: 5,
    buckets: Object.freeze([4, 10, 20, 50, 130, 50, 20, 10, 4]),
  });

  const bucketPalette = Object.freeze([
    { fill: '#1a2748', rim: '#6c83b5', text: '#dce8ff' },
    { fill: '#0e324a', rim: '#4ff4ff', text: '#dcfcff' },
    { fill: '#28184d', rim: '#c48cff', text: '#f3e6ff' },
    { fill: '#3d153c', rim: '#ff7ac6', text: '#ffe6f5' },
    { fill: '#473010', rim: '#ffd166', text: '#fff8db' },
    { fill: '#3d153c', rim: '#ff7ac6', text: '#ffe6f5' },
    { fill: '#28184d', rim: '#c48cff', text: '#f3e6ff' },
    { fill: '#0e324a', rim: '#4ff4ff', text: '#dcfcff' },
    { fill: '#1a2748', rim: '#6c83b5', text: '#dce8ff' },
  ]);

  const PEG_ROWS = Object.freeze([
    { y: 50, xs: [44, 78, 112, 146, 180, 214, 248, 282, 316] },
    { y: 82, xs: [61, 95, 129, 163, 197, 231, 265, 299] },
    { y: 114, xs: [44, 78, 112, 146, 180, 214, 248, 282, 316] },
    { y: 186, xs: [61, 95, 129, 163, 197, 231, 265, 299] },
    { y: 218, xs: [44, 78, 112, 146, 214, 248, 282, 316] },
    { y: 250, xs: [61, 95, 129, 163, 197, 231, 265, 299] },
    { y: 322, xs: [61, 95, 129, 163, 197, 231, 265, 299] },
  ]);

  const DIVIDERS = Object.freeze([61, 95, 129, 163, 197, 231, 265, 299]);

  // Pre-allocated scratch arrays per trail length (2..trailLength) so draw() never allocates.
  const trailScratchByLen = Array.from({ length: config.trailLength + 1 }, (_, len) =>
    Array.from({ length: len }, () => ({ x: 0, y: 0 })));

  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const lerp = (a, b, t) => a + (b - a) * t;

  function layoutFor(api) {
    const width = api?.width ?? config.width;
    const height = api?.height ?? 779;
    const safe = api?.safe ?? { top: 88, bottom: 56 };
    const boardTop = safe.top + 38;
    const boardBottom = height - safe.bottom - 14;
    const boardSpan = Math.max(240, boardBottom - boardTop);
    return { width, height, safe, boardTop, boardBottom, boardSpan };
  }

  function toScreenY(cy, layout) {
    return layout.boardTop + (cy / config.canonHeight) * layout.boardSpan;
  }

  function fxRand(state) {
    state.fxSeed = (Math.imul(state.fxSeed, 1664525) + 1013904223) >>> 0;
    return state.fxSeed / 4294967296;
  }

  function resolveTrailColor(api, fallback) {
    const spec = api?.cosmetic?.trail;
    if (!spec || spec === 'none' || spec === false) return fallback;
    if (typeof spec === 'string') return spec;
    if (typeof spec === 'object' && typeof spec.color === 'string' && spec.color) return spec.color;
    return fallback;
  }

  function haloXAt(state, time) {
    const t0 = Math.min(time, config.bumperActivationTime);
    const t1 = Math.max(0, time - config.bumperActivationTime);
    const phase = state.haloPhase + t0 * 1.15 + t1 * 1.55;
    return 180 + Math.sin(phase) * config.haloAmp;
  }

  function spotlightPosAt(state, time) {
    const t0 = Math.min(time, config.bumperActivationTime);
    const t1 = Math.max(0, Math.min(time, config.frenzyTime) - config.bumperActivationTime);
    const t2 = Math.max(0, time - config.frenzyTime);
    const phase = state.spotPhase + t0 * 0.68 + t1 * 1.12 + t2 * 1.48;
    // Sweeps continuously across inner buckets 1..7 without teleporting across phase thresholds.
    return 4 + Math.sin(phase) * 3;
  }

  function spotlightMultAt(time) {
    return time >= config.frenzyTime ? 4 : 3;
  }

  function bumperStateAt(state, time) {
    const ramped = time >= config.bumperActivationTime;
    const frenzy = time >= config.frenzyTime;
    const freqA = frenzy ? 2.15 : ramped ? 1.75 : 1.05;
    const ampA = ramped ? 106 : 86;
    const t0 = Math.min(time, config.bumperActivationTime);
    const t1 = Math.max(0, Math.min(time, config.frenzyTime) - config.bumperActivationTime);
    const t2 = Math.max(0, time - config.frenzyTime);
    const phaseA = state.bumperPhaseA + t0 * 1.05 + t1 * 1.75 + t2 * 2.15;
    const ax = 180 + Math.sin(phaseA) * ampA;
    const avx = Math.cos(phaseA) * ampA * freqA;

    const bActive = ramped;
    const freqB = frenzy ? 2.45 : 1.9;
    const ampB = 98;
    const phaseB = state.bumperPhaseB + t1 * 1.9 + t2 * 2.45;
    const bx = 180 - Math.sin(phaseB) * ampB;
    const bvx = bActive ? -Math.cos(phaseB) * ampB * freqB : 0;

    return {
      a: { active: true, x: ax, y: 150, vx: avx },
      b: { active: bActive, x: bx, y: 286, vx: bvx },
    };
  }

  function spinnerOmegaAt(state, time, difficulty = 0.35) {
    const diff = clamp(difficulty ?? 0.35, 0, 1);
    if (time < config.bumperActivationTime) {
      return state.spinnerDir * (1.55 + diff * 0.45);
    }
    const base = (time >= config.frenzyTime ? 3.25 : 2.65) + diff * 0.75;
    const wave = Math.sin(time * 0.95 + state.spinnerPhase);
    const dir = wave >= 0 ? state.spinnerDir : -state.spinnerDir;
    return dir * base;
  }

  function spawnRing(state, x, y, maxRadius, maxAge, color) {
    const pool = state.rings;
    let slot = null;
    for (let i = 0; i < pool.length; i++) {
      if (!pool[i].active) {
        slot = pool[i];
        break;
      }
    }
    if (!slot) {
      slot = pool[state.ringCursor];
      state.ringCursor = (state.ringCursor + 1) % pool.length;
    }
    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.maxRadius = maxRadius;
    slot.age = 0;
    slot.maxAge = maxAge;
    slot.color = color;
  }

  function spawnParticle(state, x, y, vx, vy, size, maxAge, color) {
    const pool = state.particles;
    let slot = null;
    for (let i = 0; i < pool.length; i++) {
      if (!pool[i].active) {
        slot = pool[i];
        break;
      }
    }
    if (!slot) {
      slot = pool[state.particleCursor];
      state.particleCursor = (state.particleCursor + 1) % pool.length;
    }
    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.vx = vx;
    slot.vy = vy;
    slot.size = size;
    slot.age = 0;
    slot.maxAge = maxAge;
    slot.color = color;
  }

  function spawnBurst(state, x, y, count, minSpd, maxSpd, color) {
    for (let i = 0; i < count; i++) {
      const a = -Math.PI + fxRand(state) * Math.PI * 2;
      const spd = minSpd + fxRand(state) * (maxSpd - minSpd);
      spawnParticle(
        state,
        x,
        y,
        Math.cos(a) * spd,
        Math.sin(a) * spd - 40,
        2.2 + fxRand(state) * 2.4,
        16 + Math.floor(fxRand(state) * 14),
        color,
      );
    }
  }

  function buildPegs() {
    const pegs = [];
    for (let r = 0; r < PEG_ROWS.length; r++) {
      const row = PEG_ROWS[r];
      for (let c = 0; c < row.xs.length; c++) {
        pegs.push({
          x: row.xs[c],
          y: row.y,
          flash: 0,
        });
      }
    }
    return pegs;
  }

  function create(random) {
    const pegs = buildPegs();
    const orbs = Array.from({ length: config.orbPoolSize }, () => ({
      active: false,
      id: 0,
      x: 180,
      y: config.dropY,
      vx: 0,
      vy: 0,
      charged: false,
      bounces: 0,
      hitBumperA: false,
      hitBumperB: false,
      stallTicks: 0,
      trailLen: 0,
      trail: Array.from({ length: config.trailLength }, () => ({ x: 0, y: 0 })),
    }));
    const buckets = config.buckets.map(mult => ({ mult, flash: 0, hits: 0 }));
    const particles = Array.from({ length: config.particlePoolSize }, () => ({
      active: false, x: 0, y: 0, vx: 0, vy: 0, size: 3, age: 0, maxAge: 20, color: '#4ff4ff',
    }));
    const rings = Array.from({ length: config.ringPoolSize }, () => ({
      active: false, x: 0, y: 0, maxRadius: 24, age: 0, maxAge: 18, color: '#4ff4ff',
    }));

    const state = {
      random,
      fxSeed: (Math.floor(random() * 0xffffffff) ^ 0x9e3779b9) >>> 0,
      time: 0,
      score: 0,
      stepCount: 0,
      stamina: config.maxStamina,
      cooldownSteps: 0,
      orbsDropped: 0,
      orbsLanded: 0,
      chargedDrops: 0,
      jackpots: 0,
      spotlightHits: 0,
      streak: 0,
      nextOrbId: 1,
      aimX: 180,
      haloPhase: random() * TAU,
      haloX: 180,
      spotPhase: random() * TAU,
      spotlightPos: 4,
      spotlightLane: 4,
      spotlightMult: 3,
      bumperPhaseA: random() * TAU,
      bumperPhaseB: random() * TAU,
      bumperAx: 180,
      bumperBx: 180,
      bumperBActive: false,
      bumperFlashA: 0,
      bumperFlashB: 0,
      spinnerDir: random() < 0.5 ? 1 : -1,
      spinnerPhase: random() * TAU,
      spinnerAngle: random() * TAU,
      spinnerFlash: 0,
      lastPegSfxStep: -10,
      announcedRamp: false,
      announcedFrenzy: false,
      particleCursor: 0,
      ringCursor: 0,
      pegs,
      orbs,
      buckets,
      particles,
      rings,
    };
    state.haloX = haloXAt(state, 0);
    state.spotlightPos = spotlightPosAt(state, 0);
    state.spotlightLane = clamp(Math.round(state.spotlightPos), 0, config.laneCount - 1);
    state.bumperAx = bumperStateAt(state, 0).a.x;
    return state;
  }

  function preview(state) {
    state.time = 10.8;
    state.stepCount = Math.round(state.time * 60);
    state.score = 465;
    state.stamina = 3.6;
    state.orbsDropped = 9;
    state.orbsLanded = 6;
    state.chargedDrops = 3;
    state.jackpots = 2;
    state.spotlightHits = 3;
    state.streak = 3;
    state.aimX = 180;
    state.haloX = 192;
    state.spotlightPos = 4.12;
    state.spotlightLane = 4;
    state.spotlightMult = 3;
    state.bumperAx = 128;
    state.bumperBx = 236;
    state.bumperBActive = true;
    state.bumperFlashA = 0.65;
    state.spinnerAngle = 0.72;
    state.buckets[4].flash = 0.75;

    for (let i = 0; i < state.pegs.length; i++) state.pegs[i].flash = 0;
    state.pegs[13].flash = 0.85;
    state.pegs[29].flash = 0.7;
    state.pegs[41].flash = 0.9;

    for (let i = 0; i < state.orbs.length; i++) state.orbs[i].active = false;
    const samples = [
      { x: 182, y: 102, vx: -28, vy: 155, charged: true, bounces: 2, pts: [[180, 18], [186, 46], [176, 74], [182, 102]] },
      { x: 154, y: 204, vx: 42, vy: 195, charged: false, bounces: 4, pts: [[126, 128], [134, 152], [146, 178], [154, 204]] },
      { x: 208, y: 312, vx: -24, vy: 245, charged: true, bounces: 6, pts: [[224, 232], [218, 260], [212, 286], [208, 312]] },
    ];
    for (let i = 0; i < samples.length; i++) {
      const orb = state.orbs[i];
      const src = samples[i];
      orb.active = true;
      orb.id = i + 1;
      orb.x = src.x;
      orb.y = src.y;
      orb.vx = src.vx;
      orb.vy = src.vy;
      orb.charged = src.charged;
      orb.bounces = src.bounces;
      orb.trailLen = src.pts.length;
      for (let t = 0; t < src.pts.length; t++) {
        orb.trail[t].x = src.pts[t][0];
        orb.trail[t].y = src.pts[t][1];
      }
    }
    spawnRing(state, 180, 392, 34, 18, '#ffd166');
  }

  function activeOrbCount(state) {
    let count = 0;
    for (let i = 0; i < state.orbs.length; i++) {
      if (state.orbs[i].active) count++;
    }
    return count;
  }

  function pushTrailPoint(orb) {
    if (orb.trailLen < config.trailLength) {
      orb.trail[orb.trailLen].x = orb.x;
      orb.trail[orb.trailLen].y = orb.y;
      orb.trailLen++;
      return;
    }
    for (let i = 0; i < config.trailLength - 1; i++) {
      orb.trail[i].x = orb.trail[i + 1].x;
      orb.trail[i].y = orb.trail[i + 1].y;
    }
    orb.trail[config.trailLength - 1].x = orb.x;
    orb.trail[config.trailLength - 1].y = orb.y;
  }

  function dropOrb(state, rawX, api) {
    if (state.cooldownSteps > 0 || state.stamina < 1) return false;
    if (activeOrbCount(state) >= config.maxActiveOrbs) return false;

    let slot = null;
    for (let i = 0; i < state.orbs.length; i++) {
      if (!state.orbs[i].active) {
        slot = state.orbs[i];
        break;
      }
    }
    if (!slot) return false;

    const dropX = clamp(rawX, config.dropMinX, config.dropMaxX);
    const haloX = haloXAt(state, state.time);
    const charged = Math.abs(dropX - haloX) <= config.haloRadius;

    state.aimX = dropX;
    state.stamina = Math.max(0, state.stamina - 1);
    state.cooldownSteps = config.cooldownSteps;
    state.orbsDropped++;
    if (charged) state.chargedDrops++;

    slot.active = true;
    slot.id = state.nextOrbId++;
    slot.x = dropX;
    slot.y = config.dropY;
    slot.vx = (state.random() - 0.5) * 14;
    slot.vy = 85;
    slot.charged = charged;
    slot.bounces = 0;
    slot.hitBumperA = false;
    slot.hitBumperB = false;
    slot.stallTicks = 0;
    slot.trailLen = 1;
    slot.trail[0].x = dropX;
    slot.trail[0].y = config.dropY;

    const layout = layoutFor(api);
    const launchSy = toScreenY(config.dropY, layout);
    spawnRing(state, dropX, config.dropY, charged ? 24 : 14, 14, charged ? '#ffd166' : '#4ff4ff');
    if (charged) {
      api?.effect?.('perfect', dropX, launchSy, 1.15);
      api?.pop?.('×2 ORB!', dropX, launchSy + 18, '#ffd166');
    } else {
      api?.effect?.('hit', dropX, launchSy, 0.72);
    }
    return true;
  }

  function collideCircle(state, orb, cx, cy, cr, cvx, restitution, jitter, isPegOrBumper) {
    const dx = orb.x - cx;
    const dy = orb.y - cy;
    const minDist = config.orbRadius + cr;
    const distSq = dx * dx + dy * dy;
    if (distSq >= minDist * minDist) return false;

    const dist = Math.sqrt(distSq);
    let nx = dist > 1e-4 ? dx / dist : (orb.id & 1 ? 0.22 : -0.22);
    let ny = dist > 1e-4 ? dy / dist : -0.97;

    if (isPegOrBumper && Math.abs(nx) < 0.08 && ny < -0.5) {
      const sign = orb.id & 1 ? 1 : -1;
      nx = sign * (0.14 + state.random() * 0.08);
      ny = -Math.sqrt(Math.max(0.01, 1 - nx * nx));
    }

    orb.x = cx + nx * (minDist + 0.05);
    orb.y = cy + ny * (minDist + 0.05);

    const rvx = orb.vx - cvx;
    const rvy = orb.vy;
    const vn = rvx * nx + rvy * ny;
    if (vn < 0) {
      orb.vx = cvx + rvx - (1 + restitution) * vn * nx + (state.random() - 0.5) * jitter;
      orb.vy = rvy - (1 + restitution) * vn * ny;
      if (isPegOrBumper) {
        orb.bounces++;
        orb.stallTicks = 0;
      }
      return true;
    }
    return false;
  }

  function collideCapsule(state, orb, ax, ay, bx, by, capRadius, vBx, vBy, restitution) {
    const abx = bx - ax;
    const aby = by - ay;
    const abLenSq = abx * abx + aby * aby;
    const t = abLenSq > 1e-6 ? clamp(((orb.x - ax) * abx + (orb.y - ay) * aby) / abLenSq, 0, 1) : 0;
    const px = ax + abx * t;
    const py = ay + aby * t;
    const dx = orb.x - px;
    const dy = orb.y - py;
    const minDist = config.orbRadius + capRadius;
    const distSq = dx * dx + dy * dy;
    if (distSq >= minDist * minDist) return false;

    const dist = Math.sqrt(distSq);
    let nx;
    let ny;
    if (dist > 1e-4) {
      nx = dx / dist;
      ny = dy / dist;
    } else if (abLenSq > 1e-6) {
      const inv = 1 / Math.sqrt(abLenSq);
      nx = -aby * inv;
      ny = abx * inv;
    } else {
      nx = orb.id & 1 ? 1 : -1;
      ny = 0;
    }

    orb.x = px + nx * (minDist + 0.05);
    orb.y = py + ny * (minDist + 0.05);

    const bladeVx = vBx * t;
    const bladeVy = vBy * t;
    const rvx = orb.vx - bladeVx;
    const rvy = orb.vy - bladeVy;
    const vn = rvx * nx + rvy * ny;
    if (vn < 0) {
      orb.vx = bladeVx + rvx - (1 + restitution) * vn * nx;
      orb.vy = bladeVy + rvy - (1 + restitution) * vn * ny;
      orb.stallTicks = 0;
      return true;
    }
    return false;
  }

  function settleOrb(state, orb, api, layout) {
    const lane = clamp(Math.floor((orb.x - config.wallLeft) / config.laneWidth), 0, config.laneCount - 1);
    const bucket = state.buckets[lane];
    const base = bucket.mult;
    const onSpotlight = lane === state.spotlightLane;
    const spotFactor = onSpotlight ? state.spotlightMult : 1;
    const chargeFactor = orb.charged ? 2 : 1;
    const pts = Math.round(base * spotFactor * chargeFactor);

    orb.active = false;
    state.orbsLanded++;
    bucket.flash = 1;
    bucket.hits++;
    state.score += pts;

    const bx = config.wallLeft + (lane + 0.5) * config.laneWidth;
    const by = config.catchY;
    const sy = toScreenY(by, layout);
    const isJackpot = lane === 4 || pts >= 120;

    if (lane === 4) state.jackpots++;
    if (onSpotlight) state.spotlightHits++;
    if (base >= 20 || onSpotlight) state.streak++;
    else state.streak = 0;

    const popColor = isJackpot ? '#ffd166' : onSpotlight ? '#ff8ad4' : base >= 20 ? '#c48cff' : '#7deeff';
    spawnRing(state, bx, by, isJackpot ? 38 : onSpotlight ? 30 : 20, isJackpot ? 22 : 16, popColor);
    spawnBurst(state, bx, by, isJackpot ? 16 : onSpotlight ? 11 : 6, 55, isJackpot ? 185 : 130, popColor);

    if (isJackpot) {
      api?.hitStop?.(2);
      api?.effect?.('combo', bx, sy, lane === 4 ? 1.35 : 1.15);
      api?.pop?.('+' + pts + '!', bx, sy - 14, '#ffd166');
    } else if (onSpotlight || base >= 20) {
      api?.effect?.('perfect', bx, sy, onSpotlight ? 1.15 : 1.0);
      api?.pop?.('+' + pts, bx, sy - 12, popColor);
    } else {
      api?.effect?.('hit', bx, sy, 0.88);
      api?.pop?.('+' + pts, bx, sy - 10, popColor);
    }
  }

  function update(state, api) {
    const layout = layoutFor(api);
    const difficulty = api?.difficulty ?? 0.35;
    state.stepCount++;

    if (state.cooldownSteps > 0) state.cooldownSteps--;
    state.stamina = Math.min(config.maxStamina, state.stamina + config.staminaRegenPerSec * STEP_DT);

    state.haloX = haloXAt(state, state.time);
    state.spotlightPos = spotlightPosAt(state, state.time);
    state.spotlightLane = clamp(Math.round(state.spotlightPos), 0, config.laneCount - 1);
    state.spotlightMult = spotlightMultAt(state.time);

    if (!state.announcedRamp && state.time >= config.bumperActivationTime) {
      state.announcedRamp = true;
      api?.feedback?.('BUMPERS ACTIVE!');
      spawnRing(state, 180, 286, 42, 22, '#ff7ac6');
    }
    if (!state.announcedFrenzy && state.time >= config.frenzyTime) {
      state.announcedFrenzy = true;
      api?.feedback?.('×4 SPOTLIGHT!');
    }

    const bumpers = bumperStateAt(state, state.time);
    state.bumperAx = bumpers.a.x;
    state.bumperBx = bumpers.b.x;
    state.bumperBActive = bumpers.b.active;

    const omega = spinnerOmegaAt(state, state.time, difficulty);
    state.spinnerAngle = (state.spinnerAngle + omega * STEP_DT) % TAU;

    for (let i = 0; i < state.pegs.length; i++) {
      if (state.pegs[i].flash > 0) state.pegs[i].flash = Math.max(0, state.pegs[i].flash - 0.08);
    }
    for (let i = 0; i < state.buckets.length; i++) {
      if (state.buckets[i].flash > 0) state.buckets[i].flash = Math.max(0, state.buckets[i].flash - 0.055);
    }
    if (state.bumperFlashA > 0) state.bumperFlashA = Math.max(0, state.bumperFlashA - 0.08);
    if (state.bumperFlashB > 0) state.bumperFlashB = Math.max(0, state.bumperFlashB - 0.08);
    if (state.spinnerFlash > 0) state.spinnerFlash = Math.max(0, state.spinnerFlash - 0.08);

    for (let i = 0; i < state.particles.length; i++) {
      const p = state.particles[i];
      if (!p.active) continue;
      p.age++;
      if (p.age >= p.maxAge) {
        p.active = false;
        continue;
      }
      p.x += p.vx * STEP_DT;
      p.y += p.vy * STEP_DT;
      p.vy += 260 * STEP_DT;
    }

    for (let i = 0; i < state.rings.length; i++) {
      const r = state.rings[i];
      if (!r.active) continue;
      r.age++;
      if (r.age >= r.maxAge) r.active = false;
    }

    for (let i = 0; i < state.orbs.length; i++) {
      const orb = state.orbs[i];
      if (!orb.active) continue;

      for (let sub = 0; sub < SUBSTEPS; sub++) {
        orb.vy += config.gravity * SUB_DT;
        const speed = Math.hypot(orb.vx, orb.vy);
        if (speed > config.maxSpeed) {
          const scale = config.maxSpeed / speed;
          orb.vx *= scale;
          orb.vy *= scale;
        }
        orb.x += orb.vx * SUB_DT;
        orb.y += orb.vy * SUB_DT;

        // Side walls
        if (orb.x - config.orbRadius < config.wallLeft) {
          orb.x = config.wallLeft + config.orbRadius;
          orb.vx = Math.abs(orb.vx) * 0.72 + 12;
        } else if (orb.x + config.orbRadius > config.wallRight) {
          orb.x = config.wallRight - config.orbRadius;
          orb.vx = -Math.abs(orb.vx) * 0.72 - 12;
        }
        if (orb.y - config.orbRadius < 4) {
          orb.y = 4 + config.orbRadius;
          orb.vy = Math.abs(orb.vy) * 0.5;
        }

        // Static pegs
        for (let p = 0; p < state.pegs.length; p++) {
          const peg = state.pegs[p];
          if (Math.abs(orb.y - peg.y) > 16 || Math.abs(orb.x - peg.x) > 16) continue;
          if (collideCircle(state, orb, peg.x, peg.y, config.pegRadius, 0, 0.62, 14, true)) {
            peg.flash = 1;
            if (state.stepCount - state.lastPegSfxStep >= 3) {
              state.lastPegSfxStep = state.stepCount;
              const pitch = Math.min(2.2, 0.85 + orb.bounces * 0.11);
              api?.effect?.('hit', peg.x, toScreenY(peg.y, layout), pitch);
            }
          }
        }

        // Moving Bumper A (always active)
        if (Math.abs(orb.y - bumpers.a.y) <= 22 && Math.abs(orb.x - bumpers.a.x) <= 22) {
          if (collideCircle(state, orb, bumpers.a.x, bumpers.a.y, config.bumperRadius, bumpers.a.vx, 1.12, 18, true)) {
            state.bumperFlashA = 1;
            const bsy = toScreenY(bumpers.a.y, layout);
            spawnRing(state, bumpers.a.x, bumpers.a.y, 24, 14, '#4ff4ff');
            if (!orb.hitBumperA) {
              orb.hitBumperA = true;
              state.score += config.bumperBonus;
              api?.pop?.('+' + config.bumperBonus, bumpers.a.x, bsy - 12, '#4ff4ff');
            }
            api?.effect?.('hit', bumpers.a.x, bsy, 1.45);
          }
        }

        // Moving Bumper B (activates at t >= 8s)
        if (bumpers.b.active && Math.abs(orb.y - bumpers.b.y) <= 22 && Math.abs(orb.x - bumpers.b.x) <= 22) {
          if (collideCircle(state, orb, bumpers.b.x, bumpers.b.y, config.bumperRadius, bumpers.b.vx, 1.14, 18, true)) {
            state.bumperFlashB = 1;
            const bsy = toScreenY(bumpers.b.y, layout);
            spawnRing(state, bumpers.b.x, bumpers.b.y, 24, 14, '#ff7ac6');
            if (!orb.hitBumperB) {
              orb.hitBumperB = true;
              state.score += config.bumperBonus;
              api?.pop?.('+' + config.bumperBonus, bumpers.b.x, bsy - 12, '#ff7ac6');
            }
            api?.effect?.('hit', bumpers.b.x, bsy, 1.55);
          }
        }

        // Central 3-blade Gate Spinner
        if (Math.abs(orb.y - config.spinnerY) <= 26 && Math.abs(orb.x - config.spinnerX) <= 26) {
          for (let k = 0; k < 3; k++) {
            const angle = state.spinnerAngle + k * (TAU / 3);
            const tipX = config.spinnerX + Math.cos(angle) * config.spinnerLen;
            const tipY = config.spinnerY + Math.sin(angle) * config.spinnerLen;
            const tipVx = -omega * (tipY - config.spinnerY);
            const tipVy = omega * (tipX - config.spinnerX);
            if (collideCapsule(
              state,
              orb,
              config.spinnerX,
              config.spinnerY,
              tipX,
              tipY,
              config.spinnerCapRadius,
              tipVx,
              tipVy,
              0.85,
            )) {
              state.spinnerFlash = 1;
              orb.bounces++;
              if (state.stepCount - state.lastPegSfxStep >= 3) {
                state.lastPegSfxStep = state.stepCount;
                api?.effect?.('hit', config.spinnerX, toScreenY(config.spinnerY, layout), 1.32);
              }
            }
          }
        }

        // Bucket divider capsules
        if (orb.y + config.orbRadius >= config.dividerTopY - 4) {
          for (let d = 0; d < DIVIDERS.length; d++) {
            const dx = DIVIDERS[d];
            if (Math.abs(orb.x - dx) > 12) continue;
            collideCapsule(state, orb, dx, config.dividerTopY, dx, config.dividerBotY, config.dividerRadius, 0, 0, 0.45);
          }
        }
      }

      // Anti-stall guard in peg field
      if (orb.y < config.dividerTopY && Math.hypot(orb.vx, orb.vy) < 28) {
        orb.stallTicks++;
        if (orb.stallTicks >= 18) {
          orb.vx += (orb.id & 1 ? 1 : -1) * 48;
          orb.vy += 70;
          orb.stallTicks = 0;
        }
      } else {
        orb.stallTicks = 0;
      }

      pushTrailPoint(orb);

      if (orb.y >= config.catchY) {
        settleOrb(state, orb, api, layout);
      }
    }

    if (state.time >= config.seconds) {
      api?.finish?.();
    }
  }

  function input(state, from, to, api) {
    if (!from || !to) return;
    const width = api?.width ?? config.width;
    const height = api?.height ?? 779;
    const safe = api?.safe ?? { top: 88, bottom: 56 };
    if (from.x < config.edgeMargin || from.x > width - config.edgeMargin) return;
    if (from.y < safe.top || from.y > height - safe.bottom) return;
    if (Math.hypot(to.x - from.x, to.y - from.y) > config.tapSlop) return;
    dropOrb(state, to.x, api);
  }

  function paintBackdrop(ctx, layout) {
    const { width, height, safe, boardTop, boardBottom } = layout;
    const bg = ctx.createLinearGradient(0, 0, 0, height);
    bg.addColorStop(0, '#09091a');
    bg.addColorStop(0.5, '#10112b');
    bg.addColorStop(1, '#190d28');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);

    const aura = ctx.createRadialGradient(width * 0.5, boardTop + (boardBottom - boardTop) * 0.45, 24, width * 0.5, boardTop + (boardBottom - boardTop) * 0.45, 220);
    aura.addColorStop(0, '#2a1c5c40');
    aura.addColorStop(0.6, '#12183d1c');
    aura.addColorStop(1, '#09091a00');
    ctx.fillStyle = aura;
    ctx.fillRect(0, 0, width, height);

    // Subtle background grid
    ctx.strokeStyle = '#4ff4ff0b';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 36; x < width; x += 36) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
    }
    for (let y = 36; y < height; y += 36) {
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
    }
    ctx.stroke();

    // Outer cabinet frame
    ctx.fillStyle = '#070816ee';
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(23, boardTop - 4, 314, boardBottom - boardTop + 8, 12);
    else ctx.rect(23, boardTop - 4, 314, boardBottom - boardTop + 8);
    ctx.fill();

    const playBg = ctx.createLinearGradient(0, boardTop, 0, boardBottom);
    playBg.addColorStop(0, '#090b1d');
    playBg.addColorStop(0.7, '#0c0e24');
    playBg.addColorStop(1, '#120d26');
    ctx.fillStyle = playBg;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(27, boardTop, 306, boardBottom - boardTop, 9);
    else ctx.rect(27, boardTop, 306, boardBottom - boardTop);
    ctx.fill();

    // Subtle vertical lane channels
    ctx.strokeStyle = '#4ff4ff0e';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i < DIVIDERS.length; i++) {
      const dx = DIVIDERS[i];
      ctx.moveTo(dx, boardTop + 8);
      ctx.lineTo(dx, boardBottom - 6);
    }
    ctx.stroke();

    // Neon cabinet wall trim
    ctx.strokeStyle = '#4ff4ff48';
    ctx.lineWidth = 2;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(26, boardTop - 1, 308, boardBottom - boardTop + 2, 10);
    else ctx.rect(26, boardTop - 1, 308, boardBottom - boardTop + 2);
    ctx.stroke();

    // Bucket dividers
    const divTopSy = toScreenY(config.dividerTopY, layout);
    const divBotSy = toScreenY(config.dividerBotY, layout);
    for (let i = 0; i < DIVIDERS.length; i++) {
      const dx = DIVIDERS[i];
      ctx.fillStyle = '#242b52';
      ctx.fillRect(dx - 2, divTopSy, 4, divBotSy - divTopSy);
      ctx.fillStyle = '#8aa2db';
      ctx.beginPath();
      ctx.arc(dx, divTopSy, 2.4, 0, TAU);
      ctx.fill();
    }

    // Top margin corner accents inside safe band
    ctx.fillStyle = '#4ff4ff26';
    ctx.fillRect(26, safe.top + 2, 14, 1);
    ctx.fillRect(width - 40, safe.top + 2, 14, 1);
  }

  function drawStaminaAndBadge(ctx, state, layout) {
    const y = layout.safe.top + 11;
    const pipW = 16;
    const pipH = 7;
    const gap = 5;
    const startX = 32;

    for (let i = 0; i < config.maxStamina; i++) {
      const x = startX + i * (pipW + gap);
      const fillAmt = clamp(state.stamina - i, 0, 1);
      ctx.fillStyle = '#151b38';
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(x, y - pipH * 0.5, pipW, pipH, 3.5);
      else ctx.rect(x, y - pipH * 0.5, pipW, pipH);
      ctx.fill();

      if (fillAmt > 0.02) {
        ctx.fillStyle = fillAmt >= 1 ? '#4ff4ff' : '#2a8fa8';
        const fw = Math.max(3, pipW * fillAmt);
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(x, y - pipH * 0.5, fw, pipH, 3.5);
        else ctx.rect(x, y - pipH * 0.5, fw, pipH);
        ctx.fill();
      }
      ctx.strokeStyle = fillAmt >= 1 ? '#9efaff' : '#354373';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // Spotlight multiplier pill on top right
    const frenzy = state.time >= config.frenzyTime;
    const pillText = '×' + state.spotlightMult + (frenzy ? ' FRENZY' : ' HOT');
    const pillW = frenzy ? 78 : 56;
    const pillX = 330 - pillW;
    ctx.fillStyle = frenzy ? '#361830e6' : '#111834e6';
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(pillX, y - 9, pillW, 18, 9);
    else ctx.rect(pillX, y - 9, pillW, 18);
    ctx.fill();
    ctx.strokeStyle = frenzy ? '#ffd166' : '#ff7ac6';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.font = '800 9.5px system-ui';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = frenzy ? '#fff2bd' : '#ffd8ef';
    ctx.fillText(pillText, pillX + pillW * 0.5, y + 0.5);
  }

  function drawLaunchRail(ctx, state, layout, api) {
    const railY = layout.safe.top + 28;
    const dropSy = toScreenY(config.dropY, layout);

    // Rail track
    ctx.strokeStyle = '#3b4a78';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(config.dropMinX, railY);
    ctx.lineTo(config.dropMaxX, railY);
    ctx.stroke();

    // 9 lane ticks
    ctx.fillStyle = '#6276ad';
    for (let i = 0; i < config.laneCount; i++) {
      const lx = config.wallLeft + (i + 0.5) * config.laneWidth;
      ctx.fillRect(lx - 0.75, railY - 3, 1.5, 6);
    }

    // Gliding Bonus Drop-Halo
    const haloX = state.haloX;
    const onHalo = Math.abs(state.aimX - haloX) <= config.haloRadius;
    api?.glow?.(haloX, railY, 20, '#ffd166');
    ctx.fillStyle = '#ffd1662e';
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(haloX - config.haloRadius, railY - 6, config.haloRadius * 2, 12, 6);
    else ctx.rect(haloX - config.haloRadius, railY - 6, config.haloRadius * 2, 12);
    ctx.fill();
    ctx.strokeStyle = '#ffd166';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.font = '800 8px system-ui';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffeeb3';
    ctx.fillText('×2', haloX, railY - 10);

    // Aim reticle and drop guide
    const aimX = state.aimX;
    const ready = state.stamina >= 1 && state.cooldownSteps <= 0;
    const aimColor = onHalo ? '#ffd166' : ready ? '#4ff4ff' : '#5f73a8';
    ctx.strokeStyle = aimColor + '88';
    ctx.lineWidth = 1.2;
    ctx.setLineDash([3, 4]);
    ctx.beginPath();
    ctx.moveTo(aimX, railY + 5);
    ctx.lineTo(aimX, dropSy + 16);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = aimColor;
    ctx.beginPath();
    ctx.moveTo(aimX, railY + 4);
    ctx.lineTo(aimX - 5, railY - 4);
    ctx.lineTo(aimX + 5, railY - 4);
    ctx.closePath();
    ctx.fill();
  }

  function drawBuckets(ctx, state, layout, api) {
    const topSy = toScreenY(config.dividerTopY, layout);
    const botSy = toScreenY(config.dividerBotY, layout);
    const wellH = botSy - topSy;

    for (let i = 0; i < config.laneCount; i++) {
      const b = state.buckets[i];
      const pal = bucketPalette[i];
      const x0 = config.wallLeft + i * config.laneWidth + 2;
      const w = config.laneWidth - 4;
      const cx = x0 + w * 0.5;
      const isSpot = i === state.spotlightLane;
      const flash = b.flash;

      if (isSpot) {
        api?.glow?.(cx, topSy + wellH * 0.5, 28, state.spotlightMult >= 4 ? '#ffd166' : '#ff7ac6');
      }

      ctx.fillStyle = isSpot ? (state.spotlightMult >= 4 ? '#523414' : '#4a1746') : pal.fill;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(x0, topSy + 4, w, wellH - 4, 5);
      else ctx.rect(x0, topSy + 4, w, wellH - 4);
      ctx.fill();

      if (flash > 0.02) {
        ctx.fillStyle = pal.rim;
        ctx.globalAlpha = flash * 0.55;
        ctx.fill();
        ctx.globalAlpha = 1;
      }

      ctx.strokeStyle = isSpot ? (state.spotlightMult >= 4 ? '#ffd166' : '#ff8ad4') : pal.rim + 'aa';
      ctx.lineWidth = isSpot ? 2 : 1;
      ctx.stroke();

      // Bucket score label
      const labelY = topSy + wellH * 0.62;
      ctx.font = b.mult >= 100 ? '800 10.5px system-ui' : '800 11px system-ui';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = isSpot ? '#fff7e0' : pal.text;
      ctx.fillText(String(b.mult), cx, labelY);

      if (isSpot) {
        ctx.font = '800 9px system-ui';
        ctx.fillStyle = state.spotlightMult >= 4 ? '#ffd166' : '#ffb3e1';
        ctx.fillText('×' + state.spotlightMult, cx, topSy + 14);
      }
    }
  }

  function drawBumper(ctx, x, sy, flash, color, active, api) {
    if (!active) {
      // Standby orbit indicator before t = 8s
      ctx.strokeStyle = '#ff7ac624';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([5, 6]);
      ctx.beginPath();
      ctx.moveTo(76, sy);
      ctx.lineTo(284, sy);
      ctx.stroke();
      ctx.setLineDash([]);
      return;
    }

    api?.glow?.(x, sy, 18 + flash * 10, color);
    ctx.fillStyle = '#181a38';
    ctx.beginPath();
    ctx.arc(x, sy, config.bumperRadius, 0, TAU);
    ctx.fill();

    ctx.strokeStyle = flash > 0.1 ? '#ffffff' : color;
    ctx.lineWidth = 2.4;
    ctx.stroke();

    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, sy, config.bumperRadius * 0.45, 0, TAU);
    ctx.fill();
  }

  function drawSpinner(ctx, state, layout, api) {
    const sx = config.spinnerX;
    const sy = toScreenY(config.spinnerY, layout);
    const scaleY = layout.boardSpan / config.canonHeight;
    const flash = state.spinnerFlash;

    api?.glow?.(sx, sy, 20 + flash * 10, '#c48cff');
    ctx.save();
    ctx.translate(sx, sy);

    for (let k = 0; k < 3; k++) {
      const a = state.spinnerAngle + k * (TAU / 3);
      const tx = Math.cos(a) * config.spinnerLen;
      const ty = Math.sin(a) * config.spinnerLen * scaleY;
      ctx.strokeStyle = flash > 0.1 ? '#ffffff' : '#c48cff';
      ctx.lineWidth = 4.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(tx, ty);
      ctx.stroke();

      ctx.fillStyle = '#4ff4ff';
      ctx.beginPath();
      ctx.arc(tx, ty, 2.6, 0, TAU);
      ctx.fill();
    }

    ctx.fillStyle = '#181a3b';
    ctx.beginPath();
    ctx.arc(0, 0, 5.2, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = '#f3f7ff';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
  }

  function drawPegs(ctx, state, layout, api) {
    for (let i = 0; i < state.pegs.length; i++) {
      const peg = state.pegs[i];
      const sy = toScreenY(peg.y, layout);
      const f = peg.flash;

      if (f > 0.04) {
        api?.glow?.(peg.x, sy, 12 + f * 8, '#4ff4ff');
        ctx.strokeStyle = '#8ef8ff';
        ctx.globalAlpha = f * 0.8;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(peg.x, sy, config.pegRadius + 2 + (1 - f) * 5, 0, TAU);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }

      ctx.fillStyle = f > 0.25 ? '#b3fbff' : '#2a3561';
      ctx.beginPath();
      ctx.arc(peg.x, sy, config.pegRadius, 0, TAU);
      ctx.fill();

      ctx.fillStyle = f > 0.25 ? '#ffffff' : '#7ea2e8';
      ctx.beginPath();
      ctx.arc(peg.x - 0.8, sy - 0.8, config.pegRadius * 0.48, 0, TAU);
      ctx.fill();
    }
  }

  function drawOrbs(ctx, state, layout, api) {
    const trailCosmetic = resolveTrailColor(api, '');
    for (let i = 0; i < state.orbs.length; i++) {
      const orb = state.orbs[i];
      if (!orb.active) continue;

      const sy = toScreenY(orb.y, layout);
      const orbGlow = orb.charged ? '#ffd166' : '#4ff4ff';
      const trailColor = trailCosmetic || orbGlow;

      if (orb.trailLen >= 2) {
        const pts = trailScratchByLen[orb.trailLen];
        for (let t = 0; t < orb.trailLen; t++) {
          pts[t].x = orb.trail[t].x;
          pts[t].y = toScreenY(orb.trail[t].y, layout);
        }
        api?.trail?.(pts, trailColor, orb.charged ? 4.4 : 3.2);
      }

      api?.glow?.(orb.x, sy, orb.charged ? 18 : 13, orbGlow);

      ctx.fillStyle = orb.charged ? '#ffd166' : '#4ff4ff';
      ctx.beginPath();
      ctx.arc(orb.x, sy, config.orbRadius, 0, TAU);
      ctx.fill();

      ctx.fillStyle = orb.charged ? '#fffbe0' : '#ebfdff';
      ctx.beginPath();
      ctx.arc(orb.x - 1.5, sy - 1.6, config.orbRadius * 0.45, 0, TAU);
      ctx.fill();
    }
  }

  function drawEffects(ctx, state, layout, api) {
    if (api?.reduceMotion) return;

    for (let i = 0; i < state.rings.length; i++) {
      const r = state.rings[i];
      if (!r.active) continue;
      const p = r.age / r.maxAge;
      const sy = toScreenY(r.y, layout);
      ctx.strokeStyle = r.color;
      ctx.globalAlpha = (1 - p) * 0.85;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(r.x, sy, 4 + p * r.maxRadius, 0, TAU);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    for (let i = 0; i < state.particles.length; i++) {
      const p = state.particles[i];
      if (!p.active) continue;
      const alpha = Math.max(0, 1 - p.age / p.maxAge);
      const sy = toScreenY(p.y, layout);
      ctx.fillStyle = p.color;
      ctx.globalAlpha = alpha;
      ctx.fillRect(p.x - p.size * 0.5, sy - p.size * 0.5, p.size, p.size);
    }
    ctx.globalAlpha = 1;
  }

  function draw(state, api) {
    const { ctx } = api;
    const layout = layoutFor(api);

    if (api.layer) {
      const bgKey = 'pd-bg-' + Math.round(layout.height) + '-' + Math.round(layout.safe.top) + '-' + Math.round(layout.safe.bottom);
      api.layer(bgKey, lCtx => paintBackdrop(lCtx, layout), [0, 0, layout.width, layout.height]);
    } else {
      paintBackdrop(ctx, layout);
    }

    drawStaminaAndBadge(ctx, state, layout);
    drawLaunchRail(ctx, state, layout, api);
    drawBuckets(ctx, state, layout, api);
    drawBumper(ctx, state.bumperAx, toScreenY(150, layout), state.bumperFlashA, '#4ff4ff', true, api);
    drawBumper(ctx, state.bumperBx, toScreenY(286, layout), state.bumperFlashB, '#ff7ac6', state.bumperBActive, api);
    drawSpinner(ctx, state, layout, api);
    drawPegs(ctx, state, layout, api);
    drawOrbs(ctx, state, layout, api);
    drawEffects(ctx, state, layout, api);
  }

  function summary(state) {
    const orbWord = state.orbsDropped === 1 ? 'orb' : 'orbs';
    const parts = [state.orbsDropped + ' ' + orbWord];
    if (state.jackpots > 0) parts.push(state.jackpots + (state.jackpots === 1 ? ' jackpot' : ' jackpots'));
    if (state.spotlightHits > 0) parts.push(state.spotlightHits + ' spotlight');
    return parts.join(' · ');
  }

  registerGame({
    id: 'plinko-drop',
    version: 1,
    scoreEpoch: 1,
    title: 'Plinko Drop',
    genre: 'ARCADE',
    hint: 'Tap a lane above the pegs to drop neon orbs into high buckets.',
    color: '#4ff4ff',
    dark: '#09091a',
    surface: 'linear-gradient(165deg, #09091a, #10112b, #190d28)',
    ink: '#f3f7ff',
    seconds: config.seconds,
    gesture: 'tap',
    config,
    create,
    preview,
    update,
    input,
    draw,
    summary,
  });
})();
