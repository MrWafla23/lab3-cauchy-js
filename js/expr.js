/**
 * expr.js — безпечний розбір математичних виразів (без eval / new Function).
 * Граматика (рекурсивний спуск):
 *   expr   := term (('+' | '-') term)*
 *   term   := unary (('*' | '/') unary)*
 *   unary  := ('-' | '+') unary | power
 *   power  := call ('^' unary)?            (правоасоціативний степінь)
 *   call   := NAME '(' expr (',' expr)* ')' | NAME | NUMBER | '(' expr ')'
 * Змінні: x, y (а також будь-які імена з переданого списку), константи pi, e.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Expr = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const FUNCS = {
    sin: Math.sin, cos: Math.cos, tan: Math.tan, tg: Math.tan, ctg: v => 1 / Math.tan(v),
    asin: Math.asin, acos: Math.acos, atan: Math.atan, arctg: Math.atan,
    sinh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh,
    exp: Math.exp, ln: Math.log, log: Math.log, log10: Math.log10, lg: Math.log10,
    sqrt: Math.sqrt, abs: Math.abs, sign: Math.sign, pow: Math.pow, min: Math.min, max: Math.max,
  };
  const CONSTS = { pi: Math.PI, e: Math.E };

  const own = (obj, key) => (Object.prototype.hasOwnProperty.call(obj, key) ? obj[key] : undefined);

  function tokenize(src) {
    const re = /\s*(?:(\d+(?:[.,]\d*)?(?:[eE][+-]?\d+)?|\.\d+)|([A-Za-z_][A-Za-z_0-9]*)|(\*\*|[-+*/^(),]))/y;
    const out = [];
    let pos = 0;
    const s = String(src).replace(/·/g, '*').replace(/−/g, '-');
    while (pos < s.length) {
      if (/^\s*$/.test(s.slice(pos))) break;
      re.lastIndex = pos;
      const m = re.exec(s);
      if (!m) throw new SyntaxError(`Невідомий символ «${s.slice(pos).trim()[0]}» у позиції ${pos + 1}`);
      if (m[1] !== undefined) out.push({ t: 'num', v: Number(m[1].replace(',', '.')) });
      else if (m[2] !== undefined) out.push({ t: 'name', v: m[2] });
      else out.push({ t: 'op', v: m[3] === '**' ? '^' : m[3] });
      pos = re.lastIndex;
    }
    return out;
  }

  /**
   * Компілює вираз у функцію від змінних vars (за замовчуванням ['x', 'y']).
   * Повертає функцію (x, y, ...) => number.
   */
  function compile(src, vars = ['x', 'y']) {
    const tk = tokenize(src);
    if (!tk.length) throw new SyntaxError('Порожній вираз');
    let i = 0;
    const peek = () => tk[i];
    const isOp = v => tk[i] && tk[i].t === 'op' && tk[i].v === v;
    const expect = v => { if (!isOp(v)) throw new SyntaxError(`Очікується «${v}»`); i++; };

    function expr() {
      let node = term();
      while (isOp('+') || isOp('-')) {
        const op = tk[i++].v, a = node, b = term();
        node = op === '+' ? env => a(env) + b(env) : env => a(env) - b(env);
      }
      return node;
    }
    function term() {
      let node = unary();
      while (isOp('*') || isOp('/')) {
        const op = tk[i++].v, a = node, b = unary();
        node = op === '*' ? env => a(env) * b(env) : env => a(env) / b(env);
      }
      return node;
    }
    function unary() {
      if (isOp('-')) { i++; const a = unary(); return env => -a(env); }
      if (isOp('+')) { i++; return unary(); }
      return power();
    }
    function power() {
      const base = call();
      if (isOp('^')) { i++; const ex = unary(); return env => Math.pow(base(env), ex(env)); }
      return base;
    }
    function call() {
      const t = peek();
      if (!t) throw new SyntaxError('Неочікуваний кінець виразу');
      if (t.t === 'num') { i++; const v = t.v; return () => v; }
      if (isOp('(')) { i++; const e = expr(); expect(')'); return e; }
      if (t.t === 'name') {
        i++;
        const name = t.v;
        if (isOp('(')) {
          // лише власні властивості: інакше «constructor», «toString» тощо бралися б з прототипу Object
          const fn = own(FUNCS, name.toLowerCase());
          if (!fn) throw new SyntaxError(`Невідома функція «${name}»`);
          i++;
          const args = [expr()];
          while (isOp(',')) { i++; args.push(expr()); }
          expect(')');
          return env => fn(...args.map(a => a(env)));
        }
        const k = vars.indexOf(name);
        if (k >= 0) return env => env[k];
        const c = own(CONSTS, name.toLowerCase());
        if (c !== undefined) return () => c;
        throw new SyntaxError(`Невідома змінна «${name}»`);
      }
      throw new SyntaxError(`Неочікуваний символ «${t.v}»`);
    }

    const root = expr();
    if (i < tk.length) throw new SyntaxError(`Зайвий символ «${tk[i].v}»`);
    const f = (...args) => root(args);
    f.source = String(src);
    return f;
  }

  return { compile, tokenize, FUNCS, CONSTS };
});
