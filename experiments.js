/**
 * experiments.js — аналітичне тестування (Node.js): таблиця похибок і часу для n = 5, 10, 20,
 * відношення e(h)/e(h/2), тест стійкості y′ = −20y, Лотки–Вольтерри → results/results.json.
 * Запуск: node experiments.js
 */
'use strict';
const fs = require('fs');
const path = require('path');
const O = require('./js/ode.js');

const V = O.VARIANT, SIZES = [5, 10, 20], IDS = ['euler', 'heun', 'rk4'];

// прогрів JIT, щоб перший замір не був завищеним
for (let i = 0; i < 2000; i++) for (const m of IDS) for (const n of SIZES) new O.Solver(m).solve({ ...V, n });

function bestTime(fn, repeat = 2000) {
  let best = Infinity;
  for (let i = 0; i < repeat; i++) { const t0 = performance.now(); fn(); best = Math.min(best, performance.now() - t0); }
  return best;
}

const rows = [];
for (const n of SIZES) for (const m of IDS) {
  const s = new O.Solver(m), r = s.solve({ ...V, n }), e = O.errors(r, V.exact);
  rows.push({ n, method: m, h: r.h, max: e.max, end: e.end, yEnd: r.ys[n], time_ms: bestTime(() => s.solve({ ...V, n })) });
}

const order = {};
for (const m of IDS) {
  order[m] = { max: O.orderRatios(V, m, SIZES, 'max'), end: O.orderRatios(V, m, SIZES, 'end'),
               fine: O.orderRatios(V, m, [40, 80, 160], 'end') };
}
const control = {};       // контрольне рівняння y′ = y
const P = { f: (x, y) => y, exact: Math.exp, x0: 0, y0: 1, xEnd: 1 };
for (const m of IDS) control[m] = O.orderRatios(P, m, SIZES, 'max').ratios;

const stiff = SIZES.map(n => {
  const r = new O.Solver('euler').solve({ ...O.STIFF, n });
  return { n, h: 1 / n, growth: O.eulerGrowth(-20, 1 / n), ys: r.ys };
});

const lv = O.lotkaVolterra();
const inv = lv.Ys.map(Y => O.lotkaInvariant(Y));
const lvStats = {
  params: O.LOTKA, h: O.LOTKA.tEnd / O.LOTKA.n,
  xMin: Math.min(...lv.Ys.map(Y => Y[0])), xMax: Math.max(...lv.Ys.map(Y => Y[0])),
  yMin: Math.min(...lv.Ys.map(Y => Y[1])), yMax: Math.max(...lv.Ys.map(Y => Y[1])),
  invDrift: Math.max(...inv) - Math.min(...inv),
};

// перевірка підстановкою: max |y′(x) − f(x, y(x))| на сітці (y′ — аналітично: −x/√(4 − x²))
let subst = 0;
for (let i = 0; i <= 150; i++) {
  const x = 1.5 * i / 150, y = V.exact(x);
  subst = Math.max(subst, Math.abs(-x / Math.sqrt(4 - x * x) - V.f(x, y)));
}

fs.mkdirSync(path.join(__dirname, 'results'), { recursive: true });
// критичний аналіз: типові помилки в РК4 і їх виявлення тестом порядку
class RK4WrongHalf extends O.MethodStrategy {
  constructor() { super('rk4_wrong_half', 'РК4 (h замість h/2)', 4, '#000'); }
  step(f, x, y, h) {
    const k1 = f(x, y), k2 = f(x + h / 2, y + h * k1), k3 = f(x + h / 2, y + h * k2), k4 = f(x + h, y + h * k3);
    return { y: y + (h / 6) * (k1 + 2 * k2 + 2 * k3 + k4), stages: [] };
  }
}
class RK4WrongWeights extends O.MethodStrategy {
  constructor() { super('rk4_wrong_w', 'РК4 (хибні ваги)', 4, '#000'); }
  step(f, x, y, h) {
    const k1 = f(x, y), k2 = f(x + h / 2, y + h / 2 * k1), k3 = f(x + h / 2, y + h / 2 * k2), k4 = f(x + h, y + h * k3);
    return { y: y + (h / 6) * (k1 + k2 + k3 + k4), stages: [] };
  }
}
O.MethodRegistry.register(new RK4WrongHalf()); O.MethodRegistry.register(new RK4WrongWeights());
const buggy = { half: O.orderRatios(V, 'rk4_wrong_half'), weights: O.orderRatios(V, 'rk4_wrong_w') };

fs.writeFileSync(path.join(__dirname, 'results', 'results.json'),
  JSON.stringify({ node: process.version, rows, order, control, stiff, lv: lvStats, subst, buggy }, null, 1));

const NAMES = { euler: 'Ейлер', heun: 'Хойн', rk4: 'РК4' };
console.log(' n   метод    max|e|      |e(b)|     час, мс');
rows.forEach(r => console.log(`${String(r.n).padStart(2)}  ${NAMES[r.method].padEnd(6)} ${r.max.toExponential(3).padStart(10)} ${r.end.toExponential(3).padStart(10)}  ${r.time_ms.toFixed(5)}`));
for (const m of IDS) {
  console.log(`${NAMES[m]}: e(h)/e(h/2) = ${order[m].max.ratios.map(v => v.toFixed(3)).join(', ')}; ` +
              `n = 40→160: ${order[m].fine.ratios.map(v => v.toFixed(3)).join(', ')}; y′ = y: ${control[m].map(v => v.toFixed(3)).join(', ')}`);
}
stiff.forEach(s => console.log(`stiff n = ${s.n}: 1 + hλ = ${s.growth}, y(1) = ${s.ys[s.n]}`));
console.log('LV', lvStats.xMin.toFixed(3), lvStats.xMax.toFixed(3), lvStats.yMin.toFixed(3), lvStats.yMax.toFixed(3), 'drift', lvStats.invDrift.toExponential(2));
console.log('substitution max residual', subst);
