import fs from 'fs';
import path from 'path';
import data from '../../test-data/reagent-e2e.json';

/**
 * The reagent round trip's own data, and the handful of numbers it writes back.
 *
 * `tests/Re-agent` keeps its preferences in test-data/reagent.json; this suite
 * deliberately shares neither that file nor the diagnostic round trip's
 * test-data/e2e.json. Each of the three owns one file, reads it and writes it
 * and nothing else, which is what lets any two of them be run in any order, or
 * at the same time, without either standing on the other's numbers.
 *
 * The journey this drives is written out in full in
 * test-cases/10-reagent-e2e.md, and the stage numbers in the spec are that
 * document's.
 */
export const reagent = data;

const FILE = path.join(__dirname, '..', '..', 'test-data', 'reagent-e2e.json');

/** The quantities, which are the point of the run. See the data file's note. */
export const QTY = data.quantities;

/**
 * Who does what. The round trip is four accounts, not one: the officer who
 * raises a requisition may not approve it, and the lab that asks for stock may
 * not serve itself.
 */
export const ROLE = {
  executive: 'reagentExecutive',
  inCharge: 'reagentInCharge',
  purchaseOfficer: 'reagentPurchaseOfficer',
  admin: 'admin',
} as const;

/**
 * What the suite is allowed to commit.
 *
 * Off by default, and that is the only safe default: every write stage in this
 * journey moves real inventory or creates a real payable, and none of them can
 * be undone from the UI. With the flag off, the write stages are skipped with
 * a reason and the read-only stages still run — which is a useful run in
 * itself, because it is the one that reconciles the ledger.
 *
 *   REAGENT_E2E_WRITE=1   raise, approve, order, indent, issue, acknowledge, return
 *
 * Stages 07 (stock receive) and 13 (consumption) are not covered by it and
 * never will be: one creates inventory and a payable, the other consumes
 * against a real patient's bill. Both are performed by hand in the UAT window
 * and handed back to the suite through the variables below, which then verifies
 * what the hand did.
 */
export const MAY_WRITE = process.env.REAGENT_E2E_WRITE === '1';

/** The SRV number stage 07 produced, typed in by the person who received it. */
export const SRV = process.env.REAGENT_E2E_SRV || data.handover.srvNo || '';

/**
 * Set once a mapped test has been billed by hand, so stage 13 reads the
 * consumption it caused rather than skipping.
 */
export const CONSUMED = process.env.REAGENT_E2E_CONSUMED === '1';

/** Aims the whole run at a different item for one sitting. */
export const PRODUCT = {
  query: process.env.REAGENT_E2E_PRODUCT || data.product.query,
  match: process.env.REAGENT_E2E_PRODUCT || data.product.match,
};

/** `daysBack` ago .. today — the window every screen in the journey is asked for. */
export function window(): { from: Date; to: Date } {
  const to = new Date();
  const from = new Date(to.getTime() - data.daysBack * 24 * 60 * 60 * 1000);
  return { from, to };
}

/**
 * The run's figures, held in memory and mirrored to disk.
 *
 * In a full run the stages share this module, so nothing has to go through the
 * file at all — stage 01 records the opening balances and stage REC-01 reads
 * them out of here. The file is for the other way of running them: a single
 * stage re-run on its own (`--project=e2e --grep "08"`) picks up where the last
 * run left off.
 */
type Handover = {
  openingMain: number | null;
  openingDept: number | null;
  requisitionNo: string;
  purchaseOrderNo: string;
  srvNo: string;
  issueVoucherNo: string;
  returnVoucherNo: string;
  mappedQuantity: number | null;
};

const held: Handover = {
  openingMain: data.handover.openingMain,
  openingDept: data.handover.openingDept,
  requisitionNo: data.handover.requisitionNo,
  purchaseOrderNo: data.handover.purchaseOrderNo,
  srvNo: SRV,
  issueVoucherNo: data.handover.issueVoucherNo,
  returnVoucherNo: data.handover.returnVoucherNo,
  mappedQuantity: data.handover.mappedQuantity,
};

export function handover(): Readonly<Handover> {
  return held;
}

/**
 * Hands a figure to the stages after this one, in memory and on disk.
 *
 * Written straight through rather than batched: a stage that fails after
 * committing its document has still committed it, and the number it produced
 * is exactly what the person picking the run apart needs. Losing it to a
 * buffer that never flushed would leave real stock stranded with no voucher
 * recorded against it.
 */
export function record(values: Partial<Handover>) {
  Object.assign(held, values);

  const stored = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  stored.handover = { ...stored.handover, ...values };
  fs.writeFileSync(FILE, `${JSON.stringify(stored, null, 2)}\n`);

  for (const [key, value] of Object.entries(values)) {
    console.log(`recorded ${key} = ${value} in test-data/reagent-e2e.json`);
  }
}

/** Turns a `{ query, match }` pair out of the data file into a usable matcher. */
export function matcher(pair: { query: string; match: string }) {
  return { query: pair.query, match: pair.match || undefined };
}

/** A cell's number, with commas, currency and stray spacing taken off. */
export function number(text: string | undefined): number {
  if (text === undefined) return NaN;
  const cleaned = text.replace(/,/g, '').replace(/[^\d.-]/g, '').trim();
  return cleaned === '' || cleaned === '-' ? 0 : Number(cleaned);
}

/**
 * The batch stage 07 is told to type, so the receipt can be found again.
 *
 * `QA-E2E-1227` — the prefix from the data file and today's date. Printed by
 * the stage rather than typed by it; the suite never performs the receipt.
 */
export function batchNumber(): string {
  const now = new Date();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  return `${data.receipt.batchPrefix}-${mm}${dd}`;
}

/** The expiry stage 07 is told to type: far enough out to be unambiguous. */
export function expiryDate(): Date {
  const date = new Date();
  date.setMonth(date.getMonth() + data.receipt.expiryMonths);
  return date;
}
