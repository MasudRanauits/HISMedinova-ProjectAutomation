# Test cases — December 2026 change list

Test cases for the nineteen change requests raised against HIS Medinova on **13 December 2026**,
written against the live UAT build at `202.4.101.118:1115`.

They are grouped by the screen a tester would sit in front of, not by the order the list arrived
in, so one sitting covers one module. Some change requests therefore split across files and some
files cover several; the [traceability matrix](#traceability) below maps every request to the
cases that cover it, and no request is left uncovered.

| | |
| --- | --- |
| **Change requests** | 19 |
| **Test cases** | 196 |
| **Runnable today** | 119 — 92 marked *Changed* (expected to fail until the fix lands) and 22 *Built* regression guards, plus the 5 verification cases for request 16 |
| **Waiting on development** | 77 marked *Pending development*, 40 of them the medical certificate module |

---

## The files

| File | Covers | Requests |
| --- | --- | --- |
| [01-interbranch-sample-management.md](01-interbranch-sample-management.md) | Inter-branch acknowledgement, the microbiology report's referring doctor, the missing finalize gate, result entry across branches | 1, 2, 3, 13 |
| [02-due-dashboard-and-billing.md](02-due-dashboard-and-billing.md) | Separating corporate from retail on the due dashboard and due list; finding an existing registration by mobile number at billing | 5, 12 |
| [03-registration.md](03-registration.md) | The registration card's date format and print positions; the registration dashboard's date, UHID and mobile filters | 8, 11, 15 |
| [04-test-master-pricing-procedure-fee.md](04-test-master-pricing-procedure-fee.md) | Commission setup on a new test item; the price dashboard's Active column; the procedure fee test filter | 6, 7, 9 |
| [05-medical-certificate.md](05-medical-certificate.md) | The whole medical certificate module — package flag, two dashboards, template creation, certifying doctor, signature, edit rights, print-only access, MIS | 10 |
| [06-pharmacy-profit-statement.md](06-pharmacy-profit-statement.md) | The negative quantity on the pharmacy profit statement | 4 |
| [07-reagent.md](07-reagent.md) | Consumption discrepancy, the stock receive voucher, purchase requisition drafts, brand name active/inactive, the unattached supplier line | 14, 16, 17, 18, part of 19 |
| [08-opd-doctor-appointment.md](08-opd-doctor-appointment.md) | Dropping the Srl column and sorting App Srl | 19 |

---

## How a case is written

Each one carries a short table — screen, role, priority, build status, and whether it can be
automated — then a pre-condition, numbered steps and the expected result. The **expected result is
the specification**: where the change request left something undecided, the case states the
decision it assumes and says so, rather than leaving the tester to guess on the day.

**Build status** says what can be run now:

| Value | Meaning |
| --- | --- |
| `Built` | The screen exists and behaves this way today. The case is a regression guard. |
| `Changed` | The screen exists and its behaviour is being changed or fixed. Runnable now — and expected to **fail** until the fix lands, which is the point. |
| `Pending development` | Nothing to test yet. Written now so it is ready the day a build is. |
| `Done — verify` | Development reports it finished (request 16). These are the verification cases. |

**Priority** is High / Medium / Low, with a handful marked **High — blocker**: CR-3's missing
finalize gate is the only one on this list that lets a clinically unsafe thing happen.

**Automation** names the existing spec a case extends where there is one. The suite's conventions
are in the repository [README](../README.md) — page objects in [pages/](../pages/), chained
projects in [playwright.config.ts](../playwright.config.ts), identifiers handed between specs
through `test-data/investigations.json`.

### Accounts

Every case names the role it runs as, using the roster in
[test-data/users.example.json](../test-data/users.example.json). Passwords live in
`test-data/users.json`, which is not in the repository; a role whose password has not been filled
in cannot be tested, and the case says which role it needs so the account can be asked for.

---

## Traceability

| # | Change request | File | Cases | Count | Status |
| --- | --- | --- | --- | --- | --- |
| 1 | Electrophoresis EAI must be manually acknowledgeable | 01 | IBS-01 … IBS-06 | 6 | Pending development |
| 2 | Referred by doctor missing on inter-branch Microbiology report | 01 | IBS-07 … IBS-11 | 5 | Changed |
| 3 | Microbiology report finalizes without inter-branch acknowledgement | 01 | IBS-12 … IBS-16 | 5 | **Changed — blocker** |
| 4 | Pharmacy profit statement shows a negative quantity | 06 | PHM-01 … PHM-13 | 13 | Changed |
| 5 | Retail due dashboard/list is showing corporate bills | 02 | DUE-01 … DUE-09 | 9 | Changed |
| 6 | Commission setup on a new test item | 04 | TPM-01 … TPM-11 | 11 | Pending development |
| 7 | Test Price dashboard Active column must show Active and Inactive | 04 | TPD-01 … TPD-06 | 6 | Changed |
| 8 | Registration card DOB as dd/mm/yyyy | 03 | REG-01 … REG-06 | 6 | Changed |
| 9 | Procedure fee test filter does not work | 04 | PRF-01 … PRF-08 | 8 | Changed |
| 10 | Medical certificate module | 05 | MC-01 … MC-40 | 40 | Pending development |
| 11 | Registration dashboard filters — date, UHID, mobile | 03 | REG-07 … REG-20 | 14 | Changed |
| 12 | Review finding an existing registration by mobile at billing | 02 | BIL-01 … BIL-11 | 11 | Built / review |
| 13 | Inter-branch acknowledgement and result entry problems | 01 | IBS-17 … IBS-23 | 7 | Built |
| 14 | Reagent consumption discrepancy | 07 | RGT-CON-01 … RGT-CON-12 | 12 | Changed |
| 15 | Print registration cards against the supplied sample | 03 | REG-21 … REG-25 | 5 | Changed — **blocked on the sample** |
| 16 | Stock receive voucher: smaller type, 20 items a page | 07 | RGT-SR-01 … RGT-SR-05 | 5 | **Done — verify** |
| 17 | Purchase requisition Draft option | 07 | RGT-PR-01 … RGT-PR-08 | 8 | Pending development |
| 18 | Brand name Active / Inactive | 07 | RGT-BN-01 … RGT-BN-08 | 8 | Pending development |
| 19 | Doctor appointment — drop Srl, sort App Srl | 08 | OPD-01 … OPD-14 | 14 | Changed |
| 19? | "Supplier Name Add hobe & UI modify hobe" — screen unconfirmed | 07 | RGT-SUP-01 … RGT-SUP-03 | 3 | **Open question** |

---

## Open questions

These change the cases, so they are worth settling before a cycle is planned. Each is also flagged
in the file it affects.

1. **"Supplier Name Add hobe & UI modify hobe"** (under request 19) — a supplier has no meaning on
   an OPD appointment screen. It most likely belongs to one of the reagent screens listed
   immediately above it, Brand Name being the best fit. RGT-SUP-01…03 are written for Brand Name
   and marked *screen unconfirmed*; they need re-pointing once it is settled. **Which screen?**
2. **The medical certificate template** (request 10) — "will provide template". MC-16, MC-17 and
   MC-34 cannot be executed without it.
3. **The pre-assigned certifying doctor** (request 10) — is the doctor id assigned per OPD package,
   per branch, or one globally? MC-23 assumes a single pre-assignment.
4. **The print-only medical certificate user** (request 10) — is this an existing role
   (`Corporate02`, Corporate Report print) or a new one? MC-30…MC-32 need the account.
5. **Commission shape** (request 6) — percentage, fixed amount, or either? Per test, or per test
   and doctor? Computed on gross or on net after discount (TPM-07)? Effective-dated (TPM-09)?
6. **The registration card sample** (request 15) — the artwork and the position sheet are not in
   this repository. REG-21 needs them and its tolerances before it can pass or fail.
7. **The appointment serial's boundary** (request 19) — does App Srl restart per doctor per day,
   per session, or run continuously? OPD-06 records whichever is decided.
8. **Pharmacy returns** (request 4) — if a return is legitimately attributed to the day it is made,
   a negative figure may be correct and the fix is a labelled return column rather than a changed
   number. PHM-04 is the case that settles this; answer it first.
9. **Which branches to test inter-branch against** (requests 1, 2, 3, 13) — the suite runs against
   one branch today. A second branch with its own store and lab is needed on UAT before IBS-01
   onward can be executed at all.

---

## Printing these

The repository's report renderer takes any of these files and prints it to HTML and PDF in the
same livery as the bug reports:

```powershell
node bug-report/render-markdown.js ../test-cases/05-medical-certificate.md
```

It writes `.html` and `.pdf` beside the source. No dependency beyond Playwright's own Chromium —
see [bug-report/render-markdown.js](../bug-report/render-markdown.js).

---

## What to run first

If a cycle has to be cut short, this is the order that finds the most, soonest:

1. **IBS-12 … IBS-16** — the finalize gate. A report signed off on a sample the lab never received
   is the only clinically unsafe item on the list.
2. **DUE-01 … DUE-04** and **PHM-01 … PHM-07** — the two money defects, both of which are being
   read off screens somebody is already making decisions from.
3. **REG-07 … REG-20** — the registration filters, because the counter uses them all day.
4. **RGT-CON-07 and RGT-CON-08** — the two reconciliations. They do not fix the consumption gap,
   but they measure it, and nothing else on request 14 can be judged until it is measured.
5. **RGT-SR-01 … RGT-SR-05** — request 16 is reported done; verify it and close it.
