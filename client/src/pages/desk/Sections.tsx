// أقسام مكتب الويب: قائمة القرارات، الأخبار، الرأي، الرسائل، النظام.
// كل قسم يقرأ من ‎/api/desk/*‎ ويعرض المختار في PreviewPane بأفعاله.

import { useEffect, useMemo, useState } from "react";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { StaffCapabilities, StaffOpinionItem } from "@shared/staffApp";
import type { StaffNewsFilter } from "@shared/staffNews";
import {
  deskGet,
  deskSend,
  errorText,
  type DeskAlerts,
  type DeskBalances,
  type DeskHealth,
  type DeskInboxPage,
  type DeskTicketDetail,
  type StaffNewsBoard,
  type StaffOpinionBoard,
} from "./deskApi";
import { clock, money, when } from "./deskFormat";
import { PreviewPane, type PreviewKind } from "./Previews";

export interface QueueItem {
  key: string;
  kind: PreviewKind;
  id: string;
  title: string;
  sub: string;
  at: string | null;
  urgent?: boolean;
}

const KIND_LABEL: Record<PreviewKind, string> = { social: "تغريدة", opinion: "رأي", news: "خبر", edit: "تعديل" };
const KIND_PILL: Record<PreviewKind, string> = { social: "blue", opinion: "amber", news: "", edit: "green" };

// ── قائمة واحدة + معاينة، مع اختصارات J/K/P/S/R ─────────────────────

export function useListKeys(items: QueueItem[], selectedKey: string | null, select: (key: string) => void) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (document.querySelector('[role="dialog"]')) return;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
      const k = e.key.toLowerCase();
      if (k === "j" || k === "k") {
        if (items.length === 0) return;
        const idx = items.findIndex((i) => i.key === selectedKey);
        const next = k === "j" ? Math.min(items.length - 1, idx + 1) : Math.max(0, idx - 1);
        select(items[next < 0 ? 0 : next].key);
        e.preventDefault();
        return;
      }
      if (k === "p" || k === "s" || k === "r") {
        const kbd = Array.from(document.querySelectorAll<HTMLElement>(".dsk-preview .dsk-kbd")).find(
          (el) => el.textContent?.trim().toLowerCase() === k,
        );
        const btn = kbd?.closest("button");
        if (btn && !btn.disabled) {
          btn.click();
          e.preventDefault();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [items, selectedKey, select]);
}

export function ListAndPreview({
  items,
  caps,
  loading,
  error,
  empty,
  emptyContent,
  header,
  scheduledTimes,
  focusKey,
}: {
  items: QueueItem[];
  caps: StaffCapabilities;
  loading: boolean;
  error: string | null;
  empty: string;
  emptyContent?: React.ReactNode;
  header?: React.ReactNode;
  scheduledTimes?: string[];
  focusKey?: { key: string; nonce: number } | null;
}) {
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    if (focusKey?.key) setSelectedKey(focusKey.key);
  }, [focusKey?.key, focusKey?.nonce]);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3500);
    return () => window.clearTimeout(t);
  }, [toast]);

  const current = items.find((i) => i.key === selectedKey) ?? items[0] ?? null;
  const select = (key: string) => setSelectedKey(key);

  const handleDone = (message: string) => {
    setToast(message);
    if (!current) return;
    const idx = items.findIndex((i) => i.key === current.key);
    if (idx >= 0) {
      const next = items[idx + 1] ?? items[idx - 1] ?? null;
      setSelectedKey(next ? next.key : null);
    }
  };

  useListKeys(items, current?.key ?? null, select);

  if (!loading && !error && items.length === 0 && emptyContent) {
    return (
      <>
        {emptyContent}
        {toast && <div className="dsk-toast" role="status">{toast}</div>}
      </>
    );
  }

  return (
    <>
      <div className="dsk-split">
        <div className="dsk-panel dsk-list">
          {header}
          <div className="dsk-list-scroll" role="listbox" aria-label="بانتظار قرارك">
            {loading && items.length === 0 && <div className="dsk-empty">جارٍ التحميل…</div>}
            {error && <div className="dsk-err" style={{ margin: 12 }}>{error}</div>}
            {!loading && !error && items.length === 0 && <div className="dsk-empty">{empty}</div>}
            {items.map((it) => (
              <button
                key={it.key}
                type="button"
                role="option"
                aria-selected={current?.key === it.key}
                className={`dsk-row${current?.key === it.key ? " sel" : ""}`}
                onClick={() => select(it.key)}
              >
                <div style={{ display: "flex", flexDirection: "column", gap: 4, minWidth: 0, flex: 1 }}>
                  <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                    <span className={`dsk-pill ${KIND_PILL[it.kind]}`}>{KIND_LABEL[it.kind]}</span>
                    {it.urgent && <span className="dsk-pill red">عاجل</span>}
                    <span className="mono" style={{ marginInlineStart: "auto", fontSize: 12, color: "var(--ink3)" }}>{when(it.at)}</span>
                  </div>
                  <span className="t">{it.title}</span>
                  {it.sub && <span className="s">{it.sub}</span>}
                </div>
              </button>
            ))}
          </div>
          <div style={{ display: "flex", gap: 12, padding: "10px 16px", borderTop: "1px solid var(--line)", flexWrap: "wrap" }}>
            <span className="dsk-tag"><span className="dsk-kbd">J</span><span className="dsk-kbd">K</span> تنقل</span>
            <span className="dsk-tag"><span className="dsk-kbd">P</span> انشر (مع تأكيد)</span>
            <span className="dsk-tag"><span className="dsk-kbd">S</span> جدول</span>
            <span className="dsk-tag"><span className="dsk-kbd">R</span> ارفض/أعد</span>
          </div>
        </div>
        <div className="dsk-panel dsk-preview" aria-live="polite">
          <PreviewPane
            kind={current?.kind ?? null}
            id={current?.id ?? null}
            caps={caps}
            scheduledTimes={scheduledTimes}
            onDone={handleDone}
          />
        </div>
      </div>
      {toast && <div className="dsk-toast" role="status">{toast}</div>}
    </>
  );
}

