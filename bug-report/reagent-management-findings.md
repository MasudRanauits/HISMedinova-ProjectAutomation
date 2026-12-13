# Reagent management — defects found across the module

| | |
| --- | --- |
| **System** | HIS ERP — Medinova Medical Services Ltd. (UAT, `202.4.101.118:1115`) |
| **Module** | RE-AGENT MANAGEMENT — 38 screens |
| **Found by** | `tests/Re-agent/` — a new Playwright suite covering the module's masters, its two stock-movement chains, and its five reporting screens |
| **Date observed** | 26 November 2026 |
| **Accounts** | `Admin02` (Administrator), `NurAlom02` (Reagent Executive), `Kabir02` (In-Charge (Reagent)), `Hadi02` (Purchase Officer (Re-Agent)) |
| **Store used** | Dhanmondi Branch Re-agent Store |

---

## Outside the module, but found while testing it: sign-in does not always redirect

This is not a reagent defect and is not numbered with the rest. It is here because it affects
every user of the application, it was reproduced deliberately, and anyone re-running the suite
will meet it.

**What happens** — a correct password is accepted and then nothing visibly happens. The browser
stays on the sign-in form, with no message of any kind:

![A correct sign-in as `Admin02`. The post succeeded; this is the screen the operator is left looking at](screenshots/blocker-login-no-redirect.png)

**What is actually true underneath** — the sign-in *worked*. Watching the network and the cookie
jar through it:

| | POST status | "Invalid login attempt" shown | `.AspNetCore.Identity.Application` |
| --- | --- | --- | --- |
| Deliberately wrong password | 200 | **yes** | not issued |
| Correct password | 200 | no | **issued, 347 chars** |

So the credential check is working and still reports failure correctly — what is missing is only
the redirect. Asking for a screen directly afterwards proves the session is real and signed in:

![The same browser, immediately afterwards, asking for Store Indent by URL: signed in as Administrator, pickers populated](screenshots/blocker-session-rejected.png)

**Why it matters:** an operator who types the right password sees exactly what they would see if
they had typed the wrong one, minus the error. The natural response is to type it again. It is
also intermittent — the redirect worked again a few minutes later — which makes it worse to
diagnose from the floor than a steady fault would be.

**Whether this is the product or this UAT box, I could not tell from outside**, and the report
does not guess. It is worth a server-side look at what follows a successful `SignInAsync` on
this deployment.

**What it meant for the suite:** `LoginPage.expectLoggedIn` no longer waits for the address bar
to leave `/Account/Login`. It waits for the app to come up and, if the redirect does not arrive,
asks for `/` directly — a sign-in that genuinely failed still fails there, one step later.

---

## What the module does, and where these findings sit in it

Stock reaches a department by one of two chains, and leaves it by a third. Every finding below is on one of them.

**Procurement — supplier to main store.** ROL Dashboard flags what has fallen below its reorder level → Purchase Requisition → Approve Purchase Requisition → Approved Purchase Requisition → Supplier Wise Order Generate → Purchase Order → Stock Receive (batch, expiry, discount, VAT) → Stock Receive Dashboard.

**Distribution — main store to department.** Reagent Indents → Indent Review and Approval → Issue → Issue Acknowledgement, with Indent Acknowledgement and the Issue Dashboard beside them. Transfer Indent moves stock store to store; Return to Main Store and Supplier Return send it back.

**Consumption.** Reagent and Test Mapping ties a brand extension to a lab test so that billing a test draws the reagent down; Re-Agent Uses and Reagent Consumption record what is used outside that; Reagent Adjustment corrects the count.

**Reporting.** Reagent Stock Dashboard, Sub-store Dashboard, Reagent Current Stock, Expiry Dashboard, ROL Dashboard.

The reporting screens are where the serious findings are. They are what the lab reorders from and what the stock value in the accounts is read off, and three of them disagree with each other about the same store.

---

## Summary

Twelve findings, ordered by severity rather than by number — `RM_B_12` was the last one found and is the first one to fix. If only three are read, read these:

