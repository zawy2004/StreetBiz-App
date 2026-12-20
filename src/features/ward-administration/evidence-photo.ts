import type { PickedFile } from '@/core/api/upload';
import { currentFix } from '@/features/buyer-discovery/geolocation';
import { pickFile } from '@/services/upload/pick-file';

/**
 * What the officer's phone declares about an evidence photo. It goes with the upload; the server
 * keeps it beside the hash of the bytes it received (EvidenceCaptures) and shows it in the record's
 * evidence chain. Only CAMERA photos taken by the recording officer count as verified evidence.
 */
export type EvidenceCapture = {
  captureMethod: 'CAMERA';
  latitude?: number;
  longitude?: number;
  accuracyMeters?: number;
  /** When the shutter was pressed, as the phone's clock says (ISO). */
  capturedAt: string;
};

export type EvidencePhoto = PickedFile & { capture: EvidenceCapture };

/**
 * A ward evidence photo, from the camera only: a sanction record rests on what the officer saw on
 * the spot, and a photo from the library could be from any day and anywhere. The position is fixed
 * right after the shot; without one (location off, no signal in 8 s) the photo still goes, and the
 * record says it has no position.
 */
export async function takeEvidencePhoto(): Promise<EvidencePhoto | null> {
  const file = await pickFile('camera');
  if (!file) return null;
  const capturedAt = new Date().toISOString();
  const fix = await currentFix();
  return { ...file, capture: { captureMethod: 'CAMERA', capturedAt, ...fix } };
}

/** The upload form fields for a capture (the multipart names UploadsController binds). */
export function captureFields(capture: EvidenceCapture): [string, string][] {
  const fields: [string, string][] = [['captureMethod', capture.captureMethod]];
  if (capture.latitude != null && capture.longitude != null) {
    fields.push(['latitude', String(capture.latitude)], ['longitude', String(capture.longitude)]);
    if (capture.accuracyMeters != null) fields.push(['accuracyMeters', String(Math.round(capture.accuracyMeters * 10) / 10)]);
  }
  fields.push(['capturedAt', capture.capturedAt]);
  return fields;
}
