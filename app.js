const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const revealElements = document.querySelectorAll('.reveal');
if ('IntersectionObserver' in window && !reducedMotion.matches) {
  document.documentElement.classList.add('motion-ready');
  const observer = new IntersectionObserver(entries => entries.forEach(entry => {
    if (entry.isIntersecting) { entry.target.classList.add('visible'); observer.unobserve(entry.target); }
  }), { threshold: .08 });
  revealElements.forEach(element => observer.observe(element));
}
const progress = document.querySelector('.scroll-progress');
let scheduled = false;
function updateProgress() {
  const distance = document.documentElement.scrollHeight - innerHeight;
  progress.style.transform = `scaleX(${distance > 0 ? scrollY / distance : 0})`;
  scheduled = false;
}
addEventListener('scroll', () => {
  if (!scheduled) {
    scheduled = true;
    requestAnimationFrame(updateProgress);
  }
}, { passive: true });
addEventListener('resize', updateProgress);
updateProgress();
document.querySelector('#year').textContent = new Date().getFullYear();
const menu = document.querySelector('.menu-toggle');
const mobileNav = document.querySelector('#mobile-nav');
const mobileLayout = matchMedia('(max-width: 700px)');
function setMenu(open, restoreFocus = false) {
  menu.setAttribute('aria-expanded', String(open));
  mobileNav.hidden = !open;
  menu.textContent = open ? 'Close' : 'Menu';
  if (restoreFocus) menu.focus();
}
menu.addEventListener('click', () => setMenu(mobileNav.hidden));
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && !mobileNav.hidden && !event.defaultPrevented) {
    event.preventDefault();
    setMenu(false, true);
  }
});
mobileLayout.addEventListener('change', event => {
  if (!event.matches) setMenu(false);
});
mobileNav.querySelectorAll('a').forEach(link => link.addEventListener('click', () => {
  setMenu(false);
  const href = link.getAttribute('href');
  if (!href.startsWith('#')) return;
  const destination = document.getElementById(href.slice(1));
  if (!destination) return;
  destination.setAttribute('tabindex', '-1');
  destination.focus({ preventScroll: true });
}));
const projects = {
  dari: {category:'COLLABORATIVE PROJECT · HEDERA TESTNET',title:'DariFi',intro:'A testnet platform exploring real-estate tokenization.',scope:['Contract architecture','Access control','Hedera Token Service integration'],stack:'Solidity · Hedera · Next.js',note:'Architecture illustration, not a production financial service.'},
  rise: { category: 'FULL-STACK PROJECT · DIGITAL COMMERCE', title: 'RiseHub HQ', intro: 'A digital-product storefront that connects a React interface with a self-hosted PocketBase backend. Built to serve shoppers in English, French and Arabic, with a dedicated admin experience behind the scenes.', scope: ['Product discovery, category filtering and search', 'Multilingual content with Arabic right-to-left support', 'Admin tools for products, messages and newsletter subscribers', 'Backend collection access rules and rate-limit configuration'], stack: 'React · Vite · Tailwind CSS · PocketBase · Framer Motion · react-i18next', note: 'Homepage captured from the live storefront in December 2026. Open the website to browse the collection.', live: 'https://risehubhq.store' },
  tech: { category: 'DEVELOPMENT PROJECT · E-COMMERCE', title: 'Tech Heaven', intro: 'A full-stack e-commerce project combining a storefront, Stripe payment integration and a content management system.', scope: ['Storefront and product browsing', 'Payment integration with Stripe', 'Content management and database-driven application structure'], stack: 'Laravel · PHP · MySQL · Blade · Stripe', note: 'The portfolio artwork is an interface study. The link opens a lightweight storefront demonstration with nine products, image galleries, search, saved items, discounts, checkout and a local sample-order timeline. It does not run the Laravel backend or process real payments. The original project uses a full-stack backend.', live: 'tech-heaven.html', linkLabel: 'Try the storefront demo' },
  geo: { live: 'prototypes/geopark.html', prototype: true, category: 'DEVELOPMENT PROJECT · MOBILE', title: 'Geopark Buddy', intro: 'A cross-platform mobile application developed for the M’Goun Geopark Museum, a government establishment, to help visitors explore through interactive maps and guided content.', scope: ['Cross-platform mobile interface', 'Interactive cartography and place discovery', 'Visitor information and guided exploration'], stack: 'Flutter · Dart · Android Studio', note: 'Developed for the M’Goun Geopark Museum, a government establishment. The source code is not publicly accessible because it was developed for the institution. This portfolio image is an interface study, not a production screenshot. Open the independent browser prototype to explore a schematic museum map, saved stops, a visit planner and a discovery challenge. Its exhibit names and timings are illustrative; it is not the museum’s official application.' },
  cms: { live: 'prototypes/cms.html', prototype: true, category: 'DEVELOPMENT PROJECT · CONTENT PLATFORM', title: 'Custom CMS', intro: 'A custom content management project built around role-based access, granular permissions and publishing workflows.', scope: ['Role and permission management', 'Content administration', 'Workflow-oriented application structure'], stack: 'PHP · Laravel · MySQL', note: 'The Forma dashboard is an illustrative interface study, with example data. It represents the kind of experience the CMS can support, rather than a verified production screenshot. Open the working Forma prototype to create articles, submit reviews, upload cover images, publish, restore versions and browse the reader view. Roles are simulated and data stays in this browser.' },
  orbit: { live: 'prototypes/orbit.html', prototype: true, category: 'SELF-INITIATED PROJECT · INTERACTIVE INTERFACE', title: 'Orbit', intro: 'Orbit is a self-initiated team workspace interface: a calmer way to see priorities, follow progress and keep a project moving.', scope: ['Original visual direction and responsive interface', 'Task-board composition and information hierarchy', 'Interactive task-status prototype'], stack: 'HTML · CSS · JavaScript · Interface design', note: 'A self-initiated interface project with an interactive prototype. The workspace and tasks are sample content. The working browser prototype includes multiple projects, task editing, checklists, comments, activity, a movable board, filters and local persistence. Collaborators are sample names; there are no shared accounts or production backend.' }
};
const dialog = document.querySelector('#project-dialog');
let lastProjectButton;
document.querySelectorAll('[data-project]').forEach(button => button.addEventListener('click', () => {
  const project = projects[button.dataset.project]; lastProjectButton = button;
  document.querySelector('.dialog-content').innerHTML = `<p class="eyebrow">${project.category}</p><h2 id="dialog-title">${project.title}</h2><p>${project.intro}</p><h3>Project scope</h3><ul>${project.scope.map(item => `<li>${item}</li>`).join('')}</ul><h3>Tools & technologies</h3><p>${project.stack}</p><h3>About this preview</h3><p>${project.note}</p><div class="dialog-actions">${project.live ? `<a class="pill light" href="${project.live}" target="_blank" rel="noopener noreferrer">${project.linkLabel ?? (project.prototype ? 'Open working prototype' : 'Visit website')} <span aria-hidden="true">+</span></a>` : ''}</div>`;
  dialog.setAttribute('aria-labelledby', 'dialog-title'); dialog.showModal(); document.body.style.overflow = 'hidden';
}));
function closeDialog() { dialog.close(); }
dialog.querySelector('.dialog-close').addEventListener('click', closeDialog);
dialog.addEventListener('click', event => { if (event.target === dialog) { const bounds = dialog.getBoundingClientRect(); if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) closeDialog(); } });
dialog.addEventListener('close', () => { document.body.style.overflow = ''; lastProjectButton?.focus({ preventScroll: true }); });
