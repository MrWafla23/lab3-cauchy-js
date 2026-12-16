// Модульні тести чисельних методів (node:test). Еталон — точний розв'язок варіанта.
const test = require('node:test');
const assert = require('node:assert/strict');
const O = require('../js/ode.js');

const V = O.VARIANT;
const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || ''} ${a} ≠ ${b} (tol ${tol})`);

test('Т-01 точний розв\'язок задовольняє рівняння і початкову умову (підстановка)', () => {
  close(V.exact(0), 2, 1e-15);
  // y = √(4 − x²), y' = −x/√(4 − x²) = −x/y: перевірка центральною різницею
  for (const x of [0.1, 0.5, 1, 1.4]) {
    const d = 1e-6, dy = (V.exact(x + d) - V.exact(x - d)) / (2 * d);
    close(dy, V.f(x, V.exact(x)), 1e-8, `x = ${x}`);
  }
});

test('Т-02 Ейлер: ручний розрахунок першого кроку (n = 5, h = 0,3)', () => {
  const r = new O.Solver('euler').solve({ ...V, n: 5 });
  close(r.ys[1], 2, 1e-15);                      // f(0, 2) = 0
  close(r.ys[2], 2 + 0.3 * (-0.3 / 2), 1e-15);   // y₂ = 2 − 0,045 = 1,955
});

test('Т-03 Хойн: ручний розрахунок першого кроку', () => {
  // k1 = 0, yp = 2, k2 = −0,3/2 = −0,15, y1 = 2 + 0,15·(0 − 0,15) = 1,9775
  const r = new O.Solver('heun').solve({ ...V, n: 5 });
  close(r.ys[1], 1.9775, 1e-15);
});

test('Т-04 РК4: ручний розрахунок першого кроку', () => {
  const h = 0.3, f = V.f;
  const k1 = f(0, 2), k2 = f(h / 2, 2 + h / 2 * k1), k3 = f(h / 2, 2 + h / 2 * k2), k4 = f(h, 2 + h * k3);
  const r = new O.Solver('rk4').solve({ ...V, n: 5 });
  close(r.ys[1], 2 + h / 6 * (k1 + 2 * k2 + 2 * k3 + k4), 1e-15);
  close(r.ys[1], V.exact(0.3), 1e-6);
  assert.equal(r.stages[0].length, 4);           // k₁…k₄ для анімації
});

test('Т-05 збіжність: похибка зменшується при збільшенні n', () => {
  for (const m of ['euler', 'heun', 'rk4']) {
    const e = [5, 10, 20].map(n => O.errors(new O.Solver(m).solve({ ...V, n }), V.exact).max);
    assert.ok(e[0] > e[1] && e[1] > e[2], m);
  }
});

test('Т-06 порядок точності Ейлера: e(h)/e(h/2) ≈ 2', () => {
  const { ratios } = O.orderRatios(V, 'euler');
  ratios.forEach(r => assert.ok(r > 1.7 && r < 2.3, r));
});

test('Т-07 порядок точності РК4: e(h)/e(h/2) ≈ 16 (обов\'язковий тест)', () => {
  const { ratios } = O.orderRatios(V, 'rk4');
  assert.ok(ratios[1] > 13 && ratios[1] < 19, ratios);
  const fine = O.orderRatios(V, 'rk4', [40, 80, 160]).ratios;
  fine.forEach(r => close(r, 16, 0.5));
});

test('Т-08 Хойн: на контрольному рівнянні y′ = y відношення ≈ 4', () => {
  const P = { f: (x, y) => y, exact: Math.exp, x0: 0, y0: 1, xEnd: 1 };
  const { ratios } = O.orderRatios(P, 'heun', [20, 40, 80]);
  ratios.forEach(r => close(r, 4, 0.15));
});

test('Т-08a Хойн на варіанті 23: головний член похибки зникає, відношення → 8', () => {
  const { ratios } = O.orderRatios(V, 'heun', [40, 80, 160]);
  ratios.forEach(r => close(r, 8, 0.2));
});

test('Т-09 тест порядку виявляє помилки в РК4', () => {
  // типова помилка: крок h замість h/2 у k₂, k₃ → лише 1-й порядок
  class RK4WrongHalf extends O.MethodStrategy {
    constructor() { super('rk4_wrong_half', 'РК4 (h замість h/2)', 4, '#000'); }
    step(f, x, y, h) {
      const k1 = f(x, y), k2 = f(x + h / 2, y + h * k1), k3 = f(x + h / 2, y + h * k2), k4 = f(x + h, y + h * k3);
      return { y: y + (h / 6) * (k1 + 2 * k2 + 2 * k3 + k4), stages: [] };
    }
  }
  // хибні вагові коефіцієнти (1, 1, 1, 1)/6 → метод не збігається
  class RK4WrongWeights extends O.MethodStrategy {
    constructor() { super('rk4_wrong_w', 'РК4 (хибні ваги)', 4, '#000'); }
    step(f, x, y, h) {
      const k1 = f(x, y), k2 = f(x + h / 2, y + h / 2 * k1), k3 = f(x + h / 2, y + h / 2 * k2), k4 = f(x + h, y + h * k3);
      return { y: y + (h / 6) * (k1 + k2 + k3 + k4), stages: [] };
    }
  }
  O.MethodRegistry.register(new RK4WrongHalf()); O.MethodRegistry.register(new RK4WrongWeights());
  try {
    const half = O.orderRatios(V, 'rk4_wrong_half').ratios, w = O.orderRatios(V, 'rk4_wrong_w').ratios;
    assert.ok(half.every(r => r < 3), `h замість h/2: ${half}`);
    assert.ok(w.every(r => r < 1.5), `хибні ваги: ${w}`);
  } finally {
    O.MethodRegistry.methods.delete('rk4_wrong_half'); O.MethodRegistry.methods.delete('rk4_wrong_w');
  }
});

test('Т-10 стійкість Ейлера для y′ = −20y: n = 5 — вибух, n = 10 — осциляції, n = 20 — коректно', () => {
  const s = new O.Solver('euler');
  const r5 = s.solve({ ...O.STIFF, n: 5 }), r10 = s.solve({ ...O.STIFF, n: 10 }), r20 = s.solve({ ...O.STIFF, n: 20 });
  assert.deepEqual(r5.ys.map(v => Math.round(v)), [1, -3, 9, -27, 81, -243]);     // (1 + hλ)ⁱ = (−3)ⁱ
  assert.deepEqual(r10.ys.map(v => Math.round(v)), [1, -1, 1, -1, 1, -1, 1, -1, 1, -1, 1]);
  assert.ok(r20.ys.slice(1).every(v => v === 0));                                // 1 + hλ = 0
  assert.equal(O.eulerGrowth(-20, 0.2), -3); assert.equal(O.eulerGrowth(-20, 0.1), -1); assert.equal(O.eulerGrowth(-20, 0.05), 0);
});

test('Т-11 Strategy: новий метод додається без зміни Solver', () => {
  class Midpoint extends O.MethodStrategy {
    constructor() { super('midpoint', 'Середня точка', 2, '#888'); }
    step(f, x, y, h) { const k1 = f(x, y), k2 = f(x + h / 2, y + h / 2 * k1); return { y: y + h * k2, stages: [] }; }
  }
  O.MethodRegistry.register(new Midpoint());
  try {
    assert.ok(O.MethodRegistry.list().some(m => m.id === 'midpoint'));
    const { ratios } = O.orderRatios({ f: (x, y) => y, exact: Math.exp, x0: 0, y0: 1, xEnd: 1 }, 'midpoint', [20, 40, 80]);
    ratios.forEach(r => close(r, 4, 0.2));
    assert.throws(() => O.MethodRegistry.register({ id: 'x' }), TypeError);
    assert.throws(() => new O.MethodStrategy('a', 'b', 1).step(), Error);
  } finally { O.MethodRegistry.methods.delete('midpoint'); }
});

test('Т-12 перевірка вхідних даних', () => {
  const s = new O.Solver('rk4');
  assert.throws(() => s.solve({ ...V, n: 0 }), RangeError);
  assert.throws(() => s.solve({ ...V, n: 2.5 }), RangeError);
  assert.throws(() => s.solve({ ...V, xEnd: 0 }), RangeError);
  assert.throws(() => s.solve({ ...V, y0: NaN, n: 5 }), RangeError);
  assert.throws(() => O.MethodRegistry.get('nope'), RangeError);
});

test('Т-13 переповнення позначається прапорцем overflow', () => {
  const r = new O.Solver('euler').solve({ f: (x, y) => Math.exp(y), x0: 0, y0: 1, xEnd: 5, n: 5 });
  assert.equal(r.overflow, true);
});

test('Т-14 експорт CSV', () => {
  const sols = ['euler', 'rk4'].map(m => new O.Solver(m).solve({ ...V, n: 5 }));
  const lines = O.toCSV(sols, V.exact).split('\n');
  assert.equal(lines.length, 7);
  assert.equal(lines[0], 'i;x;y_exact;y_euler;err_euler;y_rk4;err_rk4');
  const last = lines[6].split(';').map(Number);
  close(last[1], 1.5, 1e-12); close(last[2], Math.sqrt(1.75), 1e-12);
  assert.equal(O.toCSV(sols, null).split('\n')[0], 'i;x;y_euler;y_rk4');
});

test('Т-15 бонус: Лотки–Вольтерри (РК4) зберігає інваріант і дає замкнену траєкторію', () => {
  const lv = O.lotkaVolterra();
  const V0 = O.lotkaInvariant(lv.Ys[0]);
  lv.Ys.forEach(Y => close(O.lotkaInvariant(Y), V0, 1e-6));
  assert.ok(lv.Ys.every(([x, y]) => x > 0 && y > 0));
  // РК4 для системи на скалярній задачі y′ = −y дає ту саму точність, що й скалярний РК4
  const r = O.rk4System((t, [y]) => [-y], 0, [1], 1, 10);
  close(r.Ys[10][0], Math.exp(-1), 1e-6);
});
