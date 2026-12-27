# Reagent management — the end-to-end round trip

> One reagent, one batch, one journey: from a shortfall on the ROL Dashboard to a supplier's
> delivery, into the main store, down to a lab bench, through a billed test, and back out again as
> a return — with the Product Ledger made to agree at the end. Written against the UAT build at
> `202.4.101.118:1115`, surveyed 23 December 2026, and against the module as
> [tests/Re-agent/](../tests/Re-agent/) and [pages/](../pages/) already model it.

## What this file is, and what it is not

Three documents now cover this module, and they ask three different questions.

| File | Question |
| --- | --- |
| [07-reagent.md](07-reagent.md) | Do the five change requests raised on 13 December behave as asked? |
| [09-reagent-workflow.md](09-reagent-workflow.md) | Does each chain — procurement, distribution, consumption — behave correctly *in itself*? |
| **This file** | Does **one quantity** survive the whole module intact, from supplier to bench to ledger? |

The difference is the seam. `09` walks each chain and asks the right questions inside it; it does
not join the chains, so nothing in it notices if 15 units are received into the main store and 14
are the most the distribution chain can ever see. This file is the join. It follows a single brand
extension through **fourteen stages** and asserts, at every handover, that what the last stage
finished is exactly what the next stage was given.

It is the reagent counterpart of [tests/E2E/diagnostic-round-trip.spec.ts](../tests/E2E/diagnostic-round-trip.spec.ts),
which does the same for a patient: one patient, one invoice, one browser tab, eight stages, each
stage the next one's setup. The shape is deliberately the same, so a tester who has run one can
run the other.

**Every stage here commits.** A requisition becomes a payable, a receipt creates inventory, an
issue moves stock off a shelf, a consumption cannot be un-consumed. Nothing below can be undone
from the UI. So this is a **UAT-window document first and an automation target second**: the
quantities are small on purpose, the item is chosen to be cheap on purpose, and the run leaves a
clean trail of vouchers that the finance side can be shown afterwards.

---

## The journey

Fourteen stages, in the order the hospital performs them.

| # | Stage | Screen | Route | Role | What it hands on |
| --- | --- | --- | --- | --- | --- |
| 01 | Baseline | Product Ledger, Current Stock | `/reagent/product-ledger` | Admin (`Admin02`) | the opening balance every later figure is measured against |
| 02 | Masters | Brand Extension | `/reagent/brand-extension` | Admin | the subject item, its reorder level and its two prices |
| 03 | Shortfall | ROL Dashboard | `/reagent/rol-brand-extionsion` | Purchase Officer (`Hadi02`) | the item is genuinely below ROL |
| 04 | Requisition | Purchase Requisition | `/reagent/purchase-requisiontion` | Purchase Officer | a requisition for **20** |
| 05 | Approval | Approve Purchase Requisition | `/reagent/purchase-requisiontion-review` | In-Charge (`Kabir02`) | an approval cut to **15** |
| 06 | Order | Supplier Wise Order Generate → Purchase Order | `/reagent/supplierwise-order-generate` → `/reagent/purchase-order` | Purchase Officer | a PO number for 15 |
| 07 | **Receipt** | Stock Receive | `/reagent/stock-receive` | Purchase Officer | **15 units, one batch, one expiry — inventory exists from here** |
| 08 | Receipt seen | Stock Receive Dashboard, Current Stock, Product Ledger | `/reagent/stock-receive-dashboard` | Admin | one `In` of 15, balance `O + 15` |
| 09 | Indent | Store Indent | `/reagent/reagent-indent` | Reagent Executive (`NurAlom02`) | the lab asks for **10** |
| 10 | Indent approval | Indent Review and Approval | `/reagent/indent-review-and-approval` | In-Charge | approved at **6** |
| 11 | Issue | Issue | `/reagent/issues` | In-Charge | served at **4** |
| 12 | Acknowledgement | Issue Acknowledgement | `/reagent/issue-aknowledgement` | Reagent Executive | acknowledged at **4** |
| 13 | Consumption | Reagent and Test Mapping → billing → Reagent Consumption | `/reagent/re-agent-test-mapping` | Admin | the mapped quantity `m` drawn once |
| 14 | Return | Return to Main Store → Store Return Acknowledgement | `/reagent/store-return` | Executive raises, In-Charge acknowledges | **1** back to the main store |

