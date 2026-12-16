/**
 * scale.js — автоматичне масштабування осей і поділки.
 * Межі обчислюються з min/max усіх видимих значень кадру з відносним відступом.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Scale = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function finite(values) { return values.filter(v => Number.isFinite(v)); }

  /**
   * Межі осей для набору серій [{x: [], y: []}].
   * logY = true — межі по Y рахуються в log10 (лише додатні значення).
   */
  function computeBounds(series, { padX = 0.03, padY = 0.08, logY = false } = {}) {
    const xs = finite(series.flatMap(s => s.x));
    let ys = finite(series.flatMap(s => s.y));
    if (logY) ys = ys.filter(v => v > 0).map(Math.log10);
    const range = (vals, pad, fallback) => {
      if (!vals.length) return fallback;
      let lo = Math.min(...vals), hi = Math.max(...vals);
      let span = hi - lo;
      if (span === 0) span = Math.max(Math.abs(hi), 1);
      return [lo - pad * span, hi + pad * span];
    };
    const [xMin, xMax] = range(xs, padX, [0, 1]);
    let [yMin, yMax] = range(ys, padY, logY ? [-1, 0] : [0, 1]);
    if (logY && yMax - yMin < 1) { const c = (yMin + yMax) / 2; yMin = c - 0.5; yMax = c + 0.5; }
    return logY ? { xMin, xMax, yMin: 10 ** yMin, yMax: 10 ** yMax, logY }
                : { xMin, xMax, yMin, yMax, logY };
  }

  /** Плавне наближення поточних меж до цільових (для анімації). t ∈ [0, 1]. */
  function approach(cur, target, t) {
    if (!cur || cur.logY !== target.logY) return { ...target };
    const lerp = (a, b) => a + (b - a) * t;
    const lerpLog = (a, b) => 10 ** lerp(Math.log10(a), Math.log10(b));
    return {
      xMin: lerp(cur.xMin, target.xMin), xMax: lerp(cur.xMax, target.xMax),
      yMin: target.logY ? lerpLog(cur.yMin, target.yMin) : lerp(cur.yMin, target.yMin),
      yMax: target.logY ? lerpLog(cur.yMax, target.yMax) : lerp(cur.yMax, target.yMax),
      logY: target.logY,
    };
  }

  /** «Гарні» поділки 1–2–5 на відрізку [min, max]. */
  function niceTicks(min, max, count = 6, integer = false) {
    const span = max - min;
    if (!(span > 0)) return [min];
    let step = span / Math.max(count, 1);
    const p = 10 ** Math.floor(Math.log10(step));
    const f = step / p;
    step = (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * p;
    if (integer) step = Math.max(1, Math.round(step));
    const out = [];
    for (let v = Math.ceil(min / step) * step; v <= max + 1e-9 * span; v += step) out.push(+v.toFixed(12));
    return out;
  }

  /** Поділки логарифмічної осі: степені 10 з кроком, щоб їх було не більше maxCount. */
  function logTicks(min, max, maxCount = 8) {
    const a = Math.ceil(Math.log10(min)), b = Math.floor(Math.log10(max));
    const step = Math.max(1, Math.ceil((b - a + 1) / maxCount));
    const out = [];
    for (let e = a; e <= b; e += step) out.push(10 ** e);
    return out;
  }

  return { computeBounds, approach, niceTicks, logTicks };
});
