/**
 * «إعلانات سبق»: الأنماط المشتركة والبوت «لافت» (Zest البرتقالي).
 * الأنماط منقولة من النموذج المعتمد https://claude.ai/artifact/8Rc7w4GAdfzCZBtphdkWxm
 * ومحصورة تحت .sabq-ads حتى لا تمس بقية لوحة التحكم.
 */
import type { ReactNode } from "react";
import { SABQ_ADS_BOT } from "@shared/sabqAds";

export const LAFET_IMG = `/desk-assets/mascots/${SABQ_ADS_BOT.mascot}.webp`;

export const SABQ_ADS_CSS = `
.sabq-ads{--bg:#F4F7FB;--s:#fff;--ink:#1B2B3A;--ink2:#55667A;--ink3:#617183;--blue:#1E9BE6;--link:#0B6FA8;--soft:#E6F4FD;--line:#EEF2F6;--amberBg:#FFF6E5;--amber:#946000;--greenBg:#E8F6EF;--green:#13734E;--red:#BF3038;--redBg:#FDECEC;--zest:#F26A1B;--zestBg:#FFF1E8;
  color-scheme:light;background:var(--bg);color:var(--ink);font:15px/1.6 "IBM Plex Sans Arabic",system-ui,sans-serif;container-type:inline-size;padding:24px 28px 48px;min-height:100%}
.sabq-ads *{box-sizing:border-box;min-width:0}
.sabq-ads button{font:inherit;cursor:pointer}
.sabq-ads button:disabled{opacity:.55;cursor:default}
.sabq-ads .top{display:flex;flex-wrap:wrap;gap:12px;align-items:flex-end;justify-content:space-between;margin-bottom:14px}
.sabq-ads .tabs{display:flex;flex-wrap:wrap;gap:8px}
.sabq-ads .tab{border:0;background:#fff;color:var(--ink);padding:9px 16px;border-radius:99px;box-shadow:0 1px 3px rgba(27,43,58,.08);min-height:42px}
.sabq-ads .tab[aria-selected=true]{background:var(--blue);color:#fff;box-shadow:0 4px 12px rgba(30,155,230,.3)}
.sabq-ads .tab .cnt{display:inline-grid;place-items:center;min-width:20px;height:20px;border-radius:99px;background:var(--zest);color:#fff;font-size:11px;margin-inline-start:6px;padding:0 6px}
.sabq-ads .k{font-size:13px;color:var(--ink3);margin:0}
.sabq-ads h2{font-size:28px;line-height:1.2;margin:2px 0 18px;font-weight:700}
.sabq-ads h3{font-size:13px;color:var(--ink3);font-weight:500;margin:22px 4px 8px}
.sabq-ads .row{display:flex;gap:12px;align-items:center}
.sabq-ads .grow{flex:1}
.sabq-ads .group{background:var(--s);border-radius:22px;box-shadow:0 1px 3px rgba(27,43,58,.06)}
.sabq-ads .item{display:flex;gap:12px;align-items:center;padding:14px 16px;border-top:1px solid var(--line)}
.sabq-ads .item:first-child{border-top:0}
.sabq-ads .ico{width:40px;height:40px;border-radius:12px;display:grid;place-items:center;flex:none;font-weight:700;font-size:13px;overflow:hidden}
.sabq-ads .ico img{width:100%;height:100%;object-fit:cover}
.sabq-ads .t{font-weight:600;font-size:15px}
.sabq-ads .d{font-size:12.5px;color:var(--ink2)}
.sabq-ads .pill{display:inline-flex;align-items:center;gap:6px;padding:3px 10px;border-radius:99px;font-size:12px;font-weight:600;white-space:nowrap}
.sabq-ads .amb{background:var(--amberBg);color:var(--amber)}.sabq-ads .grn{background:var(--greenBg);color:var(--green)}.sabq-ads .blu{background:var(--soft);color:var(--link)}.sabq-ads .rd{background:var(--redBg);color:var(--red)}
.sabq-ads .btn{border:0;border-radius:99px;padding:0 18px;min-height:42px;font-weight:600;background:var(--blue);color:#fff}
.sabq-ads .btn.sec{background:var(--soft);color:var(--link)}
.sabq-ads .btn.ghost{background:#fff;color:var(--ink);box-shadow:inset 0 0 0 1px #DCE4EC}
.sabq-ads .bar{height:8px;background:var(--line);border-radius:99px;overflow:hidden}
.sabq-ads .bar i{display:block;height:100%;background:var(--blue);border-radius:99px}
.sabq-ads .num{font-variant-numeric:tabular-nums;direction:ltr;unicode-bidi:isolate}
.sabq-ads .hero{background:linear-gradient(120deg,#E2F2FD,#EEF1FE);border:1px solid #fff;border-radius:22px;padding:20px 22px;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:18px;align-items:center}
.sabq-ads .big{font-size:40px;font-weight:700;line-height:1.1}
.sabq-ads .hero .meta{display:flex;flex-wrap:wrap;gap:8px 18px;margin-top:10px;font-size:13px;color:var(--ink2)}
.sabq-ads .bot{display:flex;align-items:flex-end;gap:10px}
.sabq-ads .bot img{width:92px;height:92px;animation:sabqAdsHop 3.2s ease-in-out infinite}
.sabq-ads .bubble{background:#fff;border-radius:18px 18px 4px 18px;padding:10px 14px;font-size:13.5px;max-width:260px;box-shadow:0 4px 14px rgba(27,43,58,.08)}
.sabq-ads .bubble b{color:var(--zest)}
@keyframes sabqAdsHop{0%,100%{transform:translateY(0) rotate(0)}20%{transform:translateY(-10px) rotate(-4deg)}40%{transform:translateY(0) rotate(0)}55%{transform:translateY(-4px) rotate(3deg)}70%{transform:translateY(0)}}
.sabq-ads .blink{animation:sabqAdsPulse 2.4s ease-in-out infinite}
@keyframes sabqAdsPulse{0%,100%{opacity:1}50%{opacity:.55}}
@media(prefers-reduced-motion:reduce){.sabq-ads .bot img,.sabq-ads .blink,.sabq-ads .typing span,.sabq-ads .slot.show{animation:none}}
@container (max-width:560px){.sabq-ads .hero{grid-template-columns:minmax(0,1fr)}.sabq-ads .big{font-size:34px}.sabq-ads .bot img{width:72px;height:72px}.sabq-ads h2{font-size:24px}}
.sabq-ads .cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:10px;align-items:start}
.sabq-ads .card{background:#fff;border-radius:18px;box-shadow:0 1px 3px rgba(27,43,58,.06);padding:14px;display:grid;grid-template-columns:84px minmax(0,1fr);gap:12px;align-content:start}
.sabq-ads .thumb{border-radius:12px;aspect-ratio:1;background:linear-gradient(135deg,#FFE7D6,#FFD2B3);display:grid;place-items:center;color:#B24A0E;font-weight:700;font-size:12px;text-align:center;padding:6px;overflow:hidden}
.sabq-ads .thumb img{width:100%;height:100%;object-fit:cover;border-radius:8px}
.sabq-ads .card .acts{grid-column:1/-1;display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.sabq-ads .check{font-size:12px;color:var(--green);display:flex;gap:6px;align-items:center;margin-top:4px}
.sabq-ads .check.warn{color:var(--amber)}
.sabq-ads .reasons{grid-column:1/-1;display:flex;flex-wrap:wrap;gap:6px}
.sabq-ads .form{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,.9fr);gap:18px;align-items:start}
@container (max-width:760px){.sabq-ads .form{grid-template-columns:minmax(0,1fr)}}
.sabq-ads .step{background:#fff;border-radius:22px;padding:16px 18px;box-shadow:0 1px 3px rgba(27,43,58,.06);margin-bottom:10px}
.sabq-ads .step .n{width:24px;height:24px;border-radius:50%;background:var(--soft);color:var(--link);font-size:12px;font-weight:700;display:inline-grid;place-items:center;margin-inline-end:8px}
.sabq-ads .step label{font-weight:600}
.sabq-ads .in{width:100%;margin-top:10px;border:1px solid #DCE4EC;border-radius:99px;padding:10px 16px;font:inherit;font-size:16px;background:#fff;color:var(--ink)}
.sabq-ads .in.area{border-radius:16px;resize:vertical;min-height:70px}
.sabq-ads .in:focus{outline:2px solid var(--blue);outline-offset:1px}
.sabq-ads .chips{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}
.sabq-ads .chip{border:0;background:#fff;box-shadow:inset 0 0 0 1px #DCE4EC;border-radius:99px;padding:8px 14px;min-height:40px;color:var(--ink)}
.sabq-ads .chip.on{background:var(--blue);color:#fff;box-shadow:0 4px 12px rgba(30,155,230,.3)}
.sabq-ads .filled{margin-top:10px;background:var(--zestBg);border-radius:16px;padding:10px 12px;font-size:13px;display:flex;gap:10px;align-items:flex-start}
.sabq-ads .filled img{width:34px;height:34px;flex:none}
.sabq-ads .filled.err{background:var(--redBg)}
.sabq-ads .typing span{display:inline-block;width:6px;height:6px;border-radius:50%;background:var(--zest);margin:0 1px;animation:sabqAdsPulse 1s infinite}
.sabq-ads .typing span:nth-child(2){animation-delay:.2s}.sabq-ads .typing span:nth-child(3){animation-delay:.4s}
.sabq-ads .preview{position:sticky;top:12px}
.sabq-ads .pv{background:#fff;border-radius:22px;box-shadow:0 1px 3px rgba(27,43,58,.06);padding:14px}
.sabq-ads .mini{border:1px solid var(--line);border-radius:14px;overflow:hidden;font-size:11px}
.sabq-ads .mini .hd{height:26px;background:#fff;border-bottom:1px solid var(--line);display:flex;align-items:center;padding:0 10px;color:var(--blue);font-weight:700}
.sabq-ads .mini .ln{height:7px;background:#EEF2F6;border-radius:4px;margin:6px 10px}
.sabq-ads .mini .ln.s{width:60%}
.sabq-ads .slot{margin:8px 10px;border:2px dashed #B9DDF6;border-radius:10px;padding:8px;background:#F5FBFF;color:var(--link);font-weight:600;display:none}
.sabq-ads .slot.show{display:block;animation:sabqAdsPulse 2.4s ease-in-out infinite}
.sabq-ads .native{display:grid;grid-template-columns:64px minmax(0,1fr);gap:8px;align-items:center;font-weight:500;color:var(--ink)}
.sabq-ads .native .ph{aspect-ratio:1;border-radius:8px;background:linear-gradient(135deg,#FFE7D6,#FFD2B3);overflow:hidden}
.sabq-ads .native .ph img{width:100%;height:100%;object-fit:cover}
.sabq-ads .native small{display:block;color:var(--ink3);font-size:10px}
.sabq-ads .banner{height:46px;border-radius:8px;background:linear-gradient(90deg,#1E9BE6,#4CBCFD);color:#fff;display:flex;align-items:center;justify-content:space-between;padding:0 10px;gap:8px;overflow:hidden}
.sabq-ads .banner span:first-child{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sabq-ads .sum{display:flex;flex-wrap:wrap;gap:6px 16px;font-size:12.5px;color:var(--ink2);margin:12px 2px}
.sabq-ads .save{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px}
.sabq-ads .kpi{display:grid;grid-template-columns:minmax(0,1.3fr) minmax(0,1fr);gap:16px}
@container (max-width:700px){.sabq-ads .kpi{grid-template-columns:minmax(0,1fr)}}
.sabq-ads .chart{background:#fff;border-radius:22px;padding:16px 18px;box-shadow:0 1px 3px rgba(27,43,58,.06)}
.sabq-ads .chart svg{width:100%;height:150px;display:block}
.sabq-ads .funnel .fr{display:grid;grid-template-columns:110px minmax(0,1fr) 70px;gap:10px;align-items:center;padding:9px 0;font-size:13px}
.sabq-ads .funnel .fb{height:22px;border-radius:8px;background:var(--soft)}
.sabq-ads .funnel .fb i{display:block;height:100%;border-radius:8px;background:var(--blue)}
.sabq-ads .note{font-size:12px;color:var(--ink3);margin:8px 4px 0}
.sabq-ads .tbl{width:100%;border-collapse:collapse;font-size:13.5px}
.sabq-ads .tbl th{font-weight:500;color:var(--ink3);text-align:start;padding:10px 14px;font-size:12px}
.sabq-ads .tbl td{padding:12px 14px;border-top:1px solid var(--line)}
@container (max-width:560px){.sabq-ads .tbl .opt{display:none}}
.sabq-ads .rep{background:#fff;border-radius:22px;box-shadow:0 1px 3px rgba(27,43,58,.06);padding:26px;max-width:820px;margin:0 auto}
.sabq-ads .rep .hdr{display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid var(--line);padding-bottom:14px;gap:12px}
.sabq-ads .logo{font-weight:700;color:var(--blue);font-size:22px}
.sabq-ads .rg{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));margin:18px 0;border:1px solid var(--line);border-radius:18px;overflow:hidden}
.sabq-ads .rg>div{padding:14px 16px;border-inline-start:1px solid var(--line)}
.sabq-ads .rg>div:first-child{border-inline-start:0}
.sabq-ads .rg b{display:block;font-size:24px}
@container (max-width:560px){.sabq-ads .rg{grid-template-columns:minmax(0,1fr)}.sabq-ads .rg>div{border-inline-start:0;border-top:1px solid var(--line)}.sabq-ads .rg>div:first-child{border-top:0}}
.sabq-ads .say{background:var(--zestBg);border-radius:16px;padding:12px 14px;display:flex;gap:12px;align-items:center;font-size:13.5px}
.sabq-ads .say img{width:46px;height:46px;flex:none}
.sabq-ads .empty{background:#fff;border-radius:22px;padding:22px;text-align:center;color:var(--ink2);box-shadow:0 1px 3px rgba(27,43,58,.06)}
.sabq-ads .sel{border:1px solid #DCE4EC;border-radius:99px;padding:8px 14px;background:#fff;font:inherit;color:var(--ink);min-height:42px}
@media print{.sabq-ads{padding:0;background:#fff}.sabq-ads .noprint{display:none!important}.sabq-ads .rep{box-shadow:none;border:1px solid var(--line)}}
`;

export function SabqAdsStyle() {
  return <style dangerouslySetInnerHTML={{ __html: SABQ_ADS_CSS }} />;
}

/** «لافت» يقفز ويتكلم في فقاعة. */
export function LafetBot({ children }: { children: ReactNode }) {
  return (
    <div className="bot">
      <div className="bubble" role="status">
        {children}
      </div>
      <img src={LAFET_IMG} alt={SABQ_ADS_BOT.name} width={92} height={92} />
    </div>
  );
}

/** ملاحظة «لافت» الصغيرة (تقرير المعلن والإحصائيات). */
export function LafetSays({ children }: { children: ReactNode }) {
  return (
    <div className="say">
      <img src={LAFET_IMG} alt="" width={46} height={46} />
      <div>{children}</div>
    </div>
  );
}

export function Num({ children }: { children: ReactNode }) {
  return <span className="num">{children}</span>;
}
