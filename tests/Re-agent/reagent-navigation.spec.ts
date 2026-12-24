import { test, expect } from '../../fixtures/test';
import { REAGENT_ROUTES, ReagentScreen } from '../../utils/constants';
import { waitForCircuit } from '../../utils/blazor';

/**
 * RM_NAV — does the module hang together at all.
 *
 * Thirty-eight screens behind one menu, and the suite below drives six of
 * them in detail. This file is what covers the other thirty-two: every route
 * the sidebar offers is opened once and asked three questions — did it serve a
 * screen, is that screen the one the menu promised, and did it come up without
 * the circuit falling over.
 *
 * It is worth having as its own spec because the module's routes are not
 * guessable. Four of them are misspelled in the app ("requisiontion",
 * "acess", "aknowledgement", "extionsion"), two sit on `/reagentmanagement/`
 * where the other thirty-six sit on `/reagent/`, and Transfer Indent Dashboard
 * is served from `/reagent/pr-indent`. A typo in any of those is a 404 that
 * only shows up as a later spec failing to find a button.
 *
 * Nothing here writes anything.
 */

const SCREENS = Object.entries(REAGENT_ROUTES) as [ReagentScreen, string][];

/** What the sidebar calls each screen, for the heading check below. */
const MENU_NAMES: Record<ReagentScreen, string> = {
  groups: 'Groups',
  brandNames: 'Brand Names',
  brandExtensions: 'Brand Extensions',
  suppliers: 'Suppliers',
  stores: 'Stores',
  deptStoreAccess: 'Dept. Store Access',
  issueStoreAccess: 'Issue Store Access',
  purchaseApprovalSettings: 'Purchase Approval Settings',
  indentApprovalSettings: 'Reagent Indent Approval Settings',
  reagentTestMapping: 'Reagent and Test Mapping',
  purchaseRequisition: 'Purchase Requisition',
  purchaseRequisitionReview: 'Approve Purchase Requisition',
  approvedPurchaseRequisition: 'Approved Purchase Requisition',
  supplierWiseOrderGenerate: 'Supplier Wise Order Generate',
  purchaseOrder: 'Purchase Order',
  purchaseOrderDashboard: 'Purchase Order Dashboard',
  stockReceive: 'Stock Receive',
  stockReceiveDashboard: 'Stock Receive Dashboard',
  reagentIndent: 'Reagent Indents',
  indentReviewAndApproval: 'Indent Review and Approval',
  indentAcknowledgement: 'Indent Acknowledgement',
  issue: 'Issue',
  issueAcknowledgement: 'Issue Acknowledgement',
  issueDashboard: 'Issue Dashboard',
  transferIndent: 'Transfer Indent',
  transferIndentDashboard: 'Transfer Indent Dashboard',
  returnToMainStore: 'Return to Main Store',
  storeReturnAcknowledgement: 'Store Return Acknowledgement',
  supplierReturn: 'Supplier Return',
  supplierReturnDashboard: 'Supplier Return Dashboard',
  reagentManualUse: 'Re-Agent Uses(Manual Entry)',
  reagentConsumption: 'Reagent Consumption',
  reagentAdjustment: 'Reagent Adjustment',
  stockDashboard: 'Reagent Stock Dashboard',
  currentStock: 'Reagent Current Stock',
  subStoreDashboard: 'Sub-store Dashboard',
  rolDashboard: 'ROL Dashboard',
  expiryDashboard: 'Expiry Dashboard',
  productLedger: 'Product Ledger',
};

type Visit = {
  screen: ReagentScreen;
  route: string;
  landed: string;
  heading: string;
  controls: number;
  ok: boolean;
};

/**
 * What RM_NAV_02's sweep saw, kept for RM_NAV_03 to assert on.
 *
 * Opening all thirty-eight screens takes about ten minutes, and the two tests
 * ask different questions about the same visit — did it load, and did it name
 * itself. Walking the module twice to ask them separately doubled the suite's
 * runtime and timed the first test out. The describe is serial, so the sweep
 * has always run before the test that reads it.
 */
const sweep: Visit[] = [];

test.describe.configure({ mode: 'serial' });

