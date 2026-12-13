/**
 * Photographs the reagent defects for reagent-management-findings.md.
 *
 *   node bug-report/capture-reagent.js
 *
 * `generate.js` walks a scripted journey and photographs whatever it finds.
 * This is narrower: every shot here is of a defect already established by
 * `tests/Re-agent`, taken so the written report can show it rather than only
 * describe it. Re-run it when the evidence needs refreshing — the screenshots
 * are embedded into the PDF by `render-markdown.js`, so a stale capture is a
 * stale report.
 *
 * It signs in itself rather than reusing `playwright/.auth`, because two of
 * the shots have to be taken as a **different account** — the access-control
 * finding is only a finding when the screen is photographed as the role that
 * should not be able to see it. Credentials come from test-data/users.json,
 * which is gitignored.
 *
 * Nothing here writes to the application. Every shot is of a screen being
 * read, a filter being pressed, or a form being refused.
 */
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const BASE = process.env.BASE_URL ?? 'https://202.4.101.118:1115/';
const SHOTS = path.join(__dirname, 'screenshots');
const users = require('../test-data/users.json');

/** The store every stock finding is demonstrated against. */
const STORE = 'Dhanmondi Branch Re-agent Store';

/** This module draws its grids several seconds after the screen itself. */
const SETTLE = 12_000;

const shot = async (target, name, caption) => {
  const file = path.join(SHOTS, `${name}.png`);
  await target.screenshot({ path: file });
  console.log(`  ${name}.png — ${caption}`);
};

/** The card or section a finding lives in, so the shot is readable on A4. */
const region = (page, selector) => page.locator(selector).first();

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
 * Opens a screen on a tab of its own, closing the one before it.
 *
 * Every screen in this module holds a Blazor circuit open, and walking a dozen
 * of them down a single tab leaves the earlier circuits' sockets outstanding
 * until a navigation simply times out — on a server that is answering
 * perfectly. Closing the tab is what actually releases the circuit. The
 * navigation suite hit the same wall and solves it the same way; see the note
 * on the sweep in tests/Re-agent/reagent-navigation.spec.ts.
 */
async function openFresh(context, previous, route) {
  if (previous) await previous.close().catch(() => {});

  const page = await context.newPage();
  await page.goto(new URL(route, BASE).toString(), {
    waitUntil: 'domcontentloaded',
    timeout: 60_000,
  });
  await page.waitForTimeout(SETTLE);

  if (/Account\/Login/.test(page.url())) {
    throw new Error(`the session lapsed before ${route} — re-run, it signs in again`);
  }
  return page;
}

/** Chooses a store on a dashboard and presses Load. */
async function loadStore(page, store = STORE) {
  const select = page.locator('select').first();
  // These pickers are filled over the circuit well after the screen is drawn,
  // and on a freshly opened tab that can take a while longer still.
  await select.waitFor({ state: 'visible', timeout: 90_000 });
  const options = (await select.locator('option').allInnerTexts()).map((o) => o.trim());
  const chosen = options.find((o) => o.includes(store)) ?? options.find((o) => !/^select/i.test(o));

  await select.selectOption({ label: chosen });
  const load = page.getByRole('button', { name: /^load$/i }).first();
  if (await load.count()) await load.click();
  await page.waitForTimeout(SETTLE);
  return chosen;
}

/** Types in a dashboard's free-text filter. */
async function filterBy(page, text) {
  const box = page
    .locator('input[placeholder*="sub group"], input[placeholder*="Search item"], input[placeholder*="unit"]')
    .first();
  await box.fill(text);
  await box.press('Enter');
  await page.waitForTimeout(8_000);
}

