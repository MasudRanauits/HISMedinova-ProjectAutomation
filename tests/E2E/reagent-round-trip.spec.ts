import { BrowserContext, Locator, Page } from '@playwright/test';
import { test, expect, users } from '../../fixtures/test';
import {
  reagent,
  QTY,
  ROLE,
  MAY_WRITE,
  SRV,
  CONSUMED,
  PRODUCT,
  window as dateWindow,
  handover,
  record,
  number,
  batchNumber,
  expiryDate,
} from './reagent-e2e-data';

import { LoginPage } from '../../pages/LoginPage';
import { ReagentPage } from '../../pages/ReagentPage';
import { ReagentWorkflowPage } from '../../pages/ReagentWorkflowPage';
import { ReagentIndentPage } from '../../pages/ReagentIndentPage';
import { ReagentStockDashboardPage } from '../../pages/ReagentStockDashboardPage';
import { ProductLedgerPage } from '../../pages/ProductLedgerPage';
import {
  ADMIN_STORAGE_STATE,
  REAGENT_EXECUTIVE_STORAGE_STATE,
  REAGENT_INCHARGE_STORAGE_STATE,
  REAGENT_PURCHASE_OFFICER_STORAGE_STATE,
} from '../../utils/constants';

/**
 * The reagent round trip, end to end, for one brand extension.
 *
 * Fourteen stages, in the order the hospital performs them, and then the
 * reconciliation they were all run for:
 *
 * | # | Stage | Screen | Who |
 * | --- | --- | --- | --- |
 * | 01 | Baseline | Product Ledger, Current Stock | administrator |
 * | 02 | Masters | Brand Extension | administrator |
 * | 03 | Shortfall | ROL Dashboard | purchase officer |
 * | 04 | Requisition | Purchase Requisition | purchase officer |
 * | 05 | Approval, cut | Approve Purchase Requisition | **in-charge** |
 * | 06 | Order | Supplier Wise Order Generate, Purchase Order | purchase officer |
 * | 07 | **Receipt** | Stock Receive | purchase officer — **by hand** |
 * | 08 | Receipt seen | Stock Receive Dashboard, Current Stock, Ledger | administrator |
 * | 09 | Indent | Store Indent | **reagent executive** |
 * | 10 | Indent approval | Indent Review and Approval | in-charge |
 * | 11 | Issue | Issue | in-charge |
 * | 12 | Acknowledgement | Issue Acknowledgement | reagent executive |
 * | 13 | Consumption | Test Mapping, Reagent Consumption | administrator — **by hand** |
 * | 14 | Return | Return to Main Store, its acknowledgement | executive, then in-charge |
 *
 * The written form of all of this — the pre-conditions, the expected results,
 * the seven negative cases and the traceability back to `RM_*` and `RGW-*` —
 * is **test-cases/10-reagent-e2e.md**, and the stage numbers below are that
 * document's. Read it before changing anything here; the arithmetic is the
 * specification and this file is only one way of running it.
 *
 * ## How this differs from tests/Re-agent
 *
 * `tests/Re-agent` is the module's own suite: six spec files that take the
 * thirty-nine screens apart, one at a time, and assert that each carries what
 * it should. It deliberately drives almost no write path, because approving an
 * indent, issuing against it, placing an order and receiving stock all move
 * real inventory and none can be reversed from the UI.
 *
 * This file asks the one question that suite cannot: does a single quantity
 * survive the whole module intact? So it is one file, one item, one batch, one
 * browser tab, and it asserts the handover at each seam — that what the last
 * stage finished is exactly what the next stage was given — rather than every
 * control on every screen.
 *
 * ## Four quantities, each different from the one before it
 *
 * Asked 20 → approved 15 → received 15; then asked 10 → approved 6 → served 4
 * → acknowledged 4, less one returned. A round trip where every number is the
 * same number passes even when the app is carrying one figure forward and
 * ignoring the rest. The closing arithmetic is the whole point:
 *
 *   main store  =  O + 15 − 4 + 1  =  O + 12
 *   department  =  D + 4 − m − 1
 *
 * where `m` is the quantity one billed test draws. The Product Ledger is the
 * only screen in the module carrying a running balance, so it is the screen
 * that settles it — and until this file there was no page object for it at
 * all (`RM_NAV_01`).
 *
 * ## Nothing commits unless it is asked to
 *
 * `REAGENT_E2E_WRITE=1` is what lets stages 04, 05, 06, 09, 10, 11, 12 and 14
 * write. Without it they skip with a reason and the read-only stages still
 * run, which is a useful run on its own: it is the one that reconciles the
 * ledger against Current Stock and reports what the module is carrying today.
 *
 * Two stages are never automated, with or without the flag:
 *
 *   07  Stock Receive    creates inventory and a payable
 *   13  Consumption      consumes against a real patient's bill
 *
 * Both are performed by hand in the UAT window. Each prints exactly what to
 * type when it is skipped, and each **verifies what the hand did** when the
 * result is handed back — `REAGENT_E2E_SRV=<srv no>` for the receipt,
 * `REAGENT_E2E_CONSUMED=1` once a mapped test has been billed. That is the
 * honest division: the suite checks the arithmetic, a person takes the
 * decisions that cost money.
 *
 * ## Serial, and the account in the header
 *
 * The stages are each other's setup — there is no stock to indent until a
 * receipt has landed, nothing to serve until an indent has been approved — so
 * the file is serial: in order, one worker, on the tab the shared context
 * opens (fixtures/test.ts), and a stage that fails skips the ones after it. A
 * break reads as one red stage at the seam it broke rather than as fourteen.
 *
 * The account changes four times, because the module's one real control is
 * that the person who raises a document is not the person who approves it.
 * Each switch signs the previous account out through the header menu and saves
 * the new session to its own file, exactly as stage 06 of the diagnostic round
 * trip does for the pathologist.
 */

/** The four accounts the journey is handed between, and where each is saved. */
const ACCOUNTS = {
  [ROLE.admin]: { user: users.admin, state: ADMIN_STORAGE_STATE },
  [ROLE.executive]: { user: users.reagentExecutive, state: REAGENT_EXECUTIVE_STORAGE_STATE },
  [ROLE.inCharge]: { user: users.reagentInCharge, state: REAGENT_INCHARGE_STORAGE_STATE },
  [ROLE.purchaseOfficer]: { user: users.reagentPurchaseOfficer, state: REAGENT_PURCHASE_OFFICER_STORAGE_STATE },
} as const;

type AccountKey = keyof typeof ACCOUNTS;

/** Who currently has the browser, so a stage does not sign in over itself. */
let signedIn: AccountKey | '' = '';

/**
 * Hands the browser from one account to another and saves the new session.
 *
 * Signing out ends the session on the *server*, not just in this browser, so
 * the file the previous account came from is left holding a dead cookie. Each
 * switch therefore rewrites the file for the account it is switching **to**,
 * which is why there is one file per reagent role in utils/constants.
 *
 * The retry is the same reading the diagnostic round trip takes: a sign-in
 * POST on a loaded server can outrun the minute `expectLoggedIn` allows it and
 * land a moment after the wait gave up. So before trying again, ask the app
 * who it thinks is signed in — if the switch landed late there is nothing to
 * do but save the session.
 */
