/**
 * «أعلن معنا» (/advertise): الأنماط والمكونات المشتركة بين الصفحة وصفحة ما بعد الدفع.
 * منقولة من النموذج المعتمد https://claude.ai/artifact/Mwj2XxgXL9tGu5xyEPW8SR
 * ومحصورة تحت .sabq-adv حتى لا تمس بقية الموقع.
 */
import type { ReactNode } from "react";
import { Link } from "wouter";
import logoImage from "@assets/sabq-logo.png";
import { SABQ_ADS_BOT, type SabqAdPlacement } from "@shared/sabqAds";
import { LAFET_IMG } from "./SabqAdsUi";

export const ADVERTISE_CSS = `
.sabq-adv{--bg:#F4F7FB;--s:#fff;--ink:#1B2B3A;--ink2:#55667A;--ink3:#617183;--blue:#1E9BE6;--link:#0B6FA8;--soft:#E6F4FD;--line:#EEF2F6;--greenBg:#E8F6EF;--green:#13734E;--amberBg:#FFF6E5;--amber:#946000;--red:#BF3038;--redBg:#FDECEC;--zest:#F26A1B;--zestBg:#FFF1E8;
  position:relative;background:var(--bg);color:var(--ink);font:15px/1.6 "IBM Plex Sans Arabic",system-ui,sans-serif;min-height:100vh;overflow-x:clip}
.sabq-adv *{box-sizing:border-box;min-width:0}
.sabq-adv button,.sabq-adv input,.sabq-adv textarea{font:inherit}
.sabq-adv button{cursor:pointer}
.sabq-adv button:disabled{cursor:not-allowed;opacity:.55}
.sabq-adv a{color:var(--link);text-decoration:none}
.sabq-adv .site{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 26px;background:#fff;border-bottom:1px solid var(--line)}
.sabq-adv .site img{height:30px;width:auto;display:block}
.sabq-adv .site .lk{font-size:13px}
.sabq-adv .scr{container-type:inline-size;max-width:1180px;margin:0 auto;padding:26px 30px 56px}
@media(max-width:620px){.sabq-adv .site{padding:12px 16px}.sabq-adv .scr{padding:16px 16px 44px}}
.sabq-adv h1,.sabq-adv h2{font-size:30px;line-height:1.25;margin:0}
.sabq-adv h3{font-size:13px;color:var(--ink3);font-weight:500;margin:24px 4px 8px}
.sabq-adv .row{display:flex;gap:12px;align-items:center}
.sabq-adv .grow{flex:1}
.sabq-adv .group{background:var(--s);border-radius:22px;box-shadow:0 1px 3px rgba(27,43,58,.06)}
.sabq-adv .item{display:flex;gap:12px;align-items:center;padding:14px 16px;border-top:1px solid var(--line)}
.sabq-adv .item:first-child{border-top:0}
.sabq-adv .pdf-ico{width:38px;height:46px;border-radius:9px;background:var(--bg);display:grid;place-items:center;font-size:10px;font-weight:700;color:#B42318;flex:none}
.sabq-adv .t{font-weight:600;font-size:15px}
.sabq-adv .d{font-size:12.5px;color:var(--ink2)}
.sabq-adv .btn{border:0;border-radius:99px;padding:0 20px;min-height:46px;font-weight:600;background:var(--blue);color:#fff;white-space:nowrap;display:inline-flex;align-items:center;justify-content:center}
.sabq-adv .btn.sec{background:var(--soft);color:var(--link)}
.sabq-adv .btn.sm{min-height:38px;padding:0 14px;font-size:13.5px}
.sabq-adv .btn.ghost{background:#fff;color:var(--ink);box-shadow:inset 0 0 0 1px #DCE4EC}
.sabq-adv .btn:focus-visible,.sabq-adv .chip:focus-visible,.sabq-adv .pkc:focus-visible,.sabq-adv .in:focus-visible{outline:3px solid #9ED3F5;outline-offset:2px}
.sabq-adv .num{font-variant-numeric:tabular-nums;direction:ltr;unicode-bidi:isolate}
.sabq-adv .pill{display:inline-flex;align-items:center;gap:6px;padding:3px 10px;border-radius:99px;font-size:12px;font-weight:600;white-space:nowrap}
.sabq-adv .grn{background:var(--greenBg);color:var(--green)}.sabq-adv .blu{background:var(--soft);color:var(--link)}.sabq-adv .amb{background:var(--amberBg);color:var(--amber)}
.sabq-adv .bot{display:flex;align-items:flex-end;gap:10px}
.sabq-adv .bot img{width:96px;height:96px;animation:sabqAdvHop 3.2s ease-in-out infinite}
.sabq-adv .bubble{background:#fff;border-radius:18px 18px 4px 18px;padding:10px 14px;font-size:13.5px;max-width:250px;box-shadow:0 4px 14px rgba(27,43,58,.08)}
.sabq-adv .bubble b{color:var(--zest)}
@keyframes sabqAdvHop{0%,100%{transform:translateY(0) rotate(0)}20%{transform:translateY(-10px) rotate(-4deg)}40%{transform:translateY(0)}55%{transform:translateY(-4px) rotate(3deg)}70%{transform:translateY(0)}}
@keyframes sabqAdvPulse{0%,100%{opacity:1}50%{opacity:.5}}
@keyframes sabqAdvPop{0%{transform:scale(.6);opacity:0}70%{transform:scale(1.08)}100%{transform:scale(1);opacity:1}}
.sabq-adv .hero{background:linear-gradient(120deg,#E2F2FD,#EEF1FE);border:1px solid #fff;border-radius:26px;padding:34px 34px 30px;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:22px;align-items:center}
.sabq-adv .hero .k{font-size:13px;color:var(--link);font-weight:600}
.sabq-adv .hero p.lead{color:var(--ink2);margin:10px 0 18px;font-size:16px}
.sabq-adv .paste{display:flex;gap:8px;background:#fff;border-radius:99px;padding:6px;box-shadow:0 6px 20px rgba(30,155,230,.14)}
.sabq-adv .paste input{flex:1;border:0;outline:0;background:transparent;padding:0 14px;font-size:16px;color:var(--ink);direction:ltr;text-align:right}
.sabq-adv .trust{display:flex;flex-wrap:wrap;gap:6px 16px;margin-top:14px;font-size:12.5px;color:var(--ink2)}
.sabq-adv .trust span::before{content:"✓ ";color:var(--green);font-weight:700}
@container (max-width:620px){.sabq-adv .hero{grid-template-columns:minmax(0,1fr);padding:22px 18px}.sabq-adv .hero .bot{order:-1}.sabq-adv h1,.sabq-adv h2{font-size:25px}.sabq-adv .paste{flex-direction:column;border-radius:22px}.sabq-adv .paste input{min-height:46px}.sabq-adv .bot img{width:74px;height:74px}}
.sabq-adv .places{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
@container (max-width:620px){.sabq-adv .places{grid-template-columns:minmax(0,1fr)}}
.sabq-adv .place{background:#fff;border-radius:22px;padding:14px;box-shadow:0 1px 3px rgba(27,43,58,.06)}
.sabq-adv .place .t{margin-top:10px}
.sabq-adv .mini{border:1px solid var(--line);border-radius:14px;overflow:hidden;font-size:11px;background:#fff}
.sabq-adv .mini .hd{height:24px;border-bottom:1px solid var(--line);display:flex;align-items:center;padding:0 10px;color:var(--blue);font-weight:700}
.sabq-adv .mini .ln{height:7px;background:#EEF2F6;border-radius:4px;margin:6px 10px}
.sabq-adv .mini .ln.s{width:60%}
.sabq-adv .slot{margin:8px 10px;border:2px dashed #B9DDF6;border-radius:10px;padding:7px;background:#F5FBFF;color:var(--link);font-weight:600}
.sabq-adv .slot.pulse{animation:sabqAdvPulse 2.4s ease-in-out infinite}
.sabq-adv .native{display:grid;grid-template-columns:54px minmax(0,1fr);gap:8px;align-items:center;font-weight:500;color:var(--ink)}
.sabq-adv .native .ph{aspect-ratio:1;border-radius:8px;background:linear-gradient(135deg,#FFE7D6,#FFD2B3);object-fit:cover;width:100%;display:block}
.sabq-adv .native small{display:block;color:var(--ink3);font-size:10px}
.sabq-adv .banner{min-height:40px;border-radius:8px;background:linear-gradient(90deg,#1E9BE6,#4CBCFD);color:#fff;display:flex;align-items:center;justify-content:space-between;gap:8px;padding:0 10px;background-size:cover;background-position:center}
.sabq-adv .banner span:first-child{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sabq-adv .banner.img{position:relative;min-height:56px;overflow:hidden}
.sabq-adv .banner.img::before{content:"";position:absolute;inset:0;background:linear-gradient(90deg,rgba(0,0,0,.05),rgba(0,0,0,.45))}
.sabq-adv .banner.img span{position:relative}
.sabq-adv .pk{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
@container (max-width:620px){.sabq-adv .pk{grid-template-columns:minmax(0,1fr)}}
.sabq-adv .place-one{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,1fr);gap:18px;align-items:center;background:#fff;border-radius:22px;padding:16px;box-shadow:0 1px 3px rgba(27,43,58,.06)}
@container (max-width:620px){.sabq-adv .place-one{grid-template-columns:minmax(0,1fr)}}
.sabq-adv .place-one .d{margin-top:6px;line-height:1.7}
.sabq-adv .buds{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin-top:10px}
.sabq-adv .bud{display:flex;flex-direction:column;gap:2px;background:#fff;border:2px solid #D7E3EE;border-radius:18px;padding:12px 14px;text-align:start;color:var(--ink);min-height:44px;cursor:pointer}
.sabq-adv .bud.on{border-color:var(--blue);box-shadow:0 6px 18px rgba(30,155,230,.16)}
.sabq-adv .bud .p{font-size:22px;font-weight:700;line-height:1.15}
.sabq-adv .bud .p small{font-size:13px;font-weight:500}
@container (max-width:460px){.sabq-adv .buds{gap:8px}.sabq-adv .bud{padding:10px}.sabq-adv .bud .p{font-size:18px}}
.sabq-adv .bud:focus-visible{outline:3px solid #9ED3F5;outline-offset:2px}
.sabq-adv .pkc{background:#fff;border-radius:22px;padding:16px 18px;box-shadow:0 1px 3px rgba(27,43,58,.06);border:2px solid transparent;text-align:start;color:var(--ink)}
.sabq-adv .pkc.on{border-color:var(--blue);box-shadow:0 6px 18px rgba(30,155,230,.18)}
.sabq-adv .pkc .p{font-size:28px;font-weight:700;line-height:1.1;margin:6px 0 2px}
.sabq-adv .pkc .p small{font-size:14px;font-weight:500;color:var(--ink2)}
.sabq-adv .ctas{display:flex;flex-wrap:wrap;gap:10px 16px;align-items:center}
.sabq-adv .ctas a.link{font-size:14px}
.sabq-adv .locked{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:18px;align-items:center;background:#fff;border-radius:22px;padding:18px 20px;box-shadow:0 1px 3px rgba(27,43,58,.06)}
.sabq-adv .locked .d{margin-top:4px;font-size:13.5px}
.sabq-adv .lockrows{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin-top:12px}
.sabq-adv .lockrow{background:var(--bg);border-radius:16px;padding:12px 14px}
.sabq-adv .lockrow i{display:block;height:20px;width:60%;border-radius:6px;margin-top:6px;background:linear-gradient(90deg,#E2E8EF 25%,#F1F4F8 50%,#E2E8EF 75%);background-size:200% 100%;animation:adv-shine 2.2s linear infinite}
.sabq-adv .lockrow i.s{height:10px;width:80%;margin-top:0}
@keyframes adv-shine{from{background-position:200% 0}to{background-position:-200% 0}}
@media(prefers-reduced-motion:reduce){.sabq-adv .lockrow i{animation:none}}
@container (max-width:620px){.sabq-adv .locked{grid-template-columns:minmax(0,1fr)}.sabq-adv .lockrows{grid-template-columns:minmax(0,1fr)}}
.sabq-adv .hi{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px}
.sabq-adv .pkc .vat{font-size:12px;color:var(--ink3)}
.sabq-adv .pkc ul{margin:10px 0 0;padding-inline-start:18px;font-size:13px;color:var(--ink2)}
.sabq-adv .pkc li{margin:3px 0}
.sabq-adv .gobar{display:flex;flex-wrap:wrap;gap:12px;align-items:center;justify-content:space-between;margin-top:14px;background:#fff;border-radius:20px;padding:12px 16px;box-shadow:0 1px 3px rgba(27,43,58,.06)}
.sabq-adv .gobar .d{font-size:13.5px}
.sabq-adv .steps3{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:0}
.sabq-adv .steps3 .item{border-top:0;border-inline-start:1px solid var(--line);flex-direction:column;align-items:flex-start;gap:4px}
.sabq-adv .steps3 .item:first-child{border-inline-start:0}
.sabq-adv .steps3 .n{width:28px;height:28px;border-radius:50%;background:var(--soft);color:var(--link);font-weight:700;display:grid;place-items:center;font-size:13px}
@container (max-width:620px){.sabq-adv .steps3{grid-template-columns:minmax(0,1fr)}.sabq-adv .steps3 .item{border-inline-start:0;border-top:1px solid var(--line)}.sabq-adv .steps3 .item:first-child{border-top:0}}
.sabq-adv .form{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,.9fr);gap:18px;align-items:start}
@container (max-width:760px){.sabq-adv .form{grid-template-columns:minmax(0,1fr)}}
.sabq-adv .step{background:#fff;border-radius:22px;padding:16px 18px;box-shadow:0 1px 3px rgba(27,43,58,.06);margin-bottom:10px}
.sabq-adv .step .n{width:24px;height:24px;border-radius:50%;background:var(--soft);color:var(--link);font-size:12px;font-weight:700;display:inline-grid;place-items:center;margin-left:8px}
.sabq-adv .step label,.sabq-adv .step .lbl{font-weight:600}
.sabq-adv .in{width:100%;margin-top:10px;border:1px solid #DCE4EC;border-radius:99px;padding:10px 16px;font-size:16px;background:#fff;color:var(--ink)}
.sabq-adv .in.ltr{direction:ltr;text-align:right}
.sabq-adv .in.area{border-radius:16px;resize:vertical;min-height:70px}
.sabq-adv .in[aria-invalid=true]{border-color:var(--red)}
.sabq-adv .chips{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}
.sabq-adv .chip{border:0;background:#fff;box-shadow:inset 0 0 0 1px #DCE4EC;border-radius:99px;padding:8px 14px;min-height:42px;color:var(--ink);display:inline-flex;align-items:center;gap:4px}
.sabq-adv .chip.on{background:var(--blue);color:#fff;box-shadow:0 4px 12px rgba(30,155,230,.3)}
.sabq-adv .filled{margin-top:10px;background:var(--zestBg);border-radius:16px;padding:10px 12px;font-size:13px;display:flex;gap:10px;align-items:flex-start}
.sabq-adv .filled img{width:34px;height:34px;flex:none}
.sabq-adv .typing span{display:inline-block;width:6px;height:6px;border-radius:50%;background:var(--zest);margin:0 1px;animation:sabqAdvPulse 1s infinite}
.sabq-adv .typing span:nth-child(2){animation-delay:.2s}.sabq-adv .typing span:nth-child(3){animation-delay:.4s}
.sabq-adv .preview{position:sticky;top:12px}
.sabq-adv .pv{background:#fff;border-radius:22px;box-shadow:0 1px 3px rgba(27,43,58,.06);padding:14px}
.sabq-adv .sum{display:flex;flex-wrap:wrap;gap:6px 16px;font-size:12.5px;color:var(--ink2);margin:12px 2px}
.sabq-adv .check{font-size:12.5px;color:var(--green);margin-top:8px}
.sabq-adv .check.warn{color:var(--amber)}
.sabq-adv .err{font-size:13px;color:var(--red);margin:10px 2px 0}
.sabq-adv .pay{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,.85fr);gap:18px;align-items:start}
@container (max-width:760px){.sabq-adv .pay{grid-template-columns:minmax(0,1fr)}}
.sabq-adv .methods{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}
.sabq-adv .method{border-radius:14px;padding:10px 14px;min-height:46px;background:#fff;box-shadow:inset 0 0 0 1px #DCE4EC;font-weight:600;color:var(--ink);display:inline-flex;align-items:center}
.sabq-adv .bankpay{display:flex;gap:14px;align-items:flex-start;margin-top:12px;background:linear-gradient(120deg,#E2F2FD,#EEF1FE);border-radius:18px;padding:16px}
.sabq-adv .bankpay .ic{width:44px;height:44px;border-radius:14px;background:#fff;display:grid;place-items:center;font-size:22px;flex:none}
.sabq-adv .bankpay b{display:block;margin-bottom:2px}
.sabq-adv .bankpay .d{display:block}
.sabq-adv .ordno{font-weight:700;direction:ltr;unicode-bidi:isolate;font-variant-numeric:tabular-nums}
.sabq-adv .inv-seg{display:flex;background:var(--bg,#F4F7FB);border-radius:99px;padding:4px;gap:4px;margin-top:10px}
.sabq-adv .inv-seg button{flex:1;border:0;background:none;border-radius:99px;padding:8px 10px;min-height:42px;color:var(--ink2,#55667A);font-size:14px}
.sabq-adv .inv-seg button.on{background:#fff;color:var(--ink);font-weight:600;box-shadow:0 1px 3px rgba(27,43,58,.12)}
.sabq-adv .inv-vat{position:relative}.sabq-adv .inv-vat .ok{position:absolute;left:16px;top:21px;color:#13734E;font-size:13px;font-weight:600}
.sabq-adv .inv-addr{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:0 8px}
@media (max-width:640px){.sabq-adv .inv-addr{grid-template-columns:repeat(2,minmax(0,1fr))}}
.sabq-adv .inv-files{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-top:12px}
@media (max-width:640px){.sabq-adv .inv-files{grid-template-columns:minmax(0,1fr)}}
.sabq-adv .inv-file{display:flex;gap:10px;align-items:center;border:1.5px dashed #B9D7EE;border-radius:18px;padding:12px;background:#F8FBFE}
.sabq-adv .inv-file.ok{border-style:solid;border-color:#BFE6D3;background:#E8F6EF}
.sabq-adv .inv-file .ic{width:38px;height:38px;border-radius:12px;background:#fff;display:grid;place-items:center;flex:none;color:#13734E;font-weight:700}
.sabq-adv .inv-file b{display:block;font-size:14px}.sabq-adv .inv-file small{display:block;color:var(--ink2,#55667A);font-size:12px;overflow-wrap:anywhere}
.sabq-adv .inv-file small.bad{color:var(--red,#B42318)}
.sabq-adv .inv-file label.btn{position:relative;flex:none;cursor:pointer;display:inline-flex;align-items:center}
.sabq-adv .inv-file label.btn input{position:absolute;inset:0;opacity:0;cursor:pointer;width:100%}
.sabq-adv .upl{display:block;border:1.5px dashed #B9D7EE;border-radius:18px;padding:16px;text-align:center;background:#F8FBFE;color:var(--link);font-weight:600;cursor:pointer;min-height:46px}
.sabq-adv .upl input{position:absolute;width:1px;height:1px;opacity:0}
.sabq-adv .upl.ok{border-style:solid;border-color:#BFE6D3;background:#E8F6EF;color:#13734E}
.sabq-adv .total{display:flex;justify-content:space-between;align-items:baseline;padding:14px 16px;border-top:1px solid var(--line)}
.sabq-adv .total b{font-size:26px}
.sabq-adv .small{font-size:12px;color:var(--ink3)}
.sabq-adv .note{font-size:12px;color:var(--ink3);margin:10px 4px 0}
.sabq-adv .back{background:none;border:0;color:var(--link);padding:0;margin:0 4px 12px;font-size:13px}
.sabq-adv .done{max-width:760px;margin:0 auto;text-align:center}
.sabq-adv .done .bot{justify-content:center;flex-direction:column;align-items:center}
.sabq-adv .done .bot img{width:120px;height:120px}
.sabq-adv .spark{position:relative;display:inline-block}
.sabq-adv .spark::before,.sabq-adv .spark::after{content:"✦";position:absolute;color:var(--zest);font-size:18px;animation:sabqAdvPop 1.6s ease-in-out infinite}
.sabq-adv .spark::before{top:4px;right:-14px}.sabq-adv .spark::after{bottom:16px;left:-16px;animation-delay:.6s}
.sabq-adv .tl{text-align:start;margin-top:18px}
.sabq-adv .tl .item{align-items:flex-start}
.sabq-adv .dot{width:28px;height:28px;border-radius:50%;display:grid;place-items:center;flex:none;font-size:13px;font-weight:700}
.sabq-adv .dot.ok{background:var(--greenBg);color:var(--green)}
.sabq-adv .dot.now{background:var(--soft);color:var(--link);animation:sabqAdvPulse 2s infinite}
.sabq-adv .dot.wait{background:var(--line);color:var(--ink3)}
.sabq-adv .dot.no{background:var(--redBg);color:var(--red)}
.sabq-adv .hp{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);clip-path:inset(50%);white-space:nowrap}
.sabq-adv .auth{max-width:460px;margin:10px auto 0}
.sabq-adv .auth .bot{justify-content:center;margin-bottom:8px}
.sabq-adv .card{background:#fff;border-radius:22px;box-shadow:0 1px 3px rgba(27,43,58,.06);padding:20px}
.sabq-adv .codein{display:flex;gap:8px;justify-content:center;direction:ltr;margin:14px 0 4px}
.sabq-adv .codein input{width:46px;height:54px;border-radius:14px;border:1px solid #DCE4EC;text-align:center;font-size:22px;font-weight:700;background:#fff;color:var(--ink);padding:0}
.sabq-adv .codein input:focus{outline:0;border:2px solid var(--blue)}
.sabq-adv .link{color:var(--link);font-size:13px;background:none;border:0;padding:6px 0;min-height:36px}
.sabq-adv .center{text-align:center}
.sabq-adv .kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}
@container (max-width:760px){.sabq-adv .kpis{grid-template-columns:repeat(2,minmax(0,1fr))}}
.sabq-adv .kpi{background:#fff;border-radius:18px;padding:12px 14px;box-shadow:0 1px 3px rgba(27,43,58,.06)}
.sabq-adv .kpi b{display:block;font-size:22px;line-height:1.2}
.sabq-adv .kpi .d{font-size:12px}
.sabq-adv .ad{background:#fff;border-radius:22px;box-shadow:0 1px 3px rgba(27,43,58,.06);padding:14px;display:grid;grid-template-columns:110px minmax(0,1fr);gap:14px;margin-bottom:10px}
@container (max-width:620px){.sabq-adv .ad{grid-template-columns:72px minmax(0,1fr)}}
.sabq-adv .ad .ph{aspect-ratio:1;border-radius:14px;background:linear-gradient(135deg,#FFE7D6,#FFD2B3);width:100%;object-fit:cover;display:block}
.sabq-adv .bar{height:8px;border-radius:99px;background:var(--line);overflow:hidden;margin:8px 0 4px}
.sabq-adv .bar i{display:block;height:100%;background:var(--blue);border-radius:99px}
.sabq-adv .acts{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}
.sabq-adv .acts .btn{min-height:40px;padding:0 14px;font-size:13.5px}
.sabq-adv .adstats{display:flex;flex-wrap:wrap;gap:6px 14px;margin-top:6px;font-size:13px;color:var(--ink2)}
.sabq-adv .adstats b{color:var(--ink);font-weight:600}
.sabq-adv .spark7{max-width:240px;display:flex;align-items:flex-end;gap:4px;height:46px;margin-top:6px}
.sabq-adv .spark7 i{flex:1;background:var(--soft);border-radius:4px 4px 0 0;min-height:3px}
.sabq-adv .spark7 i.t{background:var(--blue)}
.sabq-adv .seg{display:inline-flex;flex-wrap:wrap;background:#fff;border-radius:22px;padding:4px;box-shadow:0 1px 3px rgba(27,43,58,.06);gap:4px;margin:18px 0 10px}
.sabq-adv .seg button,.sabq-adv .seg a{border:0;background:none;border-radius:99px;padding:6px 14px;min-height:38px;color:var(--ink);display:inline-flex;align-items:center}
.sabq-adv .seg button.on,.sabq-adv .seg a.on{background:var(--blue);color:#fff}
.sabq-adv .hello{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:16px;align-items:center;background:linear-gradient(120deg,#E2F2FD,#EEF1FE);border:1px solid #fff;border-radius:26px;padding:20px 24px;margin-bottom:14px}
@container (max-width:620px){.sabq-adv .hello{grid-template-columns:minmax(0,1fr);padding:16px}.sabq-adv .hello .bot{order:-1}}
.sabq-adv .hello .bot img{width:84px;height:84px}
.sabq-adv .rej{background:var(--amberBg);border-radius:14px;padding:8px 12px;font-size:12.5px;color:var(--amber);margin-top:8px}
.sabq-adv .muted{background:var(--line);color:var(--ink2)}
.sabq-adv .empty{text-align:center;padding:30px 16px}
.sabq-adv .empty .bot{justify-content:center}
.sabq-adv .rcpt{max-width:720px;margin:0 auto;background:#fff;border-radius:22px;padding:28px;box-shadow:0 1px 3px rgba(27,43,58,.06)}
.sabq-adv .rcpt table{width:100%;border-collapse:collapse;margin-top:14px;font-size:14px}
.sabq-adv .rcpt td{padding:10px 4px;border-top:1px solid var(--line)}
.sabq-adv .rcpt td:last-child{text-align:left}
@media print{.sabq-adv{background:#fff}.sabq-adv .site,.sabq-adv .noprint{display:none}.sabq-adv .rcpt{box-shadow:none;padding:0}}
@media(prefers-reduced-motion:reduce){.sabq-adv .bot img,.sabq-adv .typing span,.sabq-adv .slot.pulse,.sabq-adv .spark::before,.sabq-adv .spark::after,.sabq-adv .dot.now{animation:none}}
`;

