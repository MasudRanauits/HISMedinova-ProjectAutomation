/** Saved signed-in session, produced by tests/auth/auth.setup.ts. */
export const ADMIN_STORAGE_STATE = 'playwright/.auth/admin.json';

/**
 * Saved pathologist session, produced by tests/auth/pathologist.setup.ts.
 *
 * Kept apart from the administrator's rather than overwriting it: the two
 * accounts see different menus, and a spec that needs one of them should not
 * depend on whichever setup happened to run last.
 */
export const PATHOLOGIST_STORAGE_STATE = 'playwright/.auth/pathologist.json';

/**
 * The three reagent accounts, each kept in a file of its own.
 *
 * The reagent round trip (tests/E2E/reagent-round-trip.spec.ts) hands the
 * browser between four people — a lab asks, a store approves, a purchase
 * officer orders, an administrator reconciles — because the module's whole
 * control structure is that the person who raises a document is not the person
 * who approves it. Signing out ends the session on the server, so each switch
 * saves the session for the account it is switching *to*; one file per account
 * is what keeps a run from leaving a dead cookie behind in somebody else's.
 *
 * Nothing produces these ahead of time: there is no setup project for them, and
 * the round trip writes each one the first time it signs that account in.
 */
export const REAGENT_EXECUTIVE_STORAGE_STATE = 'playwright/.auth/reagent-executive.json';
export const REAGENT_INCHARGE_STORAGE_STATE = 'playwright/.auth/reagent-incharge.json';
export const REAGENT_PURCHASE_OFFICER_STORAGE_STATE = 'playwright/.auth/reagent-purchase-officer.json';

export const ROUTES = {
  login: '/Account/Login',
  home: '/',
  newPatient: '/hospital/patients/new',
  investigation: '/diagnostic/investigation',
  investigationDashboard: '/diagnostic/investigation-dashboard',
  // Where a bill raised on the Corporate Patient tab of OPD Investigation
  // Entry goes. It does not reach the diagnostic dashboard above at all, and
  // it sits under Corporate Management rather than Diagnostic — hence the
  // "marketing" route.
  corporateInvoiceDashboard: '/marketing/corporate-invoice-dashboard',
  // Cancelling a billed test is two screens, and their routes are the wrong
  // way round. The sidebar's "Send Request for Cancel" — where the request is
  // raised — is served from ".../investigation-cancel-approval", and "Approve
  // Cancel Request", where it is granted, from ".../investigation-cancel".
  // Read off the sidebar's own hrefs, not guessed; IC_B_06 holds the app to
  // the naming it ought to have.
  investigationCancelRequest: '/diagnostic/investigation-cancel-approval',
  investigationCancelApproval: '/diagnostic/investigation-cancel',
  // Where the counter takes the rest of the money on a bill posted with a due.
  // The sidebar lists a "Dashboard (Diagnostic-Due)" right beside it, which
  // reports on the same dues rather than collecting them.
  dueCollection: '/diagnostic/due-collection',
  sampleCollection: '/diagnostic/sample-collection',
  sampleAcknowledgementLab: '/diagnostic/sample-acknowledgement-lab',
  // The sidebar calls this one "LAB Result Entry"; the route keeps the older
  // "pathology" name.
  labResultEntry: '/diagnosis/pathology-result-entry',
  // Where the pathologist checks and signs off what result entry saved.
  labResultFinalization: '/diagnosis/pathology-result-finalized',
  // The sidebar calls this one "Microbiology Report"; the route keeps the older
  // "cs" (culture and sensitivity) name. Not to be confused with
  // /diagnosis/cs-report-dashboard, which the menu lists right beside it.
  csReport: '/diagnostic/cs-report',
  // The counter hands the finished report to the patient here. Like the two
  // above, the sidebar's "Report Delivery" sits on a "diagnosis" route rather
  // than a "diagnostic" one; the menu lists a "Report Deliver New" beside it,
  // which is a different screen.
  reportDelivery: '/diagnosis/report-delivery',
  // Where a finalized report turns up, one row per test group rather than one
  // per invoice. The sidebar calls it "Lab Report Published Group Wise"; the
  // route is the plain published screen's with a "2" on the end. The menu lists
  // four more "... Published" screens around it — "Lab Report Published"
  // (/diagnosis/lab-report-published) is the ungrouped one beside it, and is a
  // different screen.
  labReportPublishedGroupWise: '/diagnosis/lab-report-published2',
} as const;

