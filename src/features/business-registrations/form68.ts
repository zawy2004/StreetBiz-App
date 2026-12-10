/**
 * Mẫu số 1, Phụ lục II, Thông tư 68/2025/TT-BTC (Giấy đề nghị đăng ký hộ kinh doanh): the wording the
 * wizard shows and the server prints (StreetBiz-BE `Form68Text`, same text). The commitment sentences
 * are written from the form's content and order, in its two variants (one person, or the members of a
 * household); compare them with the official .docx before relying on them word for word.
 */
import { ApiError } from '@/core/api/problem';

export const FORM68_SECTIONS = {
  owner: 'Chủ hộ kinh doanh',
  name: '1. Tên hộ kinh doanh',
  premises: '2. Trụ sở của hộ kinh doanh',
  lines: '3. Ngành, nghề kinh doanh',
  capital: '4. Vốn kinh doanh',
  tax: '5. Thông tin đăng ký thuế',
  form: '6. Chủ thể thành lập hộ kinh doanh',
  members: '7. Thông tin về các thành viên hộ gia đình đăng ký hộ kinh doanh',
  commitments: 'Cam kết',
} as const;

const subject = (household: boolean) =>
  household ? 'Bản thân và các thành viên hộ gia đình' : 'Bản thân';

export type CommitmentKey = 'commitDataSharing' | 'commitEligibility' | 'commitPremises' | 'commitTruthful';

/** The four commitments, (c) only when the household trades at its premises. */
export function commitments(
  household: boolean,
  noFixedLocation: boolean,
): { key: CommitmentKey; text: string }[] {
  return [
    {
      key: 'commitDataSharing',
      text: `${subject(household)} đồng ý chia sẻ thông tin cá nhân trong Cơ sở dữ liệu quốc gia về dân cư với cơ quan đăng ký kinh doanh cấp xã và cơ quan quản lý nhà nước về đăng ký kinh doanh để phục vụ công tác quản lý nhà nước về đăng ký hộ kinh doanh;`,
    },
    {
      key: 'commitEligibility',
      text: `${subject(household)} không kinh doanh ngành, nghề bị cấm theo quy định của pháp luật; không đồng thời là chủ hộ kinh doanh hoặc thành viên hộ gia đình đăng ký hộ kinh doanh khác; không là chủ doanh nghiệp tư nhân;`,
    },
    ...(noFixedLocation
      ? []
      : [
          {
            key: 'commitPremises' as const,
            text: 'Trụ sở hộ kinh doanh thuộc quyền sử dụng hợp pháp của hộ kinh doanh và được sử dụng đúng mục đích theo quy định của pháp luật;',
          },
        ]),
    {
      key: 'commitTruthful',
      text: 'Chịu trách nhiệm trước pháp luật về tính hợp pháp, chính xác và trung thực của nội dung đăng ký trên.',
    },
  ];
}

/** "HỘ KINH DOANH …" as the form prints the name (the server derives the same). */
export function householdBusinessName(name: string): string {
  const tidy = name.trim().replace(/\s+/g, ' ');
  if (!tidy) return 'HỘ KINH DOANH …';
  const upper = tidy.toLocaleUpperCase('vi-VN');
  const stripped = upper.replace(/^(HỘ KINH DOANH|HKD)\s+/, '');
  return `HỘ KINH DOANH ${stripped}`;
}

const ONES = ['không', 'một', 'hai', 'ba', 'bốn', 'năm', 'sáu', 'bảy', 'tám', 'chín'];

function threeDigits(n: number, full: boolean): string {
  const h = Math.floor(n / 100);
  const t = Math.floor((n % 100) / 10);
  const u = n % 10;
  const out: string[] = [];
  if (h > 0 || full) out.push(`${ONES[h]} trăm`);
  if (t === 0 && u > 0 && (h > 0 || full)) out.push('lẻ');
  if (t === 1) out.push('mười');
  else if (t > 1) out.push(`${ONES[t]} mươi`);
  if (u > 0) {
    if (u === 1 && t > 1) out.push('mốt');
    else if (u === 5 && t > 0) out.push('lăm');
    else if (u === 4 && t > 1) out.push('tư');
    else out.push(ONES[u]!);
  }
  return out.join(' ');
}

/** "Bằng chữ" for a VND amount: 25500000 → "Hai mươi lăm triệu năm trăm nghìn đồng". */
export function vndInWords(amount: number): string {
  if (!Number.isFinite(amount) || amount < 0) return '';
  const n = Math.floor(amount);
  if (n === 0) return 'Không đồng';
  const units = ['', ' nghìn', ' triệu', ' tỷ'];
  const groups: number[] = [];
  for (let rest = n; rest > 0; rest = Math.floor(rest / 1000)) groups.push(rest % 1000);
  const parts: string[] = [];
  for (let i = groups.length - 1; i >= 0; i--) {
    const g = groups[i]!;
    if (g === 0) continue;
    const full = i < groups.length - 1;
    parts.push(threeDigits(g, full) + units[i % 4]! + (i >= 4 ? ' tỷ'.repeat(Math.floor(i / 4)) : ''));
  }
  const text = parts.join(' ').replace(/\s+/g, ' ').trim();
  return `${text.charAt(0).toLocaleUpperCase('vi-VN')}${text.slice(1)} đồng`;
}

/** One finding of the server's filing check, with its HKD code and the field it concerns. */
export type FilingProblem = { field: string; code: string | null; message: string };

/** Every finding of a refused filing (400 field → messages), in the order the server gave them. */
export function filingProblems(error: unknown): FilingProblem[] {
  if (!(error instanceof ApiError)) return [];
  return Object.entries(error.fieldErrors).flatMap(([field, messages]) =>
    messages.map((message) => ({
      field,
      code: /^(HKD-\d+)/.exec(message)?.[1] ?? null,
      message,
    })),
  );
}

/** The wizard step that holds a server field, for "jump to the field" (the app's five steps). */
export function stepOfField(field: string): 'type' | 'owner' | 'details' | 'business' | 'documents' {
  const f = field.toLowerCase().split(/[.[]/)[0]!;
  if (['entryroute', 'vendortype', 'lowincomedeclared', 'householdbusinesscode', 'existingcertificateissuedon', 'existingcertificateissuer'].includes(f)) return 'type';
  if (
    f.startsWith('owner') ||
    f.startsWith('id') ||
    f.startsWith('householdmember') ||
    ['permanentaddress', 'currentaddress', 'contactaddress', 'ocrconfirmed', 'ethnicityconsent', 'registrationform', 'foodsafetycommitment'].includes(f)
  )
    return 'owner';
  if (f.startsWith('businessline') || ['capitalamount', 'laborcount', 'plannedstartdate', 'taxnoticeaddress', 'vatmethod'].includes(f)) return 'business';
  if (f.startsWith('commit') || f === 'evidence') return 'documents';
  return 'details';
}
