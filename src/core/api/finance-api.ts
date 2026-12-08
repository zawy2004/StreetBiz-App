import { apiGet, apiGetBlob, apiPost } from './client';

/**
 * Mirrors StreetBiz-BE `FinanceController` (SYS-03..06, FEE-01..05) and
 * `WardReviewsController`'s report endpoints (WARD-14/15). Value sets come
 * from `Application/Common/Security/FinanceConstants.cs`.
 */

export type PaymentProvider = 'MOMO' | 'ZALOPAY' | 'PAYOS';

/** Who a payment goes to: the payee's own payOS account (never StreetBiz's). Numbers are masked. */
export type PayeeDto = {
  name: string;
  bankName: string | null;
  accountNumberMasked: string | null;
  accountName: string | null;
};

/**
 * The payment methods offered for one thing to pay. `PAYOS` is present only when the payee
 * (the ward for a rental fee, the household for an order) has connected its own receiving
 * account; `payee` then names who is being paid.
 */
export type PaymentOptionsDto = {
  /** LIVE = real gateways/transfers; SANDBOX = in-app simulated payment; UNAVAILABLE = nothing to pay with. */
  mode: 'LIVE' | 'SANDBOX' | 'UNAVAILABLE';
  providers: PaymentProvider[];
  message: string;
  payee: PayeeDto | null;
};

/** The VietQR of a payOS bank transfer into the payee's own account. */
export type BankTransferDto = {
  bankName: string;
  accountNumber: string;
  accountName: string | null;
  amount: number;
  transferContent: string;
  qrContent?: string | null;
  checkoutUrl?: string | null;
};

export type PenaltyReceiptStatus = 'SUBMITTED' | 'ACCEPTED' | 'REJECTED';
export type PenaltyReceiptDto = {
  receiptId: number;
  penaltyId: number;
  status: PenaltyReceiptStatus;
  receiptUrl: string;
  reference: string | null;
  paidOn: string;
  note: string | null;
  submittedAt: string;
  reviewedAt: string | null;
  reviewNote: string | null;
  /** Set once the receipt was found on a Treasury statement the ward imported. */
  treasuryCheckedAt?: string | null;
};
/** The State Treasury account a ward's sanction decisions name. */
export type TreasuryAccountDto = {
  accountNumber: string | null;
  accountName: string | null;
  bankName: string | null;
};
/** A fine is paid to the State Treasury, not through StreetBiz: how to pay it and the receipt so far. */
export type PenaltyTreasuryDto = {
  penaltyId: number;
  amount: number;
  decisionNumber: string | null;
  violationLabel: string;
  slotCode: string | null;
  wardName: string | null;
  penaltyStatus: string;
  issuedAt: string;
  /** False once paid, waived or cancelled, or while a receipt waits for the ward. */
  canSubmit: boolean;
  instructions: string[];
  latestReceipt: PenaltyReceiptDto | null;
  /** Điều 73: 10 days from the decision (or the longer time it gives). "YYYY-MM-DD". */
  dueDate?: string | null;
  /** Days past the due date, and 0,05% of the fine for each (Điều 78 khoản 3). */
  daysLate?: number;
  lateAmount?: number;
  treasuryAccount?: TreasuryAccountDto | null;
  /** The transfer description that tells the Treasury which decision the money is for. */
  transferContent?: string;
  /** Set when a decision reduced the fine (Điều 77): the amount before it. */
  amountBeforeRelief?: number | null;
  reliefDecisionNumber?: string | null;
};
export type SubmitPenaltyReceiptBody = {
  receiptUrl: string;
  reference: string | null;
  /** "YYYY-MM-DD". */
  paidOn: string;
  note: string | null;
};

/** FeeScheduleItems.item_status (DB CHECK). */
export const FEE_ITEM_STATUS = {
  pending: 'PENDING',
  paid: 'PAID',
  overdue: 'OVERDUE',
} as const;

/** Penalties.penalty_status (DB CHECK). */
export const PENALTY_STATUS = {
  unpaid: 'UNPAID',
  paid: 'PAID',
  waived: 'WAIVED',
  cancelled: 'CANCELLED',
} as const;

export type FeeItemDto = {
  feeItemId: number;
  contractId: number;
  slotCode: string;
  periodLabel: string;
  dueDate: string;
  amount: number;
  itemStatus: string;
  paidAt: string | null;
};

