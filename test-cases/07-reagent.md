# Reagent management — test cases

> Change requests **14**, **16**, **17**, **18**, and the unattached "Supplier Name" line under
> item 19.
> Screens: Reagent Consumption (`/reagentmanagement/reagent-consumption`), Stock Receive
> (`/reagent/stock-receive`), Purchase Requisition (`/reagent/purchase-requisiontion`), Brand Name
> (`/reagent/brand-name`).

This is the one module on the list the suite already covers: [tests/Re-agent/](../tests/Re-agent/)
drives thirty-eight screens, and its defects are written up in
[reagent-management-findings.md](../bug-report/reagent-management-findings.md). Routes below are
taken from `REAGENT_ROUTES` in [utils/constants.ts](../utils/constants.ts) — several are misspelled
in the app itself (`requisiontion`, `acess`, `aknowledgement`), so type them from there, not from
the menu label.

**Accounts** — `NurAlom02` (Reagent Executive), `Kabir02` (In-Charge (Reagent)), `Hadi02`
(Purchase Officer (Re-Agent)), `Admin02` (Administrator).
**Store** — Dhanmondi Branch Re-agent Store, as the existing suite uses.

> **Standing caution from the existing suite** — `RM_B_01` has the Stock Dashboard dating a
> multi-batch item by the batch that expires **last**, and `RM_B_02` has the Stock Dashboard and
> the Sub-store Dashboard valuing the same stock differently. Any reconciliation below that uses
> those screens has to allow for both, or it will chase the wrong discrepancy.

---

## CR-14 — Reagent consumption still shows a large discrepancy

**What was asked** — "ekhono onek discrepancy ashtese" — the gap has to be closed, and followed
up. Consumption is derived: Reagent and Test Mapping ties a brand extension to a lab test so that
billing the test draws the reagent down, while Re-Agent Uses, Reagent Manual Use and Reagent
Adjustment move it outside that path. A discrepancy is therefore almost always one of those four
feeds being counted twice, not at all, or on the wrong date. These cases isolate them one feed at
a time.

### RGT-CON-01 — One billed test consumes exactly its mapped quantity

| | |
| --- | --- |
| **Screen** | Reagent Consumption |
| **Role** | Reagent Executive (`NurAlom02`) |
| **Priority** | **High** |
| **Build status** | Changed — defect |
| **Automation** | New spec alongside `tests/Re-agent/reagent-stock.spec.ts` |

**Pre-condition** — a test mapped in Reagent and Test Mapping to a known brand extension at a
known quantity per test; opening stock recorded.

**Steps**
1. Note the mapped quantity per test and the opening stock.
2. Bill, collect, acknowledge and enter results for **one** such test.
3. Read Reagent Consumption for that date and item.

**Expected** — consumption equals exactly the mapped quantity, once. Closing stock = opening −
that quantity.

### RGT-CON-02 — The consumption event is pinned to a defined step

| | |
| --- | --- |
| **Priority** | **High** |
| **Build status** | Changed |

**Steps** — record consumption after each of: billing, sample collection, acknowledgement, result
entry, and finalization.

**Expected** — it is drawn down at exactly one of those steps, the same one every time, and that
step is written down here. A reagent counted at billing *and* again at result entry is a doubling
that looks like a discrepancy.

### RGT-CON-03 — A cancelled test does not consume

| | |
| --- | --- |
| **Priority** | **High** |
| **Build status** | Changed |

**Steps** — bill a mapped test, then cancel it through Send Request for Cancel and Approve Cancel
Request (the `11-cancel` pair), before and then after the consumption step.

**Expected** — cancelling before consumption consumes nothing; cancelling after it reverses the
draw-down exactly once. Neither leaves a half reversal.

### RGT-CON-04 — A repeated or re-run test consumes again

| | |
| --- | --- |
| **Priority** | High |
| **Build status** | Changed |

**Steps** — re-run a test on the same sample.

**Expected** — the second run consumes the mapped quantity again, and the report says there were
two. Runs that consume reagent but are never counted are the other half of a gap.

### RGT-CON-05 — Manual use is counted once and only once

| | |
| --- | --- |
| **Priority** | **High** |
| **Build status** | Changed |

