// Screenshot runner: loads the real page in headless Chromium, waits until the scene has settled,
// then captures the browser's own pixels. Usage: node tools/shoot.mjs approach rings cockpit drop
import playwright from '/opt/playwright-worker/node_modules/playwright-core/index.js';
const { chromium } = playwright;

const names = process.argv.slice(2).filter((a) => !a.startsWith('-'));
const verbose = process.argv.includes('--debug');
const browser = await chromium.launch({
  executablePath: '/usr/bin/chromium',
  args: ['--no-sandbox', '--disable-gpu', '--enable-unsafe-swiftshader', '--force-device-scale-factor=1'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const problems = [];
page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`));
page.on('console', (message) => {
  if (message.type() === 'error' || verbose) console.log(`[console:${message.type()}] ${message.text()}`);
});
const url = (name) => `http://localhost:8123/?shot=${name}&seed=1&mute`;
for (const name of names) {
  problems.length = 0;
  await page.goto(url(name), { waitUntil: 'load' });
  const ready = await page
    .waitForFunction(() => document.body.dataset.ready === '1', { timeout: 30000 })
    .then(() => true)
    .catch(() => false);
  await page.waitForTimeout(700);
  const telemetry = await page.evaluate(() => (window.zephyr ? window.zephyr.telemetry() : null));
  const summary = await page.evaluate(() => {
    const text = (id) => document.getElementById(id)?.textContent ?? '';
    return { mission: text('mission-title'), objective: text('mission-objective'), stats: text('mission-stats'), banner: text('banner'), note: text('pointer-note') };
  });
  await page.screenshot({ path: `screenshots/${name}.jpg`, type: 'jpeg', quality: 88 });
  console.log(`${name}: ready=${ready}`, JSON.stringify(telemetry), JSON.stringify(summary), problems.length ? `PROBLEMS ${problems.join(' | ')}` : '');
}
await browser.close();
