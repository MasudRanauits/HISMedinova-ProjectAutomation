/**
 * Photographs the diagnostic round-trip defects for e2e-round-trip-findings.md.
 *
 *   node bug-report/capture-e2e.js
 *
 * Written the same way as capture-reagent.js: every shot is of a defect
 * already established by tests/E2E, taken so the report can show it rather
 * than only describe it. The screenshots are embedded into the PDF by
 * render-markdown.js, so a stale capture is a stale report.
 *
 * ## Only three of the eight findings can be photographed
 *
 * Most of that report is about what the system does **under load or over
 * time** — a save that outruns a database timeout, a circuit that drops
 * mid-form, a suggestion list that answers the keystroke before last, a
 * counter list that catches up three minutes late. None of those can be made
 * to happen on demand, and a capture script run against a quiet server
 * photographs a screen working perfectly. Those findings keep the run output
 * quoted in the report as their evidence; that is what it is for.
 *
 * What can be photographed is `E2E_B_08`, which happens every time and is the
 * most serious of them, and `E2E_B_06`, which is a state the screen is simply
 * left in.
 *
 * ## Nothing here writes to the application
 *
 * The picker is raised by typing a mobile number into the demographics row and
 * nothing else — no test is added, no bill is posted. The other two shots are
 * of lists being read. The one thing to know is that the form is left filled
 * in on screen at the end; closing the browser discards it.
 */
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const BASE = process.env.BASE_URL ?? 'https://202.4.101.118:1115/';
const SHOTS = path.join(__dirname, 'screenshots');
const e2e = require('../test-data/e2e.json');
const users = require('../test-data/users.json');

/** The mobile number the report is written around. */
const MOBILE = e2e.patient.mobile;

/** These screens draw their grids several seconds after the page itself. */
const SETTLE = 10_000;

const shot = async (target, name, caption) => {
  await target.screenshot({ path: path.join(SHOTS, `${name}.png`) });
  console.log(`  ${name}.png — ${caption}`);
};

async function signIn(browser, username, password) {
  const context = await browser.newContext({
    ignoreHTTPSErrors: true,
    viewport: { width: 1600, height: 1000 },
  });
  const page = await context.newPage();

  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.fill('input[name="Input.Email"]', username);
  await page.fill('input[name="Input.Password"]', password);
  // The form posts and Blazor then keeps scheduling navigations, so a plain
  // click can outlast its own timeout long after the sign-in has gone through.
  await page.click('button.omrs-submit[type="submit"]', { noWaitAfter: true });
  await page.waitForTimeout(14_000);

  if (/Account\/Login/.test(page.url())) {
    throw new Error(`could not sign in as ${username} — check test-data/users.json`);
  }
  return { context, page };
}

/**
 * E2E_B_08 — the picker that answers itself.
 *
 * Typing the mobile number is the whole of it. The modal arrives a beat later,
 * which is the finding: by then an operator has moved on to the next field.
 */
async function pickerAndDashboard(browser) {
  const { context, page } = await signIn(browser, users.admin.username, users.admin.password);

  await page.goto(new URL('/diagnostic/investigation', BASE).toString(), {
    waitUntil: 'domcontentloaded',
  });
  await page.waitForTimeout(SETTLE);

  // The demographics row, filled as a counter would fill it for someone new.
  await page.fill('#FullName', 'MASUD RANA-NEW');
  await page.fill('#ageyear', '36');
  await page.fill('#mobile', MOBILE);
  await page.locator('#mobile').press('Tab');

  // The modal is what this shot is for, so it is waited for rather than slept
  // past. A run against a number nobody is registered on will not raise one.
  const picker = page
    .locator('div[role="dialog"], .modal')
    .filter({ hasText: new RegExp(`Patients registered with\\s*${MOBILE}`, 'i') })
    .first();

  const shown = await picker
    .waitFor({ state: 'visible', timeout: 30_000 })
    .then(() => true)
    .catch(() => false);

  if (shown) {
    await page.waitForTimeout(1_500);

    // Cropped to the white panel for the close-up. `.modal` is the full-screen
    // backdrop on this build, so photographing the locator that *found* the
    // modal photographs the whole page — which is the second shot's job, not
    // this one's. The inner panel is what carries the table worth reading.
    const panel = picker.locator('.modal-content, .modal-dialog, .modal-body').first();
    const close = (await panel.count()) ? panel : picker;

    await shot(close, 'e2e-b08-patient-picker', `the picker raised by ${MOBILE}`);
    await shot(page, 'e2e-b08-picker-over-form', 'the same modal over the half-filled bill');
  } else {
    console.log(`  (no picker — nobody is registered on ${MOBILE} on this server)`);
  }

  // The dashboard, showing the other half of the finding: what the same
  // number looks like once the picker *is* answered. Each run pressed New
  // patient, so each bill carries its own patient and its own name — the
  // contrast with the 11 November output, where six bills went out under one
  // name because nobody answered it.
  await page.goto(new URL('/diagnostic/investigation-dashboard', BASE).toString(), {
    waitUntil: 'domcontentloaded',
  });
  await page.waitForTimeout(SETTLE);
  await page.getByRole('button', { name: /^show$/i }).first().click();
  await page.waitForTimeout(SETTLE);

  const mobileBox = page.getByLabel('Search (Mobile No)', { exact: true });
  if (await mobileBox.count()) {
    await mobileBox.fill(MOBILE);
    await page.getByRole('button', { name: /^filter$/i }).first().click();
    await page.waitForTimeout(SETTLE);
  }

  const grid = page
    .locator('table')
    .filter({ has: page.locator('th', { hasText: /bill\s*no/i }) })
    .first();
  await shot(grid, 'e2e-b08-dashboard-answered', `the same number once the picker is answered: a patient per bill`);

  await context.close();
}

/**
 * E2E_B_06 — an invoice listed under a stage holding none of its reports.
 *
 * Read only: the three radio buttons are pressed and the grids are
 * photographed. Nothing is acknowledged and nothing is delivered.
 */
async function deliveryStages(browser) {
  const { context, page } = await signIn(browser, users.admin.username, users.admin.password);

  await page.goto(new URL('/diagnosis/report-delivery', BASE).toString(), {
    waitUntil: 'domcontentloaded',
  });
  await page.waitForTimeout(SETTLE);
  await page.getByRole('button', { name: /^show$/i }).first().click();
  await page.waitForTimeout(SETTLE);

  await shot(page, 'e2e-b06-delivery-stages', 'Report Delivery, the three stages and their counts');

  await context.close();
}

async function main() {
  fs.mkdirSync(SHOTS, { recursive: true });
  const browser = await chromium.launch({ headless: true });

  try {
    console.log('as the administrator:');
    await pickerAndDashboard(browser);
    await deliveryStages(browser);
  } finally {
    await browser.close();
  }

  console.log(`\nscreenshots in ${path.relative(process.cwd(), SHOTS)}`);
  console.log('now run: npm run bug-report:e2e');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
