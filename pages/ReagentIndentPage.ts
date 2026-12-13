import { Locator, Page, expect } from '@playwright/test';
import { settledCount } from '../utils/blazor';
import { ReagentPage } from './ReagentPage';

/** One line of the indent being built. */
export type IndentLine = { srl: string; brandExtension: string; quantity: string; remarks: string };

/**
 * Store Indent (/reagent/reagent-indent) — where a department asks the main
 * store for stock, and the head of the distribution chain.
 *
 * The form is four controls and a grid: which store to indent **to**, which
 * department is asking, how urgent it is, and then a product lookup with a
 * quantity beside it. There is no "Add" button anywhere on the screen —
 * **Enter in the Quantity box is what puts a line on the grid**, which is the
 * single least discoverable thing in the module and the reason `addLine`
 * exists rather than the spec driving the fields directly.
 *
 * Transfer Indent (/reagent/transfer-indent) is the same screen with the
 * department dropped, so it uses this object too.
 */
export class ReagentIndentPage extends ReagentPage {
  readonly indentTo: Locator;
  readonly department: Locator;
  readonly priority: Locator;
  readonly itemDescription: Locator;
  readonly quantity: Locator;
  readonly save: Locator;
  readonly lineGrid: Locator;
  readonly lineRows: Locator;

  constructor(page: Page, screen: 'reagentIndent' | 'transferIndent' = 'reagentIndent') {
    super(page, screen);

    // Plain selects, unlabelled in the markup, in page order: the store, the
    // department, then Priority — which is the only one of the three the app
    // bothers to name.
    this.indentTo = page.locator('select').nth(0);
    this.department = page.locator('select').nth(1);
    this.priority = page.locator('select[name="Priority"]');

    this.itemDescription = page.locator('input[name="_SelectedBrandDetail.Name"]');
    this.quantity = page.locator('#Qty_Piece');
    this.save = page.getByRole('button', { name: /^save$/i }).first();

    this.lineGrid = page
      .locator('.rz-data-grid, table')
      .filter({ has: page.locator('.rz-column-title, th').filter({ hasText: /SRL\.?\s*NO/i }) })
      .first();
    this.lineRows = this.lineGrid.locator('tbody tr');
  }

  /** The product lookup — the only Radzen dropdown on the screen. */
  get product() {
    return this.lookup(0);
  }

  async selectIndentTo(preferred?: string): Promise<string> {
    return this.chooseFrom(this.indentTo, preferred, 'store');
  }

  async selectDepartment(preferred = 'Reagent'): Promise<string> {
    return this.chooseFrom(this.department, preferred, 'department');
  }

  async selectPriority(preferred = 'Routine'): Promise<string> {
    return this.chooseFrom(this.priority, preferred, 'priority');
  }

  /**
   * Picks an option loosely, so a caller can ask for "Dhanmondi" and get
   * "Dhanmondi Branch Re-agent Store".
   *
   * Placeholder options — "Select Department", "Select Item" — are skipped, so
   * falling through to the first option never leaves the control unset.
   */
  private async chooseFrom(select: Locator, preferred: string | undefined, what: string): Promise<string> {
    const options = await this.optionsOf(select);
    const real = options.filter((o) => o && !/^select\s/i.test(o));
    expect(real.length, `the ${what} picker offered nothing`).toBeGreaterThan(0);

    const chosen = (preferred && real.find((o) => o.toLowerCase().includes(preferred.toLowerCase()))) ?? real[0];
    await select.selectOption({ label: chosen });
    return chosen;
  }

  /**
   * Puts one line on the indent, and reports what went on it.
   *
   * `match` narrows the lookup's candidates — see `ReagentLookup.pick`, and
   * mind that a one-word query here can offer an analyser reagent and a jar of
   * laboratory salt side by side.
   */
  async addLine(query: string, qty: number, match?: string): Promise<{ picked: string; lines: number }> {
    const before = await this.lineRows.count();

    const picked = await this.product.pick(query, match);
    // The lookup fills the description over the circuit, so the quantity must
    // not be typed until it has landed — typing into a form the server is
    // still rewriting loses the keystrokes.
    await expect(this.itemDescription).not.toHaveValue('', { timeout: 30_000 });

    await this.quantity.fill(String(qty));
    // Enter, not a button. See the note on the class.
    await this.quantity.press('Enter');

    await expect(this.lineRows).toHaveCount(before + 1, { timeout: 30_000 });
    return { picked, lines: before + 1 };
  }

  /** The lines currently on the indent. */
  async lines(): Promise<IndentLine[]> {
    await settledCount(this.lineRows);

    const out: IndentLine[] = [];
    for (const row of await this.lineRows.all()) {
      const cells = await row.locator('td').all();
      const text = async (i: number) => {
        if (!cells[i]) return '';
        // Quantity and Remarks are inputs inside their cells, so innerText is
        // empty for them and the value has to be read off the control.
        const input = cells[i].locator('input');
        if (await input.count()) return (await input.first().inputValue()).trim();
        return (await cells[i].innerText()).replace(/\s+/g, ' ').trim();
      };
      out.push({
        srl: await text(0),
        brandExtension: await text(1),
        quantity: await text(2),
        remarks: await text(3),
      });
    }
    return out;
  }

  /**
   * Saves the indent, and reports what the screen said about it.
   *
   * Two things make this worth more than a click and a snackbar read.
   *
   * The confirmation — "Successful Save!" — is a toast that is on screen for
   * about a second, so it cannot be polled for from the test; it has to be
   * caught by the recorder in utils/snackbars, which observes the DOM at
   * 150ms. Anything that reads the page directly after the click will report
   * that the save was silent, and it was not.
   *
   * And the toast must not be matched loosely. Every screen in this module
   * announces "Successful Fetched!" on load, which satisfies any bare
   * /success/i — so a test looking for one would pass against a save that
   * never happened. Callers filter that out; `clearSnackbars` before the click
   * narrows it further.
   *
   * The emptying of the line grid is waited on as well, because that is the
   * part that is actually load-bearing: it is the only durable evidence on
   * screen, the toast having gone by the time anyone looks.
   *
   * No indent number is reported anywhere, so the caller still has to go and
   * find the document on Indent Review and Approval. That is what `RM_IND_04`
   * does, and it is the reason the write test is worth running.
   */
  async saveIndent(): Promise<{ linesBefore: number; said: string[] }> {
    const linesBefore = await this.lineRows.count();
    expect(linesBefore, 'there is nothing on the indent to save').toBeGreaterThan(0);

    await this.clearSnackbars();
    await this.save.click();

    // The grid emptying is the save. Fifteen seconds is generous: it clears
    // within about three.
    await expect(this.lineRows, 'the indent form did not clear — the save did not go through').toHaveCount(
      0,
      { timeout: 15_000 },
    );

    return { linesBefore, said: await this.snackbars() };
  }
}