export type PenaltyListDto = {
  penaltyId: number;
  violationId: number;
  violationType: string;
  violationLabel: string;
  slotCode: string | null;
  amount: number;
  penaltyStatus: string;
  /** WARNING decisions carry no money (status WARNED); older servers leave this out. */
  sanctionForm?: 'WARNING' | 'FINE';
  issuedAt: string;
  paidAt: string | null;
};

export type FinanceSummaryDto = {
  feeDue: number;
  penaltyDue: number;
  totalDue: number;
  overdueCount: number;
  nextDueDate: string | null;
};

export type PaymentTransactionDto = {
  transactionId: number;
  purpose: string;
  provider: string;
  amount: number;
  transactionStatus: string;
  /** The instalment's period label for a fee, the violation label for a penalty. */
  referenceLabel: string;
  slotCode: string | null;
  createdAt: string;
  callbackReceivedAt: string | null;
};

export type VendorViolationDto = {
  violationId: number;
  violationType: string;
  violationLabel: string;
  description: string | null;
  evidenceUrl: string | null;
  source: string;
  recordedAt: string;
  slotCode: string | null;
  penaltyAmount: number | null;
  penaltyStatus: string | null;
};

/** WARD-03: one violation type and what it costs in a ward. */
export type VendorPenaltyRateDto = {
  violationType: string;
  violationTypeName: string;
  penaltyAmount: number;
  legalBasis: string | null;
};

/** The rates in force today in one ward where the vendor is registered. */
export type VendorWardPenaltyScheduleDto = {
  wardUnitId: number;
  wardName: string;
  rates: VendorPenaltyRateDto[];
};

export type InvoiceDto = {
  invoiceId: number;
  invoiceNumber: string;
  kind: string;
  amount: number;
  issuedAt: string;
  periodLabel: string | null;
};

export type InvoiceDetailDto = InvoiceDto & {
  slotCode: string | null;
  violationLabel: string | null;
  feeItemId: number | null;
  penaltyId: number | null;
  paymentProvider: string | null;
  paidAt: string | null;
  /** What the receipt PDF prints; absent from older servers, so optional. */
  wardName?: string | null;
  payerName?: string | null;
  businessName?: string | null;
  providerReference?: string | null;
  decisionNumber?: string | null;
  amountInWords?: string | null;
};

/**
 * One instalment on a contract's schedule. `itemStatus` already reads OVERDUE once the due date
 * has passed unpaid (the server does not wait for its hourly sweep). `daysOverdue` is set while
 * late, `daysUntilDue` while still ahead; both null once paid.
 */
export type ScheduleItemDto = {
  feeItemId: number;
  ordinal: number;
  ofCount: number;
  periodLabel: string;
  dueDate: string;
  amount: number;
  itemStatus: string;
  paidAt: string | null;
  invoiceId: number | null;
  invoiceNumber: string | null;
  daysOverdue: number | null;
  daysUntilDue: number | null;
  /** The contract's oldest unpaid instalment: instalments are paid in order. Absent in the demo build. */
  payableNow?: boolean;
};

/** One age band of overdue rental fees; `maxDays` is null for the open-ended last band. */
export type AgingBucketDto = {
  key: string;
  label: string;
  minDays: number;
  maxDays: number | null;
  instalments: number;
  households: number;
  amount: number;
};

export type ReceivablesDto = {
  asOf: string;
  overdueAmount: number;
  aging: AgingBucketDto[];
  dueNext30Count: number;
  dueNext30Amount: number;
  refundsPending: number;
  refundsPendingAmount: number;
};

/** A payment owed back to a vendor (REFUND_REQUIRED) or already paid back (REFUNDED). */
export type WardRefundDto = {
  transactionId: number;
  kind: 'FEE' | 'PENALTY';
  vendorName: string;
  vendorPhone: string | null;
  slotCode: string | null;
  label: string;
  provider: string;
  providerReference: string | null;
  amount: number;
  receivedAt: string;
  status: 'REFUND_REQUIRED' | 'REFUNDED';
  refundedAt: string | null;
};

