'use strict';

const GameRuns = (() => {
  const key = 'arcade-swipe:runs:1';
  const dailyRotation = [
    'frostline-run', 'stack-tower', 'perfect-slice', 'hole-swallow', 'knife-hit', 'hook-swing',
    'ribbon', 'plinko-drop', 'helix-smash', 'pop-chain', 'gap-glider', 'slow-mo-archer',
  ];

  function hash(text) {
    let value = 2166136261;
    for (const char of text) value = Math.imul(value ^ char.charCodeAt(0), 16777619);
    return value >>> 0;
  }

  function seed() {
    return crypto.getRandomValues(new Uint32Array(1))[0];
  }

  function random(seedValue) {
    let value = seedValue;
    return () => {
      value = (value + 0x6D2B79F5) | 0;
      let result = Math.imul(value ^ (value >>> 15), 1 | value);
      result ^= result + Math.imul(result ^ (result >>> 7), 61 | result);
      return ((result ^ (result >>> 14)) >>> 0) / 4294967296;
    };
  }

  function daily(available, now = new Date()) {
    const day = now.toISOString().slice(0, 10);
    const byId = new Map(available.map(game => [game.id, game]));
    const rotation = dailyRotation.filter(id => byId.has(id));
    if (!rotation.length) rotation.push(...[...byId.keys()].sort());
    if (!rotation.length) return null;
    const slot = Math.floor(Date.parse(day) / 86400000) % rotation.length;
    const game = byId.get(rotation[slot]);
    const difficulty = ((now.getUTCDay() + 6) % 7) / 6;
    return { day, game, difficulty, seed: hash('arcade-daily-v1:' + day + ':' + game.id) };
  }

  function read() {
    try {
      const saved = JSON.parse(localStorage.getItem(key));
      if (!Array.isArray(saved)) return [];
      return saved.filter(item =>
        item && typeof item === 'object' && typeof item.game === 'string' &&
        Number.isFinite(item.score) && Array.isArray(item.actions) && Array.isArray(item.scores));
    } catch {
      return [];
    }
  }

  function save(run, game) {
    if (!run || !Number.isFinite(run.score) || run.score < 1) return;
    const records = read();
    const samePlayer = item => item.game === run.game && item.version === run.version && item.profile === run.profile;
    if (records.some(item => samePlayer(item) && GameScores.better(game, item.score, run.score))) return;
    const remaining = records.filter(item => !samePlayer(item));
    remaining.unshift(run);
    for (const cap of [160, 80, 30]) {
      try {
        localStorage.setItem(key, JSON.stringify(remaining.slice(0, cap)));
        return;
      } catch (error) {
        if (cap === 30) console.warn('Could not store ghost run', error);
      }
    }
  }

  function list(games) {
    const versions = new Map(games.map(game => [game.id, game.version]));
    return read().filter(item => versions.has(item.game) && versions.get(item.game) === item.version &&
      [item.actions, item.scores].every((entries, i) => entries.every(row =>
        Array.isArray(row) && row.length >= (i ? 2 : 5) && row.every(Number.isFinite))));
  }

  function latestAt(entries, step) {
    let low = 0;
    let high = entries.length;
    while (low < high) {
      const middle = (low + high) >>> 1;
      if (entries[middle][0] <= step) low = middle + 1;
      else high = middle;
    }
    return entries[low - 1];
  }

  return { random, seed, daily, save, list, latestAt };
})();
