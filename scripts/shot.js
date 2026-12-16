// Швидка перевірка: відкрити сторінку в headless Chromium, зібрати помилки консолі, зробити знімок
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1400, height: 1500 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text()));
  await p.goto('file://' + path.resolve(__dirname, '..', 'index.html') + (process.argv[3] || ''));
  await p.waitForTimeout(800);
  await p.screenshot({ path: process.argv[2] || 'shot.png', fullPage: true });
  console.log('errors:', errs); await b.close();
})();