Then the reconciliation, which is the point of the whole run.

### The arithmetic the run exists to prove

Write the main store's opening balance as `O`, the department's as `D`, and the mapped quantity
per test as `m`.

| Store | Closing balance must be |
| --- | --- |
| Main store | `O + 15 − 4 + 1` = **`O + 12`** |
| Department | `D + 4 − m − 1` |

Nothing else is acceptable. `O + 11` means the return was never acknowledged into stock;
`O + 20` means the cut approval was ignored at receipt; `D + 4 − 2m` means consumption was
counted twice, which is exactly what change request 14 was raised about. The Product Ledger is
the only screen in the module that carries a running balance, so it is the screen that settles
all of this — and the suite has never opened it (`RM_NAV_01`).

### Four quantities, and why they are all different

The chain is deliberately run with a cut at every step: asked 20 → approved 15, then asked 10 →
approved 6 → served 4 → acknowledged 4. A round trip where every number is the same number passes
even when the app is carrying one figure forward and ignoring the rest. These figures are chosen
so that any screen quoting the wrong one is visible at a glance.

---

## Before the run

**Accounts** — four, from [test-data/users.example.json](../test-data/users.example.json); the
passwords live in `test-data/users.json`, which is not in the repository. A role whose password
has not been filled in blocks the stages that need it, and the table says which.

| Account | Role | Needed for |
| --- | --- | --- |
| `NurAlom02` | Reagent Executive | 09, 12, 14 (raise) |
| `Kabir02` | In-Charge (Reagent) | 05, 10, 11, 14 (acknowledge) |
| `Hadi02` | Purchase Officer (Re-Agent) | 03, 04, 06, 07 |
| `Admin02` | Administrator | 01, 02, 08, 13, reconciliation |

**The subject item** — one brand extension, chosen on these grounds: cheap, in a group the lab
will not miss, mapped to a lab test (stage 13 needs the mapping), and already below its reorder
level or able to be put below it by editing the reorder level in stage 02.
[test-data/reagent.json](../test-data/reagent.json) names `sodium` / `Sodium` as the suite's
preferred lookup; it is a reasonable default, but confirm the mapping before committing to it,
because an unmapped item makes stage 13 untestable.

**Routes, typed not clicked** — four are misspelled in the app itself (`requisiontion`, `acess`,
`aknowledgement`, `extionsion`) and three sit on `/reagentmanagement/` rather than `/reagent/`.
Take them from [utils/constants.ts](../utils/constants.ts).

**Three traps that will cost an afternoon if they are not known in advance.**

1. **The indent has no Add button.** On Store Indent, pressing **Enter in the Quantity box** is
   what puts a line on the grid. There is no `+` icon and no labelled control anywhere on the
   screen. This is `RM_B_09` / `RGW-DST-01`, still standing, and it is the single least
   discoverable thing in the module.
2. **Every screen announces "Successful Fetched!" when it loads.** A save confirmation has to be
   read as something other than that, or a save that never happened reads as a success. The
   durable evidence is the line grid emptying, not the toast — the toast is gone in about a
   second.
3. **The date pickers do not agree on a format.** The review screens show `26-11-2026`; the
   dashboards show `26 Nov 2026`. flatpickr parses what it is given against its own format, so
   typing `12-11-2026` into a dashboard picker lands silently on **12 January**, and the run then
   reports on a date nobody asked for. Read the format off the value already in the box.

**Standing caution** — `RM_B_01` has the Stock Dashboard dating a multi-batch item by the batch
that expires *last*, and `RM_B_02` has the Stock Dashboard and the Sub-store Dashboard valuing
the same stock differently. Reconcile against **Product Ledger and Current Stock**, not against
the Stock Dashboard, or the run will chase a discrepancy that belongs to a defect already filed.
See [reagent-management-findings.md](../bug-report/reagent-management-findings.md).

