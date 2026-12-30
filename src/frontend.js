import { STATUSES, PALETTE, ACTIVITY, splitThread, threadKey, fmtHM, fmtDay, fmtFull, dayKey, colorOf, KINDS, KIND_IDS, kindOf } from './core.js';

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
  set: G('<path d="M12 2.5l2 2.3 3-.6.9 2.9 2.8 1.3-.9 2.9 1.7 2.5-2.5 1.7-.1 3-3 .3-1.4 2.7L12 19.9 9.5 21.5 8.1 18.8l-3-.3-.1-3-2.5-1.7L4.2 11.3l-.9-2.9 2.8-1.3.9-2.9 3 .6z"/><circle cx="12" cy="12" r="3.6" fill="#6b7280"/>'),
  web: G('<circle cx="12" cy="12" r="9.5"/><path d="M2.5 12h19M12 2.5c3 3 3 16 0 19M12 2.5c-3 3-3 16 0 19" fill="none" stroke="#2f7cf6" stroke-width="1.6"/>'),
};
// bg: 위→아래 두 색(글로시 그라디언트)
const APPS = [
  { id: 'msg', name: '메신저', bg: ['#8c9bff', '#4a55e8'] },
  { id: 'sms', name: '문자', bg: ['#5fe3a1', '#14a35f'] },
  { id: 'me', name: '나', bg: ['#ff9ad0', '#e2408f'] },
  { id: 'clock', name: '시계', bg: ['#ffd36b', '#f08a1c'] },
  { id: 'people', name: '사람', bg: ['#62e6d3', '#11a597'] },
  { id: 'sns', name: 'SNS', bg: ['#ff9f7a', '#f2456b'] },
  { id: 'board', name: '커뮤니티', bg: ['#c7a6ff', '#8b5cf6'] },
  { id: 'set', name: '설정', bg: ['#d7dbe3', '#8b93a3'] },
  { id: 'web', name: '웹', bg: ['#8cc6ff', '#2f7cf6'] },
];
// 색 테마: 바탕(w1→w2), 강조(acc), 네모 위젯(sq1→sq2), 알약 위젯(pl1→pl2, 글자 plt)
const THEMES = {
  lavender: { name: '라벤더', w1: '#7a7ea6', w2: '#6c6a9c', acc: '#5865f2', sq1: '#6db4ff', sq2: '#3b7fe3', pl1: '#c3d2ff', pl2: '#c8fbef', plt: '#1d2140' },
  peach: { name: '피치', w1: '#f2b2a4', w2: '#e38aa6', acc: '#ff6a88', sq1: '#ffb38a', sq2: '#ff7a8a', pl1: '#fff0e0', pl2: '#ffd6e6', plt: '#4a2130' },
  mint: { name: '민트', w1: '#86d1c2', w2: '#4c9e9a', acc: '#19a68a', sq1: '#5fd4b4', sq2: '#1f9e8e', pl1: '#e2fff4', pl2: '#c9f0ff', plt: '#123b36' },
  sky: { name: '하늘', w1: '#9cc8f5', w2: '#6c8fe0', acc: '#3b82f6', sq1: '#7cc0ff', sq2: '#3d7fe8', pl1: '#e6f2ff', pl2: '#ece6ff', plt: '#18264a' },
  forest: { name: '숲', w1: '#7da37a', w2: '#3f6b4f', acc: '#2f9e5b', sq1: '#8fcf7a', sq2: '#3f8f4f', pl1: '#eef8e4', pl2: '#dff3e8', plt: '#1d3524' },
  cherry: { name: '체리', w1: '#d9667f', w2: '#7d2f5a', acc: '#e5466e', sq1: '#ff7a9a', sq2: '#c2335e', pl1: '#ffe1ea', pl2: '#ffd0dc', plt: '#4a1328' },
  night: { name: '밤하늘', w1: '#2b3158', w2: '#121630', acc: '#7f5af0', sq1: '#6a5ae0', sq2: '#2e2a7a', pl1: '#3a3f6e', pl2: '#262b52', plt: '#e8e9ff' },
  mono: { name: '모노', w1: '#a2a6af', w2: '#5d616b', acc: '#4b5563', sq1: '#8a8f99', sq2: '#4b5160', pl1: '#f3f4f6', pl2: '#e5e7eb', plt: '#1f2937' },
};
const STYLE_NAMES = { glossy: '글로시', flat: '플랫', cartoon: '카툰', fantasy: '중세 판타지', diesel: '디젤펑크', scifi: 'SF·사이버', eastern: '동양·무협' };
// 세계관 스타일: 색 테마 대신 쓰는 바탕 색(홈 위젯 등 --w1·--w2·--acc를 쓰는 곳)
const WORLD_LOOK = {
  fantasy: { w1: '#efe1bf', w2: '#d8c193', acc: '#9b2f22', sq1: '#6e4a22', sq2: '#3b2a1a', pl1: '#f4ead3', pl2: '#eadcba', plt: '#3b2a1a' },
  diesel: { w1: '#3a352d', w2: '#1c1a16', acc: '#c9812a', sq1: '#2a261f', sq2: '#14120f', pl1: '#f1ead8', pl2: '#e6dcc4', plt: '#2a2520' },
  scifi: { w1: '#0a0f1e', w2: '#04060d', acc: '#14d9ff', sq1: '#0f2340', sq2: '#1a0f33', pl1: '#122038', pl2: '#0d1628', plt: '#d5ecff' },
  eastern: { w1: '#f4ecdb', w2: '#e3d5bb', acc: '#c0392b', sq1: '#2b211c', sq2: '#120d0b', pl1: '#f8f3e8', pl2: '#f1e9d8', plt: '#241c18' },
};
const FRAME_NAMES = { silver: '은색', black: '검정', white: '흰색', pink: '핑크', gold: '골드' };
const themeColors = (t) => (t?.palette === 'custom'
  ? { name: '직접', w1: t.custom.w1, w2: t.custom.w2, acc: t.custom.acc, sq1: t.custom.acc, sq2: t.custom.w2, pl1: '#ffffff', pl2: '#eef0f8', plt: '#1d2140' }
  : THEMES[t?.palette] || THEMES.lavender);
