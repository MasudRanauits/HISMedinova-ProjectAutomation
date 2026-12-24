import { Locator, Page, expect } from '@playwright/test';
import { ROUTES } from '../utils/constants';
import { settledCount, settledValue, waitForCircuit } from '../utils/blazor';
import { clearSnackbars, readSnackbars, recordSnackbars, waitForSnackbar } from '../utils/snackbars';

/** A row of the test grid, as the page renders it. */
export type InvestigationTest = {
  /** What to type into the test search box. */
  query: string;
  /** Picks the suggestion to take when the query matches more than one. */
  match?: RegExp;
};

/**
 * The counters along the top of the screen.
 *
 * Five billing tabs and a corporate one. The five are not views of one bill:
 * each keeps its own draft, so a counter can leave a half-typed bill on
 * "Billing One", take the next patient on "Billing Two", and come back to the
 * first exactly as it was left. "Corporate Patient" is a different form again —
 * it bills a company rather than the patient (see CorporatePatientPage).
 */
export type BillingTab =
  | 'Billing One'
  | 'Billing Two'
  | 'Billing Three'
  | 'Billing Four'
  | 'Billing Five'
  | 'Corporate Patient';

/** Every tab the screen offers, in the order it draws them. */
export const BILLING_TABS: BillingTab[] = [
  'Billing One',
  'Billing Two',
  'Billing Three',
  'Billing Four',
  'Billing Five',
  'Corporate Patient',
];

export type InvestigationTotals = {
  subTotal: number;
  discountable: number;
  netPayable: number;
  due: number;
};

/** What a discounted bill came to rest on once it had been paid. */
export type DiscountedBill = {
  /** The category suggestion that was taken, e.g. "Staff Discount". */
  category: string;
  /** The strip once the category had been applied and before anything was paid. */
  discounted: InvestigationTotals;
  /** What was handed over at the counter. */
  payment: number;
  /** The strip once the payment had settled. */
  settled: InvestigationTotals;
  /** How many times the pair had to be applied before they both stuck. */
  attempts: number;
};

/**
 * OPD Investigation Entry (/diagnostic/investigation).
 *
 * Unlike the MudBlazor screens, this one is Blazorise/Bootstrap: plain
 * `form-control` inputs plus `b-is-autocomplete` typeaheads. Element ids are
 * regenerated per circuit (`0HNOKJ91MR3LR` and friends), so every locator here
 * keys off a placeholder or a stable class instead.
 */
export class InvestigationPage {
  readonly page: Page;
  // The locators below are declared without `readonly` on purpose:
  // CorporatePatientPage re-points them at its own pane. The six counter tabs
  // are six forms in one document — Billing One's lives under `.inv2` and the
  // corporate one under `.cor2` — and a pane that has been opened once stays
  // in the markup when another tab is selected. So an unscoped locator finds
  // two "12-digit UHID" boxes and picks the hidden one. Nothing writes to these
  // outside a constructor.
  uhid: Locator;
  searchButton: Locator;
  /** Re-pointed by CorporatePatientPage — that pane has no `#FullName`. */
  fullName: Locator;
  ageYears: Locator;
  ageMonths: Locator;
  ageDays: Locator;
  /** Re-pointed by CorporatePatientPage — that pane has no `#mobile`. */
  mobile: Locator;
  title: Locator;
  gender: Locator;
  dateOfBirth: Locator;
  doctorSearch: Locator;
  testSearch: Locator;
  packageSearch: Locator;
  discountCategory: Locator;
  discountPercent: Locator;
  discountTaka: Locator;
  resetButton: Locator;
  cardType: Locator;
  mobileOperator: Locator;
  cardPayment: Locator;
  mobilePayment: Locator;
  remarks: Locator;
  /**
   * Re-pointed by CorporatePatientPage: a hidden Billing One pane keeps its
   * own "Payment (cash)" label in the document, and this xpath takes the
   * first one in document order.
   */
  paymentAmount: Locator;
  postButton: Locator;
  printButton: Locator;
  /** The confirmation POST puts up over a bill that still owes something. */
  dueBillDialog: Locator;
  grid: Locator;
  /** The open suggestion list of whichever typeahead has focus. */
  readonly suggestions: Locator;