**Steps** — post a Reagent Manual Use / Re-Agent Uses entry for a quantity, then read Reagent
Consumption and the stock screens.

**Expected** — the quantity appears once in consumption and once against stock. Manual use counted
in consumption *and* separately against stock while the mapped path also fires is the classic
double count.

### RGT-CON-06 — Adjustments are shown as adjustments, not consumption

| | |
| --- | --- |
| **Priority** | High |
| **Build status** | Changed |

**Steps** — post a Reagent Adjustment (damage, expiry write-off) and re-read consumption.

**Expected** — consumption is unchanged; the adjustment appears in its own column or its own
report. Stock falls by it, consumption does not.

### RGT-CON-07 — Consumption reconciles to the stock movement

| | |
| --- | --- |
| **Priority** | **High** |
| **Type** | Reconciliation |
| **Build status** | Changed |

**Steps** — for one item, one store and one date range, compute:
`opening + received + transferred in − issued out − returned − adjusted − consumed = closing`.

**Expected** — the identity holds exactly. Whatever is left over **is** the discrepancy, and its
size names the feed to look at next. Read closing from Current Stock rather than the Stock
Dashboard, given `RM_B_01` and `RM_B_02`.

### RGT-CON-08 — Consumption reconciles to the test count

| | |
| --- | --- |
| **Priority** | **High** |
| **Type** | Reconciliation |
| **Build status** | Changed |

**Steps** — for one mapped test over a week, take the count of tests performed from the
diagnostic MIS and multiply by the mapped quantity; compare with Reagent Consumption.

**Expected** — the two agree, allowing for manual use declared separately. This is the comparison
the complaint is really about, and it is the one to run first each time the fix is re-checked.

### RGT-CON-09 — An unmapped test consumes nothing, visibly

| | |
| --- | --- |
| **Priority** | High |
| **Build status** | Changed |

**Steps** — perform a test that has no mapping.

**Expected** — no consumption, **and** the test is listed somewhere as unmapped. Silent
non-consumption is how a gap grows without anyone seeing it; an "unmapped tests performed" list
is the cheapest fix for the follow-up CR-14 asks for.

### RGT-CON-10 — Date boundaries and store scope

| | |
| --- | --- |
| **Priority** | Medium |
| **Type** | Boundary |
| **Build status** | Changed |

**Steps** — a test run at 00:05 on the From date and one at 23:55 on the To date; then the same
item consumed in two stores.

**Expected** — both ends inclusive; each store's consumption reported against that store, and the
all-stores total their sum.

### RGT-CON-11 — Batch and expiry are drawn down oldest-first

| | |
| --- | --- |
| **Priority** | Medium |
| **Build status** | Changed |

**Steps** — hold two batches of the same item with different expiries and consume less than the
older batch holds.

**Expected** — the older batch is drawn first, and consumption names the batch it came from. (This
is also what `RM_B_01` gets wrong on the dashboard; the two should be fixed to agree.)

### RGT-CON-12 — Re-running the report twice gives the same answer

| | |
| --- | --- |
| **Priority** | Medium |
| **Build status** | Changed |

**Expected** — same range, same numbers, with no transactions in between. A report that moves on
its own is not reconcilable at all.

---

## CR-16 — Stock receive voucher: smaller type, 20 items to a page *(reported Done)*

**What was asked** — the Store Receive voucher's font is to be reduced so twenty items fit on one
page. Marked **Done** on the list, so these are verification cases.

### RGT-SR-01 — Twenty items fit on one page

| | |
| --- | --- |
| **Screen** | Stock Receive → voucher print |
| **Role** | Purchase Officer (Re-Agent) (`Hadi02`) |
| **Priority** | High |
| **Build status** | **Done — verify** |

**Pre-condition** — a stock receive with exactly 20 item lines.

**Steps** — print the voucher and count the pages.

**Expected** — one page, all twenty lines on it, nothing clipped at the foot.

### RGT-SR-02 — The twenty-first line starts a second page properly

| | |
| --- | --- |
| **Priority** | High |
| **Type** | Boundary |
| **Build status** | Done — verify |

**Pre-condition** — a receive with 21 lines.

