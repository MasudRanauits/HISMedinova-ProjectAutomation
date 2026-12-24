import { Locator, Page, expect } from '@playwright/test';
import { REAGENT_ROUTES, ReagentScreen } from '../utils/constants';
import { settledCount, waitForCircuit } from '../utils/blazor';
import { clearSnackbars, readSnackbars, recordSnackbars, waitForSnackbar } from '../utils/snackbars';

/**
 * What every RE-AGENT MANAGEMENT screen is built out of.
 *
 * The module is thirty-eight screens assembled from about five parts — a
 * lookup, a paged grid, a date range, a tab strip, a snackbar — and the parts
 * behave identically wherever they turn up. So the shared behaviour sits here
 * and each screen's page object is the handful of locators that are its own.
 *
 * A word on the timeouts here, which are long even by this repo's standards.
 * Measured against a healthy server, a reagent screen takes about fifteen
 * seconds to draw and its pickers fill after that; under the suite's own load
 * it is slower still. Every wait below is sized for that rather than for a
 * fast page, because the failure when one is too short is not "the app is
 * slow" — it is "the store picker offered no stores", which reads as a defect
 * and is not one.
 *
 * Note that this module is **not** MudBlazor like the diagnostic screens: it
 * is Radzen, and the two have nothing in common at the markup level. A
 * `getByRole('combobox')` that works on OPD Investigation Entry finds nothing
 * here, because a Radzen dropdown is a `div.rz-dropdown` with the real input
 * hidden behind `rz-helper-hidden-accessible`.
 */

/**
 * A Radzen lookup — the module's "search for a product / supplier" control.
 *
 * It is a closed `div.rz-dropdown` showing a label. Clicking it reveals a
 * panel, `#popup-<id>`, holding a search box, a magnifier button and a grid of
 * candidates; clicking a row selects it and closes the panel again.
 *
 * Two things make it worth wrapping. The search box is permanently in the DOM
 * but invisible until the panel opens, so filling it without opening the panel
 * first times out against an element Playwright can see and cannot click. And
 * typing alone does not search — this lookup is server-backed and waits for
 * the magnifier (or Enter), so a test that types and immediately reads the
 * grid reads the *previous* query's rows, which is the quiet kind of wrong
 * that ends with the wrong product on the indent.
 */
export class ReagentLookup {
  readonly page: Page;
  readonly root: Locator;

  constructor(page: Page, root: Locator) {
    this.page = page;
    this.root = root;
  }

  /** Whatever the closed control is displaying, trimmed of its nbsp. */
  async selected(): Promise<string> {
    const label = this.root.locator('.rz-dropdown-label').first();
    return (await label.innerText()).replace(/ /g, ' ').trim();
  }

  private async panel(): Promise<Locator> {
    const id = await this.root.getAttribute('id');
    return this.page.locator(`#popup-${id}`);
  }

  async open(): Promise<Locator> {
    const panel = await this.panel();
    if (!(await panel.isVisible())) {
      await this.root.click();
      await expect(panel).toBeVisible({ timeout: 30_000 });
    }
    return panel;
  }

  /**
   * Types a query and presses the magnifier, then waits for the grid to come
   * to rest. Hands back the panel's rows.
   */
  async search(query: string): Promise<Locator> {
    const panel = await this.open();

    await panel.locator('input[id^="search-"]').fill(query);
    // The magnifier is the only button in the search bar, and it is what
    // actually asks the server — see the note on the class.
    await panel.locator('.rz-lookup-search button').first().click();

    const rows = panel.locator('.rz-data-grid tbody tr');
    await settledCount(rows);
    return rows;
  }

  /** Every candidate the last search returned, one string per row. */
  async candidates(): Promise<string[]> {
    const panel = await this.panel();
    const rows = panel.locator('.rz-data-grid tbody tr');
    return (await rows.allInnerTexts()).map((t) => t.replace(/\s+/g, ' ').trim());
  }