async function switchTo(page: Page, context: BrowserContext, key: AccountKey, attempts = 3): Promise<string> {
  const { user, state } = ACCOUNTS[key];
  const login = new LoginPage(page);
  const wanted = new RegExp(user.role, 'i');

  expect(
    user.password,
    `${user.username} has no password in test-data/users.json, so the ${user.role} stages cannot run. ` +
      `Fill it in or ask for the account — see test-cases/10-reagent-e2e.md, "Before the run".`,
  ).toBeTruthy();

  const whoIsSignedIn = async () => {
    await page.goto('/', { timeout: 120_000 }).catch(() => {});
    await page.waitForTimeout(5_000);
    return login.currentUser().catch(() => '');
  };

  for (let attempt = 1; ; attempt++) {
    try {
      const { from, to } = await login.switchTo(user.username, user.password);
      console.log(`signed out: ${from || '(nobody — the session had already lapsed)'}`);
      console.log(`now signed in as: ${to}`);
      expect(to, `the header should name the ${user.role}`).toMatch(wanted);

      await context.storageState({ path: state });
      console.log(`saved the ${user.role} session to ${state}`);
      signedIn = key;
      return to;
    } catch (error) {
      const who = await whoIsSignedIn();

      if (wanted.test(who)) {
        console.log(`the sign-in landed after the wait gave up; the header names "${who}"`);
        await context.storageState({ path: state });
        signedIn = key;
        return who;
      }

      if (attempt >= attempts) throw error;
      console.log(
        `signing the ${user.role} in did not land (attempt ${attempt} of ${attempts}); the header reads ` +
          `"${who || '(nobody)'}" — trying again`,
      );
    }
  }
}

/** Makes sure an account has the browser, and does nothing if it already does. */
async function signInAs(page: Page, context: BrowserContext, key: AccountKey) {
  if (signedIn === key) {
    console.log(`already signed in as the ${ACCOUNTS[key].user.role}`);
    return;
  }
  await switchTo(page, context, key);
}

/**
 * A grid's rows as objects, keyed by the column headers above them.
 *
 * The same reading `ReagentStockDashboardPage.records` takes, lifted out so
 * every screen in the journey can be read the same way: walk up from a row to
 * its own table rather than taking the page's first one, because a closed
 * Radzen lookup carries a grid of its own and it comes first in the document.
 */
async function records(rows: Locator): Promise<Record<string, string>[]> {
  if (!(await rows.count())) return [];

  const table = rows.first().locator('xpath=ancestor::table[1]');
  const headers = (await table.locator('th').allInnerTexts()).map((h) =>
    h.replace(/[\s↕]+/g, ' ').trim().toUpperCase(),
  );

  const out: Record<string, string>[] = [];
  for (const row of await rows.all()) {
    const cells = await row.locator('td').allInnerTexts();
    const record: Record<string, string> = {};
    cells.forEach((cell, i) => {
      if (headers[i]) record[headers[i]] = cell.replace(/\s+/g, ' ').trim();
    });
    out.push(record);
  }
  return out;
}

