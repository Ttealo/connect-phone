// 빌드된 dist/frontend.js를 가짜 DOM(linkedom)에 띄우고, 실제 백엔드(src/backend.js)를 가짜 호스트로 이어서 눌러 본다.
// 실행: node test/dist-frontend.check.mjs  (scripts/build.js 먼저)
import { parseHTML } from '../../charge_P/node_modules/linkedom/esm/index.js';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';

const { window, document } = parseHTML('<html><body></body></html>');
const store = new Map();
Object.assign(globalThis, { window, document, confirm: () => true, localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)) } });
window.innerWidth = 1280; window.innerHeight = 900;

// ── 가짜 호스트 + 실제 백엔드 ──
const files = new Map();
files.set('user1|settings.json', { worldAuto: false }); // 세계관 보정 자동 생성은 끔(모델 답 순서가 바뀌지 않게)
const chats = { chat1: { id: 'chat1', character_id: 'cb', name: '콜백과의 밤', metadata: {} } };
const messages = { chat1: [{ id: 'u1', role: 'user', content: '접속' }, { id: 'a1', role: 'assistant', content: '어, 왔네.\n<connect>\n시간: 2026-03-14 23:40\n장소: 내 방\nDM 콜백: 늦었다\n상태 콜백: 방해금지 마감 중\n</connect>' }] };
let toFront = null;
let backMsg = null;
const asked = [];
const replies = ['[+1] 콜백: 늦었네\n[+0] 콜백: 판 다 식었다', '[+0] 콜백: 어서 와 망고'];
const api = {
  log: { info() {}, warn() {}, error() {} },
  userStorage: {
    exists: async (p, u) => files.has(`${u}|${p}`),
    getJson: async (p, o) => structuredClone(files.get(`${o.userId}|${p}`) ?? o.fallback),
    setJson: async (p, v, o) => { files.set(`${o.userId}|${p}`, structuredClone(v)); },
    delete: async (p, u) => { files.delete(`${u}|${p}`); },
    list: async () => [],
  },
  chats: { get: async (id) => chats[id] || null, getActive: async () => chats.chat1 },
  chat: { getMessages: async (id) => structuredClone(messages[id] || []) },
  characters: { get: async (id) => ({ cb: { id: 'cb', name: '콜백', description: 'GM', image_id: 'img1' } })[id] || null },
  personas: { get: async () => ({ id: 'p1', name: '하루' }), getActive: async () => ({ id: 'p1', name: '하루' }) },
  connections: { list: async () => [{ id: 'k1', name: '보조', model: 'flash' }, { id: 'k2', name: 'DeepSeek V4.1 Flash', model: 'deepseek-v4.1-flash' }] },
  presets: {
    list: async () => ({ data: [{ id: 'pre1', name: '본편 프리셋' }] }),
    get: async (id) => (id === 'pre1' ? { id: 'pre1', name: '본편 프리셋', prompt_order: [{ id: 'b1', name: '문체 블록', content: '자연스럽게' }, { id: 'mk', name: 'chatHistory', marker: true }] } : null),
  },
  generate: { quiet: async () => ({ content: replies.shift() ?? '(답 없음)' }), raw: async () => ({ content: '(답 없음)' }) },
  registerInterceptor: () => () => {},
  registerMessageContentProcessor: () => {},
  onFrontendMessage: (h) => { backMsg = h; return () => {}; },
  sendToFrontend: (m) => setTimeout(() => toFront?.(m), 0),
  on: () => () => {},
};
const { start } = await import(pathToFileURL(resolve('src/backend.js')).href);
start(api);

