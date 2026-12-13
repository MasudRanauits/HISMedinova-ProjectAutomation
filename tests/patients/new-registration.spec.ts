import { test, expect, patients, recordUhid, nextPatientName } from '../../fixtures/test';
import type { PatientData } from '../../pages/PatientRegistrationPage';

/**
 * Every run registers on the one number the suite uses throughout —
 * `valid.mobile` in test-data/patients.json, the same number the E2E journey
 * bills under. Runs are still told apart by name rather than by number:
 * `nextPatientName()` puts the next figure in the series on the end.
 *
 * Registering several patients on one number is what the billing screen's
 * "Patients registered with <number>" picker is for — typing it there raises a
 * modal listing them all, with a Select against each (see
 * tests/E2E/diagnostic-round-trip.spec.ts).
 */

test.describe('New patient registration', () => {
  test('registers a patient with complete details', async ({ registrationPage }) => {
    // Every field on this form round-trips over the circuit as it is typed, and
    // there are twenty-odd of them, so a slow afternoon on the server takes it
    // past the 90s the rest of the suite gets.
    test.setTimeout(180_000);

    // Each run registers the next name in the series — MASUD RANA-1, then
    // MASUD RANA-2, and so on — so the patients the runs leave behind can be
    // told apart on the screens that follow (fixtures/test.ts).
    const fullName = nextPatientName();
    const patient: PatientData = { ...patients.valid, fullName };
    console.log(`registering ${fullName}`);

    await registrationPage.fillPatient(patient);

    // The name fields are upper-cased by the app as they are typed.
    await expect(registrationPage.field('Full Name')).toHaveValue(patient.fullName.toUpperCase());
    await expect(registrationPage.field('Mobile No')).toHaveValue(patient.mobile);
    await expect(registrationPage.field('District')).toHaveValue(patient.district);
    await expect(registrationPage.dateOfBirth).toHaveValue(patient.dateOfBirth);
    // Age is derived from the date of birth rather than typed.
    await expect(registrationPage.ageYears).not.toHaveValue('0');

    await registrationPage.confirmRegistration();

    const patientId = await registrationPage.expectRegistered();
    expect(patientId).toMatch(/^\d+$/);

    // The invoice spec bills whichever UHID was registered last.
    recordUhid(patientId, fullName);

    await registrationPage.acknowledgeRegistration();
  });
});
