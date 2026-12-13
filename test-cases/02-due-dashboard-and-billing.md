# Diagnostic due dashboard, and billing by mobile number — test cases

> Change requests **5** and **12**.
> Screens: Diagnostic → Due Collection (`/diagnostic/due-collection`), Dashboard (Diagnostic-Due),
> Due List, and OPD Investigation Entry (`/diagnostic/investigation`) — both of its tabs.

The suite already drives the money end of this:
[due-collection.spec.ts](../tests/diagnostic/due-collection.spec.ts) raises a bill with nothing
paid and collects it in three tenders, and [investigation-invoice.spec.ts](../tests/diagnostic/investigation-invoice.spec.ts)
bills both the retail and the corporate tab. What is new here is the **separation** of the two on
the due screens, and the mobile-number lookup that finds an existing registration.

**Accounts** — `Admin02` (Administrator), `Asmina02` (Officer (Billing)), `Taj02` (Receptionist
(Entry Counter)), `Islam02` (Receptionist (Entry Counter - Corporate)), `Navin02` (Asst. Manager
(Corporate)).

---

## CR-5 — Retail due dashboard and due list are showing corporate bills

**What was asked** — the retail due dashboard and due list are mixing corporate bills in with
retail ones. The two must be separated.

> **Background from the suite** — a corporate bill does not reach the diagnostic dashboard at all;
> it lands on `/marketing/corporate-invoice-dashboard` under Corporate Management (see
> `ROUTES.corporateInvoiceDashboard` in [utils/constants.ts](../utils/constants.ts)). The due
> screens evidently do not make the same distinction. A corporate bill also splits its money two
> ways — a patient share and a company share — and `due-collection.spec.ts` already clears the
> company share separately. Any separation has to keep that split readable.

### DUE-01 — The retail due dashboard shows no corporate bill

| | |
| --- | --- |
| **Screen** | Diagnostic → Dashboard (Diagnostic-Due) |
| **Role** | Officer (Billing) (`Asmina02`) |
| **Priority** | **High** |
| **Build status** | Changed |
| **Automation** | New case in `due-collection.spec.ts` |

**Pre-condition** — on one date, at least one retail bill with a due and at least one corporate
bill with a due, both known by invoice number.

**Steps**
1. Open the due dashboard with its retail selection and that date range.
2. Search the corporate invoice number in the grid.

**Expected**
- The corporate invoice is **absent**.
- Every row present is a retail bill — spot-check three by opening them.
- The dashboard's headline totals (count of bills, total due) exclude the corporate amounts.

### DUE-02 — The retail due list shows no corporate bill

| | |
| --- | --- |
| **Priority** | **High** |
| **Build status** | Changed |

**Expected** — same as DUE-01 for the Due List screen, including its own total row and its export.
The two screens must agree with each other, not just each be internally consistent.

### DUE-03 — The corporate due view shows corporate bills, and only those

| | |
| --- | --- |
| **Priority** | High |
| **Build status** | Pending development (new view / new filter) |

**Steps** — open the corporate selection of the dashboard and list for the same date range.

**Expected**
- Every corporate bill with a due is listed, with the **client / company name** on the row.
- No retail bill appears.
- Patient share and company share are shown as separate amounts, and the row's total due is their
  sum.

### DUE-04 — Retail and corporate reconcile to the overall due

| | |
| --- | --- |
| **Priority** | High |
| **Type** | Reconciliation |
| **Build status** | Changed |

**Steps** — for one date range, record the retail total, the corporate total, and the
all-bills total (if the screen offers one, or from the MIS due report).

**Expected** — retail + corporate = overall, to the paisa. A bill belongs to exactly one side;
none is counted twice and none disappears.

### DUE-05 — Collecting a retail due removes it from the retail list only

| | |
| --- | --- |
| **Priority** | High |
| **Build status** | Changed |
| **Automation** | Extends `due-collection.spec.ts` |

**Steps** — collect a retail due in full at the counter, then re-query both lists.

**Expected** — the bill leaves the retail list, the corporate list is unchanged, and the retail
total falls by exactly the amount collected.

### DUE-06 — Clearing a company share removes it from the corporate list only

| | |
| --- | --- |
| **Priority** | High |
| **Build status** | Changed |
| **Automation** | `due-collection.spec.ts` already clears a corporate bill's company share |

**Expected** — the corporate row's company share goes to zero; if the patient share is still
owed, the bill stays listed with only that share outstanding, and it still does not appear on the
retail side.

### DUE-07 — The filters work separately on each side

| | |
| --- | --- |
| **Priority** | Medium |
| **Build status** | Changed |

**Steps** — apply date range, branch, counter and invoice-number filters on the retail view, then
the same on the corporate view.

**Expected** — each filter narrows its own view; switching between retail and corporate re-queries
rather than re-labelling the rows already on screen.

### DUE-08 — Print and export carry the same rows as the screen

| | |
| --- | --- |
| **Priority** | Medium |
| **Build status** | Changed |

**Expected** — the printed/exported retail due list has the same row count and the same total as
the screen it came from, with no corporate bill in it.

### DUE-09 — Existing due collection still works end to end

