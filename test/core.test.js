// 커넥트폰 핵심 로직 단위 시험. 실행: node --test test/core.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseStoryTime, parseStoryTimeEx, parseSgBlock, fmtFull, fmtLabel, mkMin, parseBlock, foldChat, stripBlocks, cleanPhone, clockNow, logAdd, logSet,
  buildView, threadKey, parseReply, buildInjection, organizeTargets, parseNotes, blockSummary, cleanServer,
  addLog, stripLog, renderLog, hasLog, cleanMe, cleanPerson, threadLines, buildReplyMessages,
  dramaturgOf, readDramaturg,
  cleanWorld, parseWorldGuide, worldBlock, worldDevice, buildWorldMessages, cleanTheme, parsePack, packText, packNote, cleanBoard,
} from '../src/core.js';

test('이야기 시각 읽기', () => {
  const t = parseStoryTime('2026-03-14 23:40');
  assert.equal(fmtFull(t), '2026-03-14 23:40');
  assert.equal(fmtLabel(t), '3월 14일 (토) 23:40');
  assert.equal(fmtFull(parseStoryTime('2026년 3월 14일 오후 11시 40분')), '2026-03-14 23:40');
  assert.equal(fmtFull(parseStoryTime('3/15 새벽 1:05', t)), '2026-03-15 01:05');
  // 시각만: 앞보다 이르면 다음 날
  assert.equal(fmtFull(parseStoryTime('00:20', t)), '2026-03-15 00:20');
  assert.equal(fmtFull(parseStoryTime('23:55 (통화 중)', t)), '2026-03-14 23:55');
  assert.equal(parseStoryTime('23:55'), null); // 기준 없음
  assert.equal(parseStoryTime('대충 밤'), null);
  // 이야기 속 먼 연도
  assert.equal(fmtFull(parseStoryTime('1024-02-03 08:00')), '1024-02-03 08:00');
});

test('블록 읽기: 시간·장소·DM·채널·상태·보이스', () => {
  const c = parseBlock(`시간: 2026-03-14 23:40
장소: 내 방
DM 콜백: 야 자냐
DM 나→콜백: 아직
문자 엄마: 밥은
채널 새벽 세 시 길드/#잡담 망고: ㅋㅋㅋ
상태 콜백: 방해금지 마감 중
보이스 새벽 세 시 길드/#세션방: 콜백, 망고`);
  assert.deepEqual(c.map((x) => x.k), ['time', 'place', 'msg', 'msg', 'msg', 'msg', 'status', 'voice']);
  assert.equal(c[3].from, '나'); assert.equal(c[3].to, '콜백');
  assert.equal(c[4].kind, 'sms');
  assert.equal(c[5].server, '새벽 세 시 길드'); assert.equal(c[5].channel, '잡담'); assert.equal(c[5].from, '망고');
  assert.equal(c[6].status, '방해금지'); assert.equal(c[6].msg, '마감 중');
  assert.deepEqual(c[7].names, ['콜백', '망고']);
});

const chat = () => [
  { id: 'u1', role: 'user', content: '접속' },
  { id: 'a1', role: 'assistant', content: '본문\n<connect>\n시간: 2026-03-14 23:40\n장소: 내 방\nDM 콜백: 왔냐\n</connect>' },
  { id: 'u2', role: 'user', content: '응' },
  { id: 'a2', role: 'assistant', content: '본문2\n<connect>\n시간: 23:50\n</connect>' },
];

test('채팅 접기: 마지막 시각이 기준점, 블록은 화면에서 지움', () => {
  const f = foldChat(chat());
  assert.equal(fmtFull(f.clockMin), '2026-03-14 23:50');
  assert.equal(f.anchorIdx, 3);
  assert.equal(f.place, '내 방');
  assert.equal(f.story.length, 1);
  assert.equal(fmtFull(f.story[0].at), '2026-03-14 23:40');
  assert.equal(stripBlocks(chat()[1].content), '본문');
  // 스와이프로 마지막 응답이 바뀌면 그 블록은 사라짐
  const c2 = chat(); c2[3] = { id: 'a2', role: 'assistant', content: '블록 없는 응답' };
  assert.equal(fmtFull(foldChat(c2).clockMin), '2026-03-14 23:40');
});

test('지금 시각 = 기준점 + 폰에서 흐른 시간, 새 응답이 오면 새 기준점', () => {
  const msgs = chat();
  let f = foldChat(msgs);
  const phone = cleanPhone({});
  logAdd(phone, f, 1, '보냄'); logAdd(phone, f, 1, '보냄'); logAdd(phone, f, 30, '굴리기');
  assert.equal(phone.clockLog.length, 2); // 같은 이유 연속은 합침
  let c = clockNow(f, phone);
  assert.equal(fmtFull(c.min), '2026-03-15 00:22');
  assert.equal(c.since, 32);
  logSet(phone, f, { place: '편의점' });
  assert.equal(clockNow(f, phone).place, '편의점');
  // 다음 본편 응답이 새 시각을 적음 → 폰 흐름은 그 안에 반영된 것으로 봄
  msgs.push({ id: 'u3', role: 'user', content: '나감' }, { id: 'a3', role: 'assistant', content: 'x<connect>시간: 00:40\n장소: 편의점 앞</connect>' });
  f = foldChat(msgs);
  c = clockNow(f, phone);
  assert.equal(fmtFull(c.min), '2026-03-15 00:40');
  assert.equal(c.since, 0);
  assert.equal(c.place, '편의점 앞');
});

test('시각이 아직 없으면 보정으로 시작', () => {
  const f = foldChat([{ id: 'u1', role: 'user', content: 'hi' }]);
  const phone = cleanPhone({});
  assert.equal(clockNow(f, phone).known, false);
  logSet(phone, f, { min: mkMin(2026, 5, 1, 9, 0) });
  logAdd(phone, f, 5, '보냄');
  assert.equal(fmtFull(clockNow(f, phone).min), '2026-05-01 09:05');
});

