const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const revealElements = document.querySelectorAll('.reveal');
if ('IntersectionObserver' in window && !reducedMotion.matches) {
  document.documentElement.classList.add('motion-ready');
  const observer = new IntersectionObserver(entries => entries.forEach(entry => {
    if (entry.isIntersecting) { entry.target.classList.add('visible'); observer.unobserve(entry.target); }
  }), { threshold: .08 });
  revealElements.forEach(element => observer.observe(element));
}
const stage = document.querySelector('.visual-stage');
const stageInner = document.querySelector('.stage-inner');
const zoomScene = document.querySelector('.zoom-scene');
const stageWord = document.querySelector('.stage-word');
const layerPanel = document.querySelector('.layer-panel');
const sceneTrack = document.querySelector('.scene-track i');
const sceneChapter = document.querySelector('.scene-chapter');
const projectArts = [...document.querySelectorAll('.project-art')];
const portrait = document.querySelector('.portrait');
const heroMiddle = document.querySelector('.hero-line:nth-child(2)');
const clamp = (value, min = 0, max = 1) => Math.min(max, Math.max(min, value));
const smooth = value => value * value * (3 - 2 * value);
const progress = document.querySelector('.scroll-progress');
const visibleArt = new Set(projectArts);
let portraitVisible = true;
if ('IntersectionObserver' in window) {
  visibleArt.clear();
  const artObserver = new IntersectionObserver(entries => entries.forEach(({target,isIntersecting}) => { if(isIntersecting) visibleArt.add(target); else visibleArt.delete(target); }), {rootMargin:'120px'});
  projectArts.forEach(art => artObserver.observe(art));
  new IntersectionObserver(entries => {portraitVisible=entries[0].isIntersecting;}, {rootMargin:'120px'}).observe(portrait);
}
let scheduled = false;
function updateScroll() {
  const max = document.documentElement.scrollHeight - innerHeight;
  // Gather geometry before any style writes to avoid forced reflow.
  const stageBounds = !reducedMotion.matches ? stage.getBoundingClientRect() : null;
  const stageHeight = stage.offsetHeight;
  const artBounds = [...visibleArt].map(art => [art,art.getBoundingClientRect()]);
  const portraitBounds = portraitVisible ? portrait.getBoundingClientRect() : null;
  progress.style.transform = `scaleX(${max > 0 ? scrollY / max : 0})`;
  if (!reducedMotion.matches) {
    const rect = stageBounds;
    if (rect.bottom > 0 && rect.top < innerHeight) {
      const position = clamp(-rect.top / (stageHeight - innerHeight));
      const zoom = smooth(clamp(position / .58));
      const peel = smooth(clamp((position - .58) / .42));
      const mobile = innerWidth <= 700;
      const scale = mobile ? .4 + zoom * .35 - peel * .26 : .48 + zoom * .61 - peel * .52;
      const x = mobile ? -peel * 12 : -peel * innerWidth * .25;
      const y = mobile ? -peel * innerHeight * .23 : peel * 30;
      zoomScene.style.transform = `translate3d(${x}px,${y}px,0) rotate(${-9 + zoom * 9 - peel * 8}deg) scale(${scale})`;
      stageWord.style.transform = `translateY(${-20 - position * 110}px) scale(${1 + position * .5})`;
      stageWord.style.opacity = String(.25 * (1 - zoom));
      layerPanel.style.opacity = String(peel);
      layerPanel.style.transform = mobile ? `translateY(${(1 - peel) * 50}px)` : `translateY(${-40 + (1 - peel) * 35}%)`;
      sceneTrack.style.transform = `scaleX(${position})`;
      sceneChapter.textContent = position < .58 ? 'THE FIRST IMPRESSION' : 'THE ENGINEERING UNDERNEATH';
    }
    artBounds.forEach(([art,bounds]) => {
      if (bounds.bottom > 0 && bounds.top < innerHeight) {
        const position = clamp((innerHeight - bounds.top) / (innerHeight + bounds.height));
        art.style.setProperty('--art-scale', String(.88 + Math.sin(position * Math.PI) * .15));
        art.style.setProperty('--art-y', `${(position - .5) * -55}px`);
      }
    });
    if (portraitBounds && portraitBounds.bottom > 0 && portraitBounds.top < innerHeight) {
      const position = clamp((innerHeight - portraitBounds.top) / (innerHeight + portraitBounds.height));
      portrait.style.setProperty('--portrait-scale', String(1.2 - position * .18));
    }
    if (scrollY < innerHeight * 1.5) heroMiddle.style.translate = `${Math.min(scrollY * .055, 60)}px 0`;
  } else {
    zoomScene.style.transform = ''; layerPanel.style.transform = ''; layerPanel.style.opacity = '';
    projectArts.forEach(art => { art.style.removeProperty('--art-scale'); art.style.removeProperty('--art-y'); });
    portrait.style.removeProperty('--portrait-scale'); heroMiddle.style.translate = '';
  }
  scheduled = false;
}
addEventListener('scroll', () => { if (!scheduled) { scheduled = true; requestAnimationFrame(updateScroll); } }, { passive: true });
addEventListener('resize', updateScroll); reducedMotion.addEventListener('change', updateScroll); updateScroll();
document.querySelector('#year').textContent = new Date().getFullYear();
const menu = document.querySelector('.menu-toggle');
const mobileNav = document.querySelector('#mobile-nav');
menu.addEventListener('click', () => { const expanded = menu.getAttribute('aria-expanded') === 'true'; menu.setAttribute('aria-expanded', String(!expanded)); mobileNav.hidden = expanded; menu.textContent = expanded ? 'Menu' : 'Close'; });
mobileNav.querySelectorAll('a').forEach(link => link.addEventListener('click', () => { mobileNav.hidden = true; menu.setAttribute('aria-expanded', 'false'); menu.textContent = 'Menu'; }));
const projects = {
  rise: { category: 'FULL-STACK PROJECT · DIGITAL COMMERCE', title: 'Risehub', intro: 'A digital-product storefront that connects a React interface with a self-hosted PocketBase backend. Built to serve shoppers in English, French and Arabic, with a dedicated admin experience behind the scenes.', scope: ['Product discovery, category filtering and search', 'Multilingual content with Arabic right-to-left support', 'Admin tools for products, messages and newsletter subscribers', 'Backend collection access rules and rate-limit configuration'], stack: 'React · Vite · Tailwind CSS · PocketBase · Framer Motion · react-i18next', note: 'The preview is an actual screenshot of the Risehub homepage, captured from risehubhq.store. The repository documents the implemented platform. Open the website to explore the original project.', url: 'https://github.com/chiragedev/risehubHQ.store', live: 'https://risehubhq.store' },
  tech: { category: 'DEVELOPMENT PROJECT · E-COMMERCE', title: 'Tech Heaven', intro: 'A full-stack e-commerce project combining a storefront, Stripe payment integration and a content management system.', scope: ['Storefront and product browsing', 'Payment integration with Stripe', 'Content management and database-driven application structure'], stack: 'Laravel · PHP · MySQL · Blade · Stripe', note: 'The portfolio artwork is an interface study. Visit website opens a lightweight storefront demonstration with sample products, filters and a local shopping bag. It does not run the Laravel backend or process real payments. The original full-stack source is available on GitHub.', url: 'https://github.com/chiragedev/ecom', live: 'tech-heaven.html' },
  geo: { category: 'DEVELOPMENT PROJECT · MOBILE', title: 'Geopark Buddy', intro: 'A cross-platform mobile application developed for the M’Goun Geopark Museum, a government establishment, to help visitors explore through interactive maps and guided content.', scope: ['Cross-platform mobile interface', 'Interactive cartography and place discovery', 'Visitor information and guided exploration'], stack: 'Flutter · Dart · Android Studio', note: 'Developed for the M’Goun Geopark Museum, a government establishment. The source code is not publicly accessible because it was developed for the institution. This portfolio image is an interface study, not a production screenshot.' },
  cms: { category: 'DEVELOPMENT PROJECT · CONTENT PLATFORM', title: 'Custom CMS', intro: 'A custom content management project built around role-based access, granular permissions and publishing workflows.', scope: ['Role and permission management', 'Content administration', 'Workflow-oriented application structure'], stack: 'PHP · Laravel · MySQL', note: 'The Forma dashboard is an illustrative interface study, with example data. It represents the kind of experience the CMS can support, rather than a verified production screenshot.' },
  orbit: { category: 'SELF-INITIATED PROJECT · INTERACTIVE INTERFACE', title: 'Orbit', intro: 'I designed and built Orbit as a self-initiated team workspace interface: a calmer way to see priorities, follow progress and keep a project moving.', scope: ['Original visual direction and responsive interface', 'Task-board composition and information hierarchy', 'Interactive task-status prototype'], stack: 'HTML · CSS · JavaScript · Interface design', note: 'A self-initiated interface project with an interactive prototype. The workspace and tasks are sample content. This prototype does not include accounts, persistence or a production backend.' }
};
const dialog = document.querySelector('#project-dialog');
let lastProjectButton;
document.querySelectorAll('[data-project]').forEach(button => button.addEventListener('click', () => {
  const project = projects[button.dataset.project]; lastProjectButton = button;
  document.querySelector('.dialog-content').innerHTML = `<p class="eyebrow">${project.category}</p><h2 id="dialog-title">${project.title}</h2><p>${project.intro}</p>${button.dataset.project === 'orbit' ? orbitPrototype() : ''}<h3>Project scope</h3><ul>${project.scope.map(item => `<li>${item}</li>`).join('')}</ul><h3>Tools & technologies</h3><p>${project.stack}</p><h3>About this preview</h3><p>${project.note}</p><div class="dialog-actions">${project.live ? `<a class="pill light" href="${project.live}" target="_blank" rel="noopener noreferrer">Visit website <span aria-hidden="true">+</span></a>` : ''}${project.url ? `<a class="${project.live ? 'dialog-secondary' : 'pill light'}" href="${project.url}" target="_blank" rel="noopener noreferrer">View source on GitHub <span aria-hidden="true">+</span></a>` : '<a class="pill light" href="mailto:Abderrahmanchirag@gmail.com?subject=Project%20discussion">Discuss a similar project <span aria-hidden="true">+</span></a>'}</div>`;
  if (button.dataset.project === 'orbit') bindOrbitPrototype();
  dialog.setAttribute('aria-labelledby', 'dialog-title'); dialog.showModal(); document.body.style.overflow = 'hidden';
}));
function closeDialog() { dialog.close(); }
dialog.querySelector('.dialog-close').addEventListener('click', closeDialog);
dialog.addEventListener('click', event => { if (event.target === dialog) { const bounds = dialog.getBoundingClientRect(); if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) closeDialog(); } });
dialog.addEventListener('close', () => { document.body.style.overflow = ''; lastProjectButton?.focus({ preventScroll: true }); });

