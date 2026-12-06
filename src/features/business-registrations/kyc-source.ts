/**
 * The eKYC answers start their summary with the source that really produced them: "[AI - VNPT
 * eKYC]", "[AI - Gemini Vision]" or "[Hệ thống, không dùng AI]" when no provider could answer.
 * Titles take the label from here rather than naming a provider, which would be wrong whenever
 * Gemini read the card or nothing did.
 */
export type KycSource = {
  /** What goes in the title's brackets. */
  label: string;
  /** The summary without its leading "[...]" tag, so the tag is not shown twice. */
  text: string;
};

const TAG = /^\s*\[([^\]]+)\]\s*/;
const SYSTEM_LABEL = 'Hệ thống, không dùng AI';
const LEGACY_SYSTEM_TAG = 'Hệ thống — chưa xác minh bằng AI';

export function kycSource(summary: string, isAiGenerated: boolean): KycSource {
  const match = TAG.exec(summary);
  if (match) {
    const label = match[1]!.trim();
    // The backend still tags rule-based answers with its older wording.
    return { label: label === LEGACY_SYSTEM_TAG ? SYSTEM_LABEL : label, text: summary.slice(match[0].length) };
  }
  return { label: isAiGenerated ? 'AI' : SYSTEM_LABEL, text: summary };
}