const basePhone = () => cleanPhone({
  me: { name: '하루', nick: '하루' },
  people: { 'c:cb': { id: 'c:cb', name: '콜백', characterId: 'cb' }, 'n:mg': { id: 'n:mg', name: '망고' } },
  servers: [{ id: 's1', name: '새벽 세 시 길드', channels: [{ id: 'g', name: '잡담' }, { id: 'v', name: '세션방', kind: 'voice' }], members: ['c:cb', 'n:mg'] }],
  msgs: [{ id: 'm1', thread: 'dm:c:cb', from: 'me', text: '나 왔어', after: 'a1', afterIdx: 1, seq: 1, at: mkMin(2026, 3, 14, 23, 45) }],
  seq: 1,
});

test('보기: 본편 메시지와 폰 메시지를 채팅 순서대로 합침, 처음 보는 사람은 임시', () => {
  const msgs = chat();
  msgs[3].content = 'y<connect>시간: 23:50\n채널 새벽 세 시 길드/#잡담 망고: ㅋㅋ\nDM 이상한사람: 누구?\n보이스 새벽 세 시 길드/#세션방: 콜백\n상태 콜백: 자리비움</connect>';
  const phone = basePhone();
  const v = buildView(phone, foldChat(msgs), '하루');
  const dm = v.threads[threadKey.dm('c:cb')];
  assert.deepEqual(dm.map((m) => m.text), ['왔냐', '나 왔어']);
  assert.equal(v.threads[threadKey.ch('s1', 'g')][0].from, 'n:mg');
  assert.ok(v.people['x:이상한사람']?.auto);
  assert.deepEqual(v.voice['s1:v'], ['c:cb']);
  assert.equal(v.statuses['c:cb'].status, '자리비움');
});

test('답장 줄 읽기: 참가자만, 분, 이어진 줄', () => {
  const phone = basePhone();
  const v = buildView(phone, foldChat(chat()), '하루');
  const r = parseReply('[+2] 콜백: 늦었네\n그래도 왔으니 됐다\n[+0] 망고: 나도 있음\n아무개: 끼어듦\n(답 없음)', v, ['c:cb', 'n:mg']);
  assert.deepEqual(r.map((x) => [x.from, x.text, x.add]), [['c:cb', '늦었네', 2], ['c:cb', '그래도 왔으니 됐다', 0], ['n:mg', '나도 있음', 0]]);
  assert.deepEqual(parseReply('(답 없음)', v, ['c:cb']), []);
});

test('본편에 넣는 글: 지금 시각·아는 사람·기록 방법', () => {
  const phone = basePhone();
  const f = foldChat(chat());
  const v = buildView(phone, f, '하루');
  const text = buildInjection({ view: v, phone, fold: f, clock: clockNow(f, phone), personaName: '하루' });
  assert.match(text, /Now: 2026-03-14 23:50/);
  assert.match(text, /\[DM 콜백 — known to: 나, 콜백\]/);
  assert.match(text, /23:45 하루: 나 왔어/);
  assert.match(text, /<connect>\n시간: YYYY-MM-DD HH:MM/);
});

test('기억 정리 대상과 줄 읽기', () => {
  const phone = basePhone();
  for (let i = 2; i <= 12; i++) phone.msgs.push({ id: `m${i}`, thread: 'dm:c:cb', from: 'me', text: `t${i}`, seq: i, after: 'a1', afterIdx: 1, at: null });
  assert.equal(organizeTargets(phone, 8).length, 4);
  assert.deepEqual(parseNotes('- [3/14 · DM 콜백] 토요일 세션 약속\n2) 망고는 고양이를 키움\n\n설명'), ['[3/14 · DM 콜백] 토요일 세션 약속', '망고는 고양이를 키움']);
});

test('블록 요약 줄과 서버 정리', () => {
  assert.equal(blockSummary('x<connect>시간: 2026-03-14 23:40\nDM 콜백: 야</connect>'), '📱 23:40 · 폰 메시지 1통 (콜백)');
  assert.equal(blockSummary('x<connect>시간: 23:40</connect>'), '');
  const s = cleanServer({ name: '길드', channels: [{ name: '#세션 방', kind: 'voice' }] });
  assert.equal(s.channels[0].name, '일반');
  assert.equal(s.channels[1].name, '세션-방');
});