  constructor(page: Page) {
    this.page = page;

    this.uhid = page.locator('input[placeholder="12-digit UHID"]');
    this.searchButton = page.getByRole('button', { name: /^search$/i }).first();

    this.fullName = page.locator('#FullName');
    this.ageYears = page.locator('#ageyear');
    this.ageMonths = page.locator('input[placeholder="M"]');
    this.ageDays = page.locator('input[placeholder="D"]');
    this.mobile = page.locator('#mobile');

    // Four selects share the same class; these two are told apart by an option
    // only they carry, which survives the per-circuit ids.
    this.title = page.locator('select.form-select-sm').filter({ hasText: 'Miss' }).first();
    this.gender = page.locator('select.form-select-sm').filter({ hasText: 'Female' }).first();

    // flatpickr's visible alternate input; the hidden original sits beside it.
    this.dateOfBirth = page.locator('input.input.form-control').first();

    this.doctorSearch = page.locator('input[placeholder="Doctor search..."]');
    this.testSearch = page.locator('input[placeholder="Search test by name or code..."]');
    this.packageSearch = page.locator('input[placeholder="Search OPD package..."]');
    this.discountCategory = page.locator('input[placeholder="Discount category"]');
    this.remarks = page.locator('input[placeholder="Optional notes..."]');

    // Matched on its label: choosing a card type or a mobile operator adds a
    // second and third box with exactly the same markup as this one.
    this.paymentAmount = page.locator(
      'xpath=//*[contains(normalize-space(text()),"Payment (cash)")]/following::input[1]',
    );

    // The label text is "Disc(%)" in the markup, upper-cased by CSS. It also
    // heads a column in the test grid, so the table is excluded — what is
    // wanted is the pair of boxes in the summary panel.
    this.discountPercent = page.locator(
      'xpath=//*[normalize-space(text())="Disc(%)"][not(ancestor::table)]/following::input[1]',
    );
    this.discountTaka = page.locator(
      'xpath=//*[normalize-space(text())="Disc(Tk)"][not(ancestor::table)]/following::input[1]',
    );

    // The red button beside Search; it empties the form.
    this.resetButton = page.locator('button.btn-danger.btn-sm').first();

    // Card and mobile are chosen by their own options rather than by position,
    // because picking either one adds further fields and shifts the rest along.
    this.cardType = page.locator('select').filter({ hasText: 'Credit Card' }).first();
    this.mobileOperator = page.locator('select').filter({ hasText: 'BKash' }).first();

    // These two boxes do not exist until a card type or an operator is chosen —
    // which is how the screen stops a card payment being entered without one.
    this.cardPayment = page.locator(
      'xpath=//*[contains(normalize-space(text()),"Payment (card)")]/following::input[1]',
    );
    this.mobilePayment = page.locator(
      'xpath=//*[contains(normalize-space(text()),"Payment (mobile)")]/following::input[1]',
    );

    this.postButton = page.getByRole('button', { name: /^post$/i });
    // Matched on its own sentence rather than on its "Due bill" title: the
    // screen keeps other modals in the markup, and a title that short would
    // take whichever of them happened to come first.
    this.dueBillDialog = page
      .locator('.modal')
      .filter({ hasText: /post it as a due bill/i })
      .first();
    // The button's accessible name carries its icon ligature, so it reads
    // " Print"; anchoring on the end keeps "Print RX" out.
    this.printButton = page.getByRole('button', { name: /print$/i }).first();

    // The headers are upper-cased by CSS but the markup says "Name", so the
    // match has to ignore case.
    this.grid = page
      .locator('table')
      .filter({ has: page.locator('th').filter({ hasText: /^name$/i }) })
      .first();

    this.suggestions = page.locator('.dropdown-menu.show a.dropdown-item.b-is-autocomplete-suggestion');
  }

  async goto() {
    await this.page.goto(ROUTES.investigation);
    await expect(this.page).toHaveURL(new RegExp(ROUTES.investigation));
    await expect(this.uhid).toBeVisible({ timeout: 60_000 });
    await expect(this.testSearch).toBeVisible({ timeout: 60_000 });
    // The fields are drawn before the circuit is up, and a form on a dead
    // circuit takes input without doing anything about it — see utils/blazor.
    await waitForCircuit(this.page);
  }