/** A rental contract and how far its fee schedule has been paid. */
export type VendorContractFinanceDto = {
  contractId: number;
  slotCode: string;
  zoneName: string | null;
  wardName: string | null;
  address: string | null;
  startDate: string;
  endDate: string;
  contractStatus: string;
  totalAmount: number;
  paidAmount: number;
  outstandingAmount: number;
  instalmentCount: number;
  paidCount: number;
  overdueCount: number;
  nextDue: ScheduleItemDto | null;
};

export type ContractScheduleDto = {
  contract: VendorContractFinanceDto;
  items: ScheduleItemDto[];
};

export type FeeItemDetailDto = {
  contract: VendorContractFinanceDto;
  item: ScheduleItemDto;
};

export type FinanceCheckoutDto = {
  transactionId: number;
  purpose: string;
  referenceId: number;
  provider: string;
  amount: number;
  paymentUrl: string;
  /** Set for PAYOS: show this QR instead of redirecting to `paymentUrl`. */
  bankTransfer?: BankTransferDto | null;
};

function queryString(params: Record<string, string | undefined>): string {
  const pairs = Object.entries(params)
    .filter(([, value]) => value !== undefined && value !== '')
    .map(([key, value]) => `${key}=${encodeURIComponent(String(value))}`);
  return pairs.length ? `?${pairs.join('&')}` : '';
}

export const financeApi = {
  /** FinanceHome's top summary card. */
  summary: () => apiGet<FinanceSummaryDto>('/vendor/finance/summary'),

  /** FinanceHome's "Phí thuê ô" tab, optionally filtered by status. */
  fees: (status?: string) => apiGet<FeeItemDto[]>(`/vendor/finance/fees${queryString({ status })}`),

  /** FEE-01. */
  payFeeCheckout: (feeItemId: number, provider: PaymentProvider, idempotencyKey: string) =>
    apiPost<FinanceCheckoutDto>(
      `/vendor/finance/fees/${feeItemId}/checkout`,
      { provider },
      { headers: { 'Idempotency-Key': idempotencyKey } },
    ),

  /** FinanceHome's "Biên bản phạt" tab, optionally filtered by status. */
  penalties: (status?: string) =>
    apiGet<PenaltyListDto[]>(`/vendor/finance/penalties${queryString({ status })}`),

  /** The methods this fee can be paid with; PAYOS names the ward that would be paid. */
  feePaymentOptions: (feeItemId: number) =>
    apiGet<PaymentOptionsDto>(`/vendor/finance/fees/${feeItemId}/payment-options`),

  /**
   * FEE-04. Fines are paid to the State Treasury, not through StreetBiz: how to pay and the
   * receipt so far. Replaces the online penalty checkout (the server no longer has it).
   */
  penaltyTreasury: (penaltyId: number) =>
    apiGet<PenaltyTreasuryDto>(`/vendor/finance/penalties/${penaltyId}/treasury`),

  /** The receipt (a file from `uploadEvidenceFile`) for the ward to check; 409 while one is waiting. */
  submitPenaltyReceipt: (penaltyId: number, body: SubmitPenaltyReceiptBody) =>
    apiPost<PenaltyReceiptDto>(`/vendor/finance/penalties/${penaltyId}/receipts`, body),

  /** The VietQR of a payment still waiting for its payOS bank transfer (404 once settled). */
  bankTransfer: (transactionId: number) =>
    apiGet<BankTransferDto>(`/vendor/finance/payments/${transactionId}/bank-transfer`),

  /**
   * Development-only stand-in for a real signed callback (mirrors Commerce's
   * `POST /orders/{id}/payment/sandbox-confirm`). 404s outside Development or
   * when `Payments:SandboxEnabled` is off, so a production build never calls it.
   */
  sandboxConfirmPayment: (transactionId: number) =>
    apiPost<{ outcome: string; callbackEventId: number | null }>(
      `/vendor/finance/payments/${transactionId}/sandbox-confirm`,
    ),

  /** Back from MoMo: the backend asks MoMo for the real state and applies it. */
  syncPayment: (transactionId: number) =>
    apiPost<{ transactionId: number; status: 'PENDING' | 'SUCCESS' | 'FAILED' }>(
      `/vendor/finance/payments/${transactionId}/sync`,
    ),

  /** FEE-05: the caller's fee/penalty payment attempts, most recent first. */
  payments: () => apiGet<PaymentTransactionDto[]>('/vendor/finance/payments'),

  /** FEE-05: violations recorded against the caller, most recent first. */
  violations: () => apiGet<VendorViolationDto[]>('/vendor/finance/violations'),

  /** WARD-03: the penalty rates in force today in each ward the caller is registered in. */
  penaltySchedules: () => apiGet<VendorWardPenaltyScheduleDto[]>('/vendor/finance/penalty-schedules'),

  /** FEE-03: the caller's invoices, most recent first. */
  invoices: () => apiGet<InvoiceDto[]>('/vendor/finance/invoices'),

  /** FEE-03: one invoice's full detail. */
  invoice: (invoiceId: number) => apiGet<InvoiceDetailDto>(`/vendor/finance/invoices/${invoiceId}`),

  /** FEE-03: the payment receipt as a PDF (fetched with the bearer token, not linked). */
  invoicePdf: (invoiceId: number) => apiGetBlob(`/vendor/finance/invoices/${invoiceId}/pdf`),

  /** Every contract with a fee schedule and how far it has been paid. */
  contracts: () => apiGet<VendorContractFinanceDto[]>('/vendor/finance/contracts'),

  /** One contract's schedule, instalment by instalment. */
  contractSchedule: (contractId: number) =>
    apiGet<ContractScheduleDto>(`/vendor/finance/contracts/${contractId}/schedule`),

  /** FEE-01: one instalment and its contract, before and after paying it. */
  feeItem: (feeItemId: number) => apiGet<FeeItemDetailDto>(`/vendor/finance/fees/${feeItemId}`),

  /** A year's receipts and instalments as an .xlsx statement. */
  statementXlsx: (year?: number) =>
    apiGetBlob(`/vendor/finance/statement${queryString({ year: year ? String(year) : undefined })}`),
};

