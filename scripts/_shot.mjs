import puppeteer from 'puppeteer-core';
const [,, hash, out, w, h, mob] = process.argv;
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
const p = await b.newPage(); await p.setViewport({width:+w,height:+h, deviceScaleFactor: mob?2:1, isMobile: !!mob, hasTouch: !!mob});
await p.goto('http://localhost:4173/#'+hash, {waitUntil:'networkidle2'}); await new Promise(r=>setTimeout(r,5000));
await p.screenshot({path: out}); await b.close();