**`RM_B_01` hides reagent that is about to expire.** The Reagent Stock Dashboard dates an item held in more than one batch by the batch that expires **last**. An amylase reagent that expires on 26 December 2026 — one month away — is shown as "in 29 months" and left off the "Expiring ≤6 months" list. Three of the store's ten expiring items are missing from that list, and the lab reorders from it.

**`RM_B_02` values the same stock two different ways.** Reagent Stock Dashboard and Sub-store Dashboard price the same item in the same store differently — ৳63,714.00 against ৳61,802.20 a unit on the same 6.98 boxes of Vitamin D, a gap of ৳13,340.53 on that product alone. Every MAGLUMI item differs; no other item does.

**`RM_B_12` hands the Supplier master to roles that are not given it.** A Reagent Executive — five screens on its menu — is correctly refused Stock Receive, Purchase Order and both approval queues, and is then served the full supplier list by URL: forty-eight vendors with contacts, addresses and VAT and TAX rates, Add New, and an edit and a delete button on every row. The same holds for the Purchase Officer. Twelve other withheld screens across three roles are all properly refused, so the guard is the intended design and this screen has been left out of it.

**`RM_B_07` leaves the Store Indent screen unusable without saying so.** For about twenty minutes one afternoon the same screen on the same account offered no stores at all — an empty "Indent To" and a department picker holding only its placeholder — across four reloads, while every other screen in the module worked. It then recovered on its own. The page draws normally throughout and Save stays enabled; nothing on it says anything is wrong.

The first two are silent: nothing on either screen gives the operator a reason to look twice, which is what turns each from an annoyance into a fault that reaches the shelf. `RM_B_12` is not silent so much as unguarded, and it is the one to fix first, because it is a one-line omission rather than a question about which number is right.

Of the rest, `RM_B_03` carries expired reagent in the stock valuation, `RM_B_05` offers three pairs of stores an operator cannot tell apart, and `RM_B_06` and `RM_B_11` are both about the Expiry Dashboard — it opens on an empty grid that reads as "nothing is expiring", and the rows it does eventually show carry no expiry date. `RM_B_04`, `RM_B_08`, `RM_B_09` and `RM_B_10` are smaller — a missing heading, a refusal that fires three times and marks no field, a hidden interaction, and two screens that word the same column differently.

---

## RM_B_12 — The Supplier master is open to roles that are not given it

| | |
| --- | --- |
| **Severity** | High |
| **Screen** | Supplier (`/reagent/supplier`) |
| **Observed** | 26 Nov 2026 |
| **Test** | `RM_ACC_03`, `tests/Re-agent/reagent-access.spec.ts` |

**Steps**

1. Sign in as `NurAlom02` (**Reagent Executive**). Its RE-AGENT menu is five screens: Issue, Transfer Indent Dashboard, Store Return Acknowledgement, Return to Main Store, Indent Acknowledgement.
2. Type `/reagent/supplier` into the address bar.

**Expected** — "Access Denied", which is exactly what every other withheld screen gives this account:

![Stock Receive asked for by the same account, by URL — correctly refused](screenshots/rm-b-12-access-denied.png)

**Actual** — the Supplier master, in full:

![The Supplier master served to the Reagent Executive. Note the five-item sidebar on the left, "Nur Alom / Reagent Executive" top right, 48 suppliers, Add New, and an edit and a delete button on every row](screenshots/rm-b-12-supplier-reachable.png)

Forty-eight suppliers with contact number, address, enlisted status, expiry date, VAT % and TAX %. **Add New** opens its form with **Submit** enabled, and every row carries an edit and a delete button:

![Add Supplier, opened by an account whose menu does not include the screen](screenshots/rm-b-12-supplier-add-form.png)

The same is true for `Hadi02` (**Purchase Officer (Re-Agent)**), whose thirty-five-screen menu also withholds it.

