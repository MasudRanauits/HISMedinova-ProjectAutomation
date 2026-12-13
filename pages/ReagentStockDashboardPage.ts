import { Locator, Page, expect } from '@playwright/test';
import { ReagentScreen } from '../utils/constants';
import { settledCount, settledTexts } from '../utils/blazor';
import { ReagentPage } from './ReagentPage';

/** One chip of the status strip, and the number on it. */
export type StatusChip = { label: string; count: number };

/**
 * The stock dashboards — Reagent Stock Dashboard and Sub-store Dashboard.
 *
 * Both are a store picker, a sub-group picker, a free-text box, a **Load**
 * button and a strip of status chips (All / In stock / Low / Expiring / Out of
 * stock) that double as filters. Reagent Current Stock is the same shape with
 * no chips, so it uses this too.
 *
 * The one thing to know before reading the suite: **nothing loads until a
 * store is chosen**. On arrival the store picker reads "Select Store", every
 * chip reads 0 and the grid is empty — which looks exactly like a store with
 * no stock in it, and is not. `loadFirstStore` is what gets these screens into
 * a state worth asserting on.
 */
export class ReagentStockDashboardPage extends ReagentPage {
  readonly store: Locator;
  readonly subGroup: Locator;
  readonly filter: Locator;
  readonly load: Locator;
  readonly clear: Locator;
  readonly chips: Locator;

  constructor(page: Page, screen: ReagentScreen) {
    super(page, screen);

    // These are plain `<select>`s rather than Radzen lookups, and they are not
    // labelled — the store is the first on the screen and the sub group the
    // second, with the two paginator selects after them.
    this.store = page.locator('select').nth(0);
    this.subGroup = page.locator('select').nth(1);

    // Each dashboard words its own placeholder, so this matches the shape they
    // share rather than any one of them.
    this.filter = page.locator('input[placeholder*="sub group"], input[placeholder*="Search item"]').first();
    this.load = page.getByRole('button', { name: /^load$/i }).first();
    this.clear = page.getByRole('button', { name: /^clear$/i }).first();
    // The two dashboards are near-identical screens written twice: the main
    // store's chips are `.rsd-chip`, the sub-store's `.ssd-chip`, and its grid
    // is `table.ssd-grid` where the other is a Radzen one. Nothing shared
    // between them can assume either.
    this.chips = page.locator('.rsd-chip, .ssd-chip');
  }

  /** The store names on offer, "Select Store" included. */
  async stores(): Promise<string[]> {
    return this.optionsOf(this.store);
  }

  /**
   * The store the picker is showing.
   *
   * Read off the selected option's text rather than the select's value: the
   * placeholder option is not valueless here — it carries an id like any other
   * — so `inputValue()` cannot tell "Select Store" from a real store.
   */
  async selectedStore(): Promise<string> {
    const label = await this.store.locator('option:checked').first().innerText();
    return label.replace(/\s+/g, ' ').trim();
  }

  /**
   * Chooses a store and presses Load, then waits for the grid to settle.
   *
   * Returns the store it chose. `preferred` is matched loosely so a caller can
   * ask for "Dhanmondi" rather than the full "Dhanmondi Branch Re-agent
   * Store"; when nothing matches it falls through to the first real store,
   * which keeps the suite running against a server whose store list differs.
   */
  async loadStore(preferred?: string): Promise<string> {
    const options = await this.stores();
    // Reagent Stock Dashboard opens on a "Select Store" placeholder; the
    // sub-store one has no placeholder and opens on a real store already.
    const real = options.filter((o) => o && !/^select\s/i.test(o));
    expect(real.length, 'the store picker offered no stores at all').toBeGreaterThan(0);

    const chosen =
      (preferred && real.find((o) => o.toLowerCase().includes(preferred.toLowerCase()))) ?? real[0];

    await this.store.selectOption({ label: chosen });
    await this.load.click();
    // The grid lands a good ten seconds after the click on these screens; see
    // the note on `ReagentPage.rowCount`.
    await this.rowCount();
    return chosen;
  }

  /**
   * Chooses a store on a screen that has no Load button.
   *
   * The Expiry Dashboard fetches on the picker's change rather than on a
   * press, so `loadStore` — which clicks Load — cannot drive it.
   */
  async selectStore(preferred?: string): Promise<string> {
    const real = (await this.stores()).filter((o) => o && !/^select\s/i.test(o));
    expect(real.length, 'the store picker offered no stores at all').toBeGreaterThan(0);

    const chosen =
      (preferred && real.find((o) => o.toLowerCase().includes(preferred.toLowerCase()))) ?? real[0];

    await this.store.selectOption({ label: chosen });
    await this.rowCount({ allowEmpty: true });
    return chosen;
  }

  /** The status strip, read as numbers. */
  async statusChips(): Promise<StatusChip[]> {
    const texts = await this.chips.allInnerTexts();
    return texts.map((raw) => {
      const text = raw.replace(/\s+/g, ' ').trim();
      // "Low (≤2) 16" — the count is the trailing number, the label the rest.
      const match = text.match(/^(.*?)\s*(\d+)$/);
      return match ? { label: match[1].trim(), count: Number(match[2]) } : { label: text, count: NaN };
    });
  }

  /** The chip with that label, whatever number it is currently carrying. */
  chip(label: string | RegExp): Locator {
    return this.chips.filter({ hasText: label }).first();
  }

  /**
   * Presses a chip and waits for the grid to settle on the filtered set.
   *
   * `allowEmpty` because a chip may legitimately select nothing — "Out of
   * stock" on a store that has run out of nothing — and waiting fifteen
   * seconds to be told so on every chip is not worth it.
   */
  async filterByChip(label: string | RegExp): Promise<number> {
    await this.chip(label).click();
    return this.rowCount({ allowEmpty: true });
  }

  /** Types in the free-text box and waits for the grid to come to rest. */
  async filterBy(text: string): Promise<string> {
    await this.filter.fill(text);
    await this.filter.press('Enter');
    // A filter that narrows to the same number of rows leaves the count still,
    // so the text is what has to be waited on here rather than the count.
    return settledTexts(this.rows);
  }

  /**
   * The grid's rows as objects, keyed by the column headers above them.
   *
   * The two dashboards differ in their columns — one says BRAND NAME where the
   * other says PRODUCT — so reading them positionally would need a table per
   * screen. This reads the headers instead.
   */
  async records(): Promise<Record<string, string>[]> {
    await this.rowCount();

    // The headers have to come from the grid the rows are in, not from the
    // page: a closed lookup panel carries a grid of its own, and the two
    // dashboards do not even agree on what a header is — one draws
    // `.rz-column-title`, the other a plain `th`. Walking up from a row is the
    // only reading that is right on both.
    const table = this.rows.first().locator('xpath=ancestor::table[1]');
    const headers = (await table.locator('th').allInnerTexts()).map((h) =>
      h.replace(/[\s↕]+/g, ' ').trim().toUpperCase(),
    );

    const out: Record<string, string>[] = [];
    for (const row of await this.rows.all()) {
      const cells = await row.locator('td').allInnerTexts();
      const record: Record<string, string> = {};
      cells.forEach((cell, i) => {
        if (headers[i]) record[headers[i]] = cell.replace(/\s+/g, ' ').trim();
      });
      out.push(record);
    }
    return out;
  }
}