/** WARD-14 collections. */
export type WardDebtorDto = {
  contractId: number;
  vendorName: string;
  vendorPhone: string | null;
  businessName: string | null;
  slotCode: string;
  zoneName: string;
  overdueCount: number;
  overdueAmount: number;
  upcomingAmount: number;
  oldestDueDate: string;
  daysOverdue: number;
  lastRemindedAt: string | null;
  remindedToday: boolean;
};

export type ZoneCollectionDto = {
  zoneId: number;
  zoneName: string;
  slotCount: number;
  rentedSlots: number;
  feeCollected: number;
  outstanding: number;
};

/** How punctually the fees falling due in a period were paid. `onTimeRate` is null when nothing fell due. */
export type CollectionPerformanceDto = {
  from: string;
  to: string;
  feeDue: number;
  dueCount: number;
  dueCollected: number;
  paidOnTimeCount: number;
  paidLateCount: number;
  unpaidCount: number;
  onTimeRate: number | null;
  byZone: ZoneCollectionDto[];
};

export type MonthlyCollectionDto = {
  year: number;
  month: number;
  feeCollected: number;
  penaltyCollected: number;
  feeDue: number;
  feeDuePaidOnTime: number;
};

/** WARD-14. */
export type RecentViolationDto = {
  violationId: number;
  violationType: string;
  violationLabel: string;
  vendorName: string | null;
  slotCode: string | null;
  penaltyAmount: number | null;
  penaltyStatus: string | null;
  recordedAt: string;
};

export type CollectionReportDto = {
  from: string;
  to: string;
  feeCollected: number;
  feePending: number;
  feeOverdue: number;
  penaltyCollected: number;
  penaltyPending: number;
  invoiceCount: number;
  recentViolations: RecentViolationDto[];
};

/** WARD-15. */
export type WardDashboardDto = {
  slotTotal: number;
  slotRented: number;
  occupancyPercent: number;
  pendingRegistrations: number;
  pendingApplications: number;
  activeContracts: number;
  revenueCollected: number;
  outstandingDebt: number;
  openViolations: number;
  /** WARD-19: citizen reports still pending, and those past their due time (absent from an older server). */
  openReports?: number;
  overdueReports?: number;
  avgResolutionHours30d?: number | null;
};

/** AIC-08: one sentence of the period's report, with how it should be read. */
export type ReportSummaryPoint = {
  tone: 'POSITIVE' | 'NEUTRAL' | 'ATTENTION';
  topic: 'COLLECTION' | 'TIMELINESS' | 'DEBT' | 'VIOLATIONS' | 'OCCUPANCY' | 'WORKLOAD';
  text: string;
};

