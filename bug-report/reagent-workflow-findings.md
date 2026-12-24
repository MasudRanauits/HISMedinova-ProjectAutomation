# Reagent management — findings from a workflow survey

| | |
| --- | --- |
| **System** | HIS ERP — Medinova Medical Services Ltd. (UAT, `https://202.4.101.118:1115/`) |
| **Found by** | A read-only survey of all 39 screens the module serves, followed by targeted checks of what the survey raised |
| **Date observed** | 23 December 2026 |
| **Account** | `Admin02` (Administrator) |
| **Scope** | RE-AGENT MANAGEMENT only. The diagnostic chain is reported separately |

---

## How this was produced, and what it did not do

The module was walked screen by screen: every route in `REAGENT_ROUTES` plus the one the sidebar
offers that is not in it. For each screen the survey recorded the heading it draws, its tabs, its
form controls, its grid columns and its buttons. Whatever that raised was then checked a second
time against the live screen before being written here.

**Nothing below was submitted.** No requisition was raised, no indent approved, no stock
received, no master created. Every screenshot is of a screen as it is served.

One shot needs a word of explanation. A native `<select>` draws its options in a popup the
operating system owns, which no screenshot can reach. The Dept list in `RGW_B_01` was therefore
photographed by giving that element a `size` for the duration of the shot, so the entries it
holds are drawn on the page. That changed the element in one browser and nothing else: no value
was chosen and nothing was posted.

This survey covers **structure and state**. It cannot answer what the write paths do — whether
an approval really moves stock, whether a short issue is reconciled — because answering those
means creating inventory and payables that cannot be reversed from the UI. Those questions are
written up as test cases in
[test-cases/09-reagent-workflow.md](../test-cases/09-reagent-workflow.md) for a UAT window.

---

## Summary

Four defects, one coverage gap, and one thing that is **not** a defect although the suite
reports it as one.

**`RGW_B_01` puts an error message in a dropdown and lets it be chosen.** The Dept list on
Purchase Requisition opens with `Reagent department not found` — a lookup failure rendered as the
first selectable entry. A requisition can be raised against it.

**`RGW_B_02` gives Store Indent a line grid and no way to fill it.** The screen asks for a
product and a quantity, draws a grid for the lines, and offers exactly one button: Save. This was
already filed as `RM_B_09` and still stands.

**`RGW_B_03` leaves four screens unable to say what they are.** Already filed as `RM_B_04`, still
exactly four, still the same four.

**`RGW_B_04` tells a browser with no session that it already has one.** `/Account/Login` sometimes
answers "Welcome back! You are already logged in" to a profile that has never been here, and then
does not redirect — leaving no form to sign in on. It is the same missing step as the sign-in
blocker already filed, and it is what stops eight role-access cases from running at all.

**`RGW_C_01` is a coverage gap, not a fault**: a screen called Product Ledger has appeared on the
menu and the suite has never opened it. It is the only screen in the module carrying a running
balance, which makes it the natural answer to every "where did the stock go" question the test
cases ask.

**`RGW_N_01` is a false alarm from our own suite.** `RM_STK_01` reports the Reagent Stock
Dashboard as failing to render. It renders correctly; the test is looking at the wrong element.
Recorded here so nobody spends a morning on it.

---

## RGW_B_01 — A lookup failure is offered as a department

| | |
| --- | --- |
| **Severity** | High |
| **Screen** | Purchase Requisition → ADD REQUISITION |
| **URL** | `https://202.4.101.118:1115/reagent/purchase-requisiontion` |
| **Observed** | 23 Dec 2026 |

**Steps**

1. Sign in as `Admin02` and open the URL above.
2. On the ADD REQUISITION tab, open the **Dept** list.

**Expected** — the list offers departments.

**Actual** — the first entry is the sentence `Reagent department not found`, followed by the nine
real departments. It is an ordinary `<option>`: it can be highlighted, chosen, and left on the
form when Save is pressed.

The list, read off the page in full:

```
Reagent department not found
Reagent
Engineering
ICT
HR & Payroll
Nursing
Pharmacy
Billing
Admission
Air Condition
```

![The Dept list with every entry drawn. The first is not a department](screenshots/rw-b01-dept-not-found.png)