async function asAdministrator(browser) {
  const { context, page: first } = await signIn(browser, users.admin.username, users.admin.password);

  let page = first;
  const open = async (route) => {
    page = await openFresh(context, page, route);
  };

  // --- RM_B_01 / RM_B_02 — the two dashboards, same store, same question ---
  await open('/reagent/stock-dashboard');
  await loadStore(page);
  await page.locator('.rsd-chip').filter({ hasText: /Expiring/i }).first().click();
  await page.waitForTimeout(8_000);
  await shot(page, 'rm-b-01-stock-dashboard-expiring', 'Reagent Stock Dashboard, "Expiring ≤6 months"');

  await open('/reagent/sub-store-dashboard');
  await loadStore(page);
  await page.locator('.ssd-chip').filter({ hasText: /Expiring/i }).first().click();
  await page.waitForTimeout(8_000);
  await shot(page, 'rm-b-01-sub-store-expiring', 'Sub-store Dashboard, the same chip on the same store');

  // --- RM_B_02 / RM_B_03 — one product, both screens, and the expired row ---
  await open('/reagent/stock-dashboard');
  await loadStore(page);
  await filterBy(page, 'VITAMIN D');
  await shot(page, 'rm-b-03-expired-still-valued', 'VITAMIN D on Reagent Stock Dashboard');

  await open('/reagent/sub-store-dashboard');
  await loadStore(page);
  await filterBy(page, 'VITAMIN D');
  await shot(page, 'rm-b-02-sub-store-rates', 'The same two rows on Sub-store Dashboard');

  // --- RM_B_04 — a screen that does not name itself -----------------------
  await open('/reagent/approved-purchase-requisiontion');
  await shot(page, 'rm-b-04-no-heading', 'Approved Purchase Requisition, drawn with no heading');

  // --- RM_B_05 — the same store name twice in the master ------------------
  await open('/reagent/store');
  const search = page.locator('input[placeholder="Search..."]:not([id^="search-"])').first();
  await search.fill('General Store');
  await search.press('Enter');
  await page.waitForTimeout(8_000);
  await shot(page, 'rm-b-05-duplicate-stores', '"General Store" twice in the Stores master');

  // --- RM_B_06 / RM_B_11 — the expiry dashboard ---------------------------
  await open('/reagent/expire-dashboard');
  await shot(page, 'rm-b-06-expiry-on-arrival', 'Expiry Dashboard as it opens — "Select Item..." and an empty grid');

  await page.locator('select').first().selectOption({ label: STORE });
  await page.waitForTimeout(SETTLE);
  await shot(page, 'rm-b-11-expiry-undated', 'With a store chosen: two rows, neither with a batch or a date');

  // --- RM_B_08 — one refusal, three times ---------------------------------
  await open('/reagent/groups');
  await page.getByRole('button', { name: /add new/i }).first().click();
  await page.waitForTimeout(2_500);
  await page.locator('.modal.show').getByRole('button', { name: /^submit$/i }).click();
  // The toasts live about a second, so this is taken immediately.
  await page.waitForTimeout(600);
  await shot(page, 'rm-b-08-three-toasts', 'One press of Submit on an empty form');

  // --- RM_B_09 — a line, and nothing offering to add it -------------------
  await open('/reagent/reagent-indent');
  const dropdown = page.locator('.rz-dropdown').first();
  await dropdown.click();
  await page.waitForTimeout(2_000);
  const panel = page.locator(`#popup-${await dropdown.getAttribute('id')}`);
  await panel.locator('input[id^="search-"]').fill('sodium');
  await panel.locator('.rz-lookup-search button').first().click();
  await page.waitForTimeout(5_000);
  await panel.locator('.rz-data-grid tbody tr').first().click();
  await page.waitForTimeout(3_000);
  await page.locator('#Qty_Piece').fill('1');
  await page.waitForTimeout(1_000);
  await shot(
    region(page, '.card, form, main'),
    'rm-b-09-indent-no-add-button',
    'A product and a quantity, and no control that adds them to the grid',
  );

  await context.close();
}

async function asReagentExecutive(browser) {
  const account = users.reagentExecutive;
  if (!account?.password) {
    console.log('  (skipped the access-control shots — no password for the Reagent Executive)');
    return;
  }

  const { context, page: first } = await signIn(browser, account.username, account.password);

  let page = first;
  const open = async (route) => {
    page = await openFresh(context, page, route);
  };

  // --- RM_B_12 — a screen this role's menu does not offer -----------------
  await open('/');
  await page.getByText('RE-AGENT MANAGEMENT', { exact: false }).first().click();
  await page.waitForTimeout(6_000);
  await shot(page, 'rm-b-12-menu-five-screens', `The whole RE-AGENT menu ${account.username} is given`);

  await open('/reagent/stock-receive');
  await shot(page, 'rm-b-12-access-denied', 'Stock Receive by URL — refused, as it should be');

  await open('/reagent/supplier');
  await shot(page, 'rm-b-12-supplier-reachable', 'The Supplier master by URL — served in full to the same account');

  await page.getByRole('button', { name: /add new/i }).first().click();
  await page.waitForTimeout(3_000);
  await shot(page, 'rm-b-12-supplier-add-form', 'Add New opens, with Submit enabled');

  await context.close();
}

async function main() {
  fs.mkdirSync(SHOTS, { recursive: true });
  const browser = await chromium.launch({ headless: true });

  try {
    console.log('as the administrator:');
    await asAdministrator(browser);
    console.log('as the Reagent Executive:');
    await asReagentExecutive(browser);
  } finally {
    await browser.close();
  }

  console.log(`\nscreenshots in ${path.relative(process.cwd(), SHOTS)}`);
  console.log('now run: npm run bug-report:reagent');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
