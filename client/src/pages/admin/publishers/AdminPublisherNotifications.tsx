import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { AlertTriangle, Search } from "lucide-react";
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

const PAGE_SIZE = 50;
const CARD = "bg-white rounded-[22px] shadow-[0_1px_3px_rgba(27,43,58,0.06)]";

const STATUS_PILLS: Array<{ key: EmailStatusFilter | "all"; label: string }> = [
  { key: "all", label: "الكل" },
  { key: "delivered", label: "وصل" },
  { key: "accepted", label: "أُرسل ولم يتأكد" },
  { key: "failed", label: "فشل" },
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

function RunCard({ overview }: { overview: NotificationOverview | null }) {
  const run = overview?.lastRun ?? null;
  const stale = run ? Date.now() - new Date(run.at).getTime() > 26 * 3_600_000 : true;
  return (
    <section
      aria-label="حالة الفحص اليومي"
      className="flex flex-wrap items-center gap-7 rounded-[22px] border border-white bg-gradient-to-l from-[#E2F2FD] to-[#EEF1FE] px-[26px] py-[22px]"
      data-testid="notif-run-card"
    >
      <div className="flex min-w-[260px] flex-1 flex-col gap-0.5">
        <div className="text-[13px] text-[#55667A]">آخر فحص يومي للتنبيهات</div>
        <div className="text-[22px] font-bold">
          {run ? (
            <>
              {riyadhDayLabel(run.at)} <Num>{riyadhTime(run.at)}</Num> بتوقيت الرياض
            </>
          ) : (
            "لم يُسجَّل فحص بعد"
          )}
        </div>
        {run && !stale ? (
          <div className="text-[13px] font-semibold text-[#13734E]">● الفحص يعمل · الفحص التالي {nextRunLabel()}</div>
        ) : (
          <div className="text-[13px] font-semibold text-[#946000]">
            {run ? "● لم يعمل الفحص منذ أكثر من يوم" : "● يظهر هنا بعد أول فحص يومي (09:00 الرياض) بعد النشر"}
          </div>
        )}
      </div>
      <div className="flex flex-wrap gap-8">
        <div>
          <div className="text-right text-[34px] font-bold">
            <Num>{run ? run.publishersChecked : "—"}</Num>
          </div>
          <div className="text-[13px] text-[#55667A]">وكالة فُحصت</div>
        </div>
        <div>
          <div className="text-right text-[34px] font-bold">
            <Num>{run ? run.alertsSent : "—"}</Num>
          </div>
          <div className="text-[13px] text-[#55667A]">{run && riyadhDayLabel(run.at) === "اليوم" ? "إشعار اليوم" : "إشعار في آخر فحص"}</div>
        </div>
        <div>
          <div className="text-right text-[34px] font-bold text-[#1E9BE6]">
            <Num>{overview ? overview.dueWithin7 : "—"}</Num>
          </div>
          <div className="text-[13px] text-[#55667A]">مستحق خلال 7 أيام</div>
        </div>
      </div>
    </section>
  );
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

function Last30({ overview }: { overview: NotificationOverview }) {
  const s = overview.last30;
  const cells: Array<{ title: string; titleClass: string; value: number; note: string }> = [
    { title: "آخر 30 يومًا", titleClass: "text-[#55667A] font-normal", value: s.total, note: "" },
    { title: "وصل البريد", titleClass: "text-[#13734E]", value: s.delivered, note: "أكّد المزوّد التسليم" },
    { title: "أُرسل ولم يتأكد", titleClass: "text-[#0B6FA8]", value: s.accepted, note: "قَبِله المزوّد فقط" },
    { title: "فشل", titleClass: "text-[#BF3038]", value: s.failed, note: "ارتداد أو رفض" },
    { title: "لم يُرسل بريد", titleClass: "text-[#946000]", value: s.notSent, note: "لا بريد مسجّل للوكالة" },
  ];
  return (
    <section aria-label="آخر 30 يومًا" className={`${CARD} flex flex-wrap`} data-testid="notif-last30">
      {cells.map((c, i) => (
        <div key={c.title} className={`min-w-[180px] flex-1 px-[22px] py-[18px] ${i < cells.length - 1 ? "border-l border-[#EEF2F6]" : ""}`}>
          <div className={`text-[13px] font-semibold ${c.titleClass}`}>{c.title}</div>
          <div className="text-right text-2xl font-bold">
            <Num>{c.value}</Num>
          </div>
          <div className="text-[13px] text-[#55667A]">
            {i === 0 ? (
              <>
                إشعارًا لـ <Num>{s.agencies}</Num> وكالة
              </>
            ) : (
              c.note
            )}
          </div>
        </div>
      ))}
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

  return (
    <DashboardLayout fullBleed>
      <div dir="rtl" className="min-h-screen bg-[#F4F7FB] px-4 pb-12 pt-7 text-[#1B2B3A] sm:px-6">
        <div className="mx-auto flex max-w-[1240px] flex-col gap-5">
          <AdminPublisherNav />

          <header className="flex flex-col gap-1">
            <div className="text-[13px] text-[#55667A]">الناشرون · لمسؤول النظام فقط</div>
            <h1 className="m-0 text-[28px] font-bold">سجل الإشعارات</h1>
            <p className="m-0 text-[15px] text-[#55667A]">كل إشعار أُرسل لوكالة: نوعه، ونصه، وهل وصل فعلًا في كل قناة.</p>
          </header>

          <RunCard overview={overview} />

          {overview && !overview.renewalRemindersEnabled ? <RemindersBanner overview={overview} /> : null}

          {!logReady ? (
            <section role="status" className="rounded-[18px] bg-[#E6F4FD] px-5 py-4 text-sm leading-[1.7] text-[#0B6FA8]" data-testid="notif-log-not-ready">
              السجل لم يبدأ بعد: ينتظر تنفيذ ملف SQL للجدول الجديد على قاعدة الإنتاج. حتى ذلك تُرسل الإشعارات كما كانت، ويظهر أدناه ما في جرس البوابة فقط.
            </section>
          ) : overview ? (
            <Last30 overview={overview} />
          ) : null}

          <div className="flex flex-wrap items-center gap-2.5">
            <div role="group" aria-label="حالة البريد" className="flex flex-wrap gap-2">
              {STATUS_PILLS.map((p) => {
                const active = status === p.key;
                return (
                  <button
                    key={p.key}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setStatus(p.key)}
                    className={`min-h-[44px] cursor-pointer rounded-full border-0 px-[18px] text-sm ${
                      active
                        ? "bg-[#1E9BE6] font-semibold text-white shadow-[0_2px_8px_rgba(30,155,230,0.3)]"
                        : "bg-white font-medium text-[#1B2B3A] shadow-[0_1px_3px_rgba(27,43,58,0.06)]"
                    }`}
                    data-testid={`notif-filter-${p.key}`}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>
            <div className="flex-1" />
            <label className="flex min-h-[44px] items-center gap-2 rounded-full bg-white px-4 text-sm text-[#55667A] shadow-[0_1px_3px_rgba(27,43,58,0.06)]">
              النوع
              <select
                value={group}
                onChange={(e) => setGroup(e.target.value as PublisherNotificationGroup | "all")}
                className="border-0 bg-transparent text-sm font-semibold text-[#1B2B3A] outline-none"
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
            <label className="flex min-h-[44px] w-[240px] items-center gap-2 rounded-full bg-white px-4 shadow-[0_1px_3px_rgba(27,43,58,0.06)]">
              <span className="sr-only">ابحث عن وكالة</span>
              <Search aria-hidden="true" className="h-[18px] w-[18px] text-[#617183]" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="ابحث عن وكالة"
                className="min-w-0 flex-1 border-0 bg-transparent text-sm outline-none"
                data-testid="notif-search"
              />
            </label>
          </div>

          <section aria-label="الإشعارات" className={`${CARD} overflow-x-auto`}>
            <table className="w-full min-w-[980px] border-collapse text-sm" data-testid="notif-table">
              <thead>
                <tr className="text-right text-[13px] text-[#55667A]">
                  <th scope="col" className="w-[120px] px-[22px] py-3.5 font-medium">الوقت</th>
                  <th scope="col" className="w-[170px] px-3 py-3.5 font-medium">الوكالة</th>
                  <th scope="col" className="px-3 py-3.5 font-medium">الإشعار</th>
                  <th scope="col" className="w-[190px] px-3 py-3.5 font-medium">البريد</th>
                  <th scope="col" className="w-[150px] py-3.5 pl-[22px] pr-3 font-medium">جرس البوابة</th>
                </tr>
              </thead>
              <tbody>
                {isLoading ? (
                  <tr className="border-t border-[#EEF2F6]">
                    <td colSpan={5} className="px-[22px] py-8 text-center text-[#617183]">جارٍ التحميل…</td>
                  </tr>
                ) : isError ? (
                  <tr className="border-t border-[#EEF2F6]">
                    <td colSpan={5} className="px-[22px] py-8 text-center text-[#BF3038]">تعذر جلب السجل. حدّث الصفحة.</td>
                  </tr>
                ) : entries.length === 0 ? (
                  <tr className="border-t border-[#EEF2F6]">
                    <td colSpan={5} className="px-[22px] py-8 text-center text-[#617183]">
                      {status !== "all" || group !== "all" || q ? "لا إشعارات تطابق هذا الاختيار." : "لم يُرسل أي إشعار لوكالة خلال آخر 180 يومًا."}
                    </td>
                  </tr>
                ) : (
                  entries.map((r) => {
                    const mail = emailChip(r);
                    const bell = bellChipShort(r);
                    return (
                      <tr key={r.id} className="border-t border-[#EEF2F6] align-top" data-testid="notif-row">
                        <td className="px-[22px] py-4">
                          <div className="whitespace-nowrap text-right font-semibold"><Num>{riyadhDate(r.createdAt)}</Num></div>
                          <div className="text-right text-[13px] text-[#617183]"><Num>{riyadhTime(r.createdAt)}</Num></div>
                        </td>
                        <td className="px-3 py-4">
                          <Link href={`/dashboard/admin/publisher-notifications/${r.publisherId}`} className="font-semibold text-[#0B6FA8] no-underline hover:text-[#085a88]">
                            {r.agencyName}
                          </Link>
                        </td>
                        <td className="px-3 py-4">
                          <div className="flex flex-wrap items-center gap-2">
                            <KindChip kind={r.kind} />
                            <span className="font-semibold">{r.title}</span>
                          </div>
                          <div className="mt-1.5 text-[13px] leading-[1.7] text-[#55667A]">{r.body}</div>
                        </td>
                        <td className="px-3 py-4">
                          <StatusChip tone={mail.tone}>{mail.label}</StatusChip>
                          <div className="mt-1.5 text-xs text-[#617183]" title={r.emailError ?? undefined}>{emailNote(r)}</div>
                        </td>
                        <td className="py-4 pl-[22px] pr-3">
                          <StatusChip tone={bell.tone}>{bell.label}</StatusChip>
                          <div className="mt-1.5 text-xs text-[#617183]">{bellNote(r)}</div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
            <div className="flex flex-wrap items-center gap-3 border-t border-[#EEF2F6] px-[22px] py-3.5 text-[13px] text-[#617183]">
              <span className="flex-1">الإشعارات قبل تفعيل السجل تظهر من جرس البوابة فقط، بلا حالة بريد.</span>
              {total > PAGE_SIZE ? (
                <span className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={page === 0}
                    onClick={() => setPage((p) => Math.max(0, p - 1))}
                    className="min-h-[44px] rounded-full bg-[#E6F4FD] px-4 font-semibold text-[#0B6FA8] disabled:opacity-40"
                  >
                    الأحدث
                  </button>
                  <Num>
                    {page * PAGE_SIZE + 1}–{Math.min(total, (page + 1) * PAGE_SIZE)} / {total}
                  </Num>
                  <button
                    type="button"
                    disabled={(page + 1) * PAGE_SIZE >= total}
                    onClick={() => setPage((p) => p + 1)}
                    className="min-h-[44px] rounded-full bg-[#E6F4FD] px-4 font-semibold text-[#0B6FA8] disabled:opacity-40"
                  >
                    الأقدم
                  </button>
                </span>
              ) : null}
            </div>
          </section>
        </div>
      </div>
    </DashboardLayout>
  );
}
