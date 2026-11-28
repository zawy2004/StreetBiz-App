import { useCallback, useEffect, useRef, useState } from 'react';

import { useBankTransferPolling } from '@/components/payment/BankTransferPanel';
import { financeApi, type BankTransferDto } from '@/core/api';

export type FinanceBankTransfer = { transactionId: number; details: BankTransferDto };

/**
 * The transfer each payment screen is waiting on, for as long as the app runs: leaving the screen
 * (to open the banking app, say) and coming back shows the same VietQR instead of a new one.
 */
const waiting = new Map<string, number>();

export const CLOSED_TRANSFER_MESSAGE =
  'Khoản chuyển khoản này đã bị đóng vì quá lâu chưa nhận được tiền. Nếu bạn đã chuyển, tiền vẫn được ghi nhận khi về; nếu chưa, hãy thanh toán lại.';

/**
 * A payOS bank transfer for a fee: shows its VietQR until the server reports the money in
 * (`onPaid`), checking every few seconds and when the app comes back to the front. A FAILED
 * answer closes it with an explanation; a failed check is not a failed payment.
 */
export function useFinanceBankTransfer(key: string, onPaid: () => void) {
  const [transfer, setTransfer] = useState<FinanceBankTransfer | null>(null);
  const [checking, setChecking] = useState(false);
  const [closedMessage, setClosedMessage] = useState<string | null>(null);
  const inFlight = useRef(false);
  const onPaidRef = useRef(onPaid);
  useEffect(() => {
    onPaidRef.current = onPaid;
  });

  // Back on this screen while a transfer was waiting: show its QR again, unless it is settled.
  useEffect(() => {
    const transactionId = waiting.get(key);
    if (!transactionId) return;
    let cancelled = false;
    financeApi
      .bankTransfer(transactionId)
      .then((details) => {
        if (!cancelled && details) setTransfer({ transactionId, details });
      })
      .catch(() => waiting.delete(key));
    return () => {
      cancelled = true;
    };
  }, [key]);

  const start = useCallback(
    (transactionId: number, details: BankTransferDto) => {
      waiting.set(key, transactionId);
      setClosedMessage(null);
      setTransfer({ transactionId, details });
    },
    [key],
  );

  const cancel = useCallback(() => {
    waiting.delete(key);
    setTransfer(null);
  }, [key]);

  const check = useCallback(async () => {
    if (!transfer || inFlight.current) return;
    inFlight.current = true;
    setChecking(true);
    try {
      const result = await financeApi.syncPayment(transfer.transactionId);
      if (result.status === 'SUCCESS') {
        waiting.delete(key);
        setTransfer(null);
        onPaidRef.current();
      } else if (result.status === 'FAILED') {
        waiting.delete(key);
        setTransfer(null);
        setClosedMessage(CLOSED_TRANSFER_MESSAGE);
      }
    } catch {
      // The next tick asks again.
    } finally {
      inFlight.current = false;
      setChecking(false);
    }
  }, [transfer, key]);

  useBankTransferPolling(transfer !== null, () => void check());

  return { transfer, checking, closedMessage, start, cancel, check };
}
