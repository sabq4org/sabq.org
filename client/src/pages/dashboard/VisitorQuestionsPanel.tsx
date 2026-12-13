/**
 * تبويب «أسئلة الزوار» في مكتب دليل الخدمات: تشغيل «اسأل مُعين» للجمهور والسقف اليومي،
 * وأسئلة لم يجد لها مُعين إجابة (آخر 7 أيام) لإرسالها إلى طابور المكتب أو تجاهلها.
 * التصميم المعتمد 2026-12-13 (https://claude.ai/artifact/9qb7YiCe3bbBgE6tAi8X7f، الشاشة 4).
 */
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, RefreshCw } from "lucide-react";
import { apiRequest } from "@/lib/queryClient";

type Settings = { enabled: boolean; dailyLimit: number };
type OpenQuestion = { id: string; sample: string; askedCount: number; topic: string | null; lastAskedAt: string };
type View = { settings: Settings; week: { asked: number; answered: number }; open: OpenQuestion[] };

const BASE = "/api/admin/service-guide-questions";
const TOPICS: { id: string; label: string }[] = [
  { id: "salaries", label: "الرواتب" },
  { id: "citizen", label: "حساب المواطن" },
  { id: "security", label: "الضمان الاجتماعي" },
  { id: "pensions", label: "التقاعد" },
  { id: "education", label: "التعليم" },
  { id: "housing", label: "الإسكان" },
  { id: "government", label: "الخدمات الحكومية" },
  { id: "bills", label: "الفواتير" },
];

function percent(part: number, total: number): number {
  return total > 0 ? Math.round((part / total) * 100) : 0;
}

export function VisitorQuestionsPanel({ onToast }: { onToast: (text: string) => void }) {
  const queryClient = useQueryClient();
  const [topics, setTopics] = useState<Record<string, string>>({});
  const [limitDraft, setLimitDraft] = useState<string | null>(null);
  const view = useQuery<View>({ queryKey: [BASE], queryFn: () => apiRequest<View>(BASE), retry: false });
  const refresh = () => queryClient.invalidateQueries({ queryKey: [BASE] });

  const settings = useMutation({
    mutationFn: (next: Settings) => apiRequest<Settings>(`${BASE}/settings`, { method: "PUT", body: JSON.stringify(next) }),
    onSuccess: async (saved) => {
      setLimitDraft(null);
      await refresh();
      await queryClient.invalidateQueries({ queryKey: ["/api/service-guide/ask/status"] });
      onToast(saved.enabled ? "«اسأل مُعين» يعمل للزوار الآن" : "«اسأل مُعين» مغلق للزوار");
    },
    onError: () => onToast("تعذّر حفظ الإعداد"),
  });
  const toDesk = useMutation({
    mutationFn: ({ id, topic }: { id: string; topic: string }) =>
      apiRequest(`${BASE}/${id}/desk`, { method: "POST", body: JSON.stringify({ topic }) }),
    onSuccess: async () => {
      await refresh();
      await queryClient.invalidateQueries({ queryKey: ["/api/admin/service-guides/desk"] });
      onToast("أُرسل السؤال لطابور مُعين");
    },
    onError: () => onToast("تعذّر الإرسال"),
  });
  const dismiss = useMutation({
    mutationFn: (id: string) => apiRequest(`${BASE}/${id}/dismiss`, { method: "POST", body: "{}" }),
    onSuccess: async () => { await refresh(); onToast("أُخفي السؤال"); },
    onError: () => onToast("تعذّر الإخفاء"),
  });

  if (view.isLoading) return <section className="vq"><div className="empty loading"><Loader2 className="spin" aria-hidden /> جارٍ التحميل…</div></section>;
  if (view.isError || !view.data) {
    return <section className="vq"><div className="empty error-panel">
      <strong>تعذّر تحميل أسئلة الزوار</strong>
      <p>قد يكون جدول الأسئلة لم يُنشأ بعد في قاعدة البيانات.</p>
      <button type="button" className="btn" onClick={() => void view.refetch()}><RefreshCw aria-hidden /> إعادة المحاولة</button>
    </div></section>;
  }
  const { week, open } = view.data;
  const current = view.data.settings;
  const limitValue = limitDraft ?? String(current.dailyLimit);
  const busy = settings.isPending;

  return <section className="vq" aria-labelledby="vq-h">
    <div className="vq-head">
      <div>
        <h2 id="vq-h">أسئلة الزوار بلا إجابة</h2>
        <p>آخر 7 أيام · {week.asked} سؤالًا، أجاب مُعين {week.answered} ({percent(week.answered, week.asked)}%)</p>
      </div>
      <img src="/desk-assets/mascots/jojo.webp" alt="" className="vq-jojo" />
    </div>

    <div className="vq-settings">
      <label className="vq-switch">
        <input type="checkbox" checked={current.enabled} disabled={busy}
          onChange={(event) => settings.mutate({ enabled: event.currentTarget.checked, dailyLimit: current.dailyLimit })} />
        <span><b>«اسأل مُعين» للزوار</b><small>{current.enabled ? "يعمل في صفحة دليل الخدمات" : "مغلق؛ يظهر لك وحدك لتجربه"}</small></span>
      </label>
      <form className="vq-limit" onSubmit={(event) => {
        event.preventDefault();
        const n = Number(limitValue);
        if (!Number.isInteger(n) || n < 0 || n > 100000) return onToast("اكتب رقمًا بين 0 و100000");
        settings.mutate({ enabled: current.enabled, dailyLimit: n });
      }}>
        <label htmlFor="vq-limit">السقف اليومي للأسئلة</label>
        <input id="vq-limit" inputMode="numeric" dir="ltr" value={limitValue} onChange={(event) => setLimitDraft(event.currentTarget.value.replace(/\D/g, ""))} />
        <button type="submit" className="btn" disabled={busy || limitDraft === null}>حفظ</button>
        <small>بعد السقف يعود البحث العادي وحده حتى منتصف الليل. كل 10 آلاف سؤال نحو 10 دولارات.</small>
      </form>
    </div>

    {open.length === 0 ? <div className="empty"><strong>لا أسئلة بلا إجابة هذا الأسبوع</strong><p>حين يسأل زائر سؤالًا ليس في الدليل يظهر هنا.</p></div>
      : <div className="vq-table-wrap"><table className="vq-table">
        <thead><tr><th>السؤال (مجمّع)</th><th>كم مرة</th><th>أقرب موضوع</th><th /></tr></thead>
        <tbody>{open.map((row) => {
          const topic = topics[row.id] ?? row.topic ?? "";
          return <tr key={row.id}>
            <td>{row.sample}</td>
            <td className="n">{row.askedCount}</td>
            <td><select aria-label="الموضوع" value={topic} onChange={(event) => { const value = event.currentTarget.value; setTopics((s) => ({ ...s, [row.id]: value })); }}>
              <option value="">اختر</option>
              {TOPICS.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
            </select></td>
            <td><div className="vq-act">
              <button type="button" className="act" disabled={!topic || toDesk.isPending} onClick={() => toDesk.mutate({ id: row.id, topic })}>أرسله لمكتب مُعين</button>
              <button type="button" className="act ghost" disabled={dismiss.isPending} onClick={() => dismiss.mutate(row.id)}>تجاهل</button>
            </div></td>
          </tr>;
        })}</tbody>
      </table></div>}
    <p className="vq-note">«أرسله لمكتب مُعين» ينشئ بندًا في طابور المكتب، فيكتب له مُعين صفحة إجابة كالمعتاد بعد مراجعة المحرر. الأسئلة تُحفظ بلا أي بيانات للزائر.</p>
  </section>;
}
