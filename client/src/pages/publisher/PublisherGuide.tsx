import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { usePublisherAccess } from "@/hooks/usePublisherAccess";
import { PublisherLayout } from "@/components/publisher/PublisherLayout";
import { cn } from "@/lib/utils";
import { PageTop, PortalHero, PortalPage, SearchBox } from "@/components/publishers-portal/PortalUi";
import type { PortalTip } from "@/components/publishers-portal/GuideBot";
import { parseGuideContent } from "@/lib/publisherGuideContent";
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  Check,
  Clock,
  Eye,
  Send,
  CircleHelp,
  CreditCard,
  FileText,
  Hand,
  ImageIcon,
  Info,
  Lightbulb,
  MessageCircle,
  Route,
  X,
  XCircle,
} from "lucide-react";

interface GuideSection {
  id: string;
  title: string;
  content: string;
  displayOrder: number;
  updatedAt: string;
}

/** أيقونة القسم من عنوانه؛ الأقسام نص تحرره الإدارة فلا حقل أيقونة لها. */
function sectionIcon(title: string) {
  if (/مرحب/.test(title)) return Hand;
  if (/صور|وسائط/.test(title)) return ImageIcon;
  if (/رصيد|باق/.test(title)) return CreditCard;
  if (/دورة|رحلة|مسار/.test(title)) return Route;
  if (/يُ?رفض|رفض|تعديل/.test(title)) return XCircle;
  if (/تواصل|دعم/.test(title)) return MessageCircle;
  if (/سياس|معايير/.test(title)) return FileText;
  return CircleHelp;
}