test.describe('RM_NAV — the module menu', () => {
  /**
   * The sidebar is the module's index, and it is also the only place the real
   * routes are written down. If a screen is dropped from it, every spec that
   * navigates by URL keeps passing while nobody can reach the screen.
   */
  test('RM_NAV_01 — the sidebar offers every screen the suite knows about', async ({ page }) => {
    test.setTimeout(180_000);

    await page.goto('/');
    await waitForCircuit(page);

    // The module tiles are drawn over the circuit well after the document
    // lands, so clicking straight away waits out the action timeout on a page
    // that is about to be fine. Waiting on the selector's own prompt also
    // fails usefully when the session has lapsed: the sign-in form has no such
    // text, and these sessions expire after about an hour.
    await expect(
      page.getByText(/select a module to get started/i),
      'the module selector never appeared — is the saved session still valid? (--project=setup)',
    ).toBeVisible({ timeout: 60_000 });

    await page.getByText('RE-AGENT MANAGEMENT', { exact: false }).first().click();

    const links = page.locator('a[href^="/reagent"]');
    await expect(links.first()).toBeVisible({ timeout: 60_000 });

    const hrefs = (await links.evaluateAll((as) => as.map((a) => a.getAttribute('href') ?? ''))).filter(Boolean);
    console.log(`the sidebar lists ${hrefs.length} reagent screens`);

    const missing = SCREENS.filter(([, route]) => !hrefs.includes(route));
    missing.forEach(([screen, route]) => console.log(`  NOT ON THE MENU: ${screen} (${route})`));

    const unknown = hrefs.filter((href) => !SCREENS.some(([, route]) => route === href));
    unknown.forEach((href) => console.log(`  ON THE MENU, NOT IN REAGENT_ROUTES: ${href}`));

    expect(missing.map(([screen]) => screen)).toEqual([]);
    // A screen added to the app is not a failure, but the suite should be told
    // about it rather than quietly not covering it.
    expect(unknown, 'new screens have appeared in the module — add them to REAGENT_ROUTES').toEqual([]);
  });

  /**
   * Opens all thirty-eight. One test rather than thirty-eight so the run has
   * a single table of what the module did, which is far easier to read than a
   * wall of green with two reds in it.
   */
  test('RM_NAV_02 — every screen loads, and says which screen it is', async ({ context }) => {
    // Thirty-eight screens at fifteen-odd seconds each, and this module's
    // grids are slow. Twenty-five minutes is the budget for the whole sweep.
    test.setTimeout(1_500_000);

    const visits = sweep;

    /**
     * The sweep gets a tab of its own, recycled as it goes.
     *
     * Every screen here opens a Blazor circuit, and driving thirty-eight of
     * them down one tab is harder on both ends than anything a person does:
     * the sockets of circuits already navigated away from stay outstanding,
     * and somewhere past the tenth screen it ends either in Chromium's
     * `ERR_INSUFFICIENT_RESOURCES` or in the app's own reconnect overlay.
     * Neither is the route's fault, and both read exactly like one.
     *
     * Closing the tab is what actually releases the circuit, so the sweep
     * takes a fresh one every `PER_TAB` screens. It also keeps the sweep off
     * the tab the rest of the suite shares (see fixtures/test.ts), which is
     * worth having on its own account — a sweep that leaves a dropped circuit
     * behind would hand it to whatever spec ran next.
     */
    const PER_TAB = 8;
    let tab = await context.newPage();
    let onThisTab = 0;

    const freshTab = async () => {
      await tab.close().catch(() => {});
      tab = await context.newPage();
      onThisTab = 0;
    };

    for (const [screen, route] of SCREENS) {
      if (onThisTab >= PER_TAB) await freshTab();
      onThisTab += 1;

      // A circuit still drops now and again even on a fresh tab, so each
      // screen gets a second attempt — on a new tab, because a page whose
      // circuit has gone cannot be navigated back out of it (the retry then
      // fails with `ERR_ABORTED; maybe frame was detached?`, which says
      // nothing about the route). A screen that always needs the retry stands
      // out in the log from one that needed it once.
      let circuit = '';
      for (let attempt = 1; attempt <= 2; attempt++) {
        try {
          await tab.goto(route, { waitUntil: 'domcontentloaded' });
          await waitForCircuit(tab, 45_000);
          circuit = '';
          break;
        } catch (error) {
          circuit = error instanceof Error ? error.message.split('\n')[0] : String(error);
          console.log(`  attempt ${attempt} on ${route}: ${circuit}`);
          if (attempt === 1) await freshTab();
        }
      }
      if (circuit) console.log(`  CIRCUIT NEVER CAME UP: ${route} — ${circuit}`);

      // Each of these screens draws its controls over the circuit after the
      // document lands, so "has it rendered" is a question about the body,
      // not about the response.
      // The same set `ReagentPage.ready` waits on, and for the same reason:
      // most screens lead with a heading, the four in RM_NAV_03 lead with a
      // grid, the dashboards with a chip strip — and the Issue screen draws no
      // grid at all until Show is pressed, so a grid-only check calls it
      // unrendered after a full minute of it sitting there perfectly drawn.
      const rendered = tab
        .locator(
          // `h1:not(.his-tenant-name)` is the newer screens' heading shape, and
          // it belongs here for the same reason it belongs in `title` below.
          // Without it, a screen that leads with an `h1` and draws neither grid
          // nor form — Purchase Approval Settings and Indent Approval Settings
          // are both — is reported as never rendered, in the same breath as its
          // heading and its ten controls are read off it.
          '.page-title, h1:not(.his-tenant-name), .rsd-chip, .ssd-chip, .rz-data-grid, .table-responsive, table, form',
        )
        .first();
      const ok = await rendered
        .waitFor({ state: 'attached', timeout: 60_000 })
        .then(() => true)
        .catch(() => false);

      const landed = new URL(tab.url()).pathname;
      // Both heading shapes the module uses — the older screens' `.page-title`
      // and the newer ones' bespoke `h1` — minus the top bar's tenant name and
      // the hidden `h4.modal-title` every Add New form carries. See
      // ReagentPage.heading.
      const title = tab.locator('.page-title, h1:not(.his-tenant-name)').first();
      // Caught rather than awaited on: these screens are still being redrawn
      // while this sweep reads them, and a heading that is counted and then
      // replaced a moment later times the read out — thirty seconds spent, on
      // a screen whose name is not what this case turns on. An unreadable
      // heading is reported as none, which RM_NAV_03 then speaks to.
      const heading = (await title.count())
        ? (await title.innerText().catch(() => '')).replace(/\s+/g, ' ').trim()
        : '';
      const controls = await tab.locator('input:not([type=hidden]), select, button').count();

      visits.push({ screen, route, landed, heading, controls, ok });
      console.log(
        `${ok ? 'ok  ' : 'FAIL'} ${route.padEnd(48)} heading=${JSON.stringify(heading) .padEnd(34)} controls=${controls}`,
      );
    }

    const notServed = visits.filter((v) => !v.ok);
    notServed.forEach((v) => console.log(`  NEVER RENDERED: ${v.screen} (${v.route})`));

    // A route that does not resolve is bounced to the app root or the login
    // form, so the landing path is what proves the screen exists.
    const redirected = visits.filter((v) => v.landed.replace(/\/$/, '') !== v.route.replace(/\/$/, ''));
    redirected.forEach((v) => console.log(`  REDIRECTED: ${v.route} -> ${v.landed}`));

    expect(notServed.map((v) => v.route)).toEqual([]);
    expect(redirected.map((v) => `${v.route} -> ${v.landed}`)).toEqual([]);

    // The control count is logged rather than asserted on. It is read as soon
    // as the screen's first grid or form is attached, and this module goes on
    // drawing for ten seconds after that — so a low count means the reading
    // was early, not that the screen is empty. Twenty-seven of the thirty-eight
    // "had under five controls" on a run where every one of them was fine.
    // What the screen is actually held to is that it rendered at all, which is
    // `ok` above, and that it is the screen the menu promised, which is
    // `redirected`.
    const bare = visits.filter((v) => v.controls < 5).map((v) => v.route);
    if (bare.length) console.log(`still drawing when read: ${bare.length} of ${visits.length}`);
  });

  /**
   * Known defect: four screens come up with no heading on them.
   *
   * Approved Purchase Requisition, Supplier Wise Order Generate, Indent
   * Acknowledgement and Issue Acknowledgement draw their grid straight under
   * the breadcrumb. Every other screen in the module names itself, so an
   * operator who has navigated two screens deep has nothing on four of them to
   * confirm where they are — and the four are all mid-workflow screens where
   * being on the wrong one matters.
   *
   * Marked `test.fail` so the suite records the defect without going red for
   * it, and turns red when it is fixed. See RM_B_01 in the bug report.
   */
  test.fail('RM_NAV_03 — every screen names itself', async () => {
    expect(sweep.length, 'RM_NAV_02 did not complete, so there is nothing to read').toBe(SCREENS.length);

    const headless = sweep
      .filter((visit) => !visit.heading)
      .map((visit) => `${MENU_NAMES[visit.screen]} (${visit.route})`);

    headless.forEach((h) => console.log(`  NO HEADING: ${h}`));
    expect(headless).toEqual([]);
  });
});
