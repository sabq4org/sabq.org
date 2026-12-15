import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { AlertTriangle, Bell, ChevronLeft, Mail } from "lucide-react";
import { useRoleProtection } from "@/hooks/useRoleProtection";
import { DashboardLayout } from "@/components/DashboardLayout";
import { AdminPublisherNav } from "@/components/admin/publishers/AdminPublisherNav";
import {
  EXPECTED_STATE_META,
  PUBLISHER_NOTIFICATION_GROUPS,
  type EmailStatusFilter,
  type PublisherNotificationGroup,
} from "@shared/publisherNotificationLog";
import {
  KindChip,
  Num,
  StatusChip,
  bellChipShort,
  bellNote,
  emailChip,
  emailNote,
  riyadhDate,
  riyadhDayLabel,
  riyadhTime,
  type LogPage,
  type NotificationOverview,
} from "@/components/admin/publishers/notificationLogUi";
import {
  AsideRow,
  Chip,
  PageTop,
  PortalHero,
  PortalPage,
  PortalRoot,
  SearchBox,
} from "@/components/publishers-portal/PortalUi";
import type { PortalTip } from "@/components/publishers-portal/GuideBot";

const PAGE_SIZE = 50;

const STATUS_PILLS: Array<{ key: EmailStatusFilter | "all"; label: string }> = [
  { key: "all", label: "الكل" },
  { key: "delivered", label: "وصل البريد" },
  { key: "accepted", label: "قَبِله المزوّد فقط" },
  { key: "failed", label: "ارتداد أو فشل" },
  { key: "not_sent", label: "لم يُرسل" },
];

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/** الفحص اليومي 09:00 الرياض = 06:00 UTC */
function nextRunLabel(now = new Date()): string {
  const riyadhHour = (now.getUTCHours() + 3) % 24;
  return riyadhHour < 9 ? "اليوم 09:00" : "غدًا 09:00";
}

function RemindersBanner({ overview }: { overview: NotificationOverview }) {
  const [open, setOpen] = useState(false);
  const affected = Array.isArray(overview.affected) ? overview.affected : [];
  const now = Date.now();
  const thisWeek = affected.filter((a) => Math.abs(new Date(a.date).getTime() - now) <= 7 * 86_400_000).length;
  return (
    <section role="status" className="flex flex-col gap-3 rounded-[18px] bg-[#FFF6E5] px-5 py-4" data-testid="notif-reminders-banner">
      <div className="flex flex-wrap items-start gap-3.5">
        <AlertTriangle aria-hidden="true" className="mt-0.5 h-[22px] w-[22px] flex-none text-[#946000]" />
        <div className="flex min-w-[280px] flex-1 flex-col gap-0.5">
          <div className="text-[15px] font-semibold text-[#946000]">تذكيرات «باقتكم تقترب من الانتهاء» موقوفة على الخادم</div>
          <div className="text-sm leading-[1.7] text-[#6B4C00]">
            قبل 90 و30 و7 أيام من نهاية الباقة لا يُرسل شيء الآن. تنبيهات الرصيد ونافذة النشر تعمل.
            {thisWeek > 0 ? (
              <>
                {" "}
                {thisWeek === 1 ? "وكالة واحدة كانت ستتلقى" : thisWeek === 2 ? "وكالتان كانتا ستتلقيان" : <><Num>{thisWeek}</Num> وكالات كانت ستتلقى</>} تذكيرًا هذا الأسبوع.
              </>
            ) : null}
          </div>
        </div>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="min-h-[44px] cursor-pointer rounded-full border-0 bg-white px-[18px] text-sm font-semibold text-[#946000]"
          data-testid="notif-affected-toggle"
        >
          {open ? "إخفاء القائمة" : "من سيتأثر؟"}
        </button>
      </div>
      {open ? (
        affected.length === 0 ? (
          <div className="rounded-2xl bg-white px-4 py-3 text-sm text-[#55667A]">لا وكالة لها موعد تذكير خلال 30 يومًا قبل اليوم أو بعده.</div>
        ) : (
          <ul className="flex flex-col rounded-2xl bg-white px-4" data-testid="notif-affected-list">
            {affected.map((a) => (
              <li key={`${a.publisherId}:${a.date}`} className="flex flex-wrap items-center gap-3 border-t border-[#EEF2F6] py-3 text-sm first:border-t-0">
                <Link href={`/dashboard/admin/publisher-notifications/${a.publisherId}`} className="min-w-[160px] font-semibold text-[#0B6FA8] no-underline">
                  {a.agencyName}
                </Link>
                <span className="flex-1">{a.title}</span>
                <Num className="text-[13px] text-[#617183]">{riyadhDate(a.date)}</Num>
                <StatusChip tone={EXPECTED_STATE_META[a.state].tone}>{EXPECTED_STATE_META[a.state].label}</StatusChip>
              </li>
            ))}
          </ul>
        )
      ) : null}
    </section>
  );
}

