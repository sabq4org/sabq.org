import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "wouter";
import { useRoleProtection } from "@/hooks/useRoleProtection";
import { DashboardLayout } from "@/components/DashboardLayout";
import { EXPECTED_STATE_META, bellStatus } from "@shared/publisherNotificationLog";
import {
  KindChip,
  Num,
  StatusChip,
  TONE_DOT,
  bellChipShort,
  bellDetail,
  emailChip,
  emailDetail,
  membersLabel,
  riyadhDate,
  riyadhTime,
  type LogEntry,
  type PublisherNotificationFile,
} from "@/components/admin/publishers/notificationLogUi";

const CARD = "bg-white rounded-[22px] shadow-[0_1px_3px_rgba(27,43,58,0.06)]";

function ExpandedItem({ entry }: { entry: LogEntry }) {
  const mail = emailChip(entry);
  const bell = bellStatus(entry.bellTotal, entry.bellRead);
  return (
    <article className={`${CARD} flex flex-col gap-3.5 px-[22px] py-5 outline outline-2 outline-[#1E9BE6]`} data-testid="notif-agency-expanded">
      <div className="flex flex-wrap items-center gap-2.5">
        <KindChip kind={entry.kind} />
        <span className="min-w-[200px] flex-1 text-base font-bold">{entry.title}</span>
        <Num className="text-[13px] text-[#617183]">
          {riyadhDate(entry.createdAt)} · {riyadhTime(entry.createdAt)}
        </Num>
      </div>
      <div className="rounded-2xl bg-[#F7F9FC] px-[18px] py-4 text-sm leading-[1.9]">
        <div className="mb-1 text-xs text-[#617183]">
          النص كما وصل للوكالة{entry.emailSubject ? <> · موضوع البريد: «{entry.emailSubject}»</> : null}
        </div>
        {entry.body}
      </div>
      <div className="flex flex-col">
        <div className="flex flex-wrap items-center gap-3 border-t border-[#EEF2F6] py-2.5">
          <span className="w-[100px] text-sm font-semibold sm:w-[130px]">البريد</span>
          <StatusChip tone={mail.tone}>{mail.label}</StatusChip>
          <span className="min-w-[200px] flex-1 text-[13px] text-[#55667A]">{emailDetail(entry)}</span>
        </div>
        <div className="flex flex-wrap items-center gap-3 border-t border-[#EEF2F6] py-2.5">
          <span className="w-[100px] text-sm font-semibold sm:w-[130px]">جرس البوابة</span>
          <StatusChip tone={bell.tone}>{bell.label}</StatusChip>
          <span className="min-w-[200px] flex-1 text-[13px] text-[#55667A]">{bellDetail(entry)}</span>
        </div>
      </div>
    </article>
  );
}

function CompactItem({ entry, onOpen }: { entry: LogEntry; onOpen: () => void }) {
  const mail = emailChip(entry);
  const bell = entry.bellTotal > 1 ? bellStatus(entry.bellTotal, entry.bellRead) : bellChipShort(entry);
  return (
    <button
      type="button"
      onClick={onOpen}
      className={`${CARD} flex w-full cursor-pointer flex-wrap items-center gap-3 border-0 px-[22px] py-4 text-right`}
      data-testid="notif-agency-item"
    >
      <KindChip kind={entry.kind} />
      <span className="min-w-[220px] flex-1 text-[15px] font-semibold">{entry.title}</span>
      <StatusChip tone={mail.tone}>{mail.label}</StatusChip>
      <StatusChip tone={bell.tone}>{bell.label}</StatusChip>
      <Num className="w-[90px] text-left text-[13px] text-[#617183]">{riyadhDate(entry.createdAt)}</Num>
    </button>
  );
}