test('스토리그룹 상태 블록: 시간·장소를 같은 시계로', () => {
  assert.deepEqual(parseSgBlock('시간: 2026년 11월 15일(일) 23:10\n장소: 편의점 앞\n관계: 서먹함'), { time: '2026년 11월 15일(일) 23:10', place: '편의점 앞' });
  // 대략 시각
  const base = mkMin(2026, 11, 15, 12, 0);
  assert.deepEqual(parseStoryTimeEx('2026년 11월 15일(일) 저녁 무렵', null), { min: mkMin(2026, 11, 15, 19, 0), approx: true });
  assert.deepEqual(parseStoryTimeEx('늦은 밤', base), { min: mkMin(2026, 11, 15, 23, 0), approx: true });
  assert.deepEqual(parseStoryTimeEx('새벽', mkMin(2026, 11, 15, 23, 0)), { min: mkMin(2026, 11, 16, 4, 0), approx: true });
  assert.equal(parseStoryTimeEx('저녁', null), null);
  assert.equal(parseStoryTimeEx('2026-11-15 19:30', null).approx, false);
  const msgs = [
    { id: 'a1', role: 'assistant', content: '본문\n<state_update>\n시간: 2026년 11월 15일(일) 저녁 무렵\n장소: 편의점 앞\n</state_update>' },
    { id: 'u1', role: 'user', content: '응' },
    { id: 'a2', role: 'assistant', content: '본문2\n<state_update>\n시간: 2026년 11월 15일(일) 21:05\n장소: 내 방\n' }, // 닫는 태그 없음
  ];
  let f = foldChat(msgs.slice(0, 1));
  assert.equal(f.storyGroup, true);
  assert.equal(f.clockSrc, 'story_group');
  assert.equal(f.approx, true);
  assert.equal(fmtFull(f.clockMin), '2026-11-15 19:00');
  f = foldChat(msgs);
  assert.equal(fmtFull(f.clockMin), '2026-11-15 21:05');
  assert.equal(f.approx, false);
  assert.equal(f.place, '내 방');
  assert.equal(f.anchorIdx, 2);
  // 같은 응답에 둘 다 있으면 커넥트폰 블록이 먼저
  f = foldChat([{ id: 'a1', role: 'assistant', content: 'x\n<state_update>\n시간: 2026-11-15 10:00\n</state_update>\n<connect>\n시간: 2026-11-15 10:30\nDM 콜백: 야\n</connect>' }]);
  assert.equal(fmtFull(f.clockMin), '2026-11-15 10:30');
  assert.equal(f.story[0].text, '야');
  // 폰에서 흐른 시간은 스토리그룹 기준점 뒤에 더해짐, 주입은 스토리그룹 안내로
  const phone = cleanPhone({ chatId: 'c', me: { nick: '하루' } });
  f = foldChat(msgs);
  logAdd(phone, f, 30, '시간 굴리기');
  const clock = clockNow(f, phone);
  assert.equal(fmtFull(clock.min), '2026-11-15 21:35');
  const view = buildView(phone, f, '하루');
  const text = buildInjection({ view, phone, fold: f, clock, personaName: '하루', recentLimit: 30 });
  assert.match(text, /Now: 2026-11-15 21:35/);
  assert.match(text, /Story Group state block/);
  assert.doesNotMatch(text, /시간: YYYY-MM-DD HH:MM/);
  // 답장 생성에 넘기는 본편 글에서는 상태 블록을 뺀다
  assert.equal(stripBlocks('본문\n<state_update>\n시간: x\n</state_update>'), '본문');
});

test('SNS: 본편 블록·피드 줄·반응 줄', async () => {
  const { parseFeed, parseReactions, buildSnsView, cleanTheme } = await import('../src/core.js');
  const f = foldChat([{ id: 'a1', role: 'assistant', content: 'x\n<connect>\n시간: 2026-03-14 23:40\nSNS 콜백: 마감 끝 [사진: 모니터 세 대]\n</connect>' }]);
  assert.equal(f.sns.length, 1);
  assert.equal(f.sns[0].photo, '모니터 세 대');
  const posts = parseFeed('[글 -2시간] 콜백: 오늘 세션 준비\n대사 써야 됨\n[사진] 주사위\n[좋아요] 7\n[댓글] 망고: 화이팅\n[댓글] 하루: 나도 감\n아무 말\n[글] 이상한줄');
  assert.equal(posts.length, 1);
  assert.equal(posts[0].ago, 120);
  assert.equal(posts[0].text, '오늘 세션 준비\n대사 써야 됨');
  assert.equal(posts[0].comments.length, 2);
  assert.deepEqual(parseReactions('[좋아요] 1,204\n[댓글] 콜백: ㅋㅋ'), { likes: 1204, comments: [{ name: '콜백', text: 'ㅋㅋ' }] });
  const phone = cleanPhone({ chatId: 'c', me: { nick: '하루' }, people: { 'c:cb': { id: 'c:cb', name: '콜백' } }, sns: { posts: [{ id: 'p1', from: 'me', text: '야식', at: f.clockMin + 5, seq: 1 }] } });
  const view = buildView(phone, f, '하루');
  const feed = buildSnsView(phone, f, view, '하루');
  assert.deepEqual(feed.map((p) => [p.from, p.src]), [['me', 'phone'], ['c:cb', 'story']]);
  assert.deepEqual(cleanTheme({ style: 'cartoon', palette: 'peach', frame: 'nope' }).frame, 'silver');
  const inj = buildInjection({ view, phone, fold: f, clock: clockNow(f, phone), personaName: '하루', sns: feed });
  assert.match(inj, /New on the phone \(not summarized yet\):\n- \[SNS\] 하루: 야식/);
  assert.match(inj, /SNS 이름: 글 \[사진: 설명\]/);
});

