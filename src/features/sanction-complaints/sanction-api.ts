import { apiGet, apiPost } from '@/core/api';

// The household's side of a sanction decision: complaints (Luật Khiếu nại 2011, sửa đổi 2025), the
// State Treasury refund of a fine a changed decision no longer owes, and the notice and decision of a
// slot revocation it explains against. Mirrors StreetBiz-BE Features/SanctionComplaints and the web's
// sanction-api. Calendar days come as "yyyy-MM-dd"; instants as ISO strings.

export type ComplaintTargetType = 'PENALTY' | 'REVOCATION';
export type ComplaintStatus = 'SUBMITTED' | 'ACCEPTED' | 'NOT_ACCEPTED' | 'WITHDRAWN' | 'RESOLVED';
/** What the household asks for. */
export type RequestedOutcome = 'ANNUL' | 'AMEND';
/** What the resolution decision did (Điều 31). */
export type ComplaintDecision = 'UPHELD' | 'AMENDED' | 'ANNULLED';
export type RefundStatus = 'AWAITING_ACCOUNT' | 'AWAITING_ORDER' | 'ORDER_SENT' | 'REFUNDED' | 'CONFIRMED' | 'DISPUTED';
export type RevocationKind = 'VIOLATION' | 'PUBLIC_INTEREST' | 'FORCE_MAJEURE';
export type RevocationStatus = 'NOTICED' | 'DECIDED' | 'WITHDRAWN' | 'ANNULLED';
/** DIRECT: 2 working days to explain in person; WRITTEN: 5 working days in writing. */
export type ExplanationMethod = 'DIRECT' | 'WRITTEN';
export type ComplaintDocumentKind = 'application' | 'acceptance' | 'resolution';
export type RevocationDocumentKind = 'notice' | 'decision';

/** A decision the household may complain about, with the last day to do it (Điều 9: 90 days). */
export type ComplaintTarget = {
  targetType: ComplaintTargetType;
  targetId: number;
  title: string;
  decisionNumber: string | null;
  decisionDate: string;
  amount: number | null;
  status: string;
  lastDayToComplain: string;
  canComplain: boolean;
  blockedReason: string | null;
  openComplaintId: number | null;
};

export type PenaltyRefund = {
  refundId: number;
  penaltyId: number;
  complaintId: number | null;
  penaltyDecisionNumber: string | null;
  /** The decision (complaint resolution or correction) the refund rests on. */
  basisDecisionNumber: string;
  basisDecidedAt: string;
  fineAmount: number;
  lateAmount: number;
  total: number;
  status: RefundStatus;
  statusLabel: string;
  accountHolder: string | null;
  accountNumber: string | null;
  bankName: string | null;
  accountSubmittedAt: string | null;
  orderDueOn: string | null;
  orderNumber: string | null;
  orderIssuedOn: string | null;
  treasuryReference: string | null;
  treasuryRefundedOn: string | null;
  vendorConfirmedAt: string | null;
  disputedAt: string | null;
  disputeNote: string | null;
  createdAt: string;
  vendorName: string | null;
  orderOverdue: boolean;
  nextStep: string;
};

export type Complaint = {
  complaintId: number;
  targetType: ComplaintTargetType;
  penaltyId: number | null;
  revocationId: number | null;
  violationId: number | null;
  targetTitle: string;
  targetDecisionNumber: string | null;
  targetAmount: number | null;
  decisionDate: string;
  status: ComplaintStatus;
  content: string;
  requestedOutcome: RequestedOutcome;
  requestedAmount: number | null;
  attachments: string[];
  submittedAt: string;
  acceptanceDueOn: string;
  acceptedAt: string | null;
  acceptanceNote: string | null;
  isComplex: boolean;
  resolutionDueOn: string | null;
  dialogueAt: string | null;
  dialogueMinutes: string | null;
  executionSuspendedAt: string | null;
  suspensionDecisionNumber: string | null;
  outcome: ComplaintDecision | null;
  resolutionDecisionNumber: string | null;
  resolutionSummary: string | null;
  amendedAmount: number | null;
  resolvedAt: string | null;
  resolverName: string | null;
  resolverTitle: string | null;
  withdrawnAt: string | null;
  vendorName: string | null;
  slotCode: string | null;
  currentDueOn: string | null;
  daysLeft: number | null;
  overdue: boolean;
  nextStep: string;
  refund: PenaltyRefund | null;
};

