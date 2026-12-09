'use strict';

const byId = id => document.getElementById(id);
const card = byId('card');
const peekCard = byId('peek-card');
const peekBoard = byId('peek-board');
const peekCtx = peekBoard?.getContext('2d');
const board = byId('board');
const roundClock = byId('round-clock');
const ctx = board.getContext('2d');
const feedControls = byId('feed-controls');
const hub = byId('hub');
const hubContent = byId('hub-content');
const w = 360;
let bottomInset = 0;
const ticksPerSecond = 60;
const tabIds = ['feed', 'browse', 'ghosts', 'daily', 'profile'];
const coverCache = new Map();
const pendingCovers = new Map();
const previewBuffers = new Map();
let games = [];
let index = 0;
let round = null;
let preview = null;
let gesture = null;
let feedSnap = null;
let retry = {};
let frame = 0;
let lastTick = 0;
let resultTap = null;
let warmRequest = 0;
let coverQueueFrame = 0;
let coverQueue = [];
let coverCanvas = null;

const aspect = StageGeometry.measure(360, 720);
let activePage = 'feed';
let nativeForeground = true;

function drawing(targetCtx, layout = aspect) {
  function rect(x, y, width, height, color, radius = 0) {
    targetCtx.fillStyle = color;
    if (radius <= .5 || width <= 1 || height <= 1) {
      targetCtx.fillRect(x, y, width, height);
      return;
    }
    const r = Math.min(radius, width * .5, height * .5);
    targetCtx.beginPath();
    targetCtx.moveTo(x + r, y);
    targetCtx.arcTo(x + width, y, x + width, y + height, r);
    targetCtx.arcTo(x + width, y + height, x, y + height, r);
    targetCtx.arcTo(x, y + height, x, y, r);
    targetCtx.arcTo(x, y, x + width, y, r);
    targetCtx.closePath();
    targetCtx.fill();
  }

  function circle(x, y, radius, color, outline = false) {
    targetCtx.beginPath();
    targetCtx.arc(x, y, radius, 0, Math.PI * 2);
    if (outline) {
      targetCtx.strokeStyle = color;
      targetCtx.lineWidth = 3;
      targetCtx.stroke();
    } else {
      targetCtx.fillStyle = color;
      targetCtx.fill();
    }
  }

  function label(text, x, y, size, color = '#fff', weight = 800) {
    const font = weight + ' ' + size + 'px system-ui';
    if (targetCtx.font !== font) targetCtx.font = font;
    if (targetCtx.textAlign !== 'center') targetCtx.textAlign = 'center';
    if (targetCtx.textBaseline !== 'middle') targetCtx.textBaseline = 'middle';
    targetCtx.fillStyle = color;
    targetCtx.fillText(text, x, y, w - 20);
  }

  function layer(cacheCanvas, key, paint, [x, y, width, height] = [0, 0, w, layout.height]) {
    const canvas = cacheCanvas(key, () => {
      const buffer = document.createElement('canvas');
      buffer.width = Math.ceil(width);
      buffer.height = Math.ceil(height);
      const layerCtx = buffer.getContext('2d');
      layerCtx.translate(-x, -y);
      paint(layerCtx, drawing(layerCtx, layout));
      return buffer;
    });
    targetCtx.drawImage(canvas, x, y);
  }

  return {
    ctx: targetCtx, w, width: w, rect, circle, label, layer,
    get h() { return layout.height; },
    get height() { return layout.height; },
    get safe() { return layout.safe; },
  };
}
const stageDrawing = drawing(ctx);

const sessionCallbacks = {
  getDrag(run) { return run === round && gesture?.playing ? gesture : null; },
  effect(run, type, x, y, pitch) {
    if (run !== round) return;
    const combo = type === 'fail' ? 1 : Math.max(readCombo(run), run.effectCombo + 1);
    const color = (type === 'perfect' || type === 'combo')
      ? (run.api?.cosmetic?.trail || run.game.color)
      : run.game.color;
    GameEffects.emit(type, x, y, pitch, run.state.time, color, combo);
    if (type === 'perfect' || type === 'combo') run.effectCombo++;
    else run.effectCombo = 0;
  },
  pop(run, text, x, y, color) {
    if (run === round) GameEffects.pop?.(text, x, y, color, run.state.time);
  },
  beat(run, number) {
    if (run === round && run.targetStep - run.step < 5) GameEffects.beat(number);
  },
};

function createRun(game, seed, tools = stageDrawing, difficulty = .35) {
  const cosmetic = typeof ArcadeProgress?.getCosmetic === 'function' ? ArcadeProgress.getCosmetic() : {};
  return new GameSession(game, seed, { ...tools, cosmetic }, difficulty, sessionCallbacks);
}

function sizeBoard() {
  const logicalWidth = board.clientWidth;
  const logicalHeight = board.clientHeight;
  if (!logicalWidth || !logicalHeight) return;
  const detailLimit = navigator.hardwareConcurrency <= 2 ? 1 : 1.75;
  const density = Math.min(window.devicePixelRatio || 1, detailLimit);
  const width = Math.max(1, Math.round(logicalWidth * density));
  const height = Math.max(1, Math.round(logicalHeight * density));
  if (board.width !== width || board.height !== height) {
    board.width = width;
    board.height = height;
  }
  const next = StageGeometry.measure(logicalWidth, logicalHeight, bottomInset);
  const changed = next.height !== aspect.height || next.safe.bottom !== aspect.safe.bottom;
  Object.assign(aspect, next);
  if (changed) {
    clearPreviewBuffers();
    for (const run of [round, preview]) {
      if (!run?.api) continue;
      run.clearDrawingCache();
      Object.assign(run.api, { height: next.height, h: next.height, safe: next.safe });
    }
  }
}

function stageTransform(painter, offset = { x: 0, y: 0 }) {
  const dx = board.width / board.clientWidth;
  const dy = board.height / board.clientHeight;
  painter.setTransform(dx * aspect.scale, 0, 0, dy * aspect.scale,
    dx * (aspect.left + offset.x * aspect.scale), dy * (aspect.top + offset.y * aspect.scale));
}

function draw(run) {
  ctx.resetTransform();
  ctx.clearRect(0, 0, board.width, board.height);
  const offset = run === round ? GameEffects.shake(run.state.time) : { x: 0, y: 0 };
  stageTransform(ctx, offset);
  ctx.save();
  run.game.draw(run.state, run.api);
  ctx.restore();
  if (run.ghost) drawGhost(run);
  if (run === round) GameEffects.draw(ctx, run.state.time);
  if (run.feedbackEnd > run.state.time) {
    const width = Math.min(208, Math.max(88, run.feedback.length * 8 + 20));
    stageDrawing.rect((w - width) / 2, 51, width, 28, '#10182af0', 14);
    stageDrawing.label(run.feedback, 180, 65, 14, '#ffffff');
  }
}

