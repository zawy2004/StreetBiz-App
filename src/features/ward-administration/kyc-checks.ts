import type { WardKycCheck } from './ward-api';

export const KYC_CHECK_TITLE: Record<WardKycCheck['checkType'], string> = {
  ID_CARD_OCR: 'Đọc thông tin CCCD',
  LIVENESS: 'Kiểm tra người thật',
  FACE_MATCH: 'Khớp khuôn mặt (kết quả cũ)',
};

/**
 * The line under a server eKYC check. Liveness shows VNPT's verdict alone: its stored
 * liveness_prob is high on failures too, so it is no score.
 */
export function kycCheckFigures(k: WardKycCheck): string {
  if (k.checkType === 'LIVENESS') return k.isMatch === true ? 'Người thật' : 'Nghi giả mạo';
  if (k.checkType === 'FACE_MATCH') return `${k.isMatch ? 'Khớp' : 'Chưa khớp'}, giống ${k.similarityPercent ?? 0}% (ngưỡng 80%)`;
  return k.confidencePercent != null ? `Tin cậy ${k.confidencePercent}%` : '';
}