  /** Loads a patient into the form by UHID and returns the name that came back. */
  async searchByUhid(uhid: string): Promise<string> {
    await this.uhid.fill(uhid);
    await this.searchButton.click();
    // The lookup round-trips over the circuit; the name lands when it returns.
    await expect(this.fullName).not.toHaveValue('', { timeout: 60_000 });
    return this.fullName.inputValue();
  }

  /**
   * Types into a `b-is-autocomplete` and clicks a suggestion.
   *
   * The suggestion list only appears after the server answers, and the whole
   * list is replaced on every keystroke, so the text is typed with a delay and
   * the list is read once it settles. Returns the suggestion that was taken.
   */
  async pickSuggestion(input: Locator, query: string, match?: RegExp, attempts = 3): Promise<string> {
    let texts: string[] = [];
    let stalled = '';
    let rounds = 0;

    for (let attempt = 1; attempt <= attempts; attempt++) {
      rounds = attempt;
      await input.scrollIntoViewIfNeeded();
      // The sticky patient bar overlaps the lower fields, so the click is forced.
      await input.click({ force: true });
      await input.fill('');
      await input.pressSequentially(query, { delay: 110 });

      // The list occasionally never arrives — the server drops a keystroke and
      // the query is left waiting — so a silent round is simply retyped.
      const appeared = await this.suggestions
        .first()
        .waitFor({ state: 'visible', timeout: 20_000 })
        .then(() => true)
        .catch(() => false);

      if (!appeared) {
        stalled = 'the list never appeared';
        continue;
      }

      // Let the last keystroke's round-trip replace the list before reading it.
      //
      // A flat wait is a race with those round trips rather than a wait for
      // them. "LIPID", typed at 110ms a key, can still have its last letter in
      // flight while the list for "LIPI" is on screen — and a click on that
      // list is undone by the answer that follows it: the row is replaced under
      // the pointer, nothing is selected, and the list stays open. That is how
      // TC-66 failed, reading fifteen suggestions and then watching them become
      // six while it waited for a list that was never going to close. Waiting
      // for the count to come to rest waits out whatever is still in flight.
      await settledCount(this.suggestions, { quiet: 1_200, timeout: 20_000 });

      let index = -1;
      try {
        // Read in one call rather than element by element: the list is rebuilt
        // on every keystroke, and a per-element read walks a list that may be
        // replaced underneath it.
        texts = (await this.suggestions.allInnerTexts()).map((t) => t.replace(/\s+/g, ' ').trim());

        // A list that was visible a moment ago and reads as empty now was taken
        // away between the two calls — the circuit rebuilt it, or something was
        // put over the page, which is what a shift change does. That is a round
        // that did not happen rather than an answer, so it is retyped. Breaking
        // out here is what turned a shift notice into "no suggestion matched".
        if (!texts.length) {
          stalled = 'the list emptied before it could be read';
          continue;
        }

        index = match ? texts.findIndex((t) => match.test(t)) : 0;
        if (index < 0) {
          // The list arrived and does not hold what was asked for. Retyping the
          // same query usually cannot change that — except on the last round,
          // because a list that is still being fetched is briefly a *settled*
          // list of the one entry the box already held. D. Category does
          // exactly this: it reads "N/A" alone for a moment before the
          // categories land, and TC-59 failed on that one reading with
          // "matched /^General Discount$/i after 1 of 3 attempts; last list:
          // N/A". So a short list is given one more round before it is
          // believed, and a list with several entries in it is believed at
          // once.
          if (attempt < attempts && texts.length <= 1) {
            stalled = `the list held only ${texts.join(', ') || '(nothing)'}`;
            continue;
          }
          break;
        }

        // Bounded on purpose. A click waits for the element to hold still, and a
        // list still being rebuilt never does — with no timeout that wait runs
        // until the whole test expires, which is how TC-65 once spent its full
        // 240s sitting on an open suggestion list. Bounded, a churning round is
        // just another round.
        await this.suggestions.nth(index).click({ timeout: 15_000 });
      } catch (error) {
        stalled = String(error).split('\n')[0];
        continue;
      }

      // Past the click the suggestion has been taken, so this is never retried:
      // typing the query again here would add a second copy of it to the bill.
      await expect(this.suggestions).toHaveCount(0, { timeout: 30_000 });
      return texts[index];
    }

    throw new Error(
      `no suggestion for "${query}" matched ${match} after ${rounds} of ${attempts} attempts` +
        `${stalled ? ` (last round: ${stalled})` : ''}; last list:\n${texts.join('\n') || '(empty)'}`,
    );
  }

