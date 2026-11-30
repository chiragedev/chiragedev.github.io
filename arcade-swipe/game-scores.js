'use strict';

const GameScores = {
  key(game) {
    return game.scoreEpoch > 1 ? game.id + '@' + game.scoreEpoch : game.id;
  },
  valid(game, score) {
    return typeof score === 'number' && Number.isFinite(score) && score >= (game?.scoreOrder === 'asc' ? 1 : 0);
  },
  compare(game, a, b) {
    return game?.scoreOrder === 'asc' ? a - b : b - a;
  },
  better(game, score, previous) {
    return this.valid(game, score) && (!this.valid(game, previous) || this.compare(game, score, previous) < 0);
  },
  comparison(game, score, target, ghost = false) {
    if (!this.valid(game, score) || !this.valid(game, target)) return '';
    const delta = this.compare(game, score, target);
    const opponent = ghost ? 'the ghost' : 'your best';
    if (!delta) return 'Matched ' + opponent;
    const difference = this.format(game, Math.abs(delta));
    return delta > 0 ? difference + ' short of ' + opponent : 'Beat ' + opponent + ' by ' + difference;
  },
  format(game, score) {
    if (!this.valid(game, score)) return '—';
    if (game?.scoreOrder === 'asc') return score + ' ms';
    return score === 1 ? '1 pt' : score + ' pts';
  },
};
