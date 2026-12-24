import { Locator, Page, expect } from '@playwright/test';
import { ReagentScreen } from '../utils/constants';
import { settledCount } from '../utils/blazor';
import { ReagentPage } from './ReagentPage';

/**
 * The master-data screens, which are all one screen.
 *
 * Groups, Brand Names, Brand Extensions, Suppliers and Stores are the same
 * component five times over: a paged grid with a free-text filter, an "Add
 * New" button that opens a `div.modal.modal-show` holding a form, and Cancel /
 * Submit at the foot of it. So they get one page object with the route handed
 * in, rather than five near-identical ones.
 *
 * Everything here that writes is behind `submit`; nothing else on this object
 * changes anything, which is what lets the master suite run against a live
 * server by default and only create records when asked to.
 */
export class ReagentMasterPage extends ReagentPage {
  readonly addNew: Locator;
  readonly reload: Locator;
  readonly modal: Locator;
  readonly modalTitle: Locator;
  readonly submit: Locator;
  readonly cancel: Locator;

  constructor(page: Page, screen: ReagentScreen) {
    super(page, screen);

    this.addNew = page.getByRole('button', { name: /add new/i }).first();
    this.reload = page.getByRole('button', { name: /^reload$/i }).first();

    // Two `.modal` divs sit in the body of every one of these screens: the
    // app's own confirm box, which stays `display:none`, and the form, which
    // gains `show` when "Add New" is pressed. Matching on `.show` is what
    // keeps the locator off the hidden one.
    this.modal = page.locator('.modal.show');
    this.modalTitle = this.modal.locator('.modal-title, .modal-header').first();
    this.submit = this.modal.getByRole('button', { name: /^submit$/i });
    this.cancel = this.modal.getByRole('button', { name: /^cancel$/i });
  }

  /**
   * A field of the open form.
   *
   * By the `model.` name the app binds it to where there is one, and by its
   * label where there is not. The Brand Name form has been redrawn with
   * `.rbe-field` wrappers whose controls carry an id and no `name` at all —
   * except Unit, which is bound to `_model.Unit` rather than `model.Unit`. The
   * labels are all still there, so the fields are still findable, just not the
   * way the other four screens' are.
   *
   * Asynchronous because which of the two is right can only be settled by
   * looking: returning both would give a caller two matches on the forms that
   * carry a name *and* a label, and `toHaveCount(1)` would fail on a form that
   * is perfectly correct.
   */
  async field(name: string): Promise<Locator> {
    const bound = this.modal.locator(`[name="model.${name}"], [name="_model.${name}"]`);
    if (await bound.count()) return bound;

    // "SubGroupId" is drawn as "Sub Group": the Id is dropped and the camel
    // case is read as the words it stands for.
    const words = name.replace(/Id$/, '').replace(/([a-z0-9])([A-Z])/g, '$1 $2');
    const label = new RegExp(`^\\s*${words.replace(/\s+/g, '\\s*')}\\s*$`, 'i');

    return this.modal
      .locator('.rbe-field, .form-group, .col, .mb-3')
      .filter({ has: this.page.locator('label').filter({ hasText: label }) })
      .first()
      .locator('select, input:not([type="hidden"]), textarea')
      .first();
  }

  async openForm() {
    await this.addNew.click();
    await expect(this.modal).toBeVisible({ timeout: 30_000 });
  }

  async closeForm() {
    await this.cancel.click();
    await expect(this.modal).toBeHidden({ timeout: 30_000 });
  }

  /**
   * Presses Submit and hands back what the screen said.
   *
   * This module answers a save only through a snackbar — there is no inline
   * validation message anywhere on these forms, so an empty Submit reports
   * "Please fill fields." in a toast that is gone in about a second and leaves
   * the form exactly as it was. `utils/snackbars` is what catches it.
   */
  async submitForm(expected: RegExp): Promise<string[]> {
    await this.clearSnackbars();
    await this.submit.click();
    return this.waitForSnackbar(expected);
  }

  /**
   * The page sizes this screen offers.
   *
   * They are not the same everywhere: the master screens offer
   * 5/10/25/50/100/250, the stock dashboards 10/20/50/100. So nothing may ask
   * for a size by name — `growPageSize` picks from what is actually there.
   */
  async pageSizes(): Promise<number[]> {
    const options = await this.pageSize.locator('option').allInnerTexts();
    return options.map((o) => Number(o.trim())).filter(Number.isFinite);
  }

  /**
   * Moves the paginator up one notch and hands back the new row count.
   *
   * Returns the size it moved to alongside, so a caller can report it rather
   * than assume it.
   */
  async growPageSize(): Promise<{ size: number; rows: number } | null> {
    // Two of the five masters — Brand Name and Brand Extension — draw their
    // grid with a component that carries no rows-per-page control at all,
    // where Group, Supplier and Store all have one. Reported as absent rather
    // than waited for: `inputValue()` on a select that is never coming spends
    // the action timeout before saying anything, and says it as a timeout
    // rather than as the difference between two grids that it is.
    if (!(await this.pageSize.count())) return null;

    const sizes = await this.pageSizes();
    const current = Number(await this.pageSize.inputValue());
    const bigger = sizes.find((s) => s > current) ?? sizes[sizes.length - 1];

    await this.pageSize.selectOption(String(bigger));
    return { size: bigger, rows: await settledCount(this.rows) };
  }
}
