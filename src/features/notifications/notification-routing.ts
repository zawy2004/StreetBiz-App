import type { RoleCode } from '@/core/types/role';

import type { NotificationItem } from './notifications-api';

/*
 * Who receives what (from the StreetBiz-BE writers of the Notifications table).
 *
 * VENDOR
 *   ORDER                     ORDER / OrderArrival           new paid order, buyer cancelled, buyer arrived
 *   FEE                       FeeScheduleItem                due soon, overdue, paid, adjusted, waived
 *                             RentalContract                 fees closed at contract end, deposit refunded, ward reminder
 *                             PaymentTransaction             duplicate payment refunded
 *   PENALTY, PENALTY_OVERDUE  Penalty                        paid, waived, still unpaid
 *   PENALTY_SANCTION_ISSUED   Violation                      sanction decision issued
 *   ENROLLMENT_STATUS_UPDATE  BusinessRegistration           registration reviewed
 *   PERMIT_ISSUED             RentalContract                 application approved, permit issued
 *   PERMIT_APPLICATION_REJECTED RentalApplication            application rejected
 *   PERMIT_STATUS_SUSPENDED   DigitalPermit                  permit suspended or revoked
 *   PERMIT_REINSTATED         DigitalPermit                  suspension lifted
 *   PERMIT_EXPIRING           RentalContract                 permit ends in 30 / 7 days: time to renew
 *   CONTRACT_EXPIRED          RentalContract                 term over, slot open to others again
 *   RENEWAL_APPROVED/REJECTED RenewalRequest                 renewal reviewed
 *   WARD_REVIEW               proposals / conflicts / transfers   ward decided a slot case
 *   SLOT_TRANSFER_REQUEST     transfers                      another household offers them a slot
 *   SLOT_TRANSFER_ANSWERED    transfers                      the other household accepted or declined
 *   SLOT_RELEASED / _BLOCKED  AddressChange                  the old slot of an address change
 *   VIOLATION_RECORDED        Violation                      a record was made, no decision yet
 *   ORDER_COMPLAINT_NEW       ORDER                          a buyer complained about an order
 *   PAYMENT_ACCOUNT           PayeeAccount                   payOS refused the keys: reconnect
 *   TAX                       TAX_*                          threshold, deadline, evening reminder, ward message
 *   SLOT_PRICE_CHANGED        SidewalkSlot                   price of a slot the vendor applied for
 *   ZONE_*_CHANGED            PricingZone                    price, fees or hours of the vendor's zone
 *   FOOD_SAFETY               food-safety                    food-safety application reviewed
 *   CONTENT_MODERATION        ReportedContent                the vendor's menu item or storefront was hidden
 *   VENDOR_REPORT_AGAINST_YOU VendorReport                   a buyer reported the stall (never who); the
 *                                                            report itself is the ward's, so it opens the
 *                                                            stall's price board and history
 *   VENDOR_REPORT_RESOLVED    VendorReport                   the ward closed a report about the stall
 *   SANCTION_COMPLAINT        SanctionComplaint              complaint accepted, refused, suspended, resolved
 *   PENALTY_REFUND            PenaltyRefund                  a fine to be refunded: account asked, Treasury paid
 *   PERMIT_REVOCATION         PermitRevocation               revocation noticed, decided, withdrawn, rent refunded
 * CUSTOMER
 *   ORDER                     ORDER / OrderArrivalAck        payment, accepted, ready, completed, cancelled
 *   ORDER_COMPLAINT           Complaint                      complaint resolved
 *   CONTENT_MODERATION        ReportedContent                the customer's report closed, or their review hidden
 *   VENDOR_REPORT_RESOLVED    VendorReport                   the ward closed the buyer's report (outcome, refund)
 * WARD_AUTHORITY
 *   WARD_REVIEW               BusinessRegistration / RentalApplication / RenewalRequest /
 *                             proposals / transfers / conflicts / food-safety   a file waits for review
 *   VIOLATION_RECORDED        Violation                      a record waits for the sanction decision
 *   VENDOR_REPORT_NEW         VendorReport                   a citizen report about a stall of the ward
 *   PENALTY                   Penalty                        a Treasury receipt waits to be checked
 *   SLOT_RETURNED             RentalContract                 a household gave a slot back
 *   PAYMENT_ACCOUNT           PayeeAccount                   the ward's payOS keys were refused
 * PLATFORM_ADMIN
 *   CONTENT_REPORT_NEW        ReportedContent                reported content waits for a moderator
 *   ORDER_COMPLAINT_NEW       Complaint                      a complaint or refund request waits
 * EVERY ROLE
 *   SECURITY_ALERT            UserAccount                    sign-in from a new device, password changed
 *   ACCOUNT_STATUS            UserAccount                    the account was suspended or reopened
 *
 * The demo seed names entities in capitals (REGISTRATION, CONTRACT, PENALTY);
 * the workflows write BusinessRegistration, RentalContract, Penalty. Both are read.
 */

