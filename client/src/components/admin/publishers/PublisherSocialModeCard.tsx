import { useMutation, useQueryClient } from "@tanstack/react-query";
import { PenLine, Share2 } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { cn } from "@/lib/utils";

type Mode = "off" | "approval" | "direct";

const OPTIONS: Array<{ value: Mode; title: string; hint: string }> = [
  { value: "off", title: "مغلق", hint: "لا يظهر زر النشر الاجتماعي للوكالة." },
  { value: "approval", title: "بموافقة سبق", hint: "كل تغريدة تنتظر موافقتكم في صفحة النشر الاجتماعي." },
  {
    value: "direct",
    title: "نشر مباشر",
    hint: "تنشر الوكالة فورًا أو تجدول بلا موافقة. تبقى كل تغريدة في سجل النشر الاجتماعي.",
  },
];

/** إعداد النشر الاجتماعي للوكالة: مغلق، أو بموافقة سبق (الافتراضي)، أو نشر مباشر. */
export function PublisherSocialModeCard({
  publisherId,
  mode,
  variant = "card",
}: {
  publisherId: string;
  mode: string | null | undefined;
  /** row = صف داخل مجموعة «النشر على حساب سبق في إكس» في ملف الوكالة */
  variant?: "card" | "portal" | "row";
}) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const current: Mode = mode === "off" || mode === "direct" ? mode : "approval";

  const save = useMutation({
    mutationFn: (next: Mode) =>
      apiRequest(`/api/admin/publishers/${publisherId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ socialPublishMode: next }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [`/api/admin/publishers/${publisherId}`] });
      toast({ title: "حُفظ إعداد النشر الاجتماعي" });
    },
    onError: () => toast({ title: "خطأ", description: "تعذر حفظ الإعداد", variant: "destructive" }),
  });

  if (variant === "row") {
    const label = current === "direct" ? "فوري" : current === "approval" ? "بموافقة" : "مغلق";
    const hint =
      current === "direct"
        ? "منشورات أخبارها على حساب سبق تخرج دون مراجعة. غيّرها إلى «بموافقة» لتمر على أطلس أولًا."
        : current === "approval"
          ? "كل منشور لخبر من أخبارها ينتظر موافقتكم قبل أن يخرج."
          : "لا يظهر للوكالة زر طلب تغريدة لأخبارها.";
    return (
      <div className="pp-row" style={{ flexWrap: "wrap" }} data-pp-target="social">
        <div className="pp-ico c-b">
          <Share2 className="h-[18px] w-[18px]" />
        </div>
        <div className="pp-tx" style={{ minWidth: 200 }}>
          <b>تغريدات أخبار الوكالة: {label}</b>
          <small>{hint}</small>
        </div>
        <ModeSeg value={current} disabled={save.isPending} onPick={(m) => save.mutate(m)} label="تغريدات أخبار الوكالة" testPrefix="radio-social" />
      </div>
    );
  }

  if (variant === "portal") {
    const label = current === "direct" ? "فوري" : current === "approval" ? "بموافقة" : "مغلق";
    const hint =
      current === "direct"
        ? "منشورات الوكالة على حسابات سبق تخرج دون مراجعة. غيّرها إلى «بموافقة» لتمر على أطلس أولًا."
        : current === "approval"
          ? "كل منشور للوكالة ينتظر موافقتكم في صفحة النشر الاجتماعي قبل أن يخرج."
          : "لا يظهر زر النشر الاجتماعي للوكالة.";
    return (
      <div className="pp-grp" style={{ marginTop: 16 }} data-pp-target="social">
        <div className="pp-row" style={{ flexWrap: "wrap" }}>
          <div className="pp-ico c-b">
            <Share2 className="h-[18px] w-[18px]" />
          </div>
          <div className="pp-tx" style={{ minWidth: 200 }}>
            <b>النشر الاجتماعي: {label}</b>
            <small>{hint}</small>
          </div>
          <div className="pp-seg" style={{ background: "var(--pp-hair)" }} role="radiogroup" aria-label="النشر الاجتماعي">
            {(["off", "approval", "direct"] as const).map((m) => (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={current === m}
                className={current === m ? "on" : ""}
                disabled={save.isPending}
                onClick={() => current !== m && save.mutate(m)}
                data-testid={`radio-social-${m}`}
              >
                {m === "direct" ? "فوري" : m === "approval" ? "بموافقة" : "مغلق"}
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <Card className="border-border/60 shadow-none">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <Share2 className="h-4 w-4 text-muted-foreground" />
          النشر الاجتماعي (X)
        </CardTitle>
      </CardHeader>
      <CardContent>
        <RadioGroup
          value={current}
          onValueChange={(v) => save.mutate(v as Mode)}
          disabled={save.isPending}
          className="grid gap-2"
          dir="rtl"
        >
          {OPTIONS.map((o) => (
            <Label
              key={o.value}
              htmlFor={`social-mode-${o.value}`}
              className={cn(
                "flex cursor-pointer items-start gap-3 rounded-xl border border-border/60 p-3 font-normal transition-colors hover:bg-muted/40",
                current === o.value && "border-primary/60 bg-primary/[0.04]",
              )}
            >
              <RadioGroupItem value={o.value} id={`social-mode-${o.value}`} className="mt-0.5 shrink-0" data-testid={`radio-social-${o.value}`} />
              <span className="space-y-0.5 text-right">
                <span className="block text-sm font-medium">{o.title}</span>
                <span className="block text-xs leading-relaxed text-muted-foreground">{o.hint}</span>
              </span>
            </Label>
          ))}
        </RadioGroup>
      </CardContent>
    </Card>
  );
}

function ModeSeg({
  value,
  disabled,
  onPick,
  label,
  testPrefix,
}: {
  value: Mode;
  disabled: boolean;
  onPick: (m: Mode) => void;
  label: string;
  testPrefix: string;
}) {
  return (
    <div className="pp-pseg" role="radiogroup" aria-label={label}>
      {(["off", "approval", "direct"] as const).map((m) => (
        <button
          key={m}
          type="button"
          role="radio"
          aria-checked={value === m}
          className={value === m ? "on" : ""}
          disabled={disabled}
          onClick={() => value !== m && onPick(m)}
          data-testid={`${testPrefix}-${m}`}
        >
          {m === "direct" ? "فوري" : m === "approval" ? "بموافقة" : "مغلق"}
        </button>
      ))}
    </div>
  );
}

/**
 * إعداد «التغريدات المفردة» للوكالة (تغريدة لا ترتبط بخبر)، مستقل عن تغريدات
 * الأخبار. الافتراضي لكل الوكالات: مغلق.
 */
export function PublisherFreeTweetModeRow({ publisherId, mode }: { publisherId: string; mode: string | null | undefined }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const current: Mode = mode === "approval" || mode === "direct" ? mode : "off";

  const save = useMutation({
    mutationFn: (next: Mode) =>
      apiRequest(`/api/admin/publishers/${publisherId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ freeTweetMode: next }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [`/api/admin/publishers/${publisherId}`] });
      toast({ title: "حُفظ إعداد التغريدات المفردة" });
    },
    onError: () => toast({ title: "خطأ", description: "تعذر حفظ الإعداد", variant: "destructive" }),
  });

  const label = current === "direct" ? "فوري" : current === "approval" ? "بموافقة" : "مغلق";
  const hint =
    current === "off"
      ? "لا يظهر للوكالة زر «تغريدة جديدة». تبقى تغريدات أخبارها كما هي."
      : current === "approval"
        ? "تكتب الوكالة تغريدة لا تخص خبرًا، وتصلكم في «النشر الاجتماعي» بوسم «تغريدة مفردة» لتوافقوا أو تعتذروا."
        : "تكتب الوكالة تغريدة لا تخص خبرًا وتنشرها أو تجدولها على حساب سبق دون مراجعة. تبقى في سجل النشر الاجتماعي.";
  return (
    <div className="pp-row" style={{ flexWrap: "wrap" }} data-pp-target="free-tweets">
      <div className="pp-ico c-v">
        <PenLine className="h-[18px] w-[18px]" />
      </div>
      <div className="pp-tx" style={{ minWidth: 200 }}>
        <b>
          التغريدات المفردة: {label}
          <span className="pp-tag t-v" style={{ marginInlineStart: 6 }}>
            جديد
          </span>
        </b>
        <small>{hint}</small>
      </div>
      <ModeSeg value={current} disabled={save.isPending} onPick={(m) => save.mutate(m)} label="التغريدات المفردة" testPrefix="radio-free-tweet" />
    </div>
  );
}
