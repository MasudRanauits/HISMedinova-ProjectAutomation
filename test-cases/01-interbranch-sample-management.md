# Inter-branch sample management — test cases

> Change requests **1**, **2**, **3** and **13**.
> Screens: Sample Collection → Sample Dispatch → **Inter Branch Sample Acknowledgement** → LAB
> Result Entry → Microbiology Report (`/diagnostic/cs-report`) → Lab Result Finalization.

A sample billed at one branch is collected there, dispatched to the branch that owns the
analyser, acknowledged by that branch's lab, and only then worked on. Every case below sits on
that chain. The existing automation for the single-branch version of it is
[sample-acknowledgement.spec.ts](../tests/diagnostic/sample-acknowledgement.spec.ts) and
[microbiology-report.spec.ts](../tests/diagnostic/microbiology-report.spec.ts); where a case can
extend one of those rather than start a new spec, it says so.

**Accounts** — `Sazzad02` (Sample Acknowledgement), `Jahangir02` (Sample Collector), `Swapon02`
(Medical Technologist (Lab)), `Sazia02` (Pathologist), `Admin02` (Administrator).

---

## CR-1 — Electrophoresis (EAI) must be acknowledgeable by hand

**What was asked** — the Electrophoresis EAI test should be able to be acknowledged manually.
Today it is not, so the sample reaches the lab and the chain stops there: result entry will not
open a test whose sample the lab has never received.

### IBS-01 — An EAI sample reaches the inter-branch acknowledgement list

| | |
| --- | --- |
| **Screen** | Diagnostic → Inter Branch Sample Acknowledgement |
| **Role** | Sample Acknowledgement (`Sazzad02`) |
| **Priority** | High |
| **Build status** | Pending development |
| **Automation** | Extends `sample-acknowledgement.spec.ts` |

**Pre-condition** — an invoice at branch A carrying an Electrophoresis (EAI) test, its sample
collected and dispatched to branch B with a named carrier.

**Steps**
1. Sign in at branch B and open Inter Branch Sample Acknowledgement.
2. Filter by the dispatch date and the sending branch.
3. Find the invoice number.

**Expected**
- The invoice is listed, and the EAI test is one of its rows — not silently dropped the way a
  non-acknowledgeable test is today.
- The row carries sample id / lab no, test name, sending branch, dispatch date and carrier.

### IBS-02 — The EAI row can be ticked and acknowledged

| | |
| --- | --- |
| **Priority** | High |
| **Build status** | Pending development |
| **Automation** | Extends `sample-acknowledgement.spec.ts` |

**Pre-condition** — IBS-01 passed; the EAI row is visible and unacknowledged.

**Steps**
1. Tick the EAI row's checkbox.
2. Press **Acknowledge** / **Receive**.
3. Read the confirmation.

**Expected**
- The tick takes and stays ticked — it does not clear itself on the Blazor re-render.
- A success message names what was received.
- The row leaves the pending list on the next query of the same filter.

### IBS-03 — The acknowledgement is recorded against a person and a time

| | |
| --- | --- |
| **Priority** | High |
| **Build status** | Pending development |
| **Automation** | Manual first, then assertable |

**Steps**
1. Acknowledge the EAI sample as `Sazzad02`.
2. Re-query the invoice on the received view.

**Expected**
- Received by shows `Sazzad02`; received date-time is the moment of the click, in server time,
  not the browser's; receiving branch is B.
- The printed acknowledgement slip carries the same three values.

### IBS-04 — An EAI sample that was never dispatched cannot be acknowledged

| | |
| --- | --- |
| **Priority** | Medium |
| **Type** | Negative |
| **Build status** | Pending development |

**Steps**
1. Bill and collect an EAI test but do **not** dispatch it.
2. Open Inter Branch Sample Acknowledgement at branch B and search the invoice.

**Expected**
- The invoice is not listed, or the EAI row is listed disabled with a reason.
- Acknowledging it by replaying the request directly is refused server-side, not merely hidden.

### IBS-05 — Acknowledging EAI twice is refused

| | |
| --- | --- |
| **Priority** | Medium |
| **Type** | Negative |
| **Build status** | Pending development |

**Steps**
1. Acknowledge the EAI sample.
2. In a second tab still showing it pending, press Acknowledge again.

**Expected** — refused with "already received". No second audit row, no duplicate lab number, no
change to the first receipt's time.

