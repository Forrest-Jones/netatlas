// Headless checks: every view on desktop + phone, collect console errors, save screenshots.
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const BASE = process.argv[2] || 'http://localhost:4173/';
const OUT = process.argv[3] || 'docs/screenshots';
fs.mkdirSync(OUT, { recursive: true });
const views = [['backbone', ''], ['backbone-as', 'view=backbone&as=13335'], ['geo', 'view=geo'], ['light', 'view=light&d=wikipedia.org'], ['dark', 'view=dark'], ['about', 'view=about']];
const devices = [['desktop', { width: 1440, height: 900, deviceScaleFactor: 1 }], ['phone', { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }]];
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let bad = 0;
for (const [dn, vp] of devices) {
  for (const [vn, hash] of views) {
    const page = await browser.newPage(); await page.setViewport(vp);
    if (dn === 'phone') await page.setUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1');
    const errs = [];
    page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
    page.on('pageerror', (e) => errs.push('PAGEERROR ' + e.message));
    page.on('requestfailed', (r) => errs.push('REQFAIL ' + r.url().slice(0, 100) + ' ' + r.failure()?.errorText));
    const t0 = Date.now();
    await page.goto(BASE + (hash ? '#' + hash : ''), { waitUntil: 'networkidle2', timeout: 60000 }).catch((e) => errs.push('GOTO ' + e.message));
    await new Promise((r) => setTimeout(r, vn === 'light' ? 9000 : 3500));
    await page.screenshot({ path: `${OUT}/${dn}-${vn}.png` });
    const txt = await page.$eval('#panel', (e) => e.innerText.slice(0, 160).replace(/\s+/g, ' ')).catch(() => '');
    console.log(`${dn}/${vn} ${Date.now() - t0}ms errors=${errs.length} | ${txt}`);
    errs.forEach((e) => console.log('   ', e.slice(0, 220)));
    bad += errs.length; await page.close();
  }
}
await browser.close();
process.exit(bad ? 1 : 0);
