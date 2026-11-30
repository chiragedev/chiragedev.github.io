(() => {
  'use strict';

  const TAU = Math.PI * 2;
  const HALF_PI = Math.PI / 2;
  const STEP_DT = 1 / 60;

  const config = Object.freeze({
    seconds: 24,
    width: 360,
    edgeMargin: 23,
    tapSlop: 22,
    logRadius: 54,
    bladeOut: 40,
    bladeBury: 16,
    pinOut: 34,
    prismOrbit: 72,
    prismRadius: 11,
    flightSteps: 5,
    clearSteps: 16,
    failSteps: 15,
    hitAngle: 14 * Math.PI / 180,
    needleAngle: 22 * Math.PI / 180,
    prismAngle: 19 * Math.PI / 180,
    minPinGap: 46 * Math.PI / 180,
    minPrismPinGap: 30 * Math.PI / 180,
    minPrismGap: 48 * Math.PI / 180,
    basePoints: 10,
    prismPoints: 5,
    stageClearBonus: 20,
    maxMultiplier: 5,
    maxStuck: 16,
    maxPrisms: 4,
    particlePool: 48,
    pipX: 34,
    pipStep: 14,
  });

  const themes = [
    { rim: '#5ef7ff', glow: '#1bd8ff', core: '#103556', accent: '#ff9c42', chip: '#75f8ff' },
    { rim: '#ff9c42', glow: '#ff7b29', core: '#451d13', accent: '#5ef7ff', chip: '#ffb86b' },
    { rim: '#b8ff57', glow: '#7ef734', core: '#1b3e14', accent: '#ff6ab5', chip: '#ccff7a' },
    { rim: '#ff64b4', glow: '#ff369b', core: '#41133a', accent: '#5ef7ff', chip: '#ff8ec8' },
  ];

  const trailScratch = [{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }];

  function normAngle(angle) {
    const wrapped = angle % TAU;
    return wrapped < 0 ? wrapped + TAU : wrapped;
  }

  function signedAngleDiff(a, b) {
    let diff = (a - b) % TAU;
    if (diff <= -Math.PI) diff += TAU;
    else if (diff > Math.PI) diff -= TAU;
    return diff;
  }

  function angleDiff(a, b) {
    return Math.abs(signedAngleDiff(a, b));
  }

  function layoutFor(api) {
    const width = api?.width ?? config.width;
    const height = api?.height ?? 779;
    const safe = api?.safe ?? { top: 88, bottom: 56 };
    const cx = width * 0.5;
    const playable = Math.max(240, height - safe.top - safe.bottom);
    const cy = safe.top + playable * 0.37;
    const dockY = height - safe.bottom - 62;
    const pipBaseY = dockY + 8;
    return { width, height, safe, cx, cy, dockY, pipBaseY };
  }

  function resolveTrailColor(api, fallback) {
    const trail = api?.cosmetic?.trail;
    const raw = typeof trail === 'string' ? trail : (trail && typeof trail.color === 'string' ? trail.color : '');
    if (raw && raw[0] === '#') {
      if (raw.length === 7) return raw;
      if (raw.length === 9) return raw.slice(0, 7);
      if (raw.length === 4) {
        return '#' + raw[1] + raw[1] + raw[2] + raw[2] + raw[3] + raw[3];
      }
    }
    return fallback;
  }

  function fxRand(state) {
    state.fxSeed = (Math.imul(state.fxSeed, 1664525) + 1013904223) >>> 0;
    return state.fxSeed / 4294967296;
  }

  function angularVelocity(state, difficulty) {
    const stage = state.stage;
    const t = state.stageElapsed;
    const diff = Math.max(0, Math.min(1, difficulty ?? 0));
    if (stage === 1) {
      return state.stageDir * (1.72 + diff * 0.38);
    }
    if (stage === 2) {
      const base = 2.50 + diff * 0.45;
      return state.stageDir * base * (0.25 + 1.05 * Math.sin(t * 2.15 + state.stagePhase));
    }
    const period = Math.max(1.85, 2.65 - (stage - 3) * 0.18);
    const u = ((t + state.stagePhase) % period) / period;
    const maxSpeed = Math.min(4.4, 2.85 + (stage - 3) * 0.32 + diff * 0.45);
    if (u < 0.38) {
      const ramp = Math.min(1, u / 0.09);
      return state.stageDir * maxSpeed * ramp * ramp;
    }
    if (u < 0.48) return 0;
    if (u < 0.88) {
      const ramp = Math.min(1, (u - 0.48) / 0.09);
      return -state.stageDir * maxSpeed * 1.05 * ramp * ramp;
    }
    return 0;
  }

  function updateMultiplier(state) {
    state.multiplier = Math.min(
      config.maxMultiplier,
      1 + Math.floor(state.hitStreak / 6) + Math.floor((state.stage - 1) / 2),
    );
  }

  function setupStage(state, difficulty) {
    const stage = state.stage;
    const random = state.random;
    state.knivesTotal = Math.min(10, 5 + stage);
    state.knivesRemaining = state.knivesTotal;
    state.stageElapsed = 0;
    state.stageDir = random() < 0.5 ? 1 : -1;
    state.stagePhase = random() * TAU;
    state.logAngle = random() * TAU;
    state.spawnTimer = 8;
    state.logBump = 0;
    state.flashTimer = 0;
    state.flying.active = false;
    state.flying.step = 0;
    state.queuedTap = false;
    state.lastOmega = angularVelocity(state, difficulty);

    for (let i = 0; i < config.maxStuck; i++) {
      const blade = state.stuck[i];
      blade.active = false;
      blade.angle = 0;
      blade.isPin = false;
      blade.stickAnim = 0;
    }
    for (let i = 0; i < config.maxPrisms; i++) {
      const prism = state.prisms[i];
      prism.active = false;
      prism.angle = 0;
      prism.hit = false;
      prism.hitAge = 0;
    }

    const pinCount = stage === 1 ? 0 : Math.min(3, stage - 1);
    const startBottomLocal = normAngle(HALF_PI - state.logAngle);
    for (let p = 0; p < pinCount; p++) {
      let chosen = normAngle(startBottomLocal + (p + 1) * (TAU / (pinCount + 1)));
      for (let attempt = 0; attempt < 28; attempt++) {
        const candidate = random() * TAU;
        if (angleDiff(candidate, startBottomLocal) < 0.52) continue;
        let clear = true;
        for (let j = 0; j < p; j++) {
          if (angleDiff(candidate, state.stuck[j].angle) < config.minPinGap) {
            clear = false;
            break;
          }
        }
        if (clear) {
          chosen = candidate;
          break;
        }
      }
      const slot = state.stuck[p];
      slot.active = true;
      slot.angle = chosen;
      slot.isPin = true;
      slot.stickAnim = 0;
    }

    const prismCount = stage === 1 ? 1 : stage <= 3 ? 2 : 3;
    for (let k = 0; k < prismCount; k++) {
      let chosen = normAngle(startBottomLocal + (k + 0.5) * (TAU / prismCount) + 0.35);
      for (let attempt = 0; attempt < 32; attempt++) {
        const candidate = random() * TAU;
        let clear = true;
        for (let j = 0; j < pinCount; j++) {
          if (angleDiff(candidate, state.stuck[j].angle) < config.minPrismPinGap) {
            clear = false;
            break;
          }
        }
        if (!clear) continue;
        for (let j = 0; j < k; j++) {
          if (angleDiff(candidate, state.prisms[j].angle) < config.minPrismGap) {
            clear = false;
            break;
          }
        }
        if (clear) {
          chosen = candidate;
          break;
        }
      }
      const prism = state.prisms[k];
      prism.active = true;
      prism.angle = chosen;
      prism.hit = false;
      prism.hitAge = 0;
    }
  }

  function spawnParticle(state, x, y, vx, vy, rot, vr, size, maxAge, kind, color) {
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
    slot.rot = rot;
    slot.vr = vr;
    slot.size = size;
    slot.age = 0;
    slot.maxAge = maxAge;
    slot.kind = kind;
    slot.color = color;
  }

  function spawnBurst(state, x, y, count, speedMin, speedMax, color, kind, spread = TAU, baseAngle = 0) {
    for (let i = 0; i < count; i++) {
      const a = baseAngle + (fxRand(state) - 0.5) * spread;
      const spd = speedMin + fxRand(state) * (speedMax - speedMin);
      spawnParticle(
        state,
        x, y,
        Math.cos(a) * spd,
        Math.sin(a) * spd,
        fxRand(state) * TAU,
        (fxRand(state) - 0.5) * 16,
        2.5 + fxRand(state) * 3.5,
        16 + Math.floor(fxRand(state) * 14),
        kind,
        color,
      );
    }
  }

  function spawnShatter(state, cx, cy, theme) {
    for (let i = 0; i < config.maxStuck; i++) {
      const blade = state.stuck[i];
      if (!blade.active) continue;
      const worldAngle = state.logAngle + blade.angle;
      const bx = cx + Math.cos(worldAngle) * (config.logRadius + 14);
      const by = cy + Math.sin(worldAngle) * (config.logRadius + 14);
      const spd = 190 + fxRand(state) * 130;
      spawnParticle(
        state,
        bx, by,
        Math.cos(worldAngle) * spd,
        Math.sin(worldAngle) * spd - 45,
        worldAngle - HALF_PI,
        (fxRand(state) < 0.5 ? -1 : 1) * (10 + fxRand(state) * 10),
        blade.isPin ? 1 : 0,
        22,
        2,
        blade.isPin ? '#ff4f79' : theme.accent,
      );
      blade.active = false;
    }
    for (let c = 0; c < 8; c++) {
      const a = (c / 8) * TAU + fxRand(state) * 0.35;
      const spd = 130 + fxRand(state) * 120;
      spawnParticle(
        state,
        cx + Math.cos(a) * 20,
        cy + Math.sin(a) * 20,
        Math.cos(a) * spd,
        Math.sin(a) * spd - 40,
        a,
        (fxRand(state) - 0.5) * 14,
        11 + fxRand(state) * 7,
        20,
        1,
        c % 2 === 0 ? theme.rim : theme.chip,
      );
    }
    spawnBurst(state, cx, cy, 12, 90, 240, theme.glow, 0);
  }

  function launchKnife(state) {
    if (state.phase !== 'play' || state.flying.active || state.knivesRemaining <= 0) return false;
    state.knivesRemaining--;
    state.flying.active = true;
    state.flying.step = 0;
    state.queuedTap = false;
    return true;
  }

  function resolveImpact(state, api) {
    const { cx, cy } = layoutFor(api);
    const theme = themes[(state.stage - 1) % themes.length];
    const impactLocal = normAngle(HALF_PI - state.logAngle);
    const impactX = cx;
    const impactY = cy + config.logRadius;

    let minDist = Infinity;
    let closestSigned = 0;
    for (let i = 0; i < config.maxStuck; i++) {
      const blade = state.stuck[i];
      if (!blade.active) continue;
      const sDiff = signedAngleDiff(impactLocal, blade.angle);
      const dist = Math.abs(sDiff);
      if (dist < minDist) {
        minDist = dist;
        closestSigned = sDiff;
      }
    }

    if (minDist < config.hitAngle) {
      state.flying.active = false;
      state.queuedTap = false;
      state.phase = 'fail';
      state.failTimer = config.failSteps;
      state.hitStreak = 0;
      state.multiplier = 1;
      const deflectDir = closestSigned >= 0 ? -1 : 1;
      state.deflect.active = true;
      state.deflect.x = impactX;
      state.deflect.y = impactY + 12;
      state.deflect.vx = deflectDir * 145;
      state.deflect.vy = 250;
      state.deflect.angle = 0;
      state.deflect.vr = deflectDir * 18;
      if (!api?.reduceMotion) {
        spawnBurst(state, impactX, impactY + 4, 14, 90, 250, '#ff5f7e', 0, Math.PI * 1.2, HALF_PI);
      }
      api?.effect?.('fail', impactX, impactY);
      api?.hitStop?.(5);
      api?.feedback?.('Blade struck');
      api?.pop?.('CLANG!', impactX, impactY, '#ff5b7a');
      return;
    }

    let slot = null;
    for (let i = 0; i < config.maxStuck; i++) {
      if (!state.stuck[i].active) {
        slot = state.stuck[i];
        break;
      }
    }
    if (slot) {
      slot.active = true;
      slot.angle = impactLocal;
      slot.isPin = false;
      slot.stickAnim = 6;
    }

    state.flying.active = false;
    state.totalStuck++;
    state.hitStreak++;
    updateMultiplier(state);
    state.logBump = api?.reduceMotion ? 0 : 5;
    state.flashTimer = 6;

    const stickPts = config.basePoints * state.multiplier;
    state.score += stickPts;

    let slicedPrism = false;
    for (let i = 0; i < config.maxPrisms; i++) {
      const prism = state.prisms[i];
      if (!prism.active || prism.hit) continue;
      if (angleDiff(impactLocal, prism.angle) < config.prismAngle) {
        prism.hit = true;
        prism.hitAge = 0;
        slicedPrism = true;
        state.prismsSliced++;
        state.score += config.prismPoints;
        const pWorld = state.logAngle + prism.angle;
        const px = cx + Math.cos(pWorld) * config.prismOrbit;
        const py = cy + Math.sin(pWorld) * config.prismOrbit;
        if (!api?.reduceMotion) {
          spawnBurst(state, px, py, 10, 80, 210, '#c8ff57', 0);
        }
        api?.pop?.('+' + config.prismPoints, px, py - 8, '#c8ff57');
      }
    }

    const tightGap = minDist < config.needleAngle;
    if (!api?.reduceMotion) {
      spawnBurst(state, impactX, impactY + 2, 7, 65, 165, theme.chip, 1, Math.PI * 0.9, HALF_PI);
    }
    api?.pop?.('+' + stickPts, impactX, impactY + 10, slicedPrism || tightGap ? '#c8ff57' : theme.accent);
    if (tightGap && !slicedPrism) {
      api?.pop?.('NEEDLE!', impactX, impactY - 14, '#5ef7ff');
    }

    if (state.knivesRemaining === 0) {
      state.score += config.stageClearBonus;
      state.stagesCleared++;
      state.phase = 'clear';
      state.clearTimer = config.clearSteps;
      state.queuedTap = false;
      if (!api?.reduceMotion) {
        spawnShatter(state, cx, cy, theme);
      } else {
        for (let i = 0; i < config.maxStuck; i++) state.stuck[i].active = false;
      }
      api?.effect?.('combo', cx, cy, 1.15);
      api?.hitStop?.(4);
      api?.pop?.('STAGE ' + (state.stage + 1), cx, cy - 10, '#c8ff57');
      return;
    }

    const pitch = 1 + Math.min(0.45, (state.multiplier - 1) * 0.1 + (tightGap || slicedPrism ? 0.12 : 0));
    api?.effect?.(slicedPrism || tightGap ? 'perfect' : 'hit', impactX, impactY, pitch);
    api?.hitStop?.(2);

    if (state.queuedTap) {
      launchKnife(state);
    }
  }

  function create(random) {
    const stuck = Array.from({ length: config.maxStuck }, () => ({
      active: false, angle: 0, isPin: false, stickAnim: 0,
    }));
    const prisms = Array.from({ length: config.maxPrisms }, () => ({
      active: false, angle: 0, hit: false, hitAge: 0,
    }));
    const particles = Array.from({ length: config.particlePool }, () => ({
      active: false, x: 0, y: 0, vx: 0, vy: 0, rot: 0, vr: 0,
      size: 0, age: 0, maxAge: 1, kind: 0, color: '#fff',
    }));
    const state = {
      random,
      fxSeed: (Math.floor(random() * 0xffffffff) ^ 0x9e3779b9) >>> 0,
      time: 0,
      score: 0,
      stage: 1,
      stagesCleared: 0,
      totalStuck: 0,
      prismsSliced: 0,
      hitStreak: 0,
      multiplier: 1,
      knivesTotal: 6,
      knivesRemaining: 6,
      logAngle: 0,
      stageDir: 1,
      stagePhase: 0,
      stageElapsed: 0,
      lastOmega: 0,
      phase: 'play',
      clearTimer: 0,
      failTimer: 0,
      spawnTimer: 0,
      logBump: 0,
      flashTimer: 0,
      queuedTap: false,
      particleCursor: 0,
      flying: { active: false, step: 0 },
      deflect: { active: false, x: 0, y: 0, vx: 0, vy: 0, angle: 0, vr: 0 },
      stuck,
      prisms,
      particles,
    };
    setupStage(state, 0.35);
    return state;
  }

  function preview(state) {
    state.stage = 2;
    state.stageDir = 1;
    state.stageElapsed = 0.7;
    state.logAngle = 0.42;
    state.knivesTotal = 7;
    state.knivesRemaining = 3;
    state.multiplier = 2;
    state.hitStreak = 5;
    state.totalStuck = 4;
    state.prismsSliced = 1;
    state.score = 85;
    state.phase = 'play';
    state.spawnTimer = 0;
    const angles = [0.25, 1.08, 2.38, 3.85, 5.18];
    for (let i = 0; i < config.maxStuck; i++) {
      const slot = state.stuck[i];
      if (i < angles.length) {
        slot.active = true;
        slot.angle = angles[i];
        slot.isPin = i === 1;
        slot.stickAnim = 0;
      } else {
        slot.active = false;
      }
    }
    state.prisms[0].active = true;
    state.prisms[0].angle = 3.12;
    state.prisms[0].hit = false;
    state.prisms[1].active = true;
    state.prisms[1].angle = 5.82;
    state.prisms[1].hit = false;
    state.flying.active = true;
    state.flying.step = 2.8;
  }

  function update(state, api) {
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
      p.vy += (p.kind === 2 ? 420 : 280) * STEP_DT;
      p.rot += p.vr * STEP_DT;
    }

    if (state.spawnTimer > 0) state.spawnTimer--;
    if (state.logBump > 0) state.logBump--;
    if (state.flashTimer > 0) state.flashTimer--;

    for (let i = 0; i < config.maxStuck; i++) {
      if (state.stuck[i].active && state.stuck[i].stickAnim > 0) {
        state.stuck[i].stickAnim--;
      }
    }
    for (let i = 0; i < config.maxPrisms; i++) {
      if (state.prisms[i].active && state.prisms[i].hit && state.prisms[i].hitAge < 16) {
        state.prisms[i].hitAge++;
      }
    }

    if (state.phase === 'fail') {
      if (state.deflect.active) {
        state.deflect.x += state.deflect.vx * STEP_DT;
        state.deflect.y += state.deflect.vy * STEP_DT;
        state.deflect.vy += 680 * STEP_DT;
        state.deflect.angle += state.deflect.vr * STEP_DT;
      }
      if (state.failTimer > 0) {
        state.failTimer--;
        if (state.failTimer === 0) {
          api?.finish?.();
          return;
        }
      }
      if (state.time >= config.seconds) api?.finish?.();
      return;
    }

    if (state.phase === 'clear') {
      if (state.clearTimer > 0) {
        state.clearTimer--;
        if (state.clearTimer === 0) {
          state.stage++;
          state.phase = 'play';
          setupStage(state, api?.difficulty ?? 0.35);
          updateMultiplier(state);
        }
      }
      if (state.time >= config.seconds) api?.finish?.();
      return;
    }

    const difficulty = api?.difficulty ?? 0.35;
    state.stageElapsed += STEP_DT;
    const omega = angularVelocity(state, difficulty);
    state.lastOmega = omega;
    state.logAngle = normAngle(state.logAngle + omega * STEP_DT);

    if (state.flying.active) {
      state.flying.step++;
      if (state.flying.step >= config.flightSteps) {
        resolveImpact(state, api);
      }
    }

    if (state.time >= config.seconds && state.phase !== 'fail') {
      api?.finish?.();
    }
  }

  function input(state, from, to, api) {
    if (state.phase !== 'play') return;
    if (!from || !to) return;
    const width = api?.width ?? config.width;
    const height = api?.height ?? 779;
    const safe = api?.safe ?? { top: 88, bottom: 56 };
    if (from.x < config.edgeMargin || from.x > width - config.edgeMargin) return;
    if (from.y < safe.top || from.y > height - safe.bottom) return;
    if (Math.hypot(to.x - from.x, to.y - from.y) > config.tapSlop) return;

    if (!state.flying.active) {
      launchKnife(state);
    } else if (state.flying.step >= 2 && state.knivesRemaining > 0) {
      state.queuedTap = true;
    }
  }

  function makeCanvas(width, height, paint) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const sCtx = canvas.getContext('2d');
    if (sCtx) paint(sCtx);
    return canvas;
  }

  function paintBackdrop(ctx, width, height, safe, cy, dockY) {
    const bg = ctx.createLinearGradient(0, 0, 0, height);
    bg.addColorStop(0, '#070914');
    bg.addColorStop(0.45, '#0b1024');
    bg.addColorStop(1, '#060811');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);

    const halo = ctx.createRadialGradient(width * 0.5, cy, 24, width * 0.5, cy, 210);
    halo.addColorStop(0, '#18376646');
    halo.addColorStop(0.55, '#0f1c3d1e');
    halo.addColorStop(1, '#090b1600');
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, width, height);

    ctx.strokeStyle = '#4ff3ff0e';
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

    ctx.strokeStyle = '#5ef7ff1a';
    ctx.beginPath();
    ctx.arc(width * 0.5, cy, 128, 0, TAU);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(width * 0.5, cy, 152, -0.45, 0.45);
    ctx.moveTo(width * 0.5 - 152 * Math.cos(0.45), cy - 152 * Math.sin(0.45));
    ctx.arc(width * 0.5, cy, 152, Math.PI - 0.45, Math.PI + 0.45);
    ctx.stroke();

    ctx.strokeStyle = '#ff9c422a';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(width * 0.5 - 24, dockY + 26);
    ctx.lineTo(width * 0.5 - 14, dockY + 32);
    ctx.lineTo(width * 0.5 + 14, dockY + 32);
    ctx.lineTo(width * 0.5 + 24, dockY + 26);
    ctx.stroke();

    ctx.strokeStyle = '#5ef7ff1f';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(width * 0.5, cy + config.logRadius + 24);
    ctx.lineTo(width * 0.5, dockY - 36);
    ctx.stroke();

    ctx.fillStyle = '#5ef7ff18';
    ctx.fillRect(26, safe.top + 4, 16, 1);
    ctx.fillRect(width - 42, safe.top + 4, 16, 1);
  }

  function paintGlowSprite(ctx, cx, cy, radius, color) {
    const grad = ctx.createRadialGradient(cx, cy, radius * 0.14, cx, cy, radius);
    grad.addColorStop(0, color + '59');
    grad.addColorStop(0.52, color + '22');
    grad.addColorStop(1, color + '00');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, TAU);
    ctx.fill();
  }

  function paintLogSprite(ctx, cx, cy, themeIdx) {
    const theme = themes[themeIdx];
    const r = config.logRadius;

    paintGlowSprite(ctx, cx, cy, r + 24, theme.glow);

    const rimGrad = ctx.createRadialGradient(cx - 10, cy - 12, 8, cx, cy, r);
    rimGrad.addColorStop(0, '#222b4d');
    rimGrad.addColorStop(0.75, '#131932');
    rimGrad.addColorStop(1, '#0b0e1e');
    ctx.fillStyle = rimGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, TAU);
    ctx.fill();

    for (let ring = 0; ring < 3; ring++) {
      const rr = r - 10 - ring * 10;
      ctx.strokeStyle = ring === 1 ? theme.rim + '45' : '#6f87bd2a';
      ctx.lineWidth = ring === 1 ? 1.5 : 1;
      ctx.beginPath();
      ctx.arc(cx, cy, rr, 0.25 + ring * 0.7, TAU - 0.25 + ring * 0.7);
      ctx.stroke();
    }

    ctx.strokeStyle = theme.rim + '38';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i * TAU) / 8;
      ctx.moveTo(cx + Math.cos(a) * 19, cy + Math.sin(a) * 19);
      ctx.lineTo(cx + Math.cos(a) * (r - 6), cy + Math.sin(a) * (r - 6));
    }
    ctx.stroke();

    for (let i = 0; i < 8; i++) {
      const a = (i * TAU) / 8;
      ctx.fillStyle = i % 2 === 0 ? theme.rim : theme.accent;
      ctx.beginPath();
      ctx.arc(cx + Math.cos(a) * (r - 6), cy + Math.sin(a) * (r - 6), 2.1, 0, TAU);
      ctx.fill();
    }

    ctx.strokeStyle = theme.rim;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, r - 1.5, 0, TAU);
    ctx.stroke();

    ctx.fillStyle = theme.core;
    ctx.beginPath();
    ctx.arc(cx, cy, 17, 0, TAU);
    ctx.fill();

    ctx.strokeStyle = theme.rim;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, 17, 0, TAU);
    ctx.stroke();

    ctx.fillStyle = theme.accent + 'cc';
    ctx.beginPath();
    ctx.arc(cx - 4, cy - 4, 3, 0, TAU);
    ctx.fill();
  }

  function drawKnifeShape(ctx, accent) {
    // Draws a vertical knife pointing UP (-Y is tip, +Y is pommel, origin 0,0 at rim entry)
    ctx.fillStyle = '#090b1699';
    ctx.beginPath();
    ctx.moveTo(0, -24);
    ctx.lineTo(6, -3);
    ctx.lineTo(6, 40);
    ctx.lineTo(-6, 40);
    ctx.lineTo(-6, -3);
    ctx.closePath();
    ctx.fill();

    // Blade left bevel
    ctx.fillStyle = '#f2f8ff';
    ctx.beginPath();
    ctx.moveTo(0, -24);
    ctx.lineTo(0, 12);
    ctx.lineTo(-4.5, 12);
    ctx.lineTo(-4.5, -2);
    ctx.closePath();
    ctx.fill();

    // Blade right bevel
    ctx.fillStyle = '#8fa9cc';
    ctx.beginPath();
    ctx.moveTo(0, -24);
    ctx.lineTo(4.5, -2);
    ctx.lineTo(4.5, 12);
    ctx.lineTo(0, 12);
    ctx.closePath();
    ctx.fill();

    // Glowing spine fuller
    ctx.fillStyle = accent;
    ctx.fillRect(-1, -13, 2, 22);

    // Crossguard
    ctx.fillStyle = '#242e4e';
    ctx.fillRect(-7, 11, 14, 5);
    ctx.fillStyle = accent;
    ctx.fillRect(-7, 11, 14, 1.8);

    // Grip & pommel
    ctx.fillStyle = '#151c33';
    ctx.fillRect(-3.5, 16, 7, 19);
    ctx.fillStyle = accent;
    ctx.fillRect(-2, 19, 4, 2);
    ctx.fillRect(-2, 25, 4, 2);
    ctx.beginPath();
    ctx.arc(0, 37, 3.8, 0, TAU);
    ctx.fillStyle = accent;
    ctx.fill();
  }

  function drawHazardPinShape(ctx) {
    ctx.fillStyle = '#2d162c';
    ctx.fillRect(-5, -14, 10, 44);

    ctx.fillStyle = '#ff4f79';
    ctx.beginPath();
    ctx.moveTo(0, -16);
    ctx.lineTo(5.5, -2);
    ctx.lineTo(5.5, 22);
    ctx.lineTo(-5.5, 22);
    ctx.lineTo(-5.5, -2);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#ffd1dc';
    ctx.fillRect(-1.5, -8, 3, 24);

    ctx.fillStyle = '#1b1024';
    ctx.fillRect(-7.5, 18, 15, 7);
    ctx.fillStyle = '#ff4f79';
    ctx.beginPath();
    ctx.arc(0, 29, 5, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#fff0f5';
    ctx.beginPath();
    ctx.arc(0, 29, 2, 0, TAU);
    ctx.fill();
  }

  function drawPrism(ctx, x, y, spin, api) {
    api?.glow?.(x, y, 18, '#b8ff57');
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(spin);

    ctx.fillStyle = '#b8ff5738';
    ctx.beginPath();
    ctx.arc(0, 0, config.prismRadius + 5, 0, TAU);
    ctx.fill();

    ctx.fillStyle = '#82f542';
    ctx.beginPath();
    ctx.moveTo(0, -config.prismRadius);
    ctx.lineTo(config.prismRadius * 0.85, 0);
    ctx.lineTo(0, config.prismRadius);
    ctx.lineTo(-config.prismRadius * 0.85, 0);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#ecffad';
    ctx.beginPath();
    ctx.moveTo(0, -config.prismRadius);
    ctx.lineTo(config.prismRadius * 0.45, -1);
    ctx.lineTo(0, 2);
    ctx.lineTo(-config.prismRadius * 0.85, 0);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = '#ffffffcc';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.restore();
  }

  function drawStagePill(ctx, cx, y, stage, multiplier, theme) {
    const labelText = multiplier >= 2 ? 'STAGE ' + stage + ' · ×' + multiplier : 'STAGE ' + stage;
    const pillW = multiplier >= 2 ? 104 : 74;
    const x = cx - pillW * 0.5;
    ctx.fillStyle = '#0c1228d8';
    ctx.beginPath();
    ctx.roundRect ? ctx.roundRect(x, y - 11, pillW, 22, 11) : ctx.rect(x, y - 11, pillW, 22);
    ctx.fill();
    ctx.strokeStyle = theme.rim + '70';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.font = '800 10px system-ui';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#f1f7ff';
    ctx.fillText(labelText, cx, y);
  }

  function drawStackPips(ctx, pipX, pipBaseY, total, remaining, trailColor) {
    for (let i = 0; i < total; i++) {
      const y = pipBaseY - i * config.pipStep;
      const lit = i < remaining;
      ctx.fillStyle = lit ? trailColor : '#1c2440';
      ctx.beginPath();
      ctx.moveTo(pipX - 6, y);
      ctx.lineTo(pipX + 2, y - 2.5);
      ctx.lineTo(pipX + 12, y - 2.5);
      ctx.lineTo(pipX + 12, y + 2.5);
      ctx.lineTo(pipX + 2, y + 2.5);
      ctx.closePath();
      ctx.fill();
      if (lit) {
        ctx.fillStyle = '#ffffffbb';
        ctx.fillRect(pipX + 12, y - 3.5, 2, 7);
      }
    }
  }

  function drawParticles(ctx, particles, trailColor) {
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      if (!p.active) continue;
      const alpha = Math.max(0, 1 - p.age / p.maxAge);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      if (p.kind === 2) {
        if (p.size === 1) drawHazardPinShape(ctx);
        else drawKnifeShape(ctx, trailColor);
      } else if (p.kind === 1) {
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size * 0.6, -p.size * 0.3, p.size * 1.2, p.size * 0.6);
      } else {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.moveTo(0, -p.size);
        ctx.lineTo(p.size * 0.65, 0);
        ctx.lineTo(0, p.size);
        ctx.lineTo(-p.size * 0.65, 0);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }
  }

  function draw(state, api) {
    const { ctx } = api;
    const { width, height, safe, cx, cy, dockY, pipBaseY } = layoutFor(api);
    const themeIdx = (state.stage - 1) % themes.length;
    const theme = themes[themeIdx];
    const trailColor = resolveTrailColor(api, theme.accent);

    if (api.layer) {
      const bgKey = 'kh-bg-' + Math.round(height) + '-' + Math.round(safe.top) + '-' + Math.round(safe.bottom);
      api.layer(bgKey, lCtx => paintBackdrop(lCtx, width, height, safe, cy, dockY), [0, 0, width, height]);
    } else {
      paintBackdrop(ctx, width, height, safe, cy, dockY);
    }

    drawStagePill(ctx, cx, safe.top + 14, state.stage, state.multiplier, theme);
    drawStackPips(ctx, config.pipX, pipBaseY, state.knivesTotal, state.knivesRemaining, trailColor);

    const bumpY = state.logBump > 0 ? -state.logBump * 0.7 : 0;
    const spawnScale = state.spawnTimer > 0 ? 0.55 + 0.45 * (1 - state.spawnTimer / 8) : 1;

    if (state.phase !== 'clear') {
      api.glow?.(cx, cy + bumpY, 82 * spawnScale, theme.glow);

      for (let i = 0; i < config.maxPrisms; i++) {
        const prism = state.prisms[i];
        if (!prism.active) continue;
        const worldAngle = state.logAngle + prism.angle;
        if (prism.hit) {
          if (prism.hitAge < 12) {
            const p = prism.hitAge / 12;
            const px = cx + Math.cos(worldAngle) * config.prismOrbit * spawnScale;
            const py = cy + bumpY + Math.sin(worldAngle) * config.prismOrbit * spawnScale;
            ctx.strokeStyle = '#c8ff57';
            ctx.globalAlpha = 1 - p;
            ctx.lineWidth = 2.2;
            ctx.beginPath();
            ctx.arc(px, py, config.prismRadius + p * 18, 0, TAU);
            ctx.stroke();
            ctx.globalAlpha = 1;
          }
          continue;
        }
        const rx = cx + Math.cos(worldAngle) * (config.logRadius + 4) * spawnScale;
        const ry = cy + bumpY + Math.sin(worldAngle) * (config.logRadius + 4) * spawnScale;
        const px = cx + Math.cos(worldAngle) * config.prismOrbit * spawnScale;
        const py = cy + bumpY + Math.sin(worldAngle) * config.prismOrbit * spawnScale;
        ctx.strokeStyle = '#b8ff5788';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(rx, ry);
        ctx.lineTo(px, py);
        ctx.stroke();
        drawPrism(ctx, px, py, state.stageElapsed * 3 + i, api);
      }

      for (let i = 0; i < config.maxStuck; i++) {
        const blade = state.stuck[i];
        if (!blade.active) continue;
        const worldAngle = state.logAngle + blade.angle;
        const sink = blade.stickAnim > 0 ? blade.stickAnim * 1.1 : 0;
        const r = (config.logRadius + 2 - sink) * spawnScale;
        ctx.save();
        ctx.translate(cx + Math.cos(worldAngle) * r, cy + bumpY + Math.sin(worldAngle) * r);
        ctx.rotate(worldAngle - HALF_PI);
        if (blade.isPin) drawHazardPinShape(ctx);
        else drawKnifeShape(ctx, trailColor);
        ctx.restore();
      }

      ctx.save();
      ctx.translate(cx, cy + bumpY);
      if (spawnScale !== 1) ctx.scale(spawnScale, spawnScale);
      ctx.rotate(state.logAngle);
      const logKey = 'kh-log-' + themeIdx;
      if (api.cacheCanvas && typeof document !== 'undefined') {
        const sprite = api.cacheCanvas(logKey, () => makeCanvas(164, 164, sCtx => paintLogSprite(sCtx, 82, 82, themeIdx)));
        ctx.drawImage(sprite, -82, -82);
      } else if (api.layer) {
        api.layer(logKey, lCtx => paintLogSprite(lCtx, 0, 0, themeIdx), [-82, -82, 164, 164]);
      } else {
        paintLogSprite(ctx, 0, 0, themeIdx);
      }
      ctx.restore();

      if (state.flashTimer > 0) {
        ctx.strokeStyle = '#ffffff';
        ctx.globalAlpha = state.flashTimer / 10;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(cx, cy + bumpY, config.logRadius + 1, 0, TAU);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }

      ctx.font = '850 15px system-ui';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#f1f7ff';
      ctx.fillText(String(state.stage), cx, cy + bumpY + 0.5);
    }

    if (state.flying.active) {
      const progress = Math.min(1, state.flying.step / config.flightSteps);
      const startY = dockY - 8;
      const targetY = cy + config.logRadius + 4;
      const ky = startY + (targetY - startY) * progress;
      const tailLen = 58 * (0.4 + progress * 0.6);

      trailScratch[0].x = cx;
      trailScratch[0].y = ky + 28;
      trailScratch[1].x = cx;
      trailScratch[1].y = ky + 28 + tailLen * 0.5;
      trailScratch[2].x = cx;
      trailScratch[2].y = Math.min(dockY + 20, ky + 28 + tailLen);
      api.trail?.(trailScratch, trailColor, 5);

      const streak = ctx.createLinearGradient(cx, ky, cx, Math.min(dockY + 20, ky + 28 + tailLen));
      streak.addColorStop(0, trailColor + 'ee');
      streak.addColorStop(1, trailColor + '00');
      ctx.fillStyle = streak;
      ctx.fillRect(cx - 3, ky + 6, 6, Math.min(dockY + 20 - ky, tailLen));

      ctx.save();
      ctx.translate(cx, ky);
      drawKnifeShape(ctx, trailColor);
      ctx.restore();
    }

    if (state.phase === 'play' && state.knivesRemaining > 0) {
      const bob = Math.sin((state.time || 0) * 4) * 1.5;
      ctx.save();
      ctx.translate(cx, dockY - 8 + bob);
      if (state.flying.active) ctx.globalAlpha = 0.55;
      drawKnifeShape(ctx, trailColor);
      ctx.restore();
      ctx.globalAlpha = 1;
    }

    if (state.phase === 'fail' && state.deflect.active) {
      ctx.save();
      ctx.translate(state.deflect.x, state.deflect.y);
      ctx.rotate(state.deflect.angle);
      drawKnifeShape(ctx, '#ff4f79');
      ctx.restore();
    }

    drawParticles(ctx, state.particles, trailColor);
  }

  function summary(state) {
    const knifeWord = state.totalStuck === 1 ? 'knife' : 'knives';
    const base = 'Stage ' + state.stage + ' · ' + state.totalStuck + ' ' + knifeWord;
    if (!state.prismsSliced) return base;
    return base + ' · ' + state.prismsSliced + (state.prismsSliced === 1 ? ' prism' : ' prisms');
  }

  registerGame({
    id: 'knife-hit',
    version: 1,
    scoreEpoch: 1,
    title: 'Knife Hit',
    genre: 'REFLEX',
    hint: 'Tap to pin knives. Never strike an existing blade.',
    color: '#ff9c42',
    dark: '#090b16',
    surface: 'linear-gradient(160deg, #090b16, #111730, #070914)',
    ink: '#f1f7ff',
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