**Why it matters.** Two things are wrong at once. The message says a lookup failed, so something
the screen expected to find is missing — and that is being reported to the operator as inventory
data rather than as an error. And because it is selectable, a requisition can be saved carrying
it. Whatever department id sits behind that entry is what the requisition, and everything
downstream of it, will be written against.

**Also worth fixing while this is open:** the Dept `<select>` carries no `name` attribute. It
used to be `model.StoreDeptId`, and the suite still addresses it that way — which is why
`RM_PRC_01` reports "no department picker" on a screen that plainly has one. The field is fine;
the handle it was held by is gone.

---

## RGW_B_02 — Store Indent has a line grid and nothing that fills it

| | |
| --- | --- |
| **Severity** | High |
| **Screen** | Reagent Indents (the screen heads itself "Store Indent") |
| **URL** | `https://202.4.101.118:1115/reagent/reagent-indent` |
| **Observed** | 23 Dec 2026 — previously filed as `RM_B_09` |

**Steps**

1. Open the URL above.
2. Choose an **Indent To** store, a **Department** and a **Priority**; choose a **Product** and
   type a **Quantity**.
3. Look for the control that puts that line into the grid below.

**Expected** — a labelled control that adds the line.

**Actual** — there is none. The form carries Indent To, Department, Priority, Product, Item
Description and Quantity. The grid beneath carries `SRL.NO | BRAND EXTENSION | QUANTITY |
REMARKS` and is empty. The only two buttons on the screen are the module name in the breadcrumb
and **Save**. A sweep of the rendered page finds no Add button and no `+` icon of any kind.

![Store Indent: a product, a quantity, an empty line grid, and one Save button](screenshots/rw-b02-indent-no-add.png)

**Why it matters.** This is the first step of the whole distribution chain — the lab asking for
stock. An operator who cannot discover how to add a line cannot raise an indent at all, and the
screen gives them nothing to try. That the automated suite has to drive it by a route "nothing
mentions" is the same finding from the other side.

---

## RGW_B_03 — Four screens do not say which screen they are

| | |
| --- | --- |
| **Severity** | Low |
| **Screens** | four, below |
| **Observed** | 23 Dec 2026 — previously filed as `RM_B_04` |

Every other screen in the module draws its name in a page title. These four draw nothing: no
`.page-title`, no heading element of any kind.

| Screen, as the menu names it | URL |
| --- | --- |
| Approved Purchase Requisition | `https://202.4.101.118:1115/reagent/approved-purchase-requisiontion` |
| Supplier Wise Order Generate | `https://202.4.101.118:1115/reagent/supplierwise-order-generate` |
| Indent Acknowledgement | `https://202.4.101.118:1115/reagent/store-indent-aknowledgement` |
| Issue Acknowledgement | `https://202.4.101.118:1115/reagent/issue-aknowledgement` |

![Issue Acknowledgement, which never says that is what it is](screenshots/rw-b03-no-heading.png)

**Why it matters.** Three of the four are steps in the middle of a chain, where knowing which of
two near-identical screens is on display is the whole question — Indent Acknowledgement and Issue
Acknowledgement draw almost the same two grids. The breadcrumb carries the name; the screen does
not.

---

## RGW_C_01 — Product Ledger is on the menu and in no test

| | |
| --- | --- |
| **Severity** | Coverage gap, not a fault |
| **Screen** | Product Ledger |
| **URL** | `https://202.4.101.118:1115/reagent/product-ledger` |
| **Observed** | 23 Dec 2026 |

The sidebar now offers 39 reagent screens. `REAGENT_ROUTES` knows 38. The one it does not know
is Product Ledger, which draws:

```
SL | Date / Time | Type | Voucher No | Party | Batch / Expiry | In | Out | Balance | User
```

![Product Ledger — a movement-by-movement account of one product](screenshots/rw-b04-product-ledger.png)

**Why it matters.** This is the only screen in the module that shows a **running balance**, and
the only one that names the voucher and the user behind each movement. Every reconciliation
question the module raises — the consumption discrepancy behind `CR-14`, where a short issue
went, whether an adjustment is attributable — is answerable here and awkward everywhere else.

