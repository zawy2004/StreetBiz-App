import { apiPost } from './client';

/**
 * REG-02 eKYC (mirrors StreetBiz-BE `VendorKycController`).
 *
 * Both calls spend real VNPT eKYC requests and are rate limited to 10/minute per account, so the
 * UI must only fire them on an explicit user action — never on render or on every keystroke.
 */

/** Fields read off the card. Everything is a suggestion the applicant may correct (BR-41). */
export type KycIdCardExtraction = {
  idNumber: string | null;
  fullName: string | null;
  /** ISO date (yyyy-MM-dd) or null when OCR could not read it. */
  dateOfBirth: string | null;
  gender: 'MALE' | 'FEMALE' | 'OTHER' | null;
  nationality: string | null;
  /** Back side only. */
  ethnicity: string | null;
  permanentAddress: string | null;
  /** Back side only. */
  idIssuedDate: string | null;
  /** Back side only. */
  idIssuedPlace: string | null;
  confidencePercent: number;
  needsManualVerification: boolean;
  warnings: string[];
  isAiGenerated: boolean;
  summary: string;
  /** Who read the card: "VNPT eKYC" or "Gemini Vision"; null when nothing did. */
  provider?: string | null;
};

/**
 * Passive liveness of one portrait: was it taken of a live person (not a photo of a photo or a
 * screen)? It does not compare the portrait with the card photo: the ward officer does that.
 */
export type KycLivenessResult = {
  isLive: boolean;
  /** VNPT's raw liveness_prob x 100, for the record. It is high on failures too, so it is not a
   * live-person score: show `isLive`, never this. Null when nothing was checked. */
  scorePercent: number | null;
  needsManualVerification: boolean;
  warnings: string[];
  /** False when VNPT did not answer: nothing was checked and nothing was recorded. */
  isAiGenerated: boolean;
  summary: string;
  provider: string | null;
};

/** OCR may try VNPT eKYC and then Gemini (the server stops at 45 s), so these calls get longer
 * than the client's 20 s default. */
const KYC_TIMEOUT_MS = 60_000;

export const vendorKycApi = {
  /**
   * Reads a CCCD. The back photo is optional but ngày cấp and nơi cấp (and dân tộc, on the old
   * CMND only -- chip CCCDs do not print it) are on the back, so leaving it out leaves them empty.
   */
  extractIdCard: (payload: {
    frontFileUrl: string;
    backFileUrl: string | null;
    biometricConsent: boolean;
  }) => apiPost<KycIdCardExtraction>('/vendor/kyc/id-card', payload, { timeout: KYC_TIMEOUT_MS }),

  /** Checks that the portrait, taken with the front camera, is of a live person (VNPT only). */
  checkLiveness: (payload: { selfieFileUrl: string; biometricConsent: boolean }) =>
    apiPost<KycLivenessResult>('/vendor/kyc/liveness', payload, { timeout: KYC_TIMEOUT_MS }),
};