function drawGhost(run) {
  const action = GameRuns.latestAt(run.ghost.actions, run.step);
  if (!action || run.step - action[0] > 24) return;
  const [, x1, firstY, x2, lastY] = action;
  const y1 = run.ghost.normalizedY ? StageGeometry.decodeY(firstY, run.api) : firstY;
  const y2 = run.ghost.normalizedY ? StageGeometry.decodeY(lastY, run.api) : lastY;
  const phase = (run.step - action[0]) / 24;
  ctx.save();
  ctx.globalAlpha = .75 * (1 - phase);
  ctx.strokeStyle = '#dac3ff';
  ctx.lineWidth = 2;
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  ctx.setLineDash([]);
  stageDrawing.circle(x2, y2, 8 + phase * 23, '#dac3ff', true);
  ctx.restore();
}

function gameSurface(game) {
  return game.surface ?? 'linear-gradient(150deg, ' + game.dark + ', #171624)';
}

function bestCaption(game) {
  const score = ArcadeProgress.getBest(game.id);
  return score === null ? '' : 'Best ' + GameScores.format(game, score);
}

function renderPreviewBuffer(game) {
  if (previewBuffers.has(game.id)) {
    const cached = previewBuffers.get(game.id);
    previewBuffers.delete(game.id);
    previewBuffers.set(game.id, cached);
    return cached;
  }
  const buffer = document.createElement('canvas');
  buffer.width = w;
  buffer.height = Math.ceil(aspect.height);
  const painter = buffer.getContext('2d');
  const tempRun = createRun(game, 38639, drawing(painter));
  try {
    game.preview?.(tempRun.state, tempRun.api);
    game.draw(tempRun.state, tempRun.api);
  } finally {
    tempRun.destroy();
  }
  previewBuffers.set(game.id, buffer);
  while (previewBuffers.size > 4) {
    const oldest = previewBuffers.keys().next().value;
    releasePreviewBuffer(previewBuffers.get(oldest));
    previewBuffers.delete(oldest);
  }
  return buffer;
}

function releasePreviewBuffer(buffer) {
  buffer.width = 0;
  buffer.height = 0;
}

function stopPreviewWarmup() {
  if (!warmRequest) return;
  if (window.requestIdleCallback) window.cancelIdleCallback(warmRequest);
  else cancelAnimationFrame(warmRequest);
  warmRequest = 0;
}

function clearPreviewBuffers() {
  stopPreviewWarmup();
  for (const buffer of previewBuffers.values()) releasePreviewBuffer(buffer);
  previewBuffers.clear();
}

function warmNearbyPreviews() {
  stopPreviewWarmup();
  if (games.length < 2 || activePage !== 'feed' || !nativeForeground || document.hidden || gesture || feedSnap) return;
  const neighbors = new Set([games[(index + 1) % games.length], games[(index - 1 + games.length) % games.length]]);
  const targets = [...neighbors].filter(game => !previewBuffers.has(game.id));
  function schedule() {
    if (!targets.length) return;
    warmRequest = window.requestIdleCallback
      ? window.requestIdleCallback(warmNext, { timeout: 200 })
      : requestAnimationFrame(warmNext);
  }
  function warmNext() {
    warmRequest = 0;
    if (activePage !== 'feed' || !nativeForeground || document.hidden || gesture || feedSnap) return;
    renderPreviewBuffer(targets.shift());
    schedule();
  }
  schedule();
}

function bestGhostFor(game, list = GameRuns.list(games)) {
  let best = null;
  for (const item of list) {
    if (item.game !== game.id || !GameScores.valid(game, item.score)) continue;
    if (!best || GameScores.better(game, item.score, best.score)) best = item;
  }
  return best;
}

function footerMeta(game) {
  const daily = GameRuns.daily(games);
  const isDaily = Boolean(daily && daily.game.id === game.id);
  const ghost = bestGhostFor(game);
  return {
    isDaily,
    daily,
    ghost,
    ghostLabel: ghost ? 'Race ghost · ' + GameScores.format(game, ghost.score) : '',
  };
}

function showPeek(targetIndex) {
  if (!peekCard || !peekCtx || !games.length) return;
  const target = games[targetIndex];
  if (peekBoard.width !== board.width || peekBoard.height !== board.height) {
    peekBoard.width = board.width;
    peekBoard.height = board.height;
  }
  peekCard.style.setProperty('--game-surface', gameSurface(target));
  peekCard.style.setProperty('--game-accent', target.color);
  byId('peek-genre').textContent = target.genre;
  byId('peek-title').textContent = target.title;
  byId('peek-hint').textContent = target.hint;
  byId('peek-best').textContent = bestCaption(target);
  const meta = footerMeta(target);
  byId('peek-daily-badge').hidden = !meta.isDaily;
  byId('peek-start-daily').hidden = !meta.isDaily;
  const peekGhost = byId('peek-start-ghost');
  peekGhost.hidden = !meta.ghost;
  peekGhost.textContent = meta.ghostLabel;
  const buffer = renderPreviewBuffer(target);
  peekCtx.resetTransform();
  peekCtx.clearRect(0, 0, peekBoard.width, peekBoard.height);
  stageTransform(peekCtx);
  peekCtx.drawImage(buffer, 0, 0);
  peekCard.hidden = false;
}

function hidePeek() {
  if (peekCard) peekCard.hidden = true;
}

function showCard() {
  const game = games[index];
  card.style.setProperty('--game-surface', gameSurface(game));
  card.style.setProperty('--game-accent', game.color);
  byId('position').textContent = (index + 1) + ' / ' + games.length;
  byId('title').textContent = game.title;
  byId('instructions').textContent = game.hint;
  byId('feed-title').textContent = round?.daily ? 'Daily challenge' : round?.ghost ? 'Ghost race' : game.genre;
  byId('game-best').textContent = bestCaption(game);
  const meta = footerMeta(game);
  byId('daily-badge').hidden = !meta.isDaily;
  byId('start-daily').hidden = !meta.isDaily;
  const ghostButton = byId('start-ghost');
  ghostButton.hidden = !meta.ghost;
  ghostButton.textContent = meta.ghostLabel;
}

function syncNativeBack() {
  window.ArcadeNative?.setBackState?.(activePage !== 'feed' || Boolean(round) || ArcadeProgress.dialogOpen());
}

function drawPreview() {
  preview?.destroy();
  preview = createRun(games[index], 38639);
  preview.game.preview?.(preview.state, preview.api);
  draw(preview);
}

function showMode(mode) {
  const playing = mode === 'playing';
  const results = mode === 'result';
  resultTap = null;
  card.classList.toggle('has-results', results);
  document.body.classList.toggle('in-round', playing);
  window.ArcadeNative?.setImmersive?.(playing);
  for (const id of ['exit', 'live-score']) byId(id).hidden = !playing;
  byId('start-round').hidden = mode !== 'preview';
  byId('game-best').hidden = results;
  byId('result-panel').hidden = !results;
  byId('continue-feed').hidden = !results;
  const ghostHud = byId('ghost-hud');
  const hasTarget = Boolean(round?.ghost || (round?.oldBest !== null && round?.oldBest !== undefined));
  ghostHud.hidden = !playing || !hasTarget;
  if (!playing || !hasTarget) {
    ghostHud.textContent = '';
    delete ghostHud.dataset.tone;
  }
  if (!playing) {
    byId('combo-hud').hidden = true;
    byId('milestone-toast').hidden = true;
  }
  syncNativeBack();
}