`RM_NAV_01` already fails for exactly this reason: it reports
`ON THE MENU, NOT IN REAGENT_ROUTES: /reagent/product-ledger`, which is the test working as
designed. Adding the route turns the failure into coverage.

---

## RGW_B_04 — A browser with no session is told it already has one

| | |
| --- | --- |
| **Severity** | High |
| **Screen** | Sign-in |
| **URL** | `https://202.4.101.118:1115/Account/Login` |
| **Observed** | 23 Dec 2026 |

**Steps**

1. Open `/Account/Login` in a browser profile that has never visited the server.
2. Read what comes back.

**Expected** — the sign-in form.

**Actual** — sometimes a page carrying nothing but:

> "Welcome back! You are already logged in. Redirecting to the home page...

and then no redirect arrives. The browser holds `.AspNetCore.Culture` and `HIS.Antiforgery` and
**no identity cookie**, so the claim is not merely unhelpful — it is wrong.

**What was established, and what was not.** Asked from a standalone script, a cookie-less context
is served the form every time: before anything has signed in, with a signed-in context open
alongside it in the same browser, from a second browser process, headless and headed alike. So
it is not one browser's session leaking into another's, which was the first thing worth ruling
out. Asked from inside the test runner against the same URL, the same thing fails three times
out of three. What differs between the two could not be determined from outside the server.

**Why it matters.** An operator who is not signed in is told they are, and then left on a page
with no form to sign in on and no link off it. There is nothing to act on — not even the
"Invalid login attempt" a wrong password would at least have produced.

This is the other face of the sign-in blocker already written up in
[reagent-management-findings.md](reagent-management-findings.md), where a correct password is
accepted and the redirect never comes. Both are the same missing step on the same screen, and
both are worth one server-side look at what happens around `SignInAsync` on this deployment.

**What it costs the suite.** `RM_ACC_01` and everything serial behind it — eight cases covering
what each of the four reagent roles can reach — cannot run at all. Those cases sign each role in
themselves rather than borrowing a saved session, which is the only way to ask the question they
exist for, so there is no way around it from the test side. The spec now asks three times and
then fails saying exactly this.

---

## RGW_N_01 — The Stock Dashboard is fine; our test is not

| | |
| --- | --- |
| **Severity** | None — recorded so it is not chased |
| **Screen** | Reagent Stock Dashboard |
| **URL** | `https://202.4.101.118:1115/reagent/stock-dashboard` |

`RM_STK_01` fails with "expected visible, received hidden", which reads like a screen that does
not render. It renders completely: heading and strapline, the Store / From / To / Sub Group /
Search filters, a Load and a Clear, all six quick-filter chips (`All`, `In stock`, `Low (≤2)`,
`Expiring ≤6 months`, `Out of stock`, `Sale price missing`), five summary tiles, and the grid
with its eighteen columns.

![The Reagent Stock Dashboard on opening, with nothing selected yet](screenshots/rw-b05-stock-dashboard.png)

The test waits on `.page-title, .rsd-chip, .rz-data-grid, .table-responsive, form` and takes
`.first()`. That resolves in document order, and what comes first is a `.rz-data-grid` belonging
to the Store picker's popup, which measures 0 × 0 while the picker is closed. The test is
watching the wrong element.

**Fix is on our side**, in `tests/Re-agent/reagent-stock.spec.ts`: wait on the page title, or on
the chip row, rather than on whichever of five selectors the DOM happens to put first.

---

## Two smaller things, noted rather than argued

**A quantity that is set rather than typed is not seen.** On Store Indent
(`https://202.4.101.118:1115/reagent/reagent-indent`), putting a value into the Quantity box
programmatically — the value set and one `input` event raised — leaves the box visibly holding
the number and the server holding nothing: pressing Enter is answered with **"Please insert
Quantity"**. Typing the same digit a key at a time works, and the line goes on the grid. The
binding evidently commits on keystrokes only.

Whether a **paste** behaves like the first case or the second was not tested, and it is the one
that matters: an operator pasting a quantity from a list would be told to insert a quantity they
can see in the box. Worth ten minutes with the screen to settle.

