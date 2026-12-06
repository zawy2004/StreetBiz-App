import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { refundApi, type CompleteRefundBody } from '@/core/api/refund-api';
import { orderKeys } from './useOrders';

export const refundKeys = {
  vendor: ['orders', 'vendor', 'refunds'] as const,
  order: (orderId: number | string) => ['orders', 'customer', 'refund', String(orderId)] as const,
};

/** What the stall still owes customers; refreshed every minute while a screen shows it. */
export function useVendorRefunds(enabled = true) {
  return useQuery({
    queryKey: refundKeys.vendor,
    queryFn: () => refundApi.listForVendor(),
    enabled,
    refetchInterval: 60_000,
    retry: false,
  });
}

export function useCompleteRefund() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ refundId, body }: { refundId: number; body: CompleteRefundBody }) => refundApi.complete(refundId, body),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: refundKeys.vendor });
      void client.invalidateQueries({ queryKey: orderKeys.vendorLists });
    },
  });
}

export function useOrderRefund(orderId: number | string, enabled: boolean) {
  return useQuery({
    queryKey: refundKeys.order(orderId),
    queryFn: () => refundApi.forOrder(orderId),
    enabled,
    retry: false,
  });
}

export function useAnswerRefund(orderId: number | string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ received, note }: { received: boolean; note: string | null }) => refundApi.answer(orderId, received, note),
    onSuccess: (next) => {
      client.setQueryData(refundKeys.order(orderId), next);
      void client.invalidateQueries({ queryKey: orderKeys.customerDetail(orderId) });
    },
  });
}
