'use strict';

window.ArcadeAvatars = (() => {
  const portraits = [
    { id: 'fox', name: 'Ember Fox', kind: 'fox', sky: '#733d58', halo: '#ef9c66', skin: '#ef8750', shade: '#a84244', trim: '#ffe5b9', suit: '#3e294f' },
    { id: 'owl', name: 'Night Owl', kind: 'owl', sky: '#34417c', halo: '#8baff7', skin: '#696fb2', shade: '#3e467e', trim: '#ddd7fb', suit: '#283451' },
    { id: 'robot', name: 'Mint Circuit', kind: 'robot', sky: '#177a74', halo: '#aef0c6', skin: '#73e1b8', shade: '#218c7d', trim: '#d5ffeb', suit: '#13544f' },
    { id: 'cat', name: 'Saffron Cat', kind: 'cat', sky: '#966238', halo: '#ffdd82', skin: '#ffc36b', shade: '#cb7c45', trim: '#fff1c4', suit: '#573941' },
    { id: 'frog', name: 'Fern Pilot', kind: 'frog', sky: '#426143', halo: '#d4df84', skin: '#a9c35e', shade: '#5d853d', trim: '#e6efb3', suit: '#344d51' },
    { id: 'bunny', name: 'Moon Rabbit', kind: 'bunny', sky: '#664f9c', halo: '#d1baf8', skin: '#c7b2ed', shade: '#8272bf', trim: '#f2dcff', suit: '#534466' },
    { id: 'panda', name: 'Cloud Panda', kind: 'panda', sky: '#4686a1', halo: '#ace0e8', skin: '#d8e4ec', shade: '#a8c5da', trim: '#f3f5f2', suit: '#223653' },
    { id: 'axolotl', name: 'Coral Axolotl', kind: 'axolotl', sky: '#894b73', halo: '#ffc4a1', skin: '#f898aa', shade: '#c55d85', trim: '#ffdae0', suit: '#653755' },
    { id: 'bear', name: 'Maple Bear', kind: 'bear', sky: '#876447', halo: '#efba82', skin: '#c69168', shade: '#925140', trim: '#f7d6ae', suit: '#473341' },
    { id: 'pilot', name: 'Solar Pilot', kind: 'pilot', sky: '#a35b39', halo: '#ffd89a', skin: '#f0a15e', shade: '#a94b3a', trim: '#ffe2af', suit: '#43334d' },
    { id: 'raccoon', name: 'Indigo Raccoon', kind: 'raccoon', sky: '#4d507f', halo: '#c2bbf6', skin: '#9594be', shade: '#5e608e', trim: '#e5e0f8', suit: '#303253' },
    { id: 'penguin', name: 'Glacier Penguin', kind: 'penguin', sky: '#36587e', halo: '#9cddf2', skin: '#47688d', shade: '#243751', trim: '#f4f2e9', suit: '#342b4d' },
  ];
  const byId = new Map(portraits.map(portrait => [portrait.id, portrait]));
  const sources = new Map();

  function ellipse(ctx, x, y, rx, ry, paint) {
    ctx.fillStyle = paint;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  function polygon(ctx, paint, points) {
    ctx.fillStyle = paint;
    ctx.beginPath();
    points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
    ctx.closePath();
    ctx.fill();
  }
  function gradient(ctx, y1, y2, light, dark) {
    const paint = ctx.createLinearGradient(0, y1, 0, y2);
    paint.addColorStop(0, light);
    paint.addColorStop(1, dark);
    return paint;
  }
  function capsule(ctx, x, y, w, h, r, paint) {
    ctx.fillStyle = paint;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    ctx.fill();
  }
  function stroke(ctx, color, width, points) {
    ctx.beginPath();
    points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = width;
    ctx.strokeStyle = color;
    ctx.stroke();
  }
  function drawSky(ctx, portrait) {
    ctx.fillStyle = gradient(ctx, 2, 128, portrait.sky, portrait.suit);
    ctx.fillRect(0, 0, 128, 128);
    ellipse(ctx, 64, 58, 43, 43, portrait.halo + '54');
    ellipse(ctx, 64, 58, 46, 46, '#ffffff0d');
    stroke(ctx, '#ffffff40', 1, [[15, 80], [36, 73]]);
    stroke(ctx, '#ffffff40', 1, [[91, 32], [114, 25]]);
    stroke(ctx, '#ffffff28', 1, [[90, 103], [115, 94]]);
    polygon(ctx, portrait.halo, [[102, 46], [104, 42], [106, 46], [104, 50]]);
    polygon(ctx, portrait.halo, [[24, 48], [25.5, 45], [27, 48], [25.5, 51]]);
  }
  function drawJacket(ctx, portrait) {
    ellipse(ctx, 64, 133, 42, 33, gradient(ctx, 100, 128, portrait.shade, portrait.suit));
    polygon(ctx, portrait.halo, [[49, 100], [64, 108], [80, 100], [75, 111], [64, 117], [52, 111]]);
    stroke(ctx, '#ffffff52', 2, [[37, 118], [38, 125]]);
    stroke(ctx, '#ffffff52', 2, [[92, 118], [91, 125]]);
    ellipse(ctx, 64, 122, 3, 3, '#f2d6aa');
  }
  function drawEars(ctx, p) {
    const material = gradient(ctx, 19, 66, p.skin, p.shade);
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(64, 0);
      ctx.scale(side, 1);
      if (['cat', 'fox', 'raccoon'].includes(p.kind)) {
        const width = p.kind === 'fox' ? 34 : 31;
        polygon(ctx, material, [[12, 46], [width, 20], [40, 55]]);
        polygon(ctx, p.trim, [[22, 44], [width - 1, 30], [34, 49]]);
      } else if (p.kind === 'bunny') {
        ctx.rotate(.18);
        ellipse(ctx, 25, 38, 8, 24, material);
        ellipse(ctx, 25, 34, 4, 16, p.trim);
      } else if (p.kind === 'axolotl') {
        for (let i = 0; i < 3; i++) {
          const y = 49 + i * 9;
          stroke(ctx, material, 8, [[25, y + 6], [38, y], [48 - i * 2, y - 4]]);
          ellipse(ctx, 45 - i * 2, y - 3, 5, 3.5, p.halo);
        }
      } else if (['panda', 'bear', 'owl', 'frog'].includes(p.kind)) {
        const frog = p.kind === 'frog';
        ellipse(ctx, 25, 45, frog ? 15 : 12, frog ? 15 : 11, p.kind === 'panda' ? p.suit : material);
        ellipse(ctx, 26, 45, frog ? 8 : 6, frog ? 8 : 6, p.kind === 'panda' ? p.shade : p.trim);
      }
      ctx.restore();
    }
  }
  function drawAnimal(ctx, p) {
    drawEars(ctx, p);
    ellipse(ctx, 64, 75, 38, 33, '#201a2b4f');
    ellipse(ctx, 64, 71, 38, 34, gradient(ctx, 42, 108, p.skin, p.shade));
    ellipse(ctx, 64, 65, 34, 25, '#ffffff19');
    const masked = ['owl', 'panda', 'raccoon', 'penguin'].includes(p.kind);
    const paleMask = ['owl', 'penguin'].includes(p.kind);
    for (const direction of [-1, 1]) {
      const x = 64 + direction * 15;
      if (masked) ellipse(ctx, x, 68, 15, 16, paleMask ? p.trim : p.suit);
      else ellipse(ctx, 64 + direction * 22, 79, 9, 5, p.trim + '99');
      ellipse(ctx, x, 68, paleMask ? 6 : 5, 7, '#171727');
      ellipse(ctx, x - 1.5, 65.5, 1.9, 1.9, '#fff6e7');
    }
    if (['owl', 'penguin'].includes(p.kind)) {
      polygon(ctx, '#efab5a', [[58, 80], [70, 80], [65, 90]]);
    } else {
      ellipse(ctx, 64, 86, 17, 10, p.trim);
      ellipse(ctx, 64, 82, 4, 3.5, p.suit);
      stroke(ctx, p.suit, 1.5, [[58, 88], [61, 89], [64, 87], [67, 89], [70, 88]]);
    }
    if (p.kind === 'cat' || p.kind === 'raccoon') {
      stroke(ctx, p.shade, 2, [[58, 51], [59, 58]]);
      stroke(ctx, p.shade, 2, [[65, 49], [65, 57]]);
      stroke(ctx, p.shade, 2, [[72, 51], [70, 57]]);
    }
    if (p.kind === 'fox') polygon(ctx, p.trim, [[56, 52], [64, 47], [72, 52], [64, 61]]);
  }
  function drawHelmet(ctx, p) {
    const material = gradient(ctx, 36, 108, p.skin, p.shade);
    ellipse(ctx, 64, 73, 39, 35, '#171a2c4f');
    if (p.kind === 'robot') {
      stroke(ctx, p.trim, 4, [[64, 38], [64, 24]]);
      ellipse(ctx, 64, 23, 5, 5, p.halo);
      capsule(ctx, 26, 38, 76, 61, 20, material);
    } else {
      ellipse(ctx, 64, 68, 37, 35, material);
      stroke(ctx, p.trim, 3, [[49, 42], [58, 38], [68, 37], [78, 40]]);
    }
    ellipse(ctx, 27, 71, 7, 13, p.shade);
    ellipse(ctx, 101, 71, 7, 13, p.shade);
    capsule(ctx, 34, 54, 60, 32, 12, gradient(ctx, 54, 86, p.suit, '#18192c'));
    stroke(ctx, '#ffffff34', 2, [[41, 64], [47, 60], [60, 60]]);
    if (p.kind === 'robot') {
      ellipse(ctx, 52, 71, 5, 5, p.halo);
      ellipse(ctx, 76, 71, 5, 5, p.halo);
      stroke(ctx, p.trim, 2, [[59, 92], [69, 92]]);
    } else {
      for (let i = 0; i < 3; i++) ellipse(ctx, 59 + 5 * i, 72, 1.7, 1.7, p.halo);
      stroke(ctx, p.trim, 2, [[61, 92], [67, 92]]);
    }
  }
  function source(id) {
    const portrait = byId.get(id) ?? portraits[0];
    if (!sources.has(portrait.id)) {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 128;
      const ctx = canvas.getContext('2d');
      drawSky(ctx, portrait);
      drawJacket(ctx, portrait);
      if (['robot', 'pilot'].includes(portrait.kind)) drawHelmet(ctx, portrait);
      else drawAnimal(ctx, portrait);
      sources.set(portrait.id, canvas.toDataURL('image/png'));
    }
    return sources.get(portrait.id);
  }
  function image(id, { className = '', label = '' } = {}) {
    const img = document.createElement('img');
    img.className = ['arcade-avatar', className].filter(Boolean).join(' ');
    img.src = source(id);
    img.alt = label;
    img.draggable = false;
    img.width = img.height = 128;
    return img;
  }

  return { image, choices: portraits.map(({ id, name }) => ({ id, name })), valid: id => byId.has(id) };
})();
