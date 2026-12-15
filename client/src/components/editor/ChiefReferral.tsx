/**
 * «إحالة لرئيس التحرير» في محرر الأخبار (12-10). الخبر يُحفظ مسودة، ثم يُحال:
 * يبقى ظاهرًا عند مدراء المحتوى بشارة «محال»، ولا ينشره إلا رئيس التحرير أو
 * مسؤول النظام (القفل من الخادم: services/publishReferralService.ts).
 * التصور المعتمد: https://claude.ai/artifact/RthDMGeuSYgskUQxafEQDk
 */
import { useEffect, useState } from "react";
import { CornerUpLeft, Loader2, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { REFERRAL_NOTE_MAX_LENGTH, type PublishHoldSummary } from "@shared/publishBannedWords";

export const REFERRAL_PURPLE = "#6D5BD0";
export const REFERRAL_SOFT = "#F1EEFD";

export type ChiefReferralRequest = {
  requestedStatus: "published" | "scheduled";
  scheduledAt: string | null;
  note: string;
};

/** «2026-12-10T09:30» بتوقيت الجهاز، لحقل datetime-local. */
function toLocalInput(value: string | null | undefined): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function formatReferralTime(value: string | null | undefined): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const sameDay = date.toDateString() === new Date().toDateString();
  const time = date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false });
  return sameDay ? time : `${date.toLocaleDateString("en-CA")} ${time}`;
}

/** زر الإحالة بجانب «حفظ كمسودة» و«نشر». */
export function ChiefReferralButton({
  onClick,
  disabled,
  again,
  compact,
  testId,
}: {
  onClick: () => void;
  disabled?: boolean;
  again?: boolean;
  compact?: boolean;
  testId?: string;
}) {
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "no-min-touch-size h-9 gap-1.5 justify-center border-[#CFC6F6] bg-white font-semibold text-[#6D5BD0] hover:bg-[#F1EEFD] hover:text-[#5646B8] dark:bg-transparent",
        !compact && "w-full sm:w-auto sm:gap-2",
      )}
      data-testid={testId ?? "button-refer-chief"}
    >
      <CornerUpLeft className="h-4 w-4" />
      {compact ? "إحالة" : again ? "أحِل مجددًا" : "إحالة لرئيس التحرير"}
    </Button>
  );
}

