import { create } from 'zustand';

import type { PickedFile } from '@/core/api/upload';

import {
  EVIDENCE_ACCEPTED_TYPES,
  EVIDENCE_MAX_BYTES,
  EVIDENCE_TYPE,
  VENDOR_TYPE,
  ENTRY_ROUTE,
  REGISTRATION_FORM,
  VAT_METHOD,
  type ApiEntryRoute,
  type ApiEvidenceType,
  type ApiHouseholdMember,
  type ApiRegistrationForm,
  type ApiVatMethod,
  type ApiOwnerGender,
  type ApiOwnerIdType,
  type ApiVendorType,
} from '@/core/api';

/** One picked document, held locally until it is uploaded and attached (REG-02). */
export type DraftEvidence = {
  evidenceType: ApiEvidenceType;
  /**
   * Which document tile holds the file. Defaults to the evidence type (one file per type); a
   * household member's ID uses `memberIdSlot(index)`, one per member.
   */
  slot?: string;
  /** Object URL used for the preview only. */
  uri: string;
  label: string;
  /** The picked file; absent in mock mode seeds. */
  file?: PickedFile;
  /** URL returned by POST /api/uploads/evidence once the file is stored. */
  uploadedUrl?: string;
  /** True once the URL has been attached to the registration. */
  attached?: boolean;
};

/** A draft household member row (Mẫu số 01's "Thành viên hộ gia đình cùng góp vốn"). */
export type DraftHouseholdMember = {
  fullName: string;
  dateOfBirth: string;
  idNumber: string;
  relationshipToOwner: string;
  capitalContribution: string;
  // ---- Mẫu số 1 mục 7 (10 columns) ----
  gender: ApiOwnerGender | '';
  nationality: string;
  ethnicity: string;
  permanentAddress: string;
  currentAddress: string;
};

/** A row of the business-lines table (Mẫu số 1 mục 3). The main line carries a level-4 code. */
export type DraftBusinessLine = {
  lineCode: string;
  lineName: string;
  isMain: boolean;
  /** From the catalogue: a conditional line needs a sub-licence before trading (HKD-07). */
  isConditional?: boolean;
};

/**
 * REG-01/REG-02 wizard state. Field names follow the backend's
 * SubmitRegistrationRequest so the submit step is a direct mapping.
 *
 * The owner-identity/business fields mirror Mẫu số 01 Phụ lục II, Thông tư 68/2025/TT-BTC
 * (Giấy đề nghị đăng ký hộ kinh doanh, effective 01/07/2025) -- this wizard is what stands in
 * for that real government form inside StreetBiz, so it collects the same fields rather than
 * only what the ward sidewalk-use check needs.
 */
type Draft = {
  /** Set when the wizard is editing an existing registration (REG-04). */
  registrationId: number | null;
  /**
   * Id of the registration this wizard already created. Submitting is several
   * requests (upload, create, attach), so a retry after a partial failure must
   * resume instead of creating a second application.
   */
  createdRegistrationId: number | null;
  vendorType: ApiVendorType;
  displayName: string;
  declaredAddress: string;
  addressLatitude: number | null;
  addressLongitude: number | null;
  wardUnitId: number | null;
  evidence: DraftEvidence[];
  /** Separate, explicit consent to run AI-OCR on the ID photo later (Luat Bao ve du lieu ca
   * nhan 2025 / Nghi dinh 356/2025/ND-CP) -- unbundled from any other agreement checkbox. */
  biometricConsent: boolean;

  // ---- Chủ hộ kinh doanh ----
  ownerDateOfBirth: string;
  ownerGender: ApiOwnerGender | '';
  ownerEthnicity: string;
  ownerNationality: string;
  idType: ApiOwnerIdType | '';
  idIssuedDate: string;
  idIssuedPlace: string;
  permanentAddress: string;
  contactAddress: string;

  // ---- Ngành nghề, quy mô hộ kinh doanh ----
  businessLine: string;
  businessLineCode: string;
  capitalAmount: string;
  laborCount: string;
  plannedStartDate: string;

  // ---- Cam kết ATTP / thành viên hộ gia đình ----
  foodSafetyCommitment: boolean;
  householdMembers: DraftHouseholdMember[];

  // ---- Bước 0: lối vào (Bước 2 of the backend) ----
  entryRoute: ApiEntryRoute;
  householdBusinessCode: string;
  existingCertificateIssuedOn: string;
  existingCertificateIssuer: string;
  lowIncomeDeclared: boolean;

  // ---- Mẫu số 1 (Phụ lục II, Thông tư 68/2025/TT-BTC) ----
  registrationForm: ApiRegistrationForm;
  businessNameForeign: string;
  businessNameShort: string;
  hqPhone: string;
  noFixedLocation: boolean;
  currentAddress: string;
  idExpiryDate: string;
  taxNoticeAddress: string;
  vatMethod: ApiVatMethod;
  businessLines: DraftBusinessLine[];
  /** The owner checked the fields read from the CCCD ("Tôi đã kiểm tra đúng"). */
  ocrConfirmed: boolean;
  /** Separate consent to record the ethnicity (sensitive data), only to print the form. */
  ethnicityConsent: boolean;
  commitDataSharing: boolean;
  commitEligibility: boolean;
  commitPremises: boolean;
  commitTruthful: boolean;
};

