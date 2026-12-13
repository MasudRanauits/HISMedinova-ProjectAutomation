# Medical certificate — test cases

> Change request **10**, in full. This is the largest item on the list and the only one that is a
> new module rather than a change to an existing screen, so **every case here is pending
> development**; they are written now so that they are ready the day a build is.

**What was asked, broken into the pieces that can each be tested**

| # | Requirement |
| --- | --- |
| a | Add an `isMedical` flag to the OPD package; the flag is chosen at package-create time as **Has Certificate** |
| b | Separate dashboards for retail and corporate medical certificates |
| c | Dashboard columns: bill no., patient name, package name, client name (corporate), other relevant columns, and a certificate-preparation status (not done / done) |
| d | A button on the dashboard that opens template-based certificate creation |
| e | Certifying is done by a pre-assigned doctor id, drawn from the chamber practitioner list |
| f | The certifying doctor's digital signature appears on the certificate |
| g | After the doctor saves, only that doctor can edit it |
| h | A second user gets dashboard access **for printing finalized certificates only** |
| i | MIS: certificate by bill, filter by OPD package (`isMedical`), and related reports |
| j | The chamber practitioner is the one who prepares the certificate |
| k | The template body is editable while the certificate is being created |

**Accounts** — `DrKazal02` (Chamber Practitioner — the certifying doctor), `Admin02`
(Administrator), `Asmina02` (Officer (Billing)), `Navin02` (Asst. Manager (Corporate)),
`Corporate02` (Corporate Report print — a fit for the print-only role in (h)), `Taj02`
(Receptionist — the role that must be kept out).

> **Blocked on an input** — "will provide template". The certificate template is not yet
> supplied, so MC-30 onward cannot be executed until it is. See *Open questions* in the
> [index](README.md).

---

## (a) The package flag

### MC-01 — "Has Certificate" is on the OPD package create form

| | |
| --- | --- |
| **Screen** | OPD package → New |
| **Role** | Administrator (`Admin02`) |
| **Priority** | High |
| **Build status** | Pending development |

**Expected** — a **Has Certificate** flag (`isMedical`) is present, labelled, defaulting to off.

### MC-02 — The flag saves and reads back

| | |
| --- | --- |
| **Priority** | High |
| **Build status** | Pending development |

**Steps** — create a package with the flag on, save, reopen it; create a second with it off.

**Expected** — each reopens in the state it was saved in.

### MC-03 — Existing packages are unflagged

| | |
| --- | --- |
| **Priority** | High |
| **Type** | Regression |
| **Build status** | Pending development |

**Expected** — every package created before this change reads as not-medical, and none of them
starts generating certificates.

### MC-04 — The flag can be turned on and off after creation

| | |
| --- | --- |
| **Priority** | Medium |
| **Build status** | Pending development |

**Steps** — turn the flag on for an existing package; then turn it off for a package that already
has certificates against it.

**Expected** — turning it on affects bills raised from then on. Turning it off is either refused
while certificates exist, or allowed and leaves the existing certificates reachable — decide
which, and record it. Certificates already signed must never be orphaned.

### MC-05 — Billing a flagged package creates a certificate record

| | |
| --- | --- |
| **Priority** | **High** |
| **Build status** | Pending development |

**Steps** — bill a patient for the flagged package and post the invoice.

**Expected** — one certificate record, status **Not done**, appears on the matching dashboard
within the same working step. One per bill, not one per package line.

### MC-06 — Billing an unflagged package creates nothing

| | |
| --- | --- |
| **Priority** | High |
| **Type** | Negative |
| **Build status** | Pending development |

**Expected** — no row on either dashboard.

### MC-07 — Cancelling the bill withdraws the certificate

| | |
| --- | --- |
| **Priority** | High |
| **Build status** | Pending development |

**Steps** — cancel a bill whose certificate is still Not done; then try the same where the
certificate is already signed.

