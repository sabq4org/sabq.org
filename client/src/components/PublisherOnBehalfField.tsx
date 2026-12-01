import { useState } from "react";
import { Check, ChevronDown, Info, Lock } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  publisherChargeLine,
  publisherMoveLine,
  publisherOptionSubtitle,
  type PublisherChoicesResponse,
} from "@shared/publisherOnBehalf";

const SABQ_OPTION_LABEL = "خبر سبق (بدون ناشر)";

/**
 * حقل «الناشر» في محرر الخبر (النشر نيابة عن الناشرين، 2026-12-01).
 * - ناشر واحد مسموح: زرّان (الناشر / خبر سبق) بلا قائمة.
 * - أكثر: قائمة بالبحث، وتحت كل ناشر رصيده.
 * الخادم يتحقق من الاختيار ومن الرصيد عند النشر؛ هذا العرض للمساعدة فقط.
 */
export function PublisherOnBehalfField({
  choices,
  value,
  onChange,
  locked,
  publishedPublisherId,
}: {
  choices: PublisherChoicesResponse;
  value: string | null;
  onChange: (value: string | null) => void;
  /** بعد نشر الخبر لا يتغير ناشره. */
  locked?: boolean;
  /** خبر منشور (مسؤول النظام فقط يصل هنا دون قفل): ناشره الحالي، لعرض نقل الخصم. */
  publishedPublisherId?: string | null;
}) {
  const [open, setOpen] = useState(false);
  const publishers = Array.isArray(choices.publishers) ? choices.publishers : [];
  const selected = value ? publishers.find((p) => p.id === value) ?? null : null;
  const singleMode = publishers.length === 1 && !locked;
  const isPublished = publishedPublisherId !== undefined;
  const nameOf = (id: string | null) => (id ? publishers.find((p) => p.id === id)?.name ?? "الناشر السابق" : null);
  const moveLine = isPublished && (value ?? null) !== (publishedPublisherId ?? null)
    ? publisherMoveLine(nameOf(publishedPublisherId ?? null), nameOf(value ?? null))
    : "";

  return (
    <div className="space-y-1.5" data-testid="publisher-on-behalf-field">
      <Label className="text-xs font-semibold text-muted-foreground">الناشر</Label>

      {locked ? (
        <div className="flex items-center justify-between rounded-full border border-border/60 bg-muted/40 px-4 py-2 text-sm font-semibold">
          <span>{selected?.name ?? (value ? "ناشر" : SABQ_OPTION_LABEL)}</span>
          <Lock className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
        </div>
      ) : singleMode ? (
        <div className="flex gap-2" role="radiogroup" aria-label="الناشر">
          {[{ id: publishers[0].id, name: publishers[0].name, disabled: !publishers[0].canPublish }, { id: null, name: "خبر سبق", disabled: false }].map((opt) => {
            const active = (opt.id ?? null) === (value ?? null);
            return (
              <button
                key={opt.id ?? "sabq"}
                type="button"
                role="radio"
                aria-checked={active}
                disabled={opt.disabled}
                onClick={() => onChange(opt.id)}
                className={cn(
                  "h-10 flex-1 rounded-full text-sm font-semibold transition-colors disabled:opacity-50",
                  active ? "bg-primary text-primary-foreground shadow-sm" : "bg-muted/60 text-foreground hover:bg-muted",
                )}
                data-testid={`publisher-choice-${opt.id ?? "sabq"}`}
              >
                {opt.name}
              </button>
            );
          })}
        </div>
      ) : (
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <Button
              type="button"
              variant="outline"
              role="combobox"
              aria-expanded={open}
              className="h-10 w-full justify-between rounded-full font-semibold"
              data-testid="publisher-on-behalf-trigger"
            >
              <span className="truncate">{selected?.name ?? SABQ_OPTION_LABEL}</span>
              <ChevronDown className="h-4 w-4 shrink-0 opacity-60" aria-hidden="true" />
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-[--radix-popover-trigger-width] min-w-[280px] p-0" align="start" dir="rtl">
            <Command>
              <CommandInput placeholder="ابحث عن ناشر" />
              <CommandList>
                <CommandEmpty>لا يوجد ناشر بهذا الاسم</CommandEmpty>
                <CommandGroup>
                  <CommandItem
                    value={SABQ_OPTION_LABEL}
                    onSelect={() => { onChange(null); setOpen(false); }}
                    className="flex items-center justify-between py-2"
                  >
                    <span className="flex flex-col">
                      <span className="font-semibold">{SABQ_OPTION_LABEL}</span>
                      <span className="text-xs text-muted-foreground">لا يُخصم من أي رصيد</span>
                    </span>
                    {value === null && <Check className="h-4 w-4 text-primary" aria-hidden="true" />}
                  </CommandItem>
                  {publishers.map((p) => (
                    <CommandItem
                      key={p.id}
                      value={p.name}
                      disabled={!p.canPublish}
                      onSelect={() => { if (p.canPublish) { onChange(p.id); setOpen(false); } }}
                      className="flex items-center justify-between py-2"
                      data-testid={`publisher-option-${p.id}`}
                    >
                      <span className="flex flex-col">
                        <span className="font-semibold">{p.name}</span>
                        <span className={cn("text-xs", p.canPublish ? "text-muted-foreground" : "text-red-700")}>
                          {publisherOptionSubtitle(p)}
                        </span>
                      </span>
                      {value === p.id && <Check className="h-4 w-4 text-primary" aria-hidden="true" />}
                    </CommandItem>
                  ))}
                </CommandGroup>
              </CommandList>
            </Command>
          </PopoverContent>
        </Popover>
      )}

      {!locked && moveLine && (
        <p className="flex items-start gap-1.5 rounded-2xl bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-800" data-testid="publisher-move-line">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          {moveLine}
        </p>
      )}
      {!locked && !isPublished && selected && (
        <p className="flex items-start gap-1.5 rounded-2xl bg-primary/10 px-3 py-2 text-xs leading-relaxed text-primary" data-testid="publisher-charge-line">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          {publisherChargeLine(selected)}
        </p>
      )}
      {!locked && singleMode && (
        <p className="text-xs text-muted-foreground">لك ناشر واحد مسموح. اختر «خبر سبق» إن كان الخبر لسبق.</p>
      )}
    </div>
  );
}