/**
 * RE-AGENT MANAGEMENT, the module's thirty-eight screens.
 *
 * Read off the sidebar's own hrefs rather than guessed — several of them are
 * misspelled in the app and two sit on a different path prefix altogether, so
 * a route typed from the menu name will not resolve:
 *
 *   - "requisiontion" for requisition, in all four purchase requisition routes
 *   - "acess" for access, in both store access routes
 *   - "aknowledgement" for acknowledgement, in the indent and issue ones —
 *     but "acknowledgement", spelled correctly, in the store return one
 *   - "extionsion" for extension, in the ROL dashboard
 *   - Transfer Indent Dashboard is served from `/reagent/pr-indent`, which
 *     names neither a transfer nor a dashboard
 *   - Re-Agent Uses and Reagent Consumption are on `/reagentmanagement/`,
 *     where every other screen in the module is on `/reagent/`
 *
 * Grouped the way the module is actually used: masters first, then the two
 * chains that move stock — in from a supplier, out to a department — then the
 * side routes and the screens that only report. RM_NAV_01 holds the app to
 * this list (tests/Re-agent/reagent-navigation.spec.ts).
 */
export const REAGENT_ROUTES = {
  // --- masters: what can be stocked, who supplies it, where it is kept ------
  groups: '/reagent/groups',
  brandNames: '/reagent/brand-name',
  brandExtensions: '/reagent/brand-extension',
  suppliers: '/reagent/supplier',
  stores: '/reagent/store',
  deptStoreAccess: '/reagent/dept-store-acess',
  issueStoreAccess: '/reagent/issue-store-acess',
  purchaseApprovalSettings: '/reagent/purchase-approval-setting',
  indentApprovalSettings: '/reagent/reagent-indent-approval-setting',
  reagentTestMapping: '/reagent/re-agent-test-mapping',

  // --- procurement: supplier → main store ----------------------------------
  purchaseRequisition: '/reagent/purchase-requisiontion',
  purchaseRequisitionReview: '/reagent/purchase-requisiontion-review',
  approvedPurchaseRequisition: '/reagent/approved-purchase-requisiontion',
  supplierWiseOrderGenerate: '/reagent/supplierwise-order-generate',
  purchaseOrder: '/reagent/purchase-order',
  purchaseOrderDashboard: '/reagent/purchase-order-dashboard',
  stockReceive: '/reagent/stock-receive',
  stockReceiveDashboard: '/reagent/stock-receive-dashboard',

  // --- distribution: main store → sub-store / department --------------------
  reagentIndent: '/reagent/reagent-indent',
  indentReviewAndApproval: '/reagent/indent-review-and-approval',
  indentAcknowledgement: '/reagent/store-indent-aknowledgement',
  issue: '/reagent/issues',
  issueAcknowledgement: '/reagent/issue-aknowledgement',
  issueDashboard: '/reagent/issue-dashboard',

  // --- transfers and returns ------------------------------------------------
  transferIndent: '/reagent/transfer-indent',
  transferIndentDashboard: '/reagent/pr-indent',
  returnToMainStore: '/reagent/store-return',
  storeReturnAcknowledgement: '/reagent/store-return-acknowledgement',
  supplierReturn: '/reagent/supplier-return',
  supplierReturnDashboard: '/reagent/supplier-return-dashboard',

  // --- what leaves the shelf without a document -----------------------------
  reagentManualUse: '/reagentmanagement/reagent-manual-use',
  reagentConsumption: '/reagentmanagement/reagent-consumption',
  reagentAdjustment: '/reagent/reagent-adjustment',

  // --- reporting ------------------------------------------------------------
  stockDashboard: '/reagent/stock-dashboard',
  currentStock: '/reagent/current-stock',
  subStoreDashboard: '/reagent/sub-store-dashboard',
  rolDashboard: '/reagent/rol-brand-extionsion',
  expiryDashboard: '/reagent/expire-dashboard',
  /**
   * The movement ledger for one product, and the only screen in the module
   * that carries a running balance: `Date / Time | Type | Voucher No | Party |
   * Batch / Expiry | In | Out | Balance | User`. It appeared on the menu on the
   * build surveyed 23 Dec 2026, which is what RM_NAV_01 reported.
   */
  productLedger: '/reagent/product-ledger',
} as const;

export type ReagentScreen = keyof typeof REAGENT_ROUTES;
