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
    on: () => () => {},
  };
  const ask = async (type, extra = {}) => {
    const requestId = `r${Math.random()}`;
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