**What was and was not established.** The screen is served, the list is readable, and the write controls are rendered and enabled — all three confirmed by `RM_ACC_03` for both accounts. The suite **did not submit the form**, so whether the server would accept a supplier created this way is still open. That question is the one worth answering first, because it decides whether this is a disclosure issue or a write one.

**Why it matters either way:** the other twelve screens tested across three roles are all properly guarded, so the guard is clearly the intended design and this screen has simply been left out of it. Supplier records carry commercial terms — VAT and TAX rates, who is enlisted — and the account that can read them here is the one whose own menu is five read-and-acknowledge screens.

**Suggested look:** whatever attribute or policy guards the other screens is missing from the Supplier page. Worth auditing the rest of the module the same way — this suite covers thirteen routes across three roles, which is not all 38 × 4.

---

## RM_B_01 — Stock about to expire is reported as safe

| | |
| --- | --- |
| **Severity** | High |
| **Screen** | Reagent Stock Dashboard (`/reagent/stock-dashboard`) |
| **Observed** | 26 Nov 2026 |
| **Test** | `RM_STK_07`, `tests/Re-agent/reagent-stock.spec.ts` |

**Steps**

1. Open **Sub-store Dashboard**, choose Dhanmondi Branch Re-agent Store, press **Load**, and press the **Expiring ≤6 months** chip. Ten items.
2. Open **Reagent Stock Dashboard**, choose the same store, press **Load**, and press the same chip. Seven.

**Expected** — the same store, asked the same question, gives the same answer.

**Actual** — the two screens read different expiry dates off the same stock. The sub-store screen's column is headed **EARLIEST EXPIRY** and holds the earliest batch; the stock dashboard's is headed **EXP. DATE** and holds a later one:

| Item | Sub-store Dashboard | Reagent Stock Dashboard | Stock held |
| --- | --- | --- | --- |
| AMYL (COBAS - C 501) | 26/12/2026 | 10 May 2029 — *"in 29 months"* | 5 |
| VITAMIN D (MAGLUMI) | 01/01/2027 | 16 Oct 2027 — *"in 10 months"* | 6.98 |
| HIV (Wantai) (ELISA) | 01/09/2026 | 27 Apr 2029 — *"in 29 months"* | 0.58 |

![Reagent Stock Dashboard, "Expiring ≤6 months" — seven rows, and AMYL is not among them](screenshots/rm-b-01-stock-dashboard-expiring.png)

![Sub-store Dashboard, the same chip on the same store — ten rows](screenshots/rm-b-01-sub-store-expiring.png)

Items held in a single batch agree exactly on both screens — ALP 02/02/2027, ALT 28/02/2027, VITAMIN D (LIAISON) 11/08/2026 — so this is specifically about which batch of a multi-batch item is chosen.

**Why it matters:** the expiry date is what the **Expiring ≤6 months** chip filters on. AMYL expires in a month and is absent from the list that exists to say so. The three items hidden this way are worth roughly ৳5.3 lakh.

**Suggested look:** the stock dashboard's per-item expiry should be `MIN(expiry)` over the batches in hand, as the sub-store screen's already is.

---

## RM_B_02 — The same item in the same store is valued two different ways

| | |
| --- | --- |
| **Severity** | High |
| **Screen** | Reagent Stock Dashboard vs Sub-store Dashboard |
| **Observed** | 26 Nov 2026 |
| **Test** | `RM_STK_07`, `tests/Re-agent/reagent-stock.spec.ts` |

**Steps** — load Dhanmondi Branch Re-agent Store on both dashboards and compare the in-stock rows.

**Expected** — one purchase rate per item per store.

**Actual** — the two screens disagree on the rate for every MAGLUMI item, and on no other item:

