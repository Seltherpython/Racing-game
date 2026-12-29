import puppeteer from 'puppeteer-core';
import chromium, { inflate } from '@sparticuz/chromium';
const libs = await inflate('node_modules/@sparticuz/chromium/bin/al2023.tar.br');
process.env.LD_LIBRARY_PATH = `${libs}/lib${process.env.LD_LIBRARY_PATH ? `:${process.env.LD_LIBRARY_PATH}` : ''}`;
const browser = await puppeteer.launch({ executablePath: await chromium.executablePath(), headless: true, args: [...chromium.args, '--window-size=960,540', '--use-angle=swiftshader', '--enable-webgl'], defaultViewport: { width: 960, height: 540 } });
try {
 const page = await browser.newPage();
 await page.evaluateOnNewDocument(() => localStorage.setItem('night-drive-quality', 'low'));
 const errors=[]; page.on('pageerror',e=>errors.push(String(e)));
 await page.goto('http://127.0.0.1:5173/', {waitUntil:'domcontentloaded',timeout:60000});
 await new Promise(r=>setTimeout(r,3000));
 const result = await page.evaluate(async () => {
  const samples=[];
  await new Promise(resolve=>{let last=performance.now(); function f(now){samples.push(now-last);last=now; if(samples.length===10) resolve(); else requestAnimationFrame(f);}requestAnimationFrame(f)});
  return {samples, phys:window.__nightDrive.physics.ready, traffic: window.__nightDrive.physics.trafficBodies.length, debug: window.__nightDrive.getDebugState()};
 });
 console.log({result,errors});
} finally { await browser.close(); }