type NewRegistrationState = Draft & {
  setField: <K extends keyof Draft>(key: K, value: Draft[K]) => void;
  /** Puts a file in its slot (`evidenceSlot`), replacing what was there. */
  addEvidence: (file: DraftEvidence) => void;
  /** Takes the file out of a slot; for a one-per-type document the slot is its evidence type. */
  removeEvidence: (slot: string) => void;
  patchEvidence: (slot: string, patch: Partial<DraftEvidence>) => void;
  addHouseholdMember: () => void;
  updateHouseholdMember: (index: number, patch: Partial<DraftHouseholdMember>) => void;
  removeHouseholdMember: (index: number) => void;
  /** Seeds the wizard from an existing registration for REG-04. */
  loadForEdit: (draft: Partial<Draft> & { registrationId: number }) => void;
  reset: () => void;
};

const initial: Draft = {
  registrationId: null,
  createdRegistrationId: null,
  vendorType: VENDOR_TYPE.itinerant,
  displayName: '',
  declaredAddress: '',
  addressLatitude: null,
  addressLongitude: null,
  wardUnitId: null,
  evidence: [],
  biometricConsent: false,
  ownerDateOfBirth: '',
  ownerGender: '',
  ownerEthnicity: '',
  ownerNationality: 'Việt Nam',
  idType: 'CCCD',
  idIssuedDate: '',
  idIssuedPlace: '',
  permanentAddress: '',
  contactAddress: '',
  businessLine: '',
  businessLineCode: '',
  capitalAmount: '',
  laborCount: '',
  plannedStartDate: '',
  foodSafetyCommitment: false,
  householdMembers: [],
  entryRoute: ENTRY_ROUTE.newRegistration,
  householdBusinessCode: '',
  existingCertificateIssuedOn: '',
  existingCertificateIssuer: '',
  lowIncomeDeclared: false,
  registrationForm: REGISTRATION_FORM.individual,
  businessNameForeign: '',
  businessNameShort: '',
  hqPhone: '',
  noFixedLocation: true,
  currentAddress: '',
  idExpiryDate: '',
  taxNoticeAddress: '',
  vatMethod: VAT_METHOD.declaration,
  businessLines: [{ lineCode: '', lineName: '', isMain: true }],
  ocrConfirmed: false,
  ethnicityConsent: false,
  commitDataSharing: false,
  commitEligibility: false,
  commitPremises: false,
  commitTruthful: false,
};

/**
 * Evidence a registration must carry before it is filed (MSG14, BR-07) — mirrors
 * `EvidenceTypes.RequiredFor` on the server.
 *
 * Both sides of the owner's CCCD, for every vendor type: the Mẫu số 01 fields are split across
 * them (the front carries số/họ tên/ngày sinh/giới tính/quốc tịch/địa chỉ, the back dân tộc,
 * ngày cấp and nơi cấp). When household members register the business together, also each
 * member's ID, and either the members' meeting minutes or the authorisation of the household head
 * (HKD-10, offered as two alternative slots by `requiredSlots`). No
 * business licence: the household business certificate is what this procedure issues. The
 * portrait is offered but not required — failing a third-party AI call must never be what
 * blocks a citizen from filing their registration.
 */
export function requiredEvidence(householdMemberCount: number): ApiEvidenceType[] {
  const identity = [EVIDENCE_TYPE.identityDocument, EVIDENCE_TYPE.identityDocumentBack];
  return householdMemberCount > 0
    ? [
        ...identity,
        EVIDENCE_TYPE.householdMemberId,
      ]
    : identity;
}