| Item | Reagent Stock Dashboard | Sub-store Dashboard |
| --- | --- | --- |
| VITAMIN D (MAGLUMI) | 63,714.00 | 61,802.20 |
| ANTI CCP (MAGLUMI) | 29,274.00 | 28,395.00 |
| FERRITIN (MAGLUMI) | 18,597.00 | 18,194.00 |
| FT3 (MAGLUMI) | 11,623.00 | 11,274.00 |
| FT4 (MAGLUMI) | 11,623.00 | 11,274.00 |
| AMYL (COBAS - C 501) | 18,902.00 | 18,902.00 |
| ALP, ALT (COBAS - C 501) | 6,119.00 | 6,119.00 |
| HIV (Wantai) (ELISA) | 7,700.00 | 7,700.00 |
| VITAMIN D (LIAISON) | 73,600.00 | 73,600.00 |

One product, side by side, captured together. Both screens agree that 6.98 boxes are held; they do not agree what it is worth, and they do not agree when it expires:

![Reagent Stock Dashboard: VITAMIN D (MAGLUMI) — expiry 16 Oct 2027, rate 63,714.00, stock value 4,44,596.29](screenshots/rm-b-03-expired-still-valued.png)

![Sub-store Dashboard, same store, same product: earliest expiry 01/01/2027, rate 61,802.20, stock value 4,31,255.76](screenshots/rm-b-02-sub-store-rates.png)

That is **৳13,340.53** of difference on one product. Across the store the totals were ৳63,759 apart when first measured; the totals move with every receipt and issue, so the per-product comparison above is the one to reproduce from.

The gap is not a constant markup — 3.1% on FT3, FT4 and ANTI CCP, 2.2% on FERRITIN — so it is not VAT applied on one screen and not the other. Both screens agree on the quantity held, so it is the rate, not the count.

**Why it matters:** both figures are presented as the store's stock value, and the two cannot both be right. Whichever is wrong is wrong in the accounts.

**Suggested look:** establish which rate each screen is reading — last purchase rate against weighted average is the usual cause — and make both read the same one.

---

## RM_B_03 — Expired reagent is counted as stock and carried at full value

| | |
| --- | --- |
| **Severity** | Medium |
| **Screen** | Reagent Stock Dashboard, Sub-store Dashboard |
| **Observed** | 26 Nov 2026 |

**Steps** — load Dhanmondi Branch Re-agent Store and look at VITAMIN D (LIAISON).

**Expected** — stock whose expiry has passed is not usable stock, and is not carried at its purchase price.

**Actual** — the row reads:

```
VITAMIN D   LIAISON   Box   11 Aug 2026   expired 3 months ago   Low   1   73,600.00   Not set   73,600.00
```

Its status is **Low**, not expired. Its **stock value is ৳73,600**, the full purchase price. It is counted in **Expiring ≤6 months** rather than in a state of its own, and it is counted in **In stock / Low** rather than out of it.

![Row 3: VITAMIN D (LIAISON), "11 Aug 2026 / expired 3 months ago", status **Low**, stock value **73,600.00**](screenshots/rm-b-03-expired-still-valued.png)

The screen knows — it prints "expired 3 months ago" in the date cell — so the information is there and is not being used by the status, the valuation or the chips.

**Why it matters:** the lab sees one unit of Vitamin D reagent in stock and does not reorder; the accounts carry ৳73,600 of reagent that cannot be put on an analyser.

**Suggested look:** an **Expired** state alongside Out of stock, excluded from stock value and from the in-stock counts.

---

## RM_B_04 — Four screens do not say which screen they are

| | |
| --- | --- |
| **Severity** | Medium |
| **Screen** | Four, below |
| **Observed** | 26 Nov 2026 |
| **Test** | `RM_NAV_03`, `tests/Re-agent/reagent-navigation.spec.ts` |

Thirty-four of the module's thirty-eight screens draw a heading. These four draw their grid straight under the top bar, with nothing naming them:

- **Approved Purchase Requisition** (`/reagent/approved-purchase-requisiontion`)
- **Supplier Wise Order Generate** (`/reagent/supplierwise-order-generate`)
- **Indent Acknowledgement** (`/reagent/store-indent-aknowledgement`)
- **Issue Acknowledgement** (`/reagent/issue-aknowledgement`)

