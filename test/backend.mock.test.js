// 가짜 호스트로 백엔드 흐름 확인(실제 Lumiverse·모델 호출 없음). 실행: node --test test/backend.mock.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { start } from '../src/backend.js';

function fakeHost({ replies = [], worldAuto = false } = {}) {
  const files = new Map();
  // 세계관 보정 자동 생성은 기존 시험의 모델 호출 수를 바꾸므로 기본은 끈다(따로 시험)
  if (!worldAuto) files.set('user1|settings.json', { worldAuto: false });
  const handlers = {};
  const sent = [];
  const calls = [];
  const edits = [];
  const chats = {
    chat1: { id: 'chat1', character_id: 'cb', name: '콜백과의 밤', metadata: {} },
    group1: { id: 'group1', character_id: 'cb', name: '새벽 세 시 길드', metadata: { character_ids: ['cb', 'mg'] } },
  };
  const messages = {
    chat1: [
      { id: 'u1', role: 'user', name: '하루', content: '접속' },
      { id: 'a1', role: 'assistant', name: '콜백', content: '어, 왔네.\n<connect>\n시간: 2026-03-14 23:40\n장소: 내 방\nDM 콜백: 늦었다\n</connect>' },
    ],
    group1: [],
  };
  const chars = { cb: { id: 'cb', name: '콜백', description: '디스코드 TRPG GM. 츤데레.', personality: '반말' }, mg: { id: 'mg', name: '망고', description: '고양이 키우는 플레이어' } };
  let persona = { id: 'p1', name: '하루', description: '대학생' };
  const replyQueue = [...replies];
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
    chat: {
      getMessages: async (id) => structuredClone(messages[id] || []),
      updateMessage: async (id, mid, patch) => { const m = (messages[id] || []).find((x) => x.id === mid); if (!m) throw new Error('없음'); if (typeof patch.content === 'string') m.content = patch.content; edits.push({ id, mid, patch }); },
    },
    characters: { get: async (id) => chars[id] || null },
    personas: { get: async (id) => (id === persona.id ? persona : null), getActive: async () => persona },
    connections: { list: async () => [] },
    generate: {
      quiet: async (req) => { calls.push(req); const x = replyQueue.shift(); return x && typeof x === 'object' ? x : { content: x ?? '(답 없음)' }; },
      raw: async (req) => { calls.push(req); const x = replyQueue.shift(); return x && typeof x === 'object' ? x : { content: x ?? '(답 없음)' }; },
    },
    registerInterceptor: (h) => { handlers.intercept = h; return () => {}; },
    registerMessageContentProcessor: (h) => { handlers.process = h; },
    onFrontendMessage: (h) => { handlers.msg = h; return () => {}; },
    sendToFrontend: (m, u) => sent.push({ m, u }),
    on: (ev, fn) => { (handlers.on ||= {})[ev] = fn; return () => {}; },
  };
  let rq = 0;
  const ask = async (type, extra = {}) => {
    const requestId = `r${++rq}`;
    await handlers.msg({ requestId, type, ...extra }, 'user1');
    const r = sent.find((s) => s.m.requestId === requestId)?.m;
    if (!r?.ok) throw new Error(r?.error || '응답 없음');
    return r;
  };
  const idle = async () => { for (let i = 0; i < 50; i++) { await new Promise((r) => setTimeout(r, 5)); if (sent.some((s) => s.m.type === 'changed') && !(sent.at(-1)?.m.type === 'changed' && false)) {} } };
  return { api, handlers, sent, calls, edits, files, messages, chats, ask, idle, setPersona: (p) => { persona = p; } };
}

test('연결 → DM → 답장 → 시간 → 본편 주입 → 블록 숨김', async () => {
  const h = fakeHost({ replies: ['[+2] 콜백: 늦었네 진짜\n[+0] 콜백: 판 다 식었다'] });
  start(h.api);
  let s = await h.ask('state', { chatId: 'chat1' });
  assert.equal(s.connected, false);
  s = await h.ask('state', { chatId: 'chat1', create: true });
  assert.equal(s.connected, true);
  assert.equal(s.me.nick, '하루');
  assert.equal(s.people['c:cb'].name, '콜백');
  assert.equal(s.clock.full, '2026-03-14 23:40');
  assert.equal(s.threads['dm:c:cb'][0].text, '늦었다'); // 본편에서 온 DM
  // 보내기: 1분 흐름
  s = await h.ask('send', { chatId: 'chat1', thread: 'dm:c:cb', text: '미안 밥 먹느라' });
  assert.equal(s.clock.full, '2026-03-14 23:41');
  // 답장(기다리지 않고 시작) → 끝날 때까지 대기
  await h.ask('reply', { chatId: 'chat1', thread: 'dm:c:cb' });
  for (let i = 0; i < 100 && !h.files.get('user1|chats/chat1.json')?.msgs?.some((m) => m.from === 'c:cb'); i++) await new Promise((r) => setTimeout(r, 5));
  s = await h.ask('state', { chatId: 'chat1' });
  assert.deepEqual(s.threads['dm:c:cb'].map((m) => m.text), ['늦었다', '미안 밥 먹느라', '늦었네 진짜', '판 다 식었다']);
  assert.equal(s.clock.full, '2026-03-14 23:43');
  assert.equal(s.clock.since, 3);
  // 답장 요청에 카드·본편·대화 기록이 들어감
  const req = h.calls[0].messages.map((m) => m.content).join('\n');
  assert.match(req, /디스코드 TRPG GM/);
  assert.match(req, /하루: 미안 밥 먹느라/);
  assert.doesNotMatch(req, /<connect>/); // 본편 블록은 지우고 보냄
  // 본편 주입
  const out = await h.handlers.intercept([{ role: 'user', content: 'x', __isChatHistory: true, sourceMessageId: 'a1' }], { chatId: 'chat1', userId: 'user1', generationType: 'normal', personaId: 'p1' });
  const inj = out.at(-1).content;
  assert.match(inj, /Now: 2026-03-14 23:43/);
  assert.match(inj, /3분 passed on the phone since the last scene/);
  assert.match(inj, /23:43 콜백: 판 다 식었다/);
  assert.match(inj, /known to: 나, 콜백/);
  // 다음 본편 응답이 새 시각을 적으면 그게 기준
  h.messages.chat1.push({ id: 'u2', role: 'user', content: '들어감' }, { id: 'a2', role: 'assistant', content: '본문\n<connect>\n시간: 23:55\n</connect>' });
  s = await h.ask('state', { chatId: 'chat1' });
  assert.equal(s.clock.full, '2026-03-14 23:55');
  assert.equal(s.clock.since, 0);
  // 표시 처리: 블록 숨기고 폰 알림 줄
  const shown = await h.handlers.process({ origin: 'render', content: h.messages.chat1[1].content, isUser: false, chatId: 'chat1' });
  assert.equal(shown.content, '어, 왔네.\n\n*📱 23:40 · 폰 메시지 1통 (콜백)*\n\n> 📱 23:43 · DM 콜백 · 나: "미안 밥 먹느라" → 콜백: "늦었네 진짜" 외 1통'); // 답장 기록이 그때 마지막 메시지(a1)에 붙음
  assert.equal(await h.handlers.process({ origin: 'render', content: '블록 없음', isUser: false, chatId: 'chat1' }), undefined);
});

test('연결 안 된 채팅·quiet 생성에는 넣지 않음', async () => {
  const h = fakeHost();
  start(h.api);
  const base = [{ role: 'user', content: 'x' }];
  assert.equal((await h.handlers.intercept(base, { chatId: 'chat1', userId: 'user1', generationType: 'normal' })).length, 1);
  await h.ask('state', { chatId: 'chat1', create: true });
  assert.equal((await h.handlers.intercept(base, { chatId: 'chat1', userId: 'user1', generationType: 'quiet' })).length, 1);
  assert.equal((await h.handlers.intercept(base, { chatId: 'chat1', userId: 'user1', generationType: 'normal' })).length, 2);
});

test('그룹채팅 = 서버, 시간 굴리기·맞추기, 서버 만들기', async () => {
  const h = fakeHost();
  start(h.api);
  let s = await h.ask('state', { chatId: 'group1', create: true });
  const g = s.servers.find((x) => x.id === 'group');
  assert.equal(g.name, '새벽 세 시 길드');
  assert.deepEqual(g.members, ['c:cb', 'c:mg']);
  assert.deepEqual(g.channels.map((c) => [c.name, c.kind]), [['일반', 'text'], ['수다방', 'voice']]);
  assert.equal(s.clock.known, false);
  await assert.rejects(h.ask('skip', { chatId: 'group1', minutes: 30 }), /먼저 지금 시각/);
  s = await h.ask('setClock', { chatId: 'group1', time: '2026-05-01 20:00', place: '도서관' });
  assert.equal(s.clock.full, '2026-05-01 20:00');
  assert.equal(s.clock.place, '도서관');
  s = await h.ask('skip', { chatId: 'group1', minutes: 90 });
  assert.equal(s.clock.full, '2026-05-01 21:30');
  s = await h.ask('saveServer', { chatId: 'group1', server: { name: '동아리', channelText: '공지, 잡담, 🔊 회의실', members: ['c:mg'], newMembers: '은하수' } });
  const club = s.servers.find((x) => x.id === s.serverId);
  assert.deepEqual(club.channels.map((c) => c.name), ['공지', '잡담', '회의실']);
  assert.equal(club.members.length, 2);
  assert.ok(Object.values(s.people).some((p) => p.name === '은하수' && p.id.startsWith('n:')));
});

test('기억 정리: 정리된 줄은 본편에 늘 들어가고 원문에서 빠짐', async () => {
  const h = fakeHost({ replies: ['- [3/14 23:4x · DM 콜백] 토요일 밤 세션을 하기로 약속함\n- 하루가 저녁을 걸렀다는 걸 콜백이 앎'] });
  start(h.api);
  await h.ask('state', { chatId: 'chat1', create: true });
  for (let i = 0; i < 3; i++) await h.ask('send', { chatId: 'chat1', thread: 'dm:c:cb', text: `메시지 ${i}` });
  const s = await h.ask('organize', { chatId: 'chat1' });
  assert.equal(s.organized.added, 2);
  assert.equal(s.memory.pending, 0);
  const out = await h.handlers.intercept([{ role: 'user', content: 'x' }], { chatId: 'chat1', userId: 'user1', generationType: 'normal' });
  const inj = out.at(-1).content;
  assert.match(inj, /Phone memory \(summary of past phone chats\):\n- \[3\/14 23:4x · DM 콜백\] 토요일 밤 세션/);
  assert.doesNotMatch(inj, /메시지 0/);
});

test('폰 주인 = 채팅 페르소나, 바뀌면 알림 후 바꾸기', async () => {
  const h = fakeHost();
  start(h.api);
  await h.ask('state', { chatId: 'chat1', create: true });
  h.setPersona({ id: 'p2', name: '시드' });
  let s = await h.ask('state', { chatId: 'chat1' });
  assert.equal(s.personaMismatch, '시드');
  s = await h.ask('adoptPersona', { chatId: 'chat1' });
  assert.equal(s.me.nick, '시드');
  assert.equal(s.personaMismatch, '');
});