export const EVIDENCE_LABELS: Record<ApiEvidenceType, string> = {
  IDENTITY_DOCUMENT: 'CCCD mặt trước',
  IDENTITY_DOCUMENT_BACK: 'CCCD mặt sau',
  PORTRAIT_SELFIE: 'Ảnh chân dung',
  BUSINESS_LICENSE: 'Giấy phép kinh doanh (ngành có điều kiện)',
  ADDRESS_PROOF: 'Giấy tờ địa chỉ',
  OTHER: 'Giấy tờ khác',
  HOUSEHOLD_MEMBER_ID: 'Giấy tờ pháp lý của thành viên hộ gia đình',
  HOUSEHOLD_MEETING_MINUTES: 'Biên bản họp thành viên hộ gia đình',
  HOUSEHOLD_AUTHORIZATION: 'Văn bản ủy quyền làm chủ hộ kinh doanh',
  BUSINESS_CERTIFICATE: 'Giấy chứng nhận đăng ký hộ kinh doanh',
};

/** The slot a picked file sits in (see `DraftEvidence.slot`). */
export const evidenceSlot = (e: Pick<DraftEvidence, 'evidenceType' | 'slot'>): string =>
  e.slot ?? e.evidenceType;

/** Slot of the ID copy of the household member at `index` in `householdMembers`. */
export const memberIdSlot = (index: number): string =>
  `${EVIDENCE_TYPE.householdMemberId}:${index}`;

/** One document tile of the documents step. */
export type EvidenceSlot = {
  slot: string;
  type: ApiEvidenceType;
  label: string;
  /** Slots sharing a group are alternatives: one of them is enough (HKD-10: minutes or authorisation). */
  oneOf?: string;
};

export const HOUSEHOLD_AUTHORIZATION_GROUP = 'household-authorization';

/** Required slots still empty, a `oneOf` group counting as filled once any of its slots is. */
export function missingSlots(required: EvidenceSlot[], filled: (slot: string) => boolean): EvidenceSlot[] {
  return required.filter(
    (s) => !filled(s.slot) && !(s.oneOf && required.some((other) => other.oneOf === s.oneOf && filled(other.slot))),
  );
}

/** Indexes of the household members who will be filed (the submit step drops nameless rows). */
export function registeringMemberIndexes(members: DraftHouseholdMember[]): number[] {
  return members.flatMap((m, index) => (m.fullName.trim() ? [index] : []));
}

/**
 * The document tiles the filing needs: the owner's CCCD, then — when household members
 * register together — one ID per member, the meeting minutes and the authorisation.
 */
export function requiredSlots(members: DraftHouseholdMember[], ownerFirst = false): EvidenceSlot[] {
  // Mẫu số 1 mục 7: with a household filing the owner is row 1, whose CCCD is already asked for.
  const registering = registeringMemberIndexes(members).filter((index) => !ownerFirst || index > 0);
  const one = (type: ApiEvidenceType): EvidenceSlot => ({
    slot: type,
    type,
    label: EVIDENCE_LABELS[type],
  });
  const slots = [one(EVIDENCE_TYPE.identityDocument), one(EVIDENCE_TYPE.identityDocumentBack)];
  if (registering.length === 0) return slots;
  return [
    ...slots,
    ...registering.map((index) => ({
      slot: memberIdSlot(index),
      type: EVIDENCE_TYPE.householdMemberId,
      label: `CCCD/hộ chiếu của ${members[index]!.fullName.trim()}`,
    })),
    { ...one(EVIDENCE_TYPE.householdMeetingMinutes), oneOf: HOUSEHOLD_AUTHORIZATION_GROUP },
    { ...one(EVIDENCE_TYPE.householdAuthorization), oneOf: HOUSEHOLD_AUTHORIZATION_GROUP },
  ];
}

/**
 * Parses an optional decimal coordinate as the user types.
 *
 * `Number('16.06.78')` or `Number('abc')` is `NaN`, and `JSON.stringify` turns a
 * `NaN` into `null` silently — so a typo would submit as "no coordinate" with no
 * feedback at all. Returning `undefined` for anything unparseable lets the caller
 * discard the keystroke instead, so the field only ever holds a valid number.
 */