| | |
| --- | --- |
| **Priority** | High |
| **Type** | Regression |
| **Build status** | Built |
| **Automation** | Re-run `--project=12-due-collection` |

**Expected** — the whole existing chain still passes: a bill raised with nothing paid, collected
part in cash, part on a card, part on a mobile wallet; Save on a settled bill refused; a second
counter locked out while one has a bill open.

---

## CR-12 — Review how billing finds an existing registration by mobile number

**What was asked** — review the process. So these cases are written to *define* the behaviour as
much as to check it; where the app's present behaviour differs, the case records which of the two
is wrong.

### BIL-01 — A full mobile number finds the registered patient

| | |
| --- | --- |
| **Screen** | OPD Investigation Entry → patient search by mobile |
| **Role** | Officer (Billing) (`Asmina02`) |
| **Priority** | High |
| **Build status** | Built |
| **Automation** | Extends `investigation-invoice.spec.ts` |

**Pre-condition** — a patient registered with a known 11-digit mobile number.

**Steps** — type the full number into the billing screen's patient search and trigger the lookup.

**Expected** — the patient is found and selected; UHID, name, age, sex, address and the registered
mobile are all filled from the registration, none of them typed by the operator.

### BIL-02 — One mobile shared by several patients lists them all

| | |
| --- | --- |
| **Priority** | **High** |
| **Build status** | Built |
| **Automation** | New case |

**Pre-condition** — two or more patients registered against the same mobile — a family sharing one
phone, which is the common case here.

**Steps** — search that number.

**Expected**
- A picker lists **every** match with UHID, name, age and sex, enough to tell a father from a son.
- Nothing is auto-selected. Silently taking the first match is the defect this case exists to
  catch.
- Picking one fills the form with that patient and no other.

### BIL-03 — A partial mobile number behaves predictably

| | |
| --- | --- |
| **Priority** | Medium |
| **Build status** | Built |

**Steps** — type the first 5, then 7, then 10 digits.

**Expected** — one defined behaviour, consistently: either no search runs below the full length
(with a hint saying so), or a prefix search runs and its matches are listed. Not a silent
no-result that reads as "this patient is new".

### BIL-04 — An unknown mobile says so, and leaves the form usable

| | |
| --- | --- |
| **Priority** | High |
| **Build status** | Built |

**Steps** — search a number no patient holds.

**Expected** — a clear "no patient found" message; the search box keeps what was typed; the
operator can go straight on to register a new patient without reloading the screen.

### BIL-05 — The lookup does not quietly replace a patient already loaded

| | |
| --- | --- |
| **Priority** | **High** |
| **Type** | Negative |
| **Build status** | Built |

**Steps** — load patient A onto the billing form, add two tests, then search patient B's mobile
and select them.

**Expected** — a confirmation before the form is re-pointed, and a defined fate for the tests
already added. Losing a half-built bill without warning is a defect; so is billing patient B for
patient A's tests.

### BIL-06 — Number variants are handled

| | |
| --- | --- |
| **Priority** | Medium |
| **Type** | Boundary |
| **Build status** | Built |

**Steps** — search the same patient as `01712345678`, `+8801712345678`, `8801712345678`, with a
leading/trailing space, and with a hyphen.

**Expected** — one defined rule, applied the same way at registration and at billing, so a patient
registered one way is still findable when the number is typed the other way.

### BIL-07 — Non-numeric and over-long input is refused cleanly

| | |
| --- | --- |
| **Priority** | Medium |
| **Type** | Negative |
| **Build status** | Built |

**Steps** — type letters, symbols, and a 20-digit number.

**Expected** — refused at the field or reported as invalid. No unhandled error, no dropped Blazor
circuit.

### BIL-08 — The lookup respects branch scope

| | |
| --- | --- |
| **Priority** | Medium |
| **Build status** | Built |

**Steps** — search a mobile registered only at another branch.

**Expected** — whichever is the rule — found across branches, or not found with a message saying
the patient belongs to another branch — it is the same rule the registration dashboard applies
(see REG-10 in [03-registration.md](03-registration.md)).

### BIL-09 — The lookup never creates a registration

| | |
| --- | --- |
| **Priority** | High |
| **Type** | Negative |
| **Build status** | Built |

**Steps** — search several numbers, found and not found, then open the registration dashboard for
today.

**Expected** — no new patient rows. Searching is a read.

### BIL-10 — A patient found by mobile bills exactly like one found by UHID

| | |
| --- | --- |
| **Priority** | High |
| **Type** | Regression |
| **Build status** | Built |
| **Automation** | Extends `investigation-invoice.spec.ts` |

**Steps** — bill the same patient twice, once reached by UHID and once by mobile: same five tests,
same discount, same tender.

**Expected** — both invoices carry the same UHID, the same patient details, the same totals. The
route in does not change what is billed.

### BIL-11 — The corporate tab's mobile lookup behaves the same

| | |
| --- | --- |
| **Priority** | Medium |
| **Build status** | Built |

**Expected** — BIL-01, BIL-02 and BIL-05 hold on the Corporate Patient tab too, and selecting a
patient there does not clear the company already chosen. (The README's *"The patient bar, and the
doctor it eats"* records that this tab already loses a field on patient selection — check that
first.)