// ── مصادر القائمة ───────────────────────────────────────────────────

export type SocialListStatus = "draft" | "scheduled" | "published" | "canceled";

export function useSocialQueue(enabled: boolean, status: SocialListStatus = "draft") {
  return useQuery({
    queryKey: ["desk", "inbox", `social-${status}`],
    queryFn: () => deskGet<DeskInboxPage>(`/inbox?type=social&status=${status}&limit=50`),
    enabled,
    refetchInterval: 60_000,
  });
}

export function useNewsBoard(enabled: boolean, filter: StaffNewsFilter = "all") {
  return useQuery({
    queryKey: ["desk", "news", filter],
    queryFn: () => deskGet<StaffNewsBoard>(`/news?filter=${filter}`),
    enabled,
    refetchInterval: 60_000,
  });
}

export function useOpinionBoard(enabled: boolean, weekStart?: string) {
  return useQuery({
    queryKey: ["desk", "opinion-board", weekStart ?? "current"],
    queryFn: () => deskGet<StaffOpinionBoard>(`/opinion/board${weekStart ? `?weekStart=${weekStart}` : ""}`),
    enabled,
    refetchInterval: 60_000,
  });
}

export function socialItems(page: DeskInboxPage | null | undefined): QueueItem[] {
  const items = Array.isArray(page?.items) ? page!.items : [];
  return items.map((i) => ({
    key: `social:${i.id}`,
    kind: "social",
    id: i.id,
    title: i.previewText || i.title,
    sub: i.sender?.name ?? "",
    at: i.createdAt,
  }));
}

export function newsItems(board: StaffNewsBoard | null | undefined): QueueItem[] {
  const items = Array.isArray(board?.items) ? board!.items : [];
  return items.map((i) =>
    i.kind === "draft"
      ? {
          key: `news:${i.id}`,
          kind: "news" as const,
          id: i.articleId,
          title: i.title,
          sub: [i.reporterName, i.categoryName, i.lockedBy ? `يحرره ${i.lockedBy}` : null].filter(Boolean).join(" · "),
          at: i.submittedAt,
          urgent: i.isBreaking,
        }
      : {
          key: `edit:${i.id}`,
          kind: "edit" as const,
          id: i.id,
          title: i.title,
          sub: `${i.requesterName} · ${i.label}`,
          at: i.submittedAt,
          urgent: i.urgent,
        },
  );
}

export function opinionPending(board: StaffOpinionBoard | null | undefined): StaffOpinionItem[] {
  const all = [...(Array.isArray(board?.slots) ? board!.slots : []), ...(Array.isArray(board?.unslotted) ? board!.unslotted : [])];
  return all.filter((s) => s.article && (s.article.status === "new_draft" || s.article.status === "in_prep"));
}

export function opinionItems(list: StaffOpinionItem[]): QueueItem[] {
  return list.map((s) => ({
    key: `opinion:${s.article!.id}`,
    kind: "opinion" as const,
    id: s.article!.id,
    title: s.article!.title,
    sub: `${s.writer.name}${s.slotAt ? ` · خانته ${when(s.slotAt)}` : ""}`,
    at: s.article!.submittedAt,
  }));
}

// ── المكتب: كل ما ينتظر قرارك ───────────────────────────────────────

export type QueueFilter = "all" | PreviewKind | "social_scheduled" | "social_published" | "social_canceled";

