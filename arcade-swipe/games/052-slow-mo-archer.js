(() => {
  'use strict';

  const TAU = Math.PI * 2;
  const STEP_DT = 1 / 60;

  const config = Object.freeze({
    seconds: 26,
    width: 360,
    canonicalHeight: 520,
    edgeMargin: 23,
    bowX: 64,
    bowY: 390,
    arrowTipOffset: 16,
    minPull: 14,
    maxPull: 138,
    minForwardDx: 6,
    minSpeed: 240,
    maxSpeed: 720,
    gravity: 380,
    bullseyeRadius: 9.5,
    outerRadius: 26,
    shieldRadius: 34,
    shieldThickness: 4,
    slowRadius: 74,
    slowCadence: 3,
    startArrows: 12,
    bullseyePoints: 50,
    outerPoints: 20,
    resolveSteps: 10,
    outerResolveSteps: 8,
    outResolveSteps: 10,
    trailLimit: 14,
    sparkPoolSize: 36,
    previewSteps: 12,
    previewStride: 2,
    maxArrowSteps: 360,
  });

  const palette = Object.freeze({
    color: '#63f3ff',
    dark: '#090a1a',
    surface: 'linear-gradient(160deg, #070816, #0d1026, #18102d)',
    ink: '#eefcff',
    cyan: '#63f3ff',
    cyanBright: '#c7fcff',
    violet: '#b47cff',
    violetBright: '#e8d4ff',
    gold: '#ffd466',
    magenta: '#ff4f93',
    fail: '#ff5b7a',
    shieldEdge: '#ff96aa',
    muted: '#b4c2e6',
    hull: '#111730',
  });

  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const lerp = (a, b, t) => a + (b - a) * t;

  function normAngle(angle) {
    const wrapped = angle % TAU;
    return wrapped < 0 ? wrapped + TAU : wrapped;
  }

  function angleDiff(a, b) {
    let diff = (a - b) % TAU;
    if (diff <= -Math.PI) diff += TAU;
    else if (diff > Math.PI) diff -= TAU;
    return Math.abs(diff);
  }

  function safeBounds(api) {
    const height = api?.height ?? api?.h ?? 720;
    const top = api?.safe?.top ?? 88;
    const bottom = api?.safe?.bottom ?? 56;
    const span = Math.max(240, height - top - bottom);
    return { height, top, bottom, span };
  }

  function screenY(cy, api) {
    const { top, span } = safeBounds(api);
    return top + (cy / config.canonicalHeight) * span;
  }

  function canonY(py, api) {
    const { top, span } = safeBounds(api);
    return Math.round((py - top) / span * config.canonicalHeight * 65536) / 65536;
  }

  function capturesDrag(from, api) {
    if (!from) return false;
    const { height, top, bottom } = safeBounds(api);
    return from.x >= config.edgeMargin &&
      from.x <= config.width - config.edgeMargin &&
      from.y >= top &&
      from.y <= height - bottom;
  }

  function computeAim(from, to, api) {
    if (!from || !to) return null;
    const dx = from.x - to.x;
    const dy = canonY(from.y, api) - canonY(to.y, api);
    const pullDist = Math.hypot(dx, dy);
    if (!Number.isFinite(pullDist) || pullDist < config.minPull || dx <= config.minForwardDx) {
      return null;
    }
    const pullRatio = clamp((pullDist - config.minPull) / (config.maxPull - config.minPull), 0, 1);
    const speed = lerp(config.minSpeed, config.maxSpeed, pullRatio);
    const nx = dx / pullDist;
    const ny = dy / pullDist;
    return {
      nx,
      ny,
      vx: nx * speed,
      vy: ny * speed,
      speed,
      pullRatio,
      angle: Math.atan2(ny, nx),
    };
  }

  function isAiming(state, api) {
    return state.phase === 'play' &&
      !state.arrow.active &&
      state.arrows > 0 &&
      Boolean(api?.dragOrigin && api?.dragPoint && capturesDrag(api.dragOrigin, api));
  }

  function isArrowNearTarget(state) {
    if (!state.arrow.active) return false;
    const dx = state.arrow.x - state.target.x;
    const dy = state.arrow.y - state.target.y;
    return dx * dx + dy * dy < config.slowRadius * config.slowRadius;
  }

  function computeTargetY(target) {
    if (!target.bobAmp) return target.baseY;
    return clamp(target.baseY + Math.sin(target.phase) * target.bobAmp, 76, 342);
  }

  function isAngleInShield(angle, target) {
    for (let i = 0; i < target.shieldCount; i++) {
      const center = target.shieldAngle + (i === 1 ? Math.PI : 0);
      if (angleDiff(angle, center) <= target.shieldHalfArc) return true;
    }
    return false;
  }

  function spawnTarget(state, random, difficulty = 0.35) {
    const wave = state.wave;
    const diff = clamp(difficulty, 0, 1);
    let baseX;
    let baseY;
    let bobAmp = 0;
    let bobFreq = 0;
    let shieldCount = 0;
    let shieldHalfArc = 0;
    let shieldSpeed = 0;
    let wind = 0;

    if (wave === 1) {
      baseX = 220 + random() * 54;
      baseY = 165 + random() * 105;
    } else if (wave === 2) {
      baseX = 214 + random() * 76;
      baseY = 135 + random() * 155;
      bobAmp = 24 + random() * 12;
      bobFreq = 1.65 + random() * 0.45 + diff * 0.35;
    } else if (wave === 3) {
      baseX = 208 + random() * 88;
      baseY = 128 + random() * 164;
      bobAmp = 28 + random() * 16;
      bobFreq = 1.85 + random() * 0.50 + diff * 0.40;
      shieldCount = 1;
      shieldHalfArc = 0.56;
      shieldSpeed = (random() < 0.5 ? 1 : -1) * (1.45 + diff * 0.35);
      wind = (random() < 0.5 ? 1 : -1) * (28 + random() * 18);
    } else if (wave === 4) {
      baseX = 205 + random() * 94;
      baseY = 118 + random() * 176;
      bobAmp = 32 + random() * 18;
      bobFreq = 2.0 + random() * 0.55 + diff * 0.45;
      shieldCount = 1;
      shieldHalfArc = 0.64;
      shieldSpeed = (random() < 0.5 ? 1 : -1) * (1.75 + diff * 0.45);
      wind = (random() < 0.5 ? 1 : -1) * (46 + random() * 24);
    } else {
      const ramp = clamp((wave - 5) / 6, 0, 1);
      baseX = 204 + random() * 96;
      baseY = 115 + random() * 180;
      bobAmp = lerp(34, 48, ramp) + random() * 12;
      bobFreq = lerp(2.1, 2.75, ramp) + random() * 0.45 + diff * 0.45;
      shieldCount = 2;
      shieldHalfArc = lerp(0.45, 0.54, ramp);
      shieldSpeed = (random() < 0.5 ? 1 : -1) * (lerp(1.65, 2.35, ramp) + diff * 0.45);
      wind = (random() < 0.5 ? 1 : -1) * lerp(58, 92, ramp) * (0.8 + random() * 0.4);
    }

    baseY = clamp(baseY, 76 + bobAmp, 342 - bobAmp);
    const phase = random() * TAU;
    const shieldAngle = random() * TAU;

    state.wind = wind;
    state.target.baseX = baseX;
    state.target.baseY = baseY;
    state.target.x = baseX;
    state.target.bobAmp = bobAmp;
    state.target.bobFreq = bobFreq;
    state.target.phase = phase;
    state.target.y = computeTargetY(state.target);
    state.target.shieldCount = shieldCount;
    state.target.shieldAngle = shieldAngle;
    state.target.shieldHalfArc = shieldHalfArc;
    state.target.shieldSpeed = shieldSpeed;
    state.target.hitFlash = 0;
  }

  function resetTrail(state, x, y) {
    for (let i = 0; i < state.trail.length; i++) {
      state.trail[i].x = x;
      state.trail[i].y = y;
      state.trail[i].active = i === 0;
    }
    state.trailHead = 1 % state.trail.length;
  }

  function pushTrail(state, x, y) {
    const slot = state.trail[state.trailHead];
    slot.x = x;
    slot.y = y;
    slot.active = true;
    state.trailHead = (state.trailHead + 1) % state.trail.length;
  }

  function spawnSparkBurst(state, x, y, count, color, speedScale = 1) {
    for (let i = 0; i < count; i++) {
      const slot = state.sparks[state.sparkCursor];
      state.sparkCursor = (state.sparkCursor + 1) % state.sparks.length;
      const angle = state.sparkCursor * 2.399963 + i * 0.41;
      const speed = (75 + (state.sparkCursor % 8) * 22) * speedScale;
      slot.on = true;
      slot.x = x;
      slot.y = y;
      slot.vx = Math.cos(angle) * speed;
      slot.vy = Math.sin(angle) * speed;
      slot.age = 0;
      slot.life = 0.28 + (state.sparkCursor % 4) * 0.06;
      slot.size = 2 + (state.sparkCursor % 3);
      slot.color = color;
    }
  }

  function resolveShieldHit(state, api, hx, hy) {
    const target = state.target;
    const nx = (hx - target.x) / (Math.hypot(hx - target.x, hy - target.y) || 1);
    const ny = (hy - target.y) / (Math.hypot(hx - target.x, hy - target.y) || 1);
    const dot = state.arrow.vx * nx + state.arrow.vy * ny;
    const rvx = (state.arrow.vx - 2 * dot * nx) * 0.45;
    const rvy = (state.arrow.vy - 2 * dot * ny) * 0.45 - 35;

    state.arrow.active = false;
    state.slowMo = false;
    state.slowGate = 0;
    state.combo = 0;
    state.deflects++;

    state.deflect.active = true;
    state.deflect.x = hx;
    state.deflect.y = hy;
    state.deflect.vx = rvx;
    state.deflect.vy = rvy;
    state.deflect.angle = Math.atan2(state.arrow.vy, state.arrow.vx);
    state.deflect.vr = rvx >= 0 ? 14 : -14;
    state.deflect.age = 0;
    state.deflect.life = 0.34;

    const sx = clamp(hx, 34, 326);
    const sy = screenY(hy, api);
    if (!api?.reduceMotion) {
      spawnSparkBurst(state, hx, hy, 12, palette.fail, 1.15);
    }
    api?.hitStop?.(3);
    api?.effect?.('fail', sx, sy);
    api?.pop?.('SHIELD!', sx, Math.max(safeBounds(api).top + 18, sy - 16), palette.fail);

    if (state.arrows <= 0) {
      state.phase = 'out';
      state.resolveTimer = config.outResolveSteps;
    }
  }

  function resolveTargetHit(state, api, hx, hy, isBullseye) {
    state.arrow.active = false;
    state.slowMo = false;
    state.slowGate = 0;
    state.combo++;
    state.maxCombo = Math.max(state.maxCombo, state.combo);
    state.hits++;

    const sx = clamp(hx, 34, 326);
    const sy = screenY(hy, api);
    const safeTop = safeBounds(api).top;

    if (isBullseye) {
      const pts = config.bullseyePoints * state.combo;
      state.score += pts;
      state.bullseyes++;
      state.arrows++;
      state.target.hitFlash = 8;
      state.phase = 'resolve';
      state.resolveTimer = config.resolveSteps;
      state.resolveKind = 'bullseye';

      if (!api?.reduceMotion) {
        spawnSparkBurst(state, hx, hy, 16, palette.gold, 1.3);
        spawnSparkBurst(state, hx, hy, 8, palette.cyan, 1.0);
      }
      api?.hitStop?.(4);
      api?.effect?.('combo', sx, sy, 1 + Math.min(0.45, (state.combo - 1) * 0.08));
      api?.pop?.('BULLSEYE!', sx, Math.max(safeTop + 18, sy - 22), palette.gold);
      api?.pop?.('+' + pts + ' +1', sx, Math.max(safeTop + 38, sy + 4), palette.cyan);
    } else {
      const pts = config.outerPoints * state.combo;
      state.score += pts;
      state.outerHits++;
      state.target.hitFlash = 6;
      state.phase = 'resolve';
      state.resolveTimer = config.outerResolveSteps;
      state.resolveKind = 'outer';

      if (!api?.reduceMotion) {
        spawnSparkBurst(state, hx, hy, 10, palette.cyan, 1.0);
      }
      api?.hitStop?.(2);
      api?.effect?.('perfect', sx, sy, 1 + Math.min(0.40, (state.combo - 1) * 0.07));
      api?.pop?.('+' + pts, sx, Math.max(safeTop + 18, sy - 16), palette.cyan);
    }
  }

  function findShieldIntersection(x0, y0, dx, dy, len2, target, closestDist, tClosest) {
    if (target.shieldCount <= 0 || len2 <= 0) return null;
    const tx = target.x;
    const ty = target.y;
    const fx = x0 - tx;
    const fy = y0 - ty;
    const r = config.shieldRadius;
    const b = 2 * (fx * dx + fy * dy);
    const c = fx * fx + fy * fy - r * r;
    const disc = b * b - 4 * len2 * c;
    const candidates = [];

    if (disc >= 0) {
      const sqrtD = Math.sqrt(disc);
      const t1 = (-b - sqrtD) / (2 * len2);
      const t2 = (-b + sqrtD) / (2 * len2);
      if (t1 >= 0 && t1 <= 1) candidates.push(t1);
      if (t2 >= 0 && t2 <= 1 && Math.abs(t2 - t1) > 1e-6) candidates.push(t2);
    }
    if (Math.abs(closestDist - r) <= config.shieldThickness) {
      candidates.push(tClosest);
    }

    candidates.sort((u, v) => u - v);
    for (let i = 0; i < candidates.length; i++) {
      const t = candidates[i];
      if (t > tClosest && closestDist <= config.outerRadius) continue;
      const hx = x0 + dx * t;
      const hy = y0 + dy * t;
      const angle = Math.atan2(hy - ty, hx - tx);
      if (isAngleInShield(angle, target)) {
        return { t, x: hx, y: hy };
      }
    }
    return null;
  }

  function stepArrowAndResolve(state, api, x0, y0, x1, y1) {
    const target = state.target;
    const tx = target.x;
    const ty = target.y;
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len2 = dx * dx + dy * dy;
    const tClosest = len2 > 0 ? clamp(((tx - x0) * dx + (ty - y0) * dy) / len2, 0, 1) : 0;
    const cx = x0 + dx * tClosest;
    const cy = y0 + dy * tClosest;
    const closestDist = Math.hypot(cx - tx, cy - ty);

    const shieldHit = findShieldIntersection(x0, y0, dx, dy, len2, target, closestDist, tClosest);
    if (shieldHit) {
      resolveShieldHit(state, api, shieldHit.x, shieldHit.y);
      return true;
    }

    const dist1 = Math.hypot(x1 - tx, y1 - ty);
    const nextX = x1 + state.arrow.vx * STEP_DT;
    const nextY = y1 + state.arrow.vy * STEP_DT;
    const distNext = Math.hypot(nextX - tx, nextY - ty);
    const willRecede = distNext >= dist1;

    if (closestDist <= config.outerRadius && (tClosest < 1 || willRecede)) {
      resolveTargetHit(state, api, cx, cy, closestDist <= config.bullseyeRadius);
      return true;
    }

    return false;
  }

  function handleMiss(state, api) {
    const ax = clamp(state.arrow.x, 36, 324);
    const ay = clamp(state.arrow.y, 28, config.canonicalHeight - 28);
    state.arrow.active = false;
    state.slowMo = false;
    state.slowGate = 0;
    state.combo = 0;
    state.misses++;

    const sy = screenY(ay, api);
    api?.pop?.('MISS', ax, sy, palette.muted);
    if (state.arrows <= 0) {
      api?.effect?.('fail', config.bowX, screenY(config.bowY, api));
      state.phase = 'out';
      state.resolveTimer = config.outResolveSteps;
    }
  }

  function create(random) {
    const state = {
      time: 0,
      score: 0,
      simTick: 0,
      physicsStep: 0,
      wave: 1,
      arrows: config.startArrows,
      combo: 0,
      maxCombo: 0,
      hits: 0,
      bullseyes: 0,
      outerHits: 0,
      deflects: 0,
      misses: 0,
      shotsFired: 0,
      wind: 0,
      bowAngle: -0.45,
      slowMo: false,
      slowGate: 0,
      phase: 'play',
      resolveTimer: 0,
      resolveKind: '',
      target: {
        baseX: 250,
        baseY: 205,
        x: 250,
        y: 205,
        bobAmp: 0,
        bobFreq: 0,
        phase: 0,
        shieldCount: 0,
        shieldAngle: 0,
        shieldHalfArc: 0,
        shieldSpeed: 0,
        hitFlash: 0,
      },
      arrow: {
        active: false,
        x: config.bowX,
        y: config.bowY,
        vx: 0,
        vy: 0,
        age: 0,
      },
      deflect: {
        active: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        angle: 0,
        vr: 0,
        age: 0,
        life: 0.34,
      },
      trail: Array.from({ length: config.trailLimit }, () => ({ x: 0, y: 0, active: false })),
      trailHead: 0,
      sparks: Array.from({ length: config.sparkPoolSize }, () => ({
        on: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        age: 0,
        life: 0.3,
        size: 2,
        color: palette.cyan,
      })),
      sparkCursor: 0,
    };
    spawnTarget(state, random, 0.35);
    return state;
  }

  function update(state, api) {
    state.simTick++;

    for (let i = 0; i < state.sparks.length; i++) {
      const s = state.sparks[i];
      if (!s.on) continue;
      s.age += STEP_DT;
      if (s.age >= s.life) {
        s.on = false;
        continue;
      }
      s.x += s.vx * STEP_DT;
      s.y += s.vy * STEP_DT;
      s.vy += 190 * STEP_DT;
    }

    if (state.deflect.active) {
      state.deflect.age += STEP_DT;
      if (state.deflect.age >= state.deflect.life) {
        state.deflect.active = false;
      } else {
        state.deflect.x += state.deflect.vx * STEP_DT;
        state.deflect.y += state.deflect.vy * STEP_DT;
        state.deflect.vy += 420 * STEP_DT;
        state.deflect.angle += state.deflect.vr * STEP_DT;
      }
    }

    if (state.target.hitFlash > 0) {
      state.target.hitFlash--;
    }

    if (state.phase === 'resolve') {
      if (state.resolveTimer > 0) state.resolveTimer--;
      if (state.resolveTimer <= 0) {
        if (state.arrows <= 0) {
          state.phase = 'out';
          api?.finish?.();
          return;
        }
        state.wave++;
        spawnTarget(state, api.random, api?.difficulty ?? 0.35);
        state.phase = 'play';
      }
      return;
    }

    if (state.phase === 'out') {
      if (state.resolveTimer > 0) {
        state.resolveTimer--;
        if (state.resolveTimer <= 0) api?.finish?.();
      }
      return;
    }

    const aiming = isAiming(state, api);
    if (aiming) {
      const aim = computeAim(api.dragOrigin, api.dragPoint, api);
      if (aim) state.bowAngle = aim.angle;
    }

    const arrowNear = isArrowNearTarget(state);
    const slowActive = aiming || arrowNear;

    let advanceWorld = true;
    if (slowActive) {
      if (!state.slowMo) {
        state.slowMo = true;
        state.slowGate = 0;
      }
      state.slowGate = (state.slowGate + 1) % config.slowCadence;
      advanceWorld = state.slowGate === 0;
    } else {
      state.slowMo = false;
      state.slowGate = 0;
    }

    if (advanceWorld) {
      state.physicsStep++;
      const target = state.target;
      target.phase += STEP_DT * target.bobFreq;
      target.y = computeTargetY(target);
      if (target.shieldCount > 0) {
        target.shieldAngle = normAngle(target.shieldAngle + STEP_DT * target.shieldSpeed);
      }

      if (state.arrow.active) {
        const arrow = state.arrow;
        const prevX = arrow.x;
        const prevY = arrow.y;
        arrow.vx += state.wind * STEP_DT;
        arrow.vy += config.gravity * STEP_DT;
        arrow.x += arrow.vx * STEP_DT;
        arrow.y += arrow.vy * STEP_DT;
        arrow.age++;
        pushTrail(state, arrow.x, arrow.y);

        const resolved = stepArrowAndResolve(state, api, prevX, prevY, arrow.x, arrow.y);
        if (!resolved) {
          const outOfBounds = arrow.x > config.width + 18 ||
            arrow.x < -24 ||
            arrow.y > config.canonicalHeight + 24 ||
            arrow.y < -80 ||
            arrow.age >= config.maxArrowSteps;
          if (outOfBounds) {
            handleMiss(state, api);
          }
        }
      }
    }

    if (state.phase === 'play') {
      const nowSlow = isAiming(state, api) || isArrowNearTarget(state);
      if (nowSlow && !state.slowMo) {
        state.slowMo = true;
        state.slowGate = 0;
      } else if (!nowSlow) {
        state.slowMo = false;
        state.slowGate = 0;
      }
    }
  }

  function input(state, from, to, api) {
    if (state.phase !== 'play' || state.arrow.active || state.arrows <= 0) return;
    if (!capturesDrag(from, api)) return;
    const aim = computeAim(from, to, api);
    if (!aim) return;

    state.arrows--;
    state.shotsFired++;
    state.bowAngle = aim.angle;

    const startX = config.bowX + aim.nx * config.arrowTipOffset;
    const startY = config.bowY + aim.ny * config.arrowTipOffset;
    state.arrow.active = true;
    state.arrow.x = startX;
    state.arrow.y = startY;
    state.arrow.vx = aim.vx;
    state.arrow.vy = aim.vy;
    state.arrow.age = 0;
    resetTrail(state, startX, startY);

    state.slowMo = isArrowNearTarget(state);
    state.slowGate = 0;

    api?.effect?.('hit', config.bowX, screenY(config.bowY, api), 1.06);
  }

  function preview(state) {
    state.wave = 3;
    state.arrows = 9;
    state.combo = 3;
    state.maxCombo = 3;
    state.hits = 2;
    state.bullseyes = 2;
    state.score = 150;
    state.wind = 32;
    state.phase = 'play';
    state.simTick = 18;
    state.physicsStep = 42;
    state.slowMo = true;
    state.slowGate = 1;
    state.bowAngle = -0.58;

    state.target.baseX = 264;
    state.target.baseY = 198;
    state.target.x = 264;
    state.target.y = 192;
    state.target.bobAmp = 28;
    state.target.bobFreq = 1.9;
    state.target.phase = 0.25;
    state.target.shieldCount = 1;
    state.target.shieldAngle = 2.05;
    state.target.shieldHalfArc = 0.56;
    state.target.shieldSpeed = 1.5;
    state.target.hitFlash = 0;

    const ax = 224;
    const ay = 204;
    state.arrow.active = true;
    state.arrow.x = ax;
    state.arrow.y = ay;
    state.arrow.vx = 415;
    state.arrow.vy = -126;
    state.arrow.age = 24;

    for (let i = 0; i < state.trail.length; i++) {
      const back = (state.trail.length - 1 - i) * 0.022;
      state.trail[i].x = ax - 415 * back;
      state.trail[i].y = ay + 126 * back + 0.5 * config.gravity * back * back;
      state.trail[i].active = true;
    }
    state.trailHead = 0;
  }

  function makeGlowSprite(colorInner, colorOuter) {
    if (typeof document === 'undefined') return null;
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const gctx = canvas.getContext('2d');
    const grad = gctx.createRadialGradient(32, 32, 2, 32, 32, 32);
    grad.addColorStop(0, colorInner);
    grad.addColorStop(0.45, colorOuter);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    gctx.fillStyle = grad;
    gctx.fillRect(0, 0, 64, 64);
    return canvas;
  }

  function drawGlow(api, x, y, radius, key, inner, outer, color) {
    if (typeof api.glow === 'function') {
      api.glow(x, y, radius, color);
      return;
    }
    const sprite = api.cacheCanvas?.(key, () => makeGlowSprite(inner, outer));
    if (sprite) {
      api.ctx.drawImage(sprite, x - radius, y - radius, radius * 2, radius * 2);
      return;
    }
    api.circle?.(x, y, radius * 0.72, outer);
  }

  function paintBackdrop(bgCtx, bgApi) {
    const { height, top, bottom } = safeBounds(bgApi);
    const bg = bgCtx.createLinearGradient(0, 0, 0, height);
    bg.addColorStop(0, '#060713');
    bg.addColorStop(0.38, '#0b0e24');
    bg.addColorStop(0.75, '#16102d');
    bg.addColorStop(1, '#090a1a');
    bgCtx.fillStyle = bg;
    bgCtx.fillRect(0, 0, config.width, height);

    for (let i = 0; i < 42; i++) {
      const sx = (i * 83 + 17) % config.width;
      const sy = (i * 113 + 29) % Math.max(120, height - 110);
      const r = i % 6 === 0 ? 1.4 : 0.8;
      bgCtx.fillStyle = i % 4 === 0 ? '#9ef7ff52' : '#d6c6ff38';
      bgCtx.fillRect(sx, sy, r * 2, r * 2);
    }

    const horizonY = height - bottom - 76;
    const mist = bgCtx.createLinearGradient(0, horizonY - 40, 0, horizonY + 80);
    mist.addColorStop(0, 'rgba(99, 243, 255, 0)');
    mist.addColorStop(0.5, 'rgba(180, 124, 255, 0.09)');
    mist.addColorStop(1, 'rgba(9, 10, 26, 0)');
    bgCtx.fillStyle = mist;
    bgCtx.fillRect(0, horizonY - 40, config.width, 120);

    // Distant cyber-dojo shrine/torii & pagoda roofs.
    bgCtx.fillStyle = '#0d1128';
    bgCtx.fillRect(0, horizonY + 26, config.width, height - (horizonY + 26));
    // Torii silhouette on right horizon
    bgCtx.fillStyle = '#121633';
    bgCtx.fillRect(242, horizonY - 10, 7, 42);
    bgCtx.fillRect(298, horizonY - 10, 7, 42);
    bgCtx.fillRect(232, horizonY - 14, 83, 6);
    bgCtx.fillRect(237, horizonY - 2, 73, 4);
    bgCtx.fillStyle = '#ff6b9226';
    bgCtx.fillRect(234, horizonY - 14, 79, 1.5);

    // Faint range grid and concentric range arcs.
    bgCtx.strokeStyle = 'rgba(99, 243, 255, 0.05)';
    bgCtx.lineWidth = 1;
    bgCtx.beginPath();
    for (let x = 36; x < config.width; x += 36) {
      bgCtx.moveTo(x, top);
      bgCtx.lineTo(x, height - bottom);
    }
    for (let y = top; y <= height - bottom; y += 44) {
      bgCtx.moveTo(23, y);
      bgCtx.lineTo(config.width - 23, y);
    }
    bgCtx.stroke();

    const bx = config.bowX;
    const by = screenY(config.bowY, bgApi);
    bgCtx.strokeStyle = 'rgba(99, 243, 255, 0.06)';
    for (const r of [120, 200, 280]) {
      bgCtx.beginPath();
      bgCtx.arc(bx, by, r, -Math.PI * 0.45, 0.25);
      bgCtx.stroke();
    }

    // Archer dojo plinth
    const py = screenY(config.bowY + 30, bgApi);
    bgCtx.fillStyle = '#141a38';
    bgCtx.fillRect(28, py, 74, 8);
    bgCtx.fillStyle = '#0d1228';
    bgCtx.fillRect(24, py + 8, 82, 10);
    bgCtx.fillStyle = 'rgba(99, 243, 255, 0.35)';
    bgCtx.fillRect(28, py, 74, 1.5);
  }

  function drawSlowMoField(state, api) {
    if (!state.slowMo || api.reduceMotion) return;
    const { ctx } = api;
    const { height } = safeBounds(api);
    const pulse = 0.5 + 0.5 * Math.sin(state.simTick * 0.16);
    const alpha = 0.08 + pulse * 0.05;

    ctx.fillStyle = `rgba(99, 243, 255, ${alpha.toFixed(3)})`;
    ctx.fillRect(0, 0, 5, height);
    ctx.fillRect(config.width - 5, 0, 5, height);
    ctx.fillStyle = `rgba(180, 124, 255, ${(alpha * 0.85).toFixed(3)})`;
    ctx.fillRect(5, 0, 3, height);
    ctx.fillRect(config.width - 8, 0, 3, height);
  }

  function drawWindStreaks(state, api) {
    if (api.reduceMotion || Math.abs(state.wind) < 1) return;
    const { ctx } = api;
    const dir = state.wind > 0 ? 1 : -1;
    const speedNorm = clamp(Math.abs(state.wind) / 90, 0.25, 1);
    const shift = state.physicsStep * state.wind * 0.065;

    ctx.strokeStyle = `rgba(199, 252, 255, ${(0.12 + 0.14 * speedNorm).toFixed(2)})`;
    ctx.lineWidth = 1.3;
    ctx.lineCap = 'round';
    for (let i = 0; i < 6; i++) {
      const baseX = ((i * 71 + 30 + shift) % 310 + 310) % 310 + 25;
      const sy = screenY(76 + i * 52, api);
      const len = 14 + speedNorm * 16;
      ctx.beginPath();
      ctx.moveTo(baseX, sy);
      ctx.lineTo(baseX + dir * len, sy);
      ctx.stroke();
    }
  }

  function drawTarget(state, api) {
    const { ctx } = api;
    const target = state.target;
    const tx = target.x;
    const ty = screenY(target.y, api);

    // Slow-motion proximity boundary halo
    ctx.save();
    ctx.setLineDash([4, 6]);
    ctx.strokeStyle = state.slowMo && isArrowNearTarget(state)
      ? 'rgba(180, 124, 255, 0.42)'
      : 'rgba(99, 243, 255, 0.13)';
    ctx.lineWidth = state.slowMo && isArrowNearTarget(state) ? 1.6 : 1;
    ctx.beginPath();
    ctx.arc(tx, ty, config.slowRadius, 0, TAU);
    ctx.stroke();
    ctx.restore();

    const flash = target.hitFlash > 0;
    drawGlow(
      api,
      tx,
      ty,
      flash ? 38 : 28,
      flash ? 'glow-cyan' : 'glow-gold',
      flash ? 'rgba(199,252,255,0.85)' : 'rgba(255,212,102,0.72)',
      flash ? 'rgba(99,243,255,0.2)' : 'rgba(255,79,147,0.18)',
      flash ? palette.cyan : palette.gold
    );

    // Outer target disc & ring
    ctx.beginPath();
    ctx.arc(tx, ty, config.outerRadius, 0, TAU);
    ctx.fillStyle = flash ? '#223b5e' : '#121936';
    ctx.fill();
    ctx.lineWidth = 2.6;
    ctx.strokeStyle = palette.cyan;
    ctx.stroke();

    // Mid scoring ring
    ctx.beginPath();
    ctx.arc(tx, ty, 17.5, 0, TAU);
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = 'rgba(199, 252, 255, 0.48)';
    ctx.stroke();

    // Inner bullseye ring + glowing core
    ctx.beginPath();
    ctx.arc(tx, ty, config.bullseyeRadius, 0, TAU);
    ctx.fillStyle = flash ? '#ffffff' : palette.magenta;
    ctx.fill();
    ctx.lineWidth = 1.8;
    ctx.strokeStyle = palette.gold;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(tx, ty, 4, 0, TAU);
    ctx.fillStyle = '#fff9de';
    ctx.fill();

    // Non-hue reticle ticks for clear accessibility
    ctx.strokeStyle = '#fff9deaa';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(tx - 13, ty);
    ctx.lineTo(tx - 7, ty);
    ctx.moveTo(tx + 7, ty);
    ctx.lineTo(tx + 13, ty);
    ctx.moveTo(tx, ty - 13);
    ctx.lineTo(tx, ty - 7);
    ctx.moveTo(tx, ty + 7);
    ctx.lineTo(tx, ty + 13);
    ctx.stroke();

    // Rotating armored shield arcs
    for (let i = 0; i < target.shieldCount; i++) {
      const center = target.shieldAngle + (i === 1 ? Math.PI : 0);
      const start = center - target.shieldHalfArc;
      const end = center + target.shieldHalfArc;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(tx, ty, config.shieldRadius, start, end);
      ctx.lineWidth = 8;
      ctx.strokeStyle = '#251733';
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(tx, ty, config.shieldRadius, start, end);
      ctx.lineWidth = 5;
      ctx.strokeStyle = palette.fail;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(tx, ty, config.shieldRadius + 1.4, start + 0.06, end - 0.06);
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = palette.shieldEdge;
      ctx.stroke();
    }
  }

  function drawAimArc(state, api, aim) {
    if (!aim) return;
    const { ctx } = api;
    let x = config.bowX + aim.nx * config.arrowTipOffset;
    let y = config.bowY + aim.ny * config.arrowTipOffset;
    let vx = aim.vx;
    let vy = aim.vy;

    for (let i = 1; i <= config.previewSteps; i++) {
      for (let s = 0; s < config.previewStride; s++) {
        vx += state.wind * STEP_DT;
        vy += config.gravity * STEP_DT;
        x += vx * STEP_DT;
        y += vy * STEP_DT;
      }
      if (x > config.width + 12 || y > config.canonicalHeight + 12 || y < -24) break;
      const frac = 1 - (i - 1) / config.previewSteps;
      const sx = x;
      const sy = screenY(y, api);
      ctx.globalAlpha = 0.25 + frac * 0.65;
      ctx.beginPath();
      ctx.arc(sx, sy, 1.5 + frac * 1.9, 0, TAU);
      ctx.fillStyle = i <= 6 ? palette.cyanBright : palette.violetBright;
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawArrowShape(ctx, x, y, angle, colorCore, colorEdge) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);

    // Shaft
    ctx.lineCap = 'round';
    ctx.strokeStyle = colorEdge;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(-22, 0);
    ctx.lineTo(4, 0);
    ctx.stroke();

    ctx.strokeStyle = colorCore;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-20, 0);
    ctx.lineTo(4, 0);
    ctx.stroke();

    // Fletching
    ctx.fillStyle = palette.violetBright;
    ctx.beginPath();
    ctx.moveTo(-22, 0);
    ctx.lineTo(-27, -4.5);
    ctx.lineTo(-18, -1.5);
    ctx.lineTo(-18, 1.5);
    ctx.lineTo(-27, 4.5);
    ctx.closePath();
    ctx.fill();

    // Plasma arrowhead
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(11, 0);
    ctx.lineTo(1, -4.2);
    ctx.lineTo(3, 0);
    ctx.lineTo(1, 4.2);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }

  function drawBow(state, api, aim) {
    const { ctx } = api;
    const bx = config.bowX;
    const by = screenY(config.bowY, api);
    const angle = aim ? aim.angle : state.bowAngle;
    const pull = aim ? aim.pullRatio : 0;
    const nockX = -7 - pull * 16;
    const limbPull = pull * 6;

    drawGlow(api, bx, by, 22, 'glow-cyan', 'rgba(99,243,255,0.55)', 'rgba(99,243,255,0.14)', palette.cyan);

    ctx.save();
    ctx.translate(bx, by);
    ctx.rotate(angle);

    // Bowstring
    ctx.strokeStyle = aim ? palette.cyanBright : 'rgba(199, 252, 255, 0.55)';
    ctx.lineWidth = aim ? 1.8 : 1.3;
    ctx.beginPath();
    ctx.moveTo(-2 - limbPull, -24);
    ctx.lineTo(nockX, 0);
    ctx.lineTo(-2 - limbPull, 24);
    ctx.stroke();

    // Cyber recurve limbs
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#202b52';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(-2 - limbPull, -24);
    ctx.quadraticCurveTo(11, -12, 8, 0);
    ctx.quadraticCurveTo(11, 12, -2 - limbPull, 24);
    ctx.stroke();

    ctx.strokeStyle = palette.cyan;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(-2 - limbPull, -24);
    ctx.quadraticCurveTo(11, -12, 8, 0);
    ctx.quadraticCurveTo(11, 12, -2 - limbPull, 24);
    ctx.stroke();

    // Grip & emitter tips
    ctx.fillStyle = palette.gold;
    ctx.fillRect(5, -5, 5, 10);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(-2 - limbPull, -24, 2.5, 0, TAU);
    ctx.arc(-2 - limbPull, 24, 2.5, 0, TAU);
    ctx.fill();

    ctx.restore();

    if (state.phase === 'play' && !state.arrow.active && state.arrows > 0) {
      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);
      const offset = 15 - pull * 13;
      const ax = bx + cosA * offset;
      const ay = by + sinA * offset;
      drawArrowShape(ctx, ax, ay, angle, '#ffffff', palette.cyan);
      drawGlow(
        api,
        ax + cosA * 8,
        ay + sinA * 8,
        14,
        'glow-cyan',
        'rgba(199,252,255,0.65)',
        'rgba(99,243,255,0.16)',
        palette.cyan
      );
    }
  }

  function drawFlyingArrow(state, api) {
    const { ctx } = api;

    if (state.deflect.active) {
      const dx = state.deflect.x;
      const dy = screenY(state.deflect.y, api);
      const alpha = clamp(1 - state.deflect.age / state.deflect.life, 0, 1);
      ctx.save();
      ctx.globalAlpha = alpha;
      drawArrowShape(ctx, dx, dy, state.deflect.angle, '#ffd5df', palette.fail);
      ctx.restore();
    }

    if (!state.arrow.active) return;

    const rawTrail = api.cosmetic?.trail;
    const fallbackColor = typeof rawTrail === 'string' && /^#|^rgb/i.test(rawTrail)
      ? rawTrail
      : (rawTrail && typeof rawTrail === 'object' && typeof rawTrail.color === 'string')
        ? rawTrail.color
        : palette.cyan;

    const pts = [];
    for (let i = 0; i < state.trail.length; i++) {
      const idx = (state.trailHead + i) % state.trail.length;
      const slot = state.trail[idx];
      if (!slot.active) continue;
      pts.push({ x: slot.x, y: screenY(slot.y, api) });
    }
    const ax = state.arrow.x;
    const ay = screenY(state.arrow.y, api);
    pts.push({ x: ax, y: ay });

    if (pts.length >= 2) {
      if (typeof api.trail === 'function') {
        api.trail(pts, rawTrail || fallbackColor, 4.5);
      } else if (!api.reduceMotion) {
        ctx.lineCap = 'round';
        for (let i = 1; i < pts.length; i++) {
          const frac = i / (pts.length - 1);
          ctx.globalAlpha = frac * 0.65;
          ctx.strokeStyle = fallbackColor;
          ctx.lineWidth = 1.2 + frac * 3.5;
          ctx.beginPath();
          ctx.moveTo(pts[i - 1].x, pts[i - 1].y);
          ctx.lineTo(pts[i].x, pts[i].y);
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
      }
    }

    // Time-warp ripple ring around flying arrow during slow-motion
    if (state.slowMo && !api.reduceMotion) {
      const p1 = (state.simTick % 24) / 24;
      const p2 = ((state.simTick + 12) % 24) / 24;
      for (const [phase, color] of [[p1, palette.cyan], [p2, palette.violet]]) {
        const radius = 14 + phase * 24;
        ctx.globalAlpha = (1 - phase) * 0.72;
        ctx.strokeStyle = color;
        ctx.lineWidth = 2 - phase * 0.8;
        ctx.beginPath();
        ctx.arc(ax, ay, radius, 0, TAU);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }

    const angle = Math.atan2(state.arrow.vy, state.arrow.vx);
    drawGlow(
      api,
      ax,
      ay,
      state.slowMo ? 24 : 18,
      state.slowMo ? 'glow-violet' : 'glow-cyan',
      'rgba(199,252,255,0.75)',
      'rgba(180,124,255,0.2)',
      state.slowMo ? palette.violet : palette.cyan
    );
    drawArrowShape(ctx, ax, ay, angle, '#ffffff', state.slowMo ? palette.violetBright : palette.cyan);
  }

  function drawSparks(state, api) {
    if (api.reduceMotion) return;
    const { ctx } = api;
    for (let i = 0; i < state.sparks.length; i++) {
      const s = state.sparks[i];
      if (!s.on) continue;
      const alpha = clamp(1 - s.age / s.life, 0, 1);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = s.color;
      ctx.fillRect(s.x - s.size * 0.5, screenY(s.y, api) - s.size * 0.5, s.size, s.size);
    }
    ctx.globalAlpha = 1;
  }

  function drawPill(api, cx, cy, w, h, borderColor, bgColor, text, textColor, fontSize = 11) {
    const x = cx - w * 0.5;
    const y = cy - h * 0.5;
    const r = Math.floor(h * 0.5);
    api.rect(x, y, w, h, borderColor, r);
    api.rect(x + 1, y + 1, w - 2, h - 2, bgColor, Math.max(2, r - 1));
    api.label(text, cx, cy, fontSize, textColor);
  }

  function drawHud(state, api) {
    const { ctx, rect, label } = api;
    const topBarY = screenY(16, api);

    // Wave badge
    drawPill(api, 69, topBarY, 82, 24, 'rgba(99, 243, 255, 0.36)', '#0d1229', 'WAVE ' + state.wave, palette.ink);

    // Wind indicator when active
    if (Math.abs(state.wind) > 0.5) {
      const windLevel = Math.max(1, Math.round(Math.abs(state.wind) / 15));
      const dir = state.wind > 0 ? '→' : '←';
      drawPill(api, 180, topBarY, 94, 24, 'rgba(180, 124, 255, 0.44)', '#0d1229', 'WIND ' + dir + ' ' + windLevel, palette.violetBright);
    }

    // Slow-mo focus indicator badge
    if (state.slowMo) {
      drawPill(api, 290, topBarY, 84, 24, 'rgba(99, 243, 255, 0.56)', '#161133', 'FOCUS 3×', palette.cyanBright);
    }

    // Quiver pips inside bottom safe margin
    const qY = screenY(494, api);
    const hasOverflow = state.arrows > config.startArrows;
    const panelW = hasOverflow ? 248 : 222;
    rect(28, qY - 14, panelW, 28, 'rgba(99, 243, 255, 0.30)', 14);
    rect(29, qY - 13, panelW - 2, 26, '#0d1229', 13);

    label('×' + state.arrows, 50, qY, 12, state.arrows <= 3 ? palette.fail : palette.cyanBright);
    const shown = Math.min(config.startArrows, state.arrows);
    for (let i = 0; i < config.startArrows; i++) {
      const px = 76 + i * 13;
      const lit = i < shown;
      ctx.fillStyle = lit ? palette.cyan : '#22294a';
      ctx.fillRect(px, qY - 6, 4, 12);
      if (lit) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(px + 1, qY - 7, 2, 3);
      }
    }
    if (hasOverflow) {
      label('+' + (state.arrows - config.startArrows), 252, qY, 11, palette.gold);
    }
  }

  function draw(state, api) {
    const { height, top, bottom } = safeBounds(api);
    const layerKey = 'bg:' + Math.round(height) + ':' + Math.round(top) + ':' + Math.round(bottom);
    if (api.layer) {
      api.layer(layerKey, paintBackdrop);
    } else {
      paintBackdrop(api.ctx, api);
    }

    drawSlowMoField(state, api);
    drawWindStreaks(state, api);
    drawTarget(state, api);

    const aiming = isAiming(state, api);
    const aim = aiming ? computeAim(api.dragOrigin, api.dragPoint, api) : null;
    if (aiming && aim) {
      drawAimArc(state, api, aim);
    }

    drawBow(state, api, aim);
    drawFlyingArrow(state, api);
    drawSparks(state, api);
    drawHud(state, api);
  }

  function summary(state) {
    return state.bullseyes + (state.bullseyes === 1 ? ' bullseye' : ' bullseyes') +
      ' · ' + state.hits + (state.hits === 1 ? ' hit' : ' hits') +
      ' · ×' + state.maxCombo + ' best';
  }

  registerGame({
    id: 'slow-mo-archer',
    title: 'Slow-mo Archer',
    genre: 'SKILL',
    hint: 'Drag back to aim, release to fire. Time slows near the target.',
    color: palette.color,
    dark: palette.dark,
    surface: palette.surface,
    ink: palette.ink,
    seconds: config.seconds,
    gesture: 'drag',
    trace: false,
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
