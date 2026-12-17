const dark = `color-scheme:dark;--paper:#131c21;--surface:#182229;--line:#35423f;--ink:#e9f1ed;--muted:#aabbb6;--accent:#a8aeff;--picked:#292e4c;--bubble:#26332e;--ring:#a8aeff;--warning:#f0c477;--up:#ec887e;--down:#76baa4`
export const terminalCss = `
.ta-terminal{
  color-scheme:light;--paper:#fff;--surface:#fff;--line:#dce1e1;--ink:#18292c;--muted:#566d6d;--accent:#4f56b8;--picked:#eeefff;--bubble:#f0f3f3;--ring:#4f56b8;--warning:#805212;--up:#bb514a;--down:#287c64;
  position:relative;min-width:0;height:100%;min-height:0;display:grid;grid-template-rows:auto minmax(0,1fr);
  background:var(--paper);color:var(--ink);font:14px/1.55 system-ui,sans-serif;
  *{box-sizing:border-box} h1,h2,h3,p{margin:0} h1,h2,h3{font-weight:540;letter-spacing:-.02em}
  button,input,textarea{font:inherit;color:inherit;min-width:0}
  button{cursor:pointer;border:1px solid var(--line);border-radius:9px;background:var(--surface);padding:6px 11px}
  button:hover:not(:disabled){border-color:var(--accent)}
  button:disabled{opacity:.68;cursor:default}
  :focus-visible{outline:2px solid var(--ring);outline-offset:2px}
  .muted,small{color:var(--muted);font-size:12px;overflow-wrap:anywhere}
  .report{white-space:pre-wrap;overflow-wrap:anywhere}
  .command-bar{display:flex;align-items:center;gap:12px;min-height:64px;padding:10px clamp(14px,2.4vw,30px);background:var(--surface);border-bottom:1px solid var(--line)}
  .command-bar strong{font-size:17px;font-weight:580;letter-spacing:-.02em}.history-toggle{margin-left:auto;white-space:nowrap}
  .mark{display:grid;place-items:center;width:32px;height:32px;flex:0 0 32px;border-radius:10px;background:var(--picked);color:var(--accent);font:300 23px/1 system-ui}
  .workspace{display:grid;grid-template-columns:minmax(0,1fr);min-height:0;position:relative;overflow:hidden}
  .workspace[data-rail=true]{grid-template-columns:minmax(0,1fr) minmax(290px,31%)}
  .chat{display:grid;grid-template-rows:minmax(0,1fr) auto;min-height:0;min-width:0}
  .timeline{min-height:0;overflow:auto;overscroll-behavior:contain;scrollbar-gutter:stable}
  .conversation,.composer-inner{width:min(100% - 72px,810px);margin-inline:auto}
  .conversation{padding:32px 0 26px}
  .question-bubble{background:var(--bubble);border-radius:18px 18px 4px 18px;margin:0 0 28px auto;max-width:min(82%,630px);padding:10px 20px;font-size:16px}
  .assistant{display:flex;gap:12px}.assistant-body{flex:1;min-width:0}.byline{display:flex;gap:15px;align-items:baseline;flex-wrap:wrap;margin:3px 0 12px}
  .byline strong{font-weight:560}.overview h1{font-size:30px;line-height:1.25;margin-bottom:7px}
  .status-copy{font-size:16px;margin-bottom:10px}.status-copy+button{margin-left:8px}
  .chart,.chart-notice,.phases,.receipts,.finished{margin-top:14px}
  .chart-notice{color:var(--muted);font-size:12px;padding:7px 0;border-block:1px solid var(--line)}
  .chart{border-radius:13px;border:1px solid var(--line);background:var(--surface);padding:10px 14px}
  .chart summary{cursor:pointer;display:flex;flex-wrap:wrap;align-items:start;justify-content:space-between;gap:5px}
  .chart summary small,.chart summary strong{display:block}
  .chart summary strong{font-size:16px;font-weight:550}
  .chart summary small,.eyebrow{color:var(--accent);letter-spacing:.05em;font-size:11px}
  .chart svg{width:100%;height:145px;display:block}.price-grid{stroke:var(--line)}
  .chart svg .up{fill:var(--up);stroke:var(--up)}.chart svg .down{fill:var(--down);stroke:var(--down)}
  .phases{display:grid}
  .phases button{width:100%;display:grid;grid-template-columns:30px minmax(0,1.15fr) minmax(0,1fr) minmax(0,1.1fr) 14px;gap:7px;align-items:center;text-align:left;min-height:47px;border:1px solid transparent;border-bottom-color:var(--line);border-radius:0;padding:8px 10px;background:transparent;transition:background .18s,border-color .18s}
  .phases button[aria-pressed=true]{background:var(--picked);border-color:var(--accent);border-radius:8px}
  .phases strong,.role-list strong{font-weight:540}.index,.phase-status,.phase-meta{font-size:12px;color:var(--muted);overflow-wrap:anywhere}
  .phase-status{display:flex;align-items:center;gap:6px}.phase-status i{width:8px;height:8px;flex:0 0 8px;background:var(--muted);opacity:.65;border-radius:50%}
  .phase-status i.done{width:9px;flex-basis:9px;height:5px;background:transparent;border-left:2px solid var(--accent);border-bottom:2px solid var(--accent);border-radius:0;transform:translateY(-1px) rotate(-45deg);opacity:1}.phase-status i.live{background:transparent;border:2px solid var(--accent);border-left-color:transparent;opacity:1}
  .receipts{color:var(--muted);font-size:12px}.receipts summary{cursor:pointer}
  .finished{padding:16px 0;border-top:1px solid var(--line)}
  .publication{border-bottom:1px solid var(--line);padding:14px 0}.publication h3{margin-bottom:5px}.publication .report{font-size:15px}
  .publication-evidence,.publication-limits{margin-top:13px;border-top:1px solid var(--line);padding-top:10px}.publication-limits ul{margin:6px 0 0;padding-inline-start:17px;overflow-wrap:anywhere}
  .evidence-links{display:flex;flex-wrap:wrap;gap:7px;margin-top:8px}.evidence-links button{color:var(--accent)}
  .composer{background:var(--paper)}.composer-inner{padding:10px 0 12px;border-top:1px solid var(--line)}
  .composer form{border:1px solid var(--line);border-radius:16px;padding:8px 10px;background:var(--surface)}
  .fields{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:5px}.fields label{display:flex;align-items:center;gap:5px;color:var(--muted);font-size:12px}
  .fields input{max-width:132px;border:1px solid var(--line);border-radius:6px;background:var(--surface);padding:3px 5px}
  .send-line{display:flex;align-items:center;gap:7px}.question-input{flex:1;min-width:0;display:flex}
  .send-line textarea{width:100%;min-height:34px;max-height:95px;padding:6px 4px;resize:vertical;border:0;background:transparent}.send-line textarea:disabled{resize:none}
  .send-line button{background:var(--picked);color:var(--accent);border:0;font-size:20px;line-height:1;width:36px;height:36px;padding:4px}
  .composer form p{padding-inline:4px}.footer{margin-top:9px;color:var(--muted);font-size:12px}
  .feedback{padding:0 0 8px}.feedback p{color:var(--muted)}.feedback strong{display:inline-flex;align-items:center;gap:6px;color:var(--warning)}.feedback svg{width:14px;height:14px;flex:none}
  .detail-rail{min-width:0;min-height:0;overflow:auto;overscroll-behavior:contain;border-left:1px solid var(--line);background:var(--surface);padding:16px clamp(14px,2vw,24px);animation:ta-rail .21s ease-out both}
  .rail-top{display:flex;justify-content:space-between;align-items:center;margin-bottom:6px}.rail-top button{border-color:transparent;background:transparent;color:var(--muted);font-size:19px;line-height:1;padding:3px 5px}
  .detail-rail h2{font-size:30px;margin-bottom:10px;display:flex;align-items:center;gap:9px}.detail-rail .subtle{color:var(--accent);background:transparent;border-color:transparent;padding-left:0}
  .detail-content{animation:ta-detail .17s ease-out both}
  .badge{display:inline-block;border-radius:999px;padding:3px 9px;background:var(--picked);color:var(--accent);font-size:12px;margin-bottom:6px}
  .role-list{margin-top:12px}.role-list button,.history-row{width:100%;display:grid;align-items:center;gap:8px;background:transparent;border:0;border-bottom:1px solid var(--line);border-radius:0;text-align:left}
  .role-list button{min-height:60px;grid-template-columns:34px minmax(0,1fr) auto auto;padding:7px 0}
  .role-copy{min-width:0;display:grid;gap:2px}.seat-excerpt{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .role-list button:hover,.history-row:hover,.history-row[aria-pressed=true]{background:var(--picked)}
  .role-icon{width:29px;height:29px;border-radius:8px;display:grid;place-items:center;color:var(--accent);background:var(--picked)}
  .role-icon svg{width:18px;height:18px}.rail-note{margin-top:24px}
  .history-row{grid-template-columns:minmax(0,1fr) auto;padding:10px 6px}.history-row span{color:var(--muted);font-size:11px}.history-row small{grid-column:1/-1}
  .sheet-shade{display:none}
  .sr-only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;clip-path:inset(50%);overflow:hidden;white-space:nowrap;border:0}
}
.ta-terminal[data-theme=dark]{${dark}}
@media(prefers-color-scheme:dark){.ta-terminal:not([data-theme]){${dark}}}
.ta-terminal[data-narrow=true]{
  .workspace[data-rail=true]{grid-template-columns:minmax(0,1fr)}
  .sheet-shade{display:block;position:absolute;inset:0;background:#142b3570;z-index:1}
  .detail-rail{position:absolute;inset:auto 0 0;z-index:2;max-height:83%;width:100%;border-left:0;border-top:1px solid var(--line);border-radius:18px 18px 0 0;animation:ta-sheet .21s ease-out both}
  .conversation,.composer-inner{width:calc(100% - 28px)}
  .phases button{grid-template-columns:23px minmax(0,1fr) minmax(0,1fr) 12px;gap:4px}
  .phase-meta{display:none}
}
@media(max-height:780px){
  .ta-terminal .command-bar{min-height:54px}
  .ta-terminal .conversation{padding-block:18px 15px}
  .ta-terminal .question-bubble{padding-block:6px;margin-bottom:16px}
  .ta-terminal .byline{margin-bottom:7px}
  .ta-terminal .chart,.ta-terminal .chart-notice,.ta-terminal .phases{margin-top:8px}
  .ta-terminal .chart{padding-block:7px}
  .ta-terminal .chart svg{height:clamp(66px,12vh,94px)}
  .ta-terminal .phases button{min-height:39px;padding-block:5px}
  .ta-terminal .composer-inner{padding-block:7px}
  .ta-terminal .role-list button{min-height:52px}
}
@keyframes ta-rail{from{opacity:0;transform:translateX(10px)}to{opacity:1;transform:none}}
@keyframes ta-sheet{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:none}}
@keyframes ta-detail{from{opacity:.2;transform:translateY(4px)}to{opacity:1;transform:none}}
@media(prefers-reduced-motion:reduce){.ta-terminal *,.ta-terminal *::before,.ta-terminal *::after{animation:none!important;transition:none!important;scroll-behavior:auto!important}}
@media(forced-colors:active){.ta-terminal .phases button[aria-pressed=true]{border-color:Highlight}.ta-terminal :focus-visible{outline-color:Highlight}}
`
