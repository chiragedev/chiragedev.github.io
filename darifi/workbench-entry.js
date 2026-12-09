'use strict';

// The portfolio overlay sits outside the exported Next.js navigation.
window.addEventListener('load', () => {
  const link = document.createElement('a');
  link.className = 'darifi-workbench-link';
  link.href = '/darifi/compare/';
  link.textContent = 'Property Workbench ↗';
  document.body.append(link);
}, {once:true});
