(() => {
  'use strict';
  const config = { seconds: 27, startExposure: 1.12, endExposure: .51, startDelay: .77, endDelay: .28, lives: 3 };
  const holes = Array.from({ length: 9 }, (_, i) => ({ x: 73 + i % 3 * 107, y: 137 + Math.floor(i / 3) * 91 }));
  let holeLayer = null;
  let critterSprites = null;
  function roundFill(c, x, y, width, height, color, r) {
    c.fillStyle = color;
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + width, y, x + width, y + height, r);
    c.arcTo(x + width, y + height, x, y + height, r);
    c.arcTo(x, y + height, x, y, r);
    c.arcTo(x, y, x + width, y, r);
    c.closePath();
    c.fill();
  }
  function getHoleLayer() {
    if (holeLayer || typeof document === 'undefined') return holeLayer;
    const canvas = document.createElement('canvas');
    canvas.width = 360;
    canvas.height = 480;
    const c = canvas.getContext('2d');
    for (const { x, y } of holes) {
      roundFill(c, x - 38, y + 9, 76, 26, '#202a2d', 13);
      roundFill(c, x - 31, y + 14, 62, 12, '#121c20', 6);
    }
    holeLayer = canvas;
    return holeLayer;
  }
  function getCritterSprites() {
    if (critterSprites || typeof document === 'undefined') return critterSprites;
    const specs = [
      ['#bac893', '••'],
      ['#ffe379', '★'],
      ['#e45e75', '×'],
    ];
    critterSprites = specs.map(([fill, mark]) => {
      const canvas = document.createElement('canvas');
      canvas.width = 56;
      canvas.height = 56;
      const c = canvas.getContext('2d');
      c.fillStyle = fill;
      c.beginPath();
      c.arc(28, 28, 25, 0, Math.PI * 2);
      c.fill();
      c.font = '800 25px system-ui';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillStyle = '#342b32';
      c.fillText(mark, 28, 28);
      return canvas;
    });
    return critterSprites;
  }
  registerGame({
    id: 'whack-rush', title: 'Whack Rush', genre: 'REFLEX', hint: 'Tap the critters. Avoid the red X traps.',
    color: '#b9f3b0', dark: '#364b32', surface: 'linear-gradient(150deg,#5e7044,#293b36)', seconds: config.seconds,
    gesture: 'tap', config,
    create() { return { next: .2, combo: 0, lives: config.lives, slots: holes.map(() => ({ kind: 0, until: 0, at: 0 })) }; },
    preview(s) { Object.assign(s.slots[4], { kind: 1, until: 1, at: -.2 }); Object.assign(s.slots[2], { kind: 3, until: 1, at: -.2 }); },
    update(s, api) {
      for (const p of s.slots) if (p.kind && s.time >= p.until) { if (p.kind < 3) s.combo = 0; p.kind = 0; }
      if (s.time < s.next) return;
      const ramp = Math.max(0, (s.time - 5) / (config.seconds - 5));
      for (let i = 0; i < (ramp > .52 ? 2 : 1); i++) {
        const start = Math.floor(api.random() * 9);
        for (let n = 0; n < 9; n++) {
          const p = s.slots[(start + n) % 9]; if (p.kind) continue;
          const r = api.random(); p.kind = r < .12 + ramp * .1 ? 3 : r > .9 ? 2 : 1;
          p.at = s.time; p.until = s.time + config.startExposure - ramp * (config.startExposure - config.endExposure); break;
        }
      }
      s.next = s.time + config.startDelay - ramp * (config.startDelay - config.endDelay);
    },
    draw(s, { ctx, rect, circle, label }) {
      const bg = getHoleLayer();
      const sprites = getCritterSprites();
      if (bg) ctx.drawImage(bg, 0, 0);
      else for (let i = 0; i < 9; i++) { const { x, y } = holes[i]; rect(x - 38, y + 9, 76, 26, '#202a2d', 13); rect(x - 31, y + 14, 62, 12, '#121c20', 6); }
      for (let i = 0; i < 9; i++) {
        const { x, y } = holes[i], p = s.slots[i]; if (!p.kind) continue;
        const rise = Math.min(1, (s.time - p.at) * 10), center = y + 19 - 24 * rise;
        if (sprites) ctx.drawImage(sprites[p.kind - 1], x - 28, center - 28);
        else { circle(x, center, 25, p.kind === 3 ? '#e45e75' : p.kind === 2 ? '#ffe379' : '#bac893'); label(p.kind === 3 ? '×' : p.kind === 2 ? '★' : '••', x, center, 25, '#342b32'); }
      }
      label('LIVES ' + s.lives + '   ×' + (1 + Math.floor(s.combo / 3)), 180, 403, 17, '#f4e6cd');
    },
    input(s, from, to, api) {
      for (let i = 0; i < 9; i++) {
        const { x, y } = holes[i]; if (Math.hypot(to.x - x, to.y - y) > 37) continue;
        const p = s.slots[i]; if (!p.kind) return;
        if (p.kind === 3) { s.lives--; s.combo = 0; api.effect('fail', x, y); if (!s.lives) api.finish(); }
        else { s.score += (p.kind === 2 ? 3 : 1) * (1 + Math.floor(s.combo++ / 3)); api.effect(p.kind === 2 ? 'perfect' : 'hit', x, y); }
        p.kind = 0; return;
      }
    },
  });
})();