function start(options = {}) {
  const game = games[index];
  retry = options;
  lastTick = 0;
  preview?.destroy();
  preview = null;
  GameEffects.reset();
  const oldBest = options.daily ? ArcadeProgress.getDailyBest(game.id, options.daily) : ArcadeProgress.getBest(game.id);
  round = Object.assign(createRun(game, options.seed ?? GameRuns.seed(), stageDrawing,
    options.ghost?.difficulty ?? options.difficulty), {
    profile: ArcadeProgress.getProfile().id,
    daily: options.daily,
    ghost: options.ghost,
    ghostName: options.ghost && (ArcadeProgress.getIdentity(options.ghost.profile)?.name ?? options.ghost.name ?? 'Ghost'),
    oldBest,
    milestoneShown: false,
    toastUntil: -1,
    effectCombo: 0,
    displayedCombo: 0,
    displayedTarget: '',
    displayedTargetTone: '',
  });
  showCard();
  showMode('playing');
  roundClock.setAttribute('aria-valuemax', game.seconds);
  sizeBoard();
  updateHUD(round);
  draw(round);
  round.start(performance.now());
  rememberGame(game.id);
  warmNearbyPreviews();
  if (nativeForeground && !document.hidden) frame = requestAnimationFrame(tick);
  else pauseRound();
}

function cancel() {
  if (!round) return;
  round.destroy();
  round = null;
  lastTick = 0;
  cancelAnimationFrame(frame);
  gesture = null;
  clearFeedMotion();
  showResult('Round ended', null, bestCaption(games[index]), null, 'Play again');
}

function finish() {
  const ended = round;
  if (!ended) return;
  round = null;
  lastTick = 0;
  cancelAnimationFrame(frame);
  gesture = null;
  const score = ended.getScore();
  if (!ended.actions.length || (ended.game.scoreOrder !== 'asc' && score <= 0)) {
    const label = ended.state.time >= ended.game.seconds ? 'Time is up' : 'Round ended';
    const comparison = ended.ghost
      ? GameScores.comparison(ended.game, score, ended.ghost.score, true)
      : ended.oldBest !== null
        ? GameScores.comparison(ended.game, score, ended.oldBest, false)
        : '';
    const meta = comparison || bestCaption(ended.game) || 'Best —';
    const target = GameScores.valid(ended.game, score)
      ? (ended.ghost
        ? {
          name: ended.ghostName,
          avatar: ArcadeProgress.getIdentity(ended.ghost.profile)?.avatar,
          score: ended.ghost.score,
          current: score,
          kind: 'ghost',
        }
        : ended.oldBest !== null && GameScores.valid(ended.game, ended.oldBest)
          ? {
            name: ended.daily ? 'Previous daily best' : 'Previous best',
            avatar: ArcadeProgress.getProfile().avatar,
            score: ended.oldBest,
            current: score,
            kind: 'best',
          }
          : null)
      : null;
    showResult(label, score, meta, target, 'Play again');
    ended.destroy();
    return;
  }
  const progress = ArcadeProgress.record(ended.game.id, score, { daily: Boolean(ended.daily), day: ended.daily });
  if (!ended.ghost) {
    GameRuns.save({
      game: ended.game.id, version: ended.game.version, seed: ended.seed(), difficulty: ended.difficulty, profile: progress.profile.id,
      name: progress.profile.name, score, actions: ended.actions, scores: ended.scores, normalizedY: true,
    }, ended.game);
  }
  let result = progress.newDailyBest ? 'New daily best' : progress.newBest ? 'New personal best' : 'Final score';
  if (ended.ghost) {
    result = GameScores.better(ended.game, score, ended.ghost.score) ? 'Ghost beaten'
      : score === ended.ghost.score ? 'Tied the ghost' : 'Ghost won';
  }
  const boardOptions = ended.daily ? { daily: true, day: ended.daily } : { weekly: true };
  const ranks = ArcadeProgress.getLeaderboard(ended.game.id, boardOptions);
  const placement = ranks.find(entry => entry.id === progress.profile.id);
  const rank = 1 + ranks.filter(entry => placement && GameScores.better(ended.game, entry.score, placement.score)).length;
  const period = ended.daily ? 'today' : 'this week';
  const nextRival = placement && [...ranks].reverse().find(entry => GameScores.better(ended.game, entry.score, placement.score));
  const comparison = ended.ghost
    ? GameScores.comparison(ended.game, score, ended.ghost.score, true)
    : ended.oldBest !== null
      ? GameScores.comparison(ended.game, score, ended.oldBest, false)
      : '';
  const meta = [
    ended.game.summary?.(ended.state),
    comparison,
    !comparison && !progress.newBest ? bestCaption(ended.game) : null,
    '+' + progress.xpEarned + ' XP',
  ].filter(Boolean);
  if (placement) meta.push('#' + rank + ' ' + period + ' on this device');
  if (progress.questsCompleted.length) meta.push(progress.questsCompleted.length + ' quest' + (progress.questsCompleted.length === 1 ? '' : 's') + ' complete');
  if (progress.unlocks?.length) meta.push('Unlocked ' + progress.unlocks.map(u => u.name).join(', '));
  let target = null;
  if (GameScores.valid(ended.game, score)) {
    if (ended.ghost) {
      target = {
        name: ended.ghostName,
        avatar: ArcadeProgress.getIdentity(ended.ghost.profile)?.avatar,
        score: ended.ghost.score,
        current: score,
        kind: 'ghost',
      };
    } else if (nextRival) {
      target = { ...nextRival, current: score, kind: 'rival' };
    } else if (ended.oldBest !== null && GameScores.valid(ended.game, ended.oldBest)) {
      target = {
        name: ended.daily ? 'Previous daily best' : 'Previous best',
        avatar: progress.profile.avatar,
        score: ended.oldBest,
        current: score,
        kind: 'best',
      };
    }
  }
  const tone = progress.newBest || progress.newDailyBest || result === 'Ghost beaten' ? 'success' : '';
  showResult(result, score, meta.join(' · '), target, 'Play again', tone);
  ended.destroy();
}