test('SNS: 새로고침·내 글 반응·본편 글 좋아요/댓글·테마', async () => {
  const h = fakeHost({ replies: [
    '[글 -30] 콜백: 오늘 세션 준비 끝\n[사진] 지도\n[좋아요] 9\n[댓글] 망고: 오오\n[글 -5] 동네빵집: 소금빵 나왔어요',
    '[좋아요] 4\n[댓글] 콜백: 늦게 자네',
    '[댓글] 콜백: ㅇㅇ 고마워',
  ] });
  start(h.api);
  h.messages.chat1.push({ id: 'a2', role: 'assistant', content: '본문\n<connect>\nSNS 콜백: 자료 정리 [사진: 노트]\n</connect>' });
  await h.ask('state', { chatId: 'chat1', create: true });
  const wait = async (pred) => { for (let i = 0; i < 200; i++) { const s = await h.ask('state', { chatId: 'chat1' }); if (pred(s)) return s; await new Promise((r) => setTimeout(r, 5)); } throw new Error('시간 초과'); };
  await h.ask('snsRefresh', { chatId: 'chat1' });
  let s = await wait((x) => x.sns.length >= 3 && !x.snsBusy.length);
  const cb = s.sns.find((p) => p.text === '오늘 세션 준비 끝');
  assert.equal(cb.from, 'c:cb');
  assert.equal(cb.at, s.clock.min - 30);
  assert.equal(cb.likes, 9);
  assert.deepEqual(cb.comments.map((k) => k.from), ['x:망고']); // 이 폰에 없는 사람은 피드 계정으로만
  assert.ok(s.sns.some((p) => p.from === 'x:동네빵집'));
  // 내 글 → 반응
  const r = await h.ask('snsPost', { chatId: 'chat1', text: '야식 먹는 중', photo: '컵라면' });
  s = await wait((x) => x.sns.find((p) => p.id === r.postId)?.comments.length);
  const mine = s.sns.find((p) => p.id === r.postId);
  assert.equal(mine.likes, 4);
  assert.equal(mine.comments[0].text, '늦게 자네');
  // 본편 글에 좋아요·댓글 → 답글
  const story = s.sns.find((p) => p.src === 'story');
  s = await h.ask('snsLike', { chatId: 'chat1', postId: story.id });
  assert.equal(s.sns.find((p) => p.id === story.id).liked, true);
  await h.ask('snsComment', { chatId: 'chat1', postId: story.id, text: '정리 잘했네' });
  s = await wait((x) => x.sns.find((p) => p.id === story.id).comments.length === 2);
  assert.deepEqual(s.sns.find((p) => p.id === story.id).comments.map((k) => k.from), ['me', 'c:cb']);
  // 본편 주입에 SNS
  const out = await h.handlers.intercept([{ role: 'user', content: 'x' }], { chatId: 'chat1', userId: 'user1', generationType: 'normal' });
  assert.match(out.at(-1).content, /New on the phone \(not summarized yet\):[\s\S]*- \[SNS\] 하루: 야식 먹는 중 \[사진: 컵라면\] \(새 댓글 1\)/);
  // 테마: 폰마다 + 기본값
  s = await h.ask('saveTheme', { chatId: 'chat1', theme: { style: 'cartoon', palette: 'peach', frame: 'pink' }, asDefault: true });
  assert.deepEqual([s.theme.style, s.theme.palette, s.theme.frame], ['cartoon', 'peach', 'pink']);
  s = await h.ask('state', { chatId: 'group1', create: true });
  assert.equal(s.theme.palette, 'peach');
});