**Expected** — twenty on page 1, the twenty-first on page 2 with the column headers repeated and
the page numbered. Totals print once, on the last page.

### RGT-SR-03 — The smaller type is still legible and nothing is truncated

| | |
| --- | --- |
| **Priority** | High |
| **Build status** | Done — verify |

**Steps** — print a voucher whose lines carry long brand names, long batch numbers, four-figure
quantities and amounts with decimals.

**Expected** — every column shows its value in full. The font reduction must not have been paid
for with an ellipsis in the brand column, and the printed page is readable at arm's length.

### RGT-SR-04 — A one-line voucher is not stretched

| | |
| --- | --- |
| **Priority** | Medium |
| **Type** | Boundary |
| **Build status** | Done — verify |

**Expected** — a single-item receive prints a normal short voucher, not one line spread down a
page.

### RGT-SR-05 — Header, footer and signatures survive

| | |
| --- | --- |
| **Priority** | Medium |
| **Type** | Regression |
| **Build status** | Done — verify |

**Expected** — voucher no., date, supplier, store, received-by and the signature blocks are all
still on the page at the new size, with discount and VAT lines intact.

---

## CR-17 — Purchase Requisition needs a Draft option

### RGT-PR-01 — A Draft option exists

| | |
| --- | --- |
| **Screen** | Purchase Requisition (`/reagent/purchase-requisiontion`) |
| **Role** | Purchase Officer (Re-Agent) (`Hadi02`) |
| **Priority** | High |
| **Build status** | **Pending development** |

**Expected** — a **Save as Draft** action beside Submit, and a Draft entry in the menu or a Draft
status in the requisition list.

### RGT-PR-02 — A draft is saved without entering approval

| | |
| --- | --- |
| **Priority** | **High** |
| **Build status** | Pending development |

**Steps** — build a requisition of three items, Save as Draft, then open Approve Purchase
Requisition as `Kabir02`.

**Expected** — the draft is **not** awaiting approval. It holds no requisition number, or holds a
provisional one clearly marked as such.

### RGT-PR-03 — A draft can be reopened and edited

| | |
| --- | --- |
| **Priority** | High |
| **Build status** | Pending development |

**Steps** — reopen the draft, change a quantity, add an item, remove one, save again.

**Expected** — every edit persists; the draft stays a draft; no second draft is created.

### RGT-PR-04 — A draft can be submitted

| | |
| --- | --- |
| **Priority** | **High** |
| **Build status** | Pending development |

**Steps** — submit the draft.

**Expected** — it becomes a pending requisition with a real requisition number, appears on Approve
Purchase Requisition, and no longer appears as a draft. The number is allocated at submission, in
sequence, with no gap left by drafts that were never submitted.

### RGT-PR-05 — A draft can be deleted

| | |
| --- | --- |
| **Priority** | Medium |
| **Build status** | Pending development |

**Expected** — deleted with a confirmation, gone from the list, and nothing downstream affected.

### RGT-PR-06 — A draft affects nothing

| | |
| --- | --- |
| **Priority** | **High** |
| **Type** | Negative |
| **Build status** | Pending development |

**Steps** — with a draft outstanding, check the ROL Dashboard, the item's pending-requisition
quantity, and Supplier Wise Order Generate.

**Expected** — none of them counts the draft. A draft is a private note until it is submitted.

### RGT-PR-07 — A draft is private to the user who saved it

| | |
| --- | --- |
| **Priority** | Medium |
| **Type** | Negative |
| **Build status** | Pending development |

**Steps** — look for `Hadi02`'s draft as `Kabir02` and as `NurAlom02`, by list and by URL.

**Expected** — not listed and not reachable — or visible per a stated rule, if drafts are meant to
be shared. Given `RM_B_12` (the Supplier master served to roles whose menu hides it), check the
**URL**, not just the menu.

### RGT-PR-08 — Submitting twice does not raise two requisitions

| | |
| --- | --- |
| **Priority** | High |
| **Type** | Negative |
| **Build status** | Pending development |

**Steps** — press Submit twice quickly, and submit the same draft from two tabs.

**Expected** — one requisition. (The suite already double-presses Save elsewhere for exactly this
reason.)

---

## CR-18 — Brand Name needs an Active / Inactive option

