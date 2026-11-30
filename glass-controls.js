(() => {
  if (!matchMedia('(hover:hover) and (pointer:fine)').matches || matchMedia('(prefers-reduced-motion:reduce)').matches) return;
  // Update only the control beneath the pointer; no global animation loop.
  const selector='.pill,.nav-contact,.arcade-button,.sound-toggle,.dialog-close,.game-choice,.nav';
  document.addEventListener('pointermove', event => {
    const control=event.target.closest(selector);
    if(!control) return;
    const rect=control.getBoundingClientRect();
    control.style.setProperty('--glass-x',`${((event.clientX-rect.left)/rect.width*100).toFixed(1)}%`);
    control.style.setProperty('--glass-y',`${((event.clientY-rect.top)/rect.height*100).toFixed(1)}%`);
  },{passive:true});
})();
