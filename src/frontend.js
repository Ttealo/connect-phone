import { STATUSES, PALETTE, splitThread, threadKey, fmtHM, fmtDay, dayKey, colorOf } from './core.js';

// 커넥트폰 화면. 2026-12-08 Claude.
// 폰 창: 넓은 화면은 떠 있는 폰(createFloatWidget), 좁은 화면은 앱 화면 전체(mountApp), 안 되면 오른쪽 붙이기(dock).
// 실행: 입력창 부가 버튼 「커넥트폰」 / 서랍 탭 「커넥트폰」(설정·폰 기억·본편에 넣는 글 보기).

const LS = 'connect_phone';
const lsGet = (k, d) => { try { const v = localStorage.getItem(`${LS}.${k}`); return v == null ? d : JSON.parse(v); } catch { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(`${LS}.${k}`, JSON.stringify(v)); } catch {} };

function el(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') node.className = v;
    else if (k === 'text') node.textContent = v;
    else if (k === 'html') node.innerHTML = v; // 우리 코드의 고정 SVG에만 쓴다
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else if (k === 'style' || k === 'list' || k === 'form') node.setAttribute(k, v);
    else if (k in node) { try { node[k] = v; } catch { node.setAttribute(k, v); } } else node.setAttribute(k, v);
  }
  for (const c of [].concat(children)) if (c !== null && c !== undefined && c !== false) node.append(c);
  return node;
}

const I = {
  phone: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="6" y="2" width="12" height="20" rx="3"/><path d="M11 18h2"/></svg>',
  chat: '<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><path d="M4 4h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-5 4v-4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z"/></svg>',
  back: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M15 5l-7 7 7 7"/></svg>',
  send: '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M3 20l18-8L3 4v6l12 2-12 2z"/></svg>',
  people: '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><circle cx="9" cy="8" r="4"/><path d="M1 21c0-4 4-6 8-6s8 2 8 6z"/><circle cx="18" cy="9" r="3"/><path d="M17 14c3 0 6 2 6 5h-4"/></svg>',
  plus: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  redo: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M20 12a8 8 0 1 1-3-6.2M20 4v5h-5"/></svg>',
};
const G = (d, extra = '') => `<svg viewBox="0 0 24 24" width="28" height="28" fill="#fff" ${extra}>${d}</svg>`;
const GLYPH = {
  msg: G('<path d="M4 4.5h16a2.5 2.5 0 0 1 2.5 2.5v9a2.5 2.5 0 0 1-2.5 2.5H10l-4.5 3.5V18.5H4A2.5 2.5 0 0 1 1.5 16V7A2.5 2.5 0 0 1 4 4.5z"/><circle cx="8" cy="11.5" r="1.5" fill="#5b6cf5"/><circle cx="12" cy="11.5" r="1.5" fill="#5b6cf5"/><circle cx="16" cy="11.5" r="1.5" fill="#5b6cf5"/>'),
  sms: G('<rect x="2.5" y="5" width="19" height="14" rx="3"/><path d="M4 7.5l8 6 8-6" fill="none" stroke="#1fae6a" stroke-width="2" stroke-linecap="round"/>'),
  me: G('<circle cx="12" cy="8.5" r="4.5"/><path d="M3.5 21c.8-4.5 4.3-7 8.5-7s7.7 2.5 8.5 7z"/>'),
  clock: G('<circle cx="12" cy="12" r="9.5"/><path d="M12 7v5.5l3.5 2" fill="none" stroke="#f08a1c" stroke-width="2.2" stroke-linecap="round"/>'),
  people: G('<circle cx="9" cy="8.5" r="3.8"/><path d="M1.8 20.5c.6-4 3.6-6 7.2-6s6.6 2 7.2 6z"/><circle cx="17.3" cy="9.3" r="2.9" opacity=".8"/><path d="M16.6 13.8c3 .1 5.2 2 5.6 5.2h-4.3" opacity=".8"/>'),
  sns: G('<path d="M12 21s-8.5-5.2-8.5-11A4.8 4.8 0 0 1 12 7.3 4.8 4.8 0 0 1 20.5 10c0 5.8-8.5 11-8.5 11z"/>'),
  board: G('<rect x="4" y="3" width="16" height="18" rx="3"/><path d="M8 8h8M8 12h8M8 16h5" stroke="#8b5cf6" stroke-width="2" stroke-linecap="round"/>'),
  web: G('<circle cx="12" cy="12" r="9.5"/><path d="M2.5 12h19M12 2.5c3 3 3 16 0 19M12 2.5c-3 3-3 16 0 19" fill="none" stroke="#2f7cf6" stroke-width="1.6"/>'),
};
// bg: 위→아래 두 색(글로시 그라디언트)
const APPS = [
  { id: 'msg', name: '메신저', bg: ['#8c9bff', '#4a55e8'] },
  { id: 'sms', name: '문자', bg: ['#5fe3a1', '#14a35f'] },
  { id: 'me', name: '나', bg: ['#ff9ad0', '#e2408f'] },
  { id: 'clock', name: '시계', bg: ['#ffd36b', '#f08a1c'] },
  { id: 'people', name: '사람', bg: ['#62e6d3', '#11a597'] },
  { id: 'sns', name: 'SNS', bg: ['#ff9f7a', '#f2456b'], soon: true },
  { id: 'board', name: '커뮤니티', bg: ['#c7a6ff', '#8b5cf6'], soon: true },
  { id: 'web', name: '웹', bg: ['#8cc6ff', '#2f7cf6'], soon: true },
];
const DOCK = ['msg', 'sms', 'web', 'clock'];
const NAV = {
  recent: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M7 5v14M12 5v14M17 5v14"/></svg>',
  home: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2"><rect x="5" y="5" width="14" height="14" rx="5"/></svg>',
  back: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M15 5l-7 7 7 7"/></svg>',
  wifi: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M2.5 9a14 14 0 0 1 19 0M5.5 12.5a9.5 9.5 0 0 1 13 0M8.6 16a5 5 0 0 1 6.8 0"/><circle cx="12" cy="19.2" r="1.3" fill="currentColor" stroke="none"/></svg>',
  signal: '<svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor"><rect x="3" y="15" width="3.4" height="6" rx="1"/><rect x="8.2" y="11" width="3.4" height="10" rx="1"/><rect x="13.4" y="7" width="3.4" height="14" rx="1"/><rect x="18.6" y="3" width="3.4" height="18" rx="1"/></svg>',
};
const STATUS_COLOR = { 온라인: '#23a55a', 자리비움: '#f0b232', 방해금지: '#f23f43', 오프라인: '#80848e' };

