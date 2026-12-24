/**
 * Read-only survey of RE-AGENT MANAGEMENT as this build actually serves it.
 *
 * Visits every route the suite knows about plus anything the sidebar offers
 * that it does not, and records for each screen: the heading it draws, its
 * tabs, its form controls, its grid columns and its buttons.
 *
 * Navigates and reads. Clicks nothing, submits nothing.
 */
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..');
const BASE = process.env.BASE_URL || 'https://202.4.101.118:1115/';
const users = require(path.join(ROOT, 'test-data/users.json'));
const OUT = process.argv[2] || path.join(__dirname, 'reagent-map.md');
const SETTLE = Number(process.env.SETTLE || 9000);

/** Mirrors utils/constants.ts, kept here so this runs as plain node. */
const ROUTES = {
  groups: '/reagent/groups',
  brandNames: '/reagent/brand-name',
  brandExtensions: '/reagent/brand-extension',
  suppliers: '/reagent/supplier',
  stores: '/reagent/store',
  deptStoreAccess: '/reagent/dept-store-acess',
  issueStoreAccess: '/reagent/issue-store-acess',
  purchaseApprovalSettings: '/reagent/purchase-approval-setting',
  indentApprovalSettings: '/reagent/reagent-indent-approval-setting',
  reagentTestMapping: '/reagent/re-agent-test-mapping',
  purchaseRequisition: '/reagent/purchase-requisiontion',
  purchaseRequisitionReview: '/reagent/purchase-requisiontion-review',
  approvedPurchaseRequisition: '/reagent/approved-purchase-requisiontion',
  supplierWiseOrderGenerate: '/reagent/supplierwise-order-generate',
  purchaseOrder: '/reagent/purchase-order',
  purchaseOrderDashboard: '/reagent/purchase-order-dashboard',
  stockReceive: '/reagent/stock-receive',
  stockReceiveDashboard: '/reagent/stock-receive-dashboard',
  reagentIndent: '/reagent/reagent-indent',
  indentReviewAndApproval: '/reagent/indent-review-and-approval',
  indentAcknowledgement: '/reagent/store-indent-aknowledgement',
  issue: '/reagent/issues',
  issueAcknowledgement: '/reagent/issue-aknowledgement',
  issueDashboard: '/reagent/issue-dashboard',
  transferIndent: '/reagent/transfer-indent',
  transferIndentDashboard: '/reagent/pr-indent',
  returnToMainStore: '/reagent/store-return',
  storeReturnAcknowledgement: '/reagent/store-return-acknowledgement',
  supplierReturn: '/reagent/supplier-return',
  supplierReturnDashboard: '/reagent/supplier-return-dashboard',
  reagentManualUse: '/reagentmanagement/reagent-manual-use',
  reagentConsumption: '/reagentmanagement/reagent-consumption',
  reagentAdjustment: '/reagent/reagent-adjustment',
  stockDashboard: '/reagent/stock-dashboard',
  currentStock: '/reagent/current-stock',
  subStoreDashboard: '/reagent/sub-store-dashboard',
  rolDashboard: '/reagent/rol-brand-extionsion',
  expiryDashboard: '/reagent/expire-dashboard',
};