**Two of the five master grids have no rows-per-page control.** Group, Supplier and Store each
draw a `PaginationContext.CurrentPageSize` select; Brand Name
(`https://202.4.101.118:1115/reagent/brand-name`) and Brand Extension
(`https://202.4.101.118:1115/reagent/brand-extension`) draw none, and both open on ten rows.
They are built with a different grid component — their column headers carry sort buttons where
the other three do not. Whether those two can be paged at all by their Next and Last buttons is
`RGW-MST-03`'s question in the test cases.

---

## What this survey could not establish

Everything in the module's write paths, which is most of what matters:

- whether an approved quantity smaller than the requested one is honoured all the way to the lab
- whether a partial issue leaves the right remainder outstanding
- whether a lab can acknowledge more than it was served
- whether receiving stock creates it exactly once, at the batch and expiry entered
- whether a mapped test draws exactly its mapped quantity, once
- whether a person who raises a document can approve it

These are written as runnable cases in
[test-cases/09-reagent-workflow.md](../test-cases/09-reagent-workflow.md). They need a UAT window
and someone willing to let the data stand, because none of those steps can be undone from the UI.

The earlier defects `RM_B_01`, `RM_B_02`, `RM_B_03`, `RM_B_05` to `RM_B_08`, `RM_B_10`, `RM_B_11`
and `RM_B_12` were not re-tested here and are not re-reported; they stand as written in
[reagent-management-findings.md](reagent-management-findings.md).

---

## What the suite was doing about all this, and what it does now

The build these findings are taken from had moved under the suite, and the suite had not been
told. Thirteen cases were failing and twenty-eight more never ran behind them; two were passing
while checking the wrong thing. All of it traced to the same handful of changes in the app, and
all of it has been corrected:

| What changed in the app | What it broke, and what was done |
| --- | --- |
| The store picker became a **Radzen lookup** on Store Indent, Transfer Indent and all four stock dashboards, where it was a `<select>` | Addressed by position, the three controls on Store Indent each took the next one's value — the store took the department's, the department took the priority's — and nothing failed. `RM_IND_01` and `RM_IND_02` were passing while reporting the **department list** as the stores on offer. All of them are found by their labels now |
| The product lookup is no longer the only Radzen dropdown on the indent screens | `lookup(0)` was searching the store catalogue for a reagent, which is why "sodium" came back offering one blank row |
| Fields have **lost their `name` attributes** — the requisition's Dept, the purchase order's Order No, the whole Add BrandName form — or gained a prefix (`DiscPercent` → `Entry.DiscPercent`) | Five cases could not find controls that were plainly on screen. They are found by label, id or placeholder now, none of which moved |
| Buttons renamed: "Draft List" → "Draft", "Save" → "Save & Print" on Stock Receive | Two cases timed out clicking a button that no longer existed. Note that `RM_PRC_07` names both in full rather than matching `/^save/`, so it can never press **Save Draft**, which does write |
| Two dashboards draw their heading as a bare `h1` and carry no grid or form | `ReagentPage.ready` waited ninety seconds on screens that were fully drawn |
| The store picker's panel sits in the DOM, ten rows deep, while closed | A dashboard with no store chosen reported ten lines of stock it did not have |

Two cases were also reporting defects fixed that nobody had looked at. `RM_STK_05` is marked
`test.fail`, read the expiry dashboard on its default window rather than **Expired**, found an
empty grid, had nothing to contradict, and so passed — announcing `RM_B_11` as fixed. It now
filters to Expired and skips, saying which store was empty, when there is nothing to judge.
`RM_STK_01` is the `RGW_N_01` above.

**Where the suite stands after that: 39 passing, 1 failing, 2 skipped.** The one failure is
`RM_ACC_01` and the seven cases that did not run are the rest of the role-access spec queued
behind it — all of them `RGW_B_04`, and none of them fixable from the test side.

---

## Reproducing

Everything above is read-only.

```powershell
# the survey that produced the screen map
node bug-report/survey-reagent.js

# the shots in this report
node bug-report/shoot-reagent.js
```

The suite's own reagent project, for the three failures quoted:

```powershell
npx playwright test --project=reagent --no-deps --grep "RM_NAV_01|RM_PRC_01|RM_STK_01"
```