export function parseOptionalCoordinate(text: string): number | null | undefined {
  if (text.trim() === '') return null;
  const parsed = Number(text);
  return Number.isFinite(parsed) ? parsed : undefined;
}

/** Parses a VND amount typed with or without thousands separators. Empty text -> null. */
export function parseVndAmount(text: string): number | null {
  const digits = text.replace(/[^\d]/g, '');
  if (!digits) return null;
  const parsed = Number(digits);
  return Number.isFinite(parsed) ? parsed : null;
}

/** Client-side mirror of the backend's upload rules, checked when a file is picked. */
export function evidenceFileProblem(file: PickedFile): string | undefined {
  if (!EVIDENCE_ACCEPTED_TYPES.includes(file.type)) {
    return 'Chỉ chấp nhận ảnh JPG, PNG, WEBP hoặc file PDF.';
  }
  if ((file.size ?? 0) > EVIDENCE_MAX_BYTES) return 'Dung lượng file tối đa 5 MB.';
  return undefined;
}

/** The web revoked blob URLs here; picked files on a phone are plain file:// URIs. */
function revoke(_items: DraftEvidence[]) {}

const emptyHouseholdMember: DraftHouseholdMember = {
  fullName: '',
  dateOfBirth: '',
  idNumber: '',
  relationshipToOwner: '',
  capitalContribution: '',
  gender: '',
  nationality: 'Việt Nam',
  ethnicity: '',
  permanentAddress: '',
  currentAddress: '',
};

/** Converts a submitted household member row back into draft (string) form for REG-04 edit. */
export function householdMemberToDraft(m: ApiHouseholdMember): DraftHouseholdMember {
  return {
    fullName: m.fullName,
    dateOfBirth: m.dateOfBirth ?? '',
    idNumber: m.idNumber ?? '',
    relationshipToOwner: m.relationshipToOwner ?? '',
    capitalContribution: m.capitalContribution != null ? String(m.capitalContribution) : '',
    gender: m.gender ?? '',
    nationality: m.nationality ?? 'Việt Nam',
    ethnicity: m.ethnicity ?? '',
    permanentAddress: m.permanentAddress ?? '',
    currentAddress: m.currentAddress ?? '',
  };
}

/** Holds in-progress REG-01/02 form state across the multi-step wizard routes. */
export const useNewRegistrationStore = create<NewRegistrationState>((set, get) => ({
  ...initial,
  setField: (key, value) => set({ [key]: value } as Partial<Draft>),
  addEvidence: (file) => {
    const slot = evidenceSlot(file);
    revoke(get().evidence.filter((e) => evidenceSlot(e) === slot));
    set((s) => ({
      evidence: [...s.evidence.filter((e) => evidenceSlot(e) !== slot), file],
    }));
  },
  removeEvidence: (slot) => {
    revoke(get().evidence.filter((e) => evidenceSlot(e) === slot));
    set((s) => ({ evidence: s.evidence.filter((e) => evidenceSlot(e) !== slot) }));
  },
  patchEvidence: (slot, patch) =>
    set((s) => ({
      evidence: s.evidence.map((e) => (evidenceSlot(e) === slot ? { ...e, ...patch } : e)),
    })),
  addHouseholdMember: () =>
    set((s) => ({ householdMembers: [...s.householdMembers, { ...emptyHouseholdMember }] })),
  updateHouseholdMember: (index, patch) =>
    set((s) => ({
      householdMembers: s.householdMembers.map((m, i) => (i === index ? { ...m, ...patch } : m)),
    })),
  removeHouseholdMember: (index) => {
    // The member's ID copy leaves with them; later members' copies move up one slot.
    revoke(get().evidence.filter((e) => evidenceSlot(e) === memberIdSlot(index)));
    set((s) => ({
      householdMembers: s.householdMembers.filter((_, i) => i !== index),
      evidence: s.evidence
        .filter((e) => evidenceSlot(e) !== memberIdSlot(index))
        .map((e) => {
          const at = e.slot?.startsWith(`${EVIDENCE_TYPE.householdMemberId}:`)
            ? Number(e.slot.split(':')[1])
            : -1;
          return at > index ? { ...e, slot: memberIdSlot(at - 1) } : e;
        }),
    }));
  },
  loadForEdit: (draft) => {
    revoke(get().evidence);
    set({ ...initial, ...draft });
  },
  reset: () => {
    revoke(get().evidence);
    set(initial);
  },
}));