**Expected** — the unsigned one leaves the dashboard. The signed one is not deleted; it is marked
against a cancelled bill and stays auditable.

---

## (b, c) The two dashboards

### MC-08 — The retail dashboard lists retail bills only

| | |
| --- | --- |
| **Screen** | Medical Certificate dashboard (retail) |
| **Priority** | **High** |
| **Build status** | Pending development |

**Pre-condition** — on one date, a retail bill and a corporate bill, both for flagged packages.

**Expected** — the retail bill is listed; the corporate bill is not. (The same separation CR-5 asks
for on the due screens — see [02-due-dashboard-and-billing.md](02-due-dashboard-and-billing.md).)

### MC-09 — The corporate dashboard lists corporate bills only, with the client

| | |
| --- | --- |
| **Priority** | **High** |
| **Build status** | Pending development |

**Expected** — the corporate bill is listed with the **client / company name** on the row; no
retail bill appears.

### MC-10 — Every required column is present and populated

| | |
| --- | --- |
| **Priority** | High |
| **Build status** | Pending development |

**Expected** — bill no., bill date, UHID, patient name, age/sex, package name, certifying doctor,
certificate status, and client name on the corporate dashboard. Each reads the same value as the
bill it came from.

### MC-11 — Status reads Not done before preparation

| | |
| --- | --- |
| **Priority** | High |
| **Build status** | Pending development |

**Expected** — a freshly billed row reads **Not done**.

### MC-12 — Status turns Done when the doctor saves

| | |
| --- | --- |
| **Priority** | High |
| **Build status** | Pending development |

**Steps** — prepare and save the certificate as `DrKazal02`, then re-query the dashboard.

**Expected** — the row reads **Done**, with the doctor's name and the date-time of the signature.
If there is an intermediate draft state, it is a third value, distinguishable from both.

### MC-13 — The dashboards filter

| | |
| --- | --- |
| **Priority** | High |
| **Build status** | Pending development |

**Steps** — filter by date range, bill no., patient name/UHID, package, status, certifying doctor,
and (corporate) client.

**Expected** — each narrows correctly; combinations AND; a no-match search shows an empty state,
not the previous rows.

### MC-14 — Counts and totals are right

| | |
| --- | --- |
| **Priority** | Medium |
| **Build status** | Pending development |

**Expected** — any Done / Not done counts on the screen match the rows beneath them, and retail +
corporate equals the total for the range.

---

## (d, k) Creating the certificate from the dashboard

### MC-15 — The dashboard button opens the certificate for that bill

| | |
| --- | --- |
| **Priority** | High |
| **Build status** | Pending development |

**Steps** — press Prepare / Create on a Not-done row.

**Expected** — the certificate screen opens for **that** bill, prefilled: patient name, UHID,
age/sex, bill no., bill date, package name, and (corporate) client. Nothing retyped by hand, and
no other bill's data in sight.

### MC-16 — The template body loads

| | |
| --- | --- |
| **Priority** | High |
| **Build status** | Pending development |

**Expected** — the supplied template renders with its placeholders already substituted, not shown
as `{{patientName}}`.

### MC-17 — The template body can be edited before saving

| | |
| --- | --- |
| **Priority** | High |
| **Build status** | Pending development |

**Steps** — edit the body text, add a line, remove one, and save.

**Expected** — the edits persist and print. Formatting the editor offers (bold, lists, line
breaks) survives the round trip to the printed certificate.

### MC-18 — A certificate can be saved as a draft and resumed

| | |
| --- | --- |
| **Priority** | Medium |
| **Build status** | Pending development |

**Steps** — edit the body, save as draft, leave the screen, reopen it.

**Expected** — the edits are there. The dashboard shows the row as not yet Done, and the draft is
not printable by the print-only user (see MC-27).

### MC-19 — Mandatory fields are enforced

| | |
| --- | --- |
| **Priority** | High |
| **Type** | Negative |
| **Build status** | Pending development |

