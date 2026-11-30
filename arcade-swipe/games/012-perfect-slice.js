'use strict';

(() => {
  const config = Object.freeze({
    duration: 26,
    lives: 3,
    easyThrough: 5,
    firstWave: .36,
    wavePoolSize: 4,
    objectsPerWave: 5,
    interval: [2.3, 1.22],
    airtime: [2.32, 1.57],
    lift: [228, 279],
    lanes: [62, 121, 180, 239, 298],
    driftMax: 25,
    swayMax: 7,
    heightJitter: 12,
    hazardDelay: .12,
    fruitRadius: 25,
    hitRadius: 31,
    minStroke: 24,
    perfectRadius: 5,
    basePoints: 5,
    precisionPoints: 15,
    extraFruitPoints: 12,
    cutDuration: .28,
    trailDuration: .18,
  });

  const FRUIT = 0;
  const BOMB = 1;
  const DECOY = 2;
  const colors = [
    ['#ffee93', '#ff853d', '#9f3448', '#fff2a5'],
    ['#e9ff96', '#7cd552', '#20705a', '#f3f9ad'],
    ['#ffc8e5', '#f0529b', '#8c3287', '#ffe2de'],
  ];
  const spriteBounds = [-30, -42, 60, 76];

  function mix(a, b, amount) { return a + (b - a) * amount; }

  function stageMetrics(api) {
    const height = api?.height ?? api?.h ?? 600;
    const safe = api?.safe ?? { top: 88, bottom: 56 };
    const deckY = height - safe.bottom - 20;
    const launchY = deckY + 6;
    const playable = Math.max(240, height - safe.top - safe.bottom);
    const liftScale = playable / 360;
    return { height, safe, deckY, launchY, playable, liftScale };
  }

  function ramp(time, difficulty) {
    const progress = Math.max(0, Math.min(1, (time - config.easyThrough) / (config.duration - config.easyThrough)));
    return progress * (.82 + difficulty * .18);
  }

  function makeObject() {
    return { kind: FRUIT, color: 0, fromX: 0, drift: 0, lift: 0, start: 0, x: 0, y: 0, status: 0, cutAt: 0 };
  }

  function spawnWave(state, difficulty, api) {
    const wave = state.waves[state.waveIndex++ % state.waves.length];
    const random = state.random;
    const heat = ramp(state.time, difficulty);
    const fruitCount = state.time <= config.easyThrough ? (state.waveIndex === 1 ? 1 : 2) : heat < .48 ? 2 : 3;
    const hazardCount = state.time <= config.easyThrough ? 0 : heat < .58 ? 1 : 2;
    const sharedDrift = (random() * 2 - 1) * config.driftMax;
    const start = state.nextWave;
    const { launchY } = stageMetrics(api);
    wave.enabled = true;
    wave.cleared = false;
    wave.count = fruitCount + hazardCount;
    wave.airtime = mix(...config.airtime, heat);
    wave.endsAt = start + wave.airtime + config.hazardDelay;
    for (let lane = 0; lane < config.objectsPerWave; lane++) wave.lanes[lane] = lane;
    for (let lane = config.objectsPerWave - 1; lane > 0; lane--) {
      const swap = Math.floor(random() * (lane + 1));
      const value = wave.lanes[lane];
      wave.lanes[lane] = wave.lanes[swap];
      wave.lanes[swap] = value;
    }
    for (let slot = 0; slot < wave.count; slot++) {
      const object = wave.objects[slot];
      const lane = wave.lanes[slot];
      object.kind = slot < fruitCount ? FRUIT : (slot === fruitCount && random() < .65 ? BOMB : DECOY);
      object.color = Math.floor(random() * colors.length);
      object.fromX = config.lanes[lane];
      object.drift = sharedDrift + (random() * 2 - 1) * config.swayMax;
      object.lift = mix(...config.lift, heat) + (random() * 2 - 1) * config.heightJitter;
      object.start = start + (object.kind === FRUIT ? 0 : config.hazardDelay);
      object.status = 0;
      object.x = object.fromX;
      object.y = launchY;
    }
    state.nextWave = start + mix(...config.interval, heat);
  }

  function placeObject(object, progress, api) {
    const { launchY, liftScale } = stageMetrics(api);
    object.x = object.fromX + object.drift * progress;
    object.y = launchY - 4 * object.lift * liftScale * progress * (1 - progress);
  }

  function loseLife(state, api, x, y, message) {
    if (state.lives <= 0) return;
    state.lives--;
    api.effect?.('fail', x, y);
    api.feedback(message);
    if (!state.lives) api.finish();
  }

  function pointSegmentDistSq(px, py, ax, ay, bx, by) {
    const dx = bx - ax;
    const dy = by - ay;
    const lenSq = dx * dx + dy * dy;
    if (lenSq <= 0) return (px - ax) ** 2 + (py - ay) ** 2;
    const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
    const mx = px - ax - t * dx;
    const my = py - ay - t * dy;
    return mx * mx + my * my;
  }

  function strokeLength(points) {
    let total = 0;
    for (let i = 1; i < points.length; i++) {
      total += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
    }
    return total;
  }

  function paintFruit(api, x, y, color) {
    const { ctx, circle } = api;
    const r = config.fruitRadius;
    const [top, fill, shade, pulp] = colors[color];
    circle(x + 2, y + 5, r, '#301a345b');
    ArcadeArt.orb(api, x, y, r, top, fill, shade);
    for (let i = 0; i < 10; i++) {
      const angle = i * 2.39996;
      circle(x + Math.cos(angle) * (9 + i), y + Math.sin(angle) * (9 + i), .65, '#ffece771');
    }
    ctx.beginPath();
    ctx.moveTo(x - 2, y - r + 3);
    ctx.quadraticCurveTo(x + 6, y - r - 12, x + 18, y - r - 8);
    ctx.quadraticCurveTo(x + 15, y - r, x - 2, y - r + 3);
    ctx.closePath();
    ctx.fillStyle = '#6ed7a2';
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(x - 11, y + 1);
    ctx.quadraticCurveTo(x, y + 5, x + 11, y + 1);
    ctx.strokeStyle = pulp;
    ctx.lineWidth = 1.6;
    ctx.lineCap = 'round';
    ctx.stroke();
  }

  function paintHazard({ ctx, circle, rect }, x, y, kind) {
    const r = config.fruitRadius;
    if (kind === BOMB) {
      circle(x + 2, y + 4, r + 2, '#3214289e');
      circle(x, y, r, '#ff8a82');
      circle(x, y, r - 4, '#34263b');
      rect(x - 5, y - r - 4, 10, 9, '#34263b', 3);
      ctx.beginPath();
      ctx.moveTo(x, y - r - 4);
      ctx.quadraticCurveTo(x - 3, y - r - 14, x + 9, y - r - 12);
      ctx.strokeStyle = '#ffbe77';
      ctx.lineWidth = 3;
      ctx.stroke();
    } else {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(Math.PI / 4);
      rect(-19, -19, 38, 38, '#af8fcd', 8);
      rect(-15, -15, 30, 30, '#514168', 5);
      ctx.restore();
    }
    ctx.beginPath();
    ctx.moveTo(x - 7, y - 7);
    ctx.lineTo(x + 7, y + 7);
    ctx.moveTo(x + 7, y - 7);
    ctx.lineTo(x - 7, y + 7);
    ctx.strokeStyle = '#fff2e3';
    ctx.lineCap = 'round';
    ctx.lineWidth = 3;
    ctx.stroke();
  }

  const fruitPainters = colors.map((_, color) => (_ctx, tools) => paintFruit(tools, 0, 0, color));
  const hazardPainters = [BOMB, DECOY].map(kind => (_ctx, tools) => paintHazard(tools, 0, 0, kind));

  function drawObject(api, { x, y, kind, color }) {
    const fruit = kind === FRUIT;
    if (!api.layer) {
      if (fruit) paintFruit(api, x, y, color);
      else paintHazard(api, x, y, kind);
      return;
    }
    const { ctx } = api;
    const paint = fruit ? fruitPainters[color] : hazardPainters[kind - BOMB];
    ctx.save();
    ctx.translate(x, y);
    api.layer(paint, paint, spriteBounds);
    ctx.restore();
  }

  function drawSplit(api, object, age) {
    if (age >= config.cutDuration) return;
    const { ctx } = api;
    const [top, , shade, pulp] = colors[object.color];
    const progress = age / config.cutDuration;
    const easing = 1 - (1 - progress) ** 3;
    const r = config.fruitRadius * (1 - .16 * progress);
    ctx.save();
    ctx.globalAlpha = 1 - progress;
    ctx.translate(object.x, object.y + easing * 14);
    for (let side = -1; side <= 1; side += 2) {
      ctx.save();
      ctx.translate(side * easing * 33, 0);
      ctx.rotate(side * easing * .48);
      ctx.beginPath();
      ctx.arc(0, 0, r, side < 0 ? Math.PI / 2 : -Math.PI / 2, side < 0 ? 3 * Math.PI / 2 : Math.PI / 2);
      ctx.closePath();
      ctx.fillStyle = pulp;
      ctx.fill();
      ctx.strokeStyle = shade;
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(side * 9, -4, r * .16, 0, Math.PI * 2);
      ctx.fillStyle = top;
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  function drawHeart(ctx, x, y, size, fill, strokeColor) {
    ctx.beginPath();
    ctx.moveTo(x, y + size * .48);
    ctx.bezierCurveTo(x - size * 1.15, y - size * .2, x - size * .65, y - size * .95, x, y - size * .35);
    ctx.bezierCurveTo(x + size * .65, y - size * .95, x + size * 1.15, y - size * .2, x, y + size * .48);
    ctx.closePath();
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (strokeColor) {
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
  }

  function drawBladeRibbon(ctx, points, strength, glowColor) {
    if (!points || points.length < 2) return;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i++) {
      ctx.lineTo(points[i].x, points[i].y);
    }
    ctx.strokeStyle = glowColor;
    ctx.globalAlpha = strength * .56;
    ctx.lineWidth = 11;
    ctx.stroke();
    ctx.strokeStyle = '#ffd7ff';
    ctx.globalAlpha = strength * .85;
    ctx.lineWidth = 4.5;
    ctx.stroke();
    ctx.strokeStyle = '#fff5e4';
    ctx.globalAlpha = strength;
    ctx.lineWidth = 2.2;
    ctx.stroke();
    ctx.restore();
  }

  function kitchen(ctx, api) {
    const { rect, circle } = api;
    const { gradient, ellipse, grid } = ArcadeArt;
    const { height, safe, deckY } = stageMetrics(api);
    rect(0, 0, 360, height, gradient(ctx, ['#281c4b', '#5d2357', '#1e1938'], 0, 0, 250, height));
    grid(ctx, '#fad6ff19', 30, Math.max(0, safe.top - 12), deckY - 6);
    ellipse(ctx, 180, deckY + 5, 195, 27, '#0d112b95');
    rect(0, deckY, 360, height - deckY, gradient(ctx, ['#492451', '#1e1736'], 0, deckY, 0, height));
    rect(0, deckY, 360, 2, '#d785c580');
    for (const x of config.lanes) {
      ellipse(ctx, x, deckY + 8, 19, 6, '#c875ce5c');
      ellipse(ctx, x, deckY + 7, 14, 3, '#301d46');
      circle(x, Math.min(height - 10, deckY + 31), 1.8, '#e6a0da8a');
    }
  }

  registerGame({
    id: 'perfect-slice',
    version: 3,
    scoreEpoch: 3,
    title: 'Perfect Slice',
    genre: 'REFLEX',
    hint: 'Swipe through fruit. Avoid anything marked with X.',
    color: '#ffad8c',
    dark: '#281c4b',
    surface: 'linear-gradient(158deg, #38214d, #54245b, #221b3c)',
    ink: '#fff3e7',
    seconds: config.duration,
    config,
    stageMetrics,
    gesture: 'drag',
    trace: true,
    capturesDrag(from, api) {
      const safeTop = api?.safe?.top ?? 88;
      const height = api?.height ?? api?.h ?? 600;
      const safeBottom = api?.safe?.bottom ?? 56;
      return from.y >= safeTop && from.y <= height - safeBottom;
    },
    create(random) {
      return {
        random, lives: config.lives, waveIndex: 0, nextWave: config.firstWave, trailUntil: 0,
        trailPoints: null,
        waves: Array.from({ length: config.wavePoolSize }, () => ({
          enabled: false, cleared: false, endsAt: 0, airtime: 0, count: 0,
          lanes: new Uint8Array(config.objectsPerWave),
          objects: Array.from({ length: config.objectsPerWave }, makeObject),
        })),
      };
    },
    preview(state, api) {
      state.time = 7;
      state.nextWave = 6.35;
      spawnWave(state, 0, api);
      const wave = state.waves[0];
      for (let i = 0; i < wave.count; i++) {
        const object = wave.objects[i];
        placeObject(object, (state.time - object.start) / wave.airtime, api);
      }
    },
    update(state, api) {
      for (const wave of state.waves) {
        if (!wave.enabled) continue;
        if (state.time > wave.endsAt) {
          wave.enabled = false;
          if (!wave.cleared) {
            const { deckY } = stageMetrics(api);
            loseLife(state, api, 180, deckY - 80, 'Wave missed');
          }
          continue;
        }
        for (let i = 0; i < wave.count; i++) {
          const object = wave.objects[i];
          if (!object.status && state.time >= object.start) {
            placeObject(object, (state.time - object.start) / wave.airtime, api);
          }
        }
      }
      if (state.lives && state.time >= state.nextWave && state.time < config.duration) {
        spawnWave(state, Math.min(1, Math.max(0, api.difficulty ?? 0)), api);
      }
      if (state.time >= config.duration && state.lives) api.finish();
    },
    draw(state, api) {
      const { ctx } = api;
      const { height, safe } = stageMetrics(api);
      const backdropKey = 'stage-art:' + Math.round(height) + ':' + Math.round(safe.bottom);
      if (api.layer) api.layer(backdropKey, kitchen);
      else kitchen(ctx, api);

      const heartY = safe.top + 18;
      for (let life = 0; life < config.lives; life++) {
        const hx = 152 + life * 28;
        if (life < state.lives) {
          api.glow?.(hx, heartY - 1, 14, '#ff7ca8');
          drawHeart(ctx, hx, heartY, 9, '#ff7ca8', '#ffe4ee');
        } else {
          drawHeart(ctx, hx, heartY, 9, '#ffffff1a', '#ffba9260');
        }
      }

      for (const wave of state.waves) {
        if (!wave.enabled) continue;
        for (let i = 0; i < wave.count; i++) {
          const object = wave.objects[i];
          if (state.time < object.start || state.time > object.start + wave.airtime) continue;
          if (object.status) {
            if (object.kind === FRUIT) drawSplit(api, object, state.time - object.cutAt);
          } else {
            if (object.kind === FRUIT) api.glow?.(object.x, object.y, config.fruitRadius * 1.35, colors[object.color][1]);
            else if (object.kind === BOMB) api.glow?.(object.x, object.y, config.fruitRadius * 1.1, '#ff5b61');
            drawObject(api, object);
          }
        }
      }

      const trailColor = api.cosmetic?.trail || '#ff62c4';
      if (state.trailUntil > state.time && state.trailPoints?.length >= 2) {
        const strength = (state.trailUntil - state.time) / config.trailDuration;
        api.trail?.(state.trailPoints, trailColor, 10 * strength);
        drawBladeRibbon(ctx, state.trailPoints, strength, trailColor);
      }
      if (api.dragOrigin && api.dragPoint) {
        const livePath = Array.isArray(api.dragPath) && api.dragPath.length >= 2
          ? api.dragPath : [api.dragOrigin, api.dragPoint];
        api.trail?.(livePath, trailColor, 10);
        drawBladeRibbon(ctx, livePath, .85, trailColor);
      }
    },
    input(state, from, to, api) {
      const points = Array.isArray(api.path) && api.path.length >= 2 ? api.path : [from, to];
      if (!state.lives || strokeLength(points) < config.minStroke) return;
      state.trailPoints = points.length <= 64
        ? points.map(p => ({ x: p.x, y: p.y }))
        : Array.from({ length: 64 }, (_, i) => {
          const p = points[Math.round(i * (points.length - 1) / 63)];
          return { x: p.x, y: p.y };
        });
      state.trailUntil = state.time + config.trailDuration;
      let cuts = 0;
      let hitHazard = false;
      let hitBomb = false;
      let perfect = false;
      for (const wave of state.waves) {
        if (!wave.enabled) continue;
        for (let i = 0; i < wave.count; i++) {
          const object = wave.objects[i];
          if (object.status || state.time < object.start || state.time > object.start + wave.airtime) continue;
          let bestSq = Infinity;
          for (let p = 1; p < points.length; p++) {
            const sq = pointSegmentDistSq(object.x, object.y,
              points[p - 1].x, points[p - 1].y, points[p].x, points[p].y);
            if (sq < bestSq) bestSq = sq;
          }
          if (bestSq >= config.hitRadius ** 2) continue;
          object.status = 1;
          object.cutAt = state.time;
          if (object.kind !== FRUIT) {
            if (object.kind === BOMB) hitBomb = true;
            loseLife(state, api, object.x, object.y, object.kind === BOMB ? 'Bomb hit' : 'Decoy hit');
            hitHazard = true;
            if (!state.lives) {
              if (hitBomb) api.hitStop?.(3);
              return;
            }
            continue;
          }
          const distance = Math.sqrt(bestSq);
          const exact = distance <= config.perfectRadius;
          const pts = config.basePoints + Math.round(config.precisionPoints * (1 - distance / config.hitRadius));
          state.score += pts;
          wave.cleared = true;
          perfect ||= exact;
          cuts++;
          api.effect?.(exact ? 'perfect' : 'hit', object.x, object.y, 1 + cuts * .12);
          api.pop?.((exact ? 'PERFECT +' : '+') + pts, object.x, object.y - 18, exact ? '#ffee93' : '#fff3e7');
        }
      }
      if (hitBomb) api.hitStop?.(3);
      if (cuts > 1) {
        const comboBonus = (cuts - 1) * config.extraFruitPoints;
        state.score += comboBonus;
        api.effect?.('combo', to.x, to.y, 1.4);
        api.pop?.(cuts + '× COMBO +' + comboBonus, to.x, to.y - 26, '#ffad8c');
        api.hitStop?.(3);
      }
      if (hitHazard) return;
      if (cuts > 1) api.feedback(cuts + ' in one');
      else if (perfect) api.feedback('Perfect cut');
    },
  });
})();