export function ChiefReferralDialog({
  open,
  onOpenChange,
  defaultScheduledAt,
  submitting,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultScheduledAt?: string | null;
  submitting: boolean;
  onSubmit: (request: ChiefReferralRequest) => void;
}) {
  const [mode, setMode] = useState<"published" | "scheduled">("published");
  const [when, setWhen] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const initial = toLocalInput(defaultScheduledAt);
    setMode(initial ? "scheduled" : "published");
    setWhen(initial);
    setError(null);
  }, [open, defaultScheduledAt]);

  const submit = () => {
    if (mode === "scheduled") {
      const date = when ? new Date(when) : null;
      if (!date || Number.isNaN(date.getTime())) return setError("حدّد موعد النشر المطلوب");
      if (date.getTime() <= Date.now()) return setError("الموعد المطلوب مضى، اختر موعدًا قادمًا");
      onSubmit({ requestedStatus: "scheduled", scheduledAt: date.toISOString(), note: note.trim() });
      return;
    }
    onSubmit({ requestedStatus: "published", scheduledAt: null, note: note.trim() });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent dir="rtl" className="max-w-[400px] rounded-[20px] p-5" data-testid="dialog-refer-chief">
        <DialogHeader className="text-right">
          <DialogTitle className="text-[17px] font-bold">إحالة لرئيس التحرير</DialogTitle>
          <DialogDescription className="text-[13px] leading-6">
            يُحفظ الخبر مسودة، ويصل رئيس التحرير تنبيه. يبقى عندك بحالة «محال» وتقدر تعدّله.
          </DialogDescription>
        </DialogHeader>
        <div className="flex rounded-full bg-[#F1F5F9] p-1" role="radiogroup" aria-label="توقيت النشر المطلوب">
          {([
            ["published", "ينشر فورًا"],
            ["scheduled", "بموعد"],
          ] as const).map(([value, label]) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={mode === value}
              onClick={() => { setMode(value); setError(null); }}
              className={cn(
                "h-9 flex-1 rounded-full text-[13px] font-semibold transition",
                mode === value ? "bg-white text-[#1B2B3A] shadow-sm" : "text-[#6B7C8F]",
              )}
              data-testid={`refer-mode-${value}`}
            >
              {label}
            </button>
          ))}
        </div>
        {mode === "scheduled" && (
          <input
            type="datetime-local"
            value={when}
            onChange={(event) => { setWhen(event.target.value); setError(null); }}
            className="h-11 w-full rounded-[14px] border border-[#DCE4EC] px-3 text-[15px] text-[#1B2B3A]"
            aria-label="الموعد المطلوب"
            dir="ltr"
            data-testid="input-refer-when"
          />
        )}
        <textarea
          rows={3}
          value={note}
          maxLength={REFERRAL_NOTE_MAX_LENGTH}
          onChange={(event) => setNote(event.target.value)}
          placeholder="ملاحظة لرئيس التحرير (اختياري)"
          className="w-full resize-none rounded-[14px] border border-[#DCE4EC] px-3 py-2.5 text-[15px] text-[#1B2B3A]"
          data-testid="input-refer-note"
        />
        {error ? <p className="text-[13px] font-semibold text-[#C2413B]">{error}</p> : null}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" size="sm" className="rounded-full" onClick={() => onOpenChange(false)}>
            إلغاء
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={submitting}
            onClick={submit}
            className="gap-1.5 rounded-full bg-[#6D5BD0] text-white hover:bg-[#5D4CC0]"
            data-testid="button-refer-send"
          >
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            أحِل الآن
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** شريط الحالة تحت شريط المحرر: «محال لرئيس التحرير · بانتظار قراره». */
export function ChiefReferralBanner({
  hold,
  canApprove,
  withdrawing,
  onWithdraw,
}: {
  hold: PublishHoldSummary;
  canApprove: boolean;
  withdrawing: boolean;
  onWithdraw: () => void;
}) {
  if (hold.status === "returned") {
    return (
      <div className="mb-4 flex flex-wrap items-center gap-3 rounded-2xl bg-[#FFF4E0] px-4 py-3 text-sm text-[#1B2B3A]" data-testid="banner-referral-returned">
        <span className="rounded-full bg-white/70 px-3 py-0.5 text-xs font-bold text-[#B45309]">أعاده رئيس التحرير</span>
        <span className="min-w-0 basis-full sm:basis-0 sm:flex-1">{hold.returnNote ? `«${hold.returnNote}»` : "عدّل الخبر ثم أحِله مجددًا إن لزم."}</span>
      </div>
    );
  }
  const when = hold.requestedStatus === "scheduled" && hold.requestedScheduledAt
    ? `بموعد ${formatReferralTime(hold.requestedScheduledAt)}`
    : "فورًا";
  return (
    <div className="mb-4 flex flex-wrap items-center gap-3 rounded-2xl border border-[#E2DBFA] bg-[#F1EEFD] px-4 py-3 text-sm text-[#1B2B3A]" data-testid="banner-referral-pending">
      <span className="inline-flex items-center gap-1.5 rounded-full bg-white/70 px-3 py-0.5 text-xs font-bold text-[#6D5BD0]">
        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#6D5BD0] motion-reduce:animate-none" />
        محال لرئيس التحرير
      </span>
      <span className="order-last min-w-0 basis-full sm:order-none sm:basis-0 sm:flex-1">
        {hold.createdAt ? `أُحيل ${formatReferralTime(hold.createdAt)} · ` : ""}
        <b className="text-[#6D5BD0]">{canApprove ? "قرار النشر لك" : "بانتظار قراره"}</b>
        {` · طُلب النشر ${when}`}
        {hold.requestNote ? <span className="text-[#6B7C8F]"> · «{hold.requestNote}»</span> : null}
      </span>
      {!canApprove && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onWithdraw}
          disabled={withdrawing}
          className="h-8 gap-1.5 rounded-full text-[#0B6FA8]"
          data-testid="button-referral-withdraw"
        >
          {withdrawing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Undo2 className="h-4 w-4" />}
          سحب الإحالة
        </Button>
      )}
    </div>
  );
}
