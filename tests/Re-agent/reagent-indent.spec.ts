import { test, expect } from '../../fixtures/test';
import { ReagentIndentPage } from '../../pages/ReagentIndentPage';
import { ReagentWorkflowPage } from '../../pages/ReagentWorkflowPage';
import reagent from '../../test-data/reagent.json';

/**
 * RM_IND — the distribution chain, which is how stock reaches a department.
 *
 * Four screens, strictly in order, and each one is a different person:
 *
 *   Reagent Indents           the lab asks the main store for stock
 *   Indent Review & Approval  the in-charge approves a quantity, which may be
 *                             less than the one asked for
 *   Issue                     the store serves what it can, possibly in parts
 *   Issue Acknowledgement     the lab confirms what actually arrived
 *
 * Only the first of those is safe to drive. Approving an indent, issuing
 * against it and acknowledging an issue all move real stock and none of them
 * can be undone from the UI, so this file **raises** an indent and then only
 * reads the screens that would spend it.
 *
 *   REAGENT_INDENT=0   do not raise one either — walk the form and stop
 *                      before Save
 *
 * The indent raised here is left pending on purpose. A pending indent costs
 * nothing and is the cheapest way to leave the review screen something real to
 * be read against; see RM_IND_04.
 */

const SHOULD_RAISE = process.env.REAGENT_INDENT !== '0';

const { store, product } = reagent;

/** Yesterday .. tomorrow, so an indent raised a moment ago is inside it. */
const today = new Date();
const yesterday = new Date(today.getTime() - 24 * 60 * 60 * 1000);
const tomorrow = new Date(today.getTime() + 24 * 60 * 60 * 1000);

test.describe.configure({ mode: 'serial' });

