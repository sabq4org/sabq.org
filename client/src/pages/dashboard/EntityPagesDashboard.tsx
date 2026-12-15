/**
 * «صفحات الكيانات» في لوحة التحكم (تصور 2026-12-15، البوت «دليل»).
 * كل صفحات الشخصيات والمدن والجهات وصفحتي القيادة، مع مشاهداتها وأخبارها ونواقصها.
 * البيانات من /api/admin/entity-pages/dashboard. العدّ يبدأ من يوم التشغيل.
 */
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { DashboardLayout } from "@/components/DashboardLayout";
import {
  DASHBOARD_KIND_LABELS,
  missingLabel,
  type DashboardKind,
  type EntityDashboard,
  type EntityDashboardRow,
} from "@shared/entityDashboard";

const fmt = (n: number) => new Intl.NumberFormat("en-US").format(Math.round(n || 0));
type SortKey = "views" | "news" | "links";
type Gap = "" | "lead" | "photo";

const CSS = `
.edp{--bg:#F4F7FB;--ink:#1B2B3A;--ink2:#55667A;--ink3:#617183;--blue:#1E9BE6;--link:#0B6FA8;--soft:#E6F4FD;--line:#EEF2F6;--amber-bg:#FFF6E5;--amber:#946000;--green-bg:#E8F6EF;--green:#13734E;
  font-family:"IBM Plex Sans Arabic",system-ui,sans-serif;color:var(--ink);background:var(--bg);min-height:100%;padding:26px 28px 30px}
.edp *{box-sizing:border-box}
.edp button{font-family:inherit}
.edp .head{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;flex-wrap:wrap}
.edp .head small{font-size:13px;color:var(--ink3)}
.edp .head h2{font-size:28px;font-weight:700;margin:2px 0 0}
.edp .pills{display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end}
.edp .pill{font-size:13px;font-weight:600;border-radius:999px;padding:6px 12px;border:0;cursor:pointer}
.edp .pill.amber{background:var(--amber-bg);color:var(--amber)}
.edp .pill.blue{background:var(--soft);color:var(--link);cursor:default}
.edp .hero{margin-top:18px;display:grid;grid-template-columns:1fr 1.1fr;gap:14px}
.edp .sum{background:linear-gradient(135deg,#E2F2FD,#EEF1FE);border:1px solid #fff;border-radius:22px;padding:18px 20px;position:relative;overflow:hidden}
.edp .sum .lbl{font-size:13px;color:var(--ink2)}
.edp .sum .big{font-size:34px;font-weight:700;margin-top:4px;letter-spacing:-.5px}
.edp .sum .big em{font-style:normal;font-size:14px;font-weight:600;color:var(--green);background:#fff;border-radius:999px;padding:3px 10px;margin-right:8px;vertical-align:middle}
.edp .sum .big em.dn{color:#BF3038}
.edp .sum .sub{font-size:13px;color:var(--ink2);margin-top:2px}
.edp .sum .spark{position:absolute;left:16px;top:18px}
.edp .split{display:flex;gap:10px;margin-top:14px;flex-wrap:wrap}
.edp .split div{background:rgba(255,255,255,.7);border-radius:14px;padding:8px 12px;font-size:12px;color:var(--ink2)}
.edp .split b{display:block;font-size:17px;color:var(--ink)}
.edp .bot{background:#fff;border-radius:22px;padding:16px 18px;display:flex;gap:14px;align-items:flex-start;box-shadow:0 2px 10px rgba(27,43,58,.06)}
.edp .fluf{width:74px;height:74px;flex-shrink:0;animation:edpBob 2.6s ease-in-out infinite}
.edp .fluf .eye{animation:edpBlink 4.2s infinite;transform-origin:center;transform-box:fill-box}
@keyframes edpBob{0%,100%{transform:translateY(0) rotate(-2deg)}50%{transform:translateY(-6px) rotate(2deg)}}
@keyframes edpBlink{0%,92%,100%{transform:scaleY(1)}95%{transform:scaleY(.1)}}
@media (prefers-reduced-motion:reduce){.edp .fluf,.edp .fluf .eye{animation:none}}
.edp .bot h3{font-size:15px;font-weight:700;margin:0}
.edp .bot h3 small{font-size:12px;color:var(--ink3);font-weight:500;margin-right:6px}
.edp .bot p{font-size:13.5px;color:var(--ink2);margin:4px 0 0;line-height:1.7}
.edp .todo{margin-top:8px;display:flex;flex-direction:column;gap:6px}
.edp .todo button{all:unset;cursor:pointer;display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:13px;background:var(--bg);border-radius:12px;padding:7px 10px}
.edp .todo button:hover{background:var(--soft)}
.edp .todo button b{font-weight:600}
.edp .todo button span{white-space:nowrap;font-size:12px;color:var(--amber);background:var(--amber-bg);border-radius:999px;padding:2px 8px}
.edp .filters{margin-top:20px;display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.edp .chip{font-size:13.5px;border:0;border-radius:999px;padding:8px 14px;background:#fff;color:var(--ink2);box-shadow:0 1px 4px rgba(27,43,58,.06);cursor:pointer;min-height:36px;white-space:nowrap}
.edp .chip.on{background:var(--blue);color:#fff;box-shadow:0 4px 12px rgba(30,155,230,.3)}
.edp .chip .n{font-size:12px;opacity:.75;margin-right:4px}
.edp .sep{width:1px;height:22px;background:#D9E2EB;margin:0 4px}
.edp .search{margin-right:auto;display:flex;gap:8px;align-items:center}
.edp .search input{font-family:inherit;font-size:13.5px;border:0;border-radius:999px;padding:9px 16px;width:220px;background:#fff;box-shadow:0 1px 4px rgba(27,43,58,.06);color:var(--ink);outline-color:var(--blue)}
.edp select{font-family:inherit;font-size:13.5px;border:0;border-radius:999px;padding:8px 14px;background:#fff;color:var(--ink2);box-shadow:0 1px 4px rgba(27,43,58,.06)}
.edp .seg{display:flex;background:#fff;border-radius:999px;padding:3px;box-shadow:0 1px 4px rgba(27,43,58,.06)}
.edp .seg button{all:unset;cursor:pointer;font-size:13px;padding:5px 12px;border-radius:999px;color:var(--ink2)}
.edp .seg button.on{background:var(--blue);color:#fff}
.edp .group{margin-top:14px;background:#fff;border-radius:22px;box-shadow:0 2px 10px rgba(27,43,58,.06);overflow:hidden}
.edp .row{display:grid;grid-template-columns:2.4fr .9fr 1.3fr .7fr .7fr 1fr 92px;align-items:center;gap:10px;padding:12px 18px;border-top:1px solid var(--line);font-size:14px}
.edp .row.th{border-top:0;font-size:12.5px;color:var(--ink3);padding:12px 18px 8px}
.edp .row.th button{all:unset;cursor:pointer}
.edp .row.th button.on{color:var(--link);font-weight:600}
.edp .row:not(.th):hover{background:#FAFCFE}
.edp .who{display:flex;gap:10px;align-items:center;min-width:0}
.edp .who>div{min-width:0}
.edp .av{width:40px;height:40px;border-radius:12px;background:var(--soft);color:var(--link);display:grid;place-items:center;font-weight:700;font-size:15px;flex-shrink:0;overflow:hidden}
.edp .av img{width:100%;height:100%;object-fit:cover;object-position:50% 20%}
.edp .who b{display:block;font-weight:600;font-size:14.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.edp .who small{display:block;font-size:12.5px;color:var(--ink3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.edp .kind{font-size:12px;border-radius:999px;padding:3px 10px;background:var(--bg);color:var(--ink2);justify-self:start}
.edp .kind.lead{background:#F3EEFE;color:#5B3FB0}
.edp .views{display:flex;align-items:center;gap:8px}
.edp .views b{font-weight:700;min-width:48px;direction:ltr;text-align:right}
.edp .views .tr{font-size:11.5px;color:var(--green)}
.edp .views .tr.dn{color:#BF3038}
.edp .num{direction:ltr;text-align:right;color:var(--ink2)}
.edp .gaps{display:flex;gap:4px;flex-wrap:wrap}
.edp .gap{font-size:11.5px;border-radius:999px;padding:2px 8px;background:var(--amber-bg);color:var(--amber)}
.edp .ok{font-size:11.5px;border-radius:999px;padding:2px 8px;background:var(--green-bg);color:var(--green)}
.edp .acts{display:flex;gap:6px;justify-content:flex-end}
.edp .ic{width:34px;height:34px;border-radius:50%;display:grid;place-items:center;background:var(--bg);color:var(--link);text-decoration:none;font-size:15px}
.edp .ic:hover{background:var(--soft)}
.edp .foot{padding:12px 18px;border-top:1px solid var(--line);font-size:13px;color:var(--ink3);display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap}
.edp .empty{padding:40px;text-align:center;color:var(--ink3);font-size:14px}
.edp .ph-row{display:none}
@media (max-width:820px){
  .edp{padding:18px 14px 30px}
  .edp .head h2{font-size:26px}
  .edp .pills{display:none}
  .edp .hero{grid-template-columns:1fr;gap:10px}
  .edp .sum .spark,.edp .split,.edp .bot .todo{display:none}
  .edp .sum .big{font-size:30px}
  .edp .bot{border-radius:20px;padding:12px 14px;align-items:center}
  .edp .fluf{width:48px;height:48px}
  .edp .bot h3{display:none}
  .edp .bot p{font-size:13px;margin:0}
  .edp .filters{flex-wrap:nowrap;overflow-x:auto;margin:12px -14px 0;padding:2px 14px 6px}
  .edp .filters::-webkit-scrollbar{display:none}
  .edp .chip{padding:7px 12px;font-size:13px;flex-shrink:0}
  .edp .sep,.edp .filters select{display:none}
  .edp .search{display:none}
  .edp .mobile-search{display:flex !important;margin-top:8px}
  .edp .row{display:none}
  .edp .ph-row{display:flex;gap:10px;align-items:center;padding:12px 14px;border-top:1px solid var(--line);text-decoration:none;color:inherit}
  .edp .ph-row:first-of-type{border-top:0}
  .edp .ph-row .who{flex:1}
  .edp .ph-v{text-align:left;font-size:12px;color:var(--ink3)}
  .edp .ph-v b{display:block;font-size:15px;color:var(--ink);direction:ltr}
}
.edp .mobile-search{display:none;gap:8px}
.edp .bot p.bp-ph{display:none}
@media (max-width:820px){.edp .bot p.bp-desk{display:none}.edp .bot p.bp-ph{display:block}}
.edp .mobile-search input{flex:1;font-family:inherit;font-size:14px;border:0;border-radius:999px;padding:9px 16px;background:#fff;box-shadow:0 1px 4px rgba(27,43,58,.06)}
`;