function showResult(label, score, meta, target, action = 'Play again', tone = '') {
  showMode('result');
  showCard();
  drawPreview();
  warmNearbyPreviews();
  byId('result').textContent = label;
  byId('result-panel').firstElementChild.dataset.tone = tone;
  byId('result-score').hidden = score === null;
  const game = games[index];
  const scoreText = score === null ? '' : GameScores.valid(game, score) ? String(score) : '—';
  const resultScore = byId('result-score');
  const timed = game.scoreOrder === 'asc' && GameScores.valid(game, score);
  resultScore.textContent = scoreText;
  resultScore.dataset.unit = timed ? 'ms' : '';
  resultScore.style.setProperty('--result-digits', Math.max(3, scoreText.length + (timed ? 1 : 0)));
  byId('result-meta').textContent = meta;
  byId('play').textContent = action;
  byId('target').hidden = !target;
  if (target) {
    const rival = ArcadeProgress.avatar(target);
    byId('target-label').replaceChildren(rival, document.createTextNode(target.name));
    const asc = game.scoreOrder === 'asc';
    const delta = GameScores.compare(game, target.current, target.score);
    const bar = byId('target-bar');
    if (delta < 0) {
      byId('target-points').textContent = 'Ahead by ' + GameScores.format(game, Math.abs(delta));
      bar.max = asc ? 1 : Math.max(1, target.current);
      bar.value = asc ? 1 : target.current;
    } else if (delta === 0) {
      byId('target-points').textContent = target.kind === 'rival' ? (asc ? '1 ms faster' : '1 pt to pass') : 'Matched';
      bar.max = asc ? Math.max(1, target.current) : Math.max(1, target.score + (target.kind === 'rival' ? 1 : 0));
      bar.value = asc ? Math.max(1, target.score) : target.current;
    } else if (target.kind === 'rival') {
      byId('target-points').textContent = (delta + 1) + (asc ? ' ms faster' : ' pts to pass');
      bar.max = asc ? Math.max(1, target.current) : Math.max(1, target.score + 1);
      bar.value = asc ? Math.max(0, target.score - 1) : target.current;
    } else {
      byId('target-points').textContent = GameScores.format(game, delta) + ' short';
      bar.max = asc ? Math.max(1, target.current) : Math.max(1, target.score);
      bar.value = asc ? target.score : target.current;
    }
  }
}

function readCombo(run) {
  const s = run.state;
  if (typeof s.combo === 'number') return s.combo;
  if (typeof s.streak === 'number') return s.streak;
  if (s.multiplier >= 2) return s.multiplier;
  return run.effectCombo;
}

function captureScore(run) {
  const lastScore = run.scores.at(-1)?.[1] ?? 0;
  if (run.state.score !== lastScore) {
    run.scores.push([run.step, run.state.score]);
    if (!run.milestoneShown && run.oldBest !== null &&
      GameScores.valid(run.game, run.state.score) &&
      GameScores.better(run.game, run.state.score, run.oldBest)) {
      run.milestoneShown = true;
      run.toastUntil = run.state.time + 1.65;
      byId('milestone-toast').textContent = run.daily ? 'NEW DAILY BEST!' : 'NEW BEST!';
      byId('milestone-toast').hidden = false;
      GameEffects.emit('combo', 180, 90, 1.25, run.state.time,
        run.api?.cosmetic?.trail || run.game.color, Math.max(2, readCombo(run)));
    }
  }
}

function advance(run, now) {
  const end = run.game.seconds * ticksPerSecond;
  const elapsed = Math.min(end, Math.max(0, Math.floor((now - run.started) * ticksPerSecond / 1000)));
  run.targetStep = elapsed;
  while (run.step < elapsed && !run.ended) {
    run.step++;
    if (run.game.tracksDrag && gesture?.playing) captureDrag(run, gesture);
    if (run.advanceStep) {
      run.advanceStep();
    } else {
      run.state.time = run.step / ticksPerSecond;
      run.game.update?.(run.state, run.api);
    }
    captureScore(run);
  }
  if (run.ended || run.step >= end) finish();
}

function updateHUD(run) {
  const remaining = Math.max(0, run.game.seconds - run.state.time);
  if (run.displayedScore !== run.state.score) {
    run.displayedScore = run.state.score;
    byId('score').textContent = run.game.scoreOrder === 'asc' ? GameScores.format(run.game, run.state.score) : run.state.score;
  }
  const seconds = Math.ceil(remaining);
  if (run.displayedSeconds !== seconds) {
    run.displayedSeconds = seconds;
    byId('timer').textContent = seconds;
    roundClock.setAttribute('aria-valuenow', seconds);
    roundClock.setAttribute('aria-valuetext', seconds + ' seconds');
    roundClock.style.setProperty('--ui-progress', (seconds / run.game.seconds) * 100);
  }
  const combo = readCombo(run);
  if (combo !== run.displayedCombo) {
    run.displayedCombo = combo;
    const comboHud = byId('combo-hud');
    if (combo >= 2) {
      comboHud.hidden = false;
      byId('combo-value').textContent = '×' + combo;
      byId('combo-meter').value = Math.min(1, combo / 6);
    } else {
      comboHud.hidden = true;
    }
  }
  const toast = byId('milestone-toast');
  if (!toast.hidden && run.state.time >= run.toastUntil) {
    toast.hidden = true;
  }
  if (run.ghost) {
    const score = GameRuns.latestAt(run.ghost.scores, run.step)?.[1] ?? 0;
    const standing = run.ghostName + ' · ' + score + ' / ' + run.ghost.score;
    const ahead = GameScores.valid(run.game, run.state.score) &&
      GameScores.better(run.game, run.state.score, run.ghost.score);
    const tone = ahead ? 'success' : '';
    if (run.displayedTarget !== standing || run.displayedTargetTone !== tone) {
      run.displayedTarget = standing;
      run.displayedTargetTone = tone;
      const ghostHud = byId('ghost-hud');
      ghostHud.textContent = standing;
      if (tone) ghostHud.dataset.tone = tone;
      else delete ghostHud.dataset.tone;
    }
  } else if (run.oldBest !== null && run.oldBest !== undefined) {
    const passed = GameScores.valid(run.game, run.state.score) &&
      GameScores.better(run.game, run.state.score, run.oldBest);
    let standing;
    let tone = '';
    if (passed) {
      const ahead = Math.abs(GameScores.compare(run.game, run.oldBest, run.state.score));
      standing = run.game.scoreOrder === 'asc' ? 'Ahead +' + ahead + ' ms!' : 'Ahead +' + ahead + '!';
      tone = 'success';
    } else {
      standing = 'Target · ' + GameScores.format(run.game, run.oldBest);
    }
    if (run.displayedTarget !== standing || run.displayedTargetTone !== tone) {
      run.displayedTarget = standing;
      run.displayedTargetTone = tone;
      const ghostHud = byId('ghost-hud');
      ghostHud.textContent = standing;
      if (tone) ghostHud.dataset.tone = tone;
      else delete ghostHud.dataset.tone;
    }
  }
}

function tick(now) {
  const run = round;
  if (!run || run.pausedAt !== undefined) {
    lastTick = 0;
    return;
  }
  if (lastTick > 0 && now > lastTick) {
    GameEffects.sampleFrame?.(now - lastTick);
  }
  lastTick = now;
  advance(run, now);
  if (round !== run) return;
  updateHUD(run);
  draw(run);
  frame = requestAnimationFrame(tick);
}

function navigate(next, options) {
  const run = round;
  if (run) {
    cancelAnimationFrame(frame);
    run.destroy();
  }
  round = null;
  lastTick = 0;
  gesture = null;
  clearFeedMotion();
  index = (next + games.length) % games.length;
  if (activePage === 'feed') showCard();
  else selectPage('feed');
  if (options) {
    start(options);
  } else {
    retry = {};
    showMode('preview');
    sizeBoard();
    drawPreview();
    warmNearbyPreviews();
  }
}

