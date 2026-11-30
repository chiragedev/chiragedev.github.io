/* Offline profiles and progress are stored together so a round is recorded once. */
window.ArcadeProgress = (() => {
  const storageKey = 'arcade:progress:v1';
  const avatars = window.ArcadeAvatars;
  const handles = ['Aster', 'Copper', 'Crater', 'Cinder', 'Indigo', 'Ion', 'Moss', 'Orbit', 'Quartz', 'Solar', 'Tidal', 'Vapor'];
  const callsigns = ['Bloom', 'Dash', 'Drift', 'Flare', 'Glide', 'Kite', 'Lark', 'Nova', 'Pacer', 'Rune', 'Spark', 'Wing'];
  const accents = [
    { id: 'amber', name: 'Solar Flare', color: '#ffbc6c', sled: '#ffbc6c', sledTrim: '#61280c', trail: '#ff964f', tile: '#ffd08f', tileShade: '#a65026', xp: 0 },
    { id: 'lime', name: 'Neon Lime', color: '#dfff74', sled: '#dfff74', sledTrim: '#203b14', trail: '#bfff59', tile: '#dafc94', tileShade: '#407e5f', xp: 0 },
    { id: 'tide', name: 'Glacier Cyan', color: '#8ed8ff', sled: '#8ed8ff', sledTrim: '#14395c', trail: '#5cc4ff', tile: '#a6e5ff', tileShade: '#2d6891', xp: 50 },
    { id: 'coral', name: 'Neon Coral', color: '#ff9eb9', sled: '#ff9eb9', sledTrim: '#5c1732', trail: '#ff6e99', tile: '#ffb8cc', tileShade: '#9e3858', xp: 120 },
    { id: 'lilac', name: 'Violet Pulse', color: '#c5adff', sled: '#c5adff', sledTrim: '#341e66', trail: '#a882ff', tile: '#d6c4ff', tileShade: '#593e99', xp: 250 },
    { id: 'sun', name: 'Gold Foil', color: '#ffda81', sled: '#ffda81', sledTrim: '#593b0b', trail: '#ffc247', tile: '#ffe59e', tileShade: '#9c6c1d', xp: 450 },
    { id: 'crimson', name: 'Crimson Halo', color: '#ff8a9b', sled: '#ff8a9b', sledTrim: '#541222', trail: '#ff5773', tile: '#ffabbc', tileShade: '#8c233a', xp: 750 },
  ];
  const quests = [
    { id: 'rounds', label: 'Finish 3 rounds', target: 3, xp: 20 },
    { id: 'variety', label: 'Finish rounds in 2 different games', target: 2, xp: 25 },
    { id: 'daily', label: 'Finish today’s challenge', target: 1, xp: 30 },
  ];
  let games = [];
  let gamesById;
  let saved;
  let dialog;
  let content;
  let tab = 'progress';
  let selectedGame;
  let boardMode = 'personal';
  let dailyDay;
  let editing = false;

  function localDay(date = new Date()) {
    return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
      .map(value => String(value).padStart(2, '0')).join('-');
  }
  function yesterday(day) {
    const [year, month, dayOfMonth] = day.split('-').map(Number);
    return localDay(new Date(year, month - 1, dayOfMonth - 1, 12));
  }
  function challengeDay() {
    return new Date().toISOString().slice(0, 10);
  }
  function weekStart(date = new Date()) {
    const monday = new Date(date);
    monday.setUTCDate(monday.getUTCDate() - (monday.getUTCDay() + 6) % 7);
    return monday.toISOString().slice(0, 10);
  }
  function randomItem(options) {
    return options[Math.floor(Math.random() * options.length)];
  }
  function randomName(profiles) {
    const taken = new Set(profiles.map(({ name }) => name.toLowerCase()));
    for (let i = 0; i < 15; i++) {
      const name = randomItem(handles) + randomItem(callsigns) + (10 + Math.floor(Math.random() * 90));
      if (!taken.has(name.toLowerCase())) return name;
    }
    let suffix = profiles.length + 1;
    while (taken.has('arcadepilot' + suffix)) suffix++;
    return 'ArcadePilot' + suffix;
  }
  function randomAvatar(profiles) {
    const used = new Set(profiles.map(profile => profile.avatar));
    const available = avatars.choices.filter(avatar => !used.has(avatar.id));
    return randomItem(available.length ? available : avatars.choices).id;
  }
  function newProfile(id, profiles) {
    return {
      id, name: randomName(profiles), avatar: randomAvatar(profiles),
      xp: 0, streak: 0, lastDay: null, accent: 'lime',
      bests: {}, dailyBests: {}, weeklyBests: {}, quests: null,
    };
  }
  function isPlainObject(value) {
    return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
  }
  function sanitizeProfile(raw, index, existing) {
    const id = typeof raw?.id === 'string' && raw.id.trim() ? raw.id.trim() : 'player' + (index ? '-' + index : '');
    const name = typeof raw?.name === 'string' && raw.name.trim() ? raw.name.trim().slice(0, 20) : randomName(existing);
    const avatar = avatars.valid(raw?.avatar) ? raw.avatar : randomAvatar(existing);
    const accent = accents.some(a => a.id === raw?.accent) ? raw.accent : 'lime';
    return {
      id,
      name,
      avatar,
      xp: Number.isFinite(raw?.xp) && raw.xp >= 0 ? Math.floor(raw.xp) : 0,
      streak: Number.isFinite(raw?.streak) && raw.streak >= 0 ? Math.floor(raw.streak) : 0,
      lastDay: typeof raw?.lastDay === 'string' ? raw.lastDay : null,
      accent,
      bests: isPlainObject(raw?.bests) ? raw.bests : {},
      dailyBests: isPlainObject(raw?.dailyBests) ? raw.dailyBests : {},
      weeklyBests: isPlainObject(raw?.weeklyBests) ? raw.weeklyBests : {},
      quests: isPlainObject(raw?.quests) && typeof raw.quests.date === 'string'
        ? {
          date: raw.quests.date,
          rounds: Number.isFinite(raw.quests.rounds) ? Math.max(0, raw.quests.rounds) : 0,
          games: Array.isArray(raw.quests.games) ? raw.quests.games.filter(g => typeof g === 'string') : [],
          daily: Boolean(raw.quests.daily),
          claimed: Array.isArray(raw.quests.claimed) ? raw.quests.claimed.filter(c => typeof c === 'string') : [],
        } : null,
    };
  }
  function active() {
    return saved?.profiles?.find(profile => profile.id === saved.active) ?? saved?.profiles?.[0];
  }
  function getIdentity(profileId) {
    const profile = saved?.profiles.find(({ id }) => id === profileId);
    if (!profile) return null;
    return { id: profile.id, name: profile.name, avatar: profile.avatar };
  }
  function avatar(profile, options) {
    return avatars.image(typeof profile === 'string' ? profile : profile?.avatar, options);
  }
  function getProfile() {
    const { id, name, avatar, xp, streak, lastDay, accent } = active();
    const today = localDay();
    return {
      id, name, avatar, xp, accent,
      streak: lastDay === today || lastDay === yesterday(today) ? streak : 0,
      level: 1 + Math.floor(xp / 100),
    };
  }
  function resolvedAccent(profile = active()) {
    return (profile && accents.find(choice => choice.id === profile.accent && profile.xp >= choice.xp))
      || accents.find(choice => choice.id === 'lime')
      || accents[0];
  }
  function getCosmetic() {
    return { ...resolvedAccent() };
  }
  function applyAccent() {
    document.documentElement.style.setProperty('--profile-accent', resolvedAccent().color);
  }
  function commit() {
    try {
      localStorage.setItem(storageKey, JSON.stringify(saved));
    } catch (error) {
      console.warn('Could not store progress', error);
    }
    applyAccent();
    document.dispatchEvent(new CustomEvent('arcade-progress', { detail: getProfile() }));
  }
  function init(registry) {
    games = [...registry];
    gamesById = new Map(games.map(game => [game.id, game]));
    if (!gamesById.has(selectedGame)) selectedGame = games[0]?.id;
    if (saved) return;
    let raw = null;
    try {
      raw = JSON.parse(localStorage.getItem(storageKey));
    } catch {
      raw = null;
    }
    if (!Array.isArray(raw?.profiles) || !raw.profiles.length) {
      const profile = newProfile('player', []);
      for (const game of games) {
        if (game.scoreEpoch > 1) continue;
        try {
          const prior = Number(localStorage.getItem('best:' + game.title));
          if (Number.isFinite(prior) && prior > 0) profile.bests[game.id] = Math.floor(prior);
        } catch {}
      }
      saved = { active: profile.id, profiles: [profile] };
      commit();
    } else {
      const profiles = [];
      let repaired = false;
      raw.profiles.forEach((item, idx) => {
        if (!isPlainObject(item)) { repaired = true; return; }
        const clean = sanitizeProfile(item, idx, profiles);
        if (clean.id === 'player' && clean.name === 'Player 1') {
          clean.name = randomName(profiles);
          repaired = true;
        }
        if (JSON.stringify(clean) !== JSON.stringify(item)) repaired = true;
        profiles.push(clean);
      });
      if (!profiles.length) {
        const fallback = newProfile('player', []);
        saved = { active: fallback.id, profiles: [fallback] };
        commit();
        return;
      }
      const hasActive = profiles.some(p => p.id === raw.active);
      saved = { active: hasActive ? raw.active : profiles[0].id, profiles };
      if (!hasActive || repaired) commit();
      else applyAccent();
    }
  }
  function getBest(gameId) {
    const game = gamesById?.get(gameId);
    if (!game) return null;
    const bests = active()?.bests;
    const key = GameScores.key(game);
    return bests && Object.prototype.hasOwnProperty.call(bests, key) ? bests[key] : null;
  }
  function getDailyBest(gameId, day = challengeDay()) {
    const game = gamesById?.get(gameId);
    if (!game) return null;
    return active()?.dailyBests?.[day]?.[GameScores.key(game)] ?? null;
  }
  function getLeaderboard(gameId, { daily = false, weekly = false, day = challengeDay(), week = weekStart() } = {}) {
    const game = gamesById?.get(gameId);
    if (!game) return [];
    const key = GameScores.key(game);
    return saved.profiles
      .map(({ id, name, avatar, bests, dailyBests, weeklyBests }) => ({
        id, name, avatar,
        score: daily ? dailyBests?.[day]?.[key] : weekly ? weeklyBests?.[week]?.[key] : bests?.[key],
      }))
      .filter(entry => GameScores.valid(game, entry.score))
      .sort((a, b) => GameScores.compare(game, a.score, b.score) || a.name.localeCompare(b.name));
  }
  function dailyProgress(profile, date) {
    if (profile.quests?.date === date) return profile.quests;
    return { date, rounds: 0, games: [], daily: false, claimed: [] };
  }
  function questCount(quest, progress) {
    if (quest.id === 'variety') return progress.games.length;
    if (quest.id === 'daily') return Number(progress.daily);
    return progress.rounds;
  }
  function record(gameId, points, { daily = false, day = challengeDay() } = {}) {
    const game = gamesById?.get(gameId);
    if (!game) return { newBest: false, newDailyBest: false, xpEarned: 0, questsCompleted: [], unlocks: [], profile: getProfile() };
    const key = GameScores.key(game);
    const profile = active();
    profile.bests ??= {};
    profile.weeklyBests ??= {};
    profile.dailyBests ??= {};
    const today = localDay();
    const score = Number.isFinite(points) ? Math.max(0, Math.floor(points)) : 0;
    const newBest = GameScores.better(game, score, getBest(gameId));
    const oldDailyBest = daily ? getDailyBest(gameId, day) : null;
    const newDailyBest = daily && GameScores.better(game, score, oldDailyBest);
    const questsCompleted = [];
    let xpEarned = 10;
    if (newBest) xpEarned += 8;
    if (newDailyBest && oldDailyBest === null) xpEarned += 20;
    if (GameScores.better(game, score, profile.bests[key])) profile.bests[key] = score;
    const week = weekStart();
    const weekly = profile.weeklyBests[week] ??= {};
    if (GameScores.better(game, score, weekly[key])) weekly[key] = score;
    if (newDailyBest) {
      profile.dailyBests[day] ??= {};
      profile.dailyBests[day][key] = score;
    }
    if (profile.lastDay !== today) {
      profile.streak = profile.lastDay === yesterday(today) ? profile.streak + 1 : 1;
      profile.lastDay = today;
    }
    const progress = dailyProgress(profile, today);
    progress.rounds = Math.min(3, progress.rounds + 1);
    if (!progress.games.includes(gameId)) progress.games.push(gameId);
    if (daily) progress.daily = true;
    for (const quest of quests) {
      if (questCount(quest, progress) >= quest.target && !progress.claimed.includes(quest.id)) {
        progress.claimed.push(quest.id);
        questsCompleted.push(quest.label);
        xpEarned += quest.xp;
      }
    }
    profile.quests = progress;
    const unlocks = accents.filter(choice => choice.xp > profile.xp && choice.xp <= profile.xp + xpEarned);
    profile.xp += xpEarned;
    commit();
    return { newBest, newDailyBest, xpEarned, questsCompleted, unlocks, profile: getProfile() };
  }

  function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text != null) node.textContent = text;
    if (className) node.className = className;
    return node;
  }
  function button(label, action, className) {
    const control = element('button', label, className);
    control.type = 'button';
    control.addEventListener('click', action);
    return control;
  }
  function option(value, label) {
    const item = element('option', label);
    item.value = value;
    return item;
  }
  function createDialog() {
    dialog = element('dialog', null, 'progress-dialog ui-modal');
    dialog.id = 'progress';
    const title = element('h2', 'Your profile');
    title.id = 'progress-title';
    dialog.setAttribute('aria-labelledby', title.id);
    const heading = element('div', null, 'progress-heading');
    const close = button('×', () => dialog.close(), 'progress-close');
    close.setAttribute('aria-label', 'Close player profile');
    heading.append(title, close);
    content = element('div', null, 'progress-content');
    dialog.append(heading, content);
    dialog.addEventListener('close', () => { editing = false; });
    document.body.append(dialog);
  }
  function profilePicker() {
    const row = element('div', null, 'progress-picker');
    const label = element('label', 'Switch player', 'progress-field');
    const select = element('select');
    for (const profile of saved.profiles) select.append(option(profile.id, profile.name));
    select.value = saved.active;
    select.addEventListener('change', () => {
      saved.active = select.value;
      editing = false;
      commit();
      render();
      content.querySelector('.progress-picker select')?.focus?.();
    });
    const add = button('New player', () => {
      const profile = newProfile('player-' + saved.profiles.length, saved.profiles);
      saved.profiles.push(profile);
      saved.active = profile.id;
      editing = false;
      render();
      commit();
      content.querySelector('.progress-picker select')?.focus?.();
    });
    add.setAttribute('aria-label', 'New local profile');
    label.append(select);
    row.append(label, add);
    return row;
  }
  function profileHero(profile) {
    const hero = element('div', null, 'progress-hero');
    const identity = element('div', null, 'progress-identity');
    identity.append(element('h3', profile.name), element('span', 'Level ' + profile.level + ' · ' + profile.xp + ' XP'));
    const edit = button(editing ? 'Cancel' : 'Edit', () => {
      editing = !editing;
      render();
      content.querySelector(editing ? '.progress-face[aria-pressed="true"]' : '.progress-edit')?.focus?.();
    }, 'progress-edit');
    edit.setAttribute('aria-expanded', String(editing));
    hero.append(avatar(profile, { className: 'progress-portrait' }), identity, edit);
    return hero;
  }
  function profileForm() {
    const profile = active();
    let chosenAvatar = profile.avatar;
    const form = element('form', null, 'progress-editor');
    const label = element('label', 'Player name', 'progress-field');
    const input = element('input');
    input.type = 'text';
    input.maxLength = 20;
    input.required = true;
    input.value = profile.name;
    const submit = element('button', 'Save profile', 'progress-save');
    submit.type = 'submit';
    const error = element('p', '', 'progress-error');
    error.setAttribute('aria-live', 'polite');
    label.append(input);
    const faces = element('div', null, 'progress-faces');
    const controls = avatars.choices.map(choice => {
      const control = button('', () => {
        chosenAvatar = choice.id;
        for (const option of controls) {
          option.setAttribute('aria-pressed', String(option.dataset.avatar === chosenAvatar));
        }
      }, 'progress-face');
      control.dataset.avatar = choice.id;
      control.setAttribute('aria-label', choice.name);
      control.setAttribute('aria-pressed', String(choice.id === chosenAvatar));
      control.append(avatar(choice.id));
      return control;
    });
    faces.append(...controls);
    form.append(label, element('p', 'Choose an avatar', 'progress-note'), faces, submit, error);
    form.addEventListener('submit', event => {
      event.preventDefault();
      const name = input.value.trim();
      if (!name) {
        error.textContent = 'Enter a player name.';
        return;
      }
      if (saved.profiles.some(other => other !== profile && other.name.toLowerCase() === name.toLowerCase())) {
        error.textContent = 'That name is already in use on this device.';
        return;
      }
      profile.name = name;
      profile.avatar = chosenAvatar;
      editing = false;
      commit();
      render();
      content.querySelector('.progress-edit')?.focus?.();
    });
    return form;
  }
  function switcher(options, current, change) {
    const row = element('div', null, 'progress-switcher');
    for (const [value, label] of options) {
      const control = button(label, () => change(value));
      control.setAttribute('aria-pressed', String(value === current));
      row.append(control);
    }
    return row;
  }
  function showProgress() {
    const profile = getProfile();
    const summary = element('div', null, 'progress-summary');
    const level = element('div', null, 'progress-stat');
    level.append(element('strong', 'Level ' + profile.level), element('span', profile.xp + ' XP'));
    const meter = element('progress');
    meter.max = 100;
    meter.value = profile.xp % 100;
    meter.setAttribute('aria-label', 'XP toward next level');
    level.append(meter);
    const streak = element('div', null, 'progress-stat');
    streak.append(element('strong', profile.streak + (profile.streak === 1 ? ' day' : ' days')),
      element('span', 'Play streak'));
    summary.append(level, streak);
    content.append(summary, element('h3', 'Daily quests'));
    const progress = dailyProgress(active(), localDay());
    const list = element('ul', null, 'progress-quests');
    for (const quest of quests) {
      const count = Math.min(questCount(quest, progress), quest.target);
      const item = element('li');
      item.append(element('span', quest.label), element('strong', count === quest.target ?
        'Done' : count + '/' + quest.target + ' · +' + quest.xp + ' XP'));
      list.append(item);
    }
    content.append(list, element('h3', 'Stage colors'),
      element('p', 'Equip an XP color for your sled, tower tiles and trails.', 'progress-note'));
    const palette = element('div', null, 'progress-palette');
    const activeAccentId = resolvedAccent().id;
    for (const accent of accents) {
      const unlocked = profile.xp >= accent.xp;
      const chip = button(accent.name, () => {
        active().accent = accent.id;
        commit();
        render();
        content.querySelector('[data-accent="' + accent.id + '"]')?.focus?.();
      });
      chip.dataset.accent = accent.id;
      chip.setAttribute('aria-pressed', String(activeAccentId === accent.id));
      chip.disabled = !unlocked;
      const swatch = element('span', null, 'progress-swatch');
      swatch.style.backgroundColor = accent.color;
      swatch.setAttribute('aria-hidden', 'true');
      chip.prepend(swatch);
      if (!unlocked) chip.append(element('small', accent.xp + ' XP'));
      palette.append(chip);
    }
    content.append(palette);
  }
  function showBoard() {
    const modes = [['weekly', 'This week'], ['personal', 'All-time'], ['daily', 'Daily']];
    content.append(switcher(modes, boardMode, next => {
      boardMode = next;
      render();
      content.querySelectorAll('.progress-switcher [aria-pressed="true"]')[1]?.focus?.();
    }));
    const label = element('label', 'Game', 'progress-field');
    const select = element('select');
    for (const game of games) select.append(option(game.id, game.title));
    select.value = selectedGame;
    select.addEventListener('change', () => {
      selectedGame = select.value;
      render();
      content.querySelector('.progress-game select')?.focus?.();
    });
    label.classList.add('progress-game');
    label.append(select);
    content.append(label);
    const daily = boardMode === 'daily';
    const weekly = boardMode === 'weekly';
    const day = dailyDay ?? challengeDay();
    const period = daily ? ' · ' + day : weekly ? ' · Resets Monday at 00:00 UTC' : '';
    content.append(element('p', 'On this device' + period, 'progress-note'));
    const entries = getLeaderboard(selectedGame, { daily, weekly, day });
    if (!entries.length) {
      content.append(element('p', 'Finish a round to place on this leaderboard.', 'progress-empty'));
      return;
    }
    const best = entries[0];
    const lead = element('div', null, 'progress-leader');
    const leadIdentity = element('div', null, 'progress-leader-identity');
    const leadLabel = entries[1]?.score === best.score ? 'Tied lead' : 'Local leader';
    leadIdentity.append(element('span', leadLabel), element('strong', best.name));
    lead.append(avatar(best, { className: 'progress-leader-avatar' }), leadIdentity,
      element('strong', GameScores.format(gamesById.get(selectedGame), best.score), 'progress-leader-score'));
    content.append(lead);
    const list = element('ol', null, 'progress-ranks');
    let previousScore;
    let rank;
    entries.forEach((entry, index) => {
      if (entry.score !== previousScore) rank = index + 1;
      previousScore = entry.score;
      const item = element('li');
      const name = entry.id === saved.active ? entry.name + ' (you)' : entry.name;
      item.append(element('span', '#' + rank, 'progress-rank'), avatar(entry), element('span', name),
        element('strong', GameScores.format(gamesById.get(selectedGame), entry.score)));
      if (entry.id === saved.active) item.classList.add('progress-you');
      list.append(item);
    });
    content.append(list);
  }
  function render() {
    content.replaceChildren(profileHero(getProfile()));
    if (editing) content.append(profileForm());
    content.append(switcher([['progress', 'Progress'], ['leaderboard', 'Leaderboards']], tab, next => {
      tab = next;
      render();
      content.querySelector('.progress-switcher [aria-pressed="true"]')?.focus?.();
    }));
    if (tab === 'progress') {
      showProgress();
      content.append(profilePicker());
    }
    else showBoard();
  }
  function open({ tab: initialTab = 'progress', gameId, daily = false, weekly = false, day } = {}) {
    if (!dialog) createDialog();
    tab = initialTab;
    if (games.some(game => game.id === gameId)) selectedGame = gameId;
    else if (!gamesById?.has(selectedGame)) selectedGame = games[0]?.id;
    boardMode = daily ? 'daily' : weekly ? 'weekly' : 'personal';
    dailyDay = day;
    render();
    if (!dialog.open) dialog.showModal?.();
  }
  function dialogOpen() {
    return dialog?.open ?? false;
  }

  return { init, open, dialogOpen, localDay, weekStart, getProfile, getCosmetic, getIdentity, avatar, getBest, getDailyBest, getLeaderboard, record };
})();