  async setReferredBy(query: string, match?: RegExp) {
    return this.pickSuggestion(this.doctorSearch, query, match);
  }

  /**
   * Adds one test to the grid and returns the suggestion that was taken.
   *
   * A single pick can produce more than one row — a microbiology test also
   * brings in its sample tube — so this only waits for the grid to grow.
   */
  async addTest(test: InvestigationTest): Promise<string> {
    const rows = this.grid.locator('tbody tr');
    const before = await rows.count();
    const chosen = await this.pickSuggestion(this.testSearch, test.query, test.match);
    await expect.poll(() => rows.count(), { timeout: 30_000 }).toBeGreaterThan(before);
    return chosen;
  }

  async addTests(tests: InvestigationTest[]): Promise<string[]> {
    const chosen: string[] = [];
    for (const test of tests) {
      chosen.push(await this.addTest(test));
    }
    return chosen;
  }

  async setDiscountCategory(query: string, match?: RegExp) {
    return this.pickSuggestion(this.discountCategory, query, match);
  }

  /** What the "D. Category" box is holding. Reads "N/A" when no category is set. */
  async discountCategoryText(): Promise<string> {
    return (await this.discountCategory.inputValue()).trim();
  }

  /**
   * Applies a discount category and settles the bill in cash, as one step that
   * is repeated until both have stuck.
   *
   * They are done together because they interfere. Every keystroke in
   * "Payment (cash)" is a round trip that makes the server recalculate the
   * strip, and on a busy server one of those recalculations can land on a
   * category that is still being applied: the category box drops back to
   * "N/A", the discount is undone, and the figures that come back are the
   * undiscounted ones. Seen on 2026-11-08 on this bill — 1,085 was typed
   * against a 1,085 net payable and the strip came back reading 3,935 net
   * payable with 2,850 due, the category box showing "N/A" and Disc(%) and
   * Disc(Tk) both zeroed.
   *
   * That is worse than a red assertion. A Staff Discount bill will not post
   * with anything owing — it answers "Staff Hospital discount: due amount must
   * be fully paid." — so the run either stops here or, on a category where a
   * due is allowed, posts a bill for the wrong money.
   *
   * So the pair is applied and then checked rather than assumed: the strip is
   * only accepted once a reading taken after the payment agrees with the one
   * the payment was computed from. When it does not, the category is picked
   * again, the payment recomputed from the figures that came back, and the
   * whole thing retyped. The caller is handed the last attempt either way, so
   * a screen that never settles fails on the caller's own assertion rather
   * than on an error from in here.
   *
   * `percent` is how much of the net payable is handed over, rounded down so
   * the payment never exceeds the bill.
   */
  async discountAndPayCash(
    category: { query: string; match?: RegExp },
    percent: number,
    attempts = 3,
  ): Promise<DiscountedBill> {
    let last!: DiscountedBill;

    for (let attempt = 1; attempt <= attempts; attempt++) {
      const chosen = await this.setDiscountCategory(category.query, category.match);
      const discounted = await this.settledTotals();
      const payment = Math.floor((discounted.netPayable * percent) / 100);

      await this.payCash(payment);
      const settled = await this.settledTotals();

      last = { category: chosen, discounted, payment, settled, attempts: attempt };

      // The bill the payment was computed against is still the bill on screen,
      // and the payment came off it. Anything else and the strip moved under
      // the payment.
      const held =
        settled.netPayable === discounted.netPayable &&
        settled.due === discounted.netPayable - payment;
      if (held) return last;

      const box = await this.discountCategoryText();
      console.log(
        `attempt ${attempt} of ${attempts}: the strip moved while the payment was typed — ` +
          `net payable ${discounted.netPayable} -> ${settled.netPayable}, ` +
          `due ${discounted.netPayable - payment} -> ${settled.due}, ` +
          `category box now "${box}"; applying the category and the payment again`,
      );
    }

    return last;
  }