function stepFeed(direction) {
  if (games.length < 2 || gesture || feedSnap) return;
  if (GameEffects.isReducedMotion() || typeof card.animate !== 'function') {
    navigate(index + direction);
    return;
  }
  const height = card.getBoundingClientRect().height;
  pauseRound();
  placeFeedCards(0, direction, height);
  showFeedNeighbor(direction);
  snapFeed(direction, 0, height, true);
}

function pauseRound() {
  lastTick = 0;
  if (!round) return;
  round.pause(performance.now());
  cancelAnimationFrame(frame);
}

function resumeRound() {
  if (!nativeForeground || activePage !== 'feed' || document.hidden || ArcadeProgress.dialogOpen() || gesture?.swiping || feedSnap) return;
  if (round?.pausedAt !== undefined) {
    lastTick = 0;
    round.resume(performance.now());
    frame = requestAnimationFrame(tick);
  }
  warmNearbyPreviews();
}

function point(event) {
  return StageGeometry.point(aspect, board.getBoundingClientRect(), event.clientX, event.clientY);
}

function captureAction(run, from, to) {
  if (run.actions.length >= 400) return;
  run.actions.push([run.step, Math.round(from.x), StageGeometry.encodeY(from.y, run.api), Math.round(to.x), StageGeometry.encodeY(to.y, run.api)]);
}

function captureDrag(run, drag) {
  const previous = drag.recordedPoint;
  if (previous && (run.step - drag.recordedStep < 6 || previous === drag.point)) return;
  captureAction(run, previous ?? drag.from, drag.point);
  drag.recordedPoint = drag.point;
  drag.recordedStep = run.step;
}

function applyInput(from, to, path) {
  const run = round;
  if (!run || run.pausedAt !== undefined) return;
  advance(run, performance.now());
  if (round !== run) return;
  captureAction(run, from, to);
  run.api.path = path;
  try { run.game.input(run.state, from, to, run.api); }
  finally { run.api.path = undefined; }
  captureScore(run);
  if (run.ended) finish();
}

function feedTransform(offset) {
  return 'translate3d(0,' + offset + 'px,0)';
}

function placeFeedCards(offset, direction, height) {
  card.style.transform = feedTransform(offset);
  if (peekCard) peekCard.style.transform = feedTransform(offset + direction * height);
}

function showFeedNeighbor(direction) {
  card.classList.add('swiping');
  peekCard?.classList.add('swiping');
  showPeek((index + direction + games.length) % games.length);
}

function clearFeedMotion() {
  if (feedSnap) {
    for (const animation of feedSnap) {
      animation.onfinish = null;
      animation.cancel();
    }
    feedSnap = null;
  }
  card.classList.remove('swiping');
  card.style.transform = '';
  if (peekCard) {
    peekCard.classList.remove('swiping');
    peekCard.style.transform = '';
  }
  hidePeek();
}

function snapFeed(direction, offset, height, commit) {
  function complete() {
    if (commit) navigate(index + direction);
    else {
      clearFeedMotion();
      resumeRound();
    }
  }
  const spacing = direction * height;
  const destination = commit ? -spacing : 0;
  if (!peekCard || typeof card.animate !== 'function' || GameEffects.isReducedMotion() || offset === destination) {
    complete();
    return;
  }
  const options = {
    duration: commit ? 125 : 140,
    easing: 'cubic-bezier(.18,.8,.25,1)',
    fill: 'forwards',
  };
  const outgoing = card.animate({ transform: [feedTransform(offset), feedTransform(destination)] }, options);
  const incoming = peekCard.animate({ transform: [feedTransform(offset + spacing), feedTransform(destination + spacing)] }, options);
  feedSnap = [outgoing, incoming];
  outgoing.onfinish = complete;
}

function trackFeedSwipe(g, dy) {
  const direction = dy === 0 ? g.direction : dy < 0 ? 1 : -1;
  g.offset = Math.max(-g.height, Math.min(g.height, dy));
  placeFeedCards(g.offset, direction, g.height);
  if (g.direction !== direction) {
    g.direction = direction;
    showFeedNeighbor(direction);
  }
}

function suspendFeed() {
  pauseRound();
  gesture = null;
  clearFeedMotion();
  stopPreviewWarmup();
}

card.addEventListener('pointerdown', event => {
  if (!games.length || event.button !== 0 || event.target.closest('button, .result-panel') || gesture || feedSnap) return;
  const from = point(event);
  const game = games[index];
  const inside = from.x >= 23 && from.x <= 337 && from.y >= aspect.safe.top && from.y <= aspect.height - aspect.safe.bottom;
  const playing = Boolean(round && inside && game.gesture === 'drag' && (game.capturesDrag?.(from, round.api) ?? true));
  gesture = {
    id: event.pointerId, from, point: from, playing,
    path: playing && game.trace ? [from] : null,
    startX: event.clientX, startY: event.clientY, t0: performance.now(),
    swiping: false, direction: 0, offset: 0, height: card.getBoundingClientRect().height,
  };
  card.setPointerCapture(event.pointerId);
});
card.addEventListener('pointermove', event => {
  const g = gesture;
  if (g?.id !== event.pointerId) return;
  if (g.playing) {
    g.point = point(event);
    if (g.path && g.path.length < 256) g.path.push(g.point);
    return;
  }
  const dy = event.clientY - g.startY;
  const dx = event.clientX - g.startX;
  if (games.length < 2 || (!g.swiping && (Math.abs(dy) <= 10 || Math.abs(dy) <= Math.abs(dx) * 1.15))) return;
  if (!g.swiping) {
    g.swiping = true;
    pauseRound();
  }
  trackFeedSwipe(g, dy);
});
function cancelPointer(event) {
  const g = gesture;
  if (g?.id !== event.pointerId) return;
  gesture = null;
  if (g.swiping) snapFeed(g.direction, g.offset, g.height, false);
  else warmNearbyPreviews();
}
card.addEventListener('lostpointercapture', cancelPointer);
card.addEventListener('pointercancel', cancelPointer);
card.addEventListener('pointerup', event => {
  const g = gesture;
  if (g?.id !== event.pointerId) return;
  gesture = null;
  const dy = event.clientY - g.startY;
  const dx = event.clientX - g.startX;
  const distance = Math.abs(dy);
  const elapsed = Math.max(16, performance.now() - g.t0);
  const fastFlick = distance > 24 && distance / elapsed > .42;
  const crossed = games.length > 1 && !g.playing && (g.swiping || distance > Math.abs(dx) * 1.15) &&
    (distance > Math.min(84, g.height * .18) || fastFlick);
  if (g.swiping || crossed) {
    if (!g.swiping) pauseRound();
    trackFeedSwipe(g, dy);
    snapFeed(g.direction, g.offset, g.height, crossed);
  } else {
    const to = point(event);
    applyInput(g.from, to, g.path && [...g.path, to]);
    warmNearbyPreviews();
  }
});

