// Модульні тести автомасштабування (node:test).
const test = require('node:test');
const assert = require('node:assert/strict');
const Sc = require('../js/scale.js');

test('М-01 межі охоплюють усі точки з відступом', () => {
  const b = Sc.computeBounds([{ x: [1, 2, 3], y: [5, -1, 2] }, { x: [4], y: [10] }], { padX: 0.1, padY: 0.1 });
  assert.ok(b.xMin < 1 && b.xMax > 4 && b.yMin < -1 && b.yMax > 10);
  assert.ok(Math.abs(b.xMin - 0.7) < 1e-12 && Math.abs(b.yMax - 11.1) < 1e-12);
});

test('М-02 логарифмічна вісь: лише додатні значення, межі у степенях', () => {
  const b = Sc.computeBounds([{ x: [0, 100], y: [1e-10, 0, 1e3] }], { logY: true, padY: 0 });
  assert.ok(Math.abs(Math.log10(b.yMin) + 10) < 1e-9 && Math.abs(Math.log10(b.yMax) - 3) < 1e-9);
});

test('М-03 ігнорування NaN/Infinity і порожніх даних', () => {
  const b = Sc.computeBounds([{ x: [0, 1], y: [NaN, Infinity] }]);
  assert.ok(Number.isFinite(b.yMin) && Number.isFinite(b.yMax) && b.yMax > b.yMin);
});

test('М-04 стала функція не дає нульового розмаху', () => {
  const b = Sc.computeBounds([{ x: [1, 2], y: [3, 3] }]);
  assert.ok(b.yMax > 3 && b.yMin < 3);
});

test('М-05 плавне наближення меж', () => {
  const a = { xMin: 0, xMax: 10, yMin: 0, yMax: 10, logY: false };
  const t = { xMin: 0, xMax: 20, yMin: -10, yMax: 10, logY: false };
  const h = Sc.approach(a, t, 0.5);
  assert.equal(h.xMax, 15); assert.equal(h.yMin, -5);
  assert.deepEqual(Sc.approach(a, t, 1), t);
});

test('М-06 поділки', () => {
  assert.deepEqual(Sc.niceTicks(0, 253, 6, true), [0, 50, 100, 150, 200, 250]);
  assert.equal(Sc.logTicks(1e-11, 1e4, 8).length <= 8, true);
});