const ENTITY_ALIASES: Record<string, string> = {
  REGISTRATION: 'BusinessRegistration',
  CONTRACT: 'RentalContract',
  PENALTY: 'Penalty',
  VIOLATION: 'Violation',
};

function entityOf(item: NotificationItem): string | null {
  const raw = item.entityType;
  if (!raw) return null;
  return ENTITY_ALIASES[raw] ?? raw;
}

/** Where a notification leads for the signed-in role, or null when it has nowhere to open. */
export function notificationTarget(item: NotificationItem, role: RoleCode | undefined): string | null {
  const id = item.entityId;
  const entity = entityOf(item);

  if (item.type === 'SECURITY_ALERT' || item.type === 'ACCOUNT_STATUS') return '/account/sessions';

  const aboutReport = entity === 'VendorReport' || item.type.startsWith('VENDOR_REPORT_');

  if (role === 'WARD_AUTHORITY') {
    if (aboutReport) return entity === 'VendorReport' && id ? `/ward/inbox/reports/${id}` : '/ward/inbox/reports';
    return wardTarget(item.type, entity, id);
  }

  if (role === 'PLATFORM_ADMIN') {
    if (entity === 'ReportedContent' && id) return `/platform/moderation/content/${id}`;
    if (entity === 'Complaint' && id) return `/platform/moderation/complaints/${id}`;
    return null;
  }

  if (role === 'CUSTOMER') {
    if ((entity === 'ORDER' || entity === 'OrderArrivalAck') && id) return `/customer/orders/${id}`;
    if (item.type === 'ORDER_COMPLAINT' || item.type === 'ORDER') return '/customer/orders';
    if (aboutReport) return entity === 'VendorReport' && id ? `/customer/account/reports/${id}` : '/customer/account/reports';
    return null;
  }

  if (role !== 'VENDOR') return null;

  // The vendor never opens the report (it is the ward's, and the reporter stays unnamed): the
  // stall's price board and its history are where the vendor checks and, if due, refunds.
  if (aboutReport) return '/vendor/home/store/prices';

  switch (entity) {
    case 'ORDER':
    case 'OrderArrival':
      return id ? `/vendor/orders/${id}` : '/vendor/orders';
    case 'FeeScheduleItem':
      return '/vendor/finance';
    case 'RentalContract':
      // A fee notice about a contract opens its schedule; a permit notice opens the contract.
      if (!id) return '/vendor/slots/contracts';
      return /^(PERMIT|CONTRACT)_/.test(item.type)
        ? `/vendor/slots/contracts/${id}`
        : `/vendor/finance/contracts/${id}`;
    case 'PaymentTransaction':
      return '/vendor/finance/payments';
    case 'Penalty':
    case 'Violation':
      return '/vendor/finance/violations';
    case 'BusinessRegistration':
      return id ? `/vendor/home/registrations/${id}` : '/vendor/home/registrations';
    case 'RentalApplication':
      return id ? `/vendor/slots/rental-applications/${id}` : '/vendor/slots/rental-applications';
    case 'RenewalRequest':
    case 'DigitalPermit':
      // Both ids belong to the contract's children; the contract list is where they show.
      return '/vendor/slots/contracts';
    case 'proposals':
    case 'SidewalkSlot':
      return id ? `/vendor/slots/${id}` : '/vendor/slots';
    case 'conflicts':
      return '/vendor/home/registrations';
    case 'transfers':
      return item.type === 'SLOT_TRANSFER_REQUEST' && id ? `/vendor/slots/transfers/${id}/accept` : '/vendor/slots/transfers';
    case 'AddressChange':
      return '/vendor/slots/mine';
    case 'PayeeAccount':
      return '/vendor/finance/payout-account';
    case 'TAX_REVENUE_DAY':
      return '/vendor/finance/tax/ledger';
    case 'TAX_DEADLINE':
      return '/vendor/finance/tax/filings';
    case 'PricingZone':
      return '/vendor/slots/mine';
    case 'food-safety':
      return '/vendor/home/store/food-safety';
    case 'ReportedContent':
      return '/vendor/home/store/menu';
    case 'SanctionComplaint':
      return id ? `/vendor/finance/complaints/${id}` : '/vendor/finance/complaints';
    case 'PenaltyRefund':
      return '/vendor/finance/complaints';
    case 'PermitRevocation':
      return '/vendor/slots/revocations';
    default:
      if (item.type === 'ORDER') return '/vendor/orders';
      if (item.type.startsWith('FEE')) return '/vendor/finance';
      if (item.type === 'TAX') return '/vendor/finance/tax';
      return null;
  }
}

