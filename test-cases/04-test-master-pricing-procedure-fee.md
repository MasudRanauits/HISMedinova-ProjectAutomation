# Test master, price dashboard and procedure fee — test cases

> Change requests **6**, **7** and **9**.
> Screens: test item create/edit (investigation master), Test Price dashboard, Procedure Fee.

None of these three screens is automated today. Where a change reaches a screen the suite already
drives — the test picker on OPD Investigation Entry, for instance — the regression case says so.

**Accounts** — `Admin02` (Administrator), `Mitu02` (Account Officer), `Navin02` (Asst. Manager
(Corporate)), `Sazia02` (Pathologist).

---

## CR-6 — A new test item needs a commission setup

**What was asked** — commission setup is to be available when a test item is created. What is not
yet stated: whether commission is a percentage, a flat amount, or either; whether it is set per
test or per test-and-doctor; and whether changing it is effective-dated. Those are listed as open
questions in the [index](README.md) — the cases below are written against the plainest reading
(per test, percentage **or** amount) and will need re-pointing if that is not the design.

### TPM-01 — Commission fields are on the new test item form

| | |
| --- | --- |
| **Screen** | Investigation / test item → New |
| **Role** | Administrator (`Admin02`) |
| **Priority** | High |
| **Build status** | **Pending development** |

**Steps** — open the new test item form.

**Expected** — a commission section is present with: commission applicable (yes/no), type
(percentage / fixed amount), value, and whatever scope the design settles on. Fields are labelled
and the mandatory ones are marked.

### TPM-02 — A percentage commission saves and reads back

| | |
| --- | --- |
| **Priority** | High |
| **Build status** | Pending development |

**Steps** — create a test item priced 1,000 with commission 10%, save, reopen it.

**Expected** — commission type Percentage, value 10, unchanged on reload. The value is not
re-scaled (10 must not come back as 0.1 or 1000).

### TPM-03 — A fixed-amount commission saves and reads back

| | |
| --- | --- |
| **Priority** | High |
| **Build status** | Pending development |

**Steps** — create a test item priced 1,000 with a flat commission of 150, save, reopen.

**Expected** — type Fixed, value 150.00, with the decimal places the rest of the money fields use.

### TPM-04 — Commission can be set on an existing test item

| | |
| --- | --- |
| **Priority** | High |
| **Build status** | Pending development |

**Steps** — edit a test created before this change and give it a commission.

**Expected** — it saves; items created before the change default to "no commission" rather than to
a blank that is read as zero somewhere and as null somewhere else.

### TPM-05 — Out-of-range commission is refused

| | |
| --- | --- |
| **Priority** | High |
| **Type** | Negative |
| **Build status** | Pending development |

**Steps** — try to save: a negative percentage; 101%; a negative amount; an amount larger than the
test price; letters; and a blank with "commission applicable" ticked.

**Expected** — each is refused at save with a message naming the field. An amount above the price
is either refused or warned on — decide which and record it here.

### TPM-06 — The commission reaches the bill

| | |
| --- | --- |
| **Priority** | **High** |
| **Build status** | Pending development |
| **Automation** | Extends `investigation-invoice.spec.ts` once built |

**Steps** — bill the 1,000 / 10% test against a referring doctor, post the invoice, then read the
doctor commission MIS for that date.

**Expected** — commission 100.00 against that doctor for that invoice. One row, not two; the
amount computed on the **net** or the **gross** per the stated rule, with the rule written down
here once it is settled.

### TPM-07 — Discount and commission interact as specified

| | |
| --- | --- |
| **Priority** | High |
| **Build status** | Pending development |

**Steps** — bill the same test with the staff discount the suite already applies, and read the
commission.

**Expected** — the documented basis is used, consistently. This is the case that catches a
commission computed on the list price while the money collected was the discounted one.

### TPM-08 — Cancelling the test reverses the commission

| | |
| --- | --- |
| **Priority** | High |
| **Build status** | Pending development |
| **Automation** | `11-cancel` already raises and approves a cancellation |

**Expected** — an approved cancellation removes or reverses the commission for that test; the MIS
total for the day falls by exactly that amount.

### TPM-09 — Changing a commission does not rewrite history

| | |
| --- | --- |
| **Priority** | Medium |
| **Build status** | Pending development |

**Steps** — bill the test at 10%, then change the master to 15%, then read yesterday's MIS.

**Expected** — the already-billed invoice still carries 10%. Commission is captured on the bill,
not looked up at report time — or, if it is effective-dated, the dating works.

### TPM-10 — Who changed a commission, and when, is recorded

| | |
| --- | --- |
| **Priority** | Medium |
| **Build status** | Pending development |

**Expected** — an audit row with user, timestamp, old value and new value. A money rule that can
be changed without trace is the audit finding this case prevents.

### TPM-11 — Commission setup is reachable by the right roles only

| | |
| --- | --- |
| **Priority** | Medium |
| **Type** | Negative, security |
| **Build status** | Pending development |

