(() => {
  'use strict';

  const TAU = Math.PI * 2;

  const config = Object.freeze({
    seconds: 26,
    step: 1 / 60,
    width: 360,
    centerX: 180,
    frontAngle: Math.PI * 0.5,
    bounceUpVel: -5.6,
    bounceGravity: 23.3,
    diveSnapVel: 4.5,
    diveAccel: 65,
    smashSpeed: 10.8,
    feverSmashSpeed: 13.8,
    cameraChase: 0.26,
    crashDelay: 0.24,
    feverTriggerStreak: 4,
    feverDuration: 1.5,
    feverRingCap: 4,
    baseSmashPoints: 15,
    comboStepPoints: 3,
    comboBonusCap: 15,
    feverPoints: 40,
    ringWindowAhead: 14,
    ringWindowBehind: 2,
    outerRadius: 112,
    innerRadius: 34,
    columnRadius: 31,
    tiltRatio: 0.34,
    ballRadius: 11,
    sparkPoolSize: 40,
    shardPoolSize: 32,
    shockPoolSize: 8,
    trailPoolSize: 12,
  });

  const palette = Object.freeze({
    color: '#4ef2ff',
    dark: '#080b18',
    surface: 'linear-gradient(165deg, #060914, #0f1428, #1a1233)',
    ink: '#eff8ff',
    hazardTop: '#0b0e19',
    hazardBack: '#060810',
    hazardRim: '#04060c',
    hazardEdge: '#ff527b',
    hazardTick: '#fff2f6',
    feverGold: '#ffe15c',
    feverCyan: '#5bf5ff',
    fail: '#ff5b73',
  });

  const floorThemes = Object.freeze([
    { top: '#3bf0ff', back: '#249db0', rim: '#11748c', rimEdge: '#0b4d63', bevel: '#d4fcff', glow: '#4ef2ff' },
    { top: '#a7ff54', back: '#69ad2c', rim: '#3f8a1e', rimEdge: '#275911', bevel: '#eeffd6', glow: '#b8ff57' },
    { top: '#ff6ba8', back: '#b33b6d', rim: '#8c2251', rimEdge: '#591234', bevel: '#ffd9e8', glow: '#ff7db5' },
    { top: '#ffc24a', back: '#b57b1b', rim: '#915b10', rimEdge: '#5c3608', bevel: '#fff0cc', glow: '#ffd066' },
    { top: '#b78aff', back: '#724eb8', rim: '#5732a3', rimEdge: '#361b6e', bevel: '#ecdeff', glow: '#c49eff' },
  ]);

  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const lerp = (a, b, t) => a + (b - a) * t;
  const normAngle = angle => ((angle % TAU) + TAU) % TAU;

  function layoutBounds(api) {
    const height = api?.height ?? api?.h ?? 720;
    const safeTop = api?.safe?.top ?? 88;
    const safeBottom = api?.safe?.bottom ?? 56;
    const stageTop = safeTop + 36;
    const stageBottom = height - safeBottom - 20;
    const span = Math.max(240, stageBottom - stageTop);
    const anchorY = stageTop + span * 0.25;
    const ringStepY = span * 0.116;
    return { height, safeTop, safeBottom, stageTop, stageBottom, span, anchorY, ringStepY };
  }

  function depthScreenY(depth, state, api) {
    const { anchorY, ringStepY } = layoutBounds(api);
    const rel = depth - state.cameraDepth;
    const foreshorten = rel > 0 ? 1 - Math.min(0.18, rel * 0.018) : 1;
    return anchorY + rel * ringStepY * foreshorten;
  }

  function ringScaleAt(relDepth) {
    return clamp(1 - relDepth * 0.016, 0.86, 1.04);
  }

  function contactScreenY(state, api) {
    const rel = state.activeRing - state.cameraDepth;
    const scale = ringScaleAt(rel);
    const cy = depthScreenY(state.activeRing, state, api);
    const midRy = (config.outerRadius + config.innerRadius) * 0.5 * config.tiltRatio * scale;
    return cy + midRy;
  }

  function isFever(state) {
    return state.feverTime > 0 && state.feverRingsLeft > 0;
  }

  function ringAngularVelocity(ring, time) {
    if (!ring.reverses) return ring.baseVel;
    return ring.baseVel * Math.tanh(2.8 * Math.sin(time * ring.revFreq + ring.revPhase));
  }

  function segmentAtAngle(ring, worldAngle) {
    const local = normAngle(worldAngle - ring.angle);
    for (let i = 0; i < ring.segments.length; i++) {
      const seg = ring.segments[i];
      if (local >= seg.start && local <= seg.end) return seg;
    }
    return ring.segments[ring.segments.length - 1];
  }

  function buildSegments(clusters, safeFraction, random) {
    const safeTotal = safeFraction * TAU;
    const hazardTotal = TAU - safeTotal;
    const safeWeights = [];
    const hazWeights = [];
    let safeSum = 0;
    let hazSum = 0;

    for (let i = 0; i < clusters; i++) {
      const sw = 0.78 + random() * 0.44;
      const hw = 0.78 + random() * 0.44;
      safeWeights.push(sw);
      hazWeights.push(hw);
      safeSum += sw;
      hazSum += hw;
    }

    const segments = [];
    let cursor = 0;
    for (let i = 0; i < clusters; i++) {
      const sSpan = Math.max(0.46, (safeWeights[i] / safeSum) * safeTotal);
      const hSpan = Math.max(0.42, (hazWeights[i] / hazSum) * hazardTotal);
      segments.push({ start: cursor, end: cursor + sSpan, kind: 'safe' });
      cursor += sSpan;
      segments.push({ start: cursor, end: cursor + hSpan, kind: 'hazard' });
      cursor += hSpan;
    }

    // Normalize final end cleanly to TAU while maintaining positive spans.
    const scale = TAU / cursor;
    for (let i = 0; i < segments.length; i++) {
      segments[i].start *= scale;
      segments[i].end *= scale;
    }
    segments[segments.length - 1].end = TAU;
    return segments;
  }

  function createRing(index, random, difficulty = 0.35, prevRing = null) {
    const progress = clamp((index / 50) * (0.9 + difficulty * 0.22), 0, 1);
    const safeFraction = index === 0
      ? 0.68
      : lerp(0.65, 0.34, Math.pow(progress, 0.85));
    const inSpiral = index >= 3 && (index - 3) % 4 !== 0 && prevRing;
    const clusters = inSpiral
      ? prevRing.segments.length / 2
      : (index < 12 ? 2 : (random() < 0.54 ? 2 : 3));
    const segments = buildSegments(clusters, safeFraction, random);

    const baseMag = index === 0
      ? 0.95
      : lerp(1.38, 3.22, Math.pow(progress, 0.85));
    const spiralBlock = Math.floor(Math.max(0, index - 3) / 4);
    const jitter = index === 0 ? 1 : inSpiral ? (0.97 + random() * 0.06) : (0.90 + random() * 0.24);
    const dir = index === 0
      ? 1
      : inSpiral
        ? Math.sign(prevRing.baseVel)
        : ((spiralBlock % 2 === 0 ? 1 : -1) * (random() < 0.8 ? 1 : -1));
    const baseVel = baseMag * jitter * dir;

    const revChance = index < 8 ? 0 : lerp(0.28, 0.68, clamp((index - 8) / 32, 0, 1));
    const reverses = inSpiral ? prevRing.reverses : (random() < revChance);
    const revFreq = inSpiral ? prevRing.revFreq : (reverses ? (1.15 + random() * 0.85) : 0);
    const revPhase = inSpiral ? prevRing.revPhase : (random() * TAU);

    let angle;
    if (index === 0) {
      const safeMid = (segments[0].start + segments[0].end) * 0.5;
      angle = normAngle(config.frontAngle - safeMid);
    } else if (index === 2) {
      // Position Ring 2's hazard arc to cross the front drop chute around ~0.20s so blind holding gets punished cleanly.
      const hazMid = (segments[1].start + segments[1].end) * 0.5;
      angle = normAngle(config.frontAngle - hazMid - baseVel * 0.20);
    } else if (inSpiral) {
      // Helical staircase corridor: gently lead the previous ring's phase so waiting for a safe window lines up 3-4 ring runs.
      const lead = baseVel * 0.092 + (random() - 0.5) * 0.10;
      angle = normAngle(prevRing.angle - lead);
    } else {
      angle = random() * TAU;
    }

    return {
      index,
      angle,
      baseVel,
      reverses,
      revFreq,
      revPhase,
      safeFraction,
      themeIndex: Math.floor(index / 5) % floorThemes.length,
      segments,
    };
  }

  function ensureRings(state, random, difficulty) {
    while (state.nextRingIndex <= state.activeRing + config.ringWindowAhead) {
      const prevRing = state.rings.length > 0 ? state.rings[state.rings.length - 1] : null;
      state.rings.push(createRing(state.nextRingIndex++, random, difficulty, prevRing));
    }
    const minKeep = state.activeRing - config.ringWindowBehind;
    while (state.rings.length > 0 && state.rings[0].index < minKeep) {
      state.rings.shift();
    }
  }

  function findRing(state, index) {
    for (let i = 0; i < state.rings.length; i++) {
      if (state.rings[i].index === index) return state.rings[i];
    }
    return null;
  }

  function makePool(size, factory) {
    const pool = new Array(size);
    for (let i = 0; i < size; i++) pool[i] = factory();
    return pool;
  }

  function create(random) {
    const state = {
      time: 0,
      score: 0,
      activeRing: 0,
      nextRingIndex: 0,
      cameraDepth: 0,
      ballDepth: 0,
      ballVel: config.bounceUpVel,
      held: false,
      squash: 0,
      ringBouncePulse: 0,
      holdStreak: 0,
      combo: 0,
      bestStreak: 0,
      ringsSmashed: 0,
      feverTime: 0,
      feverRingsLeft: 0,
      feverIgnitions: 0,
      feverSmashed: 0,
      hazardsCrushed: 0,
      crashing: false,
      crashTimer: 0,
      finished: false,
      rings: [],
      sparks: makePool(config.sparkPoolSize, () => ({ on: false, x: 0, depth: 0, vx: 0, vy: 0, age: 0, life: 0.3, size: 3, color: '#fff' })),
      sparkCursor: 0,
      shards: makePool(config.shardPoolSize, () => ({ on: false, x: 0, depth: 0, vx: 0, vy: 0, w: 18, h: 9, angle: 0, spin: 0, age: 0, life: 0.36, color: '#4ef2ff', rim: '#11748c' })),
      shardCursor: 0,
      shocks: makePool(config.shockPoolSize, () => ({ on: false, depth: 0, age: 0, life: 0.28, color: '#4ef2ff', maxScale: 1.55 })),
      shockCursor: 0,
      trail: makePool(config.trailPoolSize, () => ({ active: false, x: config.centerX, depth: 0 })),
      trailHead: 0,
    };

    ensureRings(state, random, 0.35);
    return state;
  }

  function spawnSpark(state, x, depth, vx, vy, life, size, color) {
    const s = state.sparks[state.sparkCursor];
    state.sparkCursor = (state.sparkCursor + 1) % state.sparks.length;
    s.on = true;
    s.x = x;
    s.depth = depth;
    s.vx = vx;
    s.vy = vy;
    s.age = 0;
    s.life = life;
    s.size = size;
    s.color = color;
  }

  function spawnShard(state, x, depth, vx, vy, w, h, angle, spin, color, rim) {
    const sh = state.shards[state.shardCursor];
    state.shardCursor = (state.shardCursor + 1) % state.shards.length;
    sh.on = true;
    sh.x = x;
    sh.depth = depth;
    sh.vx = vx;
    sh.vy = vy;
    sh.w = w;
    sh.h = h;
    sh.angle = angle;
    sh.spin = spin;
    sh.age = 0;
    sh.life = 0.36;
    sh.color = color;
    sh.rim = rim;
  }

  function spawnShock(state, depth, color, maxScale = 1.55) {
    const sk = state.shocks[state.shockCursor];
    state.shockCursor = (state.shockCursor + 1) % state.shocks.length;
    sk.on = true;
    sk.depth = depth;
    sk.age = 0;
    sk.life = 0.28;
    sk.color = color;
    sk.maxScale = maxScale;
  }

  function emitShatterVisuals(state, ring, fever, wasHazard, api) {
    if (api?.reduceMotion) return;
    const theme = floorThemes[ring.themeIndex];
    const mainColor = fever ? (wasHazard ? palette.feverGold : palette.feverCyan) : theme.top;
    const rimColor = fever ? '#a86c14' : theme.rim;
    const rng = api?.random;
    const rand = typeof rng === 'function' ? rng : () => 0.5;

    spawnShock(state, ring.index, mainColor, fever ? 1.75 : 1.48);

    const shardCount = fever ? 7 : 5;
    for (let i = 0; i < shardCount; i++) {
      const side = (i / shardCount) * TAU + (rand() - 0.5) * 0.35;
      const speed = (fever ? 155 : 115) + rand() * 85;
      spawnShard(
        state,
        config.centerX + Math.cos(side) * (38 + rand() * 52),
        ring.index + Math.sin(side) * 0.14,
        Math.cos(side) * speed,
        -1.5 - rand() * 2.2 + Math.sin(side) * 1.4,
        16 + rand() * 14,
        8 + rand() * 5,
        side,
        (rand() - 0.5) * 9,
        mainColor,
        rimColor
      );
    }

    const sparkCount = fever ? 10 : 6;
    for (let i = 0; i < sparkCount; i++) {
      const a = (i / sparkCount) * TAU + (rand() - 0.5) * 0.4;
      const spd = 85 + rand() * 145;
      spawnSpark(
        state,
        config.centerX + Math.cos(a) * 18,
        ring.index + 0.05,
        Math.cos(a) * spd,
        -2.2 - rand() * 2.8,
        0.24 + rand() * 0.16,
        2.5 + rand() * 2.5,
        i % 2 === 0 ? '#ffffff' : mainColor
      );
    }
  }

  function emitCrashVisuals(state, depth, api) {
    if (api?.reduceMotion) return;
    const rng = api?.random;
    const rand = typeof rng === 'function' ? rng : () => 0.5;
    spawnShock(state, depth, palette.fail, 1.65);
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * TAU + (rand() - 0.5) * 0.25;
      const spd = 70 + rand() * 140;
      spawnSpark(
        state,
        config.centerX,
        depth,
        Math.cos(a) * spd,
        Math.sin(a) * 3.5 - 1.5,
        0.26 + rand() * 0.14,
        3 + rand() * 2.5,
        i % 3 === 0 ? '#ffffff' : palette.fail
      );
    }
  }

  function pushTrailPoint(state) {
    const slot = state.trail[state.trailHead];
    slot.active = true;
    slot.x = config.centerX;
    slot.depth = state.ballDepth;
    state.trailHead = (state.trailHead + 1) % state.trail.length;
  }

  function stepEffects(state, dt) {
    for (let i = 0; i < state.sparks.length; i++) {
      const s = state.sparks[i];
      if (!s.on) continue;
      s.age += dt;
      if (s.age >= s.life) {
        s.on = false;
        continue;
      }
      s.x += s.vx * dt;
      s.depth += s.vy * dt;
      s.vy += 9.5 * dt;
    }

    for (let i = 0; i < state.shards.length; i++) {
      const sh = state.shards[i];
      if (!sh.on) continue;
      sh.age += dt;
      if (sh.age >= sh.life) {
        sh.on = false;
        continue;
      }
      sh.x += sh.vx * dt;
      sh.depth += sh.vy * dt;
      sh.vy += 10.5 * dt;
      sh.angle += sh.spin * dt;
    }

    for (let i = 0; i < state.shocks.length; i++) {
      const sk = state.shocks[i];
      if (!sk.on) continue;
      sk.age += dt;
      if (sk.age >= sk.life) sk.on = false;
    }
  }

  function update(state, api) {
    if (state.finished) return;
    const dt = config.step;
    const difficulty = clamp(api?.difficulty ?? 0.35, 0, 1);

    // Rotate active & visible rings deterministically at 60Hz.
    for (let i = 0; i < state.rings.length; i++) {
      const ring = state.rings[i];
      ring.angle = normAngle(ring.angle + ringAngularVelocity(ring, state.time) * dt);
    }

    state.squash = Math.max(0, state.squash - dt * 5.2);
    state.ringBouncePulse = Math.max(0, state.ringBouncePulse - dt * 4.5);
    stepEffects(state, dt);

    if (state.crashing) {
      state.crashTimer -= dt;
      if (state.crashTimer <= 0 && !state.finished) {
        state.finished = true;
        api?.finish?.();
      }
      return;
    }

    if (state.feverTime > 0) {
      state.feverTime = Math.max(0, state.feverTime - dt);
      if (state.feverTime <= 0) {
        state.feverRingsLeft = 0;
        if (!state.held) state.combo = 0;
      }
    }

    const wasHeld = state.held;
    const isHeld = Boolean(api?.dragPoint);
    state.held = isHeld;

    if (!isHeld) {
      if (wasHeld) {
        state.holdStreak = 0;
        if (!isFever(state)) state.combo = 0;
      }
      // Bounce cheerfully above the active ring without hazard death.
      if (state.ballDepth < state.activeRing) {
        state.ballVel = Math.min(10, state.ballVel + config.bounceGravity * dt);
        state.ballDepth += state.ballVel * dt;
      }
      if (state.ballDepth >= state.activeRing) {
        state.ballDepth = state.activeRing;
        state.ballVel = config.bounceUpVel;
        state.squash = 1;
        state.ringBouncePulse = 1;
      }
    } else {
      // Snap into downward dive on hold press so controls feel razor responsive.
      if (!wasHeld && state.ballVel < config.diveSnapVel) {
        state.ballVel = config.diveSnapVel;
      }
      const targetSpeed = isFever(state) ? config.feverSmashSpeed : config.smashSpeed;
      state.ballVel = Math.min(targetSpeed, state.ballVel + config.diveAccel * dt);
      state.ballDepth += state.ballVel * dt;

      // Resolve every ring plane crossed this tick.
      while (state.ballDepth >= state.activeRing && !state.crashing) {
        const ring = findRing(state, state.activeRing);
        if (!ring) break;
        const seg = segmentAtAngle(ring, config.frontAngle);
        const hitY = contactScreenY(state, api);
        const feverActive = isFever(state);

        if (feverActive) {
          const wasHazard = seg.kind === 'hazard';
          const pts = config.feverPoints;
          state.score += pts;
          state.ringsSmashed++;
          state.feverSmashed++;
          state.feverRingsLeft = Math.max(0, state.feverRingsLeft - 1);
          state.combo = 4 + (config.feverRingCap - state.feverRingsLeft);
          state.bestStreak = Math.max(state.bestStreak, state.combo);

          emitShatterVisuals(state, ring, true, wasHazard, api);
          api?.pop?.('+' + pts, config.centerX, hitY - 12, wasHazard ? palette.feverGold : palette.feverCyan);

          if (wasHazard) {
            state.hazardsCrushed++;
            api?.hitStop?.(2);
            api?.effect?.('perfect', config.centerX, hitY, 1.35);
          } else {
            api?.effect?.('combo', config.centerX, hitY, 1.18 + (config.feverRingCap - state.feverRingsLeft) * 0.05);
          }

          state.activeRing++;
          ensureRings(state, api?.random ?? (() => 0.5), difficulty);

          if (state.feverRingsLeft <= 0) {
            state.feverTime = 0;
            state.holdStreak = 0;
          }
        } else if (seg.kind === 'safe') {
          state.holdStreak++;
          state.combo = state.holdStreak;
          state.bestStreak = Math.max(state.bestStreak, state.holdStreak);
          const bonus = Math.min(config.comboBonusCap, (state.holdStreak - 1) * config.comboStepPoints);
          const pts = config.baseSmashPoints + bonus;
          state.score += pts;
          state.ringsSmashed++;
          state.squash = 0.65;

          const theme = floorThemes[ring.themeIndex];
          emitShatterVisuals(state, ring, false, false, api);
          api?.pop?.('+' + pts, config.centerX, hitY - 10, theme.top);

          if (state.holdStreak >= config.feverTriggerStreak) {
            state.feverTime = config.feverDuration;
            state.feverRingsLeft = config.feverRingCap;
            state.feverIgnitions++;
            state.holdStreak = 0;
            api?.hitStop?.(2);
            api?.effect?.('perfect', config.centerX, hitY, 1.32);
            api?.feedback?.('FEVER SMASH!');
            api?.pop?.('FEVER!', config.centerX, hitY - 30, palette.feverGold);
          } else {
            const pitch = Math.min(1.38, 0.96 + state.holdStreak * 0.09);
            api?.effect?.(state.holdStreak >= 3 ? 'combo' : 'hit', config.centerX, hitY, pitch);
          }

          state.activeRing++;
          ensureRings(state, api?.random ?? (() => 0.5), difficulty);
        } else {
          // Dark obsidian hazard collision while not in Fever Smash -> crash!
          state.ballDepth = state.activeRing;
          state.ballVel = 0;
          state.crashing = true;
          state.crashTimer = config.crashDelay;
          state.holdStreak = 0;
          state.combo = 0;
          state.squash = 1;
          emitCrashVisuals(state, state.activeRing, api);
          api?.effect?.('fail', config.centerX, hitY);
          api?.hitStop?.(4);
          api?.feedback?.('HAZARD HIT!');
          break;
        }
      }
    }

    // Smooth camera tracking follows active tower descent.
    const camTarget = Math.max(state.activeRing, state.ballDepth);
    state.cameraDepth += (camTarget - state.cameraDepth) * config.cameraChase;
    pushTrailPoint(state);
  }

  function input(state) {
    // Releasing on pointerup must immediately stop downward smash without triggering a fall.
    state.held = false;
    state.holdStreak = 0;
    if (!isFever(state)) state.combo = 0;
  }

  function preview(state, api) {
    state.time = 3.2;
    state.activeRing = 3;
    state.nextRingIndex = 0;
    state.rings = [];
    ensureRings(state, api?.random ?? (() => 0.42), 0.35);

    // Showcase a vivid glowing safe segment + spiky obsidian hazard segment at front on Ring 3.
    const r3 = findRing(state, 3);
    if (r3) {
      r3.segments = [
        { start: 0, end: 2.2, kind: 'safe' },
        { start: 2.2, end: 4.1, kind: 'hazard' },
        { start: 4.1, end: TAU, kind: 'safe' },
      ];
      r3.angle = normAngle(config.frontAngle - 0.95);
    }
    const r4 = findRing(state, 4);
    if (r4) {
      r4.segments = [
        { start: 0, end: 2.35, kind: 'hazard' },
        { start: 2.35, end: 4.45, kind: 'safe' },
        { start: 4.45, end: TAU, kind: 'hazard' },
      ];
      r4.angle = normAngle(config.frontAngle - 1.15);
    }

    state.cameraDepth = 3.0;
    state.ballDepth = 2.68;
    state.ballVel = config.feverSmashSpeed;
    state.held = true;
    state.holdStreak = 0;
    state.combo = 5;
    state.bestStreak = 5;
    state.ringsSmashed = 14;
    state.feverTime = 1.1;
    state.feverRingsLeft = 3;
    state.feverIgnitions = 1;
    state.score = 320;

    for (let i = 0; i < state.trail.length; i++) {
      const frac = i / (state.trail.length - 1);
      state.trail[i] = { active: true, x: config.centerX, depth: 1.9 + frac * 0.78 };
    }
    state.trailHead = 0;

    // Add frozen mid-shatter shard burst right above Ring 3.
    const theme = floorThemes[0];
    const presetShards = [
      [-58, 2.75, 16, 8, -0.35],
      [62, 2.72, 18, 9, 0.42],
      [-92, 2.95, 14, 7, -0.8],
      [88, 2.92, 15, 8, 0.75],
    ];
    for (let i = 0; i < presetShards.length; i++) {
      const [dx, d, w, h, ang] = presetShards[i];
      state.shards[i] = {
        on: true, x: config.centerX + dx, depth: d, vx: 0, vy: 0,
        w, h, angle: ang, spin: 0, age: 0.08, life: 0.36,
        color: i % 2 === 0 ? palette.feverGold : theme.top, rim: theme.rim,
      };
    }
    state.shocks[0] = { on: true, depth: 2.92, age: 0.08, life: 0.28, color: palette.feverGold, maxScale: 1.55 };
  }

  function splitArcFrontBack(w0, w1, kind) {
    const parts = [];
    let cur = w0;
    while (cur < w1 - 1e-6) {
      const k = Math.floor(cur / Math.PI + 1e-6) + 1;
      const next = Math.min(w1, k * Math.PI);
      const mid = (cur + next) * 0.5;
      const isFront = normAngle(mid) < Math.PI;
      parts.push({ a0: cur, a1: next, isFront, kind });
      cur = next;
    }
    return parts;
  }

  function paintBackdrop(ctx, api) {
    const h = api?.height ?? api?.h ?? 720;
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#050812');
    sky.addColorStop(0.45, '#0c1228');
    sky.addColorStop(1, '#181131');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, config.width, h);

    // Distant architectural cyber-tower silhouettes framing the central spire.
    ctx.fillStyle = 'rgba(13, 21, 44, 0.72)';
    ctx.fillRect(28, 0, 26, h);
    ctx.fillRect(306, 0, 26, h);
    ctx.fillStyle = 'rgba(20, 32, 64, 0.52)';
    ctx.fillRect(48, 0, 14, h);
    ctx.fillRect(298, 0, 14, h);

    // Vertical neon light guides framing the tower chute inside safe bounds.
    ctx.fillStyle = 'rgba(78, 242, 255, 0.08)';
    ctx.fillRect(61, 0, 1.5, h);
    ctx.fillRect(297.5, 0, 1.5, h);

    // Subtle horizontal grid ribs on the distant tower bay.
    ctx.fillStyle = 'rgba(120, 175, 255, 0.06)';
    for (let y = 40; y < h; y += 54) {
      ctx.fillRect(28, y, 26, 2);
      ctx.fillRect(306, y, 26, 2);
    }

    // Soft atmospheric bottom haze where deep rings recede.
    const mist = ctx.createLinearGradient(0, h * 0.62, 0, h);
    mist.addColorStop(0, 'rgba(24, 17, 49, 0)');
    mist.addColorStop(1, 'rgba(66, 36, 112, 0.28)');
    ctx.fillStyle = mist;
    ctx.fillRect(0, h * 0.62, config.width, h * 0.38);
  }

  function drawGlow(api, x, y, radius, color, fallbackAlpha = 0.28) {
    if (typeof api?.glow === 'function') {
      api.glow(x, y, radius, color);
      return;
    }
    const ctx = api?.ctx;
    if (!ctx) return;
    ctx.save();
    ctx.globalAlpha *= fallbackAlpha;
    const grad = ctx.createRadialGradient(x, y, 0, x, y, radius);
    grad.addColorStop(0, color);
    grad.addColorStop(1, 'transparent');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  const trailColorMap = Object.freeze({
    ember: '#ff7a48',
    frost: '#63cfff',
    neon: '#dfff74',
    lilac: '#c5adff',
    coral: '#ff9eb9',
    amber: '#ffbc6c',
    lime: '#dfff74',
    tide: '#8ed8ff',
    sun: '#ffda81',
    crimson: '#ff8a9b',
    prism: '#80dcff',
    rainbow: '#80dcff',
  });

  function resolveTrailColor(api, fever) {
    if (fever) return palette.feverGold;
    const raw = api?.cosmetic?.trail;
    const candidate = typeof raw === 'string'
      ? raw.trim()
      : (raw && typeof raw === 'object' && typeof raw.color === 'string' ? raw.color.trim() : '');
    if (candidate) {
      if (/^(#([0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})|rgba?\(|hsla?\()/i.test(candidate)) {
        return candidate;
      }
      const mapped = trailColorMap[candidate.toLowerCase()];
      if (mapped) return mapped;
    }
    return palette.color;
  }

  function drawHazardMarkings(ctx, cx, cy, innerRx, innerRy, outerRx, outerRy, a0, a1, scale, isFront) {
    const midRx = (innerRx + outerRx) * 0.5;
    const midRy = (innerRy + outerRy) * 0.5;
    const span = a1 - a0;
    const count = Math.max(1, Math.floor(span / 0.30));

    // White-hot X hazard hatches across the dark obsidian top face.
    ctx.strokeStyle = palette.hazardTick;
    ctx.lineWidth = 1.6 * scale;
    ctx.lineCap = 'round';
    const hx = 4.2 * scale;
    const hy = 2.4 * scale;

    for (let i = 0; i < count; i++) {
      const a = a0 + ((i + 0.5) / count) * span;
      const cosA = Math.cos(a);
      const sinA = Math.sin(a);
      const mx = cx + cosA * midRx;
      const my = cy + sinA * midRy;

      ctx.beginPath();
      ctx.moveTo(mx - hx, my - hy);
      ctx.lineTo(mx + hx, my + hy);
      ctx.moveTo(mx + hx, my - hy);
      ctx.lineTo(mx - hx, my + hy);
      ctx.stroke();

      // White-hot serrated spike ticks along outer rim edge.
      if (isFront || span > 0.25) {
        const ox = cx + cosA * (outerRx - 1 * scale);
        const oy = cy + sinA * (outerRy - 0.5 * scale);
        const tx = cx + cosA * (outerRx + 5.5 * scale);
        const ty = cy + sinA * (outerRy + 4.5 * scale) - 2.2 * scale;
        const perpX = -sinA * 3.0 * scale;
        const perpY = cosA * 1.4 * scale;

        ctx.fillStyle = palette.hazardTick;
        ctx.beginPath();
        ctx.moveTo(ox - perpX, oy - perpY);
        ctx.lineTo(tx, ty);
        ctx.lineTo(ox + perpX, oy + perpY);
        ctx.closePath();
        ctx.fill();
      }
    }
  }

  function drawSector(ctx, cx, cy, innerRx, innerRy, outerRx, outerRy, rimH, part, theme, scale, feverGlow) {
    const { a0, a1, isFront, kind } = part;
    const safe = kind === 'safe';

    if (isFront) {
      // 1. Front extruded 3D rim wall.
      ctx.beginPath();
      ctx.ellipse(cx, cy, outerRx, outerRy, 0, a0, a1, false);
      ctx.ellipse(cx, cy + rimH, outerRx, outerRy, 0, a1, a0, true);
      ctx.closePath();

      if (safe) {
        const grad = ctx.createLinearGradient(cx - outerRx, cy, cx + outerRx, cy);
        grad.addColorStop(0, theme.rimEdge);
        grad.addColorStop(0.5, feverGlow ? palette.feverGold : theme.rim);
        grad.addColorStop(1, theme.rimEdge);
        ctx.fillStyle = grad;
      } else {
        ctx.fillStyle = palette.hazardRim;
      }
      ctx.fill();

      // Warning diagonal ticks along obsidian front rim wall for strong contrast.
      if (!safe) {
        const span = a1 - a0;
        const ticks = Math.max(1, Math.floor(span / 0.28));
        ctx.strokeStyle = palette.hazardEdge;
        ctx.lineWidth = 1.6 * scale;
        for (let i = 0; i < ticks; i++) {
          const a = a0 + ((i + 0.5) / ticks) * span;
          const px = cx + Math.cos(a) * outerRx;
          const py = cy + Math.sin(a) * outerRy;
          ctx.beginPath();
          ctx.moveTo(px, py + 2 * scale);
          ctx.lineTo(px, py + rimH - 2 * scale);
          ctx.stroke();
        }
      }

      // Radial cutaway end-caps facing forward.
      for (const [ang, facesViewer] of [[a0, Math.cos(a0) < 0], [a1, Math.cos(a1) > 0]]) {
        if (!facesViewer) continue;
        const c = Math.cos(ang);
        const s = Math.sin(ang);
        ctx.fillStyle = safe ? theme.rimEdge : '#121628';
        ctx.beginPath();
        ctx.moveTo(cx + c * innerRx, cy + s * innerRy);
        ctx.lineTo(cx + c * outerRx, cy + s * outerRy);
        ctx.lineTo(cx + c * outerRx, cy + s * outerRy + rimH);
        ctx.lineTo(cx + c * innerRx, cy + s * innerRy + rimH);
        ctx.closePath();
        ctx.fill();
      }
    }

    // 2. Top annular surface.
    ctx.beginPath();
    ctx.ellipse(cx, cy, outerRx, outerRy, 0, a0, a1, false);
    ctx.ellipse(cx, cy, innerRx, innerRy, 0, a1, a0, true);
    ctx.closePath();

    if (safe) {
      ctx.fillStyle = isFront ? (feverGlow ? '#ffe885' : theme.top) : theme.back;
      ctx.fill();

      // Crisp specular highlight bevel along top outer & inner rims.
      ctx.strokeStyle = isFront ? theme.bevel : 'rgba(255,255,255,0.28)';
      ctx.lineWidth = (isFront ? 2.0 : 1.2) * scale;
      ctx.beginPath();
      ctx.ellipse(cx, cy, outerRx - 1, outerRy - 0.4, 0, a0, a1, false);
      ctx.stroke();
    } else {
      ctx.fillStyle = isFront ? palette.hazardTop : palette.hazardBack;
      ctx.fill();

      ctx.strokeStyle = isFront ? palette.hazardEdge : '#9e2e4a';
      ctx.lineWidth = (isFront ? 1.8 : 1.1) * scale;
      ctx.beginPath();
      ctx.ellipse(cx, cy, outerRx - 0.8, outerRy - 0.3, 0, a0, a1, false);
      ctx.stroke();

      drawHazardMarkings(ctx, cx, cy, innerRx, innerRy, outerRx, outerRy, a0, a1, scale, isFront);
    }
  }

  function drawColumnSpan(ctx, cx, yTop, yBot, colRadius, ringIndex, fever) {
    const top = Math.min(yTop, yBot);
    const height = Math.max(4, Math.abs(yBot - yTop) + 2);
    const left = cx - colRadius;
    const width = colRadius * 2;

    const grad = ctx.createLinearGradient(left, 0, left + width, 0);
    grad.addColorStop(0, '#090d1f');
    grad.addColorStop(0.28, '#1a2748');
    grad.addColorStop(0.46, fever ? '#5c6b99' : '#3d588f');
    grad.addColorStop(0.72, '#141f3a');
    grad.addColorStop(1, '#060914');
    ctx.fillStyle = grad;
    ctx.fillRect(left, top, width, height);

    // Subtle neon spiral helix stripe wrapping down the column span.
    const bandShift = (ringIndex % 2 === 0 ? 0.15 : 0.55);
    const bandY1 = top + height * bandShift;
    const bandY2 = bandY1 + Math.min(8, height * 0.22);
    ctx.fillStyle = fever ? 'rgba(255, 225, 92, 0.36)' : 'rgba(78, 242, 255, 0.22)';
    ctx.beginPath();
    ctx.moveTo(left + 2, bandY1);
    ctx.lineTo(left + width - 2, bandY1 + 7);
    ctx.lineTo(left + width - 2, bandY2 + 7);
    ctx.lineTo(left + 2, bandY2);
    ctx.closePath();
    ctx.fill();
  }

  function drawTowerAndRings(state, api) {
    const { ctx } = api;
    const bounds = layoutBounds(api);
    const fever = isFever(state);
    const cx = config.centerX;

    // Collect visible intact rings sorted deepest-first (bottom-to-top painter order).
    const visible = [];
    for (let i = 0; i < state.rings.length; i++) {
      const ring = state.rings[i];
      if (ring.index < state.activeRing) continue;
      const rel = ring.index - state.cameraDepth;
      if (rel < -0.75 || rel > 5.3) continue;
      visible.push({ ring, rel });
    }
    visible.sort((a, b) => b.rel - a.rel);

    // Bottom continuation of the central helix column fading into the tower depths.
    if (visible.length > 0) {
      const deepestY = depthScreenY(visible[0].ring.index, state, api);
      ctx.save();
      ctx.globalAlpha *= 0.45;
      drawColumnSpan(ctx, cx, deepestY, bounds.height, config.columnRadius * 0.88, visible[0].ring.index + 1, fever);
      ctx.restore();
    }

    for (let v = 0; v < visible.length; v++) {
      const { ring, rel } = visible[v];
      const scale = ringScaleAt(rel);
      const cy = depthScreenY(ring.index, state, api);
      const outerRx = config.outerRadius * scale;
      const outerRy = outerRx * config.tiltRatio;
      const innerRx = config.innerRadius * scale;
      const innerRy = innerRx * config.tiltRatio;
      const colR = config.columnRadius * scale;
      const rimH = 14 * scale;
      const theme = floorThemes[ring.themeIndex];
      const isActive = ring.index === state.activeRing;

      // Subtle bounce depression on active ring when ball bounces off it.
      const bounceOffset = isActive ? state.ringBouncePulse * 3.5 : 0;
      const ringY = cy + bounceOffset;

      // Fade deeper rings gently into the bottom tower horizon.
      const depthAlpha = rel > 4.1 ? clamp(1 - (rel - 4.1) / 1.25, 0, 1) : 1;
      if (depthAlpha <= 0.02) continue;

      const backParts = [];
      const frontParts = [];
      for (let s = 0; s < ring.segments.length; s++) {
        const seg = ring.segments[s];
        const parts = splitArcFrontBack(ring.angle + seg.start, ring.angle + seg.end, seg.kind);
        for (let p = 0; p < parts.length; p++) {
          if (parts[p].isFront) frontParts.push(parts[p]);
          else backParts.push(parts[p]);
        }
      }

      ctx.save();
      ctx.globalAlpha *= depthAlpha;

      // 1. Back half of ring behind central helix column.
      for (let p = 0; p < backParts.length; p++) {
        drawSector(ctx, cx, ringY, innerRx, innerRy, outerRx, outerRy, rimH, backParts[p], theme, scale, fever && isActive);
      }

      // 2. Central neon helix column segment rising from this ring up to the ring above (or top edge).
      const aboveY = v < visible.length - 1
        ? depthScreenY(visible[v + 1].ring.index, state, api) - 4
        : 0;
      drawColumnSpan(ctx, cx, aboveY, ringY + 6, colR, ring.index, fever);

      // 3. Front half of ring wrapping in front of central helix column.
      for (let p = 0; p < frontParts.length; p++) {
        drawSector(ctx, cx, ringY, innerRx, innerRy, outerRx, outerRy, rimH, frontParts[p], theme, scale, fever && isActive);
      }

      // Reversal indicator pulse on active/next reversing rings so reversals are readable.
      if (isActive && ring.reverses) {
        const vx = ringAngularVelocity(ring, state.time);
        const arrowDir = vx >= 0 ? 1 : -1;
        const ax = cx + arrowDir * 32;
        const ay = ringY + outerRy + rimH + 9;
        ctx.fillStyle = 'rgba(255, 224, 120, 0.85)';
        ctx.beginPath();
        ctx.moveTo(ax + arrowDir * 6, ay);
        ctx.lineTo(ax - arrowDir * 4, ay - 3.5);
        ctx.lineTo(ax - arrowDir * 4, ay + 3.5);
        ctx.closePath();
        ctx.fill();
      }

      ctx.restore();
    }
  }

  function drawShocksAndShards(state, api) {
    const { ctx } = api;
    for (let i = 0; i < state.shocks.length; i++) {
      const sk = state.shocks[i];
      if (!sk.on) continue;
      const p = clamp(sk.age / sk.life, 0, 1);
      const y = depthScreenY(sk.depth, state, api);
      const rx = config.outerRadius * (0.92 + p * (sk.maxScale - 0.92));
      const ry = rx * config.tiltRatio;
      ctx.save();
      ctx.globalAlpha = (1 - p) * 0.72;
      ctx.strokeStyle = sk.color;
      ctx.lineWidth = (1 - p) * 3.5 + 1;
      ctx.beginPath();
      ctx.ellipse(config.centerX, y, rx, ry, 0, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }

    if (api?.reduceMotion) return;

    for (let i = 0; i < state.shards.length; i++) {
      const sh = state.shards[i];
      if (!sh.on) continue;
      const alpha = clamp(1 - sh.age / sh.life, 0, 1);
      const sy = depthScreenY(sh.depth, state, api);
      const cosA = Math.cos(sh.angle);
      const sinA = Math.sin(sh.angle);
      const hw = sh.w * 0.5;
      const hh = sh.h * 0.5;

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = sh.rim;
      ctx.beginPath();
      ctx.moveTo(sh.x - hw * cosA + hh * sinA, sy + 4 - hw * sinA - hh * cosA);
      ctx.lineTo(sh.x + hw * cosA + hh * sinA, sy + 4 + hw * sinA - hh * cosA);
      ctx.lineTo(sh.x + hw * cosA - hh * sinA, sy + 4 + hw * sinA + hh * cosA);
      ctx.lineTo(sh.x - hw * cosA - hh * sinA, sy + 4 - hw * sinA + hh * cosA);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = sh.color;
      ctx.beginPath();
      ctx.moveTo(sh.x - hw * cosA + hh * sinA, sy - hw * sinA - hh * cosA);
      ctx.lineTo(sh.x + hw * cosA + hh * sinA, sy + hw * sinA - hh * cosA);
      ctx.lineTo(sh.x + hw * cosA - hh * sinA, sy + hw * sinA + hh * cosA);
      ctx.lineTo(sh.x - hw * cosA - hh * sinA, sy - hw * sinA + hh * cosA);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    for (let i = 0; i < state.sparks.length; i++) {
      const s = state.sparks[i];
      if (!s.on) continue;
      const alpha = clamp(1 - s.age / s.life, 0, 1);
      const sy = depthScreenY(s.depth, state, api);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = s.color;
      ctx.fillRect(s.x - s.size * 0.5, sy - s.size * 0.5, s.size, s.size);
    }
    ctx.globalAlpha = 1;
  }

  function drawBallAndFeedback(state, api) {
    const { ctx } = api;
    const fever = isFever(state);
    const activeCy = depthScreenY(state.activeRing, state, api);
    const activeRel = state.activeRing - state.cameraDepth;
    const activeScale = ringScaleAt(activeRel);
    const midRy = (config.outerRadius + config.innerRadius) * 0.5 * config.tiltRatio * activeScale;
    const targetY = activeCy + midRy + state.ringBouncePulse * 3.5;

    // Contact position sits on top of the front mid-ring arc at theta = PI/2.
    const ballRelCy = depthScreenY(state.ballDepth, state, api);
    const ballMidRy = (config.outerRadius + config.innerRadius) * 0.5 * config.tiltRatio * ringScaleAt(state.ballDepth - state.cameraDepth);
    const ballY = ballRelCy + ballMidRy - config.ballRadius;

    // Contact reticle dot directly under the ball on the active ring so alignment is unmistakable.
    const activeRing = findRing(state, state.activeRing);
    const underSeg = activeRing ? segmentAtAngle(activeRing, config.frontAngle) : null;
    const targetSafe = fever || (underSeg && underSeg.kind === 'safe');
    const reticleColor = state.crashing ? palette.fail : (fever ? palette.feverGold : (targetSafe ? '#dfffff' : palette.hazardEdge));

    ctx.save();
    ctx.globalAlpha = 0.72;
    ctx.strokeStyle = reticleColor;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.ellipse(config.centerX, targetY, 12, 4.5, 0, 0, TAU);
    ctx.stroke();
    ctx.restore();

    // Subtle vertical dive laser beam while holding.
    if (state.held && !state.crashing) {
      ctx.save();
      ctx.globalAlpha = fever ? 0.55 : 0.34;
      ctx.strokeStyle = fever ? palette.feverGold : palette.color;
      ctx.lineWidth = fever ? 5 : 3;
      ctx.beginPath();
      ctx.moveTo(config.centerX, ballY);
      ctx.lineTo(config.centerX, targetY);
      ctx.stroke();
      ctx.restore();
    }

    // Build chronological trail points in current viewport coordinates.
    const trailPts = [];
    for (let i = 0; i < state.trail.length; i++) {
      const idx = (state.trailHead + i) % state.trail.length;
      const slot = state.trail[idx];
      if (!slot.active) continue;
      const slotRel = slot.depth - state.cameraDepth;
      const slotRy = (config.outerRadius + config.innerRadius) * 0.5 * config.tiltRatio * ringScaleAt(slotRel);
      trailPts.push({ x: slot.x, y: depthScreenY(slot.depth, state, api) + slotRy - config.ballRadius });
    }
    trailPts.push({ x: config.centerX, y: ballY });

    const trailColor = resolveTrailColor(api, fever);
    if (trailPts.length >= 2) {
      if (typeof api?.trail === 'function') {
        api.trail(trailPts, fever ? palette.feverGold : (api?.cosmetic?.trail || trailColor), fever ? 8 : 5.5);
      } else if (!api?.reduceMotion) {
        ctx.save();
        ctx.lineCap = 'round';
        for (let i = 1; i < trailPts.length; i++) {
          const frac = i / (trailPts.length - 1);
          ctx.globalAlpha = frac * 0.58;
          ctx.strokeStyle = trailColor;
          ctx.lineWidth = 1.5 + frac * (fever ? 6.5 : 4.5);
          ctx.beginPath();
          ctx.moveTo(trailPts[i - 1].x, trailPts[i - 1].y);
          ctx.lineTo(trailPts[i].x, trailPts[i].y);
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    // Glow halo around ball (uses api.glow, zero shadowBlur).
    const glowColor = state.crashing ? palette.fail : (fever ? palette.feverGold : trailColor);
    drawGlow(api, config.centerX, ballY, fever ? 38 : 26, glowColor, 0.36);
    if (fever) {
      drawGlow(api, config.centerX, ballY, 22, palette.feverCyan, 0.34);
    }

    // Overdrive speed streaks during Fever Smash.
    if (fever && !api?.reduceMotion) {
      const bounds = layoutBounds(api);
      ctx.save();
      ctx.strokeStyle = palette.feverGold;
      ctx.lineWidth = 2;
      ctx.globalAlpha = 0.42;
      for (let i = 0; i < 6; i++) {
        const lx = i < 3 ? 46 + i * 9 : 314 - (i - 3) * 9;
        const phase = ((state.time * 420 + i * 73) % (bounds.span * 0.7));
        const ly = bounds.stageBottom - phase;
        ctx.beginPath();
        ctx.moveTo(lx, ly);
        ctx.lineTo(lx, ly - 32);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 4-pip streak / Fever countdown arc around ball.
    const totalPips = config.feverTriggerStreak;
    const filledPips = fever ? state.feverRingsLeft : state.holdStreak;
    if (filledPips > 0 && !state.crashing) {
      const pipRadius = config.ballRadius + 7.5;
      for (let p = 0; p < totalPips; p++) {
        const aStart = -Math.PI * 0.85 + p * 0.44;
        const aEnd = aStart + 0.34;
        ctx.strokeStyle = p < filledPips
          ? (fever ? palette.feverGold : palette.feverCyan)
          : 'rgba(255, 255, 255, 0.2)';
        ctx.lineWidth = 2.6;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(config.centerX, ballY, pipRadius, aStart, aEnd);
        ctx.stroke();
      }
    }

    // Squash & stretch sphere body.
    const r = config.ballRadius;
    const stretch = state.held && !state.crashing ? 0.16 : 0;
    const rx = r * (1 + state.squash * 0.28 - stretch * 0.65);
    const ry = r * (1 - state.squash * 0.22 + stretch);

    ctx.save();
    ctx.translate(config.centerX, ballY);
    ctx.scale(rx / r, ry / r);

    const sphereGrad = ctx.createRadialGradient(-r * 0.32, -r * 0.38, r * 0.1, 0, 0, r);
    if (state.crashing) {
      sphereGrad.addColorStop(0, '#fff4f6');
      sphereGrad.addColorStop(0.45, palette.fail);
      sphereGrad.addColorStop(1, '#7a1228');
    } else if (fever) {
      sphereGrad.addColorStop(0, '#ffffff');
      sphereGrad.addColorStop(0.45, palette.feverGold);
      sphereGrad.addColorStop(1, '#d96f16');
    } else {
      sphereGrad.addColorStop(0, '#ffffff');
      sphereGrad.addColorStop(0.45, palette.color);
      sphereGrad.addColorStop(1, '#106285');
    }

    ctx.fillStyle = sphereGrad;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.fill();

    ctx.strokeStyle = state.crashing ? '#ffd4dc' : (fever ? '#fff6c2' : '#d6fcff');
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Specular lens glint.
    ctx.fillStyle = 'rgba(255, 255, 255, 0.82)';
    ctx.beginPath();
    ctx.ellipse(-r * 0.3, -r * 0.36, r * 0.24, r * 0.12, -0.45, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  function draw(state, api) {
    const { ctx } = api;
    if (api.layer) {
      api.layer('bg', paintBackdrop);
    } else {
      paintBackdrop(ctx, api);
    }

    drawTowerAndRings(state, api);
    drawShocksAndShards(state, api);
    drawBallAndFeedback(state, api);
  }

  function capturesDrag(from, api) {
    if (!from) return false;
    const { height, safeTop, safeBottom } = layoutBounds(api);
    return from.x >= 23 && from.x <= 337 && from.y >= safeTop && from.y <= height - safeBottom;
  }

  function summary(state) {
    const ringsText = state.ringsSmashed + (state.ringsSmashed === 1 ? ' ring' : ' rings');
    const streakText = '×' + Math.max(1, state.bestStreak) + ' streak';
    return state.feverIgnitions > 0
      ? ringsText + ' · ' + streakText + ' · ' + state.feverIgnitions + ' fever'
      : ringsText + ' · ' + streakText;
  }

  registerGame({
    id: 'helix-smash',
    title: 'Helix Smash',
    genre: 'SKILL',
    hint: 'Hold to smash down through glowing segments. Release over dark hazard zones!',
    color: palette.color,
    dark: palette.dark,
    surface: palette.surface,
    ink: palette.ink,
    seconds: config.seconds,
    gesture: 'drag',
    tracksDrag: true,
    capturesDrag,
    config,
    create,
    update,
    input,
    draw,
    preview,
    summary,
  });
})();
