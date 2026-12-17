export const dataCss=`
.ta-terminal .data-manager{
  overflow:auto;min-height:0;min-width:0;background:var(--paper);padding:clamp(22px,4vw,50px);
  h1{font-size:clamp(31px,4vw,46px);margin:3px 0 5px}
  h2{font-size:20px}
  .data-intro,.data-meta,.data-summary p,.data-recent p{color:var(--muted);overflow-wrap:anywhere}
  .data-intro{font-size:15px;margin-bottom:17px}
  .data-summary{display:flex;justify-content:space-between;align-items:start;flex-wrap:wrap;gap:15px;border:1px solid color-mix(in srgb,var(--accent) 25%,var(--line));border-radius:12px;background:color-mix(in srgb,var(--picked) 55%,var(--surface));padding:17px 20px;margin-bottom:21px}
  .data-summary-title{display:flex;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:8px}
  .data-summary-title strong{font-size:17px;font-weight:550;overflow-wrap:anywhere}
  .badge,.data-missing,.data-neutral{display:inline-block;border-radius:999px;font-size:12px;padding:3px 9px;margin:0;white-space:nowrap}
  .data-neutral{background:var(--bubble);color:var(--muted)}
  .data-missing{color:var(--warning);background:color-mix(in srgb,var(--warning) 11%,var(--surface))}
  .data-columns{display:grid;grid-template-columns:minmax(0,1.6fr) minmax(0,1fr);gap:25px}
  .data-side{border-left:1px solid var(--line);padding-left:25px}
  .data-heading{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px}
  .data-meta{font-size:13px;margin:5px 0 10px}
  .data-table{overflow:auto}
  .data-coverage{width:100%;border-collapse:collapse;text-align:left}
  .data-coverage :is(th,td){border-bottom:1px solid var(--line);padding:8px 7px;font-size:13px}
  .data-coverage thead th,.data-coverage td{color:var(--muted);font-weight:450}
  .data-coverage tbody th{font-weight:550}
  .data-snapshots{margin-top:10px;font-size:13px}
  .data-snapshots summary{cursor:pointer;color:var(--accent)}
  .data-snapshots li{overflow-wrap:anywhere}
  .data-sync,.data-recent{margin-top:24px}
  .data-sync dl{display:grid;grid-template-columns:max-content 1fr;gap:6px 16px;margin:10px 0 7px}
  .data-sync dt{color:var(--muted)}.data-sync dd{margin:0}
  .data-source{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:9px 0;border-bottom:1px solid var(--line)}
  .data-source strong{font-weight:550}.data-source p{margin:2px 0 0}
  .data-schedule{display:flex;gap:10px;flex-wrap:wrap;align-items:end;margin-block:10px}
  .data-schedule label{display:grid;gap:4px;color:var(--muted);font-size:12px}
  .data-schedule input{max-width:132px;padding:4px 6px;border:1px solid var(--line);background:var(--surface);border-radius:7px}
  .data-accent{color:var(--accent);background:var(--picked)}
  .data-error{color:var(--warning);margin-bottom:12px}
  .data-message{min-height:22px;margin-top:8px}
}
.ta-terminal[data-narrow=true] .data-columns{grid-template-columns:minmax(0,1fr)}
.ta-terminal[data-narrow=true] .data-side{border-left:0;padding-left:0}
.ta-terminal .workspace[hidden]{display:none}
`
