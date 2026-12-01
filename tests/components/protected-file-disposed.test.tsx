import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react-native';

import { ProtectedFileTile } from '@/components/common/ProtectedFile';
import { DISPOSED_EVIDENCE_URL } from '@/core/constants/disposed-evidence';

const mockDownload = jest.fn();
jest.mock('@/core/api', () => ({
  downloadToCache: (...args: unknown[]) => mockDownload(...args),
  errorMessage: (e: unknown) => String(e),
}));

/**
 * BR-47 / PRI-06: the retention sweep deletes expired CCCD photos and leaves a marker in
 * `fileUrl`. The tile must say so in words and never try to download the marker.
 */
it('labels evidence disposed under the retention rule and never downloads it', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });

  await render(
    <QueryClientProvider client={client}>
      <ProtectedFileTile fileUrl={DISPOSED_EVIDENCE_URL} label="CCCD mặt trước" />
    </QueryClientProvider>,
  );

  expect(screen.getByText('Đã huỷ theo hạn lưu trữ')).toBeTruthy();
  expect(screen.getByText('CCCD mặt trước')).toBeTruthy();
  expect(mockDownload).not.toHaveBeenCalled();
  client.clear();
});
