import { Browser, Page } from '@playwright/test';
import { test, expect, users } from '../../fixtures/test';
import { LoginPage } from '../../pages/LoginPage';
import { REAGENT_ROUTES, ROUTES } from '../../utils/constants';
import { waitForCircuit } from '../../utils/blazor';

/**
 * RM_ACC — what each reagent role can actually reach.
 *
 * The module is worked by four people who are deliberately not equals: a
 * **Reagent Executive** raises and receives, an **In-Charge (Reagent)**
 * approves, a **Purchase Officer (Re-Agent)** buys, and the administrator does
 * all of it. The menu each of them is given reflects that — five screens for
 * the executive, thirty-one for the in-charge, thirty-five for the purchase
 * officer, thirty-eight for the administrator.
 *
 * A menu is not a permission, though. The only question worth asking is what
 * happens when a route the menu does not offer is typed into the address bar,
 * and this file asks it for every role.
 *
 * It signs each role in itself rather than taking a session from
 * `playwright/.auth`. Four accounts would otherwise need four setup projects
 * and four storage-state files, and nothing else in the suite wants them — and
 * signing in is cheap next to the twelve seconds every one of these screens
 * takes to draw.
 *
 * Nothing here writes. The one test that reaches a screen it should not be
 * able to reach stops at establishing that the screen is there and that its
 * controls are live; it does not use them.
 */

type Role = {
  key: 'reagentExecutive' | 'reagentInCharge' | 'reagentPurchaseOfficer';
  title: string;
  /** Screens the role's own menu offers — it should be able to open these. */
  allowed: string[];
  /** Screens its menu does not offer — these should be refused. */
  withheld: string[];
};

const ROLES: Role[] = [
  {
    key: 'reagentExecutive',
    title: 'Reagent Executive',
    allowed: [REAGENT_ROUTES.issue, REAGENT_ROUTES.indentAcknowledgement],
    withheld: [
      REAGENT_ROUTES.stockReceive,
      REAGENT_ROUTES.purchaseOrder,
      REAGENT_ROUTES.indentReviewAndApproval,
      REAGENT_ROUTES.purchaseRequisitionReview,
      // Not REAGENT_ROUTES.suppliers — that one is RM_ACC_03's subject, and
      // listing it here as well would fail two tests for one defect.
    ],
  },
  {
    key: 'reagentInCharge',
    title: 'In-Charge (Reagent)',
    allowed: [REAGENT_ROUTES.indentReviewAndApproval, REAGENT_ROUTES.issue],
    withheld: [REAGENT_ROUTES.stores, REAGENT_ROUTES.deptStoreAccess, REAGENT_ROUTES.reagentConsumption],
  },
  {
    key: 'reagentPurchaseOfficer',
    title: 'Purchase Officer (Re-Agent)',
    allowed: [REAGENT_ROUTES.purchaseOrder, REAGENT_ROUTES.stockReceive],
    // Suppliers is withheld from this role too, and is RM_ACC_03's subject.
    withheld: [REAGENT_ROUTES.stockDashboard, REAGENT_ROUTES.subStoreDashboard],
  },
];

/** How the app refuses a screen a role may not have. */
const REFUSAL = /access denied|not authoriz|unauthoriz|forbidden/i;

/** Signs a role in on a context of its own and hands back the page. */
async function signIn(browser: Browser, key: Role['key']): Promise<{ page: Page; close: () => Promise<void> }> {
  const account = (users as unknown as Record<string, { username: string; password: string }>)[key];
  expect(account?.password, `no password for ${key} in test-data/users.json`).toBeTruthy();

  const context = await browser.newContext({ ignoreHTTPSErrors: true, viewport: null });
  const page = await context.newPage();
  const login = new LoginPage(page);

  // Straight to the form rather than `login.goto()`, which opens `/` and
  // expects the redirect to the sign-in page within five seconds. That holds
  // when the app is idle and does not when the suite has been hammering it —
  // and a slow redirect then fails as "expected /Account/Login, got /", which
  // reads like a session that is somehow already valid.
  // Asked more than once, because the app sometimes answers a browser that has
  // never been here with "Welcome back! You are already logged in. Redirecting
  // to the home page…" — and then does not redirect. The context is new and
  // carries no identity cookie, so the claim is simply wrong; asking again
  // gets the form. Established by probing: a cookie-less context is served the
  // form every time from outside the runner, and a signed-in context elsewhere
  // in the same browser makes no difference to it. See the blocker in
  // bug-report/reagent-management-findings.md, which is the same defect from
  // the other side.
  let served = false;
  for (let attempt = 1; attempt <= 3 && !served; attempt++) {
    await page.goto(ROUTES.login, { waitUntil: 'domcontentloaded' });
    served = await login.usernameInput
      .waitFor({ state: 'visible', timeout: 30_000 })
      .then(() => true)
      .catch(() => false);

    if (!served) {
      const said = (await page.innerText('body').catch(() => '')).replace(/\s+/g, ' ').trim().slice(0, 120);
      console.log(`the sign-in form did not come up (attempt ${attempt} of 3). The page said: ${said}`);
    }
  }

  expect(
    served,
    `the sign-in form was never served for ${key}. The app answers a browser with no session as though it ` +
      `already had one, and then does not redirect — see the sign-in blocker in the reagent findings.`,
  ).toBe(true);

  await login.login(account.username, account.password);
  await login.expectLoggedIn();

  return { page, close: () => context.close() };
}