// ── 가짜 프런트 ctx ──
let floatRoot = null;
let actionClick = null;
const tabRoot = document.createElement('div');
document.body.append(tabRoot);
const ctx = {
  onBackendMessage: (h) => { toFront = h; return () => {}; },
  sendToBackend: (p) => { asked.push(p.type); return backMsg(p, 'user1', 'fs1'); },
  getActiveChat: () => ({ chatId: 'chat1', characterId: 'cb' }),
  events: { on: () => () => {} },
  ui: {
    createFloatWidget: () => { floatRoot = document.createElement('div'); document.body.append(floatRoot); let v = false; return { root: floatRoot, setVisible: (x) => { v = x; }, isVisible: () => v, destroy() {} }; },
    registerDrawerTab: () => ({ root: tabRoot, setBadge() {}, onActivate: () => () => {}, destroy() {} }),
    registerInputBarAction: () => ({ onClick: (h) => { actionClick = h; return () => {}; }, destroy() {} }),
    showConfirm: async () => ({ confirmed: true }),
  },
};
const { setup } = await import(pathToFileURL(resolve('dist/frontend.js')).href);
const teardown = setup(ctx);
const wait = (ms = 30) => new Promise((r) => setTimeout(r, ms));
const root = () => floatRoot.querySelector('.cp-root');
const text = () => root().textContent;
const click = (sel, label) => {
  const list = [...root().querySelectorAll(sel)].filter((b) => (label ? (b.textContent || '').includes(label) || b.getAttribute('title') === label : true));
  assert.ok(list.length, `없음: ${sel} ${label || ''}`);
  list[0].dispatchEvent(new window.Event('click', { bubbles: true }));
};
let n = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); n++; console.log(`✔ ${msg}`); };

