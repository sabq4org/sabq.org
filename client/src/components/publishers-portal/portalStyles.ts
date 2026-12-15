/**
 * لغة بوابة الناشرين الجديدة (تصور 2026-12-15، الوجهان: المسؤول والوكالة).
 * فاتحة فقط، أزرق سبق للفعل، أسطح بيضاء على #F4F7FB، IBM Plex Sans Arabic، أرقام لاتينية.
 * كل الأسماء تبدأ بـ pp- وتعمل داخل الجذر .pp فقط حتى لا تتعارض مع بقية اللوحة.
 */
export const PORTAL_CSS = `
.pp{--pp-bg:#F4F7FB;--pp-s:#fff;--pp-ink:#1B2B3A;--pp-ink2:#55667A;--pp-ink3:#7A8899;--pp-blue:#1E9BE6;--pp-link:#0B6FA8;--pp-soft:#E6F4FD;--pp-hair:#EEF2F6;
--pp-g:#13734E;--pp-gs:#E8F6EF;--pp-a:#946000;--pp-as:#FFF6E5;--pp-r:#BF3038;--pp-rs:#FDECEC;--pp-v:#5B4BC4;--pp-vs:#EFEDFC;
--pp-sh:0 1px 2px rgba(27,43,58,.04),0 8px 24px rgba(27,43,58,.06);
color-scheme:light;color:var(--pp-ink);font-family:"IBM Plex Sans Arabic",system-ui,sans-serif;font-size:15px;line-height:1.6;position:relative}
.pp *{box-sizing:border-box}
.pp button{font:inherit;cursor:pointer}
.pp :focus-visible{outline:2px solid var(--pp-blue);outline-offset:2px}
.pp .pp-num{font-variant-numeric:tabular-nums;direction:ltr;unicode-bidi:isolate;display:inline-block}
.pp svg.pp-i{width:18px;height:18px;flex:none}
.pp-page{position:relative;padding:4px 0 40px}
.pp-crumb{font-size:13px;color:var(--pp-ink3);display:flex;gap:6px;align-items:center;flex-wrap:wrap}
.pp-top{display:flex;flex-wrap:wrap;align-items:flex-end;justify-content:space-between;gap:12px;margin:4px 0 18px}
.pp h1.pp-h1{font-size:28px;line-height:1.25;margin:0;font-weight:700;color:var(--pp-ink)}
.pp-sub{color:var(--pp-ink2);font-size:14px;margin:2px 0 0}
.pp-btn{display:inline-flex;align-items:center;justify-content:center;gap:7px;border:0;border-radius:999px;padding:0 18px;height:42px;font-size:14px;font-weight:600;white-space:nowrap;text-decoration:none;transition:filter .2s,transform .2s}
.pp-btn:hover{filter:brightness(.98)}
.pp-btn:disabled{opacity:.5;cursor:default}
.pp-btn.p{background:var(--pp-blue);color:#fff;box-shadow:0 6px 16px rgba(30,155,230,.28)}
.pp-btn.s{background:#fff;color:var(--pp-link);box-shadow:var(--pp-sh)}
.pp-btn.sb{background:var(--pp-soft);color:var(--pp-link)}
.pp-btn.sm{height:34px;padding:0 13px;font-size:13px}
.pp-btn.t{background:none;color:var(--pp-r);padding:0 10px}
.pp-btn.ic{width:34px;padding:0}
.pp-tabs{display:flex;gap:4px;background:#fff;border-radius:999px;padding:5px;box-shadow:var(--pp-sh);margin-bottom:18px;overflow-x:auto;scrollbar-width:none;width:max-content;max-width:100%}
.pp-tabs::-webkit-scrollbar{display:none}
.pp-tabs a,.pp-tabs button{flex:none;display:flex;align-items:center;gap:7px;border:0;background:none;border-radius:999px;padding:8px 16px;font-size:14px;font-weight:600;color:var(--pp-ink2);white-space:nowrap;min-height:42px;text-decoration:none}
.pp-tabs a:hover,.pp-tabs button:hover{color:var(--pp-ink)}
.pp-tabs .on{background:var(--pp-blue);color:#fff!important;box-shadow:0 4px 12px rgba(30,155,230,.3)}
.pp-tabs em{font-style:normal;font-size:12px;background:var(--pp-as);color:var(--pp-a);border-radius:999px;padding:0 7px}
.pp-tabs .on em{background:rgba(255,255,255,.25);color:#fff}
.pp-seg{display:inline-flex;background:#fff;border-radius:999px;padding:4px;gap:2px;flex-wrap:nowrap;overflow-x:auto;scrollbar-width:none;max-width:100%}
.pp-seg button{flex:none;border:0;background:none;border-radius:999px;padding:6px 13px;font-size:13px;font-weight:600;color:var(--pp-ink2);min-height:34px;white-space:nowrap}
.pp-seg button.on{background:var(--pp-blue);color:#fff;box-shadow:0 4px 12px rgba(30,155,230,.3)}
.pp-tag{display:inline-flex;align-items:center;gap:5px;font-size:12px;font-weight:600;border-radius:999px;padding:2px 10px;white-space:nowrap;line-height:1.6}
.t-b{background:var(--pp-soft);color:var(--pp-link)}.t-g{background:var(--pp-gs);color:var(--pp-g)}.t-a{background:var(--pp-as);color:var(--pp-a)}.t-r{background:var(--pp-rs);color:var(--pp-r)}.t-n{background:#EEF2F6;color:var(--pp-ink2)}.t-v{background:var(--pp-vs);color:var(--pp-v)}
.pp-hero{display:grid;grid-template-columns:132px minmax(0,1fr) auto;gap:20px;align-items:center;padding:22px 24px;border-radius:26px;background:linear-gradient(135deg,#E2F2FD,#EEF1FE);border:1px solid #fff;box-shadow:var(--pp-sh);margin-bottom:18px;position:relative}
.pp-hero.compact{grid-template-columns:92px minmax(0,1fr) auto;padding:16px 20px}
.pp-dock{height:120px;position:relative}
.pp-hero.compact .pp-dock{height:84px}
.pp-eyebrow{font-size:13px;color:var(--pp-ink2);display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.pp-big{display:flex;align-items:baseline;gap:10px;flex-wrap:wrap;margin:2px 0}
.pp-big strong{font-size:44px;line-height:1.05;font-weight:700}
.pp-hero.compact .pp-big strong{font-size:30px}
.pp-big>span{font-size:16px;color:var(--pp-ink2);font-weight:500}
.pp-say{font-size:15px;color:var(--pp-ink);margin:4px 0 0;max-width:62ch}
.pp-say b{font-weight:600}
.pp-aside{background:rgba(255,255,255,.72);border-radius:20px;padding:14px 16px;min-width:230px;display:flex;flex-direction:column;gap:10px}
.pp-aside .r{display:flex;justify-content:space-between;gap:12px;font-size:13px;color:var(--pp-ink2)}
.pp-aside .r b{color:var(--pp-ink);font-weight:600}
.pp-health{display:flex;height:12px;border-radius:999px;overflow:hidden;gap:3px;margin:12px 0 8px}
.pp-health button{border:0;padding:0;height:100%;min-width:6px;transition:filter .2s,opacity .2s}
.pp-health button:hover{filter:brightness(1.07)}
.pp-health button.dim{opacity:.3}
.pp-legend{display:flex;flex-wrap:wrap;gap:6px 14px;font-size:13px;color:var(--pp-ink2)}
.pp-legend button,.pp-legend span{border:0;background:none;padding:2px 0;display:flex;align-items:center;gap:6px;color:inherit;font-size:13px}
.pp-legend i{width:9px;height:9px;border-radius:50%;display:inline-block}
.pp-legend button.on{color:var(--pp-ink);font-weight:700}
.pp-pulse{width:8px;height:8px;border-radius:50%;background:#22B07D;box-shadow:0 0 0 0 rgba(34,176,125,.5);animation:pp-pl 2s infinite;flex:none}
@keyframes pp-pl{70%{box-shadow:0 0 0 8px rgba(34,176,125,0)}100%{box-shadow:0 0 0 0 rgba(34,176,125,0)}}
.pp-bot{position:absolute;z-index:40;width:110px;height:110px;transition:left .9s cubic-bezier(.45,.05,.25,1),top .9s cubic-bezier(.45,.05,.25,1),width .5s,height .5s;pointer-events:none}
.pp-bot-b{position:absolute;inset:0;pointer-events:auto;background:none;border:0;padding:0;transform-origin:50% 100%;animation:pp-bob 3.2s ease-in-out infinite}
.pp-bot-b img{width:100%;height:100%;object-fit:contain;filter:drop-shadow(0 8px 10px rgba(30,90,150,.2));user-select:none;-webkit-user-drag:none}
.pp-bot-sh{position:absolute;bottom:-5px;left:22%;right:22%;height:8px;border-radius:50%;background:rgba(30,70,120,.14);animation:pp-shad 3.2s ease-in-out infinite}
@keyframes pp-bob{0%,100%{transform:translateY(0) rotate(-2deg)}50%{transform:translateY(-7px) rotate(2deg)}}
@keyframes pp-shad{0%,100%{transform:scaleX(1);opacity:1}50%{transform:scaleX(.82);opacity:.7}}
.pp-bot.walk .pp-bot-b{animation:pp-walk .32s ease-in-out infinite}
@keyframes pp-walk{0%,100%{transform:translateY(0) rotate(-6deg)}50%{transform:translateY(-9px) rotate(6deg)}}
.pp-bot.joy .pp-bot-b{animation:pp-joy .55s ease-in-out 3}
@keyframes pp-joy{0%,100%{transform:translateY(0) scale(1)}40%{transform:translateY(-22px) scale(1.06,.96)}70%{transform:translateY(0) scale(1.08,.92)}}
.pp-bot.drop .pp-bot-b{animation:pp-drop .8s cubic-bezier(.3,1.5,.5,1)}
@keyframes pp-drop{0%{transform:translateY(-60px) scale(.6);opacity:0}100%{transform:none;opacity:1}}
.pp-bot.look .pp-bot-b{animation:pp-look 1.4s ease-in-out infinite}
@keyframes pp-look{0%,100%{transform:rotate(0)}30%{transform:rotate(-9deg) translateX(3px)}70%{transform:rotate(7deg) translateX(-3px)}}
.pp-bub{position:absolute;z-index:41;max-width:330px;background:var(--pp-blue);color:#fff;border-radius:18px;padding:11px 14px 12px;font-size:14px;line-height:1.65;box-shadow:0 12px 28px rgba(30,155,230,.28);opacity:0;transform:translateY(6px) scale(.97);transition:opacity .35s,transform .35s;pointer-events:none;text-align:right}
.pp-bub.show{opacity:1;transform:none;pointer-events:auto}
.pp-bub .nm{display:block;font-size:12px;font-weight:700;opacity:.85;margin-bottom:2px}
.pp-bub .acts{display:flex;gap:6px;margin-top:9px;flex-wrap:wrap}
.pp-bub .acts button{border:0;border-radius:999px;padding:5px 13px;font-size:13px;font-weight:600;background:#fff;color:var(--pp-link);min-height:32px}
.pp-bub .acts button.g{background:rgba(255,255,255,.2);color:#fff}
.pp-bub::after{content:"";position:absolute;width:14px;height:14px;background:inherit;transform:rotate(45deg);border-radius:3px}
.pp-bub.l::after{top:22px;left:-5px}.pp-bub.u::after{bottom:-5px;left:40px}.pp-bub.d::after{top:-5px;right:34px}.pp-bub.dl::after{right:auto;left:40px}.pp-bub.r::after{top:22px;right:-5px}
.pp .lit{background:var(--pp-soft)!important;transition:background .4s}
.pp-grid2{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);gap:18px;margin-bottom:18px}
.pp-sec{display:flex;align-items:center;justify-content:space-between;gap:10px;margin:6px 4px 10px;flex-wrap:wrap}
.pp-sec h3{margin:0;font-size:17px;font-weight:700;display:flex;align-items:center;gap:8px;color:var(--pp-ink)}
.pp-sec small{color:var(--pp-ink3);font-size:13px}
.pp-grp{background:#fff;border-radius:22px;box-shadow:var(--pp-sh);overflow:hidden;margin-bottom:18px}
.pp-row{display:flex;align-items:center;gap:14px;padding:14px 18px;position:relative;color:inherit;text-decoration:none}
.pp-row+.pp-row{border-top:1px solid var(--pp-hair)}
a.pp-row,.pp-row.btn{cursor:pointer;transition:background .2s}
a.pp-row:hover,.pp-row.btn:hover{background:#FAFCFE}
.pp-ico{width:38px;height:38px;border-radius:12px;display:grid;place-items:center;flex:none}
.pp-ico svg{width:18px;height:18px}
.c-b{background:var(--pp-soft);color:var(--pp-link)}.c-g{background:var(--pp-gs);color:var(--pp-g)}.c-a{background:var(--pp-as);color:var(--pp-a)}.c-r{background:var(--pp-rs);color:var(--pp-r)}.c-v{background:var(--pp-vs);color:var(--pp-v)}.c-n{background:#EEF2F6;color:var(--pp-ink2)}
.pp-tx{flex:1;line-height:1.45;min-width:0}
.pp-tx>b{display:block;font-weight:600;font-size:15px}
.pp-tx>small{display:block;color:var(--pp-ink3);font-size:13px}
.pp-meta{display:flex;flex-wrap:wrap;gap:4px 12px;font-size:12.5px;color:var(--pp-ink3);margin-top:3px;align-items:center}
.pp-end{display:flex;align-items:center;gap:10px;flex:none}
.pp-card{background:#fff;border-radius:18px;box-shadow:var(--pp-sh);padding:15px 16px;display:flex;gap:12px;align-items:flex-start}
.pp-cards{display:flex;flex-direction:column;gap:10px}
.pp-age{font-size:12px;font-weight:700;border-radius:999px;padding:1px 9px}
.pp-bar{height:6px;border-radius:999px;background:var(--pp-hair);overflow:hidden;position:relative}
.pp-bar>i{position:absolute;inset:0 0 0 auto;background:var(--pp-blue);border-radius:999px}
.pp-spark{width:84px;height:26px;flex:none}
.pp-empty{padding:26px;text-align:center;color:var(--pp-ink3);font-size:14px}
.pp-chips{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
.pp-chip{border:0;background:#fff;box-shadow:var(--pp-sh);border-radius:999px;padding:6px 14px;font-size:13px;font-weight:600;color:var(--pp-ink2);min-height:36px;display:inline-flex;gap:6px;align-items:center;white-space:nowrap}
.pp-chip.on{background:var(--pp-blue);color:#fff;box-shadow:0 4px 12px rgba(30,155,230,.3)}
.pp-chip em{font-style:normal;opacity:.75}
.pp-search{display:flex;align-items:center;gap:8px;background:#fff;border-radius:999px;padding:0 14px;height:42px;box-shadow:var(--pp-sh);width:min(300px,100%);color:var(--pp-ink3)}
.pp-search input{border:0;outline:0;background:none;width:100%;font-size:14px;color:var(--pp-ink)}
.pp-tools{display:flex;gap:10px;justify-content:space-between;flex-wrap:wrap;align-items:center;margin-bottom:12px}
.pp-thumb{width:76px;height:56px;border-radius:12px;object-fit:cover;flex:none;background:var(--pp-hair)}
.pp-logo{width:46px;height:46px;border-radius:14px;display:grid;place-items:center;font-weight:700;font-size:15px;flex:none;overflow:hidden}
.pp-logo img{width:100%;height:100%;object-fit:contain;background:#fff;padding:3px}
.pp-foot{font-size:12.5px;color:var(--pp-ink3);padding:12px 18px;border-top:1px solid var(--pp-hair);display:flex;gap:8px;align-items:flex-start}
.pp-split{display:grid;grid-template-columns:minmax(0,.9fr) minmax(0,1.25fr);gap:18px;align-items:start}
.pp-q{border:0;background:#fff;width:100%;text-align:right;display:flex;gap:12px;padding:13px 14px;border-radius:18px;box-shadow:var(--pp-sh);align-items:flex-start;transition:background .2s,transform .3s,opacity .3s;color:inherit}
.pp-q.on{background:var(--pp-soft)}
.pp-pv{background:#fff;border-radius:22px;box-shadow:var(--pp-sh);overflow:hidden;position:relative}
.pp-pv .img{height:220px;background-size:cover;background-position:center;background-color:var(--pp-hair)}
.pp-pv .body{padding:18px 20px}
.pp-pv h4{font-size:21px;line-height:1.45;margin:6px 0 8px;font-weight:700}
.pp-pv .ex{color:var(--pp-ink2);margin:0 0 10px;font-size:14.5px}
.pp-checks{display:flex;flex-direction:column;gap:2px;background:var(--pp-bg);border-radius:16px;padding:6px;margin:12px 0}
.pp-checks>div{display:flex;gap:10px;align-items:center;font-size:13.5px;padding:7px 10px;border-radius:12px}
.pp-checks>div i{width:8px;height:8px;border-radius:50%;flex:none}
.pp-actbar{display:flex;gap:8px;flex-wrap:wrap;align-items:center;padding:14px 20px;border-top:1px solid var(--pp-hair);background:#FBFCFE}
.pp-note{margin:0 20px 14px;background:var(--pp-bg);border-radius:16px;padding:12px}
.pp-note textarea,.pp-field{width:100%;border:0;background:#fff;border-radius:12px;padding:10px 12px;min-height:72px;resize:vertical;font-size:14px;box-shadow:inset 0 0 0 1px var(--pp-hair);color:var(--pp-ink);font-family:inherit}
.pp-bars{display:flex;align-items:flex-end;gap:12px;height:170px;padding:16px 18px 8px}
.pp-bars .b{flex:1;display:flex;flex-direction:column;align-items:center;gap:6px;height:100%;justify-content:flex-end;min-width:0}
.pp-bars .b i{width:100%;max-width:42px;border-radius:10px 10px 4px 4px;background:#CFE8FA;transition:height .6s cubic-bezier(.2,.8,.2,1);min-height:3px}
.pp-bars .b.on i{background:var(--pp-blue)}
.pp-bars .b small{font-size:12px;color:var(--pp-ink3);white-space:nowrap}
.pp-bars .b b{font-size:12px;font-weight:600;color:var(--pp-ink2)}
/* لوحة الوكالة: «موادكم الآن» و«القراءات حسب الشهر» (12-15) */
.pp-now-row{align-items:stretch;grid-template-columns:minmax(0,1fr) minmax(0,1fr)}
.pp-now-row>.pp-grp{margin:0;display:flex;flex-direction:column;padding:18px 20px}
.pp-now-hd{display:flex;align-items:baseline;justify-content:space-between;gap:10px;margin-bottom:12px}
.pp .pp-now-hd h3{margin:0;font-size:17px;font-weight:700;color:var(--pp-ink)}
.pp-now-hd small{color:var(--pp-ink3);font-size:13px}
.pp-ns{display:flex;align-items:center;gap:12px;border-radius:16px;background:#F8FAFC;padding:12px 14px}
.pp-ns+.pp-ns,.pp-ns-list+.pp-ns{margin-top:10px}
.pp-ns-ic{width:38px;height:38px;border-radius:12px;display:grid;place-items:center;flex:none}
.pp-ns-ic.ok{background:#E5F6EE;color:var(--pp-g)}.pp-ns-ic.wait{background:var(--pp-soft);color:var(--pp-link)}.pp-ns-ic.act{background:#FDF3E1;color:var(--pp-a)}
.pp-ns .pp-tx b{font-size:14.5px}
.pp .pp-ns-n{font-size:20px;font-weight:700;min-width:34px;text-align:center;color:#B9C5D1}
.pp .pp-ns-n.act{color:var(--pp-a)}.pp .pp-ns-n.wait{color:var(--pp-link)}
.pp-ns-list{padding:4px 4px 0}
.pp-ns-it{display:flex;align-items:center;gap:12px;padding:10px 4px;border-bottom:1px solid var(--pp-hair)}
.pp-ns-it:last-child{border-bottom:0}
.pp-ns-it .pp-tx b{font-size:14px;font-weight:500}
.pp-calm{margin-top:auto;padding-top:14px;display:flex;align-items:center;gap:10px;font-size:13px;color:var(--pp-ink3)}
.pp-calm img{width:44px;height:44px;object-fit:contain;flex:none}
.pp .pp-calm a{color:var(--pp-link);font-weight:600;text-decoration:none;margin-inline-start:auto;white-space:nowrap}
.pp-reads-sum{display:flex;align-items:flex-end;gap:16px;flex-wrap:wrap;margin-bottom:14px}
.pp-reads-sum .big{display:flex;align-items:baseline;gap:8px}
.pp .pp-reads-sum .big b{font-size:34px;font-weight:700;line-height:1;color:var(--pp-ink)}
.pp-reads-sum .big small{font-size:14px;color:var(--pp-ink3)}
.pp-reads-sum .chips{display:flex;gap:8px;flex-wrap:wrap}
.pp-reads-sum .chips span{background:#F4F8FB;border-radius:12px;padding:6px 12px;font-size:12.5px;color:var(--pp-ink2);display:inline-flex;gap:5px;align-items:baseline}
.pp .pp-reads-sum .chips b{color:var(--pp-ink);font-weight:700}
.pp-reads-sum .chips .up,.pp .pp-reads-sum .chips .up b{color:var(--pp-g)}
.pp-reads-sum .chips .down,.pp .pp-reads-sum .chips .down b{color:var(--pp-r)}
.pp-reads-bars{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:10px;align-items:end;flex:1;min-height:150px;padding-top:8px;border-top:1px dashed #E3E9EF}
.pp-reads-bars .b{display:flex;flex-direction:column;align-items:center;justify-content:flex-end;height:100%;gap:6px;min-width:0}
.pp-reads-bars .b i{display:block;width:100%;max-width:46px;border-radius:10px 10px 4px 4px;background:#BFE1F7;transition:height .6s cubic-bezier(.2,.8,.2,1)}
.pp-reads-bars .b.on i{background:var(--pp-blue)}
.pp-reads-bars .b.none i{height:6px;background:repeating-linear-gradient(90deg,#E3E9EF 0 6px,transparent 6px 10px)}
.pp .pp-reads-bars .b b{font-size:12.5px;font-weight:700;color:var(--pp-ink)}
.pp .pp-reads-bars .b.none b{color:#B9C5D1;font-weight:500}
.pp-reads-bars .b small{font-size:12px;color:var(--pp-ink3);white-space:nowrap}
.pp-reads-bars .b.on small{color:var(--pp-link);font-weight:600}
.pp-reads-note{font-size:12px;color:var(--pp-ink3);margin-top:10px}
.pp-donut{width:86px;height:86px;border-radius:50%;display:grid;place-items:center;flex:none}
.pp .pp-donut span{width:66px;height:66px;border-radius:50%;background:#fff;display:grid;place-items:center;font-weight:700;font-size:18px}
.pp-steps{display:grid;grid-template-columns:repeat(5,1fr);gap:8px;margin:14px 0 4px}
.pp-st{display:flex;flex-direction:column;gap:2px;padding:12px 14px;border-radius:16px;background:var(--pp-bg);font-size:13px;color:var(--pp-ink3);position:relative}
.pp-st b{color:var(--pp-ink2);font-size:14px}
.pp-st.done{background:var(--pp-gs)}.pp-st.done b{color:var(--pp-g)}
.pp-st.now{background:var(--pp-blue);color:#e9f6ff;box-shadow:0 6px 16px rgba(30,155,230,.3)}.pp-st.now b{color:#fff}
.pp-paper{background:#fff;border-radius:18px;box-shadow:0 18px 50px rgba(27,43,58,.1);padding:28px 30px;max-width:820px;margin:0 auto}
.pp-paper header{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:1px solid var(--pp-hair);padding-bottom:14px;margin-bottom:16px;gap:12px}
.pp-kpis{display:grid;grid-template-columns:repeat(4,1fr);border-radius:16px;background:var(--pp-bg);margin-bottom:18px}
.pp-kpis div{padding:12px 14px}
.pp-kpis div+div{box-shadow:inset -1px 0 0 #E3EAF1}
.pp-kpis b{display:block;font-size:22px}
.pp-kpis small{color:var(--pp-ink3);font-size:12px}
.pp-months{display:flex;gap:8px;overflow-x:auto;scrollbar-width:none;padding:4px 2px 8px}
.pp-months::-webkit-scrollbar{display:none}
.pp-mo{border:0;background:#fff;box-shadow:var(--pp-sh);border-radius:18px;padding:10px 16px;min-width:94px;text-align:center;flex:none;color:var(--pp-ink)}
.pp-mo b{display:block;font-size:15px}.pp-mo small{font-size:12px;color:var(--pp-ink3)}
.pp-mo.on{background:var(--pp-blue);color:#fff}.pp-mo.on small{color:#e3f3ff}
.pp-guide{display:grid;grid-template-columns:240px minmax(0,1fr);gap:18px}
.pp-toc{display:flex;flex-direction:column;gap:2px;background:#fff;border-radius:22px;box-shadow:var(--pp-sh);padding:8px;align-self:start}
.pp-toc button{border:0;background:none;text-align:right;border-radius:14px;padding:10px 12px;font-size:14px;color:var(--pp-ink2);display:flex;gap:9px;align-items:center;min-height:44px;white-space:nowrap}
.pp-toc button.on{background:var(--pp-soft);color:var(--pp-link);font-weight:600}
.pp-journey{display:flex;align-items:stretch;margin:14px 0 18px;flex-wrap:wrap}
.pp-journey>div{flex:1;min-width:110px;text-align:center;padding:12px 8px;position:relative;font-size:13px;color:var(--pp-ink2)}
.pp-journey>div b{display:block;font-size:14px;color:var(--pp-ink)}
.pp-journey .dot{width:34px;height:34px;border-radius:50%;margin:0 auto 6px;display:grid;place-items:center;background:var(--pp-soft);color:var(--pp-link)}
.pp-journey>div:not(:last-child)::after{content:"";position:absolute;top:28px;left:-12%;width:24%;height:2px;background:#CFE8FA}
.pp-dodont{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.pp-dodont>div{border-radius:18px;padding:14px 16px;font-size:14px}
.pp-dodont ul{margin:6px 0 0;padding-inline-start:18px;color:var(--pp-ink2)}
.pp-tw{background:var(--pp-bg);border-radius:16px;padding:12px 14px;font-size:14px;line-height:1.7;flex:1;min-width:0;white-space:pre-wrap;word-break:break-word}
.pp-tw .x{display:flex;align-items:center;gap:8px;font-size:12.5px;color:var(--pp-ink3);margin-bottom:4px}
.pp-days{display:flex;gap:4px;margin-top:8px;flex-wrap:wrap}
.pp-days i{width:10px;height:10px;border-radius:3px;background:var(--pp-hair)}
.pp-days i.on{background:var(--pp-blue)}
.pp-cnt{font-size:12px;font-weight:700;color:var(--pp-a);background:var(--pp-as);border-radius:999px;padding:1px 9px;white-space:nowrap}
.pp-prose{font-size:15px;line-height:1.85;color:var(--pp-ink)}
.pp-prose h2,.pp-prose h3{font-size:18px;margin:18px 0 6px}
.pp-prose p{margin:0 0 10px;color:var(--pp-ink2)}
.pp-prose ul,.pp-prose ol{padding-inline-start:20px;color:var(--pp-ink2)}
/* هيكل بوابة الوكالة */
.pp-shell{display:grid;grid-template-columns:268px minmax(0,1fr);min-height:100vh;background:var(--pp-bg)}
.pp-side{background:#fff;padding:22px 16px;display:flex;flex-direction:column;gap:18px;box-shadow:-1px 0 0 var(--pp-hair);position:sticky;top:0;height:100vh;overflow-y:auto}
.pp-agency{display:flex;gap:12px;align-items:center}
.pp-agency b{display:block;font-size:15px;line-height:1.35}
.pp-mini{background:linear-gradient(135deg,#E2F2FD,#EEF1FE);border-radius:18px;padding:14px;display:flex;gap:12px;align-items:center}
.pp-ring{--p:57;width:50px;height:50px;border-radius:50%;background:conic-gradient(var(--pp-blue) calc(var(--p)*1%),rgba(30,155,230,.15) 0);display:grid;place-items:center;flex:none}
.pp .pp-ring span{width:40px;height:40px;border-radius:50%;background:#fff;display:grid;place-items:center;font-size:13px;font-weight:700}
.pp-mini small{display:block;font-size:12px;color:var(--pp-ink2)}
.pp-nav{display:flex;flex-direction:column;gap:2px}
.pp-nav small.h{font-size:12px;color:var(--pp-ink3);padding:0 10px 6px}
.pp-nav a{display:flex;align-items:center;gap:10px;border-radius:14px;padding:10px 12px;font-size:14px;font-weight:500;color:var(--pp-ink2);min-height:44px;text-decoration:none}
.pp-nav a:hover{background:var(--pp-bg)}
.pp-nav a.on{background:var(--pp-soft);color:var(--pp-link);font-weight:600}
.pp-nav a em{margin-inline-start:auto;font-style:normal;font-size:12px;font-weight:700;background:var(--pp-as);color:var(--pp-a);border-radius:999px;padding:0 8px}
.pp-me{margin-top:auto;display:flex;gap:10px;align-items:center;padding:12px;border-radius:16px;background:var(--pp-bg)}
.pp-av{width:38px;height:38px;border-radius:50%;background:var(--pp-soft);color:var(--pp-link);display:grid;place-items:center;font-weight:700;font-size:14px;box-shadow:0 0 0 2px #fff;flex:none;overflow:hidden}
.pp-av img{width:100%;height:100%;object-fit:cover}
.pp-me small{display:block;font-size:12px;color:var(--pp-ink3)}
.pp-main{min-width:0;display:flex;flex-direction:column}
.pp-bar-top{display:flex;align-items:center;gap:10px;padding:14px clamp(14px,2.6vw,36px) 0}
.pp-content{padding:12px clamp(14px,2.6vw,36px) 40px;flex:1}
.pp-ptop{display:none}
.pp-pnav{display:none}
.pp-pnav a{flex:none;background:#fff;box-shadow:var(--pp-sh);border-radius:999px;padding:7px 14px;font-size:13px;font-weight:600;color:var(--pp-ink2);white-space:nowrap;min-height:38px;display:inline-flex;align-items:center;text-decoration:none}
.pp-pnav a.on{background:var(--pp-blue);color:#fff}
.pp-iconbtn{width:40px;height:40px;border-radius:50%;background:#fff;box-shadow:var(--pp-sh);display:grid;place-items:center;color:var(--pp-ink2);border:0;flex:none}
/* التغريدة المفردة (تصور 2026-12-15) */
.pp-comp{display:grid;grid-template-columns:minmax(0,1.2fr) minmax(0,.9fr);gap:18px;align-items:start}
.pp-ta{position:relative;padding:16px 18px 10px}
.pp-ta textarea{width:100%;border:0;outline:0;resize:none;min-height:150px;font-size:16px;line-height:1.8;background:none;color:var(--pp-ink);font-family:inherit}
.pp-ta .ft{display:flex;align-items:center;justify-content:space-between;gap:10px;border-top:1px solid var(--pp-hair);padding-top:10px}
.pp-cring{width:30px;height:30px;border-radius:50%;background:conic-gradient(var(--c,#1E9BE6) calc(var(--p)*1%),#E3EAF1 0);display:grid;place-items:center}
.pp-cring span{width:22px;height:22px;border-radius:50%;background:#fff}
.pp-left{font-size:13px;color:var(--pp-ink3)}
.pp-lbl{font-size:13px;color:var(--pp-ink3);margin:0 0 6px}
.pp-col{flex-direction:column;flex-wrap:nowrap!important;align-items:stretch!important;gap:0!important}
.pp-fld{display:flex;align-items:center;gap:8px;background:var(--pp-bg);border-radius:14px;padding:0 12px;height:44px;color:var(--pp-ink3)}
.pp-fld input{border:0;outline:0;background:none;flex:1;font-size:14px;direction:ltr;text-align:left;color:var(--pp-ink);min-width:0;font-family:inherit}
.pp-pseg{display:inline-flex;background:var(--pp-hair);border-radius:999px;padding:4px;gap:2px;flex-wrap:wrap}
.pp-pseg button{border:0;background:none;border-radius:999px;padding:6px 14px;font-size:13px;font-weight:600;color:var(--pp-ink2);min-height:36px;display:inline-flex;gap:6px;align-items:center}
.pp-pseg button.on{background:#fff;color:var(--pp-link);box-shadow:var(--pp-sh)}
.pp-pseg button:disabled{opacity:.45;cursor:not-allowed}
.pp-pics{display:flex;gap:8px;flex-wrap:wrap;margin:10px 0 4px}
.pp-pics>div{width:84px;height:64px;border-radius:12px;background-size:cover;background-position:center;position:relative;background-color:var(--pp-bg)}
.pp-pics>div button{position:absolute;top:4px;left:4px;width:22px;height:22px;border-radius:50%;background:#fff;display:grid;place-items:center;box-shadow:var(--pp-sh);border:0;padding:0;color:var(--pp-ink2)}
.pp-pics .add{width:84px;height:64px;border-radius:12px;background:var(--pp-bg);display:flex;gap:6px;align-items:center;justify-content:center;color:var(--pp-link);border:1.5px dashed #C9D9E8;font-size:13px}
.pp-pics .add.vid{width:auto;padding:0 14px}
.pp-when{display:flex;gap:6px;flex-wrap:wrap;margin-top:10px;align-items:center}
.pp-when input{height:38px;border:0;border-radius:12px;background:var(--pp-bg);padding:0 10px;font-size:13.5px;color:var(--pp-ink);font-family:inherit}
.pp-xcard{background:#fff;border-radius:22px;box-shadow:var(--pp-sh);padding:16px 18px}
.pp-xh{display:flex;gap:10px;align-items:center}
.pp-xav{width:42px;height:42px;border-radius:50%;background:#E8F5FE;display:grid;place-items:center;font-weight:700;color:var(--pp-link);flex:none;font-size:14px}
.pp-xh b{font-size:15px}.pp-xh small{color:var(--pp-ink3);font-size:13px;display:block;direction:ltr;text-align:right}
.pp-xt{white-space:pre-wrap;font-size:15.5px;line-height:1.75;margin:10px 0;word-break:break-word}
.pp-xt .lk{color:#1D9BF0}
.pp-ximg{display:grid;gap:3px;border-radius:16px;overflow:hidden;height:180px}
.pp-ximg.n2{grid-template-columns:1fr 1fr}
.pp-ximg div{background-size:cover;background-position:center;background-color:var(--pp-bg)}
.pp-ximg.vid{background:#EAF2F9;display:grid;place-items:center;color:var(--pp-link)}
.pp-xm{display:flex;justify-content:space-between;color:var(--pp-ink3);font-size:12.5px;margin-top:10px}
.pp-actb{display:flex;gap:10px;align-items:center;flex-wrap:wrap;padding:14px 18px;border-top:1px solid var(--pp-hair);background:#FBFCFE}
.pp-actb .hint{flex:1;min-width:180px;font-size:13px;color:var(--pp-ink2)}
.pp-okbox{text-align:center;padding:34px 20px}
.pp-okbox .ic{width:64px;height:64px;border-radius:50%;background:var(--pp-gs);color:var(--pp-g);display:grid;place-items:center;margin:0 auto 12px}
.pp-note2{font-size:12.5px;color:var(--pp-ink3);margin:10px 4px 0;line-height:1.7}
.pp-btn:disabled{opacity:.5;cursor:not-allowed}
.pp-comp>div{min-width:0}
@media (max-width:900px){.pp-comp{grid-template-columns:minmax(0,1fr)}}
@media (max-width:1100px){.pp-hero,.pp-hero.compact{grid-template-columns:96px minmax(0,1fr)}.pp-hero .pp-aside{grid-column:1/-1}.pp-steps{grid-template-columns:repeat(3,1fr)}}
@media (max-width:900px){.pp-shell{grid-template-columns:1fr}.pp-side{display:none}.pp-ptop{display:flex;align-items:center;gap:10px;padding:14px 16px 6px}.pp-pnav{display:flex;gap:6px;overflow-x:auto;padding:6px 16px 4px;scrollbar-width:none}.pp-pnav::-webkit-scrollbar{display:none}.pp-bar-top{display:none}.pp-content{padding:10px 14px 36px}}
@media (max-width:760px){
.pp h1.pp-h1{font-size:23px}
.pp-hero,.pp-hero.compact{grid-template-columns:72px minmax(0,1fr);gap:12px;padding:16px}
.pp-dock,.pp-hero.compact .pp-dock{height:70px}
.pp-big strong,.pp-hero.compact .pp-big strong{font-size:30px}
.pp-aside{min-width:0}
.pp-bub{max-width:none;font-size:13.5px}
.pp-grid2,.pp-split,.pp-guide,.pp-dodont{grid-template-columns:1fr}
.pp-row{flex-wrap:wrap;padding:13px 14px}
.pp-row .pp-end{width:100%;justify-content:space-between}
.pp-thumb{width:64px;height:48px}
.pp-pv .img{height:170px}
.pp-steps{grid-template-columns:1fr}
.pp-paper{padding:18px}
.pp-kpis{grid-template-columns:repeat(2,1fr)}
.pp-toc{flex-direction:row;overflow-x:auto;scrollbar-width:none;border-radius:999px;padding:5px}
.pp-spark.desk{display:none}
}
@media (prefers-reduced-motion:reduce){.pp *{animation:none!important;transition:none!important}}
@media print{.pp-bot,.pp-bub,.pp-side,.pp-pnav,.pp-ptop,.pp-bar-top,.pp-noprint{display:none!important}.pp-shell{display:block}}
`;