/** What a screen did when it was asked for: served, refused, or bounced. */
async function reach(page: Page, route: string) {
  await page.goto(route, { waitUntil: 'domcontentloaded' });
  await waitForCircuit(page);
  await page.waitForTimeout(8_000);

  const heading = await page
    .locator('.page-title, h1:not(.his-tenant-name)')
    .first()
    .innerText()
    .catch(() => '');
  const body = (await page.innerText('body').catch(() => '')).replace(/\s+/g, ' ');

  return {
    landed: new URL(page.url()).pathname,
    heading: heading.replace(/\s+/g, ' ').trim(),
    refused: REFUSAL.test(body),
    // Five is what the "Access Denied" page itself carries (the top bar's
    // controls); a real screen carries many times that.
    controls: await page.locator('input:not([type=hidden]), select, button').count(),
  };
}

test.describe.configure({ mode: 'serial' });

test.describe('RM_ACC — role access', () => {
  for (const role of ROLES) {
    test(`RM_ACC_01 ${role.title} — can open the screens its menu offers`, async ({ browser }) => {
      test.setTimeout(300_000);

      const { page, close } = await signIn(browser, role.key);
      try {
        for (const route of role.allowed) {
          const seen = await reach(page, route);
          console.log(`  ${route} -> "${seen.heading}" refused=${seen.refused} controls=${seen.controls}`);
          expect(seen.refused, `${role.title} was refused ${route}, which its own menu offers`).toBe(false);
        }
      } finally {
        await close();
      }
    });

    test(`RM_ACC_02 ${role.title} — is refused the screens its menu withholds`, async ({ browser }) => {
      test.setTimeout(300_000);

      const { page, close } = await signIn(browser, role.key);
      const served: string[] = [];

      try {
        for (const route of role.withheld) {
          const seen = await reach(page, route);
          console.log(`  ${route} -> "${seen.heading}" refused=${seen.refused} controls=${seen.controls}`);
          if (!seen.refused) served.push(`${route} (served as "${seen.heading}", ${seen.controls} controls)`);
        }
      } finally {
        await close();
      }

      served.forEach((s) => console.log(`  NOT REFUSED: ${s}`));
      expect(served, `${role.title} reached a screen its menu does not offer`).toEqual([]);
    });
  }

  /**
   * Known defect: the Supplier master is not guarded at all.
   *
   * Every other withheld screen in this file answers "Access Denied" — which
   * is what makes this one worth a test of its own rather than a line in
   * RM_ACC_02's list. It is served in full — the supplier list, Add New, and
   * an edit and a delete button on every row — to a Reagent Executive whose
   * entire menu is five screens, and to the Purchase Officer, whose menu does
   * not offer it either.
   *
   * The test stops at establishing that: it reads the list and opens the form
   * to show that Submit is live, and saves nothing. Whether the save is
   * accepted server-side is therefore **not** established here, and the report
   * says so — but a screen this far open is already a finding, because the
   * supplier list it hands over carries every vendor's contact, address and
   * VAT and TAX rates.
   *
   * Marked `test.fail`. See RM_B_12.
   */
  for (const key of ['reagentExecutive', 'reagentPurchaseOfficer'] as const) {
  test.fail(`RM_ACC_03 — the Supplier master is refused to the ${key}`, async ({ browser }) => {
    test.setTimeout(300_000);

    const { page, close } = await signIn(browser, key);
    try {
      const seen = await reach(page, REAGENT_ROUTES.suppliers);
      console.log(`Supplier master as ${key}: "${seen.heading}", ${seen.controls} controls`);

      if (!seen.refused) {
        const rows = await page.locator('table tbody tr').count();
        const addNew = await page.getByRole('button', { name: /add new/i }).count();
        const rowActions = await page.locator('table tbody tr button').count();
        console.log(`  ${rows} suppliers listed, Add New present=${addNew}, per-row buttons=${rowActions}`);

        if (addNew) {
          await page.getByRole('button', { name: /add new/i }).first().click();
          await page.waitForTimeout(3_000);
          const modal = page.locator('.modal.show');
          console.log(
            `  Add Supplier form open=${await modal.isVisible()}, Submit enabled=${await modal
              .getByRole('button', { name: /^submit$/i })
              .isEnabled()
              .catch(() => 'n/a')}`,
          );
        }
      }

      expect(seen.refused, 'the Supplier master was served to a role whose menu does not offer it').toBe(true);
    } finally {
      await close();
    }
  });
  }
});
