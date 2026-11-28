import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { financeApi, type PaymentProvider, type SubmitPenaltyReceiptBody } from '@/core/api';

/** Same keys as the web, so the vendor screens share cache and invalidation. */
export const FINANCE_KEYS = {
  summary: ['finance', 'summary'] as const,
  fees: (status?: string) => ['finance', 'fees', status ?? 'ALL'] as const,
  penalties: (status?: string) => ['finance', 'penalties', status ?? 'ALL'] as const,
  payments: ['finance', 'payments'] as const,
  violations: ['finance', 'violations'] as const,
  penaltySchedules: ['finance', 'penalty-schedules'] as const,
  invoices: ['finance', 'invoices'] as const,
  invoice: (invoiceId: number) => ['finance', 'invoices', invoiceId] as const,
  treasury: (penaltyId: number) => ['finance', 'penalty-treasury', penaltyId] as const,
  feeOptions: (feeItemId: number) => ['payment-options', 'fee', feeItemId] as const,
};

function shape<T>(query: {
  data: T | undefined;
  isLoading: boolean;
  isError: boolean;
  error: unknown;
  refetch: () => unknown;
  isRefetching: boolean;
}) {
  return {
    isLoading: query.isLoading,
    isError: query.isError,
    error: query.error,
    refetch: query.refetch,
    isRefetching: query.isRefetching,
  };
}

/** FEE-05: what the vendor owes now. */
export function useFinanceSummary() {
  const query = useQuery({ queryKey: FINANCE_KEYS.summary, queryFn: financeApi.summary });
  return { summary: query.data, ...shape(query) };
}

/** FEE-01: instalments, optionally by status. */
export function useFeeItems(status?: string) {
  const query = useQuery({
    queryKey: FINANCE_KEYS.fees(status),
    queryFn: () => financeApi.fees(status),
  });
  return { feeItems: query.data ?? [], ...shape(query) };
}

/** FEE-04: penalty notices, optionally by status. */
export function usePenalties(status?: string) {
  const query = useQuery({
    queryKey: FINANCE_KEYS.penalties(status),
    queryFn: () => financeApi.penalties(status),
  });
  return { penalties: query.data ?? [], ...shape(query) };
}

/** FEE-02: payment transactions. */
export function usePaymentHistory() {
  const query = useQuery({ queryKey: FINANCE_KEYS.payments, queryFn: financeApi.payments });
  return { payments: query.data ?? [], ...shape(query) };
}

/** The vendor's own violation history. */
export function useVendorViolations() {
  const query = useQuery({ queryKey: FINANCE_KEYS.violations, queryFn: financeApi.violations });
  return { violations: query.data ?? [], ...shape(query) };
}

/** WARD-03: what each violation costs in the wards the vendor is registered in, in force today. */
export function usePenaltySchedules() {
  // Rates change rarely (a ward decision); no need to refetch on every visit.
  const query = useQuery({ queryKey: FINANCE_KEYS.penaltySchedules, queryFn: financeApi.penaltySchedules, staleTime: 10 * 60 * 1000 });
  return { wards: query.data ?? [], ...shape(query) };
}

/** FEE-03: the caller's invoices, most recent first. */
export function useInvoices() {
  const query = useQuery({ queryKey: FINANCE_KEYS.invoices, queryFn: financeApi.invoices });
  return { invoices: query.data ?? [], ...shape(query) };
}

/** FEE-03: one invoice's full detail. */
export function useInvoiceDetail(invoiceId: number) {
  const query = useQuery({
    queryKey: FINANCE_KEYS.invoice(invoiceId),
    queryFn: () => financeApi.invoice(invoiceId),
    enabled: Number.isFinite(invoiceId),
  });
  return { invoice: query.data, ...shape(query) };
}

/** FEE-01 checkout with the gateway (idempotency key per attempt, BR-37). */
export function usePayFeeCheckout() {
  return useMutation({
    mutationFn: ({
      feeItemId,
      provider,
      idempotencyKey,
    }: {
      feeItemId: number;
      provider: PaymentProvider;
      idempotencyKey: string;
    }) => financeApi.payFeeCheckout(feeItemId, provider, idempotencyKey),
  });
}

/** FEE-04: how to pay a fine into the State Treasury, and the receipt sent so far. */
export function usePenaltyTreasury(penaltyId: number) {
  return useQuery({
    queryKey: FINANCE_KEYS.treasury(penaltyId),
    queryFn: () => financeApi.penaltyTreasury(penaltyId),
    enabled: Number.isFinite(penaltyId),
  });
}

/** The household's Treasury receipt for the ward to check; every finance view re-reads afterwards. */
export function useSubmitPenaltyReceipt(penaltyId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: SubmitPenaltyReceiptBody) => financeApi.submitPenaltyReceipt(penaltyId, body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['finance'] }),
  });
}

/** FEE-01: which methods this instalment can be paid with (payOS only once the ward connected it). */
export function useFeePaymentOptions(feeItemId: number) {
  return useQuery({
    queryKey: FINANCE_KEYS.feeOptions(feeItemId),
    queryFn: () => financeApi.feePaymentOptions(feeItemId),
    enabled: Number.isFinite(feeItemId),
  });
}