function selectTab(id) {
  for (const tab of tabIds) {
    const button = byId(tab);
    button.classList.toggle('selected', tab === id);
    if (tab === id) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  }
}

function selectPage(id) {
  stopCoverQueue();
  activePage = id;
  document.body.classList.toggle('on-feed', id === 'feed');
  byId('feed-screen').hidden = id !== 'feed';
  feedControls.hidden = id !== 'feed';
  hub.hidden = id === 'feed';
  selectTab(id);
  if (id === 'feed') {
    sizeBoard();
    if (!round && preview) draw(preview);
    showCard();
  } else {
    stopPreviewWarmup();
  }
  window.ArcadeNative?.setSystemTheme?.(document.documentElement.dataset.theme === 'light');
  syncNativeBack();
}

function openHub(id, title, kicker, children) {
  suspendFeed();
  selectPage(id);
  byId('hub-title').textContent = title;
  byId('hub-kicker').textContent = kicker;
  hubContent.replaceChildren(...children);
  hub.scrollTop = 0;
}

function textBlock(tag, content, className) {
  const element = document.createElement(tag);
  element.textContent = content;
  if (className) element.className = className;
  return element;
}

function actionButton(title, action, className = 'button primary') {
  const button = textBlock('button', title, className);
  button.type = 'button';
  button.addEventListener('click', action);
  return button;
}

function renderCover(game, images) {
  if (!coverCanvas) {
    coverCanvas = document.createElement('canvas');
    coverCanvas.width = 288;
    coverCanvas.height = 480;
  }
  // Cover canvases are read back for encoding and only paint each game once.
  const coverPainter = coverCanvas.getContext('2d', { willReadFrequently: true });
  coverPainter.resetTransform();
  coverPainter.clearRect(0, 0, coverCanvas.width, coverCanvas.height);
  coverPainter.scale(.8, .8);
  const run = createRun(game, 38639, drawing(coverPainter, StageGeometry.measure(360, 600)));
  try {
    game.preview?.(run.state, run.api);
    game.draw(run.state, run.api);
  } finally {
    run.destroy();
  }
  coverCanvas.toBlob(blob => {
    if (pendingCovers.get(game.id) !== images) return;
    pendingCovers.delete(game.id);
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    coverCache.set(game.id, url);
    for (const image of images) {
      if (image.isConnected) image.src = url;
    }
  });
}

function coverArt(game, queue) {
  const image = document.createElement('img');
  image.alt = '';
  image.decoding = 'async';
  const url = coverCache.get(game.id);
  if (url) image.src = url;
  else queue.push({ game, image });
  return image;
}

function stopCoverQueue() {
  cancelAnimationFrame(coverQueueFrame);
  coverQueueFrame = 0;
  coverQueue = [];
}

function drawNextCover() {
  coverQueueFrame = 0;
  while (coverQueue.length) {
    const { game, image } = coverQueue.shift();
    if (!image.isConnected) continue;
    const url = coverCache.get(game.id);
    if (url) {
      image.src = url;
      continue;
    }
    const pending = pendingCovers.get(game.id);
    if (pending) {
      pending.add(image);
      continue;
    }
    const images = new Set([image]);
    pendingCovers.set(game.id, images);
    renderCover(game, images);
    break;
  }
  if (coverQueue.length) coverQueueFrame = requestAnimationFrame(drawNextCover);
}

function scheduleCoverQueue(queue) {
  stopCoverQueue();
  coverQueue = queue;
  if (queue.length) coverQueueFrame = requestAnimationFrame(drawNextCover);
}

function gameCover(game, i, queue, featured) {
  const button = actionButton('', () => navigate(i), featured ? 'cover cover-featured' : 'cover');
  button.style.setProperty('--cover-surface', gameSurface(game));
  const caption = document.createElement('span');
  caption.append(textBlock('small', game.genre), textBlock('strong', game.title));
  button.append(coverArt(game, queue), caption);
  return button;
}

const savedGamesKey = 'arcade-swipe.discover.saved.v1';
const discoverState = { search: '', category: 'All', order: 'featured', savedOnly: false };
let savedGames = new Set();
const recentGamesKey = 'arcade-swipe.discover.recent.v1';
let recentGames = [];
try {
  const stored = JSON.parse(localStorage.getItem(recentGamesKey) || '[]');
  if (Array.isArray(stored)) recentGames = stored.filter(id => typeof id === 'string').slice(0, 13);
} catch { /* Storage is optional. */ }

function rememberGame(id) {
  if (document.body.classList.contains('web-embed')) return;
  recentGames = [id, ...recentGames.filter(previous => previous !== id)].slice(0, 13);
  try { localStorage.setItem(recentGamesKey, JSON.stringify(recentGames)); }
  catch { /* The recent list still works for this session. */ }
}
try {
  const stored = JSON.parse(localStorage.getItem(savedGamesKey) || '[]');
  if (Array.isArray(stored)) savedGames = new Set(stored.filter(id => typeof id === 'string'));
} catch { /* Storage is optional. */ }

