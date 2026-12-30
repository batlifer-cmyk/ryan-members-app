const { chromium } = require('playwright');

(async () => {
  const url = 'file://' + (process.argv[2] || '/tmp/dt-preview.html');
  const out = process.argv[3] || '/tmp/dt-preview.png';
  const width = parseInt(process.argv[4] || '390', 10);
  const b = await chromium.launch({ args: ['--no-sandbox', '--allow-file-access-from-files'] });
  const c = await b.newContext({ viewport: { width, height: 844 }, isMobile: width < 600, hasTouch: width < 600, deviceScaleFactor: 2 });
  const p = await c.newPage();
  p.on('pageerror', (e) => console.log('pageerror:', e.message));
  await p.goto(url, { waitUntil: 'load' });
  await p.waitForTimeout(1500);
  const info = await p.evaluate(() => {
    const img = document.querySelector('.rmdt-hero-img');
    return {
      article: !!document.getElementById('rmdt-root'),
      heroChildren: [...document.querySelectorAll('.rmdt-hero > *')].map((el) => el.className),
      imgSrc: img ? img.getAttribute('src').slice(-40) : null,
      imgLoaded: img ? img.complete && img.naturalWidth : null,
      imgBox: img ? Math.round(img.getBoundingClientRect().width) + 'x' + Math.round(img.getBoundingClientRect().height) : null,
      snackLines: (document.querySelector('.rmdt-snack-en') || {}).textContent,
      step1Top: Math.round((document.querySelector('.rmdt-card[data-step="1"]') || { getBoundingClientRect: () => ({ top: -1 }) }).getBoundingClientRect().top + window.scrollY),
      docH: document.documentElement.scrollHeight
    };
  });
  console.log(JSON.stringify(info, null, 1));
  await p.screenshot({ path: out, fullPage: true });
  await p.screenshot({ path: out.replace(/\.png$/, '-top.png'), clip: { x: 0, y: 0, width, height: 1400 } });
  console.log('saved', out);
  await b.close();
})();
