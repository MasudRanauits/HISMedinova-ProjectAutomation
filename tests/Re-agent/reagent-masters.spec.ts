import { test, expect } from '../../fixtures/test';
import { ReagentMasterPage } from '../../pages/ReagentMasterPage';
import { ReagentScreen } from '../../utils/constants';
import reagent from '../../test-data/reagent.json';

/**
 * RM_MST — the master data the rest of the module is built on.
 *
 * Nothing moves in reagent management until these five screens are right.
 * A group holds sub groups; a brand name belongs to a sub group and carries a
 * unit; a **brand extension** is the thing actually stocked — it is what
 * carries the purchase price, the sale price and the reorder level, and it is
 * what every indent, order and issue is written against. Suppliers and stores
 * are the two ends of the movement.
 *
 * All five are the same component with different fields, so the structural
 * checks are table-driven and the interesting tests are the ones about
 * behaviour: what the form does when it is submitted empty, and what the grid
 * does when it is filtered.
 *
 * **This suite does not create master data by default.** A group or a supplier
 * made here cannot be deleted from the UI, and the server is live. Set
 * `REAGENT_CREATE_MASTERS=1` to run RM_MST_07, which creates one group and
 * then goes looking for it.
 */

const SHOULD_CREATE = process.env.REAGENT_CREATE_MASTERS === '1';

/** The five screens, and what each one's form is supposed to carry. */
const MASTERS: {
  screen: ReagentScreen;
  title: string;
  columns: RegExp[];
  fields: string[];
}[] = [
  { screen: 'groups', title: 'GROUP', columns: [/name/i], fields: ['Name'] },
  {
    screen: 'brandNames',
    title: 'BRANDNAME',
    columns: [/name/i, /sub\s*group/i, /unit/i],
    fields: ['SubGroupId', 'Name', 'Unit'],
  },
  {
    screen: 'brandExtensions',
    title: 'BRANDEXTENSION',
    columns: [/code/i, /brandname/i, /purchaseprice/i, /saleprice/i, /rol/i],
    fields: ['Code', 'Name', 'PurchasePrice', 'SalePrice', 'ROL'],
  },
  {
    screen: 'suppliers',
    title: 'SUPPLIER',
    columns: [/name/i, /contact\s*no/i, /address/i, /vat/i, /tax/i],
    fields: ['Name', 'Address', 'VatInPercent', 'TaxInPercent'],
  },
  // The store grid heads its type column "Type", not "Store Type" — both are
  // allowed so the case keeps asking whether a store's type is shown rather
  // than how the column happens to be worded.
  {
    screen: 'stores',
    title: 'STORE',
    columns: [/name/i, /^type$|store\s*type/i],
    fields: ['MainStoreId', 'Name'],
  },
];

test.describe.configure({ mode: 'serial' });

