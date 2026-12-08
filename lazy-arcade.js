(() => {
  const section = document.querySelector('#arcade');
  if (!section) return;

  let runtime;
  let ready = false;
  function load() {
    if (runtime) return runtime;
    if (!document.querySelector('link[href^="arcade.css"]')) {
      const css = document.createElement('link');
      css.rel = 'stylesheet';
      css.href = 'arcade.css?v=project-index-1';
      document.head.append(css);
    }
    runtime = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'arcade.js?v=project-index-1';
      script.onload = () => { ready = true; resolve(); };
      script.onerror = () => { runtime = null; script.remove(); reject(); };
      document.head.append(script);
    });
    return runtime;
  }

  const preload = () => load().catch(() => {});
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        preload();
        observer.disconnect();
      }
    }, { rootMargin: '300px' });
    observer.observe(section);
  } else {
    preload();
  }
  section.addEventListener('focusin', preload, { once: true });
  section.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (ready || !button) return;
    event.stopImmediatePropagation();
    load().then(() => button.click()).catch(() => {
      section.querySelector('.game-status').textContent = 'Game loading failed. Select a game to retry.';
    });
  }, true);
})();
