import { apiGet, apiPost, apiPut, apiUpload, type PenaltyReceiptDto, type TreasuryAccountDto } from '@/core/api';
import { appendFile, type PickedFile } from '@/core/api/upload';

// The ward's manual money handling. Mirrors StreetBiz-BE Features/WardFinance/WardFinance.cs.

export type OfflineMethod = 'CASH' | 'BANK_TRANSFER';

export type WardFinanceContractItem = {
  contractId: number;
  slotCode: string;
  zoneName: string;
  vendorName: string;
  vendorPhone: string | null;
  contractStatus: string;
  startDate: string;
  endDate: string;
  outstanding: number;
  overdueCount: number;
  unpaidPenalties: number;
  depositPaid: number;
  depositRefunded: boolean;
};

export type WardFeeItem = {
  feeItemId: number;
  ordinal: number;
  dueDate: string;
  amount: number;
  depositAmount: number;
  status: 'PENDING' | 'PAID' | 'OVERDUE' | 'CANCELLED';
  paidAt: string | null;
  originalAmount: number | null;
  adjustedAt: string | null;
  adjustmentReason: string | null;
  canEdit: boolean;
};

export type WardPenaltyItem = {
  penaltyId: number;
  violationId: number;
  violationType: string;
  amount: number;
  status: 'UNPAID' | 'PAID' | 'WARNED' | 'WAIVED' | 'CANCELLED';
  decisionNumber: string | null;
  createdAt: string;
  paidAt: string | null;
  waiverReason: string | null;
  /** Điều 73: the decision is carried out within 10 days (or the longer time it gives). */
  paymentDueDate?: string | null;
  /** The decision that reduced or waived the fine (Điều 77), and the amount before a reduction. */
  reliefDecisionNumber?: string | null;
  amountBeforeRelief?: number | null;
  treasuryAccountNumber?: string | null;
};

export type WardDepositRefund = {
  depositPaid: number;
  amount: number;
  deductionReason: string | null;
  method: OfflineMethod;
  reference: string | null;
  refundedAt: string;
};

export type WardFinanceContractDetail = {
  contractId: number;
  slotId: number;
  slotCode: string;
  zoneName: string;
  rentalMode: 'STANDARD' | 'EVENT';
  vendorName: string;
  vendorPhone: string | null;
  contractStatus: string;
  startDate: string;
  endDate: string;
  scheduleTotal: number;
  outstanding: number;
  items: WardFeeItem[];
  penalties: WardPenaltyItem[];
  depositPaid: number;
  depositRefund: WardDepositRefund | null;
  canRefundDeposit: boolean;
  refundBlockedReason: string | null;
  /** The slot's own manual price (monthly for STANDARD, daily for EVENT); null = the zone's. */
  slotPriceOverride: number | null;
  zonePrice: number;
};

export type WardFinanceResult = { message: string };

/** A Treasury receipt a household sent for a fine of this ward (the fine is paid to the Treasury, not through StreetBiz). */
export type WardPenaltyReceipt = {
  receipt: PenaltyReceiptDto;
  vendorName: string | null;
  amount: number;
  decisionNumber: string | null;
  violationLabel: string;
  slotCode: string | null;
  penaltyStatus: string;
  reviewedByName: string | null;
  dueDate?: string | null;
  /** Days the household paid after the due date, and 0,05% of the fine for each (Điều 78). */
  daysLate?: number;
  lateAmount?: number;
};

/** What importing a Treasury statement found for one line (the Treasury's own list of collected fines). */
export type TreasuryMatchResult = 'RECEIPT_ACCEPTED' | 'RECEIPT_CONFIRMED' | 'PAID_WITHOUT_RECEIPT' | 'ALREADY_CHECKED' | 'AMOUNT_MISMATCH' | 'NOT_FOUND';

export type TreasuryLine = {
  lineNo: number;
  paidOn: string | null;
  reference: string | null;
  decisionNumber: string | null;
  amount: number;
  payerName: string | null;
  result: TreasuryMatchResult;
  penaltyId: number | null;
  receiptId: number | null;
  vendorName: string | null;
  note: string | null;
};

export type TreasuryImportSummary = {
  importId: number;
  lineCount: number;
  acceptedCount: number;
  confirmedCount: number;
  paidWithoutReceiptCount: number;
  unmatchedCount: number;
  lines: TreasuryLine[];
};

export type TreasuryImportRow = {
  importId: number;
  fileName: string;
  periodFrom: string | null;
  periodTo: string | null;
  lineCount: number;
  matchedCount: number;
  importedByName: string | null;
  importedAt: string;
};

export type TreasuryImports = { uncheckedAcceptedCount: number; imports: TreasuryImportRow[] };

