/**
 * chart.js — рендерер Canvas 2D: осі, сітка, поділки, криві, маркери, легенда,
 * відрізки нахилів і підписи (проміжні точки k₁…k₄ методу РК4).
 */
(function (root) {
  'use strict';
  const Scale = root.Scale;

  const COLORS = { exact: '#555', axis: '#333', grid: '#e6e6e6', text: '#222', stage: '#7b3fbf' };

  function fmt(v) {
    if (v === 0) return '0';
    const a = Math.abs(v);
    if (a >= 1e4 || a < 1e-3) return v.toExponential(0).replace('e+', 'e');
    return String(+v.toPrecision(4));
  }
  function supPow(e) {
    const map = { '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
    return '10' + String(e).split('').map(c => map[c]).join('');
  }

  /** Підготовка полотна з урахуванням devicePixelRatio. */
  function setupCanvas(canvas) {
    const dpr = root.devicePixelRatio || 1;
    const w = canvas.clientWidth || canvas.width, h = canvas.clientHeight || canvas.height;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    return { ctx, w, h };
  }

  class Plot {
    constructor(canvas, opts = {}) {
      this.canvas = canvas;
      this.opts = Object.assign({ title: '', xLabel: '', yLabel: '', logY: false, integerX: false,
                                  margin: { l: 66, r: 14, t: 28, b: 42 }, font: 12 }, opts);
      this.bounds = null;
    }

    /**
     * Малює кадр. series: [{x, y, color, width, dash, marker, hollow, size, label, line}].
     * bounds — межі осей (з Scale.computeBounds/approach).
     */
    draw(series, bounds, extra = {}) {
      const o = this.opts, m = o.margin;
      const { ctx, w, h } = setupCanvas(this.canvas);
      this.bounds = bounds;
      const pw = w - m.l - m.r, ph = h - m.t - m.b;
      const ly = v => Math.log10(v);
      const X = x => m.l + (x - bounds.xMin) / (bounds.xMax - bounds.xMin) * pw;
      const Y = o.logY
        ? y => m.t + (1 - (ly(y) - ly(bounds.yMin)) / (ly(bounds.yMax) - ly(bounds.yMin))) * ph
        : y => m.t + (1 - (y - bounds.yMin) / (bounds.yMax - bounds.yMin)) * ph;
      this.toPx = { X, Y };
      ctx.font = `${o.font}px sans-serif`;

      // сітка і поділки
      const xt = Scale.niceTicks(bounds.xMin, bounds.xMax, Math.max(3, Math.floor(pw / 70)), o.integerX)
        .filter(v => v >= bounds.xMin && v <= bounds.xMax);
      const yt = o.logY ? Scale.logTicks(bounds.yMin, bounds.yMax, Math.max(3, Math.floor(ph / 30)))
                        : Scale.niceTicks(bounds.yMin, bounds.yMax, Math.max(3, Math.floor(ph / 40)));
      ctx.strokeStyle = COLORS.grid; ctx.lineWidth = 1; ctx.fillStyle = COLORS.text;
      ctx.textAlign = 'center'; ctx.textBaseline = 'top';
      xt.forEach(v => { const px = X(v); line(ctx, px, m.t, px, m.t + ph); ctx.fillText(fmt(v), px, m.t + ph + 5); });
      ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
      yt.forEach(v => {
        const py = Y(v); if (py < m.t - 1 || py > m.t + ph + 1) return;
        line(ctx, m.l, py, m.l + pw, py);
        ctx.fillText(o.logY ? supPow(Math.round(ly(v))) : fmt(v), m.l - 6, py);
      });
      ctx.strokeStyle = COLORS.axis; ctx.strokeRect(m.l, m.t, pw, ph);

      // підписи
      ctx.fillStyle = COLORS.text; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
      ctx.font = `bold ${o.font + 1}px sans-serif`; ctx.fillText(extra.title || o.title, m.l + pw / 2, m.t - 9);
      ctx.font = `${o.font}px sans-serif`; ctx.fillText(o.xLabel, m.l + pw / 2, h - 6);
      ctx.save(); ctx.translate(13, m.t + ph / 2); ctx.rotate(-Math.PI / 2); ctx.fillText(o.yLabel, 0, 0); ctx.restore();

      // криві та маркери (з обрізанням по області графіка)
      ctx.save(); ctx.beginPath(); ctx.rect(m.l, m.t, pw, ph); ctx.clip();
      for (const s of series) {
        const pts = [];
        for (let i = 0; i < s.x.length; i++) {
          const y = s.y[i];
          if (!Number.isFinite(y) || (o.logY && y <= 0)) continue;
          pts.push([X(s.x[i]), Y(y)]);
        }
        if (s.line !== false && pts.length > 1) {
          ctx.strokeStyle = s.color; ctx.lineWidth = s.width || 1.8; ctx.globalAlpha = s.alpha || 1;
          ctx.setLineDash(s.dash || []); ctx.beginPath();
          pts.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
          ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
        }
        if (s.marker) pts.forEach(([px, py]) => marker(ctx, s.marker, px, py, s.size || 4, s.color, s.hollow));
      }
      // відрізки (нахили k₁…k₄) і підписи
      for (const sg of extra.segments || []) {
        ctx.strokeStyle = sg.color || COLORS.stage; ctx.lineWidth = sg.width || 2; ctx.setLineDash(sg.dash || []);
        line(ctx, X(sg.x1), Y(sg.y1), X(sg.x2), Y(sg.y2)); ctx.setLineDash([]);
      }
      ctx.font = `bold ${o.font}px sans-serif`; ctx.textAlign = 'left'; ctx.textBaseline = 'bottom';
      for (const t of extra.texts || []) {
        if (!Number.isFinite(t.y)) continue;
        ctx.fillStyle = t.color || COLORS.stage; ctx.fillText(t.text, X(t.x) + (t.dx || 5), Y(t.y) + (t.dy || -4));
      }
      ctx.restore();

      // інформаційний блок (значення k₁…k₄ тощо) у правому верхньому куті
      if (extra.note && extra.note.length) {
        ctx.font = `${o.font}px sans-serif`;
        const nw = Math.max(...extra.note.map(t => ctx.measureText(t).width)) + 16, nh = extra.note.length * 17 + 8;
        const nx = m.l + pw - nw - 8, ny = m.t + 8;
        ctx.fillStyle = 'rgba(255,255,255,0.92)'; ctx.strokeStyle = COLORS.stage;
        ctx.fillRect(nx, ny, nw, nh); ctx.strokeRect(nx, ny, nw, nh);
        ctx.fillStyle = COLORS.stage; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
        extra.note.forEach((t, i) => ctx.fillText(t, nx + 8, ny + 12 + i * 17));
      }

      // легенда
      const items = series.filter(s => s.label);
      if (items.length) {
        ctx.font = `${o.font}px sans-serif`;
        const lw = Math.max(...items.map(s => ctx.measureText(s.label).width)) + 42, lh = 18;
        const lx = extra.legendLeft ? m.l + 8 : m.l + pw - lw - 8;
        const ly0 = extra.legendBottom ? m.t + ph - items.length * lh - 14 : m.t + 8;
        ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.strokeStyle = '#bbb';
        ctx.fillRect(lx, ly0, lw, items.length * lh + 6); ctx.strokeRect(lx, ly0, lw, items.length * lh + 6);
        items.forEach((s, i) => {
          const yy = ly0 + 12 + i * lh;
          if (s.line !== false) {
            ctx.strokeStyle = s.color; ctx.lineWidth = s.width || 1.8; ctx.globalAlpha = s.alpha || 1;
            ctx.setLineDash(s.dash || []); line(ctx, lx + 6, yy, lx + 30, yy); ctx.setLineDash([]); ctx.globalAlpha = 1;
          }
          if (s.marker) marker(ctx, s.marker, lx + 18, yy, s.size || 4, s.color, s.hollow);
          ctx.fillStyle = COLORS.text; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
          ctx.fillText(s.label, lx + 36, yy);
        });
      }
    }
  }

  function line(ctx, x1, y1, x2, y2) { ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); }

  function marker(ctx, type, x, y, r, color, hollow) {
    ctx.beginPath();
    if (type === 'circle') ctx.arc(x, y, r, 0, 2 * Math.PI);
    else if (type === 'square') ctx.rect(x - r, y - r, 2 * r, 2 * r);
    else if (type === 'triangle') { ctx.moveTo(x, y - r * 1.2); ctx.lineTo(x + r, y + r * 0.8); ctx.lineTo(x - r, y + r * 0.8); ctx.closePath(); }
    if (hollow) { ctx.fillStyle = '#fff'; ctx.fill(); ctx.strokeStyle = color; ctx.lineWidth = 1.5; ctx.stroke(); }
    else { ctx.fillStyle = color; ctx.fill(); }
  }

  root.Chart = { Plot, COLORS, fmt };
})(typeof self !== 'undefined' ? self : this);
