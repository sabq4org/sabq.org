/**
 * قطع صفحتي «المراسلون» و«كتّاب الرأي» في لوحة التحكم (تصور 2026-12-15).
 * تبني على لغة بوابة الناشرين (pp-) وتضيف ما تحتاجه الصفحتان: صورة الشخص، الترخيص المهني،
 * قائمة الأخبار/المقالات بحالاتها، و«ذكّره» الذي يُرسل بريدًا واحدًا بضغطة المسؤول فقط.
 */
import { useMemo, useState, type ReactNode } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { apiRequest, apiUrl, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Chip, Num } from "@/components/publishers-portal/PortalUi";

export const TEAM_CSS = `
.pp .pp-av.lg{width:64px;height:64px;font-size:20px}
.pp-idc{display:flex;gap:16px;align-items:center;min-width:0}
.pp-lic{background:rgba(255,255,255,.75);border-radius:20px;padding:14px 16px;min-width:250px;display:flex;flex-direction:column;gap:8px}
.pp-lic .r{display:flex;justify-content:space-between;gap:12px;font-size:13px;color:var(--pp-ink2);align-items:center}
.pp-lic .r b{color:var(--pp-ink);font-weight:600}
.pp-kv{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin-bottom:18px}
.pp-kv>div{background:#fff;border-radius:18px;box-shadow:var(--pp-sh);padding:14px 16px;min-width:0}
.pp-kv b{display:block;font-size:26px;line-height:1.25}
.pp-kv small{color:var(--pp-ink3);font-size:12.5px;display:block}
.pp-kv em{font-style:normal;font-size:12px;font-weight:700;display:block}
.pp-wk{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:8px;margin-bottom:20px}
.pp-day{background:#fff;border-radius:18px;box-shadow:var(--pp-sh);padding:10px 10px 12px;display:flex;flex-direction:column;gap:6px;min-height:150px;min-width:0}
.pp-day.today{box-shadow:0 0 0 2px var(--pp-blue),var(--pp-sh)}
.pp-day h5{margin:0 0 2px;font-size:13px;font-weight:700;display:flex;justify-content:space-between;align-items:center;gap:6px}
.pp-day h5 small{font-weight:500;color:var(--pp-ink3);font-size:12px}
.pp-day .foot{margin-top:auto;font-size:12px;color:var(--pp-ink3)}
.pp .pp-pill{display:flex;align-items:center;gap:6px;font-size:11.5px;font-weight:500;border-radius:10px;padding:5px 7px;background:var(--pp-bg);line-height:1.35;border:0;text-align:right;width:100%;color:var(--pp-ink)}
.pp-pill:hover{background:var(--pp-soft)}
.pp-pill i{width:8px;height:8px;border-radius:50%;flex:none}
.pp .pp-pill span{font-size:inherit;flex:1;min-width:0;white-space:normal;overflow-wrap:anywhere;line-height:1.4}
.pp-streak{display:flex;gap:4px}
.pp-streak i{width:12px;height:12px;border-radius:4px;background:var(--pp-hair)}
.pp-streak i.on{background:#22B07D}.pp-streak i.miss{background:#F3C3C6}
.pp-wkgrid{display:grid;grid-template-columns:repeat(12,minmax(0,1fr));gap:8px;padding:6px 18px 18px}
.pp-wkgrid>div{border-radius:14px;padding:10px 6px;text-align:center}
.pp-wkgrid b{display:block;font-size:13px}
.pp-wkgrid small{font-size:11.5px;color:var(--pp-ink3)}
.pp-daypick{display:flex;gap:6px;flex-wrap:wrap}
.pp-daypick button{border:0;border-radius:999px;padding:7px 14px;background:var(--pp-bg);font-size:13px;font-weight:600;color:var(--pp-ink2);min-height:36px}
.pp-daypick button.on{background:var(--pp-blue);color:#fff}
.pp-daypick button:disabled{opacity:.4;cursor:default}
.pp-daypick button small{font-weight:500;opacity:.8}
.pp-cbar{display:grid;grid-template-columns:110px minmax(0,1fr) 34px;gap:10px;align-items:center;font-size:13.5px;padding:5px 0}
.pp-cbar .pp-bar{height:8px}
.pp-time{border:0;background:var(--pp-bg);border-radius:999px;height:36px;padding:0 12px;font-size:13px;color:var(--pp-ink);font-family:inherit}
.pp-decide{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:20px}
.pp-panel{margin-bottom:18px}
.pp-skel{background:linear-gradient(90deg,#EEF2F6,#F6F8FB,#EEF2F6);background-size:200% 100%;animation:pp-sk 1.4s infinite;border-radius:14px}
@keyframes pp-sk{0%{background-position:100% 0}100%{background-position:-100% 0}}
@media (max-width:1100px){.pp-wk{grid-template-columns:repeat(7,minmax(128px,1fr));overflow-x:auto;scrollbar-width:none;padding:2px 2px 6px}}
@media (max-width:760px){
.pp-kv{grid-template-columns:repeat(2,minmax(0,1fr))}
.pp-kv b{font-size:22px}
.pp .pp-av.lg{width:52px;height:52px;font-size:17px}
.pp-lic{grid-column:1/-1;min-width:0}
.pp-wkgrid{grid-template-columns:repeat(4,minmax(0,1fr))}
.pp-decide{grid-template-columns:1fr}
.pp-cbar{grid-template-columns:92px minmax(0,1fr) 30px}
}
/* إخراج 2026-12-15 (ب): شريط أدوات واحد + جدول بأعمدة موزعة */
.tp-tools{display:flex;align-items:center;gap:10px;background:#fff;border-radius:20px;padding:6px;box-shadow:var(--pp-sh);margin:22px 0 12px}
.tp-tabs{display:flex;flex-wrap:wrap;gap:2px;flex:1;min-width:0}
.tp-tabs::-webkit-scrollbar{display:none}
.pp .tp-tab{flex:none;border:0;background:none;border-radius:14px;height:40px;padding:0 13px;font-size:14px;font-weight:600;color:var(--pp-ink2);display:inline-flex;align-items:center;gap:8px;white-space:nowrap}
.pp .tp-tab:hover{background:var(--pp-bg)}
.pp .tp-tab.on{background:var(--pp-soft);color:var(--pp-link)}
.tp-tab .c{font-size:12px;font-weight:700;background:#EEF2F6;color:var(--pp-ink2);border-radius:999px;padding:0 8px;line-height:20px}
.tp-tab.on .c{background:var(--pp-blue);color:#fff}
.tp-sep{width:1px;background:var(--pp-hair);margin:8px 4px;flex:none}
.tp-dot{width:8px;height:8px;border-radius:50%;display:inline-block;flex:none}
.tp-search{display:flex;align-items:center;gap:8px;background:var(--pp-bg);border-radius:14px;height:40px;padding:0 12px;width:280px;flex:none;color:var(--pp-ink3)}
.pp .tp-search input{border:0;outline:0;background:transparent;box-shadow:none;padding:0;height:auto;flex:1;min-width:0;font-size:14px;color:var(--pp-ink)}
.tp-tbl{background:#fff;border-radius:22px;box-shadow:var(--pp-sh);overflow:hidden;margin-bottom:18px;container:tptbl/inline-size}
.tp-head,.pp .tp-tr{display:grid;grid-template-columns:var(--tp-cols);align-items:center;gap:16px;padding:0 20px}
.tp-head{background:#F7FAFD;height:42px;font-size:12.5px;color:var(--pp-ink3);font-weight:600;border-bottom:1px solid var(--pp-hair)}
.pp .tp-tr{min-height:64px;width:100%;border:0;border-bottom:1px solid var(--pp-hair);background:none;text-align:right;color:inherit;font:inherit;cursor:pointer;transition:background .15s}
.pp .tp-tr:hover{background:#F8FBFE}
.tp-tr.pin{background:linear-gradient(90deg,#F8FBFE,#F3F8FD)}
.tp-grp{padding:10px 20px 6px;font-size:12.5px;font-weight:700;color:var(--pp-ink2);background:#FBFCFE;border-bottom:1px solid var(--pp-hair);display:flex;gap:6px;align-items:center;scroll-margin-top:90px}
.tp-grp span{font-weight:500;color:var(--pp-ink3)}
.tp-who{display:flex;align-items:center;gap:12px;min-width:0}
.tp-who b{font-size:14.5px;font-weight:600;display:block;line-height:1.35;overflow-wrap:anywhere}
.tp-who small{font-size:12.5px;color:var(--pp-ink3);display:block}
.tp-cell{font-size:13.5px;color:var(--pp-ink2);display:flex;align-items:center;gap:4px;min-width:0}
.tp-st{display:inline-flex;align-items:center;gap:7px;font-size:13.5px;font-weight:500;white-space:nowrap}
.tp-n{font-weight:700;font-size:15px;color:var(--pp-ink)}
.tp-n small{font-weight:500;color:var(--pp-ink3);font-size:12px;margin-inline-start:4px}
.tp-delta{font-size:12px;font-weight:600;border-radius:999px;padding:1px 8px;white-space:nowrap;background:#F3F5F8;color:var(--pp-ink2)}
.tp-delta.up{background:#E8F6EF;color:#13734E}
.tp-go{width:30px;height:30px;border-radius:50%;display:grid;place-items:center;color:var(--pp-ink3);justify-self:end}
.pp .tp-tr:hover .tp-go{background:var(--pp-soft);color:var(--pp-link)}
.tp-tr .pp-spark{display:block;width:120px;height:28px}
.tp-meta{display:none}
.tp-streak{display:flex;gap:3px}
.tp-streak i{width:11px;height:11px;border-radius:3px;background:var(--pp-hair);display:block}
.tp-streak i.on{background:#22B07D}.tp-streak i.miss{background:#F3C3C6}.tp-streak i.cur{outline:1.5px solid #9FB0C2;outline-offset:1px}
.tp-foot{display:flex;justify-content:space-between;gap:12px;align-items:center;padding:12px 20px;font-size:12.5px;color:var(--pp-ink3);background:#FBFCFE}
.tp-kpis .pp-hero .pp-aside{background:none;padding:0;display:grid;grid-template-columns:repeat(2,minmax(104px,1fr));gap:10px;min-width:0}
.tp-kpis .pp-hero .pp-aside .r{flex-direction:column-reverse;justify-content:flex-start;gap:0;background:rgba(255,255,255,.72);border-radius:16px;padding:10px 14px;font-size:12px}
.tp-kpis .pp-hero .pp-aside .r b{font-size:20px;line-height:1.3;font-weight:700}
@media (min-width:1280px){.tp-kpis .pp-hero .pp-aside{grid-template-columns:repeat(4,minmax(96px,1fr))}}
.pp .tp-dayb{background:#fff;border-radius:18px;box-shadow:var(--pp-sh);padding:12px;display:flex;flex-direction:column;gap:8px;border:0;text-align:right;color:inherit;font:inherit;cursor:pointer;min-width:0}
.pp .tp-dayb:hover{box-shadow:0 0 0 1.5px var(--pp-soft),var(--pp-sh)}
.pp .tp-dayb.today{box-shadow:0 0 0 2px var(--pp-blue),var(--pp-sh)}
.tp-dayb header{display:flex;justify-content:space-between;align-items:baseline;gap:6px;font-size:13px}
.tp-dayb header b{font-size:14px}.tp-dayb header span{color:var(--pp-ink3);font-size:12px}
.tp-meter{height:6px;border-radius:99px;background:#EEF2F6;display:flex;overflow:hidden;gap:2px}
.tp-meter i{display:block;height:100%}
.tp-dayb .cnt{font-size:12.5px;color:var(--pp-ink2);display:flex;justify-content:space-between;gap:6px}
@media (max-width:760px){
.tp-tools{flex-direction:column;align-items:stretch;border-radius:18px}
.tp-tabs{flex-wrap:nowrap;overflow-x:auto;scrollbar-width:none}
.tp-search{width:auto}
.tp-kpis .pp-hero .pp-aside{grid-template-columns:repeat(2,minmax(0,1fr))}
}
/* الجدول يتحول للصف المدمج حسب عرضه هو لا عرض الشاشة (القائمة الجانبية تأخذ من المساحة) */
@container tptbl (max-width:980px){
.tp-head{display:none}
.pp .tp-tr{grid-template-columns:minmax(0,1fr) auto;grid-template-areas:"who num" "meta meta" "strip strip";gap:6px 10px;padding:12px 14px}
.pp .tp-tr>*{display:none}
.pp .tp-tr>.tp-who{display:flex;grid-area:who}
.pp .tp-tr>.tp-num{display:flex;grid-area:num;justify-content:flex-end}
.pp .tp-tr>.tp-meta{display:flex;grid-area:meta;gap:8px;align-items:center;flex-wrap:wrap;font-size:12.5px;padding-inline-start:50px}
.pp .tp-tr>.tp-strip{display:flex;grid-area:strip;justify-content:flex-start;align-items:center;padding-inline-start:50px}
.tp-tr .pp-spark{width:96px;height:24px}
.tp-streak{gap:2px}.tp-streak i{width:7px;height:7px;border-radius:2px}
.tp-grp{padding:8px 14px 6px}
.tp-foot{flex-direction:column;align-items:flex-start;gap:4px;padding:12px 14px}
}
`;