function wardTarget(type: string, entity: string | null, id: number | null): string | null {
  switch (entity) {
    case 'SanctionComplaint':
      return id ? `/ward/more/complaints/${id}` : '/ward/more/complaints';
    case 'PermitRevocation':
      return id ? `/ward/more/revocations/${id}` : '/ward/more/revocations';
    case 'PenaltyRefund':
      return '/ward/more/penalty-refunds';
    case 'BusinessRegistration':
      return id ? `/ward/inbox/registrations/${id}` : '/ward/inbox';
    case 'RentalApplication':
      return id ? `/ward/inbox/rental-applications/${id}` : '/ward/inbox';
    case 'RenewalRequest':
      return id ? `/ward/inbox/renewals/${id}` : '/ward/inbox';
    case 'proposals':
    case 'transfers':
    case 'conflicts':
      return id ? `/ward/inbox/cases/${entity}/${id}` : '/ward/inbox/cases';
    case 'food-safety':
      return id ? `/ward/inbox/food-safety/${id}` : '/ward/inbox/food-safety';
    case 'Violation':
      return id ? `/ward/patrol/violations/${id}` : '/ward/patrol/violations';
    case 'Penalty':
      return '/ward/more/finance/receipts';
    case 'RentalContract':
      return id ? `/ward/more/finance/${id}` : '/ward/more/finance';
    case 'PayeeAccount':
      return '/ward/more/payout-account';
    default:
      return type === 'WARD_REVIEW' ? '/ward/inbox' : null;
  }
}

/** What a notice is about, for the filter of the list. Every type belongs to exactly one group. */
export type NotificationGroup = 'files' | 'violations' | 'orders' | 'money' | 'other';

export const NOTIFICATION_GROUPS: { key: NotificationGroup; label: string }[] = [
  { key: 'files', label: 'Hồ sơ & ô thuê' },
  { key: 'violations', label: 'Vi phạm & phản ánh' },
  { key: 'orders', label: 'Đơn hàng' },
  { key: 'money', label: 'Phí & thuế' },
  { key: 'other', label: 'Khác' },
];

export function notificationGroup(type: string): NotificationGroup {
  if (type.startsWith('ORDER')) return 'orders';
  if (/^(VIOLATION|PENALTY|VENDOR_REPORT|CONTENT|SANCTION_COMPLAINT)/.test(type)) return 'violations';
  if (/^(FEE|INVOICE|TAX|PAYMENT|SLOT_PRICE|ZONE_PRICE|ZONE_FEES)/.test(type)) return 'money';
  if (/^(ENROLLMENT|PERMIT|CONTRACT|RENEWAL|WARD_REVIEW|SLOT|ZONE|FOOD_SAFETY)/.test(type)) return 'files';
  return 'other';
}

export type NotificationTone = 'primary' | 'success' | 'warning' | 'error' | 'neutral';

