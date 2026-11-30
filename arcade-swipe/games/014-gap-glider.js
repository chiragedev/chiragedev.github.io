'use strict';

(() => {
  // ── constants ────────────────────────────────────────────────────────────────
  const config = Object.freeze({
    seconds: 30,
    step: 1 / 60,
    stageWidth: 360,
    // canonical corridor — mapped to screen at runtime
    ceiling: 78, floor: 424, lane: 246,
    playerX: 105,
    radiusX: 15,
    radiusY: 9,
    startVelocity: -24,
    gravity: 650,
    flapVelocity: -198,
    terminalVelocity: 292,
    tapSlop: 20,
    flapCooldown: .1,
    firstGate: 414,
    gateWidth: 50,
    easySeconds: 5,
    openingSpeed: 140,
    closingSpeed: 228,
    openingGap: 176,
    closingGap: 108,
    openingSpacing: 1.46,
    closingSpacing: .95,
    spacingJitter: .14,
    maxCenterOffset: 49,
    safeEnvelope: 18,
    safetyMargin: 3,
    driftAmplitude: 11,
    minDriftFraction: .35,
    driftRate: 1.45,
    reserveGates: 4,
    crashDelay: .22,
    gatesPerCombo: 3,
    trailSize: 12,
    trailPeriod: 4,
    trailFade: .66,
    pitchEase: .19,
    pitchVelocityScale: 430,
    pitchMin: -.48,
    pitchMax: .59,
    // fairness: glider must not die before this time idle
    launchGrace: 1.15,
  });

  const palette = {
    dark: '#301c3b',
    orange: '#ffd28e',
    light: '#e2fffd',
    steel: '#544667',
    steelDark: '#241f41',
    steelLight: '#9785b0',
    gateSignal: '#8effee',
  };

  // ── stage metrics ─────────────────────────────────────────────────────────────
  // Returns canonical lane/ceiling/floor in screen pixels for the current phone.
  // All physics uses these values so the course is fully deterministic across heights.
  function stageMetrics(api) {
    const height = api?.height ?? 600;
    const safe = api?.safe ?? { top: 88, bottom: 56 };
    const playTop = safe.top + 10;
    const playBottom = height - safe.bottom - 12;
    return { height, safe, ceiling: playTop, floor: playBottom, ceilingY: playTop, floorY: playBottom,
      scale: (playBottom - playTop) / (config.floor - config.ceiling) };
  }

  // ── difficulty ramp ──────────────────────────────────────────────────────────
  function ramp(time) {
    const progress = Math.max(0, Math.min(1, (time - config.easySeconds) / (config.seconds - config.easySeconds)));
    return progress * progress * (3 - 2 * progress);
  }
  function speed(time) { return config.openingSpeed + (config.closingSpeed - config.openingSpeed) * ramp(time); }
  function courseDistance(time) {
    const window2 = config.seconds - config.easySeconds;
    const progress = Math.max(0, Math.min(1, (time - config.easySeconds) / window2));
    const easeArea = progress ** 3 - progress ** 4 / 2;
    return time * config.openingSpeed + (config.closingSpeed - config.openingSpeed) * window2 * easeArea;
  }
  function encounterTime(x) {
    const distance = x - config.playerX;
    let left = 0, right = config.seconds;
    for (let i = 0; i < 12; i++) {
      const middle = (left + right) / 2;
      if (courseDistance(middle) < distance) left = middle; else right = middle;
    }
    return (left + right) / 2;
  }

  // ── course generation ─────────────────────────────────────────────────────────
  // Gates store fractions (0..1) of the play corridor so they're phone-agnostic.
  function generateCourse(random) {
    const gates = [];
    const end = courseDistance(config.seconds) + config.playerX;
    let x = config.firstGate;
    for (let beyondEnd = 0; beyondEnd < config.reserveGates;) {
      if (x > end) beyondEnd++;
      const time = encounterTime(x);
      const fraction = ramp(time);
      const halfGap = (config.openingGap + (config.closingGap - config.openingGap) * fraction) / 2;
      const shift = Math.min(config.maxCenterOffset, halfGap - config.safeEnvelope - config.radiusY - config.safetyMargin);
      const drift = config.driftAmplitude * (config.minDriftFraction + random() * (1 - config.minDriftFraction));
      const center = config.lane + (2 * random() - 1) * (shift - drift);
      gates.push({ x, center, halfGap, drift, phase: random() * Math.PI * 2 });
      const interval = config.openingSpacing + (config.closingSpacing - config.openingSpacing) * fraction;
      x += speed(time) * (interval + config.spacingJitter * (2 * random() - 1));
    }
    return gates;
  }

  function gateCenter(gate, time) {
    return gate.center + Math.sin(time * config.driftRate + gate.phase) * gate.drift;
  }
  function screenY(y, m) { return m.ceiling + (y - config.ceiling) * m.scale; }
  function projectY(y, api) { return screenY(y, stageMetrics(api)); }

  // ── state ────────────────────────────────────────────────────────────────────
  function create(random) {
    return {
      course: generateCourse(random),
      y: config.lane,
      velocity: config.startVelocity,
      pitch: 0,
      nextGate: 0,
      scroll: 0,
      lastFlap: -Infinity,
      crashAt: -1,
      trail: new Float32Array(config.trailSize * 3),
      trailCursor: 0,
      trailCount: 0,
      trailStep: 0,
    };
  }

  function getScreenY(state, m) {
    return screenY(state.y, m);
  }

  function crash(state, api, message, m) {
    state.crashAt = state.time;
    api.feedback(message);
    const sy = getScreenY(state, m);
    api.effect?.('fail', config.playerX, sy);
    api.hitStop?.(3);
  }

  function update(state, api) {
    if (state.crashAt >= 0) {
      if (state.time - state.crashAt >= config.crashDelay) api.finish();
      return;
    }
    const m = stageMetrics(api);
    const step = config.step;
    if (state.lastFlap !== -Infinity || state.time >= config.launchGrace) {
      state.velocity = Math.min(config.terminalVelocity, state.velocity + config.gravity * step);
      state.y += state.velocity * step;
    }
    const pitch = Math.max(config.pitchMin, Math.min(config.pitchMax, state.velocity / config.pitchVelocityScale));
    state.pitch += (pitch - state.pitch) * config.pitchEase;
    state.scroll = courseDistance(state.time);
    if (state.y < config.ceiling + config.radiusY || state.y > config.floor - config.radiusY) {
      crash(state, api, state.y < config.lane ? 'Too high' : 'Too low', m);
      return;
    }
    const sy = getScreenY(state, m);
    const gate = state.course[state.nextGate];
    if (gate) {
      const relativeX = gate.x - state.scroll - config.playerX;
      if (relativeX < -config.gateWidth - config.radiusX) {
        state.nextGate++;
        state.score++;
        api.feedback('Clear');
        api.effect?.(state.score % config.gatesPerCombo === 0 ? 'combo' : 'perfect', config.playerX + 16, sy);
        api.pop?.('+1', config.playerX + 30, sy - 10, palette.gateSignal);
      } else if (relativeX < config.radiusX) {
        const gapCenter = gateCenter(gate, state.time);
        if (Math.abs(state.y - gapCenter) + config.radiusY > gate.halfGap) {
          crash(state, api, 'Gate hit', m);
          return;
        }
      }
    }
    if (++state.trailStep === config.trailPeriod) {
      const i = state.trailCursor * 3;
      state.trail[i] = state.scroll;
      state.trail[i + 1] = state.y;
      state.trail[i + 2] = state.time;
      state.trailCursor = (state.trailCursor + 1) % config.trailSize;
      state.trailCount = Math.min(config.trailSize, state.trailCount + 1);
      state.trailStep = 0;
    }
  }

  function input(state, from, to, api) {
    if (state.crashAt >= 0 || state.time - state.lastFlap < config.flapCooldown) return;
    if (Math.abs(from.x - to.x) > config.tapSlop || Math.abs(from.y - to.y) > config.tapSlop) return;
    const m = stageMetrics(api);
    const sy = getScreenY(state, m);
    state.velocity = config.flapVelocity;
    state.lastFlap = state.time;
    api.effect?.('hit', config.playerX, sy);
  }

  // ── drawing ──────────────────────────────────────────────────────────────────
  function paintSky(ctx, api) {
    const { rect, circle } = api;
    const { gradient, polygon } = ArcadeArt;
    const h = api.height ?? 600;
    const m = stageMetrics(api);
    rect(0, 0, 360, h, gradient(ctx, ['#231d44', '#783b62', '#c9696c', '#342441'], 0, 0, 160, h * .9));
    for (let i = 0; i < 38; i++) circle((i * 79 + 4) % 350, (i * 71 + 20) % (m.ceiling - 10), i % 7 ? .75 : 1.3, '#ffeadf67');
    ctx.beginPath();
    ctx.ellipse(250, m.ceiling - 90, 84, 19, -.38, 0, Math.PI * 2);
    ctx.strokeStyle = '#ffd4b58c'; ctx.lineWidth = 2; ctx.stroke();
    circle(250, m.ceiling - 90, 45, gradient(ctx, ['#ffe7b0', '#e9919c', '#a94d88'], 229, m.ceiling - 141, 264, m.ceiling - 44));
    ctx.beginPath();
    ctx.ellipse(250, m.ceiling - 90, 85, 22, -.38, 0, Math.PI);
    ctx.strokeStyle = '#ffe9cbae'; ctx.lineWidth = 4; ctx.stroke();
    // mountain silhouettes scale with floor height
    const f = m.floor;
    polygon(ctx, '#8a4668', [0, f - 104], [45, f - 139], [75, f - 133], [95, f - 105], [158, f - 81], [201, f - 112],
      [244, f - 113], [258, f - 137], [292, f - 151], [360, f - 118], [360, f], [0, f]);
    polygon(ctx, '#5b3759', [0, f - 42], [58, f - 79], [98, f - 92], [121, f - 58], [167, f - 45], [232, f - 57],
      [270, f - 79], [310, f - 73], [360, f - 93], [360, f], [0, f]);
    polygon(ctx, '#352846', [0, f - 13], [52, f - 31], [102, f - 23], [176, f - 32], [240, f - 22], [290, f - 50], [360, f - 38], [360, f], [0, f]);
    // floor panel
    rect(0, m.floor, 360, h - m.floor, '#211e39');
    rect(0, m.floor, 360, 2, '#d498ae68');
    rect(0, m.ceiling - 1, 360, 2, '#d498ae3a');
  }

  function drawSky(state, api) {
    const { ctx } = api;
    if (api.layer) api.layer('stage-art:' + api.height + ':' + api.safe.bottom, paintSky);
    else paintSky(ctx, api);
    const m = stageMetrics(api);
    const wind = (state.scroll * .13) % 110;
    ctx.lineWidth = 1;
    ctx.strokeStyle = '#deebed38';
    ctx.beginPath();
    for (let i = 0; i < 5; i++) {
      const x = i * 110 - wind;
      const y1 = m.ceiling + (m.floor - m.ceiling) * .33;
      const y2 = m.ceiling + (m.floor - m.ceiling) * .57;
      ctx.moveTo(x + 6, y1); ctx.lineTo(x + 42, y1);
      ctx.moveTo(x - 39, y2); ctx.lineTo(x - 15, y2);
    }
    ctx.stroke();
  }

  function drawGate(state, gate, api, m) {
    const x = gate.x - state.scroll;
    const ctx = api.ctx;
    const y = screenY(gateCenter(gate, state.time), m);
    const width = config.gateWidth;
    const top = y - gate.halfGap * m.scale;
    const bottom = y + gate.halfGap * m.scale;
    api.glow?.(x + width / 2, top, 17, palette.gateSignal);
    api.glow?.(x + width / 2, bottom, 17, palette.gateSignal);
    ctx.fillStyle = palette.steelDark;
    ctx.fillRect(x + 8, m.ceiling, width - 8, top - m.ceiling);
    ctx.fillRect(x + 8, bottom, width - 8, m.floor - bottom);
    ctx.fillStyle = ArcadeArt.gradient(ctx, [palette.steelLight, palette.steel, palette.steelDark], x, 0, x + width, 0);
    ctx.fillRect(x, m.ceiling, width - 10, top - m.ceiling);
    ctx.fillRect(x, bottom, width - 10, m.floor - bottom);
    ctx.fillStyle = '#7fb2b84a';
    ctx.fillRect(x + 4, m.ceiling, 3, top - m.ceiling);
    ctx.fillRect(x + 4, bottom, 3, m.floor - bottom);
    ctx.fillStyle = palette.steelLight;
    ctx.fillRect(x, top - 9, width, 8);
    ctx.fillRect(x, bottom + 1, width, 8);
    ctx.fillStyle = palette.gateSignal;
    ctx.fillRect(x, top - 2, width, 2);
    ctx.fillRect(x, bottom, width, 2);
    ctx.fillStyle = palette.orange;
    ctx.fillRect(x + 8, top - 13, 18, 3);
    ctx.fillRect(x + 8, bottom + 10, 18, 3);
  }

  function drawGlider(state, api, m) {
    const ctx = api.ctx;
    const points = [];
    const sy = getScreenY(state, m);
    for (let i = 0; i < state.trailCount; i++) {
      const k = ((state.trailCursor - state.trailCount + i + config.trailSize) % config.trailSize) * 3;
      const age = state.time - state.trail[k + 2];
      const alpha = 1 - age / config.trailFade;
      if (alpha <= 0) continue;
      const tx = config.playerX - (state.scroll - state.trail[k]) - 12;
      const ty = screenY(state.trail[k + 1], m);
      points.push({ x: tx, y: ty });
      ctx.globalAlpha = alpha * .65;
      ctx.fillStyle = palette.light;
      ctx.fillRect(tx - 5, ty, 10, 2);
    }
    ctx.globalAlpha = 1;
    points.push({ x: config.playerX - 10, y: sy });
    api.trail?.(points, api.cosmetic?.trail ?? palette.gateSignal, 3);
    api.glow?.(config.playerX, sy, 20, palette.orange);
    ctx.save();
    ctx.translate(config.playerX, sy);
    ctx.rotate(state.pitch);
    ctx.fillStyle = '#11253573';
    ctx.beginPath();
    ctx.moveTo(-27, -6); ctx.lineTo(-3, 13); ctx.lineTo(27, 0);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = state.crashAt >= 0 ? '#e97158' : palette.orange;
    ctx.beginPath();
    ctx.moveTo(-24, -9); ctx.lineTo(27, -3); ctx.lineTo(3, 9); ctx.lineTo(-8, 5);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = palette.light;
    ctx.beginPath();
    ctx.moveTo(-24, -9); ctx.lineTo(27, -3); ctx.lineTo(-5, -2);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#329995';
    ctx.beginPath();
    ctx.moveTo(-5, -2); ctx.lineTo(7, -4); ctx.lineTo(16, -3); ctx.lineTo(6, 0);
    ctx.closePath(); ctx.fill();
    const flare = 1 - (state.time - state.lastFlap) / config.flapCooldown;
    if (flare > 0) {
      ctx.globalAlpha = flare;
      ctx.fillStyle = palette.gateSignal;
      ctx.fillRect(-36 * flare, 2, 15 * flare, 2);
    }
    ctx.restore();
  }

  function summary(state) {
    return state.score > 0 ? `${state.score} gate${state.score !== 1 ? 's' : ''}` : 'No gates cleared';
  }

  registerGame({
    id: 'gap-glider', title: 'Gap Glider', genre: 'REFLEX',
    hint: 'Tap to lift the glider through each gap.',
    color: palette.orange, dark: palette.dark,
    surface: 'linear-gradient(165deg, #231d44, #733e63, #3a2a4a)',
    ink: '#fff2df',
    seconds: config.seconds, version: 2, scoreEpoch: 2, gesture: 'tap',
    config, stageMetrics, projectY, create, update, input, summary,
    preview(state) {
      state.scroll = state.course[0].x - 228;
      state.y = config.lane - 23;
      state.trailCount = state.trailCursor = 5;
      for (let i = 0; i < 5; i++) {
        state.trail.set([state.scroll - (5 - i) * 7, state.y + (5 - i), -.03 * (5 - i)], i * 3);
      }
      state.pitch = -.14;
    },
    draw(state, api) {
      const { ctx } = api;
      const m = stageMetrics(api);
      drawSky(state, api);
      for (let i = Math.max(0, state.nextGate - 1); i < state.course.length; i++) {
        const gate = state.course[i];
        const x = gate.x - state.scroll;
        if (x > config.stageWidth) break;
        if (x + config.gateWidth >= 0) drawGate(state, gate, api, m);
      }
      drawGlider(state, api, m);
    },
  });
})();
