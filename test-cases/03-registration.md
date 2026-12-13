# Registration — card, dashboard filters, card print — test cases

> Change requests **8**, **11** and **15**.
> Screens: Registration (`/hospital/patients/new`), the registration card print, and the
> registration dashboard.

The suite registers a patient every run
([new-registration.spec.ts](../tests/patients/new-registration.spec.ts), project `1-register`) and
the form's quirks are already written down — the date of birth is typed **first** because
committing it blanks the identity row above it, and the row is read back and repaired afterwards
(see [PatientRegistrationPage.ts](../pages/PatientRegistrationPage.ts) and the README's *App
quirks*). The date of birth is therefore the field this module already knows is fragile, and
CR-8 lands squarely on it.

The reference patient is `test-data/patients.json`: **Masud Rana**, born `14-05-1990`, mobile
`01784066929`.

**Accounts** — `Taj02` (Receptionist (Entry Counter)), `Zakir02` (In-Charge (Reception)),
`Admin02` (Administrator).

---

## CR-8 — The registration card must print the date of birth as dd/mm/yyyy

### REG-01 — The card prints the DOB as dd/mm/yyyy

| | |
| --- | --- |
| **Screen** | Registration → print registration card |
| **Role** | Receptionist (Entry Counter) (`Taj02`) |
| **Priority** | High |
| **Build status** | Changed |
| **Automation** | Extends `new-registration.spec.ts`; the printed blob is already capturable via `utils/printing.ts` |

**Pre-condition** — a patient registered with date of birth 14 May 1990.

**Steps**
1. Register the patient and print the registration card.
2. Read the DOB on the card.

**Expected** — `14/05/1990`. Slashes, day first, four-digit year. Not `14-05-1990`, not
`5/14/1990`, not `1990-05-14`.

### REG-02 — Single-digit days and months are zero-padded

| | |
| --- | --- |
| **Priority** | High |
| **Type** | Boundary |
| **Build status** | Changed |

**Steps** — register patients born 1 Feb 1990, 9 Sep 2001 and 31 Dec 1999, and print each card.

**Expected** — `01/02/1990`, `09/09/2001`, `31/12/1999`. Always eight digits and two slashes, so
the column stays aligned down a stack of cards.

### REG-03 — A day-first date is not re-read as month-first

| | |
| --- | --- |
| **Priority** | **High** |
| **Type** | Boundary — the one that silently prints a wrong date |
| **Build status** | Changed |

**Steps** — register a patient born **05 November 1985** (a date whose day and month are both
valid as either) and print the card.

**Expected** — `05/11/1985`. A card reading `11/05/1985` means the value is being formatted
through a month-first culture, and that is a wrong date on a document the patient keeps.

### REG-04 — A patient registered by age only

| | |
| --- | --- |
| **Priority** | Medium |
| **Type** | Boundary |
| **Build status** | Changed |

**Pre-condition** — a patient entered with age (years/months/days) and no date of birth, which
the form allows.

**Expected** — the card prints the agreed fallback: the derived date in the same dd/mm/yyyy shape,
or the age, or a blank. Decide which, record it here, and never print `01/01/0001`.

### REG-05 — The DOB on the card matches the DOB on the screen and in the record

| | |
| --- | --- |
| **Priority** | High |
| **Build status** | Changed |

**Steps** — compare the DOB on the registration form after save, on the registration dashboard
row, and on the printed card.

**Expected** — the same day, month and year in all three. The format may differ between screen and
card if that is the decision, but the **date** may not.

### REG-06 — The format holds on a reprint and on a card printed later

| | |
| --- | --- |
| **Priority** | Medium |
| **Build status** | Changed |

**Expected** — reprinting the card today, and printing it again from the dashboard tomorrow, both
give `dd/mm/yyyy`.

---

## CR-11 — The registration dashboard's filters are misbehaving

**What was asked** — "date, UHID, mobile number" filters all have issues. Each gets its own cases;
each failure becomes its own defect.

### REG-07 — The date range filter returns only in-range registrations

| | |
| --- | --- |
| **Screen** | Registration dashboard |
| **Role** | Receptionist (Entry Counter) (`Taj02`) |
| **Priority** | **High** |
| **Build status** | Changed — defect |

**Pre-condition** — registrations known to exist on three consecutive days.

**Steps** — filter from day 1 to day 2 and read the rows.

**Expected**
- Day 1 and day 2 rows are listed, day 3 rows are not.
- Both ends are **inclusive**: a patient registered at 00:05 on day 1 and one at 23:55 on day 2 are
  both in. Boundary exclusion by time-of-day is the classic failure here.
- The row count matches the count the screen reports.

### REG-08 — A single-day filter works

| | |
| --- | --- |
| **Priority** | High |
| **Build status** | Changed |

**Steps** — set From = To = today.

**Expected** — today's registrations, all of them, nothing from yesterday or tomorrow.

### REG-09 — An inverted or empty range is handled

| | |
| --- | --- |
| **Priority** | Medium |
| **Type** | Negative |
| **Build status** | Changed |

**Steps** — set From later than To; then clear both and search.

**Expected** — a clear message or an empty result; never an unhandled error, and never the whole
table unfiltered when the operator asked for a range.

### REG-10 — The UHID filter finds exactly one patient

| | |
| --- | --- |
| **Priority** | **High** |
| **Build status** | Changed — defect |

**Steps** — search a known UHID, in the exact form the card prints it.

**Expected**
- One row, that patient.
- It is found **whatever the date range says** — or, if UHID search is deliberately scoped by date,
  the screen says so, because searching a UHID and getting nothing because of a date box nobody
  touched is the likeliest shape of this complaint.
- Leading/trailing spaces and a different letter case are tolerated.

