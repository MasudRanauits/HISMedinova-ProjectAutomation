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

    // The store picker is a **Radzen lookup** on all four of these dashboards:
    // a `.rz-dropdown` whose panel carries a search box over a paginated grid
    // of stores. It used to be a plain `<select>`, and the sub group select sat
    // second on the screen behind it; with the store no longer a select, the
    // sub group is the first one there is.
    //
    // Addressing the store as `select.nth(0)` is why RM_STK_01 reported the
    // dashboard as opening with a store already chosen: it was reading "All sub
    // groups" off the sub group box.
    this.store = page.locator('.rz-dropdown').first();
    this.subGroup = page.locator('select').nth(0);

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

  /**
   * What says this screen has arrived.
   *
   * The base class takes the first of several pieces of furniture, and on
   * these four that is the store picker's own panel — a `.rz-data-grid` that
   * is in the DOM from the moment the page loads and measures 0 × 0 until it
   * is opened. Waiting for it to become visible waits forever on a screen that
   * rendered perfectly, which is what RM_STK_01 reported as a dashboard that
   * never came up.
   *
   * So these screens say so themselves: the heading, or the chip strip on the
   * two that lead with one.
   */
  get ready(): Locator {
    return this.page
      .locator('.page-title, h1:not(.his-tenant-name), .rsd-chip, .ssd-chip')
      .first();
  }

  /**
   * The store names the picker is offering.
   *
   * Only the first page of them: the panel's grid is paginated at ten, and
   * this server has far more stores than that. Callers that want a particular
   * store should name it, so the panel's own search box can find it — see
   * `pickStore`.
   */
  async stores(): Promise<string[]> {
    const panel = await this.openStorePanel();
    const names = await this.storeNames(panel);
    await this.closeStorePanel(panel);
    return names;
  }

  /**
   * The store the picker is showing, or '' while it is showing none.
   *
   * The Reagent Stock Dashboard opens **blank** on this build rather than on a
   * "Select Store" prompt, so an empty string here is the ordinary state of a
   * dashboard nobody has chosen a store on yet. The Sub-store Dashboard opens
   * on a real store instead.
   */
  async selectedStore(): Promise<string> {
    const label = await this.store.locator('label.rz-dropdown-label').first().innerText();
    return label.replace(/ /g, ' ').replace(/\s+/g, ' ').trim();
  }

  /**
   * Opens the store picker's panel, optionally narrowed by its search box.
   *
   * The panel hangs off the dropdown's id as `#popup-<id>`, the same shape the
   * Technologist picker uses on LAB Result Entry.
   */
  protected async openStorePanel(search?: string): Promise<Locator> {
    const id = await this.store.getAttribute('id');
    expect(id, 'the store picker has no id to hang its panel off').toBeTruthy();

    const panel = this.page.locator(`#popup-${id}`);
    await this.store.scrollIntoViewIfNeeded();
    if (!(await panel.isVisible().catch(() => false))) await this.store.click();
    await expect(panel, 'the store picker did not open').toBeVisible({ timeout: 30_000 });

    if (search) {
      const box = panel.locator('input[placeholder="Search..."]').first();
      await box.fill(search);
      // Typing alone filters the Stock and Sub-store pickers and does nothing
      // at all on the Expiry Dashboard's, which answers the search button
      // beside the box. Both are asked, in that order, because pressing a
      // button that has already filtered is harmless and leaving it unpressed
      // is not: an unfiltered panel hands back whichever ten stores sort first
      // and the caller takes one of those instead of the one it named.
      await box.press('Enter');
      await this.page.waitForTimeout(1_500);
      const go = panel.locator('.rz-lookup-search button').first();
      if (await go.count()) await go.click();
      await this.page.waitForTimeout(3_000);
    }

    await expect(
      panel.locator('.rz-data-grid tbody tr').first(),
      search ? `the store picker offered nothing for "${search}"` : 'the store picker offered no stores',
    ).toBeVisible({ timeout: 30_000 });

    return panel;
  }

  protected async closeStorePanel(panel: Locator) {
    await this.page.keyboard.press('Escape');
    await expect(panel).toBeHidden({ timeout: 30_000 });
  }

  /** Each row reads "<name><type>"; the name is the first cell. */
  protected async storeNames(panel: Locator): Promise<string[]> {
    const cells = await panel.locator('.rz-data-grid tbody tr td:first-child').allInnerTexts();
    return cells.map((t) => t.replace(/\s+/g, ' ').trim());
  }

  /**
   * Takes a store off the picker and returns the name taken.
   *
   * `preferred` is typed into the panel's search box rather than matched
   * against what is on screen — the grid pages at ten and this server carries
   * far more stores than that, so a store named but not searched for is
   * usually not on the page to be clicked. It is still matched loosely, so a
   * caller can ask for "Dhanmondi" and get "Dhanmondi Branch Re-agent Store";
   * when the search finds nothing resembling it, the first store it did offer
   * is taken, which keeps the suite running against a server whose stores
   * differ. The name returned is what was actually taken.
   */
  protected async pickStore(preferred?: string): Promise<string> {
    const panel = await this.openStorePanel(preferred);
    const names = await this.storeNames(panel);
    expect(names.length, 'the store picker offered no stores at all').toBeGreaterThan(0);

    const wanted = preferred
      ? names.findIndex((n) => n.toLowerCase().includes(preferred.toLowerCase()))
      : 0;
    const index = wanted < 0 ? 0 : wanted;

    if (preferred && wanted < 0) {
      console.log(`no store matched "${preferred}" — taking "${names[0]}". Offered: ${names.join(', ')}`);
    }

    await panel.locator('.rz-data-grid tbody tr').nth(index).click();
    await expect(panel).toBeHidden({ timeout: 30_000 });
    await this.page.waitForTimeout(1_500);

    return names[index];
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
    const chosen = await this.pickStore(preferred);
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
    const chosen = await this.pickStore(preferred);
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