export function DecisionQueue({
  caps,
  filterReq,
  focusKey,
}: {
  caps: StaffCapabilities;
  filterReq?: { filter: QueueFilter; nonce: number } | null;
  focusKey?: { key: string; nonce: number } | null;
}) {
  const [filter, setFilter] = useState<QueueFilter>("all");
  const social = useSocialQueue(caps.canSocial.view, "draft");
  const socialScheduled = useSocialQueue(caps.canSocial.view, "scheduled");
  const socialPublished = useSocialQueue(caps.canSocial.view && filter === "social_published", "published");
  const socialCanceled = useSocialQueue(caps.canSocial.view && filter === "social_canceled", "canceled");
  const news = useNewsBoard(caps.canNews);
  const opinion = useOpinionBoard(caps.canOpinion.view);

  useEffect(() => {
    if (filterReq?.filter) setFilter(filterReq.filter);
  }, [filterReq?.filter, filterReq?.nonce]);

  const allPending = useMemo(() => {
    const list = [...socialItems(social.data), ...opinionItems(opinionPending(opinion.data)), ...newsItems(news.data)];
    return list.sort((a, b) => Number(Boolean(b.urgent)) - Number(Boolean(a.urgent)) || (Date.parse(b.at ?? "") || 0) - (Date.parse(a.at ?? "") || 0));
  }, [social.data, opinion.data, news.data]);

  const scheduledList = useMemo(() => {
    const items = Array.isArray(socialScheduled.data?.items) ? socialScheduled.data!.items : [];
    return items.map((i) => ({
      key: `social:${i.id}`,
      kind: "social" as const,
      id: i.id,
      title: i.previewText || i.title,
      sub: [i.sender?.name, i.scheduledAt ? `تُنشر ${when(i.scheduledAt)}` : null].filter(Boolean).join(" · "),
      at: i.scheduledAt ?? i.createdAt,
    }));
  }, [socialScheduled.data]);

  const scheduledTimes = useMemo(() => {
    const items = Array.isArray(socialScheduled.data?.items) ? socialScheduled.data!.items : [];
    return items.map((i) => i.scheduledAt).filter((t): t is string => typeof t === "string" && t.length > 0);
  }, [socialScheduled.data]);

  const nextScheduledIso = useMemo(() => {
    const now = Date.now();
    const upcoming = scheduledTimes
      .map((t) => ({ iso: t, ms: Date.parse(t) }))
      .filter((x) => Number.isFinite(x.ms) && x.ms >= now)
      .sort((a, b) => a.ms - b.ms);
    return upcoming[0]?.iso ?? null;
  }, [scheduledTimes]);

  const counts = {
    all: allPending.length,
    social: allPending.filter((i) => i.kind === "social").length,
    opinion: allPending.filter((i) => i.kind === "opinion").length,
    news: allPending.filter((i) => i.kind === "news").length,
    edit: allPending.filter((i) => i.kind === "edit").length,
    social_scheduled: scheduledList.length,
  };

  let shown: QueueItem[];
  let loading: boolean;
  let err: unknown;
  let emptyText = "لا شيء ينتظر قرارك الآن.";

  if (filter === "social_scheduled") {
    shown = scheduledList;
    loading = socialScheduled.isLoading;
    err = socialScheduled.error;
    emptyText = "لا تغريدات مجدولة حاليًا.";
  } else if (filter === "social_published") {
    shown = socialItems(socialPublished.data);
    loading = socialPublished.isLoading;
    err = socialPublished.error;
    emptyText = "لا تغريدات منشورة في السجل القريب.";
  } else if (filter === "social_canceled") {
    shown = socialItems(socialCanceled.data);
    loading = socialCanceled.isLoading;
    err = socialCanceled.error;
    emptyText = "لا تغريدات مرفوضة.";
  } else {
    shown = filter === "all" ? allPending : allPending.filter((i) => i.kind === filter);
    loading = social.isLoading || news.isLoading || opinion.isLoading;
    err = [social.error, news.error, opinion.error].find(Boolean);
  }

  const pendingChips: Array<[QueueFilter, string, number, boolean]> = [
    ["all", "الكل", counts.all, true],
    ["social", "تغريدات", counts.social, caps.canSocial.view],
    ["opinion", "رأي", counts.opinion, caps.canOpinion.view],
    ["news", "أخبار", counts.news, caps.canNews],
    ["edit", "تعديلات", counts.edit, caps.canNews],
  ];

  const calmHero =
    filter === "all" ? (
      <div className="dsk-panel dsk-calm">
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <strong style={{ fontSize: 18 }}>لا شيء بانتظارك الآن</strong>
          <span style={{ fontSize: 14, color: "var(--ink2)" }}>
            {nextScheduledIso
              ? `أقرب تغريدة مجدولة الساعة ${clock(nextScheduledIso)} (${counts.social_scheduled} مجدولة).`
              : "الطابور صافٍ. ستظهر هنا أي مادة جديدة فور وصولها."}
          </span>
        </div>
        {caps.canSocial.view && counts.social_scheduled > 0 && (
          <button type="button" className="dsk-btn sm ghost" onClick={() => setFilter("social_scheduled")}>
            عرض المجدولة ({counts.social_scheduled})
          </button>
        )}
      </div>
    ) : undefined;

  return (
    <section id="desk-queue" aria-label="قرارات بانتظارك" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>بانتظار قرارك</h2>
        {pendingChips
          .filter(([, , , ok]) => ok)
          .map(([k, label, count]) => (
            <button key={k} type="button" className={`dsk-chip${filter === k ? " on" : ""}`} onClick={() => setFilter(k)} aria-pressed={filter === k}>
              {label} <span className="n mono">{count}</span>
            </button>
          ))}
        {caps.canSocial.view && (
          <>
            <span style={{ width: 1, height: 22, background: "var(--line2)", marginInline: 2 }} aria-hidden="true" />
            <button
              type="button"
              className={`dsk-chip${filter === "social_scheduled" ? " on" : ""}`}
              onClick={() => setFilter("social_scheduled")}
              aria-pressed={filter === "social_scheduled"}
            >
              مجدولة <span className="n mono">{counts.social_scheduled}</span>
            </button>
            <button
              type="button"
              className={`dsk-chip${filter === "social_published" ? " on" : ""}`}
              onClick={() => setFilter("social_published")}
              aria-pressed={filter === "social_published"}
            >
              منشورة
            </button>
            <button
              type="button"
              className={`dsk-chip${filter === "social_canceled" ? " on" : ""}`}
              onClick={() => setFilter("social_canceled")}
              aria-pressed={filter === "social_canceled"}
            >
              مرفوضة
            </button>
          </>
        )}
      </div>
      <ListAndPreview
        items={shown}
        caps={caps}
        loading={loading}
        error={err ? errorText(err, "تعذر تحميل بعض القوائم") : null}
        empty={emptyText}
        emptyContent={calmHero}
        scheduledTimes={scheduledTimes}
        focusKey={focusKey}
      />
    </section>
  );
}