const CSS = `
.cp-root{--wall:radial-gradient(70% 38% at 50% 34%,#4b5878 0 60%,#0000 61%),radial-gradient(110% 60% at 50% 34%,#5d6787 0 60%,#0000 61%),radial-gradient(150% 85% at 50% 34%,#6f7398 0 58%,#0000 59%),linear-gradient(170deg,#7a7ea6 0%,#5e6a8e 45%,#6c6a9c 100%);--bg:#313338;--bg2:#2b2d31;--bg3:#1e1f22;--txt:#dbdee1;--mut:#949ba4;--acc:#5865f2;--hov:#35373c;font-family:"gg sans","Noto Sans KR","Pretendard",system-ui,sans-serif;color:var(--txt);height:100%;display:flex;flex-direction:column;background:#111214;border-radius:inherit;overflow:hidden;font-size:14px}
.cp-root *{box-sizing:border-box}
.cp-root button{font:inherit;color:inherit;background:none;border:0;cursor:pointer}
.cp-root input,.cp-root textarea,.cp-root select{font:inherit;color:var(--txt);background:var(--bg3);border:1px solid #0000;border-radius:6px;padding:7px 9px;width:100%}
.cp-root textarea{resize:vertical}
.cp-root input:focus,.cp-root textarea:focus,.cp-root select:focus{outline:2px solid var(--acc);outline-offset:-1px}
.cp-bar{display:flex;align-items:center;gap:6px;padding:9px 18px 5px;font-size:13px;font-weight:600;color:#fff;background:#111214;flex:0 0 auto;cursor:move;letter-spacing:.2px}
.cp-bar svg{display:block}
.cp-batt{font-size:10px;font-weight:800;background:#fff;color:#2b2f45;border-radius:7px;padding:1px 5px;line-height:13px}
.cp-root.cp-h{background:var(--wall)}
.cp-root.cp-h .cp-bar,.cp-root.cp-h .cp-homebar{background:transparent;text-shadow:0 1px 2px #0004}
.cp-root.cp-h .cp-screen{background:transparent}
.cp-bar .cp-grow{text-align:center;color:var(--mut);font-weight:500;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.cp-x{font-size:15px;line-height:1;padding:2px 4px;color:var(--mut)!important}
.cp-screen{flex:1;min-height:0;display:flex;flex-direction:column;background:var(--bg);position:relative}
.cp-homebar{flex:0 0 44px;display:flex;justify-content:space-around;align-items:center;background:#111214;padding:0 30px}
.cp-homebar button{color:#e9ebf5!important;padding:8px 14px!important;border-radius:14px;display:flex}
.cp-homebar button:hover{background:#ffffff1f!important}
.cp-grow{flex:1;min-width:0}
.cp-row{display:flex;align-items:center;gap:8px}
.cp-col{display:flex;flex-direction:column;gap:8px}
.cp-scroll{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain}
.cp-pad{padding:12px 14px}
.cp-mut{color:var(--mut);font-size:12px}
.cp-err{background:#f23f4322;color:#ff8a8c;padding:8px 12px;font-size:12px}
.cp-btn{background:var(--acc)!important;color:#fff!important;border-radius:6px!important;padding:8px 14px!important;font-weight:600}
.cp-btn.cp-sec{background:#4e5058!important}
.cp-btn.cp-danger{background:#da373c!important}
.cp-btn:disabled{opacity:.5;cursor:default}
.cp-link{color:#00a8fc!important;font-size:12px}
.cp-home{flex:1;min-height:0;display:flex;flex-direction:column;padding:6% 7% 4px;gap:14px;overflow-y:auto}
.cp-wid{display:grid;grid-template-columns:1fr 1.05fr;gap:12px;margin-top:auto}
.cp-gl{position:relative;overflow:hidden;box-shadow:0 10px 24px #1b1f3a40,inset 0 1px 0 #ffffffb0,inset 0 -1px 0 #0000001a}
.cp-gl::after{content:"";position:absolute;inset:0 0 52% 0;background:linear-gradient(#ffffff55,#ffffff00);pointer-events:none;border-radius:inherit}
.cp-root .cp-wsq{grid-row:span 2;border-radius:26px;padding:14px 15px;color:#fff;background:linear-gradient(160deg,#6db4ff 0%,#3f8ff0 60%,#3b7fe3 100%);display:flex;flex-direction:column;min-height:150px;text-align:left}
.cp-wsq .cp-orb{position:absolute;right:12px;top:10px;width:42px;height:42px;border-radius:50%;background:radial-gradient(circle at 38% 35%,#fff3b0,#ffd23f 55%,#f5b400);box-shadow:0 0 0 5px #ffffff2e,0 4px 10px #0003}
.cp-wsq .cp-big{margin-top:auto;font-size:30px;font-weight:700;letter-spacing:-.5px}
.cp-wsq .cp-wl{font-size:12px;opacity:.92;line-height:1.35;overflow:hidden;text-overflow:ellipsis;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}
.cp-pill{border-radius:30px;padding:10px 14px;text-align:center;color:#1d2140;background:linear-gradient(120deg,#c3d2ff 0%,#dfe6ff 45%,#c8fbef 100%)}
.cp-pill .cp-pt{font-size:12px;font-weight:600;opacity:.85}
.cp-pill .cp-pg{font-size:16px;font-weight:800;letter-spacing:-.3px}
.cp-stat{border-radius:30px;padding:9px 14px;background:linear-gradient(180deg,#eef0f8,#d9dcea);color:#1d2140;display:flex;flex-direction:column;gap:3px;font-size:12px;font-weight:700;text-align:left}
.cp-stat span{display:flex;align-items:center;gap:7px}
.cp-stat i{width:14px;height:14px;border-radius:50%;display:inline-block;box-shadow:inset 0 1px 0 #fff8}
.cp-root .cp-search{border-radius:30px;background:linear-gradient(#fff,#eef0f6);color:#2b2f45;display:flex;align-items:center;gap:10px;padding:9px 12px;text-align:left;box-shadow:0 8px 20px #1b1f3a30,inset 0 1px 0 #fff}
.cp-search .cp-grow{font-size:13px;color:#555b75;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.cp-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:14px 6px}
.cp-app{display:flex;flex-direction:column;align-items:center;gap:6px;font-size:12px;color:#fff;position:relative;text-shadow:0 1px 3px #0006}
.cp-app .cp-ic{width:56px;height:56px;border-radius:19px;display:flex;align-items:center;justify-content:center}
.cp-app .cp-ic svg{position:relative;z-index:1;filter:drop-shadow(0 1px 1px #0002)}
.cp-app.cp-soon .cp-ic{filter:saturate(.55);opacity:.7}
.cp-app.cp-soon span{opacity:.7}
.cp-dots{display:flex;justify-content:center;gap:7px;align-items:center}
.cp-dots i{width:6px;height:6px;border-radius:50%;background:#ffffff80}
.cp-dots i.cp-on{background:#fff;width:7px;height:7px}
.cp-dock{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;padding:10px 4px 2px}
.cp-dock .cp-app span:not(.cp-badge){display:none}
.cp-badge{position:absolute;top:-5px;right:2px;background:linear-gradient(#ff6b6e,#e5383b);color:#fff;border-radius:10px;min-width:20px;height:20px;font-size:11px;font-weight:800;display:flex;align-items:center;justify-content:center;padding:0 5px;box-shadow:0 2px 6px #0004,inset 0 1px 0 #fff6;z-index:2;text-shadow:none}
.cp-big{font-size:54px;font-weight:300;color:#fff;letter-spacing:-1px;line-height:1}
.cp-date{color:#e3e5e8;font-size:14px;margin-top:6px}
.cp-place{color:#c9cdfb;font-size:12px;margin-top:4px}
.cp-msgr{flex:1;min-height:0;display:flex}
.cp-rail{flex:0 0 62px;background:var(--bg3);display:flex;flex-direction:column;align-items:center;gap:8px;padding:10px 0;overflow-y:auto}
.cp-sv{width:44px;height:44px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:15px;color:#fff;background:var(--bg);transition:border-radius .15s;position:relative;flex:0 0 auto}
.cp-sv:hover,.cp-sv.cp-on{border-radius:14px}
.cp-sv.cp-on::before{content:"";position:absolute;left:-10px;width:4px;height:36px;border-radius:0 4px 4px 0;background:#fff}
.cp-sv .cp-dot{position:absolute;right:-2px;bottom:-2px;width:14px;height:14px;border-radius:50%;background:#f23f43;border:3px solid var(--bg3)}
.cp-sep{width:30px;height:2px;background:var(--bg);border-radius:1px}
.cp-list{flex:1;min-width:0;background:var(--bg2);display:flex;flex-direction:column}
.cp-lh{padding:12px 12px 10px;font-weight:700;font-size:15px;color:#f2f3f5;border-bottom:1px solid #1f2023;display:flex;align-items:center;gap:6px}
.cp-item{display:flex;align-items:center;gap:9px;padding:7px 10px;margin:1px 6px;border-radius:6px;color:var(--mut);text-align:left;width:calc(100% - 12px)}
.cp-item:hover{background:var(--hov);color:var(--txt)}
.cp-item.cp-unread{color:#fff;font-weight:600}
.cp-item .cp-sub{font-size:12px;color:var(--mut);overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font-weight:400}
.cp-cat{font-size:11px;font-weight:700;color:var(--mut);text-transform:uppercase;padding:14px 12px 4px;letter-spacing:.3px}
.cp-av{flex:0 0 auto;border-radius:50%;display:flex;align-items:center;justify-content:center;color:#fff;font-weight:700;position:relative}
.cp-av .cp-st{position:absolute;right:-2px;bottom:-2px;border-radius:50%;border:3px solid var(--bg2)}
.cp-vc{padding:2px 10px 4px 34px;display:flex;flex-direction:column;gap:3px}
.cp-vc .cp-row{font-size:12px;color:var(--mut)}
.cp-chat{flex:1;min-height:0;display:flex;flex-direction:column}
.cp-ch{display:flex;align-items:center;gap:8px;padding:9px 10px;border-bottom:1px solid #1f2023;background:var(--bg);flex:0 0 auto}
.cp-ch b{color:#f2f3f5;font-size:15px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.cp-ib{color:var(--mut)!important;display:flex;align-items:center;padding:4px!important;border-radius:4px}
.cp-ib:hover{color:#fff!important;background:var(--hov)!important}
.cp-msgs{flex:1;min-height:0;overflow-y:auto;padding:8px 0 4px;overscroll-behavior:contain}
.cp-day{display:flex;align-items:center;gap:8px;color:var(--mut);font-size:11px;font-weight:600;margin:14px 12px 6px}
.cp-day::before,.cp-day::after{content:"";flex:1;height:1px;background:#3f4147}
.cp-g{display:flex;gap:10px;padding:6px 12px 2px}
.cp-g:hover{background:#2e3035}
.cp-g .cp-body{flex:1;min-width:0}
.cp-nm{font-weight:600;font-size:14px}
.cp-tm{color:var(--mut);font-size:11px;margin-left:6px}
.cp-tag{font-size:10px;background:#5865f233;color:#c9cdfb;border-radius:3px;padding:0 4px;margin-left:6px;vertical-align:1px}
.cp-ln{white-space:pre-wrap;word-break:break-word;line-height:1.38;padding:1px 0}
.cp-typing{font-size:12px;color:var(--mut);padding:2px 14px 4px;height:20px}
.cp-comp{display:flex;align-items:flex-end;gap:6px;padding:6px 10px 10px;background:var(--bg)}
.cp-comp textarea{background:#383a40;border-radius:8px;padding:9px 11px;min-height:40px;max-height:120px;resize:none;border:0}
.cp-send{color:#fff!important;background:var(--acc)!important;border-radius:50%!important;width:38px;height:38px;display:flex!important;align-items:center;justify-content:center;flex:0 0 auto}
.cp-members{position:absolute;inset:0 0 0 auto;width:72%;background:var(--bg2);box-shadow:-4px 0 16px #0008;display:flex;flex-direction:column;z-index:2}
.cp-card{background:var(--bg2);border-radius:10px;overflow:hidden}
.cp-banner{height:70px}
.cp-meav{margin:-36px 0 0 14px;border:6px solid var(--bg2)}
.cp-f{display:flex;flex-direction:column;gap:4px;font-size:12px;color:var(--mut);font-weight:600}
.cp-chips{display:flex;flex-wrap:wrap;gap:6px}
.cp-chip{background:#4e5058!important;color:#fff!important;border-radius:14px!important;padding:5px 11px!important;font-size:12px}
.cp-chip.cp-on{background:var(--acc)!important}
.cp-log{font-size:12px;color:var(--mut);display:flex;justify-content:space-between;border-bottom:1px solid #3f4147;padding:5px 0}
.cp-center{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;text-align:center;padding:24px}
.cp-drawer{padding:12px;display:flex;flex-direction:column;gap:12px;font-size:13px}
.cp-drawer h4{margin:6px 0 0;font-size:13px}
.cp-drawer pre{white-space:pre-wrap;font-size:11px;background:var(--lumiverse-fill-subtle,#0002);padding:8px;border-radius:6px;max-height:360px;overflow:auto}
.cp-drawer label{display:flex;flex-direction:column;gap:3px;font-size:12px}
.cp-drawer input,.cp-drawer select,.cp-drawer textarea{font:inherit;padding:5px 7px}
.cp-dbtn{padding:6px 10px;border-radius:6px;border:1px solid var(--lumiverse-border,#8884);background:var(--lumiverse-fill-subtle,#0001);color:inherit;cursor:pointer}
.cp-dbtn.cp-p{background:#5865f2;color:#fff;border-color:#5865f2}
`;

