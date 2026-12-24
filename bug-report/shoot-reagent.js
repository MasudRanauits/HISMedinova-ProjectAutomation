/**
 * The shots the written report needs, taken fresh.
 *
 * One of them needs a word of explanation. A native `<select>` draws its
 * options in a popup the operating system owns, which no screenshot can reach,
 * so the Dept list is photographed by giving the element a `size` for the
 * duration of the shot. That changes the element in this browser and nothing
 * else: no value is chosen, nothing is posted, and the caption in the report
 * says so.
 */
const path = require('path');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..');
const BASE = process.env.BASE_URL || 'https://202.4.101.118:1115/';
const users = require(path.join(ROOT, 'test-data/users.json'));
const SHOTS = path.join(ROOT, 'bug-report/screenshots');
const SETTLE = 10000;

async function signIn(browser) {
  const context = await browser.newContext({
    ignoreHTTPSErrors: true,
    viewport: { width: 1680, height: 1000 },
  });
  const page = await context.newPage();
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.fill('input[name="Input.Email"]', users.admin.username);
  await page.fill('input[name="Input.Password"]', users.admin.password);
  await page.click('button.omrs-submit[type="submit"]', { noWaitAfter: true });
  await page.waitForTimeout(14000);
  if (/Account\/Login/.test(page.url())) throw new Error('could not sign in');
  return { context, page };
}

const open = async (page, route) => {
  await page.goto(new URL(route, BASE).toString(), { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(SETTLE);
};

const shot = async (target, name, caption) => {
  await target.screenshot({ path: path.join(SHOTS, name + '.png') });
  console.log('  ' + name + '.png -- ' + caption);
};

async function main() {
  const browser = await chromium.launch({ headless: true });
  const signedIn = await signIn(browser);
  const page = signedIn.page;

  try {
    // --- the Dept list, drawn open -----------------------------------------
    await open(page, '/reagent/purchase-requisiontion');

    const opened = await page.evaluate(() => {
      const sels = Array.prototype.slice.call(document.querySelectorAll('select'));
      for (const s of sels) {
        const opts = Array.prototype.slice.call(s.querySelectorAll('option'));
        if (opts.some((o) => /department not found/i.test(o.textContent || ''))) {
          s.setAttribute('size', String(opts.length));
          s.style.height = 'auto';
          s.style.outline = '2px solid #b42318';
          s.scrollIntoView({ block: 'center' });
          return true;
        }
      }
      return false;
    });
    console.log('dept list drawn open: ' + opened);
    await page.waitForTimeout(1200);

    // The whole page rather than the form: the expanded list has to be seen
    // sitting on the requisition screen for the shot to be worth anything.
    await shot(page, 'rw-b01-dept-not-found', 'the Dept list with every entry drawn');

    // --- Store Indent, with the line grid in frame -------------------------
    await open(page, '/reagent/reagent-indent');
    await shot(page, 'rw-b02-indent-no-add', 'Store Indent: a line grid and nothing that fills it');

    // --- a screen with no heading, beside one that has one -----------------
    await open(page, '/reagent/issue-aknowledgement');
    await shot(page, 'rw-b03-no-heading', 'Issue Acknowledgement, which never says so');

    // --- the new screen ----------------------------------------------------
    await open(page, '/reagent/product-ledger');
    await shot(page, 'rw-b04-product-ledger', 'Product Ledger, the screen the suite does not know');

    // --- the stock dashboard on opening ------------------------------------
    await open(page, '/reagent/stock-dashboard');
    await shot(page, 'rw-b05-stock-dashboard', 'Reagent Stock Dashboard as it opens');
  } finally {
    await signedIn.context.close();
    await browser.close();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