![Approved Purchase Requisition: a filter row and a grid, with nothing naming the screen](screenshots/rm-b-04-no-heading.png)

**Why it matters:** all four are mid-workflow screens, and two of them are the pair an operator moves between — Indent Acknowledgement and Issue Acknowledgement are near-identical grids with near-identical columns. Being on the wrong one is easy and there is nothing on the page to catch it.

---

## RM_B_05 — The store picker lists the same name more than once

| | |
| --- | --- |
| **Severity** | Medium |
| **Screen** | Purchase Requisition (`/reagent/purchase-requisiontion`), and every picker drawing the full store list |
| **Observed** | 26 Nov 2026 |
| **Test** | `RM_PRC_09`, `tests/Re-agent/reagent-procurement.spec.ts` |

**Actual** — the thirty-store list carries three names twice:

- **General Store** — twice
- **QARG1105-M Sub Store** — twice
- **QARG1105-M Main Self** — twice

They are different stores with different stock. On the picker there is nothing to tell them apart: no code, no branch, no parent store — and the Stores master shows the same thing at source:

![The Stores master filtered on "General Store" — two rows, identical but for their description](screenshots/rm-b-05-duplicate-stores.png)

**Why it matters:** a requisition raised against the wrong one of a pair goes to a store nobody is watching, and the mistake is invisible afterwards because the document names the store the same way.

**Suggested look:** either enforce unique store names in the Stores master, or qualify the option with its branch or main store.

---

## RM_B_06 — The Expiry Dashboard opens showing nothing

| | |
| --- | --- |
| **Severity** | Medium |
| **Screen** | Expiry Dashboard (`/reagent/expire-dashboard`) |
| **Observed** | 26 Nov 2026 |
| **Test** | `RM_STK_05`, `tests/Re-agent/reagent-stock.spec.ts` |

**Steps** — open the screen and read it.

**Actual** — an empty grid under the heading EXPIRY PRODUCT DASHBOARD. Nothing says a store has to be chosen first, and the only hint that one has not been is that the picker — labelled **Store** — reads **"Select Item..."**, a placeholder from some other screen.

![Expiry Dashboard on arrival: a picker labelled Store reading "Select Item...", and an empty grid](screenshots/rm-b-06-expiry-on-arrival.png)

The period filter beside it offers its options as the expressions they are implemented as:

```
Expired
> 0 && < 30
> 30 && < 90
```

**Why it matters:** this is the screen whose entire job is to say what is about to expire, and its resting state is a blank list — which reads as "nothing is expiring" rather than "ask me again with a store". Compare the Reagent Stock Dashboard, which at least labels its placeholder "Select Store".

**Suggested look:** name the placeholder after the thing it picks, word the periods as periods ("Expired", "Within 30 days", "30 to 90 days"), and put a line in the empty grid saying a store is needed.

---

## RM_B_07 — Store Indent became unusable, silently

| | |
| --- | --- |
| **Severity** | High |
| **Screen** | Reagent Indents (`/reagent/reagent-indent`) |
| **Observed** | 26 Nov 2026, in a window between roughly 14:20 and 14:40 |
| **Test** | `RM_IND_01`, `tests/Re-agent/reagent-indent.spec.ts` |

**Steps**

1. Open **Reagent Indents** as `Admin02` and read the **Indent To** and **Department** pickers.

**Expected** — the stores the account has access to, and the department list.

**Actual** — what the same screen on the same account offered over one afternoon:

| Time | Indent To | Department | Priority |
| --- | --- | --- | --- |
| 13:05 | 7 stores | 10 departments | 4 |
| ~14:20 to ~14:40 | **0** | **placeholder only** | 4 |
| ~14:50 | 7 stores | 10 departments | 4 |
| 15:45 | 7 stores | 10 departments | 4 |

Through the bad window it was checked across four full page loads and once more by navigating in through the module menu rather than by URL; the same every time. It then recovered on its own, with nothing done to the account or the data.