### REG-11 — A UHID that does not exist says so

| | |
| --- | --- |
| **Priority** | Medium |
| **Type** | Negative |
| **Build status** | Changed |

**Expected** — an empty state with a message. Not the previous result still on screen, which is
how an operator ends up reading one patient's row as another's.

### REG-12 — A partial UHID behaves predictably

| | |
| --- | --- |
| **Priority** | Medium |
| **Build status** | Changed |

**Expected** — one defined rule: exact match only, or prefix/contains match. Whichever it is, the
field's placeholder says it.

### REG-13 — The mobile number filter returns every registration on that number

| | |
| --- | --- |
| **Priority** | **High** |
| **Build status** | Changed — defect |

**Pre-condition** — two patients registered against mobile `01784066929`.

**Steps** — filter by that number.

**Expected** — both rows, with UHID, name, age and sex enough to tell them apart. Not the first
one only. This is the dashboard counterpart of
[BIL-02](02-due-dashboard-and-billing.md); the two must agree.

### REG-14 — Mobile number variants find the same patient

| | |
| --- | --- |
| **Priority** | Medium |
| **Type** | Boundary |
| **Build status** | Changed |

**Steps** — search `01784066929`, `+8801784066929`, `8801784066929`, and the number with a space
or hyphen in it.

**Expected** — the same rule as billing applies (BIL-06). A patient registered one way is findable
when the number is typed the other way.

### REG-15 — Filters combine as AND, not OR

| | |
| --- | --- |
| **Priority** | High |
| **Build status** | Changed |

**Steps** — set a date range that excludes a known patient, plus that patient's UHID.

**Expected** — one defined behaviour, stated on the screen: either no rows (strict AND) or the
patient found with the date ignored for an identifier search. Silently returning everyone
registered in the range is wrong either way.

### REG-16 — Clearing or resetting a filter restores the list

| | |
| --- | --- |
| **Priority** | Medium |
| **Build status** | Changed |

**Steps** — apply a filter, then clear the box (and press Reset if there is one) and search again.

**Expected** — the unfiltered list returns. An emptied box that still filters is a defect.

### REG-17 — A filter survives paging and sorting

| | |
| --- | --- |
| **Priority** | Medium |
| **Build status** | Changed |

**Steps** — filter to more than one page of rows, go to page 2, then sort by a column.

**Expected** — page 2 holds filtered rows only; sorting re-orders the filtered set, it does not
reload the whole table.

### REG-18 — The grid, the count and the export agree

| | |
| --- | --- |
| **Priority** | Medium |
| **Build status** | Changed |

**Expected** — for one filter: the rows on screen, the "showing N of M", and the exported/printed
list are the same set.

### REG-19 — Bad input does not break the screen

| | |
| --- | --- |
| **Priority** | Medium |
| **Type** | Negative |
| **Build status** | Changed |

**Steps** — put letters in the UHID box, three digits in the mobile box, and a `'` or `%` in each.

**Expected** — refused or reported as no match. No error page, no dropped Blazor circuit, no SQL
error text reaching the screen.

### REG-20 — Re-querying is what refreshes the grid

| | |
| --- | --- |
| **Priority** | Medium |
| **Build status** | Changed |
| **Automation** | New spec |

**Steps** — filter to a patient, register another matching patient in a second session, then press
Search again without reloading.

**Expected** — the new row appears on the re-query. The suite's own standing note applies here:
changing a filter is a query, so ask again rather than wait longer.

---

## CR-15 — Print the registration card against the supplied sample

**What was asked** — the card sample has been provided and the text positions were supplied
earlier; print a few and show them.

> **Blocked on an input** — the sample artwork and the position sheet are not in this repository.
> These cases name what to check; the tolerances have to come from that sheet before REG-21 can
> pass or fail. See *Open questions* in the [index](README.md).

### REG-21 — Printed text sits where the sample puts it

| | |
| --- | --- |
| **Priority** | High |
| **Type** | Manual — physical print |
| **Build status** | Changed |
| **Automation** | Not automatable — paper alignment |

**Steps**
1. Print one card on the real card stock, on the counter's own printer.
2. Lay it over the supplied sample.

**Expected** — every field falls inside its box on the sample: UHID, patient name, DOB
(`dd/mm/yyyy`, per REG-01), age/sex, mobile, registration date, branch, barcode/QR. Nothing
overlaps a pre-printed element and nothing is clipped at an edge.

### REG-22 — A batch of cards keeps its alignment

| | |
| --- | --- |
| **Priority** | High |
| **Type** | Manual |
| **Build status** | Changed |

**Steps** — print five or six cards in one go, for patients with short and long names.

**Expected** — all of them land identically; no creeping drift down the stack, which is what a
margin set in the wrong unit looks like.

### REG-23 — Long values are handled, not overflowed

| | |
| --- | --- |
| **Priority** | Medium |
| **Type** | Boundary, manual |
| **Build status** | Changed |

**Steps** — print cards for a very long patient name, a long father's name, and a long address.

**Expected** — the value wraps or is truncated with an ellipsis inside its box. It does not run
into the next field or off the card.

### REG-24 — The barcode / QR on the card scans

| | |
| --- | --- |
| **Priority** | High |
| **Type** | Manual |
| **Build status** | Built |

**Steps** — scan the printed card at the billing counter.

**Expected** — it resolves to that patient's UHID and loads them onto the billing screen.

### REG-25 — The card prints the same from the dashboard as from registration

| | |
| --- | --- |
| **Priority** | Medium |
| **Build status** | Built |

**Steps** — print the card at the end of registration, then reprint it from the patient's
dashboard row.

**Expected** — the two are byte-for-byte the same layout, same positions, same date format.
