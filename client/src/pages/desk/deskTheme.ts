// ألوان «مكتب سبق» على الويب كما في النموذج المعتمد (2026-11-30): أرضية حجرية دافئة،
// أبيض للأسطح، أزرق سبق للأفعال والمحدد فقط، وأرقام IBM Plex Mono. فاتح فقط.

export const DESK_FONTS_HREF =
  "https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500;600&family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&display=swap";

export const DESK_CSS = `
.dsk{--bg:#F7F4EE;--paper:#FFFFFF;--ink:#27241D;--ink2:#56524B;--ink3:#6F6B63;--line:#ECE7DD;--line2:#DAD6CD;--tint:#EFEBE2;--blue:#1E9BE6;--soft:#E6F4FD;--link:#0B6FA8;--amber:#946000;--amberbg:#FFF6E5;--green:#13734E;--greenbg:#E8F6EF;--red:#BF3038;--redbg:#FDECEC;
  min-height:100vh;background:var(--bg);color:var(--ink);font-family:'IBM Plex Sans Arabic',system-ui,sans-serif;display:flex;align-items:stretch;direction:rtl;color-scheme:light}
.dsk *{box-sizing:border-box}
.dsk a{color:var(--link)}
.dsk button{font:inherit;color:inherit}
.dsk :focus-visible{outline:2px solid var(--blue);outline-offset:2px}
.dsk .mono{font-family:'IBM Plex Mono',ui-monospace,Menlo,monospace;font-feature-settings:"tnum" 1}
.dsk .ltr{direction:ltr;unicode-bidi:isolate}
.dsk-rail{flex:0 0 260px;padding:24px 16px;display:flex;flex-direction:column;gap:4px;border-inline-end:1px solid var(--line);position:sticky;top:0;height:100vh;overflow-y:auto}
.dsk-brand{display:flex;align-items:center;gap:10px;padding:0 10px 20px}
.dsk-brand img{width:40px;height:40px;border-radius:12px}
.dsk-nav{display:flex;align-items:center;gap:12px;min-height:44px;padding:0 14px;border-radius:999px;color:var(--ink2);border:0;background:transparent;font-size:15px;font-weight:500;cursor:pointer;width:100%;text-align:start;text-decoration:none}
.dsk-nav:hover{background:var(--tint);color:var(--ink)}
.dsk-nav.on{background:var(--blue);color:#fff;box-shadow:0 6px 18px rgba(30,155,230,.28)}
.dsk-nav .n{margin-inline-start:auto;font-size:13px}
.dsk-nav.sm{font-size:14px;min-height:38px}
.dsk-label{font-size:12px;color:var(--ink3);padding:20px 14px 6px}
.dsk-main{flex:1 1 auto;min-width:0;padding:24px clamp(16px,3vw,40px) 48px;display:flex;flex-direction:column;gap:22px}
.dsk-head{display:flex;flex-wrap:wrap;gap:14px;align-items:flex-end;justify-content:space-between}
.dsk-head h1{margin:0;font-size:28px;font-weight:700}
.dsk-chip{display:inline-flex;align-items:center;gap:6px;min-height:36px;padding:0 14px;border-radius:999px;border:1px solid var(--line2);background:var(--paper);color:var(--ink2);font-size:14px;cursor:pointer}
.dsk-chip.on{background:var(--blue);border-color:var(--blue);color:#fff}
.dsk-chip .n{font-size:12px;opacity:.8}
.dsk-btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:44px;padding:0 20px;border-radius:999px;border:0;font-size:15px;font-weight:600;cursor:pointer;background:var(--tint);color:var(--ink)}
.dsk-btn:disabled{opacity:.5;cursor:not-allowed}
.dsk-btn.pri{background:var(--blue);color:#fff}
.dsk-btn.ghost{background:transparent;border:1px solid var(--line2);color:var(--ink2)}
.dsk-btn.danger{background:transparent;border:1px solid #EBC7C9;color:var(--red)}
.dsk-btn.sm{min-height:36px;padding:0 14px;font-size:14px}
.dsk-panel{background:var(--paper);border-radius:22px;box-shadow:0 1px 2px rgba(39,36,29,.05),0 8px 24px rgba(39,36,29,.04)}
.dsk-dot{width:8px;height:8px;border-radius:50%;display:inline-block;flex:none}
.dsk-tag{display:inline-flex;align-items:center;gap:6px;font-size:12px;color:var(--ink3)}
.dsk-pill{display:inline-flex;align-items:center;font-size:12px;font-weight:600;padding:3px 10px;border-radius:999px;background:var(--tint);color:var(--ink2)}
.dsk-pill.blue{background:var(--soft);color:var(--link)}
.dsk-pill.amber{background:var(--amberbg);color:var(--amber)}
.dsk-pill.green{background:var(--greenbg);color:var(--green)}
.dsk-pill.red{background:var(--redbg);color:var(--red)}
.dsk-row{display:flex;gap:12px;align-items:flex-start;width:100%;text-align:start;padding:14px 18px;border:0;border-bottom:1px solid var(--line);background:transparent;cursor:pointer}
.dsk-row:hover{background:#FCFBF8}
.dsk-row.sel{background:var(--soft);box-shadow:inset -3px 0 0 var(--blue)}
.dsk-row .t{font-size:15px;font-weight:600;line-height:1.6}
.dsk-row .s{font-size:13px;color:var(--ink2);line-height:1.6}
.dsk-kbd{display:inline-flex;align-items:center;justify-content:center;min-width:22px;height:22px;padding:0 6px;border:1px solid var(--line2);border-bottom-width:2px;border-radius:6px;background:var(--paper);font-family:'IBM Plex Mono',monospace;font-size:12px;color:var(--ink2)}
.dsk-split{display:grid;grid-template-columns:minmax(300px,420px) minmax(0,1fr);gap:16px;align-items:start}
.dsk-list{overflow:hidden}
.dsk-list-scroll{max-height:72vh;overflow-y:auto}
.dsk-preview{padding:24px clamp(16px,2.5vw,32px);display:flex;flex-direction:column;gap:14px;position:sticky;top:16px;max-height:calc(100vh - 32px);overflow-y:auto}
.dsk-prose{font-size:16px;line-height:2;color:var(--ink)}
.dsk-prose img{max-width:100%;height:auto;border-radius:12px}
.dsk-prose p{margin:0 0 12px}
.dsk-actions{display:flex;flex-wrap:wrap;gap:10px;border-top:1px solid var(--line);padding-top:14px}
.dsk-input,.dsk-textarea,.dsk-select{width:100%;border:1px solid var(--line2);border-radius:14px;background:var(--paper);padding:10px 14px;font:inherit;font-size:15px;color:var(--ink)}
.dsk-textarea{min-height:96px;resize:vertical;line-height:1.8}
.dsk-empty{padding:40px 20px;text-align:center;color:var(--ink3);font-size:14px}
.dsk-err{padding:12px 16px;border-radius:14px;background:var(--redbg);color:var(--red);font-size:14px}
.dsk-ok{padding:12px 16px;border-radius:14px;background:var(--greenbg);color:var(--green);font-size:14px}
.dsk-floor{position:relative;min-width:760px;height:520px;border-radius:26px;overflow:hidden;background-color:#F3EFE7;background-image:radial-gradient(circle,rgba(111,107,99,.22) 1px,transparent 1.2px);background-size:22px 22px;box-shadow:inset 0 0 0 1px var(--line)}
.dsk-agent{position:absolute;transform:translate(-50%,-50%);display:flex;flex-direction:column;align-items:center;gap:8px;border:0;background:transparent;padding:0;cursor:pointer}
.dsk-st{position:relative;width:64px;height:64px;border-radius:50%;background:#fff;display:flex;align-items:center;justify-content:center;box-shadow:0 2px 6px rgba(39,36,29,.08),0 10px 24px rgba(39,36,29,.06)}
.dsk-st .dsk-ring{position:absolute;inset:-7px;border-radius:50%;border:1.5px dashed var(--line2)}
.dsk-st.working .dsk-ring{border:2px solid rgba(30,155,230,.55);animation:dskPulse 2.2s ease-out infinite}
.dsk-st.waiting .dsk-ring{border:1.5px solid rgba(19,115,78,.45)}
.dsk-st.sel{box-shadow:0 0 0 3px var(--blue),0 10px 24px rgba(30,155,230,.25)}
.dsk-lbl{background:rgba(255,255,255,.94);border-radius:14px;padding:8px 12px;box-shadow:0 1px 2px rgba(39,36,29,.06);min-width:150px;max-width:190px;text-align:start;display:flex;flex-direction:column;gap:2px}
.dsk-flow{stroke-dasharray:1.2 2.4;animation:dskFlow 1.6s linear infinite}
.dsk-hub{width:112px;height:112px;border-radius:50%;background:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;box-shadow:0 0 0 10px rgba(30,155,230,.08),0 10px 30px rgba(39,36,29,.08);animation:dskBreathe 3.2s ease-in-out infinite}
.dsk-drawer-bg{position:fixed;inset:0;background:rgba(39,36,29,.18);z-index:60}
.dsk-drawer{position:fixed;top:0;bottom:0;left:0;width:min(440px,100vw);background:var(--paper);z-index:61;box-shadow:0 0 40px rgba(39,36,29,.15);display:flex;flex-direction:column}
.dsk-bubble{max-width:80%;padding:10px 14px;border-radius:18px;font-size:15px;line-height:1.8;white-space:pre-wrap}
.dsk-bubble.me{background:#EAF7FF;align-self:flex-start}
.dsk-bubble.them{background:var(--tint);align-self:flex-end}
.dsk-bar{height:6px;border-radius:999px;background:var(--tint);overflow:hidden}
.dsk-bar > span{display:block;height:100%;border-radius:999px;background:var(--blue)}
.dsk-week{display:grid;grid-template-columns:repeat(7,minmax(120px,1fr));gap:10px;overflow-x:auto}
.dsk-slot{border-radius:14px;padding:10px 12px;background:var(--paper);border:1px solid var(--line);text-align:start;cursor:pointer;display:flex;flex-direction:column;gap:4px;width:100%}
.dsk-slot.missing{background:transparent;border-style:dashed;color:var(--ink3)}
.dsk-slot.sel{border-color:var(--blue);box-shadow:0 0 0 2px var(--soft)}
.dsk del{background:#FDECEC;color:#8E2228;text-decoration:line-through}
.dsk ins{background:#E8F6EF;color:#0F5C3E;text-decoration:none}
.dsk-mobile-nav{display:none}
.dsk-agent-grid{display:none}
@keyframes dskPulse{0%{transform:scale(.92);opacity:1}100%{transform:scale(1.35);opacity:0}}
@keyframes dskFlow{to{stroke-dashoffset:-7.2}}
@keyframes dskBreathe{0%,100%{box-shadow:0 0 0 0 rgba(30,155,230,.22)}50%{box-shadow:0 0 0 18px rgba(30,155,230,0)}}
@media (prefers-reduced-motion: reduce){.dsk-st.working .dsk-ring,.dsk-flow,.dsk-hub{animation:none!important}}
@media (max-width: 980px){
  .dsk{flex-direction:column}
  .dsk-rail{display:none}
  .dsk-mobile-nav{display:flex;gap:6px;overflow-x:auto;padding:10px 16px;border-bottom:1px solid var(--line);position:sticky;top:0;background:var(--bg);z-index:5}
  .dsk-split{grid-template-columns:minmax(0,1fr)}
  .dsk-preview{position:static;max-height:none}
}
@media (max-width: 700px){
  .dsk-floor-wrap,.dsk-agent-aside{display:none!important}
  .dsk-agent-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:10px;width:100%}
}
`;
