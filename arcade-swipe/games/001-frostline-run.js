(() => {
  'use strict';

  const config = {
    seconds: 30, tick: 1 / 60, speed: 132, topSpeed: 256, speedRamp: 4.15,
    focal: 126, view: 785,
    roadHalf: 164, steerLimit: 135, steerSpeed: 370, dragGain: 1.22,
    lanes: [-105, 0, 105], spacing: 182, firstRow: 233,
    jumpTime: .72, jumpHeight: 70, ridgeClearance: 24,
    beaconValue: 45, riskBeaconValue: 90,
    closeShaveMargin: 24, closeShaveBase: 25, closeShaveStep: 10,
    trailMax: 16,
  };

  function stageMetrics(api) {
    const height = api?.height ?? api?.h ?? 600;
    const safe = api?.safe ?? { top: 88, bottom: 56 };
    const top = safe.top;
    const bottom = height - safe.bottom;
    const span = Math.max(300, bottom - top);
    const horizon = Math.round(top + span * .14);
    const riderY = Math.round(top + span * .87);
    const farY = horizon + (riderY - horizon) * (config.focal / (config.focal + config.view));
    return { height, safe, top, bottom, span, horizon, riderY, farY };
  }

  function laneAt(random) {
    return Math.floor(random() * config.lanes.length);
  }

  function speedAt(time, difficulty = 0) {
    return Math.min(config.topSpeed, config.speed + time * config.speedRamp + difficulty * 16);
  }

  function extendCourse(state, random) {
    while (state.nextRow < state.distance + config.view + config.spacing) {
      const number = state.generated++;
      const open = number === 0 ? 1 : laneAt(random);
      const ridge = number >= 3 && number % 5 === 3;
      const objects = [];
      if (ridge) {
        objects.push({ kind: 'ridge', x: 0, half: config.roadHalf });
      } else {
        const closed = [0, 1, 2].filter(lane => lane !== open);
        const count = number > 1 && random() < .62 ? 2 : 1;
        const first = random() < .5 ? 0 : 1;
        for (let i = 0; i < count; i++) {
          objects.push({ kind: 'ice', x: config.lanes[closed[(first + i) % 2]], half: 31 + random() * 5 });
        }
      }
      if (number === 0 || random() < .8) {
        if (number > 0 && !ridge && random() < .45) {
          const guard = objects.find(o => o.kind === 'ice' && (open === 1 || o.x === config.lanes[1]))
            || objects.find(o => o.kind === 'ice');
          const dir = Math.sign(config.lanes[open] - guard.x);
          const offset = Math.round(48 + random() * 14);
          objects.push({ kind: 'beacon', x: Math.round(guard.x + dir * offset), half: 27, risk: true });
        } else {
          objects.push({ kind: 'beacon', x: config.lanes[open], half: 27, risk: false });
        }
      }
      state.rows.push({ z: state.nextRow, objects });
      state.nextRow += config.spacing + Math.floor(random() * 39);
    }
  }

  function jumpHeight(state) {
    const age = state.time - state.jump;
    return age >= 0 && age < config.jumpTime ? Math.sin(Math.PI * age / config.jumpTime) * config.jumpHeight : 0;
  }

  function steer(state, from, to) {
    if (from !== state.dragFrom) {
      state.dragFrom = from;
      state.dragStart = state.target;
    }
    const target = state.dragStart + (to.x - from.x) * config.dragGain;
    state.target = Math.max(-config.steerLimit, Math.min(config.steerLimit, target));
  }

  function project(state, z, api) {
    const { horizon, riderY } = stageMetrics(api);
    const scale = config.focal / (config.focal + z);
    const bend = (Math.sin((state.distance + z) / 198) - Math.sin(state.distance / 198)) * 61 * scale;
    const center = 180 + bend - state.x * (.10 + scale * .17);
    return { center, scale, y: horizon + (riderY - horizon) * scale };
  }

  function sky(ctx, api) {
    const { rect, circle } = api;
    const { gradient, polygon } = ArcadeArt;
    const { height, horizon, farY } = stageMetrics(api);
    const skyEnd = Math.round(farY + 26);
    const sunY = Math.max(46, Math.round(horizon - 56));
    const starCeiling = Math.max(24, Math.round(horizon - 28));
    const shift = Math.round(horizon - 121);
    const slopeTop = Math.round(farY - 4);

    rect(0, 0, 360, height, gradient(ctx, ['#0a1033', '#526fa9', '#f0b6bc', '#728bc1'], 0, 0, 8, skyEnd));
    const glow = ctx.createRadialGradient(247, sunY, 8, 247, sunY, 86);
    glow.addColorStop(0, '#fbb6b9b0');
    glow.addColorStop(1, '#ffc5be00');
    circle(247, sunY, 86, glow);
    circle(247, sunY, 24, gradient(ctx, ['#fff0dd', '#ff9d9d'], 247, sunY - 25, 247, sunY + 25));
    for (let i = 0; i < 40; i++) {
      const x = (i * 97 + 13) % 360, y = 8 + (i * 37) % starCeiling;
      circle(x, y, i % 7 ? .65 : 1.25, i % 7 ? '#b6e5f288' : '#e1fdffcd');
    }

    const farBase = Math.round(farY + 34);
    polygon(ctx, '#7991be', [0, 107 + shift], [42, 47 + shift], [59, 67 + shift], [87, 48 + shift], [136, 112 + shift],
      [181, 79 + shift], [218, 125 + shift], [269, 102 + shift], [305, 63 + shift], [360, 108 + shift], [360, farBase], [0, farBase]);
    polygon(ctx, '#c8dcf0', [0, 100 + shift], [42, 47 + shift], [59, 67 + shift], [87, 48 + shift], [122, 95 + shift],
      [87, 72 + shift], [71, 88 + shift], [46, 66 + shift], [28, 97 + shift]);
    polygon(ctx, '#d2e2f5', [278, 91 + shift], [305, 63 + shift], [337, 90 + shift], [308, 79 + shift], [299, 91 + shift], [289, 86 + shift]);

    const midBase = Math.round(farY + 60);
    polygon(ctx, '#4a6396', [0, 126 + shift], [31, 86 + shift], [78, 121 + shift], [104, 96 + shift], [141, 142 + shift],
      [211, 151 + shift], [272, 121 + shift], [316, 102 + shift], [360, 130 + shift], [360, midBase], [0, midBase]);

    const mistTop = Math.round(slopeTop - 40);
    const mist = gradient(ctx, ['#83a0c600', '#9eb6ddab', '#91a8d3'], 0, mistTop, 0, slopeTop + 12);
    rect(0, mistTop, 360, 60, mist);
    rect(0, slopeTop, 360, height - slopeTop, gradient(ctx, ['#91a8d3', '#527bb0', '#2b4978'], 0, slopeTop, 0, height));

    const ridgeShift = Math.round(slopeTop - 161);
    polygon(ctx, '#7e98c3', [0, 162 + ridgeShift], [41, 152 + ridgeShift], [104, 156 + ridgeShift],
      [170, 166 + ridgeShift], [91, 188 + ridgeShift], [0, 207 + ridgeShift]);
    polygon(ctx, '#b3c7e5', [0, 168 + ridgeShift], [41, 152 + ridgeShift], [104, 156 + ridgeShift],
      [89, 160 + ridgeShift], [39, 162 + ridgeShift], [23, 172 + ridgeShift]);
    polygon(ctx, '#6a8bb8', [217, 172 + ridgeShift], [279, 158 + ridgeShift], [326, 161 + ridgeShift],
      [360, 152 + ridgeShift], [360, 219 + ridgeShift], [303, 193 + ridgeShift]);
    polygon(ctx, '#a2bdde', [270, 166 + ridgeShift], [279, 158 + ridgeShift], [326, 161 + ridgeShift],
      [360, 152 + ridgeShift], [360, 163 + ridgeShift], [327, 169 + ridgeShift], [286, 165 + ridgeShift]);
  }

  function snowRoad(state, api) {
    const { ctx } = api;
    const { height } = stageMetrics(api);
    const { gradient, polygon, stroke } = ArcadeArt;
    const left = [], right = [];
    const shoulderLeft = [], shoulderRight = [];
    for (let z = -55; z <= config.view; z += 36) {
      const { center, scale, y } = project(state, z, api);
      left.push([center - config.roadHalf * scale, y]);
      right.push([center + config.roadHalf * scale, y]);
      shoulderLeft.push([center - (config.roadHalf + 24) * scale, y]);
      shoulderRight.push([center + (config.roadHalf + 24) * scale, y]);
    }
    polygon(ctx, '#95bae2', ...shoulderLeft, ...shoulderRight.reverse());
    polygon(ctx, gradient(ctx, ['#b2c6e6', '#f2f8fb', '#9bc8eb'], 0, left.at(-1)[1], 0, height), ...left, ...[...right].reverse());
    stroke(ctx, '#e4f5ffe0', 2, ...left);
    stroke(ctx, '#e4f5ffe0', 2, ...right);
    const banks = [];
    ctx.fillStyle = '#3a71a22c';
    ctx.beginPath();
    for (let z = 766 - (state.distance % 42); z > -48; z -= 42) {
      const { center, scale, y } = project(state, z, api);
      const width = Math.max(.6, 2.5 * scale);
      for (const x of [-109, -36, 36, 109]) {
        const dx = x * scale;
        ctx.moveTo(center + dx, y);
        ctx.lineTo(center + dx + width, y);
        ctx.lineTo(center + dx * 1.09 + width, y + 12 * scale);
        ctx.lineTo(center + dx * 1.09, y + 12 * scale);
        ctx.closePath();
      }
      banks.push({ center, scale, y, step: Math.floor((state.distance + z + 13) / 42) });
    }
    ctx.fill();
    ctx.fillStyle = '#adc4e27c';
    ctx.beginPath();
    for (const { center, scale, y, step } of banks) {
      for (const side of [-1, 1]) {
        const x = center + side * (207 + (step * 13) % 64) * scale;
        ctx.moveTo(x - 23 * scale, y + 4 * scale);
        ctx.lineTo(x - 6 * scale, y - 5 * scale);
        ctx.lineTo(x + 16 * scale, y - 7 * scale);
        ctx.lineTo(x + 31 * scale, y + 2 * scale);
        ctx.closePath();
      }
    }
    ctx.fill();
  }

  function paintPine(ctx) {
    const { polygon, ellipse } = ArcadeArt;
    ellipse(ctx, 51, 96, 30, 4, '#2049765e');
    polygon(ctx, '#183852', [47, 0], [15, 74], [24, 71], [3, 93], [86, 93]);
    polygon(ctx, '#5080a0', [47, 37], [86, 93], [47, 84]);
    polygon(ctx, '#b9d9ef', [47, 0], [22, 58], [39, 50], [65, 57]);
  }

  function pineSprite() {
    const canvas = document.createElement('canvas');
    canvas.width = 92;
    canvas.height = 100;
    paintPine(canvas.getContext('2d'));
    return canvas;
  }

  function pines(state, api) {
    const { ctx, cacheCanvas } = api;
    const sprite = cacheCanvas?.('pine', pineSprite);
    for (let z = 756 - (state.distance % 75); z > -35; z -= 75) {
      const { center, scale, y } = project(state, z, api);
      const row = Math.floor((z + state.distance + 14) / 75);
      for (const side of [-1, 1]) {
        const x = center + side * (183 + (row * 17 + side * 11) % 50) * scale;
        if (x < -35 || x > 395) continue;
        const size = (55 + (row * 19 + 23) % 37) * scale;
        if (sprite) ctx.drawImage(sprite, x - size * .47, y - size * .96, size * .92, size);
        else {
          ctx.save();
          ctx.translate(x - size * .47, y - size * .96);
          ctx.scale(size / 100, size / 100);
          paintPine(ctx);
          ctx.restore();
        }
      }
    }
  }

  function drawObject(object, projection, state, api) {
    const { ctx, rect } = api;
    const { polygon, ellipse } = ArcadeArt;
    const { center, scale: k, y } = projection;
    const x = center + object.x * k, half = object.half * k;
    if (object.kind === 'beacon') {
      const float = y - (36 + 5 * Math.sin(state.time * 5 + object.x)) * k;
      if (object.risk) {
        const pulse = 1 + .12 * Math.sin(state.time * 9 + object.x);
        api.glow?.(x, float, 24 * k * pulse, '#ffd84d');
        ellipse(ctx, x, y, 21 * k, 4.2 * k, '#6b3e1975');
        polygon(ctx, '#6e2816', [x, float - 20 * k], [x + 16 * k, float], [x, float + 21 * k], [x - 16 * k, float]);
        polygon(ctx, '#ffd84d', [x, float - 16 * k], [x + 12 * k, float], [x, float + 17 * k], [x - 12 * k, float]);
        polygon(ctx, '#fffbe0', [x, float - 16 * k], [x, float + 6 * k], [x - 12 * k, float]);
        polygon(ctx, '#ff8f36', [x, float - 7 * k], [x + 5 * k, float], [x, float + 8 * k], [x - 5 * k, float]);
      } else {
        ellipse(ctx, x, y, 18 * k, 3.5 * k, '#32658b60');
        polygon(ctx, '#4d451d', [x, float - 16 * k], [x + 13 * k, float], [x, float + 18 * k], [x - 13 * k, float]);
        polygon(ctx, '#f9ad38', [x, float - 13 * k], [x + 10 * k, float], [x, float + 14 * k], [x - 10 * k, float]);
        polygon(ctx, '#ffffaf', [x, float - 13 * k], [x, float + 5 * k], [x - 10 * k, float]);
      }
      return;
    }
    if (object.kind === 'ridge') {
      rect(x - half, y - 7 * k, half * 2, 13 * k, '#285688', 3 * k);
      polygon(ctx, '#ffbc65', [x - half, y - 7 * k], [x - half + 7 * k, y - 14 * k],
        [x + half - 7 * k, y - 14 * k], [x + half, y - 7 * k]);
      for (let offset = -config.roadHalf + 17; offset < config.roadHalf - 16; offset += 28) {
        const stripe = x + offset * k;
        polygon(ctx, '#9b4b3b', [stripe, y - 7 * k], [stripe + 7 * k, y - 14 * k],
          [stripe + 14 * k, y - 14 * k], [stripe + 7 * k, y - 7 * k]);
      }
      return;
    }
    ellipse(ctx, x + 6 * k, y, half * 1.13, 8 * k, '#2957855d');
    polygon(ctx, '#3879ab', [x - half, y], [x - half * .7, y - 20 * k], [x - half * .17, y - 72 * k],
      [x + half * .49, y - 53 * k], [x + half, y], [x + half * .29, y + 5 * k]);
    polygon(ctx, '#a1f1ff', [x - half, y], [x - half * .17, y - 72 * k], [x + half * .17, y - 43 * k], [x + half * .29, y + 5 * k]);
    polygon(ctx, '#efffff', [x - half * .17, y - 72 * k], [x + half * .49, y - 53 * k], [x + half * .17, y - 43 * k]);
    polygon(ctx, '#61b2d8', [x + half * .17, y - 43 * k], [x + half * .49, y - 53 * k], [x + half, y], [x + half * .29, y + 5 * k]);
  }

  function paintSled(ctx, { rect, circle }, sledColor, trimColor) {
    const { polygon, stroke, gradient } = ArcadeArt;
    const bodyBase = sledColor || '#f34c3e';
    const bodyTop = trimColor || (sledColor ? '#ffffff' : '#ffe085');
    const runnerTrim = trimColor || sledColor || '#ff9a4e';
    const tailTrim = trimColor || '#fff5c2';
    for (const side of [-1, 1]) {
      const runner = side * 25;
      stroke(ctx, '#163254', 7, [runner * .66, -9], [runner, 19], [runner * 1.13, 29]);
      stroke(ctx, runnerTrim, 3, [runner * .66, -10], [runner, 19], [runner * 1.13, 29]);
    }
    polygon(ctx, '#17395b', [-27, 12], [-21, -13], [0, -24], [21, -13], [27, 12], [17, 22], [-17, 22]);
    polygon(ctx, gradient(ctx, [bodyTop, bodyBase], 0, -14, 0, 19), [-23, 9], [-18, -10], [0, -21],
      [18, -10], [23, 9], [15, 16], [-15, 16]);
    rect(-15, -13, 30, 24, '#112b50', 9);
    circle(0, -20, 14, '#102b50');
    circle(0, -23, 11, gradient(ctx, ['#e7fcff', '#5793c3'], 0, -34, 0, -11));
    rect(-9, -25, 18, 4, '#173453', 2);
    rect(-12, 16, 24, 3, tailTrim, 1);
  }

  function drawSkiTrail(state, api) {
    const { ctx } = api;
    const samples = state.trail;
    if (!samples?.length) return;
    const trailPoints = [];
    const leftTrack = [];
    const rightTrack = [];
    for (const sample of samples) {
      const z = sample.d - state.distance;
      if (z < -42) continue;
      const p = project(state, z, api);
      const sx = p.center + sample.x * p.scale;
      const sy = p.y + 18 * p.scale - sample.lift * p.scale;
      trailPoints.push({ x: sx, y: sy });
      if (sample.lift < 6) {
        leftTrack.push([sx - 23 * p.scale, sy + 2 * p.scale]);
        rightTrack.push([sx + 23 * p.scale, sy + 2 * p.scale]);
      }
    }
    const trailColor = api.cosmetic?.trail || api.cosmetic?.sled || '#9ee8ff99';
    if (trailPoints.length >= 2) api.trail?.(trailPoints, trailColor, 8);
    if (leftTrack.length >= 2) ArcadeArt.stroke(ctx, trailColor, 2.5, ...leftTrack);
    if (rightTrack.length >= 2) ArcadeArt.stroke(ctx, trailColor, 2.5, ...rightTrack);
  }

  function sled(state, api) {
    const { ctx, layer } = api;
    const { center, y } = project(state, 0, api);
    const x = center + state.x, lift = jumpHeight(state);
    ArcadeArt.ellipse(ctx, x, y + 19, 42 - lift * .19, 11 - lift * .08, '#132d5970');
    ctx.save();
    ctx.translate(x, y - lift);
    ctx.rotate(state.lean * .13);
    const sledColor = api.cosmetic?.sled || '';
    const sledTrim = api.cosmetic?.sledTrim || '';
    const sledKey = 'sled:' + sledColor + (sledTrim ? ':' + sledTrim : '');
    if (layer) layer(sledKey, (layerCtx, tools) => paintSled(layerCtx, tools, sledColor, sledTrim), [-35, -37, 70, 71]);
    else paintSled(ctx, api, sledColor, sledTrim);
    ctx.restore();
  }

  function draw(state, api) {
    const { ctx } = api;
    const { height, safe } = stageMetrics(api);
    const backdropKey = 'stage-art:' + Math.round(height) + ':' + Math.round(safe.bottom);
    if (api.layer) api.layer(backdropKey, sky);
    else sky(ctx, api);
    snowRoad(state, api);
    pines(state, api);
    for (let i = state.rows.length - 1; i >= 0; i--) {
      const row = state.rows[i];
      const z = row.z - state.distance;
      if (z > config.view) continue;
      const projection = project(state, z, api);
      for (const object of row.objects) drawObject(object, projection, state, api);
    }
    drawSkiTrail(state, api);
    sled(state, api);
    ctx.fillStyle = '#e7f9ffb0';
    for (const flake of state.flakes) {
      const y = (flake.y * height + state.time * flake.speed) % height;
      const x = (flake.x + y * .28 + 480 - state.x * .25) % 360;
      ctx.fillRect(x, y, flake.size, flake.size * (1 + y / Math.max(220, height * .45)));
    }
  }

  function update(state, api) {
    if (api.dragPoint) steer(state, api.dragOrigin, api.dragPoint);
    const limit = config.steerSpeed * config.tick;
    const dx = Math.max(-limit, Math.min(limit, state.target - state.x));
    state.x += dx;
    state.lean += (dx / limit - state.lean) * .22;
    const speed = speedAt(state.time, api.difficulty ?? 0);
    state.distance += speed * config.tick;
    state.trail.push({ x: state.x, d: state.distance, lift: jumpHeight(state) });
    if (state.trail.length > config.trailMax) state.trail.shift();
    extendCourse(state, api.random);
    while (state.rows[0].z <= state.distance) {
      const row = state.rows.shift();
      const { riderY } = stageMetrics(api);
      const riderX = project(state, 0, api).center + state.x;
      const height = jumpHeight(state);
      let jumpedRidge = false;
      for (const object of row.objects) {
        if (object.kind === 'beacon') continue;
        if (Math.abs(state.x - object.x) > object.half) continue;
        if (object.kind !== 'ridge' || height < config.ridgeClearance) {
          state.combo = 0;
          api.effect('fail', riderX, riderY);
          api.finish();
          return;
        }
        jumpedRidge = true;
      }
      if (jumpedRidge) {
        api.effect('perfect', riderX, riderY - height);
      }
      let hasIce = false;
      let shaved = false;
      for (const object of row.objects) {
        const dist = Math.abs(state.x - object.x);
        if (object.kind === 'beacon' && dist <= object.half) {
          state.beacons++;
          const pts = object.risk ? config.riskBeaconValue : config.beaconValue;
          if (object.risk) state.riskBeacons++;
          state.beaconScore += pts;
          if (object.risk) {
            api.pop?.('RISK +' + pts, riderX, riderY - 46 - height, '#ffd84d');
            api.effect('combo', riderX, riderY - 26 - height, 1.35);
          } else {
            api.effect('hit', riderX, riderY - 26 - height, 1.25);
          }
        } else if (object.kind === 'ice') {
          hasIce = true;
          if (!shaved && dist <= object.half + config.closeShaveMargin) {
            shaved = true;
            state.shaves++;
            state.combo++;
            const bonus = config.closeShaveBase + Math.min(4, state.combo - 1) * config.closeShaveStep;
            state.shaveScore += bonus;
            api.pop?.('CLOSE +' + bonus, riderX, riderY - 34 - height, '#80dcff');
            api.hitStop?.(2);
            api.effect('perfect', riderX, riderY - 18 - height, Math.min(1.6, 1 + state.combo * .08));
          }
        }
      }
      if (hasIce && !shaved) state.combo = 0;
    }
    state.score = Math.floor(state.distance / 8) + state.beaconScore + state.shaveScore;
  }

  const capturesDrag = (point, api) => {
    const safeTop = api?.safe?.top ?? 88;
    const height = api?.height ?? api?.h ?? 600;
    const safeBottom = api?.safe?.bottom ?? 56;
    return point.y >= safeTop && point.y <= height - safeBottom;
  };

  registerGame({
    id: 'frostline-run', title: 'Frostline Run', genre: 'DOWNHILL', keywords: 'snow sled winter',
    hint: 'Drag sideways to steer. Tap to hop over striped ice ridges.',
    color: '#80dcff', dark: '#173356', ink: '#ffffff',
    surface: 'linear-gradient(160deg, #172b52, #3c618b)', seconds: config.seconds,
    version: 2, scoreEpoch: 2,
    gesture: 'drag', tracksDrag: true, capturesDrag, config, draw, update,
    create(random) {
      const state = {
        rows: [], generated: 0, nextRow: config.firstRow, distance: 0,
        x: 0, target: 0, lean: 0, jump: -Infinity, dragFrom: null, dragStart: 0,
        beacons: 0, riskBeacons: 0, beaconScore: 0, shaves: 0, combo: 0, shaveScore: 0,
        trail: [],
      };
      extendCourse(state, random);
      state.flakes = Array.from({ length: 32 }, () => ({
        x: 360 * random(), y: random(), speed: 45 + 95 * random(), size: .6 + 1.6 * random(),
      }));
      return state;
    },
    preview(state) {
      state.distance = 117;
      state.x = 21;
      state.trail = Array.from({ length: 8 }, (_, i) => ({ x: 10 + i * 1.5, d: 93 + i * 3, lift: 0 }));
    },
    input(state, from, to, api) {
      if (!capturesDrag(from, api) || from.x < 23 || from.x > 337) return;
      const dx = to.x - from.x, dy = to.y - from.y;
      if (Math.abs(dx) >= 11) steer(state, from, to);
      state.dragFrom = null;
      const hop = Math.abs(dx) < 11 && Math.abs(dy) < 14;
      if (hop && state.time - state.jump >= config.jumpTime) {
        state.jump = state.time;
        const { riderY } = stageMetrics(api);
        api.effect('hit', project(state, 0, api).center + state.x, riderY + 9, 1.42);
      }
    },
    summary(state) {
      const dist = Math.floor(state.distance / 8) + ' m';
      const beacons = state.beacons + (state.beacons === 1 ? ' beacon' : ' beacons');
      return state.shaves ? dist + ' · ' + beacons + ' · ' + state.shaves + ' close' : dist + ' · ' + beacons;
    },
  });
})();
