# Reagent management — workflow test cases

> Written from a read-only survey of all 39 screens the module serves on
> `202.4.101.118:1115`, taken 23 December 2026. Every route, field, grid column and button
> quoted below was read off the running build rather than from the specification, so where the
> build and the specification disagree, this document describes the build.

These cases follow the **stock itself** rather than the screens: a reagent arrives from a
supplier, sits in a main store, is asked for by a lab, is served, is used by a test, and is
counted. Each chain below is one of those journeys, and each case asks a question that can only
be answered by walking it.

The existing suite ([tests/Re-agent/](../tests/Re-agent/)) covers structure — does each screen
load, does each grid carry its columns, can each role reach what its menu offers. It deliberately
does **not** drive the write paths, because approving an indent, issuing against it, placing an
order and receiving stock all move real inventory or create a real payable, and none can be
reversed from the UI. That is the gap these cases fill, and it is why most of them are marked for
a UAT window rather than for automation.

**Routes** — several are misspelled in the app itself (`requisiontion`, `acess`,
`aknowledgement`, `extionsion`), and two sit on `/reagentmanagement/` where the other
thirty-seven sit on `/reagent/`. Type them from
[utils/constants.ts](../utils/constants.ts), not from the menu label.

**Accounts** — `NurAlom02` (Reagent Executive, 5 screens), `Kabir02` (In-Charge (Reagent), 31),
`Hadi02` (Purchase Officer (Re-Agent), 35), `Admin02` (Administrator, 38). The sidebar now
offers **39**; see `RGW-NAV-01`.

> **Standing caution.** `RM_B_01` has the Stock Dashboard dating a multi-batch item by the batch
> that expires **last**, and `RM_B_02` has the Stock Dashboard and the Sub-store Dashboard
> valuing the same stock differently. Any reconciliation below that reads those two screens has
> to allow for both, or it will chase the wrong discrepancy. See
> [reagent-management-findings.md](../bug-report/reagent-management-findings.md).

---

## The module as this build serves it

Three chains, and a set of masters underneath them.

**Masters.** A **Group** holds sub groups → a **Brand Name** belongs to a sub group and carries a
unit → a **Brand Extension** is the thing actually stocked, carrying purchase price, sale price
and reorder level. Every requisition, order, indent and issue below is written against a brand
extension, so a fault in the masters surfaces as a fault everywhere else.

**Chain A — procurement, supplier to main store.**

| Step | Screen | Route | What it decides |
| --- | --- | --- | --- |
| 1 | ROL Dashboard | `/reagent/rol-brand-extionsion` | what has fallen below its reorder level |
| 2 | Purchase Requisition | `/reagent/purchase-requisiontion` | store, dept, supplier, items, quantities, prices |
| 3 | Approve Purchase Requisition | `/reagent/purchase-requisiontion-review` | the **approved quantity**, which may be less than asked |
| 4 | Approved Purchase Requisition | `/reagent/approved-purchase-requisiontion` | the queue of what may now be ordered |
| 5 | Supplier Wise Order Generate | `/reagent/supplierwise-order-generate` | splits one requisition across suppliers |
| 6 | Purchase Order | `/reagent/purchase-order` | the order itself |
| 7 | **Stock Receive** | `/reagent/stock-receive` | **batch, expiry, rate, discount, VAT — inventory is created here** |
| 8 | Stock Receive Dashboard | `/reagent/stock-receive-dashboard` | what was received |

Step 7 is the only step in the chain that creates stock. Everything before it is paperwork;
everything after it is reporting.

**Chain B — distribution, main store to department.**

| Step | Screen | Route | What it decides |
| --- | --- | --- | --- |
| 1 | Reagent Indents | `/reagent/reagent-indent` | the lab asks: store, department, priority, items, quantities |
| 2 | Indent Review and Approval | `/reagent/indent-review-and-approval` | **ApprovedQty**, against StockQty and Req.Qty |
| 3 | Issue | `/reagent/issues` | **ServedQty** — the store may serve in parts |
| 4 | Issue Acknowledgement | `/reagent/issue-aknowledgement` | **Acknowledged Qty** — what the lab says arrived |

Four quantities, each able to differ from the one before it: asked → approved → served →
acknowledged. Most of the cases below are about what happens when they do.

Sideways and backwards: **Transfer Indent** (`/reagent/transfer-indent`) moves stock between
stores, **Return to Main Store** (`/reagent/store-return`) and **Supplier Return**
(`/reagent/supplier-return`) send it back, each with its own acknowledgement screen.