### IBS-06 — EAI behaves like any other manually acknowledged test

| | |
| --- | --- |
| **Priority** | Medium |
| **Type** | Regression |
| **Build status** | Pending development |

**Steps** — on one invoice, dispatch an EAI test and an ordinary biochemistry test together, and
acknowledge both in one press.

**Expected**
- Both are received in one transaction; neither half-commits if the other fails.
- The single-branch acknowledgement flow (`5-acknowledge`) is unaffected.

---

## CR-2 — Referred by doctor is missing from the inter-branch Microbiology report

**What was asked** — the inter-branch Microbiology report does not print the referring doctor.
The same report printed within one branch does.

### IBS-07 — Referred by doctor prints on an inter-branch microbiology report

| | |
| --- | --- |
| **Screen** | Microbiology Report (`/diagnostic/cs-report`), print |
| **Role** | Pathologist (`Sazia02`) |
| **Priority** | High |
| **Build status** | Changed — screen exists, defect |
| **Automation** | Extends `microbiology-report.spec.ts`, which already reads its printed PDF back |

**Pre-condition** — an invoice raised at branch A **with a named referring doctor**, its culture
sample dispatched to and acknowledged at branch B, results entered there.

**Steps**
1. Open the Microbiology Report for that invoice at branch B.
2. Press Print and read the PDF.

**Expected**
- The header carries **Referred by** with the doctor named on the branch A invoice.
- The name matches the invoice exactly — title (`Dr.`) and degrees as stored.

### IBS-08 — The on-screen preview and the printed PDF agree

| | |
| --- | --- |
| **Priority** | Medium |
| **Build status** | Changed |

**Steps** — read Referred by on screen, then from the printed PDF.

**Expected** — identical. Right on screen and blank on paper is the failure this case is for.

### IBS-09 — A bill with no referring doctor prints the agreed placeholder

| | |
| --- | --- |
| **Priority** | Medium |
| **Type** | Boundary |
| **Build status** | Changed |

**Pre-condition** — an inter-branch invoice raised with no doctor, or with **Self**.

**Expected** — the agreed placeholder (`Self` / `--`) prints, not an empty label, and not the
previous patient's doctor left behind by the re-render.

### IBS-10 — The same-branch microbiology report still shows the doctor

| | |
| --- | --- |
| **Priority** | High |
| **Type** | Regression |
| **Build status** | Changed |
| **Automation** | Already covered by `9-cs-report` — re-run it after the fix |

**Expected** — the inter-branch fix does not disturb the single-branch report the suite already
prints and reads back.

### IBS-11 — Referred by doctor carries through every print route

| | |
| --- | --- |
| **Priority** | Medium |
| **Build status** | Changed |

**Steps** — print the same report from (a) the report screen, (b) Lab Report Published Group
Wise, (c) Report Delivery, (d) a reprint from the delivery row.

**Expected** — all four carry the same Referred by value.

---

## CR-3 — A microbiology report can be finalized before the sample is acknowledged

**What was asked** — a Microbiology report can be finalized even when the inter-branch sample
acknowledgement never happened. It must not be.

> **Related** — the suite already records a neighbouring defect: `7b-unpublished`
> ([lab-report-unpublished.spec.ts](../tests/diagnostic/lab-report-unpublished.spec.ts)) is marked
> `test.fail` because this build publishes a report nobody has signed off. The two are likely the
> same missing gate read from two ends. Check them together.

### IBS-12 — Finalize is refused while the sample is unacknowledged

| | |
| --- | --- |
| **Screen** | Microbiology Report → Finalize |
| **Role** | Pathologist (`Sazia02`) |
| **Priority** | **High — blocker** |
| **Type** | Negative |
| **Build status** | Changed — defect |
| **Automation** | New case in `microbiology-report.spec.ts` |

**Pre-condition** — an inter-branch culture sample dispatched to branch B and **not** acknowledged
there.

**Steps**
1. Open the Microbiology Report for that invoice.
2. Fill the report and press **Finalize**.

**Expected**
- Refused, with a message naming the missing acknowledgement.
- Status stays unfinalized.
- It does **not** appear on Lab Report Published Group Wise or Report Delivery.

### IBS-13 — Result entry itself is refused before acknowledgement

| | |
| --- | --- |
| **Priority** | High |
| **Type** | Negative |
| **Build status** | Changed |