/** The first record whose any cell names the subject item. */
function findItem(rows: Record<string, string>[]): Record<string, string> | undefined {
  const wanted = new RegExp((PRODUCT.match ?? PRODUCT.query).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
  return rows.find((row) => Object.values(row).some((cell) => wanted.test(cell)));
}

/**
 * Types a quantity into a cell of a grid, found by the column above it.
 *
 * Typed, never filled. These are Blazor-bound inputs and `fill()` raises one
 * input event their binding does not act on — the model stays at the old
 * figure while the box visibly holds the new one, which is how an approval for
 * 6 commits as an approval for 10. `ReagentIndentPage.addLine` has the same
 * note for the same reason.
 *
 * The column is found by its header rather than by position, because the three
 * screens this drives — indent review, issue, issue acknowledgement — do not
 * agree on how many columns come before the editable one.
 */
async function setGridQuantity(grid: Locator, column: RegExp, value: number, rowIndex = 0) {
  const headers = (await grid.locator('th').allInnerTexts()).map((h) => h.replace(/[\s↕]+/g, ' ').trim());
  const index = headers.findIndex((h) => column.test(h));

  expect(index, `the grid has no ${column} column — it drew: ${headers.join(' | ')}`).toBeGreaterThan(-1);

  const cell = grid.locator('tbody tr').nth(rowIndex).locator('td').nth(index);
  const input = cell.locator('input').first();
  await expect(
    input,
    `the ${column} cell is not editable — this screen is where the quantity is decided, so it has to be`,
  ).toBeVisible({ timeout: 30_000 });

  await input.click();
  await input.fill('');
  await input.pressSequentially(String(value), { delay: 120 });
  await expect(input).toHaveValue(String(value));
  // Committing the cell: the binding writes back on blur as well as on change.
  await input.press('Tab');
}

/** What a reagent screen said, with the load chatter every one of them emits taken out. */
function confirmation(said: string[]): string[] {
  return said.filter((m) => !/fetched/i.test(m));
}

/** The balance the ledger closes on for one item in one store, as a number. */
async function ledgerBalance(page: Page, store: string, label: string): Promise<number> {
  const ledger = new ProductLedgerPage(page);
  await ledger.goto();
  await ledger.draw(PRODUCT, dateWindow(), store);
  await ledger.report(label);
  return ledger.closingBalance();
}

test.describe('Reagent round trip, end to end', () => {
  // Each stage is the next one's setup, so they run in order and a failure
  // skips what follows rather than reporting fourteen breaks for one cause.
  test.describe.configure({ mode: 'serial' });

  // ---------------------------------------------------------------------
  // 01 — Baseline
  //
  // Everything the run asserts afterwards is a difference from these two
  // figures, so they are read before a single document is raised. If the two
  // screens already disagree, the run has nothing to measure against and the
  // disagreement is itself the finding — which is why this stage asserts
  // rather than merely reports.
  // ---------------------------------------------------------------------
  test('01 — baseline: the ledger and Current Stock agree before anything moves', async ({ page, context }) => {
    test.setTimeout(600_000);
    await signInAs(page, context, ROLE.admin);

    const ledger = new ProductLedgerPage(page);
    await ledger.goto();

    const drawn = await ledger.draw(PRODUCT, dateWindow(), reagent.store.main);
    console.log(`the ledger drew ${drawn.rows} movement${drawn.rows === 1 ? '' : 's'} for ${drawn.picked}`);

    // The column list the survey of 23 Dec 2026 read off this screen. Asserted
    // because the reconciliation below is written against exactly these: a
    // ledger with no In/Out/Balance cannot settle anything.
    const columns = await ledger.columns();
    console.log(`product ledger columns: ${columns.join(' | ')}`);
    for (const wanted of [/type/i, /voucher/i, /^in$/i, /^out$/i, /balance/i]) {
      expect(columns.some((c) => wanted.test(c)), `the product ledger has no ${wanted} column`).toBe(true);
    }

    await ledger.report('main store, before the run');
    const openingMain = await ledger.closingBalance();
    expect(Number.isFinite(openingMain), 'the ledger closed on something that is not a number').toBe(true);

    // The ledger has to add up to itself before it is used to check anything
    // else: the running balance and the sum of the movements drawn are two
    // different calculations by the app, and a screen where they differ is
    // reporting one of them wrongly.
    const net = await ledger.netMovement();
    console.log(`main store: ledger closes at ${openingMain}; the movements drawn net to ${net}`);

    const stock = new ReagentStockDashboardPage(page, 'currentStock');
    await stock.goto();
    const store = await stock.loadStore(reagent.store.main);
    console.log(`current stock for: ${store}`);
    await stock.filterBy(PRODUCT.match ?? PRODUCT.query);

    const line = findItem(await stock.records());
    const onHand = line ? number(line['STOCK QTY']) : 0;
    console.log(`current stock says ${onHand}${line ? ` for "${line['ITEM NAME'] ?? ''}"` : ' (no line at all)'}`);

    expect(
      onHand,
      `the Product Ledger closes at ${openingMain} and Current Stock says ${onHand} for the same item in ` +
        `the same store. The run has nothing to measure against until those agree — that disagreement is ` +
        `the finding, and stage 01 stops on it by design.`,
    ).toBe(openingMain);

    // The department side, which stages 12 to 14 move. A department holding
    // none of the item yet is an ordinary answer, not a missing one.
    const openingDept = await ledgerBalance(page, reagent.store.department, 'department, before the run');
    console.log(`baseline — main store O = ${openingMain}, department D = ${openingDept}`);

    record({ openingMain, openingDept });
  });

  // ---------------------------------------------------------------------
  // 02 — Masters
  //
  // Three figures hang off the brand extension and everything downstream
  // reads one of them: the purchase price the receipt is checked against, the
  // sale price the valuation uses, and the reorder level the ROL dashboard
  // lists on.
  // ---------------------------------------------------------------------
  test('02 — the subject item carries purchase price, sale price and reorder level', async ({ page, context }) => {
    test.setTimeout(420_000);
    await signInAs(page, context, ROLE.admin);

    const master = new ReagentPage(page, 'brandExtensions');
    await master.goto();

    const columns = await master.columns();
    for (const wanted of [/code/i, /brand\s*name/i, /purchase\s*price/i, /sale\s*price/i, /rol/i]) {
      expect(columns.some((c) => wanted.test(c)), `the brand extension grid has no ${wanted} column`).toBe(true);
    }

    await master.searchGrid(PRODUCT.match ?? PRODUCT.query);
    const row = findItem(await records(master.rows));
    expect(
      row,
      `"${PRODUCT.match ?? PRODUCT.query}" is not in the brand extension master, so there is nothing to ` +
        `follow. Name an item that is, in test-data/reagent-e2e.json.`,
    ).toBeTruthy();

    console.log(`brand extension: ${Object.entries(row!).map(([k, v]) => `${k}=${v}`).join(', ')}`);

    const key = (want: RegExp) => Object.keys(row!).find((k) => want.test(k));
    const purchasePrice = number(row![key(/purchase\s*price/i) ?? '']);
    const salePrice = number(row![key(/sale\s*price/i) ?? '']);
    const reorderLevel = number(row![key(/^rol$/i) ?? key(/rol/i) ?? '']);

    console.log(`purchase price ${purchasePrice}, sale price ${salePrice}, reorder level ${reorderLevel}`);
    expect(Number.isFinite(purchasePrice), 'the item carries no purchase price').toBe(true);
    expect(Number.isFinite(salePrice), 'the item carries no sale price').toBe(true);
    expect(Number.isFinite(reorderLevel), 'the item carries no reorder level').toBe(true);
  });

  // ---------------------------------------------------------------------
  // 03 — Shortfall
  //
  // Three screens, one figure. The ROL dashboard's CurStock, the ledger's
  // closing balance and Current Stock's quantity are the same number read
  // three ways, and this is the first chance in the journey to catch them
  // disagreeing.
  // ---------------------------------------------------------------------
  test('03 — the ROL dashboard lists the item, and lists it truthfully', async ({ page, context }) => {
    test.setTimeout(420_000);
    await signInAs(page, context, ROLE.purchaseOfficer);

    const rol = new ReagentPage(page, 'rolDashboard');
    await rol.goto();

    const columns = await rol.columns();
    console.log(`ROL dashboard columns: ${columns.join(' | ')}`);
    expect(columns.some((c) => /^rol$/i.test(c)), 'no ROL column').toBe(true);
    expect(columns.some((c) => /cur\s*stock/i.test(c)), 'no current stock column').toBe(true);

    const row = findItem(await records(rol.rows));
    if (!row) {
      // Not a failure: an item at or above its reorder level is simply not on
      // this screen, and the journey's answer to that is stage 02's note —
      // raise the reorder level so there is something to find.
      console.log(
        `the subject item is not below its reorder level, so the ROL dashboard does not list it. ` +
          `Raise the reorder level on the brand extension (stage 02) to put it there.`,
      );
      return;
    }

    console.log(`ROL row: ${Object.values(row).join(' | ')}`);
    const key = (want: RegExp) => Object.keys(row).find((k) => want.test(k));
    const current = number(row[key(/cur\s*stock/i) ?? '']);
    const level = number(row[key(/^rol$/i) ?? '']);

    expect(
      current,
      `the ROL dashboard lists this item at ${current}, which is not below its reorder level of ${level}. ` +
        `Every row on this screen is supposed to be a genuine shortfall (RM_STK_04).`,
    ).toBeLessThan(level);

    const { openingMain } = handover();
    if (openingMain !== null) {
      expect(
        current,
        `the ROL dashboard says ${current} on hand and the Product Ledger closed at ${openingMain}. ` +
          `Two screens, one figure.`,
      ).toBe(openingMain);
    }
  });

  // ---------------------------------------------------------------------
  // 04 — Requisition
  //
  // The first stage that writes, and the first step toward a payable.
  // ---------------------------------------------------------------------
  test(`04 — a purchase requisition for ${QTY.requested} is raised`, async ({ page, context }) => {
    test.setTimeout(600_000);
    test.skip(
      !MAY_WRITE,
      'raising a requisition commits the hospital to buying something and cannot be reversed from the UI. ' +
        'Run with REAGENT_E2E_WRITE=1 in a UAT window.',
    );
    await signInAs(page, context, ROLE.purchaseOfficer);

    const pr = new ReagentPage(page, 'purchaseRequisition');
    await pr.goto();
    await pr.recordSnackbars();

    await pr.openTab(/add requisition/i).catch(() => console.log('no ADD REQUISITION tab — the form is the screen'));

    // Store first: the department list and the line grid's current-stock
    // figures are both read against it.
    const storeSelect = page.locator('select').nth(0);
    const stores = (await pr.optionsOf(storeSelect)).filter((s) => s && !/^select\s/i.test(s));
    expect(stores.length, 'the requisition offers no stores').toBeGreaterThan(0);
    const store =
      stores.find((s) => s.toLowerCase().includes(reagent.store.main.toLowerCase())) ?? stores[0];
    await storeSelect.selectOption({ label: store });
    console.log(`store: ${store}`);

    // Dept, by its label — the build surveyed draws this picker with no `name`
    // attribute at all, which is what RM_PRC_01 found.
    const dept = page
      .locator('div.form-group, .col')
      .filter({ has: page.locator('label').filter({ hasText: /^Dept$/ }) })
      .first()
      .locator('select')
      .first();

    const departments = (await pr.optionsOf(dept)).map((d) => d.replace(/\s+/g, ' ').trim());
    // RGW-PRC-03, still standing: the list opens on a lookup failure rendered
    // as a department, and it is selectable. Reported here rather than
    // asserted — this stage is raising a document, not filing that defect.
    departments
      .filter((d) => /not found/i.test(d))
      .forEach((d) => console.log(`  DEPT LIST OFFERS AN ERROR AS AN OPTION: "${d}" (RGW-PRC-03)`));

    const real = departments.filter((d) => d && !/^select\s/i.test(d) && !/not found/i.test(d));
    expect(real.length, 'the Dept list offers nothing but its placeholder and an error').toBeGreaterThan(0);
    await dept.selectOption({ label: real[0] });
    console.log(`dept: ${real[0]}`);

    if (reagent.supplier.query) {
      const picked = await pr.lookupFor(/^Supplier$/).pick(reagent.supplier.query, reagent.supplier.match);
      console.log(`supplier: ${picked}`);
    }

    // The line. The module's forms commit a line on **Enter in the quantity
    // box** rather than on a button — see the note on ReagentIndentPage — so
    // that is tried first, and an Add control is used where the screen has one.
    const before = await pr.rows.count();
    const picked = await pr.lookupFor(/^(Product|Item|Brand\s*Extension)$/).pick(PRODUCT.query, PRODUCT.match);
    console.log(`item: ${picked}`);

    const quantity = page.locator('#Qty_Piece, input[name*="Qty"], input[name*="Quantity"]').first();
    await expect(quantity, 'the requisition form has no quantity box').toBeVisible({ timeout: 30_000 });
    await quantity.click();
    await quantity.fill('');
    await quantity.pressSequentially(String(QTY.requested), { delay: 120 });
    await quantity.press('Enter');

    const add = page.getByRole('button', { name: /^(add|\+)$/i }).first();
    if ((await pr.rows.count()) === before && (await add.count())) {
      console.log('Enter did not add the line; the screen has an Add control, so pressing that');
      await add.click();
    }

    await expect(pr.rows, 'the item never reached the requisition line grid').toHaveCount(before + 1, {
      timeout: 30_000,
    });

    const line = findItem(await records(pr.rows));
    console.log(`requisition line: ${line ? Object.values(line).join(' | ') : '(unreadable)'}`);

    // The line has to show what is already in stock, or the approver in stage
    // 05 is deciding a quantity blind.
    const { openingMain } = handover();
    if (line && openingMain !== null) {
      const key = Object.keys(line).find((k) => /current\s*stock/i.test(k));
      if (key) {
        expect(
          number(line[key]),
          `the requisition line says ${line[key]} in stock where the ledger closed at ${openingMain}`,
        ).toBe(openingMain);
      }
    }

    await pr.clearSnackbars();
    await pr.button(/^save$/i).click();
    const said = confirmation(await pr.waitForSnackbar(/success|sav|requisition|please|required/i, 30_000));
    said.forEach((m) => console.log(`snackbar: ${m}`));

    expect(said.join(' '), 'the requisition was refused').not.toMatch(/please|required|select|at least one/i);
    expect(said.length, 'saving the requisition said nothing at all').toBeGreaterThan(0);

    // No requisition number is shown on the form, so the document is found on
    // the review queue by its store and date — the same way RM_IND_04 finds
    // the indent it raises. The number is recorded if the screen offers one.
    const number_ = said.join(' ').match(/\b(PR|REQ)[-/]?\d{3,}\b/i)?.[0] ?? '';
    if (number_) record({ requisitionNo: number_ });
  });

  // ---------------------------------------------------------------------
  // 05 — Approval, cut
  //
  // The cut is the test. 15 travels onward, not 20, and it has to be 15 on
  // every screen after this one.
  // ---------------------------------------------------------------------
  test(`05 — the requisition is approved at ${QTY.approved} of ${QTY.requested}`, async ({ page, context }) => {
    test.setTimeout(600_000);
    test.skip(!MAY_WRITE, 'approving a requisition is irreversible. Run with REAGENT_E2E_WRITE=1.');
    await signInAs(page, context, ROLE.inCharge);

    const review = new ReagentWorkflowPage(page, 'purchaseRequisitionReview');
    await review.goto();
    await review.recordSnackbars();

    const { from, to } = dateWindow();
    await review.setDateRange(from, to);
    const count = await review.load();
    console.log(`${count} requisition(s) awaiting approval`);
    expect(count, 'nothing is awaiting approval — run stage 04 first').toBeGreaterThan(0);

    // The triplet the approver decides on. All three have to be right at the
    // moment of approval, because they are the only thing they see.
    const columns = await review.columns();
    for (const wanted of [/stock\s*qty/i, /req\.?\s*qty/i, /approved\s*qty/i]) {
      expect(columns.some((c) => wanted.test(c)), `the approval queue has no ${wanted} column`).toBe(true);
    }

    const documents = await review.documentRows();
    documents.slice(0, 5).forEach((d) => console.log(`  ${d}`));

    // The newest document carrying the subject item. The queue sorts oldest
    // first on this build, so the one stage 04 raised is at the end.
    const mine = documents.reverse().find((d) => new RegExp(PRODUCT.match ?? PRODUCT.query, 'i').test(d));
    const opened = await review.openDocument(mine ?? documents[documents.length - 1]);
    console.log(`approving: ${opened}`);

    const lines = await review.lineRows();
    lines.forEach((l) => console.log(`  line: ${l}`));

    await setGridQuantity(review.lines, /approved\s*qty/i, QTY.approved);

    const said = confirmation(await review.commit(/success|approv|sav/i));
    said.forEach((m) => console.log(`snackbar: ${m}`));
    expect(said.length, 'the approval said nothing at all').toBeGreaterThan(0);

    // And the cut is what travels: the approved queue is the next screen, and
    // it must be carrying 15.
    const approved = new ReagentWorkflowPage(page, 'approvedPurchaseRequisition');
    await approved.goto();
    await approved.setDateRange(from, to);
    const queued = await approved.load();
    console.log(`${queued} requisition(s) approved and waiting to be ordered`);

    const row = findItem(await records(approved.rows));
    if (row) {
      console.log(`approved queue: ${Object.values(row).join(' | ')}`);
      const key = Object.keys(row).find((k) => /approved\s*qty|qty/i.test(k));
      if (key) {
        expect(
          number(row[key]),
          `the approval was cut to ${QTY.approved} and the approved queue is carrying ${row[key]}`,
        ).toBe(QTY.approved);
      }
    }
  });

  // ---------------------------------------------------------------------
  // 06 — Order
  // ---------------------------------------------------------------------
  test(`06 — the approved ${QTY.approved} becomes a purchase order`, async ({ page, context }) => {
    test.setTimeout(600_000);
    test.skip(!MAY_WRITE, 'a purchase order is a document a supplier is sent. Run with REAGENT_E2E_WRITE=1.');
    await signInAs(page, context, ROLE.purchaseOfficer);

    const { from, to } = dateWindow();

    const generate = new ReagentWorkflowPage(page, 'supplierWiseOrderGenerate');
    await generate.goto();
    await generate.recordSnackbars();
    // This screen draws no heading of any kind (RM_B_04), so the route is the
    // only confirmation of what it is.
    console.log(`heading: "${await generate.headingText()}" (RM_B_04 — four screens draw none)`);

    await generate.setDateRange(from, to);
    const waiting = await generate.load();
    console.log(`${waiting} approved requisition(s) available to order`);
    expect(waiting, 'nothing is waiting to be ordered — run stage 05 first').toBeGreaterThan(0);

    const documents = await generate.documentRows();
    const mine = documents.reverse().find((d) => new RegExp(PRODUCT.match ?? PRODUCT.query, 'i').test(d));
    await generate.openDocument(mine ?? documents[documents.length - 1]);

    const said = confirmation(await generate.commit(/success|generat|order|sav/i));
    said.forEach((m) => console.log(`snackbar: ${m}`));

    // The order as the dashboard sees it. One order, carrying the approved
    // quantity and nothing else.
    const dashboard = new ReagentWorkflowPage(page, 'purchaseOrderDashboard');
    await dashboard.goto();
    await dashboard.setDateRange(from, to);
    await dashboard.load();

    const orders = await records(dashboard.rows);
    const row = findItem(orders) ?? orders[orders.length - 1];
    expect(row, 'no purchase order reached the dashboard').toBeTruthy();
    console.log(`purchase order: ${Object.values(row).join(' | ')}`);

    const poKey = Object.keys(row).find((k) => /order\s*no|po\s*no/i.test(k));
    const purchaseOrderNo = poKey ? row[poKey] : '';
    expect(purchaseOrderNo, 'the order dashboard shows no order number to receive against').toBeTruthy();
    record({ purchaseOrderNo });
  });

  // ---------------------------------------------------------------------
  // 07 — Receipt. By hand, always.
  //
  // This is the one stage in the journey that creates inventory, and it
  // creates a payable at the same time. The suite never performs it; it prints
  // what to type and then checks what was typed.
  // ---------------------------------------------------------------------
  test(`07 — stock receive: ${QTY.received} units arrive against one batch`, async ({ page, context }) => {
    const { purchaseOrderNo } = handover();

    console.log('');
    console.log('  Stage 07 is performed by hand. On /reagent/stock-receive, as the purchase officer:');
    console.log(`    PO number    ${purchaseOrderNo || '(from stage 06)'}`);
    console.log(`    store        ${reagent.store.main}`);
    console.log(`    item         ${PRODUCT.match ?? PRODUCT.query}`);
    console.log(`    quantity     ${QTY.received}`);
    console.log(`    batch        ${batchNumber()}`);
    console.log(`    expiry       ${expiryDate().toLocaleDateString('en-GB')} (eight months out, deliberately)`);
    console.log('    invoice and challan numbers from the supplier bill');
    console.log('');
    console.log('  Then hand the SRV number back: REAGENT_E2E_SRV=<srv no>');
    console.log('');

    test.skip(
      !SRV,
      'stage 07 creates inventory and a payable, so it is never automated. Receive the stock by hand and ' +
        'hand the SRV number back through REAGENT_E2E_SRV to have this stage verify it.',
    );
    await signInAs(page, context, ROLE.admin);

    const dashboard = new ReagentWorkflowPage(page, 'stockReceiveDashboard');
    await dashboard.goto();
    const { from, to } = dateWindow();
    await dashboard.setDateRange(from, to);
    await dashboard.load();

    const rows = await records(dashboard.rows);
    const srv = rows.filter((row) => Object.values(row).some((cell) => cell.includes(SRV)));

    expect(
      srv.length,
      `SRV ${SRV} is not on the Stock Receive Dashboard for the last ${reagent.daysBack} days. ` +
        `Either the receipt did not save or the number is not this one.`,
    ).toBeGreaterThan(0);

    // Once, not twice. A second row for the same receipt is 15 units of stock
    // and a second payable that nobody authorised.
    expect(srv.length, `SRV ${SRV} appears ${srv.length} times on the dashboard. It may only appear once.`).toBe(1);
    console.log(`SRV ${SRV}: ${Object.values(srv[0]).join(' | ')}`);

    record({ srvNo: SRV });
  });

  // ---------------------------------------------------------------------
  // 08 — The receipt as the rest of the module sees it
  //
  // Three screens, and they have to agree. Reconciled against the ledger and
  // Current Stock rather than against the Stock Dashboard, whose two standing
  // defects (RM_B_01, RM_B_02) make it the wrong arbiter — but the Stock
  // Dashboard is opened anyway, because a defect reproducing on the run's own
  // data is worth having in the evidence.
  // ---------------------------------------------------------------------
  test(`08 — the receipt shows once, and three screens agree on O + ${QTY.received}`, async ({ page, context }) => {
    test.setTimeout(600_000);
    const { openingMain } = handover();
    test.skip(
      !SRV,
      'nothing has been received, so there is no receipt to see. Run stage 07 by hand and set REAGENT_E2E_SRV.',
    );
    test.skip(openingMain === null, 'stage 01 did not record an opening balance, so there is nothing to compare');

    await signInAs(page, context, ROLE.admin);
    const expected = openingMain! + QTY.received;

    const ledger = new ProductLedgerPage(page);
    await ledger.goto();
    await ledger.draw(PRODUCT, dateWindow(), reagent.store.main);
    await ledger.report('main store, after the receipt');

    const receipts = await ledger.movementsFor(SRV);
    expect(
      receipts.length,
      `the ledger carries ${receipts.length} movements for SRV ${SRV}. A receipt is one movement.`,
    ).toBe(1);

    const movement = receipts[0];
    const inKey = Object.keys(movement).find((k) => /^in$/i.test(k));
    expect(
      number(movement[inKey ?? '']),
      `the ledger has SRV ${SRV} bringing in ${movement[inKey ?? '']} where ${QTY.received} was received`,
    ).toBe(QTY.received);

    const balance = await ledger.closingBalance();
    expect(
      balance,
      `the ledger closes at ${balance} where the baseline of ${openingMain} plus ${QTY.received} received ` +
        `makes ${expected}`,
    ).toBe(expected);

    const stock = new ReagentStockDashboardPage(page, 'currentStock');
    await stock.goto();
    await stock.loadStore(reagent.store.main);
    await stock.filterBy(PRODUCT.match ?? PRODUCT.query);

    const line = findItem(await stock.records());
    expect(line, 'Current Stock has no line for the item that was just received').toBeTruthy();
    expect(
      number(line!['STOCK QTY']),
      `Current Stock says ${line!['STOCK QTY']} where the ledger closes at ${balance}`,
    ).toBe(expected);

    // The Stock Dashboard, read for the record rather than relied on.
    const dashboard = new ReagentStockDashboardPage(page, 'stockDashboard');
    await dashboard.goto();
    await dashboard.loadStore(reagent.store.main);
    await dashboard.filterBy(PRODUCT.match ?? PRODUCT.query);
    const dashboardLine = findItem(await dashboard.records());
    console.log(
      `stock dashboard says: ${dashboardLine ? Object.values(dashboardLine).join(' | ') : '(no line)'} ` +
        `— read for the record only, see RM_B_01 and RM_B_02`,
    );
  });

  // ---------------------------------------------------------------------
  // 09 — The lab asks
  //
  // There is no Add button on this screen. Enter in the quantity box is what
  // puts a line on the grid, which is the least discoverable thing in the
  // module (RM_B_09) and the reason ReagentIndentPage exists.
  // ---------------------------------------------------------------------
  test(`09 — the lab indents ${QTY.indented}`, async ({ page, context }) => {
    test.setTimeout(600_000);
    test.skip(!MAY_WRITE, 'raising an indent writes a document. Run with REAGENT_E2E_WRITE=1.');
    await signInAs(page, context, ROLE.executive);

    const indent = new ReagentIndentPage(page, 'reagentIndent');
    await indent.goto();
    await indent.recordSnackbars();

    const indentTo = await indent.selectIndentTo(reagent.store.main);
    const department = await indent.selectDepartment(reagent.store.department);
    const priority = await indent.selectPriority(reagent.store.priority);
    console.log(`indent to: ${indentTo}, department: ${department}, priority: ${priority}`);

    const { picked, lines } = await indent.addLine(PRODUCT.query, QTY.indented, PRODUCT.match);
    console.log(`line ${lines}: ${picked} x ${QTY.indented}`);

    const built = await indent.lines();
    built.forEach((l) => console.log(`  ${l.srl} | ${l.brandExtension} | ${l.quantity} | ${l.remarks}`));
    expect(number(built[0]?.quantity), 'the indent line is not carrying the quantity typed').toBe(QTY.indented);

    const { linesBefore, said } = await indent.saveIndent();
    confirmation(said).forEach((m) => console.log(`snackbar: ${m}`));
    console.log(`${linesBefore} line(s) saved — the grid emptying is the save; no indent number is shown`);
  });

  // ---------------------------------------------------------------------
  // 10 — The store decides
  // ---------------------------------------------------------------------
  test(`10 — the indent is approved at ${QTY.indentApproved} of ${QTY.indented}`, async ({ page, context }) => {
    test.setTimeout(600_000);
    test.skip(!MAY_WRITE, 'approving an indent moves the document along irreversibly. Run with REAGENT_E2E_WRITE=1.');
    await signInAs(page, context, ROLE.inCharge);

    const review = new ReagentWorkflowPage(page, 'indentReviewAndApproval');
    await review.goto();
    await review.recordSnackbars();

    const { from, to } = dateWindow();
    await review.setDateRange(from, to);
    const count = await review.load();
    console.log(`${count} indent(s) awaiting review`);
    expect(count, 'nothing is awaiting review — run stage 09 first').toBeGreaterThan(0);

    const columns = await review.columns();
    for (const wanted of [/stock\s*qty/i, /req\.?\s*qty/i, /approved\s*qty/i]) {
      expect(columns.some((c) => wanted.test(c)), `the indent review screen has no ${wanted} column`).toBe(true);
    }

    const documents = await review.documentRows();
    const opened = await review.openDocument(documents[documents.length - 1]);
    console.log(`reviewing: ${opened}`);

    const lines = await review.lineRows();
    lines.forEach((l) => console.log(`  line: ${l}`));

    // StockQty is read from the serving store at the moment of review, not
    // from when the indent was raised — so it has to be the post-receipt
    // figure, not the baseline.
    const { openingMain } = handover();
    if (openingMain !== null && SRV) {
      const line = (await records(review.lines.locator('tbody tr')))[0];
      const key = line && Object.keys(line).find((k) => /stock\s*qty/i.test(k));
      if (line && key) {
        console.log(
          `the review screen reads stock as ${line[key]}; read at the moment of review, after the receipt, ` +
            `it should be ${openingMain + QTY.received}`,
        );
      }
    }

    await setGridQuantity(review.lines, /approved\s*qty/i, QTY.indentApproved);

    const said = confirmation(await review.commit(/success|approv|sav/i));
    said.forEach((m) => console.log(`snackbar: ${m}`));
    expect(said.length, 'the indent approval said nothing at all').toBeGreaterThan(0);
  });

  // ---------------------------------------------------------------------
  // 11 — The store serves
  //
  // Four of the six. The store may serve in parts, and the indent has to stay
  // open for the outstanding two.
  // ---------------------------------------------------------------------
  test(`11 — ${QTY.served} of the approved ${QTY.indentApproved} are served`, async ({ page, context }) => {
    test.setTimeout(600_000);
    test.skip(!MAY_WRITE, 'issuing moves stock off a shelf. Run with REAGENT_E2E_WRITE=1.');
    await signInAs(page, context, ROLE.inCharge);

    const issue = new ReagentWorkflowPage(page, 'issue');
    await issue.goto();
    await issue.recordSnackbars();

    const { from, to } = dateWindow();
    await issue.setDateRange(from, to);
    const count = await issue.load();
    console.log(`${count} approved indent(s) available to issue`);
    expect(count, 'nothing is waiting to be issued — run stage 10 first').toBeGreaterThan(0);

    const documents = await issue.documentRows();
    const opened = await issue.openDocument(documents[documents.length - 1]);
    console.log(`issuing against: ${opened}`);

    await setGridQuantity(issue.lines, /served\s*qty/i, QTY.served);

    const said = confirmation(await issue.commit(/success|issu|sav/i));
    said.forEach((m) => console.log(`snackbar: ${m}`));

    const voucher = opened.match(/\b[A-Z]{0,4}[-/]?\d{6,}\b/)?.[0] ?? '';
    if (voucher) record({ issueVoucherNo: voucher });

    // The main store falls by what was served, not by what was approved.
    const { openingMain } = handover();
    if (openingMain !== null && SRV) {
      const balance = await ledgerBalance(page, reagent.store.main, 'main store, after the issue');
      expect(
        balance,
        `${QTY.served} were served against an approval for ${QTY.indentApproved}, so the main store should ` +
          `be at ${openingMain + QTY.received - QTY.served} and it is at ${balance}`,
      ).toBe(openingMain + QTY.received - QTY.served);
    }
  });

  // ---------------------------------------------------------------------
  // 12 — The lab receives
  //
  // Four left the store and four have to arrive. Across both stores the run
  // has created nothing and destroyed nothing.
  // ---------------------------------------------------------------------
  test(`12 — the lab acknowledges ${QTY.acknowledged}`, async ({ page, context }) => {
    test.setTimeout(600_000);
    test.skip(!MAY_WRITE, 'acknowledging an issue puts stock into a department. Run with REAGENT_E2E_WRITE=1.');
    await signInAs(page, context, ROLE.executive);

    const ack = new ReagentWorkflowPage(page, 'issueAcknowledgement');
    await ack.goto();
    await ack.recordSnackbars();
    console.log(`heading: "${await ack.headingText()}" (RM_B_04 — this is one of the four that draw none)`);

    const { from, to } = dateWindow();
    await ack.setDateRange(from, to);
    const count = await ack.load();
    console.log(`${count} issue(s) awaiting acknowledgement`);
    expect(count, 'nothing is awaiting acknowledgement — run stage 11 first').toBeGreaterThan(0);

    const columns = await ack.columns();
    for (const wanted of [/approved\s*qty/i, /served\s*qty/i, /acknowledged\s*qty/i]) {
      expect(columns.some((c) => wanted.test(c)), `the acknowledgement screen has no ${wanted} column`).toBe(true);
    }

    const documents = await ack.documentRows();
    const opened = await ack.openDocument(documents[documents.length - 1]);
    console.log(`acknowledging: ${opened}`);

    await setGridQuantity(ack.lines, /acknowledged\s*qty/i, QTY.acknowledged);

    const said = confirmation(await ack.commit(/success|acknowledg|sav/i));
    said.forEach((m) => console.log(`snackbar: ${m}`));

    const { openingDept } = handover();
    if (openingDept !== null) {
      const balance = await ledgerBalance(page, reagent.store.department, 'department, after acknowledgement');
      expect(
        balance,
        `${QTY.acknowledged} were acknowledged into the department, so it should be at ` +
          `${openingDept + QTY.acknowledged} and it is at ${balance}`,
      ).toBe(openingDept + QTY.acknowledged);
    }
  });

  // ---------------------------------------------------------------------
  // 13 — Consumption. By hand, always.
  //
  // This is the stage change request 14 was raised about: a discrepancy
  // between what the consumption screens report and what the stock actually
  // did. The ledger is the arbiter, because it is the only screen that says
  // which document drew the stock.
  // ---------------------------------------------------------------------
  test('13 — a billed test draws its mapped quantity, exactly once', async ({ page, context }) => {
    test.setTimeout(600_000);
    await signInAs(page, context, ROLE.admin);

    // The mapping is read whether or not a test has been billed: it is the `m`
    // the closing arithmetic needs, and reading it costs nothing.
    const mapping = new ReagentPage(page, 'reagentTestMapping');
    await mapping.goto();
    await mapping.searchGrid(PRODUCT.match ?? PRODUCT.query);

    const mapped = findItem(await records(mapping.rows));
    if (!mapped) {
      console.log(
        `"${PRODUCT.match ?? PRODUCT.query}" is not mapped to any test, so billing one draws nothing and ` +
          `stage 13 has nothing to measure. Map it, or name an item that is mapped in ` +
          `test-data/reagent-e2e.json — see test-cases/10-reagent-e2e.md, "The subject item".`,
      );
    } else {
      console.log(`test mapping: ${Object.values(mapped).join(' | ')}`);
      const key = Object.keys(mapped).find((k) => /qty|quantity/i.test(k));
      const mappedQuantity = key ? number(mapped[key]) : NaN;
      if (Number.isFinite(mappedQuantity)) record({ mappedQuantity });
    }

    console.log('');
    console.log('  Stage 13 is performed by hand: bill ONE test that is mapped to the subject item,');
    console.log('  on OPD Investigation Entry, then re-run this stage with REAGENT_E2E_CONSUMED=1.');
    console.log('');

    test.skip(
      !CONSUMED,
      'consuming draws against a real patient bill, so it is never automated. Bill one mapped test by hand ' +
        'and set REAGENT_E2E_CONSUMED=1 to have this stage verify what it drew.',
    );

    const { mappedQuantity, openingDept } = handover();
    expect(mappedQuantity, 'the mapped quantity could not be read, so there is nothing to check against').toBeTruthy();

    const consumption = new ReagentWorkflowPage(page, 'reagentConsumption');
    await consumption.goto();
    const { from, to } = dateWindow();
    await consumption.setDateRange(from, to).catch(() => console.log('the consumption screen has no date range'));
    await consumption.load().catch(() => console.log('the consumption screen has no Show button'));

    const consumed = findItem(await records(consumption.rows));
    console.log(`reagent consumption: ${consumed ? Object.values(consumed).join(' | ') : '(no line)'}`);

    // The ledger is the arbiter. One Out, of exactly the mapped quantity.
    const ledger = new ProductLedgerPage(page);
    await ledger.goto();
    await ledger.draw(PRODUCT, dateWindow(), reagent.store.department);
    await ledger.report('department, after consumption');

    const movements = await ledger.movements();
    const draws = movements.filter((row) => {
      const key = Object.keys(row).find((k) => /^out$/i.test(k));
      return key ? number(row[key]) > 0 : false;
    });
    draws.forEach((d) => console.log(`  OUT: ${Object.values(d).join(' | ')}`));

    expect(
      draws.length,
      `the department ledger carries ${draws.length} outward movements where one billed test should draw ` +
        `exactly one. Two is the double-count change request 14 was raised about.`,
    ).toBe(1);

    if (openingDept !== null) {
      const balance = await ledger.closingBalance();
      expect(
        balance,
        `the department should be at ${openingDept + QTY.acknowledged - mappedQuantity!} after one test drew ` +
          `${mappedQuantity}, and it is at ${balance}`,
      ).toBe(openingDept + QTY.acknowledged - mappedQuantity!);
    }
  });

  // ---------------------------------------------------------------------
  // 14 — Back up the chain
  //
  // One unit returns, and it only counts once the main store has acknowledged
  // it. The returned batch keeps its original expiry: a return that re-dates
  // stock is how expired stock becomes fresh stock on paper.
  // ---------------------------------------------------------------------
  test(`14 — ${QTY.returned} unit returns to the main store`, async ({ page, context }) => {
    test.setTimeout(600_000);
    test.skip(!MAY_WRITE, 'returning stock moves it between stores. Run with REAGENT_E2E_WRITE=1.');
    await signInAs(page, context, ROLE.executive);

    // Return to Main Store is the indent form with the direction reversed —
    // a store, a product lookup, a quantity committed on Enter — so it is
    // driven by the same object.
    const ret = new ReagentIndentPage(page, 'reagentIndent');
    await page.goto('/reagent/store-return');
    await expect(ret.ready).toBeVisible({ timeout: 90_000 });
    await ret.recordSnackbars();

    const { picked } = await ret.addLine(PRODUCT.query, QTY.returned, PRODUCT.match);
    console.log(`returning: ${picked} x ${QTY.returned}`);

    const { said } = await ret.saveIndent();
    confirmation(said).forEach((m) => console.log(`snackbar: ${m}`));

    // And the main store only rises once the return has been acknowledged.
    await signInAs(page, context, ROLE.inCharge);

    const ack = new ReagentWorkflowPage(page, 'storeReturnAcknowledgement');
    await ack.goto();
    await ack.recordSnackbars();

    const { from, to } = dateWindow();
    await ack.setDateRange(from, to);
    const count = await ack.load();
    console.log(`${count} return(s) awaiting acknowledgement`);
    expect(count, 'the return never reached the acknowledgement queue').toBeGreaterThan(0);

    const documents = await ack.documentRows();
    const opened = await ack.openDocument(documents[documents.length - 1]);
    console.log(`acknowledging return: ${opened}`);

    const voucher = opened.match(/\b[A-Z]{0,4}[-/]?\d{6,}\b/)?.[0] ?? '';
    if (voucher) record({ returnVoucherNo: voucher });

    const confirmed = confirmation(await ack.commit(/success|acknowledg|sav/i));
    confirmed.forEach((m) => console.log(`snackbar: ${m}`));
  });

  // ---------------------------------------------------------------------
  // REC-01 — The reconciliation
  //
  // This case is the reason the other fourteen were run.
  //
  //   main store  =  O + received − served + returned
  //   department  =  D + acknowledged − consumed − returned
  // ---------------------------------------------------------------------
  test('REC-01 — the ledger closes where the arithmetic says it should', async ({ page, context }) => {
    test.setTimeout(600_000);
    const { openingMain, openingDept, mappedQuantity } = handover();
    test.skip(openingMain === null || openingDept === null, 'stage 01 recorded no baseline to reconcile against');

    await signInAs(page, context, ROLE.admin);

    // Only the movements this run actually made are counted. A read-only run
    // reconciles the ledger against Current Stock and stops there, which is a
    // worthwhile answer in itself.
    const received = SRV ? QTY.received : 0;
    const served = MAY_WRITE ? QTY.served : 0;
    const acknowledged = MAY_WRITE ? QTY.acknowledged : 0;
    const returned = MAY_WRITE ? QTY.returned : 0;
    const consumed = CONSUMED && mappedQuantity ? mappedQuantity : 0;

    const expectedMain = openingMain! + received - served + returned;
    const expectedDept = openingDept! + acknowledged - consumed - returned;

    console.log('');
    console.log(`  main store  ${openingMain} + ${received} − ${served} + ${returned} = ${expectedMain}`);
    console.log(`  department  ${openingDept} + ${acknowledged} − ${consumed} − ${returned} = ${expectedDept}`);
    console.log('');

    const main = await ledgerBalance(page, reagent.store.main, 'main store, closing');
    expect(
      main,
      `the main store should close at ${expectedMain} and the ledger closes at ${main}. Every unit in that ` +
        `difference is stock the module cannot account for.`,
    ).toBe(expectedMain);

    const dept = await ledgerBalance(page, reagent.store.department, 'department, closing');
    expect(
      dept,
      `the department should close at ${expectedDept} and the ledger closes at ${dept}`,
    ).toBe(expectedDept);

    // And the running balance has to equal what Current Stock reports, in both
    // stores — the two figures are produced by different calculations in the
    // app and only agree when both are right.
    const stock = new ReagentStockDashboardPage(page, 'currentStock');
    await stock.goto();
    await stock.loadStore(reagent.store.main);
    await stock.filterBy(PRODUCT.match ?? PRODUCT.query);
    const line = findItem(await stock.records());
    expect(
      line ? number(line['STOCK QTY']) : 0,
      `Current Stock and the Product Ledger disagree about the main store at the end of the run`,
    ).toBe(main);
  });

  // ---------------------------------------------------------------------
  // REC-02 — Every voucher the ledger carries exists on the screen that wrote it
  //
  // A ledger row whose voucher cannot be found anywhere is a movement with no
  // document behind it.
  // ---------------------------------------------------------------------
  test('REC-02 — every voucher in the ledger exists on the screen that created it', async ({ page, context }) => {
    test.setTimeout(600_000);
    const { srvNo, issueVoucherNo, returnVoucherNo } = handover();

    const vouchers = [
      { number: srvNo, screen: 'stockReceiveDashboard' as const, what: 'the receipt' },
      { number: issueVoucherNo, screen: 'issueDashboard' as const, what: 'the issue' },
      { number: returnVoucherNo, screen: 'storeReturnAcknowledgement' as const, what: 'the return' },
    ].filter((v) => v.number);

    test.skip(!vouchers.length, 'this run produced no vouchers to trace');
    await signInAs(page, context, ROLE.admin);

    const { from, to } = dateWindow();
    const missing: string[] = [];

    for (const voucher of vouchers) {
      const screen = new ReagentWorkflowPage(page, voucher.screen);
      await screen.goto();
      await screen.setDateRange(from, to);
      await screen.load();

      const rows = await records(screen.rows);
      const found = rows.some((row) => Object.values(row).some((cell) => cell.includes(voucher.number)));
      console.log(`${voucher.what} ${voucher.number}: ${found ? 'found' : 'NOT FOUND'} on ${voucher.screen}`);
      if (!found) missing.push(`${voucher.what} ${voucher.number} is not on ${voucher.screen}`);
    }

    expect(missing, 'a movement in the ledger has no document behind it').toEqual([]);
  });

  // ---------------------------------------------------------------------
  // NEG-01 — Separation of duties
  //
  // The only control standing between a requisition and a payable, and no test
  // in the suite asserts it. Checked by URL as well as by menu: RM_B_12 has
  // the Supplier master served to roles whose menu withholds it, so "not on
  // the menu" is not evidence of "not reachable".
  // ---------------------------------------------------------------------
  test('NEG-01 — the account that raises a document cannot approve it', async ({ page, context }) => {
    test.setTimeout(420_000);
    await signInAs(page, context, ROLE.executive);

    const refusals = /access denied|not authorized|not authorised|unauthorized|forbidden/i;
    const offences: string[] = [];

    for (const route of ['/reagent/indent-review-and-approval', '/reagent/purchase-requisiontion-review']) {
      await page.goto(route, { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(8_000);

      const body = (await page.innerText('body').catch(() => '')).replace(/\s+/g, ' ');
      const refused = refusals.test(body);
      const approve = await page.getByRole('button', { name: /^(approve|save)$/i }).count();

      console.log(`${route}: ${refused ? 'refused' : 'served'}, ${approve} approve/save control(s)`);

      // Served *and* carrying the control that commits the approval is the
      // offence. Served but read-only is a weaker form of the same control and
      // is reported rather than failed.
      if (!refused && approve > 0) {
        offences.push(`${route} is served to the Reagent Executive with an approve control on it`);
      }
    }

    expect(
      offences,
      'the account that raises indents can also approve them. Separation of duties is the only control ' +
        'between a requisition and a payable (RGW-ACC-02).',
    ).toEqual([]);
  });
});
