import {
  ENTRY_ROUTE,
  EVIDENCE_TYPE,
  REGISTRATION_FORM,
  vendorRegistrationApi,
  type ApiRegistration,
  type RegistrationPayload,
} from '@/core/api';
import { evidenceSlot, parseVndAmount, useNewRegistrationStore } from './new-registration-store';

/**
 * REG-01/02/04 submission against StreetBiz-BE, in four resumable steps:
 *
 * 1. upload every picked file (nothing is created if a file is rejected);
 * 2. create the registration — or update it when editing (REG-04);
 * 3. attach each uploaded file as evidence;
 * 4. file it with the ward if it is still a draft (POST {id}/submit).
 *
 * Progress is written back to the wizard store as it happens, so if step 2, 3 or 4
 * fails, pressing submit again skips what already succeeded. Without that a
 * retry would create a second application and hit BR-09.
 */
export async function submitRegistrationDraft(): Promise<ApiRegistration> {
  const store = useNewRegistrationStore.getState;

  for (const item of store().evidence) {
    if (item.uploadedUrl || !item.file) continue;
    const uploaded = await vendorRegistrationApi.uploadEvidenceFile(item.file);
    store().patchEvidence(evidenceSlot(item), { uploadedUrl: uploaded.fileUrl });
  }

  const draft = store();
  if (!draft.displayName.trim() || !draft.wardUnitId) {
    throw new Error('Vui lòng hoàn thành thông tin hộ kinh doanh và chọn phường/xã ở các bước trước.');
  }

  const payload: RegistrationPayload = {
    vendorType: draft.vendorType,
    displayName: draft.displayName.trim(),
    declaredAddress: draft.declaredAddress.trim() || null,
    addressLatitude: draft.addressLatitude,
    addressLongitude: draft.addressLongitude,
    wardUnitId: draft.wardUnitId,
    ownerDateOfBirth: draft.ownerDateOfBirth || null,
    ownerGender: draft.ownerGender || null,
    ownerEthnicity: draft.ownerEthnicity.trim() || null,
    ownerNationality: draft.ownerNationality.trim() || null,
    idType: draft.idType || null,
    idIssuedDate: draft.idIssuedDate || null,
    idIssuedPlace: draft.idIssuedPlace.trim() || null,
    permanentAddress: draft.permanentAddress.trim() || null,
    contactAddress: draft.contactAddress.trim() || null,
    // The legacy columns mirror the main line of the table (or what the voice assistant heard).
    businessLine:
      draft.businessLines.find((l) => l.isMain && l.lineName.trim())?.lineName.trim() ??
      (draft.businessLine.trim() || null),
    businessLineCode:
      draft.businessLines.find((l) => l.isMain && l.lineCode.trim())?.lineCode.trim() ??
      (draft.businessLineCode.trim() || null),
    capitalAmount: parseVndAmount(draft.capitalAmount),
    laborCount: draft.laborCount.trim() ? Number(draft.laborCount) : null,
    plannedStartDate: draft.plannedStartDate || null,
    foodSafetyCommitment: draft.foodSafetyCommitment,
    householdMembers: draft.householdMembers
      .filter((m) => m.fullName.trim())
      .map((m, index) => ({
        fullName: m.fullName.trim(),
        dateOfBirth: m.dateOfBirth || null,
        idNumber: m.idNumber.trim() || null,
        relationshipToOwner: m.relationshipToOwner.trim() || null,
        capitalContribution: parseVndAmount(m.capitalContribution),
        gender: m.gender || null,
        nationality: m.nationality.trim() || null,
        ethnicity: m.ethnicity.trim() || null,
        permanentAddress: m.permanentAddress.trim() || null,
        currentAddress: m.currentAddress.trim() || null,
        // Mẫu số 1 mục 7: the owner is the first row of the members table.
        isOwner: draft.registrationForm === REGISTRATION_FORM.household && index === 0,
      })),
    // ---- Mẫu số 1 and the entry route ----
    entryRoute: draft.entryRoute,
    registrationForm: draft.registrationForm,
    businessNameForeign: draft.businessNameForeign.trim() || null,
    businessNameShort: draft.businessNameShort.trim() || null,
    hqPhone: draft.hqPhone.trim() || null,
    noFixedLocation: draft.noFixedLocation,
    currentAddress: draft.currentAddress.trim() || null,
    idExpiryDate: draft.idExpiryDate || null,
    taxNoticeAddress: draft.taxNoticeAddress.trim() || null,
    vatMethod: draft.vatMethod,
    commitDataSharing: draft.commitDataSharing,
    commitEligibility: draft.commitEligibility,
    commitPremises: draft.noFixedLocation ? false : draft.commitPremises,
    commitTruthful: draft.commitTruthful,
    ethnicityConsent: draft.ethnicityConsent,
    idImageConsent: draft.biometricConsent,
    ocrConfirmed: draft.ocrConfirmed,
    // A table with no named line (the voice assistant fills only `businessLine`) lets the server
    // derive the main line from `businessLine`/`businessLineCode`, as for an older client.
    businessLines: draft.businessLines.some((l) => l.lineName.trim())
      ? draft.businessLines
          .filter((l) => l.lineName.trim())
          .map((l) => ({ lineCode: l.lineCode.trim() || null, lineName: l.lineName.trim(), isMain: l.isMain }))
      : undefined,
    ...(draft.entryRoute === ENTRY_ROUTE.existingCertificate
      ? {
          householdBusinessCode: draft.householdBusinessCode.trim() || null,
          existingCertificateIssuedOn: draft.existingCertificateIssuedOn || null,
          existingCertificateIssuer: draft.existingCertificateIssuer.trim() || null,
        }
      : {}),
    lowIncomeDeclared: draft.entryRoute === ENTRY_ROUTE.exemptItinerant ? draft.lowIncomeDeclared : undefined,
  };

  // Editing, or retrying after this wizard already created the application: update
  // it, which also applies anything the user changed before retrying. Idempotent.
  const existingId = draft.registrationId ?? draft.createdRegistrationId;

  let registration: ApiRegistration;
  if (existingId !== null) {
    registration = await vendorRegistrationApi.update(existingId, payload);
  } else {
    registration = await vendorRegistrationApi.submit(payload);
    store().setField('createdRegistrationId', registration.registrationId);
  }

  for (const item of store().evidence) {
    if (item.attached || !item.uploadedUrl) continue;
    await vendorRegistrationApi.submitEvidence(registration.registrationId, {
      evidenceType: item.evidenceType,
      fileUrl: item.uploadedUrl,
      ocrExtractedData: null,
      // Only meaningful for the ID photo -- ward's AI-OCR document check reads this,
      // never inferred from other checkboxes.
      biometricConsent: item.evidenceType === EVIDENCE_TYPE.identityDocument && draft.biometricConsent,
    });
    store().patchEvidence(evidenceSlot(item), { attached: true });
  }

  // 4. A new registration (or an edited draft) is still a DRAFT here: file it, so it reaches
  //    the ward. Updating a filed registration re-submits it by itself, so that one is left alone.
  if (registration.registrationStatus === 'DRAFT') {
    registration = await vendorRegistrationApi.file(registration.registrationId);
  }

  return registration;
}
