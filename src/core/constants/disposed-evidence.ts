/**
 * BR-47 / PRI-06: once registration evidence passes its retention date the server deletes the
 * file and leaves this marker in `fileUrl` (EvidenceFiles.DisposedUrl), so the row keeps its type
 * and dates for the audit trail. It is not a URL: never download or open it.
 */
export const DISPOSED_EVIDENCE_URL = 'disposed:retention-expired';

export function isDisposedEvidence(fileUrl: string | null | undefined): boolean {
  return fileUrl?.trim() === DISPOSED_EVIDENCE_URL;
}

export const DISPOSED_EVIDENCE_LABEL = 'Đã huỷ theo hạn lưu trữ';
export const DISPOSED_EVIDENCE_HINT =
  'Tệp đã được xoá khi hết thời hạn lưu trữ giấy tờ cá nhân. Hồ sơ vẫn giữ loại giấy tờ và ngày nộp.';
