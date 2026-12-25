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
const directory = document.querySelector('.project-directory');
const filters = directory.querySelector('.directory-filters');
const entries = [...directory.querySelectorAll('[data-index-kind]')];
const directoryCount = directory.querySelector('#directory-count');
filters.hidden = false;
directoryCount.textContent = `${entries.length} ${entries.length === 1 ? 'project' : 'projects'}`;
filters.addEventListener('click', event => {
  const button = event.target.closest('[data-index-filter]');
  if (!button) return;
  const filter = button.dataset.indexFilter;
  for (const item of entries) item.hidden = filter !== 'all' && !item.dataset.indexKind.split(' ').includes(filter);
  const count = entries.filter(item => !item.hidden).length;
  directoryCount.textContent = `${count} ${count === 1 ? 'project' : 'projects'}`;
  for (const choice of filters.querySelectorAll('button')) choice.setAttribute('aria-pressed', String(choice === button));
});
for (const link of directory.querySelectorAll('a')) link.addEventListener('click', () => {
  document.getElementById(link.hash.slice(1))?.focus({ preventScroll: true });
});
for (const link of document.querySelectorAll('[data-game-jump]')) link.addEventListener('click', () => {
  document.querySelector(`[data-game="${link.dataset.gameJump}"]`)?.click();
});
const projects = {
  tile: {"category": "CATALOG VALIDATION / OFFLINE PROOF", "title": "TileCatalog Preflight", "intro": "Validate product families and variant records before preparing a draft import candidate. A complete product family is held when a record fails validation.", "scope": ["760 accepted, 40 held; 95 accepted product handles in a synthetic 800-record test", "Validate mapped fields, duplicate SKUs, variant identity and positive dimensions", "Seven local regression tests passed"], "stack": "Python CLI · no storefront or API connection", "note": "No real catalog, confidential pricing, store data or import operation. Draft CSV output is not verified against Shopify.", "live": "public-proofs/TileCatalog-test-results.txt", "linkLabel": "View verification report"},
  enrolment: {"category": "TRAINING OPERATIONS / OFFLINE MOCK", "title": "Enrolment Workflow", "intro": "Simulate successful payment events, course reminders and classroom permission changes through a local audit trail with duplicate protection.", "scope": ["Six fictional class routes and 30 unique action records", "Duplicate event and settlement checks, scheduling, failure retry logs", "11 automated tests passed"], "stack": "Python · standard library · mock integration", "note": "All classes, student addresses and event IDs are fictional. Nothing is sent; no payment, email, classroom or folder APIs are connected.", "live": "public-proofs/Enrolment-Workflow-Proof.zip", "linkLabel": "Download runnable sample ZIP"},
  journal: {"category": "CONSTRUCTION OPERATIONS / LOCAL APP", "title": "Journal Chantier", "intro": "Record daily work, materials, crew hours, issues and next actions in a bilingual local-first workflow. Export printable summaries and CSV.", "scope": ["French and English reporting workflow; explicit save and search", "Printable report, CSV export, backup and optional local images", "Model tests cover totals, save and restore, row edits, language and CSV protection"], "stack": "HTML · browser storage · local report exports", "note": "Sample report reproduced from fictional app data. Local-only app; not a shared or certified construction record system. Full device-specific validation is limited.", "live": "public-proofs/Journal-Chantier-sample.pdf", "linkLabel": "View sample PDF"},
  pdfasset: {"category": "PUBLISHING WORKFLOW / LOCAL DESKTOP APP", "title": "PDF Asset Studio", "intro": "Turn a source PDF into a set of original product-listing layouts and an exportable image kit using local rendering and browser canvas.", "scope": ["Five original editable layouts generated PNGs using the same canvas code as UI", "Local sample PDF opened, selected pages rendered; output ZIP CRC checked", "Original PDF excluded unless explicitly opted in"], "stack": "Python · PDFium · Canvas · ZIP export", "note": "A local desktop app, not online SaaS or marketplace uploader. Native canvas integration tests passed; full interactive-browser and Windows/macOS startup were not independently verified.", "live": "public-proofs/PDF-Asset-Studio-verification.txt", "linkLabel": "View test report"},
  assurance: {"category": "GRC WORKFLOW / LOCAL APP", "title": "Assurance Workbook", "intro": "Organize answer drafts alongside evidence references, human approval and review dates, then export only approved current responses.", "scope": ["Import CSV questionnaire and retain source fields; match candidate library answers", "Explicit approval and review expiry gate export", "Local simulated-DOM automated checks; fictional workspace rendered in Chromium"], "stack": "HTML · CSV · human review · local storage", "note": "No AI-generated claims, network requests, certification, real customer data, authentication or multi-user access. Full production validation not performed."},
  rachfa: {"category": "VISUAL IDENTITY / FICTIONAL DESIGN CONCEPT", "title": "RACHFA / رشفة", "intro": "A fictional Moroccan café brand system: bilingual identity, menu, business cards, takeaway packaging and poster, with original 3D product presentations.", "scope": ["Editable vector logo, 85 × 55 mm business cards and A4 menu", "Original bilingual takeaway-cup artwork, coffee-bag label and campaign poster", "Arabic/French editable vector typography and aligned menu prices, checked in Inkscape", "Two Blender mockups use textures rendered from the actual editable design files"], "stack": "SVG · Inkscape · Blender", "note": "Entirely fictional café, not client work. Packaging and print scenes are 3D simulations, not photographs. Packaging artwork needs supplier dielines. Trademark availability, production CMYK, bleed and print profile not verified.", "live": "public-proofs/Rachfa-design-proof.pdf", "linkLabel": "View design proof PDF"},
  date: { category:'INDEPENDENT PROOF · SYNTHETIC CSV', title:'DateNormalize', intro:'An offline CLI prototype turns supported, inconsistent CSV dates into a common format without guessing ambiguous dates.', scope:['Eight fictional data records preserved; three cells normalized; three candidates held for review','Identifiers, quoted commas, multiline notes and blank records preserved as parsed values','Separate review CSV records ambiguous and invalid date candidates; original file is not overwritten','12 automated CLI and unit tests passed on Linux'], stack:'Python standard library · CSV · local validation', note:'This is a tested independent CLI demonstration, not commissioned client work. It is not an interactive browser utility. Windows and macOS portability is intended but not independently tested. Date order and century require confirmation for ambiguous values.', live:'public-proofs/DateNormalize.zip', linkLabel:'Download runnable sample ZIP' },
  avatar: { category:'INDEPENDENT PROOF · FICTIONAL DOCUMENTS', title:'Avatar Book', intro:'A local proof of a personalized coloring-book workflow, from a fictional JSON order to PDF files and a local handoff record.', scope:['One clean cover PDF and two personalized vector coloring pages','SQLite ledger blocks duplicate order IDs on subsequent runs and flags changed payloads as conflicts','Invalid inputs create a failed status without generated PDFs; a crash can leave a pending order for manual review','Sample PDF dimensions were inspected and generated pages visually reviewed'], stack:'Python · ReportLab · SQLite · local PDF generation', note:'No real orders, photographs, customer data, credentials or API calls. Illustrative 8.75 × 11.25 inch interior and 17.625 × 11.25 inch cover dimensions are not validated for any printer. The two-page sample is not a commercially print-ready book. A production integration would need separately agreed print specifications and sandbox validation.', live:'public-proofs/Avatar-Book-Proof.zip', linkLabel:'Download runnable sample ZIP' },
  cuelab: { category:'EDUCATIONAL LAB · IDEALIZED MODEL', title:'CueLab', intro:'A self-contained browser simulator for exploring billiards trajectories and collisions.', scope:['Arrange balls and predict trajectories with a numerical model','Adjust power, spin, rolling resistance and restitution','Explore local still-image calibration and candidate detection','Record shot history and export CSV'], stack:'JavaScript · Canvas · local numerical model', note:'Educational simulator only. Results have not been validated against a physical table or an external game; local image detection is heuristic.', live:'cuelab/', linkLabel:'Explore the simulation' },
  soc: { category:'RESEARCH LAB · SYNTHETIC DATA', title:'Mini SOC', intro:'A small analyst workspace for reviewing simulated endpoint alerts and recording a triage decision.', scope:['Filter an alert queue and compare signals','Inspect event fields and weigh context before escalating','Practice incident triage without connecting to a monitored system'], stack:'Windows telemetry concepts · Wazuh and Sysmon context · Browser simulation', note:'All telemetry is synthetic. The browser demo does not monitor endpoints or run live Wazuh.', live:'labs/soc.html', linkLabel:'Open the analyst console' },
  media: { category:'RESEARCH LAB · PRODUCTION PLANNING', title:'Reddit video pipeline', intro:'A browser studio for planning a short video from an original Reddit-style story, from script to captions.', scope:['Start with a synthetic story or write your own','Preview your storyboard and compare output formats','Render a silent captioned WebM or export timed captions and project JSON'], stack:'Browser studio · Python / FFmpeg pipeline concept · Timed captions', note:'Preview and export work locally. Silent WebM rendering depends on browser support. Reddit and the original production pipeline are separate.', live:'labs/media.html', linkLabel:'Open the storyboard studio' },
  taquin: { category:'RESEARCH LAB · PLAYABLE ALGORITHM DEMO', title:'Taquin', intro:'A browser adaptation of a C sliding-puzzle project that makes the gap between random shuffles and solvable states visible.', scope:['Play three levels with valid-move scrambles','Undo a move or restart the opening board','Request a suggested move and watch the move count'], stack:'C project · JavaScript adaptation · Manhattan-distance search', note:'This browser adaptation does not compile or execute the original C version. The game opens on the portfolio’s arcade.', live:'#arcade', linkLabel:'Play Taquin' },
  swipe: { category:'ANDROID PROJECT · PLAYABLE WEB EDITION', title:'Arcade Swipe', intro:'A game feed for short, replayable sessions. The browser edition brings the game runtime and a selection of challenges to the web.', scope:['Swipeable discovery feed with sorting and saved games','Original Canvas-based games','Local progression and daily challenges'], stack:'Android · JavaScript · Canvas', note:'The browser edition runs locally with no shared account. The project image shows actual Frostline Run gameplay.', live:'arcade-swipe/index.html', linkLabel:'Play the web edition' },
  dari: {category:'COLLABORATIVE PROJECT · HEDERA TESTNET',title:'DariFi',intro:'A testnet platform exploring real-estate tokenization.',scope:['Contract architecture','Access control','Hedera Token Service integration'],stack:'Solidity · Hedera · Next.js',note:'The hosted demo adapts the original DariFi frontend. Properties and activity are examples. It does not connect a wallet or initiate transactions.',live:'darifi/',linkLabel:'Open DariFi demo'},
  rise: { category: 'FULL-STACK PROJECT · DIGITAL COMMERCE', title: 'RiseHub HQ', intro: 'A digital-product storefront that connects a React interface with a self-hosted PocketBase backend. Built to serve shoppers in English, French and Arabic, with a dedicated admin experience behind the scenes.', scope: ['Product discovery, category filtering and search', 'Multilingual content with Arabic right-to-left support', 'Admin tools for products, messages and newsletter subscribers', 'Backend collection access rules and rate-limit configuration'], stack: 'React · Vite · Tailwind CSS · PocketBase · Framer Motion · react-i18next', note: 'Homepage captured from the live storefront in December 2026. Open the website to browse the collection.', live: 'https://risehubhq.store' },
  tech: { category: 'DEVELOPMENT PROJECT · E-COMMERCE', title: 'Tech Heaven', intro: 'A full-stack e-commerce project combining a storefront, Stripe payment integration and a content management system.', scope: ['Storefront browsing and side-by-side product comparison', 'Payment integration with Stripe', 'Content management and database-driven application structure'], stack: 'Laravel · PHP · MySQL · Blade · Stripe', note: 'We do not have permission to share the original client site or its data. This demo uses sample content. You can browse products and try a sample checkout. It does not run the original Laravel backend or process real payments.', live: 'tech-heaven.html', linkLabel: 'Try the storefront demo' },
  geo: { live: 'prototypes/geopark.html', prototype: true, category: 'DEVELOPMENT PROJECT · MOBILE', title: 'Geopark Buddy', intro: 'A cross-platform mobile application developed for the M’Goun Geopark Museum, a government establishment, to help visitors explore through interactive maps and guided content.', scope: ['Cross-platform mobile interface', 'Interactive cartography and place discovery', 'Visitor information and time-budget itinerary planning'], stack: 'Flutter · Dart · Android Studio', note: 'We do not have permission to share the museum’s original app or data. This independent prototype uses illustrative maps, exhibits, and visit times. Visitors can explore the schematic map, save stops and plan a sample visit.' },
  cms: { live: 'prototypes/cms.html', prototype: true, category: 'DEVELOPMENT PROJECT · CONTENT PLATFORM', title: 'Forma CMS', intro: 'A custom content management project built around role-based access, granular permissions and publishing workflows.', scope: ['Role and permission management', 'Content administration', 'Editorial planning and workflow-oriented article management'], stack: 'PHP · Laravel · MySQL', note: 'We do not have permission to share the original client site or its data. This demo uses sample content. You can create articles, try the review workflow and restore versions. Roles are simulated and data stays in this browser.' },
  orbit: { live: 'prototypes/orbit.html', prototype: true, category: 'SELF-INITIATED PROJECT · INTERACTIVE INTERFACE', title: 'Orbit', intro: 'Orbit is a self-initiated team workspace interface: a calmer way to see priorities, follow progress and keep a project moving.', scope: ['Original visual direction and responsive interface', 'Task-board composition and information hierarchy', 'Interactive task-status prototype with deadline filters and CSV export'], stack: 'HTML · CSS · JavaScript · Interface design', note: 'A self-initiated interface project with an interactive prototype. The workspace and tasks are sample content. The working browser prototype includes multiple projects, task editing, checklists, comments, activity, a movable board, filters and local persistence. Collaborators are sample names; there are no shared accounts or production backend.' }
};
const dialog = document.querySelector('#project-dialog');
let lastProjectButton;
document.querySelectorAll('[data-project]').forEach(button => button.addEventListener('click', () => {
  const project = projects[button.dataset.project]; if (!project) return;
  lastProjectButton = button;
  document.querySelector('.dialog-content').innerHTML = `<p class="eyebrow">${project.category}</p><h2 id="dialog-title">${project.title}</h2><p>${project.intro}</p><h3>What the project does</h3><ul>${project.scope.map(item => `<li>${item}</li>`).join('')}</ul><h3>Tools & technologies</h3><p>${project.stack}</p><h3>Preview scope &amp; limits</h3><p>${project.note}</p><div class="dialog-actions">${project.live ? `<a class="pill light" href="${project.live}" ${button.dataset.project === 'taquin' ? 'data-play-taquin' : 'target="_blank" rel="noopener noreferrer"'}>${project.linkLabel ?? (project.prototype ? 'Open working prototype' : 'Visit website')} <span aria-hidden="true">+</span></a>` : ''}</div>`;
  if (button.dataset.project === 'dari') {
    const explorer = document.createElement('section');
    explorer.className = 'architecture-explorer';
    explorer.innerHTML = '<h3>Explore the architecture</h3><p class="architecture-note">Illustrative walkthrough. No wallet connection or testnet transactions.</p><label for="architecture-step">Choose a layer</label><select id="architecture-step"><option value="roles">Access control</option><option value="registry">Property registry</option><option value="tokens">Hedera Token Service</option></select><p class="architecture-result" role="status"></p>';
    const layers = {
      roles: 'Access control separates restricted registry actions from ordinary viewing. For example, reading a property record does not grant permission to change it.',
      registry: 'The registry represents property records and the contract state associated with them. The token layer is separate from the property record itself.',
      tokens: 'The Hedera Token Service is the token layer in the project architecture. A testnet token is an experiment, not evidence of legal ownership.'
    };
    const chooser = explorer.querySelector('select');
    const result = explorer.querySelector('.architecture-result');
    const describe = () => { result.textContent = layers[chooser.value]; };
    chooser.addEventListener('change', describe);
    describe();
    dialog.querySelector('.dialog-content').append(explorer);
  }
  if (button.dataset.project === 'rise') {
    const guide = document.createElement('details');
    guide.className = 'architecture-explorer';
    guide.innerHTML = '<summary>Three things to try on the live site</summary><ol><li>Switch languages and compare how the catalog reads in English, French, and Arabic.</li><li>Open a collection and a product page to see how the storefront organizes related items.</li><li>Browse the Journal to see how editorial content sits alongside the catalog.</li></ol>';
    dialog.querySelector('.dialog-actions').before(guide);
  }
  dialog.querySelector('[data-play-taquin]')?.addEventListener('click', () => {
    dialog.close();
    document.querySelector('[data-game="puzzle"]')?.click();
    dialog.addEventListener('close', () => document.querySelector('[data-game="puzzle"]')?.focus({ preventScroll: true }), { once: true });
  });
  dialog.setAttribute('aria-labelledby', 'dialog-title'); dialog.showModal(); document.body.style.overflow = 'hidden';
}));
function closeDialog() { dialog.close(); }
dialog.querySelector('.dialog-close').addEventListener('click', closeDialog);
dialog.addEventListener('click', event => { if (event.target === dialog) { const bounds = dialog.getBoundingClientRect(); if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) closeDialog(); } });
dialog.addEventListener('close', () => { document.body.style.overflow = ''; lastProjectButton?.focus({ preventScroll: true }); });
