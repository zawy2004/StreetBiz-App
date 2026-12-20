import { notificationGroup, notificationTarget } from '@/features/notifications/notification-routing';
import type { NotificationItem } from '@/features/notifications/notifications-api';
import type { RoleCode } from '@/core/types/role';

// The app's tsconfig has no Node types; Jest runs from the project root.
const { existsSync } = jest.requireActual('fs') as { existsSync: (path: string) => boolean };

const target = (role: RoleCode, type: string, entityType: string) =>
  notificationTarget({ id: 1, type, title: 't', body: 'b', entityType, entityId: 7, read: false, sentAt: '2026-12-04T00:00:00Z' } as NotificationItem, role);

/** [role, type, entity, the route file that must exist]. The id segment is written as the file names it. */
const CASES: [RoleCode, string, string, string][] = [
  ['WARD_AUTHORITY', 'WARD_REVIEW', 'BusinessRegistration', '/ward/inbox/registrations/[id]'],
  ['WARD_AUTHORITY', 'WARD_REVIEW', 'RentalApplication', '/ward/inbox/rental-applications/[id]'],
  ['WARD_AUTHORITY', 'WARD_REVIEW', 'RenewalRequest', '/ward/inbox/renewals/[id]'],
  ['WARD_AUTHORITY', 'WARD_REVIEW', 'proposals', '/ward/inbox/cases/[kind]/[id]'],
  ['WARD_AUTHORITY', 'WARD_REVIEW', 'food-safety', '/ward/inbox/food-safety/[id]'],
  ['WARD_AUTHORITY', 'VENDOR_REPORT_NEW', 'VendorReport', '/ward/inbox/reports/[id]'],
  ['WARD_AUTHORITY', 'VIOLATION_RECORDED', 'Violation', '/ward/patrol/violations/[id]'],
  ['WARD_AUTHORITY', 'PENALTY', 'Penalty', '/ward/more/finance/receipts'],
  ['WARD_AUTHORITY', 'SLOT_RETURNED', 'RentalContract', '/ward/more/finance/[contractId]'],
  ['WARD_AUTHORITY', 'PAYMENT_ACCOUNT', 'PayeeAccount', '/ward/more/payout-account'],
  ['WARD_AUTHORITY', 'SANCTION_COMPLAINT', 'SanctionComplaint', '/ward/more/complaints/[id]'],
  ['WARD_AUTHORITY', 'PERMIT_REVOCATION', 'PermitRevocation', '/ward/more/revocations/[id]'],
  ['WARD_AUTHORITY', 'PENALTY_REFUND', 'PenaltyRefund', '/ward/more/penalty-refunds'],
  ['VENDOR', 'SANCTION_COMPLAINT', 'SanctionComplaint', '/vendor/finance/complaints/[id]'],
  ['PLATFORM_ADMIN', 'CONTENT_REPORT_NEW', 'ReportedContent', '/platform/moderation/content/[reportId]'],
  ['PLATFORM_ADMIN', 'ORDER_COMPLAINT_NEW', 'Complaint', '/platform/moderation/complaints/[complaintId]'],
  ['VENDOR', 'VIOLATION_RECORDED', 'Violation', '/vendor/finance/violations'],
  ['VENDOR', 'PERMIT_EXPIRING', 'RentalContract', '/vendor/slots/contracts/[contractId]/index'],
  ['VENDOR', 'SLOT_TRANSFER_REQUEST', 'transfers', '/vendor/slots/transfers/[id]/accept'],
  ['VENDOR', 'PAYMENT_ACCOUNT', 'PayeeAccount', '/vendor/finance/payout-account'],
  ['VENDOR', 'TAX', 'TAX_DEADLINE', '/vendor/finance/tax/filings'],
  ['VENDOR', 'TAX', 'TAX_REVENUE_DAY', '/vendor/finance/tax/ledger'],
  ['VENDOR', 'ACCOUNT_STATUS', 'UserAccount', '/account/sessions'],
];

describe('every notice opens a screen that exists', () => {
  it.each(CASES)('%s %s about %s', (role, type, entity, file) => {
    const pattern = file.replace(/\/index$/, '').replace('[kind]', entity).replace(/\[\w+\]/g, '7');
    expect(target(role, type, entity)).toBe(pattern);
    expect(existsSync(`src/app${file}.tsx`)).toBe(true);
  });

  it('groups files, violations and money apart', () => {
    expect(['WARD_REVIEW', 'VIOLATION_RECORDED', 'ORDER_COMPLAINT_NEW', 'PAYMENT_ACCOUNT', 'SECURITY_ALERT'].map(notificationGroup))
      .toEqual(['files', 'violations', 'orders', 'money', 'other']);
  });
});
