// 가짜 호스트로 백엔드 흐름 확인(실제 Lumiverse·모델 호출 없음). 실행: node --test test/backend.mock.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { start } from '../src/backend.js';

function fakeHost({ replies = [] } = {}) {
  const files = new Map();
  const handlers = {};
  const sent = [];
  const calls = [];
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
    chat: { getMessages: async (id) => structuredClone(messages[id] || []) },
    characters: { get: async (id) => chars[id] || null },
    personas: { get: async (id) => (id === persona.id ? persona : null), getActive: async () => persona },
    connections: { list: async () => [] },
    generate: {
      quiet: async (req) => { calls.push(req); return { content: replyQueue.shift() ?? '(답 없음)' }; },
      raw: async (req) => { calls.push(req); return { content: replyQueue.shift() ?? '(답 없음)' }; },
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
  return { api, handlers, sent, calls, files, messages, chats, ask, idle, setPersona: (p) => { persona = p; } };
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
  assert.match(inj, /지금: 2026-03-14 23:43/);
  assert.match(inj, /마지막 장면 뒤 폰에서 3분 흐름/);
  assert.match(inj, /23:43 콜백: 판 다 식었다/);
  assert.match(inj, /아는 사람: 나, 콜백/);
  // 다음 본편 응답이 새 시각을 적으면 그게 기준
  h.messages.chat1.push({ id: 'u2', role: 'user', content: '들어감' }, { id: 'a2', role: 'assistant', content: '본문\n<connect>\n시간: 23:55\n</connect>' });
  s = await h.ask('state', { chatId: 'chat1' });
  assert.equal(s.clock.full, '2026-03-14 23:55');
  assert.equal(s.clock.since, 0);
  // 표시 처리: 블록 숨기고 폰 알림 줄
  const shown = await h.handlers.process({ origin: 'render', content: h.messages.chat1[1].content, isUser: false, chatId: 'chat1' });
  assert.equal(shown.content, '어, 왔네.\n\n*📱 23:40 · 폰 메시지 1통 (콜백)*');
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
  assert.match(inj, /폰 기억\(지난 폰 대화 정리\):\n- \[3\/14 23:4x · DM 콜백\] 토요일 밤 세션/);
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
  assert.match(out.at(-1).content, /하루: 야식 먹는 중 \[사진: 컵라면\]/);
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
    if (/SNS 피드를 채운다/.test(sys)) { asked.push({ k: 'feed', sys }); return { content: '[글 -10] 망고: 고양이 밥 줌\n[글 -3] 편의점알바: 오늘 폐기 많다\n[댓글] 지나가던사람: ㅋㅋ' }; }
    if (/먼저 연락할지/.test(sys)) { asked.push({ k: 'dm', sys, user: req.messages[1].content }); return { content: 'DM 콜백: 야 자냐\nDM 콜백: 아니 그냥\nDM 하루: 내가 보낸 척\n문자 없는사람: 누구게' }; }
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
  assert.match(asked[0].sys, /\[자주\] 콜백, 망고\(@mango_cat\)·조연/);
  assert.match(asked[0].sys, /군중\(이름 모를 계정\)은 쓰지 않는다/);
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
    assert.match(asked.find((a) => a.k === 'dm').sys, /이야기 속 시간 1시간 30분 흐름/);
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