// ── الأخبار ─────────────────────────────────────────────────────────

const NEWS_FILTERS: Array<[StaffNewsFilter, string, keyof StaffNewsBoard["counts"]]> = [
  ["all", "الكل", "all"],
  ["reporters", "المراسلون", "reporters"],
  ["edit_requests", "طلبات التعديل", "editRequests"],
  ["email", "البريد", "email"],
];

export function NewsSection({
  caps,
  filterReq,
  focusKey,
}: {
  caps: StaffCapabilities;
  filterReq?: { filter: StaffNewsFilter; nonce: number } | null;
  focusKey?: { key: string; nonce: number } | null;
}) {
  const [filter, setFilter] = useState<StaffNewsFilter>("all");
  const [search, setSearch] = useState("");
  useEffect(() => {
    if (filterReq?.filter) setFilter(filterReq.filter);
  }, [filterReq?.filter, filterReq?.nonce]);
  const q = useNewsBoard(true, filter);
  const counts = q.data?.counts;
  const allItems = useMemo(() => newsItems(q.data), [q.data]);
  const needle = search.trim().toLowerCase();
  const shown = useMemo(
    () => (needle ? allItems.filter((i) => i.title.toLowerCase().includes(needle) || i.sub.toLowerCase().includes(needle)) : allItems),
    [allItems, needle],
  );
  return (
    <section style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
        {NEWS_FILTERS.map(([k, label, ck]) => (
          <button key={k} type="button" className={`dsk-chip${filter === k ? " on" : ""}`} onClick={() => setFilter(k)} aria-pressed={filter === k}>
            {label} <span className="n mono">{counts ? counts[ck] : "—"}</span>
          </button>
        ))}
        {q.data?.oldestAt && <span className="dsk-tag">أقدمها {when(q.data.oldestAt)}</span>}
        <input
          type="search"
          className="dsk-search"
          style={{ marginInlineStart: "auto" }}
          placeholder="ابحث بالعنوان أو المراسل…"
          aria-label="بحث في الأخبار"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>
      <ListAndPreview
        items={shown}
        caps={caps}
        loading={q.isLoading}
        error={q.error ? errorText(q.error) : null}
        empty={needle ? "لا نتائج مطابقة للبحث." : "لا أخبار بانتظار القرار."}
        focusKey={focusKey}
      />
    </section>
  );
}

// ── الرأي: لوحة الأسبوع ─────────────────────────────────────────────

const WEEKDAYS = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];

