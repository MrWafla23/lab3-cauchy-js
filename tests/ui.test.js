// Інтеграційні UI-тести в headless-браузері (Playwright + node:test).
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { chromium } = require('playwright');

const URL = 'file://' + path.resolve(__dirname, '..', 'index.html');
let browser, page, errors;

test.before(async () => {
  browser = await chromium.launch();
  page = await browser.newPage({ viewport: { width: 1300, height: 1000 }, acceptDownloads: true });
  errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(URL);
});
test.after(async () => { await browser.close(); });

test('UI-01 сторінка без помилок, таблиця для трьох методів', async () => {
  assert.equal(await page.locator('#results tr').count(), 4);
  assert.deepEqual(errors, []);
});

test('UI-02 перемикачі методів побудовано з реєстру стратегій', async () => {
  assert.equal(await page.locator('#methods input').count(), 3);
  await page.uncheck('#methods input[data-m="euler"]');
  assert.equal(await page.locator('#results tr').count(), 3);
  await page.check('#methods input[data-m="euler"]');
});

test('UI-03 перемикання n = 5/10/20 кнопками і клавішами', async () => {
  await page.click('#seg-n button[data-n="20"]');
  assert.equal(await page.evaluate(() => App.state.n), 20);
  await page.keyboard.press('2');
  assert.equal(await page.evaluate(() => App.state.sols.rk4.xs.length), 11);
});

test('UI-04 анімація просувається, автомасштаб охоплює видимі дані', async () => {
  await page.click('#seg-mode button[data-mode="sol"]');
  await page.waitForTimeout(600);
  const r = await page.evaluate(() => {
    App.setFrame(1);
    const b = App.state.bounds, ys = App.state.lastScene.series.flatMap(s => s.y);
    return { ok: b.yMin <= Math.min(...ys) && b.yMax >= Math.max(...ys), note: App.state.lastScene.note.length };
  });
  assert.ok(r.ok);
  assert.equal(r.note, 6);                        // заголовок + k₁…k₄ + yᵢ₊₁ для РК4
});

test('UI-05 тест стійкості: автомасштаб охоплює «вибух» до −243', async () => {
  await page.click('#seg-mode button[data-mode="stiff"]');
  await page.evaluate(() => App.setFrame(App.animLength()));
  const b = await page.evaluate(() => App.state.bounds);
  assert.ok(b.yMin < -243 && b.yMax > 81);
  assert.match(await page.textContent('#results'), /-243/);
});

test('UI-06 власна задача: введення функції та точного розв\'язку', async () => {
  await page.click('#seg-mode button[data-mode="sol"]');
  await page.fill('#f', 'y'); await page.fill('#exact', 'exp(x)');
  await page.fill('#x0', '0'); await page.fill('#y0', '1'); await page.fill('#xend', '1'); await page.fill('#nin', '10');
  await page.click('#apply');
  const yb = await page.evaluate(() => App.state.sols.rk4.ys.at(-1));
  assert.ok(Math.abs(yb - Math.E) < 1e-5);
  await page.fill('#f', 'y +* 2'); await page.click('#apply');
  assert.match(await page.textContent('#msg'), /Помилка/);
  await page.click('#variant');
  assert.equal(await page.evaluate(() => App.state.problem.fText), '-x/y');
});

test('UI-07 експорт CSV', async () => {
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#csv')]);
  assert.match(dl.suggestedFilename(), /\.csv$/);
  const csv = await page.evaluate(() => App.state.lastCSV);
  assert.match(csv.split('\n')[0], /^i;x;y_exact;y_euler/);
});

test('UI-08 хижак–жертва: дві панелі, 6 міні-графіків, таблиця порядку', async () => {
  await page.click('#seg-mode button[data-mode="lv"]');
  assert.ok(await page.locator('#main2').isVisible());
  const n = await page.evaluate(() => [...document.querySelectorAll('.minis canvas')].filter(c => c.width > 0).length);
  assert.equal(n, 6);
  assert.equal(await page.locator('#order tr').count(), 4);
  assert.deepEqual(errors, []);
});