**Steps** — try to finalize with an empty body, and with no certifying doctor.

**Expected** — refused, each with a message naming the field.

### MC-20 — One bill has one certificate

| | |
| --- | --- |
| **Priority** | High |
| **Type** | Negative |
| **Build status** | Pending development |

**Steps** — press Prepare twice on the same row, and open the same bill in two tabs and save in
both.

**Expected** — one certificate. The second save either updates the first or is refused as already
certified; it never creates a duplicate with its own number.

### MC-21 — The certificate carries its own number

| | |
| --- | --- |
| **Priority** | Medium |
| **Build status** | Pending development |

**Expected** — a unique certificate number, in sequence, shown on the dashboard, on the screen and
on the print, and never reissued.

---

## (e, f, j) The certifying doctor and the signature

### MC-22 — The doctor picker lists chamber practitioners only

| | |
| --- | --- |
| **Priority** | **High** |
| **Build status** | Pending development |

**Steps** — open the certifying doctor picker.

**Expected** — only doctors on the chamber practitioner list are offered. A consultant who is not
a chamber practitioner is absent, and cannot be forced in by a replayed request.

### MC-23 — The pre-assigned doctor is defaulted

| | |
| --- | --- |
| **Priority** | High |
| **Build status** | Pending development |

**Pre-condition** — a doctor id pre-assigned for medical certificates (per package, per branch, or
globally — see *Open questions*).

**Expected** — that doctor is filled in when the certificate opens.

### MC-24 — Only the doctor can certify

| | |
| --- | --- |
| **Priority** | **High** |
| **Type** | Negative, security |
| **Build status** | Pending development |

**Steps** — open a certificate as `Admin02` and as `Taj02` and try to finalize it.

**Expected** — refused, in the UI and against a replayed request. Preparation may be allowed to a
non-doctor if that is the design, but the **certification** is the doctor's act.

### MC-25 — The digital signature prints

| | |
| --- | --- |
| **Priority** | **High** |
| **Build status** | Pending development |

**Steps** — finalize as `DrKazal02` and print.

**Expected** — the doctor's stored signature image renders in its place, at the right size, above
the doctor's name, degrees, registration number and designation. Not a broken image, and not a
blank box.

### MC-26 — A doctor with no signature on file cannot finalize

| | |
| --- | --- |
| **Priority** | High |
| **Type** | Negative |
| **Build status** | Pending development |

**Expected** — refused with a message saying the signature is missing, rather than a certificate
printed with an empty signature line.

### MC-27 — The signature is the signing doctor's

| | |
| --- | --- |
| **Priority** | High |
| **Build status** | Pending development |

**Steps** — finalize two certificates as two different chamber practitioners.

**Expected** — each carries its own doctor's signature and credentials. A cached signature from
the previous certificate is the defect.

---

## (g, h) Who may edit, and who may only print

### MC-28 — After the doctor saves, only that doctor can edit

| | |
| --- | --- |
| **Priority** | **High** |
| **Type** | Negative, security |
| **Build status** | Pending development |

**Steps** — finalize as `DrKazal02`, then try to edit as a second chamber practitioner, as
`Admin02`, and as `Taj02` — by button and by direct URL.

**Expected** — all three are read-only and every save attempt is refused server-side.

### MC-29 — The signing doctor can edit afterwards

| | |
| --- | --- |
| **Priority** | High |
| **Build status** | Pending development |

**Steps** — reopen a finalized certificate as `DrKazal02`, change a line, save.

**Expected** — the edit takes, the certificate keeps its number, and the change is versioned:
who, when, and what it said before. A certificate that can be silently rewritten after being
handed to a patient is the risk here.

### MC-30 — The print-only user can open the dashboard and print finalized certificates

| | |
| --- | --- |
| **Priority** | High |
| **Build status** | Pending development |

