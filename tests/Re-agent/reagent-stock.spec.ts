import { test, expect } from '../../fixtures/test';
import { ReagentPage } from '../../pages/ReagentPage';
import { ReagentStockDashboardPage } from '../../pages/ReagentStockDashboardPage';
import reagent from '../../test-data/reagent.json';

/**
 * RM_STK — the screens that report what is on the shelf.
 *
 * Five of them, and they answer slightly different questions: Reagent Stock
 * Dashboard and Sub-store Dashboard are the same report over the main store
 * and over a sub-store, Reagent Current Stock is the valuation, Expiry
 * Dashboard is what is about to go off, and ROL Dashboard is what needs
 * reordering. None of them changes anything, so this whole file is safe to run
 * against a live server as often as you like.
 *
 * The thing to know before reading it: **the two dashboards load nothing until
 * a store is chosen.** On arrival the picker reads "Select Store", every chip
 * reads 0 and the grid is empty — which is indistinguishable from a store that
 * has run out of everything. That is RM_STK_01's subject rather than an
 * obstacle to it.
 */

const STORE = reagent.store.preferred;

test.describe.configure({ mode: 'serial' });

test.describe('RM_STK — stock reporting', () => {
  /**
   * The empty state, which is the one an operator meets first.
   *
   * An empty grid under a row of zeroes is a reasonable thing to draw *if* the
   * screen also says it is waiting for a store. This checks what it actually
   * says.
   */
  test('RM_STK_01 — the stock dashboard waits for a store, and says so', async ({ page }) => {
    test.setTimeout(180_000);

    const dash = new ReagentStockDashboardPage(page, 'stockDashboard');
    await dash.goto();

    const onArrival = await dash.selectedStore();
    console.log(`the store picker opens on: ${JSON.stringify(onArrival)}`);

    // The picker used to open on a "Select Store" prompt and now opens blank,
    // so both are allowed: either says no store has been chosen, which is the
    // only thing this assertion is about. A real store name here would mean the
    // zeroes below belong to something, and the rest of the test would be
    // asking the wrong question.
    expect(
      onArrival === '' || /select/i.test(onArrival),
      `the dashboard opened with a store already chosen: "${onArrival}"`,
    ).toBe(true);

    const chips = await dash.statusChips();
    console.log(`on arrival: ${chips.map((c) => `${c.label}=${c.count}`).join(', ')}`);
    expect(chips.length, 'the status strip is missing').toBeGreaterThan(0);
    expect(chips.every((c) => c.count === 0), 'something is counted before a store is chosen').toBe(true);

    expect(await dash.rowCount()).toBe(0);

    // Whatever the screen puts in the empty grid is what the operator has to
    // go on. Recorded rather than asserted — see RM_B_03 for why it matters.
    const empty = (await dash.grid.innerText()).replace(/\s+/g, ' ').trim();
    console.log(`empty grid reads: ${JSON.stringify(empty.slice(0, 160))}`);
  });

  /**
   * With a store chosen, the chips are a partition of the grid: every row is
   * in stock, low, out of stock or expiring, and All is the total. If the
   * numbers do not add up the operator is being told to reorder against a
   * count that is not the count.
   */
  test('RM_STK_02 — the chips agree with the grid they filter', async ({ page }) => {
    test.setTimeout(300_000);

    const dash = new ReagentStockDashboardPage(page, 'stockDashboard');
    await dash.goto();

    const store = await dash.loadStore(STORE);
    console.log(`loaded store: ${store}`);

    const chips = await dash.statusChips();
    console.log(`chips: ${chips.map((c) => `${c.label}=${c.count}`).join(', ')}`);

    const labels = chips.map((c) => c.label);
    for (const wanted of reagent.dashboards.chips) {
      expect(labels, `the "${wanted}" chip is gone`).toContain(wanted);
    }

    const all = chips.find((c) => /^all$/i.test(c.label));
    expect(all, 'there is no All chip to total against').toBeTruthy();
    if (!all) return;

    if (all.count === 0) {
      console.log(`${store} holds nothing — the partition check has nothing to check`);
      return;
    }

    const inStock = chips.find((c) => /^in stock$/i.test(c.label))?.count ?? 0;
    const low = chips.find((c) => /^low/i.test(c.label))?.count ?? 0;
    const outOfStock = chips.find((c) => /out of stock/i.test(c.label))?.count ?? 0;
    console.log(`All=${all.count}, in stock=${inStock}, low=${low}, out of stock=${outOfStock}`);

    // The three states partition the list: an item is comfortably stocked,
    // down to its last two, or gone. "Expiring" cuts across them and is not
    // part of the total. If these stop adding up, the chip an operator
    // reorders by is counting something other than the rows behind it.
    expect(inStock + low + outOfStock, 'in stock + low + out of stock does not equal All').toBe(all.count);

    // And pressing a chip should leave the grid holding that many rows, up to
    // the page size.
    const shown = await dash.filterByChip(/out of stock/i);
    const pageSize = Number(await dash.pageSize.inputValue());
    console.log(`"Out of stock" chip says ${outOfStock}; the grid shows ${shown} (page size ${pageSize})`);
    expect(shown).toBe(Math.min(outOfStock, pageSize));
  });

  /**
   * The same report over a sub-store. Worth its own test because it is the one
   * that is populated on this server, so it is where the partition above is
   * actually exercised against real numbers.
   */
  test('RM_STK_03 — the sub-store dashboard reports a stocked store', async ({ page }) => {
    test.setTimeout(300_000);

    const dash = new ReagentStockDashboardPage(page, 'subStoreDashboard');
    await dash.goto();

    const store = await dash.loadStore(STORE);
    const chips = await dash.statusChips();
    console.log(`${store}: ${chips.map((c) => `${c.label}=${c.count}`).join(', ')}`);

    const records = await dash.records();
    console.log(`first rows:\n${records.slice(0, 5).map((r) => `  ${JSON.stringify(r)}`).join('\n')}`);

    if (!records.length) {
      console.log(`${store} is empty on this server; nothing further to check`);
      return;
    }

    // Every row's status has to match its own stock figure, or the colour an
    // operator reorders by means nothing.
    for (const row of records) {
      const qty = Number((row['CURRENT STOCK'] ?? '').replace(/[^\d.-]/g, ''));
      const status = (row['STATUS'] ?? '').toUpperCase();
      if (!Number.isFinite(qty) || !status) continue;

      if (qty === 0) {
        expect(status, `a row with 0 stock is marked ${status}`).toMatch(/OUT|STOCK OUT|NIL/);
      } else {
        expect(status, `a row with ${qty} in stock is marked ${status}`).not.toMatch(/OUT OF STOCK/);
      }
    }
  });

  /**
   * ROL Dashboard is a reorder list: it is supposed to hold exactly the brand
   * extensions whose current stock has fallen to or below their reorder level.
   * A row on it with plenty in stock is a purchase requisition nobody needed.
   */
  test('RM_STK_04 — every row on the ROL dashboard is actually below its reorder level', async ({ page }) => {
    test.setTimeout(180_000);

    const rol = new ReagentPage(page, 'rolDashboard');
    await rol.goto();

    const columns = await rol.columns();
    console.log(`ROL columns: ${columns.join(' | ')}`);
    expect(columns.some((c) => /^rol$/i.test(c))).toBe(true);
    expect(columns.some((c) => /curstock/i.test(c))).toBe(true);

    const rows = await rol.rowTexts();
    console.log(`${rows.length} items are listed as needing reorder`);

    const above: string[] = [];
    for (const row of await rol.rows.all()) {
      const cells = (await row.locator('td').allInnerTexts()).map((c) => c.replace(/\s+/g, ' ').trim());
      // SRL.NO | BRANDNAME | NAME | ROL | CURSTOCK
      const level = Number(cells[3]);
      const stock = Number(cells[4]);
      if (!Number.isFinite(level) || !Number.isFinite(stock)) continue;
      if (stock > level) above.push(`${cells[2]}: stock ${stock} > ROL ${level}`);
    }

    above.forEach((a) => console.log(`  NOT BELOW ROL: ${a}`));
    expect(above).toEqual([]);

    // The screen's one action generates a purchase requisition from this list,
    // which is the link into the procurement chain (RM_PRC).
    await expect(rol.button(/generate purchase requisition/i)).toBeVisible();
  });

  /**
   * Expiry Dashboard, which is the other reorder signal: what has to be used
   * or returned before it is worthless. Every row should carry a batch and an
   * expiry date — a row with neither is stock nobody can act on.
   *
   * Known defect: filtered to **Expired**, this screen lists two products with
   * no batch number and no expiry date in the cells at all. They are the same
   * two the dashboards disagree about in `RM_STK_07`, which points at the same
   * underlying batch records.
   *
   * Marked `test.fail`. See RM_B_11.
   */
  test.fail('RM_STK_05 — the expiry dashboard dates every batch it lists', async ({ page }) => {
    test.setTimeout(180_000);

    const expiry = new ReagentStockDashboardPage(page, 'expiryDashboard');
    await expiry.goto();

    // This screen has no Load button: choosing the store is what fetches. It
    // opens on "Select Item..." — a placeholder borrowed from somewhere else,
    // on a picker labelled Store — and until one is chosen the grid is empty,
    // which reads as "nothing is expiring" on the screen whose whole job is to
    // say what is. See RM_B_06.
    const store = await expiry.selectStore(STORE);
    console.log(`expiry dashboard store: ${store}`);
    const window = await expiry.optionsOf(expiry.subGroup);
    console.log(`expiry windows on offer: ${window.join(', ')}`);

    // Filtered to **Expired**, which is where the undated rows are. The screen
    // opens on "All (<= 90 days)", and a store with nothing due in ninety days
    // draws an empty grid — on which the assertion below has nothing to
    // contradict and this `test.fail` passes for the wrong reason, reading on
    // the report as though RM_B_11 had been fixed.
    const expired = window.find((w) => /^expired$/i.test(w));
    expect(expired, `no "Expired" window on offer. The screen offers: ${window.join(', ')}`).toBeTruthy();
    await expiry.subGroup.selectOption({ label: expired as string });
    await expiry.rowCount({ allowEmpty: true });

    const columns = await expiry.columns();
    console.log(`expiry columns: ${columns.join(' | ')}`);
    for (const wanted of [/product\s*name/i, /batch\s*no/i, /exp\.?\s*date/i, /cur\.?\s*stock/i]) {
      expect(columns.some((c) => wanted.test(c)), `no ${wanted} column`).toBe(true);
    }

    const rows = await expiry.rowTexts();
    console.log(`${rows.length} expired batches listed for ${store}`);

    // Nothing listed is not evidence either way, and this test is marked
    // `test.fail` — so passing on an empty grid would announce a defect fixed
    // that was never looked at. Skipped instead, saying which store was empty.
    test.skip(
      rows.length === 0,
      `${store} has no expired batches, so there is nothing here to date. Point ` +
        `reagent.json store.preferred at a store that has some.`,
    );

    const undated: string[] = [];
    for (const row of await expiry.rows.all()) {
      const cells = (await row.locator('td').allInnerTexts()).map((c) => c.replace(/\s+/g, ' ').trim());
      if (cells.length < 3) continue;
      // PRODUCT NAME | BATCHNO | EXP.DATE | ...
      if (!cells[2] || !/\d/.test(cells[2])) undated.push(`${cells[0]} (batch ${cells[1] || '-'})`);
    }

    undated.forEach((u) => console.log(`  NO EXPIRY DATE: ${u}`));
    expect(undated).toEqual([]);

    await expect(expiry.button(/^print$/i), 'the expiry list cannot be printed').toBeVisible();
  });

  /**
   * Known defect, and the worst one in the module: the two dashboards do not
   * agree about the same store's stock.
   *
   * Reagent Stock Dashboard and Sub-store Dashboard are the same report over
   * the same store, and for an item held in more than one batch they print
   * different expiry dates and different rates for it. The sub-store screen
   * says "EARLIEST EXPIRY" and means it; the other says "EXP. DATE" and shows
   * the batch that expires **last**.
   *
   * That is not cosmetic, because the expiry date is what the "Expiring ≤6
   * months" chip filters on. Reagent a month from expiry is reported as
   * twenty-nine months away and left off the list the lab reorders from.
   *
   * Marked `test.fail`. See RM_B_01 and RM_B_02 in the bug report.
   */
  test.fail('RM_STK_07 — both dashboards report the same store the same way', async ({ page }) => {
    test.setTimeout(600_000);

    /** The in-stock items of one dashboard, keyed by product and sub group. */
    const read = async (screen: 'stockDashboard' | 'subStoreDashboard') => {
      const dash = new ReagentStockDashboardPage(page, screen);
      await dash.goto();
      const store = await dash.loadStore(STORE);

      const sizes = await dash.pageSize.locator('option').allInnerTexts();
      const biggest = sizes.map((s) => s.trim()).pop();
      if (biggest) {
        await dash.pageSize.selectOption(biggest);
        await dash.rowCount();
      }

      // Only the stocked rows are comparable: a catalogue entry the store has
      // never held carries no batch, so there is nothing to disagree about.
      await dash.filterByChip(/^in stock$/i);
      const records = await dash.records();

      const held = new Map<string, Record<string, string>>();
      for (const row of records) {
        const name = row['BRAND NAME'] ?? row['PRODUCT'] ?? '';
        const group = row['SUB GROUP'] ?? '';
        if (name) held.set(`${name} / ${group}`.toUpperCase(), row);
      }
      console.log(`${screen} (${store}): ${held.size} items in stock`);
      return held;
    };

    const main = await read('stockDashboard');
    const sub = await read('subStoreDashboard');

    /** "02 Feb 2027" and "02/02/2027" are the same day written two ways. */
    const asDay = (text: string) => {
      const parsed = Date.parse(text.replace(/(\d{2})\/(\d{2})\/(\d{4})/, '$3-$2-$1'));
      return Number.isFinite(parsed) ? new Date(parsed).toISOString().slice(0, 10) : '';
    };

    const disagreements: string[] = [];
    for (const [key, mainRow] of main) {
      const subRow = sub.get(key);
      if (!subRow) continue;

      const mainExpiry = asDay(mainRow['EXP. DATE'] ?? '');
      const subExpiry = asDay(subRow['EARLIEST EXPIRY'] ?? '');
      if (mainExpiry && subExpiry && mainExpiry !== subExpiry) {
        disagreements.push(`${key}: expiry ${mainExpiry} vs ${subExpiry}`);
      }

      const mainRate = Number((mainRow['PURCHASE PRICE'] ?? '').replace(/[^\d.]/g, ''));
      const subRate = Number((subRow['PURCHASE RATE'] ?? '').replace(/[^\d.]/g, ''));
      if (Number.isFinite(mainRate) && Number.isFinite(subRate) && Math.abs(mainRate - subRate) > 1) {
        disagreements.push(`${key}: rate ${mainRate} vs ${subRate}`);
      }
    }

    disagreements.forEach((d) => console.log(`  DISAGREE: ${d}`));
    expect(disagreements).toEqual([]);
  });

  /**
   * Reagent Current Stock — the valuation report. Checked for the one thing a
   * valuation has to get right: stock value is quantity times rate.
   */
  test('RM_STK_06 — current stock values each line at quantity times rate', async ({ page }) => {
    test.setTimeout(300_000);

    const stock = new ReagentStockDashboardPage(page, 'currentStock');
    await stock.goto();

    const store = await stock.loadStore(STORE);
    console.log(`current stock for: ${store}`);

    const records = await stock.records();
    console.log(`${records.length} lines`);
    if (!records.length) {
      console.log(`${store} holds nothing; nothing to value`);
      return;
    }

    const wrong: string[] = [];
    for (const row of records.slice(0, 20)) {
      const qty = Number((row['STOCK QTY'] ?? '').replace(/[^\d.-]/g, ''));
      const rate = Number((row['PURCHASE RATE'] ?? '').replace(/[^\d.-]/g, ''));
      const value = Number((row['STOCK VALUE'] ?? '').replace(/[^\d.-]/g, ''));
      if (![qty, rate, value].every(Number.isFinite)) continue;

      // A taka of slack for the app's own rounding.
      if (Math.abs(qty * rate - value) > 1) {
        wrong.push(`${row['ITEM NAME']}: ${qty} x ${rate} = ${(qty * rate).toFixed(2)}, screen says ${value}`);
      }
    }

    wrong.forEach((w) => console.log(`  MIS-VALUED: ${w}`));
    expect(wrong).toEqual([]);
  });
});