function orbitPrototype() {
  return `<div class="orbit-prototype"><div class="prototype-heading"><b>◎ orbit</b><span>Interactive prototype</span></div><p>Click a task to move it through your workflow.</p><div class="prototype-tasks"><button class="prototype-task" data-status="0"><span>Refine the homepage</span><b>To do</b></button><button class="prototype-task" data-status="1"><span>Build the component library</span><b>In progress</b></button><button class="prototype-task" data-status="2"><span>Map the user journey</span><b>Done</b></button></div><div class="prototype-summary" aria-live="polite">1 of 3 tasks complete</div></div>`;
}
function bindOrbitPrototype() {
  const labels = ['To do', 'In progress', 'Done'];
  const tasks = [...dialog.querySelectorAll('.prototype-task')];
  tasks.forEach(task => task.addEventListener('click', () => {
    const next = (Number(task.dataset.status) + 1) % 3;
    task.dataset.status = String(next); task.querySelector('b').textContent = labels[next];
    dialog.querySelector('.prototype-summary').textContent = `${tasks.filter(item => item.dataset.status === '2').length} of 3 tasks complete`;
  }));
}

// A stable, accessible heading with a visual typewriter layer.
const typingLine = document.querySelector('.hero-line:nth-child(2)');
typingLine.classList.add('typing-line');
typingLine.innerHTML = '<span class="sr-only">Remarkable</span><span class="type-word" aria-hidden="true">Remarkable</span><span class="type-caret" aria-hidden="true"></span><span class="type-spark" aria-hidden="true">✧</span>';
const typeWord = typingLine.querySelector('.type-word');
const words = ['Remarkable', 'Intuitive', 'Distinctive', 'Secure', 'Captivating'];
let heroTypingVisible = true;
let wordIndex = 0, character = words[0].length, deleting = true, typingTimer;
function typeNext() {
  if (reducedMotion.matches || document.hidden || !heroTypingVisible) return;
  const word = words[wordIndex];
  if (deleting) {
    character--; typeWord.textContent = word.slice(0, Math.max(0, character));
    typingLine.classList.add('is-typing');
    if (character <= 0) { deleting = false; wordIndex = (wordIndex + 1) % words.length; typingTimer = setTimeout(typeNext, 250); return; }
    typingTimer = setTimeout(typeNext, 52);
  } else {
    character++; typeWord.textContent = words[wordIndex].slice(0, character);
    if (character >= words[wordIndex].length) {
      deleting = true; typingLine.classList.remove('is-typing'); typingTimer = setTimeout(typeNext, 1300); return;
    }
    typingTimer = setTimeout(typeNext, 100);
  }
}
function restartTyping() {
  clearTimeout(typingTimer);
  if (reducedMotion.matches) { typeWord.textContent = 'Remarkable'; typingLine.classList.remove('is-typing'); return; }
  wordIndex = 0; character = words[0].length; deleting = true; typeWord.textContent = words[0];
  if (!document.hidden && heroTypingVisible) typingTimer = setTimeout(typeNext, 1300);
}
reducedMotion.addEventListener('change', restartTyping);
document.addEventListener('visibilitychange', restartTyping);
restartTyping();

if ('IntersectionObserver' in window) new IntersectionObserver(entries => { heroTypingVisible = entries[0].isIntersecting; if (heroTypingVisible) restartTyping(); else clearTimeout(typingTimer); }).observe(document.querySelector('.hero'));
