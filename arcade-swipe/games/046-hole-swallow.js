(() => {
  'use strict';

  // World coordinates stay fixed so routes and ghosts behave identically on every phone.
  const world = {
    width: 360,
    height: 510,
    startRadius: 13,
    baseSpeed: 3.65,
    minSpeed: 2.15,
    slowPerRadius: 0.04,
    seconds: 24,
    wave2Bonus: 200,
    clearBonusPerSec: 35,
  };

  const props = [
    { name: 'coin', size: 6, value: 8, mass: 22, color: '#ffd978', shade: '#9e5822', glow: '#ffdf86' },
    { name: 'canister', size: 12, value: 18, mass: 42, color: '#65efcd', shade: '#1c5a53', glow: '#5bf5cf' },
    { name: 'crate', size: 19, value: 42, mass: 76, color: '#eea5ff', shade: '#58326a', glow: '#e898ff' },
    { name: 'reactor', size: 30, value: 110, mass: 136, color: '#ff8cb1', shade: '#7a2c4b', glow: '#ff7ea9' },
  ];

  const trailAccents = {
    amber: '#ffbc6c',
    lime: '#dfff74',
    tide: '#8ed8ff',
    coral: '#ff9eb9',
    lilac: '#c5adff',
    sun: '#ffda81',
  };

  const clamp = (v, low, high) => Math.max(low, Math.min(high, v));
  const safeTop = api => api?.safe?.top ?? 88;
  const safeBottom = api => api?.safe?.bottom ?? 56;
  const stageHeight = api => api?.height ?? 720;
  const yScale = api => (stageHeight(api) - safeTop(api) - safeBottom(api)) / world.height;
  const project = (y, api) => safeTop(api) + y * yScale(api);
  const radius = s => Math.sqrt(world.startRadius ** 2 + s.mass);
  const tierForRadius = r => (r > props[3].size ? 2 : r > props[2].size ? 1 : 0);

  function normalizeHex(color) {
    if (typeof color !== 'string' || color[0] !== '#') return null;
    if (color.length === 4) return '#' + color[1] + color[1] + color[2] + color[2] + color[3] + color[3];
    if (color.length >= 7 && /^#[0-9a-fA-F]{6}/.test(color)) return color.slice(0, 7);
    return null;
  }

  function resolveTrailColor(api) {
    const raw = api?.cosmetic?.trail;
    const value = typeof raw === 'string' ? raw : raw?.color;
    if (typeof value === 'string' && value) {
      const hex = normalizeHex(value);
      if (hex) return hex;
      if (value.startsWith('rgb') || value.startsWith('hsl')) return value;
      if (trailAccents[value]) return trailAccents[value];
    }
    return '#88ffe1';
  }

  function locationX(item, tick) {
    if (item.type >= 2) return item.x;
    return item.x + Math.sin(item.phase + tick * (0.011 + tick / 220000)) * 9;
  }

  function create(random) {
    const objects = [];
    for (let row = 0; row < 9; row++) {
      for (let col = 0; col < 6; col++) {
        const roll = random();
        const type = roll < 0.42 ? 0 : roll < 0.68 ? 1 : roll < 0.90 ? 2 : 3;
        objects.push({
          x: 34 + col * 58 + (random() - 0.5) * 16,
          y: 38 + row * 54 + (random() - 0.5) * 16,
          type,
          phase: random() * 6.28,
          eaten: -1,
          born: 0,
        });
      }
    }
    // A starter cluster of coins guarantees a clean opening chain toward crates.
    for (const i of [20, 21, 26, 27, 32]) objects[i].type = 0;

    // Pre-generate surge wave deterministically so Wave 2 requires no runtime RNG.
    const reserve = [];
    for (let row = 0; row < 8; row++) {
      for (let col = 0; col < 5; col++) {
        const roll = random();
        const type = roll < 0.18 ? 0 : roll < 0.44 ? 1 : roll < 0.78 ? 2 : 3;
        reserve.push({
          x: 46 + col * 67 + (random() - 0.5) * 18,
          y: 40 + row * 61 + (random() - 0.5) * 18,
          type,
          phase: random() * 6.28,
          eaten: -1,
          born: 0,
        });
      }
    }

    return {
      x: 180,
      y: 274,
      objects,
      reserve,
      mass: 0,
      eaten: 0,
      combo: 0,
      last: -200,
      tick: 0,
      bestChain: 0,
      tier: 0,
      wave: 1,
      growAt: -100,
      waveAt: -100,
      score: 0,
      trail: [],
    };
  }

  function preview(s) {
    s.tick = 180;
    s.x = 174;
    s.y = 178;
    s.mass = 270;
    s.tier = 1;
    s.eaten = 12;
    s.combo = 5;
    s.bestChain = 5;
    s.last = 174;
    s.growAt = 168;
    s.trail = [
      { x: 118, y: 206 },
      { x: 136, y: 197 },
      { x: 155, y: 187 },
      { x: 174, y: 178 },
    ];
    // Clear focal area around the vortex, then place an unmistakable showcase cluster.
    for (const item of s.objects) {
      if (Math.hypot(item.x - s.x, item.y - s.y) < 115) item.eaten = 1;
    }
    const showcase = [
      { x: 152, y: 164, type: 0, phase: 0, eaten: 175, born: 0 },
      { x: 122, y: 136, type: 0, phase: 0.7, eaten: -1, born: 0 },
      { x: 224, y: 134, type: 1, phase: 1.4, eaten: -1, born: 0 },
      { x: 124, y: 226, type: 2, phase: 2.1, eaten: -1, born: 0 },
      { x: 252, y: 214, type: 3, phase: 0.4, eaten: -1, born: 0 },
    ];
    for (let i = 0; i < showcase.length; i++) s.objects[i] = showcase[i];
  }

  function update(s, api) {
    s.tick++;
    const currentR = radius(s);
    const speed = Math.max(
      world.minSpeed,
      world.baseSpeed - Math.max(0, currentR - world.startRadius) * world.slowPerRadius
    );
    const finger = api.dragPoint;
    if (finger) {
      const scale = yScale(api);
      const dx = clamp(finger.x, 12, world.width - 12) - s.x;
      const dy = clamp((finger.y - safeTop(api)) / scale, 15, world.height - 15) - s.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 0.01) {
        const step = Math.min(1, speed / dist);
        s.x += dx * step;
        s.y += dy * step;
      }
    }

    const lastTrail = s.trail[s.trail.length - 1];
    if (!lastTrail || (s.x - lastTrail.x) ** 2 + (s.y - lastTrail.y) ** 2 >= 16) {
      s.trail.push({ x: s.x, y: s.y });
      if (s.trail.length > 8) s.trail.shift();
    }

    const windowTicks = 66 - Math.floor((28 * s.tick) / (world.seconds * 60));
    if (s.tick - s.last > windowTicks) s.combo = 0;

    let r = currentR;
    const screenY = project(s.y, api);
    for (const item of s.objects) {
      if (item.eaten >= 0) continue;
      const prop = props[item.type];
      if (prop.size >= r) continue;
      const reach = r - prop.size * 0.27;
      const dx = locationX(item, s.tick) - s.x;
      const dy = item.y - s.y;
      if (dx * dx + dy * dy > reach * reach) continue;

      item.eaten = s.tick;
      s.last = s.tick;
      s.eaten++;
      s.combo++;
      if (s.combo > s.bestChain) s.bestChain = s.combo;
      s.mass += prop.mass;
      r = radius(s);

      const mult = Math.min(5, 1 + Math.floor(s.combo / 3));
      const points = prop.value * mult;
      s.score = (s.score || 0) + points;
      api.effect?.(s.combo % 3 === 0 ? 'combo' : item.type > 1 ? 'perfect' : 'hit', s.x, screenY);
      api.pop?.('+' + points, s.x, screenY - 6, prop.color);

      const nextTier = tierForRadius(r);
      if (nextTier > s.tier) {
        s.tier = nextTier;
        s.growAt = s.tick;
        api.effect?.('combo', s.x, screenY, nextTier === 2 ? 1.4 : 1.25);
        api.pop?.('GROW!', s.x, screenY - r - 12, props[nextTier + 1].color);
        api.hitStop?.(2);
        api.feedback?.(nextTier === 1 ? 'Crates unlocked!' : 'Reactors unlocked!');
      }
    }

    if (s.eaten === s.objects.length) {
      if (s.reserve && s.reserve.length > 0) {
        s.wave = 2;
        s.waveAt = s.tick;
        s.score = (s.score || 0) + world.wave2Bonus;
        for (const next of s.reserve) {
          next.born = s.tick;
          s.objects.push(next);
        }
        s.reserve.length = 0;
        api.effect?.('combo', s.x, screenY, 1.45);
        api.pop?.('WAVE 2! +' + world.wave2Bonus, s.x, screenY - r - 14, '#87ffcc');
        api.hitStop?.(2);
        api.feedback?.('Bonus wave!');
      } else if (!s.cleared) {
        s.cleared = true;
        const timeLeft = Math.max(0, world.seconds - s.tick / 60);
        const clearBonus = Math.round(timeLeft * world.clearBonusPerSec);
        if (clearBonus > 0) s.score = (s.score || 0) + clearBonus;
        api.effect?.('combo', s.x, screenY, 1.5);
        api.pop?.(clearBonus > 0 ? 'CLEAR! +' + clearBonus : 'CLEAR!', s.x, screenY - r - 12, '#ffd978');
        api.finish?.();
      }
    }
  }

  function fillPoly(ctx, color, ...pts) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.closePath();
    ctx.fill();
  }

  function strokePath(ctx, color, width, ...pts) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.stroke();
  }

  function fillEllipse(ctx, x, y, rx, ry, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  function paintGlow(ctx, api, key, x, y, r, color, innerAlpha = '55', midAlpha = '1c') {
    const hex = normalizeHex(color) ?? '#88ffe1';
    if (api.cacheCanvas) {
      const sprite = api.cacheCanvas('glow-' + key, () => {
        const size = 96;
        const half = size / 2;
        const buffer = typeof document !== 'undefined'
          ? document.createElement('canvas')
          : { width: size, height: size, getContext: () => null };
        buffer.width = size;
        buffer.height = size;
        const gctx = buffer.getContext('2d');
        if (gctx) {
          const grad = gctx.createRadialGradient(half, half, 2, half, half, half);
          grad.addColorStop(0, hex + innerAlpha);
          grad.addColorStop(0.55, hex + midAlpha);
          grad.addColorStop(1, hex + '00');
          gctx.fillStyle = grad;
          gctx.beginPath();
          gctx.arc(half, half, half, 0, Math.PI * 2);
          gctx.fill();
        }
        return buffer;
      });
      if (sprite && ctx.drawImage) {
        ctx.drawImage(sprite, x - r, y - r, r * 2, r * 2);
        return;
      }
    }
    ctx.save();
    ctx.globalAlpha = 0.2;
    api.circle(x, y, r, color);
    ctx.restore();
  }

  function yard(ctx, api) {
    const width = api.width ?? world.width;
    const height = stageHeight(api);
    const { rect, circle } = api;
    const bg = ctx.createLinearGradient(0, 0, width * 0.35, height);
    bg.addColorStop(0, '#050a14');
    bg.addColorStop(0.52, '#0c1d27');
    bg.addColorStop(1, '#050912');
    rect(0, 0, width, height, bg);

    // Subtle cyber bay radial ambient wash cached once in backdrop layer.
    const wash = ctx.createRadialGradient(width * 0.5, height * 0.42, 16, width * 0.5, height * 0.42, width * 0.72);
    wash.addColorStop(0, '#14443f36');
    wash.addColorStop(1, '#05091200');
    rect(0, 0, width, height, wash);

    ctx.strokeStyle = '#6ce2cb14';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = -height; x < width + height; x += 48) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x + height * 0.38, height);
      ctx.moveTo(x, 0);
      ctx.lineTo(x - height * 0.92, height);
    }
    ctx.stroke();

    // Bay deck dots at grid intersections inside the safe frame.
    for (let gx = 48; gx <= width - 48; gx += 48) {
      for (let gy = 96; gy <= height - 64; gy += 64) {
        circle(gx, gy, 1.1, '#87ffcc26');
      }
    }

    // Left/right illuminated containment rails keep outer 23px edges clean for swipes.
    for (const x of [6, width - 9]) {
      rect(x, 0, 3, height, '#1e5b52');
      for (let y = 18; y < height; y += 42) rect(x, y, 3, 12, '#87ffcc99');
    }
  }

  function drawContainmentCage(ctx, r, strokeColor) {
    ctx.save();
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = 1.6;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.arc(0, 0, r + 4, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    const b = r + 5.5;
    const leg = Math.max(4, r * 0.28);
    ctx.lineWidth = 2;
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      ctx.beginPath();
      ctx.moveTo(sx * (b - leg), sy * b);
      ctx.lineTo(sx * b, sy * b);
      ctx.lineTo(sx * b, sy * (b - leg));
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawProp(ctx, api, kind, unlocked) {
    const { rect, circle } = api;
    const prop = props[kind];
    const r = prop.size;
    const fill = unlocked ? prop.color : '#222d42';
    const shade = unlocked ? prop.shade : '#131a29';
    const accent = unlocked ? '#ffffffcc' : '#4a5c78';

    // Pre-rendered neon radial aura baked directly into the unlocked prop layer.
    if (unlocked) {
      const glowR = r + 11;
      const g = ctx.createRadialGradient(0, 0, r * 0.2, 0, 0, glowR);
      g.addColorStop(0, prop.glow + '52');
      g.addColorStop(0.65, prop.glow + '1c');
      g.addColorStop(1, prop.glow + '00');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, glowR, 0, Math.PI * 2);
      ctx.fill();
    }

    fillEllipse(ctx, 2, 5, r + 2, r * 0.54, '#02060e9e');

    if (kind === 0) {
      // Gold coin chip.
      fillEllipse(ctx, 0, 1.5, r, r * 0.86, shade);
      fillEllipse(ctx, 0, -1, r, r * 0.84, fill);
      rect(-1.1, -4.2, 2.2, 5.4, shade, 1);
      circle(-2, -3, 1.2, '#fff7d4');
    } else if (kind === 1) {
      // Energy canister capsule.
      rect(-r * 0.72, -r * 0.64, r * 1.44, r * 1.28, shade, 4);
      fillEllipse(ctx, 0, -r * 0.52, r * 0.72, r * 0.30, fill);
      circle(0, -r * 0.54, r * 0.23, '#102d32');
      rect(-r * 0.66, -1, r * 1.32, 3.5, fill, 1);
      rect(-r * 0.44, -r * 0.28, r * 0.3, r * 0.72, accent, 1);
    } else if (kind === 2) {
      // Isometric 3D beveled salvage crate.
      fillPoly(ctx, shade, [-r, -4], [0, 4], [0, r], [-r, r - 7]);
      fillPoly(ctx, unlocked ? '#955aa6' : '#1b2436', [0, 4], [r, -4], [r, r - 7], [0, r]);
      fillPoly(ctx, fill, [-r, -4], [0, -14], [r, -4], [0, 4]);
      strokePath(ctx, unlocked ? '#fff2ffaa' : '#4a5c78', 2, [-r * 0.55, -8.5], [0, -13], [r * 0.55, -8.5]);
      strokePath(ctx, unlocked ? '#f8caffaa' : '#3a4a64', 2.2, [-8, -6], [6, 1], [6, 10]);
      if (unlocked) {
        ctx.strokeStyle = prop.color + 'cc';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(0, 0, r + 3, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        drawContainmentCage(ctx, r, '#5d718f');
      }
    } else {
      // Heavy octagonal fusion reactor with 4 cooling fins.
      const fin = r * 0.94;
      for (const [fx, fy] of [[-fin, -4], [fin - 6, -4], [-3, -fin], [-3, fin - 6]]) {
        rect(fx, fy, 6, 6, unlocked ? '#d65382' : '#26334a', 1.5);
      }
      const k = r * 0.86;
      const m = k * 0.42;
      fillPoly(
        ctx,
        shade,
        [-m, -k], [m, -k], [k, -m], [k, m],
        [m, k], [-m, k], [-k, m], [-k, -m]
      );
      const inner = k * 0.76;
      const im = inner * 0.42;
      fillPoly(
        ctx,
        unlocked ? '#a83d66' : '#1b2436',
        [-im, -inner], [im, -inner], [inner, -im], [inner, im],
        [im, inner], [-im, inner], [-inner, im], [-inner, -im]
      );
      circle(0, 0, r * 0.44, unlocked ? fill : '#2e3c56');
      circle(0, 0, r * 0.22, unlocked ? '#ffeef5' : '#4d607e');
      if (unlocked) {
        ctx.strokeStyle = prop.color + 'dd';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(0, 0, r + 3.5, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        drawContainmentCage(ctx, r, '#677b9b');
      }
    }
  }

  function drawVortexTrail(ctx, api, s, r, trailColor) {
    if (api.reduceMotion || !s.trail || s.trail.length < 2) return;
    if (api.trail) {
      const points = s.trail.map(p => ({ x: p.x, y: project(p.y, api) }));
      api.trail(points, trailColor, Math.max(4, r * 0.42));
      return;
    }
    ctx.save();
    for (let i = 0; i < s.trail.length - 1; i++) {
      const p = s.trail[i];
      const frac = (i + 1) / s.trail.length;
      ctx.globalAlpha = frac * 0.22;
      api.circle(p.x, project(p.y, api), r * (0.35 + frac * 0.45), trailColor);
    }
    ctx.restore();
  }

  function drawVortex(ctx, api, s, r, trailColor) {
    const { circle } = api;
    const y = project(s.y, api);
    const pulse = api.reduceMotion ? 0 : Math.sin(s.tick * 0.14);

    if (api.glow) api.glow(s.x, y, r * 1.9, trailColor);
    else paintGlow(ctx, api, 'vortex-' + trailColor, s.x, y, r * 1.85, trailColor, '66', '22');

    drawVortexTrail(ctx, api, s, r, trailColor);

    // Growth shockwave ring after crossing crate/reactor size thresholds.
    const growAge = s.tick - (s.growAt ?? -100);
    if (!api.reduceMotion && growAge >= 0 && growAge < 18) {
      const p = growAge / 18;
      ctx.save();
      ctx.globalAlpha = (1 - p) * 0.8;
      ctx.strokeStyle = trailColor;
      ctx.lineWidth = 3 * (1 - p) + 1;
      ctx.beginPath();
      ctx.arc(s.x, y, r + p * 26, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    circle(s.x, y, r + 3 + pulse * 0.6, trailColor);
    circle(s.x, y, r, '#0f232e');
    circle(s.x, y - 1, r * 0.85, '#03070f');

    const spin = api.reduceMotion ? 0.6 : s.tick * 0.055;
    ctx.save();
    ctx.strokeStyle = trailColor;
    ctx.globalAlpha = 0.65;
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(s.x, y, r * 0.66, spin, spin + 3.4);
    ctx.stroke();
    ctx.globalAlpha = 0.35;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(s.x, y, r * 0.42, -spin * 1.4, -spin * 1.4 + 2.2);
    ctx.stroke();
    ctx.restore();
  }

  function draw(s, api) {
    const { ctx } = api;
    if (typeof ArcadeArt !== 'undefined' && ArcadeArt?.backdrop) ArcadeArt.backdrop(api, yard);
    else if (api.layer) api.layer('stage-art', yard);
    else yard(ctx, api);

    const r = radius(s);
    const trailColor = resolveTrailColor(api);
    drawVortex(ctx, api, s, r, trailColor);

    const pulse = api.reduceMotion ? 0 : 0.5 + 0.5 * Math.sin(s.tick * 0.14);
    for (const item of s.objects) {
      const age = item.eaten < 0 ? 0 : 1 + s.tick - item.eaten;
      if (age > 12) continue;

      const prop = props[item.type];
      const unlocked = prop.size < r;
      const t = age / 13;
      const ix = locationX(item, s.tick);
      const drawX = ix * (1 - t) + s.x * t;
      const drawY = project(item.y * (1 - t) + s.y * t, api);
      const spawnScale = api.reduceMotion || !item.born ? 1 : Math.min(1, (s.tick - item.born + 1) / 8);
      const scale = (1 - t) * spawnScale;
      if (scale <= 0.02) continue;

      ctx.save();
      ctx.translate(drawX, drawY);
      ctx.scale(scale, scale);

      const pad = prop.size + 14;
      const variant = unlocked ? 'open' : 'lock';
      if (api.layer) {
        api.layer(
          'salvage-' + variant + '-' + item.type,
          (c, a) => drawProp(c, a, item.type, unlocked),
          [-pad, -pad, pad * 2, pad * 2 + 2]
        );
      } else {
        drawProp(ctx, api, item.type, unlocked);
      }

      // Live targetable neon pulse on unlocked big salvage; barrier warning if touching locked prop.
      if (item.eaten < 0) {
        if (unlocked && item.type >= 2 && !api.reduceMotion) {
          ctx.globalAlpha = 0.35 + pulse * 0.45;
          ctx.strokeStyle = prop.color;
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(0, 0, prop.size + 5 + pulse * 2.5, 0, Math.PI * 2);
          ctx.stroke();
        } else if (!unlocked) {
          const touch = r + prop.size * 0.65;
          if ((ix - s.x) ** 2 + (item.y - s.y) ** 2 < touch * touch) {
            ctx.globalAlpha = 0.78;
            ctx.strokeStyle = '#ff8cb1';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(0, 0, prop.size + 5, 0, Math.PI * 2);
            ctx.stroke();
          }
        }
      }
      ctx.restore();
    }
  }

  function capturesDrag(from, api) {
    return from.y >= (api?.safe?.top ?? 88) && from.y <= (api?.height ?? 720) - (api?.safe?.bottom ?? 56);
  }

  registerGame({
    id: 'hole-swallow',
    title: 'Hole Swallow',
    genre: 'ARCADE',
    color: '#87ffcc',
    dark: '#09121f',
    ink: '#e7fff7',
    surface: 'linear-gradient(145deg, #101d2b, #143b38, #090f1c)',
    hint: 'Drag the hole under coins. Chain smaller finds to grow big enough for the reactors.',
    seconds: world.seconds,
    gesture: 'drag',
    tracksDrag: true,
    capturesDrag,
    config: { world, props },
    create,
    preview,
    draw,
    update,
    input() {},
    summary(s) {
      return 'You grew ' + (radius(s) / world.startRadius).toFixed(1) + '× · ' + s.eaten + ' swallowed';
    },
  });
})();