const DAY_MS = 24 * 60 * 60 * 1000;
const fmt = (opts: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("ar-SA-u-nu-latn-ca-gregory", { timeZone: "Asia/Riyadh", ...opts });

export const formatCount = (n: number) => new Intl.NumberFormat("en-US").format(Math.round(n || 0));
export const formatCompact = (n: number) =>
  n >= 10000 ? `${(n / 1000).toFixed(n >= 100000 ? 0 : 1).replace(/\.0$/, "")}K` : formatCount(n);

export function dateAr(iso: string | Date | null | undefined, withYear = false): string {
  if (!iso) return "—";
  const d = typeof iso === "string" ? new Date(iso) : iso;
  if (Number.isNaN(d.getTime())) return "—";
  return fmt({ day: "numeric", month: "long", ...(withYear ? { year: "numeric" } : {}) }).format(d);
}

export function dayTimeAr(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return fmt({ weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" }).format(d);
}

/** «قبل ساعتين»، «أمس»، «قبل 9 أيام». */
export function agoAr(iso: string | null | undefined): string {
  if (!iso) return "—";
  const ms = Date.now() - new Date(iso).getTime();
  if (Number.isNaN(ms)) return "—";
  const mins = Math.max(0, Math.round(ms / 60000));
  if (mins < 60) return mins <= 1 ? "الآن" : `قبل ${mins} دقيقة`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return hours === 1 ? "قبل ساعة" : hours === 2 ? "قبل ساعتين" : `قبل ${hours} ساعات`;
  const days = Math.floor(ms / DAY_MS);
  if (days <= 1) return "أمس";
  if (days === 2) return "قبل يومين";
  return days <= 10 ? `قبل ${days} أيام` : `قبل ${days} يومًا`;
}

export const daysSince = (iso: string | null | undefined) =>
  iso ? Math.floor((Date.now() - new Date(iso).getTime()) / DAY_MS) : null;

// ── الترخيص المهني ──

export type MediaLicense = {
  hasLicense: boolean;
  expired: boolean;
  expiringSoon: boolean;
  needsCorrection: boolean;
  pendingReview: boolean;
  adminNote: string | null;
  number: string | null;
  submittedAt: string | null;
  expiresAt: string | null;
  hasFile: boolean;
};

export type LicenseKey = "ok" | "soon" | "rev" | "fix" | "exp" | "none";

export const LICENSE_META: Record<LicenseKey, { label: string; tone: string; color: string }> = {
  ok: { label: "ساري", tone: "t-g", color: "#22B07D" },
  soon: { label: "يقترب انتهاؤه", tone: "t-a", color: "#F0A92E" },
  rev: { label: "بانتظار مراجعتك", tone: "t-b", color: "#4CBCFD" },
  fix: { label: "يحتاج تصحيحًا", tone: "t-v", color: "#8B7BE0" },
  exp: { label: "منتهٍ", tone: "t-r", color: "#E0656C" },
  none: { label: "بلا ترخيص", tone: "t-n", color: "#C6D0DA" },
};
export const LICENSE_ORDER: LicenseKey[] = ["ok", "soon", "rev", "fix", "exp", "none"];

export function licenseKey(ml: MediaLicense | null | undefined): LicenseKey {
  if (!ml) return "none";
  if (ml.pendingReview) return "rev";
  if (ml.needsCorrection) return "fix";
  if (ml.expired) return "exp";
  if (ml.expiringSoon) return "soon";
  if (ml.hasLicense) return "ok";
  return "none";
}

export function licenseLine(ml: MediaLicense | null | undefined): string {
  const k = licenseKey(ml);
  if (!ml) return "لم يرفع ترخيصه بعد";
  if (k === "rev") return `رُفع ${agoAr(ml.submittedAt)}`;
  if (k === "fix") return ml.adminNote ? `طلبتَ: «${ml.adminNote.slice(0, 60)}»` : "بانتظار إعادة الرفع";
  if (k === "exp") return `انتهى ${agoAr(ml.expiresAt)}`;
  if (k === "soon" && ml.expiresAt) {
    const left = Math.max(0, Math.ceil((new Date(ml.expiresAt).getTime() - Date.now()) / DAY_MS));
    return `ينتهي بعد ${left} ${left <= 10 ? "أيام" : "يومًا"}`;
  }
  if (k === "ok") return ml.expiresAt ? `حتى ${dateAr(ml.expiresAt, true)}` : "ساري";
  return "لم يرفع ترخيصه بعد";
}

export function LicenseTag({ ml, prefix = "" }: { ml: MediaLicense | null | undefined; prefix?: string }) {
  const m = LICENSE_META[licenseKey(ml)];
  return <span className={`pp-tag ${m.tone}`}>{prefix}{m.label}</span>;
}

// ── الشخص ──

const TONES = ["c-b", "c-v", "c-g", "c-a", "c-r", "c-n"];

export function initialsOf(name: string) {
  const words = name.replace(/^(د\.|أ\.|م\.)\s*/, "").split(/\s+/).filter(Boolean);
  if (words.length >= 2) return `${words[0][0]}${words[words.length - 1].replace(/^ال/, "")[0] ?? ""}`;
  return (words[0] ?? name).slice(0, 2);
}

export function PersonMark({
  name,
  img,
  size = 44,
  large = false,
}: {
  name: string;
  img?: string | null;
  size?: number;
  large?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  let hash = 0;
  for (const ch of name) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  const tone = TONES[hash % TONES.length];
  const style = large ? undefined : { width: size, height: size };
  return (
    <div className={`pp-av ${tone}${large ? " lg" : ""}`} style={style} aria-hidden="true">
      {img && !failed ? (
        <img src={img} alt="" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
      ) : (
        initialsOf(name)
      )}
    </div>
  );
}

// ── الأيقونات (نفس خطوط التصور) ──

const ICONS: Record<string, string> = {
  pin: '<path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>',
  shield: '<path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z"/><path d="m9 12 2 2 4-4"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
  pen: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  cal: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  phone: '<rect x="7" y="2" width="10" height="20" rx="3"/><path d="M11 18h2"/>',
  file: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h4"/>',
  check: '<path d="m5 12 5 5L20 7"/>',
  eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  chev: '<path d="m15 18-6-6 6-6"/>',
  back: '<path d="m9 18 6-6-6-6"/>',
  refresh: '<path d="M21 12a9 9 0 1 1-3-6.7L21 8M21 3v5h-5"/>',
  users: '<circle cx="9" cy="8" r="4"/><path d="M2 21a7 7 0 0 1 14 0M17 4a4 4 0 0 1 0 8M22 21a7 7 0 0 0-4-6.3"/>',
  bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 8 3 8H3s3-1 3-8M10 21h4"/>',
  ext: '<path d="M14 4h6v6M20 4l-9 9"/><path d="M19 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5"/>',
};

export function Ico({ name, size = 18, style }: { name: keyof typeof ICONS | string; size?: number; style?: React.CSSProperties }) {
  return (
    <svg
      className="pp-i"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      style={{ width: size, height: size, ...style }}
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: ICONS[name] ?? "" }}
    />
  );
}

// ── «ذكّره» ──

/** يرسل تذكيرًا واحدًا بضغطة المسؤول. لا يعيد الإرسال آليًا، والخادم يمنع التكرار خلال 20 ساعة. */
export function useRemind(invalidateKey: string) {
  const { toast } = useToast();
  return useMutation({
    mutationFn: async ({ url }: { url: string; name: string }) =>
      apiRequest<{ ok: boolean }>(url, { method: "POST", body: "{}", headers: { "Content-Type": "application/json" } }),
    onSuccess: (_d, v) => {
      queryClient.invalidateQueries({ queryKey: [invalidateKey] });
      toast({ title: `أُرسل التذكير إلى ${v.name}`, description: "وصله بريد واحد الآن." });
    },
    onError: (e: Error) => toast({ title: "لم يُرسل التذكير", description: e.message, variant: "destructive" }),
  });
}

export const REMIND_COOLDOWN_MS = 20 * 60 * 60 * 1000;
export const remindedRecently = (iso: string | null | undefined) =>
  !!iso && Date.now() - new Date(iso).getTime() < REMIND_COOLDOWN_MS;

// ── لوحة الترخيص في ملف الشخص ──

const DEFAULT_CORRECTION_NOTE =
  "الملف المرفوع ليس صورة الترخيص المهني. يرجى رفع صورة واضحة لبطاقة الترخيص الصادرة من هيئة تنظيم الإعلام.";

export function LicensePanel({
  name,
  base,
  ml,
  invalidateKey,
  extra,
}: {
  name: string;
  /** مثل /api/admin/reporters/:id */
  base: string;
  ml: MediaLicense | null | undefined;
  invalidateKey: string;
  extra?: ReactNode;
}) {
  const { toast } = useToast();
  const [mode, setMode] = useState<"fix" | "reject" | null>(null);
  const [note, setNote] = useState("");
  const k = licenseKey(ml);
  const post = useMutation({
    mutationFn: async (kind: "approve" | "fix" | "reject") => {
      const path = kind === "approve" ? "approve" : kind === "reject" ? "reject" : "correction";
      return apiRequest(`${base}/media-license-${path}`, {
        method: "POST",
        body: JSON.stringify(kind === "approve" ? {} : { note: note.trim() }),
        headers: { "Content-Type": "application/json" },
      });
    },
    onSuccess: (_d, kind) => {
      queryClient.invalidateQueries({ queryKey: [invalidateKey] });
      setMode(null);
      setNote("");
      toast({
        title: kind === "approve" ? `اعتُمد ترخيص ${name}` : "أُرسلت ملاحظتك",
        description: kind === "approve" ? undefined : `تظهر لـ ${name} ويُطلب منه إعادة الرفع.`,
      });
    },
    onError: (e: Error) => toast({ title: "تعذر الحفظ", description: e.message, variant: "destructive" }),
  });
  const openNote = (m: "fix" | "reject") => {
    setNote(ml?.adminNote?.trim() || DEFAULT_CORRECTION_NOTE);
    setMode(m);
  };
  return (
    <div className="pp-grp" style={{ margin: 0 }} data-pp-target="license">
      <div className="pp-sec" style={{ margin: "14px 18px 4px" }}>
        <h3>الترخيص المهني</h3>
        <LicenseTag ml={ml} />
      </div>
      <div className="pp-row">
        <div className={`pp-ico ${k === "ok" ? "c-g" : k === "exp" ? "c-r" : k === "none" ? "c-n" : "c-b"}`}>
          <Ico name={k === "ok" ? "shield" : "file"} />
        </div>
        <div className="pp-tx">
          <b className="pp-num" style={{ direction: "ltr" }}>{ml?.number || "—"}</b>
          <small>
            {licenseLine(ml)}
            {ml?.submittedAt && k !== "rev" ? ` · رُفع ${dateAr(ml.submittedAt, true)}` : ""}
          </small>
        </div>
        {ml?.hasFile ? (
          <button
            type="button"
            className="pp-btn sm s"
            onClick={() => window.open(apiUrl(`${base}/media-license-file`), "_blank", "noopener")}
            data-testid="button-license-file"
          >
            <Ico name="eye" />
            اعرض الملف
          </button>
        ) : null}
      </div>
      {k === "fix" && ml?.adminNote ? (
        <div className="pp-row">
          <div className="pp-tx">
            <small>ملاحظتك له: «{ml.adminNote}»</small>
          </div>
        </div>
      ) : null}
      {mode ? (
        <div className="pp-note" style={{ marginTop: 6 }}>
          <textarea
            className="pp-field"
            value={note}
            maxLength={1000}
            onChange={(e) => setNote(e.target.value)}
            aria-label="الملاحظة"
            data-testid="input-license-note"
          />
          <div style={{ display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
            <button
              type="button"
              className="pp-btn sm p"
              disabled={post.isPending || note.trim().length < 5}
              onClick={() => post.mutate(mode)}
              data-testid="button-license-note-send"
            >
              {mode === "reject" ? "ارفض واطلب إعادة الرفع" : "أرسل الملاحظة"}
            </button>
            <button type="button" className="pp-btn sm s" onClick={() => setMode(null)}>
              إلغاء
            </button>
          </div>
        </div>
      ) : null}
      {extra}
      <div className="pp-actbar">
        {k === "rev" ? (
          <>
            <button
              type="button"
              className="pp-btn p"
              disabled={post.isPending || !ml?.hasFile}
              onClick={() => post.mutate("approve")}
              data-testid="button-license-approve"
            >
              <Ico name="check" />
              اعتمد الترخيص
            </button>
            <button type="button" className="pp-btn sb" onClick={() => openNote("reject")} data-testid="button-license-reject">
              <Ico name="undo" />
              اطلب تصحيحًا
            </button>
          </>
        ) : ml?.hasFile ? (
          <button type="button" className="pp-btn sb" onClick={() => openNote("fix")} data-testid="button-license-fix">
            <Ico name="undo" />
            {k === "fix" ? "عدّل ملاحظتك" : "اطلب تصحيح الملف"}
          </button>
        ) : (
          <small style={{ color: "var(--pp-ink3)" }}>لا ملف مرفوعًا بعد.</small>
        )}
      </div>
    </div>
  );
}

// ── التواصل ──

export function ContactPanel({
  email,
  emailVerified,
  phone,
  phoneVerified,
  lastLoginAt,
}: {
  email: string | null;
  emailVerified?: boolean;
  phone?: string | null;
  phoneVerified?: boolean;
  lastLoginAt?: string | null;
}) {
  return (
    <div className="pp-grp" style={{ margin: 0 }}>
      <div className="pp-sec" style={{ margin: "14px 18px 4px" }}>
        <h3>التواصل</h3>
      </div>
      <div className="pp-row">
        <div className="pp-ico c-n">
          <Ico name="mail" />
        </div>
        <div className="pp-tx">
          <b style={{ fontSize: 14, direction: "ltr", textAlign: "right", overflowWrap: "anywhere" }}>{email || "—"}</b>
          <small>{emailVerified ? "البريد موثّق" : "البريد لم يُوثّق بعد"}</small>
        </div>
        {email ? (
          <a className="pp-btn sm sb" href={`mailto:${email}`}>
            راسله
          </a>
        ) : null}
      </div>
      <div className="pp-row">
        <div className="pp-ico c-n">
          <Ico name="phone" />
        </div>
        <div className="pp-tx">
          <b className="pp-num" style={{ fontSize: 14 }}>{phone || "—"}</b>
          <small>{phone ? (phoneVerified ? "الجوال موثّق" : "الجوال لم يُوثّق بعد") : "لم يضف جوالًا"}</small>
        </div>
        {phone && phoneVerified ? <span className="pp-tag t-g">موثّق</span> : null}
      </div>
      <div className="pp-row">
        <div className="pp-ico c-n">
          <Ico name="clock" />
        </div>
        <div className="pp-tx">
          <b style={{ fontSize: 14 }}>آخر دخول</b>
          <small>{lastLoginAt ? `${dayTimeAr(lastLoginAt)} (${agoAr(lastLoginAt)})` : "لم يدخل بعد"}</small>
        </div>
      </div>
    </div>
  );
}

// ── الأخبار/المقالات بحالاتها ──

export type PersonArticle = {
  id: string;
  title: string;
  slug: string | null;
  status: string;
  reviewStatus: string | null;
  publishedAt: string | null;
  scheduledAt: string | null;
  createdAt: string | null;
  views: number;
};

type ArtState = "published" | "scheduled" | "review" | "changes" | "rejected" | "draft";
const ART_META: Record<ArtState, { label: string; tone: string }> = {
  published: { label: "منشور", tone: "t-g" },
  scheduled: { label: "مجدول", tone: "t-b" },
  review: { label: "بانتظار المراجعة", tone: "t-v" },
  changes: { label: "أُعيد للتعديل", tone: "t-a" },
  rejected: { label: "مرفوض", tone: "t-r" },
  draft: { label: "مسودة", tone: "t-n" },
};

export function articleState(a: Pick<PersonArticle, "status" | "reviewStatus">): ArtState {
  if (a.status === "published") return "published";
  if (a.status === "scheduled") return "scheduled";
  if (a.reviewStatus === "pending_review") return "review";
  if (a.reviewStatus === "needs_changes") return "changes";
  if (a.reviewStatus === "rejected") return "rejected";
  return "draft";
}

export function PersonArticles({ endpoint, noun }: { endpoint: string; noun: string }) {
  const [filter, setFilter] = useState<ArtState | "all">("all");
  const { data, isLoading, isError } = useQuery<{ articles?: PersonArticle[] }>({
    queryKey: [`${endpoint}?limit=100`],
  });
  const list = Array.isArray(data?.articles) ? data.articles : [];
  const counts = useMemo(() => {
    const c: Partial<Record<ArtState, number>> = {};
    for (const a of list) c[articleState(a)] = (c[articleState(a)] ?? 0) + 1;
    return c;
  }, [list]);
  const shown = filter === "all" ? list : list.filter((a) => articleState(a) === filter);
  const states = (Object.keys(ART_META) as ArtState[]).filter((s) => counts[s]);
  return (
    <>
      <div className="pp-tools">
        <div className="pp-chips">
          <Chip on={filter === "all"} onClick={() => setFilter("all")} count={list.length}>
            الكل
          </Chip>
          {states.map((s) => (
            <Chip key={s} on={filter === s} onClick={() => setFilter(s)} count={counts[s] ?? 0}>
              {ART_META[s].label}
            </Chip>
          ))}
        </div>
      </div>
      <div className="pp-grp">
        {isLoading ? (
          <div className="pp-empty">جارٍ التحميل…</div>
        ) : isError ? (
          <div className="pp-empty">تعذر جلب {noun}.</div>
        ) : shown.length === 0 ? (
          <div className="pp-empty">لا {noun} هنا.</div>
        ) : (
          shown.map((a) => {
            const st = articleState(a);
            const when = a.publishedAt ?? a.scheduledAt ?? a.createdAt;
            const href = st === "published" && a.slug ? `/article/${a.slug}` : `/dashboard/articles/${a.id}/edit`;
            return (
              <a
                key={a.id}
                className="pp-row"
                href={href}
                target={st === "published" ? "_blank" : undefined}
                rel={st === "published" ? "noopener noreferrer" : undefined}
                data-testid={`person-article-${a.id}`}
              >
                <div className="pp-tx">
                  <b>{a.title}</b>
                  <div className="pp-meta">
                    <span className={`pp-tag ${ART_META[st].tone}`}>{ART_META[st].label}</span>
                    <span>{dateAr(when, true)}</span>
                  </div>
                </div>
                <div className="pp-end">
                  {st === "published" ? (
                    <span style={{ fontSize: 13, color: "var(--pp-ink2)" }}>
                      <Num>{formatCount(a.views)}</Num> قراءة
                    </span>
                  ) : null}
                  <Ico name={st === "published" ? "ext" : "chev"} size={16} style={{ color: "var(--pp-ink3)" }} />
                </div>
              </a>
            );
          })
        )}
      </div>
    </>
  );
}

/** عدد طلبات الانضمام المعلّقة لزر أعلى الصفحة. */
export function usePendingApplications(endpoint: string, enabled = true) {
  const { data } = useQuery<{ total?: number; counts?: { pending?: number } } | null>({
    queryKey: [`${endpoint}?status=pending&page=1&limit=1`],
    enabled,
    retry: false,
  });
  return Number(data?.counts?.pending ?? data?.total ?? 0);
}


// ── عناصر الجدول المشتركة (إخراج 2026-12-15 ب) ──

/** نقطة ملونة وكلمة: بديل هادئ للشارة الملونة داخل صفوف الجداول. */
export function StateDot({ color, label, tone }: { color: string; label: string; tone?: string }) {
  return (
    <span className="tp-st" style={tone ? { color: tone } : undefined}>
      <i className="tp-dot" style={{ background: color }} />
      {label}
    </span>
  );
}

export function LicenseDot({ ml }: { ml: MediaLicense | null | undefined }) {
  const m = LICENSE_META[licenseKey(ml)];
  return <StateDot color={m.color} label={m.label} tone={m.color === "#C6D0DA" ? "var(--pp-ink3)" : undefined} />;
}

export function ToolTab({
  on,
  onClick,
  children,
  count,
  dot,
  testId,
}: {
  on?: boolean;
  onClick: () => void;
  children: ReactNode;
  count?: number;
  dot?: string;
  testId?: string;
}) {
  return (
    <button type="button" className={`tp-tab${on ? " on" : ""}`} onClick={onClick} aria-pressed={on} data-testid={testId}>
      {dot ? <i className="tp-dot" style={{ background: dot }} /> : null}
      {children}
      {count !== undefined ? <span className="c pp-num">{count}</span> : null}
    </button>
  );
}

export function ToolSearch({ value, onChange, placeholder, testId }: { value: string; onChange: (v: string) => void; placeholder: string; testId?: string }) {
  return (
    <label className="tp-search">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
        <circle cx="11" cy="11" r="7" />
        <path d="m21 21-4-4" />
      </svg>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        data-testid={testId}
        style={{ background: "transparent", border: 0, boxShadow: "none" }}
      />
    </label>
  );
}