test('웹: 줄 읽기·본편 뉴스·주입', async () => {
  const { parseResults, parseNews, parsePage, cleanWeb, buildNewsView, webHistory } = await import('../src/core.js');
  assert.deepEqual(parseResults('[결과] 권태오 - 위키 | wiki.kr | 인디 개발자\n1. 콜백 블로그 | blog.kr | 후기\n아무 말\n제목만 | 요약만'), [
    { title: '권태오 - 위키', site: 'wiki.kr', desc: '인디 개발자' }, { title: '콜백 블로그', site: 'blog.kr', desc: '후기' }, { title: '제목만', site: '', desc: '요약만' }]);
  assert.deepEqual(parseNews('[뉴스 -30] 한빛일보: 폭설 | 출근길 주의\n[뉴스 -2시간] 연합: 게임쇼 개막\n잡담'), [
    { src: '한빛일보', title: '폭설', desc: '출근길 주의', ago: 30 }, { src: '연합', title: '게임쇼 개막', desc: '', ago: 120 }]);
  assert.deepEqual(parsePage('```\n[페이지] 권태오 | wiki.kr\n## 개요\n인디 개발자.\n\n\n\n- 콜백\n```'), { title: '권태오', site: 'wiki.kr', body: '## 개요\n인디 개발자.\n\n- 콜백' });
  assert.equal(parsePage('그냥 본문').body, '그냥 본문');
  const fold = foldChat([{ id: 'a1', role: 'assistant', content: '본문\n<connect>\n시간: 2026-03-14 23:40\n뉴스 한빛일보: 게임사 화재 | 인명 피해 없음\n</connect>' }]);
  assert.deepEqual(fold.news.map((n) => [n.src, n.title, n.desc]), [['한빛일보', '게임사 화재', '인명 피해 없음']]);
  assert.match(blockSummary('<connect>\n뉴스 한빛일보: 게임사 화재\n</connect>'), /뉴스 1개/);
  const phone = cleanPhone({ me: { name: '하루', nick: '하루' }, web: { searches: [{ id: 'w1', q: '콜백 마감', results: [], at: mkMin(2026, 3, 14, 23, 10), seq: 1 }], pages: [{ id: 'p1', key: 'r:x', title: '마감 버티는 법', site: 'blog.kr', desc: '커피', at: mkMin(2026, 3, 14, 23, 12), seq: 2, mark: true }], news: [{ id: 'n1', src: '연합', title: '폭설', at: mkMin(2026, 3, 14, 22, 0), seq: 3 }] } }, 'c1');
  assert.equal(phone.seq, 3);
  assert.deepEqual(webHistory(phone).map((h) => h.kind), ['page', 'search']);
  assert.deepEqual(cleanWeb({ pages: [{ title: '' }], searches: [{ q: ' ' }] }), { searches: [], pages: [], news: [], newsEdit: {}, newsAt: null });
  const news = buildNewsView(phone, fold);
  assert.deepEqual(news.map((n) => n.title), ['게임사 화재', '폭설']);
  const view = buildView(phone, fold, '하루');
  const inj = buildInjection({ view, phone, fold, clock: clockNow(fold, phone), personaName: '하루', news });
  assert.match(inj, /- \[웹·나만 앎\] 검색 "콜백 마감"\n- \[웹·나만 앎\] 열어봄 「마감 버티는 법」\n- \[뉴스\] 연합: 폭설/);
  assert.doesNotMatch(inj, /게임사 화재/);  // 본편에서 나온 뉴스는 이미 본편에 있다
  assert.match(inj, /뉴스 언론사: 제목 \| 요약/);
});

test('본편 기록 <cp_log>: 붙이기·이어 붙이기·지우기·화면 표시', () => {
  let c = addLog('어, 왔네.\n<connect>\n시간: 23:40\n</connect>', ['📱 23:41 · DM 콜백 → 콜백: "늦었네"']);
  c = addLog(c, ['📱 23:50 · SNS 새 글 2개 (망고)']);
  assert.ok(hasLog(c));
  assert.equal((c.match(/<cp_log>/g) || []).length, 1);
  assert.equal(stripLog(c), '어, 왔네.\n<connect>\n시간: 23:40\n</connect>');
  assert.equal(stripBlocks(c), '어, 왔네.');
  const r = renderLog(stripBlocks(c) + c.slice(c.indexOf('\n\n<cp_log>')));
  assert.match(r, /^어, 왔네\.\n\n> 📱 23:41/);
  assert.match(r, /> 📱 23:50 · SNS 새 글 2개 \(망고\)$/);
  // 오래된 줄은 밀려남
  let many = '본문';
  for (let i = 0; i < 15; i++) many = addLog(many, [`줄${i}`]);
  assert.equal(stripLog(many), '본문');
  assert.ok(!many.includes('줄2\n') && many.includes('줄14'));
});

test('프로필 사진: 주소·올린 그림만, 배너 색', () => {
  assert.equal(cleanMe({ name: '하루', avatar: 'https://x.test/a.png', banner: '#112233' }).avatar, 'https://x.test/a.png');
  assert.equal(cleanMe({ name: '하루', avatar: 'javascript:alert(1)' }).avatar, '');
  assert.equal(cleanMe({ name: '하루', avatar: 'data:image/jpeg;base64,AAAA' }).avatar, 'data:image/jpeg;base64,AAAA');
  assert.equal(cleanMe({ name: '하루', banner: 'red' }).banner, '');
  assert.equal(cleanPerson({ name: '망고', avatar: '/api/v1/images/1' }).avatar, '/api/v1/images/1');
});

test('메신저: 답글·반응·고정이 보기·기록·답장 요청에 들어감, 반응 줄 읽기', () => {
  const phone = cleanPhone({ ...basePhone(), marks: { m1: { pin: true, react: { '👍': ['c:cb'] } }, bad: { react: { '<b>': ['me'] } } } });
  phone.msgs.push({ id: 'm2', thread: 'dm:c:cb', from: 'c:cb', text: '@하루 왜 이제 와', re: 'm1', after: 'a1', afterIdx: 1, seq: 2, at: mkMin(2026, 3, 14, 23, 46) });
  const v = buildView(cleanPhone(phone), foldChat(chat()), '하루');
  const dm = v.threads[threadKey.dm('c:cb')];
  const m1 = dm.find((m) => m.id === 'm1');
  assert.equal(m1.pin, true);
  assert.deepEqual(m1.react, { '👍': ['c:cb'] });
  assert.ok(!cleanPhone(phone).marks.bad);
  const lines = threadLines(v, phone, dm);
  assert.match(lines, /📌하루: 나 왔어 \[reactions: 👍 콜백\]/);
  assert.match(lines, /콜백: \(↪ reply to 하루: "나 왔어"\) @하루 왜 이제 와/);
  const req = buildReplyMessages({ view: v, phone, key: 'dm:c:cb', cards: [], personaText: '', recentStory: '', clock: { known: false }, personaName: '하루' });
  assert.match(req[0].content, /반응 Name: 👍/);
  assert.match(req[0].content, /@Name/);
  assert.match(req[1].content, /Pinned in this chat\]\n- 하루: 나 왔어/);
  const r = parseReply('반응 콜백: 😂\n[+1] 콜백: ㅋㅋ 알았어\n반응 아무개: 👍\n반응 콜백: abc', v, ['c:cb']);
  assert.deepEqual(r.map((x) => [x.from, x.react || '', x.text]), [['c:cb', '😂', ''], ['c:cb', '', 'ㅋㅋ 알았어']]);
});

