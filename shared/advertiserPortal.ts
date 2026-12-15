/**
 * لوحة المعلن (/advertise/dashboard): الأنواع والمنطق الصافي المشترك بين الخادم والواجهة.
 * النموذج المعتمد: https://claude.ai/artifact/5UC7wY18GGGWfXK5qzSxAU
 */
import type { SabqAdKind, SabqAdOrderStatus, SabqAdPlacement } from "./sabqAds";

/** يميّز إيقاف المعلن عن إيقاف فريق سبق (المعلن يستأنف ما أوقفه هو فقط). */
export const ADVERTISER_PAUSE_MARK = "advertiser_paused";

export interface PortalAd {
  id: string;
  title: string;
  description: string | null;
  imageUrl: string;
  destinationUrl: string;
  callToAction: string | null;
  placement: SabqAdPlacement;
  adKind: SabqAdKind;
  status: SabqAdOrderStatus;
  pausedByAdvertiser: boolean;
  rejectionReason: string | null;
  goal: number | null;
  viewable: number;
  /** ظهور النظام القديم (قبل احتساب الظهور الفعلي). */
  legacyImpressions: number;
  clicks: number;
  ctr: number;
  percent: number;
  expectedDoneDay: string | null;
  /** يوم البدء (ISO)، أو موعده المختار إن لم يحن بعد. */
  startDate: string | null;
  /** ما صُرف حتى الآن قبل الضريبة، وتكلفة النقرة الفعلية (هللات). */
  spentHalalas: number | null;
  cpcHalalas: number | null;
  paidHalalas: number;
  reportToken: string | null;
  createdAt: string;
  endedAt: string | null;
  /** الظهور الفعلي لآخر 7 أيام، الأقدم أولًا. */
  last7: number[];
}

export interface PortalData {
  profile: { name: string; company: string | null; email: string; phone: string | null };
  kpis: { live: number; viewable: number; clicks: number; ctr: number };
  week: { viewable: number; clicks: number; prevClicks: number; changePercent: number | null };
  ads: PortalAd[];
}

export type ReceiptState = "paid" | "refund_due";

export interface PortalReceipt {
  id: string;
  number: string;
  createdAt: string;
  adId: string | null;
  adTitle: string | null;
  packageName: string | null;
  impressions: number | null;
  baseHalalas: number;
  vatHalalas: number;
  totalHalalas: number;
  state: ReceiptState;
  chargeRef: string | null;
}

/** نسبة التغير بين أسبوعين، أو null إن لم يكن هناك أسبوع سابق نقارن به. */
export function weekChangePercent(current: number, previous: number): number | null {
  if (!previous || previous <= 0) return null;
  return Math.round(((current - previous) / previous) * 100);
}

/** يفصل الإجمالي إلى مبلغ قبل الضريبة وضريبة 15%، مفضّلًا ما حُفظ وقت الدفع. */
export function splitReceiptAmounts(totalHalalas: number, meta?: Record<string, unknown> | null): { base: number; vat: number; total: number } {
  const base = Number(meta?.baseAmount);
  const vat = Number(meta?.vatAmount);
  if (Number.isFinite(base) && Number.isFinite(vat) && base > 0 && base + vat === totalHalalas) return { base, vat, total: totalHalalas };
  const b = Math.round(totalHalalas / 1.15);
  return { base: b, vat: totalHalalas - b, total: totalHalalas };
}

/** رقم إيصال قصير ثابت من معرّف العملية. */
export function receiptNumber(id: string, createdAt: Date | string): string {
  const d = new Date(createdAt);
  const ymd = Number.isNaN(d.getTime()) ? "00000000" : d.toISOString().slice(0, 10).replace(/-/g, "");
  return `SQ-${ymd}-${id.replace(/-/g, "").slice(0, 6).toUpperCase()}`;
}

/** يخفي معظم مرجع عملية الدفع. */
export function maskChargeRef(ref: string | null | undefined): string | null {
  if (!ref) return null;
  return ref.length <= 6 ? ref : `•••${ref.slice(-6)}`;
}
