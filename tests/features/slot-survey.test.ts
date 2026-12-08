import type { SlotSurvey } from '@/core/api/side-api';
import { surveyRows, surveySourceNote } from '@/features/sidewalk-slots/slot-survey';

const survey: SlotSurvey = {
  source: 'CONTRACT',
  latitude: 16,
  longitude: 108,
  widthMeters: 1.5,
  lengthMeters: 2,
  areaSquareMeters: 3,
  bearingDegrees: 90,
  neighbors: [{ slotCode: 'A-02', edgeGapMeters: 0, directionDegrees: 270 }],
  landmarks: [
    {
      label: 'Trụ cứu hoả',
      featureType: 'HYDRANT',
      alongMeters: 3,
      crossMeters: 0,
      directionDegrees: 90,
    },
  ],
};

describe('slot survey', () => {
  it('words the figures an officer measures against', () => {
    expect(surveyRows(survey).map((r) => `${r.label}: ${r.value}`)).toEqual([
      'Kích thước: Rộng 1,5 m × dài 2 m (3 m²)',
      'Hướng cạnh dài: 90° · Đông – Tây',
      'Ô liền kề A-02: Sát mép, về phía Tây',
      'Mốc: Trụ cứu hoả: 3 m dọc vỉa hè (phía Đông)',
    ]);
  });

  it('says where the figures come from', () => {
    expect(surveySourceNote(survey)).toContain('hợp đồng');
    expect(surveySourceNote({ ...survey, source: 'SLOT' })).toContain('hiện tại');
  });
});