function avatar(name, color, size = 36, status) {
  const a = el('div', { class: 'cp-av', style: `width:${size}px;height:${size}px;background:${color || colorOf(name)};font-size:${Math.round(size * 0.42)}px` }, [String(name || '?').trim().slice(0, 1)]);
  if (status) a.append(el('span', { class: 'cp-st', style: `width:${Math.round(size * 0.42)}px;height:${Math.round(size * 0.42)}px;background:${STATUS_COLOR[status] || STATUS_COLOR.오프라인}` }));
  return a;
}

export function setup(ctx) {
  // ── 백엔드 요청 ──
  const waits = new Map();
  let seq = 0;
  const offBack = ctx.onBackendMessage((msg) => {
    if (!msg) return;
    if (!msg.requestId) {
      if (msg.type === 'changed' && msg.chatId === S.chatId) refreshSoon();
      if (msg.type === 'error' && msg.chatId === S.chatId) { S.error = `답장 실패: ${msg.error}`; render(); }
      return;
    }
    const w = waits.get(msg.requestId);
    if (!w) return;
    waits.delete(msg.requestId);
    if (msg.ok) w.resolve(msg); else w.reject(new Error(msg.error || '실패'));
  });
  const ask = (type, extra = {}, timeout = 30000) => new Promise((resolve, reject) => {
    const requestId = `cp${Date.now()}_${seq++}`;
    waits.set(requestId, { resolve, reject });
    ctx.sendToBackend({ requestId, type, ...extra });
    setTimeout(() => { if (waits.delete(requestId)) reject(new Error('응답 없음')); }, timeout);
  });

  // ── 상태 ──
  const S = {
    chatId: '', d: null, error: '', loading: false,
    screen: lsGet('screen', 'home'), server: lsGet('server', 'dm'), thread: '', members: false,
    edit: null, // 편집 중인 폼 {kind:'server'|'person', ...}
    drafts: {}, seen: lsGet('seen', {}),
  };
  const save = () => { lsSet('screen', S.screen === 'chat' ? 'msg' : S.screen); lsSet('server', S.server); };
  const hist = [];
  const go = (screen, extra = {}) => {
    if (screen === 'home') hist.length = 0;
    else if (screen !== S.screen || extra.thread !== undefined) hist.push({ screen: S.screen, server: S.server, thread: S.thread });
    if (hist.length > 30) hist.shift();
    Object.assign(S, { screen, members: false, edit: null, error: '' }, extra); save(); render();
  };
  const goBack = () => {
    if (S.edit) { S.edit = null; render(); return; }
    const h = hist.pop();
    if (!h) { go('home'); return; }
    Object.assign(S, { screen: h.screen, server: h.server, thread: h.thread, members: false, edit: null, error: '' }); save(); render();
  };

  const activeChatId = () => { try { return ctx.getActiveChat?.()?.chatId || ''; } catch { return ''; } };
  async function refresh(create = false) {
    const id = activeChatId();
    if (id !== S.chatId) { S.chatId = id; S.thread = ''; if (S.screen === 'chat') S.screen = 'msg'; }
    if (!id) { S.d = null; render(); drawer.render(); return; }
    S.loading = true;
    try {
      S.d = (await ask('state', { chatId: id, create }));
      S.error = '';
    } catch (e) { S.error = e.message; }
    S.loading = false;
    render();
    drawer.render();
  }
  let refreshTimer = null;
  const refreshSoon = () => { clearTimeout(refreshTimer); refreshTimer = setTimeout(() => refresh(), 250); };
  const act = async (fn) => {
    try { const r = await fn(); if (r && 'connected' in r) S.d = r; S.error = ''; } catch (e) { S.error = e.message; }
    render(); drawer.render();
  };

  // 안 읽은 수: 대화방마다 본 개수(채팅별)
  const seenOf = (key) => S.seen[S.chatId]?.[key] || 0;
  const markSeen = (key) => {
    const n = S.d?.threads?.[key]?.length || 0;
    if (seenOf(key) === n) return;
    S.seen[S.chatId] = { ...(S.seen[S.chatId] || {}), [key]: n };
    lsSet('seen', S.seen);
  };
  const unread = (key) => {
    const list = S.d?.threads?.[key] || [];
    return list.slice(seenOf(key)).filter((m) => m.from !== 'me').length;
  };
  const unreadWhere = (pred) => Object.keys(S.d?.threads || {}).filter(pred).reduce((a, k) => a + unread(k), 0);

  const person = (id) => (id === 'me' ? { name: S.d.me.nick, nick: S.d.me.nick, color: S.d.me.color } : S.d.people[id] || { name: '?', nick: '?' });
  const statusOf = (id) => (id === 'me' ? S.d.me.status : S.d.statuses?.[id]?.status || '온라인');
  const titleOf = (key) => {
    const t = splitThread(key);
    if (!t) return '';
    if (t.kind === 'ch') {
      const s = S.d.servers.find((x) => x.id === t.server);
      return `# ${s?.channels.find((c) => c.id === t.channel)?.name || '?'}`;
    }
    return person(t.person).nick || person(t.person).name;
  };

  // ── 답장 예약: 보낸 뒤 잠깐 더 보낼 틈을 두고 답장 요청 ──
  const replyTimers = new Map();
  const scheduleReply = (key, ms = 2500) => {
    clearTimeout(replyTimers.get(key));
    replyTimers.set(key, setTimeout(() => { replyTimers.delete(key); ask('reply', { chatId: S.chatId, thread: key }).catch((e) => { S.error = e.message; render(); }); }, ms));
  };

  // ══════════════ 폰 창 ══════════════
  const root = el('div', { class: 'cp-root' });
  const removeStyle = typeof ctx.dom?.addStyle === 'function' ? ctx.dom.addStyle(CSS) : null;
  let win = null;
  const narrow = () => window.innerWidth < 700;
  try {
    if (narrow() && typeof ctx.ui.mountApp === 'function') {
      const m = ctx.ui.mountApp({ className: 'cp-mount', position: 'app-overlay' });
      m.root.append(el('div', { style: 'position:absolute;inset:0;display:flex' }, [root]));
      if (!removeStyle) m.root.append(el('style', { text: CSS }));
      m.setVisible(false);
      let vis = false;
      win = { show: () => { vis = true; m.setVisible(true); }, hide: () => { vis = false; m.setVisible(false); }, visible: () => vis, destroy: () => m.destroy() };
    } else {
      const h = Math.max(520, Math.min(820, window.innerHeight - 60));
      const w = Math.round(h * 0.48);
      const fw = ctx.ui.createFloatWidget({ width: w, height: h, initialPosition: { x: Math.max(8, window.innerWidth - w - 28), y: Math.max(8, Math.round((window.innerHeight - h) / 2)) }, snapToEdge: false, tooltip: '커넥트폰', chromeless: true, touchScrollMode: 'native' });
      fw.root.append(el('div', { style: `width:${w}px;height:${h}px;border-radius:34px;padding:9px;background:linear-gradient(145deg,#ffffff 0%,#e6e8ef 40%,#c9ccd8 100%);box-shadow:0 18px 50px #0007,0 2px 6px #0003,inset 0 1px 0 #fff,inset 0 0 0 1px #b8bccb` }, [el('div', { style: 'width:100%;height:100%;border-radius:26px;overflow:hidden' }, [root])]));
      if (!removeStyle) fw.root.append(el('style', { text: CSS }));
      fw.setVisible(false);
      win = { show: () => fw.setVisible(true), hide: () => fw.setVisible(false), visible: () => fw.isVisible(), destroy: () => fw.destroy() };
    }
  } catch {
    try {
      const p = ctx.ui.requestDockPanel({ edge: 'right', title: '커넥트폰', size: 400, minSize: 320, maxSize: 600, resizable: true, startCollapsed: true });
      p.root.append(root);
      if (!removeStyle) p.root.append(el('style', { text: CSS }));
      win = { show: () => p.expand(), hide: () => p.collapse(), visible: () => !p.isCollapsed(), destroy: () => p.destroy?.() };
    } catch { win = null; }
  }
  // 폰 안을 누르는 것이 창 끌기로 번지지 않게(상태 줄로만 옮김)
  for (const ev of ['pointerdown', 'mousedown', 'touchstart']) root.addEventListener(ev, (e) => { if (!e.target.closest?.('.cp-bar')) e.stopPropagation(); }, { passive: true });
  const toggle = (force) => {
    if (!win) return;
    const open = force ?? !win.visible();
    if (open) { win.show(); refresh(); } else win.hide();
  };
  const onKey = (e) => { if (e.key === 'Escape' && win?.visible() && narrow()) toggle(false); };
  document.addEventListener('keydown', onKey);

  // ══════════════ 그리기 ══════════════
  let chatParts = null; // 대화 화면: 입력칸을 지키려고 목록·머리만 다시 그린다
  function render() {
    if (!win) return;
    if (S.screen === 'chat' && chatParts && chatParts.key === S.thread && S.d?.connected && root.contains(chatParts.box)) {
      root.querySelector('.cp-bar')?.replaceWith(statusBar()); // 이야기 시각은 대화 중에도 바뀐다
      const err = chatParts.box.parentElement?.querySelector(':scope > .cp-err');
      if (S.error && !err) chatParts.box.before(el('div', { class: 'cp-err', text: S.error }));
      else if (err) { if (S.error) err.textContent = S.error; else err.remove(); }
      updateChat();
      return;
    }
    chatParts = null;
    root.classList.toggle('cp-h', !S.d?.connected || S.screen === 'home' || !['msg', 'chat', 'sms', 'me', 'clock', 'people'].includes(S.screen));
    root.replaceChildren(statusBar(), screenEl(), el('div', { class: 'cp-homebar' }, [
      el('button', { type: 'button', title: '메신저', 'aria-label': '메신저', html: NAV.recent, onclick: () => S.d?.connected && go('msg') }),
      el('button', { type: 'button', title: '홈', 'aria-label': '홈', html: NAV.home, onclick: () => go('home') }),
      el('button', { type: 'button', title: '뒤로', 'aria-label': '뒤로', html: NAV.back, onclick: goBack }),
    ]));
  }
  function statusBar() {
    const c = S.d?.clock;
    return el('div', { class: 'cp-bar' }, [
      el('span', { text: c?.known ? fmtHM(c.min) : '--:--' }),
      el('span', { class: 'cp-grow', text: S.d?.chatName || '커넥트폰' }),
      el('span', { html: NAV.wifi }),
      el('span', { html: NAV.signal }),
      el('span', { class: 'cp-batt', text: '100' }),
      el('button', { class: 'cp-x', type: 'button', text: '✕', title: '닫기', onclick: () => toggle(false) }),
    ]);
  }
  function screenEl() {
    const box = el('div', { class: 'cp-screen' });
    if (S.error) box.append(el('div', { class: 'cp-err', text: S.error }));
    if (!S.chatId) { box.append(el('div', { class: 'cp-center' }, [el('div', { text: '📵', style: 'font-size:40px' }), el('div', { text: '채팅을 열면 그 채팅의 폰이 켜져요.' })])); return box; }
    if (!S.d) { box.append(el('div', { class: 'cp-center cp-mut', text: S.loading ? '불러오는 중…' : '' })); return box; }
    if (!S.d.connected) {
      box.append(el('div', { class: 'cp-center' }, [
        el('div', { text: '📱', style: 'font-size:44px' }),
        el('b', { text: '이 채팅에 폰을 연결할까요?' }),
        el('div', { class: 'cp-mut', text: '연결하면 이 채팅의 페르소나가 폰 주인이 되고, 폰에서 한 일과 흐른 시간이 본편에 반영돼요. 본편 응답 끝에는 숨김 기록 블록이 붙어요.' }),
        el('button', { class: 'cp-btn', type: 'button', text: '연결하기', onclick: () => refresh(true) }),
      ]));
      return box;
    }
    const f = { home, msg: messenger, chat: chatScreen, sms: smsScreen, me: meScreen, clock: clockScreen, people: peopleScreen }[S.screen] || home;
    box.append(f());
    return box;
  }

  // ── 홈 ──
  function home() {
    const c = S.d.clock;
    const unreadMsg = unreadWhere((k) => !k.startsWith('sms:'));
    const unreadSms = unreadWhere((k) => k.startsWith('sms:'));
    const badge = { msg: unreadMsg, sms: unreadSms };
    const phoneCount = Object.values(S.d.threads).reduce((n, t) => n + t.length, 0);
    const greet = !c.known ? '안녕하세요' : (() => { const h = Math.floor(((c.min % 1440) + 1440) % 1440 / 60); return h < 5 ? '늦은 밤이에요' : h < 11 ? '좋은 아침' : h < 17 ? '좋은 오후' : h < 21 ? '좋은 저녁' : '편안한 밤'; })();
    const appBtn = (a) => el('button', { class: `cp-app${a.soon ? ' cp-soon' : ''}`, type: 'button', title: a.soon ? `${a.name} — 다음 단계에서` : a.name, onclick: () => { if (!a.soon) go(a.id); } }, [
      el('div', { class: 'cp-ic cp-gl', style: `background:linear-gradient(160deg,${a.bg[0]},${a.bg[1]})`, html: GLYPH[a.id] }),
      el('span', { text: a.name }),
      badge[a.id] ? el('span', { class: 'cp-badge', text: String(badge[a.id]) }) : null,
    ]);
    const byId = Object.fromEntries(APPS.map((a) => [a.id, a]));
    return el('div', { class: 'cp-home' }, [
      el('div', { class: 'cp-wid' }, [
        el('button', { class: 'cp-wsq cp-gl', type: 'button', title: '시계', onclick: () => go('clock') }, [
          el('div', { class: 'cp-orb' }),
          el('div', { class: 'cp-big', text: c.known ? fmtHM(c.min) : '--:--' }),
          el('div', { class: 'cp-wl', style: 'font-weight:700', text: c.known ? `${c.approx ? '약 · ' : ''}${fmtDay(c.min)}` : '시간 미정' }),
          el('div', { class: 'cp-wl', text: c.place ? `📍 ${c.place}` : (c.known ? '장소 미정' : '시계에서 정하거나 본편 첫 응답이 정해요') }),
        ]),
        el('div', { class: 'cp-pill cp-gl' }, [
          el('div', { class: 'cp-pt', text: c.since ? `폰에서 ${c.sinceLabel} 흐름` : (S.d.chatName || '커넥트폰') }),
          el('div', { class: 'cp-pg', text: greet }),
        ]),
        el('div', { class: 'cp-stat cp-gl' }, [
          el('span', {}, [el('i', { style: 'background:#23c16b' }), `안 읽음 ${unreadMsg + unreadSms}`]),
          el('span', {}, [el('i', { style: 'background:#3b8cf0' }), `폰 메시지 ${phoneCount}`]),
          el('span', {}, [el('i', { style: 'background:#f2457a' }), `사람 ${Object.keys(S.d.people).length}`]),
        ]),
      ]),
      el('button', { class: 'cp-search', type: 'button', title: '나', onclick: () => go('me') }, [
        avatar(S.d.me.nick, S.d.me.color, 28, S.d.me.status),
        el('span', { class: 'cp-grow', text: S.d.me.statusMsg ? `💬 ${S.d.me.statusMsg}` : `${S.d.me.nick} · ${S.d.me.status || '온라인'}` }),
      ]),
      el('div', { class: 'cp-grid' }, APPS.filter((a) => !DOCK.includes(a.id)).map(appBtn)),
      el('div', { class: 'cp-dots' }, [el('i', { class: 'cp-on' }), el('i')]),
      el('div', { class: 'cp-dock' }, DOCK.map((id) => appBtn(byId[id]))),
    ]);
  }

  // ── 메신저 ──
  const dmKeys = () => {
    const keys = Object.keys(S.d.threads).filter((k) => k.startsWith('dm:'));
    // 대화가 없는 채팅 캐릭터도 맨 아래에 보여 줌
    for (const id of Object.keys(S.d.people)) if (id.startsWith('c:') && !keys.includes(threadKey.dm(id))) keys.push(threadKey.dm(id));
    const last = (k) => S.d.threads[k]?.length || 0;
    return keys.sort((a, b) => (last(b) ? 1 : 0) - (last(a) ? 1 : 0));
  };
  function messenger() {
    const servers = S.d.servers;
    if (S.server !== 'dm' && !servers.some((s) => s.id === S.server)) S.server = 'dm';
    const rail = el('div', { class: 'cp-rail' }, [
      el('button', { class: `cp-sv${S.server === 'dm' ? ' cp-on' : ''}`, type: 'button', title: '다이렉트 메시지', style: `background:${S.server === 'dm' ? 'var(--acc)' : 'var(--bg)'}`, html: I.chat, onclick: () => go('msg', { server: 'dm' }) }),
      el('div', { class: 'cp-sep' }),
      ...servers.map((s) => {
        const b = el('button', { class: `cp-sv${S.server === s.id ? ' cp-on' : ''}`, type: 'button', title: s.name, style: `background:${s.color}`, text: s.name.replace(/\s+/g, '').slice(0, 2), onclick: () => go('msg', { server: s.id }) });
        if (unreadWhere((k) => k.startsWith(`ch:${s.id}:`))) b.append(el('span', { class: 'cp-dot' }));
        return b;
      }),
      el('button', { class: 'cp-sv', type: 'button', title: '서버 만들기', style: 'color:#23a55a', html: I.plus, onclick: () => { S.edit = { kind: 'server', name: '', channelText: '잡담, 공지, 🔊 수다방', members: Object.keys(S.d.people).filter((x) => x.startsWith('c:')), newMembers: '' }; render(); } }),
    ]);
    const list = el('div', { class: 'cp-list' });
    if (S.edit?.kind === 'server') list.append(serverForm());
    else if (S.server === 'dm') {
      list.append(el('div', { class: 'cp-lh' }, [el('span', { class: 'cp-grow', text: '다이렉트 메시지' })]));
      const sc = el('div', { class: 'cp-scroll' });
      for (const k of dmKeys()) sc.append(threadItem(k));
      sc.append(el('button', { class: 'cp-item', type: 'button', onclick: () => go('people') }, [el('span', { text: '＋ 새 사람 추가 · DM 시작' })]));
      list.append(sc);
    } else {
      const s = servers.find((x) => x.id === S.server);
      list.append(el('div', { class: 'cp-lh' }, [
        el('span', { class: 'cp-grow', text: s.name }),
        el('button', { class: 'cp-ib', type: 'button', title: '서버 설정', text: '⚙', onclick: () => { S.edit = { kind: 'server', id: s.id, name: s.name, channelText: s.channels.map((c) => (c.kind === 'voice' ? `🔊 ${c.name}` : c.name)).join(', '), members: [...s.members], newMembers: '', auto: s.auto }; render(); } }),
      ]));
      const sc = el('div', { class: 'cp-scroll' });
      sc.append(el('div', { class: 'cp-cat', text: '채팅 채널' }));
      for (const c of s.channels.filter((x) => x.kind === 'text')) {
        const k = threadKey.ch(s.id, c.id);
        const n = unread(k);
        sc.append(el('button', { class: `cp-item${n ? ' cp-unread' : ''}`, type: 'button', onclick: () => openThread(k) }, [el('span', { text: '#', style: 'font-size:18px;width:18px;text-align:center' }), el('span', { class: 'cp-grow', text: c.name }), n ? el('span', { class: 'cp-badge', style: 'position:static;border:0', text: String(n) }) : null]));
      }
      const voices = s.channels.filter((x) => x.kind === 'voice');
      if (voices.length) sc.append(el('div', { class: 'cp-cat', text: '음성 채널' }));
      for (const c of voices) {
        const inside = S.d.voice?.[`${s.id}:${c.id}`] || [];
        sc.append(el('div', { class: 'cp-item', style: 'cursor:default' }, [el('span', { text: '🔊', style: 'width:18px;text-align:center' }), el('span', { class: 'cp-grow', text: c.name }), inside.length ? el('span', { class: 'cp-mut', text: `${inside.length}명` }) : null]));
        if (inside.length) sc.append(el('div', { class: 'cp-vc' }, inside.map((id) => el('div', { class: 'cp-row' }, [avatar(person(id).nick, person(id).color, 20), el('span', { text: person(id).nick })]))));
      }
      sc.append(el('div', { class: 'cp-cat', text: `멤버 — ${s.members.length}` }));
      for (const id of s.members) sc.append(memberRow(id));
      list.append(sc);
    }
    return el('div', { class: 'cp-msgr' }, [rail, list]);
  }
  function threadItem(k) {
    const t = splitThread(k);
    const p = person(t.person);
    const list = S.d.threads[k] || [];
    const last = list[list.length - 1];
    const n = unread(k);
    return el('button', { class: `cp-item${n ? ' cp-unread' : ''}`, type: 'button', onclick: () => openThread(k) }, [
      avatar(p.nick || p.name, p.color, 34, statusOf(t.person)),
      el('div', { class: 'cp-grow' }, [el('div', { text: p.nick || p.name }), el('div', { class: 'cp-sub', text: last ? `${last.from === 'me' ? '나: ' : ''}${last.text}` : S.d.statuses?.[t.person]?.msg || '대화 시작하기' })]),
      n ? el('span', { class: 'cp-badge', style: 'position:static;border:0', text: String(n) }) : null,
    ]);
  }
  function memberRow(id) {
    const p = person(id);
    const st = S.d.statuses?.[id];
    return el('div', { class: 'cp-item', style: 'cursor:default' }, [avatar(p.nick, p.color, 30, statusOf(id)), el('div', { class: 'cp-grow' }, [el('div', { text: p.nick, style: `color:${p.color}` }), st?.msg ? el('div', { class: 'cp-sub', text: st.msg }) : null])]);
  }
  function serverForm() {
    const e = S.edit;
    const box = el('div', { class: 'cp-scroll cp-pad cp-col' });
    const name = el('input', { value: e.name, placeholder: '예: 새벽 세 시 길드', oninput: (ev) => { e.name = ev.target.value; } });
    const chans = el('input', { value: e.channelText, oninput: (ev) => { e.channelText = ev.target.value; } });
    const newM = el('input', { value: e.newMembers, placeholder: '쉼표로: 망고, 은하수', oninput: (ev) => { e.newMembers = ev.target.value; } });
    const chips = el('div', { class: 'cp-chips' }, Object.values(S.d.people).filter((p) => !p.auto || e.members.includes(p.id)).map((p) => el('button', { class: `cp-chip${e.members.includes(p.id) ? ' cp-on' : ''}`, type: 'button', text: p.nick || p.name, onclick: () => { e.members = e.members.includes(p.id) ? e.members.filter((x) => x !== p.id) : [...e.members, p.id]; render(); } })));
    box.append(
      el('b', { text: e.id ? '서버 설정' : '서버 만들기' }),
      el('label', { class: 'cp-f' }, ['서버 이름', name]),
      el('label', { class: 'cp-f' }, ['채널 (쉼표로, 음성 채널은 앞에 🔊)', chans]),
      el('div', { class: 'cp-f' }, ['멤버', chips]),
      el('label', { class: 'cp-f' }, ['새 멤버(폰 전용 인물)', newM]),
      el('div', { class: 'cp-row' }, [
        el('button', { class: 'cp-btn', type: 'button', text: '저장', onclick: () => act(async () => { const r = await ask('saveServer', { chatId: S.chatId, server: { id: e.id, name: e.name, channelText: e.channelText, members: e.members, newMembers: e.newMembers } }); S.edit = null; S.server = r.serverId; save(); return r; }) }),
        el('button', { class: 'cp-btn cp-sec', type: 'button', text: '취소', onclick: () => { S.edit = null; render(); } }),
        e.id && !String(e.id).startsWith('x:') ? el('button', { class: 'cp-btn cp-danger', type: 'button', text: '삭제', onclick: async () => { if (await confirmBox(`「${e.name}」 서버와 폰에서 쓴 채널 메시지를 지울까요?`)) act(async () => { const r = await ask('deleteServer', { chatId: S.chatId, serverId: e.id }); S.edit = null; S.server = 'dm'; save(); return r; }); } }) : null,
      ]),
      e.auto ? el('div', { class: 'cp-mut', text: '그룹채팅에서 자동으로 만든 서버예요. 이름·채널을 바꿔도 돼요.' }) : null,
    );
    return box;
  }

  // ── 대화 화면 ──
  function openThread(key) {
    go('chat', { thread: key });
  }
  function chatScreen() {
    const key = S.thread;
    const t = splitThread(key);
    if (!t) { S.screen = 'msg'; return messenger(); }
    const head = el('div', { class: 'cp-ch' });
    const msgs = el('div', { class: 'cp-msgs' });
    const typing = el('div', { class: 'cp-typing' });
    const ta = el('textarea', { rows: 1, placeholder: `${titleOf(key)}에 메시지 보내기`, value: S.drafts[key] || '' });
    const sendNow = async () => {
      const text = ta.value.trim();
      if (!text) return;
      ta.value = ''; S.drafts[key] = '';
      try { S.d = await ask('send', { chatId: S.chatId, thread: key, text }); S.error = ''; scheduleReply(key); } catch (e) { S.error = e.message; ta.value = text; }
      render();
    };
    ta.addEventListener('input', () => { S.drafts[key] = ta.value; ta.style.height = 'auto'; ta.style.height = `${Math.min(120, ta.scrollHeight)}px`; });
    ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && !narrow()) { e.preventDefault(); sendNow(); } });
    const comp = el('div', { class: 'cp-comp' }, [
      el('button', { class: 'cp-ib', type: 'button', title: '답장 받기(다시)', html: I.redo, onclick: () => scheduleReply(key, 0) }),
      ta,
      el('button', { class: 'cp-send', type: 'button', title: '보내기', html: I.send, onclick: sendNow }),
    ]);
    const box = el('div', { class: 'cp-chat' }, [head, msgs, typing, comp]);
    chatParts = { key, box, head, msgs, typing, stick: true };
    msgs.addEventListener('scroll', () => { chatParts.stick = msgs.scrollHeight - msgs.scrollTop - msgs.clientHeight < 60; });
    queueMicrotask(() => updateChat(true));
    return box;
  }
  function updateChat(first = false) {
    const P = chatParts;
    if (!P) return;
    const key = P.key;
    const t = splitThread(key);
    const back = () => { if (hist.length) { goBack(); return; } S.thread = ''; go(t.kind === 'sms' ? 'sms' : 'msg', t.kind === 'ch' ? { server: t.server } : t.kind === 'dm' ? { server: 'dm' } : {}); };
    const right = t.kind === 'ch' ? el('button', { class: 'cp-ib', type: 'button', title: '멤버', html: I.people, onclick: () => { S.members = !S.members; updateChat(); } }) : null;
    const sub = t.kind !== 'ch' ? S.d.statuses?.[t.person]?.msg || statusOf(t.person) : S.d.servers.find((s) => s.id === t.server)?.name || '';
    P.head.replaceChildren(...[
      el('button', { class: 'cp-ib', type: 'button', title: '뒤로', html: I.back, onclick: back }),
      t.kind !== 'ch' ? avatar(person(t.person).nick, person(t.person).color, 28, statusOf(t.person)) : null,
      el('div', { class: 'cp-grow' }, [el('b', { text: titleOf(key) }), el('div', { class: 'cp-mut', text: sub })]),
      right,
    ].filter(Boolean));
    const list = S.d.threads[key] || [];
    const frag = [];
    let day = '';
    let prev = null;
    if (!list.length) frag.push(el('div', { class: 'cp-center cp-mut', text: t.kind === 'ch' ? `#${titleOf(key).replace(/^# /, '')}의 시작이에요.` : `${titleOf(key)}와(과)의 대화예요. 첫 메시지를 보내 보세요.` }));
    for (const m of list) {
      const d = dayKey(m.at);
      if (d && d !== day) { day = d; frag.push(el('div', { class: 'cp-day', text: fmtDay(m.at) })); prev = null; }
      const line = el('div', { class: 'cp-ln', text: m.text });
      if (m.src === 'phone') line.addEventListener('contextmenu', (e) => { e.preventDefault(); msgMenu(e, m); });
      if (prev && prev.from === m.from && prev.src === m.src && (m.at == null || prev.at == null || m.at - prev.at < 7)) {
        prev.body.append(line);
      } else {
        const p = person(m.from);
        const body = el('div', { class: 'cp-body' }, [
          el('div', {}, [el('span', { class: 'cp-nm', style: `color:${p.color || '#fff'}`, text: p.nick || p.name }), el('span', { class: 'cp-tm', text: m.at != null ? fmtHM(m.at) : '' }), m.src === 'story' ? el('span', { class: 'cp-tag', title: '본편 응답에서 온 메시지', text: '본편' }) : null]),
          line,
        ]);
        frag.push(el('div', { class: 'cp-g' }, [avatar(p.nick || p.name, p.color, 36), body]));
        prev = { from: m.from, src: m.src, at: m.at, body };
      }
    }
    P.msgs.replaceChildren(...frag);
    const typingNow = (S.d.busy || []).includes(key) || replyTimers.has(key);
    const who = t.kind === 'ch' ? '누군가' : person(t.person).nick;
    P.typing.textContent = typingNow ? `${who} 님이 입력 중…` : '';
    const old = P.box.querySelector('.cp-members');
    if (old) old.remove();
    if (S.members && t.kind === 'ch') {
      const s = S.d.servers.find((x) => x.id === t.server);
      P.box.append(el('div', { class: 'cp-members' }, [el('div', { class: 'cp-lh' }, [el('span', { class: 'cp-grow', text: `멤버 — ${(s?.members.length || 0) + 1}` }), el('button', { class: 'cp-ib', type: 'button', text: '✕', onclick: () => { S.members = false; updateChat(); } })]), el('div', { class: 'cp-scroll' }, [memberRow('me'), ...(s?.members || []).map(memberRow)])]));
    }
    if (first || P.stick) P.msgs.scrollTop = P.msgs.scrollHeight;
    markSeen(key);
  }
  async function msgMenu(e, m) {
    let pick = null;
    try { pick = (await ctx.ui.showContextMenu?.({ position: { x: e.clientX, y: e.clientY }, items: [{ key: 'del', label: '이 메시지 지우기', danger: true }] }))?.selectedKey; } catch {}
    if (pick === 'del' || (!ctx.ui.showContextMenu && (await confirmBox('이 메시지를 지울까요?')))) act(() => ask('deleteMessage', { chatId: S.chatId, messageId: m.id }));
  }

  // ── 문자 ──
  function smsScreen() {
    const keys = Object.keys(S.d.threads).filter((k) => k.startsWith('sms:'));
    const sc = el('div', { class: 'cp-scroll' });
    for (const k of keys) sc.append(threadItem(k));
    const pick = el('select', {}, [el('option', { value: '', text: '새 문자 — 받는 사람' }), ...Object.values(S.d.people).map((p) => el('option', { value: p.id, text: p.name }))]);
    pick.addEventListener('change', () => { if (pick.value) openThread(threadKey.sms(pick.value)); });
    return el('div', { class: 'cp-list' }, [el('div', { class: 'cp-lh', text: '문자' }), el('div', { class: 'cp-pad' }, [pick]), keys.length ? null : el('div', { class: 'cp-pad cp-mut', text: '디스코드 밖 사람(가족·현실 지인 등)과의 문자예요. 받는 사람이 없으면 「사람」에서 추가하세요.' }), sc]);
  }

  // ── 나 ──
  function meScreen() {
    const me = { ...S.d.me };
    const f = (label, input) => el('label', { class: 'cp-f' }, [label, input]);
    const inp = (k, ph = '') => el('input', { value: me[k] || '', placeholder: ph, oninput: (e) => { me[k] = e.target.value; } });
    const st = el('div', { class: 'cp-chips' });
    const drawSt = () => st.replaceChildren(...STATUSES.map((s) => el('button', { class: `cp-chip${me.status === s ? ' cp-on' : ''}`, type: 'button', onclick: () => { me.status = s; drawSt(); } }, [el('span', { text: '● ', style: `color:${STATUS_COLOR[s]}` }), s])));
    drawSt();
    const colors = el('div', { class: 'cp-chips' });
    const drawC = () => colors.replaceChildren(...PALETTE.map((c) => el('button', { type: 'button', title: c, style: `width:26px;height:26px;border-radius:50%;background:${c};outline:${me.color === c ? '3px solid #fff' : 'none'}`, onclick: () => { me.color = c; drawC(); } })));
    drawC();
    const bio = el('textarea', { rows: 3, value: me.bio || '', placeholder: '다른 사람이 프로필에서 보는 소개', oninput: (e) => { me.bio = e.target.value; } });
    return el('div', { class: 'cp-scroll' }, [el('div', { class: 'cp-pad cp-col' }, [
      el('div', { class: 'cp-card' }, [
        el('div', { class: 'cp-banner', style: `background:${S.d.me.color}` }),
        el('div', { class: 'cp-meav cp-av', style: `width:76px;height:76px;background:${S.d.me.color};font-size:32px` }, [S.d.me.nick.slice(0, 1)]),
        el('div', { class: 'cp-pad' }, [el('div', { style: 'font-size:18px;font-weight:700', text: S.d.me.nick }), el('div', { class: 'cp-mut', text: `${S.d.me.handle ? `@${S.d.me.handle} · ` : ''}페르소나 ${S.d.personaName}` })]),
      ]),
      S.d.personaMismatch ? el('div', { class: 'cp-err' }, [`지금 선택된 페르소나는 「${S.d.personaMismatch}」예요. `, el('button', { class: 'cp-link', type: 'button', text: '이 폰의 주인으로 바꾸기', onclick: () => act(() => ask('adoptPersona', { chatId: S.chatId })) })]) : null,
      f('닉네임', inp('nick')),
      f('@핸들', inp('handle', '영문·숫자')),
      el('div', { class: 'cp-f' }, ['상태', st]),
      f('상태 메시지', inp('statusMsg', '예: 마감 중… 건들지 마')),
      f('소개', bio),
      el('div', { class: 'cp-f' }, ['색', colors]),
      el('button', { class: 'cp-btn', type: 'button', text: '저장', onclick: () => act(() => ask('saveMe', { chatId: S.chatId, me })) }),
    ])]);
  }

  // ── 시계(트래커) ──
  function clockScreen() {
    const c = S.d.clock;
    const custom = el('input', { type: 'number', min: '1', value: '2', style: 'width:70px' });
    const unit = el('select', { style: 'width:80px' }, [el('option', { value: '1', text: '분' }), el('option', { value: '60', text: '시간', selected: true }), el('option', { value: '1440', text: '일' })]);
    const time = el('input', { value: c.full || '', placeholder: '2026-03-14 23:40' });
    const place = el('input', { value: c.place || '', placeholder: '내 방' });
    const skip = (m) => act(() => ask('skip', { chatId: S.chatId, minutes: m }));
    return el('div', { class: 'cp-scroll' }, [el('div', { class: 'cp-pad cp-col' }, [
      el('div', { style: 'text-align:center;padding:10px 0' }, [
        el('div', { class: 'cp-big', style: 'font-size:46px', text: c.known ? fmtHM(c.min) : '--:--' }),
        el('div', { class: 'cp-date', text: c.known ? fmtDay(c.min) : '시간 미정' }),
        c.place ? el('div', { class: 'cp-mut', text: `📍 ${c.place}` }) : null,
        el('div', { class: 'cp-mut', style: 'margin-top:6px', text: c.since ? `마지막 장면 뒤 폰에서 ${c.sinceLabel} 흘렀어요. 다음 본편 응답이 이어서 시작해요.` : '본편과 시간이 맞춰져 있어요.' }),
        c.approx ? el('div', { class: 'cp-mut', text: `본편이 시각을 대략으로 적어서("저녁 무렵" 같은) 가까운 시각으로 잡았어요. 정확히 하려면 아래에서 맞춰 주세요.` }) : null,
        c.storyGroup ? el('div', { class: 'cp-mut', text: '시계 출처: 스토리그룹 상태 블록의 시간·장소 줄과 같이 써요.' }) : null,
        c.raw ? el('div', { class: 'cp-err', text: `본편이 적은 "${c.raw}"을 시각으로 읽지 못했어요. 아래에서 맞춰 주세요.` }) : null,
      ]),
      el('b', { text: '시간 굴리기' }),
      el('div', { class: 'cp-chips' }, [[10, '+10분'], [30, '+30분'], [60, '+1시간'], [180, '+3시간'], [480, '+8시간'], [1440, '+1일']].map(([m, t]) => el('button', { class: 'cp-chip', type: 'button', text: t, disabled: !c.known, onclick: () => skip(m) }))),
      el('div', { class: 'cp-row' }, [custom, unit, el('button', { class: 'cp-btn cp-sec', type: 'button', text: '굴리기', disabled: !c.known, onclick: () => skip(Number(custom.value) * Number(unit.value)) })]),
      el('b', { text: '직접 맞추기' }),
      el('label', { class: 'cp-f' }, ['지금 시각', time]),
      el('label', { class: 'cp-f' }, ['장소', place]),
      el('button', { class: 'cp-btn', type: 'button', text: '맞추기', onclick: () => act(() => ask('setClock', { chatId: S.chatId, time: time.value, place: place.value })) }),
      el('div', { class: 'cp-mut', text: '굴리거나 맞춘 시간은 다음 본편 응답에 그대로 반영돼요. 본편 응답이 새 시각을 적으면 그게 새 기준이 돼요.' }),
      S.d.clockLog.length ? el('b', { text: '폰에서 흐른 기록' }) : null,
      ...S.d.clockLog.map((e) => el('div', { class: 'cp-log' }, [el('span', { text: e.why || '기록' }), el('span', { text: [Number.isFinite(e.add) ? `+${e.add}분` : '', Number.isFinite(e.set) ? '시각 맞춤' : '', e.place != null ? `📍${e.place}` : ''].filter(Boolean).join(' ') })])),
    ])]);
  }

  // ── 사람 ──
  function peopleScreen() {
    const e = S.edit?.kind === 'person' ? S.edit : null;
    const sc = el('div', { class: 'cp-scroll' });
    if (e) {
      const box = el('div', { class: 'cp-pad cp-col' });
      const inp = (k, ph = '') => el('input', { value: e[k] || '', placeholder: ph, oninput: (ev) => { e[k] = ev.target.value; } });
      const note = el('textarea', { rows: 3, value: e.note || '', placeholder: '답장 생성 때 참고할 짧은 설명(성격·관계·말투)', oninput: (ev) => { e.note = ev.target.value; } });
      box.append(
        el('b', { text: e.id ? '사람 고치기' : '사람 추가' }),
        el('label', { class: 'cp-f' }, ['이름', inp('name')]),
        el('label', { class: 'cp-f' }, ['메신저 닉네임', inp('nick')]),
        el('label', { class: 'cp-f' }, ['메모', note]),
        el('div', { class: 'cp-row' }, [
          el('button', { class: 'cp-btn', type: 'button', text: '저장', onclick: () => act(async () => { const r = await ask('savePerson', { chatId: S.chatId, person: { id: e.id, name: e.name, nick: e.nick, note: e.note } }); S.edit = null; return r; }) }),
          el('button', { class: 'cp-btn cp-sec', type: 'button', text: '취소', onclick: () => { S.edit = null; render(); } }),
          e.id && !e.id.startsWith('c:') && !e.id.startsWith('x:') ? el('button', { class: 'cp-btn cp-danger', type: 'button', text: '삭제', onclick: async () => { if (await confirmBox(`「${e.name}」을(를) 지울까요? 주고받은 메시지는 남아요.`)) act(async () => { const r = await ask('deletePerson', { chatId: S.chatId, personId: e.id }); S.edit = null; return r; }); } }) : null,
        ]),
      );
      sc.append(box);
    } else {
      sc.append(el('div', { class: 'cp-pad' }, [el('button', { class: 'cp-btn', type: 'button', text: '＋ 사람 추가', onclick: () => { S.edit = { kind: 'person', name: '', nick: '', note: '' }; render(); } })]));
      const groups = [['채팅 캐릭터', (id) => id.startsWith('c:')], ['폰 전용 인물', (id) => id.startsWith('n:')], ['본편에서 나온 사람', (id) => id.startsWith('x:')]];
      for (const [label, pred] of groups) {
        const ids = Object.keys(S.d.people).filter(pred);
        if (!ids.length) continue;
        sc.append(el('div', { class: 'cp-cat', text: label }));
        for (const id of ids) {
          const p = S.d.people[id];
          sc.append(el('div', { class: 'cp-item' }, [
            avatar(p.nick || p.name, p.color, 32, statusOf(id)),
            el('div', { class: 'cp-grow' }, [el('div', { text: p.nick !== p.name ? `${p.nick} (${p.name})` : p.name }), p.note ? el('div', { class: 'cp-sub', text: p.note }) : null]),
            el('button', { class: 'cp-link', type: 'button', text: 'DM', onclick: () => openThread(threadKey.dm(id)) }),
            el('button', { class: 'cp-link', type: 'button', text: '고치기', onclick: () => { S.edit = { kind: 'person', id, name: p.name, nick: p.nick, note: p.note }; render(); } }),
          ]));
        }
      }
    }
    return el('div', { class: 'cp-list' }, [el('div', { class: 'cp-lh', text: '사람' }), sc]);
  }

  const confirmBox = async (message) => {
    try { if (typeof ctx.ui?.showConfirm === 'function') return !!(await ctx.ui.showConfirm({ title: '커넥트폰', message, variant: 'danger', confirmLabel: '확인', cancelLabel: '취소' }))?.confirmed; } catch {}
    try { return window.confirm(message); } catch { return false; }
  };

  // ══════════════ 서랍 탭: 설정·폰 기억·본편에 넣는 글 ══════════════
  const tab = ctx.ui.registerDrawerTab({ id: 'connect-phone', title: '커넥트폰', shortName: '커넥트폰', description: '채팅과 연결된 폰', keywords: ['phone', 'discord', 'messenger', '폰', '메신저', '커넥트폰'], headerTitle: '커넥트폰', iconSvg: I.phone });
  const D = { settings: null, connections: [], preview: '', memoText: null, busy: false, msg: '' };
  const drawerBox = el('div');
  tab.root.append(drawerBox);
  if (!removeStyle) tab.root.append(el('style', { text: CSS }));
  const drawer = {
    render() {
      const r = drawerBox;
      try { const n = S.d?.connected ? unreadWhere(() => true) : 0; tab.setBadge?.(n ? String(n) : null); } catch {}
      const d = S.d;
      const s = D.settings || d?.settings;
      const dact = async (fn) => { D.busy = true; drawer.render(); try { await fn(); D.msg = ''; } catch (e) { D.msg = e.message; } D.busy = false; drawer.render(); };
      const box = el('div', { class: 'cp-drawer' });
      box.append(el('div', { class: 'cp-row' }, [el('button', { class: 'cp-dbtn cp-p', type: 'button', text: '📱 폰 열기', onclick: () => toggle(true) })]));
      if (D.msg) box.append(el('div', { style: 'color:#f23f43', text: D.msg }));
      if (!S.chatId) box.append(el('div', { text: '채팅을 열면 그 채팅의 폰 상태가 여기 보여요.' }));
      else if (!d?.connected) box.append(el('div', {}, ['이 채팅은 아직 폰과 연결되지 않았어요. ', el('button', { class: 'cp-dbtn', type: 'button', text: '연결하기', onclick: () => refresh(true) })]));
      else {
        box.append(el('div', { text: `연결됨 · ${d.chatName || '채팅'} · 폰 주인 ${d.me.nick}(${d.personaName}) · ${d.clock.known ? d.clock.label : '시간 미정'}${d.clock.place ? ` · ${d.clock.place}` : ''}` }));
        box.append(el('div', { style: 'opacity:.75;font-size:12px', text: `본편 블록 ${d.storyBlocks}개 읽음 · 정리 안 된 폰 메시지 ${d.memory.pending}통` }));
        // 폰 기억
        box.append(el('h4', { text: `폰 기억 (${d.memory.notes.length}줄) — 본편에 늘 들어가요` }));
        const memo = el('textarea', { rows: 8, value: D.memoText ?? d.memory.notes.map((n) => `- ${n}`).join('\n'), oninput: (e) => { D.memoText = e.target.value; } });
        box.append(memo, el('div', { class: 'cp-row' }, [
          el('button', { class: 'cp-dbtn', type: 'button', text: '저장', disabled: D.busy, onclick: () => dact(async () => { S.d = await ask('saveMemory', { chatId: S.chatId, notes: memo.value }); D.memoText = null; }) }),
          el('button', { class: 'cp-dbtn', type: 'button', text: D.busy ? '정리 중…' : '지금 정리하기', disabled: D.busy || !d.memory.pending, title: '정리 안 된 폰 대화를 기억 줄로 정리(모델 1회 호출)', onclick: () => dact(async () => { S.d = await ask('organize', { chatId: S.chatId }, 120000); D.memoText = null; }) }),
        ]));
        box.append(el('h4', { text: '본편에 넣는 글' }), el('div', { class: 'cp-row' }, [el('button', { class: 'cp-dbtn', type: 'button', text: '지금 보기', onclick: () => dact(async () => { D.preview = (await ask('preview', { chatId: S.chatId })).text; }) })]));
        if (D.preview) box.append(el('pre', { text: D.preview }));
        box.append(el('h4', { text: '연결 끊기' }), el('button', { class: 'cp-dbtn', type: 'button', text: '이 채팅의 폰 지우기', onclick: async () => { if (await confirmBox('이 채팅의 폰(프로필·서버·폰 메시지·폰 기억·시간 기록)을 모두 지우고 연결을 끊을까요? 본편 대화는 그대로예요.')) dact(async () => { await ask('disconnect', { chatId: S.chatId }); await refresh(); }); } }));
      }
      // 설정
      if (s) {
        box.append(el('h4', { text: '설정 (모든 채팅 공통)' }));
        const ns = { ...s };
        const conn = el('select', { onchange: (e) => { ns.connectionId = e.target.value; } }, [el('option', { value: '', text: '기본 연결(본편과 같음)' }), ...D.connections.map((c) => el('option', { value: c.id, text: `${c.name}${c.model ? ` · ${c.model}` : ''}`, selected: c.id === s.connectionId }))]);
        const num = (k, label, min, max) => el('label', {}, [label, el('input', { type: 'number', min: String(min), max: String(max), value: String(s[k]), oninput: (e) => { ns[k] = Number(e.target.value); } })]);
        const auto = el('input', { type: 'checkbox', checked: s.autoOrganize, onchange: (e) => { ns.autoOrganize = e.target.checked; } });
        box.append(
          el('label', {}, ['폰 답장·정리에 쓸 연결', conn]),
          num('recentLimit', '본편에 원문으로 넣을 최근 폰 메시지 수', 5, 120),
          el('label', { style: 'flex-direction:row;align-items:center;gap:6px' }, [auto, '폰 메시지가 쌓이면 자동으로 기억 정리']),
          num('organizeAt', '자동 정리 기준(정리 안 된 메시지 수)', 10, 200),
          num('sendMinutes', '내가 메시지 1통 보낼 때 흐르는 분', 0, 30),
          num('maxTokens', '답장 최대 토큰', 200, 8000),
          el('button', { class: 'cp-dbtn cp-p', type: 'button', text: '설정 저장', onclick: () => dact(async () => { D.settings = (await ask('saveSettings', { settings: ns })).settings; if (S.d) S.d.settings = D.settings; }) }),
        );
      }
      r.replaceChildren(box);
    },
  };
  const loadSettings = async () => { try { const r = await ask('settings'); D.settings = r.settings; D.connections = r.connections || []; drawer.render(); } catch {} };
  try { tab.onActivate?.(() => { refresh(); loadSettings(); }); } catch {}

  // ── 입력창 버튼 ──
  const action = typeof ctx.ui.registerInputBarAction === 'function' ? ctx.ui.registerInputBarAction({ id: 'connect-phone', label: '커넥트폰', iconSvg: I.phone }) : null;
  const offAction = action?.onClick?.(() => toggle());

  // ── 채팅 바뀜·응답 끝 ──
  const offs = [];
  try { offs.push(ctx.events.on('CHAT_SWITCHED', () => { S.d = null; refresh(); })); } catch {}
  try { offs.push(ctx.events.on('GENERATION_ENDED', () => { if (win?.visible() || drawerBox.isConnected) setTimeout(() => refresh(), 600); })); } catch {}

  render();
  drawer.render();
  refresh();
  loadSettings();

  return () => {
    for (const t of replyTimers.values()) clearTimeout(t);
    offBack?.(); offAction?.(); for (const o of offs) { try { o?.(); } catch {} }
    document.removeEventListener('keydown', onKey);
    try { action?.destroy?.(); } catch {}
    try { tab.destroy?.(); } catch {}
    try { win?.destroy(); } catch {}
    try { removeStyle?.(); } catch {}
  };
}
