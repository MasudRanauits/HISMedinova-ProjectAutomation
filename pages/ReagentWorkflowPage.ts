import { Locator, Page, expect } from '@playwright/test';
import { ReagentScreen } from '../utils/constants';
import { ReagentPage } from './ReagentPage';

/**
 * The queue screens — everything in the module that is "a date range, a list
 * of documents, and a button that moves them along".
 *
 * That is most of it: Approve Purchase Requisition, Approved Purchase
 * Requisition, Indent Review and Approval, Indent Acknowledgement, Issue,
 * Issue Acknowledgement, and the five dashboards. They differ in their columns
 * and in the word on the button — Show or Load, Approve or Save — and in
 * nothing else that a test cares about.
 *
 * Two shapes of date box turn up across them and neither is a plain input:
 * the dashboards use a flatpickr showing "Start Date" / "End Date", the
 * workflow screens one showing "DD-MM-YYYY". Both commit a typed date only on
 * Enter, which is what `setDateRange` is for.
 */
export class ReagentWorkflowPage extends ReagentPage {
  readonly startDate: Locator;
  readonly endDate: Locator;
  readonly show: Locator;
  readonly action: Locator;

  /**
   * The upper grid — one row per document — and the lower one, which is the
   * selected document's lines. Several of these screens draw both at once.
   */
  readonly documents: Locator;
  readonly lines: Locator;

  constructor(page: Page, screen: ReagentScreen) {
    super(page, screen);

    // Three shapes of flatpickr across these screens, and the third has no
    // placeholder at all — the two review screens draw a bare
    // `input.input.form-control-sm` already holding today's date, so a
    // locator written around placeholders finds nothing on exactly the two
    // screens the approval tests need.
    //
    // The `.input` class is what matters, and it is not decoration. flatpickr
    // keeps the original input in the DOM beside the visible "alternate" one
    // it draws, and the original keeps the name and the placeholder — so a
    // locator written around the placeholder alone resolves to an element that
    // can never be clicked, and the failure reads as a timeout on a screen
    // that is working perfectly. How the original is hidden varies by screen
    // (`type="hidden"` on some, CSS on others), so excluding hidden inputs is
    // not enough either; only the alternate carries `.input`.
    //
    // This is the same reading as `SampleAcknowledgementPage` in the
    // diagnostic suite, which pins `input.input.form-control[placeholder=…]`
    // for exactly this reason.
    const dates = page.locator(
      [
        'input.input[placeholder="Start Date"]',
        'input.input[placeholder="End Date"]',
        'input.input[placeholder="DD-MM-YYYY"]',
        // The two review screens draw a bare picker with no placeholder at all.
        'input.input.form-control-sm',
      ].join(', '),
    );
    this.startDate = dates.nth(0);
    this.endDate = dates.nth(1);

    // Show on the dashboards and the review screens, Load on the two
    // acknowledgement ones. Nothing draws both.
    this.show = page.getByRole('button', { name: /^(show|load)$/i }).first();
    // Approve on the review screens, Save on the acknowledgement ones.
    this.action = page.getByRole('button', { name: /^(approve|save)$/i }).first();

    this.documents = page
      .locator('.rz-data-grid, table')
      .filter({
        has: page
          .locator('.rz-column-title, th')
          .filter({ hasText: /(indent|requisition|issue|order|return|srv)\s*no/i }),
      })
      .first();
    this.lines = page
      .locator('.rz-data-grid, table')
      .filter({ has: page.locator('.rz-column-title, th').filter({ hasText: /SRL\.?\s*NO/i }) })
      .first();
  }

  /**
   * flatpickr commits a typed date only on Enter, and then rewrites it into
   * whatever format the instance was configured with — so the value is
   * asserted on its parts rather than on the string that was typed.
   */
  private static readonly MONTHS = [
    'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
  ];

