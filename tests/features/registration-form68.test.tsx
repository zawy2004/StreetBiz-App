import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { useState } from 'react';
import { Text } from 'react-native';

import { vendorRegistrationApi } from '@/core/api';
import { ApiError } from '@/core/api/problem';
import { BusinessLinesList, CommitmentsGroup } from '@/features/business-registrations/components/Form68Parts';
import { commitments, filingProblems, householdBusinessName, stepOfField, vndInWords } from '@/features/business-registrations/form68';
import { requiredSlots, type DraftBusinessLine } from '@/features/business-registrations/new-registration-store';

jest.mock('@/core/config/env', () => ({
  env: { apiBaseUrl: 'https://api.example.test/api', useMockApi: false },
  isLiveApi: true,
}));

afterEach(() => jest.restoreAllMocks());

describe('Mẫu số 1 wording (same as the web)', () => {
  it('prints the name and the capital in words', () => {
    expect(householdBusinessName('  bún bò   cô Ba ')).toBe('HỘ KINH DOANH BÚN BÒ CÔ BA');
    expect(householdBusinessName('HKD Bún bò')).toBe('HỘ KINH DOANH BÚN BÒ');
    expect(vndInWords(25_500_000)).toBe('Hai mươi lăm triệu năm trăm nghìn đồng');
  });

  it('keeps every server finding and sends it to the app step that holds the field', () => {
    const error = new ApiError('validation_error', 400, 'Có lỗi', {
      businessLines: ['HKD-06: Chọn đúng một ngành chính.'],
      commitTruthful: ['HKD-13: Thiếu cam kết.'],
    });
    expect(filingProblems(error).map((p) => p.code)).toEqual(['HKD-06', 'HKD-13']);
    expect(stepOfField('householdBusinessCode')).toBe('type');
    expect(stepOfField('idExpiryDate')).toBe('owner');
    expect(stepOfField('foodSafetyCommitment')).toBe('owner');
    expect(stepOfField('hqPhone')).toBe('details');
    expect(stepOfField('businessLines[0].lineCode')).toBe('business');
    expect(stepOfField('capitalAmount')).toBe('business');
    expect(stepOfField('commitPremises')).toBe('documents');
  });

  it('does not ask the owner (row 1 of a household filing) for a second ID card', () => {
    const member = (fullName: string) => ({ fullName, dateOfBirth: '', idNumber: '', relationshipToOwner: '', capitalContribution: '', gender: '' as const, nationality: 'Việt Nam', ethnicity: '', permanentAddress: '', currentAddress: '' });
    const ids = requiredSlots([member('Nguyễn Văn A'), member('Trần Thị B')], true).filter((s) => s.type === 'HOUSEHOLD_MEMBER_ID');
    expect(ids.map((s) => s.label)).toEqual(['CCCD/hộ chiếu của Trần Thị B']);
  });
});

function Lines({ start }: { start: DraftBusinessLine[] }) {
  const [lines, setLines] = useState(start);
  return (
    <>
      <BusinessLinesList lines={lines} onChange={setLines} />
      <Text testID="state">{JSON.stringify(lines)}</Text>
    </>
  );
}
const state = () => JSON.parse(String(screen.getByTestId('state').props.children)) as DraftBusinessLine[];

describe('business lines (mục 3)', () => {
  it('picks the main line from the catalogue and warns about a conditional one', async () => {
    const search = jest.spyOn(vendorRegistrationApi, 'searchBusinessLines').mockResolvedValue([{ code: '5610', name: 'Dịch vụ ăn uống lưu động', isConditional: true, isFoodRelated: true }]);
    await render(<Lines start={[{ lineCode: '', lineName: '', isMain: true }]} />);

    await fireEvent.changeText(screen.getByPlaceholderText('Gõ để tìm trong danh mục ngành'), 'ăn uống');
    await waitFor(() => expect(search).toHaveBeenCalledWith('ăn uống'));
    await fireEvent.press(await screen.findByText('Dịch vụ ăn uống lưu động'));

    expect(state()[0]).toMatchObject({ lineCode: '5610', isMain: true, isConditional: true });
    expect(screen.getByText(/HKD-07/)).toBeTruthy();
  });

  it('moves the main mark and passes it on when the main line is removed', async () => {
    await render(<Lines start={[{ lineCode: '5610', lineName: 'Ăn uống', isMain: true }]} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Thêm ngành' }));
    await fireEvent.press(screen.getByLabelText('Ngành chính: ngành 2'));
    expect(state().map((l) => l.isMain)).toEqual([false, true]);
    await fireEvent.press(screen.getByLabelText('Xoá ngành 2'));
    expect(state()).toEqual([{ lineCode: '5610', lineName: 'Ăn uống', isMain: true }]);
  });
});

describe('commitments', () => {
  it('shows the premises commitment only when trading at the premises, and ticks each one', async () => {
    const onChange = jest.fn();
    const values = { commitDataSharing: false, commitEligibility: false, commitPremises: false, commitTruthful: false };
    const { rerender } = await render(<CommitmentsGroup household={false} noFixedLocation values={values} onChange={onChange} />);
    expect(screen.getAllByRole('checkbox')).toHaveLength(3);
    await fireEvent.press(screen.getAllByRole('checkbox')[0]!);
    expect(onChange).toHaveBeenCalledWith('commitDataSharing', true);

    await rerender(<CommitmentsGroup household noFixedLocation={false} values={values} onChange={onChange} />);
    expect(screen.getAllByRole('checkbox')).toHaveLength(commitments(true, false).length);
    expect(screen.getByText(/Bản thân và các thành viên hộ gia đình đồng ý/)).toBeTruthy();
  });
});
