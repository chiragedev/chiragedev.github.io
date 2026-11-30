'use strict';

(() => {
  const config = Object.freeze({
    seconds: 30,
    span: 360,
    edge: 10,
    startWidth: 180,
    firstPhase: .28,
    openingRange: 28,
    openingSeconds: 8,
    speedStart: 142,
    speedRamp: 6.2,
    heightBoost: 2.8,
    settleSeconds: .13,
    perfectStart: 9,
    perfectEnd: 4.5,
    comboDivisor: 2,
    maxBonus: 5,
    loseSeconds: .36,
    cutSeconds: .46,
    maxBlocks: 240,
    slabHeight: 24,
    cameraFollow: 24,
    zoomFloor: .54,
    zoomRate: .044,
    perspectiveX: .72,
    perspectiveInset: 9,
    slabDepth: 74,
    slabRise: 43,
    perspectiveSlope: .16,
    slabThickness: 18,
  });

  const ceramic = [
    ['#c3f185', '#407e5f', '#70b46f'],
    ['#d9fb9d', '#55997d', '#8ac985'],
    ['#9cf5bd', '#317465', '#4ba788'],
    ['#edfba6', '#65985f', '#9ac76a'],
  ];
  const footing = ['#42617c', '#1e354f', '#395673'];
  const active = ['#fcffc5', '#91aa58', '#c9e78a'];
  const guide = ['#bbf1bf', '#bbf1bf', '#bbf1bf'];
  const failure = ['#ff9c97', '#934a6a', '#cd6987'];
  const stackColor = '#dafc94';

  const mix = (from, to, amount) => from + (to - from) * amount;
  const easeOut = value => 1 - (1 - value) ** 3;

  function stageMetrics(api) {
    const height = api?.height ?? api?.h ?? 600;
    const safe = api?.safe ?? { top: 88, bottom: 56 };
    const groundY = height - safe.bottom - 38;
    const playable = Math.max(240, height - safe.top - safe.bottom);
    const cameraY = Math.round(safe.top + playable * .48);
    const anchorY = Math.round(safe.top + playable * .68);
    return { height, safe, groundY, playable, cameraY, anchorY };
  }

  function parseHex(hex) {
    if (typeof hex !== 'string') return null;
    const clean = hex.trim().replace('#', '');
    if (clean.length === 3) return clean.split('').map(c => parseInt(c + c, 16));
    if (clean.length >= 6) {
      const r = parseInt(clean.slice(0, 2), 16);
      const g = parseInt(clean.slice(2, 4), 16);
      const b = parseInt(clean.slice(4, 6), 16);
      if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) return [r, g, b];
    }
    return null;
  }

  function mixHex(a, b, t) {
    const ca = parseHex(a), cb = parseHex(b);
    if (!ca || !cb) return a;
    const hex = n => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
    return '#' + hex(ca[0] + (cb[0] - ca[0]) * t) + hex(ca[1] + (cb[1] - ca[1]) * t) + hex(ca[2] + (cb[2] - ca[2]) * t);
  }

  function themedPalettes(api) {
    const tile = api?.cosmetic?.tile;
    if (!tile || !parseHex(tile)) return { layers: ceramic, active, guide };
    const shade = api.cosmetic.tileShade && parseHex(api.cosmetic.tileShade)
      ? api.cosmetic.tileShade
      : mixHex(tile, '#14203b', .52);
    const layers = [0, 1, 2, 3].map(i => [
      mixHex(tile, '#ffffff', [.04, .18, 0, .26][i]),
      mixHex(shade, '#101b33', [.08, 0, .18, .04][i]),
      mixHex(tile, shade, [.42, .34, .54, .38][i]),
    ]);
    const activeTheme = [
      mixHex(tile, '#ffffff', .36),
      mixHex(tile, shade, .30),
      mixHex(tile, '#ffffff', .14),
    ];
    const guideTheme = [mixHex(tile, '#ffffff', .25), tile, tile];
    return { layers, active: activeTheme, guide: guideTheme };
  }

  function camera(state) {
    return Math.max(config.zoomFloor, 1 / (1 + state.height * config.zoomRate));
  }
  function cameraShift(state) {
    return config.cameraFollow * state.height;
  }
  function slabY(state, api) {
    return stageMetrics(api).anchorY - config.slabHeight * (state.height + 1);
  }

  function pickX(state) {
    const width = state.width[state.height];
    const worldTravel = config.span - 2 * config.edge - width;
    const opening = Math.min(1, state.time / config.openingSeconds);
    const halfRange = mix(config.openingRange, worldTravel, opening * opening);
    const leftBound = Math.max(config.edge, state.left[state.height] - halfRange);
    const rightBound = Math.min(config.edge + worldTravel, state.left[state.height] + halfRange);
    const travel = rightBound - leftBound;
    const elapsed = Math.max(0, state.time - state.movingSince);
    const speed = config.speedStart + config.heightBoost * state.height +
      config.speedRamp * Math.max(0, state.movingSince + elapsed / 2);
    const phase = state.phase + speed * elapsed / travel;
    const fraction = (1 - Math.cos(phase * Math.PI)) / 2;
    return leftBound + travel * (state.fromRight ? 1 - fraction : fraction);
  }

  function create(random) {
    const left = new Float64Array(config.maxBlocks);
    const width = new Float64Array(config.maxBlocks);
    left[0] = (config.span - config.startWidth) / 2;
    width[0] = config.startWidth;
    const state = {
      left, width, time: 0, score: 0, height: 0, combo: 0, movingSince: 0,
      fromRight: random() < .5, phase: config.firstPhase, movingX: 0, dropAt: -1,
      offcutX: 0, offcutWidth: 0, offcutSign: 0, failAt: -1,
      viewHeight: 0, perfectAt: -1, perfectLevel: 0,
    };
    state.movingX = pickX(state);
    return state;
  }

  function projectPos(state, x, y, api) {
    const { cameraY } = stageMetrics(api);
    const zoom = camera(state);
    return {
      x: 180 + (config.perspectiveInset + x * config.perspectiveX + config.slabDepth / 2 - 180) * zoom,
      y: cameraY + (y + cameraShift(state) - cameraY) * zoom,
    };
  }

  function projectEffect(state, type, x, y, api, pitch) {
    const pos = projectPos(state, x, y, api);
    api.effect?.(type, pos.x, pos.y, pitch);
    return pos;
  }

  function drop(state, _from, _to, api) {
    if (state.failAt >= 0 || state.time < state.movingSince) return;
    const baseLeft = state.left[state.height];
    const width = state.width[state.height];
    const x = pickX(state);
    const deviation = Math.abs(x - baseLeft);
    const overhang = width - deviation;
    const topWorldY = slabY(state, api);
    if (overhang <= 0) {
      state.failAt = state.time;
      state.movingX = x;
      api.feedback('Tower missed');
      projectEffect(state, 'fail', x + width / 2, topWorldY, api);
      return;
    }

    const progress = Math.min(1, state.time / config.seconds);
    const perfect = deviation <= mix(config.perfectStart, config.perfectEnd, progress);
    state.offcutWidth = perfect ? 0 : deviation;
    state.offcutSign = Math.sign(x - baseLeft);
    state.offcutX = state.offcutSign < 0 ? x : x + overhang;
    state.dropAt = state.time;
    state.height++;
    state.left[state.height] = perfect ? baseLeft : Math.max(baseLeft, x);
    state.width[state.height] = perfect ? width : overhang;
    state.combo = perfect ? state.combo + 1 : 0;
    const bonus = perfect ? Math.min(config.maxBonus, 1 + Math.floor(state.combo / config.comboDivisor)) : 0;
    state.score += 1 + bonus;
    if (perfect) {
      state.perfectAt = state.time;
      state.perfectLevel = state.height;
      api.feedback(state.combo >= 2 ? 'Perfect ×' + state.combo : 'Perfect fit');
    }
    const pos = projectEffect(state, perfect ? (state.combo >= 3 ? 'combo' : 'perfect') : 'hit',
      state.left[state.height] + state.width[state.height] / 2, slabY(state, api) + config.slabHeight,
      api, perfect ? Math.min(9, state.combo - 1) : 0);
    if (perfect) {
      const theme = themedPalettes(api);
      api.pop?.(state.combo >= 2 ? 'PERFECT ×' + state.combo : 'PERFECT +' + (1 + bonus),
        pos.x, pos.y - 20, theme.active[0]);
      if (state.combo >= 3) api.hitStop?.(2);
    }
    state.movingSince = state.time + config.settleSeconds;
    state.fromRight = !state.fromRight;
    state.phase = 0;
    state.movingX = pickX(state);
    if (state.height + 1 === config.maxBlocks) api.finish();
  }

  function update(state, api) {
    state.viewHeight += (state.height - state.viewHeight) * .14;
    if (state.failAt >= 0) {
      if (state.time >= state.failAt + config.loseSeconds) api.finish();
    } else {
      state.movingX = pickX(state);
    }
  }

  function slab(ctx, x, width, y, palette, thickness = config.slabThickness) {
    const left = config.perspectiveInset + x * config.perspectiveX;
    const right = left + width * config.perspectiveX;
    const depth = config.slabDepth;
    const rise = config.slabRise;
    const leftY = y + (left - 180) * config.perspectiveSlope;
    const rightY = y + (right - 180) * config.perspectiveSlope;
    ctx.beginPath();
    ctx.moveTo(left, leftY);
    ctx.lineTo(right, rightY);
    ctx.lineTo(right, rightY + thickness);
    ctx.lineTo(left, leftY + thickness);
    ctx.closePath();
    ctx.fillStyle = ArcadeArt.gradient(ctx, [palette[1], '#101e30'], left, y, left, y + Math.max(32, thickness + 14));
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(right, rightY);
    ctx.lineTo(right + depth, rightY - rise);
    ctx.lineTo(right + depth, rightY - rise + thickness);
    ctx.lineTo(right, rightY + thickness);
    ctx.closePath();
    ctx.fillStyle = palette[2];
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(left, leftY);
    ctx.lineTo(left + depth, leftY - rise);
    ctx.lineTo(right + depth, rightY - rise);
    ctx.lineTo(right, rightY);
    ctx.closePath();
    ctx.fillStyle = palette[0];
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(left, leftY + .25);
    ctx.lineTo(right, rightY + .25);
    ctx.strokeStyle = '#e9ffdf88';
    ctx.lineWidth = .65;
    ctx.stroke();
    if (right - left > 26 && thickness <= config.slabThickness) {
      ArcadeArt.stroke(ctx, '#141c353f', 1, [left + 8, leftY + thickness - 4], [right - 8, rightY + thickness - 4]);
    }
  }

  function city(ctx, api) {
    const { rect, circle } = api;
    const { gradient, polygon, stroke, ellipse } = ArcadeArt;
    const { height, safe, groundY } = stageMetrics(api);
    const moonY = Math.max(115, Math.round(safe.top + (groundY - safe.top) * .16));
    const starCeiling = Math.max(60, groundY - 125);
    rect(0, 0, 360, height, gradient(ctx, ['#111835', '#3d4b7d', '#171f3e'], 0, 0, 92, height));
    for (let i = 0; i < 32; i++) {
      const sx = (i * 83 + 19) % 360;
      const sy = 14 + (i * 47) % starCeiling;
      circle(sx, sy, i % 5 === 0 ? 1.15 : .65, i % 4 === 0 ? '#dbe5ffb0' : '#9eb6ff66');
    }
    circle(277, moonY, 41, '#a5bbff2b');
    circle(277, moonY, 32, '#becaff70');
    for (let i = 0; i < 17; i++) {
      const x = i * 24 - 13, bHeight = 28 + (i * 43) % 130;
      const y = groundY - 9 - bHeight;
      polygon(ctx, i % 2 ? '#273556' : '#222d51', [x, groundY + 4], [x, y], [x + 14, y - 8],
        [x + 21, y - 4], [x + 21, groundY + 4]);
      for (let lightY = y + 11; lightY < groundY - 16; lightY += 16) rect(x + 5, lightY, 2, 4, '#c5e9ff42');
    }
    const plazaHeight = Math.max(40, height - groundY);
    rect(0, groundY, 360, plazaHeight, gradient(ctx, ['#344668', '#11192e'], 0, groundY, 0, height));
    for (let i = -5; i <= 5; i++) stroke(ctx, '#a0bcea31', 1, [180 + 9 * i, groundY], [180 + 56 * i, height]);
    for (let i = 1; i < 7; i++) {
      const lineY = groundY + 1 + (i * i / 36) * Math.max(48, plazaHeight - 12);
      if (lineY < height) rect(0, lineY, 360, 1, '#a0bcea31');
    }
    ellipse(ctx, 180, groundY + 10, 122, 22, '#11192ea0');
  }

  function draw(state, api) {
    const { ctx } = api;
    const { height, safe, groundY, cameraY, anchorY } = stageMetrics(api);
    const backdropKey = 'stage-art:' + Math.round(height) + ':' + Math.round(safe.bottom);
    if (api.layer) api.layer(backdropKey, city);
    else city(ctx, api);

    const theme = themedPalettes(api);
    const zoom = Math.max(config.zoomFloor, 1 / (1 + state.viewHeight * config.zoomRate));
    const movement = state.viewHeight * config.cameraFollow;
    ctx.save();
    ctx.translate(180, cameraY);
    ctx.scale(zoom, zoom);
    ctx.translate(-180, movement - cameraY);
    const topY = slabY(state, api);
    const firstVisible = Math.max(0, Math.floor((anchorY + movement - cameraY - (height - cameraY) / zoom) /
      config.slabHeight));
    if (!firstVisible) {
      const plinthSpan = Math.max(24, groundY - anchorY + 46);
      slab(ctx, 84, 192, anchorY + 34, ['#2a3b5c', '#121c33', '#1e2c48'], plinthSpan);
      ctx.fillStyle = '#111e31a0';
      ctx.beginPath();
      ctx.ellipse(180, anchorY + 32, 111, 19, 0, 0, Math.PI * 2);
      ctx.fill();
      slab(ctx, 69, 222, anchorY + 19, footing);
    }
    for (let level = firstVisible; level <= state.height; level++) {
      const age = state.time - state.dropAt;
      const settle = level > 0 && level === state.height && age < config.settleSeconds
        ? 8 * (easeOut(age / config.settleSeconds) - 1) : 0;
      slab(ctx, state.left[level], state.width[level], anchorY - level * config.slabHeight + settle,
        theme.layers[level % theme.layers.length]);
    }

    const perfectAge = state.perfectAt >= 0 ? state.time - state.perfectAt : -1;
    if (perfectAge >= 0 && perfectAge < .38 && state.perfectLevel >= firstVisible && state.perfectLevel <= state.height) {
      const pFrac = perfectAge / .38;
      const lvl = state.perfectLevel;
      const py = anchorY - lvl * config.slabHeight;
      const lx = state.left[lvl];
      const lw = state.width[lvl];
      ctx.save();
      ctx.globalAlpha = (1 - pFrac) * .55;
      slab(ctx, lx - pFrac * 8, lw + pFrac * 16, py - 1, theme.active, 4);
      ctx.restore();
    }

    const age = state.time - state.dropAt;
    if (state.offcutWidth && age < config.cutSeconds) {
      ctx.globalAlpha = 1 - age / config.cutSeconds;
      slab(ctx, state.offcutX + state.offcutSign * age * 92, state.offcutWidth,
        topY + config.slabHeight + age * age * 540, theme.layers[2]);
      ctx.globalAlpha = 1;
    }
    if (state.failAt >= 0) {
      const fall = (state.time - state.failAt) / config.loseSeconds;
      ctx.globalAlpha = Math.max(0, 1 - fall * .65);
      slab(ctx, state.movingX, state.width[state.height], topY - 8 + fall * fall * 143, failure);
    } else {
      ctx.globalAlpha = .20;
      slab(ctx, state.left[state.height], state.width[state.height], topY + 3, theme.guide);
      ctx.globalAlpha = 1;
      const liftAge = state.time - state.movingSince;
      const lift = liftAge < 0 ? 8 * easeOut(Math.max(0, 1 + liftAge / config.settleSeconds)) : 8;
      slab(ctx, state.movingX, state.width[state.height], topY - lift, theme.active);
    }
    ctx.restore();

    if (perfectAge >= 0 && perfectAge < .38) {
      const pFrac = perfectAge / .38;
      const lvl = state.perfectLevel;
      const px = state.left[lvl] + state.width[lvl] / 2;
      const glowX = 180 + (config.perspectiveInset + px * config.perspectiveX + config.slabDepth / 2 - 180) * zoom;
      const glowY = cameraY + (anchorY - lvl * config.slabHeight + movement - cameraY) * zoom;
      api.glow?.(glowX, glowY, 40 + pFrac * 24, theme.active[0]);
    }
  }

  registerGame({
    id: 'stack-tower', title: 'Stack Tower', genre: 'TIMING', hint: 'Tap when the sliding slab lines up.',
    color: stackColor, dark: '#192447', surface: 'linear-gradient(155deg, #303b68, #151e3a)',
    seconds: config.seconds, version: 2, scoreEpoch: 2, gesture: 'tap',
    config, stageMetrics,
    create, draw, update, input: drop,
    preview(state) {
      for (let level = 1; level <= 4; level++) {
        state.left[level] = 90 + level * 8;
        state.width[level] = config.startWidth - level * 13;
      }
      state.height = 4;
      state.viewHeight = 3;
      state.movingX = 140;
    },
  });
})();