/** AIC-08: the WARD-14/15 numbers written out. Every figure is copied from the report rows. */
export type ReportSummaryDto = {
  from: string;
  to: string;
  headline: string;
  points: ReportSummaryPoint[];
  basis: string;
};

/**
 * One receipt in the ward's "lịch sử thu": who paid what, when, how, and the reference to check it
 * against (`PAYOS-{orderCode}` in payOS's own list, the Treasury receipt number, the officer's note).
 * `paymentStatus` is SUCCESS, or REFUND_REQUIRED / REFUNDED once the money is owed back.
 */
export type WardReceiptDto = {
  invoiceId: number;
  invoiceNumber: string;
  issuedAt: string;
  kind: 'FEE' | 'PENALTY';
  payerName: string | null;
  payerPhone: string | null;
  slotCode: string | null;
  description: string;
  amount: number;
  provider: string | null;
  providerReference: string | null;
  paymentStatus: 'SUCCESS' | 'REFUND_REQUIRED' | 'REFUNDED' | null;
};

/** The receipts of a period, newest first, with the period the server actually used. */
export type WardReceiptListDto = { from: string; to: string; items: WardReceiptDto[] };

export const wardReportApi = {
  /** WARD-14. Defaults (no `from`/`to`) mirror the backend's own default: the 1st of the current month through today. */
  collectionReport: (from?: string, to?: string) =>
    apiGet<CollectionReportDto>(`/ward/reports/collection${queryString({ from, to })}`),

  /** WARD-14 as an .xlsx workbook: the same totals plus the receipts behind them. */
  collectionReportXlsx: (from?: string, to?: string) =>
    apiGetBlob(`/ward/reports/collection/export${queryString({ from, to })}`),

  /**
   * The month's sidewalk fees as the "bảng kê" to pay into the State budget (TT 74/2022/TT-BTC):
   * fee and deposit apart, by payment method, with signature lines. Fines are not in it. Opened
   * on the phone through `shareProtectedFile(remittanceExportPath(...))`.
   */
  remittanceExportPath: (year: number, month: number) =>
    `/ward/reports/remittance/export${queryString({ year: String(year), month: String(month) })}`,

  /** "Lịch sử thu": every receipt of the ward in the period (default: this month), newest first. */
  receipts: (from?: string, to?: string) =>
    apiGet<WardReceiptListDto>(`/ward/reports/receipts${queryString({ from, to })}`),

  /** One receipt of the ward as the household's PDF, for `shareProtectedFile`. */
  receiptPdfPath: (invoiceId: number) => `/ward/reports/receipts/${invoiceId}/pdf`,

  /** WARD-15. */
  dashboard: () => apiGet<WardDashboardDto>('/ward/dashboard'),

  /** AIC-08. Same default period as `collectionReport`. */
  summary: (from?: string, to?: string) =>
    apiGet<ReportSummaryDto>(`/ward/reports/summary${queryString({ from, to })}`),
  /** Households with overdue rental fees, most overdue first. */
  debtors: () => apiGet<WardDebtorDto[]>('/ward/reports/debtors'),

  /** In-app reminder to one household; the server allows one per contract per day (409 after). */
  remindDebtor: (contractId: number) =>
    apiPost<{ contractId: number; remindedAt: string }>(`/ward/reports/debtors/${contractId}/remind`),

  /** On-time rate for fees falling due in the period, and figures by zone. */
  performance: (from?: string, to?: string) =>
    apiGet<CollectionPerformanceDto>(`/ward/reports/performance${queryString({ from, to })}`),

  /** Overdue fees by age, fees due in the next 30 days, and payments owed back. */
  receivables: () => apiGet<ReceivablesDto>('/ward/reports/receivables'),

  /** Payments received twice: owed back to the vendor first, then those already refunded. */
  refunds: () => apiGet<WardRefundDto[]>('/ward/reports/refunds'),

  /** The ward records that it paid a REFUND_REQUIRED payment back. */
  markRefunded: (transactionId: number, note?: string) =>
    apiPost<WardRefundDto>(`/ward/reports/refunds/${transactionId}/mark-refunded`, { note: note ?? null }),

  /** Collections month by month. */
  trend: (months = 6) =>
    apiGet<MonthlyCollectionDto[]>(`/ward/reports/trend${queryString({ months: String(months) })}`),
};
