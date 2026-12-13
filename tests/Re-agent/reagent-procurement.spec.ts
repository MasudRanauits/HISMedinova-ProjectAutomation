import { test, expect } from '../../fixtures/test';
import { ReagentPage } from '../../pages/ReagentPage';
import { ReagentWorkflowPage } from '../../pages/ReagentWorkflowPage';

/**
 * RM_PRC — the procurement chain, which is how stock reaches the main store.
 *
 * Eight screens, and the order matters because each one only offers what the
 * one before it produced:
 *
 *   Purchase Requisition         the store asks to buy something
 *   Approve Purchase Requisition the approver cuts or confirms the quantity
 *   Approved Purchase Requisition  the approved ones, waiting to be ordered
 *   Supplier Wise Order Generate   splits a requisition across suppliers
 *   Purchase Order                 the order actually placed
 *   Purchase Order Dashboard       what has been ordered and its status
 *   Stock Receive                  the goods arrive against the PO, with
 *                                  batch, expiry, discount and VAT
 *   Stock Receive Dashboard        the SRVs, with the supplier's bill
 *
 * **Nothing in this file writes.** A purchase requisition commits the hospital
 * to buying something, a purchase order is a document a supplier is sent, and
 * a stock receipt both creates inventory and creates a payable — none of the
 * three can be reversed from the UI. So the chain is checked the way it can
 * safely be checked: that each screen carries the fields the next one needs,
 * that the documents already in the system are internally consistent, and
 * that the one validation that can be provoked without saving is provoked.
 */

/** A fortnight, which is long enough for this server to have documents in it. */
const today = new Date();
const fortnightAgo = new Date(today.getTime() - 14 * 24 * 60 * 60 * 1000);

test.describe.configure({ mode: 'serial' });

