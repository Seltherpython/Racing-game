import puppeteer from 'puppeteer-core';
import chromium, { inflate } from '@sparticuz/chromium';

// The sandbox is not Amazon Linux, so unpack the compatible NSS runtime before launch.
const browserLibs = await inflate('node_modules/@sparticuz/chromium/bin/al2023.tar.br');
process.env.LD_LIBRARY_PATH = `${browserLibs}/lib${process.env.LD_LIBRARY_PATH ? `:${process.env.LD_LIBRARY_PATH}` : ''}`;

const errors = [];
const warnings = [];
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const browser = await puppeteer.launch({
  executablePath: await chromium.executablePath(),
  headless: true,
  args: [...chromium.args, '--window-size=960,540', '--use-angle=swiftshader', '--enable-webgl'],
  defaultViewport: { width: 960, height: 540, deviceScaleFactor: 1 },
});

try {
  const page = await browser.newPage();
  await page.evaluateOnNewDocument(() => {
    localStorage.setItem('night-drive-quality', 'low');
    localStorage.setItem('night-drive-shake', 'true');
  });
  page.on('pageerror', (error) => errors.push(`PAGE: ${error.stack || error.message}`));
  page.on('console', (message) => {
    const text = message.text();
    if (message.type() === 'error') errors.push(`CONSOLE: ${text}`);
    if (message.type() === 'warning') warnings.push(text);
  });
  await page.goto('http://127.0.0.1:5173/', { waitUntil: 'networkidle0', timeout: 60000 });
  await wait(3500);
  const initial = await page.evaluate(() => ({
    hasGame: Boolean(window.__nightDrive),
    home: !document.querySelector('[data-panel="home"]').hidden,
    canvas: Boolean(document.querySelector('canvas')),
    webgl: window.__nightDrive?.renderer?.capabilities?.isWebGL2 ?? false,
  }));
  if (!initial.hasGame || !initial.home || !initial.canvas) throw new Error(`Initial menu failed: ${JSON.stringify(initial)}`);

  // Exercise garage and persistence controls.
  await page.click('[data-action="garage"]');
  await wait(150);
  await page.click('[data-color="#276fca"]');
  await page.click('[data-panel="garage"] [data-action="home"]');
  await page.click('[data-panel="home"] [data-action="settings"]');
  await page.select('#graphics-quality', 'medium');
  await page.select('#graphics-quality', 'low');
  await page.$eval('#master-volume', (el) => { el.value = '57'; el.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.click('#camera-shake');
  await page.click('[data-panel="settings"] [data-action="home"]');

  // Start audio/game via a proper user gesture, then drive. Wait on game frames
  // rather than wall-clock timing because software WebGL may compile shaders slowly.
  const menuFrames = await page.evaluate(() => window.__nightDrive.getDebugState().frameCounter);
  await page.click('[data-panel="home"] [data-action="play"]');
  await page.waitForFunction((baseline) => window.__nightDrive.getDebugState().frameCounter >= baseline + 8, { timeout: 180000, polling: 100 }, menuFrames);
  await page.keyboard.down('ArrowUp');
  const driveFrames = await page.evaluate(() => window.__nightDrive.getDebugState().frameCounter);
  await page.waitForFunction((baseline) => window.__nightDrive.getDebugState().frameCounter >= baseline + 22, { timeout: 180000, polling: 100 }, driveFrames);
  const cruiseSpeed = await page.evaluate(() => window.__nightDrive.player.speed);
  await page.keyboard.down('ArrowLeft');
  const steerFrames = await page.evaluate(() => window.__nightDrive.getDebugState().frameCounter);
  await page.waitForFunction((baseline) => window.__nightDrive.getDebugState().frameCounter >= baseline + 8, { timeout: 180000, polling: 100 }, steerFrames);
  await page.keyboard.up('ArrowLeft');
  await page.keyboard.up('ArrowUp');
  const drive = await page.evaluate(() => {
    const game = window.__nightDrive;
    const body = game.physics.playerBody;
    const t = body?.translation?.(); const v = body?.linvel?.();
    return {
      speed: game.player.speed,
      player: game.player.group.position.toArray(),
      bodyPosition: t ? [t.x, t.y, t.z] : null,
      bodyVelocity: v ? [v.x, v.y, v.z] : null,
      crashTimer: game.physics.playerCrashTimer,
      damage: game.player.damage,
      physicsReady: game.physics.ready,
      trafficCount: game.physics.trafficBodies.length,
      audioStarted: game.audio.started,
      hud: document.querySelector('.speed-card').classList.contains('visible'),
      debug: game.getDebugState(),
    };
  });
  if (!drive.physicsReady || drive.trafficCount < 6 || !drive.audioStarted || cruiseSpeed < 2) {
    throw new Error(`Drive initialization failed: ${JSON.stringify({ cruiseSpeed, ...drive })}`);
  }

  // Toggle grade, reset, and exercise pause and its settings return path.
  const gradeFrame = await page.evaluate(() => window.__nightDrive.getDebugState().frameCounter);
  await page.keyboard.press('KeyG');
  await page.waitForFunction((baseline) => window.__nightDrive.getDebugState().frameCounter >= baseline + 1, { timeout: 180000, polling: 100 }, gradeFrame);
  const gradeOff = await page.$eval('.speed-gear', (el) => el.textContent.includes('GRADE OFF'));
  if (!gradeOff) throw new Error('G did not toggle grade display');
  await page.keyboard.press('KeyR');
  await page.keyboard.press('Escape');
  await wait(250);
  const paused = await page.evaluate(() => !document.querySelector('[data-panel="pause"]').hidden);
  if (!paused) throw new Error('Escape did not open pause menu');
  const pauseClickable = await page.evaluate(() => {
    const button = document.querySelector('[data-panel="pause"] [data-action="settings"]');
    const rect = button.getBoundingClientRect();
    return document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2)?.closest('button') === button;
  });
  if (!pauseClickable) throw new Error('Pause menu controls are not on top of the canvas');
  await page.click('[data-panel="pause"] [data-action="settings"]');
  await page.click('[data-panel="settings"] [data-action="home"]');
  await page.click('[data-panel="pause"] [data-action="resume"]');
  // Force a controlled contact with traffic and a city-edge wall. This exercises
  // Rapier collision events, dents/sparks path and the reset path deterministically.
  const trafficHitFrame = await page.evaluate(() => window.__nightDrive.getDebugState().frameCounter);
  await page.evaluate(() => {
    const game = window.__nightDrive;
    const t = game.physics.trafficBodies[0].body.translation();
    game.physics.resetPlayer({ x: t.x, y: .38, z: t.z }, 0);
  });
  await page.waitForFunction((baseline) => window.__nightDrive.getDebugState().frameCounter >= baseline + 3, { timeout: 180000, polling: 100 }, trafficHitFrame);
  const trafficDamage = await page.evaluate(() => window.__nightDrive.player.damage);
  if (trafficDamage <= 0) throw new Error('Traffic contact did not register vehicle damage');
  const wallHitFrame = await page.evaluate(() => window.__nightDrive.getDebugState().frameCounter);
  await page.evaluate(() => { const game = window.__nightDrive; game.physics.playerCrashTimer = 0; game.physics.resetPlayer({ x: 166, y: .38, z: 0 }, 0); });
  await page.waitForFunction((baseline) => window.__nightDrive.getDebugState().frameCounter >= baseline + 3, { timeout: 180000, polling: 100 }, wallHitFrame);
  const wallDamage = await page.evaluate(() => window.__nightDrive.player.damage);
  if (wallDamage <= trafficDamage) throw new Error('Wall contact did not register additional vehicle damage');
  await page.keyboard.press('Escape');
  await page.click('[data-action="restart"]');
  await page.click('[data-action="resume"]');

  // Measure a short headless frame sample for obvious frame stalls.
  const frameStats = await page.evaluate(async () => {
    const times = [];
    await new Promise((resolve) => {
      let last = performance.now();
      function frame(now) {
        times.push(now - last); last = now;
        if (times.length >= 45) resolve(); else requestAnimationFrame(frame);
      }
      requestAnimationFrame(frame);
    });
    const sorted = [...times].sort((a, b) => a - b);
    return { median: sorted[Math.floor(sorted.length / 2)], max: Math.max(...times) };
  });

  const severe = errors.filter((entry) => !entry.includes('favicon'));
  console.log(JSON.stringify({ initial, cruiseSpeed, drive, trafficDamage, wallDamage, frameStats, severe, warnings }, null, 2));
  if (severe.length) process.exitCode = 1;
} finally {
  await browser.close();
}
