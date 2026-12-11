import { STATUS_LABELS } from '@/core/constants/status-labels';
import { workingDaysLabel } from '@/features/business-registrations/procedure-format';
import { registrationTrack } from '@/features/business-registrations/registration-track';
import { notificationGroup, notificationTarget, notificationVisual } from '@/features/notifications/notification-routing';
import type { NotificationItem } from '@/features/notifications/notifications-api';
import { byDueThenRisk, daysLeftWords } from '@/features/ward-administration/inbox-order';
import { OPEN_REGISTRATION, statusLabels as wardStatusLabels } from '@/features/ward-administration/ward-api';

describe('Bước 4 – RECEIVED status (same labels as the web)', () => {
  it('labels RECEIVED and TERMINATED on both sides and keeps RECEIVED open at the ward', () => {
    expect(STATUS_LABELS.RECEIVED?.label).toBe('Đã tiếp nhận');
    expect(STATUS_LABELS.TERMINATED?.label).toBe('Đã chấm dứt');
    expect(wardStatusLabels.SUBMITTED).toBe('Chờ tiếp nhận');
    expect(wardStatusLabels.RECEIVED).toBe('Đã tiếp nhận');
    expect(OPEN_REGISTRATION).toContain('RECEIVED');
  });

  it('puts a received file at the review stop of the six and a terminated one as closed', () => {
    const received = registrationTrack('RECEIVED', '2026-12-11T02:00:00Z', null);
    expect(received.steps).toHaveLength(6);
    expect(received.currentIndex).toBe(2);
    expect(received.steps[2]?.note).toBe('Chờ phân công');
    expect(registrationTrack('TERMINATED', null, null).steps[0]?.note).toBe('Đã chấm dứt');
  });
});

describe('Bước 4 – working days left', () => {
  it('words the vendor chip and flags ≤ 1 day as urgent', () => {
    expect(workingDaysLabel(undefined)).toBeNull();
    expect(workingDaysLabel(2)).toEqual({ text: 'Còn 2 ngày làm việc', urgent: false });
    expect(workingDaysLabel(1)?.urgent).toBe(true);
    expect(workingDaysLabel(0)).toEqual({ text: 'Đến hạn trả kết quả hôm nay', urgent: true });
    expect(workingDaysLabel(-3)).toEqual({ text: 'Quá hạn 3 ngày làm việc', urgent: true });
  });

  it('words the ward chip', () => {
    expect(daysLeftWords(null)).toBeNull();
    expect(daysLeftWords(1)).toBe('Còn 1 ngày làm việc');
    expect(daysLeftWords(0)).toBe('Đến hạn hôm nay');
    expect(daysLeftWords(-2)).toBe('Quá hạn 2 ngày làm việc');
  });
});

describe('Bước 4 – queue order by due day', () => {
  it('puts overdue, then due-soon, then the rest; risk then earliest due inside a band', () => {
    const rows = [
      { key: 'late', risk: 0, dueOn: '2026-12-30' },
      { key: 'risky', risk: 60 },
      { key: 'soon', risk: 0, dueSoon: true, dueOn: '2026-12-15' },
      { key: 'over', risk: 0, overdue: true, dueOn: '2026-12-01' },
      { key: 'early', risk: 0, dueOn: '2026-12-20' },
    ];
    expect([...rows].sort(byDueThenRisk).map((r) => r.key)).toEqual(['over', 'soon', 'risky', 'early', 'late']);
  });
});

describe('Bước 4 – due reminder notification', () => {
  const item: NotificationItem = {
    id: 1,
    type: 'REGISTRATION_DUE',
    title: 'Hồ sơ sắp đến hạn',
    body: 'Còn 1 ngày làm việc',
    entityType: 'BusinessRegistration',
    entityId: 4,
    read: false,
    sentAt: '2026-12-11T01:00:00Z',
  };

  it('is a file notice with a warning timer that opens the registration review', () => {
    expect(notificationGroup('REGISTRATION_DUE')).toBe('files');
    expect(notificationVisual(item).tone).toBe('warning');
    expect(notificationTarget(item, 'WARD_AUTHORITY')).toBe('/ward/inbox/registrations/4');
  });
});
