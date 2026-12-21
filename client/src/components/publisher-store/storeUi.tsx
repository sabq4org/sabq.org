/**
 * قطع مشتركة لصفحات «متجر الناشرين» (الناشر والإدارة).
 */
import type { ReactNode } from "react";
import { Infinity as InfinityIcon, MessageSquareText, Newspaper, Package, Sparkles } from "lucide-react";
import { STORE_CSS } from "./storeStyles";

export interface StoreItem {
  id: string;
  kind: "product" | "package" | string;
  name: string;
  description: string;
  newsCredits: number;
  newsUnlimited: boolean;
  tweetCredits: number;
  validityMonths: number;
  priceHalalas: number;
  compareAtHalalas: number | null;
  audience: "all" | "individual" | "organization" | string;
  badge: string | null;
  isActive: boolean;
  displayOrder: number;
  grantLabel: string;
}

export interface StoreOrderLine {
  itemId: string;
  name: string;
  kind: string;
  unitPriceHalalas: number;
  quantity: number;
  lineTotalHalalas: number;
  newsCredits: number;
  newsUnlimited: boolean;
  tweetCredits: number;
  validityMonths: number;
}

export interface StoreOrder {
  id: string;
  orderNumber: string;
  status: "pending_review" | "awaiting_payment" | "payment_submitted" | "paid" | "rejected" | "cancelled";
  statusLabel: string;
  step: number;
  lines: StoreOrderLine[];
  subtotalHalalas: number;
  vatHalalas: number;
  totalHalalas: number;
  grantLabel: string;
  note: string | null;
  rejectReason: string | null;
  hasReceipt: boolean;
  receiptAt: string | null;
  quote: { number: string; totalHalalas: number; uploadedAt: string } | null;
  invoice: { number: string; totalHalalas: number; uploadedAt: string } | null;
  createdAt: string | null;
  approvedAt: string | null;
  paidAt: string | null;
}

export const STORE_BOT_IMG = { sanad: "/desk-assets/mascots/scout.webp", bea: "/desk-assets/mascots/bea.webp" };

export function StoreStyles() {
  return <style>{STORE_CSS}</style>;
}

export const sar = (halalas: number) => (halalas / 100).toLocaleString("en-US", { maximumFractionDigits: 2 });

export function N({ children }: { children: ReactNode }) {
  return <span className="pp-num">{children}</span>;
}

/** أيقونة البند ولونها حسب ما يفتحه (مثل التصور). */
export function itemLook(i: Pick<StoreItem, "kind" | "newsCredits" | "newsUnlimited" | "tweetCredits">): { icon: ReactNode; cls: string } {
  if (i.kind === "package") return { icon: <Package />, cls: "c-g" };
  const news = i.newsUnlimited || i.newsCredits > 0;
  if (news && i.tweetCredits > 0) return { icon: <Sparkles />, cls: "c-a" };
  if (i.tweetCredits > 0) return { icon: <MessageSquareText />, cls: "c-v" };
  return { icon: <Newspaper />, cls: "c-b" };
}

export function monthsLabel(m: number): string {
  if (m === 1) return "شهر";
  if (m === 2) return "شهرين";
  if (m <= 10) return `${m} أشهر`;
  return `${m} شهرًا`;
}

/** شارات «ماذا يفتح» للباقة. */
export function GrantTags({ item }: { item: Pick<StoreItem, "newsCredits" | "newsUnlimited" | "tweetCredits" | "validityMonths"> }) {
  return (
    <div className="gets">
      {item.newsUnlimited ? (
        <span className="pp-tag t-g">
          <InfinityIcon />
          أخبار بلا حد
        </span>
      ) : item.newsCredits > 0 ? (
        <span className="pp-tag t-b">
          <Newspaper />
          <N>{item.newsCredits}</N> خبر
        </span>
      ) : null}
      {item.tweetCredits > 0 ? (
        <span className="pp-tag t-v">
          <MessageSquareText />
          <N>{item.tweetCredits}</N> تغريدة مفردة
        </span>
      ) : null}
      <span className="pp-tag t-n">{monthsLabel(item.validityMonths)}</span>
    </div>
  );
}

export const ORDER_STATUS_TAG: Record<StoreOrder["status"], string> = {
  pending_review: "t-b",
  awaiting_payment: "t-a",
  payment_submitted: "t-v",
  paid: "t-g",
  rejected: "t-r",
  cancelled: "t-n",
};

export function fmtDate(iso: string | null | undefined, withTime = false): string {
  if (!iso) return "";
  try {
    return new Date(iso).toLocaleString("ar-SA-u-ca-gregory-nu-latn", {
      day: "numeric",
      month: "long",
      ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}),
      timeZone: "Asia/Riyadh",
    });
  } catch {
    return "";
  }
}
