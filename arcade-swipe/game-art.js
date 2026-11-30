'use strict';

const ArcadeArt = (() => {
  function gradient(ctx, colors, x0 = 0, y0 = 0, x1 = 0, y1 = 480) {
    const fill = ctx.createLinearGradient(x0, y0, x1, y1);
    colors.forEach((color, index) => fill.addColorStop(index / (colors.length - 1), color));
    return fill;
  }

  function polygon(ctx, color, ...points) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(...points[0]);
    for (let i = 1; i < points.length; i++) ctx.lineTo(...points[i]);
    ctx.closePath();
    ctx.fill();
  }

  function stroke(ctx, color, width, ...points) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(...points[0]);
    for (let i = 1; i < points.length; i++) ctx.lineTo(...points[i]);
    ctx.stroke();
  }

  function ellipse(ctx, x, y, rx, ry, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  function glass(api, x, y, width, height, top, bottom, radius = 10, depth = 4) {
    const { ctx, rect } = api;
    rect(x, y + depth, width, height, '#06091b88', radius);
    rect(x, y, width, height, gradient(ctx, [top, bottom], x, y, x, y + height), radius);
    rect(x + radius, y + 1, Math.max(0, width - radius * 2), 1, '#ffffff52');
  }

  function orb(api, x, y, radius, light, mid, dark) {
    const { ctx, circle } = api;
    const fill = ctx.createRadialGradient(x - radius * .3, y - radius * .42, radius * .06, x, y, radius);
    fill.addColorStop(0, light);
    fill.addColorStop(.5, mid);
    fill.addColorStop(1, dark);
    circle(x, y, radius, fill);
    ellipse(ctx, x - radius * .31, y - radius * .41, radius * .22, radius * .1, '#ffffff9c');
  }

  function backdrop(api, paint) {
    if (api.layer) api.layer('stage-art', paint);
    else paint(api.ctx, api);
  }

  function grid(ctx, color, step, y0 = 0, y1 = 480) {
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = (360 % step) / 2; x <= 360; x += step) {
      ctx.moveTo(x, y0);
      ctx.lineTo(x, y1);
    }
    for (let y = y0; y <= y1; y += step) {
      ctx.moveTo(0, y);
      ctx.lineTo(360, y);
    }
    ctx.stroke();
  }

  const trailPresets = {
    ember: { outer: '#ff7a48', inner: '#ffd17a', core: '#fff7d6' },
    frost: { outer: '#63cfff', inner: '#a8ecff', core: '#f2fcff' },
    neon: { outer: '#dfff74', inner: '#9bf3c6', core: '#ffffff' },
    lilac: { outer: '#b894ff', inner: '#e4c6ff', core: '#ffffff' },
    coral: { outer: '#ff7ca8', inner: '#ffb9ce', core: '#fff5f8' },
  };
  const prismColors = ['#ff8ca2', '#ffd28e', '#dfff74', '#80dcff', '#c5adff'];

  function glowColorStops(color) {
    let r, g, b, a = 1;
    if (color[0] === '#') {
      const hex = color.slice(1);
      if (hex.length === 3 || hex.length === 4) {
        r = parseInt(hex[0] + hex[0], 16);
        g = parseInt(hex[1] + hex[1], 16);
        b = parseInt(hex[2] + hex[2], 16);
        if (hex.length === 4) a = parseInt(hex[3] + hex[3], 16) / 255;
      } else if (hex.length === 6 || hex.length === 8) {
        r = parseInt(hex.slice(0, 2), 16);
        g = parseInt(hex.slice(2, 4), 16);
        b = parseInt(hex.slice(4, 6), 16);
        if (hex.length === 8) a = parseInt(hex.slice(6, 8), 16) / 255;
      }
    } else {
      const rgb = color.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)$/i);
      if (rgb) {
        r = Number(rgb[1]);
        g = Number(rgb[2]);
        b = Number(rgb[3]);
        if (rgb[4] !== undefined) a = Number(rgb[4]);
      }
    }
    if (![r, g, b, a].every(Number.isFinite)) return [[0, color], [1, 'transparent']];
    const base = `${Math.round(r)},${Math.round(g)},${Math.round(b)}`;
    const alpha = Math.max(0, Math.min(1, a));
    return [
      [0, `rgba(${base},${alpha})`],
      [.42, `rgba(${base},${+(alpha * .38).toFixed(3)})`],
      [1, `rgba(${base},0)`],
    ];
  }

  function glow(api, x, y, radius, color = '#ffffff') {
    if (!api?.ctx || ![x, y, radius].every(Number.isFinite) || radius <= 0) return;
    if (typeof color !== 'string') return;
    const tint = color.trim();
    if (!tint) return;
    const size = 64;
    const stops = glowColorStops(tint);
    function paint(context) {
      const light = context.createRadialGradient(32, 32, 0, 32, 32, 32);
      for (const [offset, stop] of stops) light.addColorStop(offset, stop);
      context.fillStyle = light;
      context.fillRect(0, 0, size, size);
    }
    const { ctx } = api;
    ctx.save();
    ctx.globalAlpha *= .38;
    ctx.translate(x - radius, y - radius);
    ctx.scale(2 * radius / size, 2 * radius / size);
    if (api.layer) api.layer('glow:' + tint.toLowerCase(), paint, [0, 0, size, size]);
    else paint(ctx);
    ctx.restore();
  }

  function resolveTrailStyle(api, fallbackColor) {
    const spec = api?.cosmetic?.trail;
    const base = typeof fallbackColor === 'string' && fallbackColor.trim() ? fallbackColor.trim() : '#ffffff';
    if (spec === false || spec === 'none') return null;
    if (spec && typeof spec === 'object') {
      const outer = typeof spec.glow === 'string' && spec.glow ? spec.glow : (typeof spec.color === 'string' && spec.color ? spec.color : base);
      const inner = typeof spec.color === 'string' && spec.color ? spec.color : base;
      const core = typeof spec.core === 'string' && spec.core ? spec.core : '#ffffff';
      const scale = Number.isFinite(spec.widthScale) && spec.widthScale > 0 ? spec.widthScale : 1;
      return { outer, inner, core, prism: spec.style === 'prism', scale };
    }
    if (typeof spec === 'string' && spec.trim()) {
      const trimmed = spec.trim();
      const key = trimmed.toLowerCase();
      if (key === 'prism' || key === 'rainbow') return { outer: base, inner: base, core: '#ffffff', prism: true, scale: 1 };
      if (trailPresets[key]) return { ...trailPresets[key], prism: false, scale: 1 };
      if (/^(#|rgb\(|rgba\(|hsl\(|hsla\()/i.test(trimmed)) {
        return { outer: trimmed, inner: trimmed, core: '#ffffff', prism: false, scale: 1 };
      }
    }
    return { outer: base, inner: base, core: '#ffffff', prism: false, scale: 1 };
  }

  function trail(api, points, color = '#ffffff', width = 3) {
    if (!api?.ctx || api.reduceMotion || !Array.isArray(points) || points.length < 2) return;
    if (!Number.isFinite(width) || width <= 0) return;
    const style = resolveTrailStyle(api, color);
    if (!style) return;
    const valid = [];
    for (let i = 0; i < points.length; i++) {
      const point = points[i];
      if (point && Number.isFinite(point.x) && Number.isFinite(point.y)) valid.push(point);
    }
    if (valid.length < 2) return;

    const { ctx } = api;
    const baseWidth = width * style.scale;
    const baseAlpha = ctx.globalAlpha ?? 1;
    let segPoints = valid;
    if (valid.length === 2) {
      const [a, b] = valid;
      segPoints = [];
      for (let i = 0; i <= 4; i++) {
        const frac = i / 4;
        segPoints.push({ x: a.x + (b.x - a.x) * frac, y: a.y + (b.y - a.y) * frac });
      }
    }
    const segCount = segPoints.length - 1;
    const bands = Math.min(6, segCount);

    ctx.save();
    ctx.lineJoin = ctx.lineCap = 'round';
    for (let b = 0; b < bands; b++) {
      const start = Math.floor(b * segCount / bands);
      const end = Math.floor((b + 1) * segCount / bands);
      if (end <= start) continue;
      const t = (b + 1) / bands;
      const bandColor = style.prism ? prismColors[b % prismColors.length] : null;
      ctx.beginPath();
      ctx.moveTo(segPoints[start].x, segPoints[start].y);
      for (let i = start + 1; i <= end; i++) ctx.lineTo(segPoints[i].x, segPoints[i].y);

      ctx.strokeStyle = bandColor || style.outer;
      ctx.lineWidth = baseWidth * (1 + 1.6 * t);
      ctx.globalAlpha = baseAlpha * (.08 + .16 * t);
      ctx.stroke();

      ctx.strokeStyle = bandColor || style.inner;
      ctx.lineWidth = baseWidth * (.28 + .72 * t);
      ctx.globalAlpha = baseAlpha * (.25 + .63 * t);
      ctx.stroke();

      if (t >= .45) {
        ctx.strokeStyle = style.core;
        ctx.lineWidth = Math.max(.8, baseWidth * .38 * t);
        ctx.globalAlpha = baseAlpha * .68 * t;
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  return { glow, trail, gradient, polygon, stroke, ellipse, glass, orb, backdrop, grid };
})();