test.describe('RM_PRC — requisition to receipt', () => {
  /**
   * The requisition form. Its two tabs are the whole screen: ADD REQUISITION
   * raises one, VERIFY REQUISITION is where it is checked before it goes.
   */
  test('RM_PRC_01 — the requisition form carries store, supplier, terms and a payment basis', async ({ page }) => {
    test.setTimeout(240_000);

    const pr = new ReagentPage(page, 'purchaseRequisition');
    await pr.goto();

    await expect(pr.tab(/add requisition/i)).toBeVisible();
    await expect(pr.tab(/verify requisition/i)).toBeVisible();

    const stores = await pr.optionsOf(page.locator('select').nth(0));
    console.log(`the requisition can be raised for ${stores.length} stores`);
    expect(stores.length).toBeGreaterThan(1);

    // Cash or credit decides whether the order needs a supplier up front, so
    // both have to be on the form.
    await expect(page.getByText(/^\s*cash\s*$/i).first(), 'no Cash option').toBeVisible();
    await expect(page.getByText(/^\s*credit\s*$/i).first(), 'no Credit option').toBeVisible();

    await expect(page.locator('[name="model.Note"]'), 'no Note field').toHaveCount(1);
    await expect(page.locator('[name="model.TermsOfCondition"]'), 'no Terms Of Condition field').toHaveCount(1);
    await expect(page.locator('[name="model.StoreDeptId"]'), 'no department picker').toHaveCount(1);

    const columns = await pr.columns();
    console.log(`requisition columns: ${columns.join(' | ')}`);
    // The requisition line has to show what is already in stock, or the
    // approver is deciding a quantity blind.
    expect(columns.some((c) => /current\s*stock/i.test(c)), 'the line grid does not show current stock').toBe(true);
    expect(columns.some((c) => /quantity/i.test(c))).toBe(true);
    expect(columns.some((c) => /total\s*price/i.test(c))).toBe(true);
  });

  /**
   * An empty Save on the requisition form, which is the one write-path
   * validation that can be tested without creating a document: with no store,
   * no supplier and no lines, pressing Save must not raise anything.
   */
  test('RM_PRC_02 — an empty requisition is refused', async ({ page }) => {
    test.setTimeout(240_000);

    const pr = new ReagentPage(page, 'purchaseRequisition');
    await pr.goto();
    await pr.recordSnackbars();

    const save = pr.button(/^save$/i);
    await expect(save).toBeVisible();

    await pr.clearSnackbars();
    await save.click();
    const said = await pr.waitForSnackbar(/please|required|select|fill|item/i, 20_000);
    said.forEach((m) => console.log(`snackbar: ${m}`));

    // "Please fill grid." is the refusal. Note what else is in the list:
    // every one of these screens announces "Successful Fetched!" on load, so
    // a test that looks for the absence of the word "success" here fails
    // against a screen that refused correctly.
    expect(said.length, 'pressing Save on an empty requisition said nothing at all').toBeGreaterThan(0);
    expect(said.join(' '), 'an empty requisition was not refused — it may have been raised').toMatch(
      /please fill|required|select/i,
    );
    expect(said.join(' '), 'an empty requisition appears to have been saved').not.toMatch(
      /sav(ed|e)\s*success|successfully\s*sav|requisition\s*(created|generated)/i,
    );
  });

  /**
   * The approval queue. Like the indent review screen, what matters is that
   * the approver can see the three numbers they are deciding between.
   */
  test('RM_PRC_03 — the approval queue shows stock, requested and approved quantities', async ({ page }) => {
    test.setTimeout(240_000);

    const review = new ReagentWorkflowPage(page, 'purchaseRequisitionReview');
    await review.goto();

    const columns = await review.columns();
    console.log(`approval columns: ${columns.join(' | ')}`);
    for (const wanted of [/requisition\s*no/i, /stockqty/i, /req\.?\s*qty/i, /approvedqty/i]) {
      expect(columns.some((c) => wanted.test(c)), `no ${wanted} column`).toBe(true);
    }

    await review.setDateRange(fortnightAgo, today);
    console.log(`requisitions awaiting approval: ${await review.load()}`);

    await expect(review.action, 'there is no Approve button').toBeVisible();
  });

  /**
   * Approved Purchase Requisition is the hand-off into ordering, and its "PR
   * GENERATED" column is what stops the same requisition being ordered twice.
   */
  test('RM_PRC_04 — approved requisitions carry an order status', async ({ page }) => {
    test.setTimeout(240_000);

    const approved = new ReagentWorkflowPage(page, 'approvedPurchaseRequisition');
    await approved.goto();

    const columns = await approved.columns();
    console.log(`approved columns: ${columns.join(' | ')}`);
    for (const wanted of [/requisitionno/i, /order\s*status/i, /pr\s*generated/i]) {
      expect(columns.some((c) => wanted.test(c)), `no ${wanted} column`).toBe(true);
    }

    await approved.setDateRange(fortnightAgo, today);
    const listed = await approved.load();
    console.log(`${listed} approved requisitions in the last fortnight`);
    (await approved.documentRows()).slice(0, 10).forEach((r) => console.log(`  ${r}`));
  });

  /**
   * The purchase order form. The rate and quantity on it are what the supplier
   * is held to, so both have to be editable and the order number present.
   */
  test('RM_PRC_05 — the purchase order form carries an order no, a rate and a quantity', async ({ page }) => {
    test.setTimeout(240_000);

    const po = new ReagentPage(page, 'purchaseOrder');
    await po.goto();

    await expect(po.tab(/add order/i)).toBeVisible();
    await expect(po.tab(/verify order/i)).toBeVisible();

    await expect(page.locator('[name="model.OrderNo"]'), 'no order number field').toHaveCount(1);
    await expect(page.locator('#Qty'), 'no quantity field').toHaveCount(1);
    await expect(page.locator('[name="_SelectedBrandItem.PurchasePrice"]'), 'no rate field').toHaveCount(1);

    const columns = await po.columns();
    console.log(`purchase order columns: ${columns.join(' | ')}`);
    expect(columns.some((c) => /p\.?\s*rate/i.test(c))).toBe(true);
    expect(columns.some((c) => /s\.?\s*rate/i.test(c))).toBe(true);
  });

  /**
   * Stock Receive is the screen that creates inventory, and it is the only one
   * in the module that asks for a batch and an expiry date. Both are what the
   * Expiry Dashboard later reports on, so a receipt that can be saved without
   * them is stock that can never be tracked.
   */
  test('RM_PRC_06 — stock receive asks for the batch, expiry and the supplier bill', async ({ page }) => {
    test.setTimeout(240_000);

    const receive = new ReagentPage(page, 'stockReceive');
    await receive.goto();

    await expect(page.locator('[name="PONO"]'), 'no PO number box').toHaveCount(1);
    await expect(page.locator('[name="model.SupplierInvoiceNo"]'), 'no supplier bill no').toHaveCount(1);
    await expect(page.locator('[name="model.SupplierChallanNo"]'), 'no challan no').toHaveCount(1);
    await expect(page.locator('[name="model.StoreId"]'), 'no receiving store').toHaveCount(1);

    // The batch and expiry live on the per-line modal rather than the form.
    await expect(page.locator('[name="ModalBatchNo"]'), 'no batch no').toHaveCount(1);
    await expect(page.locator('[name="ModalExpDate"]'), 'no expiry date').toHaveCount(1);

    // The money: discount, VAT and a grand total the payable is raised from.
    for (const name of ['DiscPercent', 'VatPercent', 'GTotal', 'DueAmount']) {
      await expect(page.locator(`[name="${name}"]`), `no ${name} field`).toHaveCount(1);
    }

    const columns = await receive.columns();
    console.log(`stock receive columns: ${columns.join(' | ')}`);
    expect(columns.some((c) => /exp\.?\s*date/i.test(c))).toBe(true);

    // Save Draft is what makes this screen recoverable — a receipt is long
    // enough to type that losing it to a dropped circuit matters.
    await expect(receive.button(/save draft/i), 'no Save Draft').toBeVisible();
    await expect(receive.button(/draft list/i), 'no Draft List').toBeVisible();
  });

  /**
   * An empty Save on the receiving screen. Same reasoning as RM_PRC_02, and
   * more important here: this is the screen that would create stock out of
   * nothing.
   */
  test('RM_PRC_07 — an empty stock receipt is refused', async ({ page }) => {
    test.setTimeout(240_000);

    const receive = new ReagentPage(page, 'stockReceive');
    await receive.goto();
    await receive.recordSnackbars();

    await receive.clearSnackbars();
    await receive.button(/^save$/i).click();
    const said = await receive.waitForSnackbar(/please|required|select|fill|item|supplier/i, 20_000);
    said.forEach((m) => console.log(`snackbar: ${m}`));

    expect(said.length, 'pressing Save on an empty receipt said nothing at all').toBeGreaterThan(0);
    expect(said.join(' '), 'an empty receipt was not refused').toMatch(/please fill|required|select|supplier/i);
    expect(said.join(' '), 'an empty receipt appears to have created stock').not.toMatch(
      /sav(ed|e)\s*success|successfully\s*sav|srv\s*(created|generated)/i,
    );
  });

  /**
   * Known defect: the store picker lists the same name more than once.
   *
   * The requisition screen is where the whole store list is on offer — thirty
   * of them, against the seven an indent may be raised to — and three of those
   * names appear twice. They are different stores with different stock, and on
   * this picker there is nothing to tell them apart: an operator choosing
   * "General Store" is choosing one of two at random, and the requisition goes
   * to whichever the list happened to put first.
   *
   * Marked `test.fail`. See RM_B_05.
   */
  test.fail('RM_PRC_09 — every store on the requisition picker can be told apart', async ({ page }) => {
    test.setTimeout(240_000);

    const pr = new ReagentPage(page, 'purchaseRequisition');
    await pr.goto();

    const names = (await pr.optionsOf(page.locator('select').nth(0))).filter(
      (s) => s && !/^select\s/i.test(s),
    );
    console.log(`${names.length} stores on the requisition picker`);

    const seen = new Map<string, number>();
    names.forEach((n) => seen.set(n, (seen.get(n) ?? 0) + 1));
    const duplicated = [...seen.entries()].filter(([, n]) => n > 1);

    duplicated.forEach(([name, n]) => console.log(`  DUPLICATE STORE: "${name}" appears ${n} times`));
    expect(duplicated.map(([name]) => name)).toEqual([]);
  });

  /**
   * The two dashboards at the end of the chain, read for consistency: an SRV
   * has to name the supplier's bill it was received against, and a PO has to
   * carry a status.
   */
  test('RM_PRC_08 — the receive and order dashboards trace their documents', async ({ page }) => {
    test.setTimeout(300_000);

    const srv = new ReagentWorkflowPage(page, 'stockReceiveDashboard');
    await srv.goto();

    const srvColumns = await srv.columns();
    console.log(`stock receive dashboard: ${srvColumns.join(' | ')}`);
    for (const wanted of [/srv\s*no/i, /supplier/i, /bill\s*no/i, /invoice\s*amount/i]) {
      expect(srvColumns.some((c) => wanted.test(c)), `no ${wanted} column`).toBe(true);
    }

    await srv.setDateRange(fortnightAgo, today);
    const receipts = await srv.load();
    console.log(`${receipts} stock receipts in the last fortnight`);
    (await srv.documentRows()).slice(0, 10).forEach((r) => console.log(`  ${r}`));

    const po = new ReagentWorkflowPage(page, 'purchaseOrderDashboard');
    await po.goto();

    const poColumns = await po.columns();
    console.log(`purchase order dashboard: ${poColumns.join(' | ')}`);
    for (const wanted of [/order\s*no/i, /supplier\s*name/i, /status/i]) {
      expect(poColumns.some((c) => wanted.test(c)), `no ${wanted} column`).toBe(true);
    }

    await po.setDateRange(fortnightAgo, today);
    console.log(`${await po.load()} purchase orders in the last fortnight`);
  });
});