---

## Stage 01 — Baseline

### RGE-01 — The opening balance is recorded before anything moves

| | |
| --- | --- |
| **Screens** | Product Ledger (`/reagent/product-ledger`), Reagent Current Stock (`/reagent/current-stock`) |
| **Role** | Administrator (`Admin02`) |
| **Priority** | **High** — every later assertion is relative to this |
| **Automation** | Read-only, automatable today. The suite does not know Product Ledger at all |

**Steps**
1. Open Product Ledger for the subject item and the main store, over a range ending today.
2. Record the closing `Balance`, the last `Voucher No`, and the batches on hand with their expiries.
3. Open Current Stock for the same item and store and record its quantity and value.
4. Repeat both for the receiving department.

**Expected** — the ledger's closing balance equals Current Stock's quantity, for both stores.
Record them as `O` and `D`. **If they already disagree before the run starts, stop**: the run has
nothing to measure against, and the disagreement is itself the finding.

---

## Stage 02 — Masters

### RGE-02 — The subject item carries the three figures the rest of the run depends on

| | |
| --- | --- |
| **Screen** | Brand Extension (`/reagent/brand-extension`) |
| **Role** | Administrator |
| **Priority** | **High** |
| **Cross-reference** | `RGW-MST-01` |

**Expected** — purchase price, sale price and reorder level are all present. Record all three: the
receipt in stage 07 is checked against the purchase price, and the ROL Dashboard in stage 03
against the reorder level.

**If the item is not below its reorder level**, raise the reorder level above the current stock
here, and note that you did — stage 03 then has something to find, and the edit is itself a test
of `RGW-MST-01`'s second half.

---

## Stage 03 — Shortfall

### RGE-03 — The ROL Dashboard lists the item, and lists it truthfully

| | |
| --- | --- |
| **Screen** | ROL Dashboard (`/reagent/rol-brand-extionsion`) |
| **Role** | Purchase Officer (`Hadi02`) |
| **Priority** | **High** |
| **Automation** | `RM_STK_04` already asserts every row is below its level; this stage adds the handover |

**Expected** — the subject item appears, its `CurStock` equals the `O` recorded in stage 01, and
its `ROL` equals the reorder level recorded in stage 02. Three screens, one figure, and this is
the first chance to catch them disagreeing.

**Seam** — raising the requisition from this row has to carry the item and the store forward
without retyping (`RGW-PRC-01`). If it does not, record that and raise the requisition by hand;
the run continues.

---

## Stage 04 — Requisition

### RGE-04 — A requisition for 20 is raised, and is complete

| | |
| --- | --- |
| **Screen** | Purchase Requisition (`/reagent/purchase-requisiontion`) |
| **Role** | Purchase Officer |
| **Priority** | **High** |
| **Automation** | UAT window — this is the first step toward a payable |

**Steps**
1. Set store, **Dept**, supplier, terms and payment basis.
2. Add the subject item at quantity **20**.
3. Read the line's `Current Stock` and `Total Price`, then Save.
4. Record the requisition number.

**Expected** — the line's `Current Stock` equals `O`, `Total Price` equals `20 × purchase price`,
and the save is confirmed by something other than "Successful Fetched!".