export default function AdminPublisherNotifications() {
  useRoleProtection("admin");
  const [status, setStatus] = useState<EmailStatusFilter | "all">("all");
  const [group, setGroup] = useState<PublisherNotificationGroup | "all">("all");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const q = useDebounced(search.trim(), 300);

  useEffect(() => setPage(0), [status, group, q]);

  const { data: overviewRaw } = useQuery<NotificationOverview>({
    queryKey: ["/api/admin/publisher-notifications/overview"],
  });
  const overview = overviewRaw ?? null;

  const listUrl = useMemo(() => {
    const params = new URLSearchParams({ limit: String(PAGE_SIZE), offset: String(page * PAGE_SIZE) });
    if (status !== "all") params.set("status", status);
    if (group !== "all") params.set("group", group);
    if (q) params.set("q", q);
    return `/api/admin/publisher-notifications?${params.toString()}`;
  }, [status, group, q, page]);

  const { data: listRaw, isLoading, isError } = useQuery<LogPage>({ queryKey: [listUrl] });
  const entries = Array.isArray(listRaw?.entries) ? listRaw.entries : [];
  const total = listRaw?.total ?? 0;
  const logReady = (listRaw?.logReady ?? overview?.logReady) !== false;

  const run = overview?.lastRun ?? null;
  const stale = run ? Date.now() - new Date(run.at).getTime() > 26 * 3_600_000 : true;
  const failed30 = overview?.last30?.failed ?? 0;
  const firstFailed = entries.find((e) => e.emailStatus === "failed");

  const tips: PortalTip[] = [];
  if (firstFailed) {
    tips.push({
      say: <>بريد «{firstFailed.agencyName}» لم يصل. راجع عنوانه في ملف إشعارات الوكالة.</>,
      target: `notif-${firstFailed.id}`,
      action: { label: "اعرض ما فشل", run: () => setStatus("failed") },
    });
  } else if (failed30 > 0 && status !== "failed") {
    tips.push({
      say: <><Num>{failed30}</Num> {failed30 === 1 ? "بريد لم يصل" : "رسائل بريد لم تصل"} خلال آخر 30 يومًا.</>,
      target: "notif-filters",
      action: { label: "اعرضها", run: () => setStatus("failed") },
    });
  }
  if (overview && !overview.renewalRemindersEnabled) {
    tips.push({
      say: <>تذكيرات انتهاء الباقة موقوفة على الخادم، فلا تصل الوكالات تذكيرات قبل 90 و30 و7 أيام.</>,
      target: "reminders",
    });
  }
  if (!tips.length && run) tips.push({ say: <>الفحص اليومي يعمل، وكل ما أُرسل وصل. أنبهك هنا إن ارتد بريد.</>, home: true });

  // تجميع الصفوف حسب يوم الرياض: «اليوم»، «أمس»، ثم التاريخ
  const days: Array<{ label: string; items: typeof entries }> = [];
  for (const r of entries) {
    const label = riyadhDayLabel(r.createdAt);
    const last = days[days.length - 1];
    if (last && last.label === label) last.items.push(r);
    else days.push({ label, items: [r] });
  }

  return (
    <DashboardLayout>
      <div className="mx-auto max-w-[1400px] pb-10" dir="rtl">
        <PortalRoot>
          <PortalPage bot="sanad" tips={tips} pageKey="admin-publishers-notifications">
            <PageTop
              crumb={
                <>
                  الرئيسية <ChevronLeft className="h-3.5 w-3.5" /> الأعمال والاشتراكات <ChevronLeft className="h-3.5 w-3.5" /> الناشرون
                </>
              }
              title="إدارة الناشرين"
              sub="الوكالات التي تنشر في سبق: باقاتها، وموادها، وما ينتظر قرارك."
            />
            <div style={{ marginBottom: 18 }}>
              <AdminPublisherNav />
            </div>

            <PortalHero
              testId="notif-run-card"
              eyebrow={
                run && !stale ? (
                  <>
                    <span className="pp-pulse" />
                    الفحص اليومي يعمل · بتوقيت الرياض
                  </>
                ) : (
                  <span style={{ color: "var(--pp-a)", fontWeight: 600 }}>
                    {run ? "لم يعمل الفحص اليومي منذ أكثر من يوم" : "لم يُسجَّل فحص بعد"}
                  </span>
                )
              }
              big={
                <>
                  <Num>{overview ? overview.last30.total : "—"}</Num> إشعارًا
                </>
              }
              unit="خلال آخر 30 يومًا"
              say={
                run ? (
                  <>
                    آخر فحص {riyadhDayLabel(run.at)} <b className="pp-num">{riyadhTime(run.at)}</b> شمل <b className="pp-num">{run.publishersChecked}</b> وكالة، والتالي {nextRunLabel()}.{" "}
                    {failed30 ? (
                      <>
                        <b className="pp-num">{failed30}</b> {failed30 === 1 ? "بريد ارتدّ أو رُفض" : "رسائل بريد ارتدت أو رُفضت"}.
                      </>
                    ) : (
                      "لم يفشل أي بريد."
                    )}
                  </>
                ) : (
                  "يظهر هنا بعد أول فحص يومي (09:00 الرياض)."
                )
              }
              aside={
                <>
                  <AsideRow label="وكالات فُحصت" value={<Num>{run ? run.publishersChecked : "—"}</Num>} />
                  <AsideRow label={run && riyadhDayLabel(run.at) === "اليوم" ? "إشعارات اليوم" : "إشعارات آخر فحص"} value={<Num>{run ? run.alertsSent : "—"}</Num>} />
                  <AsideRow label="مستحقة خلال 7 أيام" value={<Num>{overview ? overview.dueWithin7 : "—"}</Num>} />
                  <AsideRow label="وصل البريد (30 يومًا)" value={<Num>{overview ? overview.last30.delivered : "—"}</Num>} />
                </>
              }
            />

            {overview && !overview.renewalRemindersEnabled ? (
              <div data-pp-target="reminders" style={{ marginBottom: 18, borderRadius: 18 }}>
                <RemindersBanner overview={overview} />
              </div>
            ) : null}

            {!logReady ? (
              <div className="pp-card" style={{ marginBottom: 18, background: "var(--pp-soft)", boxShadow: "none", color: "var(--pp-link)" }} data-testid="notif-log-not-ready">
                السجل لم يبدأ بعد: ينتظر تنفيذ ملف SQL للجدول الجديد على قاعدة الإنتاج. حتى ذلك تُرسل الإشعارات كما كانت، ويظهر أدناه ما في جرس البوابة فقط.
              </div>
            ) : null}

            <div className="pp-tools" data-pp-target="notif-filters">
              <div className="pp-chips" role="group" aria-label="حالة البريد">
                {STATUS_PILLS.map((p) => (
                  <Chip key={p.key} on={status === p.key} onClick={() => setStatus(p.key)} testId={`notif-filter-${p.key}`}>
                    {p.label}
                  </Chip>
                ))}
              </div>
              <div className="pp-chips">
                <label className="pp-chip" style={{ gap: 8 }}>
                  النوع
                  <select
                    value={group}
                    onChange={(e) => setGroup(e.target.value as PublisherNotificationGroup | "all")}
                    style={{ border: 0, background: "transparent", fontWeight: 600, color: "var(--pp-ink)", outline: "none" }}
                    data-testid="notif-group-select"
                  >
                    <option value="all">كل الأنواع</option>
                    {(Object.keys(PUBLISHER_NOTIFICATION_GROUPS) as PublisherNotificationGroup[]).map((g) => (
                      <option key={g} value={g}>
                        {PUBLISHER_NOTIFICATION_GROUPS[g].label}
                      </option>
                    ))}
                  </select>
                </label>
                <SearchBox value={search} onChange={setSearch} placeholder="ابحث عن وكالة" testId="notif-search" width={240} />
              </div>
            </div>

            <div data-testid="notif-table">
              {isLoading ? (
                <div className="pp-grp"><div className="pp-empty">جارٍ التحميل…</div></div>
              ) : isError ? (
                <div className="pp-grp"><div className="pp-empty" style={{ color: "var(--pp-r)" }}>تعذر جلب السجل. حدّث الصفحة.</div></div>
              ) : entries.length === 0 ? (
                <div className="pp-grp">
                  <div className="pp-empty">
                    {status !== "all" || group !== "all" || q ? "لا إشعارات تطابق هذا الاختيار." : "لم يُرسل أي إشعار لوكالة خلال آخر 180 يومًا."}
                  </div>
                </div>
              ) : (
                days.map((d) => (
                  <div key={d.label}>
                    <div className="pp-sec" style={{ marginTop: 4 }}>
                      <h3 style={{ fontSize: 14, color: "var(--pp-ink2)" }}>{d.label}</h3>
                    </div>
                    <div className="pp-grp">
                      {d.items.map((r) => {
                        const mail = emailChip(r);
                        const bell = bellChipShort(r);
                        return (
                          <div key={r.id} className="pp-row" style={{ alignItems: "flex-start" }} data-pp-target={`notif-${r.id}`} data-testid="notif-row">
                            <b className="pp-num" style={{ width: 46, color: "var(--pp-ink2)", fontSize: 14, paddingTop: 2 }}>
                              {riyadhTime(r.createdAt)}
                            </b>
                            <div className="pp-tx">
                              <b style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                                {r.title}
                                <KindChip kind={r.kind} />
                              </b>
                              <small>
                                <Link href={`/dashboard/admin/publisher-notifications/${r.publisherId}`} style={{ color: "var(--pp-link)", fontWeight: 600 }}>
                                  {r.agencyName}
                                </Link>{" "}
                                · {r.body}
                              </small>
                            </div>
                            <div className="pp-end" style={{ flexDirection: "column", alignItems: "flex-end", gap: 6 }}>
                              <div style={{ display: "flex", gap: 6, flexWrap: "wrap", justifyContent: "flex-end" }}>
                                <span title={emailNote(r)}>
                                  <StatusChip tone={mail.tone}>
                                    <Mail className="h-3.5 w-3.5" /> {mail.label}
                                  </StatusChip>
                                </span>
                                <span title={bellNote(r)}>
                                  <StatusChip tone={bell.tone}>
                                    <Bell className="h-3.5 w-3.5" /> {bell.label}
                                  </StatusChip>
                                </span>
                              </div>
                              <small style={{ fontSize: 12, color: "var(--pp-ink3)" }} title={r.emailError ?? undefined}>
                                {emailNote(r)}
                              </small>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))
              )}
              <div className="pp-tools" style={{ fontSize: 13, color: "var(--pp-ink3)" }}>
                <span>الإشعارات قبل تفعيل السجل تظهر من جرس البوابة فقط، بلا حالة بريد.</span>
                {total > PAGE_SIZE ? (
                  <span className="pp-chips">
                    <button type="button" className="pp-btn sm sb" disabled={page === 0} onClick={() => setPage((p) => Math.max(0, p - 1))}>
                      الأحدث
                    </button>
                    <Num>
                      {page * PAGE_SIZE + 1}–{Math.min(total, (page + 1) * PAGE_SIZE)} / {total}
                    </Num>
                    <button type="button" className="pp-btn sm sb" disabled={(page + 1) * PAGE_SIZE >= total} onClick={() => setPage((p) => p + 1)}>
                      الأقدم
                    </button>
                  </span>
                ) : null}
              </div>
            </div>
          </PortalPage>
        </PortalRoot>
      </div>
    </DashboardLayout>
  );
}