**Steps** — sign in as the print-only account (`Corporate02` or whichever is assigned) and print a
Done certificate.

**Expected** — the dashboard opens, the certificate prints exactly as the doctor finalized it.

### MC-31 — The print-only user can do nothing else

| | |
| --- | --- |
| **Priority** | **High** |
| **Type** | Negative, security |
| **Build status** | Pending development |

**Steps** — as that user, try to press Prepare, edit a body, change the doctor, or finalize — by
button and by direct URL.

**Expected** — no such control is offered, and every attempt reaching the server is refused.

### MC-32 — A not-done certificate cannot be printed

| | |
| --- | --- |
| **Priority** | High |
| **Type** | Negative |
| **Build status** | Pending development |

**Steps** — as the print-only user, try to print a Not-done row and a draft.

**Expected** — refused. An unsigned certificate must not leave the building, even unsigned.

### MC-33 — Unrelated roles cannot reach the module at all

| | |
| --- | --- |
| **Priority** | High |
| **Type** | Negative, security |
| **Build status** | Pending development |
| **Automation** | Mirrors `tests/Re-agent/reagent-access.spec.ts`, which already checks menu **and** URL per role |

**Steps** — as `Swapon02` (Medical Technologist) and `Jahangir02` (Sample Collector), look for the
menu entry and then ask for the dashboard URL directly.

**Expected** — not in the menu, and Access Denied by URL. (The reagent suite found screens
reachable by URL that the menu hid — the same check belongs here.)

---

## (i) Printing and MIS

### MC-34 — The printed certificate matches the template

| | |
| --- | --- |
| **Priority** | High |
| **Type** | Manual until the template is supplied |
| **Build status** | Pending development |

**Expected** — letterhead, title, body, patient block, bill no., certificate no., date of issue,
signature block — all where the supplied template puts them, on the paper size it specifies.

### MC-35 — A reprint is identical and is recorded

| | |
| --- | --- |
| **Priority** | Medium |
| **Build status** | Pending development |

**Expected** — the reprint is the same document; who reprinted it and when is logged. If the
design calls for a DUPLICATE mark on reprints, it appears.

### MC-36 — MIS: certificates by bill

| | |
| --- | --- |
| **Priority** | High |
| **Build status** | Pending development |

**Expected** — a report listing certificates with their bill no., date, patient, package, doctor
and status, for a date range; the rows reconcile with the two dashboards.

### MC-37 — MIS: filter by OPD package (`isMedical`)

| | |
| --- | --- |
| **Priority** | High |
| **Build status** | Pending development |

**Expected** — filtering to medical packages returns only bills carrying a flagged package;
filtering to one named package returns only that one.

### MC-38 — MIS: retail / corporate and done / not-done splits

| | |
| --- | --- |
| **Priority** | Medium |
| **Build status** | Pending development |

**Expected** — counts by retail vs corporate and by Done vs Not done, each reconciling to the
dashboards for the same range, with the corporate side breaking down by client.

### MC-39 — The full audit trail is readable

| | |
| --- | --- |
| **Priority** | High |
| **Build status** | Pending development |

**Expected** — for one certificate: who prepared it, who certified it and when, every post-save
edit, and every print and reprint with the user behind it.

### MC-40 — End-to-end, in one pass

| | |
| --- | --- |
| **Priority** | **High** |
| **Type** | End-to-end |
| **Build status** | Pending development |
| **Automation** | Candidate for a new project in [playwright.config.ts](../playwright.config.ts), chained like the diagnostic round trip |

**Steps** — create a flagged package → bill it retail → the row appears Not done → the chamber
practitioner prepares, edits the body and finalizes with a signature → status Done → the
print-only user prints it → it appears on the MIS → the doctor edits it once and the edit is
versioned. Then the same again on a corporate bill with a client.

**Expected** — every step as described above, with nothing retyped between them and no other
patient's data appearing anywhere in the chain.