  /**
   * Adds an OPD package, which drops its whole contents into the grid at once.
   *
   * Picking a second package replaces the first rather than adding to it, so
   * the bill holds one package at a time. The contents arrive a beat after the
   * suggestion list closes, so this waits for them rather than handing back a
   * grid that is still empty.
   */
  async addPackage(query: string, match?: RegExp): Promise<string> {
    const chosen = await this.pickSuggestion(this.packageSearch, query, match);
    await expect.poll(() => this.gridRows.count(), { timeout: 30_000 }).toBeGreaterThan(0);
    // A package arrives line by line; let it finish before the grid is read.
    await this.page.waitForTimeout(3_000);
    return chosen;
  }

  /** Lists whatever the package field offers for a query, without taking any. */
  async packageSuggestions(query: string): Promise<string[]> {
    await this.packageSearch.scrollIntoViewIfNeeded();
    await this.packageSearch.click({ force: true });
    await this.packageSearch.fill('');
    await this.packageSearch.pressSequentially(query, { delay: 110 });
    await this.page.waitForTimeout(4_000);

    const texts: string[] = [];
    for (let i = 0; i < (await this.suggestions.count()); i++) {
      texts.push((await this.suggestions.nth(i).innerText()).replace(/\s+/g, ' ').trim());
    }
    await this.page.keyboard.press('Escape');
    return texts;
  }

  get gridRows(): Locator {
    return this.grid.locator('tbody tr');
  }

  /** Deletes a line from the bill with the button at the end of its row. */
  async removeRow(index: number) {
    const rows = this.gridRows;
    const before = await rows.count();
    await rows.nth(index).locator('button').last().click();
    await expect.poll(() => rows.count(), { timeout: 30_000 }).toBeLessThan(before);
  }

  /** The names in the grid, in the order they were added. */
  async testNames(): Promise<string[]> {
    const cells = this.grid.locator('tbody tr td:nth-child(2)');
    return (await cells.allInnerTexts()).map((t) => t.replace(/\s+/g, ' ').trim());
  }

  /**
   * Reads the totals strip. The figures are rendered as loose text rather than
   * in fields, so they are scraped out of the summary card.
   */
  async totals(): Promise<InvestigationTotals> {
    const text = (await this.page.locator('body').innerText()).replace(/\s+/g, ' ');
    const grab = (label: RegExp) => {
      const value = text.match(label)?.[1];
      expect(value, `"${label}" not found in the totals strip`).toBeTruthy();
      return Number(value!.replace(/,/g, ''));
    };
    return {
      subTotal: grab(/Sub total\s+([\d.,]+)/i),
      discountable: grab(/Discountable\(Tk\)\s+([\d.,]+)/i),
      netPayable: grab(/Net payable\s+([\d.,]+)/i),
      due: grab(/Due amount\s+([\d.,]+)/i),
    };
  }

  /**
   * Reads the totals repeatedly until they stop moving.
   *
   * Picking a discount category, like adding a test, recalculates the strip
   * over the circuit, and the old figures stay on screen until the answer
   * lands — reading once straight after a change returns the pre-change
   * numbers. The strip is considered settled once `stableReads` consecutive
   * reads agree.
   */
  async settledTotals(stableReads = 3, interval = 1_000, timeout = 45_000): Promise<InvestigationTotals> {
    const deadline = Date.now() + timeout;
    let previous = await this.totals();
    let agreed = 1;

    while (Date.now() < deadline) {
      await this.page.waitForTimeout(interval);
      const current = await this.totals();
      const same =
        current.subTotal === previous.subTotal &&
        current.discountable === previous.discountable &&
        current.netPayable === previous.netPayable &&
        current.due === previous.due;

      agreed = same ? agreed + 1 : 1;
      previous = current;
      if (agreed >= stableReads) return current;
    }

    return previous;
  }