**Chain C — consumption.** **Reagent and Test Mapping**
(`/reagent/re-agent-test-mapping`) ties a brand extension to a lab test at a quantity per test,
which is what makes billing a test draw the reagent down. **Re-Agent Uses**
(`/reagentmanagement/reagent-manual-use`) and **Reagent Consumption**
(`/reagentmanagement/reagent-consumption`) record what is used outside that path, and **Reagent
Adjustment** (`/reagent/reagent-adjustment`) corrects the count.

**New on this build.** **Product Ledger** (`/reagent/product-ledger`) draws
`SL | Date / Time | Type | Voucher No | Party | Batch / Expiry | In | Out | Balance | User` — a
movement-by-movement ledger for one product. It is the only screen in the module that shows a
running balance, which makes it the natural place to settle every "where did the stock go"
question below. The suite has never heard of it.

---

## Chain A — procurement

### RGW-PRC-01 — A requisition raised from the ROL Dashboard carries the right item and a sane quantity

| | |
| --- | --- |
| **Screens** | ROL Dashboard → Purchase Requisition |
| **Routes** | `/reagent/rol-brand-extionsion` → `/reagent/purchase-requisiontion` |
| **Role** | Purchase Officer (`Hadi02`) |
| **Priority** | **High** |
| **Automation** | Read-only half only; the save is a UAT step |

**Pre-condition** — at least one brand extension below its reorder level.

**Steps**
1. Open the ROL Dashboard and note an item, its current stock and its reorder level.
2. Raise a requisition from that row.
3. Read what the requisition form was given.

**Expected** — the item is the one chosen, the store is the one the shortfall is in, and the
quantity proposed is at least the shortfall. Nothing is left for the operator to retype.

### RGW-PRC-02 — Every row the ROL Dashboard lists is genuinely below its reorder level

| | |
| --- | --- |
| **Screen** | ROL Dashboard (`/reagent/rol-brand-extionsion`) |
| **Priority** | Medium |
| **Automation** | Already covered by `RM_STK_04`; extend to assert the reorder level is read from the brand extension, not a constant |

**Expected** — for each row, `current stock < reorder level`, with both figures agreeing with
the Brand Extension master.

### RGW-PRC-03 — The Dept list on a requisition offers departments, not an error

| | |
| --- | --- |
| **Screen** | Purchase Requisition (`/reagent/purchase-requisiontion`) |
| **Priority** | **High** |
| **Build status** | **Defect — see `RGW_B_01`** |

**Steps** — open the Add Requisition tab and read the **Dept** list.

**Expected** — every entry is a department. **Actual** — the first entry reads
`Reagent department not found`, and it is selectable.

### RGW-PRC-04 — A requisition cannot be saved without store, dept, supplier or a line

| | |
| --- | --- |
| **Screen** | Purchase Requisition |
| **Priority** | **High** |
| **Automation** | Extends `RM_PRC_02`, which only presses an empty Save |

**Steps** — press **Save** with each of store, dept, supplier and the line grid missing in turn.

**Expected** — each refusal names the field it is about and marks it on the form. A refusal that
fires without marking anything is `RM_B_08`.

### RGW-PRC-05 — Approved quantity may be cut, and the cut is what travels

| | |
| --- | --- |
| **Screens** | Purchase Requisition → Approve Purchase Requisition → Approved Purchase Requisition |
| **Routes** | `…/purchase-requisiontion` → `…-review` → `/reagent/approved-purchase-requisiontion` |
| **Role** | raise as `Hadi02`, approve as `Kabir02` |
| **Priority** | **High** |
| **Automation** | UAT window — approval is irreversible |

**Steps**
1. Raise a requisition for a known quantity, say 10.
2. Approve it at a **smaller** quantity, say 6.
3. Read the Approved Purchase Requisition queue, then generate the order.

**Expected** — 6 travels, not 10, on every screen after the approval, and the requisition's own
`Order Status` moves. The review grid's `StockQty | Req.Qty | ApprovedQty` triplet is what the
approver decides on, so all three must be right at the moment of approval.

### RGW-PRC-06 — One requisition across two suppliers splits, and nothing is counted twice

| | |
| --- | --- |
| **Screen** | Supplier Wise Order Generate (`/reagent/supplierwise-order-generate`) |
| **Priority** | **High** |
| **Automation** | UAT window |