  /**
   * Types a date in whatever format the picker is already displaying.
   *
   * These screens do not agree on one. The review screens show `26-11-2026`;
   * the dashboards show `26 Nov 2026`. flatpickr parses what it is given
   * against its own `altFormat`, so typing `12-11-2026` into a picker set to
   * `d M Y` does not fail — it silently lands on **12 Jan 2026**, which is a
   * date the test never asked for and would happily have reported on.
   *
   * So the format is read off the value the input is already holding rather
   * than assumed, and the result is then checked by its parts.
   */
  private async setDate(input: Locator, value: Date) {
    const dd = String(value.getDate()).padStart(2, '0');
    const mm = String(value.getMonth() + 1).padStart(2, '0');
    const mon = ReagentWorkflowPage.MONTHS[value.getMonth()];
    const yyyy = value.getFullYear();

    // The whole suite shares one tab, so a calendar left open by the previous
    // date — or by the previous screen — sits over this one and swallows the
    // click. That is why RM_PRC_04 passed on its own and timed out in
    // sequence, on a screen that was working.
    await this.page.keyboard.press('Escape');
    await expect(input).toBeVisible({ timeout: 30_000 });

    const showing = (await input.inputValue()).trim();
    const spelledOut = /^\d{1,2}\s+[A-Za-z]{3,}\s+\d{4}$/.test(showing);
    const typed = spelledOut ? `${dd} ${mon} ${yyyy}` : `${dd}-${mm}-${yyyy}`;

    await input.click();
    await input.fill('');
    await input.pressSequentially(typed, { delay: 60 });
    await this.page.keyboard.press('Enter');

    // By its parts, so that a picker that rewrites `12-11-2026` as
    // `12 Nov 2026` passes and one that rewrites it as `12 Jan 2026` does not.
    await expect(
      input,
      `the picker did not take ${typed} — it is showing something else`,
    ).toHaveValue(new RegExp(`(?=.*\\b${dd}\\b)(?=.*(${mm}|${mon}))(?=.*${yyyy})`, 'i'));
  }

  async setDateRange(from: Date, to: Date) {
    await this.setDate(this.startDate, from);
    await this.setDate(this.endDate, to);
    // Leave no calendar open for whatever runs next.
    await this.page.keyboard.press('Escape');
  }

  /** Presses Show (or Load) and waits for the list to come to rest. */
  async load(): Promise<number> {
    await this.show.click();
    // Not settledCount: these queues paint seconds after the click, and a
    // count taken before they do settles on zero. See ReagentPage.settleRows.
    return this.rowCount();
  }

  /** The documents on the upper grid, one string each. */
  async documentRows(): Promise<string[]> {
    const rows = this.documents.locator('tbody tr');
    await this.settleRows(rows);
    return (await rows.allInnerTexts()).map((t) => t.replace(/\s+/g, ' ').trim());
  }

  /** Opens a document by clicking its row, then waits for its lines. */
  async openDocument(match: string | RegExp): Promise<string> {
    const row = this.documents.locator('tbody tr').filter({ hasText: match }).first();
    await expect(row, `no document matching ${match} is on the list`).toBeVisible({ timeout: 30_000 });

    const text = (await row.innerText()).replace(/\s+/g, ' ').trim();
    await row.click();
    await this.settleRows(this.lines.locator('tbody tr'));
    return text;
  }

  /** The selected document's lines, one string each. */
  async lineRows(): Promise<string[]> {
    const rows = this.lines.locator('tbody tr');
    await this.settleRows(rows);
    return (await rows.allInnerTexts()).map((t) => t.replace(/\s+/g, ' ').trim());
  }

  /**
   * Presses the screen's one-way button and hands back what it said.
   *
   * Approving an indent, acknowledging an issue and receiving stock are all
   * irreversible from the UI, so no page object here calls this on its own —
   * the specs do, behind an env flag, and say so in the log.
   */
  async commit(expected = /success|sav|approv|acknowledg/i): Promise<string[]> {
    await this.clearSnackbars();
    await this.action.click();
    return this.waitForSnackbar(expected, 30_000);
  }
}
