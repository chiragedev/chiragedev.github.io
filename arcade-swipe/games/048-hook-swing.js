(() => {
  'use strict';

  const config = Object.freeze({
    seconds: 26,
    step: 1 / 60,
    width: 360,
    canonicalHeight: 520,
    playerScreenX: 96,
    runnerRadius: 8.5,
    ceilingY: 0.035,
    floorY: 0.965,
    railNearBand: 24,
    railNearCooldown: 1.35,
    spawnGrace: 1.05,
    graceGravity: 85,
    gravity: 610,
    terminalVy: 410,
    baseSpeed: 180,
    maxSpeed: 268,
    minFlightVx: 140,
    maxFlightVx: 345,
    airDrag: 0.34,
    minRopeLen: 54,
    maxRopeLen: 440,
    reelTargetLen: 215,
    reelRate: 135,
    swingBoost: 195,
    upSwingBoost: 85,
    maxSwingSpeed: 335,
    sweetMinNx: 0.24,
    sweetMaxNx: 0.84,
    autoDetachNx: 0.91,
    autoDetachNy: 0.06,
    anchorMinSpacing: 148,
    anchorMaxSpacing: 238,
    firstAnchorX: 165,
    firstAnchorY: 0.16,
    prismRadius: 24,
    nearMissMargin: 24,
    crashDelay: 0.22,
    trailLimit: 14,
    sparkPoolSize: 32,
    speedLinePoolSize: 14,
    pointsPerUnit: 16,
    slingBonus: 20,
    prismBonus: 35,
    nearMissBonus: 20,
  });

  const palette = Object.freeze({
    color: '#4ff4ff',
    dark: '#090d1a',
    surface: 'linear-gradient(165deg, #070a14, #10172b, #17122c)',
    ink: '#eefcff',
    cyan: '#4ff4ff',
    cyanSoft: '#4ff4ff44',
    amber: '#ffd166',
    amberSoft: '#ffd16655',
    magenta: '#ff4b8b',
    magentaBright: '#ff9ec2',
    railCore: '#7cf7ff',
    railWarn: '#ff6ca6',
    fail: '#ff5b61',
    hull: '#0f172b',
    slate: '#3c517a',
  });

  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = t => t * t * (3 - 2 * t);

  function safeBounds(api) {
    const height = api?.height ?? api?.h ?? 720;
    const top = api?.safe?.top ?? 88;
    const bottom = api?.safe?.bottom ?? 56;
    const span = Math.max(240, height - top - bottom);
    return { height, top, bottom, span };
  }

  function screenY(yNorm, api) {
    const { top, span } = safeBounds(api);
    return top + yNorm * span;
  }

  function screenX(worldX, state) {
    return config.playerScreenX + (worldX - state.x);
  }

  function paceAt(time, difficulty = 0) {
    const p = smooth(clamp(time / config.seconds, 0, 1));
    return lerp(config.baseSpeed, config.maxSpeed, p) * (0.94 + clamp(difficulty, 0, 1) * 0.14);
  }

  function droneYAt(obs, time) {
    if (obs.kind !== 'drone' || !obs.amp) return obs.y;
    return clamp(obs.y + Math.sin(time * obs.freq + obs.phase) * obs.amp, 0.24, 0.78);
  }

  function obstacleBoxes(obs, time) {
    const halfW = obs.halfW;
    if (obs.kind === 'pylon') {
      if (obs.fromTop) {
        return [{ left: obs.x - halfW, right: obs.x + halfW, top: config.ceilingY, bottom: obs.tipY }];
      }
      return [{ left: obs.x - halfW, right: obs.x + halfW, top: obs.tipY, bottom: config.floorY }];
    }
    if (obs.kind === 'gate') {
      return [
        { left: obs.x - halfW, right: obs.x + halfW, top: config.ceilingY, bottom: obs.topTip },
        { left: obs.x - halfW, right: obs.x + halfW, top: obs.botTip, bottom: config.floorY },
      ];
    }
    const cy = droneYAt(obs, time);
    return [{ left: obs.x - halfW, right: obs.x + halfW, top: cy - obs.halfH, bottom: cy + obs.halfH }];
  }

  function appendSpanContent(state, prevX, prevY, nextX, nextY, spanIndex, random, difficulty) {
    const tEst = clamp(nextX / 245, 0, config.seconds);
    const progress = clamp((tEst / config.seconds) * (0.92 + difficulty * 0.18), 0, 1);
    let spanObs = null;

    // First span after spawn stays obstacle-free so players learn the grapple arc safely.
    if (spanIndex >= 2) {
      const obsChance = lerp(0.56, 0.94, progress);
      if (random() < obsChance) {
        const obsX = lerp(prevX, nextX, 0.50 + random() * 0.20);
        const roll = random();
        const id = ++state.nextObsId;
        if (progress > 0.58 && roll > 0.82) {
          const gapCenter = lerp(0.45, 0.59, random());
          const gapHalf = lerp(0.23, 0.20, (progress - 0.58) / 0.42);
          spanObs = {
            id,
            kind: 'gate',
            x: obsX,
            halfW: 8.5,
            topTip: gapCenter - gapHalf,
            botTip: gapCenter + gapHalf,
            minClearance: Infinity,
            nearChecked: false,
          };
        } else if (spanIndex >= 4 && roll > 0.56) {
          const upperLane = random() < 0.48;
          const baseY = upperLane ? lerp(0.35, 0.45, random()) : lerp(0.58, 0.70, random());
          const amp = progress > 0.32 ? lerp(0.014, 0.034, progress) : 0;
          spanObs = {
            id,
            kind: 'drone',
            x: obsX,
            y: baseY,
            halfW: 11,
            halfH: lerp(0.030, 0.040, progress),
            amp,
            freq: 1.35 + random() * 0.8,
            phase: random() * Math.PI * 2,
            minClearance: Infinity,
            nearChecked: false,
          };
        } else {
          const fromTop = spanIndex === 2 ? false : random() < 0.46;
          const len = lerp(0.17, 0.34, progress) + (random() - 0.5) * 0.05;
          const clampedLen = clamp(len, 0.16, 0.35);
          spanObs = {
            id,
            kind: 'pylon',
            x: obsX,
            halfW: 8.5,
            fromTop,
            tipY: fromTop ? clamp(config.ceilingY + clampedLen, 0.19, 0.38) : clamp(config.floorY - clampedLen, 0.60, 0.80),
            minClearance: Infinity,
            nearChecked: false,
          };
        }
        state.obstacles.push(spanObs);
      }
    }

    const prismChance = spanIndex === 1 ? 1 : 0.76;
    if (random() < prismChance) {
      let px = lerp(prevX, nextX, 0.48 + random() * 0.2);
      let py = lerp(0.30, 0.54, random());
      if (spanObs) {
        px = spanObs.x + (random() - 0.5) * 26;
        if (spanObs.kind === 'pylon') {
          py = spanObs.fromTop
            ? clamp(spanObs.tipY + 0.11 + random() * 0.14, 0.34, 0.68)
            : clamp(spanObs.tipY - 0.11 - random() * 0.14, 0.26, 0.60);
        } else if (spanObs.kind === 'gate') {
          py = (spanObs.topTip + spanObs.botTip) * 0.5;
        } else {
          const goAbove = random() < 0.55;
          const offset = spanObs.halfH + spanObs.amp + 0.10 + random() * 0.05;
          py = clamp(goAbove ? spanObs.y - offset : spanObs.y + offset, 0.22, 0.78);
        }
      } else if (spanIndex === 1) {
        px = 252;
        py = 0.33;
      }
      state.prisms.push({
        id: ++state.nextPrismId,
        x: px,
        y: py,
        collected: false,
      });
    }
  }

  function extendCourse(state, random, difficulty = 0) {
    const horizon = state.x + 760;
    while (state.nextAnchorX < horizon) {
      const id = ++state.nextAnchorId;
      let ax;
      let ay;
      if (id === 1) {
        ax = config.firstAnchorX;
        ay = config.firstAnchorY;
      } else {
        const tEst = clamp(state.nextAnchorX / 245, 0, config.seconds);
        const progress = clamp((tEst / config.seconds) * (0.92 + difficulty * 0.16), 0, 1);
        const spacing = clamp(
          lerp(164, 224, progress) + (random() - 0.5) * 30,
          config.anchorMinSpacing,
          config.anchorMaxSpacing
        );
        ax = state.prevAnchorX + spacing;
        ay = clamp(0.14 + random() * 0.16 + Math.sin(id * 1.15) * 0.03, 0.12, 0.33);
      }
      state.anchors.push({ id, x: ax, y: ay, hooked: false });
      if (id > 1) {
        appendSpanContent(state, state.prevAnchorX, state.prevAnchorY, ax, ay, id - 1, random, difficulty);
      }
      state.prevAnchorX = ax;
      state.prevAnchorY = ay;
      state.nextAnchorX = ax + 165;
    }
  }

  function findBestAnchor(state) {
    let best = null;
    let bestCost = Infinity;
    for (let i = 0; i < state.anchors.length; i++) {
      const anchor = state.anchors[i];
      const dx = anchor.x - state.x;
      if (dx < -28 || dx > 265) continue;
      const dyPx = (anchor.y - state.y) * config.canonicalHeight;
      const dist = Math.hypot(dx, dyPx);
      if (dist > config.maxRopeLen || dist < 22) continue;
      let cost = Math.abs(dx - 115);
      if (dx < 10) cost += 95;
      if (anchor.y >= state.y + 0.04) cost += 160;
      if (anchor.id === state.lastAnchorId) cost += 190;
      if (cost < bestCost) {
        bestCost = cost;
        best = anchor;
      }
    }
    return best;
  }

  function spawnSparkBurst(state, x, y, count, color, speedScale = 1) {
    for (let i = 0; i < count; i++) {
      const slot = state.sparks[state.sparkCursor];
      state.sparkCursor = (state.sparkCursor + 1) % state.sparks.length;
      const angle = (state.sparkCursor * 2.399963) + i * 0.37;
      const speed = (65 + (state.sparkCursor % 9) * 18) * speedScale;
      slot.on = true;
      slot.x = x;
      slot.y = y;
      slot.vx = Math.cos(angle) * speed;
      slot.vy = Math.sin(angle) * speed;
      slot.age = 0;
      slot.life = 0.34 + (state.sparkCursor % 4) * 0.06;
      slot.size = 2 + (state.sparkCursor % 3);
      slot.color = color;
    }
  }

  function spawnSpeedLines(state, count = 7) {
    for (let i = 0; i < count; i++) {
      const slot = state.speedLines[state.speedLineCursor];
      state.speedLineCursor = (state.speedLineCursor + 1) % state.speedLines.length;
      const offsetNorm = ((state.speedLineCursor * 0.37) % 1) - 0.5;
      slot.on = true;
      slot.x = state.x + 15 + (i % 4) * 28;
      slot.y = clamp(state.y + offsetNorm * 0.28, 0.08, 0.92);
      slot.len = 26 + (i % 3) * 14;
      slot.vx = 180 + (i % 4) * 45;
      slot.age = 0;
      slot.life = 0.24;
    }
  }

  function attachBestAnchor(state, api) {
    const anchor = findBestAnchor(state);
    if (!anchor) return false;
    state.hasHooked = true;
    const dx = state.x - anchor.x;
    const dy = (state.y - anchor.y) * config.canonicalHeight;
    const dist = Math.hypot(dx, dy) || 1;
    const len = clamp(dist, config.minRopeLen, config.maxRopeLen);
    const nx = dx / dist;
    const ny = dy / dist;
    state.rope = {
      id: anchor.id,
      ax: anchor.x,
      ay: anchor.y,
      len,
      nx,
      ny,
      hookedAt: state.time,
    };
    if (anchor.id !== state.lastAnchorId) {
      state.lastAnchorId = anchor.id;
      anchor.hooked = true;
      state.hooks++;
    }
    const tx = ny;
    const ty = -nx;
    const pace = paceAt(state.time, api?.difficulty ?? 0);
    if (dist >= len - 2) {
      const vTan = Math.max(state.vx * tx + state.vy * ty, pace * 0.96);
      state.vx = vTan * tx;
      state.vy = vTan * ty;
    }
    const sx = config.playerScreenX;
    const sy = screenY(state.y, api);
    api.effect?.('hit', sx, sy, 0.96 + Math.min(0.45, state.combo * 0.05));
    if (!api.reduceMotion) {
      spawnSparkBurst(state, anchor.x, anchor.y, 5, palette.cyan, 0.55);
    }
    return true;
  }

  function releaseRope(state, api) {
    state.held = false;
    if (!state.rope) return;
    const rope = state.rope;
    state.rope = null;
    const pace = paceAt(state.time, api?.difficulty ?? 0);
    const sweet = rope.nx >= config.sweetMinNx && rope.nx <= config.sweetMaxNx && state.vx >= pace * 0.92;
    const sx = config.playerScreenX;
    const sy = screenY(state.y, api);
    if (sweet) {
      state.combo++;
      state.maxCombo = Math.max(state.maxCombo, state.combo);
      const pts = config.slingBonus + Math.min(state.combo, 6) * 4;
      state.bonusScore += pts;
      state.slings++;
      api.pop?.('SLING +' + pts, sx + 12, sy - 18, palette.cyan);
      api.effect?.(state.combo % 3 === 0 ? 'combo' : 'perfect', sx, sy, 1.05 + Math.min(0.45, state.combo * 0.06));
      if (!api.reduceMotion) spawnSpeedLines(state, 7);
    } else {
      if (!api.reduceMotion) spawnSpeedLines(state, 4);
    }
  }

  function updateScore(state) {
    state.score = Math.floor(state.x / config.pointsPerUnit) + state.bonusScore;
  }

  function triggerCrash(state, api, reason) {
    state.crashAt = state.time;
    state.held = false;
    state.rope = null;
    updateScore(state);
    const sx = config.playerScreenX;
    const sy = screenY(state.y, api);
    if (!api.reduceMotion) {
      spawnSparkBurst(state, state.x, state.y, 16, palette.fail, 1.3);
    }
    api.hitStop?.(4);
    api.feedback?.(reason);
    api.effect?.('fail', sx, sy);
  }

  function awardNearMiss(state, api, xOffset, yNorm) {
    state.combo++;
    state.maxCombo = Math.max(state.maxCombo, state.combo);
    state.nearMisses++;
    state.bonusScore += config.nearMissBonus;
    const sx = config.playerScreenX + xOffset;
    const sy = screenY(yNorm, api);
    api.pop?.('CLOSE +' + config.nearMissBonus, sx, clamp(sy - 20, 108, (api?.height ?? 720) - 96), palette.amber);
    api.hitStop?.(2);
    api.effect?.('perfect', sx, sy, 1.28);
  }

  function stepParticles(state, dt) {
    for (let i = 0; i < state.sparks.length; i++) {
      const s = state.sparks[i];
      if (!s.on) continue;
      s.age += dt;
      if (s.age >= s.life) {
        s.on = false;
        continue;
      }
      s.x += s.vx * dt;
      s.y += (s.vy * dt) / config.canonicalHeight;
      s.vy += 180 * dt;
    }
    for (let i = 0; i < state.speedLines.length; i++) {
      const line = state.speedLines[i];
      if (!line.on) continue;
      line.age += dt;
      if (line.age >= line.life) {
        line.on = false;
        continue;
      }
      line.x -= line.vx * dt;
    }
  }

  function create(random) {
    const state = {
      x: 0,
      y: 0.44,
      vx: 186,
      vy: -12,
      held: false,
      hasHooked: false,
      rope: null,
      targetAnchorId: 1,
      lastAnchorId: 0,
      anchors: [],
      obstacles: [],
      prisms: [],
      nextAnchorId: 0,
      nextObsId: 0,
      nextPrismId: 0,
      nextAnchorX: 0,
      prevAnchorX: 0,
      prevAnchorY: 0.16,
      combo: 0,
      maxCombo: 0,
      bonusScore: 0,
      hooks: 0,
      slings: 0,
      prismsCollected: 0,
      nearMisses: 0,
      inRailSkim: false,
      railNearCooldown: 0,
      crashAt: -1,
      trail: Array.from({ length: config.trailLimit }, () => ({ x: 0, y: 0.44, active: false })),
      trailHead: 0,
      trailStep: 0,
      sparks: Array.from({ length: config.sparkPoolSize }, () => ({
        on: false, x: 0, y: 0, vx: 0, vy: 0, age: 0, life: 0.35, size: 2, color: palette.cyan,
      })),
      sparkCursor: 0,
      speedLines: Array.from({ length: config.speedLinePoolSize }, () => ({
        on: false, x: 0, y: 0, len: 28, vx: 200, age: 0, life: 0.24,
      })),
      speedLineCursor: 0,
    };
    extendCourse(state, random, 0);
    return state;
  }

  function update(state, api) {
    const dt = config.step;
    stepParticles(state, dt);

    if (state.crashAt >= 0) {
      if (state.time - state.crashAt >= config.crashDelay) api.finish();
      return;
    }

    const difficulty = api.difficulty ?? 0;
    extendCourse(state, api.random, difficulty);

    const holding = Boolean(api.dragPoint);
    if (holding && !state.held) {
      state.held = true;
      attachBestAnchor(state, api);
    } else if (!holding && state.held) {
      releaseRope(state, api);
    }

    const pace = paceAt(state.time, difficulty);

    if (state.held && state.rope) {
      const rope = state.rope;
      let px = state.x;
      let py = state.y * config.canonicalHeight;
      const ax = rope.ax;
      const ay = rope.ay * config.canonicalHeight;

      state.vy += config.gravity * dt;
      px += state.vx * dt;
      py += state.vy * dt;

      const rx = px - ax;
      const ry = py - ay;
      const dist = Math.hypot(rx, ry) || 1;
      const nx = rx / dist;
      const ny = ry / dist;
      const tx = ny;
      const ty = -nx;

      if (dist >= rope.len) {
        if (rope.len > config.reelTargetLen) {
          rope.len = Math.max(config.reelTargetLen, rope.len - config.reelRate * dt);
        }
        px = ax + nx * rope.len;
        py = ay + ny * rope.len;
        let vTan = state.vx * tx + state.vy * ty;
        if (nx <= 0.35 && ny > 0.05) {
          vTan += config.swingBoost * dt;
        } else if (nx > 0.35 && nx <= 0.82 && ny > 0.06) {
          vTan += config.upSwingBoost * dt;
        }
        vTan = clamp(vTan, Math.max(185, pace * 1.02), config.maxSwingSpeed);
        state.vx = vTan * tx;
        state.vy = vTan * ty;
      } else {
        // Gentle tension reel-in while inside tether radius so slack converts smoothly.
        rope.len = Math.max(config.minRopeLen, rope.len - 95 * dt);
        state.vx = Math.max(state.vx, pace * 0.9);
      }

      rope.nx = nx;
      rope.ny = ny;
      state.x = px;
      state.y = py / config.canonicalHeight;

      if (nx > config.autoDetachNx || ny < config.autoDetachNy) {
        state.rope = null;
        if (!api.reduceMotion) spawnSpeedLines(state, 3);
      }
    } else {
      if (state.time < config.spawnGrace && !state.hasHooked) {
        state.vy += config.graceGravity * dt;
        const restore = (0.46 - state.y) * 140;
        state.vy = clamp(state.vy + restore * dt, -36, 52);
      } else {
        state.vy = Math.min(config.terminalVy, state.vy + config.gravity * dt);
      }
      const drag = Math.max(0, state.vx - pace) * config.airDrag * dt;
      state.vx = clamp(state.vx - drag, config.minFlightVx, config.maxFlightVx);
      state.x += state.vx * dt;
      state.y += (state.vy * dt) / config.canonicalHeight;
    }

    const bestTarget = findBestAnchor(state);
    state.targetAnchorId = bestTarget ? bestTarget.id : 0;

    // Record trail every 2 steps for smooth tapered neon ribbon.
    if (++state.trailStep >= 2) {
      state.trailStep = 0;
      const slot = state.trail[state.trailHead];
      slot.x = state.x;
      slot.y = state.y;
      slot.active = true;
      state.trailHead = (state.trailHead + 1) % state.trail.length;
    }

    // Rail bounds & skim detection.
    const rNorm = config.runnerRadius / config.canonicalHeight;
    const minRailY = config.ceilingY + rNorm;
    const maxRailY = config.floorY - rNorm;
    if (state.y <= minRailY || state.y >= maxRailY) {
      state.y = clamp(state.y, minRailY, maxRailY);
      triggerCrash(state, api, state.y <= 0.5 ? 'Ceiling overload' : 'Rail overload');
      return;
    }

    state.railNearCooldown = Math.max(0, state.railNearCooldown - dt);
    const skimNorm = config.railNearBand / config.canonicalHeight;
    const inSkim = state.time > config.spawnGrace && (state.y < minRailY + skimNorm || state.y > maxRailY - skimNorm);
    if (!inSkim && state.inRailSkim && state.railNearCooldown <= 0 && state.vx > 120) {
      state.railNearCooldown = config.railNearCooldown;
      awardNearMiss(state, api, 0, state.y);
    }
    state.inRailSkim = inSkim;

    // Prism gate pickups.
    for (let i = 0; i < state.prisms.length; i++) {
      const prism = state.prisms[i];
      if (prism.collected) continue;
      const dx = state.x - prism.x;
      const dy = (state.y - prism.y) * config.canonicalHeight;
      if (dx * dx + dy * dy <= config.prismRadius * config.prismRadius) {
        prism.collected = true;
        state.prismsCollected++;
        state.combo++;
        state.maxCombo = Math.max(state.maxCombo, state.combo);
        const pts = config.prismBonus + Math.min(state.combo, 6) * 5;
        state.bonusScore += pts;
        const sx = screenX(prism.x, state);
        const sy = screenY(prism.y, api);
        api.pop?.('PRISM +' + pts, sx, sy - 16, palette.amber);
        api.effect?.('perfect', sx, sy, 1.12 + Math.min(0.45, state.combo * 0.06));
        if (!api.reduceMotion) spawnSparkBurst(state, prism.x, prism.y, 8, palette.amber, 0.9);
      }
    }

    // Obstacle collision & close-shave detection.
    const rx = config.runnerRadius;
    const nearPad = config.nearMissMargin;
    for (let i = 0; i < state.obstacles.length; i++) {
      const obs = state.obstacles[i];
      if (obs.x + obs.halfW + rx + nearPad < state.x) {
        if (!obs.nearChecked) {
          obs.nearChecked = true;
          if (obs.minClearance > 0 && obs.minClearance <= nearPad) {
            awardNearMiss(state, api, 0, state.y);
          }
        }
        continue;
      }
      if (obs.x - obs.halfW - rx > state.x) continue;

      const boxes = obstacleBoxes(obs, state.time);
      for (let b = 0; b < boxes.length; b++) {
        const box = boxes[b];
        const nearX = clamp(state.x, box.left, box.right);
        const topPx = box.top * config.canonicalHeight;
        const botPx = box.bottom * config.canonicalHeight;
        const pyPx = state.y * config.canonicalHeight;
        const nearY = clamp(pyPx, topPx, botPx);
        const dist = Math.hypot(state.x - nearX, pyPx - nearY);
        if (dist < rx) {
          triggerCrash(state, api, obs.kind === 'drone' ? 'Laser drone' : 'Laser pylon');
          return;
        }
        obs.minClearance = Math.min(obs.minClearance, dist - rx);
      }
    }

    // Prune passed entities to guarantee bounded memory in multi-minute sessions.
    while (state.anchors.length && state.anchors[0].x < state.x - 240 && state.anchors[0].id !== state.rope?.id) {
      state.anchors.shift();
    }
    while (state.obstacles.length && state.obstacles[0].x < state.x - 180) {
      state.obstacles.shift();
    }
    while (state.prisms.length && state.prisms[0].x < state.x - 180) {
      state.prisms.shift();
    }

    updateScore(state);
  }

  function input(state, from, to, api) {
    if (state.crashAt >= 0) return;
    if (state.held || state.rope) {
      releaseRope(state, api);
    }
  }

  function preview(state, api) {
    state.x = 126;
    state.y = 0.45;
    state.vx = 258;
    state.vy = -78;
    state.held = true;
    state.hasHooked = true;
    const first = state.anchors[0];
    if (first) {
      const dx = state.x - first.x;
      const dy = (state.y - first.y) * config.canonicalHeight;
      const dist = Math.hypot(dx, dy) || 1;
      state.rope = {
        id: first.id,
        ax: first.x,
        ay: first.y,
        len: dist,
        nx: dx / dist,
        ny: dy / dist,
        hookedAt: 0,
      };
    }
    state.targetAnchorId = state.anchors[1]?.id ?? 0;
    if (!state.obstacles.some(o => o.x > state.x + 80 && o.x < state.x + 230)) {
      state.obstacles.unshift({
        id: 999,
        kind: 'drone',
        x: state.x + 195,
        y: 0.54,
        halfW: 11,
        halfH: 0.034,
        amp: 0,
        freq: 0,
        phase: 0,
        minClearance: Infinity,
        nearChecked: false,
      });
    }
    for (let i = 0; i < state.trail.length; i++) {
      const t = (state.trail.length - 1 - i) * 0.04;
      state.trail[i].x = state.x - t * 235;
      state.trail[i].y = clamp(state.y + Math.sin(t * 7) * 0.06 + t * 0.08, 0.14, 0.82);
      state.trail[i].active = true;
    }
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

  function drawGlowSprite(api, x, y, radius, spriteKey, inner, outer, fallbackColor) {
    if (typeof api.glow === 'function') {
      api.glow(x, y, radius, fallbackColor);
      return;
    }
    const sprite = api.cacheCanvas?.(spriteKey, () => makeGlowSprite(inner, outer));
    if (sprite) {
      api.ctx.drawImage(sprite, x - radius, y - radius, radius * 2, radius * 2);
      return;
    }
    api.circle?.(x, y, radius * 0.72, outer);
  }

  function paintBackdrop(bgCtx, bgApi) {
    const height = bgApi.height ?? bgApi.h ?? 720;
    const grad = bgCtx.createLinearGradient(0, 0, 0, height);
    grad.addColorStop(0, '#050811');
    grad.addColorStop(0.35, '#0b1224');
    grad.addColorStop(0.72, '#14122d');
    grad.addColorStop(1, '#070914');
    bgCtx.fillStyle = grad;
    bgCtx.fillRect(0, 0, config.width, height);

    // Subtle stars across full bleed.
    for (let i = 0; i < 48; i++) {
      const sx = (i * 83 + 17) % config.width;
      const sy = (i * 113 + 29) % height;
      const r = i % 6 === 0 ? 1.3 : 0.75;
      bgCtx.fillStyle = i % 5 === 0 ? '#8ff6ff66' : '#c8d7ff44';
      bgCtx.fillRect(sx, sy, r * 2, r * 2);
    }

    // Distant horizon cyber-glow band.
    const bandY = height * 0.56;
    const hGlow = bgCtx.createLinearGradient(0, bandY - 70, 0, bandY + 90);
    hGlow.addColorStop(0, 'rgba(79,244,255,0)');
    hGlow.addColorStop(0.5, 'rgba(79,244,255,0.08)');
    hGlow.addColorStop(1, 'rgba(255,75,139,0)');
    bgCtx.fillStyle = hGlow;
    bgCtx.fillRect(0, bandY - 70, config.width, 160);
  }

  function drawParallaxCity(state, api) {
    const { ctx } = api;
    const { height, top, bottom } = safeBounds(api);
    const horizonBase = height - bottom - 8;
    const shiftFar = (state.x * 0.14) % 120;
    ctx.fillStyle = '#0d152a';
    for (let i = -1; i < 5; i++) {
      const bx = i * 120 - shiftFar;
      const bh = 68 + ((i + 7) * 37) % 74;
      ctx.fillRect(bx, horizonBase - bh, 52, bh + bottom + 8);
      ctx.fillRect(bx + 56, horizonBase - bh * 0.65, 38, bh * 0.65 + bottom + 8);
    }

    // Subtle vertical grid columns scrolling gently.
    const gridShift = (state.x * 0.3) % 72;
    ctx.strokeStyle = 'rgba(79,244,255,0.06)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let gx = -gridShift; gx <= config.width; gx += 72) {
      ctx.moveTo(gx, top);
      ctx.lineTo(gx, height - bottom);
    }
    ctx.stroke();
  }

  function drawRails(state, api) {
    const { ctx } = api;
    const { height } = safeBounds(api);
    const yCeil = screenY(config.ceilingY, api);
    const yFloor = screenY(config.floorY, api);
    const closeCeil = state.y < config.ceilingY + 0.08;
    const closeFloor = state.y > config.floorY - 0.08;

    // Subtle dark shroud outside safe rails for crisp HUD contrast.
    ctx.fillStyle = 'rgba(4, 7, 16, 0.56)';
    ctx.fillRect(0, 0, config.width, yCeil);
    ctx.fillRect(0, yFloor, config.width, height - yFloor);

    const drawRailLine = (y, warn) => {
      ctx.fillStyle = warn ? 'rgba(255, 75, 139, 0.24)' : 'rgba(79, 244, 255, 0.16)';
      ctx.fillRect(0, y - 5, config.width, 10);
      ctx.fillStyle = warn ? palette.railWarn : palette.railCore;
      ctx.fillRect(0, y - 1, config.width, 2);

      const tickOffset = (state.x * 0.85) % 36;
      ctx.fillStyle = warn ? '#ffd6e6' : '#c6fcff';
      for (let tx = -tickOffset; tx < config.width; tx += 36) {
        ctx.fillRect(tx, y - 2, 12, 1);
      }
    };

    drawRailLine(yCeil, closeCeil);
    drawRailLine(yFloor, closeFloor);
  }

  function drawAnchors(state, api) {
    const { ctx } = api;
    const pulse = 0.5 + 0.5 * Math.sin(state.time * 7);

    for (let i = 0; i < state.anchors.length; i++) {
      const anchor = state.anchors[i];
      const sx = screenX(anchor.x, state);
      if (sx < -36 || sx > config.width + 36) continue;
      const sy = screenY(anchor.y, api);
      const isHooked = state.rope?.id === anchor.id;
      const isTarget = !state.rope && state.targetAnchorId === anchor.id;

      if (isHooked || isTarget) {
        drawGlowSprite(
          api,
          sx,
          sy,
          isHooked ? 26 : 22,
          isHooked ? 'glow-amber' : 'glow-cyan',
          isHooked ? 'rgba(255,225,130,0.65)' : 'rgba(130,248,255,0.65)',
          isHooked ? 'rgba(255,180,60,0.18)' : 'rgba(79,244,255,0.18)',
          isHooked ? palette.amber : palette.cyan
        );
      }

      // Outer node housing.
      ctx.beginPath();
      ctx.arc(sx, sy, 9, 0, Math.PI * 2);
      ctx.fillStyle = '#0e1629';
      ctx.fill();
      ctx.lineWidth = 2.4;
      ctx.strokeStyle = isHooked ? palette.amber : isTarget ? palette.cyan : anchor.hooked ? '#4e6790' : '#7ac9e8';
      ctx.stroke();

      // Inner node core.
      ctx.beginPath();
      ctx.arc(sx, sy, 3.6, 0, Math.PI * 2);
      ctx.fillStyle = isHooked ? '#fff3c4' : isTarget ? '#d7ffff' : '#6f8ab5';
      ctx.fill();

      // Pulsing cyber-brackets on targeted nearest anchor.
      if (isTarget) {
        const b = 13 + pulse * 3.5;
        const arm = 5;
        ctx.strokeStyle = palette.cyan;
        ctx.lineWidth = 2;
        ctx.beginPath();
        // Top-left
        ctx.moveTo(sx - b, sy - b + arm); ctx.lineTo(sx - b, sy - b); ctx.lineTo(sx - b + arm, sy - b);
        // Top-right
        ctx.moveTo(sx + b - arm, sy - b); ctx.lineTo(sx + b, sy - b); ctx.lineTo(sx + b, sy - b + arm);
        // Bottom-left
        ctx.moveTo(sx - b, sy + b - arm); ctx.lineTo(sx - b, sy + b); ctx.lineTo(sx - b + arm, sy + b);
        // Bottom-right
        ctx.moveTo(sx + b - arm, sy + b); ctx.lineTo(sx + b, sy + b); ctx.lineTo(sx + b, sy + b - arm);
        ctx.stroke();
      }
    }
  }

  function drawPrisms(state, api) {
    const { ctx } = api;
    for (let i = 0; i < state.prisms.length; i++) {
      const prism = state.prisms[i];
      if (prism.collected) continue;
      const sx = screenX(prism.x, state);
      if (sx < -32 || sx > config.width + 32) continue;
      const sy = screenY(prism.y, api);
      const bob = Math.sin(state.time * 4.5 + prism.id) * 2.5;
      const py = sy + bob;

      drawGlowSprite(api, sx, py, 20, 'glow-amber', 'rgba(255,230,140,0.6)', 'rgba(255,190,64,0.16)', palette.amber);

      ctx.save();
      ctx.translate(sx, py);
      ctx.rotate(state.time * 1.6 + prism.id * 0.7);
      ctx.strokeStyle = palette.amber;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(0, -11);
      ctx.lineTo(9, 0);
      ctx.lineTo(0, 11);
      ctx.lineTo(-9, 0);
      ctx.closePath();
      ctx.fillStyle = 'rgba(255, 209, 102, 0.22)';
      ctx.fill();
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(0, -5);
      ctx.lineTo(4, 0);
      ctx.lineTo(0, 5);
      ctx.lineTo(-4, 0);
      ctx.closePath();
      ctx.fillStyle = '#fff5cf';
      ctx.fill();
      ctx.restore();
    }
  }

  function drawObstacles(state, api) {
    const { ctx } = api;
    for (let i = 0; i < state.obstacles.length; i++) {
      const obs = state.obstacles[i];
      const sx = screenX(obs.x, state);
      if (sx < -40 || sx > config.width + 40) continue;

      if (obs.kind === 'drone') {
        const cy = screenY(droneYAt(obs, state.time), api);
        const hh = obs.halfH * safeBounds(api).span;
        const hw = obs.halfW;
        drawGlowSprite(api, sx, cy, 28, 'glow-magenta', 'rgba(255,95,155,0.55)', 'rgba(255,60,125,0.15)', palette.magenta);

        // Drone laser core field.
        ctx.fillStyle = 'rgba(255, 75, 139, 0.24)';
        ctx.fillRect(sx - hw, cy - hh, hw * 2, hh * 2);
        ctx.strokeStyle = palette.magenta;
        ctx.lineWidth = 2;
        ctx.strokeRect(sx - hw, cy - hh, hw * 2, hh * 2);

        // Stealth chassis diamond & glowing eye.
        ctx.fillStyle = '#151c33';
        ctx.beginPath();
        ctx.moveTo(sx - hw - 3, cy);
        ctx.lineTo(sx, cy - 10);
        ctx.lineTo(sx + hw + 3, cy);
        ctx.lineTo(sx, cy + 10);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = palette.magentaBright;
        ctx.lineWidth = 1.6;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(sx, cy, 3.8, 0, Math.PI * 2);
        ctx.fillStyle = '#ffdce9';
        ctx.fill();
        continue;
      }

      const boxes = obstacleBoxes(obs, state.time);
      for (let b = 0; b < boxes.length; b++) {
        const box = boxes[b];
        const topY = screenY(box.top, api);
        const botY = screenY(box.bottom, api);
        const w = obs.halfW * 2;
        const h = Math.max(4, botY - topY);

        ctx.fillStyle = 'rgba(255, 75, 139, 0.26)';
        ctx.fillRect(sx - obs.halfW - 3, topY, w + 6, h);
        ctx.fillStyle = '#191f38';
        ctx.fillRect(sx - obs.halfW, topY, w, h);
        ctx.fillStyle = palette.magenta;
        ctx.fillRect(sx - 2.5, topY, 5, h);
        ctx.fillStyle = '#ffd9e8';
        ctx.fillRect(sx - 1, topY, 2, h);

        const tipY = box.top <= config.ceilingY + 0.001 ? botY : topY;
        drawGlowSprite(api, sx, tipY, 16, 'glow-magenta', 'rgba(255,95,155,0.55)', 'rgba(255,60,125,0.15)', palette.magenta);
        ctx.fillStyle = palette.magentaBright;
        ctx.fillRect(sx - obs.halfW - 2, tipY - 2, w + 4, 4);
      }
    }
  }

  function drawRopeAndRunner(state, api) {
    const { ctx } = api;
    const rx = config.playerScreenX;
    const ry = screenY(state.y, api);

    // Neon grapple beam while hooked.
    if (state.held && state.rope) {
      const ax = screenX(state.rope.ax, state);
      const ay = screenY(state.rope.ay, api);
      ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(79, 244, 255, 0.30)';
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.moveTo(rx, ry);
      ctx.lineTo(ax, ay);
      ctx.stroke();

      ctx.strokeStyle = palette.cyan;
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(rx, ry);
      ctx.lineTo(ax, ay);
      ctx.stroke();

      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(rx, ry);
      ctx.lineTo(ax, ay);
      ctx.stroke();
    } else if (state.targetAnchorId && state.crashAt < 0) {
      // Subtle targeting sightline to next hook node.
      const target = state.anchors.find(a => a.id === state.targetAnchorId);
      if (target) {
        const tx = screenX(target.x, state);
        const ty = screenY(target.y, api);
        ctx.save();
        ctx.setLineDash([4, 6]);
        ctx.strokeStyle = 'rgba(79, 244, 255, 0.28)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(rx, ry);
        ctx.lineTo(tx, ty);
        ctx.stroke();
        ctx.restore();
      }
    }

    // Build chronological trail points for api.trail?.() + fallback stroke.
    const rawTrail = api.cosmetic?.trail;
    const trailColor = typeof rawTrail === 'string' && /^#|^rgb/i.test(rawTrail)
      ? rawTrail
      : (rawTrail && typeof rawTrail === 'object' && typeof rawTrail.color === 'string')
        ? rawTrail.color
        : palette.cyan;

    const pts = [];
    for (let i = 0; i < state.trail.length; i++) {
      const idx = (state.trailHead + i) % state.trail.length;
      const slot = state.trail[idx];
      if (!slot.active) continue;
      pts.push({ x: screenX(slot.x, state), y: screenY(slot.y, api) });
    }
    pts.push({ x: rx, y: ry });

    if (pts.length >= 2) {
      if (typeof api.trail === 'function') {
        api.trail(pts, rawTrail || trailColor, 5.5);
      } else {
        ctx.lineCap = 'round';
        for (let i = 1; i < pts.length; i++) {
          const frac = i / (pts.length - 1);
          ctx.globalAlpha = frac * 0.65;
          ctx.strokeStyle = trailColor;
          ctx.lineWidth = 1.5 + frac * 4.5;
          ctx.beginPath();
          ctx.moveTo(pts[i - 1].x, pts[i - 1].y);
          ctx.lineTo(pts[i].x, pts[i].y);
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
      }
    }

    // Speed lines.
    if (!api.reduceMotion) {
      ctx.strokeStyle = 'rgba(200, 252, 255, 0.62)';
      ctx.lineWidth = 1.6;
      for (let i = 0; i < state.speedLines.length; i++) {
        const line = state.speedLines[i];
        if (!line.on) continue;
        const alpha = 1 - line.age / line.life;
        const lx = screenX(line.x, state);
        const ly = screenY(line.y, api);
        ctx.globalAlpha = alpha * 0.7;
        ctx.beginPath();
        ctx.moveTo(lx, ly);
        ctx.lineTo(lx - line.len, ly);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }

    // Runner glow & silhouette.
    const coreColor = state.crashAt >= 0 ? palette.fail : state.rope ? palette.amber : palette.cyan;
    drawGlowSprite(
      api,
      rx,
      ry,
      24,
      state.crashAt >= 0 ? 'glow-magenta' : state.rope ? 'glow-amber' : 'glow-cyan',
      state.crashAt >= 0 ? 'rgba(255,95,120,0.65)' : 'rgba(135,248,255,0.7)',
      state.crashAt >= 0 ? 'rgba(255,60,90,0.18)' : 'rgba(79,244,255,0.18)',
      coreColor
    );

    const pitch = Math.atan2(state.vy, Math.max(80, state.vx));
    ctx.save();
    ctx.translate(rx, ry);
    ctx.rotate(clamp(pitch, -0.75, 0.75));
    ctx.beginPath();
    ctx.arc(0, 0, 10.5, 0, Math.PI * 2);
    ctx.fillStyle = palette.hull;
    ctx.fill();
    ctx.lineWidth = 2.6;
    ctx.strokeStyle = coreColor;
    ctx.stroke();

    // Forward visor & luminous core.
    ctx.beginPath();
    ctx.moveTo(-4, -5);
    ctx.lineTo(9, 0);
    ctx.lineTo(-4, 5);
    ctx.closePath();
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.restore();
  }

  function drawSparks(state, api) {
    if (api.reduceMotion) return;
    const { ctx } = api;
    for (let i = 0; i < state.sparks.length; i++) {
      const s = state.sparks[i];
      if (!s.on) continue;
      const alpha = clamp(1 - s.age / s.life, 0, 1);
      const sx = screenX(s.x, state);
      const sy = screenY(s.y, api);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = s.color;
      ctx.fillRect(sx - s.size * 0.5, sy - s.size * 0.5, s.size, s.size);
    }
    ctx.globalAlpha = 1;
  }

  function draw(state, api) {
    if (api.layer) {
      api.layer('bg', paintBackdrop);
    } else {
      paintBackdrop(api.ctx, api);
    }
    drawParallaxCity(state, api);
    drawRails(state, api);
    drawPrisms(state, api);
    drawObstacles(state, api);
    drawAnchors(state, api);
    drawRopeAndRunner(state, api);
    drawSparks(state, api);
  }

  function capturesDrag(from, api) {
    if (!from) return false;
    const { height, top, bottom } = safeBounds(api);
    return from.x >= 23 && from.x <= 337 && from.y >= top && from.y <= height - bottom;
  }

  function summary(state) {
    const meters = Math.floor(state.x / config.pointsPerUnit);
    return meters + ' m · ' + state.prismsCollected + (state.prismsCollected === 1 ? ' prism' : ' prisms') +
      ' · ' + state.nearMisses + ' close';
  }

  registerGame({
    id: 'hook-swing',
    title: 'Hook Swing',
    genre: 'SKILL',
    hint: 'Hold to grapple a node and swing. Release to fling forward.',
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
