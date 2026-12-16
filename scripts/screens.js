/**
 * screens.js — знімки графіків і інтерфейсу для звіту (headless Chromium) → results/*.png
 * Запуск: node scripts/screens.js
 */
'use strict';
const path = require('path');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'results');
const url = q => 'file://' + path.join(ROOT, 'index.html') + '?static&' + q;

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1300, height: 1000 }, deviceScaleFactor: 2 });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const shot = async (q, file, sel = '#main', fn) => {
    await page.goto(url(q));
    if (fn) await page.evaluate(fn);
    await page.locator(sel).screenshot({ path: path.join(OUT, file) });
  };
  for (const n of [5, 10, 20]) {
    await shot(`n=${n}&mode=sol`, `sol_n${n}.png`);
    await shot(`n=${n}&mode=err`, `err_n${n}.png`);
  }
  await shot('mode=stiff', 'stiff.png', '#views');
  await shot('mode=lv', 'lv.png', '#views');
  // покрокова анімація: РК4 (k₁…k₄) і Хойн
  await shot('n=5&mode=sol', 'anim_rk4_step1.png', '#main', () => App.setFrame(0));
  await shot('n=5&mode=sol', 'anim_rk4_step3.png', '#main', () => App.setFrame(2));
  await shot('n=5&mode=sol&focus=heun', 'anim_heun_step3.png', '#main', () => App.setFrame(2));
  await shot('mode=stiff', 'anim_stiff_half.png', '#views', () => App.setFrame(10));
  await shot('mode=lv', 'anim_lv_part.png', '#views', () => App.setFrame(400));
  // інтерфейс
  await page.setViewportSize({ width: 1300, height: 900 });
  await page.goto(url('n=10&mode=sol'));
  await page.evaluate(() => App.setFrame(4));
  await page.screenshot({ path: path.join(OUT, 'app_sol.png'), clip: { x: 0, y: 0, width: 1300, height: 900 } });
  await page.goto(url('n=5&mode=sol'));
  await page.locator('#six').screenshot({ path: path.join(OUT, 'app_six.png') });
  console.log('errors:', errors);
  await browser.close();
})();