/** The money of a revocation: frozen in the decision, or as it would be if decided today. */
export type RevocationSettlement = {
  unusedDays: number;
  rentRefund: number;
  depositPaid: number;
  outstandingFees: number;
  depositRefundEstimate: number;
  depositRefundDueOn: string | null;
  frozen: boolean;
  notes: string[];
};

export type Revocation = {
  revocationId: number;
  contractId: number;
  permitId: number;
  slotCode: string | null;
  vendorName: string | null;
  kind: RevocationKind;
  kindLabel: string;
  grounds: string;
  legalBasis: string;
  basedOnThreshold: boolean;
  status: RevocationStatus;
  noticedAt: string;
  explanationMethod: ExplanationMethod;
  explanationDueOn: string;
  explanationText: string | null;
  explainedAt: string | null;
  decisionNumber: string | null;
  decidedAt: string | null;
  signerName: string | null;
  signerTitle: string | null;
  decisionReasoning: string | null;
  effectiveOn: string | null;
  handoverDueOn: string | null;
  urgentReason: string | null;
  settlement: RevocationSettlement;
  rentRefundedAt: string | null;
  rentRefundReference: string | null;
  closedAt: string | null;
  closeReason: string | null;
  restored: boolean | null;
  depositRefunded: boolean;
  decideBlockedReason: string | null;
  openComplaintId: number | null;
  nextStep: string;
};

export type SanctionActionResult = { message: string; id?: number | null };

export type FileComplaintRequest = {
  targetType: ComplaintTargetType;
  targetId: number;
  content: string;
  requestedOutcome: RequestedOutcome;
  requestedAmount: number | null;
  attachmentUrls: string[];
  declaration: boolean;
};

/** Server limits (SanctionComplaintUseCases.ComplaintRules), checked here first. */
export const SANCTION_LIMITS = { content: 2000, note: 1000, attachments: 5, refundNote: 500 } as const;

export const vendorSanctionApi = {
  /** The fines and revocation decisions the household can still complain about. */
  targets: () => apiGet<ComplaintTarget[]>('/vendor/sanction-complaints/targets'),
  complaints: () => apiGet<Complaint[]>('/vendor/sanction-complaints'),
  complaint: (id: number) => apiGet<Complaint>(`/vendor/sanction-complaints/${id}`),
  file: (body: FileComplaintRequest) => apiPost<SanctionActionResult>('/vendor/sanction-complaints', body),
  withdraw: (id: number, reason: string | null) =>
    apiPost<SanctionActionResult>(`/vendor/sanction-complaints/${id}/withdraw`, { reason }),

  refunds: () => apiGet<PenaltyRefund[]>('/vendor/penalty-refunds'),
  /** The household's own account the Treasury refunds into, given once. */
  submitRefundAccount: (id: number, body: { accountHolder: string; accountNumber: string; bankName: string }) =>
    apiPost<SanctionActionResult>(`/vendor/penalty-refunds/${id}/account`, body),
  confirmRefund: (id: number) => apiPost<SanctionActionResult>(`/vendor/penalty-refunds/${id}/confirm`),
  disputeRefund: (id: number, note: string) =>
    apiPost<SanctionActionResult>(`/vendor/penalty-refunds/${id}/dispute`, { note }),

  revocations: () => apiGet<Revocation[]>('/vendor/revocations'),
  explain: (id: number, text: string) =>
    apiPost<SanctionActionResult>(`/vendor/revocations/${id}/explanation`, { text }),
};

/** The .docx of a complaint or a revocation, opened with the phone's viewer (shareProtectedFile). */
export const complaintDocumentPath = (id: number, kind: ComplaintDocumentKind) =>
  `/vendor/sanction-complaints/${id}/documents/${kind}`;
export const revocationDocumentPath = (id: number, kind: RevocationDocumentKind) =>
  `/vendor/revocations/${id}/documents/${kind}`;

export const sanctionKeys = {
  targets: ['vendor', 'complaint-targets'] as const,
  complaints: ['vendor', 'sanction-complaints'] as const,
  complaint: (id: number) => ['vendor', 'sanction-complaint', id] as const,
  refunds: ['vendor', 'penalty-refunds'] as const,
  revocations: ['vendor', 'revocations'] as const,
};