test.describe('RM_MST — reagent master data', () => {
  /**
   * The grid half of all five screens, in one pass.
   *
   * Columns rather than rows: a UAT server's master data changes under the
   * suite, but the columns are the screen's contract and a missing one is a
   * real break. ROL on the brand extension grid is the one worth naming — it
   * is what the ROL Dashboard reorders on, and a brand extension without it
   * never reaches that screen.
   */
  for (const master of MASTERS) {
    test(`RM_MST_01 ${master.title} — the grid carries its columns and filters`, async ({ page }) => {
      test.setTimeout(180_000);

      const screen = new ReagentMasterPage(page, master.screen);
      await screen.goto();

      const columns = await screen.columns();
      console.log(`${master.title} columns: ${columns.join(' | ')}`);
      for (const wanted of master.columns) {
        expect(columns.some((c) => wanted.test(c)), `${master.title} has no ${wanted} column`).toBe(true);
      }

      const all = await screen.rowCount();
      console.log(`${master.title}: ${all} rows on the first page`);
      expect(all, 'a master screen with no rows at all cannot be the right screen').toBeGreaterThan(0);

      // The paginator is the only thing on the screen that proves the grid is
      // paged rather than truncated. The sizes on offer differ by screen, so
      // this moves up a notch rather than naming one.
      const pages = Number(await screen.currentPage.locator('option').count());
      const grown = await screen.growPageSize();

      if (grown) {
        console.log(
          `${master.title}: ${all} rows over ${pages} pages, ${grown.rows} at ${grown.size}/page`,
        );
        expect(grown.rows).toBeGreaterThanOrEqual(all);
      } else {
        // Brand Name and Brand Extension have no such control where the other
        // three do. Logged rather than failed: a grid can still be paged by its
        // Next and Last buttons, and this case is about the columns. Whether
        // the two grids really are paged is RGW-MST-03's question.
        console.log(
          `${master.title}: no rows-per-page control on this grid, where Group, Supplier and Store have one`,
        );
      }
    });
  }

  /**
   * The free-text filter, checked on one screen rather than five — it is the
   * same control everywhere and this is the screen whose rows are most
   * predictable.
   */
  test('RM_MST_02 — the grid filter narrows the list to what was typed', async ({ page }) => {
    test.setTimeout(180_000);

    const suppliers = new ReagentMasterPage(page, 'suppliers');
    await suppliers.goto();

    const before = await suppliers.rowTexts();
    expect(before.length).toBeGreaterThan(0);

    // Filter on a fragment of a name that is actually on the list, so the test
    // does not depend on any particular supplier existing.
    const first = before[0].split(/\s{2,}|\t/)[0].trim();
    const fragment = first.slice(0, Math.min(5, first.length));
    console.log(`filtering suppliers on "${fragment}" (from "${first}")`);

    await suppliers.searchGrid(fragment);
    const after = await suppliers.rowTexts();
    console.log(`${before.length} rows before, ${after.length} after`);

    expect(after.length).toBeGreaterThan(0);
    expect(after.length).toBeLessThanOrEqual(before.length);
    expect(
      after.every((r) => r.toLowerCase().includes(fragment.toLowerCase())),
      'a filtered row does not contain what was filtered on',
    ).toBe(true);
  });

  /**
   * The form half of all five screens: Add New opens it, it carries the fields
   * that screen needs, and Cancel puts it away again without saving.
   */
  for (const master of MASTERS) {
    test(`RM_MST_03 ${master.title} — Add New opens a form carrying its fields`, async ({ page }) => {
      test.setTimeout(180_000);

      const screen = new ReagentMasterPage(page, master.screen);
      await screen.goto();
      await screen.openForm();

      console.log(`${master.title} form: ${(await screen.modalTitle.innerText()).replace(/\s+/g, ' ').trim()}`);

      for (const field of master.fields) {
        await expect(await screen.field(field), `${master.title} form has no ${field}`).toHaveCount(1);
      }

      await screen.closeForm();
      await expect(screen.modal).toBeHidden();
    });
  }

  /**
   * An empty Submit, which is the only way to test these forms without
   * leaving a record behind.
   *
   * The app refuses it — "Please fill fields." — and that is the right answer.
   * What is worth recording is *how* it says so: a snackbar, gone in about a
   * second, with nothing marked on the form itself. Not one of these five
   * forms puts a message beside the field that is missing, so on the supplier
   * form, which has eleven, the operator is told that something is wrong and
   * not what.
   */
  test('RM_MST_04 — an empty form is refused, by a toast and nothing else', async ({ page }) => {
    test.setTimeout(180_000);

    const groups = new ReagentMasterPage(page, 'groups');
    await groups.goto();
    await groups.recordSnackbars();
    await groups.openForm();

    const said = await groups.submitForm(/please fill|required|fill fields/i);
    said.forEach((m) => console.log(`snackbar: ${m}`));
    expect(said.join(' ')).toMatch(/please fill fields/i);

    // The form is still open and still empty, which is what lets the operator
    // correct it — and is the one thing the screen gets right here.
    await expect(groups.modal).toBeVisible();
    await expect(await groups.field('Name')).toHaveValue('');

    // Nothing is marked against the field itself.
    const inline = page.locator('.validation-message, .invalid-feedback, .field-validation-error');
    expect(await inline.count(), 'the form now has inline validation — update this test').toBe(0);

    await groups.closeForm();
  });

  /**
   * Known defect: the refusal is announced three times over.
   *
   * One press of Submit puts three identical "Please fill fields." toasts on
   * the screen, stacked. Harmless on a one-field form; on the supplier form it
   * is three seconds of the screen covered by the same sentence repeated.
   *
   * Marked `test.fail` so it is recorded without going red. See RM_B_02.
   */
  test.fail('RM_MST_05 — the refusal is announced once', async ({ page }) => {
    test.setTimeout(180_000);

    const groups = new ReagentMasterPage(page, 'groups');
    await groups.goto();
    await groups.recordSnackbars();
    await groups.openForm();

    await groups.clearSnackbars();
    await groups.submit.click();
    await groups.waitForSnackbar(/please fill fields/i);

    // Counted in the DOM rather than through the recorder, which de-duplicates.
    const toasts = await page.locator('[class*="snackbar"]').filter({ hasText: /please fill fields/i }).count();
    console.log(`"Please fill fields." is on screen ${toasts} times`);
    expect(toasts).toBe(1);

    await groups.closeForm();
  });

  /**
   * Creates a group, then finds it. Off unless asked for: see the note at the
   * top of this file.
   */
  test('RM_MST_06 — a new group is saved and listed', async ({ page }) => {
    test.setTimeout(180_000);
    test.skip(!SHOULD_CREATE, 'REAGENT_CREATE_MASTERS is not 1: nothing is created');

    const groups = new ReagentMasterPage(page, 'groups');
    await groups.goto();
    await groups.recordSnackbars();

    const name = `${reagent.masters.groupName} ${Date.now()}`;
    await groups.openForm();
    await (await groups.field('Name')).fill(name);

    const said = await groups.submitForm(/success|sav|added/i);
    said.forEach((m) => console.log(`snackbar: ${m}`));
    console.log(`created group: ${name}`);

    await expect(groups.modal).toBeHidden({ timeout: 30_000 });

    await groups.searchGrid(name);
    const rows = await groups.rowTexts();
    console.log(`rows matching "${name}": ${rows.length}`);
    expect(rows.some((r) => r.includes(name))).toBe(true);
  });
});