**Steps** — approve a requisition carrying items from two suppliers and generate orders.

**Expected** — one order per supplier, each carrying only that supplier's lines, and the
quantities across the orders summing to exactly the approved quantities.

### RGW-PRC-07 — Stock Receive is where stock appears, and it appears once

| | |
| --- | --- |
| **Screen** | Stock Receive (`/reagent/stock-receive`, headed "Stock Entry") |
| **Priority** | **High** |
| **Automation** | UAT window — this creates inventory and a payable |

**Pre-condition** — an open purchase order; opening stock and the Product Ledger balance noted.

**Steps**
1. Enter the PO number, store, supplier invoice and challan numbers.
2. Add a line with batch, expiry, purchase rate, quantity, discount % and VAT %.
3. Save, and read Stock Receive Dashboard, Current Stock and Product Ledger.

**Expected** — the quantity appears **once**, against the batch and expiry entered; the line's
G.Total matches `qty × rate − disc + VAT`; the Product Ledger shows one `In` movement with that
voucher and that batch, and a balance raised by exactly the quantity received.

### RGW-PRC-08 — Receiving against a cut approval cannot exceed what was approved

| | |
| --- | --- |
| **Screen** | Stock Receive |
| **Priority** | **High** |

**Steps** — against an order approved for 6, try to receive 10.

**Expected** — refused, naming the approved quantity. Over-receipt is how a payable grows past
what anyone authorised.

### RGW-PRC-09 — An expiry in the past is refused at the point of receipt

| | |
| --- | --- |
| **Screen** | Stock Receive |
| **Priority** | **High** |
| **Build status** | Related to `RM_B_03` (expired reagent is still counted and still valued) |

**Steps** — enter a batch whose expiry is yesterday.

**Expected** — refused at entry. Stock that arrives expired is stock no dashboard can later
report honestly, and `RM_B_03` shows the reporting side does not catch it.

### RGW-PRC-10 — The draft queue does not create stock

| | |
| --- | --- |
| **Screen** | Stock Receive — **Save Draft** and the **Drafts** button (showing 8 on this build) |
| **Priority** | Medium |

**Expected** — a draft moves no stock, appears on no dashboard, and reloads with every field as
left. Eight drafts are already sitting on this server; confirm none of them has moved anything.

---

## Chain B — distribution

### RGW-DST-01 — There is a way to add an indent line, and it is discoverable

| | |
| --- | --- |
| **Screen** | Reagent Indents (`/reagent/reagent-indent`, headed "Store Indent") |
| **Priority** | **High** |
| **Build status** | **Defect — `RM_B_09`, still standing** |

**Steps** — open the screen and look for the control that puts the typed product and quantity
into the line grid.

**Expected** — a labelled control. **Actual** — the form carries Indent To, Department, Priority,
Product, Item Description and Quantity, the grid carries `Srl.No | Brand Extension | Quantity |
Remarks`, and the only two buttons on the screen are the module name and **Save**. There is no
Add button and no `+` icon anywhere.

### RGW-DST-02 — An indent reaches the review queue with what was asked for

| | |
| --- | --- |
| **Screens** | Reagent Indents → Indent Review and Approval |
| **Routes** | `/reagent/reagent-indent` → `/reagent/indent-review-and-approval` |
| **Role** | raise as `NurAlom02`, review as `Kabir02` |
| **Priority** | **High** |
| **Automation** | Already half-covered by `RM_IND_04` (`REAGENT_INDENT=1`), which raises a pending indent and finds it again |

**Expected** — the review grid lists it with the store, department, lab and priority it was
raised with, and `Req.Qty` equal to what was typed. `StockQty` is read from the serving store at
the moment of review, not from when the indent was raised.

### RGW-DST-03 — Approving less than was asked is honoured all the way to the lab

| | |
| --- | --- |
| **Screens** | Indent Review → Issue → Issue Acknowledgement |
| **Priority** | **High** |
| **Automation** | UAT window — approval and issue both move stock |

**Steps**
1. Raise an indent for 10.
2. Approve 6.
3. Serve 4 on the Issue screen.
4. Acknowledge 4 in the lab.

**Expected** — each screen shows the chain honestly: `Req.Qty 10 | ApprovedQty 6` on review,
`Qty 6 | ServedQty 4` on issue, `ApprovedQty 6 | ServedQty 4 | Acknowledged Qty 4` on
acknowledgement. The main store falls by 4, not 6 or 10. The indent stays open for the
outstanding 2.