export default function AdminPublisherNotificationAgency() {
  useRoleProtection("admin");
  const params = useParams<{ id: string }>();
  const id = params?.id ?? "";
  const [openId, setOpenId] = useState<string | null>(null);

  const { data, isLoading, isError } = useQuery<PublisherNotificationFile>({
    queryKey: [`/api/admin/publisher-notifications/agency/${id}`],
    enabled: !!id,
  });
  const file = data ?? null;
  const entries = Array.isArray(file?.log?.entries) ? file.log.entries : [];
  const expected = Array.isArray(file?.expected) ? file.expected : [];
  const opened = entries.find((e) => e.id === openId) ?? entries[0] ?? null;
  const pkg = file?.publisher.package ?? null;

  return (
    <DashboardLayout fullBleed>
      <div dir="rtl" className="min-h-screen bg-[#F4F7FB] px-4 pb-12 pt-7 text-[#1B2B3A] sm:px-6">
        <div className="mx-auto flex max-w-[1240px] flex-col gap-5">
          <Link
            href="/dashboard/admin/publisher-notifications"
            className="flex min-h-[44px] items-center self-start text-sm font-medium text-[#0B6FA8] no-underline hover:text-[#085a88]"
          >
            → سجل الإشعارات
          </Link>

          {isLoading ? (
            <div className={`${CARD} px-6 py-10 text-center text-[#617183]`}>جارٍ التحميل…</div>
          ) : isError || !file ? (
            <div className={`${CARD} px-6 py-10 text-center text-[#BF3038]`}>تعذر جلب ملف الوكالة، أو أنها غير موجودة.</div>
          ) : (
            <>
              <header className="flex flex-wrap items-end gap-4">
                <div className="flex min-w-[300px] flex-1 flex-col gap-1">
                  <div className="text-[13px] text-[#55667A]">ملف إشعارات الوكالة</div>
                  <h1 className="m-0 text-[28px] font-bold" data-testid="notif-agency-name">{file.publisher.agencyName}</h1>
                  <div className="mt-1 flex flex-wrap gap-2 text-[13px]">
                    {file.publisher.hasEmail ? (
                      <StatusChip tone="ok">بريد الوكالة مسجّل</StatusChip>
                    ) : (
                      <StatusChip tone="warn">لا بريد مسجّل للوكالة</StatusChip>
                    )}
                    <StatusChip tone="info">
                      {file.publisher.membersCount > 2 ? (
                        <>
                          <Num>{file.publisher.membersCount}</Num> {file.publisher.membersCount <= 10 ? "أعضاء" : "عضوًا"} في البوابة
                        </>
                      ) : (
                        `${membersLabel(file.publisher.membersCount)} في البوابة`
                      )}
                    </StatusChip>
                    {pkg ? <StatusChip tone="info">{pkg.isUnlimited ? "باقة مفتوحة" : "باقة محدودة"}</StatusChip> : <StatusChip tone="warn">لا باقة سارية</StatusChip>}
                    {!file.publisher.isActive ? <StatusChip tone="mute">الوكالة موقوفة</StatusChip> : null}
                  </div>
                </div>
                <Link
                  href={`/dashboard/admin/publishers/${file.publisher.id}`}
                  className="flex min-h-[44px] items-center rounded-full bg-[#E6F4FD] px-[18px] text-sm font-semibold text-[#0B6FA8] no-underline"
                >
                  فتح ملف الوكالة
                </Link>
              </header>

              {!file.log.logReady ? (
                <section role="status" className="rounded-[18px] bg-[#E6F4FD] px-5 py-4 text-sm leading-[1.7] text-[#0B6FA8]">
                  السجل ينتظر تنفيذ ملف SQL على قاعدة الإنتاج. يظهر الآن ما في جرس البوابة فقط.
                </section>
              ) : null}

              <div className="flex flex-wrap items-start gap-5">
                <section aria-label="الإشعارات المرسلة" className="flex min-w-0 flex-[999_1_560px] flex-col gap-3">
                  <div className="text-[13px] text-[#55667A]">ما أُرسل · الأحدث أولًا</div>
                  {entries.length === 0 ? (
                    <div className={`${CARD} px-[22px] py-8 text-center text-[#617183]`}>لم يُرسل لهذه الوكالة أي إشعار خلال آخر 180 يومًا.</div>
                  ) : (
                    entries.map((e) =>
                      opened && e.id === opened.id ? (
                        <ExpandedItem key={e.id} entry={e} />
                      ) : (
                        <CompactItem key={e.id} entry={e} onOpen={() => setOpenId(e.id)} />
                      ),
                    )
                  )}
                </section>

                <aside aria-label="ما يُتوقع إرساله" className={`${CARD} flex flex-[1_1_340px] flex-col gap-1 px-[22px] py-5`} data-testid="notif-agency-expected">
                  <div className="text-[13px] text-[#55667A]">التالي المتوقع</div>
                  <div className="mb-2 text-lg font-bold">
                    {pkg?.expiryDate ? (
                      <>
                        الباقة تنتهي <Num>{riyadhDate(pkg.expiryDate)}</Num>
                      </>
                    ) : pkg ? (
                      "باقة بلا تاريخ انتهاء"
                    ) : (
                      "لا باقة سارية الآن"
                    )}
                  </div>
                  {expected.map((n) => {
                    const meta = EXPECTED_STATE_META[n.state];
                    return (
                      <div key={n.key} className="flex items-start gap-3 border-t border-[#EEF2F6] py-3">
                        <span aria-hidden="true" className={`mt-1.5 h-2.5 w-2.5 flex-none rounded-full ${TONE_DOT[meta.tone]}`} />
                        <div className="flex flex-1 flex-col gap-0.5">
                          <div className="text-sm font-semibold">
                            {n.key === "monthly_report" ? `التقرير الشهري — ${new Intl.DateTimeFormat("ar-SA-u-ca-gregory-nu-latn", { month: "long", timeZone: "Asia/Riyadh" }).format(new Date(new Date(n.date).getTime() - 86_400_000))}` : n.title}
                          </div>
                          <div className="text-right text-[13px] text-[#617183]"><Num>{riyadhDate(n.date)}</Num></div>
                        </div>
                        <StatusChip tone={meta.tone}>{meta.label}</StatusChip>
                      </div>
                    );
                  })}
                  <p className="m-0 mt-2 text-[13px] leading-[1.7] text-[#55667A]">
                    لا يُرسل التذكير إن كان للوكالة طلب تجديد مفتوح أو باقة لاحقة مفعّلة.
                    {!file.renewalRemindersEnabled ? " تذكيرات قرب الانتهاء موقوفة على الخادم الآن." : null}
                  </p>
                </aside>
              </div>
            </>
          )}
        </div>
      </div>
    </DashboardLayout>
  );
}