function DalilBot() {
  return (
    <svg className="fluf" viewBox="0 0 80 80" aria-hidden="true">
      <ellipse cx="40" cy="74" rx="20" ry="3.5" fill="#1B2B3A" opacity=".08" />
      <path d="M40 10c17 0 28 12 28 29 0 18-11 31-28 31S12 57 12 39c0-17 11-29 28-29z" fill="#8FD3FF" />
      <path d="M22 20c4-6 10-9 18-9" stroke="#fff" strokeWidth="3" strokeLinecap="round" fill="none" opacity=".7" />
      <circle cx="40" cy="8" r="4" fill="#1E9BE6" />
      <path d="M40 12v6" stroke="#1E9BE6" strokeWidth="2" />
      <g className="eye"><ellipse cx="31" cy="38" rx="4" ry="5" fill="#1B2B3A" /></g>
      <g className="eye"><ellipse cx="49" cy="38" rx="4" ry="5" fill="#1B2B3A" /></g>
      <circle cx="24" cy="47" r="3.5" fill="#FFB8C6" opacity=".7" />
      <circle cx="56" cy="47" r="3.5" fill="#FFB8C6" opacity=".7" />
      <path d="M35 50q5 4 10 0" stroke="#1B2B3A" strokeWidth="2.2" fill="none" strokeLinecap="round" />
      <circle cx="58" cy="25" r="7" fill="none" stroke="#1E9BE6" strokeWidth="2.5" />
      <path d="M63 30l5 5" stroke="#1E9BE6" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}

function Spark({ points }: { points: number[] }) {
  if (points.length < 2) return null;
  const w = 210;
  const h = 56;
  const max = Math.max(...points, 1);
  const step = w / (points.length - 1);
  const d = points.map((v, i) => `${i ? "L" : "M"}${(i * step).toFixed(1)} ${(h - 6 - (v / max) * (h - 12)).toFixed(1)}`).join(" ");
  return (
    <svg className="spark" width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
      <path d={d} fill="none" stroke="#1E9BE6" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" opacity=".55" />
    </svg>
  );
}

function initial(name: string) {
  return name.replace(/^(خادم الحرمين الشريفين|ولي العهد|الأمير|الأميرة)\s+/, "").trim().charAt(0);
}

function Face({ row }: { row: EntityDashboardRow }) {
  return <div className="av">{row.imageUrl ? <img src={row.imageUrl} alt="" loading="lazy" /> : initial(row.name)}</div>;
}

function Gaps({ row }: { row: EntityDashboardRow }) {
  if (!row.missingLead && !row.missingPhoto) return <span className="ok">مكتملة</span>;
  return (
    <>
      {row.missingLead && <span className="gap">نبذة</span>}
      {row.missingPhoto && <span className="gap">صورة</span>}
    </>
  );
}

function Trend({ value }: { value: number | null }) {
  if (value === null) return null;
  return <span className={`tr ${value < 0 ? "dn" : ""}`}>{value >= 0 ? "▲" : "▼"} {Math.abs(value)}%</span>;
}

export default function EntityPagesDashboard() {
  const [days, setDays] = useState<7 | 30>(7);
  const [kind, setKind] = useState<DashboardKind | "all">("all");
  const [gap, setGap] = useState<Gap>("");
  const [region, setRegion] = useState("");
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<SortKey>("views");

  const { data, isLoading, isError } = useQuery<EntityDashboard | null>({
    queryKey: [`/api/admin/entity-pages/dashboard?days=${days}`],
    staleTime: 60 * 1000,
  });
  const rows = Array.isArray(data?.rows) ? data.rows : [];
  const s = data?.summary;
  const todo = Array.isArray(data?.todo) ? data.todo : [];

  const list = useMemo(() => {
    const term = q.trim();
    const out = rows.filter(
      (r) =>
        (kind === "all" || r.kind === kind) &&
        (!gap || (gap === "lead" ? r.missingLead : r.missingPhoto)) &&
        (!region || r.regionName === region) &&
        (!term || r.name.includes(term) || (r.role || "").includes(term)),
    );
    const val = (r: EntityDashboardRow) => (sort === "news" ? r.news : sort === "links" ? r.fromArticles : r.views);
    return [...out].sort((a, b) => val(b) - val(a) || b.views - a.views);
  }, [rows, kind, gap, region, q, sort]);

  const toggleGap = (g: Exclude<Gap, "">) => setGap((cur) => (cur === g ? "" : g));
  const jump = (name: string) => {
    setKind("all");
    setGap("");
    setRegion("");
    setQ(name);
  };
  const daysLabel = days === 7 ? "7 أيام" : "30 يومًا";
  const counting = s ? s.total30 === 0 : false;

  let botText = "هذه أكثر الصفحات زيارة وفيها نقص. أكملها أولًا لأنها أكثر ما يراه القارئ:";
  if (!todo.length) {
    botText = counting
      ? `بدأ العدّ اليوم. حتى تتجمع الزيارات: ${s?.missingLead ?? 0} صفحة بلا نبذة و${s?.missingPhoto ?? 0} بلا صورة. فلترها من الأزرار بالأسفل.`
      : "كل الصفحات الأكثر زيارة مكتملة. أحسنت.";
  }
  const phoneBot = todo.length ? `${todo.length} صفحات كثيرة الزيارة وفيها نقص. ابدأ بـ«${todo[0].name}».` : botText;

  return (
    <DashboardLayout>
      <style>{CSS}</style>
      <div className="edp" dir="rtl">
        <div className="head">
          <div>
            <small>الروابط الذكية</small>
            <h2>صفحات الكيانات</h2>
          </div>
          {s && (
            <div className="pills">
              <button type="button" className="pill amber" onClick={() => { setGap("lead"); }}>{fmt(s.missingLead)} بلا نبذة</button>
              <button type="button" className="pill amber" onClick={() => { setGap("photo"); }}>{fmt(s.missingPhoto)} بلا صورة</button>
              <span className="pill blue">{fmt(s.published)} صفحة منشورة</span>
            </div>
          )}
        </div>

        <div className="hero">
          <div className="sum">
            <div className="lbl">مشاهدات صفحات الكيانات · آخر 30 يومًا</div>
            <div className="big">
              {s ? fmt(s.total30) : "—"}
              {s?.trend30 != null && <em className={s.trend30 < 0 ? "dn" : ""}>{s.trend30 >= 0 ? "+" : ""}{s.trend30}%</em>}
            </div>
            <div className="sub">
              {s && s.top.length ? `الأعلى: ${s.top.join("، ثم ")}` : "العدّ يبدأ من يوم التشغيل"}
            </div>
            <div className="split">
              <div><b>{s ? fmt(s.total7) : "—"}</b>آخر 7 أيام</div>
              <div><b>{s ? fmt(s.fromArticles) : "—"}</b>زيارات من روابط الأخبار · {daysLabel}</div>
              <div><b>{s?.fromArticlesShare != null ? `${s.fromArticlesShare}%` : "—"}</b>من الزيارات من الروابط</div>
            </div>
            <Spark points={(s?.daily || []).map((d) => d.views)} />
          </div>
          <div className="bot">
            <DalilBot />
            <div>
              <h3>دليل <small>بوت صفحات الكيانات</small></h3>
              <p className="bp-desk">{botText}</p>
              <p className="bp-ph"><b>دليل:</b> {phoneBot}</p>
              {todo.length > 0 && (
                <div className="todo">
                  {todo.map((t) => (
                    <button key={t.slug} type="button" onClick={() => jump(t.name)}>
                      <b>{t.name}</b>
                      <span>{t.missing} · {fmt(t.views)} مشاهدة</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="filters">
          <button type="button" className={`chip ${kind === "all" ? "on" : ""}`} onClick={() => setKind("all")}>
            الكل<span className="n">{s ? s.published : ""}</span>
          </button>
          {(Object.keys(DASHBOARD_KIND_LABELS) as DashboardKind[]).map((k) => (
            <button key={k} type="button" className={`chip ${kind === k ? "on" : ""}`} onClick={() => setKind(k)}>
              {DASHBOARD_KIND_LABELS[k]}<span className="n">{s ? s.kindCounts[k] : ""}</span>
            </button>
          ))}
          <span className="sep" />
          <button type="button" className={`chip ${gap === "lead" ? "on" : ""}`} onClick={() => toggleGap("lead")}>بلا نبذة</button>
          <button type="button" className={`chip ${gap === "photo" ? "on" : ""}`} onClick={() => toggleGap("photo")}>بلا صورة</button>
          <select value={region} onChange={(e) => setRegion(e.target.value)} aria-label="المنطقة">
            <option value="">كل المناطق</option>
            {(s?.regions || []).map((r) => <option key={r} value={r}>{r}</option>)}
          </select>
          <div className="search">
            <div className="seg">
              <button type="button" className={days === 7 ? "on" : ""} onClick={() => setDays(7)}>7 أيام</button>
              <button type="button" className={days === 30 ? "on" : ""} onClick={() => setDays(30)}>30 يومًا</button>
            </div>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث باسم الكيان" aria-label="ابحث باسم الكيان" />
          </div>
        </div>
        <div className="mobile-search">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث باسم الكيان" aria-label="ابحث باسم الكيان" />
        </div>

        <div className="group">
          <div className="row th">
            <span>الكيان</span>
            <span>النوع</span>
            <button type="button" className={sort === "views" ? "on" : ""} onClick={() => setSort("views")}>المشاهدات · {daysLabel}{sort === "views" ? " ↓" : ""}</button>
            <button type="button" className={sort === "news" ? "on" : ""} onClick={() => setSort("news")}>أخباره{sort === "news" ? " ↓" : ""}</button>
            <button type="button" className={sort === "links" ? "on" : ""} onClick={() => setSort("links")} title="زيارات وصلت من رابط داخل خبر">روابطه{sort === "links" ? " ↓" : ""}</button>
            <span>ينقصه</span>
            <span />
          </div>
          {isLoading && <div className="empty">جارٍ التحميل…</div>}
          {isError && <div className="empty">تعذر تحميل الصفحات. حدّث الصفحة بعد قليل.</div>}
          {!isLoading && !isError && list.length === 0 && <div className="empty">لا توجد صفحات بهذه الفلترة.</div>}
          {list.map((r) => (
            <div className="row" key={r.slug}>
              <div className="who">
                <Face row={r} />
                <div><b>{r.name}</b><small>{r.role || r.regionName || r.kindLabel}</small></div>
              </div>
              <span className={`kind ${r.kind === "leaders" ? "lead" : ""}`}>{r.kindLabel}</span>
              <div className="views"><b>{fmt(r.views)}</b><Trend value={r.trend} /></div>
              <span className="num">{r.news >= 1000 ? "+1000" : fmt(r.news)}</span>
              <span className="num">{fmt(r.fromArticles)}</span>
              <div className="gaps"><Gaps row={r} /></div>
              <div className="acts">
                <a className="ic" href={r.href} target="_blank" rel="noreferrer" title="فتح الصفحة" aria-label={`فتح صفحة ${r.name}`}>↗</a>
                {r.kind !== "leaders" && (
                  <a className="ic" href="/dashboard/smart-links" title="تعديل في الروابط الذكية" aria-label={`تعديل ${r.name}`}>✎</a>
                )}
              </div>
            </div>
          ))}
          {list.map((r) => (
            <a className="ph-row" key={`m-${r.slug}`} href={r.href} target="_blank" rel="noreferrer">
              <div className="who">
                <Face row={r} />
                <div><b>{r.name}</b><small>{r.missingLead || r.missingPhoto ? `ينقصها ${missingLabel(r).replace(/^بلا /, "").replace(" ولا ", " و")}` : r.role || r.kindLabel}</small></div>
              </div>
              <div className="ph-v"><b>{fmt(r.views)}</b>{daysLabel}</div>
            </a>
          ))}
          <div className="foot">
            <span>{list.length} صفحة معروضة</span>
            <span>العد يبدأ من يوم التشغيل · يستثني زيارات البوتات والزحف</span>
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
}
