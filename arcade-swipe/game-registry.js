'use strict';

const GameRegistry = (() => {
  const catalog = new Map();
  window.registerGame = definition => {
    const validId = typeof definition.id === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(definition.id);
    if (!validId || catalog.has(definition.id)) throw new Error('Invalid or duplicate game ID: ' + definition.id);
    if (!['title', 'genre', 'hint', 'color', 'dark'].every(key => typeof definition[key] === 'string' && definition[key]) ||
        !['create', 'draw', 'input'].every(key => typeof definition[key] === 'function') ||
        !['tap', 'drag'].includes(definition.gesture) ||
        !Number.isFinite(definition.seconds) || definition.seconds < 10 || definition.seconds > 30) {
      throw new Error('Invalid game definition: ' + definition.id);
    }
    catalog.set(definition.id, Object.freeze({ ...definition, version: definition.version ?? 1 }));
  };

  async function load(files) {
    await Promise.all(files.map(file => new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.async = false;
      script.src = 'games/' + file;
      script.onload = resolve;
      script.onerror = () => reject(new Error('Could not load ' + file));
      document.head.append(script);
    })));
    return [...catalog.values()];
  }

  return { load };
})();
