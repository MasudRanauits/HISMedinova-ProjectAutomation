# OPD — Doctor appointment — test cases

> Change request **19**.
> Screen: OPD → Doctor Appointment (`/opd/doctor-appointment`).

**What was asked**
- Drop the **Srl** column; it is not needed.
- **App Srl** is to run in increasing order.
- *("Supplier Name Add hobe & UI modify hobe" is listed under this item but has no meaning on an
  appointment screen — it is treated as an open question and its cases sit in
  [07-reagent.md](07-reagent.md).)*

Two serial numbers are in play and it matters which is which: **Srl** is the grid's own row
counter, and **App Srl** is the appointment's own number — the one the patient is called by. The
first goes; the second has to sort.

**Accounts** — `DoctorManagement02` (Doctor Management), `DrKazal02` (Chamber Practitioner),
`Taj02` (Receptionist (Entry Counter)), `Ataur02` (Receptionist (Information & HelpLine)),
`Admin02` (Administrator).

> Not automated today. A new spec would be small and worth having, since the ordering cases are
> exactly what a grid assertion is good at.

---

### OPD-01 — The Srl column is gone

| | |
| --- | --- |
| **Priority** | High |
| **Build status** | Changed |

**Steps** — open Doctor Appointment and read the column headers.

**Expected** — no **Srl** column. The columns that remain close the gap; there is no blank column
left where it was, and no sideways scroll introduced or left behind.

### OPD-02 — App Srl is ascending by default

| | |
| --- | --- |
| **Priority** | **High** |
| **Build status** | Changed |

**Steps** — open the screen for a doctor and date with several appointments and read the App Srl
column top to bottom.

**Expected** — 1, 2, 3, … ascending, with no sort applied by hand. Not the newest first, which is
how such a grid usually arrives.

### OPD-03 — It sorts numerically, not as text

| | |
| --- | --- |
| **Priority** | **High** |
| **Type** | Boundary |
| **Build status** | Changed |

**Pre-condition** — a day with more than ten appointments, so serials cross from 9 to 10.

**Expected** — … 8, 9, 10, 11, 12 … Not 1, 10, 11, 2, 3 — the signature of a serial sorted as a
string.

### OPD-04 — A new appointment takes the next serial and lands in place

| | |
| --- | --- |
| **Priority** | **High** |
| **Build status** | Changed |

**Steps** — with 7 appointments listed, book an eighth and re-query.

**Expected** — the new row has App Srl 8 and sits last. No existing appointment is renumbered.

### OPD-05 — Cancelling one does not renumber the rest

| | |
| --- | --- |
| **Priority** | High |
| **Build status** | Changed |

**Steps** — cancel appointment 3 of 8 and re-query.

**Expected** — the remaining serials are unchanged — 1, 2, 4, 5, 6, 7, 8 — in ascending order with
the gap visible. A patient holding a slip saying 6 must still be 6.

### OPD-06 — The serial restarts on the agreed boundary

| | |
| --- | --- |
| **Priority** | High |
| **Build status** | Changed |

**Steps** — read the first appointment of the next day, and the first of a second doctor on the
same day.

**Expected** — one stated rule, recorded here: the serial runs per doctor per day, or per doctor
per session, or continuously. Whichever it is, OPD-02 through OPD-05 hold within each run.

### OPD-07 — The order survives paging

| | |
| --- | --- |
| **Priority** | High |
| **Build status** | Changed |

**Steps** — on a day with more than one page of appointments, read page 1 and then page 2.

**Expected** — page 2 continues where page 1 stopped. Each page sorted by itself, so page 2 starts
over at a low serial, is the defect this case catches.

### OPD-08 — The order survives a filter

| | |
| --- | --- |
| **Priority** | Medium |
| **Build status** | Changed |

**Steps** — filter by doctor, by date, and by status; then clear each.

**Expected** — every filtered result is ascending by App Srl, and clearing restores the full list,
still ascending.

### OPD-09 — Sorting by another column, then back

| | |
| --- | --- |
| **Priority** | Medium |
| **Build status** | Changed |

**Steps** — sort by patient name, then sort by App Srl again.

**Expected** — the App Srl sort comes back correctly, ascending and numeric. If App Srl is meant
to be fixed and unsortable, it is not clickable at all.

### OPD-10 — No duplicate serial under concurrent booking

| | |
| --- | --- |
| **Priority** | **High** |
| **Type** | Concurrency |
| **Build status** | Changed |

**Steps** — two receptionists book an appointment with the same doctor on the same date at the
same moment.

**Expected** — two different serials, consecutive. Two patients called as number 9 is the failure
this prevents.

### OPD-11 — Print and export match the screen

| | |
| --- | --- |
| **Priority** | Medium |
| **Build status** | Changed |

**Steps** — print the day's appointment list and export it.

**Expected** — no Srl column, App Srl ascending, the same rows in the same order as the screen.

### OPD-12 — The appointment slip still carries the right serial

| | |
| --- | --- |
| **Priority** | **High** |
| **Type** | Regression |
| **Build status** | Changed |

**Steps** — book an appointment and print the patient's slip.

**Expected** — the slip's number is the App Srl shown on the grid for that row. Dropping the Srl
column must not have changed which number the slip prints — this is the case that catches the
slip picking up a row index instead.

### OPD-13 — The modified layout is usable at counter resolution

| | |
| --- | --- |
| **Priority** | Medium |
| **Build status** | Changed |

**Steps** — open the screen at the resolution the counters run, and at a smaller window.

**Expected** — every remaining column is readable without sideways scrolling, headers line up with
their data, nothing is truncated mid-value, and the action buttons on each row are still
reachable.

### OPD-14 — Downstream screens still find the appointment

| | |
| --- | --- |
| **Priority** | High |
| **Type** | Regression |
| **Build status** | Changed |

**Steps** — from a booked appointment, follow it to the doctor's queue / chamber screen, to
billing, and to any appointment MIS.

**Expected** — the appointment is found by its App Srl and shows the same number on each. Nothing
downstream was reading the Srl column that has been removed.
