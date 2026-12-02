const { chromium } = require('playwright');
const out = process.argv[2];
const base = 'http://localhost:8099';
(async () => {
  const browser = await chromium.launch();
  const errors = [];
  async function page(width, height, scale) {
    const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errors.push(String(e)));
    p.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    return p;
  }
  async function shot(p, name) {
    await p.waitForTimeout(600);
    await p.screenshot({ path: `${out}/${name}.png`, fullPage: false });
  }
  const tid = (p, id) => p.locator(`[data-testid="${id}"]`);

  const p = await page(390, 844, 2);
  await p.goto(base + '/');
  await tid(p, 'garage-car-ET14 UNJ').waitFor();
  await shot(p, '01-garage');
  await p.evaluate(() => window.scrollTo(0, 0));
  await tid(p, 'garage-car-ET14 UNJ').click();
  await tid(p, 'car-screen').waitFor();
  await shot(p, '02-car');
  await tid(p, 'mileage-input').fill('60000');
  await tid(p, 'save-mileage').click();
  await tid(p, 'mileage-input-error').waitFor();
  await tid(p, 'mileage-input').scrollIntoViewIfNeeded();
  await shot(p, '03-mileage-rejected');
  await tid(p, 'mileage-input').fill('80000');
  await tid(p, 'save-mileage').click();
  await p.getByText('80,000 mi').waitFor();
  await tid(p, 'mileage-value').scrollIntoViewIfNeeded();
  await shot(p, '04-mileage-accepted');

  await p.goto(base + '/likely-next/car-1');
  await tid(p, 'likely-next-screen').waitFor();
  await shot(p, '05-likely-next');
  await p.goto(base + '/guide/g-astra-front-discs?carId=car-1');
  await tid(p, 'guide-screen').waitFor();
  await shot(p, '06-guide');
  await p.goto(base + '/mot/car-1');
  await tid(p, 'mot-history-screen').waitFor();
  await shot(p, '07-mot-history');
  await p.goto(base + '/log-job?carId=car-1&partCode=brake_disc_front&title=Front%20brake%20discs');
  await tid(p, 'log-job-screen').waitFor();
  await shot(p, '08-log-job');
  await p.goto(base + '/costs');
  await tid(p, 'costs-screen').waitFor();
  await shot(p, '09-costs');
  await p.goto(base + '/jobs');
  await tid(p, 'jobs-screen').waitFor();
  await shot(p, '10-jobs');
  await p.goto(base + '/guides');
  await tid(p, 'guides-screen').waitFor();
  await shot(p, '11-guides');
  await p.goto(base + '/settings');
  await tid(p, 'settings-screen').waitFor();
  await shot(p, '12-settings');
  await p.goto(base + '/add-fuel');
  await tid(p, 'add-fuel-screen').waitFor();
  await shot(p, '13-add-fuel');

  const q = await page(390, 844, 2);
  await q.goto(base + '/add-car');
  await tid(q, 'plate-input').fill('ET14 UNJ');
  await tid(q, 'lookup-button').click();
  await tid(q, 'lookup-result').waitFor();
  await shot(q, '14-add-car');
  await tid(q, 'plate-input').fill('AB12 CDE');
  await tid(q, 'lookup-button').click();
  await tid(q, 'lookup-error').waitFor();
  await shot(q, '15-add-car-demo-message');

  // Small screen (320 px wide)
  const s = await page(320, 568, 2);
  await s.goto(base + '/');
  await tid(s, 'garage-car-ET14 UNJ').waitFor();
  await shot(s, '16-small-garage');
  await s.goto(base + '/costs');
  await tid(s, 'costs-screen').waitFor();
  await shot(s, '17-small-costs');

  await browser.close();
  console.log('errors:', JSON.stringify(errors, null, 1));
})();