Three things rule out the obvious explanations:

- **The session was alive.** The header was reading `Shift-2 Remaining : 07:23:48`, and **Dept. Store Access** — another screen in the same module — loaded all 21 of its rows at the same moment, still listing `Admin02` against Dhanmondi Branch Re-agent Store, QARG1105-I Main Store and QARG1105-I Sub Store. (A genuinely expired session is unmistakable: every screen bounces to `/Account/Login`.)
- **The screen itself was rendering.** **Priority** keeps its four options throughout. That list is client-side where the other two are fetched, so the component drew — it was handed nothing to put in them.
- **The access rows were unchanged** before, during and after.

The page reports nothing. No message, no toast, no empty-state. **Save is still enabled.**

**Why it matters:** for as long as it lasts, no indent can be raised at all, and an operator has no way to tell that from a screen that looks exactly as it should — an empty dropdown reads as "no stores are set up for me", which is a thing to raise a ticket about rather than a thing to retry.

**What this is not:** an earlier draft of this report attributed the window to the Shift-1 → Shift-2 rollover, which had happened in between. That is **wrong** and is recorded here so it is not chased: the screen was still broken well into Shift-2 and then recovered inside the same shift. Whatever it is, the shift is not it.

**Suggested look:** whatever fetches the store and department lists for this screen, and what it does when that fetch fails or returns empty — the failure is being swallowed rather than surfaced, which is the part that is reproducibly wrong even if the empty result is intermittent. A screen that cannot populate its pickers should say so and disable **Save**.

---

## RM_B_08 — A refusal fires three times, and marks no field

| | |
| --- | --- |
| **Severity** | Low |
| **Screen** | Every master form — Groups, Brand Names, Brand Extensions, Suppliers, Stores |
| **Observed** | 26 Nov 2026 |
| **Test** | `RM_MST_05`, `tests/Re-agent/reagent-masters.spec.ts` |

**Steps** — open **Groups**, press **Add New**, press **Submit** with the form empty.

**Actual** — three identical **"Please fill fields."** toasts are added to the DOM for the one press.

![One press of Submit on an empty Add Group form. The three toasts are stacked exactly on top of one another, so only one is visible — and the Name field is not marked](screenshots/rm-b-08-three-toasts.png)

**Mind the severity, which is lower than it first looks.** The three toasts are positioned
identically, so they overlay each other and the operator sees one message, once. This is not a
pile-up on screen — it is three handlers firing where one should, and it is only visible by
counting the nodes:

```
document.querySelectorAll('[class*="snackbar"]').length   // 3
```

So it is worth a look as a sign that the submit path runs three times — if the same is true on
a form that *saves*, three toasts means three attempts — but nobody is going to report it from
the screen.

The refusal itself is right, and the form is left intact so it can be corrected. The part that
does affect the operator is the second one:

- it is the **only** thing said. Nothing is marked against the field that is missing, on any of
  the five forms — visible above, where **Name** is empty, required, and not highlighted. On
  the supplier form, which has eleven fields, "Please fill fields." is the whole of the
  guidance.

---

## RM_B_09 — There is no way to add an indent line except one nothing mentions

| | |
| --- | --- |
| **Severity** | Low |
| **Screen** | Reagent Indents, Transfer Indent |
| **Observed** | 26 Nov 2026 |
| **Test** | `RM_IND_01`, `RM_IND_03`, `tests/Re-agent/reagent-indent.spec.ts` |

**Steps** — on **Reagent Indents**, pick a product and type a quantity. Then look for the way to put it on the grid.

**Actual** — there is no Add button, no `+`, and no hint. The line is added by pressing **Enter in the Quantity box**, and nothing on the screen says so. The two buttons on the form are the lookup's magnifier and **Save**, and Save saves the indent rather than the line.

