import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Link, useLocation } from "wouter";
import { FolderKanban, Plus, Printer } from "lucide-react";
import { usePublisherAccess } from "@/hooks/usePublisherAccess";
import { PublisherLayout } from "@/components/publisher/PublisherLayout";
import { CampaignFormDialog } from "@/components/publisher/CampaignFormDialog";
import { campaignPeriod, type CampaignSummary } from "@/components/publisher/campaignTypes";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { formatNumber } from "@/lib/format";
import type { CampaignInput } from "@shared/publisherCampaigns";
import { Chip, Num, PageTop, PortalHero, PortalPage } from "@/components/publishers-portal/PortalUi";
import type { PortalTip } from "@/components/publishers-portal/GuideBot";
import { days } from "@/components/publishers-portal/agencyUi";

function daysLeft(endsOn: string | null): number | null {
  if (!endsOn) return null;
  const end = new Date(`${endsOn}T23:59:59+03:00`).getTime();
  if (Number.isNaN(end)) return null;
  return Math.ceil((end - Date.now()) / 86_400_000);
}

/** نقطة لكل خبر في الحملة: الممتلئة منشورة. */
function StageDots({ c }: { c: CampaignSummary }) {
  const dots: boolean[] = [];
  for (let i = 0; i < Math.min(c.counts.total, 24); i++) dots.push(i < c.counts.published);
  if (!dots.length) return null;
  return (
    <div className="pp-days" aria-hidden="true">
      {dots.map((on, i) => (
        <i key={i} className={on ? "on" : ""} />
      ))}
    </div>
  );
}