export function AdvertiseShell({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="sabq-adv" dir="rtl" lang="ar">
      <style dangerouslySetInnerHTML={{ __html: ADVERTISE_CSS }} />
      <header className="site">
        <Link href="/" aria-label="سبق، الصفحة الرئيسية">
          <img src={logoImage} alt="سبق" width={92} height={30} />
        </Link>
        <span className="lk">{right}</span>
      </header>
      <main className="scr">{children}</main>
    </div>
  );
}

export function LafetBubble({ children, size = 96 }: { children: ReactNode; size?: number }) {
  return (
    <div className="bot">
      <div className="bubble" role="status" aria-live="polite">
        {children}
      </div>
      <img src={LAFET_IMG} alt={SABQ_ADS_BOT.name} width={size} height={size} />
    </div>
  );
}

/** صفحة سبق المصغرة مع مكان الإعلان. */
export function MiniPage({
  placement,
  title,
  imageUrl,
  advertiser,
  cta,
  pulse = false,
}: {
  placement: SabqAdPlacement;
  title: string;
  imageUrl?: string | null;
  advertiser?: string | null;
  cta?: string;
  pulse?: boolean;
}) {
  const label = advertiser ? `محتوى مدفوع · ${advertiser}` : "محتوى مدفوع";
  const native = (
    <div className="native">
      {imageUrl ? <img className="ph" src={imageUrl} alt="" /> : <div className="ph" />}
      <div>
        <small>{label}</small>
        {title}
      </div>
    </div>
  );
  const slot = (content: ReactNode) => <div className={`slot${pulse ? " pulse" : ""}`}>{content}</div>;
  return (
    <div className="mini" aria-hidden="true">
      <div className="hd">سبق</div>
      {placement === "home_top" &&
        slot(
          <div className={`banner${imageUrl ? " img" : ""}`} style={imageUrl ? { backgroundImage: `url("${imageUrl.replace(/"/g, "%22")}")` } : undefined}>
            <span>{title}</span>
            <span>{cta || "اكتشف"}</span>
          </div>,
        )}
      <div className="ln" />
      <div className="ln s" />
      {placement === "home_feed" && slot(native)}
      <div className="ln" />
      {placement !== "home_feed" && <div className="ln s" />}
      {placement === "article_bottom" && <div className="ln" />}
      {placement === "article_bottom" && slot(native)}
    </div>
  );
}

export const fmtSar = (halalas: number) => {
  const v = halalas / 100;
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(v);
};
