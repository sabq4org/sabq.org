/**
 * تبويب «الهيكل» في صفحة «صلاحيات البوتات»: مخطط ثابت لطريق البوتات إلى اللوحة
 * (البوتات ← Cloudflare ← الموصل والسياسة والجسر ← Neon). اعتمده المالك 2026-12-06.
 * الأرقام الحية (عدد العمليات والبوتات) من بيانات الصفحة نفسها. docs/systems/mcp-connector/SYSTEM.md
 */
import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";

const C = {
  ink: "#1B2B3A", mute: "#55667A", soft: "#8695A6", line: "#EEF2F6", blue: "#1E9BE6", link: "#0B6FA8",
  blueSoft: "#E6F4FD", green: "#13734E", red: "#BF3038", redSoft: "#FDECEC", amber: "#E0A100",
};
const card: CSSProperties = { background: "#FFFFFF", borderRadius: 20, boxShadow: "0 2px 10px rgba(27,43,58,.06)", overflow: "hidden" };

const STEPS: Array<[string, string]> = [
  ["يرسل الطلب", "إلى /api/mcp ومعه توكن البوت."],
  ["التحقق من الهوية", "التوكن صالح؟ غير ملغى؟ ليس حساب إدارة عليا؟"],
  ["سؤال السياسة", "هل العملية مسموحة لهذا البوت؟ الحساسة مثل النشر تحتاج منحًا صريحًا أو صلاحية كاملة."],
  ["منع التكرار", "كل كتابة تحمل مفتاحًا فريدًا، فلو أعاد البوت المحاولة لا تتكرر."],
  ["التنفيذ عبر الجسر", "بصلاحيات دور حساب البوت، كأنه محرر في اللوحة."],
  ["الحفظ والتسجيل", "يُكتب في Neon، ويُسجَّل النداء في سجل الموصل."],
  ["الرد", "يرجع للبوت، والبيانات الشخصية محجوبة ما لم يُمنح غير ذلك."],
];

const LOCKS: Array<[string, string, string]> = [
  [C.red, "حسابات الإدارة العليا مرفوضة دائمًا", "البوت يحتاج حسابًا مخصصًا بدور محرر أو أقل."],
  [C.red, "الدخول وكلمات المرور والتوكنات خارج الموصل", "لا يراها أي بوت، حتى صاحب الصلاحية الكاملة."],
  [C.amber, "العمليات الحساسة تحتاج منحًا بالاسم", "النشر، الحذف، الأدوار، الإعدادات، الإرسال."],
  [C.green, "إيقاف فوري", "يوقف البوت ويلغي كل توكناته في لحظة."],
  [C.green, "توكن البوت المُنشأ هنا للموصل فقط", "لا يفتح الواجهات القديمة، فلا يتجاوز قيوده."],
  [C.blue, "مفتاح إطفاء عام", "«الموصل كله» في تبويب البوتات يوقف الجميع معًا."],
];

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div style={{ ...card, flex: "1 1 320px", minWidth: 0 }}>
      <div style={{ padding: "16px 20px 10px", fontSize: 17, fontWeight: 700 }}>{title}</div>
      {children}
    </div>
  );
}

function Row({ dot, title, hint }: { dot: string; title: string; hint: string }) {
  return (
    <div style={{ display: "flex", gap: 12, padding: "12px 20px", borderTop: `1px solid ${C.line}` }}>
      <i style={{ flex: "none", width: 10, height: 10, borderRadius: "50%", marginTop: 8, background: dot }} />
      <div style={{ fontSize: 15 }}>{title}<div style={{ fontSize: 13, color: C.mute }}>{hint}</div></div>
    </div>
  );
}

function Num({ label, value }: { label: string; value: string }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", gap: 12, padding: "12px 20px", borderTop: `1px solid ${C.line}`, fontSize: 15 }}>
      <span>{label}</span><b dir="auto" style={{ fontSize: 17, color: C.link, whiteSpace: "nowrap" }}>{value}</b>
    </div>
  );
}

