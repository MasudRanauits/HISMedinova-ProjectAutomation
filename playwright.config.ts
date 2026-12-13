import { defineConfig, devices } from '@playwright/test';
import { ADMIN_STORAGE_STATE, PATHOLOGIST_STORAGE_STATE } from './utils/constants';

/**
 * Read environment variables from file.
 * https://github.com/motdotla/dotenv
 */
// import dotenv from 'dotenv';
// import path from 'path';
// dotenv.config({ path: path.resolve(__dirname, '.env') });

/**
 * A maximised desktop Chrome.
 *
 * `devices['Desktop Chrome']` pins the viewport to 1280x720, which leaves the
 * page letterboxed inside the window and makes the wider grids — the dispatch
 * one is fifteen columns — scroll sideways. Clearing the viewport hands the
 * page the whole window instead, and the window is opened at full screen size.
 */
const { deviceScaleFactor, ...desktopChrome } = devices['Desktop Chrome'];
const DESKTOP = {
  ...desktopChrome,
  // A scale factor cannot be set alongside a cleared viewport, and the preset
  // carries one, so it is dropped above rather than overridden here.
  viewport: null,
};

/**
 * See https://playwright.dev/docs/test-configuration.
 */
export default defineConfig({
  testDir: './tests',
  /* The Blazor Server UI re-renders over the circuit on nearly every keystroke,
     so a full form takes well past the 30s default. */
  timeout: 90_000,
  /* Run tests in files in parallel */
  fullyParallel: false,
  /* One worker, so the run never opens a second browser: the authenticated
     projects share a single tab (see fixtures/test.ts) and the screens are
     driven one after another, the way a person would. */
  workers: 1,
  /* Fail the build on CI if you accidentally left test.only in the source code. */
  forbidOnly: !!process.env.CI,
  /* Retry on CI only */
  retries: process.env.CI ? 2 : 0,
  /* Reporter to use. See https://playwright.dev/docs/test-reporters */
  reporter: 'html',
  /* Shared settings for all the projects below. See https://playwright.dev/docs/api/class-testoptions. */
  use: {
    /* Base URL to use in actions like `await page.goto('')`. */
    baseURL: process.env.BASE_URL ?? 'https://202.4.101.118:1115/',

    /* A ceiling on any single click, fill or press.
     *
     * Playwright's default is no ceiling at all: an action on an element that
     * never turns up waits until the whole test expires. That is how a locator
     * this suite had grown out of — the Invoice No box, redrawn by the app with
     * a floating label — cost the delivery spec its full four minutes and
     * reported nothing but "Test timeout exceeded", with no console output and
     * no sign of which line was stuck. Thirty seconds is far longer than any
     * action on these screens legitimately takes, and a stale locator now fails
     * saying so, with the test still holding the time to report it. */
    actionTimeout: 30_000,

    /* The server uses a self-signed certificate. */
    ignoreHTTPSErrors: true,

    /* The browser window, headed or not, opened at full screen size. */
    headless: false,
    // `--start-maximized` is what fills the window in a headed run, and it does
    // nothing at all headless: Chrome then opens at its default 800x600, which
    // with `viewport: null` is the whole page. The dispatch grid is fifteen
    // columns, so at that size its header cells — `position: sticky` — come to
    // rest over the rows beneath them, and a click on an invoice row lands on
    // the header instead. A window size pinned here covers the headless run
    // without taking the maximised window off the headed one.
    launchOptions: { args: ['--start-maximized', '--window-size=1920,1080'] },

    /* Collect trace when retrying the failed test. See https://playwright.dev/docs/trace-viewer */
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },

  /* Configure projects for major browsers */
  projects: [
    /* Signs in once and writes the session file the authenticated project reuses. */
    {
      name: 'setup',
      testMatch: /auth\.setup\.ts/,
      use: { ...DESKTOP },
    },

    /* Tests that must start signed out. */
    {
      name: 'chromium-noauth',
      testMatch: /login\.spec\.ts/,
      use: { ...DESKTOP },
    },

    /**
     * The diagnostic round trip, as one ordered chain.
     *
     * These specs hand work to each other: registering a patient tells the
     * invoice spec which UHID to bill, and posting that invoice tells the three
     * sample specs which invoice to work on (see fixtures/test.ts). Run as one
     * project they would go in file order — acknowledgement before collection,
     * registration last of all — and every stage would be looking at the wrong
     * invoice. A project per stage, each depending on the one before, is what
     * puts them in the order the screens are actually used in.
     *
     * A failed stage skips the ones after it, so a break shows up as a single
     * failure rather than five.
     *
     * `--project=<stage>` runs a stage together with everything it depends on;
     * add `--no-deps` to run only that stage, against whatever invoice is
     * recorded in test-data.
     */
    ...[
      { name: '1-register', file: /new-registration\.spec\.ts/ },
      { name: '2-invoice', file: /investigation-invoice\.spec\.ts/ },
      { name: '3-collect', file: /sample-collection\.spec\.ts/ },
      { name: '4-dispatch', file: /sample-dispatch\.spec\.ts/ },
      { name: '5-acknowledge', file: /sample-acknowledgement\.spec\.ts/ },
      /* Reprinting labels changes nothing, so it sits at the end of the chain
         rather than in the middle of it. */
      { name: '6-labels', file: /sample-label-print\.spec\.ts/ },
      /* Reprinting an invoice from the dashboard changes nothing either, and it
         needs no invoice of its own — it reports on whatever the last three days
         hold. It sits beside the label reprints for the same reason, and is
         lettered rather than numbered so the stages after it keep the names
         `--project=` and `test:chain` already use. */
      { name: '6b-dashboard-print', file: /investigation-dashboard-print\.spec\.ts/ },
      /* Results can only be entered once the lab has acknowledged the samples,
         so this follows acknowledgement; it is put after label printing only
         because that stage changes no status and can sit anywhere. */
      { name: '7-result-entry', file: /lab-result-entry\.spec\.ts/ },
    ].map((stage, index, stages) => ({
      name: stage.name,
      testMatch: stage.file,
      dependencies: [index === 0 ? 'setup' : stages[index - 1].name],
      use: {
        ...DESKTOP,
        storageState: ADMIN_STORAGE_STATE,
      },
    })),

    /**
     * The report before anyone has signed it off.
     *
     * Sits between result entry and finalization because that is the only
     * point at which the chain's invoice is in the state this asks about:
     * results entered, nobody finalized. It reads the published screen and
     * changes nothing (see tests/diagnostic/lab-report-unpublished.spec.ts).
     *
     * It runs as the administrator, which it can only do here — signing the
     * pathologist in is what ends that account's session on the server, so
     * every administrator stage has to come before `setup-pathologist`.
     */
    {
      name: '7b-unpublished',
      testMatch: /lab-report-unpublished\.spec\.ts/,
      dependencies: ['7-result-entry'],
      use: { ...DESKTOP, storageState: ADMIN_STORAGE_STATE },
    },

    /**
     * The pathologist's half of the round trip, and why it hangs off the chain.
     *
     * `setup-pathologist` signs the administrator out — on the server, not just
     * in the browser — which leaves the session file the whole chain above runs
     * on holding a dead cookie. So the switch has to wait until the
     * administrator has no work left: it depends on `7-result-entry`, the last
     * stage that account performs. Depending on `setup` alone left the order to
     * declaration order, which holds only in a full-suite run —
     * `--project=8-finalize` would then switch accounts without the results
     * having been entered at all.
     *
     * `8-finalize` still hangs off the switch rather than off `7-result-entry`
     * directly, because what it needs is the other account; the invoice it
     * works on is whichever one is recorded in test-data.
     */
    {
      name: 'setup-pathologist',
      testMatch: /pathologist\.setup\.ts/,
      dependencies: ['7b-unpublished'],
      use: { ...DESKTOP, storageState: ADMIN_STORAGE_STATE },
    },
    {
      name: '8-finalize',
      testMatch: /lab-result-finalization\.spec\.ts/,
      dependencies: ['setup-pathologist'],
      use: { ...DESKTOP, storageState: PATHOLOGIST_STORAGE_STATE },
    },

    /**
     * Hands the browser back once the pathologist is done.
     *
     * Depends on `8-finalize` so it lands after the report is signed off, which
     * is where the switch back belongs — and it rewrites the administrator's
     * session file, which `setup-pathologist` invalidated on its way out.
     */
    {
      name: 'setup-administrator',
      testMatch: /administrator\.setup\.ts/,
      dependencies: ['8-finalize'],
      use: { ...DESKTOP, storageState: PATHOLOGIST_STORAGE_STATE },
    },

    /**
     * Where the report the pathologist just signed off turned up.
     *
     * Reads Lab Report Published Group Wise and Report Delivery and changes
     * neither of them, so it can be re-run against the same invoice as often as
     * needed. It has to come **before** `10-report-delivery` all the same: that
     * stage acknowledges and delivers the invoice's reports, and both are
     * one-way, so by the time it has run there is nothing left under "Not
     * Acknowledged" for this stage to find.
     *
     * Lettered rather than numbered so the stages after it keep the names
     * `--project=` and `test:chain` already use. It runs as the administrator,
     * which is the account those two screens belong to, so it follows
     * `setup-administrator` — the stage that signs that account back in after
     * the pathologist has had the browser.
     */
    {
      name: '8b-published',
      testMatch: /lab-report-published\.spec\.ts/,
      dependencies: ['setup-administrator'],
      use: { ...DESKTOP, storageState: ADMIN_STORAGE_STATE },
    },

    /**
     * The microbiology report, which stands apart from the chain above.
     *
     * A bill only reaches this screen if it carries a culture test whose sample
     * the lab has acknowledged, and it leaves for good once its report is
     * finalized — so it works on whatever the Pending tab is offering rather
     * than on the invoice the chain raised (see
     * tests/diagnostic/microbiology-report.spec.ts).
     *
     * It runs as the administrator, and it depends on `setup-administrator`
     * purely for the session: that is the stage that signs that account back in
     * after the pathologist has had the browser, so this is the first point in a
     * full run where the administrator's session file is valid again.
     */
    {
      name: '9-cs-report',
      testMatch: /microbiology-report\.spec\.ts/,
      dependencies: ['8b-published'],
      use: { ...DESKTOP, storageState: ADMIN_STORAGE_STATE },
    },

    /**
     * Handing the finished reports to the patient, which is where the round trip
     * ends.
     *
     * It works on the invoice the chain raised, and it can only do so once: the
     * screen's stages are one-way, so a second run finds its lists empty. It
     * runs as the administrator, and follows the microbiology report only
     * because that is the last stage to touch the reports before the counter
     * does.
     */
    {
      name: '10-report-delivery',
      testMatch: /report-delivery\.spec\.ts/,
      dependencies: ['9-cs-report'],
      use: { ...DESKTOP, storageState: ADMIN_STORAGE_STATE },
    },

    /**
     * Cancelling a billed test, which is not really part of the round trip.
     *
     * The two cancellation screens take an invoice number directly rather than
     * a date range, so any posted bill will do and this stage needs nothing the
     * chain produces beyond a number in test-data. It raises one request and
     * sends it straight back with Reverse Cancel, leaving the bill as it found
     * it, and it never grants a cancellation — see
     * tests/diagnostic/investigation-cancel.spec.ts.
     *
     * It hangs off `10-report-delivery` for the ordering rather than the data:
     * it runs as the administrator, and every administrator stage has to land
     * either side of the pathologist's, not in the middle of them. Last in the
     * chain is the safe side, and it keeps `--project=11-cancel --no-deps` as
     * the way to run it on its own against whatever invoice is recorded.
     */
    {
      name: '11-cancel',
      testMatch: /investigation-cancel\.spec\.ts/,
      dependencies: ['10-report-delivery'],
      use: { ...DESKTOP, storageState: ADMIN_STORAGE_STATE },
    },

    /**
     * Collecting the rest of the money on a bill that was posted owing it.
     *
     * Like the cancellation stage this one stands outside the round trip: the
     * chain's own invoice is a Staff Discount bill, which the app will not post
     * with anything owing, so this stage raises a plain bill of its own for the
     * registered patient and collects that — in cash, on a card and on a mobile
     * wallet, one instalment each (see tests/diagnostic/due-collection.spec.ts).
     * Its last test reads a corporate bill, which the corporate half of
     * `2-invoice` leaves outstanding.
     *
     * It runs as the administrator and so lands after the pathologist's stages
     * rather than among them, for the same reason `11-cancel` does.
     */
    {
      name: '12-due-collection',
      testMatch: /due-collection\.spec\.ts/,
      dependencies: ['11-cancel'],
      use: { ...DESKTOP, storageState: ADMIN_STORAGE_STATE },
    },

    /**
     * RE-AGENT MANAGEMENT (tests/Re-agent), which is a different module
     * altogether and shares nothing with the chain above.
     *
     * The diagnostic stages hand an invoice from one to the next; these
     * screens have no such thread, so they are one project rather than
     * fourteen and the files inside it run in file order. What little state
     * the suite does create — a pending store indent — it creates and then
     * reads back within a single spec (tests/Re-agent/reagent-indent.spec.ts).
     *
     * It depends on `setup` alone, for the administrator's session. Declared
     * after the numbered stages so that in a full run it lands once
     * `setup-administrator` has signed that account back in — the pathologist
     * switch in the middle of the chain leaves `admin.json` holding a dead
     * cookie until then, and this project has no account of its own.
     *
     * Note that this module is Radzen where the diagnostic screens are
     * MudBlazor; see the note at the top of pages/ReagentPage.ts before
     * borrowing a locator from one suite for the other.
     */
    {
      name: 'reagent',
      testMatch: /[\\/]Re-agent[\\/].*\.spec\.ts$/,
      dependencies: ['setup'],
      use: { ...DESKTOP, storageState: ADMIN_STORAGE_STATE },
    },

    /**
     * The end-to-end round trip (tests/E2E), which is not part of the chain
     * above and is not meant to be.
     *
     * The numbered projects are the module's test suite: a project per screen,
     * each spec taking that screen apart, the invoice handed from one to the
     * next through test-data/investigations.json. `tests/E2E` asks the other
     * question — does one patient's work get all the way from the counter to
     * the counter — and answers it in a single serial file on its own data
     * (test-data/e2e.json), so neither suite can disturb the other's numbers.
     *
     * One project rather than eight: the stages share a module and a browser
     * tab, so they need no project boundary to hand the invoice across, and
     * `--project=e2e` runs the whole journey on its own. It depends on `setup`
     * alone, for the administrator's session.
     *
     * Declared last on purpose. Stage 06 signs the administrator out to let the
     * pathologist sign the report off, and signs them back in afterwards — the
     * same switch `setup-pathologist` makes — so it must not land in the middle
     * of the numbered stages, which all run as the administrator. Playwright
     * takes independent projects in declaration order, and last is the safe
     * side of them.
     */
    {
      name: 'e2e',
      testMatch: /[\\/]E2E[\\/].*\.spec\.ts$/,
      dependencies: ['setup'],
      use: { ...DESKTOP, storageState: ADMIN_STORAGE_STATE },
    },

    // {
    //   name: 'firefox',
    //   use: { ...devices['Desktop Firefox'] },
    // },

    // {
    //   name: 'webkit',
    //   use: { ...devices['Desktop Safari'] },
    // },

    /* Test against mobile viewports. */
    // {
    //   name: 'Mobile Chrome',
    //   use: { ...devices['Pixel 5'] },
    // },
    // {
    //   name: 'Mobile Safari',
    //   use: { ...devices['iPhone 12'] },
    // },

    /* Test against branded browsers. */
    // {
    //   name: 'Microsoft Edge',
    //   use: { ...devices['Desktop Edge'], channel: 'msedge' },
    // },
    // {
    //   name: 'Google Chrome',
    //   use: { ...devices['Desktop Chrome'], channel: 'chrome' },
    // },
  ],

  /* Run your local dev server before starting the tests */
  // webServer: {
  //   command: 'npm run start',
  //   url: 'http://localhost:3000',
  //   reuseExistingServer: !process.env.CI,
  // },
});