actionClick();
await wait(60);
ok(/이 채팅에 폰을 연결할까요/.test(text()), '연결 전 안내');
click('button', '연결하기');
await wait(80);
ok(/23:40/.test(text()) && /메신저/.test(text()) && /내 방/.test(text()), '홈: 이야기 시각·장소·앱');
ok(root().querySelector('.cp-badge')?.textContent === '1', '홈: 본편에서 온 DM 1통 안 읽음 표시');
click('.cp-app', '메신저');
await wait(30);
ok(/다이렉트 메시지/.test(text()) && /콜백/.test(text()) && /늦었다/.test(text()), '메신저: DM 목록에 콜백·마지막 메시지');
click('.cp-item', '콜백');
await wait(40);
ok(/늦었다/.test(text()) && /본편/.test(text()) && /방해금지|마감 중/.test(text()), '대화: 본편 메시지·태그·상대 상태');
const ta = root().querySelector('.cp-comp textarea');
ta.value = '미안 밥 먹느라';
ta.dispatchEvent(new window.Event('input'));
click('.cp-send');
await wait(60);
ok(/미안 밥 먹느라/.test(text()), '보내기: 내 메시지 표시');
ok(root().querySelector('.cp-comp textarea') === ta, '보낸 뒤에도 입력칸이 그대로(다시 그리지 않음)');
ok(/입력 중/.test(text()), '답장 기다리는 동안 입력 중 표시');
await wait(2800); // 답장 예약 2.5초
await wait(150);
ok(/판 다 식었다/.test(text()), '답장 도착');
ok(/23:42/.test(root().querySelector('.cp-bar').textContent), '상태 줄 시각: 23:40 +1(보냄) +1(답장)');
// 시계
click('.cp-homebar button', '홈');
await wait(20);
click('.cp-app', '시계');
await wait(20);
ok(/폰에서 2분 흘렀어요/.test(text()), '시계: 마지막 장면 뒤 흐른 시간');
click('.cp-chip', '+1시간');
await wait(60);
ok(/00:42/.test(text()), '시간 굴리기 +1시간 → 다음 날 00:42');
// 나
click('.cp-homebar button', '홈'); await wait(20);
click('.cp-app', '나'); await wait(20);
const nick = [...root().querySelectorAll('.cp-f')].find((l) => l.textContent.startsWith('닉네임')).querySelector('input');
nick.value = '하루하루'; nick.dispatchEvent(new window.Event('input'));
click('.cp-btn', '저장'); await wait(60);
ok(/하루하루/.test(text()), '나: 닉네임 저장');
// 서버 만들기 → 채널 → 보내기
click('.cp-homebar button', '홈'); await wait(20);
click('.cp-app', '메신저'); await wait(20);
click('.cp-sv', '서버 만들기'); await wait(20);
const nameIn = [...root().querySelectorAll('.cp-f')].find((l) => l.textContent.startsWith('서버 이름')).querySelector('input');
nameIn.value = '새벽 세 시 길드'; nameIn.dispatchEvent(new window.Event('input'));
const newM = [...root().querySelectorAll('.cp-f')].find((l) => l.textContent.startsWith('새 멤버')).querySelector('input');
newM.value = '망고'; newM.dispatchEvent(new window.Event('input'));
click('.cp-btn', '저장'); await wait(60);
ok(/새벽 세 시 길드/.test(text()) && /# ?잡담|잡담/.test(text()) && /수다방/.test(text()) && /멤버 — 2/.test(text()), '서버: 채널·음성 채널·멤버');
click('.cp-item', '잡담'); await wait(40);
const ta2 = root().querySelector('.cp-comp textarea');
ta2.value = '다들 있어?'; ta2.dispatchEvent(new window.Event('input'));
click('.cp-send'); await wait(2900); await wait(150);
ok(/어서 와 망고/.test(text()), '채널: 여러 명 채널 답장');
// 서랍 탭
ok(/연결됨/.test(tabRoot.textContent) && /설정 \(모든 채팅 공통\)/.test(tabRoot.textContent), '서랍: 연결 상태·설정');
const pv = [...tabRoot.querySelectorAll('button')].find((b) => b.textContent === '지금 보기');
pv.dispatchEvent(new window.Event('click')); await wait(300);
ok(/<connect_phone>/.test(tabRoot.textContent) && /새벽 세 시 길드 #잡담/.test(tabRoot.textContent), '서랍: 본편에 넣는 글 보기');
// 설정(테마)
click('.cp-homebar button', '홈'); await wait(20);
click('.cp-app', '설정'); await wait(20);
ok(/폰 꾸미기/.test(text()) && /글로시/.test(text()) && /라벤더/.test(text()), '설정: 스타일·색 테마');
click('.cp-chip', '카툰'); await wait(60);
ok(root().classList.contains('cp-sty-cartoon'), '설정: 카툰 스타일 적용');
click('.cp-sw', '체리'); await wait(60);
ok(root().style.getPropertyValue('--acc') === '#e5466e', '설정: 색 테마(체리) 강조색 적용');
// SNS
replies.push('[글 -20] 콜백: 판 정리 끝\n[사진] 주사위 더미\n[좋아요] 5\n[댓글] 콜백: (혼잣말)', '[좋아요] 3\n[댓글] 콜백: 자라');
click('.cp-homebar button', '홈'); await wait(20);
click('.cp-app', 'SNS'); await wait(30);
ok(/피드가 비었어요/.test(text()), 'SNS: 빈 피드 안내');
click('.cp-sh button', '새 글 불러오기'); await wait(700);
ok(/판 정리 끝/.test(text()) && /주사위 더미/.test(text()) && /20분 전/.test(text()), 'SNS: 새로고침 → 글·사진·시간');
click('.cp-fab'); await wait(20);
const sta = root().querySelector('.cp-feed textarea');
sta.value = '오늘도 밤샘'; sta.dispatchEvent(new window.Event('input'));
click('.cp-btn', '올리기'); await wait(700);
ok(/오늘도 밤샘/.test(text()) && /자라/.test(text()), 'SNS: 내 글 올리고 댓글 반응');
// SNS 설정
click('.cp-homebar button', '홈'); await wait(20);
click('.cp-app', 'SNS'); await wait(30);
click('.cp-sh button', 'SNS 설정'); await wait(30);
ok(/분위기·세계/.test(text()) && /군중/.test(text()) && /자동 갱신/.test(text()) && /피드에 나오는 사람/.test(text()), 'SNS 설정: 세계·군중·자동 갱신·사람');
// 사람: 조연 추가
click('.cp-homebar button', '홈'); await wait(20);
click('.cp-app', '사람'); await wait(20);
ok(/주연 — 채팅 캐릭터/.test(text()) && /주연 · 자주/.test(text()), '사람: 주연 표시·활동량');
click('.cp-btn', '조연·NPC 추가'); await wait(20);
const pn = [...root().querySelectorAll('.cp-f')].find((l) => l.textContent.startsWith('이름')).querySelector('input');
pn.value = '편의점 사장'; pn.dispatchEvent(new window.Event('input'));
click('.cp-chip', '드물게');
click('.cp-btn', '저장'); await wait(80);
ok(/편의점 사장/.test(text()) && /조연 · 드물게/.test(text()), '사람: 조연 추가(활동 드물게)');
// 사람: 카드 있는 인물을 조연으로(0.10.0) — 카드를 짧게 넣음
click('.cp-link', '고치기'); await wait(20);
ok([...root().querySelectorAll('.cp-role .cp-chip')].map((b) => b.textContent).join('|') === '자동(주연)|주연|조연' && root().querySelector('.cp-role .cp-chip.cp-on')?.textContent === '자동(주연)', '사람: 주연/조연 칩(자동)');
[...root().querySelectorAll('.cp-role .cp-chip')].find((b) => b.textContent === '조연').dispatchEvent(new window.Event('click', { bubbles: true }));
click('.cp-btn', '저장'); await wait(80);
ok(files.get('user1|chats/chat1.json').people['c:cb'].role === 'npc' && /콜백[^]*조연 · 자주/.test(text()), '사람: 카드 인물을 조연으로 저장·표시');
click('.cp-link', '고치기'); await wait(20);
[...root().querySelectorAll('.cp-role .cp-chip')].find((b) => b.textContent.startsWith('자동')).dispatchEvent(new window.Event('click', { bubbles: true }));
click('.cp-btn', '저장'); await wait(80);
ok(files.get('user1|chats/chat1.json').people['c:cb'].role === '' && /주연 · 자주/.test(text()), '사람: 자동으로 되돌리기');
// 설정: 선톡
click('.cp-homebar button', '홈'); await wait(20);
click('.cp-app', '설정'); await wait(20);
ok(/선톡/.test(text()) && /30분/.test(text()) && /지금 누가 연락할지 보기/.test(text()), '설정: 선톡 빈도·간격');
// 커뮤니티
replies.push('[글 -15] 군중 (익명): 새벽에 라면 먹는 사람\n손\n[추천] 3\n[댓글] 군중 (익명): 손', '[추천] 2\n[댓글] 군중 (익명): 나도 그럼');
click('.cp-homebar button', '홈'); await wait(20);
click('.cp-app', '커뮤니티'); await wait(30);
ok(/게시판이 없어요/.test(text()), '커뮤니티: 빈 목록 안내');
click('.cp-btn', '게시판 만들기'); await wait(20);
click('.cp-chip', '익명'); await wait(10);
ok([...root().querySelectorAll('.cp-f')].find((l) => l.textContent.startsWith('게시판 이름')).querySelector('input').value === '익명 게시판', '커뮤니티: 빠르게 만들기(익명)');
click('.cp-btn', '저장'); await wait(80);
ok(/아직 글이 없어요/.test(text()) && /익명/.test(root().querySelector('.cp-sh').textContent), '커뮤니티: 게시판 열림·익명 표시');
click('.cp-homebar button', '홈'); await wait(20);
click('.cp-app', '커뮤니티'); await wait(30);
if (!root().querySelector('.cp-brd')) { click('.cp-sh button', '뒤로'); await wait(20); }
ok([...root().querySelectorAll('.cp-sh button')].some((b) => b.getAttribute('title') === '전체 새 글 불러오기'), '커뮤니티: 전체 갱신 버튼');
click('.cp-sh button', '자동 갱신 설정'); await wait(30);
ok(/한꺼번에/.test(text()) && /게시판마다/.test(text()) && root().querySelectorAll('.cp-asel').length === 1, '커뮤니티: 자동 갱신 한 화면');
click('.cp-btn', '모두 끄기'); await wait(80);
ok(root().querySelector('.cp-asel').value === 'off' && /켜진 게시판 0개/.test(text()), '커뮤니티: 모두 끄기');
click('.cp-btn', '모두 공통으로 켜기'); await wait(80);
ok(root().querySelector('.cp-asel').value === '0' && /켜진 게시판 1개/.test(text()), '커뮤니티: 모두 공통으로 켜기');
click('.cp-sh button', '뒤로'); await wait(20);
click('.cp-brd', '익명 게시판'); await wait(30);
click('.cp-sh button', '새 글 불러오기'); await wait(700);
ok(/새벽에 라면 먹는 사람/.test(text()) && /\[1\]/.test(text()) && /추천 3/.test(text()), '커뮤니티: 새 글·댓글 수·추천');
click('.cp-q'); await wait(30);
ok(/손/.test(text()) && /추천 3/.test(root().querySelector('.cp-upbtn').textContent), '커뮤니티: 글 보기');
click('.cp-homebar button', '뒤로'); await wait(20);
click('.cp-fab'); await wait(20);
const cti = root().querySelector('.cp-feed input');
cti.value = '잠이 안 옴'; cti.dispatchEvent(new window.Event('input'));
click('.cp-btn', '등록'); await wait(700);
ok(/잠이 안 옴/.test(text()) && /나도 그럼/.test(text()), '커뮤니티: 내 글 등록·댓글 반응');
// 웹
replies.push('[뉴스 -20] 한빛일보: 폭설 예보 | 출근길 주의', '[결과] 콜백 - 인디 개발자 | indiedb.kr | 1인 개발 게임\n[결과] 마감 버티는 법 | blog.kr | 커피', '[페이지] 콜백 - 인디 개발자 | indiedb.kr\n## 소개\n1인 개발자.\n- 대표작: 새벽 세 시\n[사진: 작업실]\n| 구분 | 비고 |\n|---|---|\n| **콜백** | *인디* |');
click('.cp-homebar button', '홈'); await wait(20);
click('.cp-app', '웹'); await wait(30);
ok(/뉴스 불러오기/.test(text()) && root().querySelector('.cp-wbar input'), '웹: 포털·검색창');
ok(!root().classList.contains('cp-h'), '웹: 홈 바탕화면 모양이 아님');
click('.cp-btn', '뉴스 불러오기'); await wait(700);
ok(/폭설 예보/.test(text()) && /한빛일보/.test(text()), '웹: 뉴스 불러옴');
const wi = root().querySelector('.cp-wbar input');
wi.value = '콜백'; click('.cp-wgo'); await wait(700);
ok(/"콜백"/.test(text()) && /indiedb\.kr/.test(text()) && /마감 버티는 법/.test(text()), '웹: 검색 결과');
click('.cp-wr', '콜백 - 인디 개발자'); await wait(700);
ok(root().querySelector('.cp-wbody h4')?.textContent === '소개' && root().querySelector('.cp-wli') && /🖼 작업실/.test(text()), '웹: 페이지 본문(소제목·목록·사진)');
ok(root().querySelectorAll('.cp-wtab .cp-wtr').length === 2 && !/\*|\|---/.test(root().querySelector('.cp-wbody').textContent), '웹: 표·강조 표시');
click('.cp-sh button', '즐겨찾기'); await wait(60);
ok(root().querySelector('.cp-wstar.cp-on'), '웹: 즐겨찾기');
click('.cp-homebar button', '뒤로'); await wait(20);
click('.cp-homebar button', '뒤로'); await wait(20);
ok(/뉴스/.test(text()) && root().querySelector('.cp-wchip')?.textContent === '콜백', '웹: 뒤로 → 포털, 최근 검색');
click('.cp-sh button', '방문 기록'); await wait(30);
ok(/🔍 콜백/.test(text()) && /콜백 - 인디 개발자/.test(text()), '웹: 방문 기록');
// 알림
click('.cp-homebar button', '홈'); await wait(20);
ok(Number(root().querySelector('.cp-bell .cp-nbadge')?.textContent) > 0, '홈: 알림 종에 안 읽은 수');
click('.cp-bell'); await wait(30);
ok(/알림/.test(root().querySelector('.cp-lh').textContent) && /뉴스/.test(text()) && /커뮤니티|익명 게시판/.test(text()) && /콜백/.test(text()), '알림: 답장·SNS·게시판·뉴스가 모임');
await wait(10);
click('.cp-homebar button', '홈'); await wait(20);
ok(!root().querySelector('.cp-bell .cp-nbadge'), '알림: 보고 나면 안 읽은 수 사라짐');
click('.cp-bell'); await wait(20);
[...root().querySelectorAll('.cp-item')].filter((b) => b.querySelector('b')?.textContent === '콜백').at(-1).dispatchEvent(new window.Event('click', { bubbles: true })); await wait(40);
ok(S_chat(), '알림: 누르면 그 대화방으로');
function S_chat() { return !!root().querySelector('.cp-chat') && /콜백/.test(root().querySelector('.cp-ch').textContent); }
// 프로필 사진: 채팅 캐릭터는 Lumiverse 아바타
ok(root().querySelector('.cp-ch .cp-avi')?.getAttribute('src') === '/api/v1/characters/cb/avatar?size=sm', '사진: 캐릭터 아바타 주소');
// 반응
click('.cp-ln', '판 다 식었다'); await wait(20);
ok(root().querySelector('.cp-mact'), '메시지 누르면 반응·답글·고정 메뉴');
click('.cp-mact button', '👍'); await wait(60);
ok(/👍1/.test(root().querySelector('.cp-rx')?.textContent || '') && root().querySelector('.cp-rx.cp-on'), '반응: 내 👍 표시');
// 고정
click('.cp-ln', '판 다 식었다'); await wait(20);
click('.cp-mact button', '📌 고정'); await wait(60);
ok(root().querySelector('.cp-pinmark') && [...root().querySelectorAll('.cp-ch button')].some((b) => b.textContent === '📌1'), '고정: 표시·머리 버튼');
click('.cp-ch button', '고정된 메시지'); await wait(20);
ok(/고정된 메시지 — 1/.test(text()) && /판 다 식었다/.test(root().querySelector('.cp-members').textContent), '고정: 목록');
click('.cp-members .cp-ib'); await wait(20);
// 답글
click('.cp-ln', '늦었네'); await wait(20);
click('.cp-mact button', '답글'); await wait(20);
ok(/콜백에게 답글: 늦었네/.test(root().querySelector('.cp-rbar').textContent), '답글: 입력칸 위 표시');
// 멘션
const ta3 = root().querySelector('.cp-comp textarea');
ta3.value = '@콜'; ta3.dispatchEvent(new window.Event('input')); await wait(10);
ok(root().querySelector('.cp-sug .cp-item')?.textContent.includes('콜백'), '멘션: @ 치면 사람 고르기');
click('.cp-sug .cp-item'); await wait(10);
ok(ta3.value === '@콜백 ', '멘션: 고르면 이름 들어감');
ta3.value += '그건 미안'; ta3.dispatchEvent(new window.Event('input'));
click('.cp-send'); await wait(80);
ok(/↪ 콜백/.test(root().querySelector('.cp-quote')?.textContent || '') && root().querySelector('.cp-mention')?.textContent === '@콜백', '답글·멘션: 인용과 강조로 표시');
ok(!root().querySelector('.cp-rbar').textContent, '답글: 보낸 뒤 표시 사라짐');
// 나: 사진·배너
click('.cp-homebar button', '홈'); await wait(20);
click('.cp-app', '나'); await wait(20);
ok(/프로필 사진/.test(text()) && /그림 올리기/.test(text()) && /배너 색/.test(text()), '나: 프로필 사진·배너 색');
const urlIn = [...root().querySelectorAll('.cp-f')].find((l) => l.textContent.startsWith('프로필 사진')).querySelector('input');
urlIn.value = 'https://img.test/me.png'; urlIn.dispatchEvent(new window.Event('input'));
click('.cp-btn', '저장'); await wait(60);
ok(root().querySelector('.cp-meav .cp-avi')?.getAttribute('src') === 'https://img.test/me.png', '나: 사진 저장·표시');
// 설정: 본편 기록
click('.cp-homebar button', '홈'); await wait(20);
click('.cp-app', '설정'); await wait(20);
ok(/본편 화면에 폰 기록/.test(text()) && [...root().querySelectorAll('.cp-chip.cp-on')].some((b) => b.textContent === '웹·뉴스'), '설정: 본편 기록 켜짐·종류');
click('.cp-chip', '웹·뉴스'); await wait(60);
ok(![...root().querySelectorAll('.cp-chip.cp-on')].some((b) => b.textContent === '웹·뉴스'), '설정: 기록 종류 끄기');
ok(root().querySelector('.cp-toast')?.textContent === '✓ 본편 화면에 폰 기록: 웹·뉴스', '설정: 바꾸면 무엇이 바뀌었는지 알림');
ok([...root().querySelectorAll('b')].find((b) => b.textContent.startsWith('본편 화면에 폰 기록'))?.querySelector('.cp-savedmark')?.textContent === '✓ 저장됨 · 웹·뉴스', '설정: 바꾼 자리 옆에 저장됨 표시가 남음');
// 설정: 본편 기억·폰 흐름
ok(/본편 기억\(폰 안 생성에 쓰는 세계·줄거리\)/.test(text()) && [...root().querySelectorAll('.cp-chip.cp-on')].some((b) => b.textContent === '10메시지') && /폰 흐름\(본편에 들어가는 줄거리\)/.test(text()), '설정: 본편 기억 주기·폰 흐름');
click('.cp-chip', '20메시지'); await wait(60);
ok([...root().querySelectorAll('.cp-chip.cp-on')].some((b) => b.textContent === '20메시지'), '설정: 본편 기억 주기 바꾸기');
// 서랍: 본편 기억·폰 흐름 칸
ok(/본편 기억 — 폰 안 생성/.test(tabRoot.textContent) && /폰 흐름 \(0줄\)/.test(tabRoot.textContent) && tabRoot.querySelectorAll('textarea:not([data-f])').length === 7, '서랍: 본편 기억·폰 흐름 고치기 칸');
ok(/세계관 보정 — 이 세계에서 폰·메신저/.test(tabRoot.textContent) && [...tabRoot.querySelectorAll('button')].some((b) => b.textContent === '다시 만들기') && [...tabRoot.querySelectorAll('button')].some((b) => b.textContent === '현대로(끄기)'), '서랍: 세계관 보정 칸·다시 만들기·현대로');
ok(/맞춤 지침·게시판 — /.test(tabRoot.textContent) && [...tabRoot.querySelectorAll('button')].filter((b) => b.textContent === '다시 만들기').length === 2, '서랍: 맞춤 지침·게시판 칸·다시 만들기');
// 폰을 끄면(본편으로) 정리 전 소식을 한 번 정리
asked.length = 0;
actionClick(); await wait(60);
ok(asked.includes('recap'), '폰 끄기: 폰 흐름 정리 요청');
asked.length = 0;
actionClick(); await wait(60);
ok(!asked.includes('recap'), '폰 켜기: 정리 요청 없음');
// 서랍: 지침 고쳐 쓰기·되돌리기
await wait(60);
const dsel = () => [...tabRoot.querySelectorAll('select')].find((x) => [...x.options].some((o) => o.value === 'reply'));
ok(dsel() && dsel().options.length === 17 && /You play the people inside a phone messenger/.test([...tabRoot.querySelectorAll('textarea')].at(-1).value), '서랍: 지침 목록·영문 기본값');
const dsel2 = dsel(); for (const o of dsel2.options) { if (o.selected) o.removeAttribute('selected'); if (o.value === 'flow') o.setAttribute('selected', ''); } dsel2.dispatchEvent(new window.Event('change'));
await wait(30);
let pta = [...tabRoot.querySelectorAll('textarea')].at(-1);
ok(/You turn what happened inside a phone into story flow/.test(pta.value) && /\{\{owner\}\} 폰 주인/.test(tabRoot.textContent), '서랍: 지침 바꿔 보기·자리 설명');
pta.value = 'My flow rule for {{owner}}'; pta.dispatchEvent(new window.Event('input'));
[...tabRoot.querySelectorAll('button')].find((b) => b.textContent === '지침 저장').dispatchEvent(new window.Event('click', { bubbles: true }));
await wait(80);
ok([...dsel().options].find((o) => o.value === 'flow').textContent.endsWith('✎ 고침') && [...tabRoot.querySelectorAll('textarea')].at(-1).value === 'My flow rule for {{owner}}', '서랍: 지침 저장·고침 표시');
[...tabRoot.querySelectorAll('button')].find((b) => b.textContent === '기본값으로').dispatchEvent(new window.Event('click', { bubbles: true }));
await wait(80);
ok(!/✎/.test([...dsel().options].find((o) => o.value === 'flow').textContent) && /story flow/.test([...tabRoot.querySelectorAll('textarea')].at(-1).value), '서랍: 기본값으로 되돌리기');
// 서랍: 종류별 설정(0.10.0)
const kdet = () => [...tabRoot.querySelectorAll('details')];
ok(kdet().length === 5 && kdet().map((d) => d.querySelector('summary').textContent.split(' — ')[0]).join('|') === '메신저|SNS|커뮤니티|웹|정리', '서랍: 종류 5개(메신저·SNS·커뮤니티·웹·정리)');
ok(/본편 연결 \(기본\) · 한국어 자연화 꺼짐/.test(kdet()[0].querySelector('summary').textContent), '서랍: 연결 없으면 본편 연결·자동은 꺼짐');
const kf = (kind, f) => tabRoot.querySelector(`[data-kind="${kind}"][data-f="${f}"]`);
const pickOpt = (sel, v) => { for (const o of sel.options) { if (o.selected) o.removeAttribute('selected'); if (o.value === v) o.setAttribute('selected', ''); } sel.dispatchEvent(new window.Event('change')); };
pickOpt(kf('msg', 'conn'), 'k2');
pickOpt(kf('sns', 'conn'), 'k1');
pickOpt(kf('web', 'ko'), 'on');
kf('msg', 'extra').value = '메시지는 더 짧게'; kf('msg', 'extra').dispatchEvent(new window.Event('input'));
const bud = [...tabRoot.querySelectorAll('label')].find((l) => l.textContent.startsWith('조연 카드 분량')).querySelector('input');
bud.value = '1200'; bud.dispatchEvent(new window.Event('input'));
[...tabRoot.querySelectorAll('button')].find((b) => b.textContent === '설정 저장').dispatchEvent(new window.Event('click', { bubbles: true }));
await wait(80);
let st = files.get('user1|settings.json');
ok(/✓ 설정 저장 — 다음 생성부터 적용/.test(tabRoot.querySelector('.cp-dsaved')?.textContent || ''), '서랍: 저장하면 위에 저장 표시');
ok(/✓ 설정 저장 — 다음 생성부터 적용 · \d\d:\d\d:\d\d/.test(tabRoot.querySelector('.cp-dlast')?.textContent || ''), '서랍: 저장 버튼 옆에 마지막 저장 시각');
ok(st.kinds.msg.connectionId === 'k2' && st.kinds.msg.extra === '메시지는 더 짧게' && st.kinds.sns.connectionId === 'k1' && st.kinds.web.koGuide === 'on' && st.kinds.comm.connectionId === '' && st.subBudget === 1200 && st.mainBudget === 8000, '서랍: 종류별 연결·지침·분량 저장');
ok(/DeepSeek V4\.1 Flash · deepseek-v4\.1-flash · 한국어 자연화 켜짐/.test(kdet()[0].querySelector('summary').textContent) && /보조 · flash · 한국어 자연화 꺼짐/.test(kdet()[1].querySelector('summary').textContent) && /웹 — 본편 연결 \(기본\) · 한국어 자연화 켜짐/.test(kdet()[3].querySelector('summary').textContent), '서랍: 저장 뒤 종류별 실제 상태(자동=DeepSeek면 켜짐)');
// 서랍: 본편 프리셋 블록 고르기
[...tabRoot.querySelectorAll('button')].find((b) => b.textContent === '프리셋 목록 불러오기').dispatchEvent(new window.Event('click', { bubbles: true }));
await wait(60);
const psel = [...tabRoot.querySelectorAll('select')].find((x) => [...x.options].some((o) => o.value === 'pre1'));
pickOpt(psel, 'pre1'); await wait(60);
const cbx = (kind) => tabRoot.querySelector(`input[data-block="b1"][data-kind="${kind}"]`);
ok(cbx('msg') && !tabRoot.querySelector('input[data-block="mk"]') && tabRoot.querySelectorAll('.cp-pblocks input[type="checkbox"]').length === 5, '서랍: 프리셋 블록(표시자 빼고)·종류별 체크 5개');
cbx('msg').checked = true; cbx('msg').dispatchEvent(new window.Event('change')); await wait(60);
cbx('sns').checked = true; cbx('sns').dispatchEvent(new window.Event('change')); await wait(60);
st = files.get('user1|settings.json');
ok(st.presetPicks.length === 1 && st.presetPicks[0].kinds.join() === 'msg,sns' && st.kinds.msg.connectionId === 'k2' && /본편 프리셋 \/ 문체 블록 \(메신저·SNS\)/.test(tabRoot.textContent), '서랍: 블록 체크 저장(다른 설정 유지)');
cbx('msg').checked = false; cbx('msg').dispatchEvent(new window.Event('change')); await wait(60);
ok(/「문체 블록」 뺌 — 메신저/.test(tabRoot.querySelector('.cp-dsaved')?.textContent || ''), '서랍: 블록 체크 바꾸면 표시');
ok(files.get('user1|settings.json').presetPicks[0].kinds.join() === 'sns' && cbx('sns').hasAttribute('checked') && !cbx('msg').hasAttribute('checked'), '서랍: 블록 체크 빼기');
// 지침 목록: 종류 표시와 말투 지침
ok([...dsel().options].find((o) => o.value === 'reply').textContent.startsWith('[메신저] ') && [...dsel().options].find((o) => o.value === 'story').textContent.startsWith('[정리] ') && [...dsel().options].some((o) => o.value === 'voice'), '서랍: 지침 목록에 종류·말투 지침');
teardown?.();
console.log(`화면 점검 ${n}개 통과`);
