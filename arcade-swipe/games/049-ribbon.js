(() => {
  'use strict';

  const TAU = Math.PI * 2;
  const PI = Math.PI;

  const config = Object.freeze({
    seconds: 28,
    step: 1 / 60,
    width: 360,
    canonicalHeight: 520,
    wallLeft: 24,
    wallRight: 336,
    wallTop: 18,
    wallBottom: 502,
    headRadius: 5.5,
    bodyRadius: 3.6,
    selfHitDist: 9.0,
    spineMax: 260,
    spineStep: 4.0,
    initialSpineLen: 10,
    growPerPrism: 5,
    growPerGolden: 9,
    neckSkip: 8,
    baseSpeed: 108,
    maxSpeed: 182,
    baseTurnRate: 4.7,
    maxTurnRate: 6.1,
    normalPoints: 10,
    goldenPoints: 35,
    comboWindowStart: 3.1,
    comboWindowEnd: 2.35,
    maxMultiplier: 5,
    maxNormalPrisms: 4,
    prismBaseRadius: 10.5,
    prismMinRadius: 6.8,
    goldenEveryNormal: 5,
    goldenCooldownSec: 5.8,
    goldenDurationSec: 6.5,
    goldenRadius: 11.5,
    barrierSchedule: [4.5, 10.0, 15.5, 20.5],
    barrierWarmupSec: 1.25,
    barrierHalfThick: 3.5,
    crashHoldTicks: 6,
    sparkPoolSize: 36,
    pulsePoolSize: 10,
  });

  const palette = Object.freeze({
    color: '#5cf2ff',
    dark: '#070a14',
    surface: 'linear-gradient(155deg, #070a14, #0d1329, #180d29)',
    ink: '#f0f8ff',
    cyan: '#5cf2ff',
    magenta: '#ff4fd8',
    violet: '#b983ff',
    gold: '#ffd257',
    goldLight: '#fff3b8',
    hazard: '#ff3b6e',
    hazardGlow: '#ff7fa3',
    rail: '#243258',
    bezel: '#04060d',
  });

  const prismColors = Object.freeze([
    { fill: '#5cf2ff', edge: '#c6fbff', shade: '#176c82' },
    { fill: '#ff4fd8', edge: '#ffc4f4', shade: '#7b1967' },
    { fill: '#b983ff', edge: '#ead7ff', shade: '#4c2685' },
  ]);

  const trailPresets = Object.freeze({
    ember: { outer: '#ff7a48', inner: '#ffd17a', core: '#fff7d6', headAura: '#ff964f' },
    amber: { outer: '#ff964f', inner: '#ffbc6c', core: '#fff7d6', headAura: '#ffbc6c' },
    frost: { outer: '#63cfff', inner: '#a8ecff', core: '#f2fcff', headAura: '#8ed8ff' },
    tide: { outer: '#5cc4ff', inner: '#9be7ff', core: '#f2fcff', headAura: '#8ed8ff' },
    neon: { outer: '#85ff74', inner: '#dfff74', core: '#ffffff', headAura: '#dfff74' },
    lime: { outer: '#74e868', inner: '#bfff59', core: '#ffffff', headAura: '#dfff74' },
    lilac: { outer: '#a882ff', inner: '#e4c6ff', core: '#ffffff', headAura: '#c5adff' },
    coral: { outer: '#ff6e99', inner: '#ffb9ce', core: '#fff5f8', headAura: '#ff9eb9' },
    sun: { outer: '#ffaa38', inner: '#ffda81', core: '#fff8db', headAura: '#ffda81' },
    crimson: { outer: '#ff477e', inner: '#ff8a9b', core: '#fff0f3', headAura: '#ff8a9b' },
  });

  const prismBandPalette = ['#ff5c8d', '#ffd257', '#7aff8c', '#5cf2ff', '#b983ff', '#ff4fd8'];

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const wrapAngle = a => Math.atan2(Math.sin(a), Math.cos(a));

  function safeBounds(api) {
    const height = api?.height ?? api?.h ?? 720;
    const top = api?.safe?.top ?? 88;
    const bottom = api?.safe?.bottom ?? 56;
    const span = Math.max(240, height - top - bottom);
    return { height, top, bottom, span };
  }

  function toScreenY(cy, api) {
    const { top, span } = safeBounds(api);
    return top + (cy / config.canonicalHeight) * span;
  }

  function toCanonical(pt, api) {
    const { top, span } = safeBounds(api);
    return {
      x: clamp(pt.x, 0, config.width),
      y: clamp(((pt.y - top) / span) * config.canonicalHeight, 0, config.canonicalHeight),
    };
  }

  function normalizeHex(color) {
    if (typeof color !== 'string' || color[0] !== '#') return null;
    if (color.length === 4) {
      return '#' + color[1] + color[1] + color[2] + color[2] + color[3] + color[3];
    }
    if (color.length >= 7 && /^#[0-9a-fA-F]{6}/.test(color)) return color.slice(0, 7);
    return null;
  }

  function resolveTrailTheme(api) {
    const spec = api?.cosmetic?.trail;
    const fallback = {
      outer: palette.magenta,
      inner: palette.cyan,
      core: '#ffffff',
      headAura: palette.cyan,
      prism: false,
    };
    if (!spec || spec === 'none' || spec === false) return fallback;
    if (typeof spec === 'object') {
      const inner = typeof spec.color === 'string' && spec.color.trim() ? spec.color.trim() : palette.cyan;
      const outer = typeof spec.glow === 'string' && spec.glow.trim() ? spec.glow.trim() : inner;
      const core = typeof spec.core === 'string' && spec.core.trim() ? spec.core.trim() : '#ffffff';
      return {
        outer,
        inner,
        core,
        headAura: inner,
        prism: spec.style === 'prism',
      };
    }
    if (typeof spec === 'string') {
      const key = spec.trim().toLowerCase();
      if (key === 'prism' || key === 'rainbow') {
        return { outer: palette.cyan, inner: palette.magenta, core: '#ffffff', headAura: palette.cyan, prism: true };
      }
      if (trailPresets[key]) return { ...trailPresets[key], prism: false };
      const hex = normalizeHex(spec.trim());
      if (hex) return { outer: hex, inner: hex, core: '#ffffff', headAura: hex, prism: false };
      if (/^(rgb|hsl)a?\(/i.test(spec.trim())) {
        const c = spec.trim();
        return { outer: c, inner: c, core: '#ffffff', headAura: c, prism: false };
      }
    }
    return fallback;
  }

  function distPointToSegSq(px, py, ax, ay, bx, by) {
    const vx = bx - ax;
    const vy = by - ay;
    const lenSq = vx * vx + vy * vy;
    if (lenSq <= 1e-6) return (px - ax) * (px - ax) + (py - ay) * (py - ay);
    const t = clamp(((px - ax) * vx + (py - ay) * vy) / lenSq, 0, 1);
    const cx = ax + vx * t;
    const cy = ay + vy * t;
    return (px - cx) * (px - cx) + (py - cy) * (py - cy);
  }

  function barrierEndpoints(barrier, time) {
    const drift = barrier.amp ? Math.sin((time - barrier.bornAt) * barrier.freq + barrier.phase) * barrier.amp : 0;
    const cx = barrier.x + (barrier.vertical ? drift : 0);
    const cy = barrier.y + (barrier.vertical ? 0 : drift);
    if (barrier.vertical) {
      return { ax: cx, ay: cy - barrier.halfLen, bx: cx, by: cy + barrier.halfLen, cx, cy };
    }
    return { ax: cx - barrier.halfLen, ay: cy, bx: cx + barrier.halfLen, by: cy, cx, cy };
  }

  function speedAt(time, difficulty = 0) {
    const p = clamp(time / config.seconds, 0, 1);
    const ramp = p * p * (3 - 2 * p);
    const diffMul = 0.94 + clamp(difficulty, 0, 1) * 0.16;
    return lerp(config.baseSpeed, config.maxSpeed, ramp) * diffMul;
  }

  function turnRateAt(time, difficulty = 0) {
    const p = clamp(time / config.seconds, 0, 1);
    const ramp = p * p * (3 - 2 * p);
    const diffMul = 0.96 + clamp(difficulty, 0, 1) * 0.10;
    return lerp(config.baseTurnRate, config.maxTurnRate, ramp) * diffMul;
  }

  function prismRadiusAt(time) {
    const p = clamp(time / config.seconds, 0, 1);
    return lerp(config.prismBaseRadius, config.prismMinRadius, p);
  }

  function comboWindowAt(time) {
    const p = clamp(time / config.seconds, 0, 1);
    return lerp(config.comboWindowStart, config.comboWindowEnd, p);
  }

  function spinePointAt(state, k) {
    const idx = (state.spineHead - k + config.spineMax) % config.spineMax;
    return state.spine[idx];
  }

  function spawnSpark(state, x, y, vx, vy, life, size, color) {
    for (let i = 0; i < state.sparks.length; i++) {
      const p = state.sparks[i];
      if (!p.active) {
        p.active = true;
        p.x = x;
        p.y = y;
        p.vx = vx;
        p.vy = vy;
        p.life = life;
        p.maxLife = life;
        p.size = size;
        p.color = color;
        return;
      }
    }
  }

  function spawnBurst(state, random, x, y, count, speedMin, speedMax, color) {
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * TAU + (random() - 0.5) * 0.5;
      const spd = lerp(speedMin, speedMax, random());
      spawnSpark(state, x, y, Math.cos(ang) * spd, Math.sin(ang) * spd, 0.28 + random() * 0.24, 1.8 + random() * 1.8, color);
    }
  }

  function spawnPulse(state, x, y, maxR, color, duration = 0.42) {
    for (let i = 0; i < state.pulses.length; i++) {
      const p = state.pulses[i];
      if (!p.active) {
        p.active = true;
        p.x = x;
        p.y = y;
        p.r = 4;
        p.maxR = maxR;
        p.age = 0;
        p.duration = duration;
        p.color = color;
        return;
      }
    }
  }

  function isClearPoint(state, px, py, headDist, barrierDist, prismDist) {
    if ((px - state.x) ** 2 + (py - state.y) ** 2 < headDist * headDist) return false;
    for (let i = 0; i < state.prisms.length; i++) {
      const pr = state.prisms[i];
      if (!pr.active) continue;
      if ((px - pr.x) ** 2 + (py - pr.y) ** 2 < prismDist * prismDist) return false;
    }
    if (state.golden.active && (px - state.golden.x) ** 2 + (py - state.golden.y) ** 2 < prismDist * prismDist) {
      return false;
    }
    for (let i = 0; i < state.barriers.length; i++) {
      const b = state.barriers[i];
      if (!b.active) continue;
      const ep = barrierEndpoints(b, state.time);
      if (distPointToSegSq(px, py, ep.ax, ep.ay, ep.bx, ep.by) < barrierDist * barrierDist) return false;
    }
    return true;
  }

  function pickPrismSpot(state, random, minHeadDist) {
    const pad = 28;
    const minX = config.wallLeft + pad;
    const maxX = config.wallRight - pad;
    const minY = config.wallTop + pad;
    const maxY = config.wallBottom - pad;
    let bestX = (minX + maxX) * 0.5;
    let bestY = (minY + maxY) * 0.5;
    let bestScore = -Infinity;

    for (let attempt = 0; attempt < 20; attempt++) {
      const cx = lerp(minX, maxX, random());
      const cy = lerp(minY, maxY, random());
      if (!isClearPoint(state, cx, cy, minHeadDist, 28, 34)) continue;

      let minTailSq = Infinity;
      const stride = Math.max(1, Math.floor(state.spineCount / 18));
      for (let k = 0; k < state.spineCount; k += stride) {
        const pt = spinePointAt(state, k);
        const d2 = (cx - pt.x) ** 2 + (cy - pt.y) ** 2;
        if (d2 < minTailSq) minTailSq = d2;
      }
      const tailDist = Math.sqrt(minTailSq);
      const score = Math.min(tailDist, 64) + random() * 8;
      if (score > bestScore) {
        bestScore = score;
        bestX = cx;
        bestY = cy;
      }
    }
    return { x: bestX, y: bestY };
  }

  function spawnNormalPrism(state, random) {
    for (let i = 0; i < state.prisms.length; i++) {
      const slot = state.prisms[i];
      if (!slot.active) {
        const spot = pickPrismSpot(state, random, 62);
        slot.active = true;
        slot.x = spot.x;
        slot.y = spot.y;
        slot.r = prismRadiusAt(state.time);
        slot.hueIdx = Math.floor(random() * prismColors.length);
        slot.phase = random() * TAU;
        slot.bornAt = state.time;
        return;
      }
    }
  }

  function spawnGoldenPrism(state, random) {
    const spot = pickPrismSpot(state, random, 86);
    state.golden.active = true;
    state.golden.x = spot.x;
    state.golden.y = spot.y;
    state.golden.r = config.goldenRadius;
    state.golden.ttl = config.goldenDurationSec;
    state.golden.maxTtl = config.goldenDurationSec;
    state.golden.phase = random() * TAU;
    state.golden.bornAt = state.time;
    spawnPulse(state, spot.x, spot.y, 28, palette.gold, 0.45);
  }

  function spawnBarrier(state, random, index) {
    const slot = state.barriers[index];
    if (!slot || slot.active) return;

    const vertical = index % 2 === 0 ? random() < 0.55 : random() >= 0.55;
    const halfLen = 23 + index * 3;
    const marginX = vertical ? 44 : 44 + halfLen;
    const marginY = vertical ? 44 + halfLen : 44;
    const minX = config.wallLeft + marginX;
    const maxX = config.wallRight - marginX;
    const minY = config.wallTop + marginY;
    const maxY = config.wallBottom - marginY;

    const hx = Math.cos(state.angle);
    const hy = Math.sin(state.angle);
    let chosen = { x: (minX + maxX) * 0.5, y: (minY + maxY) * 0.5 };
    let bestScore = -Infinity;

    for (let attempt = 0; attempt < 24; attempt++) {
      const cx = lerp(minX, maxX, random());
      const cy = lerp(minY, maxY, random());
      const candidate = { x: cx, y: cy, vertical, halfLen, amp: 0, freq: 0, phase: 0, bornAt: state.time };
      const ep = barrierEndpoints(candidate, state.time);
      const headDistSq = distPointToSegSq(state.x, state.y, ep.ax, ep.ay, ep.bx, ep.by);
      if (headDistSq < 74 * 74) continue;

      // Avoid dropping a barrier directly in the immediate forward steering lane.
      const toBx = cx - state.x;
      const toBy = cy - state.y;
      const forwardDot = toBx * hx + toBy * hy;
      const perpDist = Math.abs(toBx * -hy + toBy * hx);
      if (forwardDot > 0 && forwardDot < 110 && perpDist < 30) continue;

      let clear = true;
      for (let j = 0; j < state.barriers.length; j++) {
        const other = state.barriers[j];
        if (!other.active) continue;
        if ((cx - other.x) ** 2 + (cy - other.y) ** 2 < 52 * 52) {
          clear = false;
          break;
        }
      }
      if (!clear) continue;

      for (let j = 0; j < state.prisms.length; j++) {
        const pr = state.prisms[j];
        if (!pr.active) continue;
        if (distPointToSegSq(pr.x, pr.y, ep.ax, ep.ay, ep.bx, ep.by) < 26 * 26) {
          clear = false;
          break;
        }
      }
      if (!clear) continue;

      const score = Math.sqrt(headDistSq) + random() * 14;
      if (score > bestScore) {
        bestScore = score;
        chosen = { x: cx, y: cy };
      }
    }

    slot.active = true;
    slot.armed = false;
    slot.vertical = vertical;
    slot.x = chosen.x;
    slot.y = chosen.y;
    slot.halfLen = halfLen;
    slot.warmup = config.barrierWarmupSec;
    slot.bornAt = state.time;
    slot.amp = index >= 2 ? 14 + (index - 2) * 5 : 0;
    slot.freq = 1.25 + index * 0.18;
    slot.phase = random() * TAU;
    spawnPulse(state, chosen.x, chosen.y, 34, palette.hazardGlow, 0.5);
  }

  function create(random) {
    const spine = new Array(config.spineMax);
    for (let i = 0; i < config.spineMax; i++) {
      spine[i] = { x: 0, y: 0 };
    }
    const startX = 126;
    const startY = 260;
    for (let k = 0; k < config.initialSpineLen; k++) {
      const idx = (config.initialSpineLen - 1 - k);
      spine[idx].x = startX - k * config.spineStep;
      spine[idx].y = startY;
    }

    const prisms = Array.from({ length: config.maxNormalPrisms }, () => ({
      active: false,
      x: 0,
      y: 0,
      r: config.prismBaseRadius,
      hueIdx: 0,
      phase: 0,
      bornAt: 0,
    }));

    // Three inviting early prisms curving gently ahead of the calm rightward spawn.
    const earlySpots = [
      { x: 174, y: 260, hueIdx: 0 },
      { x: 222, y: 240, hueIdx: 1 },
      { x: 268, y: 222, hueIdx: 2 },
    ];
    for (let i = 0; i < earlySpots.length; i++) {
      prisms[i].active = true;
      prisms[i].x = earlySpots[i].x;
      prisms[i].y = earlySpots[i].y;
      prisms[i].r = config.prismBaseRadius;
      prisms[i].hueIdx = earlySpots[i].hueIdx;
      prisms[i].phase = random() * TAU;
      prisms[i].bornAt = 0;
    }

    const state = {
      x: startX,
      y: startY,
      angle: 0,
      targetAngle: null,
      spine,
      spineHead: config.initialSpineLen - 1,
      spineCount: config.initialSpineLen,
      targetLength: config.initialSpineLen,
      prisms,
      golden: {
        active: false,
        x: 0,
        y: 0,
        r: config.goldenRadius,
        ttl: 0,
        maxTtl: config.goldenDurationSec,
        phase: 0,
        bornAt: 0,
      },
      barriers: Array.from({ length: config.barrierSchedule.length }, () => ({
        active: false,
        armed: false,
        vertical: true,
        x: 0,
        y: 0,
        halfLen: 24,
        warmup: 0,
        bornAt: 0,
        amp: 0,
        freq: 0,
        phase: 0,
      })),
      nextBarrierIdx: 0,
      sparks: Array.from({ length: config.sparkPoolSize }, () => ({
        active: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        life: 0,
        maxLife: 1,
        size: 2,
        color: palette.cyan,
      })),
      pulses: Array.from({ length: config.pulsePoolSize }, () => ({
        active: false,
        x: 0,
        y: 0,
        r: 4,
        maxR: 28,
        age: 0,
        duration: 0.4,
        color: palette.cyan,
      })),
      combo: 0,
      bestCombo: 0,
      comboTimer: 0,
      multiplier: 1,
      prismsEaten: 0,
      goldenEaten: 0,
      normalSinceGolden: 0,
      goldenCooldown: config.goldenCooldownSec,
      dragStreak: 0,
      dragEndedTick: -99,
      tick: 0,
      crashed: false,
      crashTimer: 0,
      crashReason: '',
      score: 0,
    };

    // Place a 4th prism in the lower open quadrant so the board begins balanced.
    state.prisms[3].active = true;
    state.prisms[3].x = 76 + random() * 210;
    state.prisms[3].y = 330 + random() * 125;
    state.prisms[3].r = config.prismBaseRadius;
    state.prisms[3].hueIdx = Math.floor(random() * prismColors.length);
    state.prisms[3].phase = random() * TAU;
    state.prisms[3].bornAt = 0;

    return state;
  }

  function preview(state) {
    state.tick = 180;
    state.combo = 4;
    state.bestCombo = 4;
    state.multiplier = 3;
    state.prismsEaten = 9;
    state.goldenEaten = 1;
    state.crashed = false;

    const total = 48;
    state.spineCount = total;
    state.targetLength = total;
    state.spineHead = total - 1;
    let px = 0;
    let py = 0;
    for (let i = 0; i < total; i++) {
      const t = i / (total - 1);
      px = 76 + t * 144 + Math.sin(t * PI * 2.15) * 18;
      py = 310 - t * 92 + Math.sin(t * PI * 2.8) * 52;
      state.spine[i].x = px;
      state.spine[i].y = py;
    }
    state.x = px;
    state.y = py;
    const prev = state.spine[total - 2];
    state.angle = Math.atan2(py - prev.y, px - prev.x);

    state.golden.active = true;
    state.golden.x = 264;
    state.golden.y = 188;
    state.golden.r = 12;
    state.golden.ttl = 4.6;
    state.golden.maxTtl = config.goldenDurationSec;
    state.golden.phase = 0.4;

    const showcasePrisms = [
      { x: 112, y: 158, hueIdx: 0, phase: 0.3 },
      { x: 266, y: 316, hueIdx: 1, phase: 1.4 },
      { x: 146, y: 374, hueIdx: 2, phase: 2.2 },
    ];
    for (let i = 0; i < state.prisms.length; i++) {
      const pr = state.prisms[i];
      if (i < showcasePrisms.length) {
        pr.active = true;
        pr.x = showcasePrisms[i].x;
        pr.y = showcasePrisms[i].y;
        pr.r = 9.8;
        pr.hueIdx = showcasePrisms[i].hueIdx;
        pr.phase = showcasePrisms[i].phase;
      } else {
        pr.active = false;
      }
    }

    state.barriers[0].active = true;
    state.barriers[0].armed = true;
    state.barriers[0].vertical = false;
    state.barriers[0].x = 248;
    state.barriers[0].y = 104;
    state.barriers[0].halfLen = 28;
    state.barriers[0].warmup = 0;
  }

  function triggerCrash(state, api, reason, color) {
    if (state.crashed) return;
    state.crashed = true;
    state.crashTimer = config.crashHoldTicks;
    state.crashReason = reason;
    const sy = toScreenY(state.y, api);
    if (!api?.reduceMotion) {
      spawnBurst(state, api?.random ?? Math.random, state.x, state.y, 18, 55, 190, color);
      spawnPulse(state, state.x, state.y, 38, color, 0.35);
    }
    api?.effect?.('fail', state.x, sy);
    api?.hitStop?.(4);
    api?.pop?.(reason, state.x, clamp(sy - 14, safeBounds(api).top + 16, safeBounds(api).height - safeBounds(api).bottom - 16), palette.hazardGlow);
    api?.feedback?.(reason);
  }

  function stepEffects(state, dt) {
    for (let i = 0; i < state.sparks.length; i++) {
      const p = state.sparks[i];
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.93;
      p.vy *= 0.93;
    }
    for (let i = 0; i < state.pulses.length; i++) {
      const p = state.pulses[i];
      if (!p.active) continue;
      p.age += dt;
      if (p.age >= p.duration) {
        p.active = false;
        continue;
      }
      p.r = lerp(4, p.maxR, p.age / p.duration);
    }
  }

  function input(state, from, to, api) {
    if (!state || state.crashed || !from || !to) return;
    const cf = toCanonical(from, api);
    const ct = toCanonical(to, api);
    const fdx = ct.x - cf.x;
    const fdy = ct.y - cf.y;
    const flickDist = Math.hypot(fdx, fdy);

    // Avoid snapping back toward old origin when lifting after a long continuous drag.
    const justEndedLongDrag = state.dragStreak >= 14 && (state.tick - state.dragEndedTick <= 2);
    if (flickDist >= 12) {
      if (justEndedLongDrag && !api?.path) return;
      if (api?.path && api.path.length >= 2) {
        const tailEnd = toCanonical(api.path[api.path.length - 1], api);
        const tailPrev = toCanonical(api.path[Math.max(0, api.path.length - 3)], api);
        const pdx = tailEnd.x - tailPrev.x;
        const pdy = tailEnd.y - tailPrev.y;
        if (Math.hypot(pdx, pdy) >= 4) {
          state.targetAngle = Math.atan2(pdy, pdx);
          return;
        }
      }
      state.targetAngle = Math.atan2(fdy, fdx);
    } else if (!justEndedLongDrag) {
      const hdx = ct.x - state.x;
      const hdy = ct.y - state.y;
      if (Math.hypot(hdx, hdy) > 4) {
        state.targetAngle = Math.atan2(hdy, hdx);
      }
    }
  }

  function update(state, api) {
    const dt = config.step;
    state.tick++;
    stepEffects(state, dt);

    if (state.crashed) {
      if (state.crashTimer > 0) state.crashTimer--;
      if (state.crashTimer <= 0) api?.finish?.();
      return;
    }

    const difficulty = api?.difficulty ?? 0;
    const random = api?.random ?? Math.random;

    // 1. Steering: continuous 60Hz drag target or latest flick angle, with capped angular turn rate.
    if (api?.dragPoint) {
      const target = toCanonical(api.dragPoint, api);
      const dx = target.x - state.x;
      const dy = target.y - state.y;
      if (Math.hypot(dx, dy) > 4) {
        state.targetAngle = Math.atan2(dy, dx);
      }
      state.dragStreak++;
    } else {
      if (state.dragStreak > 0) state.dragEndedTick = state.tick;
      state.dragStreak = 0;
    }

    if (state.targetAngle !== null) {
      const diff = wrapAngle(state.targetAngle - state.angle);
      const maxDelta = turnRateAt(state.time, difficulty) * dt;
      if (Math.abs(diff) <= maxDelta) {
        state.angle = state.targetAngle;
      } else {
        state.angle = wrapAngle(state.angle + Math.sign(diff) * maxDelta);
      }
    }

    // 2. Advance head & update pre-allocated spine ring buffer.
    const speed = speedAt(state.time, difficulty);
    const stepDist = speed * dt;
    state.x += Math.cos(state.angle) * stepDist;
    state.y += Math.sin(state.angle) * stepDist;

    let newest = state.spine[state.spineHead];
    let sdx = state.x - newest.x;
    let sdy = state.y - newest.y;
    let sdist = Math.hypot(sdx, sdy);
    let guard = 0;
    while (sdist >= config.spineStep && guard++ < config.spineMax) {
      const nx = newest.x + (sdx / sdist) * config.spineStep;
      const ny = newest.y + (sdy / sdist) * config.spineStep;
      state.spineHead = (state.spineHead + 1) % config.spineMax;
      state.spine[state.spineHead].x = nx;
      state.spine[state.spineHead].y = ny;
      if (state.spineCount < state.targetLength) {
        state.spineCount++;
      }
      newest = state.spine[state.spineHead];
      sdx = state.x - newest.x;
      sdy = state.y - newest.y;
      sdist = Math.hypot(sdx, sdy);
    }

    // 3. Combo timer decay.
    if (state.combo > 0) {
      state.comboTimer -= dt;
      if (state.comboTimer <= 0) {
        state.combo = 0;
        state.comboTimer = 0;
        state.multiplier = 1;
      }
    }

    // 4. Outer laser containment walls check.
    const hr = config.headRadius;
    if (
      state.x - hr <= config.wallLeft ||
      state.x + hr >= config.wallRight ||
      state.y - hr <= config.wallTop ||
      state.y + hr >= config.wallBottom
    ) {
      state.x = clamp(state.x, config.wallLeft + hr, config.wallRight - hr);
      state.y = clamp(state.y, config.wallTop + hr, config.wallBottom - hr);
      triggerCrash(state, api, 'LASER WALL!', palette.hazard);
      return;
    }

    // 5. Self-tail collision check (skipping safe neck offset).
    if (state.spineCount > config.neckSkip + 1) {
      const hitSq = config.selfHitDist * config.selfHitDist;
      for (let k = config.neckSkip; k < state.spineCount - 1; k++) {
        const a = spinePointAt(state, k);
        const b = spinePointAt(state, k + 1);
        if (distPointToSegSq(state.x, state.y, a.x, a.y, b.x, b.y) <= hitSq) {
          triggerCrash(state, api, 'TAIL CROSS!', palette.magenta);
          return;
        }
      }
    }

    // 6. Ramping active hazard barriers (telegraph -> armed laser collision).
    if (state.nextBarrierIdx < config.barrierSchedule.length && state.time >= config.barrierSchedule[state.nextBarrierIdx]) {
      spawnBarrier(state, random, state.nextBarrierIdx);
      state.nextBarrierIdx++;
    }
    const barrierHitSq = (hr + config.barrierHalfThick) ** 2;
    for (let i = 0; i < state.barriers.length; i++) {
      const b = state.barriers[i];
      if (!b.active) continue;
      if (!b.armed) {
        b.warmup -= dt;
        if (b.warmup <= 0) {
          b.warmup = 0;
          b.armed = true;
        }
        continue;
      }
      const ep = barrierEndpoints(b, state.time);
      if (distPointToSegSq(state.x, state.y, ep.ax, ep.ay, ep.bx, ep.by) <= barrierHitSq) {
        triggerCrash(state, api, 'LASER GATE!', palette.hazard);
        return;
      }
    }

    // 7. Prism pickups (normal neon prisms + periodic Golden Rush Prism).
    const sy = toScreenY(state.y, api);
    const windowSec = comboWindowAt(state.time);

    for (let i = 0; i < state.prisms.length; i++) {
      const pr = state.prisms[i];
      if (!pr.active) continue;
      const reach = hr + pr.r;
      const dx = pr.x - state.x;
      const dy = pr.y - state.y;
      if (dx * dx + dy * dy > reach * reach) continue;

      pr.active = false;
      const prevMult = state.multiplier;
      state.combo++;
      if (state.combo > state.bestCombo) state.bestCombo = state.combo;
      state.comboTimer = windowSec;
      state.multiplier = Math.min(config.maxMultiplier, 1 + Math.floor(state.combo / 2));

      const pts = config.normalPoints * state.multiplier;
      state.score = (state.score || 0) + pts;
      state.prismsEaten++;
      state.normalSinceGolden++;
      state.targetLength = Math.min(config.spineMax, state.targetLength + config.growPerPrism);

      const pColor = prismColors[pr.hueIdx]?.fill ?? palette.cyan;
      const effType = state.multiplier > prevMult ? 'combo' : state.combo >= 2 ? 'perfect' : 'hit';
      const pitch = 1 + Math.min(0.45, (state.multiplier - 1) * 0.1);
      api?.effect?.(effType, pr.x, toScreenY(pr.y, api), pitch);
      api?.pop?.(state.multiplier > 1 ? '+' + pts + ' ×' + state.multiplier : '+' + pts, pr.x, toScreenY(pr.y, api) - 8, pColor);
      if (!api?.reduceMotion) {
        spawnBurst(state, random, pr.x, pr.y, 8, 35, 110, pColor);
        spawnPulse(state, pr.x, pr.y, 20, pColor, 0.28);
      }

      spawnNormalPrism(state, random);
    }

    // Golden Rush Prism lifecycle & pickup.
    if (state.golden.active) {
      state.golden.ttl -= dt;
      const g = state.golden;
      const reach = hr + g.r;
      const dx = g.x - state.x;
      const dy = g.y - state.y;
      if (dx * dx + dy * dy <= reach * reach) {
        g.active = false;
        state.combo++;
        if (state.combo > state.bestCombo) state.bestCombo = state.combo;
        state.comboTimer = windowSec;
        state.multiplier = Math.min(config.maxMultiplier, 1 + Math.floor(state.combo / 2));

        const pts = config.goldenPoints * state.multiplier;
        state.score = (state.score || 0) + pts;
        state.prismsEaten++;
        state.goldenEaten++;
        state.normalSinceGolden = 0;
        state.goldenCooldown = config.goldenCooldownSec;
        state.targetLength = Math.min(config.spineMax, state.targetLength + config.growPerGolden);

        api?.effect?.('combo', g.x, sy, 1.35);
        api?.hitStop?.(2);
        api?.pop?.('RUSH +' + pts, g.x, toScreenY(g.y, api) - 12, palette.gold);
        api?.feedback?.('GOLDEN RUSH!');
        if (!api?.reduceMotion) {
          spawnBurst(state, random, g.x, g.y, 14, 48, 155, palette.gold);
          spawnPulse(state, g.x, g.y, 34, palette.gold, 0.38);
        }
      } else if (state.golden.ttl <= 0) {
        g.active = false;
        state.goldenCooldown = config.goldenCooldownSec * 0.75;
      }
    } else {
      state.goldenCooldown -= dt;
      if (state.normalSinceGolden >= config.goldenEveryNormal || state.goldenCooldown <= 0) {
        state.normalSinceGolden = 0;
        state.goldenCooldown = config.goldenCooldownSec;
        spawnGoldenPrism(state, random);
      }
    }
  }

  function paintGlowSprite(ctx, api, key, x, y, radius, color, innerAlpha = '5e', midAlpha = '1c') {
    const hex = normalizeHex(color) ?? palette.cyan;
    if (api.cacheCanvas) {
      const sprite = api.cacheCanvas('ribbon-glow-' + key, () => {
        const size = 96;
        const half = size / 2;
        const buf = typeof document !== 'undefined'
          ? document.createElement('canvas')
          : { width: size, height: size, getContext: () => null };
        buf.width = size;
        buf.height = size;
        const gctx = buf.getContext('2d');
        if (gctx) {
          const grad = gctx.createRadialGradient(half, half, 2, half, half, half);
          grad.addColorStop(0, hex + innerAlpha);
          grad.addColorStop(0.5, hex + midAlpha);
          grad.addColorStop(1, hex + '00');
          gctx.fillStyle = grad;
          gctx.beginPath();
          gctx.arc(half, half, half, 0, TAU);
          gctx.fill();
        }
        return buf;
      });
      if (sprite && ctx.drawImage) {
        ctx.drawImage(sprite, x - radius, y - radius, radius * 2, radius * 2);
        return;
      }
    }
    ctx.save();
    ctx.globalAlpha *= 0.24;
    api.circle(x, y, radius, hex);
    ctx.restore();
  }

  function paintStage(ctx, api) {
    const width = api.width ?? config.width;
    const { height, top, bottom } = safeBounds(api);
    const { rect, circle } = api;

    const bg = ctx.createLinearGradient(0, 0, width * 0.3, height);
    bg.addColorStop(0, '#050711');
    bg.addColorStop(0.48, '#090e20');
    bg.addColorStop(1, '#120a22');
    rect(0, 0, width, height, bg);

    // Subtle neon synth radial wash.
    const wash = ctx.createRadialGradient(width * 0.5, height * 0.45, 16, width * 0.5, height * 0.45, width * 0.78);
    wash.addColorStop(0, '#2a165438');
    wash.addColorStop(0.55, '#0b2c4428');
    wash.addColorStop(1, '#05071100');
    rect(0, 0, width, height, wash);

    // Dark side bezels keep outer 23 units clean for vertical feed swipes.
    rect(0, 0, config.wallLeft, height, palette.bezel);
    rect(config.wallRight, 0, width - config.wallRight, height, palette.bezel);

    // Subtle recessed grid inside arena safe zone.
    const y0 = toScreenY(config.wallTop, api);
    const y1 = toScreenY(config.wallBottom, api);
    ctx.strokeStyle = '#6ec8ff12';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let gx = config.wallLeft + 39; gx < config.wallRight; gx += 39) {
      ctx.moveTo(gx, y0);
      ctx.lineTo(gx, y1);
    }
    for (let gy = y0 + 44; gy < y1; gy += 44) {
      ctx.moveTo(config.wallLeft, gy);
      ctx.lineTo(config.wallRight, gy);
    }
    ctx.stroke();

    // Subtle micro-stars / circuit nodes.
    for (let gx = config.wallLeft + 39; gx < config.wallRight; gx += 78) {
      for (let gy = y0 + 44; gy < y1; gy += 88) {
        circle(gx, gy, 1.2, '#9ce8ff29');
      }
    }

    // Outer HUD/safe framing bands softly dimmed.
    rect(config.wallLeft, 0, config.wallRight - config.wallLeft, Math.max(0, y0), '#04060d99');
    rect(config.wallLeft, y1, config.wallRight - config.wallLeft, Math.max(0, height - y1), '#04060d99');
    void top;
    void bottom;
  }

  function drawContainmentWalls(ctx, api, state) {
    const wl = config.wallLeft;
    const wr = config.wallRight;
    const wt = toScreenY(config.wallTop, api);
    const wb = toScreenY(config.wallBottom, api);

    const nearLeft = clamp(1 - (state.x - config.headRadius - wl) / 26, 0, 1);
    const nearRight = clamp(1 - (wr - (state.x + config.headRadius)) / 26, 0, 1);
    const nearTop = clamp(1 - (state.y - config.headRadius - config.wallTop) / 26, 0, 1);
    const nearBottom = clamp(1 - (config.wallBottom - (state.y + config.headRadius)) / 26, 0, 1);

    const walls = [
      [wl, wt, wl, wb, nearLeft],
      [wr, wt, wr, wb, nearRight],
      [wl, wt, wr, wt, nearTop],
      [wl, wb, wr, wb, nearBottom],
    ];

    ctx.save();
    ctx.lineCap = 'round';
    for (let i = 0; i < walls.length; i++) {
      const [x1, y1, x2, y2, heat] = walls[i];
      // Outer laser glow band
      ctx.strokeStyle = heat > 0.15 ? palette.hazard : '#31579a';
      ctx.lineWidth = 6 + heat * 4;
      ctx.globalAlpha = 0.22 + heat * 0.36;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();

      // Core containment laser line
      ctx.strokeStyle = heat > 0.25 ? '#ff9eb8' : '#73bfff';
      ctx.lineWidth = 2 + heat * 0.8;
      ctx.globalAlpha = 0.72 + heat * 0.28;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }

    // Corner containment emitter pylons.
    for (const [cx, cy] of [[wl, wt], [wr, wt], [wl, wb], [wr, wb]]) {
      api.circle(cx, cy, 4.2, '#141d38');
      api.circle(cx, cy, 2.3, '#8de4ff');
    }
    ctx.restore();
  }

  function drawPrismDiamond(ctx, api, x, sy, r, spin, colors, goldenRatio = -1) {
    ctx.save();
    ctx.translate(x, sy);
    if (goldenRatio >= 0) {
      // Countdown halo around Golden Rush Prism.
      ctx.strokeStyle = palette.gold;
      ctx.lineWidth = 2;
      ctx.globalAlpha = 0.72;
      ctx.beginPath();
      ctx.arc(0, 0, r + 6, -PI / 2, -PI / 2 + TAU * clamp(goldenRatio, 0, 1));
      ctx.stroke();
    }

    ctx.rotate(spin);
    ctx.globalAlpha = 1;
    // Outer crystalline diamond
    ctx.fillStyle = colors.shade;
    ctx.beginPath();
    ctx.moveTo(0, -r);
    ctx.lineTo(r * 0.82, 0);
    ctx.lineTo(0, r);
    ctx.lineTo(-r * 0.82, 0);
    ctx.closePath();
    ctx.fill();

    // Lit upper-left crystal facets
    ctx.fillStyle = colors.fill;
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.88);
    ctx.lineTo(r * 0.72, 0);
    ctx.lineTo(0, r * 0.88);
    ctx.lineTo(-r * 0.72, 0);
    ctx.closePath();
    ctx.fill();

    // Inner bright facet core
    ctx.fillStyle = colors.edge;
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.48);
    ctx.lineTo(r * 0.36, 0);
    ctx.lineTo(0, r * 0.48);
    ctx.lineTo(-r * 0.36, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawBarriers(ctx, api, state) {
    const pulse = api.reduceMotion ? 0.5 : 0.5 + 0.5 * Math.sin(state.tick * 0.25);
    for (let i = 0; i < state.barriers.length; i++) {
      const b = state.barriers[i];
      if (!b.active) continue;
      const ep = barrierEndpoints(b, state.time);
      const y1 = toScreenY(ep.ay, api);
      const y2 = toScreenY(ep.by, api);

      ctx.save();
      if (!b.armed) {
        // Safe telegraph outline before arming.
        ctx.setLineDash([5, 5]);
        ctx.strokeStyle = palette.gold;
        ctx.lineWidth = 2;
        ctx.globalAlpha = 0.45 + 0.45 * pulse;
        ctx.beginPath();
        ctx.moveTo(ep.ax, y1);
        ctx.lineTo(ep.bx, y2);
        ctx.stroke();
        ctx.setLineDash([]);
        api.circle(ep.ax, y1, 3.2, palette.gold);
        api.circle(ep.bx, y2, 3.2, palette.gold);
      } else {
        // Active plasma barrier beam + emitter caps.
        ctx.lineCap = 'round';
        ctx.strokeStyle = palette.hazard;
        ctx.lineWidth = 10;
        ctx.globalAlpha = 0.24 + 0.1 * pulse;
        ctx.beginPath();
        ctx.moveTo(ep.ax, y1);
        ctx.lineTo(ep.bx, y2);
        ctx.stroke();

        ctx.strokeStyle = palette.hazardGlow;
        ctx.lineWidth = 4.6;
        ctx.globalAlpha = 0.92;
        ctx.beginPath();
        ctx.moveTo(ep.ax, y1);
        ctx.lineTo(ep.bx, y2);
        ctx.stroke();

        ctx.strokeStyle = '#fff0f5';
        ctx.lineWidth = 1.8;
        ctx.globalAlpha = 0.95;
        ctx.beginPath();
        ctx.moveTo(ep.ax, y1);
        ctx.lineTo(ep.bx, y2);
        ctx.stroke();

        api.circle(ep.ax, y1, 4.4, '#241024');
        api.circle(ep.bx, y2, 4.4, '#241024');
        api.circle(ep.ax, y1, 2.3, palette.hazardGlow);
        api.circle(ep.bx, y2, 2.3, palette.hazardGlow);
      }
      ctx.restore();
    }
  }

  function drawRibbon(ctx, api, state, theme) {
    const count = state.spineCount;
    if (count < 2) return;

    // Collect ordered spine points from tail -> head without mutating state.
    const pts = [];
    for (let k = count - 1; k >= 0; k--) {
      const p = spinePointAt(state, k);
      pts.push({ x: p.x, y: toScreenY(p.y, api) });
    }
    const headSy = toScreenY(state.y, api);
    const last = pts[pts.length - 1];
    if ((last.x - state.x) ** 2 + (last.y - headSy) ** 2 > 0.25) {
      pts.push({ x: state.x, y: headSy });
    }

    // Subtle slipstream wake via api.trail when motion is enabled.
    if (!api.reduceMotion && api.trail && pts.length >= 4) {
      const wakeStart = Math.max(0, pts.length - 7);
      api.trail(pts.slice(wakeStart), theme.inner, 4.5);
    }

    // Head glow aura via api.glow or cached sprite (never shadowBlur).
    const auraR = state.crashed ? 32 : 24 + Math.min(8, state.multiplier * 1.5);
    const auraColor = state.crashed ? palette.hazard : theme.headAura;
    if (api.glow) api.glow(state.x, headSy, auraR, auraColor);
    else paintGlowSprite(ctx, api, 'head-' + auraColor, state.x, headSy, auraR, auraColor, '66', '20');

    // Multi-width neon spine bands from tail tip (thin, soft) to head (lush glow + crisp core).
    const segCount = pts.length - 1;
    const bands = Math.min(7, segCount);
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    for (let b = 0; b < bands; b++) {
      const start = Math.floor((b * segCount) / bands);
      const end = Math.floor(((b + 1) * segCount) / bands);
      if (end <= start) continue;
      const frac = (b + 1) / bands;
      const bandColor = theme.prism ? prismBandPalette[b % prismBandPalette.length] : null;

      ctx.beginPath();
      ctx.moveTo(pts[start].x, pts[start].y);
      for (let i = start + 1; i <= end; i++) ctx.lineTo(pts[i].x, pts[i].y);

      // Outer neon glow ribbon
      ctx.strokeStyle = bandColor || theme.outer;
      ctx.lineWidth = 4.5 + 11.5 * frac;
      ctx.globalAlpha = 0.08 + 0.16 * frac;
      ctx.stroke();

      // Vibrant body ribbon
      ctx.strokeStyle = bandColor || theme.inner;
      ctx.lineWidth = 2.0 + 5.8 * frac;
      ctx.globalAlpha = 0.34 + 0.58 * frac;
      ctx.stroke();

      // Hot filament core
      if (frac >= 0.28) {
        ctx.strokeStyle = theme.core;
        ctx.lineWidth = 0.9 + 2.2 * frac;
        ctx.globalAlpha = 0.42 + 0.54 * frac;
        ctx.stroke();
      }
    }
    ctx.restore();

    // Glowing directional ribbon head arrow/orb.
    const hx = state.x;
    const hy = headSy;
    const cos = Math.cos(state.angle);
    const sin = Math.sin(state.angle);
    api.circle(hx, hy, config.headRadius + 1.2, state.crashed ? palette.hazard : theme.inner);
    api.circle(hx + cos * 1.4, hy + sin * 1.4, config.headRadius * 0.62, theme.core);
  }

  function draw(state, api) {
    const { ctx } = api;
    if (typeof ArcadeArt !== 'undefined' && ArcadeArt?.backdrop) ArcadeArt.backdrop(api, paintStage);
    else if (api.layer) api.layer('ribbon-stage', paintStage);
    else paintStage(ctx, api);

    drawContainmentWalls(ctx, api, state);
    drawBarriers(ctx, api, state);

    const pulse = api.reduceMotion ? 0 : 0.5 + 0.5 * Math.sin(state.tick * 0.16);
    const spinBase = api.reduceMotion ? 0.35 : state.tick * 0.045;

    // Normal prisms.
    for (let i = 0; i < state.prisms.length; i++) {
      const pr = state.prisms[i];
      if (!pr.active) continue;
      const colors = prismColors[pr.hueIdx] ?? prismColors[0];
      const sy = toScreenY(pr.y, api);
      const glowR = pr.r + 12 + pulse * 2.5;
      if (api.glow) api.glow(pr.x, sy, glowR, colors.fill);
      else paintGlowSprite(ctx, api, 'prism-' + pr.hueIdx, pr.x, sy, glowR, colors.fill, '46', '16');
      drawPrismDiamond(ctx, api, pr.x, sy, pr.r + pulse * 0.7, spinBase + pr.phase, colors);
    }

    // Golden Rush Prism.
    if (state.golden.active) {
      const g = state.golden;
      const sy = toScreenY(g.y, api);
      const ratio = clamp(g.ttl / g.maxTtl, 0, 1);
      const glowR = g.r + 18 + pulse * 4;
      if (api.glow) api.glow(g.x, sy, glowR, palette.gold);
      else paintGlowSprite(ctx, api, 'golden', g.x, sy, glowR, palette.gold, '68', '24');
      drawPrismDiamond(
        ctx,
        api,
        g.x,
        sy,
        g.r + pulse * 1.1,
        -spinBase * 1.5 + g.phase,
        { fill: palette.gold, edge: palette.goldLight, shade: '#99640b' },
        ratio
      );
    }

    // Expanding shockwaves and sparks.
    if (!api.reduceMotion) {
      for (let i = 0; i < state.pulses.length; i++) {
        const p = state.pulses[i];
        if (!p.active) continue;
        const alpha = clamp(1 - p.age / p.duration, 0, 1);
        ctx.save();
        ctx.globalAlpha = alpha * 0.75;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 2.2 * alpha + 0.6;
        ctx.beginPath();
        ctx.arc(p.x, toScreenY(p.y, api), p.r, 0, TAU);
        ctx.stroke();
        ctx.restore();
      }
      for (let i = 0; i < state.sparks.length; i++) {
        const sp = state.sparks[i];
        if (!sp.active) continue;
        ctx.save();
        ctx.globalAlpha = clamp(sp.life / sp.maxLife, 0, 1);
        api.circle(sp.x, toScreenY(sp.y, api), sp.size, sp.color);
        ctx.restore();
      }
    }

    // Draw glowing ribbon on top so self-crossings read crisply.
    const theme = resolveTrailTheme(api);
    drawRibbon(ctx, api, state, theme);

    // Subtle steering target reticle while dragging.
    if (!state.crashed && api.dragPoint) {
      const tp = toCanonical(api.dragPoint, api);
      const tx = clamp(tp.x, config.wallLeft + 6, config.wallRight - 6);
      const ty = toScreenY(clamp(tp.y, config.wallTop + 6, config.wallBottom - 6), api);
      ctx.save();
      ctx.globalAlpha = 0.42;
      ctx.strokeStyle = theme.inner;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(tx, ty, 11, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }
  }

  function capturesDrag(from, api) {
    const top = api?.safe?.top ?? 88;
    const bottom = api?.safe?.bottom ?? 56;
    const height = api?.height ?? 720;
    return from.x >= 23 && from.x <= 337 && from.y >= top && from.y <= height - bottom;
  }

  function summary(state) {
    const lengthPx = Math.round((state.spineCount || config.initialSpineLen) * config.spineStep);
    const best = Math.max(1, state.bestCombo || 1);
    return `${state.prismsEaten || 0} prisms · ${lengthPx}px trail · ×${best} best chain`;
  }

  registerGame({
    id: 'ribbon',
    title: 'Ribbon',
    genre: 'ARCADE',
    color: palette.color,
    dark: palette.dark,
    ink: palette.ink,
    surface: palette.surface,
    hint: 'Drag to steer the glowing ribbon. Eat prisms and never cross your tail.',
    seconds: config.seconds,
    gesture: 'drag',
    tracksDrag: true,
    capturesDrag,
    config,
    create,
    preview,
    draw,
    update,
    input,
    summary,
  });
})();
