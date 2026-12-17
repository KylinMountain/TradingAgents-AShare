export const terminalCss = `
.ta-terminal {
  color-scheme:dark; --base:#101621; --line:#2b3749; --ink:#edf2fc; --muted:#a8b7cb; --ice:#a7d3ff;
  position:relative; container-type:inline-size; min-height:100%; color:var(--ink);
  background:radial-gradient(ellipse at 88% -15%,#243550,transparent 59%),var(--base);
  font:14px/1.55 system-ui,sans-serif;
  *{box-sizing:border-box}
  h1,h2,h3,p{margin:0}
  button,textarea,input{font:inherit;color:inherit;background:#151f2e;border:1px solid var(--line);border-radius:8px;padding:8px 12px;min-width:0}
  button{cursor:pointer;transition:background-color .16s,border-color .16s}
  button:hover,button[aria-pressed=true]{border-color:#6e97c1;background:#233651}
  button:disabled{opacity:.55;cursor:default}
  :focus-visible{outline:2px solid var(--ice);outline-offset:3px}
  .command-bar{position:sticky;top:0;z-index:1;display:flex;flex-wrap:wrap;align-items:center;gap:12px;padding:12px clamp(12px,3cqw,34px);background:#101824;border-bottom:1px solid var(--line)}
  .brand{display:grid;line-height:1.3}.brand strong{font-size:16px;letter-spacing:.015em}.brand span{color:var(--muted);font-size:11px;margin-top:3px}
  .toolbar{display:flex;gap:7px;margin-left:auto;flex-wrap:wrap}
  .logo{display:grid;place-items:center;width:34px;height:34px;border:1px solid #597da7;border-radius:10px;background:linear-gradient(145deg,#283b58,#172435);color:var(--ice);font-size:21px}
  .primary{background:#a7cfff;color:#102136;border-color:#a7cfff;font-weight:700}.primary:hover:not(:disabled){background:#c2deff}
  main{max-width:1360px;margin:auto;padding:0 clamp(12px,3cqw,34px) 24px}
  .work{min-width:0}
  .composer{display:grid;grid-template-rows:0fr;opacity:0;transform:translateY(-6px);transition:grid-template-rows .23s ease,opacity .18s ease,transform .23s ease}
  .composer[data-expanded=true]{grid-template-rows:1fr;opacity:1;transform:translateY(0)}
  .composer-clip{overflow:hidden;min-height:0}
  .composer form{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr) minmax(0,2fr) auto;gap:12px;align-items:end;padding:17px 5px}
  .composer label{display:grid;gap:5px;color:var(--muted)}
  .composer textarea{height:40px;resize:vertical}.composer input{height:40px;width:100%}
  .badge{color:var(--ice);background:#1b2a3b;border:1px solid #395576;padding:2px 9px;border-radius:999px;font-size:12px;overflow-wrap:anywhere}
  .muted,small{color:var(--muted);overflow-wrap:anywhere}
  .row{display:flex;align-items:center;gap:9px;flex-wrap:wrap}
  .panel{min-width:0;padding:20px 0;border-bottom:1px solid var(--line)}
  .overview{padding-top:clamp(22px,4cqw,46px)}
  .eyebrow{font-size:12px;color:var(--ice);font-weight:600;letter-spacing:.08em}
  .eyebrow span{color:#73859b;margin:0 5px}
  h1{font-size:clamp(27px,5cqw,46px);line-height:1.18;letter-spacing:-.04em;overflow-wrap:anywhere}
  .overview .row{margin:8px 0}
  .overview>p:not(.eyebrow){margin:4px 0}
  .chart-empty{display:flex;align-items:baseline;gap:10px;flex-wrap:wrap;margin-top:12px;color:var(--muted);font-size:12px}.chart-empty strong{color:var(--ink)}
  .alert{padding:12px 14px;margin:12px 0;border:1px solid #806751;border-radius:9px;background:#302922}.alert p{margin:5px 0}
  h2{font-size:17px;letter-spacing:.015em}
  .steps{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));position:relative;margin:10px 0;border-bottom:1px solid var(--line)}
  .steps::after{position:absolute;content:'';pointer-events:none;left:0;bottom:-1px;width:25%;height:2px;background:var(--ice);transform:translateX(calc(var(--step) * 100%));transition:transform .19s cubic-bezier(.2,.7,.2,1),opacity .14s}
  .steps[data-has-focus=false]::after{opacity:0}
  .steps button{border-color:transparent;border-radius:7px 7px 0 0;text-align:left;background:transparent;padding:8px 7px 10px;overflow-wrap:anywhere}
  .steps button:hover,.steps button[aria-pressed=true]{background:#23344a}
  .steps button[aria-pressed=true]{color:#c8e4ff}
  .step-number{display:inline-block;font-size:10px;color:var(--ice);margin-right:6px;font-variant-numeric:tabular-nums}
  .steps small{display:block;font-size:11px}
  .result{min-height:100px;padding-top:8px}
  .stage-content{animation:ta-stage-enter .19s ease-out both}
  .result h3{font-size:17px}.result p{margin:5px 0 8px}
  .phase-products{display:grid;gap:12px;margin-top:12px}
  .product{padding:9px 13px;border-left:2px solid #527699;background:#151f2d}
  .report{white-space:pre-wrap;overflow-wrap:anywhere}
  .task-list{padding-inline-start:20px}
  footer{color:var(--muted);font-size:12px;padding-top:15px}
  .run{display:grid;text-align:left;width:100%;margin:8px 0;overflow-wrap:anywhere}
  .history-tools{justify-content:space-between;margin:0 0 12px}
  .inspect{position:fixed;inset:0 0 0 auto;max-height:none;height:100%;width:min(440px,100vw);max-width:100%;margin:0;padding:20px;border:0;border-left:1px solid var(--line);color:var(--ink);background:#141e2c;overflow:auto;transform:translateX(100%);opacity:0;transition:transform .17s ease-in,opacity .17s,display .17s allow-discrete,overlay .17s allow-discrete}
  .inspect[open]{transform:none;opacity:1;transition-duration:.22s;transition-timing-function:ease-out}
  .inspect::backdrop{background:#080d16ab}
  .drawer-head{display:flex;justify-content:space-between;align-items:center;gap:10px;padding-bottom:12px;margin-bottom:12px;border-bottom:1px solid var(--line)}
  .inspect h3{margin-bottom:6px}
}
@starting-style{.ta-terminal .inspect[open]{transform:translateX(100%);opacity:0}}
@keyframes ta-stage-enter{from{opacity:0;transform:translateY(4px)}to{opacity:1;transform:none}}
@container (max-width:690px){
  .ta-terminal .composer form{grid-template-columns:repeat(2,minmax(0,1fr))}
}
@media(max-width:700px){
  .ta-terminal .inspect{inset:auto 0 0;height:min(75vh,640px);width:100%;border-left:0;border-top:1px solid #2b3749;border-radius:14px 14px 0 0;transform:translateY(100%)}
  .ta-terminal .inspect[open]{transform:none}
  @starting-style{.ta-terminal .inspect[open]{transform:translateY(100%)}}
}
@media(prefers-reduced-motion:reduce){.ta-terminal *,.ta-terminal *::before,.ta-terminal *::after{animation:none!important;transition:none!important;scroll-behavior:auto!important}}
@media(forced-colors:active){.ta-terminal .steps button[aria-pressed=true]{border-bottom:2px solid Highlight}.ta-terminal :focus-visible{outline-color:Highlight}}
`