function bookmarkIcon() {
  const xmlns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(xmlns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const outline = document.createElementNS(xmlns, 'path');
  outline.setAttribute('d', 'M7 4h10a1 1 0 0 1 1 1v15l-6-4-6 4V5a1 1 0 0 1 1-1z');
  svg.append(outline);
  return svg;
}

function openDiscover() {
  const search = document.createElement('input');
  search.type = 'search';
  search.className = 'search-box';
  search.placeholder = 'Search by title or genre';
  search.value = discoverState.search;
  search.setAttribute('aria-label', 'Search games');
  const actions = textBlock('div', '', 'discover-actions');
  const lastPlayed = recentGames.map(id => games.findIndex(game => game.id === id)).find(i => i >= 0);
  if (lastPlayed !== undefined) {
    actions.append(actionButton('Back to ' + games[lastPlayed].title, () => navigate(lastPlayed), 'button primary'));
  }
  const surprise = actionButton('Surprise me', () => {
    const choice = shownGames[Math.floor(Math.random() * shownGames.length)];
    if (choice) navigate(choice.i);
  }, 'button secondary');
  actions.append(surprise);
  let shownGames = [];
  const tools = textBlock('div', '', 'discover-tools');
  const filters = textBlock('div', '', 'filters');
  filters.setAttribute('role', 'group');
  filters.setAttribute('aria-label', 'Game genre');
  const status = textBlock('p', '', 'discover-status');
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  const results = textBlock('div', '', 'cover-grid');
  const categories = {
    All: null,
    Reflex: /timing|reflex|reaction|rhythm|flight/i,
    Skill: /skill|dexterity|physics|arcade|downhill/i,
    Puzzle: /puzzle|word|math|observation|strategy|logic/i,
  };
  const savedToggle = actionButton('Saved only', () => {
    discoverState.savedOnly = !discoverState.savedOnly;
    update();
  }, 'discover-saved');
  const orderLabel = textBlock('label', 'Sort ', 'discover-sort');
  const order = document.createElement('select');
  for (const [key, label] of [['featured', 'Featured'], ['title', 'Title A–Z'], ['recent', 'Recently played']]) order.append(new Option(label, key));
  order.value = discoverState.order;
  order.addEventListener('change', () => { discoverState.order = order.value; update(); });
  orderLabel.append(order);
  tools.append(savedToggle, orderLabel);
  function update() {
    const query = discoverState.search.trim().toLowerCase();
    const filter = categories[discoverState.category];
    const queue = [];
    const matches = games.map((game, i) => ({ game, i })).filter(({ game }) =>
      (!filter || filter.test(game.genre)) &&
      (!discoverState.savedOnly || savedGames.has(game.id)) &&
      [game.title, game.genre, game.keywords].join(' ').toLowerCase().includes(query)
    );
    if (discoverState.order === 'title') matches.sort((a, b) => a.game.title.localeCompare(b.game.title));
    if (discoverState.order === 'recent') {
      const positions = new Map(recentGames.map((id, i) => [id, i]));
      matches.sort((a, b) => (positions.get(a.game.id) ?? Infinity) - (positions.get(b.game.id) ?? Infinity));
    }
    shownGames = matches;
    surprise.disabled = matches.length === 0;
    savedToggle.setAttribute('aria-pressed', String(discoverState.savedOnly));
    status.textContent = matches.length === 1 ? '1 game' : matches.length + ' games';
    const cards = matches.map(({ game, i }) => {
      const featured = !query && discoverState.category === 'All' && !discoverState.savedOnly && discoverState.order === 'featured' && i === 0;
      const wrapper = textBlock('div', '', featured ? 'discover-card discover-featured' : 'discover-card');
      const cover = gameCover(game, i, queue, featured);
      const save = actionButton('', () => {
        const isSaved = savedGames.has(game.id);
        if (isSaved) savedGames.delete(game.id);
        else savedGames.add(game.id);
        let persistence = '';
        try { localStorage.setItem(savedGamesKey, JSON.stringify([...savedGames])); }
        catch { persistence = ' Changes last until you close this session.'; }
        if (discoverState.savedOnly && isSaved) {
          update();
          if (document.activeElement === document.body) savedToggle.focus({ preventScroll: true });
        }
        const action = isSaved ? 'Removed ' + game.title + ' from saved games.' : 'Saved ' + game.title + '.';
        status.textContent = action + persistence;
        save.setAttribute('aria-pressed', String(!isSaved));
      }, 'discover-bookmark');
      save.setAttribute('aria-label', 'Save ' + game.title);
      save.setAttribute('aria-pressed', String(savedGames.has(game.id)));
      save.append(bookmarkIcon());
      wrapper.append(cover, save);
      return wrapper;
    });
    if (cards.length) results.replaceChildren(...cards);
    else {
      const noResults = textBlock('div', '', 'discover-empty');
      const help = discoverState.savedOnly && !savedGames.size
        ? 'No saved games yet. Select a bookmark on any game to save it.'
        : 'No games match these filters.';
      noResults.append(textBlock('p', help, 'hub-copy'), actionButton('Clear filters', () => {
        Object.assign(discoverState, { search: '', category: 'All', savedOnly: false });
        search.value = '';
        for (const control of filters.children) control.setAttribute('aria-pressed', String(control.textContent === 'All'));
        update();
        search.focus({ preventScroll: true });
      }, 'button secondary'));
      results.replaceChildren(noResults);
    }
    scheduleCoverQueue(queue);
  }
  for (const category of Object.keys(categories)) {
    const button = actionButton(category, () => {
      discoverState.category = category;
      for (const control of filters.children) control.setAttribute('aria-pressed', String(control === button));
      update();
    }, '');
    button.setAttribute('aria-pressed', String(discoverState.category === category));
    filters.append(button);
  }
  search.addEventListener('input', () => { discoverState.search = search.value; update(); });
  openHub('browse', 'Discover', games.length + ' games available offline', [actions, search, tools, filters, status, results]);
  update();
}

function gameStory(game, description, actionText, action, queue) {
  const story = textBlock('section', '', 'hub-story');
  story.style.setProperty('--cover-surface', gameSurface(game));
  story.append(coverArt(game, queue), textBlock('p', description), textBlock('h3', game.title), actionButton(actionText, action));
  return story;
}

function rivalRow(entry, score, action, secondary) {
  const row = action ? actionButton('', action, 'hub-row') : textBlock('div', '', 'hub-row');
  const nickname = textBlock('b', entry.name, 'rival-name');
  if (secondary) nickname.append(textBlock('span', secondary));
  row.append(ArcadeProgress.avatar(entry), nickname, textBlock('small', score));
  return row;
}

function showProfile(options) {
  suspendFeed();
  selectTab('profile');
  ArcadeProgress.open(options);
  syncNativeBack();
  document.querySelector('#progress')?.addEventListener('close', () => {
    selectTab(activePage);
    syncNativeBack();
    if (!round && activePage === 'feed' && games.length) {
      clearPreviewBuffers();
      drawPreview();
      warmNearbyPreviews();
    }
    resumeRound();
  }, { once: true });
}

function openDaily() {
  const daily = GameRuns.daily(games);
  if (!daily) return;
  const scores = ArcadeProgress.getLeaderboard(daily.game.id, { daily: true, day: daily.day });
  const startDaily = () => navigate(games.indexOf(daily.game), { daily: daily.day, seed: daily.seed, difficulty: daily.difficulty });
  const rows = scores.map(entry => rivalRow(entry, GameScores.format(daily.game, entry.score)));
  const queue = [];
  openHub('daily', 'Daily challenge', 'Resets at 00:00 UTC', [
    gameStory(daily.game, 'Same starting setup for everyone', 'Play challenge', startDaily, queue),
    textBlock('h3', 'Today on this device', 'hub-section'),
    ...(rows.length ? rows : [textBlock('p', 'Finish a round to set the first score.', 'hub-copy')]),
  ]);
  scheduleCoverQueue(queue);
}

function openGhosts() {
  const ghosts = GameRuns.list(games);
  const gameById = new Map(games.map((game, i) => [game.id, { game, i }]));
  const rows = ghosts.flatMap(ghost => {
    const entry = gameById.get(ghost.game);
    if (!entry) return [];
    const identity = ArcadeProgress.getIdentity(ghost.profile) ?? { name: ghost.name };
    return [rivalRow(identity, GameScores.format(entry.game, ghost.score),
      () => navigate(entry.i, { seed: ghost.seed, ghost }), entry.game.title)];
  });
  openHub('ghosts', 'Rivals', 'On this device', [
    actionButton('Weekly leaderboards', () => showProfile({ tab: 'leaderboard', gameId: games[index].id, weekly: true }), 'button hub-ranks'),
    textBlock('h3', 'Ghost races', 'hub-section'),
    textBlock('p', 'Race a saved run on the same starting setup. The violet trail shows its moves.', 'hub-copy'),
    ...(rows.length ? rows : [textBlock('p', 'Set a score to save your first ghost.', 'hub-copy')]),
  ]);
}

function updateProfile(profile) {
  const button = byId('profile');
  button.setAttribute('aria-label', profile.name + ', level ' + profile.level + ', open profile');
  const image = ArcadeProgress.avatar(profile, { className: 'tab-avatar' });
  button.firstElementChild.replaceWith(image);
  if (round && round.profile !== profile.id) cancel();
}

const resultPanel = byId('result-panel');
resultPanel.addEventListener('pointerdown', event => {
  if (resultPanel.hidden || event.button !== 0 || !games.length || round || feedSnap || ArcadeProgress.dialogOpen()) return;
  if (event.target.closest('button, a, input, select')) return;
  resultTap = {
    id: event.pointerId,
    x: event.clientX,
    y: event.clientY,
    scrollTop: resultPanel.scrollTop,
    moved: false,
  };
});
resultPanel.addEventListener('pointermove', event => {
  if (!resultTap || event.pointerId !== resultTap.id) return;
  if (Math.hypot(event.clientX - resultTap.x, event.clientY - resultTap.y) > 12 ||
      Math.abs(resultPanel.scrollTop - resultTap.scrollTop) > 12) {
    resultTap.moved = true;
  }
});
function cancelResultTap(event) {
  if (resultTap?.id === event.pointerId) resultTap = null;
}
resultPanel.addEventListener('pointercancel', cancelResultTap);
resultPanel.addEventListener('lostpointercapture', cancelResultTap);
resultPanel.addEventListener('pointerup', event => {
  const tap = resultTap;
  if (!tap || event.pointerId !== tap.id) return;
  resultTap = null;
  if (tap.moved || resultPanel.hidden || round || feedSnap || ArcadeProgress.dialogOpen()) return;
  if (event.target.closest('button, a, input, select')) return;
  if (Math.hypot(event.clientX - tap.x, event.clientY - tap.y) > 12 ||
      Math.abs(resultPanel.scrollTop - tap.scrollTop) > 12) return;
  start(retry);
});

byId('play').addEventListener('click', () => { if (!feedSnap) start(retry); });
byId('start-round').addEventListener('click', () => { if (!round && !feedSnap) start(); });
byId('start-daily').addEventListener('click', () => {
  if (round || feedSnap) return;
  const daily = GameRuns.daily(games);
  if (daily && daily.game.id === games[index].id) {
    start({ daily: daily.day, seed: daily.seed, difficulty: daily.difficulty });
  }
});
byId('start-ghost').addEventListener('click', () => {
  if (round || feedSnap) return;
  const ghost = bestGhostFor(games[index]);
  if (ghost) start({ seed: ghost.seed, ghost });
});
byId('exit').addEventListener('click', cancel);
byId('result-ranks').addEventListener('click', () => showProfile({
  tab: 'leaderboard', gameId: games[index].id, weekly: !retry.daily, daily: Boolean(retry.daily), day: retry.daily,
}));
byId('next').addEventListener('click', () => stepFeed(1));
byId('previous').addEventListener('click', () => stepFeed(-1));
byId('continue-feed').addEventListener('click', () => stepFeed(1));
byId('feed').addEventListener('click', () => { selectPage('feed'); resumeRound(); });
byId('daily').addEventListener('click', openDaily);
byId('ghosts').addEventListener('click', openGhosts);
byId('profile').addEventListener('click', () => showProfile());
byId('browse').addEventListener('click', openDiscover);
document.addEventListener('arcade-progress', event => updateProfile(event.detail));
document.addEventListener('visibilitychange', () => {
  if (document.hidden) suspendFeed();
  else resumeRound();
});
window.setNativeForeground = foreground => {
  nativeForeground = foreground;
  if (foreground) resumeRound();
  else suspendFeed();
};
window.setNativeAudioFocus = hasFocus => {
  GameEffects.setAudioFocus(hasFocus);
};
window.onArcadeMemoryTrim = () => {
  for (const url of coverCache.values()) URL.revokeObjectURL(url);
  coverCache.clear();
  pendingCovers.clear();
  if (coverCanvas) {
    coverCanvas.width = 0;
    coverCanvas.height = 0;
    coverCanvas = null;
  }
  clearPreviewBuffers();
  round?.clearDrawingCache();
  preview?.clearDrawingCache();
  GameEffects.trim?.();
};
function logLocalCrash(kind, message) {
  try {
    const key = 'arcade:errors:v1';
    const entries = JSON.parse(localStorage.getItem(key) || '[]');
    const list = Array.isArray(entries) ? entries.slice(-19) : [];
    list.push({ at: new Date().toISOString(), kind, message: String(message).slice(0, 240) });
    localStorage.setItem(key, JSON.stringify(list));
  } catch {}
  window.ArcadeNative?.logJsError?.(kind + ': ' + String(message).slice(0, 200));
}
window.addEventListener('error', event => {
  logLocalCrash('error', event.message || 'Unknown error');
});
window.addEventListener('unhandledrejection', event => {
  logLocalCrash('rejection', event.reason?.message ?? event.reason ?? 'Unhandled rejection');
});
window.setArcadeBottomInset = cssPixels => {
  bottomInset = Math.max(0, cssPixels);
  document.documentElement.style.setProperty('--native-bottom', bottomInset + 'px');
  sizeBoard();
  if (activePage === 'feed' && preview) draw(preview);
};
window.handleArcadeBack = () => {
  if (ArcadeProgress.dialogOpen()) {
    byId('progress').close();
    return true;
  }
  if (activePage !== 'feed') {
    selectPage('feed');
    resumeRound();
    return true;
  }
  if (round) { cancel(); return true; }
  return false;
};
document.addEventListener('pointerdown', GameEffects.unlock);
document.addEventListener('pointerup', GameEffects.unlock, { capture: true });
new ResizeObserver(() => {
  if (activePage !== 'feed') return;
  if (gesture?.swiping || feedSnap) {
    suspendFeed();
    resumeRound();
  }
  sizeBoard();
  const displayed = round ?? preview;
  if (displayed) draw(displayed);
}).observe(board);
document.addEventListener('keydown', event => {
  if (!games.length || activePage !== 'feed' || ArcadeProgress.dialogOpen()) return;
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault();
    stepFeed(event.key === 'ArrowDown' ? 1 : -1);
  }
});
window.startArcade = async files => {
  if (games.length) return;
  try {
    games = await GameRegistry.load(files);
    if (!games.length) throw new Error('No games in the app package');
    ArcadeProgress.init(games);
    updateProfile(ArcadeProgress.getProfile());
    for (const id of ['browse', 'previous', 'next', 'feed', 'daily', 'ghosts', 'profile', 'start-round']) {
      byId(id).disabled = false;
    }
    navigate(Math.max(0,games.findIndex(game=>game.id===new URLSearchParams(location.search).get('game'))));
  } catch (error) {
    console.error(error);
    byId('title').textContent = 'The arcade could not open';
    byId('instructions').textContent = 'Close the app and open it again.';
  } finally {
    byId('loading-placeholder').hidden = true;
    card.removeAttribute('aria-busy');
  }
};
