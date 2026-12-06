const { chromium } = require('playwright');

(async () => {
  const url = process.argv[2];
  const outBase = process.argv[3];
  const width = parseInt(process.argv[4] || '390', 10);
  const b = await chromium.launch({ args: ['--no-sandbox'] });
  const c = await b.newContext({ viewport: { width, height: 844 }, isMobile: width < 600, hasTouch: width < 600, deviceScaleFactor: 2, locale: 'ko-KR' });
  const p = await c.newPage();
  p.on('pageerror', (e) => console.log('pageerror:', e.message));
  await p.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await p.waitForTimeout(6000);
  const info = await p.evaluate(() => {
    const img = document.querySelector('.rmdt-hero-img');
    const en = document.querySelector('.rmdt-snack-en');
    const r = img && img.getBoundingClientRect();
    return {
      article: !!document.getElementById('rmdt-root'),
      heroChildren: [...document.querySelectorAll('.rmdt-hero > *')].map((el) => el.className),
      imageLoaded: img ? img.complete && img.naturalWidth > 0 : null,
      imageNatural: img ? img.naturalWidth + 'x' + img.naturalHeight : null,
      imageBox: r ? Math.round(r.width) + 'x' + Math.round(r.height) : null,
      imageTop: r ? Math.round(r.top + window.scrollY) : null,
      snackEnLines: en ? en.textContent.split('\n').length : null,
      snackWhiteSpace: en ? getComputedStyle(en).whiteSpace : null,
      pick: document.querySelector('.rmdt-pick-label') ? document.querySelector('.rmdt-pick-label').textContent : null,
      step1Top: Math.round((document.querySelector('.rmdt-card[data-step="1"]') || { getBoundingClientRect: () => ({ top: -1 }) }).getBoundingClientRect().top + window.scrollY),
      docH: document.documentElement.scrollHeight
    };
  });
  console.log(JSON.stringify(info, null, 1));
  await p.screenshot({ path: outBase + '-full.png', fullPage: true });
  await p.screenshot({ path: outBase + '-top.png', clip: { x: 0, y: 0, width, height: 1100 } });
  console.log('saved', outBase);
  await b.close();
})();