export default function PublisherCampaigns() {
  usePublisherAccess();
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const [showArchived, setShowArchived] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);

  const status = showArchived ? "archived" : "active";
  const { data, isLoading, error } = useQuery<{ campaigns: CampaignSummary[] }>({
    queryKey: ["/api/publisher/portal/campaigns", { status }],
  });
  const { data: activeData } = useQuery<{ campaigns: CampaignSummary[] }>({
    queryKey: ["/api/publisher/portal/campaigns", { status: "active" }],
  });
  const { data: archivedData } = useQuery<{ campaigns: CampaignSummary[] }>({
    queryKey: ["/api/publisher/portal/campaigns", { status: "archived" }],
  });
  const campaigns = Array.isArray(data?.campaigns) ? data!.campaigns : [];
  const active = Array.isArray(activeData?.campaigns) ? activeData!.campaigns : [];
  const archivedCount = Array.isArray(archivedData?.campaigns) ? archivedData!.campaigns.length : undefined;

  const create = useMutation({
    mutationFn: (input: CampaignInput) =>
      apiRequest<CampaignSummary>("/api/publisher/portal/campaigns", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      }),
    onSuccess: (row) => {
      queryClient.invalidateQueries({ queryKey: ["/api/publisher/portal/campaigns"] });
      setCreateOpen(false);
      setLocation(`/dashboard/publisher/campaigns/${row.id}`);
    },
    onError: (err: Error) => toast({ variant: "destructive", title: "تعذر إنشاء الحملة", description: err.message }),
  });

  const activeViews = active.reduce((sum, c) => sum + (Number(c.views) || 0), 0);
  // أقرب حملة جارية إلى نهايتها وفيها ما ينقصها
  const soonest = active
    .map((c) => ({ c, left: daysLeft(c.endsOn) }))
    .filter((x) => x.left !== null && x.left >= 0)
    .sort((a, b) => (a.left ?? 0) - (b.left ?? 0))[0];
  const pendingIn = (c: CampaignSummary) => c.counts.withSabq + c.counts.needsChanges + c.counts.drafts + c.counts.scheduled;

  const tips: PortalTip[] = [];
  if (soonest) {
    tips.push({
      say: (
        <>
          «{soonest.c.name}» تنتهي بعد {days(soonest.left ?? 0)}
          {pendingIn(soonest.c) ? <> وفيها {formatNumber(pendingIn(soonest.c))} لم يُنشر بعد</> : null}. أضيفوا أخبارها ليكتمل تقرير العميل.
        </>
      ),
      target: `camp-${soonest.c.id}`,
      action: { label: "أضف خبرًا", run: () => setLocation(`/dashboard/publisher/campaigns/${soonest.c.id}?add=1`) },
    });
  }
  tips.push({
    say: <>اجمعوا أخبار عميل أو مناسبة في ملف واحد، ثم اطبعوا تقريره بضغطة.</>,
    home: true,
    action: { label: "حملة جديدة", run: () => setCreateOpen(true) },
  });

  return (
    <PublisherLayout>
      <PortalPage bot="sanad" tips={tips} pageKey="agency-campaigns">
        <PageTop
          crumb="ملفات الحملات"
          title="الحملات"
          sub="اجمعوا أخبار عميل أو مناسبة في ملف واحد، واطبعوا تقريره بضغطة."
          actions={
            <button type="button" className="pp-btn p" onClick={() => setCreateOpen(true)} data-testid="button-new-campaign">
              <Plus size={18} />
              حملة جديدة
            </button>
          }
        />

        <PortalHero
          compact
          eyebrow={active.length ? `${formatNumber(active.length)} ${active.length === 1 ? "حملة جارية" : active.length === 2 ? "حملتان جاريتان" : "حملات جارية"}` : "لا حملات جارية"}
          big={
            <>
              <Num>{formatNumber(activeViews)}</Num> قراءة
            </>
          }
          unit="لأخبار الحملات"
          say={
            soonest ? (
              <>
                «{soonest.c.name}» تنتهي بعد <b>{days(soonest.left ?? 0)}</b>
                {soonest.c.counts.withSabq ? <> وفيها {formatNumber(soonest.c.counts.withSabq)} عند المحرر</> : null}.
              </>
            ) : (
              <>كل حملة تجمع أخبار عميل واحد، وتقريرها جاهز للطباعة متى شئتم.</>
            )
          }
        />

        <div className="pp-tools">
          <div className="pp-chips">
            <Chip on={!showArchived} onClick={() => setShowArchived(false)} count={activeData ? active.length : undefined}>
              الجارية
            </Chip>
            <Chip on={showArchived} onClick={() => setShowArchived(true)} count={archivedCount}>
              المؤرشفة
            </Chip>
          </div>
        </div>

        {isLoading ? (
          <div className="pp-grp">
            <div className="pp-empty">جارٍ التحميل…</div>
          </div>
        ) : error ? (
          <div className="pp-grp">
            <div className="pp-empty">{(error as Error).message || "تعذر تحميل الحملات"}</div>
          </div>
        ) : campaigns.length === 0 ? (
          <div className="pp-grp" data-testid="campaigns-empty">
            <div className="pp-empty">
              <b style={{ display: "block", color: "var(--pp-ink)", marginBottom: 4 }}>{showArchived ? "لا حملات مؤرشفة" : "لا حملات بعد"}</b>
              {!showArchived ? (
                <>
                  مثال: «معرض الرياض للعقار» لعميل يشارك فيه. أضيفوا أخباره، ثم اطبعوا التقرير بضغطة.
                  <div style={{ marginTop: 14 }}>
                    <button type="button" className="pp-btn p sm" onClick={() => setCreateOpen(true)}>
                      أنشئ أول حملة
                    </button>
                  </div>
                </>
              ) : null}
            </div>
          </div>
        ) : (
          <div className="pp-cards">
            {campaigns.map((c) => {
              const period = campaignPeriod(c.startsOn, c.endsOn);
              const left = daysLeft(c.endsOn);
              return (
                <div key={c.id} className="pp-card" style={{ flexWrap: "wrap", padding: 18 }} data-pp-target={`camp-${c.id}`} data-testid={`campaign-row-${c.id}`}>
                  <div className="pp-ico c-b">
                    <FolderKanban size={20} />
                  </div>
                  <div className="pp-tx" style={{ minWidth: 220 }}>
                    <b style={{ fontSize: 17 }}>{c.name}</b>
                    <small>{[c.clientName ? `العميل: ${c.clientName}` : null, period].filter(Boolean).join(" · ") || "بلا عميل أو فترة"}</small>
                    <StageDots c={c} />
                    <div className="pp-meta" style={{ marginTop: 6 }}>
                      <span className="pp-num">
                        {formatNumber(c.counts.published)} منشورة من {formatNumber(c.counts.total)}
                      </span>
                      {c.counts.withSabq ? <span className="pp-tag t-a">{formatNumber(c.counts.withSabq)} عند المحرر</span> : null}
                      {c.counts.needsChanges ? <span className="pp-tag t-a">{formatNumber(c.counts.needsChanges)} تحتاج تعديلكم</span> : null}
                      {!showArchived && left !== null && left >= 0 && left <= 7 ? <span className="pp-tag t-b">تنتهي بعد {days(left)}</span> : null}
                    </div>
                  </div>
                  <div style={{ textAlign: "left", minWidth: 110 }}>
                    <b className="pp-num" style={{ fontSize: 22, display: "block" }}>{formatNumber(c.views)}</b>
                    <small style={{ color: "var(--pp-ink3)" }}>قراءة حتى الآن</small>
                  </div>
                  <div style={{ display: "flex", gap: 8, width: "100%", justifyContent: "flex-end", marginTop: 4, flexWrap: "wrap" }}>
                    {!showArchived ? (
                      <Link href={`/dashboard/publisher/campaigns/${c.id}?add=1`} className="pp-btn sm sb">
                        <Plus size={16} />
                        أضف خبرًا
                      </Link>
                    ) : null}
                    <Link href={`/dashboard/publisher/campaigns/${c.id}?print=1`} className="pp-btn sm s">
                      <Printer size={16} />
                      تقرير العميل
                    </Link>
                    <Link href={`/dashboard/publisher/campaigns/${c.id}`} className="pp-btn sm p">
                      افتح الملف
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </PortalPage>

      <CampaignFormDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        title="حملة جديدة"
        submitLabel="أنشئ الحملة"
        pending={create.isPending}
        onSubmit={(input) => create.mutate(input)}
      />
    </PublisherLayout>
  );
}
