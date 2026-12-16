/**
 * app.js — стан застосунку, події інтерфейсу, анімації. Зв'язує модулі
 * Expr (розбір f), Ode (стратегії методів, Solver), Scale (автомасштаб), Chart (Canvas).
 * Перемикачі методів будуються з Ode.MethodRegistry — новий метод з'являється
 * в інтерфейсі без зміни цього файлу.
 */
(function () {
  'use strict';
  const { Plot, COLORS } = Chart;
  const { MethodRegistry, Solver } = Ode;
  const $ = id => document.getElementById(id);
  const SIZES = [5, 10, 20];
  const params = new URLSearchParams(location.search);
  const isStatic = params.has('static');

  // --------------------------------------------------------------- стан
  const state = {
    problem: Ode.VARIANT,                 // {f, exact, x0, y0, xEnd, fText, exactText}
    custom: false,
    n: SIZES.includes(+params.get('n')) ? +params.get('n') : 5,
    mode: ['sol', 'err', 'stiff', 'lv'].includes(params.get('mode')) ? params.get('mode') : 'sol',
    enabled: Object.fromEntries(MethodRegistry.list().map(m => [m.id, true])),
    focus: params.get('focus') || 'rk4',  // метод, для якого показуються проміжні точки
    anim: { playing: false, pos: 0, speed: 1 },
    bounds: null, bounds2: null,
    sols: null,
  };

  // --------------------------------------------------------- обчислення
  function solveAll(problem, n) {
    const out = {};
    for (const m of MethodRegistry.list()) {
      const solver = new Solver(m);
      const r = solver.solve({ ...problem, n });
      r.time = Ode.timeSolve(solver, { ...problem, n }, 3);
      if (problem.exact) r.err = Ode.errors(r, problem.exact);
      out[m.id] = r;
    }
    return out;
  }
  const cache = new Map();
  function solutions(n, problem = state.problem) {
    const key = problem === state.problem ? `p|${n}` : `${problem.fText}|${n}`;
    if (!cache.has(key)) cache.set(key, solveAll(problem, n));
    return cache.get(key);
  }
  const active = () => MethodRegistry.list().filter(m => state.enabled[m.id]);

  // ------------------------------------------------------------- серії
  function exactSeries(problem, from = problem.x0, to = problem.xEnd, pts = 300) {
    if (!problem.exact) return null;
    const xs = [], ys = [];
    for (let i = 0; i <= pts; i++) { const x = from + (to - from) * i / pts; xs.push(x); ys.push(problem.exact(x)); }
    return { x: xs, y: ys, color: COLORS.exact, width: 4, alpha: 0.35, label: `точний y = ${problem.exactText}` };
  }
  const MARK = { euler: ['square', 4], heun: ['circle', 4], rk4: ['triangle', 4] };

  function methodSeries(sols, upTo = Infinity) {
    return active().map(m => {
      const r = sols[m.id], k = Math.min(r.xs.length, upTo + 1);
      const [mk, sz] = MARK[m.id] || ['circle', 3.5];
      return { x: r.xs.slice(0, k), y: r.ys.slice(0, k), color: m.color, width: 1.6, marker: mk, size: sz,
               label: `${m.name} (порядок ${m.order})` };
    });
  }

  function errorSeries(sols, upTo = Infinity) {
    return active().filter(m => sols[m.id].err).map(m => {
      const r = sols[m.id], k = Math.min(r.xs.length, upTo + 1);
      return { x: r.xs.slice(1, k), y: r.err.e.slice(1, k), color: m.color, width: 1.6,
               marker: (MARK[m.id] || ['circle'])[0], size: 3.5, label: m.name };
    });
  }

  /** Проміжні точки й нахили k₁…k₄ на поточному кроці для методу focus. */
  function stageOverlay(sols, step) {
    const r = sols[state.focus];
    if (!r || !state.enabled[state.focus] || step < 0 || step >= r.stages.length) return { segments: [], texts: [], series: [], note: [] };
    const h = r.h, seg = [], txt = [], px = [], py = [];
    for (const st of r.stages[step]) {
      const dx = h * 0.22;
      seg.push({ x1: st.x - dx, y1: st.y - dx * st.k, x2: st.x + dx, y2: st.y + dx * st.k, color: COLORS.stage, width: 2.2 });
      txt.push({ x: st.x, y: st.y, text: st.label, dx: st.label === 'k₃' ? 7 : 5, dy: st.label === 'k₃' ? 18 : -5 });
      px.push(st.x); py.push(st.y);
    }
    const next = { x: [r.xs[step], r.xs[step + 1]], y: [r.ys[step], r.ys[step + 1]], color: COLORS.stage, width: 1, dash: [4, 3] };
    const m = MethodRegistry.get(state.focus);
    const note = [`${m.name}, крок ${step + 1}: x = ${fmtNum(r.xs[step])} → ${fmtNum(r.xs[step + 1])}`]
      .concat(r.stages[step].map(st => `${st.label} = f(${fmtNum(st.x)}; ${st.y.toFixed(4)}) = ${st.k.toFixed(4)}`))
      .concat([`y${sub(step + 1)} = ${r.ys[step + 1].toFixed(6)}`]);
    return { segments: seg, texts: txt, note,
             series: [{ x: px, y: py, color: COLORS.stage, line: false, marker: 'circle', size: 4.5, hollow: true }, next] };
  }

  // -------------------------------------------------------------- сцена
  const plots = {
    sol: new Plot($('main'), { xLabel: 'x', yLabel: 'y' }),
    err: new Plot($('main'), { xLabel: 'x', yLabel: '|y(xᵢ) − yᵢ|', logY: true }),
    stiff: new Plot($('main'), { xLabel: 'x', yLabel: 'y' }),
    lvPhase: new Plot($('main'), { xLabel: 'жертви x', yLabel: 'хижаки y' }),
    lvTime: new Plot($('main2'), { xLabel: 't', yLabel: 'чисельність' }),
    stiff2: new Plot($('main2'), { xLabel: 'x', yLabel: 'y' }),
  };

  function animLength() {
    if (state.mode === 'stiff') return 20;
    if (state.mode === 'lv') return Ode.LOTKA.n;
    return state.n;
  }

  function scene() {
    const a = state.anim, step = Math.floor(a.pos);
    const done = !a.playing && a.pos >= animLength();
    const p = state.problem;
    if (state.mode === 'sol') {
      const sols = state.sols;
      const lim = done ? Infinity : step;
      const ex = exactSeries(p);
      const series = (ex ? [ex] : []).concat(methodSeries(sols, lim));
      const ov = done ? { segments: [], texts: [], series: [], note: [] } : stageOverlay(sols, Math.min(step, state.n - 1));
      const all = series.concat(ov.series);
      return { plot: plots.sol, series: all, segments: ov.segments, texts: ov.texts, note: ov.note,
               title: `Розв'язок, n = ${state.n}, h = ${fmtNum(sols.euler.h)}` + (done ? '' : ` — крок ${Math.min(step + 1, state.n)}/${state.n}`),
               bounds: Scale.computeBounds(all.concat(ov.segments.map(s => ({ x: [s.x1, s.x2], y: [s.y1, s.y2] }))), { padX: 0.04, padY: 0.08 }),
               legendBottom: true, legendLeft: true };
    }
    if (state.mode === 'err') {
      const s = errorSeries(state.sols, done ? Infinity : step);
      return { plot: plots.err, series: s, title: `Похибка |y(xᵢ) − yᵢ|, n = ${state.n}`,
               bounds: Scale.computeBounds(s.length ? s : [{ x: [p.x0, p.xEnd], y: [1e-3, 1] }], { padX: 0.04, logY: true }), legendLeft: false, legendBottom: true };
    }
    if (state.mode === 'stiff') {
      const P = Ode.STIFF, euler = MethodRegistry.get('euler');
      const ex = exactSeries(P, 0, 1, 400); ex.label = 'точний y = e^(−20x)';
      const cols = { 5: '#d62728', 10: '#ff7f0e', 20: '#1f77b4' };
      const series = [ex].concat(SIZES.map(n => {
        const r = new Solver(euler).solve({ ...P, n });
        const k = done ? r.xs.length : Math.min(r.xs.length, Math.floor(a.pos * n / 20) + 1);
        return { x: r.xs.slice(0, k), y: r.ys.slice(0, k), color: cols[n], width: 1.8, marker: 'circle', size: 3.5,
                 label: `Ейлер, n = ${n}: h = ${fmtNum(1 / n)}, 1 + hλ = ${fmtNum(Ode.eulerGrowth(-20, 1 / n))}` };
      }));
      const zoom = series.filter((t, i) => i !== 1);       // без n = 5 — видно осциляції n = 10
      return { plot: plots.stiff, series, title: 'Тест стійкості: y′ = −20y, y(0) = 1, метод Ейлера',
               bounds: Scale.computeBounds(series, { padX: 0.03, padY: 0.08 }), legendLeft: true, legendBottom: true,
               second: { plot: plots.stiff2, series: zoom, title: 'Те саме без n = 5 (автомасштаб)',
                         bounds: Scale.computeBounds(zoom, { padX: 0.03, padY: 0.08 }), legendBottom: true } };
    }
    // Лотки–Вольтерри
    const lv = getLV(), k = done ? lv.ts.length : Math.max(2, step + 1);
    const xs = lv.Ys.slice(0, k).map(Y => Y[0]), ys = lv.Ys.slice(0, k).map(Y => Y[1]);
    const phase = [{ x: xs, y: ys, color: '#6a3d9a', width: 1.6, label: 'траєкторія (x(t), y(t))' },
                   { x: [xs[xs.length - 1]], y: [ys[ys.length - 1]], color: '#6a3d9a', line: false, marker: 'circle', size: 5 },
                   { x: [Ode.LOTKA.gamma / Ode.LOTKA.delta], y: [Ode.LOTKA.alpha / Ode.LOTKA.beta], color: '#000', line: false, marker: 'square', size: 4, label: 'рівновага (γ/δ; α/β)' }];
    const ts = lv.ts.slice(0, k);
    const time = [{ x: ts, y: xs, color: '#2ca02c', width: 1.6, label: 'жертви x(t)' },
                  { x: ts, y: ys, color: '#d62728', width: 1.6, label: 'хижаки y(t)' }];
    return { plot: plots.lvPhase, series: phase, title: 'Фазовий портрет «хижак–жертва» (РК4)',
             bounds: Scale.computeBounds(phase, { padX: 0.06, padY: 0.08 }), legendLeft: false,
             second: { plot: plots.lvTime, series: time, title: `Чисельність популяцій, t ∈ [0; ${fmtNum(ts[ts.length - 1])}]`,
                       bounds: Scale.computeBounds(time, { padX: 0.02, padY: 0.08 }) } };
  }
  let lvCache = null;
  const getLV = () => (lvCache = lvCache || Ode.lotkaVolterra());

  function sub(i) { return String(i).split('').map(c => '₀₁₂₃₄₅₆₇₈₉'[+c]).join(''); }
  function fmtNum(v) { return String(+v.toPrecision(4)).replace('.', ','); }

  // ------------------------------------------------------------- рендер
  function render(dt = 0) {
    const sc = scene();
    const t = 1 - Math.exp(-dt * 8);
    // автомасштаб: у кожному кадрі межі з min/max видимих даних; під час анімації — плавно
    state.bounds = dt > 0 && !isStatic ? Scale.approach(state.bounds, sc.bounds, t) : sc.bounds;
    sc.plot.draw(sc.series, state.bounds, { title: sc.title, segments: sc.segments, texts: sc.texts, note: sc.note,
                                            legendLeft: sc.legendLeft, legendBottom: sc.legendBottom });
    state.lastScene = sc;
    if (sc.second) {
      state.bounds2 = dt > 0 && !isStatic ? Scale.approach(state.bounds2, sc.second.bounds, t) : sc.second.bounds;
      sc.second.plot.draw(sc.second.series, state.bounds2, { title: sc.second.title, legendBottom: sc.second.legendBottom });
    }
  }

  function renderTable() {
    if (state.mode === 'stiff') return renderStiffTable();
    if (state.mode === 'lv') return renderLVTable();
    const sols = state.sols, p = state.problem;
    const rows = active().map(m => {
      const r = sols[m.id];
      return `<tr><td>${m.name}</td><td>${m.order}</td>` +
        `<td>${r.err ? r.err.max.toExponential(3) : '—'}</td><td>${r.err ? r.err.end.toExponential(3) : '—'}</td>` +
        `<td>${fmtY(r.ys[r.ys.length - 1])}</td><td>${r.time.toFixed(5)}</td></tr>`;
    });
    $('results').innerHTML = '<tr><th>Метод</th><th>Порядок</th><th>max |похибка|</th><th>Похибка в x = b</th><th>y(b) чисельно</th><th>Час, мс</th></tr>' + rows.join('');
    $('info').textContent = `y′ = ${p.fText}, y(${fmtNum(p.x0)}) = ${fmtNum(p.y0)}, x ∈ [${fmtNum(p.x0)}; ${fmtNum(p.xEnd)}], ` +
      `n = ${state.n}, h = ${fmtNum(sols.euler.h)}` + (p.exact ? `; точне y(b) = ${fmtY(p.exact(p.xEnd))}` : '; точний розв\'язок не задано');
    const bad = active().filter(m => sols[m.id].overflow);
    if (bad.length) message(`Розв'язок «вибухнув» (переповнення/NaN): ${bad.map(m => m.name).join(', ')}`, 'warn');
  }
  function renderStiffTable() {
    const P = Ode.STIFF, euler = MethodRegistry.get('euler');
    const beh = q => (Math.abs(q) > 1 ? '«вибух»: |1 + hλ| > 1, амплітуда росте, знак чергується'
      : Math.abs(q) === 1 ? 'осциляції: |1 + hλ| = 1, амплітуда стала, знак чергується'
      : q >= 0 ? 'коректно: 0 ≤ 1 + hλ < 1, монотонне згасання' : 'згасаючі осциляції: −1 < 1 + hλ < 0');
    $('results').innerHTML = '<tr><th>n</th><th>h</th><th>1 + hλ</th><th>y(1) чисельно</th><th>y(1) точне</th><th>Поведінка</th></tr>' +
      SIZES.map(n => {
        const r = new Solver(euler).solve({ ...P, n }), q = Ode.eulerGrowth(P.lambda, 1 / n);
        return `<tr><td>${n}</td><td>${fmtNum(1 / n)}</td><td>${fmtNum(q)}</td><td>${fmtY(r.ys[n])}</td>` +
               `<td>${P.exact(1).toExponential(3)}</td><td>${beh(q)}</td></tr>`;
      }).join('');
    $('info').textContent = 'Ейлер для y′ = λy: yᵢ₊₁ = (1 + hλ)·yᵢ, тобто yₙ = (1 + hλ)ⁿ. Умова стійкості |1 + hλ| ≤ 1 ⇒ h ≤ 2/|λ| = 0,1.';
  }

  function renderLVTable() {
    const lv = getLV(), P = Ode.LOTKA, V = lv.Ys.map(Y => Ode.lotkaInvariant(Y));
    const xs = lv.Ys.map(Y => Y[0]), ys = lv.Ys.map(Y => Y[1]);
    $('results').innerHTML = '<tr><th>Параметри</th><th>min/max жертв</th><th>min/max хижаків</th><th>Рівновага</th><th>Дрейф інваріанта V</th></tr>' +
      `<tr><td>α = ${P.alpha}, β = ${P.beta}, δ = ${P.delta}, γ = ${P.gamma}; x₀ = ${P.x0}, y₀ = ${P.y0}; h = ${fmtNum(P.tEnd / P.n)}</td>` +
      `<td>${Math.min(...xs).toFixed(2)} / ${Math.max(...xs).toFixed(2)}</td><td>${Math.min(...ys).toFixed(2)} / ${Math.max(...ys).toFixed(2)}</td>` +
      `<td>(${fmtNum(P.gamma / P.delta)}; ${fmtNum(P.alpha / P.beta)})</td><td>${(Math.max(...V) - Math.min(...V)).toExponential(2)}</td></tr>`;
    $('info').textContent = 'x′ = αx − βxy, y′ = δxy − γy. Замкнена траєкторія і сталий інваріант V = δx − γ ln x + βy − α ln y підтверджують точність РК4.';
  }

  const fmtY = v => (Number.isFinite(v) ? (+v.toPrecision(10)).toString() : String(v));

  function renderMinis() {
    const p = state.problem;
    for (const n of SIZES) {
      const sols = solutions(n);
      const ex = exactSeries(p);
      const s = (ex ? [ex] : []).concat(methodSeries(sols)).map(t => ({ ...t, label: t.label && t.label.split(' (')[0].replace(/точний y = .*/, 'точний') }));
      new Plot($('s' + n), { xLabel: 'x', yLabel: 'y', margin: { l: 46, r: 8, t: 24, b: 34 }, font: 11 })
        .draw(s, Scale.computeBounds(s, { padX: 0.04 }), { title: `Розв'язки, n = ${n}`, legendLeft: true, legendBottom: true });
      const e = errorSeries(sols);
      new Plot($('e' + n), { xLabel: 'x', yLabel: '|y(xᵢ) − yᵢ|', logY: true, margin: { l: 50, r: 8, t: 24, b: 34 }, font: 11 })
        .draw(e, Scale.computeBounds(e.length ? e : [{ x: [p.x0, p.xEnd], y: [1e-3, 1] }], { padX: 0.04, logY: true }),
              { title: `Похибка, n = ${n}`, legendBottom: true });
    }
    // таблиця порядку точності
    if (!p.exact) { $('order').innerHTML = '<tr><td>Задайте точний розв\'язок, щоб оцінити порядок</td></tr>'; return; }
    const theory = { 1: 2, 2: 4, 3: 8, 4: 16 };
    const rows = MethodRegistry.list().map(m => {
      const e = SIZES.map(n => solutions(n)[m.id].err.max);
      const r = [e[0] / e[1], e[1] / e[2]];
      const th = theory[m.order] || 2 ** m.order;
      return `<tr><td>${m.name}</td>${e.map(v => `<td>${v.toExponential(3)}</td>`).join('')}` +
        r.map(v => `<td>${v.toFixed(3)}</td>`).join('') + `<td>${th}</td><td>${Math.log2(r[1]).toFixed(2)}</td></tr>`;
    });
    $('order').innerHTML = '<tr><th>Метод</th><th>e(n = 5)</th><th>e(n = 10)</th><th>e(n = 20)</th><th>e(5)/e(10)</th><th>e(10)/e(20)</th><th>Теорія</th><th>p = log₂</th></tr>' + rows.join('');
  }

  function message(text, cls = 'ok') { const m = $('msg'); m.textContent = text; m.className = cls; }

  // ------------------------------------------------------------ анімація
  let last = 0;
  function frame(ts) {
    const dt = last ? Math.min(0.1, (ts - last) / 1000) : 0;
    last = ts;
    const a = state.anim;
    if (a.playing) {
      const len = animLength();
      const rate = state.mode === 'lv' ? 220 : state.mode === 'stiff' ? 6 : Math.max(1.2, len / 8);
      a.pos += dt * a.speed * rate;
      if (a.pos >= len) { a.pos = len; setPlaying(false); }
    }
    render(dt);
    requestAnimationFrame(frame);
  }
  function setPlaying(on) { state.anim.playing = on; $('play').textContent = on ? '⏸' : '▶'; $('play').classList.toggle('on', on); }

  // ---------------------------------------------------------------- події
  function update({ minis = false, play = !isStatic } = {}) {
    state.sols = solutions(state.n);
    document.querySelectorAll('#seg-n button').forEach(b => b.classList.toggle('on', +b.dataset.n === state.n));
    document.querySelectorAll('#seg-mode button').forEach(b => b.classList.toggle('on', b.dataset.mode === state.mode));
    $('views').classList.toggle('two', state.mode === 'lv' || state.mode === 'stiff');
    $('nin').value = state.n;
    message('');
    renderTable();
    state.anim.pos = play ? 0 : animLength(); state.bounds = state.bounds2 = null;
    setPlaying(play);
    if (minis) renderMinis();
    render();
  }

  function buildMethodControls() {
    $('methods').innerHTML = MethodRegistry.list().map(m =>
      `<label><input type="checkbox" data-m="${m.id}" ${state.enabled[m.id] ? 'checked' : ''}> ` +
      `<span style="color:${m.color}">■</span> ${m.name} (порядок ${m.order})</label>`).join('');
    $('focus').innerHTML = MethodRegistry.list().map(m => `<option value="${m.id}" ${m.id === state.focus ? 'selected' : ''}>${m.name}</option>`).join('');
    $('methods').querySelectorAll('input').forEach(c => c.onchange = () => {
      state.enabled[c.dataset.m] = c.checked; renderTable(); renderMinis(); render();
    });
    $('focus').onchange = e => { state.focus = e.target.value; render(); };
  }

  function applyProblem() {
    try {
      const fText = $('f').value.trim(), exText = $('exact').value.trim();
      const f = Expr.compile(fText, ['x', 'y']);
      const exact = exText ? Expr.compile(exText, ['x']) : null;
      const num = id => { const v = Number($(id).value.replace(',', '.')); if (!Number.isFinite(v)) throw new RangeError(`Поле ${id}: не число`); return v; };
      const x0 = num('x0'), y0 = num('y0'), xEnd = num('xend');
      const n = Math.floor(Number($('nin').value));
      const probe = f(x0, y0);
      if (!Number.isFinite(probe)) throw new RangeError(`f(x₀, y₀) = ${probe} — функція не визначена в початковій точці`);
      if (exact && Math.abs(exact(x0) - y0) > 1e-9 * Math.max(1, Math.abs(y0))) {
        message(`Увага: точний розв'язок y(x₀) = ${exact(x0)} ≠ y₀`, 'warn');
      }
      state.problem = { f, exact, x0, y0, xEnd, fText, exactText: exText };
      state.custom = true;
      cache.clear();
      new Solver('euler').solve({ ...state.problem, n });   // перевірка параметрів (кидає RangeError)
      state.n = n;
      $('subtitle').textContent = `Власна задача: y′ = ${fText}, y(${x0}) = ${y0}, x ∈ [${x0}; ${xEnd}]` + (exText ? `, точний y = ${exText}` : '');
      const w = $('msg').textContent;
      update({ minis: true });
      if (w) message(w, 'warn');
    } catch (e) { message('Помилка: ' + e.message, 'err'); }
  }

  function exportCSV() {
    const sols = active().map(m => state.sols[m.id]);
    if (!sols.length) { message('Оберіть хоча б один метод', 'err'); return; }
    const csv = Ode.toCSV(sols, state.problem.exact);
    const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `cauchy_n${state.n}.csv`;
    document.body.appendChild(a); a.click(); a.remove();
    state.lastCSV = csv;
    message(`Експортовано ${sols[0].xs.length} рядків`, 'ok');
  }

  function bind() {
    buildMethodControls();
    const setN = n => { state.n = n; update(); renderMinis(); };
    document.querySelectorAll('#seg-n button').forEach(b => b.onclick = () => setN(+b.dataset.n));
    document.querySelectorAll('#seg-mode button').forEach(b => b.onclick = () => { state.mode = b.dataset.mode; update(); });
    $('apply').onclick = applyProblem;
    $('variant').onclick = () => {
      const V = Ode.VARIANT;
      $('f').value = V.fText; $('exact').value = V.exactText; $('x0').value = V.x0; $('y0').value = V.y0; $('xend').value = V.xEnd;
      state.problem = V; state.custom = false; cache.clear();
      $('subtitle').textContent = 'Варіант 23: y′ = −x/y, y(0) = 2, x ∈ [0; 1,5], точний розв\'язок y = √(4 − x²)';
      update({ minis: true });
    };
    $('play').onclick = () => {
      if (!state.anim.playing && state.anim.pos >= animLength()) { state.anim.pos = 0; state.bounds = state.bounds2 = null; }
      setPlaying(!state.anim.playing);
    };
    $('step').onclick = () => {
      setPlaying(false);
      state.anim.pos = state.anim.pos >= animLength() ? 0 : Math.min(animLength(), Math.floor(state.anim.pos) + 1);
      render();
    };
    $('reset').onclick = () => { setPlaying(false); state.anim.pos = 0; state.bounds = state.bounds2 = null; render(); };
    $('speed').oninput = e => { state.anim.speed = +e.target.value; };
    $('csv').onclick = exportCSV;
    document.addEventListener('keydown', e => {
      if (e.target.closest('input, textarea, select')) return;
      if (['1', '2', '3'].includes(e.key)) setN(SIZES[+e.key - 1]);
      if (e.key === ' ') { e.preventDefault(); $('play').click(); }
    });
    // підказка при наведенні
    $('main').addEventListener('mousemove', e => {
      const sc = state.lastScene, tip = $('tip');
      if (!sc || !sc.plot.toPx) return;
      const r = $('main').getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
      let best = null;
      for (const s of sc.series) for (let i = 0; i < s.x.length; i += s.x.length > 400 ? 5 : 1) {
        if (!Number.isFinite(s.y[i]) || (sc.plot.opts.logY && s.y[i] <= 0)) continue;
        const dx = sc.plot.toPx.X(s.x[i]) - mx, dy = sc.plot.toPx.Y(s.y[i]) - my, dd = dx * dx + dy * dy;
        if (!best || dd < best.dd) best = { dd, s, i };
      }
      if (!best || best.dd > 300) { tip.style.display = 'none'; return; }
      const nm = (best.s.label || '').split(/[(:,]/)[0].trim() || 'точка';
      const x = best.s.x[best.i], y = best.s.y[best.i];
      let t = `${nm}: x = ${+x.toPrecision(6)}, y = ${+y.toPrecision(8)}`;
      if (state.mode === 'sol' && state.problem.exact) t += `, |похибка| = ${Math.abs(state.problem.exact(x) - y).toExponential(2)}`;
      tip.textContent = t; tip.style.left = (mx + 12) + 'px'; tip.style.top = (my - 10) + 'px'; tip.style.display = 'block';
    });
    $('main').addEventListener('mouseleave', () => { $('tip').style.display = 'none'; });
    window.addEventListener('resize', () => { renderMinis(); render(); });
  }

  // API для тестів і скріншотів
  window.App = {
    state, update, render, renderMinis, animLength, exportCSV, applyProblem,
    setFrame(pos) { setPlaying(false); state.anim.pos = pos; state.bounds = state.bounds2 = null; render(); },
  };

  bind();
  update({ minis: true, play: !isStatic && state.mode !== 'err' });
  requestAnimationFrame(frame);
})();
