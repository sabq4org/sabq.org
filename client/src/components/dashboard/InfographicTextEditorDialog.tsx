import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Eye, EyeOff, Loader2, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { apiRequest, apiUrl } from "@/lib/queryClient";
import { cn } from "@/lib/utils";
import { stretchTitleLine } from "@shared/infographicKashida";
import { plainInfographicText, type InfographicStudioJob, type InfographicTextEdit } from "@shared/infographicStudio";

const AI_LABEL = "صورة مولدة بالذكاء الاصطناعي";
type Canvas = "vertical" | "wide";
type Group = "العنوان" | "الأرقام" | "النصوص" | "المصدر";
const GROUPS: Group[] = ["العنوان", "الأرقام", "النصوص", "المصدر"];

interface TextItem {
  original: string;
  title: boolean;
  group: Group;
  /** The <text> elements carrying this text on both canvases, with their original markup. */
  els: Array<{ el: SVGTextElement; html: string }>;
}

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  jobId: string;
  /** Story text (HTML) for the number check. */
  storyHtml: string;
  textEdits?: InfographicTextEdit[];
  kashida?: boolean;
  onSaved: (job: InfographicStudioJob) => void;
}

const digits = (s: string) => s.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
const numbersIn = (s: string) => digits(s).match(/\d+(?:[.,]\d+)?/g) ?? [];

async function fetchDesign(jobId: string, canvas: Canvas): Promise<string> {
  const res = await fetch(apiUrl(`/api/infographic-studio/jobs/${jobId}/design/${canvas}`), { credentials: "include" });
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new Error(body?.message || "تعذر فتح التصميم. حاول مجددًا.");
  }
  return res.text();
}

function textOf(el: Element): string {
  return plainInfographicText(el.textContent || "");
}

/**
 * «عدّل النصوص»: edits the live SVG texts of a Nano Banana 3 design without a new generation.
 * Mockup approved by the editor-in-chief on 2026-12-09 (https://claude.ai/artifact/BC34GRsotPWEbjoFkSpV66):
 * fields grouped by role, click a text in the design to edit it, numbers checked against the story,
 * an eye to hide an element, and one save that renders both images again on the server.
 */
