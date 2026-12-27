// Styles of the HUD, injected once by hud.js (a string, so the module works with or without a CSS loader).
// Sober and technical: dark translucent panels, one accent colour (signal amber), DIN-style figures, min 14 px type.
// No backdrop-filter on purpose: blurring a WebGL canvas behind every panel each frame costs GPU time.

export const HUD_CSS = `
.lh{position:fixed;inset:0;z-index:20;pointer-events:none;overflow:hidden;user-select:none;-webkit-user-select:none;
  font:15px/1.35 -apple-system,BlinkMacSystemFont,"Segoe UI","Helvetica Neue",Arial,sans-serif;color:#e9ecee;
  -webkit-font-smoothing:antialiased;
  --acc:#f0b23e;--bg:rgba(12,15,18,.84);--bg2:rgba(255,255,255,.06);--line:rgba(255,255,255,.13);--dim:#a9b2b9;
  --warn:#f0b23e;--fault:#f0624d;--info:#8fb4cf;
  --din:"DIN Alternate","Bahnschrift","Roboto Condensed","Arial Narrow",-apple-system,"Segoe UI",Arial,sans-serif}
.lh *{box-sizing:border-box}
.lh [hidden]{display:none!important}
.lh-panel{background:var(--bg);border:1px solid var(--line);border-radius:3px;box-shadow:0 2px 14px rgba(0,0,0,.35)}
.lh-eyebrow{font:700 14px/1 var(--din);letter-spacing:.14em;text-transform:uppercase;color:var(--acc)}
.lh kbd{display:inline-block;min-width:26px;padding:2px 7px 1px;border:1px solid rgba(255,255,255,.3);
  border-bottom-width:2px;border-radius:3px;background:rgba(255,255,255,.07);font:700 14px/1.25 var(--din);
  letter-spacing:.03em;text-align:center;color:#f1f3f4;white-space:nowrap}
.lh button{font:inherit;color:inherit;cursor:pointer;pointer-events:auto}

/* crosshair, target label, prompt */
.lh-cross{position:absolute;left:50%;top:50%;width:5px;height:5px;margin:-2.5px 0 0 -2.5px;border-radius:50%;
  background:rgba(255,255,255,.9);box-shadow:0 0 0 1px rgba(0,0,0,.6)}
.lh-cross::after{content:"";position:absolute;inset:-8px;border:1.5px solid var(--acc);border-radius:50%;
  box-shadow:0 0 0 1px rgba(0,0,0,.45),inset 0 0 0 1px rgba(0,0,0,.45);opacity:0;transform:scale(.6);
  transition:opacity .12s,transform .12s}
.lh-cross.on::after{opacity:1;transform:none}
.lh-target{position:absolute;left:50%;top:calc(50% + 22px);transform:translateX(-50%);max-width:520px;
  padding:6px 12px 7px;text-align:center}
.lh-target-label{font:700 16px/1.25 var(--din);letter-spacing:.04em}
.lh-target-hint{margin-top:2px;font-size:14px;color:var(--dim)}
.lh-prompt{position:absolute;left:50%;top:68%;transform:translateX(-50%);padding:8px 14px;font-size:16px;
  white-space:nowrap;display:flex;align-items:center;gap:10px}

/* checklist card */
.lh-check{position:absolute;left:16px;top:16px;width:404px;max-height:calc(100% - 32px);display:flex;
  flex-direction:column;border-top:2px solid var(--acc)}
.lh-check-head{display:flex;align-items:center;gap:10px;padding:10px 12px 9px}
.lh-check-head .lh-eyebrow{flex:none}
.lh-check-title{flex:1;min-width:0;font:700 17px/1.2 var(--din);letter-spacing:.03em;white-space:nowrap;
  overflow:hidden;text-overflow:ellipsis}
.lh-check-count{flex:none;font:700 15px/1 var(--din);color:var(--dim);font-variant-numeric:tabular-nums}
.lh-bar{height:2px;background:rgba(255,255,255,.1)}
.lh-bar i{display:block;height:100%;width:0;background:var(--acc);transition:width .3s}
.lh-steps{list-style:none;margin:0;padding:4px 0;overflow:hidden;min-height:0}
.lh-step{display:grid;grid-template-columns:22px 26px 1fr;align-items:start;gap:0 6px;padding:5px 12px 5px 10px;
  border-left:3px solid transparent;color:#c9d0d5}
.lh-box{width:16px;height:16px;margin-top:2px;border:1.5px solid rgba(255,255,255,.45);border-radius:2px;
  position:relative}
.lh-step.done .lh-box{border-color:rgba(255,255,255,.3);background:rgba(255,255,255,.08)}
.lh-step.done .lh-box::after{content:"";position:absolute;left:4px;top:0;width:5px;height:10px;
  border:solid #dfe4e7;border-width:0 2px 2px 0;transform:rotate(42deg)}
.lh-n{font:700 15px/1.35 var(--din);color:var(--dim);text-align:right;padding-right:4px;
  font-variant-numeric:tabular-nums}
.lh-st{font-size:15px;line-height:1.35}
.lh-sd{display:none;margin-top:3px;font-size:14px;line-height:1.4;color:#d5dade}
.lh-step.done{color:#939da5}
.lh-step.todo{color:#99a3ab}
.lh-step.cur{background:rgba(240,178,62,.11);border-left-color:var(--acc);color:#fff;padding-top:7px;
  padding-bottom:8px}
.lh-step.cur .lh-box{border-color:var(--acc)}
.lh-step.cur .lh-n{color:var(--acc)}
.lh-step.cur .lh-st{font-weight:600}
.lh-step.cur .lh-sd{display:block}
.lh-sw{display:none;margin-top:1px;font-size:14px;line-height:1.35;color:var(--dim)}
.lh-step.cur .lh-sw{display:block}
.lh-watch{margin-top:6px;font:700 16px/1.3 var(--din);letter-spacing:.03em;color:#fff;
  font-variant-numeric:tabular-nums}
.lh-guide{display:flex;align-items:center;gap:8px;margin:8px 0 0 -2px;padding:6px 9px 6px 8px;
  border:1px solid rgba(240,178,62,.42);border-radius:3px;background:rgba(0,0,0,.3);font-size:15px;line-height:1.3;
  font-weight:400;color:#fff}
.lh-guide-t{flex:1;min-width:0}
.lh-guide-d{flex:none;font:700 15px/1 var(--din);color:var(--acc);white-space:nowrap;font-variant-numeric:tabular-nums}
.lh-guide-line{display:flex;align-items:center;gap:10px;padding:8px 14px;font-size:16px;white-space:nowrap;
  border-left:3px solid var(--acc)}
.lh-check-tools{display:flex;justify-content:flex-end;padding:5px 8px 6px;border-top:1px solid var(--line)}
.lh-hints{display:flex;align-items:center;gap:7px;padding:2px 4px;border:0;background:none;font-size:14px;
  color:var(--dim)}
.lh-hints:hover{color:#fff}
.lh-hints.off span{opacity:.75}
.lh-check.collapsed .lh-check-tools{display:none}
.lh-more{padding:3px 12px 3px 67px;font-size:14px;color:#8a949c}
.lh-check-foot{padding:9px 12px 11px;border-top:1px solid var(--line)}
.lh-done-line{font:700 15px/1.3 var(--din);letter-spacing:.05em;color:var(--acc);text-transform:uppercase}
.lh-offers{display:flex;flex-direction:column;gap:6px;margin-top:8px}
.lh-offer{display:flex;align-items:center;gap:10px;padding:6px 10px;border:1px solid var(--line);border-radius:3px;
  background:var(--bg2);text-align:left;font-size:15px}
.lh-offer:hover{border-color:var(--acc)}
.lh-offer span{color:var(--dim);font-size:14px;margin-right:2px}
.lh-check.collapsed .lh-steps,.lh-check.collapsed .lh-check-foot,.lh-check.collapsed .lh-more,
.lh-check.collapsed .lh-bar{display:none}
.lh-check-mini{display:none;padding:0 12px 10px 12px;font-size:15px;color:#e9ecee}
.lh-check.collapsed .lh-check-mini{display:block}

/* status strip */
.lh-bottom{position:absolute;left:50%;bottom:16px;transform:translateX(-50%);display:flex;flex-direction:column;
  align-items:center;gap:8px;width:max-content;max-width:calc(100% - 232px)}
.lh-status{display:flex;flex-direction:column;align-items:stretch}
.lh-status-row{display:flex;flex-wrap:wrap}
.lh-cell{padding:8px 14px 8px;border-left:1px solid var(--line);min-width:96px}
.lh-cell:first-child{border-left:0}
.lh-cell-l{font:700 14px/1 var(--din);letter-spacing:.09em;text-transform:uppercase;color:var(--dim);
  white-space:nowrap}
.lh-cell-v{margin-top:5px;font:700 24px/1 var(--din);font-variant-numeric:tabular-nums;white-space:nowrap}
.lh-cell-v small{font:700 14px/1 var(--din);color:var(--dim);margin-left:5px;letter-spacing:.04em}
.lh-inhibit{padding:7px 16px;border-top:1px solid var(--line);font-size:14px;color:var(--warn);display:flex;
  gap:8px;align-items:baseline}
.lh-inhibit b{font:700 14px/1 var(--din);letter-spacing:.09em;text-transform:uppercase}

/* system-view menu */
.lh-right{position:absolute;right:16px;top:16px;display:flex;flex-direction:column;align-items:flex-end;gap:8px}
.lh-map{padding:0;line-height:0}
.lh-map-canvas{display:block}
.lh-map-head{display:none;align-items:center;gap:10px;padding:10px 14px 0;line-height:1.2}
.lh-map-title{flex:1;font:700 17px/1.2 var(--din);letter-spacing:.03em}
.lh-map-hint{font-size:14px;color:var(--dim)}
.lh-map.large{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);background:rgba(12,15,18,.97);
  border-top:2px solid var(--acc)}
.lh-map.large .lh-map-head{display:flex}
.lh-stop{width:302px;padding:8px 12px 9px}
.lh-stop-row{display:flex;align-items:baseline;gap:9px}
.lh-stop-name{flex:1;min-width:0;font:700 17px/1.2 var(--din);letter-spacing:.03em;white-space:nowrap;overflow:hidden;
  text-overflow:ellipsis}
.lh-stop-dist{flex:none;font:700 17px/1.2 var(--din);font-variant-numeric:tabular-nums;white-space:nowrap}
.lh-stop-dist.past{color:var(--warn)}
.lh-stop-line{margin-top:3px;font-size:14px;line-height:1.35;color:var(--dim)}
.lh-stop-line.act{color:#fff}
.lh-stop-bar{display:flex;align-items:center;gap:6px;margin-top:7px}
.lh-stop-track{flex:1;height:10px;border:1px solid rgba(255,255,255,.3);border-radius:2px;background:
  repeating-linear-gradient(90deg,transparent 0 calc(25% - 1px),rgba(255,255,255,.3) calc(25% - 1px) 25%)}
.lh-stop-track i{display:block;height:100%;width:0;background:var(--acc);opacity:.92}
.lh-stop-bar b{flex:none;width:18px;height:18px;border:1.5px solid #fff;border-radius:2px;background:#101316;
  font:700 14px/15px var(--din);text-align:center;color:#fff}
.lh-coach{width:302px;padding:6px 12px 7px;font-size:14px;line-height:1.35;color:#dfe4e7}
.lh-menu{width:332px;pointer-events:auto;
  border-top:2px solid var(--acc)}
.lh-menu-head{padding:11px 12px 9px;display:flex;align-items:baseline;gap:10px}
.lh-menu-title{font:700 17px/1.2 var(--din);letter-spacing:.03em}
.lh-menu-list{list-style:none;margin:0;padding:0 0 4px}
.lh-sys{display:grid;grid-template-columns:30px 1fr auto;align-items:center;gap:0 8px;width:100%;
  padding:7px 12px 7px 9px;border:0;border-left:3px solid transparent;background:none;text-align:left;font-size:15px;
  color:#d3d9dd}
.lh-sys:hover{background:rgba(255,255,255,.05)}
.lh-sys.hi{background:rgba(255,255,255,.07);color:#fff}
.lh-sys.act{border-left-color:var(--acc);background:rgba(240,178,62,.11);color:#fff;font-weight:600}
.lh-sys-tag{font:700 14px/1 var(--din);letter-spacing:.08em;color:var(--acc);text-transform:uppercase;opacity:0}
.lh-sys.act .lh-sys-tag{opacity:1}
.lh-sys-desc{grid-column:2 / 4;display:none;margin-top:3px;font-size:14px;font-weight:400;line-height:1.4;
  color:var(--dim)}
.lh-sys.hi .lh-sys-desc,.lh-sys.act .lh-sys-desc{display:block}
.lh-menu-foot{padding:9px 12px 10px;border-top:1px solid var(--line);font-size:14px;color:var(--dim);
  display:flex;flex-wrap:wrap;gap:6px 14px}
.lh-menu-foot span{white-space:nowrap}

/* toasts */
.lh-toasts{position:absolute;left:50%;top:16px;width:430px;margin-left:-215px;display:flex;flex-direction:column;gap:6px;
  align-items:stretch}
.lh-toast{display:grid;grid-template-columns:auto 1fr;gap:1px 10px;padding:7px 12px 8px;
  border-left:3px solid var(--info);opacity:1;transition:opacity .5s,transform .25s}
.lh-toast.in{opacity:0;transform:translateY(-8px)}
.lh-toast.out{opacity:0}
.lh-toast-l{font:700 14px/1.4 var(--din);letter-spacing:.09em;text-transform:uppercase;color:var(--info)}
.lh-toast-t{font-size:15px;line-height:1.35}
.lh-toast.warn{border-left-color:var(--warn)}
.lh-toast.warn .lh-toast-l{color:var(--warn)}
.lh-toast.fault{border-left-color:var(--fault)}
.lh-toast.fault .lh-toast-l{color:var(--fault)}

/* key legend */
.lh-legend{position:absolute;right:16px;bottom:16px;padding:6px 10px;display:flex;gap:14px;font-size:14px;
  color:var(--dim)}
.lh-legend span{white-space:nowrap}
.lh-legend kbd{margin-right:5px}

/* help card and start screen */
.lh-veil{position:absolute;inset:0;background:rgba(7,9,11,.6);pointer-events:auto;display:flex;
  align-items:center;justify-content:center}
.lh-help{background:rgba(12,15,18,.97);width:min(880px,calc(100% - 48px));max-height:calc(100% - 48px);overflow:auto;border-top:2px solid var(--acc)}
.lh-help-head{display:flex;align-items:center;gap:12px;padding:14px 18px 8px}
.lh-help-title{flex:1;font:700 20px/1.2 var(--din);letter-spacing:.03em}
.lh-help-close{font-size:14px;color:var(--dim)}
.lh-keys{columns:2;column-gap:28px;padding:2px 18px 14px}
.lh-keys-group{break-inside:avoid;margin:10px 0 4px;font:700 14px/1 var(--din);letter-spacing:.12em;
  text-transform:uppercase;color:var(--acc)}
.lh-key{break-inside:avoid;display:grid;grid-template-columns:132px 1fr;gap:10px;align-items:baseline;
  padding:4px 0;border-bottom:1px solid rgba(255,255,255,.06);font-size:15px}
.lh-key-k{display:flex;flex-wrap:wrap;gap:4px;align-items:center;color:var(--dim);font-size:14px}

.lh-start{background:rgba(7,9,11,.74)}
.lh-start-in{width:min(820px,calc(100% - 48px));max-height:100%;overflow:auto;padding:24px 0}
.lh-start h1{margin:10px 0 0;font:700 46px/1.05 var(--din);letter-spacing:.02em;text-transform:uppercase}
.lh-start-sub{margin:12px 0 0;max-width:680px;font-size:17px;line-height:1.5;color:#d6dbdf}
.lh-specs{display:flex;margin:22px 0 0;border:1px solid var(--line);border-radius:3px;background:var(--bg)}
.lh-specs div{flex:1;padding:9px 12px 10px;border-left:1px solid var(--line)}
.lh-specs div:first-child{border-left:0}
.lh-specs dt{font:700 14px/1 var(--din);letter-spacing:.08em;text-transform:uppercase;color:var(--dim);
  white-space:nowrap}
.lh-specs dd{margin:6px 0 0;font:700 19px/1 var(--din);white-space:nowrap}
.lh-start-card{margin-top:14px;padding:12px 16px 12px}
.lh-start-card .lh-keys{padding:6px 0 0}
.lh-start-go{display:flex;align-items:center;gap:18px;margin-top:20px}
.lh-start-btn{padding:11px 34px 10px;border:0;border-radius:3px;background:var(--acc);color:#14100a!important;
  font:700 20px/1.2 var(--din)!important;letter-spacing:.1em;text-transform:uppercase}
.lh-start-btn:hover,.lh-start-btn:focus-visible{background:#ffc75a;outline:2px solid #fff;outline-offset:2px}
.lh-start-hint{font-size:14px;color:var(--dim);max-width:460px;line-height:1.45}
.lh-pause-card{display:flex;flex-direction:column;gap:12px;width:300px;padding:22px 24px 20px}
.lh-pause-title{font:700 26px/1 var(--din);letter-spacing:.06em;text-transform:uppercase;margin-bottom:4px}
.lh-pause-btn{padding:10px 34px 9px;border:1px solid var(--line);border-radius:3px;background:rgba(255,255,255,.06);
  font:700 20px/1.2 var(--din)!important;letter-spacing:.1em;text-transform:uppercase}
.lh-pause-btn:hover,.lh-pause-btn:focus-visible{background:rgba(255,255,255,.16);outline:2px solid #fff;outline-offset:2px}
`
