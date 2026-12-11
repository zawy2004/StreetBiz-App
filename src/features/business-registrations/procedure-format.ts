/** "Còn 2 ngày làm việc" / "Đến hạn trả kết quả hôm nay" / "Quá hạn 1 ngày làm việc"; ≤ 1 day is urgent. Same as web. */
export function workingDaysLabel(left: number | null | undefined): { text: string; urgent: boolean } | null {
  if (left == null) return null;
  if (left < 0) return { text: `Quá hạn ${-left} ngày làm việc`, urgent: true };
  if (left === 0) return { text: 'Đến hạn trả kết quả hôm nay', urgent: true };
  return { text: `Còn ${left} ngày làm việc`, urgent: left <= 1 };
}
