/** Điều 59 Luật XLVPHC: the written verification note, as the server bounds it. */
export const VERIFICATION_NOTE = { min: 30, max: 2000 } as const;

/**
 * What the record rests on (Điều 58, 59 Luật XLVPHC). A citizen's report is only a lead: a record
 * raised from one needs the officer's own QR scan at the slot (made after the report, with GPS,
 * within 12 hours) or a written verification naming each source checked. Returns the reason the
 * record cannot be sent yet, or null. The server checks the same again.
 */
export function basisProblem(input: {
  sourceReportId: number | undefined;
  scanId: number | undefined;
  verificationNote: string;
}): string | null {
  const note = input.verificationNote.trim();
  if (note && (note.length < VERIFICATION_NOTE.min || note.length > VERIFICATION_NOTE.max)) {
    return `Biên bản xác minh từ ${VERIFICATION_NOTE.min} đến ${VERIFICATION_NOTE.max} ký tự.`;
  }
  if (input.sourceReportId && !input.scanId && !note) {
    return 'Phản ánh của người dân chỉ là nguồn tin: quét mã QR của ô tại hiện trường hoặc ghi biên bản xác minh (Điều 59).';
  }
  return null;
}

/** The record form, carrying what a permit scan found, the scan itself (the record's basis) and the report it checks. */
export function recordHref(found: { contractId: number | null; slotId: number | null; vendorId: number | null; scanId?: number | null }, sourceReportId?: number) {
  const parts = (
    [
      ['contractId', found.contractId],
      ['slotId', found.slotId],
      ['vendorId', found.vendorId],
      ['scanId', found.scanId],
      ['sourceReportId', sourceReportId],
    ] as const
  )
    .filter(([, v]) => v != null && v > 0)
    .map(([k, v]) => `${k}=${v}`);
  return `/ward/patrol/violations/new${parts.length ? `?${parts.join('&')}` : ''}`;
}