**Expected** — the unacknowledged invoice is not offered on the microbiology / result entry
pending list at all. The gate belongs upstream of Finalize, not only on it.

### IBS-14 — The refusal holds against a replayed request

| | |
| --- | --- |
| **Priority** | High |
| **Type** | Negative, security |
| **Build status** | Changed |

**Steps** — reach the finalize action by URL, or re-send the finalize request after the button has
been hidden.

**Expected** — the server refuses. A disabled button is not the control.

### IBS-15 — Finalize succeeds once the sample is acknowledged

| | |
| --- | --- |
| **Priority** | High |
| **Type** | Positive counterpart |
| **Build status** | Changed |
| **Automation** | Extends `microbiology-report.spec.ts` |

**Steps** — acknowledge the culture sample at branch B, enter results, Save, then Finalize.

**Expected** — the report finalizes, reaches Lab Report Published Group Wise with a row per test
group, and becomes deliverable. The gate blocks only what it should.

### IBS-16 — The same gate applies to non-microbiology reports

| | |
| --- | --- |
| **Priority** | Medium |
| **Type** | Consistency |
| **Build status** | Changed |

**Expected** — an ordinary pathology report on an unacknowledged inter-branch sample is also
refused at Finalize. If the gate is deliberately microbiology-only, record that decision and close
this case as "by design".

---

## CR-13 — Acknowledgement and result entry are both misbehaving inter-branch

**What was asked** — "kichu shomossha hocche": problems are being seen, without one being named.
These are the cases that go looking. Each one that fails becomes a defect of its own.

### IBS-17 — The acknowledgement list filters truthfully

| | |
| --- | --- |
| **Priority** | High |
| **Build status** | Built |
| **Automation** | Extends `sample-acknowledgement.spec.ts` |

**Steps** — filter by date range, by sending branch, and by invoice number, each alone and then
together.

**Expected**
- Only matching rows return; other branches and other dates never appear.
- Changing a filter re-queries — the grid is not the previous filter's rows left on screen. (The
  suite's own note on this is in the README under *"Changing a filter is a query, so ask again
  rather than wait longer"*.)
- A filter with no match shows an empty state, not the last result set.

### IBS-18 — A partly acknowledged invoice reports the right counts

| | |
| --- | --- |
| **Priority** | High |
| **Build status** | Built |
| **Automation** | Extends `sample-acknowledgement.spec.ts`, which already receives in two batches |

**Steps** — acknowledge three of an invoice's five dispatched samples, then re-query it.

**Expected** — two rows remain pending, three are gone, and any "received / total" reads 3 / 5 —
not 5 / 5, not 0 / 5.

### IBS-19 — An acknowledged sample reaches the receiving branch's result entry

| | |
| --- | --- |
| **Priority** | High |
| **Build status** | Built |

**Expected** — the invoice appears on branch B's LAB Result Entry pending list immediately after
acknowledgement, under branch B, with UHID, name, age and sex carried from branch A unchanged.

### IBS-20 — Results entered at B are saved against the right invoice and branch

| | |
| --- | --- |
| **Priority** | High |
| **Build status** | Built |

**Steps** — enter every result at branch B, name a technologist, Save, then find the invoice again
under Done.

**Expected**
- Values persist exactly as typed, decimals and reference-range placeholders included.
- The report shows the **billing** branch's letterhead and the **performing** branch where the
  layout calls for it; neither is substituted for the other.

### IBS-21 — Two users cannot acknowledge the same sample at once

| | |
| --- | --- |
| **Priority** | Medium |
| **Type** | Concurrency |
| **Build status** | Built |

**Steps** — open the pending list in two sessions, tick the same row in both, press Acknowledge in
each.

**Expected** — the first wins, the second is told it is already received, one audit row exists.

### IBS-22 — A sample cannot be acknowledged back at the sending branch

| | |
| --- | --- |
| **Priority** | Medium |
| **Type** | Negative |
| **Build status** | Built |

**Expected** — branch A's acknowledgement screen does not list a sample it dispatched to B, and
refuses it if reached directly.

### IBS-23 — Cancelling a dispatched test withdraws it from the pending list

| | |
| --- | --- |
| **Priority** | Medium |
| **Build status** | Built |

**Steps** — raise and approve a cancellation for a test already dispatched to B (`11-cancel`
covers the request/approve pair).

**Expected** — the test leaves branch B's pending acknowledgement list and cannot have results
entered against it.