test('조연·군중·선톡·자동 갱신(이야기 시간 기준)', async () => {
  const h = fakeHost();
  // 요청마다 무엇을 묻는지 보고 답한다(동시에 불려도 순서와 상관없게)
  const asked = [];
  h.api.generate.quiet = async (req) => {
    const sys = req.messages[0].content;
    if (/fill the SNS feed/.test(sys)) { asked.push({ k: 'feed', sys }); return { content: '[글 -10] 망고: 고양이 밥 줌\n[글 -3] 편의점알바: 오늘 폐기 많다\n[댓글] 지나가던사람: ㅋㅋ' }; }
    if (/contacts the owner first/.test(sys)) { asked.push({ k: 'dm', sys, user: req.messages[1].content }); return { content: 'DM 콜백: 야 자냐\nDM 콜백: 아니 그냥\nDM 하루: 내가 보낸 척\n문자 없는사람: 누구게' }; }
    return { content: '(답 없음)' };
  };
  start(h.api);
  let s = await h.ask('state', { chatId: 'chat1', create: true });
  // 조연 추가: 활동 자주, SNS 핸들
  s = await h.ask('savePerson', { chatId: 'chat1', person: { name: '망고', note: '고양이 집사', activity: 3, handle: 'mango_cat' } });
  const mango = Object.values(s.people).find((p) => p.name === '망고');
  assert.deepEqual([mango.tier, mango.activity, mango.handle, s.people['c:cb'].tier], ['npc', 3, 'mango_cat', 'main']);
  // 군중 없음 → 모르는 계정 글·댓글은 버림
  s = await h.ask('saveCfg', { chatId: 'chat1', cfg: { crowd: 0 } });
  await h.ask('snsRefresh', { chatId: 'chat1' });
  const wait = async (pred) => { for (let i = 0; i < 200; i++) { const x = await h.ask('state', { chatId: 'chat1' }); if (pred(x)) return x; await new Promise((r) => setTimeout(r, 5)); } throw new Error('시간 초과'); };
  s = await wait((x) => x.sns.length && !x.snsBusy.length);
  assert.deepEqual(s.sns.map((p) => p.from), [mango.id]);
  assert.match(asked[0].sys, /\[자주\] 콜백, 망고\(@mango_cat\) \(supporting\)/);
  assert.match(asked[0].sys, /No crowd \(unnamed\) accounts/);
  // 군중 보통 → 군중 목록에 남고, 숨기면 사라짐
  await h.ask('saveCfg', { chatId: 'chat1', cfg: { crowd: 2 } });
  await h.ask('snsRefresh', { chatId: 'chat1' });
  s = await wait((x) => x.sns.length >= 3 && !x.snsBusy.length);
  assert.deepEqual(s.crowd.map((k) => k.name).sort(), ['지나가던사람', '편의점알바']);
  s = await h.ask('hideCrowd', { chatId: 'chat1', name: '편의점알바' });
  assert.deepEqual(s.crowd.map((k) => k.name), ['지나가던사람']);
  assert.ok(!s.sns.some((p) => p.from === 'x:편의점알바'));
  // 군중 → 조연으로
  s = await h.ask('savePerson', { chatId: 'chat1', person: { id: 'x:지나가던사람', name: '지나가던사람', activity: 1 } });
  assert.equal(s.crowd.length, 0);
  assert.equal(s.people['x:지나가던사람'].tier, 'npc');
  // 자동: 피드 1시간마다, 선톡 30분마다·자주(확률 고정)
  await h.ask('saveCfg', { chatId: 'chat1', cfg: { snsEvery: 1, dm: true, dmGap: 30, dmFreq: 3 } });
  const rnd = Math.random;
  Math.random = () => 0;
  try {
    const ended = h.handlers.on.GENERATION_ENDED;
    asked.length = 0;
    ended({ chatId: 'chat1', messageId: 'a1', generationType: 'normal' }, 'user1'); // 첫 번째: 기준만 잡음
    await new Promise((r) => setTimeout(r, 60));
    assert.equal(asked.length, 0);
    await h.ask('skip', { chatId: 'chat1', minutes: 90 }); // 90분 → 둘 다 때가 됨
    s = await wait((x) => x.threads['dm:c:cb']?.some((m) => m.text === '야 자냐') && !x.snsBusy.length);
    assert.deepEqual(asked.map((a) => a.k).sort(), ['dm', 'feed']);
    assert.match(asked.find((a) => a.k === 'dm').sys, /Story time since the last check: 1시간 30분/);
    // 나인 척 쓴 줄, 모르는 사람 줄은 버림. 시계는 그대로
    assert.deepEqual(s.threads['dm:c:cb'].filter((m) => m.src === 'phone').map((m) => m.text), ['야 자냐', '아니 그냥']);
    assert.equal(s.clock.since, 90);
    // 활동 "안 함"이면 후보에서 빠짐
    await h.ask('savePerson', { chatId: 'chat1', person: { id: 'c:cb', name: '콜백', activity: 0 } });
    asked.length = 0;
    await h.ask('nudge', { chatId: 'chat1' });
    await wait(() => asked.length);
    assert.doesNotMatch(asked[0].user, /- 콜백\(/);
    // 퀵 생성·오류는 자동을 부르지 않음
    asked.length = 0;
    ended({ chatId: 'chat1', messageId: 'a1', generationType: 'quiet' }, 'user1');
    ended({ chatId: 'chat1', messageId: 'a1', error: 'x' }, 'user1');
    await new Promise((r) => setTimeout(r, 60));
    assert.equal(asked.length, 0);
  } finally { Math.random = rnd; }
});

test('커뮤니티: 게시판·익명/닉네임·반응·본편 글·주입·자동', async () => {
  const h = fakeHost();
  const asked = [];
  h.api.generate.quiet = async (req) => {
    const sys = req.messages[0].content;
    if (/「익명 게시판」 board/.test(sys)) { asked.push({ k: 'anon', sys }); return { content: '[글 -30] 콜백 (익명): 요즘 일이 손에 안 잡힘\n누가 자꾸 생각나서\n[추천] 7\n[댓글] 군중 (군중): 연애네\n[댓글] 하루 (익명): 나인 척\n[글 -5] 군중 (익명): 야식 추천 좀' }; }
    if (/board of the online community/.test(sys)) { asked.push({ k: 'nick', sys }); return { content: '[글 -20] 콜백 (판사님GM): 이번 캠페인 후기\n다들 고생함\n[댓글] 주사위중독 (주사위중독): ㄱㅅㄱㅅ\n[글 -2] 룰북수집가 (룰북수집가): 새 룰북 삼' }; }
    if (/just posted \(shown as/.test(sys)) { asked.push({ k: 'react', sys }); return { content: '[추천] 5\n[댓글] 콜백 (익명): 이거 누구냐 ㅋㅋ\n[댓글] 군중 (익명): ㅇㅈ' }; }
    if (/The owner commented on/.test(sys)) { asked.push({ k: 'reply', sys }); return { content: '[댓글] 콜백 (판사님GM): ㅇㅇ 다음 주' }; }
    return { content: '(답 없음)' };
  };
  start(h.api);
  await h.ask('state', { chatId: 'chat1', create: true });
  let s = await h.ask('saveBoard', { chatId: 'chat1', board: { name: '익명 게시판' }, preset: 'anon' });
  const anon = s.boards.find((b) => b.id === s.boardId);
  assert.deepEqual([anon.anon, anon.adult, !!anon.topic], [true, false, true]);
  s = await h.ask('saveBoard', { chatId: 'chat1', board: { name: 'TRPG 게시판', myNick: '하루짱' }, preset: 'trpg' });
  const trpg = s.boards.find((b) => b.id === s.boardId);
  s = await h.ask('saveBoard', { chatId: 'chat1', board: { name: '성인 게시판' }, preset: 'adult' });
  assert.equal(s.boards.find((b) => b.id === s.boardId).adult, true);
  const wait = async (pred) => { for (let i = 0; i < 200; i++) { const x = await h.ask('state', { chatId: 'chat1' }); if (pred(x)) return x; await new Promise((r) => setTimeout(r, 5)); } throw new Error('시간 초과'); };
  // 익명 게시판: 콜백 글은 "익명"으로 보이지만 실제는 c:cb, 내 이름으로 쓴 댓글은 버림
  await h.ask('commRefresh', { chatId: 'chat1', boardId: anon.id });
  s = await wait((x) => x.comm.length >= 2 && !x.snsBusy.length);
  const cbPost = s.comm.find((q) => q.title === '요즘 일이 손에 안 잡힘');
  assert.deepEqual([cbPost.from, cbPost.shown, cbPost.text, cbPost.up], ['c:cb', '익명', '누가 자꾸 생각나서', 7]);
  assert.deepEqual(cbPost.comments.map((k) => [k.from, k.shown]), [['crowd', '익명']]);
  assert.match(asked[0].sys, /Anonymous board: every display name is "익명"/);
  // 닉네임 게시판: 사람 닉 기억, 군중 닉네임 목록
  await h.ask('commRefresh', { chatId: 'chat1', boardId: trpg.id });
  s = await wait((x) => x.comm.some((q) => q.board === trpg.id) && !x.snsBusy.length);
  const t1 = s.comm.find((q) => q.title === '이번 캠페인 후기');
  assert.deepEqual([t1.from, t1.shown], ['c:cb', '판사님GM']);
  assert.equal(s.boards.find((b) => b.id === trpg.id).nicks['c:cb'], '판사님GM');
  assert.deepEqual(s.boards.find((b) => b.id === trpg.id).crowd.map((k) => k.name).sort(), ['룰북수집가', '주사위중독']);
  // 내 글(익명) → 반응, 다른 사람은 글쓴이를 모름
  const r = await h.ask('commPost', { chatId: 'chat1', boardId: anon.id, title: '고민 있음', text: '친구가 자꾸 신경 쓰임' });
  s = await wait((x) => x.comm.find((q) => q.id === r.postId)?.comments.length === 2);
  const mine = s.comm.find((q) => q.id === r.postId);
  assert.deepEqual([mine.shown, mine.up, mine.comments.map((k) => k.from).join()], ['익명', 5, 'c:cb,crowd']);
  assert.match(asked.find((a) => a.k === 'react').sys, /Others don't know who wrote it/);
  // 닉네임 게시판 글에 내 댓글 → 내 닉으로, 답글
  await h.ask('commComment', { chatId: 'chat1', postId: t1.id, text: '다음 세션 언제?' });
  s = await wait((x) => x.comm.find((q) => q.id === t1.id).comments.length === 3);
  assert.deepEqual(s.comm.find((q) => q.id === t1.id).comments.slice(1).map((k) => [k.from, k.shown]), [['me', '하루짱'], ['c:cb', '판사님GM']]);
  // 본편 블록의 커뮤니티 글
  h.messages.chat1.push({ id: 'a2', role: 'assistant', content: '본문\n<connect>\n커뮤 익명 게시판/콜백(익명): 오늘 고백할까 | 아니다 하지 말자\n</connect>' });
  s = await h.ask('state', { chatId: 'chat1' });
  const story = s.comm.find((q) => q.src === 'story');
  assert.deepEqual([story.board, story.from, story.shown, story.text], [anon.id, 'c:cb', '익명', '아니다 하지 말자']);
  // 본편 주입: 실제 작성자는 본인만 앎
  const out = await h.handlers.intercept([{ role: 'user', content: 'x' }], { chatId: 'chat1', userId: 'user1', generationType: 'normal' });
  const inj = out.at(-1).content;
  assert.match(inj, /Community boards: 익명 게시판\(익명\), TRPG 게시판\(닉네임\), 성인 게시판\(익명·19\+\)/);
  assert.match(inj, /- \[커뮤니티:익명 게시판\] 「고민 있음」 \(내 글\) 댓글 2/);
  assert.match(inj, /커뮤 게시판\/작성자\(표시이름\): 제목 \| 본문/);
  // 자동: 이야기 시간 3시간 → 가장 오래된 자동 게시판 하나
  await h.ask('saveCfg', { chatId: 'chat1', cfg: { snsAuto: false, dm: false, commEvery: 1 } });
  asked.length = 0;
  h.handlers.on.GENERATION_ENDED({ chatId: 'chat1', messageId: 'a2', generationType: 'normal' }, 'user1');
  await new Promise((r) => setTimeout(r, 40));
  await h.ask('skip', { chatId: 'chat1', minutes: 70 });
  await wait(() => asked.length === 1);
  await new Promise((r) => setTimeout(r, 40));
  assert.equal(asked.length, 1);
});

test('커뮤니티: 자동 갱신 한꺼번에·게시판마다', async () => {
  const h = fakeHost();
  const asked = [];
  h.api.generate.quiet = async (req) => { const m = /fill the 「(.+?)」 board/.exec(req.messages[0].content); if (m) asked.push(m[1]); return { content: '[글 -5] 군중 (익명): 안녕\n하이\n[추천] 1' }; };
  start(h.api);
  await h.ask('state', { chatId: 'chat1', create: true });
  const a = (await h.ask('saveBoard', { chatId: 'chat1', board: { name: '가', anon: true } })).boardId;
  let s = await h.ask('saveBoard', { chatId: 'chat1', board: { name: '나', anon: true } });
  const b = s.boardId;
  assert.deepEqual(s.boards.map((x) => [x.auto, x.every]), [[true, 0], [true, 0]]);
  // 모두 끄기 → 하나만 1시간
  s = await h.ask('saveBoardAuto', { chatId: 'chat1', auto: false });
  assert.deepEqual(s.boards.map((x) => x.auto), [false, false]);
  s = await h.ask('saveBoardAuto', { chatId: 'chat1', boardId: b, auto: true, every: 1 });
  assert.deepEqual(s.boards.map((x) => [x.auto, x.every]), [[false, 0], [true, 1]]);
  // 공통 주기는 24시간이어도 따로 정한 게시판은 1시간마다
  s = await h.ask('saveBoardAuto', { chatId: 'chat1', commEvery: 24 });
  assert.equal(s.cfg.commEvery, 24);
  assert.deepEqual(s.boards.map((x) => [x.auto, x.every]), [[false, 0], [true, 1]]);
  await h.ask('saveCfg', { chatId: 'chat1', cfg: { snsAuto: false, dm: false, newsAuto: false, storyEvery: 0 } });
  await h.ask('skip', { chatId: 'chat1', minutes: 70 });
  await new Promise((r) => setTimeout(r, 80));
  assert.deepEqual(asked, ['나']);
  // 꺼 둔 것을 켜면 그때부터 센다 → 바로 갱신되지 않음
  s = await h.ask('saveBoardAuto', { chatId: 'chat1', auto: true, every: 0 });
  assert.deepEqual(s.boards.map((x) => [x.auto, x.every]), [[true, 0], [true, 0]]);
  assert.equal(s.boards.find((x) => x.id === a).at, s.clock.min);
  await h.ask('skip', { chatId: 'chat1', minutes: 70 });
  await new Promise((r) => setTimeout(r, 80));
  assert.deepEqual(asked, ['나']);
  await assert.rejects(async () => { const r = await h.ask('saveBoardAuto', { chatId: 'chat1', boardId: '없음', auto: true }); if (r?.ok === false) throw new Error(r.error); });
});

test('커뮤니티: 전체 수동 갱신 — 차례로 한 번씩, 하나가 실패해도 이어 감, 연달아 3번이면 멈춤', async () => {
  const h = fakeHost();
  const asked = []; let live = 0; let peak = 0; let broken = ['나'];
  h.api.generate.quiet = async (req) => { const m = /fill the 「(.+?)」 board/.exec(req.messages[0].content); if (!m) return { content: '' }; asked.push(m[1]); live += 1; peak = Math.max(peak, live); await new Promise((r) => setTimeout(r, 5)); live -= 1; return { content: broken.includes(m[1]) ? '형식이 아님' : '[글 -5] 군중 (익명): 안녕\n하이\n[추천] 1' }; };
  start(h.api);
  await h.ask('state', { chatId: 'chat1', create: true });
  for (const name of ['가', '나', '다', '라']) await h.ask('saveBoard', { chatId: 'chat1', board: { name, anon: true, auto: false } });
  const done = async () => { for (let i = 0; i < 300; i++) { const s = await h.ask('state', { chatId: 'chat1' }); if (!s.snsBusy.length) return s; await new Promise((r) => setTimeout(r, 5)); } throw new Error('시간 초과'); };
  await h.ask('commRefreshAll', { chatId: 'chat1' });
  await h.ask('commRefreshAll', { chatId: 'chat1' }); // 두 번 눌러도 한 번만
  await new Promise((r) => setTimeout(r, 10));
  let s = await done();
  assert.deepEqual([...new Set(asked)], ['가', '나', '다', '라']);
  assert.equal(peak, 1);
  assert.deepEqual(s.boards.map((b) => s.comm.filter((q) => q.board === b.id).length), [1, 0, 1, 1]);
  broken = ['가', '나', '다', '라']; asked.length = 0;
  await h.ask('commRefreshAll', { chatId: 'chat1' });
  await new Promise((r) => setTimeout(r, 10));
  await done();
  assert.equal(asked.includes('라'), false);
});

test('SNS 닉네임: 메신저 이름은 그대로, 모델에 짝을 알려 주고 닉네임으로 써도 그 사람', async () => {
  const h = fakeHost();
  const asked = [];
  h.api.generate.quiet = async (req) => { const sys = req.messages[0].content; if (/fill the SNS feed/.test(sys)) { asked.push(sys); return { content: '[글 -5] 생각없음: 정말 아무 생각 없다\n[좋아요] 3\n[댓글] 콜백(SNS nick: 생각없음 @no_thoughts): 진짜임' }; } return { content: '(답 없음)' }; };
  start(h.api);
  await h.ask('state', { chatId: 'chat1', create: true });
  let s = await h.ask('saveSnsNames', { chatId: 'chat1', names: [{ id: 'c:cb', snsNick: '생각없음', handle: 'no_thoughts' }, { id: '없는사람', snsNick: 'x' }] });
  assert.deepEqual([s.people['c:cb'].name, s.people['c:cb'].nick, s.people['c:cb'].snsNick, s.people['c:cb'].handle], ['콜백', '콜백', '생각없음', 'no_thoughts']);
  assert.equal(s.people['없는사람'], undefined);
  await h.ask('snsRefresh', { chatId: 'chat1' });
  for (let i = 0; i < 100 && !(s = await h.ask('state', { chatId: 'chat1' })).sns.some((p) => p.src === 'phone'); i++) await new Promise((r) => setTimeout(r, 5));
  assert.match(asked[0], /콜백\(SNS nick: 생각없음 @no_thoughts\)/);
  const p = s.sns.find((x) => x.src === 'phone');
  assert.deepEqual([p.from, p.comments[0]?.from], ['c:cb', 'c:cb']);
});

test('웹: 뉴스·검색·페이지·즐겨찾기·기록·주입·자동', async () => {
  const h = fakeHost();
  const asked = [];
  h.api.generate.quiet = async (req) => {
    const sys = req.messages[0].content;
    const user = req.messages[1].content;
    if (/news headlines/.test(sys)) { asked.push({ k: 'news', sys, user }); return { content: '[뉴스 -60] 한빛일보: 폭설 예보 | 출근길 주의\n[뉴스 -10] 게임온: 인디 게임쇼 개막' }; }
    if (/search engine/.test(sys)) { asked.push({ k: 'search', sys, user }); return { content: '[결과] 콜백 - 인디 개발자 | indiedb.kr | 1인 개발 게임 3종\n[결과] 마감 버티는 법 | blog.kr | 커피와 함께' }; }
    if (/web browser/.test(sys)) { asked.push({ k: 'page', sys, user }); return { content: '[페이지] 콜백 개발자 페이지 | indiedb.kr\n## 소개\n1인 개발자.\n- 대표작: 새벽 세 시' }; }
    return { content: '(답 없음)' };
  };
  start(h.api);
  await h.ask('state', { chatId: 'chat1', create: true });
  const wait = async (pred) => { for (let i = 0; i < 200; i++) { const x = await h.ask('state', { chatId: 'chat1' }); if (pred(x)) return x; await new Promise((r) => setTimeout(r, 5)); } throw new Error('시간 초과'); };
  // 뉴스
  await h.ask('newsRefresh', { chatId: 'chat1' });
  let s = await wait((x) => x.web.news.length === 2 && !x.snsBusy.length);
  assert.deepEqual(s.web.news.map((n) => n.title), ['인디 게임쇼 개막', '폭설 예보']);
  assert.equal(s.web.newsAt != null, true);
  // 검색: 인물 이름이 들어가면 그 인물 카드가 들어감(공개될 만한 것만)
  let r = await h.ask('webSearch', { chatId: 'chat1', q: '콜백 게임' });
  s = await wait((x) => x.web.searches[0]?.results.length === 2 && !x.snsBusy.length);
  assert.equal(s.web.searches[0].id, r.searchId);
  assert.match(asked.find((a) => a.k === 'search').user, /People related to the query[^]*### 콜백/);
  assert.match(asked.find((a) => a.k === 'search').sys, /No card secrets, inner thoughts, or things only the owner knows/);
  // 결과 열기 → 본문, 같은 결과 다시 열면 모델을 다시 부르지 않음
  r = await h.ask('webOpen', { chatId: 'chat1', searchId: r.searchId, idx: 0 });
  s = await wait((x) => x.web.pages.find((p) => p.id === r.pageId)?.body && !x.snsBusy.length);
  const pg = s.web.pages.find((p) => p.id === r.pageId);
  assert.deepEqual([pg.title, pg.site, pg.body], ['콜백 - 인디 개발자', 'indiedb.kr', '## 소개\n1인 개발자.\n- 대표작: 새벽 세 시']);
  const before = asked.length;
  const r2 = await h.ask('webOpen', { chatId: 'chat1', searchId: s.web.searches[0].id, idx: 0 });
  assert.equal(r2.pageId, r.pageId);
  await new Promise((x) => setTimeout(x, 30));
  assert.equal(asked.length, before);
  // 뉴스 열기·주소 열기(주소면 모델이 쓴 제목으로)
  const nr = await h.ask('webOpen', { chatId: 'chat1', newsId: s.web.news[1].id });
  await wait((x) => x.web.pages.find((p) => p.id === nr.pageId)?.body);
  assert.match(asked.at(-1).sys, /the news article 「폭설 예보」 \(한빛일보\)/);
  const ar = await h.ask('webOpen', { chatId: 'chat1', addr: 'indiedb.kr/callback' });
  s = await wait((x) => x.web.pages.find((p) => p.id === ar.pageId)?.body && !x.snsBusy.length);
  assert.equal(s.web.pages.find((p) => p.id === ar.pageId).title, '콜백 개발자 페이지');
  // 즐겨찾기 → 전부 지우기에도 남음
  s = await h.ask('webMark', { chatId: 'chat1', pageId: r.pageId });
  assert.equal(s.web.pages.find((p) => p.id === r.pageId).mark, true);
  // 주입: 기록은 폰 주인만, 뉴스는 공개
  let out = await h.handlers.intercept([{ role: 'user', content: 'x' }], { chatId: 'chat1', userId: 'user1', generationType: 'normal' });
  assert.match(out.at(-1).content, /- \[웹·나만 앎\] 열어봄 「콜백 개발자 페이지」/);
  assert.match(out.at(-1).content, /- \[웹·나만 앎\] 검색 "콜백 게임"/);
  assert.match(out.at(-1).content, /- \[뉴스\] 게임온: 인디 게임쇼 개막/);
  s = await h.ask('webDelete', { chatId: 'chat1', all: true });
  assert.deepEqual([s.web.searches.length, s.web.pages.map((p) => p.id)], [0, [r.pageId]]);
  // 본편 블록 뉴스
  h.messages.chat1.push({ id: 'a2', role: 'assistant', content: '본문\n<connect>\n뉴스 한빛일보: 게임사 화재 | 인명 피해 없음\n</connect>' });
  s = await h.ask('state', { chatId: 'chat1' });
  assert.deepEqual([s.web.news[0].title, s.web.news[0].from], ['게임사 화재', 'story']);
  // 자동: 뉴스 주기(1시간)가 지나면 새 뉴스
  await h.ask('saveCfg', { chatId: 'chat1', cfg: { snsAuto: false, dm: false, newsEvery: 1 } });
  asked.length = 0;
  await h.ask('skip', { chatId: 'chat1', minutes: 70 });
  await wait(() => asked.length === 1);
  assert.equal(asked[0].k, 'news');
  assert.match(asked[0].user, /Existing headlines[^]*게임사 화재/);
});

test('추론: 연결에 추론이 묶여 있으면 따르고(토큰 늘림), 아니면 끈다', async () => {
  const h = fakeHost({ replies: ['<think>음…</think>\n[뉴스 -5] 연합: 폭설 | 주의', '[뉴스 -5] 연합: 맑음'] });
  h.api.connections.list = async () => [
    { id: 'think1', model: 'm-think', reasoning_bindings: { settings: { apiReasoning: true, reasoningEffort: 'medium' } } },
    { id: 'plain1', model: 'm-plain', reasoning_bindings: null },
  ];
  start(h.api);
  await h.ask('state', { chatId: 'chat1', create: true });
  await h.ask('saveSettings', { settings: { connectionId: 'think1' } });
  await h.ask('newsRefresh', { chatId: 'chat1' });
  const wait = async (pred) => { for (let i = 0; i < 200; i++) { const x = await h.ask('state', { chatId: 'chat1' }); if (pred(x)) return x; await new Promise((r) => setTimeout(r, 5)); } throw new Error('시간 초과'); };
  let s = await wait((x) => x.web.news.length === 1 && !x.snsBusy.length);
  assert.equal(s.web.news[0].title, '폭설');
  assert.deepEqual([h.calls[0].reasoning, h.calls[0].connection_id, h.calls[0].model, h.calls[0].parameters.max_tokens], [{ source: 'inherit' }, 'think1', 'm-think', 1200 + 4000]);
  await h.ask('saveSettings', { settings: { connectionId: 'plain1' } });
  await h.ask('newsRefresh', { chatId: 'chat1' });
  s = await wait((x) => x.web.news.length === 2 && !x.snsBusy.length);
  assert.deepEqual([h.calls[1].reasoning, h.calls[1].parameters.max_tokens], [{ source: 'off' }, 1200]);
});

test('본편 기록·반응·고정·답글·알림', async () => {
  const h = fakeHost({ replies: ['반응 콜백: 😂\n[+1] 콜백: @하루 늦었다고'] });
  start(h.api);
  await h.ask('state', { chatId: 'chat1', create: true });
  // 본편 DM에 반응·고정
  let s = await h.ask('react', { chatId: 'chat1', messageId: 's:a1:0', emoji: '👍' });
  assert.deepEqual(s.threads['dm:c:cb'][0].react, { '👍': ['me'] });
  s = await h.ask('react', { chatId: 'chat1', messageId: 's:a1:0', emoji: '👍' });
  assert.equal(s.threads['dm:c:cb'][0].react, undefined);
  await assert.rejects(h.ask('react', { chatId: 'chat1', messageId: 's:a1:0', emoji: 'abc' }));
  s = await h.ask('pin', { chatId: 'chat1', messageId: 's:a1:0' });
  assert.equal(s.threads['dm:c:cb'][0].pin, true);
  // 답글로 보내고 답장: 반응은 내 메시지에, 알림·본편 기록
  s = await h.ask('send', { chatId: 'chat1', thread: 'dm:c:cb', text: '미안', re: 's:a1:0' });
  const mine = s.threads['dm:c:cb'].find((m) => m.text === '미안');
  assert.equal(mine.re, 's:a1:0');
  await h.ask('reply', { chatId: 'chat1', thread: 'dm:c:cb' });
  for (let i = 0; i < 100 && !h.edits.length; i++) await new Promise((r) => setTimeout(r, 5));
  s = await h.ask('state', { chatId: 'chat1' });
  assert.deepEqual(s.threads['dm:c:cb'].find((m) => m.id === mine.id).react, { '😂': ['c:cb'] });
  assert.equal(s.threads['dm:c:cb'].at(-1).text, '@하루 늦었다고');
  assert.equal(s.notifs[0].title, '콜백');
  assert.deepEqual(s.notifs[0].go, { screen: 'chat', thread: 'dm:c:cb' });
  // 본편 마지막 메시지 끝에 기록이 붙고, 블록은 그대로
  const last = h.messages.chat1.at(-1).content;
  assert.match(last, /<connect>[\s\S]*<\/connect>\n\n<cp_log>\n📱 23:42 · DM 콜백 · 나: "미안" → 콜백: "@하루 늦었다고" · 반응 😂\n<\/cp_log>$/);
  assert.equal(h.edits[0].patch.skipChunkRebuild, true);
  // 모델에는 기록을 지워서 보냄
  const out = await h.handlers.intercept([{ role: 'assistant', content: last }, { role: 'user', content: [{ type: 'text', text: 'x\n<cp_log>\n📱 a\n</cp_log>' }] }], { chatId: 'chat1', userId: 'user1', generationType: 'normal' });
  assert.ok(!/cp_log|📱 23:42/.test(JSON.stringify(out.slice(0, 2))));
  assert.match(out[0].content, /<connect>/);
  // 화면: 블록 요약 + 기록 인용
  const shown = (await h.handlers.process({ origin: 'render', content: last })).content;
  assert.match(shown, /^어, 왔네\.\n\n\*📱 23:40 · 폰 메시지 1통 \(콜백\)\*\n\n> 📱 23:42 · DM 콜백/);
  // 시간 굴리기도 기록, 끄면 안 붙음
  await h.ask('skip', { chatId: 'chat1', minutes: 30 });
  for (let i = 0; i < 100 && h.edits.length < 2; i++) await new Promise((r) => setTimeout(r, 5));
  assert.match(h.messages.chat1.at(-1).content, /📱 00:12 · 폰에서 시간 30분 흐름\n<\/cp_log>$/);
  await h.ask('saveCfg', { chatId: 'chat1', cfg: { logKinds: ['msg'] } });
  await h.ask('skip', { chatId: 'chat1', minutes: 10 });
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(h.edits.length, 2);
  // 알림 지우기
  s = await h.ask('clearNotifs', { chatId: 'chat1' });
  assert.deepEqual(s.notifs, []);
  // 지운 메시지의 표시도 지움
  s = await h.ask('deleteMessage', { chatId: 'chat1', messageId: mine.id });
  assert.ok(!JSON.parse(JSON.stringify(h.files.get('user1|chats/chat1.json'))).marks[mine.id]);
});

test('본편 기억(세계·줄거리)·폰 흐름 정리·주입·자동', async () => {
  const h = fakeHost();
  const asked = [];
  h.api.world_books = {
    getActivated: async () => [{ id: 'e1', comment: '세계관', keys: ['서울'] }, { id: 'e2', comment: '빈 항목' }, { id: 'e3', comment: '비밀' }, { id: 'e4', comment: '코덱스 인물' }],
    entries: { get: async (id) => ({ e1: { content: '2026년 서울. 인디 게임 붐.' }, e2: { content: '' }, e3: { content: '하루의 정체는 가면 영웅', extensions: { lumibooks_codex: { file: 'knowledge' } } }, e4: { content: '콜백은 1인 개발자', extensions: { lumibooks_codex: { file: 'characters' } } } })[id] },
  };
  h.api.generate.quiet = async (req) => {
    const sys = req.messages[0].content;
    const user = req.messages.at(-1).content;
    if (/condense a long role-play/.test(sys)) { asked.push({ k: 'story', sys, user }); return { content: '[세계]\n- 2026년 서울, 인디 게임 개발자들\n[줄거리]\n- 하루가 콜백의 TRPG 세션에 늦게 접속했다\n- 콜백이 투덜댔다' }; }
    if (/into story flow/.test(sys)) { asked.push({ k: 'flow', sys, user }); return { content: '- [웹] 하루가 "콜백 게임"을 검색했다 (나만 앎)\n- [뉴스] 폭설 예보가 떴고 사람들은 출근길을 걱정했다' }; }
    if (/search engine/.test(sys)) { asked.push({ k: 'search', sys, user }); return { content: '[결과] 콜백 - 인디 개발자 | indiedb.kr | 1인 개발' }; }
    if (/news headlines/.test(sys)) { asked.push({ k: 'news', sys, user }); return { content: '[뉴스 -60] 한빛일보: 폭설 예보 | 출근길 주의' }; }
    return { content: '(답 없음)' };
  };
  // 본편이 길어짐(최근 4개는 원문으로 따로 보므로 정리 대상에서 빠진다)
  for (let i = 0; i < 6; i++) h.messages.chat1.push({ id: `x${i}`, role: i % 2 ? 'assistant' : 'user', content: `장면 ${i}` });
  start(h.api);
  await h.ask('state', { chatId: 'chat1', create: true });
  const wait = async (pred) => { for (let i = 0; i < 200; i++) { const x = await h.ask('state', { chatId: 'chat1' }); if (pred(x)) return x; await new Promise((r) => setTimeout(r, 5)); } throw new Error('시간 초과'); };
  let s = await h.ask('state', { chatId: 'chat1' });
  assert.equal(s.story.behind, 4);
  // 본편 기억: 켜진 로어북 내용 + 본편 → 세계·줄거리
  await h.ask('storyRefresh', { chatId: 'chat1' });
  s = await wait((x) => x.story.at && !x.snsBusy.length);
  assert.deepEqual(s.story.world, ['2026년 서울, 인디 게임 개발자들']);
  assert.deepEqual(s.story.plot, ['하루가 콜백의 TRPG 세션에 늦게 접속했다', '콜백이 투덜댔다']);
  assert.equal(s.story.behind, 0);
  assert.match(asked[0].user, /2026년 서울\. 인디 게임 붐\./);
  assert.match(asked[0].user, /콜백은 1인 개발자/);
  assert.doesNotMatch(asked[0].user, /가면 영웅/); // 코덱스 비밀 기록은 빠진다
  assert.match(asked[0].user, /장면 1/);
  assert.match(asked[0].user, /장면 5$/); // 직접 누르면 최근 장면까지
  // 폰 활동 → 정리 전 소식
  await h.ask('webSearch', { chatId: 'chat1', q: '콜백 게임' });
  await h.ask('newsRefresh', { chatId: 'chat1' });
  s = await wait((x) => x.web.news.length && !x.snsBusy.length);
  assert.equal(s.flow.pending, 2);
  // 뉴스 생성에 본편 기억이 들어감
  const news = asked.find((a) => a.k === 'news');
  assert.match(news.user, /\(World\)\n- 2026년 서울, 인디 게임 개발자들/);
  assert.match(news.user, /\(Plot so far\)\n- 하루가 콜백의 TRPG 세션에 늦게 접속했다/);
  let inj = (await h.handlers.intercept([{ role: 'user', content: 'x' }], { chatId: 'chat1', userId: 'user1', generationType: 'normal' })).at(-1).content;
  assert.match(inj, /New on the phone \(not summarized yet\):\n- \[웹·나만 앎\] 검색 "콜백 게임"\n- \[뉴스\] 한빛일보: 폭설 예보/);
  // 폰을 끌 때 = recap → 줄거리 줄로 정리, 정리 전 소식은 비움
  await h.ask('recap', { chatId: 'chat1' });
  s = await wait((x) => x.flow.lines.length && !x.snsBusy.length);
  assert.equal(s.flow.pending, 0);
  assert.deepEqual(s.flow.lines, [`${s.clock.label} · [웹] 하루가 "콜백 게임"을 검색했다 (나만 앎)`, `${s.clock.label} · [뉴스] 폭설 예보가 떴고 사람들은 출근길을 걱정했다`]);
  inj = (await h.handlers.intercept([{ role: 'user', content: 'x' }], { chatId: 'chat1', userId: 'user1', generationType: 'normal' })).at(-1).content;
  assert.match(inj, /Phone flow \([^\n]*\n- [^\n]*하루가 "콜백 게임"을 검색했다 \(나만 앎\)\n- [^\n]*폭설 예보가 떴고/);
  assert.doesNotMatch(inj, /폰 새 소식/);
  // 다른 사람 쪽 생성에는 나만 아는 웹 흐름이 빠짐
  asked.length = 0;
  await h.ask('newsRefresh', { chatId: 'chat1' });
  await wait((x) => !x.snsBusy.length && asked.some((a) => a.k === 'news'));
  const n2 = asked.find((a) => a.k === 'news').user;
  assert.match(n2, /\(Recent flow on the phone[^\n]*\n- [^\n]*폭설 예보가 떴고/);
  assert.doesNotMatch(n2, /콜백 게임"을 검색/);
  // 정리 전 소식이 없으면 recap은 모델을 부르지 않음
  await wait((x) => !x.snsBusy.length);
  asked.length = 0;
  s = await h.ask('state', { chatId: 'chat1' });
  if (!s.flow.pending) { await h.ask('recap', { chatId: 'chat1' }); await new Promise((r) => setTimeout(r, 30)); assert.equal(asked.filter((a) => a.k === 'flow').length, 0); }
  // 서랍에서 고치기
  s = await h.ask('saveDigest', { chatId: 'chat1', plot: '- 하루가 지각했다\n\n- 콜백이 화났다', flow: '- [SNS] 망고가 고양이 사진' });
  assert.deepEqual([s.story.plot, s.story.world.length, s.flow.lines], [['하루가 지각했다', '콜백이 화났다'], 1, ['[SNS] 망고가 고양이 사진']]);
  // 자동: 본편 메시지가 storyEvery개 쌓이면 응답이 끝날 때 다시 정리
  await h.ask('saveCfg', { chatId: 'chat1', cfg: { storyEvery: 6, snsAuto: false, dm: false, commEvery: 0, newsEvery: 0 } });
  for (let i = 0; i < 10; i++) h.messages.chat1.push({ id: `y${i}`, role: i % 2 ? 'assistant' : 'user', content: `뒷장면 ${i}${i === 5 ? '\n<connect>\n시간: 2026-03-15 00:30\n</connect>' : ''}` });
  asked.length = 0;
  h.handlers.on.GENERATION_ENDED({ chatId: 'chat1', messageId: 'y9', generationType: 'normal' }, 'user1');
  s = await wait((x) => x.story.behind === 0 && !x.snsBusy.length && asked.some((a) => a.k === 'story'));
  assert.match(asked.find((a) => a.k === 'story').user, /하루가 지각했다/); // 이전 줄거리를 이어 받음
  assert.match(asked.find((a) => a.k === 'story').user, /뒷장면 1/);
});

test('지침: 불러오기·고쳐 쓰기·생성에 반영·기본값으로', async () => {
  const h = fakeHost();
  const asked = [];
  h.api.generate.quiet = async (req) => { asked.push(req.messages[0].content); return { content: '[뉴스 -5] 연합: 테스트 | 요약' }; };
  start(h.api);
  await h.ask('state', { chatId: 'chat1', create: true });
  let r = await h.ask('prompts');
  assert.ok(r.defaults.news.startsWith('You fill the news headlines'));
  assert.equal(r.info.news.label, '뉴스 헤드라인');
  assert.deepEqual(r.current, {});
  r = await h.ask('savePrompt', { key: 'news', text: 'CUSTOM news for {{owner}}.\n{{world}}' });
  assert.deepEqual(Object.keys(r.current), ['news']);
  await assert.rejects(h.ask('savePrompt', { key: 'nope', text: 'x' }), /unknown prompt/);
  // 다른 설정을 저장해도 지침은 남음
  await h.ask('saveSettings', { settings: { recentLimit: 40 } });
  assert.equal((await h.ask('prompts')).current.news, 'CUSTOM news for {{owner}}.\n{{world}}');
  const wait = async (pred) => { for (let i = 0; i < 200; i++) { const x = await h.ask('state', { chatId: 'chat1' }); if (pred(x)) return x; await new Promise((res) => setTimeout(res, 5)); } throw new Error('시간 초과'); };
  await h.ask('newsRefresh', { chatId: 'chat1' });
  await wait((x) => x.web.news.length && !x.snsBusy.length);
  assert.match(asked.at(-1), /^CUSTOM news for 하루\.\nthe same world and era/);
  // 기본값으로
  r = await h.ask('savePrompt', { key: 'news', text: '' });
  assert.deepEqual(r.current, {});
  const inj = (await h.handlers.intercept([{ role: 'user', content: 'x' }], { chatId: 'chat1', userId: 'user1', generationType: 'normal' })).at(-1).content;
  assert.match(inj, /Rules:\n- The scene continues from the "Now" time/);
  await h.ask('savePrompt', { key: 'inject', text: 'Rules:\n- MY RULE' });
  const inj2 = (await h.handlers.intercept([{ role: 'user', content: 'x' }], { chatId: 'chat1', userId: 'user1', generationType: 'normal' })).at(-1).content;
  assert.match(inj2, /Rules:\n- MY RULE\n\nRecord — append this block/);
});

test('스토리그룹 캐릭터 목록: 사람으로 맞추기·같은 이름은 잇기·만난 인물만 활동·사용자가 고치면 그대로·빠져도 안 지움', async () => {
  const h = fakeHost();
  start(h.api);
  // 스토리그룹이 적어 둔 목록(합성): 망고(카드 mg)는 아직 안 만남, 하나(카드 hn)는 관계 줄에 나옴
  h.chats.chat1.metadata = { story_group: { v: 1, on: true, title: '시험', cast: [{ id: 'mg', name: '망고', aliases: [] }, { id: 'hn', name: '하나 아오', aliases: ['아오'] }] } };
  h.messages.chat1.push({ id: 'a2', role: 'assistant', content: '본문\n<state_update>\n시간: 23:50\n관계: 아오;+소;x;o;같이 걸음\n</state_update>' });
  let s = await h.ask('state', { chatId: 'chat1', create: true });
  assert.equal(s.people['c:cb'].name, '콜백'); // 채팅 캐릭터는 그대로
  assert.equal(s.people['c:mg'].name, '망고');
  assert.equal(s.people['c:mg'].activity, 0); // 아직 안 만남 → 선톡·SNS에 안 나옴
  assert.equal(s.people['c:hn'].activity, 2); // 별칭(아오)으로 만남 확인
  assert.equal(s.people['c:hn'].tier, 'main');
  assert.deepEqual(s.people['c:hn'].aliases, ['아오']);
  // 본편에서 만나면 「가끔」으로
  h.messages.chat1.push({ id: 'a3', role: 'assistant', content: '본문\n<state_update>\n핵심인물: 망고, 아오\n</state_update>' });
  s = await h.ask('state', { chatId: 'chat1' });
  assert.equal(s.people['c:mg'].activity, 2);
  // 사용자가 활동량을 고치면 그 뒤로는 건드리지 않음
  s = await h.ask('savePerson', { chatId: 'chat1', person: { id: 'c:mg', name: '망고', activity: 0 } });
  s = await h.ask('state', { chatId: 'chat1' });
  assert.equal(s.people['c:mg'].activity, 0);
  // 목록에서 별칭을 바꾸면 폰도 따라간다(옛 별칭은 빠짐)
  h.chats.chat1.metadata.story_group.cast[1].aliases = ['하나', '하냥'];
  s = await h.ask('state', { chatId: 'chat1' });
  assert.deepEqual(s.people['c:hn'].aliases, ['하나', '하냥']);
  // 목록에서 빠져도 지우지 않음
  h.chats.chat1.metadata = { story_group: { v: 1, on: true, cast: [] } };
  s = await h.ask('state', { chatId: 'chat1' });
  assert.ok(s.people['c:hn']);
  // 스토리가 꺼져 있으면 목록을 읽지 않음
  h.chats.group1.metadata = { character_ids: ['cb'], story_group: { v: 1, on: false, cast: [{ id: 'mg', name: '망고' }] } };
  s = await h.ask('state', { chatId: 'group1', create: true });
  assert.equal(s.people['c:mg'], undefined);
});

test('스토리그룹 캐릭터 목록: 직접 추가해 둔 같은 이름의 조연은 새로 만들지 않고 카드를 잇는다(앞부분만 같은 이름은 아님)', async () => {
  const h = fakeHost();
  start(h.api);
  let s = await h.ask('state', { chatId: 'chat1', create: true });
  s = await h.ask('savePerson', { chatId: 'chat1', person: { name: '망고', note: '고양이 집사', activity: 3 } });
  const id = s.personId;
  s = await h.ask('savePerson', { chatId: 'chat1', person: { name: '망고스틴', activity: 1 } });
  h.chats.chat1.metadata = { story_group: { v: 1, on: true, cast: [{ id: 'mg', name: '망고', aliases: ['망집사'] }] } };
  s = await h.ask('state', { chatId: 'chat1' });
  assert.equal(s.people['c:mg'], undefined);
  assert.equal(s.people[id].characterId, 'mg');
  assert.equal(s.people[id].activity, 3); // 사용자가 정한 활동량 그대로
  assert.equal(s.people[id].note, '고양이 집사');
  assert.ok(s.people[id].aliases.includes('망집사'));
  assert.equal(Object.values(s.people).filter((p) => p.characterId === 'mg').length, 1);
  assert.equal(Object.values(s.people).find((p) => p.name === '망고스틴').characterId, '');
});

// ── 0.10.0: 종류별 연결·지침·한국어 자연화·프리셋 블록·주연/조연 ──
test('종류별: 연결·더할 지침·프리셋 블록·한국어 자연화가 그 종류의 생성에만 들어간다', async () => {
  const h = fakeHost({ replies: ['[+1] 콜백: 왔냐', '[글 -10] 콜백: 세션 준비\n[좋아요] 3', '[뉴스 -5] 연합: 맑음 | 하루 종일', '- [03-14 23:41 · DM 콜백] 늦음'] });
  h.api.connections.list = async () => [
    { id: 'ds', name: '[SNS·휴대폰·구독] DeepSeek V4.1 Flash', model: 'deepseek-v4.1-flash' },
    { id: 'cl', name: 'Claude', model: 'claude-sonnet-5-5' },
    { id: 'gm', name: 'Gemini', model: 'gemini-3-pro' },
  ];
  h.api.presets = {
    list: async () => ({ data: [{ id: 'pre1', name: '본편 프리셋' }] }),
    get: async (id) => (id === 'pre1' ? { id: 'pre1', name: '본편 프리셋', prompt_order: [
      { id: 'b1', name: '문체 블록', content: '{{user}}의 폰 속 {{char}}는 생생하게.' },
      { id: 'b2', name: 'SNS 블록', content: 'SNS는 해시태그 적게.' },
      { id: 'mk', name: 'chatHistory', marker: true },
    ] } : null),
  };
  start(h.api);
  await h.ask('state', { chatId: 'chat1', create: true });
  const r = await h.ask('saveSettings', { settings: {
    connectionId: 'gm',
    kinds: { msg: { connectionId: 'ds', koGuide: 'auto', extra: '메신저 더할 지침' }, sns: { connectionId: 'cl', koGuide: 'auto', extra: 'SNS 더할 지침' }, web: { koGuide: 'on' }, memo: { koGuide: 'off' } },
    presetPicks: [{ presetId: 'pre1', blockId: 'b1', name: '문체 블록', presetName: '본편 프리셋', kinds: ['msg'] }, { presetId: 'pre1', blockId: 'b2', name: 'SNS 블록', presetName: '본편 프리셋', kinds: ['sns'] }],
  } });
  // 서랍에 보일 상태
  assert.deepEqual(Object.fromEntries(Object.entries(r.kindState).map(([k, v]) => [k, [v.own, v.korean]])), { msg: [true, true], sns: [true, false], comm: [false, false], web: [false, true], memo: [false, false] });
  assert.match(r.kindState.msg.conn, /DeepSeek/);
  assert.match(r.kindState.comm.conn, /Gemini/);
  const sysOf = (req) => req.messages.find((m) => m.role === 'system').content;
  const wait = async (pred) => { for (let i = 0; i < 200; i++) { if (pred()) return; await new Promise((x) => setTimeout(x, 5)); } throw new Error('시간 초과'); };
  // 메신저: DeepSeek, 말투 지침 + 문체 블록({{user}}·{{char}} 치환) + 메신저 지침 + 核心规则
  await h.ask('send', { chatId: 'chat1', thread: 'dm:c:cb', text: '나 왔어' });
  await h.ask('reply', { chatId: 'chat1', thread: 'dm:c:cb' });
  await wait(() => h.calls.length >= 1);
  let req = h.calls[0], sys = sysOf(req);
  assert.equal(req.connection_id, 'ds');
  assert.match(sys, /^You play the people inside a phone messenger/);
  assert.match(sys, /VOICE GUIDE/);
  assert.match(sys, /## 문체 블록\n하루의 폰 속 콜백는 생생하게\./);
  assert.match(sys, /메신저 더할 지침/);
  assert.match(sys, /# 核心规则/);
  assert.doesNotMatch(sys, /SNS 블록|SNS 더할 지침/);
  assert.ok(sys.indexOf('VOICE GUIDE') < sys.indexOf('문체 블록') && sys.indexOf('문체 블록') < sys.indexOf('메신저 더할 지침') && sys.indexOf('메신저 더할 지침') < sys.indexOf('核心规则'));
  // SNS: Claude(중국 쪽 아님 → 자동이라 核心规则 없음), SNS 블록·SNS 지침만
  await h.ask('snsRefresh', { chatId: 'chat1' });
  await wait(() => h.calls.length >= 2);
  req = h.calls[1]; sys = sysOf(req);
  assert.equal(req.connection_id, 'cl');
  assert.match(sys, /VOICE GUIDE/);
  assert.match(sys, /SNS는 해시태그 적게\./);
  assert.match(sys, /SNS 더할 지침/);
  assert.doesNotMatch(sys, /核心规则|문체 블록|메신저 더할 지침/);
  // 웹: 연결은 기본(Gemini), 한국어 자연화 「켬」이라 붙음, 말투 지침 없음
  await new Promise((x) => setTimeout(x, 30));
  await h.ask('newsRefresh', { chatId: 'chat1' });
  await wait(() => h.calls.length >= 3);
  req = h.calls[2]; sys = sysOf(req);
  assert.equal(req.connection_id, 'gm');
  assert.match(sys, /# 核心规则/);
  assert.doesNotMatch(sys, /VOICE GUIDE|문체 블록|SNS 블록|더할 지침/);
  // 정리: 기본(Gemini), 「끔」
  await h.ask('organize', { chatId: 'chat1' });
  await wait(() => h.calls.length >= 4);
  req = h.calls[3]; sys = sysOf(req);
  assert.equal(req.connection_id, 'gm');
  assert.doesNotMatch(sys, /核心规则|VOICE GUIDE/);
});

test('종류별: 연결을 모두 비우면 본편 연결(quiet), 자동은 끔·켬은 붙음, 프리셋 권한 없어도 생성', async () => {
  const h = fakeHost({ replies: ['[+1] 콜백: ㅇ', '[+1] 콜백: ㅇㅇ'] });
  start(h.api); // api.presets 없음
  await h.ask('state', { chatId: 'chat1', create: true });
  await h.ask('saveSettings', { settings: { presetPicks: [{ presetId: 'pre1', blockId: 'b1', name: 'x', kinds: ['msg'] }] } });
  const wait = async (n) => { for (let i = 0; i < 200 && h.calls.length < n; i++) await new Promise((x) => setTimeout(x, 5)); };
  await h.ask('reply', { chatId: 'chat1', thread: 'dm:c:cb' });
  await wait(1);
  assert.equal(h.calls[0].type, 'quiet');
  assert.equal(h.calls[0].connection_id, undefined);
  assert.doesNotMatch(h.calls[0].messages[0].content, /核心规则|프리셋/);
  await new Promise((x) => setTimeout(x, 30));
  await h.ask('saveSettings', { settings: { kinds: { msg: { koGuide: 'on' } } } });
  await h.ask('reply', { chatId: 'chat1', thread: 'dm:c:cb' });
  await wait(2);
  assert.match(h.calls[1].messages[0].content, /# 核心规则/);
});

test('주연/조연: 주연은 카드를 거의 그대로, 조연으로 바꾸면 말투·예시 중심으로 짧게', async () => {
  const h = fakeHost({ replies: ['[+1] 콜백: 왔냐', '[+1] 콜백: 어'] });
  const cb = { id: 'cb', name: '콜백', description: `${'긴 배경 설명. '.repeat(400)}\n말투: 반말, 무뚝뚝\n취미: 보드게임`, personality: '츤데레', mes_example: '<START>\n{{char}}: "늦었다 {{user}}. 판 식었어"' };
  h.api.characters.get = async (id) => (id === 'cb' ? cb : null);
  start(h.api);
  await h.ask('state', { chatId: 'chat1', create: true });
  const wait = async (n) => { for (let i = 0; i < 200 && h.calls.length < n; i++) await new Promise((x) => setTimeout(x, 5)); };
  await h.ask('reply', { chatId: 'chat1', thread: 'dm:c:cb' });
  await wait(1);
  const u1 = h.calls[0].messages.find((m) => m.role === 'user').content;
  assert.match(u1, /### 콜백\n말투\(먼저 지킬 것/);
  assert.match(u1, /"늦었다 하루\. 판 식었어"/);
  assert.match(u1, /취미: 보드게임/); // 주연(기본 8,000자)은 뒤쪽까지
  await new Promise((x) => setTimeout(x, 30));
  const s = await h.ask('savePerson', { chatId: 'chat1', person: { id: 'c:cb', name: '콜백', role: 'npc' } });
  assert.equal(s.people['c:cb'].tier, 'npc');
  await h.ask('reply', { chatId: 'chat1', thread: 'dm:c:cb' });
  await wait(2);
  const u2 = h.calls[1].messages.find((m) => m.role === 'user').content;
  assert.match(u2, /### 콜백 \(supporting\)\n말투\(먼저 지킬 것/);
  assert.match(u2, /말투: 반말, 무뚝뚝/);
  assert.doesNotMatch(u2, /취미: 보드게임/); // 조연(기본 1,500자)은 카드 나머지를 줄임
  assert.ok(u2.length < u1.length - 1500, `${u1.length} → ${u2.length}`);
  // 조연이어도 답장 줄은 읽힌다(이름 뒤 표시가 붙어도)
  let ok = false;
  for (let i = 0; i < 200 && !ok; i++) { ok = (await h.ask('state', { chatId: 'chat1' })).threads['dm:c:cb'].some((m) => m.text === '어'); if (!ok) await new Promise((x) => setTimeout(x, 5)); }
  assert.ok(ok);
});

test('동작 버튼: 선톡 시험·본편 기억·폰 흐름은 결과를 기다려 돌려준다(저장이 아님)', async () => {
  const h = fakeHost({ replies: ['DM 콜백: 자, [시스템 메시지] — 기상 판정', '(없음)'] });
  start(h.api);
  await h.ask('state', { chatId: 'chat1', create: true });
  let r = await h.ask('nudge', { chatId: 'chat1' });
  assert.deepEqual(r.result.sent.map((x) => [x.who, x.text]), [['콜백', '자, [시스템 메시지] — 기상 판정']]);
  assert.ok(r.state.threads['dm:c:cb'].some((m) => m.text.includes('기상 판정')));
  r = await h.ask('nudge', { chatId: 'chat1' });
  assert.deepEqual([r.result.sent.length, r.result.asked], [0, 1]);
  // 본편 기억: 정리 뒤 새 본편이 없으면 오류 대신 「이미 최신」(모델 호출 없음)
  h.calls.length = 0;
  const p = h.files.get('user1|chats/chat1.json'); p.story = { ...(p.story || {}), upto: 'a1', uptoIdx: 1, world: [], plot: ['x'], at: 1 }; h.files.set('user1|chats/chat1.json', p);
  r = await h.ask('storyRefresh', { chatId: 'chat1' });
  assert.equal(r.result.none, true);
  assert.equal(h.calls.length, 0);
  r = await h.ask('recap', { chatId: 'chat1', wait: true });
  assert.equal(r.result.none, true);
  // 말버릇 주의: 콜백이 같은 말버릇을 두 번 썼으면 다음 생성 카드에 들어간다
  await h.ask('send', { chatId: 'chat1', thread: 'dm:c:cb', text: '일어났어' });
  const st = h.files.get('user1|chats/chat1.json');
  st.seq += 1; st.msgs.push({ id: 'mx', thread: 'dm:c:cb', from: 'c:cb', text: '자, [시스템 메시지] — 또 판정', at: null, seq: st.seq, ts: 1 }); h.files.set('user1|chats/chat1.json', st);
  h.calls.length = 0;
  await h.ask('reply', { chatId: 'chat1', thread: 'dm:c:cb' });
  for (let i = 0; i < 200 && !h.calls.length; i++) await new Promise((x) => setTimeout(x, 5));
  assert.match(h.calls[0].messages.find((m) => m.role === 'user').content, /말버릇 주의[^\n]*「\[시스템 메시지\]」\(2번\)/);
});

test('답이 한도에서 잘리면 넉넉한 한도로 한 번 더 — 그래도 잘리면 덜 쓴 끝 줄을 버린다, 폰 기억을 비우면 처음부터 다시', async () => {
  const h = fakeHost({ replies: [
    { content: '- [09:38 · DM 모카] 모카는 콜백이 서버 채널을 닫지 않고 또 밤을 새운', finish_reason: 'MAX_TOKENS' },
    { content: '- [09:38 · DM 모카] 모카가 콜백의 밤샘을 걱정함.\n- [09:40 · DM 콜백] 콜백이 시트 검수를 약속', finish_reason: 'length' },
  ] });
  start(h.api);
  await h.ask('state', { chatId: 'chat1', create: true });
  for (let i = 0; i < 3; i++) await h.ask('send', { chatId: 'chat1', thread: 'dm:c:cb', text: `메시지 ${i}` });
  h.calls.length = 0;
  const r = await h.ask('organize', { chatId: 'chat1' });
  assert.equal(h.calls.length, 2);
  assert.equal(h.calls[0].parameters.max_tokens, 1200 + 4000); // 기본 연결(모델 모름) → 여유
  assert.equal(h.calls[1].parameters.max_tokens, (1200 + 4000) * 2 + 4000);
  assert.deepEqual(r.memory.notes, ['[09:38 · DM 모카] 모카가 콜백의 밤샘을 걱정함.']);
  assert.equal(r.memory.pending, 0);
  const e = await h.ask('saveMemory', { chatId: 'chat1', notes: '' });
  assert.deepEqual([e.memory.notes.length, e.memory.pending], [0, 3]);
});

test('드라마투르그 상태(0.11): 만난 인물을 사람으로, 같은 이름은 잇기, 시계는 HUD에서', async () => {
  const h = fakeHost();
  start(h.api);
  h.chats.chat1.metadata = { dramaturg: { v: 1, read: { tag: 'Panel', time: { from: 'hud', key: '📅 🕒' }, place: { from: 'hud', key: '📍' } }, cast: [{ id: 'd:콜백', name: '콜백' }, { id: 'd:리아', name: '리아' }] } };
  h.messages.chat1.push({ id: 'a2', role: 'assistant', content: '📅2026년 3월 14일(토)｜🕒23:50｜📍편의점\n본문\n<Panel relations="리아;친구"></Panel>' });
  const s = await h.ask('state', { chatId: 'chat1', create: true });
  assert.equal(s.people['c:cb'].name, '콜백');
  assert.equal(s.people['d:콜백'], undefined, '카드 인물과 같은 이름이면 새로 안 만듦');
  assert.equal(s.people['d:리아'].name, '리아');
  assert.equal(s.people['d:리아'].activity, 2);
  assert.equal(s.people['d:리아'].characterId, '');
  assert.equal(s.clock.full, '2026-03-14 23:50');
  assert.equal(s.clock.place, '편의점');
  assert.equal(s.clock.dramaturg, true);
});

const PACK = '[메신저]\n- 전언은 짧고 격식 있게\n[SNS]\n- 광장 석판에 근황\n[커뮤니티]\n- 길드원 은어\n[웹]\n- 도서관 색인\n[뉴스]\n- 왕국 소식지\n[게시판 일반] 길드 게시판 | 의뢰·소문\n[게시판 익명] 가면 게시판 | 익명 고민\n[게시판 성인] 밤의 주점 | 술과 연애';
test('세계관 보정: 처음 연결할 때 한 번만 만들고, 그 뒤 생성·본편 글에 쓴다. 고치기·현대로', async () => {
  const h = fakeHost({ worldAuto: true, replies: ['[세계] 검과 마법\n[기기] 통신 수정 — 마력 수정판\n[메신저] 전언 — 짧은 글\n[커뮤니티] 길드 게시판 — 게시판', PACK, '[+1] 콜백: 왔냐'] });
  start(h.api);
  await h.ask('state', { chatId: 'chat1', create: true });
  for (let i = 0; i < 200 && !h.files.get('user1|chats/chat1.json')?.world?.text; i++) await new Promise((x) => setTimeout(x, 5));
  for (let i = 0; i < 200 && !h.files.get('user1|chats/chat1.json')?.pack?.notes?.msg; i++) await new Promise((x) => setTimeout(x, 5));
  assert.equal(h.calls.length, 2, '보정 1회 + 맞춤 지침 1회');
  assert.match(h.calls[0].messages[0].content, /what "the phone" and its apps are inside that world/);
  assert.match(h.calls[1].messages[0].content, /three community boards[\s\S]*\[기기\] 통신 수정/, '맞춤 지침은 보정을 읽고 만듦');
  const ph = h.files.get('user1|chats/chat1.json');
  assert.equal(ph.world.src, 'auto');
  assert.equal(ph.pack.notes.msg, '- 전언은 짧고 격식 있게');
  assert.deepEqual(ph.comm.boards.map((b) => [b.name, b.role, b.anon, b.adult]), [['길드 게시판', 'general', false, false], ['가면 게시판', 'anon', true, false], ['밤의 주점', 'adult', true, true]]);
  assert.match(ph.comm.boards[2].topic, /모두 성인/);
  // 다시 열어도 또 부르지 않음
  await h.ask('state', { chatId: 'chat1' });
  await new Promise((x) => setTimeout(x, 30));
  assert.equal(h.calls.length, 2);
  // 답장 생성 system에 보정과 메신저 맞춤 지침이 붙음(SNS 지침은 안 붙음)
  await h.ask('reply', { chatId: 'chat1', thread: 'dm:c:cb' });
  for (let i = 0; i < 200 && h.calls.length < 3; i++) await new Promise((x) => setTimeout(x, 5));
  assert.match(h.calls[2].messages[0].content, /\[기기\] 통신 수정/);
  assert.match(h.calls[2].messages[0].content, /guidance — 메신저\]\n- 전언은 짧고 격식 있게/);
  assert.doesNotMatch(h.calls[2].messages[0].content, /광장 석판/);
  // 맞춤 지침 고쳐 저장 → 같은 역할 게시판 이름만 바뀌고 새로 늘지 않음
  const sp = await h.ask('savePack', { chatId: 'chat1', text: PACK.replace('길드 게시판 |', '모험가 게시판 |') });
  assert.equal(sp.pack.src, 'edit');
  assert.deepEqual(h.files.get('user1|chats/chat1.json').comm.boards.map((b) => b.name), ['모험가 게시판', '가면 게시판', '밤의 주점']);
  // 고쳐 저장 → src edit, 비우거나 현대로 → modern
  let s = await h.ask('saveWorld', { chatId: 'chat1', text: '[기기] 무선 전신기 — 진공관 수화기' });
  assert.deepEqual([s.world.src, s.world.modern], ['edit', false]);
  s = await h.ask('saveWorld', { chatId: 'chat1', text: '', modern: true });
  assert.equal(s.world.modern, true);
  await new Promise((x) => setTimeout(x, 30));
  assert.equal(h.calls.length, 3, '현대로 바꿔도 다시 만들지 않음');
});

test('세계관 화면: 꾸미기를 고른 적 없으면 보정이 스타일을 고르고, 직접 고른 폰은 그대로', async () => {
  const guide = '[세계] 검과 마법\n[기기] 통신 수정 — 마력 수정판\n[메신저] 전언 — 짧은 글\n[화면] 판타지';
  const h = fakeHost({ worldAuto: true, replies: [guide, PACK, guide] });
  start(h.api);
  await h.ask('state', { chatId: 'chat1', create: true });
  for (let i = 0; i < 200 && !h.files.get('user1|chats/chat1.json')?.pack?.tried; i++) await new Promise((x) => setTimeout(x, 5));
  for (let i = 0; i < 200 && h.calls.length < 2; i++) await new Promise((x) => setTimeout(x, 5));
  await new Promise((x) => setTimeout(x, 20));
  assert.equal(h.files.get('user1|chats/chat1.json').theme.style, 'fantasy');
  // 직접 고르면 user 표시, 다시 만들어도 바뀌지 않음
  await h.ask('saveTheme', { chatId: 'chat1', theme: { style: 'diesel' } });
  assert.equal(h.files.get('user1|chats/chat1.json').theme.user, true);
  await h.ask('worldMake', { chatId: 'chat1' });
  assert.equal(h.files.get('user1|chats/chat1.json').theme.style, 'diesel');
});

// 0.14.0: 본편에서 온 글의 반응
const storyMsg = (id, sns, title) => ({ id, role: 'assistant', content: `영상이 퍼지며 반응 폭발. 좋아요 3,204개.\n<KiraFeed stat="좋아요 3204" replies="목격자;미쳤다;방금" />\n<connect>\nSNS 콜백: ${sns}\n커뮤 동네/ㅇㅇ(주민): ${title} | 본문\n</connect>` });
const REACT = '[글 1]\n[추천] 3,204\n[댓글] 콜백지킴이: 미쳤다\n[댓글] 하루: 내가 쓴 척\n[글 2]\n[추천] 57\n[댓글] 문래주민 (문래주민): 나도 봄\n[댓글] ㅇㅇ (ㅇㅇ): 어디임';
const until = async (f) => { for (let i = 0; i < 200; i++) { if (await f()) return; await new Promise((r) => setTimeout(r, 5)); } throw new Error('시간 초과'); };
const ended = (h, messageId, extra = {}) => h.handlers.on.GENERATION_ENDED({ chatId: 'chat1', messageId, ...extra }, 'user1');
async function storyHost(replies) {
  const h = fakeHost({ replies });
  start(h.api);
  await h.ask('state', { chatId: 'chat1', create: true });
  await h.ask('saveBoard', { chatId: 'chat1', board: { name: '동네', anon: false, auto: false } });
  await h.ask('saveCfg', { chatId: 'chat1', cfg: { snsAuto: false, dm: false, newsAuto: false, storyEvery: 0 } });
  return h;
}
const st = (h) => h.ask('state', { chatId: 'chat1' });

test('본편 글 반응: 응답마다 1회로 묶음, 본편 원문·수치 전달, 내 이름 댓글은 버림', async () => {
  const h = await storyHost([REACT]);
  h.messages.chat1.push(storyMsg('a2', '오늘 출동 영상', '균열 봤냐'));
  ended(h, 'a2');
  await until(async () => (await st(h)).sns[0].seeded);
  let s = await st(h);
  assert.equal(h.calls.length, 1);
  assert.equal(s.sns[0].likes, 3204);
  assert.deepEqual(s.sns[0].comments.map((k) => k.text), ['미쳤다']);
  assert.equal(s.sns[0].comments[0].from, 'x:콜백지킴이'); // 인물 콜백이 아니라 딴 계정
  assert.equal(s.comm[0].up, 57);
  assert.deepEqual(s.comm[0].comments.map((k) => [k.shown, k.text]), [['문래주민', '나도 봄'], ['ㅇㅇ', '어디임']]);
  assert.ok(s.comm[0].views > 57);
  const req = h.calls[0].messages.map((m) => m.content).join('\n');
  assert.match(req, /replies="목격자;미쳤다;방금"/);
  assert.match(req, /\[글 1\] SNS — 콜백: 오늘 출동 영상/);
  assert.match(req, /\[글 2\] 「동네」/);
  assert.doesNotMatch(req, /<connect>/);
  // 같은 응답이 또 끝나거나(이어 쓰기) 글이 없는 응답이면 부르지 않음
  ended(h, 'a2'); ended(h, 'a1'); await h.idle();
  assert.equal(h.calls.length, 1);
});

test('본편 글 반응: 다시 뽑으면 예전 반응이 안 붙고 새로 씀, 되돌리면 예전 것 그대로', async () => {
  const h = await storyHost([REACT, '[글 1]\n[추천] 5\n[글 2]\n[추천] 2']);
  h.messages.chat1.push(storyMsg('a2', '첫 글', '첫 제목'));
  ended(h, 'a2');
  await until(async () => (await st(h)).sns[0].seeded);
  h.messages.chat1[2] = storyMsg('a2', '다른 글', '다른 제목');
  let s = await st(h);
  assert.deepEqual([s.sns[0].likes, s.sns[0].comments.length, s.comm[0].up, s.sns[0].seeded], [0, 0, 0, false]);
  ended(h, 'a2', { generationType: 'swipe' });
  await until(async () => (await st(h)).sns[0].seeded);
  assert.equal((await st(h)).sns[0].likes, 5);
  h.messages.chat1[2] = storyMsg('a2', '첫 글', '첫 제목');
  assert.equal((await st(h)).sns[0].likes, 3204);
  assert.equal(h.calls.length, 2);
});

test('본편 글 반응: 끄면 저절로 안 부르고, 버튼은 그 글만. 내가 먼저 단 댓글·좋아요는 남음', async () => {
  const h = await storyHost(['[글 1]\n[추천] 40\n[댓글] 목격자: 오']);
  await h.ask('saveCfg', { chatId: 'chat1', cfg: { storyReact: false } });
  h.messages.chat1.push(storyMsg('a2', '지난 글', '지난 제목'));
  ended(h, 'a2'); await h.idle();
  assert.equal(h.calls.length, 0);
  let s = await st(h);
  await h.ask('snsLike', { chatId: 'chat1', postId: s.sns[0].id });
  await h.ask('storyReact', { chatId: 'chat1', postId: s.sns[0].id });
  await until(async () => (await st(h)).sns[0].seeded);
  s = await st(h);
  assert.deepEqual([s.sns[0].likes, s.sns[0].liked, s.comm[0].seeded, h.calls.length], [41, true, false, 1]);
  assert.doesNotMatch(h.calls[0].messages.map((m) => m.content).join('\n'), /\[글 2\] 「/);
});

test('본편 글 반응: 0.13까지 단 댓글(지문 없는 id)은 이어짐', async () => {
  const h = await storyHost([]);
  h.messages.chat1.push(storyMsg('a2', '옛 글', '옛 제목'));
  const f = h.files.get('user1|chats/chat1.json');
  f.sns.meta['s:a2:0'] = { likes: 1, liked: true, comments: [{ id: 'k1', from: 'me', text: '내 댓글' }] };
  const s = await st(h);
  assert.deepEqual([s.sns[0].likes, s.sns[0].comments[0].text], [1, '내 댓글']);
});

// 0.16.0: 반응이 말없이 사라지지 않게 · 반응 더 부르기 · 글과 뉴스 고치기
async function postHost(replies) {
  const h = await storyHost(replies);
  const s = await h.ask('commPost', { chatId: 'chat1', boardId: (await st(h)).boards[0].id, title: '첫 글', text: '본문' });
  await until(async () => !(await st(h)).snsBusy.length);
  return { h, id: s.postId };
}
const quiet = (h) => until(async () => !(await st(h)).snsBusy.length);
const POST1 = '[추천] 5\n[댓글] 주민1 (주민1): 오';

test('댓글 반응: 빈 답·못 읽은 답은 글에 이유가 남고, 다시 부르면 지워짐', async () => {
  const { h, id } = await postHost([POST1, '', '[댓글] 주민2 (주민2): 그건 아님', '음 글쎄요', '(답 없음)']);
  await h.ask('commComment', { chatId: 'chat1', postId: id, text: '진짜?' });
  await quiet(h);
  let s = await st(h);
  assert.equal(s.reactNotes[id].bad, true);
  assert.match(s.reactNotes[id].text, /빈 답/);
  assert.equal(s.comm[0].comments.at(-1).text, '진짜?');
  assert.doesNotMatch(h.calls[1].messages[0].content, /답 없음/); // 내 댓글에는 꼭 답하게
  assert.match(h.calls[1].messages[0].content, /At least one must answer the owner's latest comment/);
  await h.ask('reactMore', { chatId: 'chat1', app: 'comm', postId: id }); // 마지막이 내 댓글 → 답글 다시
  await quiet(h);
  s = await st(h);
  assert.equal(s.reactNotes[id], undefined);
  assert.equal(s.comm[0].comments.at(-1).text, '그건 아님');
  await h.ask('reactMore', { chatId: 'chat1', app: 'comm', postId: id }); await quiet(h);
  assert.match((await st(h)).reactNotes[id].text, /읽지 못/);
  await h.ask('reactMore', { chatId: 'chat1', app: 'comm', postId: id }); await quiet(h);
  s = await st(h);
  assert.deepEqual([s.reactNotes[id].bad, /아무도/.test(s.reactNotes[id].text)], [false, true]);
});

test('댓글 반응: 쓰는 중에 또 단 댓글도 버리지 않음', async () => {
  const { h, id } = await postHost([POST1]);
  let go; const gate = new Promise((r) => { go = r; });
  const answers = ['[댓글] 주민2 (주민2): 하나', '[댓글] 주민3 (주민3): 둘'];
  let n = 0;
  h.api.generate.quiet = async (req) => { h.calls.push(req); const x = answers[n++]; if (n === 1) await gate; return { content: x }; };
  await h.ask('commComment', { chatId: 'chat1', postId: id, text: 'A' });
  await until(() => n === 1);
  await h.ask('commComment', { chatId: 'chat1', postId: id, text: 'B' });
  go();
  await until(() => n === 2); await quiet(h);
  assert.deepEqual((await st(h)).comm[0].comments.map((k) => k.text), ['오', 'A', 'B', '하나', '둘']);
  assert.match(h.calls.at(-1).messages[1].content, /B/);
});

test('반응 더 부르기: 추천은 줄지 않고 댓글이 이어짐, SNS도 됨', async () => {
  const { h, id } = await postHost([POST1, '[추천] 3\n[댓글] 주민4 (주민4): 뒷북', '[글 1]\n[추천] 9\n[댓글] 목격자: 오', '[좋아요] 30\n[댓글] 목격자: 또 옴']);
  await h.ask('reactMore', { chatId: 'chat1', app: 'comm', postId: id }); await quiet(h);
  let s = await st(h);
  assert.deepEqual([s.comm[0].up, s.comm[0].comments.length], [5, 2]);
  assert.match(h.calls[1].messages[0].content, /new upvote total \(now 5/);
  h.messages.chat1.push({ id: 'a2', role: 'assistant', content: '본문\n<connect>\nSNS 콜백: 자료 정리\n</connect>' });
  const sid = (await st(h)).sns[0].id;
  await h.ask('reactMore', { chatId: 'chat1', app: 'sns', postId: sid }); await quiet(h);
  await until(async () => (await st(h)).sns[0].seeded);
  await h.ask('reactMore', { chatId: 'chat1', app: 'sns', postId: sid }); await quiet(h);
  s = await st(h);
  assert.deepEqual([s.sns[0].likes, s.sns[0].comments.map((k) => k.text)], [30, ['오', '또 옴']]);
});

test('글·뉴스 고치기: 폰 글, 본편 글(다시 뽑으면 안 붙음), 열어 본 기사 본문', async () => {
  const { h, id } = await postHost([POST1, '[뉴스 -5] 데일리: 본명 실린 기사 | 요약', '[페이지] 본명 실린 기사 | 데일리\n본문에 본명']);
  let s = await h.ask('commEdit', { chatId: 'chat1', postId: id, title: '고친 글', text: '고친 본문' });
  assert.deepEqual([s.comm[0].title, s.comm[0].text, s.comm[0].comments.length], ['고친 글', '고친 본문', 1]);
  await assert.rejects(h.ask('commEdit', { chatId: 'chat1', postId: id, title: ' ' }), /제목/);
  const msg = (t) => ({ id: 'a2', role: 'assistant', content: `본문\n<connect>\n커뮤 동네/ㅇㅇ(주민): ${t} | 원문\n뉴스 일보: ${t} | 요약\n</connect>` });
  h.messages.chat1.push(msg('원래'));
  s = await st(h);
  const p = s.comm.find((x) => x.src === 'story'); const n = s.web.news.find((x) => x.from === 'story');
  await h.ask('commEdit', { chatId: 'chat1', postId: p.id, title: '폰에서 고침', text: '새 본문' });
  s = await h.ask('newsEdit', { chatId: 'chat1', newsId: n.id, title: '고친 뉴스', desc: '고친 요약' });
  assert.equal(s.comm.find((x) => x.src === 'story').title, '폰에서 고침');
  assert.equal(s.web.news.find((x) => x.from === 'story').title, '고친 뉴스');
  await h.ask('commUp', { chatId: 'chat1', postId: p.id });
  h.messages.chat1[2] = msg('다시 뽑음');
  s = await st(h);
  assert.deepEqual([s.comm.find((x) => x.src === 'story').title, s.web.news.find((x) => x.from === 'story').title], ['다시 뽑음', '다시 뽑음']);
  h.messages.chat1[2] = msg('원래');
  assert.equal((await st(h)).comm.find((x) => x.src === 'story').title, '폰에서 고침');
  await h.ask('newsRefresh', { chatId: 'chat1' }); await quiet(h);
  const ph = (await st(h)).web.news.find((x) => x.from === 'phone');
  const r = await h.ask('webOpen', { chatId: 'chat1', newsId: ph.id }); await quiet(h);
  s = await h.ask('newsEdit', { chatId: 'chat1', newsId: ph.id, title: '이름 뺀 기사', desc: '새 요약', body: '이름 뺀 본문' });
  const pg = s.web.pages.find((x) => x.id === r.pageId);
  assert.deepEqual([s.web.news.find((x) => x.id === ph.id).title, pg.title, pg.body], ['이름 뺀 기사', '이름 뺀 기사', '이름 뺀 본문']);
});