### RGW-DST-04 — A partial issue leaves the indent open, and the remainder can be served later

| | |
| --- | --- |
| **Screen** | Issue (`/reagent/issues`) |
| **Priority** | **High** |

**Expected** — after serving 4 of 6, the indent's `Status` says partially served and the
remaining 2 can be served in a second pass that neither re-serves the first 4 nor exceeds 6.

### RGW-DST-05 — The lab cannot acknowledge more than was served

| | |
| --- | --- |
| **Screen** | Issue Acknowledgement (`/reagent/issue-aknowledgement`) |
| **Priority** | **High** |

**Steps** — against a served quantity of 4, enter an acknowledged quantity of 6.

**Expected** — refused. An acknowledgement above the served quantity creates stock in the
department out of nothing.

### RGW-DST-06 — A short acknowledgement is visible as a discrepancy, not silently absorbed

| | |
| --- | --- |
| **Screens** | Issue Acknowledgement → Issue Dashboard → Product Ledger |
| **Priority** | **High** |

**Steps** — serve 4, acknowledge 3.

**Expected** — the missing 1 is reported somewhere a person will see it. Whichever of the two
stores carries it afterwards, the Product Ledger shows it: a store that has already shipped it
and a lab that has not received it cannot both be right.

### RGW-DST-07 — Transfer Indent moves stock between stores without creating or destroying any

| | |
| --- | --- |
| **Screens** | Transfer Indent (`/reagent/transfer-indent`) → PR-Indent (`/reagent/pr-indent`) |
| **Priority** | **High** |

**Expected** — the sending store falls by exactly what the receiving store rises by, and the
Product Ledger carries one `Out` and one `In` for the same voucher.

### RGW-DST-08 — Return to Main Store reverses an issue and is acknowledged

| | |
| --- | --- |
| **Screens** | Return to Main Store (`/reagent/store-return`) → Store Return Acknowledgement (`/reagent/store-return-acknowledgement`) |
| **Priority** | Medium |

**Expected** — the department falls, the main store rises only once the return is acknowledged,
and the returned batch keeps its original expiry rather than being re-dated on the way back.

### RGW-DST-09 — Supplier Return reduces stock and is reflected against the payable

| | |
| --- | --- |
| **Screens** | Supplier Return (`/reagent/supplier-return`) → Supplier Return Dashboard |
| **Priority** | Medium |

**Expected** — stock falls by the returned quantity, the dashboard lists the return against the
supplier and the original receipt, and the value returned is the value it was received at.

---

## Chain C — consumption

### RGW-CON-01 — A mapped test draws exactly its mapped quantity, once

| | |
| --- | --- |
| **Screens** | Reagent and Test Mapping → the diagnostic chain → Reagent Consumption → Product Ledger |
| **Priority** | **High** |
| **Cross-reference** | This is `RGT-CON-01` in [07-reagent.md](07-reagent.md), restated here because the Product Ledger now makes it answerable |

**Steps** — note the mapped quantity and the ledger balance, bill and result **one** such test,
then read Reagent Consumption and the Product Ledger for that item and date.

**Expected** — one `Out` movement of exactly the mapped quantity, and a balance lower by exactly
that. The Product Ledger's `Type` and `Voucher No` say which step drew it, which is what
`RGT-CON-02` asks for and no other screen answers.

### RGW-CON-02 — A cancelled test does not consume

| | |
| --- | --- |
| **Priority** | **High** |

**Steps** — bill a mapped test, then cancel it through Investigation Cancel.

**Expected** — no `Out` movement, or an `Out` followed by a matching `In` that names the
cancellation. A cancelled test that still consumes is a permanent, invisible drift.

### RGW-CON-03 — Manual use and mapped consumption are not both counted

| | |
| --- | --- |
| **Screens** | Re-Agent Uses (`/reagentmanagement/reagent-manual-use`) → Reagent Consumption |
| **Priority** | **High** |

**Steps** — record a manual use of an item that is also mapped to a test, on a day that test was
billed.

**Expected** — the day's consumption is the sum of the two, each appearing once. Double counting
here is the most likely source of the discrepancy `RGT-CON-01` was raised about.

### RGW-CON-04 — An adjustment is traceable to a reason and a person

| | |
| --- | --- |
| **Screen** | Reagent Adjustment (`/reagent/reagent-adjustment`) |
| **Priority** | **High** |

