/**
 * «25 منٹ پہلے» — وقت نسبي بالأوردو. date-fns لا يحمل لغة أوردية، وكانت صفحات
 * الأوردو تستعمل العربية (arSA) فتظهر «منذ 25 دقيقة».
 */
export function formatUrduTimeAgo(date: Date | string | number, now: Date = new Date()): string {
  const then = new Date(date).getTime();
  if (Number.isNaN(then)) return "";
  const sec = Math.max(0, Math.round((now.getTime() - then) / 1000));
  if (sec < 60) return "ابھی";
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min} منٹ پہلے`;
  const hours = Math.floor(min / 60);
  if (hours < 24) return `${hours} گھنٹے پہلے`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days} دن پہلے`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months} ماہ پہلے`;
  return `${Math.floor(days / 365)} سال پہلے`;
}
