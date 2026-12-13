import { formatGregorian } from "../mawaeed/dates";
import type { MawaeedCard } from "../mawaeed/present";

export type PaymentChange = {
  from: string;
  to: string;
  reason: string;
  sourceTitle: string;
  sourceUrl: string;
};

/** Compare a published Ministry payment to its normal 27th. Never publish audit snapshots. */
export function salaryChanges(cards: MawaeedCard[]): PaymentChange[] {
  return cards.flatMap((card): PaymentChange[] => {
    if (card.kind !== "salary" || card.certainty !== "confirmed" || !card.sourceTitle ||
        !/^https:\/\/(?:www\.)?mof\.gov\.sa\//i.test(card.sourceUrl)) return [];
    const prefix = card.startsOn.slice(0, 8);
    const normal = prefix + "27";
    const weekday = new Date(normal + "T12:00:00+03:00").getUTCDay();
    const shifted = weekday === 5 ? "26" : weekday === 6 ? "28" : null;
    if (!shifted || card.startsOn !== prefix + shifted) return [];
    return [{
      from: formatGregorian(normal).label, to: card.gregorianLabel,
      reason: weekday === 5 ? "تقديم الصرف يومًا لموافقة الموعد المعتاد يوم الجمعة" : "تأخير الصرف يومًا لموافقة الموعد المعتاد يوم السبت",
      sourceTitle: card.sourceTitle, sourceUrl: card.sourceUrl,
    }];
  }).reverse();
}
