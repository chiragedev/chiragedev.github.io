'use strict';

class GameSession {
  constructor(game, seed, tools = {}, difficulty, callbacks = {}) {
    this.game = game;
    this.seedValue = seed;
    this.step = 0;
    this.targetStep = 0;
    this.actions = [];
    this.scores = [];
    this.difficulty = difficulty;
    this.init(tools, callbacks);
  }

  init(tools = {}, callbacks = {}) {
    const { effect, beat, getDrag, pop, cosmetic } = callbacks ?? {};
    const random = GameRuns.random(this.seedValue);
    this.clearDrawingCache();
    this.drawingCache = new Map();
    this.lastScore = 0;
    this.freezeSteps = 0;
    this.gameStep = 0;
    this.ended = false;
    this.feedback = undefined;
    this.feedbackEnd = 0;
    this.defaultCosmetic = {};
    this.cosmeticOverride = undefined;
    this.state = Object.assign(this.game.create(random), { time: 0, score: 0 });
    const session = this;
    this.api = {
      ...tools,
      random,
      difficulty: this.difficulty,
      get cosmetic() {
        if (session.cosmeticOverride !== undefined) return session.cosmeticOverride;
        const candidate = tools?.cosmetic ?? cosmetic;
        return candidate && typeof candidate === 'object' ? candidate : session.defaultCosmetic;
      },
      set cosmetic(value) {
        session.setCosmetic(value);
      },
      get dragPoint() { return getDrag?.(session)?.point ?? null; },
      get dragOrigin() { return getDrag?.(session)?.from ?? null; },
      get dragPath() { return getDrag?.(session)?.path ?? null; },
      hitStop(steps) {
        if (Number.isFinite(steps) && steps > 0) {
          session.freezeSteps = Math.max(session.freezeSteps, Math.min(12, Math.floor(steps)));
        }
      },
      pop(text, x, y, color = '#ffffff') { pop?.(session, text, x, y, color); },
      glow(x, y, radius, color) {
        if (typeof ArcadeArt !== 'undefined') ArcadeArt.glow(session.api, x, y, radius, color);
      },
      trail(points, color, width = 3) {
        if (typeof ArcadeArt !== 'undefined') ArcadeArt.trail(session.api, points, color, width);
      },
      get reduceMotion() {
        return typeof GameEffects !== 'undefined' ? GameEffects.isReducedMotion() : false;
      },
      feedback(message) {
        session.feedback = message;
        session.feedbackEnd = session.state.time + .55;
      },
      finish() { session.ended = true; },
      effect(...args) { effect?.(session, ...args); },
      beat(number) { beat?.(session, number); },
    };
    if (tools?.layer) {
      const drawingCache = this.drawingCache;
      const cacheCanvas = (key, create) => {
        if (!drawingCache.has(key)) drawingCache.set(key, create());
        return drawingCache.get(key);
      };
      this.api.cacheCanvas = cacheCanvas;
      this.api.layer = (key, paint, bounds) => tools.layer(cacheCanvas, key, paint, bounds);
    }
  }

  setCosmetic(cosmetic) {
    this.cosmeticOverride = cosmetic && typeof cosmetic === 'object' ? cosmetic : {};
  }

  clearHitStop() {
    this.freezeSteps = 0;
  }

  advanceStep() {
    if (this.ended) return;
    if (this.freezeSteps > 0) {
      this.freezeSteps--;
      return;
    }
    this.state.time = ++this.gameStep / 60;
    this.game.update?.(this.state, this.api);
  }

  start(now) { this.started = now; }
  pause(now) { this.pausedAt ??= now; }
  resume(now) {
    if (this.pausedAt === undefined) return;
    this.started += now - this.pausedAt;
    this.pausedAt = undefined;
  }
  destroy() {
    if (this.state && Number.isFinite(this.state.score)) this.lastScore = this.state.score;
    this.clearDrawingCache();
    this.freezeSteps = 0;
    this.gameStep = 0;
    this.cosmeticOverride = undefined;
    this.state = null;
    this.api = null;
    this.actions = [];
    this.scores = [];
  }

  clearDrawingCache() {
    if (!this.drawingCache) return;
    for (const canvas of this.drawingCache.values()) {
      canvas.width = 0;
      canvas.height = 0;
    }
    this.drawingCache.clear();
  }
  getScore() {
    if (this.state && Number.isFinite(this.state.score)) this.lastScore = this.state.score;
    return this.lastScore ?? 0;
  }
  seed() { return this.seedValue; }
}