/** The icon badge on a notification, chosen from its type. */
export function notificationVisual(item: NotificationItem): { icon: { sf: string; md: string }; tone: NotificationTone } {
  switch (item.type) {
    case 'ORDER':
      return { icon: { sf: 'bag.fill', md: 'shopping_bag' }, tone: 'primary' };
    case 'ORDER_COMPLAINT':
    case 'ORDER_COMPLAINT_NEW':
      return { icon: { sf: 'exclamationmark.bubble.fill', md: 'feedback' }, tone: 'primary' };
    case 'FEE':
    case 'FEE_DUE':
    case 'INVOICE':
      return { icon: { sf: 'doc.text.fill', md: 'receipt_long' }, tone: 'warning' };
    case 'PENALTY':
      return { icon: { sf: 'banknote.fill', md: 'payments' }, tone: 'warning' };
    case 'PENALTY_OVERDUE':
    case 'PENALTY_SANCTION_ISSUED':
    case 'VIOLATION_RECORDED':
      return { icon: { sf: 'exclamationmark.octagon.fill', md: 'report' }, tone: 'error' };
    case 'PERMIT_ISSUED':
    case 'PERMIT_REINSTATED':
    case 'RENEWAL_APPROVED':
      return { icon: { sf: 'checkmark.shield.fill', md: 'verified_user' }, tone: 'success' };
    case 'PERMIT_STATUS_SUSPENDED':
      return { icon: { sf: 'exclamationmark.shield.fill', md: 'gpp_maybe' }, tone: 'error' };
    case 'PERMIT_APPLICATION_REJECTED':
    case 'RENEWAL_REJECTED':
      return { icon: { sf: 'xmark.circle.fill', md: 'cancel' }, tone: 'error' };
    case 'ENROLLMENT_STATUS_UPDATE':
      return { icon: { sf: 'doc.fill', md: 'description' }, tone: 'primary' };
    case 'WARD_REVIEW':
      return /^(proposals|conflicts|transfers)$/.test(item.entityType ?? '')
        ? { icon: { sf: 'mappin.circle.fill', md: 'location_on' }, tone: 'primary' }
        : { icon: { sf: 'doc.fill', md: 'description' }, tone: 'primary' };
    case 'SLOT_TRANSFER_REQUEST':
    case 'SLOT_TRANSFER_ANSWERED':
      return { icon: { sf: 'arrow.left.arrow.right', md: 'swap_horiz' }, tone: 'primary' };
    case 'SLOT_RETURNED':
    case 'SLOT_RELEASED':
      return { icon: { sf: 'mappin.circle.fill', md: 'location_on' }, tone: 'neutral' };
    case 'SLOT_RELEASE_BLOCKED':
      return { icon: { sf: 'mappin.circle.fill', md: 'location_on' }, tone: 'warning' };
    case 'PAYMENT_ACCOUNT':
      return { icon: { sf: 'banknote.fill', md: 'payments' }, tone: 'error' };
    case 'TAX':
      return { icon: { sf: 'percent', md: 'calculate' }, tone: 'warning' };
    case 'SLOT_PRICE_CHANGED':
    case 'ZONE_PRICE_CHANGED':
    case 'ZONE_FEES_CHANGED':
      return { icon: { sf: 'tag.fill', md: 'sell' }, tone: 'warning' };
    case 'PERMIT_EXPIRING':
      return { icon: { sf: 'clock.fill', md: 'schedule' }, tone: 'warning' };
    case 'CONTRACT_EXPIRED':
    case 'ZONE_HOURS_CHANGED':
      return { icon: { sf: 'clock.fill', md: 'schedule' }, tone: 'neutral' };
    case 'FOOD_SAFETY':
      return { icon: { sf: 'fork.knife', md: 'restaurant' }, tone: 'primary' };
    case 'CONTENT_REPORT_NEW':
      return { icon: { sf: 'flag.fill', md: 'flag' }, tone: 'warning' };
    case 'CONTENT_MODERATION':
      return { icon: { sf: 'flag.fill', md: 'flag' }, tone: 'neutral' };
    case 'VENDOR_REPORT_NEW':
    case 'VENDOR_REPORT_AGAINST_YOU':
      return { icon: { sf: 'exclamationmark.bubble.fill', md: 'feedback' }, tone: 'warning' };
    case 'VENDOR_REPORT_RESOLVED':
      return { icon: { sf: 'checkmark.bubble.fill', md: 'mark_chat_read' }, tone: 'primary' };
    case 'SECURITY_ALERT':
    case 'ACCOUNT_STATUS':
      return { icon: { sf: 'lock.fill', md: 'lock' }, tone: 'error' };
    default:
      return { icon: { sf: 'bell.fill', md: 'notifications' }, tone: 'neutral' };
  }
}

/** "Mới" for the last 24 hours, "Trước đó" for the rest, like a social feed. */
export function splitByRecency<T extends { sentAt: string }>(
  items: T[],
  now: Date = new Date(),
): { recent: T[]; earlier: T[] } {
  const cutoff = now.getTime() - 24 * 60 * 60 * 1000;
  const recent: T[] = [];
  const earlier: T[] = [];
  for (const item of items) {
    const at = new Date(item.sentAt).getTime();
    (Number.isFinite(at) && at >= cutoff ? recent : earlier).push(item);
  }
  return { recent, earlier };
}