function GuideContent({ content }: { content: string }) {
  const blocks = parseGuideContent(content);
  const out: JSX.Element[] = [];
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    if (b.kind === "list" && b.tone !== "plain") {
      // صندوقان متجاوران حين تتبع قائمةُ «تجنّبوا» قائمةَ «افعلوا»
      const pair = blocks[i + 1];
      const group = pair && pair.kind === "list" && pair.tone !== "plain" && pair.tone !== b.tone ? [b, pair] : [b];
      if (group.length === 2) i++;
      out.push(
        <div key={i} className={cn("grid gap-3", group.length === 2 && "md:grid-cols-2")}>
          {group.map((g, j) => {
            if (g.kind !== "list") return null;
            const dont = g.tone === "dont";
            return (
              <div
                key={j}
                className={cn(
                  "space-y-2 rounded-xl p-4",
                  dont ? "bg-red-50 dark:bg-red-950/30" : "bg-emerald-50 dark:bg-emerald-950/30",
                )}
              >
                {g.heading ? (
                  <h3
                    className={cn(
                      "flex items-center gap-1.5 text-sm font-semibold",
                      dont ? "text-red-800 dark:text-red-200" : "text-emerald-800 dark:text-emerald-200",
                    )}
                  >
                    {dont ? <X className="h-4 w-4" /> : <Check className="h-4 w-4" />}
                    {g.heading.replace(/[:：]\s*$/, "")}
                  </h3>
                ) : null}
                <ul className="list-disc space-y-1 ps-5 text-sm leading-7 text-foreground/90">
                  {g.items.map((item, k) => (
                    <li key={k}>{item}</li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>,
      );
    } else if (b.kind === "list") {
      out.push(
        <ul key={i} className="list-disc space-y-1 ps-5 text-[15px] leading-8 text-foreground/90">
          {b.items.map((item, k) => (
            <li key={k}>{item}</li>
          ))}
        </ul>,
      );
    } else if (b.kind === "tip") {
      out.push(
        <div key={i} className="flex items-start gap-2.5 rounded-xl border border-border/70 px-4 py-3 text-sm leading-7">
          <Lightbulb className="mt-1 h-4 w-4 shrink-0 text-primary" />
          <p className="whitespace-pre-wrap">{b.text}</p>
        </div>,
      );
    } else {
      out.push(
        <p
          key={i}
          className={cn(
            "max-w-[70ch] whitespace-pre-wrap",
            b.kind === "lead" ? "text-base font-medium leading-8" : "text-[15px] leading-8 text-foreground/90",
          )}
        >
          {b.text}
        </p>,
      );
    }
  }
  if (out.length === 0) {
    out.push(
      <p key="empty" className="flex items-center gap-2 text-sm text-muted-foreground">
        <Info className="h-4 w-4" />
        لا يوجد محتوى في هذا القسم بعد.
      </p>,
    );
  }
  return <div className="space-y-4">{out}</div>;
}

/** رحلة الخبر من الإرسال حتى التقرير: حقائق ثابتة في البوابة لا يحررها أحد. */
function Journey({ autoPublish }: { autoPublish: boolean }) {
  const steps: Array<[string, string, typeof Send]> = [
    ["إرسال", "من «خبر جديد»", Send],
    autoPublish ? ["النشر الفوري", "بلا انتظار مراجعة", Check] : ["عند المحرر", "مراجعة ثم قرار", Clock],
    ["النشر", "يُخصم خبر من الباقة", Check],
    ["القراءات", "مقارنة بالمعتاد", Eye],
    ["التقرير", "شهري وللحملة", BarChart3],
  ];
  return (
    <div className="pp-journey" aria-label="رحلة الخبر">
      {steps.map(([title, hint, Icon]) => (
        <div key={title}>
          <span className="dot">
            <Icon size={17} />
          </span>
          <b>{title}</b>
          {hint}
        </div>
      ))}
    </div>
  );
}

/** دليل الناشر: صفحات إرشادية تحررها إدارة سبق (سياسات، حقوق صور، آلية الرصيد). */
export default function PublisherGuide() {
  usePublisherAccess();

  const { data, isLoading } = useQuery<{ sections: GuideSection[] }>({ queryKey: ["/api/publisher/portal/guide"] });
  const { data: overview } = useQuery<{ publisher?: { autoPublish?: boolean } }>({ queryKey: ["/api/publisher/portal/overview"] });
  const allSections = Array.isArray(data?.sections) ? data!.sections : [];
  const [activeId, setActiveId] = useState<string | null>(null);
  const [q, setQ] = useState("");

  const sections = useMemo(() => {
    const term = q.trim();
    if (!term) return allSections;
    const words = term.split(/\s+/).filter((w) => w.length > 1);
    return allSections.filter((s) => words.some((w) => s.title.includes(w) || s.content.includes(w)));
  }, [allSections, q]);

  useEffect(() => {
    if (sections.length && !sections.some((s) => s.id === activeId)) setActiveId(sections[0].id);
  }, [sections, activeId]);

  const activeSection = useMemo(() => sections.find((s) => s.id === activeId) ?? sections[0] ?? null, [sections, activeId]);
  const activeIndex = activeSection ? sections.findIndex((s) => s.id === activeSection.id) : -1;
  const prevSection = activeIndex > 0 ? sections[activeIndex - 1] : null;
  const nextSection = activeIndex >= 0 && activeIndex < sections.length - 1 ? sections[activeIndex + 1] : null;
  const creditSection = allSections.find((s) => /رصيد|باق/.test(s.title));
  const journeySection = allSections.find((s) => /دورة|رحلة|مسار/.test(s.title));

  const tips: PortalTip[] = [];
  if (creditSection) {
    tips.push({
      say: <>سؤال يتكرر: هل يُخصم من الباقة إذا رُفض الخبر؟ لا، الخصم عند النشر فقط. التفاصيل في «{creditSection.title}».</>,
      target: "gbody",
      action: {
        label: `افتح «${creditSection.title}»`,
        run: () => {
          setQ("");
          setActiveId(creditSection.id);
        },
      },
    });
  }
  if (journeySection) {
    tips.push({
      say: <>أكثر ما يُعاد للتعديل: العنوان الطويل والصورة بلا مصدر. قسم «{journeySection.title}» يشرح الاثنين.</>,
      target: "gbody",
      action: {
        label: "اقرأه",
        run: () => {
          setQ("");
          setActiveId(journeySection.id);
        },
      },
    });
  }
  if (!tips.length) tips.push({ say: <>اكتبوا سؤالكم في البحث وأعرض لكم القسم الذي يجيب عنه.</>, home: true });

  return (
    <PublisherLayout>
      <PortalPage bot="sanad" tips={tips} pageKey="agency-guide">
        <PageTop crumb="كيف تنشرون في سبق" title="دليل النشر" sub="السياسات، وحقوق الوسائط، والرصيد، ورحلة الخبر من الإرسال حتى النشر." />

        <PortalHero
          compact
          eyebrow="اسألوني عن أي سياسة"
          big="دليل النشر"
          say={<>{allSections.length ? `${allSections.length} أقسام تحررها إدارة سبق. ` : ""}ابحثوا بكلمة من سؤالكم، وأعرض القسم الذي يجيب عنه.</>}
          extra={
            <div style={{ marginTop: 10, maxWidth: 420 }}>
              <SearchBox value={q} onChange={setQ} placeholder="مثلًا: الخصم عند الرفض" width="100%" testId="input-guide-search" />
            </div>
          }
        />

        {isLoading ? (
          <div className="pp-grp">
            <div className="pp-empty">جارٍ التحميل…</div>
          </div>
        ) : allSections.length === 0 ? (
          <div className="pp-grp" data-testid="text-no-sections">
            <div className="pp-empty">لم تُنشر أقسام الدليل بعد. تابعوا التحديثات من إدارة سبق.</div>
          </div>
        ) : sections.length === 0 ? (
          <div className="pp-grp">
            <div className="pp-empty">لا قسم يذكر «{q}». جرّبوا كلمة أخرى.</div>
          </div>
        ) : (
          <div className="pp-guide" data-testid="card-guide">
            <nav className="pp-toc" aria-label="أقسام الدليل">
              {sections.map((section) => {
                const Icon = sectionIcon(section.title);
                return (
                  <button
                    key={section.id}
                    type="button"
                    className={activeSection?.id === section.id ? "on" : ""}
                    onClick={() => setActiveId(section.id)}
                    data-testid={`guide-section-${section.id}`}
                  >
                    <Icon size={18} />
                    {section.title}
                  </button>
                );
              })}
            </nav>

            {activeSection ? (
              <article className="pp-grp pp-prose" style={{ padding: 22, margin: 0 }} data-pp-target="gbody">
                <h3 style={{ margin: "0 0 6px", fontSize: 20 }}>{activeSection.title}</h3>
                {/دورة|رحلة|مسار/.test(activeSection.title) ? <Journey autoPublish={overview?.publisher?.autoPublish === true} /> : null}
                <GuideContent content={activeSection.content} />
                {sections.length > 1 ? (
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap", borderTop: "1px solid var(--pp-hair)", paddingTop: 14, marginTop: 18 }}>
                    {prevSection ? (
                      <button type="button" className="pp-btn sm t" onClick={() => setActiveId(prevSection.id)}>
                        <ArrowRight size={16} />
                        {prevSection.title}
                      </button>
                    ) : (
                      <span />
                    )}
                    {nextSection ? (
                      <button type="button" className="pp-btn sm s" onClick={() => setActiveId(nextSection.id)}>
                        التالي: {nextSection.title}
                        <ArrowLeft size={16} />
                      </button>
                    ) : null}
                  </div>
                ) : null}
              </article>
            ) : null}
          </div>
        )}
      </PortalPage>
    </PublisherLayout>
  );
}