**Known defect in the path** — the **Dept** list's first entry reads `Reagent department not
found`, and it is selectable (`RGW-PRC-03`). Choose a real department and record that the bad
entry is still there.

---

## Stage 05 — Approval, cut

### RGE-05 — Approving 15 of 20 is what travels onward

| | |
| --- | --- |
| **Screens** | Approve Purchase Requisition (`/reagent/purchase-requisiontion-review`) → Approved Purchase Requisition (`/reagent/approved-purchase-requisiontion`) |
| **Role** | **In-Charge (`Kabir02`)** — not the officer who raised it |
| **Priority** | **High** |
| **Automation** | UAT window — approval is irreversible |

**Steps**
1. Sign in as the In-Charge and find the requisition from stage 04.
2. Read `StockQty | Req.Qty | ApprovedQty`; confirm `StockQty = O` and `Req.Qty = 20`.
3. Approve at **15**.
4. Open Approved Purchase Requisition.

**Expected** — 15, not 20, on every screen after this one, and the requisition's `Order Status`
moves. The three-figure triplet has to be right *at the moment of approval*, because it is the
only thing the approver sees.

**Seam, and a control worth its own case** — the officer who raised the requisition must not be
able to approve it. See `RGE-NEG-01`.

---

## Stage 06 — Order

### RGE-06 — The order carries the approved 15 and nothing else

| | |
| --- | --- |
| **Screens** | Supplier Wise Order Generate (`/reagent/supplierwise-order-generate`) → Purchase Order (`/reagent/purchase-order`) → Purchase Order Dashboard |
| **Role** | Purchase Officer |
| **Priority** | **High** |

**Expected** — one order against the subject supplier, carrying the subject item at **15** at the
rate approved. The PO appears on the Purchase Order Dashboard with that quantity and an open
status. Record the PO number: stage 07 is entered against it.

**Note** — Supplier Wise Order Generate draws no heading of any kind (`RM_B_04`). Confirm you are
on it by the route.

---

## Stage 07 — Receipt, where stock is created

### RGE-07 — 15 units arrive, once, against one batch and one expiry

| | |
| --- | --- |
| **Screen** | Stock Receive (`/reagent/stock-receive`, headed "Stock Entry") |
| **Role** | Purchase Officer |
| **Priority** | **High** — the one stage in the run that creates inventory |
| **Automation** | UAT only. Never automate unguarded; this writes a payable |

**Steps**
1. Enter the PO number from stage 06, the store, and the supplier invoice and challan numbers.
2. Add the line with **batch** (use a run-identifiable batch number), **expiry** at least eight
   months out, purchase rate, quantity **15**, discount % and VAT %.
3. Read the line's `G.Total`, then Save, and record the SRV number.

**Expected**
- `G.Total` = `qty × rate − discount + VAT`.
- The quantity appears **once**. A second line for the same batch, or a doubled quantity, is a
  defect and ends the run.
- The batch and expiry entered are the batch and expiry stored — not re-dated, not defaulted.

An expiry comfortably in the future is chosen deliberately: `RM_B_03` has expired stock still
counted and still valued, so a short-dated batch would make the reconciliation ambiguous. Testing
the past-expiry refusal is `RGE-NEG-02`, run separately.

---

## Stage 08 — The receipt as the rest of the module sees it

### RGE-08 — One `In` of 15, and three screens that agree

| | |
| --- | --- |
| **Screens** | Stock Receive Dashboard (`/reagent/stock-receive-dashboard`), Current Stock, Product Ledger |
| **Role** | Administrator |
| **Priority** | **High** |
| **Automation** | Read-only, automatable |

**Expected**
- Stock Receive Dashboard lists the SRV from stage 07 against the PO and the supplier, at 15.
- Current Stock reports `O + 15`.
- Product Ledger shows exactly **one** `In` movement, carrying that voucher number, that batch,
  that expiry and the user who received it, with `Balance` = `O + 15`.

**Reconcile here, not on the Stock Dashboard.** `RM_B_01` and `RM_B_02` both live on that screen.
Open it anyway and record what it says — a multi-batch item dated by the batch that expires
*last* is `RM_B_01` reproducing on live data, which is worth having in the run's evidence.

---

## Stage 09 — The lab asks

### RGE-09 — An indent for 10 is raised and reaches the review queue

| | |
| --- | --- |
| **Screen** | Store Indent (`/reagent/reagent-indent`) |
| **Role** | Reagent Executive (`NurAlom02`) |
| **Priority** | **High** |
| **Automation** | Half-covered by `RM_IND_04` (`REAGENT_INDENT=1`), which raises a pending indent and finds it again |

**Steps**
1. Set **Indent To** (the main store holding the stock), **Department**, **Priority**.
2. Search the subject item in **Product**, wait for Item Description to fill, then type quantity
   **10** and **press Enter** — that is what adds the line.
3. Confirm the grid row reads `Srl.No | Brand Extension | Quantity | Remarks` with 10 against the
   subject item, and Save.

**Expected** — the grid empties, which is the save. No indent number is shown anywhere, so the
document has to be found on the next screen by its store, department and date.

**Two things to type rather than paste** — the quantity box's binding does not act on a pasted
value; it stays empty in the model and the screen answers Enter with "Please insert Quantity"
over a box that visibly holds the number. And the quantity must not be typed until Item
Description has filled, or the keystrokes are lost to the server's rewrite.

---

## Stage 10 — The store decides

### RGE-10 — Approving 6 of 10, against a stock figure that is current

| | |
| --- | --- |
| **Screen** | Indent Review and Approval (`/reagent/indent-review-and-approval`) |
| **Role** | **In-Charge (`Kabir02`)** |
| **Priority** | **High** |
| **Automation** | `RM_IND_05` asserts the columns; the approval itself is a UAT step |

**Expected** — the indent is listed with the store, department and priority it was raised with;
`Req.Qty` = 10; `StockQty` = `O + 15`, read at the moment of review and not from when the indent
was raised. Approve at **6**.

---

## Stage 11 — The store serves

### RGE-11 — Serving 4 of 6 moves 4, and leaves the indent open

| | |
| --- | --- |
| **Screen** | Issue (`/reagent/issues`) |
| **Role** | In-Charge |
| **Priority** | **High** |

**Expected**
- The issue screen shows `Qty 6 | ServedQty 4`.
- The main store falls by **4** — not 6, not 10. Current Stock reads `O + 11`.
- Product Ledger carries one `Out` of 4 against the issue voucher, naming the batch received in
  stage 07.
- The indent's status says partially served, and the outstanding 2 remain servable (`RGW-DST-04`).

---

## Stage 12 — The lab receives

### RGE-12 — Acknowledging 4 puts 4 in the department, and no more

| | |
| --- | --- |
| **Screen** | Issue Acknowledgement (`/reagent/issue-aknowledgement`) |
| **Role** | Reagent Executive |
| **Priority** | **High** |

**Expected** — the row reads `ApprovedQty 6 | ServedQty 4 | Acknowledged Qty 4`; acknowledging
raises the department to `D + 4`; the Product Ledger shows the matching `In` on the department
side with the **same batch and expiry** it left the main store with. Across both stores the run
has created nothing and destroyed nothing: 4 left, 4 arrived.

This screen draws no heading either (`RM_B_04`).

---

## Stage 13 — Consumption

### RGE-13 — A billed test draws its mapped quantity, exactly once

| | |
| --- | --- |
| **Screens** | Reagent and Test Mapping (`/reagent/re-agent-test-mapping`) → OPD Investigation Entry → Reagent Consumption (`/reagentmanagement/reagent-consumption`) → Product Ledger |
| **Role** | Administrator |
| **Priority** | **High** |
| **Cross-reference** | `RGT-CON-01` (change request 14), `RGW-CON-01` |

**Steps**
1. Read the mapped quantity `m` for the subject item against its test, and note the department's
   balance (`D + 4`).
2. Bill **one** such test — the diagnostic round trip's stage 01 raises exactly this kind of bill,
   and may be used to do it.
3. Read Reagent Consumption for that item and date, then Product Ledger.

**Expected** — one `Out` movement of exactly `m`, attributed to that test's voucher, and a
department balance of `D + 4 − m`. The ledger's `Type` and `Voucher No` say which step drew it,
which is the question `RGT-CON-02` asks and which no other screen in the module answers.

**This is the stage change request 14 was raised about.** If the consumption is `2m`, or appears
on both Reagent Consumption and Re-Agent Uses, that is the discrepancy — record both screens'
figures side by side, with the ledger as the arbiter.

---

## Stage 14 — Back up the chain

### RGE-14 — One unit returns, and only counts once it is acknowledged

| | |
| --- | --- |
| **Screens** | Return to Main Store (`/reagent/store-return`) → Store Return Acknowledgement (`/reagent/store-return-acknowledgement`) |
| **Role** | Executive raises, **In-Charge acknowledges** |
| **Priority** | Medium |

**Expected**
- Between the return and its acknowledgement, the unit is in neither store's available stock, or
  is in exactly one of them — and whichever the build chooses, it chooses consistently and the
  ledger says so.
- After acknowledgement: main store `O + 12`, department `D + 4 − m − 1`.
- The returned unit keeps its **original expiry**. A return that re-dates stock is how expired
  stock becomes fresh stock on paper.

---

## The reconciliation

### RGE-REC-01 — The ledger closes where the arithmetic says it should

| | |
| --- | --- |
| **Screens** | Product Ledger vs Current Stock, both stores |
| **Priority** | **High** — this case is the reason the other fourteen were run |

**Expected**

| Store | Balance |
| --- | --- |
| Main store | `O + 12` |
| Department | `D + 4 − m − 1` |

and the ledger's movements for the run, in order, read exactly:

| # | Type | Movement | Store |
| --- | --- | --- | --- |
| 1 | receipt, SRV from stage 07 | `In` 15 | main |
| 2 | issue, voucher from stage 11 | `Out` 4 | main |
| 3 | issue acknowledgement, stage 12 | `In` 4 | department |
| 4 | consumption, stage 13 | `Out` `m` | department |
| 5 | store return, stage 14 | `Out` 1 | department |
| 6 | return acknowledgement, stage 14 | `In` 1 | main |

Six movements, no more. **Every extra row is a finding**, and the voucher number on it says which
screen wrote it.

### RGE-REC-02 — Every voucher in the ledger exists on the screen that created it

| | |
| --- | --- |
| **Priority** | **High** |

**Expected** — each of the six voucher numbers can be found on its own dashboard: the SRV on
Stock Receive Dashboard, the issue on Issue Dashboard, the return on its acknowledgement screen.
A ledger row whose voucher cannot be found anywhere is a movement with no document behind it.

### RGE-REC-03 — The run is visible to the people who have to pay for it

| | |
| --- | --- |
| **Screens** | Purchase Order Dashboard, Stock Receive Dashboard |
| **Priority** | Medium |

**Expected** — the PO shows as received in full at 15 and closes; the receipt carries the supplier
invoice and challan numbers typed in stage 07, so the payable can be matched to a document.

---

## The negative cases

These are run **after** the main journey, against the same documents, because each one asks the
app to do something it should refuse — and a refusal leaves nothing behind to clean up.

### RGE-NEG-01 — The person who raises a document cannot approve it

| | |
| --- | --- |
| **Screens** | Purchase Requisition / Approve Purchase Requisition; Store Indent / Indent Review |
| **Priority** | **High** |
| **Automation** | Not covered anywhere in the suite today |

**Expected** — the Purchase Officer who raised stage 04's requisition cannot approve it, and the
Reagent Executive who raised stage 09's indent cannot approve that. Separation of duties is the
only control standing between a requisition and a payable, and no test currently asserts it.
Check by URL as well as by menu — `RM_B_12` has the Supplier master served to roles whose menu
withholds it, so "not on the menu" is not evidence of "not reachable".

### RGE-NEG-02 — A batch that expired yesterday is refused at receipt

| | |
| --- | --- |
| **Screen** | Stock Receive |
| **Priority** | **High** |
| **Build status** | Related to `RM_B_03` — expired stock is still counted and still valued downstream |

**Expected** — refused at entry. The reporting side does not catch it, so the entry side has to.

### RGE-NEG-03 — Receiving more than was approved is refused

| | |
| --- | --- |
| **Screen** | Stock Receive |
| **Priority** | **High** |

**Steps** — against the order approved for 15, try to receive 20.

**Expected** — refused, naming the approved quantity. Over-receipt is how a payable grows past
what anyone authorised.

### RGE-NEG-04 — The lab cannot acknowledge more than was served

| | |
| --- | --- |
| **Screen** | Issue Acknowledgement |
| **Priority** | **High** |

**Steps** — against a served quantity of 4, enter 6.

**Expected** — refused. An acknowledgement above the served quantity creates stock in the
department out of nothing, and the ledger will carry it forever.

### RGE-NEG-05 — A short acknowledgement is a visible discrepancy

| | |
| --- | --- |
| **Screens** | Issue Acknowledgement → Issue Dashboard → Product Ledger |
| **Priority** | **High** |

**Steps** — on a second issue, serve 2 and acknowledge 1.

**Expected** — the missing 1 is reported somewhere a person will see it. A store that has shipped
it and a lab that has not received it cannot both be right, and the ledger has to say which.

### RGE-NEG-06 — A cancelled test does not consume

| | |
| --- | --- |
| **Screens** | billing → Investigation Cancel → Reagent Consumption → Product Ledger |
| **Priority** | **High** |

**Expected** — no `Out`, or an `Out` followed by a matching `In` naming the cancellation. A
cancelled test that still consumes is permanent, invisible drift — the kind that surfaces months
later as change request 14 did.

### RGE-NEG-07 — A draft moves nothing

| | |
| --- | --- |
| **Screen** | Stock Receive — **Save Draft** / **Drafts** |
| **Priority** | Medium |

**Expected** — a draft appears on no dashboard, creates no ledger movement, and reloads with every
field as it was left. Eight drafts were already sitting on this server at the survey; confirm none
of them has moved anything.

---

## If a stage fails

The stages are each other's setup, exactly as the diagnostic round trip's are: there is no stock
to indent until a receipt has landed, nothing to serve until an indent has been approved. So a
failure stops the run at the seam it broke rather than producing fourteen red stages.

**Record, at the point of failure:** the stage number, the route, the role signed in, the
document number in hand, both stores' ledger balances, and whatever the screen said. The ledger
balance at the break is what lets the run be resumed — or lets the finance side be told exactly
how much stock is stranded mid-chain.

**A slow save is not a failed stage.** This server answers a timed-out save with a message ending
in an instruction, and the diagnostic suite's `postUntilSaved` exists for exactly that — it
retries because the message says nothing was saved. On the reagent screens, a save that neither
confirms nor clears its grid should be **read again from the next screen before it is retried**: a
duplicate requisition is paperwork, but a duplicate *receipt* is 15 units of stock and a second
payable that no one authorised.

---

## Automating this

**This is now written.** [tests/E2E/reagent-round-trip.spec.ts](../tests/E2E/reagent-round-trip.spec.ts)
runs the fourteen stages, the two reconciliation cases and the separation-of-duties negative in
one serial file, stage per `test()`, on one browser tab, handing the browser between the four
accounts as the journey needs them.

```
npm run test:e2e:reagent                          # read-only: baseline, masters, ROL, reconciliation
REAGENT_E2E_WRITE=1 npm run test:e2e:reagent      # and stages 04, 05, 06, 09 … 12, 14
REAGENT_E2E_SRV=<srv no> …                        # hands stage 07's receipt back to be verified
REAGENT_E2E_CONSUMED=1 …                          # ditto for stage 13's billed test
```

Nothing commits unless it is asked to. Without `REAGENT_E2E_WRITE` the write stages skip with a
reason and the read-only stages still run, which is a useful run on its own — it is the one that
reconciles the ledger against Current Stock. The run's figures are held in
[test-data/reagent-e2e.json](../test-data/reagent-e2e.json), its own file, so this suite never
stands on `reagent.json` or `e2e.json`.

Stages 07 and 13 are UAT hand-offs in the spec exactly as they are here: each prints what to type
when it is skipped, and each **verifies what the hand did** when the result is handed back. The
suite checks the arithmetic; a person takes the decisions that cost money.

The journey splits cleanly into what can run unattended and what cannot.

| Stages | Automatable today | Why |
| --- | --- | --- |
| 01, 02, 03, 08, REC-01 … REC-03 | **Yes** | read-only. Product Ledger needs a new page object — the suite has never opened it (`RM_NAV_01`) |
| 09 | **Yes, guarded** | `RM_IND_04` already raises an indent behind `REAGENT_INDENT`; `ReagentIndentPage` handles the Enter-to-add-line and the typed quantity |
| 04, 05, 06, 10, 11, 12, 14 | Behind a new flag | each moves stock or paperwork, and none can be reversed from the UI |
| 07, 13 | **No** — UAT only | one creates inventory and a payable, the other consumes against a real patient's bill |

The shape to copy is [tests/E2E/diagnostic-round-trip.spec.ts](../tests/E2E/diagnostic-round-trip.spec.ts):
one serial file, one subject item, one browser tab, a stage per `test()`, the handover held in the
module and written to a data file of its own so a single stage can be re-run. `test-data/e2e.json`
does that for the diagnostic journey, and a reagent round trip wants its own file for the same
reason, so the two suites never stand on each other's numbers. The account switches at stages 05,
10 and 14 are the same move stage 06 of the diagnostic round trip already makes for the
pathologist.

The page objects are in place: [ReagentWorkflowPage](../pages/ReagentWorkflowPage.ts) covers every
queue screen (`setDateRange`, `load`, `openDocument`, `commit`),
[ReagentIndentPage](../pages/ReagentIndentPage.ts) covers stage 09,
[ReagentStockDashboardPage](../pages/ReagentStockDashboardPage.ts) covers the reporting side, and
[ProductLedgerPage](../pages/ProductLedgerPage.ts) — written for this journey — covers the one
screen without which none of the reconciliation above could be asserted by a machine. It is
written defensively: the suite had never opened Product Ledger, so its pickers are found by label
first and by position second, and a miss is reported as a named control that is absent rather than
as a timeout on a screen that is working.

---

## Traceability

| This file | Covers / extends | Known defects it walks into |
| --- | --- | --- |
| RGE-01, RGE-08, REC-01 … REC-03 | `RGW-RPT-01`, new Product Ledger coverage | `RM_NAV_01` — the screen is not in `REAGENT_ROUTES` |
| RGE-02 | `RGW-MST-01` | — |
| RGE-03 | `RM_STK_04`, `RGW-PRC-01`, `RGW-PRC-02` | — |
| RGE-04 | `RM_PRC_01`, `RM_PRC_02`, `RGW-PRC-03`, `RGW-PRC-04` | Dept list's `Reagent department not found` |
| RGE-05 | `RM_PRC_03`, `RGW-PRC-05` | — |
| RGE-06 | `RM_PRC_04`, `RM_PRC_05`, `RGW-PRC-06` | `RM_B_04` — the screen draws no heading |
| RGE-07, NEG-02, NEG-03 | `RM_PRC_06`, `RM_PRC_07`, `RGW-PRC-07` … `RGW-PRC-09` | `RM_B_03` — expired stock still counted |
| RGE-09 | `RM_IND_01`, `RM_IND_03`, `RM_IND_04`, `RGW-DST-01` | `RM_B_09` — no Add control on the indent |
| RGE-10, RGE-11 | `RM_IND_05`, `RGW-DST-03`, `RGW-DST-04` | — |
| RGE-12, NEG-04, NEG-05 | `RM_IND_06`, `RGW-DST-05`, `RGW-DST-06` | `RM_B_04` |
| RGE-13, NEG-06 | `RGT-CON-01`, `RGT-CON-02`, `RGW-CON-01`, `RGW-CON-02` | change request 14 |
| RGE-14 | `RGW-DST-08` | — |
| NEG-01 | `RGW-ACC-02` | `RM_B_12` — Supplier master reachable by URL |
| NEG-07 | `RGW-PRC-10` | — |

Fourteen journey stages, three reconciliation cases, seven negatives — twenty-four in all. Two of
them, stages 07 and 13, cannot be automated at any point. Of the other twenty-two, seven are
read-only and could run unattended today, and stage 09 already runs behind `REAGENT_INDENT`.