**Steps** — open the test item form as `Taj02` (Receptionist) and as `Swapon02` (Medical
Technologist), by menu and by direct URL.

**Expected** — the commission section is not editable, and a replayed save is refused
server-side.

---

## CR-7 — The Test Price dashboard's "Active" column must show Active *and* Inactive

**What was asked** — the dashboard's Active column currently shows only one state; it should show
both Active and Inactive.

> **Read two ways** — either the grid lists only active tests and should list inactive ones too,
> or the column always prints "Active" regardless of the row's real status. The cases cover both
> readings; whichever is true, the fix has to satisfy TPD-01 and TPD-03 together.

### TPD-01 — Inactive tests are listed on the dashboard

| | |
| --- | --- |
| **Screen** | Test Price dashboard |
| **Role** | Administrator (`Admin02`) |
| **Priority** | High |
| **Build status** | Changed |

**Pre-condition** — one test known active, one known inactive.

**Steps** — open the dashboard with no filter.

**Expected** — both rows are listed, and the status column reads `Active` and `Inactive`
respectively.

### TPD-02 — The status column tells the truth after a toggle

| | |
| --- | --- |
| **Priority** | **High** |
| **Build status** | Changed |

**Steps** — deactivate an active test in the master, return to the dashboard and re-query.

**Expected** — that row now reads `Inactive`. A column that still says `Active` is the defect.

### TPD-03 — The dashboard can be filtered by status

| | |
| --- | --- |
| **Priority** | High |
| **Build status** | Changed |

**Steps** — filter to Active, then to Inactive, then to All.

**Expected** — each returns only its own rows, and All returns the sum of the two, counts
included.

### TPD-04 — An inactive test still does not reach billing

| | |
| --- | --- |
| **Priority** | **High** |
| **Type** | Regression |
| **Build status** | Built |
| **Automation** | Extends `investigation-invoice.spec.ts` |

**Steps** — search the inactive test in the test picker on OPD Investigation Entry, both tabs.

**Expected** — not offered, and refused if forced in. Showing inactive tests on a *price
dashboard* must not make them billable — that is the risk this change carries.

### TPD-05 — Prices are right for both statuses

| | |
| --- | --- |
| **Priority** | Medium |
| **Build status** | Changed |

**Expected** — each row shows its own current price, retail and corporate rates where the grid
carries both; an inactive row shows the price it had, not a blank or a zero.

### TPD-06 — Print and export carry the status column

| | |
| --- | --- |
| **Priority** | Medium |
| **Build status** | Changed |

**Expected** — the exported list has the same rows as the screen and the status column with it.

---

## CR-9 — The test filter on Procedure Fee does not work

### PRF-01 — The test filter returns matching tests

| | |
| --- | --- |
| **Screen** | Procedure Fee |
| **Role** | Account Officer (`Mitu02`) |
| **Priority** | **High** |
| **Build status** | Changed — defect |

**Pre-condition** — procedure fee rows exist for several tests on a known date range.

**Steps** — choose a test in the test filter and search.

**Expected** — only that test's rows return; the count and the totals move with them.

### PRF-02 — Typing into the test filter searches

| | |
| --- | --- |
| **Priority** | High |
| **Build status** | Changed |

**Steps** — type part of a test name into the picker.

**Expected** — the list narrows as typed, case-insensitively, matching anywhere in the name — and
the chosen value stays chosen when the Blazor re-render lands. A picker that clears itself on
selection is the most likely shape of this defect.

### PRF-03 — A test with no rows shows an empty state

| | |
| --- | --- |
| **Priority** | High |
| **Type** | Negative |
| **Build status** | Changed |

**Steps** — filter to a test that has no procedure fee in the range.

**Expected** — an empty grid with a message, and **zeroed totals**. Leaving the previous test's
rows and totals on screen is how a wrong fee gets paid.

### PRF-04 — Clearing the test filter restores every test

| | |
| --- | --- |
| **Priority** | Medium |
| **Build status** | Changed |

**Expected** — the unfiltered list and its full totals come back.

### PRF-05 — The test filter combines with the others

| | |
| --- | --- |
| **Priority** | High |
| **Build status** | Changed |

**Steps** — set test + date range, then test + doctor, then all three.

**Expected** — AND in every combination; narrowing one does not reset another.

### PRF-06 — What is posted is what was filtered

| | |
| --- | --- |
| **Priority** | **High** |
| **Build status** | Changed |

**Steps** — filter to one test, select all rows, and post / save the fee.

**Expected** — only the filtered rows are affected. A "select all" that reaches rows hidden by the
filter is a money defect, and this is the case that catches it.

### PRF-07 — The filter survives paging

| | |
| --- | --- |
| **Priority** | Medium |
| **Build status** | Changed |

**Expected** — page 2 of a filtered result holds filtered rows only.

### PRF-08 — Print and export match the filtered screen

| | |
| --- | --- |
| **Priority** | Medium |
| **Build status** | Changed |

**Expected** — same rows, same totals, and the filter named in the report header so a printed
sheet can be told apart from an unfiltered one.
