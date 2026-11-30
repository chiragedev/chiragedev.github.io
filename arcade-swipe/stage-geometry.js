'use strict';

const StageGeometry = (() => {
  const width = 360;
  function measure(cssWidth, cssHeight, bottomInset = 0) {
    const height = Math.max(600, Math.min(800, width * cssHeight / cssWidth));
    const scale = Math.min(cssWidth / width, cssHeight / height);
    const left = (cssWidth - width * scale) / 2;
    const top = (cssHeight - height * scale) / 2;
    return { width, height, scale, left, top, safe: { top: 88, bottom: 56 + Math.max(0, bottomInset) / scale } };
  }

  function point(layout, bounds, clientX, clientY) {
    return {
      x: (clientX - bounds.left - layout.left) / layout.scale,
      y: (clientY - bounds.top - layout.top) / layout.scale,
    };
  }

  function encodeY(y, { height, safe }) {
    return Math.round(1024 * (y - safe.top) / (height - safe.top - safe.bottom));
  }

  function decodeY(value, { height, safe }) {
    return safe.top + value / 1024 * (height - safe.top - safe.bottom);
  }

  return { measure, point, encodeY, decodeY };
})();