**Expected** — the adjustment appears in the Product Ledger with the user who made it and a
reason, and moves the balance by exactly the figure entered. An adjustment that cannot be
attributed is a hole in the audit trail large enough to hide any of the above.

---

## Reporting, and the screens that answer "where did it go"

### RGW-RPT-01 — Product Ledger reconciles to Current Stock

| | |
| --- | --- |
| **Screens** | Product Ledger (`/reagent/product-ledger`) vs Reagent Current Stock (`/reagent/current-stock`) |
| **Priority** | **High** |
| **Automation** | New spec — the suite does not know this screen |

**Expected** — for any item and store, the ledger's closing `Balance` equals the quantity Current
Stock reports. Every `In` and `Out` traces to a voucher that exists on the screen that created
it.

### RGW-RPT-02 — The Stock Dashboard dates an item by its *earliest* expiry

| | |
| --- | --- |
| **Screen** | Reagent Stock Dashboard (`/reagent/stock-dashboard`) |
| **Priority** | **High** |
| **Build status** | **Defect — `RM_B_01`, still standing** |

**Expected** — a multi-batch item is dated by the batch that expires **first**, and appears in
"Expiring ≤6 months" when that batch does.

### RGW-RPT-03 — The two stock dashboards value the same stock the same way

| | |
| --- | --- |
| **Screens** | Reagent Stock Dashboard vs Sub-store Dashboard (`/reagent/sub-store-dashboard`) |
| **Priority** | **High** |
| **Build status** | **Defect — `RM_B_02`, still standing**; covered by `RM_STK_07` (`test.fail`) |

### RGW-RPT-04 — Expired stock is excluded from value and from availability

| | |
| --- | --- |
| **Screens** | Current Stock, Stock Dashboard, Expiry Product Dashboard (`/reagent/expire-dashboard`) |
| **Priority** | **High** |
| **Build status** | **Defect — `RM_B_03`, still standing** |

**Expected** — an expired batch is not offered to an indent, not counted as stock on hand, and
not carried at full value.

---

## Masters, navigation and access

### RGW-MST-01 — A brand extension carries the three figures everything else depends on

| | |
| --- | --- |
| **Screen** | Brand Extension (`/reagent/brand-extension`) |
| **Priority** | **High** |

**Expected** — purchase price, sale price and reorder level are all present and editable, and a
change to the reorder level changes what the ROL Dashboard lists.

### RGW-MST-02 — A brand extension in use cannot be deleted out from under it

| | |
| --- | --- |
| **Screen** | Brand Extension |
| **Priority** | Medium |

**Expected** — deletion is refused while open indents, orders or stock exist against it, and the
refusal says what is holding it.

### RGW-NAV-01 — Every screen the sidebar offers is known to the suite

| | |
| --- | --- |
| **Screen** | the module menu |
| **Priority** | Medium |
| **Build status** | **Changed — `RM_NAV_01` fails on this build** |

**Expected** — the sidebar's 39 entries and `REAGENT_ROUTES` agree. **Actual** —
`/reagent/product-ledger` is on the menu and not in `REAGENT_ROUTES`, so the suite has never
opened it.

### RGW-NAV-02 — Every screen says which screen it is

| | |
| --- | --- |
| **Priority** | Medium |
| **Build status** | **Defect — `RM_B_04`, still standing, still exactly four screens** |

Approved Purchase Requisition, Supplier Wise Order Generate, Indent Acknowledgement and Issue
Acknowledgement draw no heading of any kind.

### RGW-ACC-01 — A role cannot reach by URL what its menu withholds

| | |
| --- | --- |
| **Priority** | **High** |
| **Build status** | **Defect — `RM_B_12`, the Supplier master is served to roles whose menu withholds it** |
| **Automation** | `RM_ACC_02`, `RM_ACC_03` |

**Expected** — every withheld route answers "Access Denied", as the rest of the module already
does.

### RGW-ACC-02 — The approval steps are not available to the person who raised the document

| | |
| --- | --- |
| **Screens** | Purchase Requisition / Approve Purchase Requisition, Reagent Indents / Indent Review |
| **Priority** | **High** |
| **Automation** | Not covered at all today |

**Expected** — a Reagent Executive who raises an indent cannot approve it, and a Purchase Officer
who raises a requisition cannot approve that. Separation of duties is the only control standing
between a requisition and a payable, and no test currently asserts it.