export function InfographicTextEditorDialog({ open, onOpenChange, jobId, storyHtml, textEdits, kashida: initialKashida, onSaved }: Props) {
  const [svgs, setSvgs] = useState<Record<Canvas, string> | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [items, setItems] = useState<TextItem[]>([]);
  const [values, setValues] = useState<Record<string, string>>({});
  const [hidden, setHidden] = useState<Record<string, boolean>>({});
  const [kashida, setKashida] = useState(initialKashida ?? true);
  const [canvas, setCanvas] = useState<Canvas>("vertical");
  const [selected, setSelected] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const vRef = useRef<HTMLDivElement>(null);
  const wRef = useRef<HTMLDivElement>(null);
  const inputs = useRef<Record<string, HTMLInputElement | null>>({});

  const story = useMemo(() => digits(storyHtml.replace(/<[^>]+>/g, " ")), [storyHtml]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setSvgs(null);
    setLoadError(null);
    setSaveError(null);
    setKashida(initialKashida ?? true);
    const saved = new Map((textEdits ?? []).map((e) => [plainInfographicText(e.original), e]));
    setValues(Object.fromEntries(Array.from(saved, ([k, e]) => [k, e.text])));
    setHidden(Object.fromEntries(Array.from(saved, ([k, e]) => [k, Boolean(e.hidden)])));
    Promise.all([fetchDesign(jobId, "vertical"), fetchDesign(jobId, "wide")])
      .then(([vertical, wide]) => !cancelled && setSvgs({ vertical, wide }))
      .catch((e: Error) => !cancelled && setLoadError(e.message));
    return () => {
      cancelled = true;
    };
  }, [open, jobId, textEdits, initialKashida]);

  // Once both designs are in the page, read their texts (reading order of the vertical, then extra wide texts).
  const indexTexts = useCallback(() => {
    const v = vRef.current?.querySelector("svg");
    const w = wRef.current?.querySelector("svg");
    if (!v || !w) return;
    const map = new Map<string, TextItem>();
    for (const svg of [v, w]) {
      svg.querySelectorAll("text").forEach((el) => {
        if (el.closest("#sabq-ai-label")) return;
        const original = textOf(el);
        if (!original || original === AI_LABEL) return;
        let item = map.get(original);
        if (!item) {
          const title = el.classList.contains("sabq-hl") || Boolean(el.querySelector(".sabq-hl"));
          const group: Group = title ? "العنوان" : original.startsWith("المصدر") ? "المصدر" : /^[\d٠-٩]/.test(original) ? "الأرقام" : "النصوص";
          item = { original, title, group, els: [] };
          map.set(original, item);
        }
        item.els.push({ el: el as SVGTextElement, html: el.innerHTML });
        el.style.cursor = "text";
      });
    }
    setItems(Array.from(map.values()));
  }, []);

  const svgMarkup = useMemo(() => (svgs ? { v: { __html: svgs.vertical }, w: { __html: svgs.wide } } : null), [svgs]);
  useEffect(() => {
    if (svgMarkup) indexTexts();
  }, [svgMarkup, indexTexts]);

  // Live preview: every change is written into the design itself.
  useEffect(() => {
    for (const item of items) {
      const value = plainInfographicText(values[item.original] ?? item.original);
      const changed = value !== item.original || (item.title && !kashida);
      const shown = item.title && kashida ? stretchTitleLine(value) : value;
      for (const { el, html } of item.els) {
        if (!changed) el.innerHTML = html;
        else {
          const first = el.querySelector("tspan");
          if (first) {
            el.replaceChildren(first);
            first.textContent = shown;
          } else el.textContent = shown;
        }
        el.style.visibility = hidden[item.original] || !value ? "hidden" : "";
        el.style.outline = selected === item.original ? "3px solid #1E9BE6" : "";
        el.style.outlineOffset = "6px";
      }
    }
  }, [items, values, hidden, kashida, selected]);

  // Click on a text in the design → its field.
  useEffect(() => {
    const handlers: Array<() => void> = [];
    for (const item of items) {
      for (const { el } of item.els) {
        const onClick = () => {
          setSelected(item.original);
          const input = inputs.current[item.original];
          input?.focus();
          input?.select();
        };
        el.addEventListener("click", onClick);
        handlers.push(() => el.removeEventListener("click", onClick));
      }
    }
    return () => handlers.forEach((off) => off());
  }, [items]);

  const numberTag = (value: string) => {
    const nums = numbersIn(value);
    if (!nums.length) return null;
    const ok = nums.every((n) => story.includes(n));
    return (
      <span
        className={cn("shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold", ok ? "bg-[#E8F6EF] text-[#13734E]" : "bg-[#FFF6E5] text-[#946000]")}
        data-testid="tag-number-check"
      >
        {ok ? "في الخبر" : "ليس في الخبر"}
      </span>
    );
  };

  async function save() {
    setSaving(true);
    setSaveError(null);
    try {
      const edits: InfographicTextEdit[] = items
        .map((i) => ({ original: i.original, text: plainInfographicText(values[i.original] ?? i.original), hidden: Boolean(hidden[i.original]) }))
        .filter((e) => e.hidden || e.text !== e.original);
      const job: InfographicStudioJob = await apiRequest(`/api/infographic-studio/jobs/${jobId}/texts`, {
        method: "POST",
        body: JSON.stringify({ edits, kashida }),
      });
      onSaved(job);
      onOpenChange(false);
    } catch (e) {
      setSaveError((e as Error).message || "تعذر حفظ التعديلات. حاول مجددًا.");
    } finally {
      setSaving(false);
    }
  }

  function undo() {
    setValues({});
    setHidden({});
    setKashida(true);
  }

  const dirty = items.some((i) => plainInfographicText(values[i.original] ?? i.original) !== i.original || hidden[i.original]) || !kashida;

  const fields = (
    <div className="space-y-4">
      {GROUPS.map((group) => {
        const list = items.filter((i) => i.group === group);
        if (!list.length) return null;
        return (
          <div key={group}>
            <div className="mb-2 flex items-center justify-between text-[13px] font-semibold text-[#617183]">
              {group}
              {group === "العنوان" && (
                <button
                  type="button"
                  onClick={() => setKashida((k) => !k)}
                  className={cn(
                    "rounded-full border px-2.5 py-0.5 text-xs font-medium",
                    kashida ? "border-[#1E9BE6] bg-[#1E9BE6] text-white" : "border-[#E3E9F0] bg-white text-[#55667A]",
                  )}
                  data-testid="button-kashida"
                >
                  مدّات {kashida ? "مفعّلة" : "متوقفة"}
                </button>
              )}
            </div>
            <div className="overflow-hidden rounded-[18px] border border-[#EEF2F6] bg-white">
              {list.map((item) => {
                const value = values[item.original] ?? item.original;
                const isHidden = Boolean(hidden[item.original]);
                return (
                  <div
                    key={item.original}
                    className={cn(
                      "flex min-h-[48px] items-center gap-2 border-b border-[#EEF2F6] px-3 last:border-b-0",
                      selected === item.original && "bg-[#F2F9FE] shadow-[inset_-3px_0_0_#1E9BE6]",
                    )}
                  >
                    <input
                      ref={(el) => {
                        inputs.current[item.original] = el;
                      }}
                      value={value}
                      onChange={(e) => setValues((v) => ({ ...v, [item.original]: e.target.value }))}
                      onFocus={() => setSelected(item.original)}
                      maxLength={300}
                      aria-label={`${group}: ${item.original}`}
                      dir={group === "الأرقام" ? "auto" : "rtl"}
                      className={cn(
                        "min-w-0 flex-1 bg-transparent py-2 text-right text-[15px] font-medium text-[#1B2B3A] shadow-none outline-none ring-0 focus:outline-none focus:ring-0 focus-visible:outline-none focus-visible:ring-0",
                        group === "الأرقام" && "text-[17px] font-bold",
                        isHidden && "text-[#A3AFBC] line-through",
                      )}
                      data-testid="input-infographic-text"
                    />
                    {numberTag(value)}
                    <button
                      type="button"
                      onClick={() => setHidden((h) => ({ ...h, [item.original]: !isHidden }))}
                      className="grid h-9 w-9 shrink-0 place-items-center rounded-[10px] text-[#8896A6] hover:bg-[#F4F7FB]"
                      aria-label={isHidden ? "إظهار" : "إخفاء"}
                      title={isHidden ? "إظهار" : "إخفاء"}
                    >
                      {isHidden ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );

  return (
    <Dialog open={open} onOpenChange={(o) => !saving && onOpenChange(o)}>
      <DialogContent
        className="flex h-[100dvh] max-h-[100dvh] w-full max-w-none flex-col gap-0 overflow-hidden rounded-none p-0 sm:h-[92vh] sm:max-w-[1280px] sm:rounded-[22px] md:grid md:grid-cols-[400px_minmax(0,1fr)]"
        dir="rtl"
        data-testid="dialog-infographic-texts"
      >
        <div className="order-2 flex min-h-0 flex-1 flex-col border-[#EEF2F6] bg-white md:order-1 md:border-l">
          <div className="px-6 pb-3 pt-5 md:pr-14">
            <DialogTitle className="text-xl font-bold text-[#1B2B3A]">نصوص الإنفو</DialogTitle>
            <DialogDescription className="mt-1 text-[13px] text-[#617183]">
              عدّلها هنا أو اضغط على النص في الصورة · تتحدث النسختان (العمودي والواجهة) معًا
            </DialogDescription>
          </div>
          <div className="min-h-0 flex-1 overflow-auto px-6 pb-4">
            {loadError ? (
              <p className="text-sm text-destructive" role="alert">
                {loadError}
              </p>
            ) : !items.length ? (
              <div className="flex items-center gap-2 text-sm text-[#617183]">
                <Loader2 className="h-4 w-4 animate-spin" /> جارٍ فتح التصميم…
              </div>
            ) : (
              fields
            )}
          </div>
          <div className="border-t border-[#EEF2F6] bg-white px-6 pb-5 pt-3">
            <div className="mb-2.5 flex items-center gap-1.5 text-[12.5px] text-[#617183]">
              <Zap className="h-3.5 w-3.5 text-[#1E9BE6]" />
              بلا توليد جديد وبلا تكلفة · التحديث نحو 10 ثوانٍ
            </div>
            {saveError && (
              <p className="mb-2 text-xs text-destructive" role="alert">
                {saveError}
              </p>
            )}
            <div className="flex gap-2">
              <Button
                type="button"
                onClick={save}
                disabled={saving || !items.length}
                className="h-11 flex-1 rounded-full bg-[#1E9BE6] text-white shadow-[0_6px_16px_rgba(30,155,230,.3)] hover:bg-[#1A8BD0]"
                data-testid="button-save-infographic-texts"
              >
                {saving ? <Loader2 className="ml-2 h-4 w-4 animate-spin" /> : null}
                {saving ? "جارٍ تحديث الصورتين…" : "حفظ وتحديث الصورتين"}
              </Button>
              <Button type="button" variant="outline" onClick={undo} disabled={saving || !dirty} className="h-11 rounded-full">
                تراجع
              </Button>
            </div>
          </div>
        </div>
        <div className="order-1 flex shrink-0 flex-col gap-3 bg-gradient-to-br from-[#E2F2FD] to-[#EEF1FE] p-4 pr-14 md:order-2 md:min-h-0 md:p-6">
          <div className="flex flex-wrap items-center gap-2">
            {(["vertical", "wide"] as Canvas[]).map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCanvas(c)}
                className={cn(
                  "rounded-full px-4 py-2 text-[13px] font-semibold",
                  canvas === c ? "bg-[#1E9BE6] text-white shadow-[0_6px_14px_rgba(30,155,230,.3)]" : "bg-white text-[#55667A] shadow-sm",
                )}
              >
                {c === "vertical" ? "العمودي 9:16" : "الواجهة 16:9"}
              </button>
            ))}
            <span className="ms-auto hidden rounded-full bg-white/70 px-3 py-1.5 text-[12.5px] text-[#55667A] lg:inline">
              الخط والألوان والمدّات تبقى كما صممها النظام
            </span>
          </div>
          <div className="relative grid min-h-0 flex-1 place-items-center">
            {svgMarkup && (
              <>
                <div
                  ref={vRef}
                  className={cn(
                    "relative aspect-[9/16] h-[42vh] overflow-hidden rounded-2xl bg-white shadow-[0_18px_50px_rgba(27,43,58,.16)] md:h-[min(78vh,760px)]",
                    canvas !== "vertical" && "hidden",
                  )}
                  dangerouslySetInnerHTML={svgMarkup.v}
                />
                <div
                  ref={wRef}
                  className={cn(
                    "relative aspect-video w-full max-w-[820px] overflow-hidden rounded-2xl bg-white shadow-[0_18px_50px_rgba(27,43,58,.16)]",
                    canvas !== "wide" && "hidden",
                  )}
                  dangerouslySetInnerHTML={svgMarkup.w}
                />
              </>
            )}
            {saving && (
              <div className="absolute inset-0 grid place-items-center rounded-2xl bg-white/80 text-center font-semibold text-[#0B6FA8]">
                <div>
                  <Loader2 className="mx-auto mb-2 h-8 w-8 animate-spin text-[#1E9BE6]" />
                  جارٍ تحديث الصورتين…
                </div>
              </div>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