### RGT-BN-01 — The brand master carries a status

| | |
| --- | --- |
| **Screen** | Brand Name (`/reagent/brand-name`) |
| **Role** | Reagent Executive (`NurAlom02`) |
| **Priority** | High |
| **Build status** | **Pending development** |
| **Automation** | Extends `tests/Re-agent/reagent-masters.spec.ts` |

**Expected** — an Active / Inactive control on create and on edit, defaulting to **Active** on a
new brand.

### RGT-BN-02 — The status saves and reads back

| | |
| --- | --- |
| **Priority** | High |
| **Build status** | Pending development |

**Steps** — create a brand, deactivate it, reopen it; reactivate it, reopen again.

**Expected** — the status reads back as saved each time, and the list column agrees with the form.

### RGT-BN-03 — The list can be filtered by status

| | |
| --- | --- |
| **Priority** | High |
| **Build status** | Pending development |

**Steps** — filter to Active, to Inactive, and to All.

**Expected** — each returns its own rows; All is their sum.

### RGT-BN-04 — An inactive brand is not offered for new transactions

| | |
| --- | --- |
| **Priority** | **High** |
| **Build status** | Pending development |

**Steps** — look for the inactive brand in the pickers on Purchase Requisition, Purchase Order,
Stock Receive, Reagent Indent and Reagent and Test Mapping.

**Expected** — absent from all of them, and refused if forced in by a replayed request.

### RGT-BN-05 — Existing documents and stock keep the brand

| | |
| --- | --- |
| **Priority** | **High** |
| **Type** | Regression |
| **Build status** | Pending development |

**Steps** — deactivate a brand that has stock on hand and documents in history; then open a past
purchase order, the stock dashboard, and the consumption report.

**Expected** — the brand still prints its name everywhere it already appears, its stock is still
counted and still valued, and nothing reads `null` or an id in place of the name. Deactivating is
not deleting.

### RGT-BN-06 — Brand extensions follow their brand

| | |
| --- | --- |
| **Priority** | High |
| **Build status** | Pending development |

**Steps** — deactivate a brand that has brand extensions, then look for those extensions in a
requisition picker.

**Expected** — the stated rule holds: the extensions go inactive with it, or they are blocked with
a message naming the inactive brand. They must not remain quietly orderable.

### RGT-BN-07 — Reactivating restores it

| | |
| --- | --- |
| **Priority** | Medium |
| **Build status** | Pending development |

**Expected** — the brand is offered again everywhere it was before, with no duplicate created.

### RGT-BN-08 — Who changed the status, and when, is recorded

| | |
| --- | --- |
| **Priority** | Medium |
| **Build status** | Pending development |

**Expected** — an audit row with user and timestamp.

---

## Unattached — "Supplier Name Add hobe & UI modify hobe"

> **Open question.** This line sits under item 19 (OPD → Doctor appointment), where a supplier has
> no meaning. It most likely belongs to one of the reagent screens immediately above it in the
> list — Brand Name is the best fit, since a brand has a supplier. The cases below are written
> for Brand Name and should be re-pointed once the screen is confirmed. **Do not treat them as
> agreed scope until then.** See *Open questions* in the [index](README.md).

### RGT-SUP-01 — Supplier can be set on a brand

| | |
| --- | --- |
| **Priority** | Medium |
| **Build status** | Pending development, **screen unconfirmed** |

**Expected** — a Supplier Name field on the brand form, choosing from the Supplier master
(`/reagent/supplier`), saving and reading back. Whether it is one supplier or several is part of
the open question.

### RGT-SUP-02 — The supplier flows to the documents that need it

| | |
| --- | --- |
| **Priority** | Medium |
| **Build status** | Pending development, screen unconfirmed |

**Expected** — Supplier Wise Order Generate groups the brand under its supplier, and Purchase
Order defaults to it.

### RGT-SUP-03 — The modified layout is still usable

| | |
| --- | --- |
| **Priority** | Medium |
| **Build status** | Pending development, screen unconfirmed |

**Expected** — at the resolution the counters run, every field is reachable without sideways
scrolling, the tab order runs top to bottom, labels stay with their inputs, and the existing
masters spec (`reagent-masters.spec.ts`) still finds its fields.