const DOCK = ['msg', 'sms', 'web', 'clock'];
// 0.12.0: 세계관 보정에 이름이 있으면 앱 이름도 그 세계 이름으로(시계·설정·사람·나는 그대로)
const WORLD_TAG = { msg: '메신저', sms: '문자', sns: 'SNS', board: '커뮤니티', web: '웹' };
function worldNameOf(world, id) {
  if (!world || world.modern || !world.text || !WORLD_TAG[id]) return '';
  const line = world.text.split('\n').find((l) => l.startsWith(`[${WORLD_TAG[id]}]`));
  return line ? line.slice(WORLD_TAG[id].length + 2).split(/\s+[—–-]\s+|[:：(（]/)[0].trim().slice(0, 14) : '';
}
const NAV = {
  recent: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M7 5v14M12 5v14M17 5v14"/></svg>',
  home: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2"><rect x="5" y="5" width="14" height="14" rx="5"/></svg>',
  back: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M15 5l-7 7 7 7"/></svg>',
  wifi: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M2.5 9a14 14 0 0 1 19 0M5.5 12.5a9.5 9.5 0 0 1 13 0M8.6 16a5 5 0 0 1 6.8 0"/><circle cx="12" cy="19.2" r="1.3" fill="currentColor" stroke="none"/></svg>',
  signal: '<svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor"><rect x="3" y="15" width="3.4" height="6" rx="1"/><rect x="8.2" y="11" width="3.4" height="10" rx="1"/><rect x="13.4" y="7" width="3.4" height="14" rx="1"/><rect x="18.6" y="3" width="3.4" height="18" rx="1"/></svg>',
};
const STATUS_COLOR = { 온라인: '#23a55a', 자리비움: '#f0b232', 방해금지: '#f23f43', 오프라인: '#80848e' };

const CSS = `
.cp-root{--w1:#7a7ea6;--w2:#6c6a9c;--sq1:#6db4ff;--sq2:#3b7fe3;--pl1:#c3d2ff;--pl2:#c8fbef;--plt:#1d2140;--ink:#1f1b2e;--wall:radial-gradient(70% 38% at 50% 34%,#00000030 0 60%,#0000 61%),radial-gradient(110% 60% at 50% 34%,#0000001e 0 60%,#0000 61%),radial-gradient(150% 85% at 50% 34%,#ffffff14 0 58%,#0000 59%),linear-gradient(170deg,var(--w1) 0%,var(--w2) 100%);--bg:#313338;--bg2:#2b2d31;--bg3:#1e1f22;--txt:#dbdee1;--mut:#949ba4;--acc:#5865f2;--hov:#35373c;font-family:"gg sans","Noto Sans KR","Pretendard",system-ui,sans-serif;color:var(--txt);height:100%;display:flex;flex-direction:column;background:#111214;border-radius:inherit;overflow:hidden;font-size:14px}
.cp-root *{box-sizing:border-box}
.cp-root button{font:inherit;color:inherit;background:none;border:0;cursor:pointer}
.cp-root input,.cp-root textarea,.cp-root select{font:inherit;color:var(--txt);background:var(--bg3);border:1px solid #0000;border-radius:6px;padding:7px 9px;width:100%}
.cp-root input[type=checkbox],.cp-root input[type=radio]{width:auto;flex:none;padding:0;margin:0 6px 0 0;accent-color:var(--acc)}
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
/* 좁은 화면: 서랍에서 폰을 열어도 서랍 뒤에 숨지 않게 */
@media (max-width:700px){.cp-mount{z-index:10050!important}}
/* 스크롤 칸 안의 카드가 눌려 줄어들면 넘치는 게 없어 스크롤이 안 된다(overflow:hidden 카드). 줄지 않게 한다 */
.cp-scroll>*,.cp-feed>*,.cp-home>*,.cp-rail>*{flex-shrink:0}
.cp-mut{color:var(--mut);font-size:12px}
.cp-err{background:#f23f4322;color:#ff8a8c;padding:8px 12px;font-size:12px}
.cp-btn{background:var(--acc)!important;color:#fff!important;border-radius:6px!important;padding:8px 14px!important;font-weight:600}
.cp-btn.cp-sec{background:#4e5058!important}
.cp-btn.cp-danger{background:#da373c!important}
.cp-btn:disabled{opacity:.5;cursor:default}
.cp-link{color:#00a8fc!important;font-size:12px}
.cp-home{flex:1;min-height:0;display:flex;flex-direction:column;padding:6% 7% 4px;gap:14px;overflow-y:auto;overscroll-behavior:contain}
.cp-wid{display:grid;grid-template-columns:1fr 1.05fr;gap:12px;margin-top:auto}
.cp-gl{position:relative;overflow:hidden;box-shadow:0 10px 24px #1b1f3a40,inset 0 1px 0 #ffffffb0,inset 0 -1px 0 #0000001a}
.cp-gl::after{content:"";position:absolute;inset:0 0 52% 0;background:linear-gradient(#ffffff55,#ffffff00);pointer-events:none;border-radius:inherit}
.cp-root .cp-wsq{grid-row:span 2;border-radius:26px;padding:14px 15px;color:#fff;background:linear-gradient(160deg,var(--sq1) 0%,var(--sq2) 100%);display:flex;flex-direction:column;min-height:150px;text-align:left}
.cp-wsq .cp-orb{position:absolute;right:12px;top:10px;width:42px;height:42px;border-radius:50%;background:radial-gradient(circle at 38% 35%,#fff3b0,#ffd23f 55%,#f5b400);box-shadow:0 0 0 5px #ffffff2e,0 4px 10px #0003}
.cp-wsq .cp-big{margin-top:auto;font-size:30px;font-weight:700;letter-spacing:-.5px}
.cp-wsq .cp-wl{font-size:12px;opacity:.92;line-height:1.35;overflow:hidden;text-overflow:ellipsis;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}
.cp-pill{border-radius:30px;padding:10px 14px;text-align:center;color:var(--plt);background:linear-gradient(120deg,var(--pl1) 0%,var(--pl2) 100%)}
.cp-pill .cp-pt{font-size:12px;font-weight:600;opacity:.85}
.cp-pill .cp-pg{font-size:16px;font-weight:800;letter-spacing:-.3px}
.cp-stat{border-radius:30px;padding:9px 14px;background:linear-gradient(180deg,#eef0f8,#d9dcea);color:#1d2140;display:flex;flex-direction:column;gap:3px;font-size:12px;font-weight:700;text-align:left}
.cp-stat span{display:flex;align-items:center;gap:7px}
.cp-stat i{width:14px;height:14px;border-radius:50%;display:inline-block;box-shadow:inset 0 1px 0 #fff8}
.cp-root .cp-search{border-radius:30px;background:linear-gradient(#fff,#eef0f6);color:#2b2f45;display:flex;align-items:center;gap:10px;padding:9px 12px;text-align:left;box-shadow:0 8px 20px #1b1f3a30,inset 0 1px 0 #fff}
.cp-search .cp-grow{font-size:13px;color:#555b75;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.cp-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px 6px}
.cp-app{display:flex;flex-direction:column;align-items:center;gap:6px;font-size:12px;color:#fff;position:relative;text-shadow:0 1px 3px #0006}
.cp-app .cp-ic{width:56px;height:56px;border-radius:19px;display:flex;align-items:center;justify-content:center}
.cp-app .cp-ic svg{position:relative;z-index:1;filter:drop-shadow(0 1px 1px #0002)}
.cp-app.cp-soon .cp-ic{filter:saturate(.55);opacity:.7}
.cp-app.cp-soon span{opacity:.7}
.cp-app{min-width:0}
.cp-app>span:not(.cp-badge){max-width:100%;overflow:hidden;text-align:center;line-height:1.25;word-break:keep-all;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}
.cp-dots{display:flex;justify-content:center;gap:7px;align-items:center}
.cp-dots i{width:6px;height:6px;border-radius:50%;background:#ffffff80}
.cp-dots i.cp-on{background:#fff;width:7px;height:7px}
.cp-dock{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;padding:10px 4px 2px}
.cp-dock .cp-app span:not(.cp-badge){display:none}
.cp-badge{position:absolute;top:-5px;right:2px;background:linear-gradient(#ff6b6e,#e5383b);color:#fff;border-radius:10px;min-width:20px;height:20px;font-size:11px;font-weight:800;display:flex;align-items:center;justify-content:center;padding:0 5px;box-shadow:0 2px 6px #0004,inset 0 1px 0 #fff6;z-index:2;text-shadow:none}
/* 플랫 */
.cp-sty-flat .cp-gl,.cp-sty-flat .cp-search{box-shadow:none!important}
.cp-sty-flat .cp-gl::after{display:none}
.cp-sty-flat.cp-h{background:radial-gradient(90% 50% at 50% 36%,var(--w2) 0 60%,#0000 61%),var(--w1)}
.cp-sty-flat .cp-wsq{background:var(--sq2)!important}
.cp-sty-flat .cp-pill{background:var(--pl1)}
.cp-sty-flat .cp-stat{background:#eef0f6}
.cp-sty-flat .cp-app{text-shadow:none}
.cp-sty-flat .cp-badge{box-shadow:none}
/* 카툰 */
.cp-sty-cartoon{font-family:"Jua","Cafe24 Ssurround","Noto Sans KR",system-ui,sans-serif}
.cp-sty-cartoon.cp-h{background:radial-gradient(#ffffff30 1.3px,#0000 1.7px) 0 0/14px 14px,var(--wall)}
.cp-sty-cartoon .cp-gl,.cp-sty-cartoon .cp-search{border:2.5px solid var(--ink)!important;box-shadow:3px 3px 0 var(--ink)!important}
.cp-sty-cartoon .cp-gl::after{inset:6px 10px auto 10px;height:18%;background:#ffffff70;border-radius:20px}
.cp-sty-cartoon .cp-app{text-shadow:1px 0 0 var(--ink),-1px 0 0 var(--ink),0 1px 0 var(--ink),0 -1px 0 var(--ink),1px 2px 0 var(--ink);font-weight:700}
.cp-sty-cartoon .cp-badge{border:2px solid var(--ink);box-shadow:none}
.cp-sty-cartoon .cp-big{font-weight:800}
.cp-sty-cartoon .cp-btn,.cp-sty-cartoon .cp-chip,.cp-sty-cartoon .cp-send{border:2px solid var(--ink)!important;box-shadow:2px 2px 0 var(--ink)}
.cp-sty-cartoon .cp-post,.cp-sty-cartoon .cp-sw{border:2px solid var(--ink)!important;box-shadow:3px 3px 0 var(--ink)!important}
.cp-sty-cartoon .cp-av{border:2px solid var(--ink)}
/* 테두리 */
.cp-frame{border-radius:34px;padding:9px;box-shadow:0 18px 50px #0007,0 2px 6px #0003,inset 0 1px 0 #ffffffb0,inset 0 0 0 1px #0002}
.cp-frame.f-silver{background:linear-gradient(145deg,#ffffff 0%,#e6e8ef 40%,#c9ccd8 100%)}
.cp-frame.f-black{background:linear-gradient(145deg,#4a4c55 0%,#1c1d22 45%,#0b0c0e 100%)}
.cp-frame.f-white{background:linear-gradient(145deg,#ffffff,#f3f4f8)}
.cp-frame.f-pink{background:linear-gradient(145deg,#ffe4ee 0%,#f7b6cc 55%,#ec97b4 100%)}
.cp-frame.f-gold{background:linear-gradient(145deg,#fff1c9 0%,#e9c77d 50%,#c99a45 100%)}
/* ── 세계관 스타일(0.12.0): 테두리·바탕·글꼴·앱 안 색을 한꺼번에. 색 테마는 따르지 않는다 ── */
.cp-world .cp-gl::after{display:none}
.cp-world .cp-app .cp-ic{background:var(--tile)!important;box-shadow:var(--tileSh)!important}
.cp-world .cp-badge{background:var(--acc);box-shadow:none}
.cp-world .cp-btn,.cp-world .cp-send{background:var(--acc)!important;color:var(--onacc)!important}
.cp-world .cp-chip{background:var(--bg3)!important;color:var(--txt)!important}
.cp-world .cp-chip.cp-on{background:var(--acc)!important;color:var(--onacc)!important}
.cp-world .cp-sns{background:var(--paper);color:var(--pink)}
.cp-world .cp-sns .cp-mut{color:var(--pmut)}
.cp-world .cp-sns input,.cp-world .cp-sns textarea{background:var(--paper2);color:var(--pink);border-color:var(--pline)}
.cp-world .cp-sh,.cp-world .cp-tabs{background:var(--paper2);border-color:var(--pline)}
.cp-world.cp-root .cp-sh .cp-ib{color:var(--pmut)!important}
.cp-world.cp-root .cp-sh .cp-ib:hover{background:var(--pline)!important;color:var(--pink)!important}
.cp-world.cp-root .cp-tabs button{color:var(--pmut)}
.cp-world.cp-root .cp-tabs button.cp-on{color:var(--pink)}
.cp-world .cp-post{background:var(--paper2);box-shadow:none;border:1px solid var(--pline)}
.cp-world .cp-link{color:var(--acc)!important}
.cp-world .cp-root .cp-search,.cp-world .cp-search{background:var(--paper2)!important;color:var(--pink)!important;box-shadow:none!important;border:1px solid var(--pline)}
.cp-world .cp-search .cp-grow{color:var(--pmut)}
.cp-world .cp-stat{background:var(--paper2);color:var(--pink);border:1px solid var(--pline)}
.cp-world .cp-pill{background:var(--paper2);color:var(--pink);border:1px solid var(--pline)}
.cp-world .cp-wsq{box-shadow:var(--tileSh)!important}
/* 중세 판타지: 양피지·나무·청동·밀랍 */
.cp-root.cp-sty-fantasy{--bg:#2b2119;--bg2:#241b14;--bg3:#1b140e;--txt:#eadcbc;--mut:#b49f7c;--acc:#9b2f22;--onacc:#f6ead0;--hov:#3a2d22;--ink:#3b2a1a;--paper:#eadcba;--paper2:#f4ead3;--pink:#3b2a1a;--pmut:#7a6248;--pline:#cdb88f;--tile:radial-gradient(circle at 35% 30%,#e9c98a,#a8793c 60%,#6e4a22);--tileSh:0 0 0 2px #4a3218,0 3px 8px #0006,inset 0 1px 0 #fff6;font-family:"Noto Serif KR","Nanum Myeongjo","Batang",serif}
.cp-sty-fantasy.cp-h{background:radial-gradient(120% 70% at 50% 30%,#00000000 55%,#5a3d1c55 100%),repeating-linear-gradient(8deg,#0000 0 9px,#7a5a3010 9px 10px),linear-gradient(170deg,#efe1bf,#d8c193)}
.cp-sty-fantasy.cp-h .cp-bar,.cp-sty-fantasy.cp-h .cp-homebar{color:#3b2a1a;text-shadow:none}
.cp-sty-fantasy.cp-h .cp-homebar button{color:#3b2a1a!important}
.cp-sty-fantasy.cp-h .cp-bar .cp-grow,.cp-sty-eastern.cp-h .cp-bar .cp-grow{color:#5a4632}
.cp-sty-fantasy.cp-h .cp-batt,.cp-sty-eastern.cp-h .cp-batt{background:#3b2a1a;color:#f4ead3}
.cp-sty-fantasy .cp-bar,.cp-sty-fantasy .cp-homebar{background:#1b140e}
.cp-sty-fantasy .cp-app{color:#3b2a1a;text-shadow:0 1px 0 #fff8;font-weight:700}
.cp-sty-fantasy .cp-app .cp-ic{border-radius:50%}
.cp-sty-fantasy .cp-wsq{background:linear-gradient(160deg,#6e4a22,#3b2a1a)!important;border:2px solid #a8793c}
.cp-sty-fantasy .cp-wsq .cp-orb{background:radial-gradient(circle at 38% 35%,#e8f6ff,#8fd0ff 50%,#3a7fc0);box-shadow:0 0 14px #8fd0ffaa}
.cp-sty-fantasy .cp-pill,.cp-sty-fantasy .cp-stat,.cp-sty-fantasy .cp-search{border:1px solid #a8793c!important}
.cp-frame.s-fantasy{background:linear-gradient(145deg,#8a6236 0%,#5a3b1d 45%,#3a2410 100%);box-shadow:0 18px 50px #0008,inset 0 0 0 2px #c79a55,inset 0 0 0 5px #3a2410}
/* 디젤펑크: 황동·리벳·베이클라이트·호박색 */
.cp-root.cp-sty-diesel{--bg:#1d1b18;--bg2:#171512;--bg3:#25221d;--txt:#f0d9a8;--mut:#a68e62;--acc:#c9812a;--onacc:#1d1b18;--hov:#2e2a23;--ink:#1d1b18;--paper:#e6dcc4;--paper2:#f1ead8;--pink:#2a2520;--pmut:#6e6150;--pline:#c9b98f;--tile:linear-gradient(160deg,#d9b066,#9a6b2c 55%,#5e3f17);--tileSh:0 0 0 2px #2a1e0e,inset 0 0 0 3px #e7c98366,0 3px 6px #0007;font-family:"D2Coding","Courier New","Noto Sans KR",monospace}
.cp-sty-diesel.cp-h{background:radial-gradient(#0000 2.2px,#0000 2.3px) 0 0/22px 22px,repeating-linear-gradient(90deg,#ffffff06 0 2px,#0000 2px 30px),linear-gradient(175deg,#3a352d,#1c1a16)}
.cp-sty-diesel .cp-bar,.cp-sty-diesel .cp-homebar{background:#100f0d;color:#f0b654}
.cp-sty-diesel.cp-h .cp-bar,.cp-sty-diesel.cp-h .cp-homebar{color:#f0b654}
.cp-sty-diesel .cp-app{color:#f0d9a8;text-shadow:0 1px 2px #000}
.cp-sty-diesel .cp-app .cp-ic{border-radius:10px}
.cp-sty-diesel .cp-wsq{background:radial-gradient(circle at 50% 120%,#f5b84a33,#0000 60%),linear-gradient(160deg,#2a261f,#14120f)!important;border:2px solid #9a6b2c;color:#f5b84a}
.cp-sty-diesel .cp-wsq .cp-big{text-shadow:0 0 10px #f5b84a88}
.cp-sty-diesel .cp-wsq .cp-orb{background:radial-gradient(circle,#ffe2a1,#f0a33a 45%,#7a4a12);box-shadow:0 0 0 3px #9a6b2c,0 0 16px #f0a33a99}
.cp-frame.s-diesel{background:radial-gradient(circle at 14px 14px,#f3d08a 0 3px,#0000 3.5px),radial-gradient(circle at calc(100% - 14px) 14px,#f3d08a 0 3px,#0000 3.5px),radial-gradient(circle at 14px calc(100% - 14px),#f3d08a 0 3px,#0000 3.5px),radial-gradient(circle at calc(100% - 14px) calc(100% - 14px),#f3d08a 0 3px,#0000 3.5px),linear-gradient(145deg,#e0b56a 0%,#a8772f 45%,#6b4716 100%);border-radius:22px;box-shadow:0 18px 50px #0008,inset 0 0 0 2px #5a3a10}
/* SF·사이버펑크: 네온·홀로그램 */
.cp-root.cp-sty-scifi{--bg:#0b1120;--bg2:#08101c;--bg3:#111a2e;--txt:#d5ecff;--mut:#6f8bb2;--acc:#14d9ff;--onacc:#03121c;--hov:#14213a;--ink:#03121c;--paper:#0d1628;--paper2:#122038;--pink:#d5ecff;--pmut:#7f9cc4;--pline:#1f3d63;--tile:linear-gradient(160deg,#14d9ff26,#b24bff26);--tileSh:0 0 0 1.5px #14d9ffaa,0 0 14px #14d9ff55,inset 0 0 12px #b24bff33;font-family:"Pretendard","Noto Sans KR",system-ui,sans-serif}
.cp-sty-scifi.cp-h{background:linear-gradient(#14d9ff12 1px,#0000 1px) 0 0/100% 26px,linear-gradient(90deg,#14d9ff12 1px,#0000 1px) 0 0/26px 100%,radial-gradient(90% 60% at 50% 20%,#b24bff40,#0000 70%),linear-gradient(180deg,#0a0f1e,#04060d)}
.cp-sty-scifi .cp-bar,.cp-sty-scifi .cp-homebar{background:#04060d;color:#14d9ff}
.cp-sty-scifi.cp-h .cp-bar,.cp-sty-scifi.cp-h .cp-homebar{color:#14d9ff}
.cp-sty-scifi .cp-app{color:#d5ecff;text-shadow:0 0 6px #14d9ff99}
.cp-sty-scifi .cp-app .cp-ic svg{filter:drop-shadow(0 0 4px #14d9ff)}
.cp-sty-scifi .cp-wsq{background:linear-gradient(160deg,#14d9ff22,#b24bff33)!important;border:1px solid #14d9ffaa}
.cp-sty-scifi .cp-wsq .cp-big{text-shadow:0 0 12px #14d9ff}
.cp-sty-scifi .cp-wsq .cp-orb{background:radial-gradient(circle,#fff,#ff4bd8 50%,#6a1aff);box-shadow:0 0 18px #ff4bd8}
.cp-sty-scifi .cp-post{border-color:#14d9ff55}
.cp-frame.s-scifi{background:linear-gradient(145deg,#1b2236,#06080f);box-shadow:0 18px 50px #000a,0 0 0 1px #14d9ff88,0 0 24px #14d9ff44,inset 0 0 0 1px #b24bff66}
/* 동양·무협: 한지·옻칠·먹·주홍 */
.cp-root.cp-sty-eastern{--bg:#221a16;--bg2:#1c1512;--bg3:#2c221d;--txt:#efe6d6;--mut:#a89784;--acc:#c0392b;--onacc:#fbf3e4;--hov:#33281f;--ink:#1a1412;--paper:#f1e9d8;--paper2:#f8f3e8;--pink:#241c18;--pmut:#7d6d5d;--pline:#d9cbb2;--tile:linear-gradient(160deg,#2b211c,#120d0b);--tileSh:0 0 0 2px #b8892f,0 3px 8px #0006;font-family:"Noto Serif KR","Nanum Myeongjo","Batang",serif}
.cp-sty-eastern.cp-h{background:radial-gradient(60% 40% at 70% 22%,#c0392b22,#0000 70%),repeating-linear-gradient(115deg,#0000 0 14px,#8a6d4a0c 14px 15px),repeating-linear-gradient(25deg,#0000 0 19px,#8a6d4a0a 19px 20px),linear-gradient(180deg,#f4ecdb,#e3d5bb)}
.cp-sty-eastern.cp-h .cp-bar,.cp-sty-eastern.cp-h .cp-homebar{color:#241c18;text-shadow:none}
.cp-sty-eastern.cp-h .cp-homebar button{color:#241c18!important}
.cp-sty-eastern .cp-bar,.cp-sty-eastern .cp-homebar{background:#120d0b}
.cp-sty-eastern .cp-app{color:#241c18;text-shadow:0 1px 0 #fff9;font-weight:700}
.cp-sty-eastern .cp-app .cp-ic{border-radius:14px}
.cp-sty-eastern .cp-app .cp-ic svg{fill:#e8c46a}
.cp-sty-eastern .cp-wsq{background:linear-gradient(160deg,#2b211c,#120d0b)!important;border:2px solid #b8892f;color:#f4ecdb}
.cp-sty-eastern .cp-wsq .cp-orb{background:radial-gradient(circle at 40% 38%,#ff8a6a,#c0392b 60%,#7a1d14);box-shadow:0 0 0 4px #c0392b33}
.cp-frame.s-eastern{background:linear-gradient(145deg,#3a2a22 0%,#160f0c 55%,#0a0706 100%);box-shadow:0 18px 50px #0008,inset 0 0 0 2px #b8892f,inset 0 0 0 4px #160f0c,inset 0 0 0 5px #c0392b}
.cp-frame.s-flat{box-shadow:0 6px 18px #0003}
.cp-frame.s-cartoon{border:3px solid #1f1b2e;box-shadow:6px 6px 0 #1f1b2e}
/* 설정 */
.cp-sws{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
.cp-root .cp-sw{border-radius:14px;padding:0;overflow:hidden;display:flex;flex-direction:column;border:2px solid #0000;background:#2b2d31}
.cp-root .cp-sw.cp-on{border-color:#fff}
.cp-sw .cp-swc{height:46px;position:relative}
.cp-sw .cp-swc i{position:absolute;right:6px;bottom:6px;width:14px;height:14px;border-radius:50%;border:2px solid #fff}
.cp-sw span{font-size:11px;padding:4px 0;color:var(--txt)}
.cp-colors{display:flex;gap:8px}
.cp-colors label{flex:1}
.cp-colors input{height:34px;padding:2px}
/* SNS */
.cp-sns{flex:1;min-height:0;display:flex;flex-direction:column;background:#f4f5f9;color:#1d2140}
.cp-sns .cp-mut{color:#6b7083}
.cp-sns input,.cp-sns textarea{background:#fff;color:#1d2140;border:1px solid #dfe2ea}
.cp-sh{display:flex;align-items:center;gap:6px;padding:10px 12px;background:#fff;border-bottom:1px solid #e7e9f0;flex:0 0 auto}
.cp-sh b{font-size:17px;letter-spacing:-.3px}
.cp-root .cp-sh .cp-ib{color:#4b5068!important}
.cp-root .cp-sh .cp-ib:hover{background:#eef0f6!important;color:#1d2140!important}
.cp-tabs{display:flex;background:#fff;border-bottom:1px solid #e7e9f0;flex:0 0 auto}
.cp-root .cp-tabs button{flex:1;padding:9px 0;font-weight:600;color:#8a8fa3;border-bottom:2px solid #0000}
.cp-root .cp-tabs button.cp-on{color:#1d2140;border-color:var(--acc)}
.cp-feed{flex:1;min-height:0;overflow-y:auto;padding:10px;display:flex;flex-direction:column;gap:10px;overscroll-behavior:contain}
.cp-post{background:#fff;border-radius:16px;padding:12px;box-shadow:0 2px 10px #1b1f3a12;display:flex;flex-direction:column;gap:8px}
.cp-ph{display:flex;align-items:center;gap:9px}
.cp-ph b{font-size:14px}
.cp-ph .cp-mut{font-size:11px}
.cp-ptext{white-space:pre-wrap;word-break:break-word;line-height:1.45;font-size:14px}
.cp-photo{border-radius:12px;min-height:120px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;color:#fff;text-align:center;padding:14px;font-size:12px;text-shadow:0 1px 3px #0005}
.cp-photo b{font-size:26px}
.cp-acts{display:flex;gap:14px;font-size:13px;color:#5b6075}
.cp-root .cp-acts button{display:flex;align-items:center;gap:4px;color:#5b6075;padding:2px 0}
.cp-root .cp-acts button.cp-liked{color:#f2456b}
.cp-cmt{display:flex;gap:8px;font-size:13px}
.cp-cmt .cp-ln{padding:0}
.cp-sbusy{font-size:12px;color:#6b7083;text-align:center;padding:4px}
.cp-prof{background:#fff;border-radius:16px;overflow:hidden;box-shadow:0 2px 10px #1b1f3a12}
.cp-prof .cp-banner{height:64px;background:linear-gradient(120deg,var(--sq1),var(--acc))}
.cp-prof .cp-pin{padding:0 14px 12px;display:flex;flex-direction:column;gap:4px}
.cp-prof .cp-av{margin-top:-28px;border:4px solid #fff}
.cp-stats{display:flex;gap:14px;font-size:12px;color:#5b6075}
.cp-stats b{color:#1d2140}
.cp-fab{position:absolute;right:16px;bottom:16px;width:50px;height:50px;border-radius:50%!important;background:linear-gradient(160deg,var(--sq1),var(--acc))!important;color:#fff!important;display:flex!important;align-items:center;justify-content:center;box-shadow:0 6px 16px #0004;z-index:3}
.cp-root .cp-banner-n{position:absolute;left:8px;right:8px;top:6px;z-index:9;background:#fffffff2;color:#1d2140;border-radius:16px;padding:9px 12px;display:flex;gap:9px;align-items:center;box-shadow:0 8px 24px #0005;text-align:left;animation:cp-drop .25s ease-out}
.cp-banner-n .cp-sub{font-size:12px;color:#5b6075;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
@keyframes cp-drop{from{transform:translateY(-20px);opacity:0}to{transform:none;opacity:1}}
.cp-tier{font-size:10px;border-radius:4px;padding:0 4px;margin-left:5px;vertical-align:1px;background:#4e5058;color:#fff}
.cp-tier.main{background:var(--acc)}
/* 커뮤니티 */
.cp-root .cp-brd{display:flex;gap:10px;align-items:center;background:#fff;border-radius:14px;padding:11px 12px;text-align:left;box-shadow:0 2px 10px #1b1f3a12;position:relative}
.cp-rn{display:inline-block;margin-left:5px;padding:0 6px;border-radius:8px;background:#e8eafc;color:#4a55b8;font-size:10.5px;font-weight:600;vertical-align:1px}
.cp-world .cp-rn{background:var(--pline);color:var(--pink)}
.cp-nrow{display:grid;grid-template-columns:64px 1fr 1fr;gap:6px;align-items:center;font-size:12px}
.cp-nrow .cp-nn{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600}
.cp-acard{background:#fff;color:#1d2140;border-radius:14px;padding:12px;display:flex;flex-direction:column;gap:9px;box-shadow:0 2px 10px #1b1f3a12}
.cp-arow{display:flex;align-items:center;gap:8px;font-size:13px;min-height:32px}
.cp-arow .cp-grow{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.cp-arow.cp-off .cp-grow{opacity:.5}
.cp-root .cp-arow .cp-asel{width:118px;flex:0 0 118px;background:#f1f3f9;color:#1d2140}
.cp-sns .cp-f .cp-asel{background:#fff;color:#1d2140}
.cp-world .cp-acard{background:var(--paper2);color:var(--pink);box-shadow:none;border:1px solid var(--pline)}
.cp-root.cp-world .cp-sns .cp-asel{background:var(--paper);color:var(--pink);border-color:var(--pline)}
.cp-brd .cp-bic{width:40px;height:40px;border-radius:12px;display:flex;align-items:center;justify-content:center;color:#fff;font-weight:800;font-size:17px;flex:0 0 auto}
.cp-b2{display:inline-block;font-size:10px;font-weight:700;border-radius:5px;padding:1px 5px;margin-left:5px;vertical-align:1px;background:#eef0f6;color:#5b6075}
.cp-b2.adult{background:#ffe0e6;color:#d6284d}
.cp-b2.anon{background:#e9e4ff;color:#6a4fd8}
.cp-qlist{display:flex;flex-direction:column;background:#fff;border-radius:14px;overflow:hidden;box-shadow:0 2px 10px #1b1f3a12}
.cp-root .cp-q{display:flex;flex-direction:column;gap:3px;padding:10px 12px;border-bottom:1px solid #eef0f4;text-align:left}
.cp-q:last-child{border-bottom:0}
.cp-q .cp-qt{font-size:14px;font-weight:600;line-height:1.35;word-break:break-word}
.cp-q .cp-qt em{font-style:normal;color:var(--acc);font-weight:700;margin-left:4px;font-size:12px}
.cp-qm{font-size:11px;color:#8a8fa3;display:flex;gap:7px;flex-wrap:wrap}
.cp-real{color:#d6284d;font-size:10px;font-weight:700}
.cp-root .cp-wbar{display:flex;gap:6px;align-items:center;background:#fff;border-radius:24px;padding:4px 4px 4px 14px;box-shadow:0 2px 12px #1b1f3a18;border:1.5px solid var(--acc)}
.cp-root .cp-wbar input{flex:1;min-width:0;border:none!important;background:none!important;box-shadow:none!important;padding:6px 0!important;font-size:14px;color:#1d2140;outline:none}
.cp-root .cp-wgo{background:var(--acc)!important;color:#fff!important;border-radius:50%!important;width:34px;height:34px;display:flex;align-items:center;justify-content:center;flex:0 0 auto}
.cp-wlogo{text-align:center;font-size:26px;font-weight:800;letter-spacing:-.5px;color:var(--acc);padding:8px 0 0}
.cp-wsec{background:#fff;border-radius:14px;padding:8px 12px;box-shadow:0 2px 10px #1b1f3a12;display:flex;flex-direction:column}
.cp-wh{font-size:13px;padding:4px 0}
.cp-root .cp-wr{display:flex;flex-direction:column;gap:2px;text-align:left;padding:8px 0;border-bottom:1px solid #eef0f4;min-width:0}
.cp-wsec>.cp-wr:last-child,.cp-wsec>.cp-row:last-child .cp-wr{border-bottom:none}
.cp-wt{color:#1a4fd6;font-size:14px;font-weight:600;line-height:1.35;word-break:break-word}
.cp-ws{color:#1a8a4a;font-size:11.5px}
.cp-wd{color:#4b5068;font-size:12.5px;line-height:1.4;word-break:break-word}
.cp-root .cp-wchip{background:#fff!important;color:#1d2140!important;box-shadow:0 1px 6px #1b1f3a14}
.cp-wbody{display:flex;flex-direction:column;gap:7px;font-size:14px;line-height:1.55;word-break:break-word}
.cp-wbody p{margin:0}.cp-wbody h4{margin:6px 0 0;font-size:15px}
.cp-wli{padding-left:14px;position:relative}.cp-wli::before{content:'•';position:absolute;left:3px;color:var(--acc)}
.cp-wtab{display:flex;flex-direction:column;border:1px solid #e3e6ee;border-radius:8px;overflow:hidden;font-size:12.5px}
.cp-wtr{display:flex}.cp-wtr+.cp-wtr{border-top:1px solid #eef0f4}.cp-wtr.h{background:#f1f3f8;font-weight:700}
.cp-wtr span{flex:1;padding:5px 7px;min-width:0;word-break:break-word}
.cp-wph{background:#eef0f6;border-radius:10px;padding:10px;color:#4b5068;font-size:12.5px}
.cp-root .cp-sh .cp-wstar.cp-on{color:#f5b301!important}
.cp-qbody{background:#fff;border-radius:14px;padding:14px;box-shadow:0 2px 10px #1b1f3a12;display:flex;flex-direction:column;gap:10px}
.cp-qbody h3{margin:0;font-size:17px;line-height:1.35;word-break:break-word}
.cp-root .cp-upbtn{align-self:center;border:2px solid var(--acc)!important;color:var(--acc)!important;border-radius:20px!important;padding:6px 18px!important;font-weight:800}
.cp-root .cp-upbtn.cp-on{background:var(--acc)!important;color:#fff!important}
.cp-ccm{background:#fff;border-radius:12px;padding:9px 11px;font-size:13px;display:flex;flex-direction:column;gap:3px}
.cp-ccm.mine{background:#f0f3ff}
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
.cp-list{flex:1;min-width:0;min-height:0;background:var(--bg2);display:flex;flex-direction:column}
.cp-lh{padding:12px 12px 10px;font-weight:700;font-size:15px;color:#f2f3f5;border-bottom:1px solid #1f2023;display:flex;align-items:center;gap:6px}
.cp-item{display:flex;align-items:center;gap:9px;padding:7px 10px;margin:1px 6px;border-radius:6px;color:var(--mut);text-align:left;width:calc(100% - 12px)}
.cp-item:hover{background:var(--hov);color:var(--txt)}
.cp-item.cp-unread{color:#fff;font-weight:600}
.cp-item .cp-sub{font-size:12px;color:var(--mut);overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font-weight:400}
.cp-cat{font-size:11px;font-weight:700;color:var(--mut);text-transform:uppercase;padding:14px 12px 4px;letter-spacing:.3px}
.cp-av{flex:0 0 auto;border-radius:50%;display:flex;align-items:center;justify-content:center;color:#fff;font-weight:700;position:relative}
.cp-avi{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;border-radius:50%;background:inherit}
.cp-srow{display:flex;gap:8px}.cp-srow .cp-search:first-child{flex:1;min-width:0}
.cp-root .cp-bell{position:relative;flex:0 0 auto;justify-content:center;font-size:17px;padding:9px 14px}
.cp-nbadge{position:absolute;top:-4px;right:-4px;background:#f23f43;color:#fff;font-size:11px;font-weight:800;border-radius:9px;min-width:18px;height:18px;line-height:18px;text-align:center;padding:0 4px}
.cp-nic{width:34px;height:34px;flex:0 0 auto;border-radius:50%;background:#e9ebf3;display:flex;align-items:center;justify-content:center;font-size:18px}
.cp-quote{display:block;max-width:100%;text-align:left;font-size:12px;color:var(--mut)!important;border-left:3px solid #4e5058!important;padding:1px 7px!important;margin:2px 0 3px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;background:none!important}
.cp-quote b{color:#c4c9ce;font-weight:600}
.cp-mention{background:#5865f240;color:#c9cdfb;border-radius:3px;padding:0 2px;font-weight:600}
.cp-ln{cursor:pointer;border-radius:4px}
.cp-ln.cp-ment{background:#faa61a1f;box-shadow:inset 2px 0 #faa61a;padding-left:6px}
.cp-ln.cp-flash{background:#5865f240;transition:background .3s}
.cp-pinmark{font-size:11px}
.cp-reacts{display:flex;flex-wrap:wrap;gap:4px;margin:3px 0 1px}
.cp-rx{display:inline-flex!important;gap:4px;align-items:center;background:#2b2d31!important;border:1px solid #3f4147!important;border-radius:8px!important;padding:1px 7px!important;font-size:12px;color:#dbdee1!important}
.cp-rx.cp-on{background:#5865f233!important;border-color:#5865f2!important}
.cp-mact{display:flex;flex-wrap:wrap;gap:4px;padding:5px;margin:3px 0;background:#111214;border-radius:8px}
.cp-mact button{background:#2b2d31!important;color:#dbdee1!important;border-radius:6px!important;padding:3px 8px!important;font-size:12px}
.cp-mact .cp-rxb{font-size:15px;padding:2px 6px!important}
.cp-rbar:empty,.cp-sug:empty{display:none}
.cp-rbar{display:flex;align-items:center;gap:6px;font-size:12px;color:var(--mut);padding:4px 10px 0;background:var(--bg)}
.cp-sug{display:flex;flex-direction:column;background:var(--bg2);max-height:170px;overflow:auto;border-top:1px solid #1f2023}
.cp-sug .cp-item{padding:5px 10px}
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
.cp-root{position:relative}
.cp-toast{position:absolute;left:50%;bottom:62px;transform:translateX(-50%);background:#111214e6;color:#fff;padding:7px 13px;border-radius:14px;font-size:12px;z-index:60;pointer-events:none;max-width:86%;text-align:center;box-shadow:0 4px 14px #0005;animation:cp-tin .15s ease-out}
.cp-toast.cp-bad{background:#a12d2fe6}
@keyframes cp-tin{from{opacity:0;transform:translate(-50%,6px)}to{opacity:1;transform:translate(-50%,0)}}
.cp-dsaved{position:sticky;top:0;z-index:5;background:#2d7d46;color:#fff;padding:6px 10px;border-radius:6px;font-size:12px}
.cp-dsaved.cp-bad{background:#a12d2f}
.cp-hint{opacity:.72;font-size:11px;line-height:1.45;margin-top:-6px}
.cp-savedmark{display:inline-block;margin-left:6px;padding:1px 7px;border-radius:9px;background:#2d7d46;color:#fff!important;font-size:11px;font-weight:600;vertical-align:middle}
.cp-chip.cp-justsaved,.cp-sw.cp-justsaved,.cp-btn.cp-justsaved{outline:2px solid #3ba55c;outline-offset:2px;animation:cp-pulse 1s ease-out 3}
@keyframes cp-pulse{0%{outline-color:#3ba55c}50%{outline-color:#3ba55c00}100%{outline-color:#3ba55c}}
.cp-dlast{font-size:11.5px;color:#3ba55c;font-weight:600}
.cp-res{font-size:12px;line-height:1.5;padding:7px 10px;border-radius:8px;background:#3ba55c22;border:1px solid #3ba55c66;white-space:pre-line}
.cp-res.cp-busy{background:#5865f222;border-color:#5865f266}
.cp-res.cp-bad{background:#ed424522;border-color:#ed424566}
.cp-res.cp-none{background:#949ba422;border-color:#949ba466}
.cp-drawer h4{margin:6px 0 0;font-size:13px}
.cp-drawer pre{white-space:pre-wrap;font-size:11px;background:var(--lumiverse-fill-subtle,#0002);padding:8px;border-radius:6px;max-height:360px;overflow:auto}
.cp-drawer label{display:flex;flex-direction:column;gap:3px;font-size:12px}
.cp-drawer input,.cp-drawer select,.cp-drawer textarea{font:inherit;padding:5px 7px}
.cp-dbtn{padding:6px 10px;border-radius:6px;border:1px solid var(--lumiverse-border,#8884);background:var(--lumiverse-fill-subtle,#0001);color:inherit;cursor:pointer}
.cp-dbtn.cp-p{background:#5865f2;color:#fff;border-color:#5865f2}
`;

function avatar(name, color, size = 36, status, img) {
  const a = el('div', { class: 'cp-av', style: `width:${size}px;height:${size}px;background:${color || colorOf(name)};font-size:${Math.round(size * 0.42)}px` }, [String(name || '?').trim().slice(0, 1)]);
  if (img) { const im = el('img', { class: 'cp-avi', src: img, alt: '' }); im.addEventListener('error', () => im.remove()); a.append(im); }
  if (status) a.append(el('span', { class: 'cp-st', style: `width:${Math.round(size * 0.42)}px;height:${Math.round(size * 0.42)}px;background:${STATUS_COLOR[status] || STATUS_COLOR.오프라인}` }));
  return a;
}

// 올린 그림 → 가운데를 정사각형으로 잘라 작게(폰 파일에 들어가므로)
const shrinkImg = (file, size = 192) => new Promise((resolve, reject) => {
  const fr = new FileReader();
  fr.onerror = () => reject(new Error('그림을 읽지 못했습니다.'));
  fr.onload = () => {
    const im = new Image();
    im.onerror = () => reject(new Error('그림을 열지 못했습니다.'));
    im.onload = () => {
      const m = Math.min(im.width, im.height);
      const cv = document.createElement('canvas');
      cv.width = size; cv.height = size;
      cv.getContext('2d').drawImage(im, (im.width - m) / 2, (im.height - m) / 2, m, m, 0, 0, size, size);
      resolve(cv.toDataURL('image/jpeg', 0.85));
    };
    im.src = fr.result;
  };
  fr.readAsDataURL(file);
});
const EMO = ['👍', '❤️', '😂', '😮', '😢', '🙏'];
const cutT = (t, n) => { const x = String(t || '').replace(/\s+/g, ' ').trim(); return x.length > n ? `${x.slice(0, n)}…` : x; };
const richText = (t) => String(t).split(/(@[^\s@,.!?…:;]{1,20})/).filter(Boolean).map((x) => (x.length > 1 && x.startsWith('@') ? el('span', { class: 'cp-mention', text: x }) : x));

export function setup(ctx) {
  // ── 백엔드 요청 ──
  const waits = new Map();
  let seq = 0;
  const offBack = ctx.onBackendMessage((msg) => {
    if (!msg) return;
    if (!msg.requestId) {
      if (msg.type === 'changed' && msg.chatId === S.chatId) refreshSoon();
      if (msg.type === 'error' && msg.chatId === S.chatId) { S.error = msg.thread ? `답장 실패: ${msg.error}` : String(msg.error || '실패'); const er = S.error; render(); toast(er, true); }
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
    screen: lsGet('screen', 'home'), server: lsGet('server', 'dm'), thread: '', members: false, sns: { view: 'feed', id: '' }, cm: { view: 'list', board: '', id: '' }, wb: { view: 'home', id: '' },
    edit: null, // 편집 중인 폼 {kind:'server'|'person', ...}
    drafts: {}, seen: lsGet('seen', {}), replyTo: {}, pins: false,
  };
  const save = () => { lsSet('screen', S.screen === 'chat' ? 'msg' : S.screen); lsSet('server', S.server); };
  const hist = [];
  const go = (screen, extra = {}) => {
    if (screen === 'home') hist.length = 0;
    else if (screen !== S.screen || extra.thread !== undefined || extra.sns !== undefined || extra.cm !== undefined || extra.wb !== undefined) hist.push({ screen: S.screen, server: S.server, thread: S.thread, sns: S.sns, cm: S.cm, wb: S.wb });
    if (hist.length > 30) hist.shift();
    Object.assign(S, { screen, members: false, edit: null, error: '' }, extra); save(); render();
  };
  const goBack = () => {
    if (S.edit) { S.edit = null; render(); return; }
    const h = hist.pop();
    if (!h) { go('home'); return; }
    Object.assign(S, { screen: h.screen, server: h.server, thread: h.thread, sns: h.sns || { view: 'feed', id: '' }, cm: h.cm || { view: 'list', board: '', id: '' }, wb: h.wb || { view: 'home', id: '' }, members: false, edit: null, error: '' }); save(); render();
  };

  const activeChatId = () => { try { return ctx.getActiveChat?.()?.chatId || ''; } catch { return ''; } };
  async function refresh(create = false) {
    const id = activeChatId();
    if (id !== S.chatId) { S.chatId = id; S.thread = ''; if (S.screen === 'chat') S.screen = 'msg'; }
    if (!id) { S.d = null; render(); drawer.render(); return; }
    S.loading = true;
    try {
      const before = S.d?.connected && S.d.chatId === id ? new Set((S.d.notifs || []).map((x) => x.id)) : null;
      S.d = (await ask('state', { chatId: id, create }));
      if (before && S.d?.connected) notifyNew(before);
      S.error = '';
    } catch (e) { S.error = e.message; }
    S.loading = false;
    render();
    drawer.render();
  }
  // 새 소식(답장·선톡·SNS·커뮤니티·뉴스) → 화면 위 배너. 지금 그 화면을 보고 있으면 띄우지 않는다.
  let bannerTimer = null;
  const onTarget = (g = {}) => {
    if (g.screen === 'chat') return S.screen === 'chat' && S.thread === g.thread;
    if (g.screen === 'sns') return S.screen === 'sns' && (g.view !== 'post' || S.sns?.id === g.id);
    if (g.screen === 'board') return S.screen === 'board' && S.cm?.board === g.board && (g.view !== 'post' || S.cm?.id === g.id);
    return S.screen === g.screen;
  };
  function notifyNew(before) {
    const n = (S.d.notifs || []).find((x) => !before.has(x.id));
    if (!n || (win?.visible() && onTarget(n.go))) return;
    S.banner = n;
    clearTimeout(bannerTimer);
    bannerTimer = setTimeout(() => { S.banner = null; render(); }, 6000);
  }
  // 알림 누르면 그 자리로
  const openGo = (g = {}) => {
    if (g.screen === 'chat' && g.thread) return go('chat', { thread: g.thread });
    if (g.screen === 'sns') return go('sns', { sns: { view: g.view || 'feed', id: g.id || '' } });
    if (g.screen === 'board') return go('board', { cm: { view: g.view || 'list', board: g.board || '', id: g.id || '' } });
    if (g.screen === 'web') return go('web', { wb: { view: g.view || 'home', id: g.id || '' } });
    return go(g.screen || 'home');
  };
  const notiSeen = () => S.seen[S.chatId]?.noti || 0;
  const notiUnread = () => (S.d?.notifs || []).filter((x) => x.ts > notiSeen()).length;
  const markNoti = () => { const t = S.d?.notifs?.[0]?.ts || 0; if (t && t !== notiSeen()) { S.seen[S.chatId] = { ...(S.seen[S.chatId] || {}), noti: t }; lsSet('seen', S.seen); } };
  let refreshTimer = null;
  const refreshSoon = () => { clearTimeout(refreshTimer); refreshTimer = setTimeout(() => refresh(), 250); };
  // 설정을 누르면 무엇이 바뀌었는지 작게 알려 주고(토스트), 다시 그려도 스크롤 자리를 지킨다
  let lastTap = null; // { msg, at }
  let toastT = null;
  const toast = (msg, bad = false) => {
    root.querySelector('.cp-toast')?.remove();
    if (!msg) return;
    root.append(el('div', { class: `cp-toast${bad ? ' cp-bad' : ''}`, text: msg }));
    clearTimeout(toastT);
    toastT = setTimeout(() => root.querySelector('.cp-toast')?.remove(), 5000);
  };
  // 누른 칩·버튼의 이름과 그 위 제목(<b>)으로 「제목: 고른 것」을 만든다
  const headOf = (node) => { let n = node; for (let i = 0; n && i < 8; i++) { n = n.previousElementSibling; if (n?.tagName === 'B') return n.textContent.trim(); } return ''; };
  const tapMsg = (t) => {
    if (t.matches('input[type="color"]')) return `✓ ${t.closest('label')?.firstChild?.textContent || '색'} 바꿈`;
    const name = (t.title || t.textContent || '').trim();
    if (t.matches('.cp-chip, .cp-sw')) { const h = headOf(t.closest('.cp-chips, .cp-sws') || t); return `✓ ${h ? `${h}: ` : ''}${name}`; }
    if (/저장|기본으로/.test(name)) return `✓ ${name === '저장' ? '저장했어요' : `${name} — 저장했어요`}`;
    if (/정리|보기|불러오/.test(name)) return `✓ ${name} — 요청했어요`;
    return '';
  };
  const noteTap = (e) => {
    const t = e.target?.closest?.('.cp-chip, .cp-sw, .cp-btn, input[type="color"]');
    if (!t || t.matches('.cp-act')) { lastTap = null; return; }
    const group = t.closest('.cp-chips, .cp-sws');
    lastTap = { msg: tapMsg(t), head: group ? headOf(group) : '', name: (t.title || t.textContent || '').trim(), kind: group ? 'chip' : t.matches('.cp-btn') ? 'btn' : 'other', at: Date.now() };
  };
  // 동작 버튼(모델을 부르는 것): 저장이 아니라 「무엇을 했고 결과가 어떤지」를 버튼 아래에 남긴다
  S.actRes = {};
  const actionBtn = (key, label, busyText, run) => {
    const st = S.actRes[key];
    const busy = st?.kind === 'busy';
    const btn = el('button', { class: 'cp-btn cp-sec cp-act', type: 'button', text: busy ? busyText : label, disabled: busy, onclick: async () => {
      S.actRes[key] = { kind: 'busy', text: `${busyText} 끝나면 결과가 여기 남아요.` };
      render();
      try { S.actRes[key] = await run(); } catch (e) { S.actRes[key] = { kind: 'bad', text: `실패 — ${e.message}` }; }
      S.actRes[key].at = new Date().toTimeString().slice(0, 5);
      render(); drawer.render();
    } });
    return el('div', { class: 'cp-col', style: 'gap:6px' }, [btn, st ? el('div', { class: `cp-res cp-${st.kind}`, text: `${st.text}${st.at ? `  (${st.at})` : ''}` }) : null]);
  };
  const nudgeRes = (r) => {
    const x = r.result || {};
    if (x.sent?.length) return { kind: 'ok', text: `📩 먼저 연락이 왔어요(메신저·알림에서 확인):\n${x.sent.map((m) => `· ${m.who} → ${m.where}: "${m.text}"`).join('\n')}` };
    if (x.noOne) return { kind: 'none', text: '연락할 수 있는 사람이 없어요. 사람 앱에서 활동량이 모두 「안 함」인지 보세요(모델 호출 없음).' };
    return { kind: 'none', text: `모델이 살펴봤는데 지금은 아무도 먼저 연락하지 않기로 했어요(후보 ${x.asked || 0}명). 지금 장면에 같이 있거나, 연락할 이유가 없다고 본 거예요. 이야기 시간이 흐른 뒤 다시 해 보세요.` };
  };
  const storyRes = (r) => {
    const x = r.result || {};
    if (x.none) return { kind: 'none', text: '이미 최신이에요. 마지막 정리 뒤 새 본편 메시지가 없어서 아무것도 하지 않았어요(모델 호출 없음).' };
    return { kind: 'ok', text: `정리했어요: 본편 메시지 ${x.from}개를 읽어 줄거리 ${x.plot}줄 · 세계 ${x.world}줄로. 이제 답장·SNS·선톡이 이걸 참고해요. 내용은 서랍 탭 「본편 기억」에서 보고 고칠 수 있어요.` };
  };
  const flowRes = (r) => {
    const x = r.result || {};
    if (x.none) return { kind: 'none', text: '정리할 새 소식이 없어요(모델 호출 없음).' };
    return { kind: 'ok', text: `정리했어요: 새 소식 ${x.from}개 → 폰 흐름 ${x.lines}줄. 다음 본편 응답에 들어가요. 내용은 서랍 탭 「폰 흐름」에서 볼 수 있어요.` };
  };
  const runAct = (type, fmt) => async () => { const r = await ask(type, { chatId: S.chatId, wait: true }, 180000); if (r.state) S.d = r.state; return fmt(r); };
  // 저장된 자리 표시: 그 화면에 있는 동안 제목 옆에 「✓ 저장됨」이 남고, 누른 칩·버튼은 잠깐 테두리가 깜빡인다
  const markSaved = () => {
    const m = S.saved;
    if (!m || m.screen !== S.screen) return;
    const fresh = Date.now() - m.at < 4000;
    if (m.kind === 'chip' && m.head) {
      const h = [...root.querySelectorAll('b')].find((b) => b.textContent.trim() === m.head);
      if (!h) return;
      h.append(el('span', { class: 'cp-savedmark', text: `✓ 저장됨 · ${m.name}` }));
      if (fresh) { let g = h.nextElementSibling; for (let i = 0; g && i < 4 && !g.matches('.cp-chips, .cp-sws'); i++) g = g.nextElementSibling; [...(g?.querySelectorAll('.cp-chip, .cp-sw') || [])].find((b) => (b.title || b.textContent).trim() === m.name)?.classList.add('cp-justsaved'); }
    } else if (m.kind === 'btn' && m.name) {
      const b = [...root.querySelectorAll('.cp-btn')].find((x) => x.textContent.trim() === m.name);
      if (!b) return;
      b.after(el('span', { class: 'cp-savedmark', text: '✓ 저장됨' }));
      if (fresh) b.classList.add('cp-justsaved');
    }
  };
  const act = async (fn) => {
    let ok = true;
    try { const r = await fn(); if (r && 'connected' in r) S.d = r; S.error = ''; } catch (e) { S.error = e.message; ok = false; }
    const tap = lastTap && Date.now() - lastTap.at < 60000 ? lastTap : null; // 누른 것(저장을 기다리는 동안 버블로 기록됨)
    lastTap = null;
    render(); drawer.render();
    if (!ok) toast(`저장하지 못했어요 — ${S.error}`, true);
    else if (tap?.msg) { toast(tap.msg); S.saved = { ...tap, screen: S.screen, at: Date.now() }; markSaved(); }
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
  // 프로필 사진: 직접 넣은 것 → 채팅 캐릭터면 Lumiverse 아바타 → 없으면 글자
  const charAv = (p) => (p?.charAv && p.characterId ? `/api/v1/characters/${encodeURIComponent(p.characterId)}/avatar?size=sm` : '');
  const imgOf = (id) => {
    if (id === 'me') return S.d?.me?.avatar || '';
    const p = S.d?.people?.[id];
    return p?.avatar || charAv(p);
  };
  const av = (id, size, status) => { const p = person(id); return avatar(p.nick || p.name, p.color, size, status, imgOf(id)); };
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
  root.addEventListener('click', (e) => noteTap(e)); // 설정을 누르면 무엇을 바꿨는지 기억(저장 알림용). act는 저장을 기다린 뒤 읽는다
  root.addEventListener('change', (e) => noteTap(e));
  const removeStyle = typeof ctx.dom?.addStyle === 'function' ? ctx.dom.addStyle(CSS) : null;
  let win = null;
  let frameEl = null; // 떠 있는 폰의 테두리(테마 따라 바뀜)
  const narrow = () => window.innerWidth < 700;
  try {
    if (narrow() && typeof ctx.ui.mountApp === 'function') {
      const m = ctx.ui.mountApp({ className: 'cp-mount', position: 'app-overlay' });
      // 오버레이 그릇은 크기가 없어서(Lumiverse가 relative만 줌) 화면 전체에 고정한다
      m.root.append(el('div', { style: 'position:fixed;inset:0;display:flex;z-index:9990' }, [root]));
      if (!removeStyle) m.root.append(el('style', { text: CSS }));
      m.setVisible(false);
      let vis = false;
      win = { show: () => { vis = true; m.setVisible(true); }, hide: () => { vis = false; m.setVisible(false); }, visible: () => vis, destroy: () => m.destroy() };
    } else {
      const sizeOf = () => { const h = Math.min(820, Math.max(360, window.innerHeight - 32)); return { h, w: Math.max(300, Math.round(h * 0.48)) }; };
      const { w, h } = sizeOf();
      const fw = ctx.ui.createFloatWidget({ width: w, height: h, initialPosition: { x: Math.max(8, window.innerWidth - w - 48), y: 16 }, snapToEdge: false, tooltip: '커넥트폰', chromeless: true, touchScrollMode: 'native' });
      frameEl = el('div', { class: 'cp-frame f-silver s-glossy', style: `width:${w}px;height:${h}px;box-sizing:border-box` }, [el('div', { style: 'width:100%;height:100%;border-radius:26px;overflow:hidden' }, [root])]);
      fw.root.append(frameEl);
      if (!removeStyle) fw.root.append(el('style', { text: CSS }));
      fw.setVisible(false);
      // 창을 줄이면 폰 아래가 화면 밖으로 나가 끝까지 내릴 수 없었다. 창 크기에 맞춰 다시 잰다
      const onResize = () => { const n = sizeOf(); try { fw.setSize?.(n.w, n.h); } catch { return; } frameEl.style.width = `${n.w}px`; frameEl.style.height = `${n.h}px`; };
      window.addEventListener('resize', onResize);
      win = { show: () => fw.setVisible(true), hide: () => fw.setVisible(false), visible: () => fw.isVisible(), destroy: () => { window.removeEventListener('resize', onResize); fw.destroy(); } };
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
  // 폰이 열려 있는지 화면(CSS)이 알 수 있게 <html data-cp-open>
  const markOpen = (on) => { try { document.documentElement.toggleAttribute('data-cp-open', on); } catch {} };
  const toggle = (force) => {
    if (!win) return;
    const open = force ?? !win.visible();
    if (open) { win.show(); markOpen(true); refresh(); return; }
    const was = win.visible();
    win.hide(); markOpen(false);
    // 본편으로 돌아갈 때: 쌓인 SNS·커뮤니티·웹·뉴스를 줄거리로 한 번 정리(기다리지 않음)
    if (was && S.chatId && S.d?.connected && S.d.flow?.pending) ask('recap', { chatId: S.chatId }).catch(() => {});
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
    // 같은 화면을 다시 그릴 때는(저장·새 글·본편 응답) 스크롤 자리를 지킨다
    const view = viewKey();
    const keep = renderedView === view;
    const tops = keep ? [...root.querySelectorAll(SCROLLERS)].map((x) => x.scrollTop) : [];
    applyTheme();
    root.classList.toggle('cp-h', !S.d?.connected || S.screen === 'home' || !['msg', 'chat', 'sms', 'me', 'clock', 'people', 'sns', 'set', 'board', 'web', 'noti'].includes(S.screen));
    root.replaceChildren(statusBar(), screenEl(), el('div', { class: 'cp-homebar' }, [
      el('button', { type: 'button', title: '메신저', 'aria-label': '메신저', html: NAV.recent, onclick: () => S.d?.connected && go('msg') }),
      el('button', { type: 'button', title: '홈', 'aria-label': '홈', html: NAV.home, onclick: () => go('home') }),
      el('button', { type: 'button', title: '뒤로', 'aria-label': '뒤로', html: NAV.back, onclick: goBack }),
    ]));
    if (renderedScreen !== S.screen) S.saved = null; // 다른 화면으로 가면 저장 표시를 지운다
    renderedScreen = S.screen;
    renderedView = view;
    markSaved();
    if (tops.length) [...root.querySelectorAll(SCROLLERS)].forEach((x, i) => { if (tops[i] != null) x.scrollTop = tops[i]; });
  }
  let renderedScreen = null;
  let renderedView = null;
  const SCROLLERS = '.cp-scroll, .cp-feed, .cp-home, .cp-rail';
  // 지금 보는 화면을 가리키는 값. 이게 같으면 같은 화면이다
  const viewKey = () => JSON.stringify([S.chatId, S.screen, S.server, S.thread, S.sns?.view, S.sns?.id, S.cm?.view, S.cm?.board, S.cm?.id, S.wb, !!S.members, S.edit?.kind, S.edit?.id]);
  const appName = (id) => worldNameOf(S.d?.world, id) || APPS.find((a) => a.id === id)?.name || id;
  function applyTheme() {
    const t = S.d?.theme || { style: 'glossy', palette: 'lavender', frame: 'silver' };
    const c = WORLD_LOOK[t.style] || themeColors(t);
    for (const k of ['w1', 'w2', 'acc', 'sq1', 'sq2', 'pl1', 'pl2', 'plt']) root.style.setProperty(`--${k}`, c[k]);
    for (const st of Object.keys(STYLE_NAMES)) root.classList.toggle(`cp-sty-${st}`, t.style === st);
    root.classList.toggle('cp-world', !!WORLD_LOOK[t.style]);
    if (frameEl) frameEl.className = `cp-frame f-${t.frame || 'silver'} s-${t.style || 'glossy'}`;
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
    if (S.banner && S.d?.connected) {
      const b = S.banner;
      box.append(el('button', { class: 'cp-banner-n', type: 'button', onclick: () => { S.banner = null; markNoti(); openGo(b.go); } }, [b.who && S.d.people[b.who] ? av(b.who, 32) : el('div', { class: 'cp-nic', text: b.icon || '🔔' }), el('div', { class: 'cp-grow' }, [el('b', { text: b.title }), el('div', { class: 'cp-sub', text: b.text })])]));
    }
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
    const f = { home, msg: messenger, chat: chatScreen, sms: smsScreen, me: meScreen, clock: clockScreen, people: peopleScreen, sns: snsScreen, set: setScreen, board: commScreen, web: webScreen, noti: notiScreen }[S.screen] || home;
    box.append(f());
    return box;
  }

  // ── 홈 ──
  function home() {
    const c = S.d.clock;
    const unreadMsg = unreadWhere((k) => !k.startsWith('sms:'));
    const unreadSms = unreadWhere((k) => k.startsWith('sms:'));
    const badge = { msg: unreadMsg, sms: unreadSms, sns: snsUnread(), board: commUnread() };
    const flat = S.d.theme?.style === 'flat';
    const phoneCount = Object.values(S.d.threads).reduce((n, t) => n + t.length, 0);
    const greet = !c.known ? '안녕하세요' : (() => { const h = Math.floor(((c.min % 1440) + 1440) % 1440 / 60); return h < 5 ? '늦은 밤이에요' : h < 11 ? '좋은 아침' : h < 17 ? '좋은 오후' : h < 21 ? '좋은 저녁' : '편안한 밤'; })();
    const nm = (a) => worldNameOf(S.d.world, a.id) || a.name;
    const appBtn = (a0) => { const a = { ...a0, name: nm(a0) }; return el('button', { class: `cp-app${a.soon ? ' cp-soon' : ''}`, type: 'button', title: a.soon ? `${a.name} — 다음 단계에서` : a.name, onclick: () => { if (!a.soon) go(a.id, a.id === 'sns' ? { sns: { view: 'feed', id: '' } } : a.id === 'board' ? { cm: { view: 'list', board: '', id: '' } } : a.id === 'web' ? { wb: { view: 'home', id: '' } } : {}); } }, [
      el('div', { class: 'cp-ic cp-gl', style: `background:${flat ? a.bg[1] : `linear-gradient(160deg,${a.bg[0]},${a.bg[1]})`}`, html: GLYPH[a.id] }),
      el('span', { text: a.name }),
      badge[a.id] ? el('span', { class: 'cp-badge', text: String(badge[a.id]) }) : null,
    ]); };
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
          el('span', {}, [el('i', { style: 'background:#23c16b' }), `안 읽음 ${unreadMsg + unreadSms + badge.sns + badge.board}`]),
          el('span', {}, [el('i', { style: 'background:#3b8cf0' }), `폰 메시지 ${phoneCount}`]),
          el('span', {}, [el('i', { style: 'background:#f2457a' }), `사람 ${Object.keys(S.d.people).length}`]),
        ]),
      ]),
      el('div', { class: 'cp-srow' }, [
        el('button', { class: 'cp-search', type: 'button', title: '나', onclick: () => go('me') }, [
          avatar(S.d.me.nick, S.d.me.color, 28, S.d.me.status, imgOf('me')),
          el('span', { class: 'cp-grow', text: S.d.me.statusMsg ? `💬 ${S.d.me.statusMsg}` : `${S.d.me.nick} · ${S.d.me.status || '온라인'}` }),
        ]),
        el('button', { class: 'cp-search cp-bell', type: 'button', title: '알림', onclick: () => go('noti') }, [el('span', { text: '🔔' }), notiUnread() ? el('span', { class: 'cp-nbadge', text: String(notiUnread()) }) : null]),
      ]),
      el('div', { class: 'cp-grid' }, APPS.filter((a) => !DOCK.includes(a.id)).map(appBtn)),
      el('div', { class: 'cp-dots' }, [el('i', { class: 'cp-on' }), el('i')]),
      el('div', { class: 'cp-dock' }, DOCK.map((id) => appBtn(byId[id]))),
    ]);
  }

  // ── SNS ──
  const snsOthers = () => (S.d?.sns || []).filter((p) => p.from !== 'me').length;
  const snsUnread = () => Math.max(0, snsOthers() - (S.seen[S.chatId]?.['sns'] || 0));
  const snsSeen = () => {
    const n = snsOthers();
    if ((S.seen[S.chatId]?.['sns'] || 0) === n) return;
    S.seen[S.chatId] = { ...(S.seen[S.chatId] || {}), sns: n };
    lsSet('seen', S.seen);
  };
  const snsWho = (id) => (id === 'me' ? { name: S.d.me.nick, color: S.d.me.color, handle: S.d.me.handle || S.d.me.nick, img: imgOf('me'), banner: S.d.me.banner } : S.d.people[id] ? { name: S.d.people[id].snsNick || S.d.people[id].nick || S.d.people[id].name, real: S.d.cfg.snsReal !== false && S.d.people[id].snsNick && S.d.people[id].snsNick !== S.d.people[id].name ? S.d.people[id].name : '', color: S.d.people[id].color, handle: S.d.people[id].handle || S.d.people[id].snsNick || S.d.people[id].nick || S.d.people[id].name, img: imgOf(id), banner: S.d.people[id].banner } : { name: String(id).replace(/^x:/, ''), color: colorOf(id), handle: String(id).replace(/^x:/, ''), img: '' });
  // 닉네임 옆 원래 이름(아는 사람만). 폰 주인이 아는 것과는 상관없는 화면 표시
  const realTag = (w) => (w.real ? el('span', { class: 'cp-rn', title: '원래 이름', text: w.real }) : null);
  const ago = (at) => {
    const now = S.d.clock?.min;
    if (at == null || now == null) return '';
    const d = now - at;
    if (d < 1) return '방금';
    if (d < 60) return `${d}분 전`;
    if (d < 1440) return `${Math.floor(d / 60)}시간 전`;
    const f = fmtFull(at);
    return `${Number(f.slice(5, 7))}월 ${Number(f.slice(8, 10))}일`;
  };
  const snsBusy = (k) => (S.d?.snsBusy || []).includes(k);
  // 본편에서 온 글: 반응이 아직 없으면 버튼, 쓰는 중이면 그 표시
  const reactBusy = (p) => p.src === 'story' && snsBusy(`r:${p.id.split(':')[1]}`);
  const reactBtn = (p) => (p.src !== 'story' || p.seeded ? null
    : reactBusy(p) ? el('span', { class: 'cp-mut', text: '반응이 달리는 중…' })
      : el('button', { class: 'cp-link', type: 'button', text: '반응 불러오기', title: '이 글의 추천·댓글 쓰기(모델 1회)', onclick: () => ask('storyReact', { chatId: S.chatId, postId: p.id }).then(refreshSoon, (e) => { S.error = e.message; render(); }) }));
  // 글 안 맨 아래: 쓰는 중 / 지난 결과(실패·아무도 안 닮) / 반응 부르기
  const reactFoot = (app, p) => {
    const busy = snsBusy(p.id) || reactBusy(p);
    const note = S.d?.reactNotes?.[p.id];
    if (busy) return el('div', { class: 'cp-sbusy', text: '반응이 달리는 중…' });
    return el('div', { class: 'cp-col', style: 'align-items:center;gap:6px' }, [
      note ? el('div', { class: 'cp-mut', style: `text-align:center${note.bad ? ';color:#d3383c' : ''}`, text: note.text }) : null,
      el('button', { class: 'cp-link', style: 'padding:6px 14px;border:1px solid currentColor;border-radius:16px', type: 'button', text: note?.bad ? '다시 부르기' : p.src === 'story' && !p.seeded ? '반응 불러오기' : '반응 더 부르기', title: '추천·댓글을 이어서 쓰기(모델 1회)', onclick: () => ask('reactMore', { chatId: S.chatId, app, postId: p.id }).then(refreshSoon, (e) => { S.error = e.message; render(); }) }),
    ]);
  };
  const snsGo = (view, id = '') => go('sns', { sns: { view, id } });
  // 고치기 저장: 되면 앞 화면으로, 안 되면 쓰던 글을 그대로 둔다
  const saveEdit = async (type, data) => { let ok = false; await act(async () => { const r = await ask(type, { chatId: S.chatId, ...data }); ok = true; return r; }); if (ok) { S.pedit = null; goBack(); } };
  const snsIcon = {
    heart: (on) => `<svg viewBox="0 0 24 24" width="18" height="18" ${on ? 'fill="currentColor"' : 'fill="none" stroke="currentColor" stroke-width="2"'}><path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.6 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z"/></svg>`,
    cmt: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 5h16v11H9l-5 4z" stroke-linejoin="round"/></svg>',
    pen: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M4 20l4-1 11-11-3-3L5 16zM14 6l3 3"/></svg>',
  };
  function postCard(p, { full = false } = {}) {
    const w = snsWho(p.from);
    const like = () => act(() => ask('snsLike', { chatId: S.chatId, postId: p.id }));
    return el('div', { class: 'cp-post' }, [
      el('div', { class: 'cp-ph' }, [
        el('button', { type: 'button', title: w.name, onclick: () => snsGo('profile', p.from) }, [avatar(w.name, w.color, 36, null, w.img)]),
        el('div', { class: 'cp-grow' }, [
          el('b', { text: w.name }), realTag(w), p.src === 'story' ? el('span', { class: 'cp-tag', text: '본편' }) : null,
          el('div', { class: 'cp-mut', text: [`@${w.handle.replace(/\s+/g, '')}`, ago(p.at)].filter(Boolean).join(' · ') }),
        ]),
        full && p.src === 'phone' ? el('button', { class: 'cp-ib', type: 'button', title: '글 지우기', text: '🗑', onclick: async () => { if ((await confirmBox('이 글을 지울까요?'))) { await act(() => ask('snsDelete', { chatId: S.chatId, postId: p.id })); goBack(); } } }) : null,
      ]),
      p.text ? el('div', { class: 'cp-ptext', text: full || p.text.length < 280 ? p.text : `${p.text.slice(0, 280)}…` }) : null,
      p.photo ? el('div', { class: 'cp-photo', style: `background:linear-gradient(135deg,${colorOf(p.photo)},${colorOf(p.photo + '!')})` }, [el('b', { text: '📷' }), el('div', { text: p.photo })]) : null,
      el('div', { class: 'cp-acts' }, [
        el('button', { class: p.liked ? 'cp-liked' : '', type: 'button', title: '좋아요', onclick: like }, [el('span', { html: snsIcon.heart(p.liked) }), String(p.likes || 0)]),
        el('button', { type: 'button', title: '댓글', onclick: () => { if (!full) snsGo('post', p.id); } }, [el('span', { html: snsIcon.cmt }), String(p.comments.length)]),
        snsBusy(p.id) ? el('span', { class: 'cp-mut', text: '반응이 달리는 중…' }) : full ? null : reactBtn(p),
      ]),
      !full && p.comments.length ? el('button', { type: 'button', class: 'cp-mut', style: 'text-align:left', onclick: () => snsGo('post', p.id) }, [
        ((w1) => `${w1.name}${w1.real ? `(${w1.real})` : ''}`)(snsWho(p.comments[p.comments.length - 1].from)), `: ${p.comments[p.comments.length - 1].text.slice(0, 60)}`,
        p.comments.length > 1 ? ` · 댓글 ${p.comments.length}개 모두 보기` : '',
      ]) : null,
    ]);
  }
  function snsScreen() {
    const v = S.sns || { view: 'feed', id: '' };
    const posts = S.d.sns || [];
    const head = (title, extra = []) => el('div', { class: 'cp-sh' }, [
      v.view !== 'feed' && v.view !== 'me' ? el('button', { class: 'cp-ib', type: 'button', title: '뒤로', html: I.back, onclick: goBack }) : null,
      el('b', { class: 'cp-grow', text: title }),
      ...extra,
    ]);
    const tabs = el('div', { class: 'cp-tabs' }, [
      el('button', { class: v.view === 'feed' ? 'cp-on' : '', type: 'button', text: '피드', onclick: () => snsGo('feed') }),
      el('button', { class: v.view === 'me' ? 'cp-on' : '', type: 'button', text: '내 프로필', onclick: () => snsGo('me') }),
    ]);
    const fab = el('button', { class: 'cp-fab', type: 'button', title: '글쓰기', html: snsIcon.pen, onclick: () => snsGo('write') });
    if (v.view === 'write') {
      const ta = el('textarea', { rows: 6, placeholder: '무슨 일이 있었나요?', value: S.drafts['sns'] || '', oninput: () => { S.drafts['sns'] = ta.value; } });
      const ph = el('input', { placeholder: '사진 설명(선택) — 예: 창밖 야경, 컵라면 두 개' });
      const post = () => act(async () => { const r = await ask('snsPost', { chatId: S.chatId, text: ta.value, photo: ph.value }); S.drafts['sns'] = ''; S.sns = { view: 'post', id: r.postId }; return r; });
      return el('div', { class: 'cp-sns' }, [
        head('새 글', [el('button', { class: 'cp-btn', type: 'button', text: '올리기', onclick: post })]),
        el('div', { class: 'cp-feed' }, [
          el('div', { class: 'cp-ph' }, [avatar(S.d.me.nick, S.d.me.color, 36, null, imgOf('me')), el('b', { text: S.d.me.nick })]),
          ta, ph,
          el('div', { class: 'cp-mut', text: '올리면 이 폰의 사람들이 좋아요·댓글을 달고(모델 1회), 본편에도 최근 글로 들어가요.' }),
        ]),
      ]);
    }
    if (v.view === 'cfg') {
      const cfg = S.d.cfg;
      const put = (patch) => act(() => ask('saveCfg', { chatId: S.chatId, cfg: patch }));
      const chips = (opts, cur, key) => el('div', { class: 'cp-chips' }, opts.map(([val, name]) => el('button', { class: `cp-chip${cur === val ? ' cp-on' : ''}`, type: 'button', text: name, onclick: () => put({ [key]: val }) })));
      const world = el('textarea', { rows: 3, value: cfg.snsWorld, placeholder: '예: 대학가 근처, 다들 TRPG·게임 얘기. 밤에 활발함.' });
      const cast = Object.values(S.d.people).filter((x) => !x.auto);
      return el('div', { class: 'cp-sns' }, [
        head('SNS 설정'),
        el('div', { class: 'cp-feed' }, [
          el('b', { text: '분위기·세계' }),
          world,
          el('button', { class: 'cp-btn', type: 'button', text: '저장', onclick: () => put({ snsWorld: world.value }) }),
          el('b', { text: '자동 갱신 (이야기 시간 기준)' }),
          chips([[false, '끄기'], [true, '켜기']], cfg.snsAuto, 'snsAuto'),
          cfg.snsAuto ? chips([[1, '1시간마다'], [3, '3시간마다'], [6, '6시간마다'], [12, '12시간마다']], cfg.snsEvery, 'snsEvery') : null,
          el('div', { class: 'cp-mut', text: '본편 응답이 끝나거나 시간을 굴렸을 때, 지난 갱신 뒤 이야기 시간이 이만큼 흘렀으면 새 글을 불러와요(모델 1회).' }),
          el('b', { text: '본편 글에 반응 달기 (SNS·커뮤니티)' }),
          chips([[false, '끄기'], [true, '켜기']], cfg.storyReact, 'storyReact'),
          el('div', { class: 'cp-mut', text: '본편 응답에서 새 글이 오면 추천·댓글을 이어서 써요(글이 여럿이어도 응답마다 모델 1회). 꺼도 글마다 「반응 불러오기」는 쓸 수 있어요.' }),
          el('b', { text: '군중(이름 모를 계정)' }),
          chips([[0, '없음'], [1, '조금'], [2, '보통'], [3, '많이']], cfg.crowd, 'crowd'),
          el('div', { class: 'cp-mut', text: '군중은 저절로 생겼다가, 한동안(갱신 6번) 안 보이면 사라져요. 마음에 들면 조연으로 올리세요.' }),
          ...S.d.crowd.map((k) => el('div', { class: 'cp-ph' }, [avatar(k.name, colorOf(`x:${k.name}`), 28), el('div', { class: 'cp-grow' }, [el('div', { text: k.name }), el('div', { class: 'cp-mut', text: `${k.n}번 보임` })]),
            el('button', { class: 'cp-link', type: 'button', text: '조연으로', onclick: () => act(() => ask('savePerson', { chatId: S.chatId, person: { id: `x:${k.name}`, name: k.name, activity: 2 } })) }),
            el('button', { class: 'cp-link', type: 'button', text: '숨기기', onclick: () => act(() => ask('hideCrowd', { chatId: S.chatId, name: k.name })) })])),
          cfg.hidden.length ? el('div', { class: 'cp-mut' }, [`숨긴 계정: `, ...cfg.hidden.map((n) => el('button', { class: 'cp-link', type: 'button', text: `${n} ✕ `, title: '다시 보이기', onclick: () => act(() => ask('hideCrowd', { chatId: S.chatId, name: n, unhide: true })) }))]) : null,
          el('b', { text: `피드에 나오는 사람 (${cast.filter((x) => x.sns !== false && x.activity > 0).length}/${cast.length})` }),
          ...cast.map((x) => el('div', { class: 'cp-ph' }, [avatar(x.nick || x.name, x.color, 28, null, imgOf(x.id)), el('div', { class: 'cp-grow' }, [el('span', { text: x.name }), el('span', { class: `cp-tier ${x.tier}`, text: x.tier === 'main' ? '주연' : '조연' }), el('div', { class: 'cp-mut', text: x.sns === false ? 'SNS 안 함' : `활동: ${ACTIVITY[x.activity]}` })])])),
          el('div', { class: 'cp-acard' }, [
            el('b', { text: 'SNS 닉네임' }),
            el('div', { class: 'cp-mut', text: '여기 이름은 SNS에서만 써요. 메신저 이름은 그대로예요. 비우면 메신저 이름을 써요.' }),
            ...cast.map((x) => {
              const d = (S.snsNames ||= {})[x.id] || {};
              const inp = (k, ph) => el('input', { value: d[k] ?? x[k] ?? '', placeholder: ph, title: `${x.name} ${ph}`, oninput: (ev) => { (S.snsNames[x.id] ||= {})[k] = ev.target.value; } });
              return el('div', { class: 'cp-nrow' }, [el('span', { class: 'cp-nn', text: x.name, title: x.name }), inp('snsNick', '닉네임'), inp('handle', '핸들(@ 없이)')]);
            }),
            el('button', { class: 'cp-btn', type: 'button', text: '닉네임 저장', onclick: () => act(async () => { const r = await ask('saveSnsNames', { chatId: S.chatId, names: Object.entries(S.snsNames || {}).map(([id, d]) => ({ id, ...d })) }); S.snsNames = {}; return r; }) }),
            el('div', { class: 'cp-mut', text: '닉네임 옆에 원래 이름 보기 (화면에만 보여요)' }),
            chips([[true, '보기'], [false, '숨기기']], cfg.snsReal !== false, 'snsReal'),
          ]),
          el('button', { class: 'cp-btn cp-sec', type: 'button', text: '사람 관리(활동량·조연 추가)', onclick: () => go('people') }),
        ]),
      ]);
    }
    if (v.view === 'post') {
      const p = posts.find((x) => x.id === v.id);
      if (!p) return el('div', { class: 'cp-sns' }, [head('글'), el('div', { class: 'cp-center cp-mut', text: '글이 없어요(지워졌거나 본편이 바뀜).' })]);
      const ta = el('input', { placeholder: '댓글 달기…' });
      const send = () => { if (!ta.value.trim()) return; const text = ta.value; act(() => ask('snsComment', { chatId: S.chatId, postId: p.id, text })); };
      ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); send(); } });
      return el('div', { class: 'cp-sns' }, [
        head('글'),
        el('div', { class: 'cp-feed' }, [
          postCard(p, { full: true }),
          ...p.comments.map((k) => { const w = snsWho(k.from); return el('div', { class: 'cp-cmt' }, [avatar(w.name, w.color, 28, null, w.img), el('div', { class: 'cp-grow' }, [el('b', { text: w.name, style: 'font-size:13px' }), realTag(w), el('span', { class: 'cp-mut', text: ` ${ago(k.at)}` }), el('div', { class: 'cp-ln', text: k.text })]), k.from === 'me' ? el('button', { class: 'cp-ib', type: 'button', title: '댓글 지우기', text: '✕', onclick: () => act(() => ask('snsDelete', { chatId: S.chatId, postId: p.id, commentId: k.id })) }) : null]); }),
          reactFoot('sns', p),
        ]),
        el('div', { class: 'cp-comp', style: 'background:#fff;border-top:1px solid #e7e9f0' }, [ta, el('button', { class: 'cp-send', type: 'button', title: '댓글', html: I.send, onclick: send })]),
      ]);
    }
    if (v.view === 'profile' || v.view === 'me') {
      const id = v.view === 'me' ? 'me' : v.id;
      const w = snsWho(id);
      const mine = posts.filter((x) => x.from === id);
      const bio = id === 'me' ? S.d.me.bio : S.d.people[id]?.bio || S.d.people[id]?.note || '';
      return el('div', { class: 'cp-sns', style: 'position:relative' }, [
        v.view === 'me' ? head(appName('sns'), [el('button', { class: 'cp-ib', type: 'button', title: '새 글 불러오기', html: I.redo, onclick: () => ask('snsRefresh', { chatId: S.chatId }).then(refreshSoon, (e) => { S.error = e.message; render(); }) })]) : head(w.name),
        v.view === 'me' ? tabs : null,
        el('div', { class: 'cp-feed' }, [
          el('div', { class: 'cp-prof' }, [el('div', { class: 'cp-banner', style: w.banner ? `background:${w.banner}` : undefined }), el('div', { class: 'cp-pin' }, [
            avatar(w.name, w.color, 64, null, w.img),
            el('div', {}, [el('b', { text: w.name, style: 'font-size:17px' }), realTag(w)]),
            el('div', { class: 'cp-mut', text: `@${w.handle.replace(/\s+/g, '')}` }),
            bio ? el('div', { class: 'cp-ptext', style: 'font-size:13px', text: bio }) : null,
            el('div', { class: 'cp-stats' }, [el('span', {}, [el('b', { text: String(mine.length) }), ' 게시물']), el('span', {}, [el('b', { text: String(mine.reduce((a, x) => a + (x.likes || 0), 0)) }), ' 좋아요'])]),
            id === 'me' ? el('button', { class: 'cp-link', type: 'button', style: 'text-align:left', text: '프로필 고치기(나)', onclick: () => go('me') }) : null,
          ])]),
          ...mine.map((x) => postCard(x)),
          mine.length ? null : el('div', { class: 'cp-center cp-mut', text: '아직 글이 없어요.' }),
        ]),
        id === 'me' ? fab : null,
      ]);
    }
    // 피드
    snsSeen();
    return el('div', { class: 'cp-sns', style: 'position:relative' }, [
      head(appName('sns'), [el('button', { class: 'cp-ib', type: 'button', title: '새 글 불러오기', html: I.redo, disabled: snsBusy('feed'), onclick: () => ask('snsRefresh', { chatId: S.chatId }).then(refreshSoon, (e) => { S.error = e.message; render(); }) }), el('button', { class: 'cp-ib', type: 'button', title: 'SNS 설정', text: '⚙', onclick: () => snsGo('cfg') })]),
      tabs,
      el('div', { class: 'cp-feed' }, [
        snsBusy('feed') ? el('div', { class: 'cp-sbusy', text: '새 글 불러오는 중…' }) : null,
        ...posts.map((x) => postCard(x)),
        posts.length ? null : el('div', { class: 'cp-center cp-mut' }, [el('div', { text: '피드가 비었어요.' }), el('div', { text: '↻를 누르면 이 폰의 사람들이 올린 새 글을 불러와요(모델 1회). 본편에서 올라온 글도 여기 보여요.' })]),
      ]),
      fab,
    ]);
  }

  // ── 커뮤니티 ──
  const commOthers = (bid) => (S.d?.comm || []).filter((q) => q.from !== 'me' && (!bid || q.board === bid)).length;
  const commNew = (bid) => Math.max(0, commOthers(bid) - (S.seen[S.chatId]?.[`b:${bid}`] || 0));
  const commUnread = () => (S.d?.boards || []).reduce((a, b) => a + commNew(b.id), 0);
  const commSeen = (bid) => {
    const n = commOthers(bid);
    if ((S.seen[S.chatId]?.[`b:${bid}`] || 0) === n) return;
    S.seen[S.chatId] = { ...(S.seen[S.chatId] || {}), [`b:${bid}`]: n };
    lsSet('seen', S.seen);
  };
  const cmGo = (view, board = S.cm?.board || '', id = '') => go('board', { cm: { view, board, id } });
  const realName = (from) => (from === 'me' ? S.d.me.nick : from === 'crowd' ? '' : S.d.people[from]?.nick || S.d.people[from]?.name || String(from).replace(/^x:/, ''));
  const badges = (b) => [el('span', { class: `cp-b2 ${b.anon ? 'anon' : ''}`, text: b.anon ? '익명' : '닉네임' }), b.adult ? el('span', { class: 'cp-b2 adult', text: '19+' }) : null];
  // 자동 갱신: 끔 / 공통 주기 / 이 게시판만의 주기를 한 칸에서 고른다
  const EVERY = [1, 3, 6, 12, 24];
  const autoSelect = (b, onPick) => {
    const cur = b.auto === false ? 'off' : String(b.every || 0);
    const hours = b.every && !EVERY.includes(b.every) ? [...EVERY, b.every].sort((x, y) => x - y) : EVERY;
    return el('select', { class: 'cp-asel', title: `${b.name || '게시판'} 자동 갱신`, onchange: (ev) => { const v = ev.target.value; onPick(v === 'off' ? { auto: false } : { auto: true, every: Number(v) }); } },
      [['off', '끔'], ['0', `공통(${S.d.cfg.commEvery}시간)`], ...hours.map((h) => [String(h), `${h}시간`])].map(([v, t]) => el('option', { value: v, text: t, selected: v === cur })));
  };
  function commScreen() {
    const v = S.cm || { view: 'list' };
    const boards = S.d.boards || [];
    const b = boards.find((x) => x.id === v.board);
    const head = (title, extra = [], back = true) => el('div', { class: 'cp-sh' }, [back ? el('button', { class: 'cp-ib', type: 'button', title: '뒤로', html: I.back, onclick: goBack }) : null, el('b', { class: 'cp-grow', text: title }), ...extra]);
    const who = (from, shown) => [el('span', { text: shown || '?' }), b?.reveal && from !== 'crowd' && (b.anon || from === 'me') ? el('span', { class: 'cp-real', text: `(${realName(from)})` }) : null];
    // 자동 갱신 한 화면: 위는 한꺼번에, 아래는 게시판마다
    if (v.view === 'auto') {
      const save = (patch) => act(() => ask('saveBoardAuto', { chatId: S.chatId, ...patch }));
      const on = boards.filter((x) => x.auto !== false);
      const perDay = on.reduce((a, x) => a + 24 / (x.every || S.d.cfg.commEvery), 0);
      return el('div', { class: 'cp-sns' }, [head('자동 갱신'), el('div', { class: 'cp-feed' }, [
        el('div', { class: 'cp-acard' }, [
          el('b', { text: '한꺼번에' }),
          el('div', { class: 'cp-mut', text: '공통 주기 (이야기 시간)' }),
          el('div', { class: 'cp-chips' }, EVERY.map((h) => el('button', { class: `cp-chip${S.d.cfg.commEvery === h ? ' cp-on' : ''}`, type: 'button', text: `${h}시간`, onclick: () => save({ commEvery: h }) }))),
          el('div', { class: 'cp-row' }, [
            el('button', { class: 'cp-btn', type: 'button', text: '모두 공통으로 켜기', disabled: !boards.length, onclick: () => save({ auto: true, every: 0 }) }),
            el('button', { class: 'cp-btn cp-sec', type: 'button', text: '모두 끄기', disabled: !on.length, onclick: () => save({ auto: false }) }),
          ]),
        ]),
        el('div', { class: 'cp-acard' }, [
          el('b', { text: '게시판마다' }),
          ...boards.map((x) => el('div', { class: `cp-arow${x.auto === false ? ' cp-off' : ''}` }, [
            el('span', { class: 'cp-grow', text: x.name }), autoSelect(x, (p) => save({ boardId: x.id, ...p })),
          ])),
          boards.length ? null : el('div', { class: 'cp-mut', text: '아직 게시판이 없어요.' }),
        ]),
        el('div', { class: 'cp-mut', text: `켜진 게시판 ${on.length}개 · 이야기 하루에 최대 ${Math.ceil(perDay)}번 갱신(한 번에 모델 1회). 본편 응답이 끝나거나 시간을 굴렸을 때, 차례가 된 게시판 하나만 갱신해요.` }),
      ])]);
    }
    // 게시판 만들기·고치기
    if (v.view === 'edit') {
      const e = S.bedit ? S.bedit : (S.bedit = { kind: 'board', ...(b ? { ...b } : { name: '', anon: false, adult: false, topic: '', myNick: '', auto: true, every: 0, reveal: false }) });
      const box = el('div', { class: 'cp-feed' });
      const draw = () => {
        const inp = (k, ph) => el('input', { value: e[k] || '', placeholder: ph, oninput: (ev) => { e[k] = ev.target.value; } });
        const chip = (label, on, fn) => el('button', { class: `cp-chip${on ? ' cp-on' : ''}`, type: 'button', text: label, onclick: () => { fn(); draw(); } });
        box.replaceChildren(
          e.id ? '' : el('b', { text: '빠르게 만들기' }),
          e.id ? '' : el('div', { class: 'cp-chips' }, [['game', '🎮 게임'], ['trpg', '🎲 TRPG'], ['anon', '🕶 익명'], ['adult', '🔞 성인']].map(([k, label]) => chip(label, e.preset === k, () => { Object.assign(e, { preset: k, name: { game: '게임 게시판', trpg: 'TRPG 게시판', anon: '익명 게시판', adult: '성인 게시판' }[k], anon: k === 'anon' || k === 'adult', adult: k === 'adult', topic: '' }); }))),
          el('label', { class: 'cp-f' }, ['게시판 이름', inp('name', '예: 새벽 세 시 길드 갤러리')]),
          el('div', { class: 'cp-chips' }, [chip('닉네임', !e.anon, () => { e.anon = false; }), chip('익명', !!e.anon, () => { e.anon = true; }), chip('19+ 성인', !!e.adult, () => { e.adult = !e.adult; })]),
          el('label', { class: 'cp-f' }, ['주제·분위기', el('textarea', { rows: 3, value: e.topic || '', placeholder: e.preset ? '비우면 기본 설명을 써요' : '예: 인디 게임 개발자들, 마감 얘기·밈 많음', oninput: (ev) => { e.topic = ev.target.value; } })]),
          e.anon ? '' : el('label', { class: 'cp-f' }, ['내 닉네임(이 게시판)', inp('myNick', S.d.me.nick)]),
          el('div', { class: 'cp-chips' }, [chip('익명 뒤 실제 작성자 보기', !!e.reveal, () => { e.reveal = !e.reveal; })]),
          el('label', { class: 'cp-f' }, ['자동 갱신 (이야기 시간)', autoSelect(e, (p) => { Object.assign(e, p); })]),
          el('div', { class: 'cp-mut', text: '실제 작성자 보기: 메타 정보예요 — 폰 주인은 원래 모르는 것.' }),
          el('div', { class: 'cp-row' }, [
            el('button', { class: 'cp-btn', type: 'button', text: '저장', onclick: () => act(async () => { const { kind, preset, ...board } = e; if (preset && !board.topic) delete board.topic; const r = await ask('saveBoard', { chatId: S.chatId, board, preset }); S.bedit = null; S.cm = { view: 'board', board: r.boardId, id: '' }; return r; }) }),
            e.id ? el('button', { class: 'cp-btn cp-danger', type: 'button', text: '삭제', onclick: async () => { if (await confirmBox(`「${e.name}」 게시판과 글을 지울까요?`)) act(async () => { const r = await ask('deleteBoard', { chatId: S.chatId, boardId: e.id }); S.bedit = null; S.cm = { view: 'list', board: '', id: '' }; return r; }); } }) : null,
          ]),
        );
      };
      draw();
      return el('div', { class: 'cp-sns' }, [head(e.id ? '게시판 고치기' : '게시판 만들기'), box]);
    }
    if (v.view === 'write' && b) {
      const ti = el('input', { placeholder: '제목', value: S.drafts[`t:${b.id}`] || '', oninput: () => { S.drafts[`t:${b.id}`] = ti.value; } });
      const ta = el('textarea', { rows: 8, placeholder: '내용', value: S.drafts[`q:${b.id}`] || '', oninput: () => { S.drafts[`q:${b.id}`] = ta.value; } });
      const post = () => act(async () => { const r = await ask('commPost', { chatId: S.chatId, boardId: b.id, title: ti.value, text: ta.value }); S.drafts[`t:${b.id}`] = ''; S.drafts[`q:${b.id}`] = ''; S.cm = { view: 'post', board: b.id, id: r.postId }; return r; });
      return el('div', { class: 'cp-sns' }, [
        head(`글쓰기 · ${b.name}`, [el('button', { class: 'cp-btn', type: 'button', text: '등록', onclick: post })]),
        el('div', { class: 'cp-feed' }, [ti, ta, el('div', { class: 'cp-mut', text: `표시: ${b.anon ? '익명' : b.myNick || S.d.me.nick} — 올리면 사람들이 추천·댓글을 달아요(모델 1회).${b.anon ? ' 다른 사람들은 글쓴이가 누군지 몰라요.' : ''}` })]),
      ]);
    }
    if (v.view === 'pedit' && b) {
      const q = (S.d.comm || []).find((x) => x.id === v.id);
      if (!q) return el('div', { class: 'cp-sns' }, [head(b.name), el('div', { class: 'cp-center cp-mut', text: '글이 없어요(지워졌거나 본편이 바뀜).' })]);
      const e = S.pedit?.id === q.id ? S.pedit : (S.pedit = { id: q.id, title: q.title, text: q.text });
      return el('div', { class: 'cp-sns' }, [
        head('글 고치기', [el('button', { class: 'cp-btn', type: 'button', text: '저장', onclick: () => saveEdit('commEdit', { postId: q.id, title: e.title, text: e.text }) })]),
        el('div', { class: 'cp-feed' }, [
          el('label', { class: 'cp-f' }, ['제목', el('input', { value: e.title, oninput: (ev) => { e.title = ev.target.value; } })]),
          el('label', { class: 'cp-f' }, ['내용', el('textarea', { rows: 10, value: e.text, oninput: (ev) => { e.text = ev.target.value; } })]),
          q.src === 'story' ? el('div', { class: 'cp-mut', text: '본편에서 온 글이라 폰에 보이는 것만 바뀌어요. 본편 응답은 그대로예요.' }) : null,
        ]),
      ]);
    }
    if (v.view === 'post' && b) {
      const q = (S.d.comm || []).find((x) => x.id === v.id);
      if (!q) return el('div', { class: 'cp-sns' }, [head(b.name), el('div', { class: 'cp-center cp-mut', text: '글이 없어요(지워졌거나 본편이 바뀜).' })]);
      const ci = el('input', { placeholder: `댓글 (${b.anon ? '익명' : b.myNick || S.d.me.nick})` });
      const send = () => { if (!ci.value.trim()) return; const text = ci.value; act(() => ask('commComment', { chatId: S.chatId, postId: q.id, text })); };
      ci.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); send(); } });
      return el('div', { class: 'cp-sns' }, [
        head(b.name, [el('button', { class: 'cp-ib', type: 'button', title: '글 고치기', text: '✎', onclick: () => { S.pedit = { id: q.id, title: q.title, text: q.text }; cmGo('pedit', b.id, q.id); } }), ...(q.src === 'phone' && q.from === 'me' ? [el('button', { class: 'cp-ib', type: 'button', title: '글 지우기', text: '🗑', onclick: async () => { if (await confirmBox('이 글을 지울까요?')) { await act(() => ask('commDelete', { chatId: S.chatId, postId: q.id })); goBack(); } } })] : [])]),
        el('div', { class: 'cp-feed' }, [
          el('div', { class: 'cp-qbody' }, [
            el('h3', { text: q.title }),
            el('div', { class: 'cp-qm' }, [...who(q.from, q.shown), el('span', { text: ago(q.at) }), el('span', { text: `조회 ${q.views || 0}` }), q.src === 'story' ? el('span', { class: 'cp-tag', text: '본편' }) : null]),
            q.text ? el('div', { class: 'cp-ptext', text: q.text }) : null,
            el('button', { class: `cp-upbtn${q.upped ? ' cp-on' : ''}`, type: 'button', text: `추천 ${q.up || 0}`, onclick: () => act(() => ask('commUp', { chatId: S.chatId, postId: q.id })) }),
          ]),
          el('div', { class: 'cp-mut', text: `댓글 ${q.comments.length}` }),
          ...q.comments.map((k) => el('div', { class: `cp-ccm${k.from === 'me' ? ' mine' : ''}` }, [
            el('div', { class: 'cp-qm' }, [el('b', { style: 'color:#1d2140' }, who(k.from, k.shown)), el('span', { text: ago(k.at) }), k.from === 'me' ? el('button', { class: 'cp-link', type: 'button', text: '삭제', onclick: () => act(() => ask('commDelete', { chatId: S.chatId, postId: q.id, commentId: k.id })) }) : null]),
            el('div', { class: 'cp-ln', text: k.text }),
          ])),
          reactFoot('comm', q),
        ]),
        el('div', { class: 'cp-comp', style: 'background:#fff;border-top:1px solid #e7e9f0' }, [ci, el('button', { class: 'cp-send', type: 'button', title: '댓글', html: I.send, onclick: send })]),
      ]);
    }
    if (v.view === 'board' && b) {
      commSeen(b.id);
      const posts = (S.d.comm || []).filter((q) => q.board === b.id);
      const refresh = () => ask('commRefresh', { chatId: S.chatId, boardId: b.id }).then(refreshSoon, (e) => { S.error = e.message; render(); });
      return el('div', { class: 'cp-sns', style: 'position:relative' }, [
        head(b.name, [...badges(b), el('button', { class: 'cp-ib', type: 'button', title: '새 글 불러오기', html: I.redo, disabled: snsBusy(`b:${b.id}`), onclick: refresh }), el('button', { class: 'cp-ib', type: 'button', title: '게시판 설정', text: '⚙', onclick: () => { S.bedit = null; cmGo('edit', b.id); } })]),
        el('div', { class: 'cp-feed' }, [
          b.topic ? el('div', { class: 'cp-mut', text: b.topic }) : null,
          snsBusy(`b:${b.id}`) ? el('div', { class: 'cp-sbusy', text: '새 글 불러오는 중…' }) : null,
          posts.length ? el('div', { class: 'cp-qlist' }, posts.map((q) => el('button', { class: 'cp-q', type: 'button', onclick: () => cmGo('post', b.id, q.id) }, [
            el('div', { class: 'cp-qt' }, [q.title, q.comments.length ? el('em', { text: `[${q.comments.length}]` }) : null]),
            el('div', { class: 'cp-qm' }, [...who(q.from, q.shown), el('span', { text: ago(q.at) }), el('span', { text: `추천 ${q.up || 0}` }), el('span', { text: `조회 ${q.views || 0}` }), q.src === 'story' ? el('span', { class: 'cp-tag', text: '본편' }) : null]),
          ]))) : el('div', { class: 'cp-center cp-mut' }, [el('div', { text: '아직 글이 없어요.' }), el('div', { text: '↻를 누르면 새 글이 올라와요(모델 1회).' })]),
        ]),
        el('button', { class: 'cp-fab', type: 'button', title: '글쓰기', html: snsIcon.pen, onclick: () => cmGo('write', b.id) }),
      ]);
    }
    // 게시판 목록
    const all = (S.d.snsBusy || []).find((k) => k.startsWith('ca:'));
    const doing = boards.find((x) => snsBusy(`b:${x.id}`));
    const refreshAll = async () => {
      if (!(await confirmBox(`게시판 ${boards.length}개의 새 글을 모두 불러올까요? 차례로 하나씩, 모델을 ${boards.length}회 써요.`))) return;
      ask('commRefreshAll', { chatId: S.chatId }).then(refreshSoon, (e) => { S.error = e.message; render(); });
    };
    return el('div', { class: 'cp-sns' }, [
      head(appName('board'), [el('button', { class: 'cp-ib', type: 'button', title: '전체 새 글 불러오기', html: I.redo, disabled: !boards.length || snsBusy('commAll'), onclick: refreshAll }), el('button', { class: 'cp-ib', type: 'button', title: '자동 갱신 설정', text: '⚙', onclick: () => cmGo('auto', '') })], false),
      el('div', { class: 'cp-feed' }, [
        snsBusy('commAll') ? el('div', { class: 'cp-sbusy', text: `전체 새 글 불러오는 중… ${all ? all.slice(3) : ''}${doing ? ` · ${doing.name}` : ''}` }) : null,
        ...boards.map((x) => {
          const n = commNew(x.id);
          const last = (S.d.comm || []).find((q) => q.board === x.id);
          return el('button', { class: 'cp-brd', type: 'button', onclick: () => cmGo('board', x.id) }, [
            el('div', { class: 'cp-bic', style: `background:${x.color}`, text: x.name.slice(0, 1) }),
            el('div', { class: 'cp-grow' }, [el('div', {}, [el('b', { text: x.name }), ...badges(x)]), el('div', { class: 'cp-mut', text: last ? last.title : x.topic || '아직 글 없음', style: 'overflow:hidden;white-space:nowrap;text-overflow:ellipsis' })]),
            n ? el('span', { class: 'cp-badge', style: 'position:static', text: String(n) }) : null,
          ]);
        }),
        boards.length ? null : el('div', { class: 'cp-mut', text: '게시판이 없어요. 게임·TRPG·익명·성인 게시판을 만들어 보세요. 주연·조연·군중이 글을 쓰고 댓글을 달아요.' }),
        el('button', { class: 'cp-btn', type: 'button', text: '＋ 게시판 만들기', onclick: () => { S.bedit = null; cmGo('edit', ''); } }),
      ]),
    ]);
  }

  // ── 웹 ──
  const wbGo = (view, id = '') => go('web', { wb: { view, id } });
  const isAddr = (t) => /^(https?:\/\/)?[\w가-힣-]+(\.[\w가-힣-]+)+(\/\S*)?$/i.test(t.trim());
  const wIcon = {
    search: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L21 21"/></svg>',
    star: '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M12 2.8l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17.2l-5.7 3.1 1.2-6.4L2.8 9.5l6.4-.8z"/></svg>',
    starO: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M12 2.8l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17.2l-5.7 3.1 1.2-6.4L2.8 9.5l6.4-.8z"/></svg>',
  };
  // 본문 줄 → 화면(## 소제목, - 목록, [사진: …])
  const md = (t) => t.replace(/\*\*(.+?)\*\*/g, '$1').replace(/__(.+?)__/g, '$1').replace(/(^|[^*\w])\*([^*\n]+?)\*(?!\w)/g, '$1$2').replace(/`([^`]+)`/g, '$1');
  const webBody = (text) => {
    const out = [];
    let table = null;
    for (const l of String(text || '').split(/\r?\n/).map((x) => x.trim()).filter(Boolean)) {
      let m;
      // 표: | a | b | 줄을 묶어서, 구분 줄(|---|)은 버림
      if (/^\|.*\|$/.test(l)) {
        if (/^\|[\s:|-]+\|$/.test(l)) continue;
        const cells = l.slice(1, -1).split('|').map((c) => md(c.trim()));
        if (!table) { table = el('div', { class: 'cp-wtab' }); out.push(table); }
        table.append(el('div', { class: `cp-wtr${table.children.length ? '' : ' h'}` }, cells.map((c) => el('span', { text: c }))));
        continue;
      }
      table = null;
      if ((m = l.match(/^#{1,4}\s*(.+)$/))) out.push(el('h4', { text: md(m[1]) }));
      else if ((m = l.match(/^[[(（]\s*(?:사진|이미지|짤)\s*[:：]\s*(.+?)[\])）]$/))) out.push(el('div', { class: 'cp-wph', text: `🖼 ${m[1]}` }));
      else if ((m = l.match(/^(?:[-*•]|\d+[.)])\s+(.+)$/))) out.push(el('div', { class: 'cp-wli', text: md(m[1]) }));
      else out.push(el('p', { text: md(l) }));
    }
    return el('div', { class: 'cp-wbody' }, out);
  };
  function webScreen() {
    const v = S.wb || { view: 'home' };
    const W = S.d.web || { searches: [], pages: [], news: [] };
    const head = (title, extra = [], back = true) => el('div', { class: 'cp-sh' }, [back ? el('button', { class: 'cp-ib', type: 'button', title: '뒤로', html: I.back, onclick: goBack }) : null, el('b', { class: 'cp-grow', text: title, style: 'overflow:hidden;white-space:nowrap;text-overflow:ellipsis' }), ...extra]);
    const bar = (value = '') => {
      const inp = el('input', { value, placeholder: '검색어 또는 주소', enterkeyhint: 'search' });
      const run = () => {
        const t = inp.value.trim();
        if (!t) return;
        act(async () => {
          if (isAddr(t)) { const r = await ask('webOpen', { chatId: S.chatId, addr: t }); S.wb = { view: 'page', id: r.pageId }; hist.push({ screen: 'web', server: S.server, thread: S.thread, sns: S.sns, cm: S.cm, wb: v }); return r; }
          const r = await ask('webSearch', { chatId: S.chatId, q: t });
          hist.push({ screen: 'web', server: S.server, thread: S.thread, sns: S.sns, cm: S.cm, wb: v });
          S.wb = { view: 'search', id: r.searchId };
          return r;
        });
      };
      inp.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); run(); } });
      return el('div', { class: 'cp-wbar' }, [inp, el('button', { class: 'cp-wgo', type: 'button', title: '검색', html: wIcon.search, onclick: run })]);
    };
    const open = (args) => act(async () => { const r = await ask('webOpen', { chatId: S.chatId, ...args }); hist.push({ screen: 'web', server: S.server, thread: S.thread, sns: S.sns, cm: S.cm, wb: S.wb }); S.wb = { view: 'page', id: r.pageId }; return r; });
    const editNews = (id, base) => { const pg = W.pages.find((x) => x.key === `n:${id}`); S.pedit = { id, title: base.title, desc: base.desc || '', body: pg?.body || '' }; wbGo('nedit', id); };
    const editBtn = (id, base) => el('button', { class: 'cp-ib', type: 'button', title: '뉴스 고치기', text: '✎', onclick: () => editNews(id, base) });
    const newsRow = (n) => el('div', { class: 'cp-row', style: 'align-items:flex-start' }, [el('button', { class: 'cp-wr cp-grow', type: 'button', onclick: () => open({ newsId: n.id }) }, [
      el('div', { class: 'cp-wt', text: n.title }),
      el('div', { class: 'cp-ws', text: [n.src, ago(n.at), n.from === 'story' ? '본편' : ''].filter(Boolean).join(' · ') }),
      n.desc ? el('div', { class: 'cp-wd', text: n.desc }) : null,
    ]), editBtn(n.id, n)]);
    const pageRow = (p, extra = null) => el('div', { class: 'cp-row', style: 'align-items:flex-start' }, [
      el('button', { class: 'cp-wr cp-grow', type: 'button', onclick: () => wbGo('page', p.id) }, [el('div', { class: 'cp-wt', text: p.title }), el('div', { class: 'cp-ws', text: [p.site, ago(p.at)].filter(Boolean).join(' · ') })]),
      extra,
    ]);
    if (v.view === 'search') {
      const sr = W.searches.find((x) => x.id === v.id);
      if (!sr) return el('div', { class: 'cp-sns' }, [head('검색'), el('div', { class: 'cp-center cp-mut', text: '검색 기록이 없어요.' })]);
      const busy = snsBusy(`w:${sr.id}`);
      const q = sr.q.toLowerCase();
      const local = [
        ...(S.d.sns || []).filter((p) => p.text.toLowerCase().includes(q)).slice(0, 3).map((p) => el('button', { class: 'cp-wr', type: 'button', onclick: () => go('sns', { sns: { view: 'post', id: p.id } }) }, [el('div', { class: 'cp-wt', text: p.text.slice(0, 60) }), el('div', { class: 'cp-ws', text: `SNS · ${realName(p.from) || '?'}` })])),
        ...(S.d.comm || []).filter((x) => `${x.title}\n${x.text}`.toLowerCase().includes(q)).slice(0, 3).map((x) => el('button', { class: 'cp-wr', type: 'button', onclick: () => go('board', { cm: { view: 'post', board: x.board, id: x.id } }) }, [el('div', { class: 'cp-wt', text: x.title }), el('div', { class: 'cp-ws', text: `커뮤니티 · ${(S.d.boards || []).find((b) => b.id === x.board)?.name || ''}` })])),
      ];
      return el('div', { class: 'cp-sns' }, [
        head(`"${sr.q}"`),
        el('div', { class: 'cp-feed' }, [
          bar(sr.q),
          busy ? el('div', { class: 'cp-sbusy', text: '검색 중…' }) : null,
          sr.results.length ? el('div', { class: 'cp-wsec' }, sr.results.map((r, i) => el('button', { class: 'cp-wr', type: 'button', onclick: () => open({ searchId: sr.id, idx: i }) }, [
            el('div', { class: 'cp-ws', text: r.site }), el('div', { class: 'cp-wt', text: r.title }), r.desc ? el('div', { class: 'cp-wd', text: r.desc }) : null,
          ]))) : busy ? null : el('div', { class: 'cp-center cp-mut' }, [el('div', { text: '결과가 없어요.' }), el('button', { class: 'cp-btn', type: 'button', text: '다시 검색', onclick: () => act(async () => { await ask('webRetry', { chatId: S.chatId, searchId: sr.id }); return null; }).then(refreshSoon) })]),
          local.length ? el('div', { class: 'cp-wsec' }, [el('b', { class: 'cp-wh', text: '폰 안에서' }), ...local]) : null,
        ]),
      ]);
    }
    if (v.view === 'nedit') {
      const e = S.pedit;
      if (!e || e.id !== v.id) return el('div', { class: 'cp-sns' }, [head('뉴스 고치기'), el('div', { class: 'cp-center cp-mut', text: '뒤로 가서 다시 눌러 주세요.' })]);
      return el('div', { class: 'cp-sns' }, [
        head('뉴스 고치기', [el('button', { class: 'cp-btn', type: 'button', text: '저장', onclick: () => saveEdit('newsEdit', { newsId: e.id, title: e.title, desc: e.desc, body: e.body }) })]),
        el('div', { class: 'cp-feed' }, [
          el('label', { class: 'cp-f' }, ['제목', el('textarea', { rows: 2, value: e.title, oninput: (ev) => { e.title = ev.target.value; } })]),
          el('label', { class: 'cp-f' }, ['요약', el('textarea', { rows: 3, value: e.desc, oninput: (ev) => { e.desc = ev.target.value; } })]),
          e.body ? el('label', { class: 'cp-f' }, ['기사 본문', el('textarea', { rows: 12, value: e.body, oninput: (ev) => { e.body = ev.target.value; } })]) : el('div', { class: 'cp-mut', text: '아직 열어 보지 않은 기사예요. 열면 고친 제목과 요약으로 본문을 써요.' }),
          e.id.startsWith('s:') ? el('div', { class: 'cp-mut', text: '본편에서 온 뉴스라 폰에 보이는 것만 바뀌어요. 본편 응답은 그대로예요.' }) : null,
        ]),
      ]);
    }
    if (v.view === 'page') {
      const p = W.pages.find((x) => x.id === v.id);
      if (!p) return el('div', { class: 'cp-sns' }, [head(appName('web')), el('div', { class: 'cp-center cp-mut', text: '페이지가 없어요(기록에서 지워짐).' })]);
      const busy = snsBusy(`w:${p.id}`);
      return el('div', { class: 'cp-sns' }, [
        head(p.site || p.title, [String(p.key || '').startsWith('n:') && !busy ? editBtn(p.key.slice(2), p) : null, el('button', { class: `cp-ib cp-wstar${p.mark ? ' cp-on' : ''}`, type: 'button', title: p.mark ? '즐겨찾기 빼기' : '즐겨찾기', html: p.mark ? wIcon.star : wIcon.starO, onclick: () => act(() => ask('webMark', { chatId: S.chatId, pageId: p.id })) })]),
        el('div', { class: 'cp-feed' }, [
          el('div', { class: 'cp-qbody cp-wpage' }, [
            el('h3', { text: p.title }),
            el('div', { class: 'cp-ws', text: [p.site, ago(p.at)].filter(Boolean).join(' · ') }),
            p.body ? webBody(p.body) : busy ? el('div', { class: 'cp-sbusy', text: '페이지 여는 중…' }) : el('div', { class: 'cp-col' }, [el('div', { class: 'cp-mut', text: '페이지를 불러오지 못했어요.' }), el('button', { class: 'cp-btn', type: 'button', text: '다시 불러오기', onclick: () => act(async () => { await ask('webRetry', { chatId: S.chatId, pageId: p.id }); return null; }).then(refreshSoon) })]),
          ]),
        ]),
      ]);
    }
    if (v.view === 'marks') {
      const list = W.pages.filter((p) => p.mark);
      return el('div', { class: 'cp-sns' }, [head('즐겨찾기'), el('div', { class: 'cp-feed' }, [list.length ? el('div', { class: 'cp-wsec' }, list.map((p) => pageRow(p))) : el('div', { class: 'cp-center cp-mut', text: '즐겨찾기가 없어요. 페이지에서 ☆를 누르세요.' })])]);
    }
    if (v.view === 'hist') {
      const rows = [...W.searches.map((x) => ({ ...x, kind: 'search' })), ...W.pages.map((x) => ({ ...x, kind: 'page' }))].sort((a, b) => b.seq - a.seq);
      const del = (args) => el('button', { class: 'cp-link', type: 'button', text: '삭제', onclick: () => act(() => ask('webDelete', { chatId: S.chatId, ...args })) });
      return el('div', { class: 'cp-sns' }, [
        head('방문 기록', rows.length ? [el('button', { class: 'cp-link', type: 'button', text: '전부 지우기', onclick: async () => { if (await confirmBox('검색·방문 기록을 모두 지울까요? (즐겨찾기는 남아요)')) act(() => ask('webDelete', { chatId: S.chatId, all: true })); } })] : []),
        el('div', { class: 'cp-feed' }, [
          el('div', { class: 'cp-mut', text: '기록은 본편에 "폰 주인만 아는 것"으로 최근 6개가 들어가요. 들키고 싶지 않으면 지우세요.' }),
          rows.length ? el('div', { class: 'cp-wsec' }, rows.map((x) => x.kind === 'search'
            ? el('div', { class: 'cp-row' }, [el('button', { class: 'cp-wr cp-grow', type: 'button', onclick: () => wbGo('search', x.id) }, [el('div', { class: 'cp-wt', text: `🔍 ${x.q}` }), el('div', { class: 'cp-ws', text: ago(x.at) })]), del({ searchId: x.id })])
            : pageRow(x, del({ pageId: x.id })))) : el('div', { class: 'cp-center cp-mut', text: '기록이 없어요.' }),
        ]),
      ]);
    }
    if (v.view === 'cfg') {
      const cfg = S.d.cfg;
      const put = (patch) => act(() => ask('saveCfg', { chatId: S.chatId, cfg: patch }));
      const chips = (opts, cur, key) => el('div', { class: 'cp-chips' }, opts.map(([val, name]) => el('button', { class: `cp-chip${cur === val ? ' cp-on' : ''}`, type: 'button', text: name, onclick: () => put({ [key]: val }) })));
      const world = el('textarea', { rows: 3, value: cfg.webWorld || '', placeholder: cfg.snsWorld ? `비우면 SNS 세계: ${cfg.snsWorld}` : '예: 2026년 서울. / 마법이 있는 현대 도시, 포털 이름은 "루멘".' });
      return el('div', { class: 'cp-sns' }, [
        head('웹 설정'),
        el('div', { class: 'cp-feed' }, [
          el('label', { class: 'cp-f' }, ['이 인터넷의 세계', world]),
          el('button', { class: 'cp-btn', type: 'button', text: '저장', onclick: () => put({ webWorld: world.value }) }),
          el('div', { class: 'cp-mut', text: '비우면 SNS 설정의 세계, 그것도 비면 본편과 같은 세계로 써요.' }),
          el('b', { text: '뉴스 자동 갱신' }),
          chips([[false, '끄기'], [true, '켜기']], cfg.newsAuto, 'newsAuto'),
          chips([[3, '3시간'], [6, '6시간'], [12, '12시간'], [24, '하루']], cfg.newsEvery, 'newsEvery'),
          el('div', { class: 'cp-mut', text: '뉴스를 한 번 불러온 뒤부터, 이야기 시간이 이만큼 흐르면 새 헤드라인이 올라와요(모델 1회).' }),
        ]),
      ]);
    }
    // 홈(포털)
    const news = W.news || [];
    const nb = snsBusy('news');
    const loadNews = () => ask('newsRefresh', { chatId: S.chatId }).then(refreshSoon, (e) => { S.error = e.message; render(); });
    const recent = W.searches.slice(0, 6);
    return el('div', { class: 'cp-sns' }, [
      head(appName('web'), [el('button', { class: 'cp-ib', type: 'button', title: '즐겨찾기', html: wIcon.starO, onclick: () => wbGo('marks') }), el('button', { class: 'cp-ib', type: 'button', title: '방문 기록', text: '🕘', onclick: () => wbGo('hist') }), el('button', { class: 'cp-ib', type: 'button', title: '웹 설정', text: '⚙', onclick: () => wbGo('cfg') })], false),
      el('div', { class: 'cp-feed' }, [
        el('div', { class: 'cp-wlogo', text: 'Search' }),
        bar(''),
        recent.length ? el('div', { class: 'cp-chips' }, recent.map((x) => el('button', { class: 'cp-chip cp-wchip', type: 'button', text: x.q, onclick: () => wbGo('search', x.id) }))) : null,
        el('div', { class: 'cp-wsec' }, [
          el('div', { class: 'cp-row' }, [el('b', { class: 'cp-wh cp-grow', text: '뉴스' }), el('button', { class: 'cp-ib', type: 'button', title: '새 뉴스', html: I.redo, disabled: nb, onclick: loadNews })]),
          nb ? el('div', { class: 'cp-sbusy', text: '뉴스 불러오는 중…' }) : null,
          ...news.slice(0, 12).map(newsRow),
          news.length || nb ? null : el('div', { class: 'cp-col' }, [el('div', { class: 'cp-mut', text: '이 세계의 뉴스예요. 한 번 불러오면 이야기 시간에 맞춰 새로 올라와요.' }), el('button', { class: 'cp-btn', type: 'button', text: '뉴스 불러오기', onclick: loadNews })]),
        ]),
      ]),
    ]);
  }

  // ── 설정(테마) ──
  function notiScreen() {
    const list = S.d.notifs || [];
    const seen = notiSeen();
    queueMicrotask(markNoti);
    const sc = el('div', { class: 'cp-scroll' });
    for (const n of list) sc.append(el('button', { class: `cp-item${n.ts > seen ? ' cp-unread' : ''}`, type: 'button', onclick: () => openGo(n.go) }, [
      n.who && S.d.people[n.who] ? av(n.who, 34) : el('div', { class: 'cp-nic', text: n.icon || '🔔' }),
      el('div', { class: 'cp-grow' }, [el('div', {}, [el('b', { text: n.title }), el('span', { class: 'cp-tm', text: n.at != null ? fmtHM(n.at) : '' })]), el('div', { class: 'cp-sub', text: n.text })]),
    ]));
    if (!list.length) sc.append(el('div', { class: 'cp-center cp-mut', text: '새 소식이 오면 여기 모여요. 답장·선톡·SNS 반응·게시판 새 글·뉴스.' }));
    return el('div', { class: 'cp-list' }, [
      el('div', { class: 'cp-lh' }, [el('span', { class: 'cp-grow', text: '알림' }), list.length ? el('button', { class: 'cp-link', type: 'button', text: '모두 지우기', onclick: () => act(() => ask('clearNotifs', { chatId: S.chatId })) }) : null]),
      sc,
    ]);
  }
  // 프로필 사진·배너 고르기(나·사람 고치기에서 같이 씀)
  const imgField = (obj, name, color, fallback = '') => {
    const box = el('div', { class: 'cp-f' });
    const draw = () => {
      const url = el('input', { value: obj.avatar && !obj.avatar.startsWith('data:') ? obj.avatar : '', placeholder: obj.avatar?.startsWith('data:') ? '올린 그림을 쓰는 중' : '그림 주소(https://…)', oninput: (e) => { obj.avatar = e.target.value.trim(); } });
      const file = el('input', { type: 'file', accept: 'image/*', style: 'display:none', onchange: async (e) => { const f = e.target.files?.[0]; if (!f) return; try { obj.avatar = await shrinkImg(f); draw(); } catch (er) { S.error = er.message; render(); } } });
      box.replaceChildren('프로필 사진', el('div', { class: 'cp-row', style: 'align-items:center' }, [
        avatar(name, color, 48, null, obj.avatar || fallback),
        el('div', { class: 'cp-grow cp-col', style: 'gap:5px' }, [url, el('div', { class: 'cp-row' }, [
          el('button', { class: 'cp-btn cp-sec', type: 'button', text: '그림 올리기', onclick: () => file.click() }),
          obj.avatar ? el('button', { class: 'cp-link', type: 'button', text: fallback ? '캐릭터 아바타로' : '지우기', onclick: () => { obj.avatar = ''; draw(); } }) : null,
          file,
        ])]),
      ]));
    };
    draw();
    return box;
  };
  const bannerField = (obj) => {
    const box = el('div', { class: 'cp-f' });
    const draw = () => box.replaceChildren('배너 색', el('div', { class: 'cp-chips', style: 'align-items:center' }, [
      el('button', { class: `cp-chip${obj.banner ? '' : ' cp-on'}`, type: 'button', text: '기본', onclick: () => { obj.banner = ''; draw(); } }),
      ...PALETTE.map((c) => el('button', { type: 'button', title: c, style: `width:24px;height:24px;border-radius:50%;background:${c};outline:${obj.banner === c ? '3px solid #fff' : 'none'}`, onclick: () => { obj.banner = c; draw(); } })),
      el('input', { type: 'color', value: obj.banner || '#5865f2', title: '직접 고르기', style: 'width:30px;height:24px;padding:0;border:0;background:none', onchange: (e) => { obj.banner = e.target.value; draw(); } }),
    ]));
    draw();
    return box;
  };

  function setScreen() {
    const t = S.d.theme;
    const cfgChips = (opts, cur, key) => el('div', { class: 'cp-chips' }, opts.map(([val, name]) => el('button', { class: `cp-chip${cur === val ? ' cp-on' : ''}`, type: 'button', text: name, onclick: () => act(() => ask('saveCfg', { chatId: S.chatId, cfg: { [key]: val } })) })));
    const put = (patch, asDefault = false) => act(() => ask('saveTheme', { chatId: S.chatId, theme: patch, asDefault }));
    const chips = (map, cur, key) => el('div', { class: 'cp-chips' }, Object.entries(map).map(([k, name]) => el('button', { class: `cp-chip${cur === k ? ' cp-on' : ''}`, type: 'button', text: name, onclick: () => put({ [key]: k }) })));
    const sw = (k, c) => el('button', { class: `cp-sw${t.palette === k ? ' cp-on' : ''}`, type: 'button', title: c.name, onclick: () => put({ palette: k }) }, [
      el('div', { class: 'cp-swc', style: `background:linear-gradient(160deg,${c.w1},${c.w2})` }, [el('i', { style: `background:${c.acc}` })]),
      el('span', { text: c.name }),
    ]);
    const colorIn = (label, k) => el('label', { class: 'cp-f' }, [label, el('input', { type: 'color', value: t.custom[k], onchange: (e) => put({ palette: 'custom', custom: { ...t.custom, [k]: e.target.value } }) })]);
    return el('div', { class: 'cp-scroll' }, [el('div', { class: 'cp-pad cp-col' }, [
      el('b', { text: '폰 꾸미기' }),
      el('div', { class: 'cp-mut', text: '이 채팅의 폰에만 적용돼요. 캐릭터에 맞게 채팅마다 다르게 둘 수 있어요.' }),
      el('b', { text: '스타일' }),
      chips(STYLE_NAMES, t.style, 'style'),
      el('div', { class: 'cp-mut', text: '글로시: 반짝이는 유리 느낌 · 플랫: 그림자 없는 단색 · 카툰: 굵은 테두리와 도트 바탕 · 중세 판타지·디젤펑크·SF·사이버·동양·무협: 세계관에 맞춘 테두리·바탕·글꼴·앱 안 색(이때는 색 테마·테두리를 따르지 않아요). 세계관 보정을 처음 만들 때 저절로 골라 두고, 여기서 바꿀 수 있어요.' }),
      el('b', { text: '색 테마' }),
      el('div', { class: 'cp-sws' }, [...Object.entries(THEMES).map(([k, c]) => sw(k, c)), sw('custom', themeColors({ ...t, palette: 'custom' }))]),
      t.palette === 'custom' ? el('div', { class: 'cp-colors' }, [colorIn('바탕 위', 'w1'), colorIn('바탕 아래', 'w2'), colorIn('강조', 'acc')]) : null,
      el('b', { text: '테두리' }),
      chips(FRAME_NAMES, t.frame, 'frame'),
      el('button', { class: 'cp-btn cp-sec', type: 'button', text: '새 채팅 폰의 기본으로 쓰기', onclick: () => put({}, true) }),
      el('b', { text: '커뮤니티 자동 갱신', style: 'margin-top:10px' }),
      el('button', { class: 'cp-btn cp-sec', type: 'button', text: '한꺼번에·게시판마다 정하기', onclick: () => cmGo('auto', '') }),
      el('b', { text: '선톡 (먼저 연락)', style: 'margin-top:10px' }),
      cfgChips([[false, '끄기'], [true, '켜기']], S.d.cfg.dm, 'dm'),
      S.d.cfg.dm ? el('div', { class: 'cp-col' }, [
        el('div', { class: 'cp-mut', text: '얼마나 자주' }),
        cfgChips([[1, '드물게'], [2, '가끔'], [3, '자주']], S.d.cfg.dmFreq, 'dmFreq'),
        el('div', { class: 'cp-mut', text: '이야기 시간 몇 분마다 살펴볼지' }),
        cfgChips([[30, '30분'], [60, '1시간'], [180, '3시간'], [360, '6시간']], S.d.cfg.dmGap, 'dmGap'),
      ]) : null,
      el('div', { class: 'cp-mut', text: '본편 응답이 끝나거나 시간을 굴렸을 때, 그만큼 시간이 흘렀으면 누가 먼저 연락할지 모델이 정해요(모델 1회). 활동량 "안 함"인 사람은 연락하지 않고, 본편 장면에 같이 있는 사람도 연락하지 않아요.' }),
      el('div', { class: 'cp-mut', text: '↓ 아래 버튼은 선톡을 지금 한 번 시험해요(모델 1회, 10~20초). 연락이 오면 그 사람의 DM·문자가 메신저에 들어오고, 아무도 안 보낼 수도 있어요. 결과는 버튼 아래에 남아요. 설정은 바뀌지 않아요.' }),
      actionBtn('nudge', '지금 누가 연락할지 보기', '살펴보는 중…', runAct('nudge', nudgeRes)),
      el('b', { text: '본편 기억(폰 안 생성에 쓰는 세계·줄거리)', style: 'margin-top:10px' }),
      cfgChips([[0, '끄기'], [6, '6메시지'], [10, '10메시지'], [20, '20메시지']], S.d.cfg.storyEvery, 'storyEvery'),
      el('div', { class: 'cp-mut', text: `본편 메시지가 이만큼 쌓이면 켜진 로어북과 줄거리를 짧게 다시 정리해요(모델 1회). SNS·답장·선톡 생성이 이걸 참고해요. ${S.d.story?.at ? `줄거리 ${S.d.story.plot.length}줄 · 세계 ${S.d.story.world.length}줄 · 그 뒤 본편 ${S.d.story.behind}개` : '아직 정리 전'}` }),
      el('div', { class: 'cp-mut', text: '↓ 아래 버튼은 그 정리를 지금 바로 해요(모델 1회). 본편 채팅은 바뀌지 않고, 폰 안 모델이 참고할 요약만 새로 만들어요. 마지막 정리 뒤 새 본편이 없으면 아무것도 안 해요.' }),
      actionBtn('story', '본편 기억 지금 정리', '정리하는 중…', runAct('storyRefresh', storyRes)),
      el('b', { text: '폰 흐름(본편에 들어가는 줄거리)', style: 'margin-top:10px' }),
      el('div', { class: 'cp-mut', text: `DM·문자는 원문 그대로 본편에 들어가고, SNS·커뮤니티·웹·뉴스는 "누가 무슨 말을 했고 어떻게 반응했다"로 줄여서 들어가요. 폰을 닫고 본편으로 갈 때 한 번, 정리 안 된 소식이 10개를 넘으면 저절로 정리해요(모델 1회). 지금 정리 전 ${S.d.flow?.pending || 0}개.` }),
      actionBtn('flow', '폰 흐름 지금 정리', '정리하는 중…', runAct('recap', flowRes)),
      el('b', { text: '본편 화면에 폰 기록', style: 'margin-top:10px' }),
      cfgChips([[false, '끄기'], [true, '켜기']], S.d.cfg.chatLog, 'chatLog'),
      S.d.cfg.chatLog ? el('div', { class: 'cp-chips' }, [['msg', '메시지'], ['sns', 'SNS'], ['comm', '커뮤니티'], ['web', '웹·뉴스'], ['clock', '시간']].map(([k, name]) => {
        const on = (S.d.cfg.logKinds || []).includes(k);
        return el('button', { class: `cp-chip${on ? ' cp-on' : ''}`, type: 'button', text: name, onclick: () => act(() => ask('saveCfg', { chatId: S.chatId, cfg: { logKinds: on ? S.d.cfg.logKinds.filter((x) => x !== k) : [...S.d.cfg.logKinds, k] } })) });
      })) : null,
      el('div', { class: 'cp-mut', text: '답장이 오거나 새로고침·검색을 하면 본편 채팅의 마지막 메시지 아래에 📱 한 줄이 붙어요. 화면에만 보이고 모델에는 보내지 않아요(폰 내용은 따로 들어가요). 그 메시지를 다시 생성하면 기록은 이전 스와이프에 남아요.' }),
    ])]);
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
        if (inside.length) sc.append(el('div', { class: 'cp-vc' }, inside.map((id) => el('div', { class: 'cp-row' }, [av(id, 20), el('span', { text: person(id).nick })]))));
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
      av(t.person, 34, statusOf(t.person)),
      el('div', { class: 'cp-grow' }, [el('div', { text: p.nick || p.name }), el('div', { class: 'cp-sub', text: last ? `${last.from === 'me' ? '나: ' : ''}${last.text}` : S.d.statuses?.[t.person]?.msg || '대화 시작하기' })]),
      n ? el('span', { class: 'cp-badge', style: 'position:static;border:0', text: String(n) }) : null,
    ]);
  }
  function memberRow(id) {
    const p = person(id);
    const st = S.d.statuses?.[id];
    return el('div', { class: 'cp-item', style: 'cursor:default' }, [av(id, 30, statusOf(id)), el('div', { class: 'cp-grow' }, [el('div', { text: p.nick, style: `color:${p.color}` }), st?.msg ? el('div', { class: 'cp-sub', text: st.msg }) : null])]);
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
    const rbar = el('div', { class: 'cp-rbar' });
    const sug = el('div', { class: 'cp-sug' });
    const sendNow = async () => {
      const text = ta.value.trim();
      if (!text) return;
      const re = S.replyTo[key] || '';
      ta.value = ''; S.drafts[key] = ''; S.replyTo[key] = ''; sug.replaceChildren();
      try { S.d = await ask('send', { chatId: S.chatId, thread: key, text, re }); S.error = ''; scheduleReply(key); } catch (e) { S.error = e.message; ta.value = text; S.replyTo[key] = re; }
      render();
    };
    // @ 멘션: 이 방 사람 고르기
    const cands = () => (t.kind === 'ch' ? S.d.servers.find((x) => x.id === t.server)?.members || [] : [t.person]).filter((id) => S.d.people[id]);
    const suggest = () => {
      const m = ta.value.slice(0, ta.selectionStart ?? ta.value.length).match(/@([^\s@]{0,20})$/);
      if (!m) { sug.replaceChildren(); return; }
      const q = m[1];
      const list = cands().filter((id) => { const p = person(id); return !q || (p.nick || '').includes(q) || (p.name || '').includes(q); }).slice(0, 6);
      sug.replaceChildren(...list.map((id) => el('button', { class: 'cp-item', type: 'button', onclick: () => {
        const pos = ta.selectionStart ?? ta.value.length;
        const head = ta.value.slice(0, pos).replace(/@([^\s@]{0,20})$/, `@${person(id).nick || person(id).name} `);
        ta.value = head + ta.value.slice(pos); S.drafts[key] = ta.value; sug.replaceChildren(); ta.focus();
        try { ta.selectionStart = ta.selectionEnd = head.length; } catch {}
      } }, [av(id, 22), el('span', { text: person(id).nick || person(id).name })])));
    };
    ta.addEventListener('input', () => { S.drafts[key] = ta.value; ta.style.height = 'auto'; ta.style.height = `${Math.min(120, ta.scrollHeight)}px`; suggest(); });
    ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && !narrow()) { e.preventDefault(); sendNow(); } });
    const comp = el('div', { class: 'cp-comp' }, [
      el('button', { class: 'cp-ib', type: 'button', title: '답장 받기(다시)', html: I.redo, onclick: () => scheduleReply(key, 0) }),
      ta,
      el('button', { class: 'cp-send', type: 'button', title: '보내기', html: I.send, onclick: sendNow }),
    ]);
    const box = el('div', { class: 'cp-chat' }, [head, msgs, typing, sug, rbar, comp]);
    chatParts = { key, box, head, msgs, typing, rbar, ta, stick: true, actFor: '' };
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
    const list = S.d.threads[key] || [];
    const pinned = list.filter((m) => m.pin);
    const right = t.kind === 'ch' ? el('button', { class: 'cp-ib', type: 'button', title: '멤버', html: I.people, onclick: () => { S.members = !S.members; S.pins = false; updateChat(); } }) : null;
    const pinBtn = pinned.length ? el('button', { class: 'cp-ib', type: 'button', title: '고정된 메시지', text: `📌${pinned.length}`, onclick: () => { S.pins = !S.pins; S.members = false; updateChat(); } }) : null;
    const sub = t.kind !== 'ch' ? S.d.statuses?.[t.person]?.msg || statusOf(t.person) : S.d.servers.find((s) => s.id === t.server)?.name || '';
    P.head.replaceChildren(...[
      el('button', { class: 'cp-ib', type: 'button', title: '뒤로', html: I.back, onclick: back }),
      t.kind !== 'ch' ? av(t.person, 28, statusOf(t.person)) : null,
      el('div', { class: 'cp-grow' }, [el('b', { text: titleOf(key) }), el('div', { class: 'cp-mut', text: sub })]),
      pinBtn,
      right,
    ].filter(Boolean));
    const byId = new Map(list.map((m) => [m.id, m]));
    const nm = (id) => person(id).nick || person(id).name;
    const meRe = new RegExp(`@(${[S.d.me.nick, S.d.personaName].filter(Boolean).map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`);
    const jump = (id) => { const n = P.msgs.querySelector(`[data-id="${id}"]`); if (n) { n.scrollIntoView?.({ block: 'center' }); n.classList.add('cp-flash'); setTimeout(() => n.classList.remove('cp-flash'), 1200); } };
    const actsBar = (m) => el('div', { class: 'cp-mact' }, [
      ...EMO.map((e) => el('button', { type: 'button', class: 'cp-rxb', text: e, title: `반응 ${e}`, onclick: (ev) => { ev.stopPropagation(); P.actFor = ''; act(() => ask('react', { chatId: S.chatId, messageId: m.id, emoji: e })); } })),
      el('button', { type: 'button', text: '↪ 답글', onclick: (ev) => { ev.stopPropagation(); P.actFor = ''; S.replyTo[key] = m.id; updateChat(); P.ta.focus(); } }),
      el('button', { type: 'button', text: m.pin ? '📌 고정 풀기' : '📌 고정', onclick: (ev) => { ev.stopPropagation(); P.actFor = ''; act(() => ask('pin', { chatId: S.chatId, messageId: m.id })); } }),
      m.src === 'phone' ? el('button', { type: 'button', text: '지우기', style: 'color:#f23f43', onclick: async (ev) => { ev.stopPropagation(); P.actFor = ''; if (await confirmBox('이 메시지를 지울까요?')) act(() => ask('deleteMessage', { chatId: S.chatId, messageId: m.id })); else updateChat(); } }) : null,
    ]);
    const frag = [];
    let day = '';
    let prev = null;
    if (!list.length) frag.push(el('div', { class: 'cp-center cp-mut', text: t.kind === 'ch' ? `#${titleOf(key).replace(/^# /, '')}의 시작이에요.` : `${titleOf(key)}와(과)의 대화예요. 첫 메시지를 보내 보세요.` }));
    for (const m of list) {
      const d = dayKey(m.at);
      if (d && d !== day) { day = d; frag.push(el('div', { class: 'cp-day', text: fmtDay(m.at) })); prev = null; }
      const q = m.re ? byId.get(m.re) : null;
      const line = el('div', { class: `cp-ln${m.pin ? ' cp-pinned' : ''}${m.from !== 'me' && meRe.test(m.text) ? ' cp-ment' : ''}`, 'data-id': m.id }, [
        q ? el('button', { class: 'cp-quote', type: 'button', onclick: (ev) => { ev.stopPropagation(); jump(q.id); } }, [el('b', { text: `↪ ${nm(q.from)} ` }), cutT(q.text, 60)]) : null,
        el('span', { class: 'cp-lt' }, richText(m.text)),
        m.pin ? el('span', { class: 'cp-pinmark', title: '고정됨', text: ' 📌' }) : null,
        m.react ? el('div', { class: 'cp-reacts' }, Object.entries(m.react).map(([e, w]) => el('button', { class: `cp-rx${w.includes('me') ? ' cp-on' : ''}`, type: 'button', title: w.map(nm).join(', '), onclick: (ev) => { ev.stopPropagation(); act(() => ask('react', { chatId: S.chatId, messageId: m.id, emoji: e })); } }, [e, el('span', { text: String(w.length) })]))) : null,
      ]);
      // 메시지를 누르면(또는 길게/오른쪽 클릭) 반응·답글·고정 메뉴
      const toggleAct = () => { P.actFor = P.actFor === m.id ? '' : m.id; updateChat(); };
      line.addEventListener('click', toggleAct);
      line.addEventListener('contextmenu', (e) => { e.preventDefault(); toggleAct(); });
      const nodes = P.actFor === m.id ? [line, actsBar(m)] : [line];
      if (prev && prev.from === m.from && prev.src === m.src && (m.at == null || prev.at == null || m.at - prev.at < 7)) {
        prev.body.append(...nodes);
      } else {
        const p = person(m.from);
        const body = el('div', { class: 'cp-body' }, [
          el('div', {}, [el('span', { class: 'cp-nm', style: `color:${p.color || '#fff'}`, text: p.nick || p.name }), el('span', { class: 'cp-tm', text: m.at != null ? fmtHM(m.at) : '' }), m.src === 'story' ? el('span', { class: 'cp-tag', title: '본편 응답에서 온 메시지', text: '본편' }) : null]),
          ...nodes,
        ]);
        frag.push(el('div', { class: 'cp-g' }, [av(m.from, 36), body]));
        prev = { from: m.from, src: m.src, at: m.at, body };
      }
    }
    P.msgs.replaceChildren(...frag);
    const typingNow = (S.d.busy || []).includes(key) || replyTimers.has(key);
    const who = t.kind === 'ch' ? '누군가' : person(t.person).nick;
    P.typing.textContent = typingNow ? `${who} 님이 입력 중…` : '';
    const old = P.box.querySelector('.cp-members');
    if (old) old.remove();
    // 답글 쓰는 중 표시
    const rt = S.replyTo[key] ? byId.get(S.replyTo[key]) : null;
    P.rbar.replaceChildren(...(rt ? [el('span', { class: 'cp-grow', text: `↪ ${nm(rt.from)}에게 답글: ${cutT(rt.text, 40)}` }), el('button', { class: 'cp-ib', type: 'button', title: '답글 취소', text: '✕', onclick: () => { S.replyTo[key] = ''; updateChat(); } })] : []));
    if (S.pins && pinned.length) {
      P.box.append(el('div', { class: 'cp-members' }, [el('div', { class: 'cp-lh' }, [el('span', { class: 'cp-grow', text: `📌 고정된 메시지 — ${pinned.length}` }), el('button', { class: 'cp-ib', type: 'button', text: '✕', onclick: () => { S.pins = false; updateChat(); } })]), el('div', { class: 'cp-scroll' }, pinned.slice().reverse().map((m) => el('button', { class: 'cp-item', type: 'button', onclick: () => { S.pins = false; updateChat(); jump(m.id); } }, [av(m.from, 28), el('div', { class: 'cp-grow' }, [el('div', { class: 'cp-nm', style: `color:${person(m.from).color || '#fff'};font-size:13px`, text: nm(m.from) }), el('div', { class: 'cp-sub', text: m.text })])])))]));
    }
    if (S.members && t.kind === 'ch') {
      const s = S.d.servers.find((x) => x.id === t.server);
      P.box.append(el('div', { class: 'cp-members' }, [el('div', { class: 'cp-lh' }, [el('span', { class: 'cp-grow', text: `멤버 — ${(s?.members.length || 0) + 1}` }), el('button', { class: 'cp-ib', type: 'button', text: '✕', onclick: () => { S.members = false; updateChat(); } })]), el('div', { class: 'cp-scroll' }, [memberRow('me'), ...(s?.members || []).map(memberRow)])]));
    }
    if (first || P.stick) P.msgs.scrollTop = P.msgs.scrollHeight;
    markSeen(key);
  }

  // ── 문자 ──
  function smsScreen() {
    const keys = Object.keys(S.d.threads).filter((k) => k.startsWith('sms:'));
    const sc = el('div', { class: 'cp-scroll' });
    for (const k of keys) sc.append(threadItem(k));
    const pick = el('select', {}, [el('option', { value: '', text: '새 문자 — 받는 사람' }), ...Object.values(S.d.people).map((p) => el('option', { value: p.id, text: p.name }))]);
    pick.addEventListener('change', () => { if (pick.value) openThread(threadKey.sms(pick.value)); });
    return el('div', { class: 'cp-list' }, [el('div', { class: 'cp-lh', text: appName('sms') }), el('div', { class: 'cp-pad' }, [pick]), keys.length ? null : el('div', { class: 'cp-pad cp-mut', text: '디스코드 밖 사람(가족·현실 지인 등)과의 문자예요. 받는 사람이 없으면 「사람」에서 추가하세요.' }), sc]);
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
        el('div', { class: 'cp-banner', style: `background:${S.d.me.banner || S.d.me.color}` }),
        (() => { const a = avatar(S.d.me.nick, S.d.me.color, 76, null, imgOf('me')); a.classList.add('cp-meav'); a.style.fontSize = '32px'; return a; })(),
        el('div', { class: 'cp-pad' }, [el('div', { style: 'font-size:18px;font-weight:700', text: S.d.me.nick }), el('div', { class: 'cp-mut', text: `${S.d.me.handle ? `@${S.d.me.handle} · ` : ''}페르소나 ${S.d.personaName}` })]),
      ]),
      S.d.personaMismatch ? el('div', { class: 'cp-err' }, [`지금 선택된 페르소나는 「${S.d.personaMismatch}」예요. `, el('button', { class: 'cp-link', type: 'button', text: '이 폰의 주인으로 바꾸기', onclick: () => act(() => ask('adoptPersona', { chatId: S.chatId })) })]) : null,
      f('닉네임', inp('nick')),
      f('@핸들', inp('handle', '영문·숫자')),
      el('div', { class: 'cp-f' }, ['상태', st]),
      f('상태 메시지', inp('statusMsg', '예: 마감 중… 건들지 마')),
      f('소개', bio),
      el('div', { class: 'cp-f' }, ['색', colors]),
      imgField(me, me.nick, me.color),
      bannerField(me),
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
        c.dramaturg ? el('div', { class: 'cp-mut', text: '시계 출처: 드라마투르그가 읽는 본편 HUD의 시간·장소와 같이 써요.' }) : null,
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
      const area = (k, ph, rows = 3) => el('textarea', { rows, value: e[k] || '', placeholder: ph, oninput: (ev) => { e[k] = ev.target.value; } });
      const actBox = el('div', { class: 'cp-chips' });
      const drawAct = () => actBox.replaceChildren(...ACTIVITY.map((name, i) => el('button', { class: `cp-chip${e.activity === i ? ' cp-on' : ''}`, type: 'button', text: name, onclick: () => { e.activity = i; drawAct(); } })));
      drawAct();
      const snsBox = el('input', { type: 'checkbox', checked: e.sns !== false, onchange: (ev) => { e.sns = ev.target.checked; } });
      const main = String(e.id || '').startsWith('c:');
      // 주연/조연(0.10.0): 프롬프트에 카드를 얼마나 넣을지. 자동 = 카드 있으면 주연
      const roleBox = el('div', { class: 'cp-chips cp-role' });
      const drawRole = () => roleBox.replaceChildren(...[['', `자동(${main ? '주연' : '조연'})`], ['main', '주연'], ['npc', '조연']].map(([v, name]) => el('button', { class: `cp-chip${(e.role || '') === v ? ' cp-on' : ''}`, type: 'button', 'data-role': v, text: name, onclick: () => { e.role = v; drawRole(); } })));
      drawRole();
      box.append(
        el('b', { text: e.id ? `${main ? '주연' : '조연·NPC'} 고치기` : '조연·NPC 추가' }),
        el('div', { class: 'cp-mut', text: main ? '카드가 있는 인물이에요. 카드는 그대로 두고, 여기서는 폰에서의 모습과 주연/조연만 정해요.' : '카드가 없는 인물이라 메모가 곧 설정이에요. 짧게: 관계·성격·말투.' }),
        main ? null : el('label', { class: 'cp-f' }, ['이름', inp('name')]),
        el('label', { class: 'cp-f' }, ['메신저 닉네임', inp('nick')]),
        el('label', { class: 'cp-f' }, ['메모(성격·관계·말투)', area('note', '예: 같은 서버 플레이어. 고양이 집사, ㅋㅋ 많이 씀, 콜백을 놀림')]),
        el('label', { class: 'cp-f' }, ['활동량 — SNS 글·선톡이 얼마나 잦은지', actBox]),
        el('label', { class: 'cp-f' }, ['주연/조연 — 주연은 카드를 거의 그대로, 조연은 말투·예시 중심으로 짧게 넣어요', roleBox]),
        el('label', { class: 'cp-f' }, ['아껴 쓸 말버릇 — 카드에 있어도 폰에서는 열 번에 한 번 이하로만', inp('rare', '예: [시스템 메시지], 판정 드립')]),
        el('div', { class: 'cp-mut', text: '여기 적은 말버릇은 「정말 드립 칠 때만」 쓰게 해요. 적지 않아도 최근 폰에서 같은 말버릇·첫머리를 2번 넘게 쓰면 다음 생성 때 「이번엔 다른 식으로」라고 저절로 알려요.' }),
        el('label', { class: 'cp-row', style: 'font-size:13px' }, [snsBox, 'SNS 계정 있음']),
        el('label', { class: 'cp-f' }, ['SNS 닉네임 (비우면 메신저 닉네임)', inp('snsNick')]),
        el('label', { class: 'cp-f' }, ['SNS 핸들(@ 없이)', inp('handle', 'mango_cat')]),
        el('label', { class: 'cp-f' }, ['SNS 소개', area('bio', '프로필에 보이는 한 줄', 2)]),
        imgField(e, e.nick || e.name || '?', S.d.people[e.id]?.color, charAv(S.d.people[e.id])),
        bannerField(e),
        el('div', { class: 'cp-row' }, [
          el('button', { class: 'cp-btn', type: 'button', text: '저장', onclick: () => act(async () => { const r = await ask('savePerson', { chatId: S.chatId, person: { id: e.id, name: e.name, nick: e.nick, note: e.note, activity: e.activity, role: e.role || '', rare: e.rare || '', sns: e.sns !== false, snsNick: e.snsNick || '', handle: e.handle, bio: e.bio, avatar: e.avatar || '', banner: e.banner || '' } }); S.edit = null; return r; }) }),
          el('button', { class: 'cp-btn cp-sec', type: 'button', text: '취소', onclick: () => { S.edit = null; render(); } }),
          e.id && !main && !e.id.startsWith('x:') ? el('button', { class: 'cp-btn cp-danger', type: 'button', text: '삭제', onclick: async () => { if (await confirmBox(`「${e.name}」을(를) 지울까요? 주고받은 메시지는 남아요.`)) act(async () => { const r = await ask('deletePerson', { chatId: S.chatId, personId: e.id }); S.edit = null; return r; }); } }) : null,
        ]),
      );
      sc.append(box);
    } else {
      sc.append(el('div', { class: 'cp-pad cp-col' }, [
        el('button', { class: 'cp-btn', type: 'button', text: '＋ 조연·NPC 추가', onclick: () => { S.edit = { kind: 'person', name: '', nick: '', note: '', activity: 2, sns: true }; render(); } }),
        el('div', { class: 'cp-mut', text: '주연 = 채팅 캐릭터 · 조연 = 직접 넣은 인물(카드 없이 메모로) · 군중 = SNS에 저절로 나타났다 사라지는 계정' }),
      ]));
      const row = (id, p) => el('div', { class: 'cp-item' }, [
        av(id, 32, statusOf(id)),
        el('div', { class: 'cp-grow' }, [
          el('div', {}, [p.nick !== p.name ? `${p.nick} (${p.name})` : p.name, p.auto ? null : el('span', { class: `cp-tier ${p.tier}`, text: `${p.tier === 'main' ? '주연' : '조연'}${p.story ? ' · 스토리' : ''} · ${ACTIVITY[p.activity ?? 2]}` })]),
          p.note ? el('div', { class: 'cp-sub', text: p.note }) : null,
        ]),
        el('button', { class: 'cp-link', type: 'button', text: 'DM', onclick: () => openThread(threadKey.dm(id)) }),
        el('button', { class: 'cp-link', type: 'button', text: p.auto ? '조연으로' : '고치기', onclick: () => { S.edit = { kind: 'person', id, name: p.name, nick: p.nick, note: p.note, activity: p.activity ?? 2, role: p.role || '', rare: p.rare || '', sns: p.sns !== false, snsNick: p.snsNick || '', handle: p.handle, bio: p.bio, avatar: p.avatar || '', banner: p.banner || '' }; render(); } }),
      ]);
      const groups = [['주연 — 채팅 캐릭터', (id, p) => id.startsWith('c:')], ['조연·NPC', (id, p) => !id.startsWith('c:') && !p.auto], ['본편에서 나온 사람', (id, p) => p.auto]];
      for (const [label, pred] of groups) {
        const ids = Object.keys(S.d.people).filter((id) => pred(id, S.d.people[id]));
        if (!ids.length) continue;
        sc.append(el('div', { class: 'cp-cat', text: label }));
        for (const id of ids) sc.append(row(id, S.d.people[id]));
      }
      if (S.d.crowd?.length) {
        sc.append(el('div', { class: 'cp-cat', text: '군중 — 최근 SNS에 보인 계정' }));
        for (const k of S.d.crowd) sc.append(el('div', { class: 'cp-item' }, [
          avatar(k.name, colorOf(`x:${k.name}`), 32),
          el('div', { class: 'cp-grow' }, [el('div', { text: k.name }), el('div', { class: 'cp-sub', text: `${k.n}번 보임 · 한동안 안 보이면 사라짐` })]),
          el('button', { class: 'cp-link', type: 'button', text: '조연으로', onclick: () => act(() => ask('savePerson', { chatId: S.chatId, person: { id: `x:${k.name}`, name: k.name, activity: 2 } })) }),
          el('button', { class: 'cp-link', type: 'button', text: '숨기기', onclick: () => act(() => ask('hideCrowd', { chatId: S.chatId, name: k.name })) }),
        ]));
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
  const D = { settings: null, connections: [], preview: '', memoText: null, busy: false, msg: '', prompts: null, pkey: '', ptext: null, ns: null, kindState: null, kopen: {}, presets: null, presetBlocks: null };
  const drawerBox = el('div');
  const scrollParent = (node) => { for (let n = node?.parentElement; n; n = n.parentElement) { const o = typeof getComputedStyle === 'function' ? getComputedStyle(n).overflowY : ''; if ((o === 'auto' || o === 'scroll') && n.scrollHeight > n.clientHeight) return n; } return document.scrollingElement || null; };
  tab.root.append(drawerBox);
  if (!removeStyle) tab.root.append(el('style', { text: CSS }));
  const drawer = {
    render() {
      const r = drawerBox;
      try { const n = S.d?.connected ? unreadWhere(() => true) + snsUnread() + commUnread() : 0; tab.setBadge?.(n ? String(n) : null); } catch {}
      const d = S.d;
      const s = D.settings || d?.settings;
      // msg = 성공하면 서랍 위에 잠깐 보일 「무엇을 저장했는지」
      const dact = async (fn, msg = '') => { D.busy = true; drawer.render(); try { await fn(); D.msg = ''; if (msg) drawer.flash(msg); } catch (e) { D.msg = e.message; drawer.flash(`저장하지 못했어요 — ${e.message}`, true); } D.busy = false; drawer.render(); };
      const hint = (text) => el('div', { class: 'cp-hint', text });
      // 마지막으로 저장한 것: 시각과 내용이 버튼 옆에 남는다(사라지지 않음)
      const lastSaved = () => (D.lastSave?.text ? el('span', { class: 'cp-dlast', text: `${D.lastSave.text} · ${D.lastSave.at.toTimeString().slice(0, 8)}` }) : null);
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
          el('button', { class: 'cp-dbtn', type: 'button', text: '저장', disabled: D.busy, onclick: () => dact(async () => { S.d = await ask('saveMemory', { chatId: S.chatId, notes: memo.value }); D.memoText = null; }, '폰 기억 저장') }),
          el('button', { class: 'cp-dbtn', type: 'button', text: D.busy ? '정리 중…' : '지금 정리하기', disabled: D.busy || !d.memory.pending, title: '정리 안 된 폰 대화를 기억 줄로 정리(모델 1회 호출)', onclick: () => dact(async () => { S.d = await ask('organize', { chatId: S.chatId }, 120000); D.memoText = null; }, '폰 기억 정리 끝') }),
        ]));
        box.append(el('div', { class: 'cp-hint', text: '줄을 고치거나 지운 뒤 [저장]. 다 지우고 저장하면 「정리됨」도 되돌려서, [지금 정리하기]가 폰 대화를 처음부터 다시 정리해요(모델 1회).' }));
        // 본편 기억·폰 흐름 고치기
        const st = d.story || { world: [], plot: [] };
        const fl = d.flow || { lines: [], pending: 0 };
        const lines = (a) => a.map((n) => `- ${n}`).join('\n');
        const jobOn = (k) => (d.snsBusy || []).includes(k);
        // 세계관 보정(0.12.0): 이 세계에서 폰·앱이 무엇인지. 처음 연결할 때 한 번 만들고 그 뒤엔 이것만 쓴다
        const wd = d.world || { text: '', modern: false, src: '', at: 0, tried: false };
        const wState = jobOn('world') ? '만드는 중…' : wd.modern ? '현대 세계 — 바꾸지 않음' : wd.text ? (wd.src === 'edit' ? '직접 고친 것을 씀' : '자동으로 만든 것을 씀') : wd.tried ? '만들지 못함 — [다시 만들기]' : '아직 없음';
        box.append(el('h4', { text: `세계관 보정 — 이 세계에서 폰·메신저·SNS·커뮤니티·웹·뉴스가 무엇인지 · ${wState}` }));
        const gTa = el('textarea', { rows: 9, placeholder: '[세계] 검과 마법의 왕국\n[기기] 통신 수정 — 손바닥만 한 마력 수정판…\n[메신저] 전언 — …\n[커뮤니티] 길드 게시판 — …\n(비워 두고 저장하면 현대 세계로 씀)', value: D.guideText ?? wd.text, oninput: (e) => { D.guideText = e.target.value; } });
        box.append(gTa, el('div', { class: 'cp-row' }, [
          el('button', { class: 'cp-dbtn', type: 'button', text: '저장', disabled: D.busy, onclick: () => dact(async () => { S.d = await ask('saveWorld', { chatId: S.chatId, text: gTa.value }); D.guideText = null; }, '세계관 보정 저장') }),
          el('button', { class: 'cp-dbtn', type: 'button', text: jobOn('world') ? '만드는 중…' : '다시 만들기', disabled: D.busy || jobOn('world'), title: '캐릭터 카드·페르소나·켜진 로어북·첫 장면과 최근 장면을 읽어 새로 만듦(모델 1회)', onclick: () => dact(async () => { D.guideText = null; const r = await ask('worldMake', { chatId: S.chatId }, 180000); if (r.state) S.d = r.state; drawer.flash(r.result?.modern ? '현대 세계로 판단했어요(바꿀 것 없음).' : `세계관 보정을 만들었어요(${r.result?.lines || 0}줄).`); }) }),
          el('button', { class: 'cp-dbtn', type: 'button', text: '현대로(끄기)', disabled: D.busy, onclick: () => dact(async () => { S.d = await ask('saveWorld', { chatId: S.chatId, text: '', modern: true }); D.guideText = null; }, '세계관 보정 끔') }),
        ]));
        box.append(el('div', { class: 'cp-hint', text: '처음 이 채팅에 폰을 연결할 때 한 번 저절로 만들어요(모델 1회, 이어서 맞춤 지침·게시판 1회). 그 뒤로는 여기 적힌 것을 답장·SNS·커뮤니티·웹·뉴스와 본편에 넣는 글에 계속 써요. 줄 머리([기기]·[메신저]·[커뮤니티]…)는 그대로 두고 뒤를 고치면 돼요.' }));
        // 맞춤 지침·게시판(0.13.0): 앱별로 더할 지침 + 세계에 맞춘 게시판 셋. 처음 한 번 만들고 그 뒤엔 이것만 쓴다
        const pk = d.pack || { notes: {}, boards: {}, src: '', at: 0, tried: false };
        const pkHas = Object.values(pk.notes || {}).some(Boolean);
        const pState = jobOn('pack') ? '만드는 중…' : pkHas ? (pk.src === 'edit' ? '직접 고친 것을 씀' : '자동으로 만든 것을 씀') : pk.tried ? '만들지 못함 — [다시 만들기]' : '아직 없음';
        box.append(el('h4', { text: `맞춤 지침·게시판 — 메신저·SNS·커뮤니티·웹·뉴스에 더할 이 세계의 지침과 게시판 셋 · ${pState}` }));
        const pkText = () => {
          const N = { msg: '메신저', sns: 'SNS', comm: '커뮤니티', web: '웹', news: '뉴스' }; const R = { general: '일반', anon: '익명', adult: '성인' };
          return [...Object.entries(N).map(([k, v]) => `[${v}]\n${pk.notes?.[k] || ''}`), ...Object.entries(R).map(([k, v]) => `[게시판 ${v}] ${pk.boards?.[k]?.name || ''}${pk.boards?.[k]?.topic ? ` | ${pk.boards[k].topic}` : ''}`)].join('\n');
        };
        const kTa = el('textarea', { rows: 12, placeholder: '[메신저]\n- 전언은 짧고 격식 있게…\n[커뮤니티]\n- …\n[게시판 일반] 길드 게시판 | 의뢰·소문·잡담\n[게시판 익명] 가면 게시판 | …\n[게시판 성인] 밤의 주점 | …', value: D.packText ?? (pkHas || pk.boards?.general?.name ? pkText() : ''), oninput: (e) => { D.packText = e.target.value; } });
        box.append(kTa, el('div', { class: 'cp-row' }, [
          el('button', { class: 'cp-dbtn', type: 'button', text: '저장', disabled: D.busy, onclick: () => dact(async () => { S.d = await ask('savePack', { chatId: S.chatId, text: kTa.value }); D.packText = null; }, '맞춤 지침 저장') }),
          el('button', { class: 'cp-dbtn', type: 'button', text: jobOn('pack') ? '만드는 중…' : '다시 만들기', disabled: D.busy || jobOn('pack'), title: '세계관 보정과 카드·로어북·장면을 읽어 앱별 지침과 게시판 셋을 새로 만듦(모델 1회)', onclick: () => dact(async () => { D.packText = null; const r = await ask('packMake', { chatId: S.chatId }, 180000); if (r.state) S.d = r.state; drawer.flash(`맞춤 지침 ${r.result?.notes || 0}개${r.result?.boards ? `, 게시판 ${r.result.boards}개 새로` : ''} 만들었어요.`); }) }),
        ]));
        box.append(el('div', { class: 'cp-hint', text: '세계관 보정 다음에 한 번 저절로 만들어요(모델 1회). [메신저]…[뉴스] 아래 줄은 그 앱의 모든 생성에 더해져요. [게시판 일반·익명·성인]은 커뮤니티에 그 이름으로 게시판을 만들고, 저장하거나 다시 만들면 그 세 게시판의 이름·주제만 바뀌어요(글은 그대로, 직접 만든 게시판은 건드리지 않음). 게시판을 지우면 다시 만들 때 새로 생겨요.' }));
        box.append(el('h4', { text: `본편 기억 — 폰 안 생성(SNS·답장·선톡)이 참고 ${st.at ? `· 그 뒤 본편 ${st.behind}개` : '· 아직 정리 전'}` }));
        const wTa = el('textarea', { rows: 5, placeholder: '세계(한 줄에 하나)', value: D.worldText ?? lines(st.world), oninput: (e) => { D.worldText = e.target.value; } });
        const pTa = el('textarea', { rows: 7, placeholder: '줄거리(한 줄에 하나)', value: D.plotText ?? lines(st.plot), oninput: (e) => { D.plotText = e.target.value; } });
        box.append(el('label', {}, ['세계', wTa]), el('label', {}, ['줄거리', pTa]), el('div', { class: 'cp-row' }, [
          el('button', { class: 'cp-dbtn', type: 'button', text: '저장', disabled: D.busy, onclick: () => dact(async () => { S.d = await ask('saveDigest', { chatId: S.chatId, world: wTa.value, plot: pTa.value }); D.worldText = D.plotText = null; }, '본편 기억 저장') }),
          el('button', { class: 'cp-dbtn', type: 'button', text: jobOn('story') ? '정리 중…' : '지금 정리', disabled: D.busy || jobOn('story'), title: '켜진 로어북과 본편을 다시 정리(모델 1회, 끝나면 여기 반영)', onclick: () => dact(async () => { D.worldText = D.plotText = null; const r = await ask('storyRefresh', { chatId: S.chatId, wait: true }, 180000); if (r.state) S.d = r.state; drawer.flash(storyRes(r).text.replace(/ 내용은 서랍.*$/, '')); }) }),
        ]));
        box.append(el('h4', { text: `폰 흐름 (${fl.lines.length}줄) — 본편에 들어가는 SNS·커뮤니티·웹·뉴스 줄거리 · 정리 전 ${fl.pending}개` }));
        const fTa = el('textarea', { rows: 6, value: D.flowText ?? lines(fl.lines), oninput: (e) => { D.flowText = e.target.value; } });
        box.append(fTa, el('div', { class: 'cp-row' }, [
          el('button', { class: 'cp-dbtn', type: 'button', text: '저장', disabled: D.busy, onclick: () => dact(async () => { S.d = await ask('saveDigest', { chatId: S.chatId, flow: fTa.value }); D.flowText = null; }, '폰 흐름 저장') }),
          el('button', { class: 'cp-dbtn', type: 'button', text: jobOn('flow') ? '정리 중…' : '지금 정리', disabled: D.busy || !fl.pending || jobOn('flow'), onclick: () => dact(async () => { D.flowText = null; const r = await ask('recap', { chatId: S.chatId, wait: true }, 180000); if (r.state) S.d = r.state; drawer.flash(flowRes(r).text.replace(/ 내용은 서랍.*$/, '')); }) }),
        ]));
        box.append(el('h4', { text: '본편에 넣는 글' }), el('div', { class: 'cp-row' }, [el('button', { class: 'cp-dbtn', type: 'button', text: '지금 보기', onclick: () => dact(async () => { D.preview = (await ask('preview', { chatId: S.chatId })).text; }) })]));
        if (D.preview) box.append(el('pre', { text: D.preview }));
        box.append(el('h4', { text: '연결 끊기' }), el('button', { class: 'cp-dbtn', type: 'button', text: '이 채팅의 폰 지우기', onclick: async () => { if (await confirmBox('이 채팅의 폰(프로필·서버·폰 메시지·폰 기억·시간 기록)을 모두 지우고 연결을 끊을까요? 본편 대화는 그대로예요.')) dact(async () => { await ask('disconnect', { chatId: S.chatId }); await refresh(); }); } }));
      }
      // 설정 — 고친 내용은 D.ns(초안)에 두었다가 [설정 저장]으로 한 번에 저장
      if (s) {
        box.append(el('h4', { text: '설정 (모든 채팅 공통)' }));
        const ns = (D.ns ||= JSON.parse(JSON.stringify(s)));
        ns.kinds ||= {};
        const connOpts = (cur, emptyText) => [el('option', { value: '', text: emptyText }), ...D.connections.map((c) => el('option', { value: c.id, text: `${c.name}${c.model ? ` · ${c.model}` : ''}`, selected: c.id === cur }))];
        const conn = el('select', { onchange: (e) => { ns.connectionId = e.target.value; } }, connOpts(ns.connectionId, '본편 연결과 같음'));
        const num = (k, label, min, max) => el('label', {}, [label, el('input', { type: 'number', min: String(min), max: String(max), value: String(ns[k]), oninput: (e) => { ns[k] = Number(e.target.value); } })]);
        const auto = el('input', { type: 'checkbox', checked: ns.autoOrganize, onchange: (e) => { ns.autoOrganize = e.target.checked; } });
        const wAuto = el('input', { type: 'checkbox', checked: ns.worldAuto !== false, onchange: (e) => { ns.worldAuto = e.target.checked; } });
        const save = el('button', { class: 'cp-dbtn cp-p', type: 'button', text: '설정 저장', disabled: D.busy, onclick: () => dact(async () => { const { prompts: _p, ...rest } = ns; const r = await ask('saveSettings', { settings: rest }); D.settings = r.settings; D.kindState = r.kindState || D.kindState; D.ns = null; if (S.d) S.d.settings = D.settings; }, '설정 저장 — 다음 생성부터 적용') });
        box.append(
          el('label', {}, ['기본 연결 — 종류별 연결을 비우면 이것을 써요', conn]),
          hint('폰 안의 모든 생성(답장·선톡·SNS·커뮤니티·웹·정리)이 쓰는 모델. 비우면 본편 연결로 조용히 생성해요. 아래 종류별 설정에서 종류마다 바꿀 수 있어요.'),
          num('recentLimit', '본편에 원문으로 넣을 최근 폰 메시지 수', 5, 120),
          hint('본편 응답을 만들 때, 아직 기억으로 정리 안 된 폰 메시지 중 최근 몇 통을 원문 그대로 넣을지. 많을수록 본편이 폰 대화를 자세히 알지만 프롬프트가 길어져요.'),
          el('label', { style: 'flex-direction:row;align-items:center;gap:6px' }, [auto, '폰 메시지가 쌓이면 자동으로 기억 정리']),
          el('label', { style: 'flex-direction:row;align-items:center;gap:6px' }, [wAuto, '처음 연결한 채팅에서 세계관 보정·맞춤 지침·게시판 자동으로 만들기(모델 2회)']),
          hint('판타지·디젤펑크처럼 현대가 아닌 세계면 폰·메신저·SNS·커뮤니티·웹·뉴스를 그 세계의 물건으로 바꿔 쓰도록 채팅마다 한 번 정해 둬요. 이어서 앱별 맞춤 지침과 세계에 맞춘 게시판 셋(일반·익명·성인 익명)도 만들어요. 끄면 서랍 「세계관 보정」에서 직접 쓰거나 [다시 만들기]를 눌러요.'),
          num('organizeAt', '자동 정리 기준(정리 안 된 메시지 수)', 10, 200),
          hint('정리 안 된 폰 메시지가 이만큼 쌓이면 최근 8통만 남기고 나머지를 「폰 기억」 줄로 줄여요(모델 1회).'),
          num('sendMinutes', '내가 메시지 1통 보낼 때 흐르는 분', 0, 30),
          hint('폰에서 메시지를 보내면 이야기 시계가 이만큼 흘러요. 0이면 안 흘러요.'),
          num('maxTokens', '답장 최대 토큰', 200, 8000),
          hint('폰 안 생성 한 번에 모델이 쓸 수 있는 최대 길이. 연결에 추론이 묶여 있으면 4,000을 더해요. 커뮤니티 새 글·웹 페이지·본편 기억은 최소 2,000.'),
          num('mainBudget', '주연 카드 분량(글자) — 카드를 거의 그대로', 1500, 20000),
          num('subBudget', '조연 카드 분량(글자) — 말투·예시 대사 중심으로 짧게', 500, 8000),
          el('div', { style: 'opacity:.75;font-size:11.5px', text: '주연·조연은 폰 → 사람 → 고치기에서 정해요. 카드가 있는 사람은 처음엔 주연이에요. 어느 쪽이든 말투 줄과 예시 대사를 먼저 넣고, 넘치는 만큼 카드 나머지만 줄여요.' }),
        );
        // 종류별 설정: 연결 · 한국어 자연화 · 더할 지침
        box.append(el('h4', { text: '종류별 설정 — 앱 화면마다 연결·지침 따로' }));
        for (const k of KIND_IDS) {
          const kc = (ns.kinds[k] ||= { connectionId: '', koGuide: 'auto', extra: '' });
          const st = D.kindState?.[k];
          const P = D.prompts;
          const det = el('details', { open: !!D.kopen[k], ontoggle: (e) => { D.kopen[k] = e.target.open; } });
          det.append(
            el('summary', { style: 'cursor:pointer', text: `${KINDS[k].label}${st ? ` — ${st.conn}${st.own ? '' : ' (기본)'} · 한국어 자연화 ${st.korean ? '켜짐' : '꺼짐'}` : ''}` }),
            el('div', { style: 'opacity:.75;font-size:11.5px;margin:4px 0', text: `이 종류의 지침: ${KINDS[k].keys.map((x) => P?.info?.[x]?.label || x).join(', ')}${KINDS[k].voice ? ' · 인물 말투 지침이 함께 붙어요' : ''}` }),
            el('label', {}, ['연결', el('select', { 'data-kind': k, 'data-f': 'conn', onchange: (e) => { kc.connectionId = e.target.value; } }, connOpts(kc.connectionId, '기본 연결 따름'))]),
            hint('이 종류의 생성만 이 모델로 해요. 「기본 연결 따름」이면 위의 기본 연결을 써요.'),
            el('label', {}, ['한국어 자연화 지침(核心规则)', el('select', { 'data-kind': k, 'data-f': 'ko', onchange: (e) => { kc.koGuide = e.target.value; } }, [['auto', '자동 — 중국 쪽 모델(DeepSeek·Qwen·GLM·Kimi…)일 때 켬'], ['on', '켬'], ['off', '끔']].map(([v, t]) => el('option', { value: v, text: t, selected: kc.koGuide === v })))]),
            hint('번역투·조사·주어 반복·직역을 막는 규칙을 지침 맨 끝에 붙여요. 자동은 이 종류가 실제로 쓰는 연결의 이름·모델명을 보고 정해요(제목 줄에 지금 켜짐/꺼짐).'),
            el('label', {}, ['더할 지침 — 이 종류의 기본 지침 뒤에 붙어요(비우면 없음)', el('textarea', { 'data-kind': k, 'data-f': 'extra', rows: 4, value: kc.extra || '', placeholder: '예: 메시지는 더 짧게, 이모지는 아껴서', oninput: (e) => { kc.extra = e.target.value; } })]),
          );
          box.append(det);
        }
        box.append(hint('기본 지침 자체를 바꾸려면 아래 「지침」에서 고쳐 쓰세요. 위 칸들과 종류별 칸은 [설정 저장]을 눌러야 저장되고, 다음 생성부터 적용돼요.'), el('div', { class: 'cp-row', style: 'align-items:center;gap:8px;flex-wrap:wrap' }, [save, lastSaved()]));
        // 본편 프리셋 블록 고르기: 블록마다 종류별 체크(바로 저장)
        const picks = s.presetPicks || [];
        const savePicks = (list, msg) => dact(async () => { const r = await ask('saveSettings', { settings: { presetPicks: list.filter((x) => x.kinds.length) } }); D.settings = r.settings; D.kindState = r.kindState || D.kindState; if (D.ns) D.ns.presetPicks = r.settings.presetPicks; if (S.d) S.d.settings = D.settings; }, msg);
        const togglePick = (pr, b, kind, on) => {
          const list = picks.map((x) => ({ ...x, kinds: [...x.kinds] }));
          let x = list.find((q) => q.presetId === pr.id && q.blockId === b.id);
          if (!x) { x = { presetId: pr.id, blockId: b.id, name: b.name, presetName: pr.name, kinds: [] }; list.push(x); }
          x.kinds = on ? [...new Set([...x.kinds, kind])] : x.kinds.filter((q) => q !== kind);
          savePicks(list, `「${b.name}」 ${on ? '넣음' : '뺌'} — ${KINDS[kind].label}`);
        };
        box.append(el('h4', { text: '본편 프리셋에서 넣을 블록 — 종류별로 체크(누르면 바로 저장)' }), lastSaved());
        box.append(picks.length ? el('div', {}, picks.map((x) => el('div', { style: 'font-size:12px' }, [
          `· ${x.presetName} / ${x.name} (${x.kinds.map((q) => KINDS[q]?.label || q).join('·')}) `,
          el('button', { class: 'cp-dbtn', type: 'button', style: 'padding:0 6px', text: '빼기', disabled: D.busy, onclick: () => savePicks(picks.filter((q) => q !== x), `「${x.name}」 뺌`) }),
        ]))) : el('div', { style: 'opacity:.75;font-size:12px', text: '고른 블록 없음 — 커넥트폰 지침만 들어가요.' }));
        const pb = D.presetBlocks;
        box.append(!D.presets
          ? el('button', { class: 'cp-dbtn', type: 'button', text: '프리셋 목록 불러오기', onclick: () => dact(async () => { D.presets = (await ask('presets')).presets; }) })
          : el('select', { onchange: (e) => { const id = e.target.value; D.presetBlocks = null; if (id) dact(async () => { D.presetBlocks = await ask('presetBlocks', { presetId: id }); }); else drawer.render(); } }, [
            el('option', { value: '', text: '프리셋 고르기…' }), ...D.presets.map((x) => el('option', { value: x.id, selected: pb?.preset?.id === x.id, text: x.name })),
          ]));
        if (pb) {
          box.append(el('div', { class: 'cp-pblocks', style: 'max-height:360px;overflow:auto;border:1px solid #8884;border-radius:8px;padding:6px' }, pb.blocks.length ? pb.blocks.map((b) => {
            const x = picks.find((q) => q.presetId === pb.preset.id && q.blockId === b.id);
            const cb = (kind) => el('label', { style: 'flex-direction:row;display:inline-flex;align-items:center;gap:2px;margin-right:8px;white-space:nowrap' }, [el('input', { type: 'checkbox', 'data-block': b.id, 'data-kind': kind, checked: !!x?.kinds?.includes(kind), disabled: D.busy, onchange: (e) => togglePick(pb.preset, b, kind, e.target.checked) }), KINDS[kind].label]);
            return el('div', { style: 'padding:4px 0;border-bottom:1px solid #8883', title: b.preview }, [
              el('div', {}, [el('b', { text: b.name }), el('span', { style: 'opacity:.7', text: ` · ${b.size}자${b.enabled ? '' : ' · 본편에선 꺼짐'}` })]),
              el('div', {}, KIND_IDS.map(cb)),
              el('div', { style: 'font-size:11px;opacity:.7', text: b.preview.slice(0, 120) }),
            ]);
          }) : [el('div', { text: '넣을 수 있는 글 블록이 없어요.' })]));
        }
        box.append(el('div', { style: 'opacity:.75;font-size:11.5px', text: '고른 블록은 생성할 때마다 프리셋에서 다시 읽어요. {{user}}는 폰 주인, {{char}}는 그 생성의 인물들로 바뀌어요. 출력 형식 규칙과 부딪히면 커넥트폰 형식이 먼저예요. 권한 「presets」가 필요해요.' }));
      }
      // 지침(프롬프트): 영문 기본값을 고쳐 쓰기·되돌리기
      if (D.prompts) {
        const P = D.prompts;
        const keys = Object.keys(P.defaults);
        const key = keys.includes(D.pkey) ? D.pkey : keys[0];
        const changed = (k) => !!P.current[k];
        const cur = P.current[key] || P.defaults[key];
        box.append(el('h4', { text: '지침 (모든 채팅 공통) — 기본값은 영문' }));
        const pick = el('select', { onchange: (e) => { D.pkey = e.target.value; D.ptext = null; drawer.render(); } }, keys.map((k) => el('option', { value: k, text: `${kindOf(k) ? `[${KINDS[kindOf(k)].label}] ` : ''}${P.info[k]?.label || k}${changed(k) ? ' ✎ 고침' : ''}`, selected: k === key })));
        const ta = el('textarea', { rows: 16, style: 'font-family:ui-monospace,monospace;font-size:11.5px', value: D.ptext ?? cur, oninput: (e) => { D.ptext = e.target.value; } });
        const vars = Object.entries(P.info[key]?.vars || {});
        box.append(...[
          pick,
          vars.length ? el('div', { style: 'opacity:.75;font-size:11.5px', text: `자리: ${vars.map(([v, d]) => `{{${v}}} ${d}`).join(' · ')}. 그 자리만 있는 줄은 값이 비면 빠져요.` }) : null,
          ta,
          el('div', { style: 'opacity:.75;font-size:11.5px', text: '출력 형식 표시([글 -N], [댓글], DM 이름:, [세계] 같은 것)는 확장이 그대로 읽으니 바꾸지 마세요. 본편 기록(<connect>) 형식은 여기서 바뀌지 않아요.' }),
          el('div', { class: 'cp-row' }, [
            el('button', { class: 'cp-dbtn', type: 'button', text: '지침 저장', disabled: D.busy, onclick: () => dact(async () => { P.current = (await ask('savePrompt', { key, text: ta.value })).current; D.ptext = null; }, `지침 「${P.info[key]?.label || key}」 저장`) }),
            el('button', { class: 'cp-dbtn', type: 'button', text: '기본값으로', disabled: D.busy || (!changed(key) && D.ptext == null), onclick: async () => { if (await confirmBox(`「${P.info[key]?.label || key}」 지침을 기본값으로 되돌릴까요?`)) dact(async () => { P.current = (await ask('savePrompt', { key, text: '' })).current; D.ptext = null; }, `지침 「${P.info[key]?.label || key}」 기본값으로`); } }),
          ]),
        ].filter(Boolean));
      }
      // 다시 그려도 서랍 스크롤 자리를 지킨다(바깥 스크롤 칸)
      const sp = scrollParent(r);
      const top = sp ? sp.scrollTop : 0;
      if (D.saved) box.prepend(el('div', { class: `cp-dsaved${D.saved.bad ? ' cp-bad' : ''}`, text: D.saved.text }));
      r.replaceChildren(box);
      if (sp) sp.scrollTop = top;
    },
    flash(text, bad = false) {
      D.saved = { text: bad ? text : `✓ ${text}`, bad };
      clearTimeout(D.savedT);
      D.lastSave = { text: bad ? '' : `✓ ${text}`, at: new Date() };
      D.savedT = setTimeout(() => { D.saved = null; drawer.render(); }, 8000);
    },
  };
  const loadSettings = async () => {
    try { const r = await ask('settings'); D.settings = r.settings; D.connections = r.connections || []; D.kindState = r.kindState || null; D.ns = null; } catch {}
    try { D.prompts = await ask('prompts'); } catch {}
    drawer.render();
  };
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
    markOpen(false);
    try { removeStyle?.(); } catch {}
  };
}