  /**
   * One figure from the totals strip, read on its own.
   *
   * `totals()` scrapes the whole strip out of the page text in one go, which is
   * no use when part of it is deliberately wrong — this reads a single labelled
   * row instead.
   */
  async totalsRow(label: RegExp): Promise<number> {
    const row = this.page
      .locator('.inv2-summary-row')
      .filter({ has: this.page.locator('.inv2-summary-label').filter({ hasText: label }) })
      .first();
    const value = (await row.locator('.inv2-summary-val').first().innerText()).replace(/,/g, '').trim();
    return Number(value);
  }

  /**
   * Types an amount into "Payment (cash)" and lets the due amount recalculate.
   *
   * It is a Blazorise numeric edit, which only pushes its value to the server
   * on real keystrokes followed by a blur — a plain `fill()` leaves the figure
   * on screen but the due amount never moves.
   */
  async payCash(amount: number) {
    await this.paymentAmount.scrollIntoViewIfNeeded();
    await this.paymentAmount.click({ force: true });
    await this.paymentAmount.press('ControlOrMeta+a');
    await this.paymentAmount.pressSequentially(String(amount), { delay: 100 });
    await this.paymentAmount.press('Tab');
    await expect(this.paymentAmount).toHaveValue(String(amount));
  }

  /**
   * Types into a demographic field and returns what it holds afterwards.
   *
   * These fields rewrite what they are given as it is typed — names are
   * upper-cased, a minus sign is dropped from an age, an out-of-range month
   * wraps — so the value that matters is the one the field keeps, not the one
   * that was sent to it.
   *
   * Some of that rewriting is done in the browser and is there the moment the
   * key is pressed; the rest is done by the server and arrives a round trip
   * after the field is blurred. So the value is waited out rather than read at
   * a fixed moment after Tab, which is what used to make the whitespace and
   * letters cases fail whenever the server was slow to answer (utils/blazor).
   */
  async typeInto(field: Locator, value: string): Promise<string> {
    await waitForCircuit(this.page);
    await field.scrollIntoViewIfNeeded();
    await field.click({ force: true });
    await field.fill('');
    if (value) await field.pressSequentially(value, { delay: 25 });
    await field.press('Tab');
    return settledValue(field);
  }

  /** flatpickr only commits a typed date on Enter, and rewrites what it takes. */
  async setDateOfBirth(value: string): Promise<string> {
    await this.dateOfBirth.click();
    await this.dateOfBirth.fill('');
    await this.dateOfBirth.pressSequentially(value, { delay: 40 });
    await this.page.keyboard.press('Enter');
    await this.page.waitForTimeout(1_500);
    return this.dateOfBirth.inputValue();
  }

  async setRemarks(text: string) {
    await this.remarks.scrollIntoViewIfNeeded();
    await this.remarks.click({ force: true });
    await this.remarks.pressSequentially(text, { delay: 80 });
    await this.remarks.press('Tab');
    await expect(this.remarks).toHaveValue(text);
  }

  async recordSnackbars() {
    await recordSnackbars(this.page);
  }

  async snackbars(): Promise<string[]> {
    return readSnackbars(this.page);
  }

  /** Snackbars, once one of them matches — see `waitForSnackbar`. */
  async snackbarsMatching(expected: RegExp, timeout?: number): Promise<string[]> {
    return waitForSnackbar(this.page, expected, timeout);
  }

  async clearSnackbars() {
    await clearSnackbars(this.page);
  }

  async post() {
    await this.postButton.scrollIntoViewIfNeeded();
    await this.postButton.click();
  }