![A product chosen and a quantity typed. The only buttons on the form are the lookup's magnifier and Save](screenshots/rm-b-09-indent-no-add-button.png)

**Why it matters:** an operator who types a product and a quantity and presses **Save** saves an indent with no lines on it. It is the least discoverable interaction in the module.

---

## RM_B_10 — Two screens report the same data in different words

| | |
| --- | --- |
| **Severity** | Low |
| **Screen** | Reagent Stock Dashboard vs Sub-store Dashboard |
| **Observed** | 26 Nov 2026 |

The same report over the same data, written twice:

| | Reagent Stock Dashboard | Sub-store Dashboard |
| --- | --- | --- |
| Item column | BRAND NAME | PRODUCT |
| Expiry column | EXP. DATE | EARLIEST EXPIRY |
| Rate column | PURCHASE PRICE | PURCHASE RATE |
| Date format | `02 Feb 2027`, with "in 3 months" beside it | `02/02/2027` |
| Nothing to show | `—` | blank |
| Chips | six, including "Sale price missing" | five |

Underneath, they are two separate implementations — different CSS, different grid components — which is the reason `RM_B_01` and `RM_B_02` were able to drift apart at all. Worth noting here because the cosmetic difference is the visible end of a structural one.

---
## RM_B_11 — The Expiry Dashboard lists stock with no expiry date

| | |
| --- | --- |
| **Severity** | Medium |
| **Screen** | Expiry Dashboard (`/reagent/expire-dashboard`) |
| **Observed** | 26 Nov 2026 |
| **Test** | `RM_STK_05`, `tests/Re-agent/reagent-stock.spec.ts` |

**Steps** — open **Expiry Dashboard**, choose Dhanmondi Branch Re-agent Store, leave the period on its default of **Expired**.

**Expected** — expired batches, each with the batch number and the date it expired on.

**Actual** — two rows, and both have an empty **BATCHNO** and an empty **EXP.DATE**:

| PRODUCT NAME | BATCHNO | EXP.DATE | PUR.PRICE | SALE.PRICE | CUR.STOCK |
| --- | --- | --- | --- | --- | --- |
| HIV (Wantai) | *(blank)* | *(blank)* | 7700 | 0 | 0.1792 |
| VITAMIN D | *(blank)* | *(blank)* | 73600 | 0 | 1 |

![Expiry Dashboard, "Expired": two rows, both with the batch and date cells empty](screenshots/rm-b-11-expiry-undated.png)

So the screen asserts these are expired and will not say when, or which batch.

**Why it matters, and why it is probably the same bug as `RM_B_01`:** these are two of the three products the two stock dashboards disagree about. HIV (Wantai) is dated 01/09/2026 by one dashboard and 27 Apr 2029 by the other; VITAMIN D is 01/01/2027 against 16 Oct 2027. Three screens, three answers, and on this one no answer at all — which points at the batch records behind these products rather than at three independent display faults.

**Suggested look:** start from the batch rows for these two products. Whatever they hold — a null expiry, two batches where one is dated and one is not — is likely to explain `RM_B_01` at the same time.

---


## How these were found, and how to re-run them

The suite is `tests/Re-agent/`, run as the `reagent` Playwright project:

```powershell
npx playwright test --project=reagent
```

Five spec files and 30 tests — navigation over all 38 screens, the masters, the stock reporting screens, the indent-to-issue chain, and the requisition-to-receipt chain. It runs in about five and a half minutes and is green as it stands: the tests that document a defect above (`RM_NAV_03`, `RM_MST_05`, `RM_STK_05`, `RM_STK_07`, `RM_PRC_09`) are marked `test.fail`, so each turns red when its defect is fixed rather than leaving the suite permanently broken. The findings without a named test — `RM_B_03`, `RM_B_10` — are observations the suite records in its log rather than assertions.

Nothing in the suite writes to the server by default except one pending store indent, which `RM_IND_04` raises and then finds again on the review queue — that is what proves the chain is connected. Set `REAGENT_INDENT=0` to stop before the save. Creating master data is off unless `REAGENT_CREATE_MASTERS=1`; nothing approves, issues, orders or receives anything, because none of those can be reversed from the UI.
