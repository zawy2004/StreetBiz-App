import type { TaxIndustryRateDto, TaxPolicyDto } from '@/core/api/tax-api';
import { parseDigits } from '@/features/tax/tax-format';

/** The admin's new-version form for a tax policy, and the checks it must pass (the web's same rules). */
export type RateForm = { code: string; name: string; vat: string; pit: string; note: string };

export type TaxPolicyForm = {
  taxYear: string;
  legalBasis: string;
  revenueThreshold: string;
  eInvoiceThreshold: string;
  group2Ceiling: string;
  group3Ceiling: string;
  pitDeductsThreshold: boolean;
  pitG2: string;
  pitG3: string;
  pitG4: string;
  noticeMonth: string;
  noticeDay: string;
  warnPercent: string;
  note: string;
  rates: RateForm[];
};

/** Percent text ("1,5") ↔ ratio (0.015). */
export const toPercentText = (ratio: number) => String(Number((ratio * 100).toFixed(2))).replace('.', ',');
export const toRatio = (text: string) => Number((Number(text.replace(',', '.')) / 100).toFixed(4));
export const validPercent = (text: string) => {
  const value = Number(text.replace(',', '.'));
  return text.trim() !== '' && Number.isFinite(value) && value >= 0 && value <= 100;
};

export function formFrom(policy: TaxPolicyDto): TaxPolicyForm {
  return {
    taxYear: String(policy.taxYear),
    legalBasis: policy.legalBasis,
    revenueThreshold: String(policy.revenueThreshold),
    eInvoiceThreshold: String(policy.eInvoiceThreshold),
    group2Ceiling: String(policy.group2Ceiling),
    group3Ceiling: String(policy.group3Ceiling),
    pitDeductsThreshold: policy.pitDeductsThreshold,
    pitG2: toPercentText(policy.pitProfitRateG2),
    pitG3: toPercentText(policy.pitProfitRateG3),
    pitG4: toPercentText(policy.pitProfitRateG4),
    noticeMonth: String(policy.annualNoticeMonth),
    noticeDay: String(policy.annualNoticeDay),
    warnPercent: toPercentText(policy.warnRatio),
    note: policy.note ?? '',
    rates: policy.rates.map((rate) => ({
      code: rate.code,
      name: rate.name,
      vat: toPercentText(rate.vatRate),
      pit: toPercentText(rate.pitRate),
      note: rate.note ?? '',
    })),
  };
}

/** The messages a form can be published with; empty when it is ready. */
export function problems(form: TaxPolicyForm): string[] {
  const list: string[] = [];
  const year = Number(form.taxYear);
  if (!Number.isInteger(year) || year < 2026 || year > 2100) list.push('Năm áp dụng từ 2026 đến 2100.');
  if (form.legalBasis.trim() === '') list.push('Nhập căn cứ pháp lý.');
  const [t, e, g2, g3] = [form.revenueThreshold, form.eInvoiceThreshold, form.group2Ceiling, form.group3Ceiling].map(parseDigits);
  if (!t || !e || !g2 || !g3) list.push('Các mốc tiền phải lớn hơn 0.');
  else if (!(g2! > t! && g3! > g2!)) list.push('Các mốc phải tăng dần: ngưỡng < trần nhóm 2 < trần nhóm 3.');
  if (![form.pitG2, form.pitG3, form.pitG4, form.warnPercent].every(validPercent)) list.push('Các tỷ lệ phải từ 0 đến 100%.');
  else if (toRatio(form.warnPercent) <= 0 || toRatio(form.warnPercent) >= 1) list.push('Tỷ lệ cảnh báo phải lớn hơn 0% và nhỏ hơn 100%.');
  const [month, day] = [Number(form.noticeMonth), Number(form.noticeDay)];
  if (!Number.isInteger(month) || month < 1 || month > 12 || !Number.isInteger(day) || day < 1 || day > 31)
    list.push('Ngày hạn thông báo không hợp lệ.');
  const codes = form.rates.map((rate) => rate.code.trim());
  if (!codes.includes('FOOD_SERVICE') || !codes.includes('OTHER')) list.push('Cần có ngành ăn uống (mã FOOD_SERVICE) và ngành khác (mã OTHER).');
  if (new Set(codes).size !== codes.length) list.push('Mã ngành không được trùng.');
  if (form.rates.some((rate) => !/^[A-Z0-9_]{2,30}$/.test(rate.code.trim()) || rate.name.trim() === '' || !validPercent(rate.vat) || !validPercent(rate.pit)))
    list.push('Mỗi ngành cần mã (chữ in hoa, số, gạch dưới), tên và tỷ lệ hợp lệ.');
  return list;
}

export function toRequest(form: TaxPolicyForm) {
  return {
    taxYear: Number(form.taxYear),
    legalBasis: form.legalBasis.trim(),
    revenueThreshold: parseDigits(form.revenueThreshold),
    eInvoiceThreshold: parseDigits(form.eInvoiceThreshold),
    group2Ceiling: parseDigits(form.group2Ceiling),
    group3Ceiling: parseDigits(form.group3Ceiling),
    pitDeductsThreshold: form.pitDeductsThreshold,
    pitProfitRateG2: toRatio(form.pitG2),
    pitProfitRateG3: toRatio(form.pitG3),
    pitProfitRateG4: toRatio(form.pitG4),
    annualNoticeMonth: Number(form.noticeMonth),
    annualNoticeDay: Number(form.noticeDay),
    warnRatio: toRatio(form.warnPercent),
    note: form.note.trim() || null,
    rates: form.rates.map<TaxIndustryRateDto>((rate) => ({
      code: rate.code.trim(),
      name: rate.name.trim(),
      vatRate: toRatio(rate.vat),
      pitRate: toRatio(rate.pit),
      note: rate.note.trim() || null,
    })),
  };
}
