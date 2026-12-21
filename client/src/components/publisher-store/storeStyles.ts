/**
 * أنماط «متجر الناشرين» (تصور 2026-12-21 المعتمد). تعمل داخل الجذر .pp مع PORTAL_CSS،
 * وكل الأسماء تبدأ بـ ps- حتى لا تتعارض. فاتحة فقط، أزرق سبق للفعل.
 */
export const STORE_CSS = `
.ps-lay{display:grid;grid-template-columns:minmax(0,1fr) 330px;gap:20px;align-items:start}
.ps-prods{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin-bottom:22px}
.ps-prod{background:#fff;border-radius:20px;box-shadow:var(--pp-sh);padding:16px;display:flex;flex-direction:column;gap:10px;border:2px solid transparent;transition:border-color .25s}
.ps-prod.in{border-color:var(--pp-blue)}
.ps-prod .hd{display:flex;gap:10px;align-items:center}
.ps-prod b{font-size:16px;display:block;line-height:1.35}
.ps-prod p{margin:0;color:var(--pp-ink2);font-size:13.5px;line-height:1.6;flex:1}
.ps-ico{width:42px;height:42px;border-radius:13px;display:grid;place-items:center;flex:none}
.ps-ico svg{width:19px;height:19px}
.ps-price{font-size:22px;font-weight:700}
.ps-price small{font-size:12px;font-weight:500;color:var(--pp-ink3)}
.ps-old{color:var(--pp-ink3);text-decoration:line-through;font-size:13px;margin-inline-start:6px}
.ps-prow{display:flex;align-items:center;justify-content:space-between;gap:8px}
.ps-qty{display:flex;align-items:center;gap:4px;background:var(--pp-bg);border-radius:999px;padding:3px}
.ps-qty button{width:38px;height:38px;border-radius:50%;border:0;background:#fff;box-shadow:var(--pp-sh);font-size:18px;font-weight:700;color:var(--pp-link)}
.ps-qty span{min-width:26px;text-align:center;font-weight:700}
.ps-pk{background:#fff;border-radius:22px;box-shadow:var(--pp-sh);padding:18px;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:14px;align-items:center;margin-bottom:12px;border:2px solid transparent;transition:border-color .25s;position:relative}
.ps-pk.in{border-color:var(--pp-blue)}
.ps-pk>div>b{font-size:17px}
.ps-pk .gets{display:flex;gap:6px;flex-wrap:wrap;margin:8px 0 4px}
.ps-pk .gets svg{width:14px;height:14px}
.ps-pk .flag{position:absolute;top:-10px;left:18px}
.ps-note{font-size:12.5px;color:var(--pp-ink3);display:flex;gap:6px;align-items:flex-start;line-height:1.6;margin:0}
.ps-note svg{width:15px;height:15px;flex:none;margin-top:3px}
.ps-cart{position:sticky;top:76px;background:#fff;border-radius:22px;box-shadow:var(--pp-sh);overflow:hidden}
.ps-cart .h{padding:16px 18px 8px}
.ps-cart .h b{font-size:16px}
.ps-tokcap{font-size:12px;color:var(--pp-ink2);padding:0 18px 6px}
.ps-tokens{display:flex;flex-wrap:wrap;gap:5px;padding:12px 18px;margin:0 12px;border-radius:16px;background:linear-gradient(135deg,#E2F2FD,#EEF1FE);min-height:62px;align-content:flex-start}
.ps-tok{width:24px;height:24px;border-radius:8px;display:grid;place-items:center;background:#fff;animation:ps-pop .35s cubic-bezier(.3,1.6,.5,1)}
.ps-tok svg{width:14px;height:14px}
.ps-tok.n{color:var(--pp-link)}.ps-tok.t{color:var(--pp-v)}
.ps-tok.inf{width:auto;padding:0 10px;font-size:12px;font-weight:700;color:var(--pp-g);gap:4px;display:inline-flex;align-items:center}
.ps-tok.more{width:auto;padding:0 8px;font-size:12px;font-weight:700;color:var(--pp-ink2)}
@keyframes ps-pop{0%{transform:scale(.2);opacity:0}100%{transform:none;opacity:1}}
.ps-lines{padding:6px 0}
.ps-ln{display:flex;justify-content:space-between;gap:10px;padding:7px 18px;font-size:14px}
.ps-ln small{color:var(--pp-ink3);display:block;font-size:12px}
.ps-ln+.ps-ln{border-top:1px solid var(--pp-hair)}
.ps-tot{display:flex;justify-content:space-between;align-items:baseline;padding:12px 18px;border-top:1px solid var(--pp-hair);background:#FAFCFE}
.ps-tot b{font-size:22px}
.ps-cart .f{padding:14px 18px 18px;display:flex;flex-direction:column;gap:8px}
.ps-empty{padding:20px 18px;color:var(--pp-ink3);font-size:14px;text-align:center}
.ps-w{width:100%}
.ps-mbar{display:none}
.ps-sw{width:46px;height:28px;border-radius:999px;background:#D5DEE8;border:0;position:relative;flex:none;transition:background .25s}
.ps-sw::after{content:"";position:absolute;top:3px;right:3px;width:22px;height:22px;border-radius:50%;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.2);transition:right .25s}
.ps-sw.on{background:var(--pp-blue)}.ps-sw.on::after{right:21px}
.ps-split{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:18px;align-items:start}
.ps-pane{background:#fff;border-radius:22px;box-shadow:var(--pp-sh);padding:20px;position:sticky;top:76px}
.ps-pane h4{margin:0 0 4px;font-size:19px}
.ps-row-sel{background:var(--pp-soft)!important}
.ps-fld{display:flex;flex-direction:column;gap:6px;margin-top:14px}
.ps-fld label,.ps-fld .lb{font-size:13px;font-weight:600;color:var(--pp-ink2)}
.ps-fld input,.ps-fld select,.ps-fld textarea{border:1px solid #DCE4EC;border-radius:14px;padding:10px 14px;font-size:16px;background:#FAFCFE;outline:0;min-height:46px;color:var(--pp-ink);font-family:inherit;width:100%}
.ps-fld input:focus,.ps-fld textarea:focus,.ps-fld select:focus{border-color:var(--pp-blue);background:#fff}
.ps-two{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.ps-opts{display:flex;gap:6px;flex-wrap:wrap}
.ps-opt{border:0;background:var(--pp-bg);border-radius:999px;padding:8px 14px;font-size:13.5px;font-weight:600;color:var(--pp-ink2);min-height:40px}
.ps-opt.on{background:var(--pp-blue);color:#fff}
.ps-check{display:flex;gap:10px;align-items:center;font-size:13.5px;color:var(--pp-ink2);margin-top:10px;line-height:1.6}
.ps-prev{margin-top:16px;padding:14px;border-radius:18px;background:var(--pp-bg)}
.ps-prev small.c{font-size:12px;color:var(--pp-ink3);display:block;margin-bottom:8px}
.ps-chips{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:14px}
.ps-chip{border:0;background:#fff;box-shadow:var(--pp-sh);border-radius:999px;padding:6px 14px;font-size:13px;font-weight:600;color:var(--pp-ink2);min-height:38px}
.ps-chip.on{background:var(--pp-blue);color:#fff}
.ps-chip em{font-style:normal;opacity:.75;margin-inline-start:4px}
.ps-foot{font-size:12.5px;color:var(--pp-ink3);padding:12px 18px;border-top:1px solid var(--pp-hair)}
.ps-track{background:#fff;border-radius:24px;box-shadow:var(--pp-sh);padding:22px 22px 18px;margin-bottom:18px;position:relative}
.ps-steps{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));position:relative;margin-top:62px}
.ps-steps::before{content:"";position:absolute;top:15px;right:10%;left:10%;height:4px;border-radius:4px;background:var(--pp-hair)}
.ps-steps .fill{position:absolute;top:15px;right:10%;height:4px;border-radius:4px;background:var(--pp-blue);transition:width .9s cubic-bezier(.45,.05,.25,1)}
.ps-st{text-align:center;position:relative;z-index:1}
.ps-st i{width:34px;height:34px;border-radius:50%;display:grid;place-items:center;margin:0 auto 6px;background:#fff;border:2px solid var(--pp-hair);color:var(--pp-ink3);font-style:normal;font-weight:700;font-size:13px;transition:.4s}
.ps-st.done i{background:var(--pp-blue);border-color:var(--pp-blue);color:#fff}
.ps-st.now i{border-color:var(--pp-blue);color:var(--pp-link);box-shadow:0 0 0 6px rgba(30,155,230,.15)}
.ps-st b{display:block;font-size:13px;font-weight:600}
.ps-st small{display:block;font-size:11.5px;color:var(--pp-ink3)}
.ps-walker{position:absolute;top:8px;width:66px;height:66px;transition:right .9s cubic-bezier(.45,.05,.25,1);z-index:2}
.ps-walker img{width:100%;height:100%;object-fit:contain;animation:ps-bob 3.2s ease-in-out infinite;filter:drop-shadow(0 6px 8px rgba(30,90,150,.2))}
.ps-walker.walk img{animation:ps-walk .32s ease-in-out infinite}
.ps-bob{animation:ps-bob 3.2s ease-in-out infinite}
@keyframes ps-bob{0%,100%{transform:translateY(0) rotate(-2deg)}50%{transform:translateY(-7px) rotate(2deg)}}
@keyframes ps-walk{0%,100%{transform:translateY(0) rotate(-6deg)}50%{transform:translateY(-9px) rotate(6deg)}}
.ps-act{display:grid;grid-template-columns:minmax(0,1.2fr) minmax(0,1fr);gap:18px}
.ps-box{background:#fff;border-radius:22px;box-shadow:var(--pp-sh);padding:20px}
.ps-box h4{margin:0 0 4px;font-size:18px}
.ps-doc{display:flex;gap:12px;align-items:center;padding:12px 14px;border-radius:16px;background:var(--pp-bg);margin-top:12px}
.ps-iban{font-size:15px;font-weight:700;letter-spacing:.5px}
.ps-drop{margin-top:12px;border:2px dashed #CFE3F2;border-radius:16px;padding:16px;text-align:center;color:var(--pp-ink2);font-size:13.5px;background:#FAFCFE;display:block;cursor:pointer}
.ps-drop svg{display:block;margin:0 auto 6px}
.ps-drop.on{border-color:var(--pp-blue);background:var(--pp-soft)}
.ps-big{font-size:34px;font-weight:700;line-height:1.1}
.ps-stamp{display:inline-flex;gap:6px;align-items:center;font-weight:700;color:var(--pp-g);background:var(--pp-gs);border-radius:999px;padding:4px 12px;font-size:13px}
.ps-stamp svg{width:15px;height:15px}
.ps-tl{margin:14px 0 0;padding:0;list-style:none}
.ps-tl li{display:flex;gap:10px;font-size:13.5px;padding:6px 0;color:var(--pp-ink2)}
.ps-tl li i{width:10px;height:10px;border-radius:50%;background:var(--pp-blue);margin-top:7px;flex:none}
.ps-tl li.w i{background:#D5DEE8}
.ps-bea{display:flex;gap:12px;align-items:center}
.ps-bea img{width:64px;height:64px;object-fit:contain;flex:none}
.ps-say{font-size:12px;font-weight:700;color:var(--pp-link)}
@media (max-width:1100px){.ps-lay{grid-template-columns:1fr}.ps-cart{position:static}.ps-prods{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media (max-width:760px){
.ps-prods{grid-template-columns:1fr}
.ps-pk{grid-template-columns:1fr}
.ps-split,.ps-act{grid-template-columns:1fr}
.ps-pane{position:static}
.ps-st small{display:none}.ps-st b{font-size:11px}
.ps-cart{margin-bottom:80px}
.ps-mbar{display:flex;position:fixed;bottom:14px;left:12px;right:12px;z-index:40;background:#fff;border-radius:999px;box-shadow:0 12px 30px rgba(27,43,58,.16);padding:8px;padding-inline-start:18px;align-items:center;gap:10px}
.ps-mbar b{font-size:16px}
.ps-mbar small{display:block;font-size:11.5px;color:var(--pp-ink3)}
}
@media (prefers-reduced-motion:reduce){.ps-tok,.ps-walker img,.ps-bob{animation:none!important}.ps-walker,.ps-steps .fill{transition:none!important}}
`;