function shiftWeek(weekStart: string, days: number): string {
  const d = new Date(`${weekStart}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function riyadhDate(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(Date.parse(iso) + 3 * 3600_000);
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
}

const SLOT_STATE: Record<string, { label: string; pill: string }> = {
  arrived: { label: "وصل", pill: "amber" },
  missing: { label: "لم يصل", pill: "" },
  late: { label: "متأخر", pill: "red" },
  scheduled: { label: "مجدول", pill: "green" },
  published: { label: "منشور", pill: "blue" },
};

export function OpinionSection({
  caps,
  focusId,
}: {
  caps: StaffCapabilities;
  focusId?: { id: string; nonce: number } | null;
}) {
  const [weekStart, setWeekStart] = useState<string | undefined>(undefined);
  const q = useOpinionBoard(true, weekStart);
  const board = q.data;
  const [selected, setSelected] = useState<string | null>(null);
  useEffect(() => {
    if (focusId?.id) setSelected(focusId.id);
  }, [focusId?.id, focusId?.nonce]);
  const pending = opinionItems(opinionPending(board));
  const current = selected ?? pending[0]?.id ?? null;

  return (
    <section style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
        <button type="button" className="dsk-btn sm ghost" disabled={!board} onClick={() => board && setWeekStart(shiftWeek(board.weekStart, 7))}>
          الأسبوع التالي
        </button>
        <span className="mono" style={{ fontSize: 14 }}>{board?.weekStart ?? "…"}</span>
        <button type="button" className="dsk-btn sm ghost" disabled={!board} onClick={() => board && setWeekStart(shiftWeek(board.weekStart, -7))}>
          الأسبوع السابق
        </button>
        {weekStart && (
          <button type="button" className="dsk-chip" onClick={() => setWeekStart(undefined)}>هذا الأسبوع</button>
        )}
        <span className="dsk-tag">بانتظار المكتب <span className="mono">{board?.pendingCount ?? 0}</span></span>
      </div>
      {q.error && <div className="dsk-err">{errorText(q.error)}</div>}
      {board && (
        <div className="dsk-week" role="grid" aria-label="لوحة الأسبوع">
          {board.days.map((day) => {
            const slots = board.slots.filter((s) => riyadhDate(s.slotAt) === day.date);
            return (
              <div key={day.date} role="row" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, color: "var(--ink2)" }}>
                  <strong>{WEEKDAYS[day.weekday]}</strong>
                  <span className="mono">{day.date.slice(5)}</span>
                </div>
                {slots.length === 0 && <span style={{ fontSize: 12, color: "var(--ink3)" }}>لا خانات</span>}
                {slots.map((s) => {
                  const st = SLOT_STATE[s.state] ?? { label: s.state, pill: "" };
                  const id = s.article?.id ?? null;
                  return (
                    <button
                      key={`${s.writer.id}:${s.slotAt}`}
                      type="button"
                      role="gridcell"
                      className={`dsk-slot${s.article ? "" : " missing"}${id && id === current ? " sel" : ""}`}
                      disabled={!id}
                      onClick={() => id && setSelected(id)}
                    >
                      <span style={{ display: "flex", justifyContent: "space-between", gap: 6 }}>
                        <span className="mono" style={{ fontSize: 12, color: "var(--ink3)" }}>{clock(s.slotAt)}</span>
                        <span className={`dsk-pill ${st.pill}`} style={{ fontSize: 11, padding: "1px 8px" }}>{st.label}</span>
                      </span>
                      <span style={{ fontSize: 13, fontWeight: 600 }}>{s.writer.name}</span>
                      {s.article && <span style={{ fontSize: 12, color: "var(--ink2)", lineHeight: 1.5 }}>{s.article.title}</span>}
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>
      )}
      {board && board.unslotted.length > 0 && (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <span className="dsk-tag">بلا خانة ثابتة:</span>
          {board.unslotted
            .filter((s) => s.article)
            .map((s) => (
              <button key={s.article!.id} type="button" className={`dsk-chip${s.article!.id === current ? " on" : ""}`} onClick={() => setSelected(s.article!.id)}>
                {s.writer.name}: {s.article!.title}
              </button>
            ))}
        </div>
      )}
      <div className="dsk-panel dsk-preview" style={{ position: "static", maxHeight: "none" }}>
        <PreviewPane kind={current ? "opinion" : null} id={current} caps={caps} onDone={() => undefined} />
      </div>
    </section>
  );
}

// ── الرسائل ─────────────────────────────────────────────────────────

const TICKET_STATUS: Record<string, string> = { open: "مفتوحة", answered: "تم الرد", closed: "مغلقة" };
const QUICK_REPLIES = ["وصلت رسالتك، نعمل عليها الآن.", "تم، شكرًا لك.", "نحتاج تفاصيل أكثر لنتابع."];

function TicketThread({ id }: { id: string }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["desk", "ticket", id], queryFn: () => deskGet<DeskTicketDetail>(`/tickets/${id}`) });
  const [text, setText] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const reply = useMutation({
    mutationFn: (message: string) => deskSend("POST", `/tickets/${id}/reply`, { message }),
    onSuccess: () => {
      setText("");
      setErr(null);
      void qc.invalidateQueries({ queryKey: ["desk"] });
    },
    onError: (e) => setErr(errorText(e, "تعذر إرسال الرد")),
  });
  const status = useMutation({
    mutationFn: (s: "open" | "answered" | "closed") => deskSend("PATCH", `/tickets/${id}/status`, { status: s }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["desk"] }),
    onError: (e) => setErr(errorText(e, "تعذر تغيير الحالة")),
  });

  if (q.isLoading) return <div className="dsk-empty">جارٍ التحميل…</div>;
  if (q.isError || !q.data) return <div className="dsk-err">{errorText(q.error, "تعذر فتح الرسالة")}</div>;
  const { ticket, messages } = q.data;
  const msgs = Array.isArray(messages) ? messages : [];
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <h2 style={{ margin: 0, fontSize: 20 }}>{ticket.title}</h2>
        <span className="dsk-pill">{TICKET_STATUS[ticket.status] ?? ticket.status}</span>
        <span style={{ marginInlineStart: "auto", display: "flex", gap: 6 }}>
          {ticket.status !== "closed" ? (
            <button type="button" className="dsk-btn sm ghost" disabled={status.isPending} onClick={() => status.mutate("closed")}>أغلق</button>
          ) : (
            <button type="button" className="dsk-btn sm ghost" disabled={status.isPending} onClick={() => status.mutate("open")}>أعد فتحها</button>
          )}
        </span>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {msgs.map((m) => (
          <div key={m.id} className={`dsk-bubble ${m.senderRole === "admin" ? "me" : "them"}`}>
            <div style={{ fontSize: 12, color: "var(--ink3)", marginBottom: 2 }}>
              {m.senderName ?? (m.senderRole === "admin" ? "المكتب" : "الكاتب")} · <span className="mono">{when(m.createdAt)}</span>
            </div>
            {m.message}
          </div>
        ))}
      </div>
      {err && <div className="dsk-err">{err}</div>}
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        {QUICK_REPLIES.map((r) => (
          <button key={r} type="button" className="dsk-chip" onClick={() => setText(r)}>{r}</button>
        ))}
      </div>
      <label style={{ fontSize: 13, color: "var(--ink2)" }}>
        ردّك
        <textarea className="dsk-textarea" value={text} onChange={(e) => setText(e.target.value)} />
      </label>
      <div>
        <button type="button" className="dsk-btn pri" disabled={reply.isPending || !text.trim()} onClick={() => reply.mutate(text.trim())}>
          أرسل الرد
        </button>
      </div>
    </div>
  );
}

export function MessagesSection({ focusId }: { focusId?: { id: string; nonce: number } | null }) {
  const [status, setStatus] = useState<"open" | "answered" | "closed" | "all">("open");
  const [search, setSearch] = useState("");
  // تحميل تراكمي بالمؤشر: الخادم يقطع عند 50 ويعيد nextCursor للبقية.
  const q = useInfiniteQuery({
    queryKey: ["desk", "inbox", "ticket", status],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) =>
      deskGet<DeskInboxPage>(
        `/inbox?type=ticket&limit=50${status === "all" ? "" : `&status=${status}`}${pageParam ? `&cursor=${encodeURIComponent(pageParam)}` : ""}`,
      ),
    getNextPageParam: (last) => last?.nextCursor ?? null,
    refetchInterval: 60_000,
  });
  const allItems = useMemo(
    () => (q.data?.pages ?? []).flatMap((p) => (Array.isArray(p?.items) ? p.items : [])),
    [q.data],
  );
  const needle = search.trim().toLowerCase();
  const items = useMemo(
    () =>
      needle
        ? allItems.filter(
            (t) =>
              t.title.toLowerCase().includes(needle) ||
              (t.sender?.name ?? "").toLowerCase().includes(needle) ||
              (t.previewText ?? "").toLowerCase().includes(needle),
          )
        : allItems,
    [allItems, needle],
  );
  const [selected, setSelected] = useState<string | null>(null);
  useEffect(() => {
    if (focusId?.id) {
      setStatus("all");
      setSelected(focusId.id);
    }
  }, [focusId?.id, focusId?.nonce]);
  // تثبيت المختار: بعد الرد تنتقل الرسالة إلى «تم الرد» فتبقى المحادثة مفتوحة.
  useEffect(() => {
    if (!selected && items[0]) setSelected(items[0].id);
  }, [selected, items]);
  const current = selected ?? items[0]?.id ?? null;
  return (
    <section style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        {(["open", "answered", "closed", "all"] as const).map((s) => (
          <button key={s} type="button" className={`dsk-chip${status === s ? " on" : ""}`} onClick={() => { setStatus(s); setSelected(null); }} aria-pressed={status === s}>
            {s === "all" ? "الكل" : TICKET_STATUS[s]}
          </button>
        ))}
        <input
          type="search"
          className="dsk-search"
          style={{ marginInlineStart: "auto" }}
          placeholder="ابحث في الرسائل…"
          aria-label="بحث في الرسائل"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>
      <div className="dsk-split">
        <div className="dsk-panel dsk-list">
          <div className="dsk-list-scroll">
            {q.isLoading && <div className="dsk-empty">جارٍ التحميل…</div>}
            {q.error && <div className="dsk-err" style={{ margin: 12 }}>{errorText(q.error)}</div>}
            {!q.isLoading && items.length === 0 && <div className="dsk-empty">{needle ? "لا رسائل مطابقة للبحث." : "لا رسائل هنا."}</div>}
            {items.map((t) => (
              <button key={t.id} type="button" className={`dsk-row${t.id === current ? " sel" : ""}`} onClick={() => setSelected(t.id)}>
                <div style={{ display: "flex", flexDirection: "column", gap: 4, flex: 1, minWidth: 0 }}>
                  <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                    {t.hasUnread && <span className="dsk-dot" style={{ background: "var(--blue)" }} aria-label="غير مقروءة" />}
                    <strong style={{ fontSize: 14 }}>{t.sender?.name}</strong>
                    <span className="mono" style={{ marginInlineStart: "auto", fontSize: 12, color: "var(--ink3)" }}>{when(t.updatedAt)}</span>
                  </div>
                  <span className="t">{t.title}</span>
                  <span className="s">{t.previewText}</span>
                </div>
              </button>
            ))}
            {q.hasNextPage && (
              <div style={{ padding: 12, display: "flex", justifyContent: "center" }}>
                <button type="button" className="dsk-btn sm ghost" disabled={q.isFetchingNextPage} onClick={() => void q.fetchNextPage()}>
                  {q.isFetchingNextPage ? "جارٍ التحميل…" : "حمّل الأقدم"}
                </button>
              </div>
            )}
          </div>
        </div>
        <div className="dsk-panel dsk-preview">
          {current ? <TicketThread key={current} id={current} /> : <div className="dsk-empty">اختر رسالة.</div>}
        </div>
      </div>
    </section>
  );
}

// ── النظام ──────────────────────────────────────────────────────────

const MODEL_STATUS: Record<string, { label: string; pill: string }> = {
  up: { label: "يعمل", pill: "green" },
  degraded: { label: "متعثر", pill: "amber" },
  down: { label: "متوقف", pill: "red" },
};

const BAL_STATE: Record<string, { label: string; pill: string }> = {
  healthy: { label: "جيد", pill: "green" },
  low: { label: "منخفض", pill: "amber" },
  critical: { label: "حرج", pill: "red" },
  not_configured: { label: "غير مهيأ", pill: "" },
  unavailable: { label: "تعذرت القراءة", pill: "" },
};

function BalanceEditor({ provider, unit, onClose }: { provider: string; unit: string; onClose: () => void }) {
  const qc = useQueryClient();
  const [mode, setMode] = useState<"add" | "set" | "budget">(provider === "gemini" ? "budget" : "set");
  const [amount, setAmount] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const m = useMutation({
    mutationFn: () => deskSend("POST", `/system/balances/${provider}/topup`, { mode, amountUsd: Number(amount) }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["desk"] });
      onClose();
    },
    onError: (e) => setErr(errorText(e)),
  });
  const n = Number(amount);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8, paddingTop: 8 }}>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        {(provider === "gemini" ? (["budget"] as const) : (["set", "add"] as const)).map((k) => (
          <button key={k} type="button" className={`dsk-chip${mode === k ? " on" : ""}`} onClick={() => setMode(k)}>
            {k === "set" ? "الرصيد الحالي" : k === "add" ? "أضفت شحنة" : "الميزانية الشهرية"}
          </button>
        ))}
      </div>
      <input
        className="dsk-input mono ltr"
        inputMode="decimal"
        placeholder={unit === "characters" ? "عدد الأحرف" : "USD"}
        value={amount}
        onChange={(e) => setAmount(e.target.value)}
        aria-label="المبلغ"
      />
      {err && <div className="dsk-err">{err}</div>}
      <div style={{ display: "flex", gap: 8 }}>
        <button type="button" className="dsk-btn sm pri" disabled={m.isPending || !(n > 0)} onClick={() => m.mutate()}>احفظ</button>
        <button type="button" className="dsk-btn sm ghost" onClick={onClose}>إلغاء</button>
      </div>
    </div>
  );
}

export function SystemSection({ caps }: { caps: StaffCapabilities }) {
  const health = useQuery({ queryKey: ["desk", "health"], queryFn: () => deskGet<DeskHealth>("/system/health"), enabled: caps.canSystemHealth, refetchInterval: 60_000 });
  const alerts = useQuery({ queryKey: ["desk", "alerts"], queryFn: () => deskGet<DeskAlerts>("/alerts"), enabled: caps.canAdminAlerts, refetchInterval: 60_000 });
  const balances = useQuery({ queryKey: ["desk", "balances"], queryFn: () => deskGet<DeskBalances>("/system/balances"), enabled: caps.canSystemHealth });
  const [editing, setEditing] = useState<string | null>(null);
  const models = Array.isArray(health.data?.models) ? health.data!.models : [];
  const alertItems = Array.isArray(alerts.data?.items) ? alerts.data!.items : [];
  const providers = Array.isArray(balances.data?.providers) ? balances.data!.providers : [];

  return (
    <section style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(320px,1fr))", gap: 16, alignItems: "start" }}>
      {caps.canAdminAlerts && (
        <div className="dsk-panel" style={{ padding: 20, display: "flex", flexDirection: "column", gap: 12 }}>
          <h2 style={{ margin: 0, fontSize: 17 }}>
            التنبيهات <span className="dsk-pill red mono">{alerts.data?.counts.urgent ?? 0}</span>
          </h2>
          {alerts.error && <div className="dsk-err">{errorText(alerts.error)}</div>}
          {alertItems.length === 0 && !alerts.isLoading && <div className="dsk-empty">لا تنبيهات.</div>}
          {alertItems.map((a) => (
            <div key={a.id} style={{ display: "flex", gap: 10 }}>
              <span style={{ width: 3, borderRadius: 3, background: a.severity === "urgent" ? "#BF3038" : "#D08A00", flex: "none" }} />
              <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                <span style={{ fontSize: 14, fontWeight: 600 }}>{a.title}</span>
                <span style={{ fontSize: 13, color: "var(--ink2)" }}>{a.body}</span>
                <span className="mono" style={{ fontSize: 12, color: "var(--ink3)" }}>{when(a.occurredAt)}</span>
              </div>
            </div>
          ))}
        </div>
      )}
      <div className="dsk-panel" style={{ padding: 20, display: "flex", flexDirection: "column", gap: 12 }}>
        <h2 style={{ margin: 0, fontSize: 17 }}>نماذج الذكاء</h2>
        {health.data && (
          <div className={`dsk-pill ${health.data.summary.status === "ok" ? "green" : health.data.summary.status === "down" ? "red" : "amber"}`} style={{ alignSelf: "flex-start" }}>
            {health.data.summary.title}
          </div>
        )}
        {health.error && <div className="dsk-err">{errorText(health.error)}</div>}
        {models.map((m) => {
          const st = MODEL_STATUS[m.status];
          return (
            <div key={`${m.provider}:${m.modelId}`} style={{ display: "flex", alignItems: "center", gap: 10, borderBottom: "1px solid var(--line)", paddingBottom: 8 }}>
              <div style={{ display: "flex", flexDirection: "column", flex: 1, minWidth: 0 }}>
                <span style={{ fontSize: 14, fontWeight: 600 }}>{m.providerLabel}</span>
                <span className="mono ltr" style={{ fontSize: 12, color: "var(--ink3)", textAlign: "end" }}>{m.modelId}</span>
              </div>
              <span className="mono" style={{ fontSize: 12, color: "var(--ink3)" }}>{m.failures24h}/{m.requests24h}</span>
              <span className={`dsk-pill ${st.pill}`}>{st.label}</span>
            </div>
          );
        })}
      </div>
      <div className="dsk-panel" style={{ padding: 20, display: "flex", flexDirection: "column", gap: 12 }}>
        <h2 style={{ margin: 0, fontSize: 17 }}>الأرصدة</h2>
        {balances.data && <span style={{ fontSize: 13, color: "var(--ink2)" }}>{balances.data.summary.text}</span>}
        {balances.error && <div className="dsk-err">{errorText(balances.error)}</div>}
        {providers.map((b) => (
          <div key={b.provider} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 14 }}>
              <span>{b.label}</span>
              <span style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <span className="mono">{money(b.amount, b.unit)}</span>
                {BAL_STATE[b.state] && <span className={`dsk-pill ${BAL_STATE[b.state].pill}`} style={{ fontSize: 11 }}>{BAL_STATE[b.state].label}</span>}
              </span>
            </div>
            {typeof b.fraction === "number" && (
              <div className="dsk-bar"><span style={{ width: `${Math.round(Math.min(1, Math.max(0, b.fraction)) * 100)}%`, background: b.state === "critical" ? "#BF3038" : b.state === "low" ? "#D08A00" : undefined }} /></div>
            )}
            {b.daysLeft !== null && <span className="dsk-tag">يكفي نحو <span className="mono">{b.daysLeft}</span> يوم</span>}
            {balances.data?.canManage && caps.canManageBalances && b.kind !== "actual" && (
              editing === b.provider ? (
                <BalanceEditor provider={b.provider} unit={b.unit} onClose={() => setEditing(null)} />
              ) : (
                <button type="button" className="dsk-btn sm ghost" style={{ alignSelf: "flex-start" }} onClick={() => setEditing(b.provider)}>حدّث الرصيد</button>
              )
            )}
          </div>
        ))}
      </div>
    </section>
  );
}