test('폰 흐름·본편 기억: 정리 전 소식·대상·읽기·배경', async () => {
  const { flowPending, flowBrief, storyTargets, parseStory, storyContext, buildReplyMessages, PROMPTS } = await import('../src/core.js');
  const phone = cleanPhone({ me: { name: '하루', nick: '하루' }, people: { 'c:cb': { id: 'c:cb', name: '콜백' } } }, 'c1');
  const sns = [
    { id: 'p1', from: 'me', text: '야식', photo: '컵라면', src: 'phone', comments: [{ from: 'c:cb', text: '또?' }] },
    { id: 's1', from: 'c:cb', text: '본편 글', src: 'story', comments: [] },
  ];
  let pend = flowPending(phone, sns, [], []);
  assert.deepEqual(pend.sns.map((x) => x.p.id), ['p1']); // 본편에서 나온 글은 댓글이 없으면 뺀다
  assert.equal(pend.count, 2); // 글 1 + 댓글 1
  const view = buildView(phone, foldChat([]), '하루');
  assert.deepEqual(flowBrief(view, phone, pend), ['- [SNS] 하루: 야식 [사진: 컵라면] (새 댓글 1)']);
  // 정리한 뒤에는 새 댓글이 붙을 때만 다시
  phone.flow.cov = pend.cov;
  assert.equal(flowPending(phone, sns, [], []).count, 0);
  sns[0].comments.push({ from: 'c:cb', text: 'ㅋㅋ' });
  assert.match(flowBrief(view, phone, flowPending(phone, sns, [], []))[0], /\(새 댓글 1\)$/);
  // 본편 기억 대상: 기억한 곳 다음부터, 최근 keep개 빼고
  const msgs = Array.from({ length: 10 }, (_, i) => ({ id: `m${i}`, role: i % 2 ? 'assistant' : 'user', content: `장면 ${i}` }));
  assert.deepEqual(storyTargets(msgs, phone.story, 4).map((m) => m.id), ['m0', 'm1', 'm2', 'm3', 'm4', 'm5']);
  assert.deepEqual(storyTargets(msgs, { ...phone.story, upto: 'm3' }, 4).map((m) => m.id), ['m4', 'm5']);
  assert.deepEqual(storyTargets(msgs, { ...phone.story, upto: '지워짐', uptoIdx: 4 }, 4).map((m) => m.id), ['m5']);
  assert.deepEqual(parseStory('```\n## 세계\n- 서울\n1. 길드 「새벽 세 시」\n[줄거리]:\n- 하루가 지각했다\n- ㅇ\n```'), { world: ['서울', '길드 「새벽 세 시」'], plot: ['하루가 지각했다'] });
  // 배경: 세계 + 줄거리 + 폰 흐름(나만 아는 웹 제외) + 최근 장면
  phone.story.world = ['서울'];
  phone.story.plot = ['하루가 지각했다'];
  phone.flow.lines = ['23:40 · [SNS] 콜백이 하루 야식 글에 "또?"', '23:41 · [웹] 하루가 콜백을 검색 (나만 앎)'];
  const ctx = storyContext(phone, '하루: 안녕');
  assert.equal(ctx, '(World)\n- 서울\n\n(Plot so far)\n- 하루가 지각했다\n\n(Recent flow on the phone — SNS, community, news)\n- 23:40 · [SNS] 콜백이 하루 야식 글에 "또?"\n\n(Recent scenes, verbatim)\n하루: 안녕');
  assert.equal(storyContext(cleanPhone({}, 'c2'), ''), '');
  // 여럿이 보는 글(open)에는 「(○○만 앎)」 줄을 주지 않는다. DM에는 그대로
  const secret = { ...phone, story: { ...phone.story, world: ['서울', '하루는 가면 영웅이다 (하루만 앎)'], plot: ['하루가 지각했다', '하루가 몰래 변신했다(하루만 앎)'] } };
  assert.match(storyContext(secret, ''), /가면 영웅[\s\S]*몰래 변신/);
  assert.doesNotMatch(storyContext(secret, '', { open: true }), /가면 영웅|몰래 변신/);
  assert.match(storyContext(secret, '', { open: true }), /서울[\s\S]*지각했다/);
  for (const k of ['feed', 'snsReact', 'storyReact', 'board', 'commReact', 'search', 'page', 'news']) assert.match(PROMPTS[k], /Writers here know only what was public/, k);
  // 답장 지침: 메신저처럼 짧게
  const sys = buildReplyMessages({ view, phone, key: 'dm:c:cb', personaName: '하루', cards: {}, recentStory: ctx, clock: { known: false } }).map((m) => m.content).join('\n');
  assert.match(sys, /usually one sentence per message/);
  assert.match(sys, /\[Story — world, plot, recent scenes[^\n]*\n\(World\)\n- 서울/);
});

test('지침: 영문 기본값·자리 채우기·덮어쓰기', async () => {
  const { PROMPTS, PROMPT_INFO, fillPrompt, cleanPrompts, buildNewsMessages } = await import('../src/core.js');
  assert.deepEqual(Object.keys(PROMPT_INFO).sort(), Object.keys(PROMPTS).sort());
  for (const [k, t] of Object.entries(PROMPTS)) {
    assert.doesNotMatch(t, /[가-힣]{2,}(?:다|요)\./, `${k}: 지침은 영문`);
    for (const v of t.match(/\{\{(\w+)\}\}/g) || []) assert.ok(v.slice(2, -2) in PROMPT_INFO[k].vars, `${k}: ${v} 설명`);
  }
  // 자리만 있는 줄은 값이 비면 빠지고, 줄 안의 자리는 빈 글자로
  const t = fillPrompt('feed', { owner: '하루', cast: '[자주] 콜백', crowd: '', snsWorld: '', count: '2-3' });
  assert.match(t, /^You fill the SNS feed on 하루's phone/);
  assert.match(t, /people the owner follows\.\nWho can post[^\n]*: \[자주\] 콜백\nWrite 2-3 new posts/);
  // 덮어쓰기: 있으면 그걸, 비었으면 기본값
  assert.equal(fillPrompt('organize', {}, { organize: 'Short. {{x}}\n{{x}}\nEnd' }), 'Short. \nEnd');
  assert.equal(fillPrompt('organize', {}, { organize: '  ' }), PROMPTS.organize);
  assert.deepEqual(cleanPrompts({ organize: PROMPTS.organize, flow: 'Mine', nope: 'x', reply: 3 }), { flow: 'Mine' });
  const phone = cleanPhone({ me: { name: '하루', nick: '하루' } }, 'c1');
  const msgs = buildNewsMessages({ view: buildView(phone, foldChat([]), '하루'), phone, recentStory: '', clock: { known: false }, personaName: '하루', news: [], prompts: { news: 'Headlines for {{owner}} in {{world}}.' } });
  assert.match(msgs[0].content, /^Headlines for 하루 in the same world and era as the story/);
});

// ── 0.10.0: 종류별 설정·인물 카드 ──
import { castCard, personCard, presetText, systemExtras, addSystem, isCnModel, kindOf, KIND_IDS, cleanKinds, cleanPresetPicks, GUIDES, PROMPTS } from '../src/core.js';

test('종류: 지침 키마다 하나의 종류, 본편 주입·말투 지침은 종류 없음', () => {
  assert.deepEqual(KIND_IDS, ['msg', 'sns', 'comm', 'web', 'memo']);
  assert.deepEqual(['reply', 'proactive', 'feed', 'snsReact', 'board', 'commReact', 'search', 'page', 'news', 'organize', 'flow', 'story'].map(kindOf), ['msg', 'msg', 'sns', 'sns', 'comm', 'comm', 'web', 'web', 'web', 'memo', 'memo', 'memo']);
  assert.equal(kindOf('inject'), '');
  assert.equal(kindOf('voice'), '');
  const k = cleanKinds({ msg: { connectionId: 'a', koGuide: 'on', extra: '짧게' }, sns: { koGuide: '이상' }, zzz: {} });
  assert.deepEqual(Object.keys(k), KIND_IDS);
  assert.deepEqual(k.msg, { connectionId: 'a', koGuide: 'on', extra: '짧게' });
  assert.equal(k.sns.koGuide, 'auto');
  assert.deepEqual(cleanPresetPicks([{ presetId: 'p', blockId: 'b', kinds: ['msg', 'zz', 'msg'] }, { presetId: 'p', blockId: 'c', kinds: [] }]).map((p) => p.kinds), [['msg']]);
});

test('중국 쪽 모델 판별', () => {
  assert.equal(isCnModel({ name: '[SNS·휴대폰·구독] DeepSeek V4.1 Flash', model: 'deepseek-v4.1-flash' }), true);
  assert.equal(isCnModel({ name: 'Qwen 3', model: 'qwen3-max' }), true);
  assert.equal(isCnModel({ name: 'Claude', model: 'claude-sonnet-5-5' }), false);
  assert.equal(isCnModel(null), false);
});

test('프리셋 블록 글: 그 종류에 체크한 것만, 매크로 치환', () => {
  const blocks = new Map([['p:a', { id: 'a', name: '문체', content: '{{user}}와 {{char}}는 {{random::x}}자연스럽게' }], ['p:m', { id: 'm', name: '표시', content: 'x', marker: true }], ['p:e', { id: 'e', content: '  ' }]]);
  const picks = [{ presetId: 'p', blockId: 'a', name: '문체', kinds: ['msg'] }, { presetId: 'p', blockId: 'm', kinds: ['msg'] }, { presetId: 'p', blockId: 'e', kinds: ['msg'] }];
  const t = presetText(picks, blocks, 'msg', { owner: '하루', names: '콜백, 망고' });
  assert.match(t, /## 문체\n하루와 콜백, 망고는 자연스럽게/);
  assert.match(t, /format above wins/);
  assert.equal(presetText(picks, blocks, 'sns', { owner: '하루' }), '');
});

test('system 덧붙이기: 말투 지침은 메신저·SNS·커뮤니티만, 순서 = 말투 → 프리셋 → 더할 지침 → 한국어', () => {
  const ex = systemExtras({ kind: 'msg', prompts: {}, preset: '[P]', extra: '더 짧게', korean: true });
  assert.equal(ex.length, 4);
  assert.match(ex[0], /^VOICE GUIDE/);
  assert.equal(ex[1], '[P]');
  assert.match(ex[2], /\[Extra guidance for 메신저\]\n더 짧게/);
  assert.equal(ex[3], GUIDES.korean);
  assert.deepEqual(systemExtras({ kind: 'web', prompts: {} }), []);
  assert.match(systemExtras({ kind: 'sns', prompts: { voice: '내 말투 규칙' } })[0], /^내 말투 규칙$/);
  const m = addSystem([{ role: 'system', content: 'A' }, { role: 'user', content: 'U' }], ['B', 'C']);
  assert.equal(m[0].content, 'A\n\nB\n\nC');
  assert.equal(m[1].content, 'U');
  assert.ok(PROMPTS.voice);
});

test('인물 카드: 말투 줄·예시 대사 먼저, 주연은 거의 그대로, 조연은 짧게', () => {
  const long = '배경 '.repeat(1500); // 4,500자
  const card = {
    name: '두부',
    description: `${long}\n말투: 반말, 끝에 "~다냥"을 가끔 붙임\n  - {{user}}를 "주인"이라 부름\n외모: 하얀 고양이`,
    personality: '느긋함',
    mes_example: '<START>\n{{user}}: 뭐해\n{{char}}: "밥 시간이다냥. {{user}} 빨리"\n<START>\n{{char}}: "졸려… 나중에 해"',
    post_history_instructions: '{{char}}는 절대 존댓말을 쓰지 않는다',
  };
  const t = castCard(card, { name: '두부', user: '하루', budget: 8000 });
  assert.ok(t.indexOf('말투: 반말') < t.indexOf('배경'), '말투가 카드보다 먼저');
  assert.match(t, /말투: 반말[^\n]*\n  - 하루를 "주인"이라 부름/); // 들여쓴 말투 줄도 함께, {{user}} 치환
  assert.match(t, /"밥 시간이다냥. 하루 빨리"/);
  assert.match(t, /"졸려… 나중에 해"/); // <START> 묶음마다 하나씩
  assert.match(t, /지킬 것: 두부는 절대 존댓말을 쓰지 않는다/);
  assert.match(t, /외모: 하얀 고양이/); // 주연 분량이면 뒤쪽도 남음
  const main = personCard({ name: '두부', nick: '두부', tier: 'main' }, card, { owner: '하루', mainBudget: 8000, subBudget: 1500 });
  const sub = personCard({ name: '두부', nick: '두부', tier: 'npc', note: '고양이 친구' }, card, { owner: '하루', mainBudget: 8000, subBudget: 1500 });
  assert.equal(main.name, '두부');
  assert.equal(sub.name, '두부 (supporting)');
  assert.ok(main.text.length > 4500 && sub.text.length < 1900, `${main.text.length} / ${sub.text.length}`);
  assert.match(sub.text, /말투: 반말/); // 조연도 말투는 남음
  assert.match(sub.text, /메모: 고양이 친구/);
  assert.doesNotMatch(sub.text, /외모: 하얀 고양이/);
  assert.match(personCard({ name: '엑스', tier: 'npc' }, null).text, /정보 없음/);
});

test('사람: 주연/조연 직접 정하기', () => {
  assert.equal(cleanPerson({ id: 'c:1', name: '모카' }).tier, 'main');
  assert.equal(cleanPerson({ id: 'c:1', name: '모카', role: 'npc' }).tier, 'npc');
  assert.equal(cleanPerson({ id: 'n:1', name: '엑스', role: 'main' }).tier, 'main');
  assert.equal(cleanPerson({ id: 'n:1', name: '엑스', role: 'zz' }).role, '');
});

// ── 0.10.3: 말버릇 ──
import { overusedOf, exampleLines as exLines } from '../src/core.js';
test('말버릇: 최근 글에서 2번 넘게 쓴 [괄호 말]·첫머리를 찾고, 예시 대사는 같은 첫머리를 한 번만', () => {
  const o = overusedOf(['자, [시스템 메시지] — 수면 판정', '밥은 먹었냐', '자, [시스템 메시지] — 카페인 버프', '[사진: 노트] 정리', '[사진: 컵] 야식']);
  assert.deepEqual(o.map((x) => x.phrase).sort(), ['[시스템 메시지]', '자, [시스템 메시…'].sort());
  assert.ok(o.every((x) => x.n === 2));
  assert.deepEqual(overusedOf(['하나', '둘셋넷다섯여섯']), []);
  const ex = exLines('<START>\n{{char}}: "자, [시스템 메시지] — 하나 둘"\n<START>\n{{char}}: "자, [시스템 메시지] — 셋 넷"\n<START>\n{{char}}: "밥은 먹고 다니냐"', '콜백', '하루');
  assert.deepEqual(ex, ['자, [시스템 메시지] — 하나 둘', '밥은 먹고 다니냐']);
  const pc = personCard({ name: '콜백', tier: 'main', rare: '[시스템 메시지]' }, null, { overused: o });
  assert.match(pc.text, /아껴 쓸 말버릇[^\n]*: \[시스템 메시지\]/);
  assert.match(pc.text, /말버릇 주의[^\n]*「\[시스템 메시지\]」\(2번\)/);
});

test('드라마투르그 상태: HUD·기록장 칸에서 시계·장소, 지시는 HUD 쪽으로', () => {
  const chat = { metadata: { dramaturg: { v: 1, read: { tag: 'Panel', time: { from: 'hud', key: '📅 🕒' }, place: { from: 'attr', key: 'where' } }, cast: [{ id: 'd:리아', name: '리아' }] } } };
  const d = dramaturgOf(chat);
  assert.deepEqual(d.cast, ['리아']);
  assert.equal(dramaturgOf({ metadata: {} }), null);
  assert.equal(dramaturgOf({ metadata: { dramaturg: { read: {} } } }), null);
  assert.deepEqual(readDramaturg('📅2026년 5월 2일(토)｜🕒18:02 🌙\n<Panel where="도서관"></Panel>', d.read), { time: '2026년 5월 2일(토) 18:02 🌙', place: '도서관' });
  assert.deepEqual(readDramaturg('<Panel a="📅 속"></Panel>', d.read), {}, '태그 안 표시는 안 읽음');
  const msgs = [
    { id: 'a1', role: 'assistant', content: '📅2026년 3월 14일(토)｜🕒23:40\n장면\n<Panel where="집"></Panel>' },
    { id: 'u1', role: 'user', content: '📅2030년 1월 1일 · 사용자 글은 안 읽음' },
    { id: 'a2', role: 'assistant', content: '장면만' },
  ];
  const f = foldChat(msgs, d);
  assert.equal(fmtFull(f.clockMin), '2026-03-14 23:40');
  assert.equal(f.clockSrc, 'dramaturg');
  assert.equal(f.anchorId, 'a1');
  assert.equal(f.place, '집');
  assert.equal(f.dramaturg, true);
  assert.equal(foldChat(msgs).dramaturg, false, '메타데이터 없으면 읽지 않음');
  // 같은 응답에 커넥트폰 블록이 있으면 그쪽이 먼저
  const f2 = foldChat([{ id: 'a1', role: 'assistant', content: '📅2026년 3월 14일(토)｜🕒23:40\n<connect>\n시간: 2026-03-15 01:00\n</connect>' }], d);
  assert.equal(fmtFull(f2.clockMin), '2026-03-15 01:00');
  const phone = cleanPhone({ chatId: 'c1', me: { name: '하루' } }, 'c1');
  const text = buildInjection({ view: buildView(phone, f, '하루'), phone, fold: f, clock: clockNow(f, phone), personaName: '하루' });
  assert.match(text, /status line \(HUD\)/);
  assert.doesNotMatch(text, /시간: YYYY-MM-DD/, '시간 줄을 쓰라고 하지 않음');
  const plain = foldChat(msgs);
  assert.match(buildInjection({ view: buildView(phone, plain, '하루'), phone, fold: plain, clock: clockNow(plain, phone), personaName: '하루' }), /시간: YYYY-MM-DD/, '드라마투르그 없으면 지금처럼');
});

test('세계관 보정: 읽기·현대·블록·기기 이름·본편 머리글', () => {
  const raw = '설명 줄\n[세계] 검과 마법의 왕국\n[기기] 통신 수정 — 손바닥만 한 마력 수정판\n[메신저] 전언 — 수정끼리 주고받는 짧은 글\n[커뮤니티] 길드 게시판 — 가면을 쓰면 익명\n[피할 말] 스마트폰, 인터넷';
  const g = parseWorldGuide(raw);
  assert.equal(g.ok, true); assert.equal(g.modern, false);
  assert.doesNotMatch(g.text, /설명 줄/);
  assert.deepEqual(parseWorldGuide('[현대 그대로] 예'), { text: '', modern: true, ok: true });
  assert.equal(parseWorldGuide('그냥 글').ok, false);
  const w = cleanWorld({ text: g.text, src: 'auto', tried: true });
  assert.equal(worldDevice(w), '통신 수정');
  assert.match(worldBlock(w), /in-world equivalent[\s\S]*\[기기\] 통신 수정/);
  assert.equal(worldBlock(cleanWorld({ modern: true })), '');
  assert.equal(worldBlock(cleanWorld({})), '');
  // 모든 종류 생성의 system 맨 앞
  assert.match(systemExtras({ kind: 'web', world: worldBlock(w) })[0], /what the phone and its apps are here/);
  // 본편에 넣는 글: 기기 이름과 이 세계 이름
  const phone = cleanPhone({ chatId: 'c1', me: { name: '하루' }, world: w });
  const f = foldChat([]);
  const inj = buildInjection({ view: buildView(phone, f, '하루'), phone, fold: f, clock: clockNow(f, phone), personaName: '하루' });
  assert.match(inj, /하루's 통신 수정 \(this world's "phone"\)/);
  assert.match(inj, /메신저 = 전언/);
  const plain = cleanPhone({ chatId: 'c1', me: { name: '하루' } });
  assert.match(buildInjection({ view: buildView(plain, f, '하루'), phone: plain, fold: f, clock: clockNow(f, plain), personaName: '하루' }), /Connect Phone — 하루's phone\./);
  // 만들기 메시지: 카드·로어북·장면
  const m = buildWorldMessages({ chatName: '왕국', cards: [{ name: '리아', text: '마탑의 견습 마법사' }], world: [{ name: '마탑', content: '수정 회선을 관리' }], scenes: '리아: 어서 와' });
  assert.match(m[0].content, /what "the phone" and its apps are inside that world/);
  assert.match(m[1].content, /마탑의 견습 마법사[\s\S]*수정 회선을 관리[\s\S]*리아: 어서 와/);
});

test('세계관 화면: [화면] 줄로 스타일 고르기, 테마 스타일 목록·직접 고른 표시', () => {
  assert.equal(parseWorldGuide('[기기] 무선 전신기 — 진공관\n[화면] 디젤펑크').screen, 'diesel');
  assert.equal(parseWorldGuide('[기기] 통신 수정 — 수정판\n[화면] 판타지').screen, 'fantasy');
  assert.equal(parseWorldGuide('[기기] 통신 수정 — 수정판\n[화면] 현대').screen, '');
  assert.doesNotMatch(parseWorldGuide('[기기] 통신 수정 — 수정판\n[화면] 판타지').text, /\[화면\]/, '화면 줄은 지침에 넣지 않음');
  for (const st of ['fantasy', 'diesel', 'scifi', 'eastern']) assert.equal(cleanTheme({ style: st }).style, st);
  assert.equal(cleanTheme({ style: 'nope' }).style, 'glossy');
  assert.deepEqual([cleanTheme({}).user, cleanTheme({ user: true }).user], [false, true]);
});

test('맞춤 지침: 태그 아래 여러 줄 읽기, 게시판 셋, 서랍 글 왕복, 앱별 붙이기', () => {
  const raw = '```\n[메신저]\n전언은 짧게\n- 존댓말\n[SNS] 광장 석판\n[커뮤니티]\n- 은어\n[게시판 일반] 「길드 게시판」 | 의뢰·소문\n[게시판 성인] 밤의 주점 | 술 | 연애\n[모르는 태그]\n무시됨\n```';
  const p = parsePack(raw);
  assert.equal(p.ok, true);
  assert.equal(p.notes.msg, '전언은 짧게\n- 존댓말');
  assert.equal(p.notes.sns, '광장 석판');
  assert.equal(p.notes.web, '');
  assert.deepEqual(p.boards.general, { name: '길드 게시판', topic: '의뢰·소문' });
  assert.deepEqual(p.boards.adult, { name: '밤의 주점', topic: '술 | 연애' });
  assert.deepEqual(parsePack(packText(p)).notes, p.notes, '서랍 글로 바꿨다 다시 읽어도 같음');
  assert.equal(parsePack('[메신저]\n하나').ok, false, '앱 지침이 셋 미만이면 실패');
  assert.match(packNote(p, 'msg'), /^\[This story's guidance — 메신저\]\n전언은 짧게/);
  assert.equal(packNote(p, 'news'), '');
  assert.equal(cleanBoard({ name: 'x', role: 'adult' }).role, 'adult');
  assert.equal(cleanBoard({ name: 'x', role: 'nope' }).role, '');
});
