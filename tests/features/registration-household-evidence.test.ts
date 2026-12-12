import {
  evidenceSlot,
  memberIdSlot,
  requiredEvidence,
  requiredSlots,
  useNewRegistrationStore,
} from '@/features/business-registrations/new-registration-store';

const member = (fullName: string) => ({
  fullName,
  dateOfBirth: '',
  idNumber: '',
  relationshipToOwner: '',
  gender: '' as const,
  nationality: 'Việt Nam',
  ethnicity: '',
  permanentAddress: '',
  currentAddress: '',
  capitalContribution: '',
});

describe('household registration documents (BR-07)', () => {
  beforeEach(() => useNewRegistrationStore.getState().reset());

  it('asks only for the owner\'s CCCD when the owner registers alone', () => {
    expect(requiredEvidence(0)).toEqual(['IDENTITY_DOCUMENT', 'IDENTITY_DOCUMENT_BACK']);
    expect(requiredSlots([]).map((s) => s.slot)).toEqual(['IDENTITY_DOCUMENT', 'IDENTITY_DOCUMENT_BACK']);
  });

  it('adds one ID per named member, the meeting minutes and the authorisation', () => {
    const slots = requiredSlots([member('Phạm Văn Hùng'), member('  '), member('Phạm Thị Bích')]);

    expect(slots.map((s) => s.slot)).toEqual([
      'IDENTITY_DOCUMENT',
      'IDENTITY_DOCUMENT_BACK',
      memberIdSlot(0),
      memberIdSlot(2),
      'HOUSEHOLD_MEETING_MINUTES',
      'HOUSEHOLD_AUTHORIZATION',
    ]);
    expect(slots[2]).toMatchObject({ type: 'HOUSEHOLD_MEMBER_ID', label: 'CCCD/hộ chiếu của Phạm Văn Hùng' });
    // HKD-10: the minutes or the authorisation -- either one -- so neither is required on its own.
    expect(slots.slice(-2).map((s) => s.oneOf)).toEqual(['household-authorization', 'household-authorization']);
    expect(requiredEvidence(2)).not.toContain('HOUSEHOLD_AUTHORIZATION');
    expect(requiredEvidence(2)).not.toContain('HOUSEHOLD_MEETING_MINUTES');
  });

  it('keeps each member\'s ID in its own slot and moves later ones up when a member leaves', () => {
    const store = useNewRegistrationStore.getState();
    for (let i = 0; i < 3; i++) store.addHouseholdMember();
    ['A', 'B', 'C'].forEach((name, i) => {
      store.updateHouseholdMember(i, { fullName: name });
      store.addEvidence({ evidenceType: 'HOUSEHOLD_MEMBER_ID', slot: memberIdSlot(i), uri: `x:${name}`, label: name });
    });
    store.addEvidence({ evidenceType: 'HOUSEHOLD_MEETING_MINUTES', uri: 'x:minutes', label: 'minutes' });
    expect(useNewRegistrationStore.getState().evidence).toHaveLength(4);

    store.removeHouseholdMember(1);

    const after = useNewRegistrationStore.getState();
    expect(after.householdMembers.map((m) => m.fullName)).toEqual(['A', 'C']);
    expect(after.evidence.map((e) => [evidenceSlot(e), e.uri])).toEqual([
      [memberIdSlot(0), 'x:A'],
      [memberIdSlot(1), 'x:C'],
      ['HOUSEHOLD_MEETING_MINUTES', 'x:minutes'],
    ]);

    store.patchEvidence(memberIdSlot(1), { uploadedUrl: '/u/c.jpg' });
    expect(useNewRegistrationStore.getState().evidence.find((e) => e.uri === 'x:C')?.uploadedUrl).toBe('/u/c.jpg');
  });
});