async function signIn(browser) {
  const context = await browser.newContext({
    ignoreHTTPSErrors: true,
    viewport: { width: 1680, height: 1050 },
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

/** Everything the page is showing, as structure rather than pixels. */
function survey() {
  const clean = (s) => (s || '').replace(/\s+/g, ' ').trim();
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const all = (sel) => Array.prototype.slice.call(document.querySelectorAll(sel));
  const uniq = (a) => a.filter((v, i) => a.indexOf(v) === i);

  const titleEl = document.querySelector('.page-title, h1:not(.his-tenant-name), h4.card-title');
  const heading = clean(titleEl && titleEl.textContent);

  const tabs = all('.nav-link, [role="tab"]')
    .filter(visible)
    .map((t) => clean(t.textContent))
    .filter((t) => t && t.length < 40);

  const labelFor = (el) => {
    const group = el.closest('.form-group, .col, .mb-3, td');
    const lab = group && group.querySelector('label');
    if (lab && clean(lab.textContent)) return clean(lab.textContent).slice(0, 48);
    return clean(el.getAttribute('placeholder') || el.getAttribute('name') || '');
  };

  const controls = all('select, input, textarea, .rz-dropdown')
    .filter(visible)
    .filter((el) => el.type !== 'hidden')
    .map((el) => {
      const tag = el.tagName.toLowerCase();
      let kind = tag;
      if (tag === 'input') kind = el.getAttribute('type') || 'text';
      if (el.classList && el.classList.contains('rz-dropdown')) kind = 'rz-dropdown';
      if (el.closest('.b-is-autocomplete')) kind = 'autocomplete';
      if (el.classList && el.classList.contains('rop-input')) kind = 'rop-picker';

      const entry = { label: labelFor(el), kind: kind, name: el.getAttribute('name') || '' };
      if (tag === 'select') {
        const opts = Array.prototype.slice
          .call(el.querySelectorAll('option'))
          .map((o) => clean(o.textContent))
          .filter(Boolean);
        entry.options = opts.length;
        entry.sample = opts.slice(0, 6);
      }
      return entry;
    });

  const grids = all('table')
    .filter(visible)
    .map((t) => ({
      columns: Array.prototype.slice
        .call(t.querySelectorAll('thead th'))
        .map((h) => clean(h.textContent))
        .filter(Boolean),
      rows: t.querySelectorAll('tbody tr').length,
    }));

  const buttons = all('button, a.btn, input[type=submit]')
    .filter(visible)
    .map((b) => {
      const text = clean(b.textContent || b.value);
      return b.disabled ? text + ' (disabled)' : text;
    })
    .filter((t) => t && t.length < 32);

  const body = clean(document.body.innerText);

  return {
    heading: heading,
    tabs: uniq(tabs),
    controls: controls,
    grids: grids.filter((g) => g.columns.length),
    buttons: uniq(buttons),
    refused: /access denied|not authoriz|unauthoriz|forbidden/i.test(body),
  };
}

async function main() {
  const browser = await chromium.launch({ headless: true });
  const signedIn = await signIn(browser);
  const context = signedIn.context;
  const page = signedIn.page;
  const out = [];

  // What the sidebar offers, so a screen the suite has never heard of is
  // still visited and still written up.
  await page.goto(new URL('/', BASE).toString(), { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(8000);
  await page.getByText('RE-AGENT MANAGEMENT', { exact: false }).first().click();
  await page.waitForTimeout(6000);

  const menu = await page.locator('a[href^="/reagent"]').evaluateAll((as) =>
    as.map((a) => ({
      href: a.getAttribute('href'),
      text: (a.textContent || '').replace(/\s+/g, ' ').trim(),
    })),
  );
  console.log('sidebar lists ' + menu.length + ' reagent screens');

  const known = Object.keys(ROUTES).map((k) => ROUTES[k]);
  const extra = menu.filter((m) => m.href && known.indexOf(m.href) < 0);
  extra.forEach((m) => console.log('  not in REAGENT_ROUTES: ' + m.href + ' -- ' + m.text));

  const missing = Object.keys(ROUTES).filter((k) => !menu.some((m) => m.href === ROUTES[k]));
  missing.forEach((k) => console.log('  in REAGENT_ROUTES, not on the menu: ' + k + ' ' + ROUTES[k]));

  const targets = Object.keys(ROUTES)
    .map((key) => ({ key: key, route: ROUTES[key] }))
    .concat(extra.map((m) => ({ key: 'NEW: ' + (m.text || m.href), route: m.href })));

  for (let i = 0; i < targets.length; i++) {
    const t = targets[i];
    let s;
    try {
      await page.goto(new URL(t.route, BASE).toString(), { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(SETTLE);
      s = await page.evaluate(survey);
    } catch (error) {
      s = {
        heading: '',
        tabs: [],
        controls: [],
        grids: [],
        buttons: [],
        error: String(error).split('\n')[0],
      };
    }
    const hit = menu.filter((m) => m.href === t.route)[0];
    out.push(Object.assign({}, t, { menuName: hit ? hit.text : '' }, s));
    console.log(
      '[' + (i + 1) + '/' + targets.length + '] ' + t.key + ' -> "' + s.heading + '" ' +
        (s.controls || []).length + ' control(s), ' + (s.grids || []).length + ' grid(s)' +
        (s.refused ? ' REFUSED' : '') + (s.error ? ' ERROR' : ''),
    );
  }

  const md = ['# RE-AGENT MANAGEMENT -- what this build actually serves', ''];
  md.push('Surveyed ' + new Date().toISOString().slice(0, 16).replace('T', ' ') + ' against `' + BASE + '`.');
  md.push('The sidebar offers ' + menu.length + ' screens. Nothing below was clicked or submitted.', '');

  out.forEach((s) => {
    md.push('## ' + (s.menuName || s.key), '', '`' + s.route + '`', '');
    if (s.error) md.push('> did not load: ' + s.error, '');
    if (s.refused) md.push('> **Access Denied**', '');
    md.push('**Heading** -- ' + (s.heading || '*(the screen does not name itself)*'), '');
    if (s.tabs && s.tabs.length) md.push('**Tabs** -- ' + s.tabs.join(' / '), '');

    if (s.controls && s.controls.length) {
      md.push('**Fields**', '', '| Label | Kind | Offers |', '| --- | --- | --- |');
      s.controls.slice(0, 40).forEach((c) => {
        const offers = c.options !== undefined ? c.options + ': ' + (c.sample || []).join(', ') : '';
        md.push('| ' + (c.label || '*(unlabelled)*') + ' | ' + c.kind + ' | ' + offers + ' |');
      });
      if (s.controls.length > 40) md.push('| ... ' + (s.controls.length - 40) + ' more | | |');
      md.push('');
    }

    (s.grids || []).forEach((g, n) => {
      const which = s.grids.length > 1 ? ' ' + (n + 1) : '';
      md.push('**Grid' + which + '** (' + g.rows + ' row(s)) -- ' + g.columns.join(' | '), '');
    });

    if (s.buttons && s.buttons.length) md.push('**Buttons** -- ' + s.buttons.join(' / '), '');
  });

  fs.writeFileSync(OUT, md.join('\n'));
  fs.writeFileSync(OUT.replace(/\.md$/, '.json'), JSON.stringify(out, null, 1));
  console.log('\nwrote ' + OUT);

  await context.close();
  await browser.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
