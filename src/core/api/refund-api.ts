import { apiGet, apiPost } from './client';

/**
 * Refunds of orders paid by payOS straight into the stall's own account: the stall transfers the
 * money back itself within three days and records it; the customer then confirms it arrived or
 * says it did not, which reopens the refund. Wallet (MOMO/ZALOPAY) refunds are the gateway's.
 */
export type OrderRefundStatus = 'PENDING' | 'SUCCESS' | 'FAILED';

export type RefundPayer = { bankName: string | null; accountNumber: string | null; accountName: string | null };

export type OrderRefund = {
  refundId: number;
  orderId: number;
  orderCode: string;
  storefrontId: number;
  storefrontName: string;
  customerName: string;
  amount: number;
  reason: string;
  provider: string;
  status: OrderRefundStatus;
  requestedAt: string;
  dueAt: string;
  overdue: boolean;
  completedAt: string | null;
  reference: string | null;
  proofUrl: string | null;
  customerConfirmedAt: string | null;
  disputedAt: string | null;
  disputeNote: string | null;
  /** The transfer description the customer paid with, to find the payment in a bank statement. */
  paymentCode: string | null;
  payer: RefundPayer | null;
  canComplete: boolean;
  canAnswer: boolean;
  answerDeadline: string | null;
};

export type OrderRefundList = { pendingCount: number; overdueCount: number; items: OrderRefund[] };

export type CompleteRefundBody = { reference: string; proofUrl: string | null; note: string | null };

export const REFUND_REASON_LABEL: Record<string, string> = {
  ORDER_REJECTED: 'Quán từ chối đơn',
  ORDER_CANCELLED: 'Khách huỷ đơn đã trả',
  COMPLAINT_RESOLVED: 'Khiếu nại được chấp nhận',
};

export const refundApi = {
  listForVendor: (status?: OrderRefundStatus) =>
    apiGet<OrderRefundList>(`/vendor/order-refunds${status ? `?status=${status}` : ''}`),
  complete: (refundId: number, body: CompleteRefundBody) =>
    apiPost<OrderRefund>(`/vendor/order-refunds/${refundId}/complete`, body),
  forOrder: (orderId: number | string) => apiGet<OrderRefund>(`/orders/${orderId}/refund`),
  answer: (orderId: number | string, received: boolean, note: string | null) =>
    apiPost<OrderRefund>(`/orders/${orderId}/refund/answer`, { received, note }),
};
