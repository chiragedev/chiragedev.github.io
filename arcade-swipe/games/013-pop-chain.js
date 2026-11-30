'use strict';

(() => {
  // ── constants ────────────────────────────────────────────────────────────────
  const config = Object.freeze({
    seconds: 16,
    width: 360,
    canonHeight: 480,
    primaryColumns: 4,
    primaryRows: 4,
    primaryX: 107,
    primaryY: 228,
    denseShifts: 2,
    spacing: 27,
    jitter: 2.2,
    satelliteOffsetX: 35,
    satelliteOffsetY: 81,
    satelliteJitter: 10,
    smallerX: 272,
    smallerY: 223,
    smallerCount: 5,
    fringeX: 43,
    fringeY: 363,
    fringeCount: 5,
    fringeSpacing: 67,
    radiusMin: 10,
    radiusJitter: 2.2,
    selectRadius: 29,
    driftStart: 2.2,
    driftGain: 2.8,
    speedStart: 1.6,
    speedGain: .85,
    xVariation: 1.07,
    yVariation: .81,
    deadlineRamp: 11,
    targetBase: 11,
    targetSpread: 3,
    waveStart: .045,
    waveFull: .26,
    waveLife: .58,
    waveReach: 37,
    lateReach: 34,
    settle: .71,
    failureHold: .5,
    comboStep: 4,
    maxMultiplier: 4,
    stageGaugeX: 180,
    stageGaugeRadius: 32,
  });

  const jelly = [
    ['#ddfff6', '#38dbcb', '#2659a0'],
    ['#fae9ff', '#af82ff', '#4c3aaf'],
    ['#fff6ce', '#ffab85', '#aa447a'],
  ];

  const fullTurn = 2 * Math.PI;
  const pow2 = value => value * value;
  const range = (random, min, max) => min + (max - min) * random();
  const lerp = (first, last, t) => first + (last - first) * t;

  // ── stage coordinate mapping ─────────────────────────────────────────────────
  function stageMetrics(api) {
    const height = api?.height ?? api?.h ?? 600;
    const safe = api?.safe ?? { top: 88, bottom: 56 };
    const gaugeY = safe.top + 28;
    const playTop = safe.top + 68;
    const playBottom = height - safe.bottom - 18;
    const playSpan = Math.max(200, playBottom - playTop);
    return { height, safe, gaugeY, playTop, playBottom, playSpan };
  }

  function projectY(y, api) {
    const m = stageMetrics(api);
    return m.playTop + (y / config.canonHeight) * m.playSpan;
  }

  function unprojectY(sy, api) {
    const m = stageMetrics(api);
    return ((sy - m.playTop) / m.playSpan) * config.canonHeight;
  }

  function resolveTrailColor(api, fallback) {
    const spec = api?.cosmetic?.trail;
    if (!spec || spec === 'none' || spec === false) return fallback;
    if (typeof spec === 'string') return spec;
    if (typeof spec === 'object' && typeof spec.color === 'string' && spec.color) return spec.color;
    return fallback;
  }

  // ── orb factory & state ──────────────────────────────────────────────────────
  function orb(random, x, y) {
    return {
      startX: x + range(random, -config.jitter, config.jitter),
      startY: y + range(random, -config.jitter, config.jitter),
      x, y,
      angle: random() * fullTurn,
      radius: config.radiusMin + random() * config.radiusJitter,
      color: Math.floor(random() * jelly.length),
      hitAt: -1,
      parent: -1,
      depth: 0,
    };
  }

  function create(random) {
    const mirrored = random() < .5;
    const shift = Math.floor(random() * config.denseShifts);
    const target = config.targetBase + Math.floor(random() * config.targetSpread);
    const primaryY = config.primaryY + range(random, -20, 20);
    const smallerY = config.smallerY + range(random, -32, 32);
    const projectX = x => mirrored ? config.width - x : x;
    const bubbles = [];

    for (let row = 0; row < config.primaryRows; row++) {
      for (let column = 0; column < config.primaryColumns; column++) {
        const ends = config.primaryColumns - 1;
        if ((row === 0 && column === shift * ends) || (row === config.primaryRows - 1 && column === (1 - shift) * ends)) {
          continue;
        }
        const x = config.primaryX + (column - (config.primaryColumns - 1) / 2) * config.spacing;
        const y = primaryY + (row - (config.primaryRows - 1) / 2) * config.spacing;
        bubbles.push(orb(random, projectX(x), y));
      }
    }

    for (const sign of [-1, 1]) {
      const x = config.primaryX + config.satelliteOffsetX * sign + range(random, -config.jitter, config.jitter);
      const y = primaryY - config.satelliteOffsetY * sign + range(random, -config.satelliteJitter, config.satelliteJitter);
      bubbles.push(orb(random, projectX(x), y));
    }

    for (let i = 0; i < config.smallerCount; i++) {
      const x = config.smallerX + (i % 3 - 1) * config.spacing;
      const y = smallerY + (Math.floor(i / 3) - .5) * config.spacing;
      bubbles.push(orb(random, projectX(x), y));
    }

    for (let i = 0; i < config.fringeCount; i++) {
      const x = config.fringeX + i * config.fringeSpacing;
      const y = config.fringeY + range(random, -17, 20);
      bubbles.push(orb(random, projectX(x), y));
    }

    const state = {
      bubbles, target, time: 0, score: 0, startedAt: -1, lastPop: -1, finishAt: -1, count: 0, depth: 0,
      range: config.waveReach, shownCount: 0, failed: false, gauge: '0/' + target, combo: '',
    };
    drift(state);
    return state;
  }

  function drift(state) {
    const ramp = Math.min(1, state.time / config.deadlineRamp);
    const amplitude = config.driftStart + config.driftGain * ramp;
    const t = state.time * (config.speedStart + config.speedGain * ramp * .5);
    for (const dot of state.bubbles) {
      if (dot.hitAt >= 0) continue;
      dot.x = dot.startX + Math.sin(t * config.xVariation + dot.angle) * amplitude;
      dot.y = dot.startY + Math.cos(t * config.yVariation + dot.angle) * amplitude;
    }
  }

  function wave(radius, reach, age) {
    const progress = Math.min(1, age / config.waveFull);
    return lerp(radius, reach, 1 - (1 - progress) ** 2);
  }

  function multiplier(chainLength) {
    return Math.min(config.maxMultiplier, 1 + Math.floor((chainLength - 1) / config.comboStep));
  }

  function pop(state, dot, parent, depth, api) {
    const prevCombo = multiplier(Math.max(1, state.count));
    dot.hitAt = state.time;
    dot.parent = parent;
    dot.depth = depth;
    state.lastPop = state.time;
    state.count++;
    state.depth = Math.max(state.depth, depth);
    const combo = multiplier(state.count);
    state.score = state.count * combo;
    state.gauge = state.count + '/' + state.target;
    state.combo = combo > 1 ? '×' + combo : '';
    if (api) {
      const sy = projectY(dot.y, api);
      if (state.count === 1) {
        api.pop?.('+1', dot.x, sy - 10, jelly[dot.color][0]);
      } else if (combo > prevCombo) {
        api.pop?.('×' + combo, dot.x, sy - 14, '#ffd79d');
      } else {
        api.pop?.('+' + combo, dot.x, sy - 10, jelly[dot.color][0]);
      }
    }
  }

  function input(state, _from, to, api) {
    if (state.startedAt >= 0) return;
    state.startedAt = state.time;
    const toCy = unprojectY(to.y, api);
    let closest = null;
    let distance = config.selectRadius ** 2;
    for (const dot of state.bubbles) {
      const gap = pow2(dot.x - to.x) + pow2(dot.y - toCy);
      if (gap < distance) {
        distance = gap;
        closest = dot;
      }
    }
    if (!closest) {
      state.failed = true;
      state.finishAt = state.time + config.failureHold;
      api.feedback('Missed. Tap a bubble.');
      api.effect?.('fail', to.x, to.y);
      return;
    }
    state.range = lerp(config.waveReach, config.lateReach, Math.min(1, state.time / config.deadlineRamp));
    pop(state, closest, -1, 1, api);
    api.effect?.('hit', closest.x, projectY(closest.y, api));
  }

  function update(state, api) {
    if (state.finishAt >= 0) {
      if (state.time >= state.finishAt) api.finish();
      return;
    }
    drift(state);
    state.shownCount += (state.count - state.shownCount) * .18;
    if (state.startedAt < 0) return;
    for (let i = 0; i < state.bubbles.length; i++) {
      const origin = state.bubbles[i];
      const age = state.time - origin.hitAt;
      if (origin.hitAt < 0 || age < config.waveStart || age > config.waveLife) continue;
      for (const next of state.bubbles) {
        if (next.hitAt >= 0) continue;
        const reach = wave(origin.radius, state.range, age) + next.radius;
        const gap = pow2(origin.x - next.x) + pow2(origin.y - next.y);
        if (reach * reach >= gap) {
          pop(state, next, i, origin.depth + 1, api);
          const sy = projectY(next.y, api);
          if (state.count === state.target) {
            api.feedback('Target reached');
            api.effect?.('combo', next.x, sy, 8);
            api.hitStop?.(2);
          } else {
            api.effect?.('hit', next.x, sy, Math.min(8, next.depth));
          }
        }
      }
    }
    if (state.time - state.lastPop >= config.settle) {
      const m = stageMetrics(api);
      if (state.count < state.target) {
        state.failed = true;
        api.feedback((state.target - state.count) + ' short');
        api.effect?.('fail', config.stageGaugeX, m.gaugeY);
      }
      state.finishAt = state.time + config.failureHold;
    }
  }

  // ── drawing ──────────────────────────────────────────────────────────────────
  function ring(ctx, x, y, radius, start, end, color, width) {
    ctx.beginPath();
    ctx.arc(x, y, radius, start, end);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  }

  function drawGauge(state, api, m) {
    const { ctx, label } = api;
    const x = config.stageGaugeX;
    const y = m.gaugeY;
    const radius = config.stageGaugeRadius;
    const progress = Math.min(1, state.shownCount / state.target);
    const start = -Math.PI / 2;
    if (progress > .05) {
      api.glow?.(x, y, radius + 12, state.failed ? '#ffd0bf55' : '#b8f9ff55');
    }
    ring(ctx, x, y, radius, 0, fullTurn, '#a3d6f347', 2.5);
    if (progress > .005) {
      ctx.lineCap = 'round';
      ring(ctx, x, y, radius, start, start + fullTurn * progress, state.failed ? '#ffd0bf' : '#b8f9ff', 3.5);
      ctx.lineCap = 'butt';
    }
    if (label) {
      label(state.gauge, x, y, 18, '#e6faff', 850);
      if (state.combo) label(state.combo, x, y + radius + 15, 14, '#ffd79d', 900);
    }
  }

  const orbSpriteSize = 40;

  function sea(ctx, api) {
    const { rect, circle } = api;
    const { gradient, polygon } = ArcadeArt;
    const h = api.height ?? 600;
    const bottom = api.safe?.bottom ?? 56;
    rect(0, 0, 360, h, gradient(ctx, ['#19265f', '#153b65', '#07182f'], 0, 0, 110, h));
    for (let i = 0; i < 5; i++) {
      const x = i * 66 - 32;
      polygon(ctx, '#79f2ff0e', [x, 0], [x + 22, 0], [x + 125, h * .87], [x + 94, h * .78]);
    }
    for (let i = 0; i < 52; i++) {
      circle((i * 101 + 8) % 360, (i * 67 + 62) % (h - 5), i % 6 ? .9 : 1.8, '#9ef6ef45');
    }
    const ridgeBase = h - bottom;
    for (let i = 0; i < 9; i++) {
      const x = i * 48 - 14;
      const peak = ridgeBase - 26 - (i * 39) % 62;
      polygon(ctx, '#101a3f', [x, h], [x + 18, peak], [x + 29, peak - 8], [x + 58, h]);
      polygon(ctx, '#1a3556', [x + 18, peak], [x + 29, peak - 8], [x + 40, h]);
    }
  }

  function createOrbAtlas() {
    const canvas = document.createElement('canvas');
    canvas.width = orbSpriteSize * jelly.length;
    canvas.height = orbSpriteSize;
    const c = canvas.getContext('2d');
    const cy = 19;
    const radius = 16;
    function dot(x, y, size, color) {
      c.beginPath();
      c.arc(x, y, size, 0, fullTurn);
      c.fillStyle = color;
      c.fill();
    }
    for (const [i, colors] of jelly.entries()) {
      const cx = i * orbSpriteSize + 20;
      dot(cx, cy + 2, radius, '#14213d9e');
      ArcadeArt.orb({ ctx: c, circle: dot }, cx, cy, radius, ...colors);
    }
    return canvas;
  }

  function draw(state, api) {
    const { ctx, circle } = api;
    const m = stageMetrics(api);
    const layerKey = 'stage-art:' + m.height + ':' + m.safe.bottom;
    if (api.layer) api.layer(layerKey, sea);
    else sea(ctx, api);

    ctx.save();
    ctx.translate(180, (m.playTop + m.playBottom) * .5);
    ctx.scale(1, .79);
    ring(ctx, 0, 0, 170, 0, fullTurn, '#adbad633', 1);
    ring(ctx, 0, 0, 166, 0, fullTurn, '#adbad617', 1);
    ctx.restore();

    drawGauge(state, api, m);

    const sprites = api.cacheCanvas?.('orbs', createOrbAtlas);
    const waveScale = m.playSpan / config.canonHeight;
    for (const dot of state.bubbles) {
      const colors = jelly[dot.color];
      const { x, radius } = dot;
      const sy = projectY(dot.y, api);
      if (dot.hitAt < 0) {
        if (sprites) {
          const size = radius * 2.5;
          ctx.drawImage(sprites, dot.color * orbSpriteSize, 0, orbSpriteSize, orbSpriteSize,
            x - radius * 1.25, sy - radius * 1.19, size, size);
        } else {
          circle(x, sy + 2, radius, '#14213d9e');
          ArcadeArt.orb(api, x, sy, radius, ...colors);
        }
        continue;
      }
      const age = state.time - dot.hitAt;
      if (age >= config.waveLife) continue;
      const ringColor = resolveTrailColor(api, colors[0]);
      api.glow?.(x, sy, radius * 2.1, ringColor + '44');
      ctx.globalAlpha = 1 - age / config.waveLife;
      if (dot.parent >= 0) {
        const parent = state.bubbles[dot.parent];
        const py = projectY(parent.y, api);
        ctx.beginPath();
        ctx.moveTo(parent.x, py);
        ctx.lineTo(x, sy);
        ctx.strokeStyle = ringColor;
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      ring(ctx, x, sy, wave(radius, state.range * waveScale, age), 0, fullTurn, ringColor, 1.4);
      circle(x, sy, Math.max(1, radius * (1 - age / config.waveLife)), colors[1]);
      ctx.globalAlpha = 1;
    }
  }

  function preview(state, api) {
    // Pick the densest bubble and step the chain reaction forward to showcase expanding waves.
    let best = state.bubbles[0];
    let bestScore = -1;
    for (const dot of state.bubbles) {
      let score = 0;
      for (const other of state.bubbles) {
        if (other === dot) continue;
        if (pow2(other.x - dot.x) + pow2(other.y - dot.y) < 42 ** 2) score++;
      }
      if (score > bestScore) { bestScore = score; best = dot; }
    }
    const stubApi = {
      height: api?.height ?? 779,
      safe: api?.safe ?? { top: 88, bottom: 56 },
      feedback() {}, effect() {}, finish() {},
    };
    state.startedAt = 0;
    state.range = config.waveReach;
    pop(state, best, -1, 1);
    for (let step = 1; step <= 48; step++) {
      state.time = step / 60;
      update(state, stubApi);
      if (state.count >= 8 && state.bubbles.some(b => b.hitAt >= 0 && state.time - b.hitAt < config.waveLife - 0.12)) {
        break;
      }
    }
    state.shownCount = state.count;
  }

  function summary(state) {
    return state.count + ' popped · ' + state.depth + '× chain';
  }

  registerGame({
    id: 'pop-chain',
    title: 'Pop Chain',
    genre: 'STRATEGY',
    hint: 'Tap one bubble to start a chain.',
    color: '#9bfff1',
    dark: '#15214e',
    surface: 'linear-gradient(145deg, #242c64, #0b2544)',
    seconds: config.seconds,
    version: 3,
    scoreEpoch: 3,
    gesture: 'tap',
    config,
    stageMetrics,
    projectY,
    unprojectY,
    create,
    draw,
    update,
    input,
    preview,
    summary,
  });
})();
