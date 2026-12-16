// Модульні тести розбору виразів (node:test).
const test = require('node:test');
const assert = require('node:assert/strict');
const { compile } = require('../js/expr.js');

test('В-01 арифметика і пріоритети', () => {
  assert.equal(compile('1 + 2*3')(0, 0), 7);
  assert.equal(compile('(1 + 2)*3')(0, 0), 9);
  assert.equal(compile('2^3^2')(0, 0), 512);              // правоасоціативний
  assert.equal(compile('-2^2')(0, 0), -4);
  assert.equal(compile('2**3')(0, 0), 8);
});

test('В-02 змінні, функції, константи', () => {
  const f = compile('-x/y');
  assert.equal(f(1, 2), -0.5);
  assert.ok(Math.abs(compile('sqrt(4 - x^2)', ['x'])(1) - Math.sqrt(3)) < 1e-15);
  assert.ok(Math.abs(compile('exp(-20*x)', ['x'])(0.1) - Math.exp(-2)) < 1e-15);
  assert.ok(Math.abs(compile('sin(pi/2) + ln(e)')(0, 0) - 2) < 1e-15);
  assert.equal(compile('2·x − 1', ['x'])(3), 5);           // символи · і −
  assert.equal(compile('1,5*x', ['x'])(2), 3);             // десяткова кома
});

test('В-03 помилки введення', () => {
  for (const bad of ['', '1 +', '(1 + 2', 'foo(1)', 'z + 1', '2 $ 3', '1 2']) {
    assert.throws(() => compile(bad), SyntaxError, bad);
  }
});

test('В-04 немає доступу до глобальних об\'єктів (без eval)', () => {
  assert.throws(() => compile('constructor'), SyntaxError);
  assert.throws(() => compile('process'), SyntaxError);
  assert.throws(() => compile('toString'), SyntaxError);
  assert.throws(() => compile('constructor(1)'), SyntaxError);
});