  /**
   * Searches, then takes the first row whose text contains `match` — or the
   * first row of all, when no `match` is given.
   *
   * Returns the row's text, so a caller can report what it actually picked
   * rather than what it asked for. The two differ more often than you would
   * like: "sodium" offers both an analyser reagent and a 500g jar of salt.
   */
  async pick(query: string, match?: string): Promise<string> {
    const rows = await this.search(query);
    const count = await rows.count();
    expect(count, `the lookup offered nothing for "${query}"`).toBeGreaterThan(0);

    // `match` narrows, it does not require. The catalogue on a live server is
    // not the suite's to control — a product named in test-data may have been
    // renamed, or may simply not be stocked in the store under test — and
    // failing the whole chain over that would make the write tests hostage to
    // master data. So an unmatched `match` falls through to the first
    // candidate and says loudly what it took instead.
    const narrowed = match
      ? rows.filter({ hasText: new RegExp(match.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') })
      : rows;

    const matched = match ? await narrowed.count() : count;
    if (match && !matched) {
      const offered = (await rows.allInnerTexts()).map((t) => t.replace(/\s+/g, ' ').trim());
      console.log(
        `no candidate for "${query}" matched "${match}" — taking the first of ${count}. Offered:`,
      );
      offered.forEach((o) => console.log(`    ${o}`));
    }

    const row = (matched ? narrowed : rows).first();
    await expect(row, `the lookup offered nothing for "${query}"`).toBeVisible({ timeout: 15_000 });

    const text = (await row.innerText()).replace(/\s+/g, ' ').trim();
    await row.click();

    const panel = await this.panel();
    await expect(panel).toBeHidden({ timeout: 30_000 });
    return text;
  }
}

/**
 * The base every reagent screen's page object extends.
 *
 * The route is the only thing a subclass has to supply; the rest is the
 * furniture — the grid, its search box, its paginator, the tab strip, and the
 * snackbar plumbing the whole suite shares.
 */
export class ReagentPage {
  readonly page: Page;
  readonly route: string;
  readonly screen: ReagentScreen;

  /** The module's own grids, which are Radzen rather than plain tables. */
  readonly grid: Locator;
  readonly rows: Locator;
  /** The grid's free-text filter. Not a lookup's — those live in a panel. */
  readonly gridSearch: Locator;
  readonly pageSize: Locator;
  readonly currentPage: Locator;

  constructor(page: Page, screen: ReagentScreen) {
    this.page = page;
    this.screen = screen;
    this.route = REAGENT_ROUTES[screen];

    // A lookup's panel carries a grid of its own, and it is in the DOM from
    // the moment the screen loads, ten candidate rows deep. Excluding anything
    // inside a closed one is what keeps these counting the screen's rows rather
    // than a lookup's candidates — otherwise a dashboard nobody has chosen a
    // store on reports ten lines of stock it does not have, which is what
    // RM_STK_01 hit once the store picker became a Radzen lookup.
    //
    // `:visible` is the exclusion, and it is the right one rather than a
    // convenient one: a closed panel measures 0 x 0, and a panel that is open
    // is one the caller opened and may well want counted.
    this.grid = page.locator('.rz-data-grid, table').first();
    this.rows = page.locator('.rz-data-grid:visible tbody tr, table:visible tbody tr');
    this.gridSearch = page.locator('input[placeholder="Search..."]:not([id^="search-"])').first();
    this.pageSize = page.locator('select[name="PaginationContext.CurrentPageSize"]');
    this.currentPage = page.locator('select[name="PaginationContext.CurrentPage"]');
  }

  async goto() {
    await this.page.goto(this.route);
    await waitForCircuit(this.page);
    // The sidebar renders before the screen does, so waiting on the URL alone
    // lands on a page whose body is still the previous screen's. The heading
    // cannot be waited on either — four screens in the module do not draw one
    // (RM_NAV_03) — so this waits for whichever piece of furniture the screen
    // leads with.
    await expect(this.ready).toBeVisible({ timeout: 90_000 });
  }

  /**
   * The first thing a reagent screen puts on the page.
   *
   * A heading on most of them, a grid on the four that have no heading, and a
   * chip strip on the two dashboards that start empty.
   *
   * Every branch is qualified `:visible`, and that is not belt and braces.
   * `.first()` resolves in document order, not by what can be seen, and these
   * screens carry pickers whose popup panels are `.rz-data-grid` elements
   * sitting in the DOM at 0 × 0 while closed. Without the qualifier the Stock
   * Dashboard waits ninety seconds on a closed store picker and reports a
   * screen that rendered perfectly as never having arrived.
   */
  get ready(): Locator {
    // `h1:not(.his-tenant-name)` is the newer screens' heading shape — Stock
    // Receive Dashboard and Dashboard (Purchase Order) both draw one, and
    // neither carries a `.page-title`, a Radzen grid or a form, so without it
    // they wait out ninety seconds on a screen that is fully drawn. The tenant
    // name in the top bar is excluded because it is on every page, including
    // the ones that have not finished rendering.
    return this.page
      .locator('.page-title, h1:not(.his-tenant-name), .rsd-chip, .rz-data-grid, .table-responsive, form')
      .first();
  }

  /**
   * The screen's heading, in either of the two shapes this module uses.
   *
   * The older screens draw `h4.page-title` inside a `.page-title-wrapper`. The
   * newer ones — the dashboards, the return screens — draw an `h1` with a
   * class of their own instead: `h1.pod-title`, `h1.srd-title`,
   * `h1.idb-title`, `h1.srt-title`, and so on, one bespoke name per screen. So
   * matching `.page-title` alone reports thirteen screens as having no heading
   * when only four of them do.
   *
   * It must not be widened to `h4` or to a bare heading match, though: every
   * screen carries a hidden `h4.modal-title` for its Add New form and an
   * `h2.his-tenant-name` in the top bar, and both come first in the document.
   *
   * Four screens really do draw nothing (RM_NAV_03), so nothing that has to
   * work everywhere may wait on this.
   */
  get heading(): Locator {
    return this.page.locator('.page-title, h1:not(.his-tenant-name)').first();
  }

  /** The heading's text, or '' on the four screens that have none. */
  async headingText(): Promise<string> {
    if (!(await this.heading.count())) return '';
    return (await this.heading.innerText()).replace(/\s+/g, ' ').trim();
  }

  /** The tab strip, where a screen has one (PENDING / ACKNOWLEDGED, and so on). */
  tab(name: string | RegExp): Locator {
    return this.page
      .locator('.nav-link, [role=tab], .rz-tabview-title')
      .filter({ hasText: name })
      .first();
  }

  async openTab(name: string | RegExp) {
    await this.tab(name).click();
    await this.page.waitForTimeout(1_500);
    await settledCount(this.rows);
  }

  /** The nth Radzen lookup on the screen, counting in page order. */
  lookup(index = 0): ReagentLookup {
    return new ReagentLookup(this.page, this.page.locator('.rz-dropdown').nth(index));
  }

  /**
   * The Radzen lookup under a particular label.
   *
   * Preferred to `lookup(n)` wherever the screen has more than one, because
   * the index is not stable across screens that share a page object: Store
   * Indent puts Product second after Indent To, and Transfer Indent puts it
   * third after Sub Store and Request from. Addressed by index, the same code
   * searches the store catalogue for a reagent on one of the two screens.
   */
  lookupFor(label: RegExp): ReagentLookup {
    const root = this.page
      .locator('div.form-group, .col')
      .filter({ has: this.page.locator('label').filter({ hasText: label }) })
      .first()
      .locator('.rz-dropdown')
      .first();

    return new ReagentLookup(this.page, root);
  }

  button(name: RegExp): Locator {
    return this.page.getByRole('button', { name }).first();
  }

  /**
   * The options of a `<select>`, waited for.
   *
   * The module renders its selects with their placeholder only — "Select
   * Store", "Select Dept..." — and fills in the real options over the circuit
   * some time later. On Transfer Indent that is **fifteen seconds** after the
   * screen is otherwise usable.
   *
   * So waiting for the first option is not enough: the placeholder is an
   * option, it is there immediately, and a test that reads the list then gets
   * one entry which it quite reasonably discards as a placeholder — and
   * reports that the screen offers no stores at all. This waits for something
   * that is not a placeholder.
   *
   * At the deadline it hands back whatever is actually there rather than
   * throwing, so a picker that is genuinely empty fails on the caller's own
   * assertion — "the store picker offered nothing" — rather than on a timeout
   * that says nothing about the screen.
   */
  async optionsOf(select: Locator, timeout = 60_000): Promise<string[]> {
    const options = select.locator('option');
    const deadline = Date.now() + timeout;

    for (;;) {
      const texts = (await options.allInnerTexts()).map((o) => o.replace(/\s+/g, ' ').trim());
      const real = texts.filter((t) => t && !/^select\s/i.test(t));
      if (real.length || Date.now() >= deadline) return texts;
      await this.page.waitForTimeout(500);
    }
  }

  /** Every column header the screen is showing. */
  async columns(): Promise<string[]> {
    const heads = this.page.locator('.rz-column-title, table th');

    // Waited for, not merely read. These grids are drawn by a second server
    // call that lands seconds after the screen does, and a read taken on
    // arrival comes back empty — which the caller then reports as a grid
    // carrying none of its columns, on a screen that draws them all a moment
    // later. A grid that genuinely has no headers falls through the catch and
    // is reported as the empty list it is.
    await heads
      .first()
      .waitFor({ state: 'visible', timeout: 60_000 })
      .catch(() => {
        /* genuinely headerless — the empty list below says so */
      });

    return (await heads.allInnerTexts()).map((t) => t.replace(/\s+/g, ' ').trim()).filter(Boolean);
  }

  /**
   * How many rows the grid comes to rest on.
   *
   * `settledCount` alone is not enough on this module. Its grids are drawn by
   * a second server call that lands eight to twelve seconds after the screen
   * does, and until then the grid is not merely empty — it is *stably* empty,
   * so a count taken on arrival sits unchanged through the 1.5s quiet period
   * and settles on 0. Every one of these screens would then report "no rows",
   * which on a dashboard is indistinguishable from a real answer and is how a
   * test passes while checking nothing.
   *
   * So the first row is waited for before anything is settled. A grid that is
   * genuinely empty costs that wait and then reports 0 honestly; pass
   * `{ allowEmpty: true }` on a screen that is *expected* to be empty to skip
   * it.
   */
  async rowCount(options?: { allowEmpty?: boolean; timeout?: number }): Promise<number> {
    return this.settleRows(this.rows, options);
  }

  /**
   * The same wait, for a grid that is not `this.rows`.
   *
   * The queue screens draw two grids at once — the documents and the selected
   * document's lines — and both need this. A raw `settledCount` on either
   * reports zero on a screen whose rows are still coming, which is how
   * `RM_IND_04` managed to raise an indent, find it listed on the server, and
   * still report that the review queue was empty.
   */
  protected async settleRows(
    rows: Locator,
    { allowEmpty = false, timeout = 30_000 }: { allowEmpty?: boolean; timeout?: number } = {},
  ): Promise<number> {
    if (!allowEmpty) {
      await rows
        .first()
        .waitFor({ state: 'attached', timeout })
        .catch(() => {
          /* genuinely empty — settledCount reports it below */
        });
    }
    return settledCount(rows);
  }

  /** Every row of the screen's grid, one string each. */
  async rowTexts(options?: { allowEmpty?: boolean }): Promise<string[]> {
    await this.rowCount(options);
    return (await this.rows.allInnerTexts()).map((t) => t.replace(/\s+/g, ' ').trim());
  }

  /** Filters the grid and waits for it to settle on the filtered set. */
  async searchGrid(query: string) {
    await this.gridSearch.fill(query);
    await this.gridSearch.press('Enter');
    await settledCount(this.rows);
  }

  // --- snackbars, which is how this module reports every save ---------------

  async recordSnackbars() {
    await recordSnackbars(this.page);
  }

  async clearSnackbars() {
    await clearSnackbars(this.page);
  }

  async snackbars(): Promise<string[]> {
    return readSnackbars(this.page);
  }

  async waitForSnackbar(expected: RegExp, timeout = 20_000): Promise<string[]> {
    return waitForSnackbar(this.page, expected, timeout);
  }
}