export function McpArchitecture({ operations, bots, connectorEnabled }: { operations: number | null; bots: number; connectorEnabled: boolean }) {
  const scroller = useRef<HTMLDivElement>(null);
  // المخطط يُقرأ من اليمين (البوتات): على الشاشات الضيقة يبدأ التمرير من طرفه الأيمن.
  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollLeft = el.scrollWidth;
  }, []);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
      <figure style={{ ...card, margin: 0, padding: 12 }}>
        <div style={{ fontSize: 13, color: C.soft, padding: "0 8px 6px" }}>على الشاشات الصغيرة اسحب المخطط جانبيًا.</div>
        <div ref={scroller} dir="ltr" style={{ overflowX: "auto" }}>
      <svg style={{ display: "block", width: "100%", minWidth: 980, height: "auto" }} viewBox="0 0 1200 720" role="img" aria-label="البوتات تتصل عبر Cloudflare بخادم سبق على Render. موصل MCP يفحص سياسة البوتات ثم ينفذ وظائف اللوحة بصلاحيات حساب البوت، والبيانات في Neon." fontFamily="IBM Plex Sans Arabic, system-ui, sans-serif" direction="ltr">
        <defs>
          <marker id="mcpa-ar" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="#8695A6"/></marker>
          <marker id="mcpa-ab" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="#1E9BE6"/></marker>
          <linearGradient id="mcpa-g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#E6F4FD"/><stop offset="1" stopColor="#F0EDFF"/></linearGradient>
        </defs>
      
        
        <g fontSize="13" fill="#8695A6" fontWeight="600" textAnchor="middle">
          <text x="1080" y="28">البوتات</text>
          <text x="862" y="28">البوابة</text>
          <text x="530" y="28">خادم سبق · api.sabq.org</text>
          <text x="140" y="28">البيانات والخدمات</text>
        </g>
      
        
        <g fontSize="13" fill="#1B2B3A">
          <g><rect x="980" y="48" width="200" height="74" rx="16" fill="#FFFFFF" stroke="#E3EAF2"/><image href="/desk-assets/mascots/ash.webp" x="1118" y="56" width="56" height="56"/><text x="1110" y="80" textAnchor="end" fontSize="15" fontWeight="700">بوت قروك</text><text x="1110" y="102" textAnchor="end" fill="#13734E">صلاحية كاملة</text></g>
          <g><rect x="980" y="134" width="200" height="74" rx="16" fill="#FFFFFF" stroke="#E3EAF2"/><image href="/desk-assets/mascots/jojo.webp" x="1118" y="142" width="56" height="56"/><text x="1110" y="166" textAnchor="end" fontSize="15" fontWeight="700">مهندس سبق</text><text x="1110" y="188" textAnchor="end" fill="#946000">يدير البوتات</text></g>
          <g><rect x="980" y="220" width="200" height="74" rx="16" fill="#FFFFFF" stroke="#E3EAF2" strokeDasharray="5 4"/><image href="/desk-assets/mascots/zip.webp" x="1118" y="228" width="56" height="56"/><text x="1110" y="252" textAnchor="end" fontSize="15" fontWeight="700">بوتات جديدة</text><text x="1110" y="274" textAnchor="end" fill="#55667A">تُنشأ من الصفحة</text></g>
          <g><rect x="980" y="366" width="200" height="74" rx="16" fill="#FFFFFF" stroke="#E3EAF2"/><image href="/desk-assets/mascots/sprig.webp" x="1118" y="374" width="56" height="56"/><text x="1110" y="398" textAnchor="end" fontSize="15" fontWeight="700">نشر سبق</text><text x="1110" y="420" textAnchor="end" fill="#55667A">بوت الناشرين</text></g>
          <g><rect x="980" y="452" width="200" height="74" rx="16" fill="#FFFFFF" stroke="#E3EAF2"/><image href="/desk-assets/mascots/atlas.webp" x="1118" y="460" width="56" height="56"/><text x="1110" y="484" textAnchor="end" fontSize="15" fontWeight="700">مكتب سبق</text><text x="1110" y="506" textAnchor="end" fill="#55667A">بوت المناوبة</text></g>
          <g><rect x="980" y="582" width="200" height="74" rx="16" fill="#F4F7FB" stroke="#E3EAF2"/><text x="1080" y="612" textAnchor="middle" fontSize="15" fontWeight="700">المسؤول أو المهندس</text><text x="1080" y="634" textAnchor="middle" fill="#55667A">من المتصفح</text></g>
        </g>
      
        
        <g fontSize="13" fill="#1B2B3A">
          <rect x="800" y="120" width="124" height="230" rx="18" fill="#FFF6E5"/>
          <text x="862" y="200" textAnchor="middle" fontSize="16" fontWeight="700">Cloudflare</text>
          <text x="862" y="222" textAnchor="middle" fill="#946000">حماية وتسريع</text>
          <text x="862" y="262" textAnchor="middle" fill="#55667A">api.sabq.org</text>
          <rect x="800" y="560" width="124" height="110" rx="18" fill="#FFF6E5"/>
          <text x="862" y="604" textAnchor="middle" fontSize="15" fontWeight="700">sabq.org</text>
          <text x="862" y="626" textAnchor="middle" fill="#946000">صفحة صلاحيات</text>
          <text x="862" y="646" textAnchor="middle" fill="#946000">البوتات</text>
        </g>
      
        
        <g stroke="#1E9BE6" strokeWidth="2" fill="none" markerEnd="url(#mcpa-ab)">
          <path d="M980 85 C950 85 950 180 926 180"/>
          <path d="M980 171 C955 171 955 200 926 200"/>
          <path d="M980 257 C955 257 955 220 926 220"/>
        </g>
        <g stroke="#8695A6" strokeWidth="2" fill="none" markerEnd="url(#mcpa-ar)" strokeDasharray="6 5">
          <path d="M980 403 C945 403 945 300 926 300"/>
          <path d="M980 489 C940 489 940 320 926 320"/>
        </g>
        <path d="M980 619 L926 619" stroke="#8695A6" strokeWidth="2" markerEnd="url(#mcpa-ar)"/>
        <g fontSize="12" fill="#0B6FA8" textAnchor="middle"><text x="952" y="140">MCP + توكن</text></g>
        <g fontSize="12" fill="#55667A" textAnchor="middle"><text x="948" y="356">REST قديم</text></g>
      
        
        <rect x="300" y="44" width="470" height="640" rx="22" fill="#F4F7FB"/>
        <g fontSize="13" fill="#1B2B3A">
          
          <rect x="322" y="62" width="426" height="140" rx="18" fill="url(#mcpa-g)" stroke="#1E9BE6" strokeWidth="2"/>
          <text x="732" y="92" textAnchor="end" fontSize="18" fontWeight="700">موصل MCP</text>
          <text x="340" y="92" fontSize="12" fill="#0B6FA8" direction="ltr" textAnchor="start">POST /api/mcp</text>
          <text x="732" y="114" textAnchor="end" fill="#55667A">يتحقق من التوكن ويرفض حسابات الإدارة العليا</text>
          <g fontSize="12" fontWeight="600" textAnchor="middle">
            <rect x="646" y="130" width="86" height="28" rx="14" fill="#FFFFFF"/><text x="689" y="149">من أنا</text>
            <rect x="552" y="130" width="86" height="28" rx="14" fill="#FFFFFF"/><text x="595" y="149">الكتالوج</text>
            <rect x="458" y="130" width="86" height="28" rx="14" fill="#FFFFFF"/><text x="501" y="149">التفاصيل</text>
            <rect x="364" y="130" width="86" height="28" rx="14" fill="#1E9BE6"/><text x="407" y="149" fill="#FFFFFF">التنفيذ</text>
            <rect x="552" y="164" width="180" height="28" rx="14" fill="#FFF6E5"/><text x="642" y="183" fill="#946000">إدارة البوتات (للمهندس)</text>
          </g>
          
          <rect x="322" y="236" width="426" height="76" rx="16" fill="#FFFFFF"/>
          <text x="732" y="264" textAnchor="end" fontSize="16" fontWeight="700">سياسة البوتات</text>
          <text x="732" y="288" textAnchor="end" fill="#55667A">موقوف؟ قراءة فقط؟ ممنوع؟ حساس؟ مسموح بالمجال أو بالعملية؟</text>
          
          <rect x="322" y="344" width="426" height="70" rx="16" fill="#FFFFFF"/>
          <text x="732" y="372" textAnchor="end" fontSize="16" fontWeight="700">الجسر الداخلي</text>
          <text x="732" y="396" textAnchor="end" fill="#55667A">ينفّذ داخل الخادم بصلاحيات دور حساب البوت، بلا جلسة</text>
          
          <rect x="322" y="446" width="426" height="76" rx="16" fill="#FFFFFF"/>
          <text x="732" y="474" textAnchor="end" fontSize="16" fontWeight="700">وظائف لوحة التحكم</text>
          <text x="732" y="498" textAnchor="end" fill="#55667A">الأخبار، التعليقات، الأقسام، المستخدمون، الإحصاءات… ~2,000 عملية</text>
          
          <rect x="322" y="540" width="206" height="62" rx="16" fill="#FFFFFF" stroke="#E3EAF2" strokeDasharray="5 4"/>
          <text x="512" y="566" textAnchor="end" fontSize="14" fontWeight="700">واجهات البوتات القديمة</text>
          <text x="512" y="588" textAnchor="end" fill="#55667A" fontSize="12">مسودات · مكتب · منصات</text>
          
          <rect x="542" y="540" width="206" height="62" rx="16" fill="#FFFFFF"/>
          <text x="732" y="566" textAnchor="end" fontSize="14" fontWeight="700">إدارة البوتات</text>
          <text x="732" y="588" textAnchor="end" fill="#55667A" fontSize="12">إنشاء · صلاحيات · توكنات</text>
          
          <rect x="322" y="618" width="426" height="50" rx="16" fill="#F0EDFF"/>
          <text x="732" y="648" textAnchor="end" fontSize="15" fontWeight="700" fill="#5B4BC4">بوابة الذكاء الاصطناعي</text>
          <text x="340" y="648" fill="#5B4BC4" fontSize="12">تلخيص · SEO · صور · صوت</text>
        </g>
      
        
        <path d="M800 190 L752 150" stroke="#1E9BE6" strokeWidth="2" markerEnd="url(#mcpa-ab)"/>
        <path d="M800 310 C780 330 780 560 532 571" stroke="#8695A6" strokeWidth="2" fill="none" markerEnd="url(#mcpa-ar)" strokeDasharray="6 5"/>
        <path d="M800 610 L752 576" stroke="#8695A6" strokeWidth="2" markerEnd="url(#mcpa-ar)"/>
      
        
        <g stroke="#1E9BE6" strokeWidth="2" markerEnd="url(#mcpa-ab)">
          <path d="M535 202 L535 232"/>
          <path d="M535 312 L535 340"/>
          <path d="M535 414 L535 442"/>
        </g>
        <g fontSize="12" fill="#0B6FA8">
          <text x="545" y="222">يسأل</text>
          <text x="545" y="331">إن سُمح</text>
          <text x="545" y="433">ينفّذ</text>
        </g>
        <path d="M642 192 C770 200 770 270 750 274" stroke="#E0A100" strokeWidth="2" fill="none" markerEnd="url(#mcpa-ar)"/>
        <path d="M745 548 C788 520 788 310 752 292" stroke="#8695A6" strokeWidth="2" fill="none" markerEnd="url(#mcpa-ar)"/>
        <text x="776" y="430" fontSize="12" fill="#55667A" textAnchor="middle">تكتب</text>
        <path d="M535 522 L535 614" stroke="#5B4BC4" strokeWidth="2" markerEnd="url(#mcpa-ar)"/>
      
        
        <g fontSize="13" fill="#1B2B3A">
          <rect x="20" y="62" width="250" height="400" rx="20" fill="#E6F4FD"/>
          <text x="254" y="92" textAnchor="end" fontSize="17" fontWeight="700">قاعدة Neon</text>
          <text x="36" y="92" fill="#0B6FA8" fontSize="12">Postgres</text>
          <g fontSize="13">
            <rect x="36" y="108" width="218" height="52" rx="12" fill="#FFFFFF"/><text x="240" y="130" textAnchor="end" fontWeight="600">سياسة البوتات</text><text x="240" y="150" textAnchor="end" fill="#55667A" fontSize="12">إعدادات النظام · mcp_bots_policy</text>
            <rect x="36" y="168" width="218" height="52" rx="12" fill="#FFFFFF"/><text x="240" y="190" textAnchor="end" fontWeight="600">التوكنات</text><text x="240" y="210" textAnchor="end" fill="#55667A" fontSize="12">بصمة فقط، لا التوكن نفسه</text>
            <rect x="36" y="228" width="218" height="52" rx="12" fill="#FFFFFF"/><text x="240" y="250" textAnchor="end" fontWeight="600">الحسابات والأدوار</text><text x="240" y="270" textAnchor="end" fill="#55667A" fontSize="12">حساب لكل بوت ودوره</text>
            <rect x="36" y="288" width="218" height="52" rx="12" fill="#FFFFFF"/><text x="240" y="310" textAnchor="end" fontWeight="600">الأخبار والمحتوى</text><text x="240" y="330" textAnchor="end" fill="#55667A" fontSize="12">عربي · إنجليزي · أردو</text>
            <rect x="36" y="348" width="218" height="52" rx="12" fill="#FFFFFF"/><text x="240" y="370" textAnchor="end" fontWeight="600">سجل الموصل</text><text x="240" y="390" textAnchor="end" fill="#55667A" fontSize="12">كل نداء: مَن، ماذا، النتيجة</text>
            <rect x="36" y="408" width="218" height="44" rx="12" fill="#FFFFFF"/><text x="240" y="435" textAnchor="end" fontWeight="600">سجل النشاط</text>
          </g>
          <rect x="20" y="478" width="120" height="62" rx="16" fill="#F4F7FB"/><text x="80" y="504" textAnchor="middle" fontWeight="700">Redis</text><text x="80" y="524" textAnchor="middle" fill="#55667A" fontSize="12">جلسات وتخزين مؤقت</text>
          <rect x="150" y="478" width="120" height="62" rx="16" fill="#F4F7FB"/><text x="210" y="504" textAnchor="middle" fontWeight="700">R2 والصور</text><text x="210" y="524" textAnchor="middle" fill="#55667A" fontSize="12">media.sabq.org</text>
          <rect x="20" y="560" width="250" height="108" rx="16" fill="#F0EDFF"/>
          <text x="254" y="588" textAnchor="end" fontWeight="700" fill="#5B4BC4" fontSize="15">مزودو الذكاء</text>
          <text x="254" y="614" textAnchor="end" fill="#1B2B3A" direction="ltr">Claude · OpenAI · Gemini</text>
          <text x="254" y="638" textAnchor="end" fill="#1B2B3A" direction="ltr">HUMAIN · ElevenLabs</text>
        </g>
      
        
        <g stroke="#8695A6" strokeWidth="2" fill="none" markerEnd="url(#mcpa-ar)">
          <path d="M322 270 L272 160"/>
          <path d="M322 484 L272 314"/>
          <path d="M322 110 C296 110 296 374 272 374"/>
          <path d="M322 571 L272 300"/>
          <path d="M322 643 L272 614"/>
        </g>
        <g fontSize="12" fill="#55667A">
          <text x="288" y="200" textAnchor="middle">يقرأ</text>
          <text x="300" y="420" textAnchor="middle">يكتب</text>
          <text x="296" y="660" textAnchor="middle">يطلب</text>
        </g>
      </svg>
        </div>
        <figcaption style={{ color: C.mute, fontSize: 14, padding: "10px 8px 4px" }}>
          الخط الأزرق المتصل هو الطريق عبر الموصل. الخط المتقطع هو الطريق القديم لبوتَي «نشر سبق» و«مكتب سبق»، وما زال يعمل بجانبه.
        </figcaption>
      </figure>

      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ fontSize: 22, fontWeight: 700 }}>رحلة طلب واحد</div>
        <ol style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,200px),1fr))", gap: 12 }}>
          {STEPS.map(([t, d], i) => (
            <li key={t} style={{ ...card, padding: "14px 16px", display: "flex", gap: 10 }}>
              <span style={{ flex: "none", width: 28, height: 28, borderRadius: "50%", background: C.blueSoft, color: C.link, fontWeight: 700, fontSize: 14, display: "grid", placeItems: "center" }}>{i + 1}</span>
              <span><b style={{ display: "block", fontSize: 15 }}>{t}</b><span style={{ fontSize: 13.5, color: C.mute }}>{d}</span></span>
            </li>
          ))}
        </ol>
      </div>

      <div style={{ display: "flex", flexWrap: "wrap", gap: 16 }}>
        <Group title="أقفال الأمان">{LOCKS.map(([dot, t, h]) => <Row key={t} dot={dot} title={t} hint={h} />)}</Group>
        <Group title="الآن">
          <Num label="حالة الموصل" value={connectorEnabled ? "يعمل" : "متوقف"} />
          <Num label="البوتات المسجّلة" value={String(bots)} />
          <Num label="عمليات اللوحة المتاحة للمنح" value={operations === null ? "…" : operations.toLocaleString("en-US")} />
          <Num label="أدوات الموصل" value="5" />
          <Num label="حد القراءة / الكتابة لكل بوت في الدقيقة" value="60 / 20" />
          <Num label="عمر توكن البوت المُنشأ هنا" value="365 يومًا" />
        </Group>
        <Group title="من يدير ماذا">
          <Row dot={C.blue} title="المسؤول أو من مُنح «البوتات والموصل»" hint="من هذه الصفحة." />
          <Row dot={C.amber} title="بوت مُنح «يدير البوتات»" hint="كل ما في الصفحة عبر الموصل، ومنه تعديل نفسه." />
          <Row dot={C.green} title="كل بوت آخر" hint="ما تمنحه له فقط: قراءة، أو كتابة، أو كامل." />
        </Group>
      </div>
    </div>
  );
}