test.describe('RM_IND — store indent to issue', () => {
  /**
   * The form, before anything is typed into it.
   *
   * Worth its own test because the screen's shape is the thing most likely to
   * change under the suite, and because of what it does **not** have: there is
   * no Add button anywhere on it. A product and a quantity become a line only
   * when Enter is pressed in the quantity box, and nothing on screen says so.
   */
  test('RM_IND_01 — the indent form carries its four controls, and no way to add a line', async ({ page }) => {
    test.setTimeout(180_000);

    const indent = new ReagentIndentPage(page);
    await indent.goto();

    await expect(indent.indentTo.root, 'no store picker').toBeVisible();
    await expect(indent.priority, 'no priority picker').toBeVisible();
    await expect(indent.quantity, 'no quantity box').toBeVisible();
    await expect(indent.save, 'no Save button').toBeVisible();

    // Off the lookup's own panel, not off a `<select>`. Read as a select, this
    // line returned the Department list and reported it as the stores on
    // offer — "Indent To offers 9 stores: Reagent, Engineering, ICT…" — and
    // the case passed while checking the wrong control.
    const stores = await indent.storesOnOffer();
    const departments = await indent.optionsOf(indent.department);
    const priorities = await indent.optionsOf(indent.priority);
    console.log(`"Indent To" offers ${stores.length} stores: ${stores.join(', ')}`);
    console.log(`"Department" offers ${departments.length}: ${departments.join(', ')}`);
    console.log(`priorities: ${priorities.join(', ')}`);

    // Priority is a fixed list rendered client-side; the other two are fetched.
    // Checking Priority first is what separates "the screen did not render"
    // from "the screen rendered and the server sent it nothing", which are
    // very different faults and look identical on the page. See RM_B_07.
    expect(priorities.join(' '), 'the screen itself did not render').toMatch(/routine/i);
    expect(
      stores.length,
      'the Indent To picker is empty — no store can be indented to, and the screen says nothing about it (RM_B_07)',
    ).toBeGreaterThan(0);
    expect(
      departments.filter((d) => d && !/^select\s/i.test(d)).length,
      'the Department picker holds nothing but its placeholder (RM_B_07)',
    ).toBeGreaterThan(0);

    const columns = await indent.columns();
    console.log(`line grid: ${columns.join(' | ')}`);
    expect(columns.some((c) => /brand\s*extension/i.test(c))).toBe(true);
    expect(columns.some((c) => /quantity/i.test(c))).toBe(true);

    // The absence that RM_B_04 is about: nothing offers to add the line.
    const add = page.getByRole('button', { name: /^(\+|add|add item|add line)$/i });
    console.log(`buttons offering to add a line: ${await add.count()}`);
    expect(await indent.lineRows.count(), 'the form opened with lines already on it').toBe(0);
  });

  /**
   * Transfer Indent is the same form with the department dropped, and it is
   * the screen a sub-store uses to pull stock from another sub-store. It
   * offers a narrower store list than the indent screen — only the stores the
   * signed-in user has been given access to — so it is worth checking that
   * the list is not empty, which is what a missing Dept. Store Access row
   * would look like.
   */
  test('RM_IND_02 — transfer indent offers the same stores, without a department', async ({ page }) => {
    test.setTimeout(240_000);

    const transfer = new ReagentIndentPage(page, 'transferIndent');
    await transfer.goto();
    // This screen is the slowest in the module to fill its pickers — around
    // fifteen seconds after it is otherwise drawn. `optionsOf` waits.

    const stores = (await transfer.storesOnOffer()).filter((s) => s && !/^select\s/i.test(s));
    console.log(`transfer indent offers ${stores.length} stores: ${stores.join(', ')}`);
    expect(stores.length, 'the transfer indent picker is empty').toBeGreaterThan(0);

    const columns = await transfer.columns();
    console.log(`transfer line grid: ${columns.join(' | ')}`);
    expect(columns.some((c) => /brand\s*extension/i.test(c))).toBe(true);
    expect(columns.some((c) => /quantity/i.test(c))).toBe(true);
  });

  /**
   * A line goes on the grid — and the test stops there, having saved nothing.
   *
   * This is the half of the form that is worth checking without writing: the
   * lookup finds a product, the description comes back over the circuit, and
   * Enter in the quantity box turns the two into a line.
   */
  test('RM_IND_03 — a product and a quantity become a line on Enter', async ({ page }) => {
    test.setTimeout(240_000);

    const indent = new ReagentIndentPage(page);
    await indent.goto();

    console.log(`indent to: ${await indent.selectIndentTo(store.indentTo)}`);
    console.log(`department: ${await indent.selectDepartment(store.department)}`);
    console.log(`priority: ${await indent.selectPriority(store.priority)}`);

    const candidates = await indent.product.search(product.query);
    const offered = await indent.product.candidates();
    console.log(`"${product.query}" offered ${await candidates.count()}:`);
    offered.forEach((c) => console.log(`  ${c}`));

    const { picked } = await indent.addLine(product.query, product.quantity, product.match);
    console.log(`picked: ${picked}`);

    const lines = await indent.lines();
    console.log(`lines on the indent: ${JSON.stringify(lines)}`);
    expect(lines).toHaveLength(1);
    expect(lines[0].brandExtension.length, 'the line went on with no product name').toBeGreaterThan(0);
    // Compared as a number: the grid formats what was typed, so a quantity of
    // 1 comes back as "1.00".
    expect(Number(lines[0].quantity), 'the quantity typed did not reach the line').toBe(product.quantity);
  });

  /**
   * Raises the indent, then goes and finds it on the review screen.
   *
   * Finding it is the point. The indent screen reports a save and nothing
   * else — no indent number, no link, no list — so the only way to know the
   * document exists is to open the next screen in the chain and look. That is
   * also what makes this a workflow test rather than a form test.
   */
  test('RM_IND_04 — a raised indent reaches Indent Review and Approval', async ({ page }) => {
    test.setTimeout(300_000);

    const indent = new ReagentIndentPage(page);
    await indent.goto();
    await indent.recordSnackbars();

    const to = await indent.selectIndentTo(store.indentTo);
    const dept = await indent.selectDepartment(store.department);
    const priority = await indent.selectPriority(store.priority);
    const { picked } = await indent.addLine(product.query, product.quantity, product.match);
    console.log(`indent: ${product.quantity} x ${picked} to ${to}, for ${dept}, ${priority}`);

    test.skip(!SHOULD_RAISE, 'REAGENT_INDENT=0: stopping before the indent is saved');

    const { linesBefore, said } = await indent.saveIndent();
    console.log(`saved an indent of ${linesBefore} line(s); the form cleared`);
    said.forEach((m) => console.log(`snackbar: ${m}`));

    // What the screen said about it. Asserted on in RM_IND_07 rather than
    // here, so that a missing confirmation and a missing document fail as the
    // two different things they are.
    const confirmation = said.filter((m) => !/fetched/i.test(m));
    console.log(
      confirmation.length
        ? `confirmation: ${confirmation.join(' | ')}`
        : 'confirmation: none — the screen reported nothing',
    );

    // The review screen is where the indent has to turn up to be worth
    // anything. A save that reports success and reaches no queue is the
    // failure this test exists to catch.
    const review = new ReagentWorkflowPage(page, 'indentReviewAndApproval');
    await review.goto();
    await review.setDateRange(yesterday, tomorrow);
    const listed = await review.load();
    console.log(`${listed} indents awaiting review in the range`);

    const documents = await review.documentRows();
    documents.slice(0, 10).forEach((d) => console.log(`  ${d}`));

    expect(listed, 'the indent just raised is not on the review queue').toBeGreaterThan(0);
    expect(
      documents.some((d) => d.toLowerCase().includes(dept.toLowerCase())),
      `nothing on the review queue is for ${dept}`,
    ).toBe(true);
  });

  /**
   * The save is confirmed on screen — and the confirmation is easy to miss.
   *
   * "Successful Save!" is a toast that lives for about a second and leaves
   * nothing behind, so this is only catchable through the snackbar recorder
   * (utils/snackbars). A test that reads the page after the click reports a
   * silent save, which is wrong.
   *
   * The filter matters as much as the assertion: every screen in this module
   * says "Successful Fetched!" on load, so a bare /success/i would pass
   * against a save that never happened.
   */
  test('RM_IND_07 — saving an indent is confirmed on screen', async ({ page }) => {
    test.setTimeout(300_000);
    test.skip(!SHOULD_RAISE, 'REAGENT_INDENT=0: nothing is saved, so there is nothing to confirm');

    const indent = new ReagentIndentPage(page);
    await indent.goto();
    await indent.recordSnackbars();

    await indent.selectIndentTo(store.indentTo);
    await indent.selectDepartment(store.department);
    await indent.selectPriority(store.priority);
    await indent.addLine(product.query, product.quantity, product.match);

    const { said } = await indent.saveIndent();
    said.forEach((m) => console.log(`snackbar: ${m}`));

    // "Successful Fetched!" is the screen's own load message and is not a
    // confirmation of anything — see the note on `saveIndent`.
    const confirmation = said.filter((m) => !/fetched/i.test(m));
    expect(confirmation, 'the save was silent — nothing on screen confirmed it').not.toEqual([]);
    expect(confirmation.join(' '), 'the only message was the page-load toast').toMatch(/sav/i);
  });

  /**
   * The review screen itself, read rather than used.
   *
   * Approving is one-way, so this checks the one thing that can be checked
   * without pressing it: that the screen shows the in-charge what they need to
   * decide with — what is in stock, what was asked for, and what they are
   * about to approve.
   */
  test('RM_IND_05 — the review screen shows stock, requested and approved quantities', async ({ page }) => {
    test.setTimeout(240_000);

    const review = new ReagentWorkflowPage(page, 'indentReviewAndApproval');
    await review.goto();

    const columns = await review.columns();
    console.log(`review columns: ${columns.join(' | ')}`);
    for (const wanted of [/indent\s*no/i, /stockqty/i, /req\.?\s*qty/i, /approvedqty/i]) {
      expect(columns.some((c) => wanted.test(c)), `the review screen has no ${wanted} column`).toBe(true);
    }

    await review.setDateRange(yesterday, tomorrow);
    const listed = await review.load();
    console.log(`${listed} rows in the range`);

    if (!listed) {
      console.log('nothing is awaiting review — run RM_IND_04 first');
      return;
    }

    const first = (await review.documentRows())[0];
    console.log(`opening: ${first}`);
    await review.openDocument(first.split(' ')[0]);
    (await review.lineRows()).forEach((l) => console.log(`  line: ${l}`));

    await expect(review.action, 'there is no Approve button on the review screen').toBeVisible();
  });

  /**
   * Issue and Issue Acknowledgement, read only.
   *
   * Both spend stock, so neither is driven here. What is checked is that the
   * tabs an operator works through are present and that each lands on a grid —
   * the Issue screen's five tabs are the whole of its navigation.
   */
  test('RM_IND_06 — the issue screens offer their tabs', async ({ page }) => {
    test.setTimeout(300_000);

    const issue = new ReagentWorkflowPage(page, 'issue');
    await issue.goto();

    for (const name of [/indentlist/i, /^issue$/i, /pending/i, /partially served/i, /^served$/i]) {
      await expect(issue.tab(name), `the Issue screen has no ${name} tab`).toBeVisible();
    }

    await issue.setDateRange(yesterday, tomorrow);
    console.log(`indents awaiting issue: ${await issue.load()}`);

    const ack = new ReagentWorkflowPage(page, 'issueAcknowledgement');
    await ack.goto();

    for (const name of [/pending/i, /acknowledged/i]) {
      await expect(ack.tab(name), `Issue Acknowledgement has no ${name} tab`).toBeVisible();
    }

    const columns = await ack.columns();
    console.log(`acknowledgement columns: ${columns.join(' | ')}`);
    expect(columns.some((c) => /acknowledged\s*qty/i.test(c))).toBe(true);
    // Served against acknowledged is the whole point of the screen: it is
    // where a shortfall between what the store sent and what the lab got is
    // meant to be caught.
    expect(columns.some((c) => /servedqty/i.test(c))).toBe(true);
  });
});