export type WardTreasuryAccount = TreasuryAccountDto & { canEdit: boolean };

/** The Excel template of a Treasury statement, for `shareProtectedFile`. */
export const TREASURY_TEMPLATE_PATH = '/ward/finance/treasury-statements/template';

export const wardFinanceApi = {
  /** Receipts of this ward's fines, the ones waiting first. */
  penaltyReceipts: (status?: PenaltyReceiptDto['status']) =>
    apiGet<WardPenaltyReceipt[]>(`/ward/finance/penalty-receipts${status ? `?status=${status}` : ''}`),
  /** The officer checked the receipt against the Treasury: the fine is paid, and its invoice is issued. */
  acceptPenaltyReceipt: (receiptId: number, note: string | null) =>
    apiPost<WardFinanceResult>(`/ward/finance/penalty-receipts/${receiptId}/accept`, { note }),
  rejectPenaltyReceipt: (receiptId: number, reason: string) =>
    apiPost<WardFinanceResult>(`/ward/finance/penalty-receipts/${receiptId}/reject`, { reason }),
  /**
   * Điều 18 Luật XLVPHC: the person who imposed a fine annuls it, or amends it to a lower amount, by
   * a numbered decision (sanction authority only; a decision under complaint is changed by resolving
   * the complaint). Money already paid comes back from the State Treasury through a refund the
   * household gives its account for: StreetBiz never holds it.
   */
  correctPenalty: (
    penaltyId: number,
    body: { change: 'ANNUL' | 'AMEND'; newAmount: number | null; decisionNumber: string; reason: string },
  ) => apiPost<WardFinanceResult>(`/ward/finance/penalties/${penaltyId}/correct`, body),
  listContracts: () => apiGet<WardFinanceContractItem[]>('/ward/finance/contracts'),
  getContract: (contractId: number) =>
    apiGet<WardFinanceContractDetail>(`/ward/finance/contracts/${contractId}`),
  adjustFeeItem: (
    feeItemId: number,
    body: { newAmount: number | null; newDueDate: string | null; reason: string },
  ) => apiPost<WardFinanceResult>(`/ward/finance/fee-items/${feeItemId}/adjust`, body),
  waiveFeeItem: (feeItemId: number, reason: string) =>
    apiPost<WardFinanceResult>(`/ward/finance/fee-items/${feeItemId}/waive`, { reason }),
  /** Điều 77: waives a fine by a decision of the person who imposed it (sanction authority only). */
  waivePenalty: (penaltyId: number, reason: string, decisionNumber: string) =>
    apiPost<WardFinanceResult>(`/ward/finance/penalties/${penaltyId}/waive`, { reason, decisionNumber }),
  /** Điều 77: reduces a fine by a decision of the person who imposed it (sanction authority only). */
  reducePenalty: (penaltyId: number, newAmount: number, decisionNumber: string, reason: string) =>
    apiPost<WardFinanceResult>(`/ward/finance/penalties/${penaltyId}/reduce`, { newAmount, decisionNumber, reason }),
  /** The State Treasury account the ward's sanction decisions name. */
  treasuryAccount: () => apiGet<WardTreasuryAccount>('/ward/finance/treasury-account'),
  saveTreasuryAccount: (body: { accountNumber: string; accountName: string; bankName: string | null }) =>
    apiPut<WardTreasuryAccount>('/ward/finance/treasury-account', body),
  treasuryStatements: () => apiGet<TreasuryImports>('/ward/finance/treasury-statements'),
  treasuryStatement: (importId: number) => apiGet<TreasuryLine[]>(`/ward/finance/treasury-statements/${importId}`),
  /** The Treasury's statement of collected fines (.xlsx), matched to the ward's fines. */
  importTreasuryStatement: (file: PickedFile) => {
    const form = new FormData();
    appendFile(form, file);
    return apiUpload<TreasuryImportSummary>('/ward/finance/treasury-statements', form);
  },
  /** A fee the ward took itself. A fine is paid into the State Treasury, never at the ward. */
  recordOfflinePayment: (body: {
    target: 'FEE';
    targetId: number;
    method: OfflineMethod;
    reference: string;
    note: string | null;
  }) => apiPost<WardFinanceResult>('/ward/finance/offline-payments', body),
  setSlotPrice: (slotId: number, priceOverride: number | null, reason: string) =>
    apiPut<WardFinanceResult>(`/ward/finance/slots/${slotId}/price`, { priceOverride, reason }),
  refundDeposit: (
    contractId: number,
    body: {
      amount: number;
      method: OfflineMethod;
      reference: string | null;
      deductionReason: string | null;
    },
  ) => apiPost<WardFinanceResult>(`/ward/finance/contracts/${contractId}/deposit-refund`, body),
};
