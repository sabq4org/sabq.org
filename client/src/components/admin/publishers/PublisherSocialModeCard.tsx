import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Share2 } from "lucide-react";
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
  variant?: "card" | "portal";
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
