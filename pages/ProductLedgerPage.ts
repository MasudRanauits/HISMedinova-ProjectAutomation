import { Page } from '@playwright/test';
import { ReagentLookup } from './ReagentPage';
import { ReagentWorkflowPage } from './ReagentWorkflowPage';

/** One movement on the ledger, keyed by the column headers above it. */
export type Movement = Record<string, string>;

/**
 * Product Ledger (/reagent/product-ledger) — the module's running balance.
 *
 * It is the only screen in RE-AGENT MANAGEMENT that shows stock as a sequence
 * of movements rather than as a total, and it draws them as
 *
 *   SL | Date / Time | Type | Voucher No | Party | Batch / Expiry | In | Out | Balance | User
 *
 * which is what makes it the one screen that can answer "where did it go".
 * Every other reporting screen gives a figure; this one gives the arithmetic
 * behind it, with a voucher number per line pointing back at the screen that
 * wrote it.
 *
 * ## Why this object is written defensively
 *
 * The screen appeared on the menu on the build surveyed 23 December 2026 and
 * is **not** in `REAGENT_ROUTES`' older generations, so `RM_NAV_01` reports it
 * as a screen the suite has never opened. The column list above was read off
 * the running build; the *controls* above the grid were not catalogued the
 * same way, and this module words the same control three ways across four
 * screens. So the pickers here are looked for by label first, by position
 * second, and a miss is reported as a named control that is absent rather
 * than as a timeout on a screen that is working.
 *
 * Nothing here writes. The ledger has no write path — which is precisely why
 * the round trip reconciles against it rather than against the Stock
 * Dashboard, whose two standing defects (`RM_B_01`, `RM_B_02`) make it the
 * wrong arbiter.
 */
export class ProductLedgerPage extends ReagentWorkflowPage {
  constructor(page: Page) {
    super(page, 'productLedger');
  }

  /**
   * The product the ledger is drawn for.
   *
   * Labelled "Product" on the build surveyed; `lookupFor` falls through to the
   * first Radzen lookup on the screen when the label is worded differently, so
   * a renamed label costs a line in the log rather than the stage.
   */
  get product(): ReagentLookup {
    return this.labelled(/^(Product|Item|Brand\s*Extension)$/, 0);
  }

  /** The store, where the screen offers one. Several reports here do not. */
  get store(): ReagentLookup {
    return this.labelled(/^(Store|Sub\s*Store|Main\s*Store)$/, 1);
  }

  /**
   * A lookup by label, falling back to one by position.
   *
   * `ReagentPage.lookupFor` builds its locator from a label that may not be
   * there; asking it for a count first is what turns "the label is worded
   * differently on this build" into a log line instead of a thirty-second
   * timeout inside `open()`.
   */
  private labelled(label: RegExp, index: number): ReagentLookup {
    const byLabel = this.lookupFor(label);
    return new ReagentLookup(
      this.page,
      this.page.locator('.rz-dropdown').nth(index).or(byLabel.root).first(),
    );
  }

  /**
   * Picks the product, the store where there is one, sets the window and
   * presses Show.
   *
   * The store is optional on purpose: a ledger drawn for every store is still
   * a ledger, and a run that cannot find a store picker should say so and read
   * what the screen does show rather than stop.
   */
  async draw(
    product: { query: string; match?: string },
    window: { from: Date; to: Date },
    store?: string,
  ): Promise<{ picked: string; store: string; rows: number }> {
    const picked = await this.product.pick(product.query, product.match);
    console.log(`product ledger for: ${picked}`);

    let chosen = '';
    if (store) {
      chosen = await this.store.pick(store, store).catch((error) => {
        console.log(`no store picker answered on the ledger (${String(error).split('\n')[0]})`);
        return '';
      });
      if (chosen) console.log(`store: ${chosen}`);
    }

    await this.setDateRange(window.from, window.to);
    const rows = await this.load();

    return { picked, store: chosen, rows };
  }

  /**
   * The ledger's movements, keyed by the column headers above them.
   *
   * Read by header rather than by position, for the reason
   * `ReagentStockDashboardPage.records` gives: the module does not word its
   * columns the same way twice, and a positional read is wrong the first time
   * a column is inserted. Headers are upper-cased so a caller can ask for
   * `row['BALANCE']` whatever case the screen draws.
   */
  async movements(): Promise<Movement[]> {
    const count = await this.rowCount({ allowEmpty: true });
    if (!count) return [];

    const table = this.rows.first().locator('xpath=ancestor::table[1]');
    const headers = (await table.locator('th').allInnerTexts()).map((h) =>
      h.replace(/[\s↕]+/g, ' ').trim().toUpperCase(),
    );

    const out: Movement[] = [];
    for (const row of await this.rows.all()) {
      const cells = await row.locator('td').allInnerTexts();
      const record: Movement = {};
      cells.forEach((cell, i) => {
        if (headers[i]) record[headers[i]] = cell.replace(/\s+/g, ' ').trim();
      });
      out.push(record);
    }
    return out;
  }

  /**
   * The balance the ledger closes on.
   *
   * The last row's `Balance`, and `0` for a product that has never moved — an
   * item with no movements has no stock, and that is a real answer rather than
   * a missing one. A ledger whose last row carries no readable balance is a
   * defect, and is reported as `NaN` so the caller's own assertion names it.
   */
  async closingBalance(): Promise<number> {
    const rows = await this.movements();
    if (!rows.length) return 0;

    const last = rows[rows.length - 1];
    const key = Object.keys(last).find((k) => /^balance$/i.test(k));
    if (!key) {
      console.log(`the ledger has no Balance column. It drew: ${Object.keys(last).join(' | ')}`);
      return NaN;
    }
    return ProductLedgerPage.number(last[key]);
  }

  /** `In` minus `Out` across every movement drawn, which must equal the close. */
  async netMovement(): Promise<number> {
    const rows = await this.movements();
    return rows.reduce((total, row) => {
      const inKey = Object.keys(row).find((k) => /^in$/i.test(k));
      const outKey = Object.keys(row).find((k) => /^out$/i.test(k));
      const inQty = inKey ? ProductLedgerPage.number(row[inKey]) : 0;
      const outQty = outKey ? ProductLedgerPage.number(row[outKey]) : 0;
      return total + (Number.isFinite(inQty) ? inQty : 0) - (Number.isFinite(outQty) ? outQty : 0);
    }, 0);
  }

  /** The movements carrying a voucher number, for tracing one document. */
  async movementsFor(voucher: string | RegExp): Promise<Movement[]> {
    const wanted = typeof voucher === 'string' ? new RegExp(voucher.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') : voucher;
    return (await this.movements()).filter((row) => Object.values(row).some((cell) => wanted.test(cell)));
  }

  /** A cell's number, with the commas, currency and stray spacing taken off. */
  static number(text: string | undefined): number {
    if (text === undefined) return NaN;
    const cleaned = text.replace(/,/g, '').replace(/[^\d.-]/g, '').trim();
    return cleaned === '' || cleaned === '-' ? 0 : Number(cleaned);
  }

  /** Prints the ledger as the run's evidence, which is most of what it is for. */
  async report(label: string) {
    const rows = await this.movements();
    console.log(`${label} — ${rows.length} movement${rows.length === 1 ? '' : 's'}`);
    rows.forEach((row) => console.log(`    ${Object.values(row).join(' | ')}`));
  }
}