  /**
   * The "Patients registered with <number>" picker, answered.
   *
   * Typing a mobile number somebody is already registered on raises a modal
   * listing them, with a **Select** against each and a **New patient** button
   * under the list. It arrives a beat after the mobile is typed, so it lands on
   * whatever is done next — and it is a `.modal show` over the whole form, so
   * until it is answered every click on POST is swallowed by it.
   *
   * The suite bills one fixed number (`valid.mobile` in
   * test-data/patients.json), so by now that number has a list behind it and
   * the picker comes up on every form the number is typed into. **New patient**
   * is the answer that leaves the demographics as typed; `Select` would post
   * the bill against whoever was picked instead.
   *
   * Comes back `false` when no picker appeared, which is the ordinary case for
   * a number nobody is registered on.
   */
  async answerPatientPicker(mobile: string, timeout = 12_000): Promise<boolean> {
    const picker = this.page
      .locator('div[role="dialog"], .modal')
      .filter({ hasText: new RegExp(`Patients registered with\\s*${mobile}`, 'i') })
      .first();

    const shown = await picker
      .waitFor({ state: 'visible', timeout })
      .then(() => true)
      .catch(() => false);

    if (!shown) return false;

    const listed = await picker.locator('tbody tr').allInnerTexts();
    console.log(`the patient picker came up for ${mobile}, listing ${listed.length}:`);
    listed.forEach((row) => console.log(`  ${row.replace(/\s+/g, ' ').trim()}`));

    const asNew = picker.getByRole('button', { name: /^new patient$/i }).first();
    await expect(asNew, 'the picker offered no "New patient" button').toBeVisible({ timeout: 15_000 });
    await asNew.click();
    await expect(picker, 'the picker stayed up after "New patient" was pressed').toBeHidden({
      timeout: 30_000,
    });

    console.log('answered the picker with "New patient"');
    return true;
  }

  /**
   * The second half of posting a bill that is not settled in full.
   *
   * POST on a bill with anything left owing does not save it: it puts up a
   * "Due bill" modal — "This bill has a due of Tk 290. Do you want to post it
   * as a due bill?" — and waits on Cancel or Confirm. Nothing is written until
   * Confirm is pressed, and nothing is said if it is not: the form is simply
   * left as it was, which is how a run that never answered the modal could look
   * like a post that silently failed.
   *
   * A bill paid in full never raises it, so this comes back '' rather than
   * failing, and the caller can press POST the same way either way. The text it
   * returns is the modal's, which names the due the app itself worked out.
   */
  async confirmDueBill(timeout = 20_000): Promise<string> {
    const shown = await this.dueBillDialog
      .waitFor({ state: 'visible', timeout })
      .then(() => true)
      .catch(() => false);
    if (!shown) return '';

    const text = (await this.dueBillDialog.innerText()).replace(/\s+/g, ' ').trim();
    await this.dueBillDialog.getByRole('button', { name: /^confirm$/i }).first().click();
    return text;
  }

  /**
   * One of the counter tabs along the top.
   *
   * Matched on the whole label: "Billing One" must not also match "Billing
   * Two", and the header's "Language: English" is a `nav-link` as well. The
   * markup is title case and CSS upper-cases it, so the match ignores case.
   */
  tabLink(name: BillingTab): Locator {
    return this.page
      .locator('a.nav-link')
      .filter({ hasText: new RegExp(`^\\s*${name}\\s*$`, 'i') })
      .first();
  }

  /** The tab currently on show, or '' if none of them is marked active. */
  async activeTab(): Promise<string> {
    const active = this.page.locator('a.nav-link.active');

    for (let i = 0; i < (await active.count()); i++) {
      const text = (await active.nth(i).innerText()).replace(/\s+/g, ' ').trim();
      if (BILLING_TABS.some((t) => t.toUpperCase() === text.toUpperCase())) return text;
    }

    return '';
  }

  /** The labels of the counter tabs, as the screen draws them. */
  async tabNames(): Promise<string[]> {
    const names: string[] = [];

    for (const tab of BILLING_TABS) {
      const link = this.tabLink(tab);
      if (await link.count()) names.push((await link.innerText()).replace(/\s+/g, ' ').trim());
    }

    return names;
  }

  /**
   * Switches counter.
   *
   * Only the open tab's fields are in the document — the other five panes are
   * empty until they are opened — so this waits for the new pane's test box
   * rather than for a fixed time. That is also why every locator that has to
   * work on more than one tab is scoped `:visible`: addressing a field by a
   * plain id or placeholder would otherwise find the pane that happens to be
   * first in the markup rather than the one on screen.
   */
  async selectTab(name: BillingTab) {
    await this.tabLink(name).click();
    await expect(this.page.locator('input[placeholder="Search test by name or code..."]:visible').first())
      .toBeVisible({ timeout: 60_000 });
    await waitForCircuit(this.page);
    await this.page.waitForTimeout(2_000);
  }
}
