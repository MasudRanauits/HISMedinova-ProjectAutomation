# Pharmacy — Profit Statement — test cases

> Change request **4**.
> Screen: Pharmacy → Profit Statement.

**What was asked** — the quantity on the Profit Statement has gone negative.

A negative quantity on a profit report is one of three things: a return or a cancellation being
subtracted twice, a sign carried over from a stock adjustment, or an opening/closing figure being
reported where a movement was meant. The cases below separate them, so the defect report can name
which it is rather than only that the number is wrong.

**Accounts** — `Monirul02` (Pharmacist), `Shovon02` (Pharmacy Incharge), `Mitu02` (Account
Officer), `Admin02` (Administrator).

> The pharmacy module is not automated in this repository. Every case here is manual for now; the
> ones marked **Automatable** are worth a spec if the module is taken on later.

---

### PHM-01 — A plain sale reports a positive quantity

| | |
| --- | --- |
| **Priority** | **High** |
| **Build status** | Changed — defect |

**Pre-condition** — a clean date with no sales on it.

**Steps**
1. Sell 10 units of one item, with no return and no cancellation.
2. Open the Profit Statement for that date and that item.

**Expected** — quantity 10, positive. Sale value, cost value and profit all consistent with it.

### PHM-02 — A sale followed by a part return nets correctly

| | |
| --- | --- |
| **Priority** | **High** |
| **Build status** | Changed |

**Steps** — sell 10 units, return 3, then read the statement.

**Expected** — net quantity **7**, not −3 and not 13. Profit is computed on the 7 that stayed
sold.

### PHM-03 — A full return nets to zero, not to a negative

| | |
| --- | --- |
| **Priority** | **High** |
| **Type** | Boundary |
| **Build status** | Changed |

**Steps** — sell 10 units and return all 10 on the same date.

**Expected** — quantity 0 and profit 0, or the item absent from the statement. Reading −10 is the
reported defect in its clearest form.

### PHM-04 — A return against a *previous* date's sale is attributed as agreed

| | |
| --- | --- |
| **Priority** | **High** |
| **Build status** | Changed |

**Steps** — sell 10 units on day 1; return 4 on day 2. Read day 1, day 2, and day 1–2 together.

**Expected** — one stated rule, applied consistently. Either the return lands on day 2 (so day 2
can legitimately show −4, and the screen labels it as a return rather than a sale), or it is
written back to day 1. The two-day range must total 6 either way.
**If a negative is legitimate here, that is the answer to CR-4** — and the fix is a labelled
return column rather than a negative sale quantity.

### PHM-05 — A cancelled sale is removed, not subtracted twice

| | |
| --- | --- |
| **Priority** | High |
| **Build status** | Changed |

**Steps** — sell 10 units, cancel the whole invoice, read the statement.

**Expected** — quantity 0. A cancellation that both removes the sale row *and* posts a reversal is
exactly how −10 appears.

### PHM-06 — Stock adjustments stay out of the profit statement

| | |
| --- | --- |
| **Priority** | High |
| **Build status** | Changed |

**Steps** — post a negative stock adjustment (damage, expiry write-off) for an item, then read the
statement.

**Expected** — the statement's quantity is unchanged: it reports what was **sold**, not what left
the shelf. An adjustment leaking into it is the second likely cause.

### PHM-07 — The statement agrees with the sales register

| | |
| --- | --- |
| **Priority** | **High** |
| **Type** | Reconciliation |
| **Build status** | Changed |

**Steps** — for one date and one item, compare the Profit Statement quantity with the sales
register / item-wise sales report.

**Expected** — the same number. Where they differ, the difference is exactly the returns or
cancellations, and that identifies the defect precisely.

### PHM-08 — Totals equal the sum of the rows

| | |
| --- | --- |
| **Priority** | High |
| **Build status** | Changed |

**Expected** — the quantity total at the foot is the sum of the quantity column, and the profit
total the sum of the profit column — including when some rows are negative. A total computed from
absolute values hides the defect.

### PHM-09 — Date range boundaries

| | |
| --- | --- |
| **Priority** | Medium |
| **Type** | Boundary |
| **Build status** | Changed |

**Steps** — a sale at 00:05 on the From date and one at 23:55 on the To date.

**Expected** — both included. Ranges are inclusive at both ends.

### PHM-10 — Filters narrow the statement truthfully

| | |
| --- | --- |
| **Priority** | Medium |
| **Build status** | Changed |

**Steps** — filter by item, group, store/counter and user, each alone and combined.

**Expected** — each narrows its own dimension, combinations AND, and the totals move with the
rows.

### PHM-11 — Export and print match the screen

| | |
| --- | --- |
| **Priority** | Medium |
| **Build status** | Changed |

**Expected** — same rows, same quantities, same totals, same signs.

### PHM-12 — An item with no sales is not listed as a negative

| | |
| --- | --- |
| **Priority** | Medium |
| **Type** | Boundary |
| **Build status** | Changed |

**Expected** — absent, or listed with 0. Never a negative quantity on an item nobody sold.

### PHM-13 — Free, discounted and zero-priced issues are handled

| | |
| --- | --- |
| **Priority** | Medium |
| **Build status** | Changed |

**Steps** — sell an item at a 100% discount, and issue a free sample if the module supports one.

**Expected** — the quantity is still positive; the profit may legitimately be negative (cost with
no revenue) and the screen distinguishes a negative **profit** from a negative **quantity**.
