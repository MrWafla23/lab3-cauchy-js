/**
 * ode.js — чисельні методи розв'язання задачі Коші y' = f(x, y), y(x0) = y0.
 *
 * Патерн Strategy: кожен метод — окремий клас-стратегія з однаковим
 * інтерфейсом step(f, x, y, h) → {y, stages}. Розв'язувач (Solver) і
 * інтерфейс працюють лише з цим інтерфейсом, тому новий метод додається
 * одним викликом MethodRegistry.register(new MyMethod()) без змін UI.
 *
 * Варіант 23 (Подзивалов Р. О.): y' = −x/y, y(0) = 2, x ∈ [0; 1,5],
 * точний розв'язок y = √(4 − x²).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Ode = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

  // ------------------------------------------------------------ Strategy
  /** Абстрактна стратегія однокрокового методу. */
  class MethodStrategy {
    constructor(id, name, order, color) { this.id = id; this.name = name; this.order = order; this.color = color; }
    /** Один крок: повертає {y: y_{i+1}, stages: [{x, y, k, label}]} — проміжні точки для анімації. */
    step() { throw new Error('step() має бути реалізовано у стратегії'); }
  }

  /** Явний метод Ейлера: y_{i+1} = y_i + h·f(x_i, y_i). Порядок 1. */
  class EulerMethod extends MethodStrategy {
    constructor() { super('euler', 'Ейлер', 1, '#d62728'); }
    step(f, x, y, h) {
      const k1 = f(x, y);
      return { y: y + h * k1, stages: [{ x, y, k: k1, label: 'k₁' }] };
    }
  }

  /** Модифікований метод Ейлера (Хойна): предиктор Ейлера + середнє нахилів. Порядок 2. */
  class HeunMethod extends MethodStrategy {
    constructor() { super('heun', 'Хойн', 2, '#ff7f0e'); }
    step(f, x, y, h) {
      const k1 = f(x, y);
      const yp = y + h * k1;                       // предиктор
      const k2 = f(x + h, yp);
      return { y: y + (h / 2) * (k1 + k2),
               stages: [{ x, y, k: k1, label: 'k₁' }, { x: x + h, y: yp, k: k2, label: 'k₂' }] };
    }
  }

  /** Класичний метод Рунге–Кутта 4-го порядку. */
  class RK4Method extends MethodStrategy {
    constructor() { super('rk4', 'РК4', 4, '#2ca02c'); }
    step(f, x, y, h) {
      const k1 = f(x, y);
      const y2 = y + (h / 2) * k1, k2 = f(x + h / 2, y2);
      const y3 = y + (h / 2) * k2, k3 = f(x + h / 2, y3);
      const y4 = y + h * k3, k4 = f(x + h, y4);
      return { y: y + (h / 6) * (k1 + 2 * k2 + 2 * k3 + k4),
               stages: [{ x, y, k: k1, label: 'k₁' }, { x: x + h / 2, y: y2, k: k2, label: 'k₂' },
                        { x: x + h / 2, y: y3, k: k3, label: 'k₃' }, { x: x + h, y: y4, k: k4, label: 'k₄' }] };
    }
  }

  /** Реєстр стратегій: UI будує перемикачі методів з цього списку. */
  const MethodRegistry = {
    methods: new Map(),
    register(m) {
      if (!(m instanceof MethodStrategy)) throw new TypeError('Метод має наслідувати MethodStrategy');
      this.methods.set(m.id, m); return m;
    },
    get(id) { const m = this.methods.get(id); if (!m) throw new RangeError(`Невідомий метод ${id}`); return m; },
    list() { return [...this.methods.values()]; },
  };
  [new EulerMethod(), new HeunMethod(), new RK4Method()].forEach(m => MethodRegistry.register(m));

  // -------------------------------------------------------------- Solver
  /** Контекст стратегії: розв'язує задачу Коші n кроками обраним методом. */
  class Solver {
    constructor(strategy) { this.setStrategy(strategy); }
    setStrategy(s) { this.strategy = typeof s === 'string' ? MethodRegistry.get(s) : s; return this; }

    solve({ f, x0, y0, xEnd, n }) {
      validate(x0, y0, xEnd, n);
      const t0 = now();
      const h = (xEnd - x0) / n;
      const xs = [x0], ys = [y0], stages = [];
      let y = y0, overflow = false;
      for (let i = 0; i < n; i++) {
        const x = x0 + i * h;
        const r = this.strategy.step(f, x, y, h);
        y = r.y;
        xs.push(x0 + (i + 1) * h); ys.push(y); stages.push(r.stages);
        if (!Number.isFinite(y)) { overflow = true; }
      }
      return { method: this.strategy.id, name: this.strategy.name, order: this.strategy.order,
               h, xs, ys, stages, overflow, time: now() - t0 };
    }
  }

  function validate(x0, y0, xEnd, n) {
    if (![x0, y0, xEnd].every(Number.isFinite)) throw new RangeError('x₀, y₀ і кінець відрізка мають бути числами');
    if (!(xEnd > x0)) throw new RangeError('Кінець відрізка має бути більшим за x₀');
    if (!Number.isInteger(n) || n < 1 || n > 1e6) throw new RangeError('Кількість кроків n — ціле від 1 до 10⁶');
  }

  /** Середній час одного розв'язання (мс): повторюємо, доки не набереться minMs (таймер браузера грубий). */
  function timeSolve(solver, problem, minMs = 5) {
    let reps = 0; const t0 = now();
    do { solver.solve(problem); reps++; } while (now() - t0 < minMs && reps < 1e6);
    return (now() - t0) / reps;
  }

  // ------------------------------------------------------------- аналіз
  /** Похибки |y(xᵢ) − yᵢ|, максимальна похибка і похибка в кінцевій точці. */
  function errors(sol, exact) {
    const e = sol.xs.map((x, i) => Math.abs(exact(x) - sol.ys[i]));
    return { e, max: Math.max(...e), end: e[e.length - 1] };
  }

  /** Відношення похибок e(h)/e(h/2) для послідовності n, 2n, 4n і оцінка порядку p = log₂(ratio). */
  function orderRatios(problem, methodId, ns = [5, 10, 20], kind = 'max') {
    const solver = new Solver(methodId);
    const errs = ns.map(n => errors(solver.solve({ ...problem, n }), problem.exact)[kind]);
    const ratios = errs.slice(1).map((e, i) => errs[i] / e);
    return { errs, ratios, orders: ratios.map(r => Math.log2(r)) };
  }

  // --------------------------------------------------------------- задачі
  /** Задача варіанта 23. */
  const VARIANT = {
    id: 23, fText: '-x/y', exactText: 'sqrt(4 - x^2)',
    f: (x, y) => -x / y, exact: x => Math.sqrt(4 - x * x), x0: 0, y0: 2, xEnd: 1.5,
  };
  /** Тест стійкості: y' = −20y, y(0) = 1, x ∈ [0; 1], y = e^(−20x). */
  const STIFF = {
    fText: '-20*y', exactText: 'exp(-20*x)',
    f: (x, y) => -20 * y, exact: x => Math.exp(-20 * x), x0: 0, y0: 1, xEnd: 1, lambda: -20,
  };

  /** Множник стійкості явного Ейлера для y' = λy: y_{i+1} = (1 + hλ)·y_i. */
  function eulerGrowth(lambda, h) { return 1 + h * lambda; }

  // ---------------------------------------------- система ОДУ (бонус)
  /** РК4 для системи Y' = F(t, Y) (вектори — масиви). */
  function rk4System(F, t0, Y0, tEnd, n) {
    const h = (tEnd - t0) / n;
    const add = (a, b, s) => a.map((v, i) => v + s * b[i]);
    const ts = [t0], Ys = [Y0.slice()];
    let Y = Y0.slice();
    for (let i = 0; i < n; i++) {
      const t = t0 + i * h;
      const k1 = F(t, Y), k2 = F(t + h / 2, add(Y, k1, h / 2));
      const k3 = F(t + h / 2, add(Y, k2, h / 2)), k4 = F(t + h, add(Y, k3, h));
      Y = Y.map((v, j) => v + (h / 6) * (k1[j] + 2 * k2[j] + 2 * k3[j] + k4[j]));
      ts.push(t0 + (i + 1) * h); Ys.push(Y.slice());
    }
    return { ts, Ys };
  }

  /** «Хижак–жертва» (Лотки–Вольтерри): x' = αx − βxy, y' = δxy − γy. */
  const LOTKA = { alpha: 1.0, beta: 0.1, delta: 0.075, gamma: 1.5, x0: 10, y0: 5, tEnd: 30, n: 3000 };
  function lotkaVolterra(p = LOTKA) {
    const F = (t, [x, y]) => [p.alpha * x - p.beta * x * y, p.delta * x * y - p.gamma * y];
    return rk4System(F, 0, [p.x0, p.y0], p.tEnd, p.n);
  }
  /** Перший інтеграл V = δx − γ ln x + βy − α ln y (має зберігатися). */
  function lotkaInvariant([x, y], p = LOTKA) {
    return p.delta * x - p.gamma * Math.log(x) + p.beta * y - p.alpha * Math.log(y);
  }

  // ------------------------------------------------------------- експорт
  /** CSV: x; точний y; для кожного методу — yᵢ і похибка. Роздільник «;», десяткова крапка. */
  function toCSV(solutions, exact) {
    const head = ['i', 'x'].concat(exact ? ['y_exact'] : [])
      .concat(solutions.flatMap(s => [`y_${s.method}`].concat(exact ? [`err_${s.method}`] : [])));
    const rows = solutions[0].xs.map((x, i) => [i, x].concat(exact ? [exact(x)] : [])
      .concat(solutions.flatMap(s => [s.ys[i]].concat(exact ? [Math.abs(exact(x) - s.ys[i])] : [])))
      .map(v => (typeof v === 'number' ? String(+v.toPrecision(15)) : v)));
    return [head].concat(rows).map(r => r.join(';')).join('\n');
  }

  return { MethodStrategy, EulerMethod, HeunMethod, RK4Method, MethodRegistry, Solver,
           errors, orderRatios, timeSolve, VARIANT, STIFF, eulerGrowth, rk4System, LOTKA, lotkaVolterra,
           lotkaInvariant, toCSV };
});
