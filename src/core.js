// 커넥트폰 핵심 로직(화면·호스트와 무관): 이야기 시각, 본편 블록 읽기, 채팅 기록 접기, 폰 파일 정리, 답장 줄 읽기, 본편에 넣을 글.
// 2026-12-08 Claude. 백엔드·프런트 둘 다 이어 붙여 쓴다(scripts/build.js).

export const TAG = 'connect';
export const BLOCK_RE = /<connect>([\s\S]*?)<\/connect>/gi;
export const STATUSES = ['온라인', '자리비움', '방해금지', '오프라인'];
export const PALETTE = ['#5865f2', '#3ba55c', '#faa61a', '#ed4245', '#eb459e', '#9b59b6', '#1abc9c', '#e67e22', '#3498db', '#95a5a6'];
const WD = ['일', '월', '화', '수', '목', '금', '토'];

export const clampInt = (v, lo, hi, d) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d;
};
export const str = (v, max = 2000) => (typeof v === 'string' ? v : v == null ? '' : String(v)).slice(0, max);
export const colorOf = (name) => {
  let h = 0;
  for (const ch of String(name || '')) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  return PALETTE[h % PALETTE.length];
};
export const rid = (p = '') => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

// ── 이야기 시각: 분 단위 정수(UTC 기준 가상 달력, 연도는 이야기 속 연도) ──
export function mkMin(y, mo, d, h = 0, mi = 0) {
  const dt = new Date(Date.UTC(2000, mo - 1, d, h, mi));
  dt.setUTCFullYear(y);
  const t = dt.getTime();
  return Number.isFinite(t) ? Math.round(t / 60000) : null;
}
export function parts(min) {
  const dt = new Date(min * 60000);
  return { y: dt.getUTCFullYear(), mo: dt.getUTCMonth() + 1, d: dt.getUTCDate(), h: dt.getUTCHours(), mi: dt.getUTCMinutes(), wd: dt.getUTCDay() };
}
const p2 = (n) => String(n).padStart(2, '0');
export const fmtFull = (min) => {
  if (min == null) return '';
  const p = parts(min);
  return `${p.y}-${p2(p.mo)}-${p2(p.d)} ${p2(p.h)}:${p2(p.mi)}`;
};
export const fmtLabel = (min) => {
  if (min == null) return '시간 미정';
  const p = parts(min);
  return `${p.mo}월 ${p.d}일 (${WD[p.wd]}) ${p2(p.h)}:${p2(p.mi)}`;
};
export const fmtHM = (min) => {
  if (min == null) return '';
  const p = parts(min);
  return `${p2(p.h)}:${p2(p.mi)}`;
};
export const fmtDay = (min) => {
  if (min == null) return '';
  const p = parts(min);
  return `${p.y}년 ${p.mo}월 ${p.d}일 ${WD[p.wd]}요일`;
};
export const dayKey = (min) => (min == null ? '' : fmtFull(min).slice(0, 10));
export const fmtSpan = (m) => {
  m = Math.max(0, Math.round(m || 0));
  if (m < 60) return `${m}분`;
  const d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), mi = m % 60;
  return [d ? `${d}일` : '', h ? `${h}시간` : '', mi ? `${mi}분` : ''].filter(Boolean).join(' ');
};

// "2026-03-14 23:40", "2026년 3월 14일 오후 11시 40분", "3/14 23:40", "23:40", "밤 11시" …
// prev(분): 연도·날짜가 빠졌을 때 채운다. 시각만 있고 prev보다 30분 넘게 이르면 다음 날로 본다.
export function parseStoryTime(text, prev = null) {
  let s = str(text, 200).replace(/\(.*?\)/g, ' ').trim();
  if (!s) return null;
  let ampm = 0;
  if (/오후|저녁|밤|PM/i.test(s)) ampm = 12;
  else if (/오전|새벽|아침|AM/i.test(s)) ampm = -1;
  s = s.replace(/오전|오후|새벽|아침|저녁|밤|낮|AM|PM/gi, ' ');
  const fixH = (h) => {
    if (ampm === 12 && h < 12) return h + 12;
    if (ampm === -1 && h === 12) return 0;
    return h;
  };
  const T = '(\\d{1,2})\\s*(?::|시)\\s*(\\d{1,2})?\\s*분?';
  let m = s.match(new RegExp(`(\\d{1,4})\\s*[-./년]\\s*(\\d{1,2})\\s*[-./월]\\s*(\\d{1,2})\\s*일?[^\\d]+${T}`));
  let y, mo, d, h, mi;
  if (m) [, y, mo, d, h, mi] = m.map((x) => (x == null ? x : Number(x)));
  else if ((m = s.match(new RegExp(`(\\d{1,2})\\s*[./월]\\s*(\\d{1,2})\\s*일?[^\\d]+${T}`)))) {
    [, mo, d, h, mi] = m.map((x) => (x == null ? x : Number(x)));
    y = prev != null ? parts(prev).y : new Date().getFullYear();
  } else if ((m = s.match(new RegExp(`^\\D*${T}`)))) {
    if (prev == null) return null;
    [, h, mi] = m.map((x) => (x == null ? x : Number(x)));
    const p = parts(prev);
    let t = mkMin(p.y, p.mo, p.d, fixH(h), mi || 0);
    if (t != null && t < prev - 30) t += 1440;
    return h > 24 || (mi || 0) > 59 ? null : t;
  } else return null;
  mi = mi || 0;
  if (!(mo >= 1 && mo <= 12 && d >= 1 && d <= 31 && h >= 0 && h <= 24 && mi >= 0 && mi <= 59)) return null;
  return mkMin(y, mo, d, fixH(h), mi);
}

// 때를 나타내는 말 → 대략 시각(스토리그룹 장부처럼 "저녁 무렵"으로 적힌 시간용)
const PERIODS = [['자정', 0], ['심야', 1], ['새벽', 4], ['이른 아침', 7], ['아침', 8], ['오전', 10], ['정오', 12], ['점심', 12], ['낮', 13], ['오후', 15], ['해 질', 18], ['저녁', 19], ['밤', 22], ['늦은 밤', 23]];
const periodHour = (s) => {
  let hit = null;
  for (const [w, h] of PERIODS) if (s.includes(w) && (!hit || w.length > hit[0].length)) hit = [w, h];
  return hit ? hit[1] : null;
};
// 정확한 시각을 먼저 읽고, 안 되면 날짜(또는 앞 시각) + 때를 나타내는 말로 대략 잡는다. → { min, approx } | null
export function parseStoryTimeEx(text, prev = null) {
  const exact = parseStoryTime(text, prev);
  if (exact != null) return { min: exact, approx: false };
  const s = str(text, 200).replace(/\(.*?\)/g, ' ');
  const h = periodHour(s);
  let m = s.match(/(\d{1,4})\s*[-./년]\s*(\d{1,2})\s*[-./월]\s*(\d{1,2})/);
  let y, mo, d;
  if (m) [, y, mo, d] = m.map(Number);
  else if ((m = s.match(/(\d{1,2})\s*월\s*(\d{1,2})\s*일/) || s.match(/^\D*(\d{1,2})\s*[./]\s*(\d{1,2})(?!\d)/))) { [, mo, d] = m.map(Number); y = prev != null ? parts(prev).y : new Date().getFullYear(); }
  if (mo != null) {
    if (!(mo >= 1 && mo <= 12 && d >= 1 && d <= 31)) return null;
    // 날짜만 있고 때가 없으면: 같은 날이면 앞 시각 유지, 아니면 정오
    if (h == null) {
      if (prev != null) { const p = parts(prev); if (p.y === y && p.mo === mo && p.d === d) return { min: prev, approx: true }; }
      return { min: mkMin(y, mo, d, 12, 0), approx: true };
    }
    return { min: mkMin(y, mo, d, h, 0), approx: true };
  }
  if (h == null || prev == null) return null;
  // 때만: 앞 시각과 같은 때면 그대로, 앞보다 이르면 다음 날
  const p = parts(prev);
  if (Math.abs(p.h - h) <= 2) return { min: prev, approx: true };
  let t = mkMin(p.y, p.mo, p.d, h, 0);
  if (t < prev) t += 1440;
  return { min: t, approx: true };
}

// ── 본편 블록 ──
export const hasBlock = (t) => typeof t === 'string' && /<connect>/i.test(t);
// 스토리그룹(story_group) 상태 블록: 시간·장소 줄만 읽는다. 닫는 태그가 없어도 받는다(스토리그룹과 같음).
export const SG_RE = /<state_update>([\s\S]*?)(?:<\/state_update>|$)/gi;
export const hasSgBlock = (t) => typeof t === 'string' && /<state_update>/i.test(t);
export function parseSgBlock(body) {
  const out = {};
  for (const raw of String(body || '').split(/\r?\n/)) {
    const m = raw.trim().match(/^(시간|장소)\s*[:：]\s*(.+)$/);
    if (m) out[m[1] === '시간' ? 'time' : 'place'] = m[2].trim();
  }
  return out;
}
// ── 본편 화면의 폰 기록 <cp_log>: 마지막 메시지 끝에 붙여 화면에만 보인다. 모델에 보낼 때는 인터셉터가 지운다 ──
export const LOG_KINDS = ['msg', 'sns', 'comm', 'web', 'clock'];
export const LOG_RE = /\n*<cp_log>([\s\S]*?)<\/cp_log>\s*/gi;
export const hasLog = (t) => typeof t === 'string' && /<cp_log>/i.test(t);
export const stripLog = (t) => (typeof t === 'string' ? t.replace(LOG_RE, '').replace(/\n*<cp_log>[\s\S]*$/i, '').trimEnd() : '');
export const logLines = (t) => [...String(t || '').matchAll(LOG_RE)].flatMap((x) => x[1].split(/\r?\n/).map((l) => l.trim()).filter(Boolean));
export function addLog(content, lines, max = 12) {
  const all = [...logLines(content), ...lines.map((l) => String(l).replace(/[\r\n<>]+/g, ' ').trim()).filter(Boolean)].slice(-max);
  return `${stripLog(content)}\n\n<cp_log>\n${all.join('\n')}\n</cp_log>`;
}
// 화면용: 기록 줄을 인용 상자로
export function renderLog(content) {
  const lines = logLines(content);
  const body = stripLog(content);
  if (!lines.length) return body;
  return `${body}\n\n${lines.map((l) => `> ${l.replace(/([*_`~\\[\]#|])/g, '\\$1')}`).join('  \n')}`;
}
export const stripBlocks = (t) => (typeof t === 'string' ? stripLog(t).replace(BLOCK_RE, '').replace(/<connect>[\s\S]*$/i, '').replace(/<state_update>[\s\S]*?(?:<\/state_update>|$)/gi, '').replace(/\n{3,}/g, '\n\n').trimEnd() : '');

const NAME = '[^:：\\n]{1,40}?';
const LINE_RES = {
  time: /^(?:시간|시각)\s*[:：]\s*(.+)$/,
  place: /^장소\s*[:：]\s*(.+)$/,
  memo: /^메모\s*[:：]\s*(.+)$/,
  dm: new RegExp(`^(DM|디엠|문자)\\s+(${NAME})\\s*[:：]\\s*(.+)$`, 'i'),
  ch: new RegExp(`^채널\\s+(.+?)\\s*\\/\\s*#\\s*(\\S+)\\s+(${NAME})\\s*[:：]\\s*(.+)$`),
  status: new RegExp(`^상태\\s+(${NAME})\\s*[:：]\\s*(${STATUSES.join('|')})\\s*[-—·,]?\\s*(.*)$`),
  voice: /^보이스\s+(.+?)\s*\/\s*#?\s*(\S+)\s*[:：]\s*(.*)$/,
  comm: /^커뮤\s+(.+?)\s*\/\s*([^:：(（\n]{1,40}?)\s*(?:[(（]([^)）\n]{0,30})[)）])?\s*[:：]\s*(.+)$/,
  sns: new RegExp(`^(?:SNS|에스엔에스|피드)\\s+(${NAME})\\s*[:：]\\s*(.+)$`, 'i'),
  news: /^뉴스\s+([^:：\n]{1,30}?)\s*[:：]\s*(.+)$/,
};
// 글 끝 "[사진: 설명]" 떼기
export const splitPhoto = (t) => {
  const m = String(t || '').match(/^([\s\S]*?)\s*[[(（]\s*사진\s*[:：]\s*([^\])）]{1,200})[\])）]\s*$/);
  return m ? { text: m[1].trim(), photo: m[2].trim() } : { text: String(t || '').trim(), photo: '' };
};
const splitArrow = (head) => {
  const m = head.split(/\s*(?:→|->|➡)\s*/);
  return m.length >= 2 ? [m[0].trim(), m[1].trim()] : [head.trim(), ''];
};
export const ME_WORDS = ['나', '내', '{{user}}', '유저', 'user'];

// 블록 하나 → 명령 목록
export function parseBlock(body) {
  const out = [];
  for (const raw of String(body || '').split(/\r?\n/)) {
    const line = raw.replace(/^\s*[-*•]\s*/, '').trim();
    if (!line) continue;
    let m;
    if ((m = line.match(LINE_RES.time))) out.push({ k: 'time', v: m[1].trim() });
    else if ((m = line.match(LINE_RES.place))) out.push({ k: 'place', v: m[1].trim() });
    else if ((m = line.match(LINE_RES.memo))) out.push({ k: 'memo', v: m[1].trim() });
    else if ((m = line.match(LINE_RES.comm))) {
      const [title, ...rest] = m[4].split(/\s*\|\s*/);
      out.push({ k: 'comm', board: m[1].trim(), from: m[2].trim(), shown: (m[3] || '').trim(), title: title.trim(), text: rest.join('\n').trim() });
    } else if ((m = line.match(LINE_RES.news))) {
      const [title, ...rest] = m[2].split(/\s*\|\s*/);
      out.push({ k: 'news', src: m[1].trim(), title: title.trim(), desc: rest.join(' ').trim() });
    } else if ((m = line.match(LINE_RES.sns))) out.push({ k: 'sns', from: m[1].trim(), ...splitPhoto(m[2]) });
    else if ((m = line.match(LINE_RES.ch))) out.push({ k: 'msg', kind: 'ch', server: m[1].trim(), channel: m[2].replace(/^#/, ''), from: m[3].trim(), text: m[4].trim() });
    else if ((m = line.match(LINE_RES.dm))) {
      const [from, to] = splitArrow(m[2]);
      out.push({ k: 'msg', kind: /문자/.test(m[1]) ? 'sms' : 'dm', from, to, text: m[3].trim() });
    } else if ((m = line.match(LINE_RES.status))) out.push({ k: 'status', who: m[1].trim(), status: m[2], msg: m[3].trim() });
    else if ((m = line.match(LINE_RES.voice))) {
      const names = /^(없음|-|비었|아무도)/.test(m[3].trim()) ? [] : m[3].split(/[,，、]/).map((x) => x.trim()).filter(Boolean);
      out.push({ k: 'voice', server: m[1].trim(), channel: m[2].replace(/^#/, ''), names });
    }
  }
  return out;
}

// 채팅 메시지 목록(시간순, {id, role, content}) → 본편이 정한 상태
// 블록은 assistant 응답에서만 읽는다. 스와이프·삭제·편집이 있어도 매번 처음부터 다시 접으면 맞는다.
export function foldChat(messages) {
  const st = { clockMin: null, approx: false, anchorIdx: -1, anchorId: '', clockRaw: '', clockSrc: '', place: '', placeIdx: -1, memo: '', story: [], sns: [], comm: [], news: [], statuses: {}, voice: {}, blocks: 0, storyGroup: false, ids: [], roles: [] };
  const setTime = (v, i, id, src) => {
    const t = parseStoryTimeEx(v, st.clockMin);
    if (t) { st.clockMin = t.min; st.approx = t.approx; st.anchorIdx = i; st.anchorId = id; st.clockRaw = ''; st.clockSrc = src; } else st.clockRaw = v;
  };
  (messages || []).forEach((m, i) => {
    st.ids.push(m?.id || '');
    st.roles.push(m?.role || '');
    if (!m || m.role !== 'assistant') return;
    const content = String(m.content || '');
    const cmds = hasBlock(content) ? parseBlock([...content.matchAll(BLOCK_RE)].map((x) => x[1]).join('\n')) : [];
    const sg = hasSgBlock(content) ? parseSgBlock([...content.matchAll(SG_RE)].map((x) => x[1]).join('\n')) : {};
    if (hasSgBlock(content)) st.storyGroup = true;
    if (cmds.length) st.blocks++;
    const cTime = cmds.find((c) => c.k === 'time');
    const cPlace = cmds.find((c) => c.k === 'place');
    // 같은 응답에 둘 다 있으면 커넥트폰 블록이 먼저
    if (cTime) setTime(cTime.v, i, m.id, 'connect');
    else if (sg.time) setTime(sg.time, i, m.id, 'story_group');
    if (cPlace || sg.place) { st.place = (cPlace?.v || sg.place); st.placeIdx = i; }
    const items = [];
    for (const c of cmds) {
      if (c.k === 'memo') st.memo = c.v;
      else if (c.k === 'status') st.statuses[c.who] = { status: c.status, msg: c.msg };
      else if (c.k === 'voice') st.voice[`${c.server}/${c.channel}`] = c.names;
      else if (c.k === 'msg') items.push(c);
      else if (c.k === 'sns') st.sns.push({ ...c, msgId: m.id, idx: i, line: cmds.indexOf(c), at: st.clockMin });
      else if (c.k === 'news') st.news.push({ ...c, msgId: m.id, idx: i, line: cmds.indexOf(c), at: st.clockMin });
      else if (c.k === 'comm') st.comm.push({ ...c, msgId: m.id, idx: i, line: cmds.indexOf(c), at: st.clockMin });
    }
    items.forEach((c, line) => st.story.push({ ...c, msgId: m.id, idx: i, line, at: st.clockMin }));
  });
  return st;
}

// ── 폰 파일 ──
// 프로필 사진: 올린 그림(data URL, 작게 줄여서) · 웹 주소 · Lumiverse 주소(/api/v1/…)
const IMG_RE = /^(data:image\/(?:png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=]+|https?:\/\/[^\s"'<>()]+|\/api\/v1\/[^\s"'<>()]+)$/;
export const cleanImg = (v) => { const x = typeof v === 'string' ? v.trim() : ''; return x.length <= 400000 && IMG_RE.test(x) ? x : ''; };
const hexOr = (v, d = '') => (/^#[0-9a-f]{6}$/i.test(v || '') ? v : d);
export function cleanMe(me = {}, fallbackName = '') {
  const name = str(me.name || fallbackName || '나', 40);
  return {
    personaId: str(me.personaId, 80),
    name,
    nick: str(me.nick || name, 40),
    handle: str(me.handle || '', 32).replace(/[^\w.가-힣-]/g, ''),
    status: STATUSES.includes(me.status) ? me.status : '온라인',
    statusMsg: str(me.statusMsg, 80),
    bio: str(me.bio, 600),
    color: /^#[0-9a-f]{6}$/i.test(me.color || '') ? me.color : colorOf(name),
    avatar: cleanImg(me.avatar),
    banner: hexOr(me.banner),
  };
}
export function cleanPerson(p = {}) {
  const name = str(p.name, 40).trim();
  if (!name) return null;
  return {
    id: str(p.id, 80) || `n:${rid()}`,
    name,
    nick: str(p.nick || name, 40),
    color: /^#[0-9a-f]{6}$/i.test(p.color || '') ? p.color : colorOf(name),
    characterId: str(p.characterId, 80),
    note: str(p.note, 400),
    // 주연 = 채팅 캐릭터(c:), 나머지는 조연·NPC
    tier: String(p.id || '').startsWith('c:') ? 'main' : 'npc',
    // 활동량: 0 안 함 · 1 드물게 · 2 가끔 · 3 자주 (SNS 글·선톡에 쓰임)
    activity: clampInt(p.activity, 0, 3, String(p.id || '').startsWith('c:') ? 3 : 2),
    sns: p.sns !== false,
    handle: str(p.handle, 32).replace(/[^\w.가-힣-]/g, ''),
    bio: str(p.bio, 300),
    avatar: cleanImg(p.avatar),
    banner: hexOr(p.banner),
  };
}
export const ACTIVITY = ['안 함', '드물게', '가끔', '자주'];
// ── 폰마다 설정(캐릭터·세계에 맞게) ──
export function cleanCfg(c = {}) {
  const r = c && typeof c === 'object' ? c : {};
  return {
    snsWorld: str(r.snsWorld, 600),            // 이 SNS의 분위기·세계(예: 대학가, 게임 커뮤니티)
    crowd: clampInt(r.crowd, 0, 3, 2),          // 군중(모르는 계정) 양: 0 없음 ~ 3 많이
    snsAuto: r.snsAuto !== false,               // 이야기 시간이 흐르면 피드 자동 갱신
    snsEvery: clampInt(r.snsEvery, 1, 24, 3),   // 이야기 시간 몇 시간마다
    commEvery: clampInt(r.commEvery, 1, 24, 3), // 커뮤니티 게시판 자동 갱신(이야기 시간 몇 시간마다, 게시판마다 auto)
    webWorld: str(r.webWorld, 600),             // 웹(검색·뉴스)의 세계. 비면 SNS 세계, 그것도 비면 본편과 같은 세계
    newsAuto: r.newsAuto !== false,             // 이야기 시간이 흐르면 뉴스 자동 갱신(처음 한 번 불러온 뒤부터)
    newsEvery: clampInt(r.newsEvery, 1, 24, 6), // 뉴스: 이야기 시간 몇 시간마다
    dm: r.dm !== false,                         // 선톡(먼저 연락)
    dmFreq: clampInt(r.dmFreq, 1, 3, 2),        // 1 드물게 · 2 가끔 · 3 자주
    dmGap: clampInt(r.dmGap, 15, 720, 60),      // 이야기 시간 몇 분마다 한 번 살펴봄
    storyEvery: clampInt(r.storyEvery, 0, 50, 10), // 본편 기억 갱신: 본편 메시지 몇 개마다(0 끔)
    chatLog: r.chatLog !== false,               // 폰에서 한 일을 본편 화면(마지막 메시지 아래)에 기록
    logKinds: Array.isArray(r.logKinds) ? LOG_KINDS.filter((k) => r.logKinds.includes(k)) : [...LOG_KINDS],
    hidden: [...new Set((Array.isArray(r.hidden) ? r.hidden : []).map((x) => str(x, 40).trim()).filter(Boolean))].slice(-100), // 숨긴 군중 이름
  };
}
const cleanAuto = (a = {}) => ({ snsAt: Number.isFinite(a?.snsAt) ? a.snsAt : null, dmAt: Number.isFinite(a?.dmAt) ? a.dmAt : null });
export function cleanServer(s = {}) {
  const name = str(s.name, 40).trim();
  if (!name) return null;
  const seen = new Set();
  const channels = (Array.isArray(s.channels) ? s.channels : [])
    .map((c) => ({ id: str(c?.id, 40) || rid('c'), name: str(c?.name, 30).replace(/^#/, '').replace(/\s+/g, '-').trim(), kind: c?.kind === 'voice' ? 'voice' : 'text' }))
    .filter((c) => c.name && !seen.has(c.name + c.kind) && seen.add(c.name + c.kind));
  if (!channels.some((c) => c.kind === 'text')) channels.unshift({ id: 'general', name: '일반', kind: 'text' });
  return {
    id: str(s.id, 40) || rid('s'),
    name,
    color: /^#[0-9a-f]{6}$/i.test(s.color || '') ? s.color : colorOf(name),
    channels: channels.slice(0, 20),
    members: [...new Set((Array.isArray(s.members) ? s.members : []).map((x) => str(x, 80)).filter(Boolean))].slice(0, 30),
    auto: !!s.auto,
  };
}
// ── 테마(폰마다: 캐릭터에 맞게) ──
export const STYLES = ['glossy', 'flat', 'cartoon'];
export const FRAMES = ['silver', 'black', 'white', 'pink', 'gold'];
const HEX = /^#[0-9a-f]{6}$/i;
export function cleanTheme(t = {}) {
  const r = t && typeof t === 'object' ? t : {};
  return {
    style: STYLES.includes(r.style) ? r.style : 'glossy',
    palette: /^[a-z]{2,16}$/.test(r.palette || '') ? r.palette : 'lavender',
    frame: FRAMES.includes(r.frame) ? r.frame : 'silver',
    custom: { w1: HEX.test(r.custom?.w1 || '') ? r.custom.w1 : '#7a7ea6', w2: HEX.test(r.custom?.w2 || '') ? r.custom.w2 : '#6c6a9c', acc: HEX.test(r.custom?.acc || '') ? r.custom.acc : '#5865f2' },
  };
}
// ── SNS ──
const cleanComment = (c) => (c && typeof c.text === 'string' && c.text.trim() ? { id: str(c.id, 40) || rid('k'), from: str(c.from, 80) || 'me', text: str(c.text, 1000).trim(), at: Number.isFinite(c.at) ? c.at : null } : null);
const cleanMeta = (m = {}) => ({
  likes: clampInt(m.likes, 0, 9999999, 0), liked: !!m.liked,
  comments: (Array.isArray(m.comments) ? m.comments : []).map(cleanComment).filter(Boolean).slice(-200),
});
export function cleanPost(p) {
  if (!p || typeof p.text !== 'string') return null;
  const text = str(p.text, 3000).trim();
  const photo = str(p.photo, 200).trim();
  if (!text && !photo) return null;
  return {
    id: str(p.id, 40) || rid('p'), from: str(p.from, 80) || 'me', text, photo,
    ...cleanMeta(p),
    at: Number.isFinite(p.at) ? p.at : null, after: str(p.after, 80), afterIdx: Number.isFinite(p.afterIdx) ? p.afterIdx : -1,
    seq: Number.isFinite(p.seq) ? p.seq : 0, ts: Number(p.ts) || 0,
  };
}
export function cleanSns(r = {}) {
  const x = r && typeof r === 'object' ? r : {};
  const meta = {};
  for (const [k, v] of Object.entries(x.meta || {}).slice(-500)) if (/^s:/.test(k)) meta[str(k, 120)] = cleanMeta(v);
  const crowd = (Array.isArray(x.crowd) ? x.crowd : []).filter((k) => k && typeof k.name === 'string' && k.name.trim()).map((k) => ({
    name: str(k.name, 40).trim(), vibe: str(k.vibe, 80), last: clampInt(k.last, 0, 1e9, 0), n: clampInt(k.n, 0, 1e9, 1),
  })).slice(-40);
  return { posts: (Array.isArray(x.posts) ? x.posts : []).map(cleanPost).filter(Boolean).slice(-600), meta, refreshedAt: Number(x.refreshedAt) || 0, count: clampInt(x.count, 0, 1e9, 0), crowd };
}

// ── 커뮤니티 ──
// 게시판: anon = 익명(이름 대신 "익명"), adult = 성인(19+), topic = 주제·분위기, myNick = 내 닉네임(닉네임 게시판)
// reveal = 익명 뒤 실제 작성자를 화면에 보이기(메타), auto = 자동 갱신, nicks = 사람별 이 게시판 닉네임(처음 쓴 걸 기억)
export const BOARD_PRESETS = {
  game: { name: '게임 게시판', anon: false, adult: false, topic: '게임 이야기·공략·뉴스·뻘글. 다들 닉네임으로 활동.' },
  trpg: { name: 'TRPG 게시판', anon: false, adult: false, topic: 'TRPG 룰·시나리오·세션 후기·구인. 닉네임으로 활동.' },
  anon: { name: '익명 게시판', anon: true, adult: false, topic: '아무 이야기. 고민·썰·뒷담·잡담. 전부 익명.' },
  adult: { name: '성인 게시판', anon: true, adult: true, topic: '19+ 익명 게시판. 연애·성·술·밤 이야기. 등장하는 사람은 모두 성인.' },
};
const cleanCComment = (c) => (c && typeof c.text === 'string' && c.text.trim() ? { id: str(c.id, 40) || rid('k'), from: str(c.from, 80) || 'crowd', shown: str(c.shown, 30), text: str(c.text, 1500).trim(), at: Number.isFinite(c.at) ? c.at : null } : null);
const cleanCMeta = (m = {}) => ({ up: clampInt(m.up, 0, 9999999, 0), upped: !!m.upped, views: clampInt(m.views, 0, 99999999, 0), comments: (Array.isArray(m.comments) ? m.comments : []).map(cleanCComment).filter(Boolean).slice(-300) });
export function cleanBoard(b = {}) {
  const name = str(b.name, 30).trim();
  if (!name) return null;
  const nicks = {};
  for (const [k, v] of Object.entries(b.nicks || {}).slice(-200)) if (typeof v === 'string' && v.trim()) nicks[str(k, 80)] = str(v, 30).trim();
  return {
    id: str(b.id, 40) || rid('b'), name, anon: !!b.anon, adult: !!b.adult, topic: str(b.topic, 600), myNick: str(b.myNick, 30).trim(),
    reveal: !!b.reveal, auto: b.auto !== false, color: /^#[0-9a-f]{6}$/i.test(b.color || '') ? b.color : colorOf(name),
    nicks, at: Number.isFinite(b.at) ? b.at : null, count: clampInt(b.count, 0, 1e9, 0),
    crowd: (Array.isArray(b.crowd) ? b.crowd : []).filter((k) => k && typeof k.name === 'string' && k.name.trim()).map((k) => ({ name: str(k.name, 30).trim(), last: clampInt(k.last, 0, 1e9, 0), n: clampInt(k.n, 0, 1e9, 1) })).slice(-40),
  };
}
export function cleanCPost(p) {
  if (!p || typeof p.title !== 'string') return null;
  const title = str(p.title, 120).trim();
  if (!title) return null;
  return {
    id: str(p.id, 40) || rid('q'), board: str(p.board, 40), from: str(p.from, 80) || 'crowd', shown: str(p.shown, 30), title, text: str(p.text, 6000).trim(),
    ...cleanCMeta(p), at: Number.isFinite(p.at) ? p.at : null, after: str(p.after, 80), afterIdx: Number.isFinite(p.afterIdx) ? p.afterIdx : -1,
    seq: Number.isFinite(p.seq) ? p.seq : 0, ts: Number(p.ts) || 0,
  };
}
export function cleanComm(r = {}) {
  const x = r && typeof r === 'object' ? r : {};
  const boards = (Array.isArray(x.boards) ? x.boards : []).map(cleanBoard).filter(Boolean).slice(0, 20);
  const ids = new Set(boards.map((b) => b.id));
  const meta = {};
  for (const [k, v] of Object.entries(x.meta || {}).slice(-500)) if (/^s:/.test(k)) meta[str(k, 120)] = cleanCMeta(v);
  return { boards, posts: (Array.isArray(x.posts) ? x.posts : []).map(cleanCPost).filter((q) => q && ids.has(q.board)).slice(-1500), meta };
}

export function cleanPhone(raw, chatId = '') {
  const r = raw && typeof raw === 'object' ? raw : {};
  const people = {};
  for (const p of Object.values(r.people || {})) { const c = cleanPerson(p); if (c) people[c.id] = c; }
  const msgs = (Array.isArray(r.msgs) ? r.msgs : []).filter((m) => m && typeof m.text === 'string' && typeof m.thread === 'string').map((m) => ({
    id: str(m.id, 40) || rid('m'), thread: str(m.thread, 120), from: str(m.from, 80) || 'me', text: str(m.text, 4000),
    at: Number.isFinite(m.at) ? m.at : null, after: str(m.after, 80), afterIdx: Number.isFinite(m.afterIdx) ? m.afterIdx : -1,
    seq: Number.isFinite(m.seq) ? m.seq : 0, ts: Number.isFinite(m.ts) ? m.ts : 0,
    ...(m.re ? { re: str(m.re, 120) } : {}),
  }));
  const seq = Math.max(Number(r.seq) || 0, ...msgs.map((m) => m.seq), ...(Array.isArray(r.sns?.posts) ? r.sns.posts.map((x) => Number(x?.seq) || 0) : []), ...(Array.isArray(r.comm?.posts) ? r.comm.posts.map((x) => Number(x?.seq) || 0) : []), ...['searches', 'pages', 'news'].flatMap((k) => (Array.isArray(r.web?.[k]) ? r.web[k].map((x) => Number(x?.seq) || 0) : [])), 0);
  return {
    v: 1,
    chatId: str(r.chatId || chatId, 80),
    me: cleanMe(r.me || {}),
    people,
    servers: (Array.isArray(r.servers) ? r.servers : []).map(cleanServer).filter(Boolean),
    msgs: msgs.slice(-3000),
    clockLog: (Array.isArray(r.clockLog) ? r.clockLog : []).filter((e) => e && (Number.isFinite(e.add) || Number.isFinite(e.set) || typeof e.place === 'string')).map((e) => ({
      after: str(e.after, 80), afterIdx: Number.isFinite(e.afterIdx) ? e.afterIdx : -1,
      ...(Number.isFinite(e.add) ? { add: Math.max(0, Math.min(60 * 24 * 365, Math.round(e.add))) } : {}),
      ...(Number.isFinite(e.set) ? { set: Math.round(e.set) } : {}),
      ...(typeof e.place === 'string' ? { place: str(e.place, 120) } : {}),
      why: str(e.why, 60), ts: Number(e.ts) || 0,
    })).slice(-400),
    theme: cleanTheme(r.theme),
    cfg: cleanCfg(r.cfg),
    comm: cleanComm(r.comm),
    web: cleanWeb(r.web),
    auto: cleanAuto(r.auto),
    sns: cleanSns(r.sns),
    marks: cleanMarks(r.marks),
    flow: cleanFlow(r.flow),
    story: cleanStory(r.story),
    notifs: (Array.isArray(r.notifs) ? r.notifs : []).filter((n) => n && typeof n.text === 'string').map(cleanNotif).slice(-60),
    memory: { notes: (Array.isArray(r.memory?.notes) ? r.memory.notes : []).map((n) => str(n, 400).trim()).filter(Boolean).slice(-80), upto: Number(r.memory?.upto) || 0, at: Number(r.memory?.at) || 0 },
    seq,
  };
}

// 메시지 표시: 고정·반응(본편 메시지에도 붙일 수 있어 id로 따로 둔다)
export const EMOJIS = ['👍', '❤️', '😂', '😮', '😢', '🙏', '🔥', '👀'];
export const okEmoji = (e) => typeof e === 'string' && /^\S{1,12}$/u.test(e) && !/[\w<>:"'`]/.test(e);
export function cleanMarks(m) {
  const out = {};
  for (const [id, v] of Object.entries(m && typeof m === 'object' ? m : {}).slice(-800)) {
    if (!v || typeof v !== 'object') continue;
    const react = {};
    for (const [e, who] of Object.entries(v.react || {})) {
      const w = [...new Set((Array.isArray(who) ? who : []).map((x) => str(x, 80)).filter(Boolean))].slice(0, 30);
      if (w.length && okEmoji(e)) react[e] = w;
    }
    const pin = v.pin === true;
    if (pin || Object.keys(react).length) out[str(id, 120)] = { ...(pin ? { pin: true, pinTs: Number(v.pinTs) || 0 } : {}), react };
  }
  return out;
}
// ── 폰 흐름(SNS·커뮤니티·웹·뉴스를 줄거리로 압축) · 본편 기억(세계·줄거리 압축) ──
const cleanLines = (a, n, len = 300) => (Array.isArray(a) ? a : []).map((x) => str(x, len).trim()).filter(Boolean).slice(-n);
export function cleanFlow(f) {
  const r = f && typeof f === 'object' ? f : {};
  const cov = {};
  for (const [k, v] of Object.entries(r.cov && typeof r.cov === 'object' ? r.cov : {}).slice(-800)) if (Number.isFinite(v)) cov[str(k, 120)] = v;
  return { lines: cleanLines(r.lines, 40), cov, webSeq: Number(r.webSeq) || 0, at: Number(r.at) || 0 };
}
export function cleanStory(x) {
  const r = x && typeof x === 'object' ? x : {};
  return { world: cleanLines(r.world, 14), plot: cleanLines(r.plot, 20), upto: str(r.upto, 80), uptoIdx: Number.isFinite(r.uptoIdx) ? r.uptoIdx : -1, at: Number(r.at) || 0 };
}
export const FLOW_AUTO = 10; // 정리 안 된 폰 흐름이 이만큼 쌓이면 저절로 정리
// 정리 안 된 것: 새 글·새 댓글(글마다 정리한 댓글 수를 기억), 새 검색·페이지·뉴스(seq)
export function flowPending(phone, sns = [], comm = [], news = []) {
  const cov = phone.flow.cov;
  const out = { sns: [], comm: [], web: [], news: [], count: 0, cov: {}, webSeq: phone.flow.webSeq };
  const scan = (list, prefix, bucket) => {
    for (const p of list.slice(0, 40)) {
      const k = `${prefix}${p.id}`;
      const n = p.comments.length;
      const seen = cov[k];
      out.cov[k] = n;
      if (seen == null && p.src === 'story' && !n) continue; // 본편에서 온 글 자체는 본편이 이미 안다
      if (seen == null || n > seen) { out[bucket].push({ p, from: seen == null ? (p.src === 'story' ? 0 : -1) : seen }); out.count += seen == null && p.src !== 'story' ? 1 + n : n - (seen || 0); }
    }
  };
  scan(sns, 's:', 'sns');
  scan(comm, 'c:', 'comm');
  for (const x of [...phone.web.searches, ...phone.web.pages]) if (x.seq > phone.flow.webSeq) { out.web.push(x); out.count += 1; out.webSeq = Math.max(out.webSeq, x.seq); }
  for (const n of news) if (n.from === 'phone' && n.seq > phone.flow.webSeq) { out.news.push(n); out.count += 1; out.webSeq = Math.max(out.webSeq, n.seq); }
  out.web.sort((a, b) => a.seq - b.seq);
  return out;
}
// 정리할 새 활동(모델 입력)
export function flowInput(view, phone, pend) {
  const boardOf = (id) => phone.comm.boards.find((b) => b.id === id);
  const out = [];
  for (const { p, from } of pend.sns) out.push(from < 0 ? `[SNS] ${snsPostLine(view, phone, p, { comments: 8 })}` : `[SNS] (전에 본 글) ${snsName(view, phone, p.from)}: "${cut(p.text || p.photo, 60)}" — 새 댓글: ${p.comments.slice(from).map((k) => `${snsName(view, phone, k.from)} "${cut(k.text, 100)}"`).join(' / ')}`);
  for (const { p: q, from } of pend.comm) { const b = boardOf(q.board); out.push(from < 0 ? `[커뮤니티:${b?.name || '?'}] ${commPostLine(b, view, phone, q, { comments: 8 })}` : `[커뮤니티:${b?.name || '?'}] (전에 본 글) 「${cut(q.title, 50)}」 — 새 댓글: ${q.comments.slice(from).map((k) => `${k.shown || '?'} "${cut(k.text, 100)}"`).join(' / ')}`); }
  for (const w of pend.web) out.push(w.q != null && w.results ? `[웹·폰 주인만 앎] 검색 "${w.q}"${w.results.length ? ` → ${w.results.slice(0, 3).map((r) => r.title).join(', ')}` : ''}` : `[웹·폰 주인만 앎] 열어봄 「${w.title}」${w.site ? `(${w.site})` : ''}: ${cut((w.body || w.desc || '').replace(/\s+/g, ' '), 200)}`);
  for (const n of pend.news) out.push(`[뉴스] ${n.src}: ${n.title}${n.desc ? ` — ${cut(n.desc, 100)}` : ''}`);
  return out.join('\n');
}
// 본편에 넣을 짧은 줄(아직 정리 전)
export function flowBrief(view, phone, pend, max = 6) {
  const out = [];
  for (const { p, from } of pend.sns) out.push(`- [SNS] ${snsName(view, phone, p.from)}: ${cut(p.text, 60)}${p.photo ? ` [사진: ${cut(p.photo, 30)}]` : ''}${p.comments.length > Math.max(0, from) ? ` (새 댓글 ${p.comments.length - Math.max(0, from)})` : ''}`);
  for (const { p: q } of pend.comm) out.push(`- [커뮤니티:${phone.comm.boards.find((b) => b.id === q.board)?.name || '?'}] 「${cut(q.title, 40)}」${q.from === 'me' ? ' (내 글)' : ''} 댓글 ${q.comments.length}`);
  for (const w of pend.web) out.push(w.results ? `- [웹·나만 앎] 검색 "${w.q}"` : `- [웹·나만 앎] 열어봄 「${cut(w.title, 40)}」`);
  for (const n of pend.news) out.push(`- [뉴스] ${n.src}: ${cut(n.title, 60)}`);
  return out.slice(-max);
}
export function buildFlowMessages({ phone, personaName, input, clock }) {
  const me = personaName || phone.me.name;
  const sys = [
    `너는 폰 안에서 일어난 일을 이야기의 흐름으로 정리한다. 폰 주인은 ${me}(${phone.me.nick}).`,
    '아래 "새 활동"(SNS·커뮤니티·웹·뉴스)을 2~6줄로 줄인다. 한 줄에 하나, "- [분류] 내용". 분류: SNS / 커뮤니티:게시판이름 / 웹 / 뉴스.',
    '- 원문을 옮기지 말고 줄거리처럼 쓴다: 누가 어떤 말을 했고(핵심 말만 짧게 "…"로 인용), 누가 어떻게 반응했는지.',
    `- ${me}가 쓴 글·댓글과 그 반응, 이름 있는 인물의 글을 먼저. 모르는 계정·군중은 "사람들은 …"처럼 묶는다.`,
    `- 웹은 ${me}만 아는 일이라 줄 끝에 "(나만 앎)"을 붙인다. 익명 게시판의 실제 작성자는 그 사람만 안다고 적는다.`,
    '- 사소한 것은 버리고 이야기에 쓸 만한 것(관계·소문·사건·감정)을 남긴다. 각 줄 120자 이내. 다른 말은 쓰지 않는다.',
  ].join('\n');
  const prev = phone.flow.lines.slice(-6);
  return [
    { role: 'system', content: sys },
    { role: 'user', content: `${prev.length ? `[이전 흐름 — 이어지는 내용이면 참고]\n${prev.map((l) => `- ${l}`).join('\n')}\n\n` : ''}[새 활동 — ${clock.known ? fmtLabel(clock.min) : '시각 미정'}까지]\n${input}` },
  ];
}
// 본편 기억: 기억한 곳 다음부터, 최근 keep개는 원문으로 따로 보므로 빼고
export function storyTargets(messages, story, keep = 4, max = 40) {
  const list = (messages || []).filter((m) => m && (m.role === 'user' || m.role === 'assistant'));
  let start = 0;
  if (story.upto) { const i = list.findIndex((m) => m.id === story.upto); start = i >= 0 ? i + 1 : Math.min(list.length, story.uptoIdx + 1); }
  const end = list.length - keep;
  return end > start ? list.slice(Math.max(start, end - max), end) : [];
}
export function buildStoryMessages({ story, targets, world = [], personaName, chatName = '' }) {
  const sys = [
    '너는 긴 롤플레이 이야기를, 그 세계의 폰 속 인물들(메신저·SNS·게시판·뉴스를 쓰는 사람들)이 참고할 수 있게 압축한다.',
    '출력은 두 부분뿐, 다른 말은 쓰지 않는다:',
    '[세계]',
    '- 세계·시대·장소·조직·규칙 중 폰 속 사람들이 알 만한 것 (최대 10줄)',
    '[줄거리]',
    '- 지금까지 일어난 일, 시간 순 (최대 14줄)',
    '',
    '- 이전 줄거리를 이어받아 새 장면을 더한다. 오래된 일은 더 짧게 합친다. 마지막 줄은 지금 상황.',
    '- 관계 변화·약속·소문이 될 만한 사건을 남기고, 비밀은 누가 아는지 적는다(예: "(헨리만 앎)").',
    `- 주인공은 ${personaName || '나'}. 각 줄 120자 이내.`,
  ].join('\n');
  const body = [
    story.world.length ? `[이전 세계]\n${story.world.map((l) => `- ${l}`).join('\n')}` : '',
    story.plot.length ? `[이전 줄거리]\n${story.plot.map((l) => `- ${l}`).join('\n')}` : '',
    world.length ? `[로어북 — 지금 켜진 항목]\n${world.map((w) => `### ${w.name}\n${cut(w.content, 700)}`).join('\n\n')}` : '',
    `[새 장면${chatName ? ` — ${chatName}` : ''}]\n${targets.map((m) => `${m.role === 'user' ? personaName || '나' : m.name || '본편'}: ${cut(stripBlocks(m.content || '').trim(), 1200)}`).join('\n\n')}`,
  ].filter(Boolean).join('\n\n');
  return [{ role: 'system', content: sys }, { role: 'user', content: body }];
}
export function parseStory(text) {
  const out = { world: [], plot: [] };
  let cur = null;
  for (const raw of String(text || '').replace(/```[a-z]*\n?|```/gi, '').split(/\r?\n/)) {
    const l = raw.trim();
    if (/^\[?\s*#*\s*세계\s*\]?\s*:?$/.test(l)) { cur = 'world'; continue; }
    if (/^\[?\s*#*\s*줄거리\s*\]?\s*:?$/.test(l)) { cur = 'plot'; continue; }
    const t = l.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').trim();
    if (cur && t.length >= 2) out[cur].push(t.slice(0, 300));
  }
  out.world = out.world.slice(0, 12);
  out.plot = out.plot.slice(-16);
  return out;
}
// 폰 안 생성(답장·SNS·게시판·뉴스·검색)에 줄 이야기 배경: 세계 + 줄거리 + 폰 흐름(나만 아는 웹 제외) + 최근 장면
export function storyContext(phone, recent, { flow = true } = {}) {
  const s = phone.story;
  const fl = flow ? phone.flow.lines.filter((l) => !/나만 앎|\[웹/.test(l)).slice(-6) : [];
  return [
    s.world.length ? `(세계)\n${s.world.map((l) => `- ${l}`).join('\n')}` : '',
    s.plot.length ? `(지금까지 줄거리)\n${s.plot.map((l) => `- ${l}`).join('\n')}` : '',
    fl.length ? `(폰 안 최근 흐름 — SNS·커뮤니티·뉴스)\n${fl.map((l) => `- ${l}`).join('\n')}` : '',
    recent ? `(최근 장면 원문)\n${recent}` : '',
  ].filter(Boolean).join('\n\n');
}

// 알림: 폰 안의 새 소식 모음. go = 누르면 갈 곳
const cleanGo = (g) => { const r = g && typeof g === 'object' ? g : {}; return Object.fromEntries(['screen', 'thread', 'view', 'id', 'board'].map((k) => [k, str(r[k], 120)]).filter(([, v]) => v)); };
export const cleanNotif = (n) => ({ id: str(n.id, 40) || rid('a'), kind: str(n.kind, 12), icon: str(n.icon, 8), title: str(n.title, 80), text: str(n.text, 200), who: str(n.who, 80), go: cleanGo(n.go), at: Number.isFinite(n.at) ? n.at : null, ts: Number(n.ts) || 0 });

export const threadKey = { dm: (pid) => `dm:${pid}`, sms: (pid) => `sms:${pid}`, ch: (sid, cid) => `ch:${sid}:${cid}` };
export function splitThread(key) {
  const [k, a, b] = String(key || '').split(':');
  if (k === 'dm' || k === 'sms') return { kind: k, person: [a, b].filter(Boolean).join(':') };
  if (k === 'ch') return { kind: 'ch', server: a, channel: b };
  return null;
}

// 메시지 id → 지금 채팅에서의 위치. 지워진 메시지면 적어 둔 위치(넘치면 끝)로.
export const makeIdxOf = (ids) => {
  const map = new Map(ids.map((id, i) => [id, i]));
  return (id, fallback = -1) => {
    if (id && map.has(id)) return map.get(id);
    if (!id) return Math.min(fallback, ids.length - 1);
    return Math.min(fallback, ids.length - 1);
  };
};

// 지금 시각·장소 = 본편 기준점 + 그 뒤 폰에서 흐른 시간·보정
export function clockNow(fold, phone) {
  const idxOf = makeIdxOf(fold.ids);
  let min = fold.clockMin;
  let since = 0;
  let place = fold.place;
  let placeIdx = fold.placeIdx;
  let approx = !!fold.approx;
  for (const e of phone.clockLog) {
    const ei = idxOf(e.after, e.afterIdx);
    if (ei >= fold.anchorIdx) {
      if (Number.isFinite(e.set)) { min = e.set; since = 0; approx = false; } else if (Number.isFinite(e.add) && min != null) { min += e.add; since += e.add; }
    }
    if (typeof e.place === 'string' && ei >= placeIdx) { place = e.place; placeIdx = ei; }
  }
  return { min, since, place, known: min != null, approx, raw: fold.clockRaw, src: fold.clockSrc };
}

// 마지막 채팅 메시지(폰 행동이 그 "뒤"에 일어났다고 적는 기준)
export const lastAfter = (fold) => {
  const i = fold.ids.length - 1;
  return { after: i >= 0 ? fold.ids[i] : '', afterIdx: i };
};

// 시간 흐름을 적는다. 같은 기준 뒤의 연속 add는 하나로 합친다.
export function logAdd(phone, fold, minutes, why = '') {
  const m = Math.round(minutes);
  if (!(m > 0)) return;
  const { after, afterIdx } = lastAfter(fold);
  const last = phone.clockLog[phone.clockLog.length - 1];
  if (last && Number.isFinite(last.add) && last.after === after && last.why === why && !('place' in last)) { last.add += m; last.ts = Date.now(); return; }
  phone.clockLog.push({ after, afterIdx, add: m, why, ts: Date.now() });
}
export function logSet(phone, fold, { min, place } = {}) {
  const { after, afterIdx } = lastAfter(fold);
  const e = { after, afterIdx, why: '보정', ts: Date.now() };
  if (Number.isFinite(min)) e.set = min;
  if (typeof place === 'string') e.place = str(place, 120);
  if ('set' in e || 'place' in e) phone.clockLog.push(e);
}

// ── 사람·서버 찾기 ──
const norm = (s) => String(s || '').replace(/\s+/g, '').toLowerCase();
export function findPerson(phone, name) {
  const n = norm(name);
  if (!n) return null;
  const list = Object.values(phone.people);
  return list.find((p) => norm(p.name) === n || norm(p.nick) === n)
    || list.find((p) => n.length >= 2 && (norm(p.name).startsWith(n) || n.startsWith(norm(p.name)) || norm(p.nick).startsWith(n)))
    || null;
}
export const isMeName = (phone, name, personaName = '') => {
  const n = norm(name);
  return !!n && (ME_WORDS.map(norm).includes(n) || n === norm(phone.me.nick) || n === norm(phone.me.name) || (personaName && n === norm(personaName)));
};
export const findServer = (phone, name) => phone.servers.find((s) => norm(s.name) === norm(name) || s.id === name) || null;

// ── 화면용 보기(폰 파일 + 본편에서 온 메시지 합치기) ──
// 본편 메시지에 나온 처음 보는 사람·서버는 임시로(auto) 보이게만 한다. 저장은 하지 않는다.
export function buildView(phone, fold, personaName = '') {
  const people = { ...phone.people };
  const servers = phone.servers.map((s) => ({ ...s, channels: [...s.channels], members: [...s.members] }));
  const temp = (name) => {
    const hit = findPerson({ people }, name);
    if (hit) return hit.id;
    const p = cleanPerson({ id: `x:${name}`, name });
    people[p.id] = { ...p, auto: true };
    return p.id;
  };
  const idxOf = makeIdxOf(fold.ids);
  const items = [];
  for (const s of fold.story) {
    let thread, from;
    if (s.kind === 'ch') {
      let sv = servers.find((x) => norm(x.name) === norm(s.server));
      if (!sv) { sv = cleanServer({ id: `x:${s.server}`, name: s.server, channels: [{ id: s.channel, name: s.channel }] }); sv.auto = true; servers.push(sv); }
      let ch = sv.channels.find((c) => norm(c.name) === norm(s.channel) && c.kind === 'text');
      if (!ch) { ch = { id: `x-${s.channel}`, name: s.channel, kind: 'text', auto: true }; sv.channels.push(ch); }
      from = isMeName(phone, s.from, personaName) ? 'me' : temp(s.from);
      if (from !== 'me' && !sv.members.includes(from)) sv.members.push(from);
      thread = threadKey.ch(sv.id, ch.id);
    } else {
      const meFrom = isMeName(phone, s.from, personaName);
      const other = meFrom ? s.to : s.from;
      if (!other || isMeName(phone, other, personaName)) continue;
      const pid = temp(other);
      from = meFrom ? 'me' : pid;
      thread = s.kind === 'sms' ? threadKey.sms(pid) : threadKey.dm(pid);
    }
    items.push({ id: `s:${s.msgId}:${s.line}`, thread, from, text: s.text, at: s.at, src: 'story', pos: s.idx * 1000 + s.line });
  }
  for (const m of phone.msgs) items.push({ ...m, src: 'phone', pos: idxOf(m.after, m.afterIdx) * 1000 + 500 + m.seq / 1e6 });
  items.sort((a, b) => a.pos - b.pos);
  for (const it of items) { const mk = phone.marks?.[it.id]; if (mk) { if (mk.pin) it.pin = true; if (Object.keys(mk.react || {}).length) it.react = mk.react; } }
  const threads = {};
  for (const it of items) (threads[it.thread] ||= []).push(it);
  // 상태: 본편이 적은 상태를 사람에 붙임
  const statuses = {};
  for (const [who, v] of Object.entries(fold.statuses)) {
    const p = findPerson({ people }, who);
    if (p) statuses[p.id] = v;
  }
  const voice = {};
  for (const [k, names] of Object.entries(fold.voice)) {
    const [sname, cname] = k.split('/');
    const sv = servers.find((x) => norm(x.name) === norm(sname));
    if (!sv) continue;
    const ch = sv.channels.find((c) => norm(c.name) === norm(cname) && c.kind === 'voice');
    if (!ch) continue;
    voice[`${sv.id}:${ch.id}`] = names.map((n) => (isMeName(phone, n, personaName) ? 'me' : findPerson({ people }, n)?.id)).filter(Boolean);
  }
  return { people, servers, threads, statuses, voice };
}

// 대화방 참가자(나 제외)
export function participants(view, key) {
  const t = splitThread(key);
  if (!t) return [];
  if (t.kind === 'ch') return view.servers.find((s) => s.id === t.server)?.members || [];
  return view.people[t.person] ? [t.person] : [];
}
export function threadTitle(view, key) {
  const t = splitThread(key);
  if (!t) return '';
  if (t.kind === 'ch') {
    const s = view.servers.find((x) => x.id === t.server);
    const c = s?.channels.find((x) => x.id === t.channel);
    return `${s?.name || '?'} #${c?.name || '?'}`;
  }
  const p = view.people[t.person];
  return `${t.kind === 'sms' ? '문자' : 'DM'} ${p?.nick || p?.name || '?'}`;
}
export const nameOf = (view, phone, id) => (id === 'me' ? phone.me.nick : view.people[id]?.nick || view.people[id]?.name || '?');

const cut = (s, n) => (s.length > n ? `${s.slice(0, n)}…` : s);
// 새로고침 뒤 군중 목록: 이번에 나온 모르는 계정은 올리고, 6번 넘게 안 나온 계정은 사라진다
export function updateCrowd(phone, names) {
  const sns = phone.sns;
  sns.count += 1;
  for (const name of names) {
    const hit = sns.crowd.find((k) => k.name === name);
    if (hit) { hit.last = sns.count; hit.n += 1; } else sns.crowd.push({ name, vibe: '', last: sns.count, n: 1 });
  }
  sns.crowd = sns.crowd.filter((k) => sns.count - k.last <= 6 && !phone.cfg.hidden.includes(k.name) && !findPerson(phone, k.name)).slice(-40);
}
// 피드에 나올 수 있는 사람(활동 0·SNS 끔 제외), 활동량 순
export function snsCast(view) {
  return Object.values(view.people).filter((p) => !p.auto && p.sns !== false && (p.activity ?? 2) > 0).sort((a, b) => (b.activity ?? 2) - (a.activity ?? 2));
}
// ── SNS 보기 ──
// 작성자 이름 → id. 나면 'me', 아는 사람이면 그 id, 아니면 'x:이름'(피드에서만 보이는 계정, 사람 목록에 넣지 않음)
export function snsAuthor(view, phone, name, personaName = '') {
  const n = String(name || '').replace(/^[@*]+|\*+$/g, '').trim();
  if (!n) return '';
  if (isMeName(phone, n, personaName)) return 'me';
  return findPerson({ people: view.people }, n)?.id || `x:${n.slice(0, 40)}`;
}
export const snsName = (view, phone, id) => (id === 'me' ? phone.me.nick : id.startsWith('x:') && !view.people[id] ? id.slice(2) : nameOf(view, phone, id));
// 본편 SNS 글 + 폰 SNS 글 → 최신순
export function buildSnsView(phone, fold, view, personaName = '') {
  const idxOf = makeIdxOf(fold.ids);
  const out = [];
  for (const s of fold.sns || []) {
    const from = snsAuthor(view, phone, s.from, personaName);
    if (!from) continue;
    const id = `s:${s.msgId}:${s.line}`;
    out.push({ id, from, text: s.text, photo: s.photo, ...cleanMeta(phone.sns.meta[id] || {}), at: s.at, src: 'story', pos: s.idx * 1000 + s.line });
  }
  for (const p of phone.sns.posts) out.push({ ...p, src: 'phone', pos: idxOf(p.after, p.afterIdx) * 1000 + 500 + p.seq / 1e6 });
  // 시각이 있으면 시각, 없으면 놓인 자리로
  out.sort((a, b) => (a.at != null && b.at != null && a.at !== b.at ? b.at - a.at : b.pos - a.pos));
  return out;
}

// 모델 출력(피드) 줄 형식:
// [글 -35] 이름: 본문        ← -35 = 35분 전(생략하면 방금). 다음 줄들(태그 없음)은 본문에 이어 붙음
// [사진] 설명                ← 바로 앞 글에 붙은 사진
// [좋아요] 12
// [댓글] 이름: 글
const TAG_LINE = /^\s*\[\s*(글|사진|좋아요|댓글)\s*(?:([-+]?\s*\d{1,4})\s*(분|시간)?)?\s*\]\s*(.*)$/;
export function parseFeed(text) {
  const posts = [];
  let cur = null;
  for (const raw of String(text || '').replace(/```[a-z]*\n?|```/gi, '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const m = line.match(TAG_LINE);
    if (!m) { if (cur && !cur.comments.length && line.length < 800 && !/^[<(]/.test(line)) cur.text += `\n${line}`; continue; }
    const [, tag, num, unit, rest] = m;
    if (tag === '글') {
      const nm = rest.match(/^([^:：\n]{1,40}?)\s*[:：]\s*(.*)$/);
      if (!nm) { cur = null; continue; }
      const ago = num ? Math.abs(parseInt(num.replace(/\s/g, ''), 10)) * (unit === '시간' ? 60 : 1) : 0;
      cur = { name: nm[1].trim(), ...splitPhoto(nm[2]), likes: null, comments: [], ago: Math.min(ago, 60 * 24 * 7) };
      posts.push(cur);
    } else if (!cur) continue;
    else if (tag === '사진') cur.photo = rest.replace(/^[:：]\s*/, '').trim().slice(0, 200);
    else if (tag === '좋아요') cur.likes = clampInt(String(rest || num || '').replace(/[^\d]/g, ''), 0, 9999999, 0);
    else if (tag === '댓글') { const cm = rest.match(/^([^:：\n]{1,40}?)\s*[:：]\s*(.+)$/); if (cm) cur.comments.push({ name: cm[1].trim(), text: cm[2].trim().slice(0, 600) }); }
  }
  return posts.filter((p) => p.text.trim() || p.photo).map((p) => ({ ...p, text: p.text.trim().slice(0, 2000) })).slice(0, 8);
}
// 반응(내 글·댓글에): [좋아요] n / [댓글] 이름: 글
export function parseReactions(text) {
  const r = { likes: null, comments: [] };
  for (const raw of String(text || '').split(/\r?\n/)) {
    const m = raw.trim().match(TAG_LINE);
    if (!m) continue;
    if (m[1] === '좋아요') r.likes = clampInt(String(m[4] || m[2] || '').replace(/[^\d]/g, ''), 0, 9999999, 0);
    else if (m[1] === '댓글') { const cm = m[4].match(/^([^:：\n]{1,40}?)\s*[:：]\s*(.+)$/); if (cm) r.comments.push({ name: cm[1].trim(), text: cm[2].trim().slice(0, 600) }); }
  }
  r.comments = r.comments.slice(0, 8);
  return r;
}
export function snsPostLine(view, phone, p, { comments = 3 } = {}) {
  const head = `${p.at != null ? `${fmtHM(p.at)} ` : ''}${snsName(view, phone, p.from)}: ${cut(p.text, 400)}${p.photo ? ` [사진: ${cut(p.photo, 120)}]` : ''}`;
  const tail = [`♥${p.likes || 0}`, ...p.comments.slice(-comments).map((c) => `${snsName(view, phone, c.from)} "${cut(c.text, 120)}"`)];
  return `${head} (${tail.join(' / ')})`;
}
const SNS_RULES = [
  '- 실제 SNS(인스타·X 같은 곳)에 올라가는 글만 쓴다. 지문·행동 묘사·내레이션 금지. 해시태그, 이모지, 줄임말은 인물에 맞게.',
  '- 인물의 말투·성격·관계를 카드대로 지킨다. 공개된 피드이므로 DM에서만 한 비밀은 올리지 않는다.',
  '- 폰 주인의 글·댓글은 쓰지 않는다.',
];
export function buildFeedMessages({ view, phone, cards, recentStory, clock, personaName, feed }) {
  const cfg = phone.cfg;
  const cast = snsCast(view);
  const byAct = [3, 2, 1].map((a) => [ACTIVITY[a], cast.filter((p) => (p.activity ?? 2) === a).map((p) => `${p.name}${p.handle ? `(@${p.handle})` : ''}${p.tier === 'npc' ? '·조연' : ''}`)]).filter(([, l]) => l.length);
  const crowdMax = [0, 1, 2, 3][cfg.crowd];
  const crowdNow = phone.sns.crowd.slice(-12).map((k) => k.name);
  const sys = [
    `너는 ${phone.me.nick}(${personaName || phone.me.name})의 폰 속 SNS 피드를 채운다. 폰 주인이 팔로우하는 사람들의 새 글을 쓴다.`,
    cfg.snsWorld ? `이 SNS의 분위기·세계: ${cfg.snsWorld}` : '',
    `올릴 수 있는 사람(활동량 순 — 자주일수록 더 자주 올린다): ${byAct.map(([k, l]) => `[${k}] ${l.join(', ')}`).join(' / ') || '(없음)'}`,
    crowdMax ? `군중(이름 모를 계정 — 동네 가게·학교 사람·지나가는 유저 등): 글 최대 ${crowdMax}개, 댓글에도 낄 수 있다. 최근 보인 군중: ${crowdNow.join(', ') || '(없음)'} — 다시 나와도 되고 새로 만들어도 된다.` : '군중(이름 모를 계정)은 쓰지 않는다. 위 사람만.',
    `이번에 새 글 ${Math.max(1, Math.min(4, cast.length))}~${Math.max(2, Math.min(5, cast.length + crowdMax))}개. 위 사람이 아무도 안 올릴 시간이면 적게.`,
    '',
    '출력 형식 — 이 줄들만 쓴다:',
    '[글 -분] 이름: 본문      (-분 = 지금으로부터 몇 분 전에 올렸는지. 0~600)',
    '[사진] 사진 설명          (사진이 있으면, 한 줄)',
    '[좋아요] 숫자',
    '[댓글] 이름: 댓글         (0~3개)',
    '',
    ...SNS_RULES,
    '- 지금 시각과 각자의 생활·본편 상황에 맞는 글을 쓴다. 이미 피드에 있는 글을 되풀이하지 않는다.',
    '- 조연은 카드가 없으니 이름·메모에 맞게 가볍게. 군중은 성격을 일관되게(같은 이름이면 같은 사람).',
  ].filter((x) => x !== '').join('\n');
  const ctx = [
    `[지금] ${clock.known ? fmtLabel(clock.min) : '시각 미정'}`,
    cards.length ? `[인물]\n${cards.map((c) => `### ${c.name}\n${c.text}`).join('\n\n')}` : '',
    recentStory ? `[본편 — 세계·줄거리·최근 장면, 참고용]\n${recentStory}` : '',
    phone.memory.notes.length ? `[폰 기억]\n${phone.memory.notes.slice(-20).map((n) => `- ${n}`).join('\n')}` : '',
    `[지금 피드(최신순)]\n${feed.slice(0, 12).map((p) => snsPostLine(view, phone, p, { comments: 2 })).join('\n') || '(아직 없음)'}`,
  ].filter(Boolean).join('\n\n');
  return [{ role: 'system', content: sys }, { role: 'user', content: `${ctx}\n\n새 글만 형식대로 써라.` }];
}
// 반응 요청: kind = 'post'(내 글에 좋아요·댓글) | 'comment'(내 댓글에 답글)
export function buildReactMessages({ view, phone, cards, recentStory, clock, personaName, post, kind }) {
  const known = Object.values(view.people).filter((p) => !p.auto).map((p) => p.name);
  const author = snsName(view, phone, post.from);
  const sys = [
    `너는 SNS 속 인물들을 연기한다. 폰 주인은 ${phone.me.nick}(${personaName || phone.me.name}).`,
    kind === 'post'
      ? `폰 주인이 방금 올린 글에 팔로워들이 반응한다. 좋아요 수와 댓글 0~4개를 쓴다. 댓글은 알 만한 사람만: ${known.join(', ') || '(없음)'}.`
      : `폰 주인이 「${author}」의 글에 댓글을 달았다. ${post.from === 'me' ? '' : `${author}(글쓴이)가 답글을 다는 게 자연스러우면 단다. `}다른 사람이 끼는 건 자연스러울 때만. 답할 게 없으면 "(답 없음)".`,
    '',
    '출력 형식 — 이 줄들만 쓴다:',
    ...(kind === 'post' ? ['[좋아요] 숫자'] : []),
    '[댓글] 이름: 댓글',
    '',
    ...SNS_RULES,
  ].join('\n');
  const ctx = [
    `[지금] ${clock.known ? fmtLabel(clock.min) : '시각 미정'}`,
    cards.length ? `[인물]\n${cards.map((c) => `### ${c.name}\n${c.text}`).join('\n\n')}` : '',
    recentStory ? `[본편 — 세계·줄거리·최근 장면, 참고용]\n${recentStory}` : '',
    `[글] ${snsPostLine(view, phone, post, { comments: 0 })}`,
    post.comments.length ? `[댓글 지금까지]\n${post.comments.slice(-12).map((c) => `${snsName(view, phone, c.from)}: ${c.text}`).join('\n')}` : '',
  ].filter(Boolean).join('\n\n');
  return [{ role: 'system', content: sys }, { role: 'user', content: `${ctx}\n\n형식대로만 써라.` }];
}

// ── 커뮤니티 보기 ──
const findBoard = (phone, name) => { const n = norm(name); return phone.comm.boards.find((b) => norm(b.name) === n || b.id === name) || phone.comm.boards.find((b) => n.length >= 2 && (norm(b.name).includes(n) || n.includes(norm(b.name)))) || null; };
export { findBoard };
// 작성자 이름 → id: 나 / 아는 사람 / 'crowd'(이름 없는 익명 군중) / 'x:닉네임'(닉네임 군중)
const ANON_WORDS = ['군중', '익명', 'ㅇㅇ', '모름', '누군가'];
export function commAuthor(view, phone, name, personaName = '') {
  const n = String(name || '').replace(/^[@*]+|\*+$/g, '').trim();
  if (!n || ANON_WORDS.includes(n) || /^익명\d*$/.test(n)) return 'crowd';
  return snsAuthor(view, phone, n, personaName);
}
// 화면에 보일 이름
export function commShown(board, view, phone, from, shown) {
  if (shown) return shown;
  if (board?.anon) return '익명';
  if (from === 'me') return board?.myNick || phone.me.nick;
  if (from === 'crowd') return 'ㅇㅇ';
  return board?.nicks[from] || (from.startsWith('x:') && !view.people[from] ? from.slice(2) : nameOf(view, phone, from));
}
export function buildCommView(phone, fold, view, personaName = '') {
  const idxOf = makeIdxOf(fold.ids);
  const out = [];
  for (const c of fold.comm || []) {
    const b = findBoard(phone, c.board);
    if (!b) continue;
    const from = commAuthor(view, phone, c.from, personaName);
    const id = `s:${c.msgId}:${c.line}`;
    out.push({ id, board: b.id, from, shown: c.shown || commShown(b, view, phone, from, ''), title: c.title, text: c.text, ...cleanCMeta(phone.comm.meta[id] || {}), at: c.at, src: 'story', pos: c.idx * 1000 + c.line });
  }
  const anonFix = (b, x) => (b?.anon && ANON_WORDS.includes(x.shown) ? { ...x, shown: '익명' } : x);
  for (const q of phone.comm.posts) { const b = phone.comm.boards.find((x) => x.id === q.board); out.push({ ...anonFix(b, q), comments: q.comments.map((k) => anonFix(b, k)), src: 'phone', pos: idxOf(q.after, q.afterIdx) * 1000 + 500 + q.seq / 1e6 }); }
  out.sort((a, b) => (a.at != null && b.at != null && a.at !== b.at ? b.at - a.at : b.pos - a.pos));
  return out;
}
// 모델 출력(게시판):
// [글 -35] 작성자 (표시이름): 제목
// 본문 여러 줄
// [추천] 12
// [댓글] 작성자 (표시이름): 댓글
const CTAG = /^\s*\[\s*(글|추천|댓글)\s*(?:([-+]?\s*\d{1,4})\s*(분|시간)?)?\s*\]\s*(.*)$/;
const WHO = /^([^:：(（\n]{1,40}?)\s*(?:[(（]([^)）\n]{0,30})[)）])?\s*[:：]\s*(.*)$/;
export function parseBoard(text) {
  const posts = [];
  let cur = null;
  for (const raw of String(text || '').replace(/```[a-z]*\n?|```/gi, '').split(/\r?\n/)) {
    const line = raw.replace(/\s+$/, '');
    const m = line.match(CTAG);
    if (!m) { if (cur && !cur.comments.length && line.trim().length < 1000) cur.text += `${cur.text ? '\n' : ''}${line.trim()}`; continue; }
    const [, tag, num, unit, rest] = m;
    if (tag === '글') {
      const w = rest.match(WHO);
      if (!w || !w[3].trim()) { cur = null; continue; }
      const ago = num ? Math.abs(parseInt(num.replace(/\s/g, ''), 10)) * (unit === '시간' ? 60 : 1) : 0;
      cur = { name: w[1].trim(), shown: (w[2] || '').trim(), title: w[3].trim().slice(0, 120), text: '', up: null, comments: [], ago: Math.min(ago, 60 * 24 * 7) };
      posts.push(cur);
    } else if (!cur) continue;
    else if (tag === '추천') cur.up = clampInt(String(rest || num || '').replace(/[^\d]/g, ''), 0, 9999999, 0);
    else if (tag === '댓글') { const w = rest.match(WHO); if (w && w[3].trim()) cur.comments.push({ name: w[1].trim(), shown: (w[2] || '').trim(), text: w[3].trim().slice(0, 800) }); }
  }
  return posts.map((q) => ({ ...q, text: q.text.replace(/\n{3,}/g, '\n\n').trim().slice(0, 4000) })).slice(0, 10);
}
export function parseCommReactions(text) {
  const r = { up: null, comments: [] };
  for (const raw of String(text || '').split(/\r?\n/)) {
    const m = raw.trim().match(CTAG);
    if (!m) continue;
    if (m[1] === '추천') r.up = clampInt(String(m[4] || m[2] || '').replace(/[^\d]/g, ''), 0, 9999999, 0);
    else if (m[1] === '댓글') { const w = m[4].match(WHO); if (w && w[3].trim()) r.comments.push({ name: w[1].trim(), shown: (w[2] || '').trim(), text: w[3].trim().slice(0, 800) }); }
  }
  r.comments = r.comments.slice(0, 10);
  return r;
}
// 글쓴이 이름 정하기(저장할 표시 이름). 닉네임 게시판에서 사람의 닉은 처음 쓴 것을 기억한다.
export function commName(board, view, phone, from, shown) {
  if (board.anon) return shown && !/^익명\d*$/.test(shown) && !ANON_WORDS.includes(shown) && from === 'crowd' ? shown : '익명';
  if (from === 'me') return board.myNick || phone.me.nick;
  if (from !== 'crowd' && !from.startsWith('x:')) { if (!board.nicks[from] && shown) board.nicks[from] = shown.slice(0, 30); return board.nicks[from] || nameOf(view, phone, from); }
  return shown || (from.startsWith('x:') ? from.slice(2) : 'ㅇㅇ');
}
export function commPostLine(board, view, phone, q, { comments = 2, real = true } = {}) {
  const who = (from, shown) => `${shown || commShown(board, view, phone, from, '')}${real && board?.anon && from !== 'crowd' ? `[실제: ${from === 'me' ? phone.me.nick : snsName(view, phone, from)}]` : ''}`;
  const head = `${q.at != null ? `${fmtHM(q.at)} ` : ''}${who(q.from, q.shown)}: 「${cut(q.title, 80)}」${q.text ? ` ${cut(q.text.replace(/\n+/g, ' '), 220)}` : ''}`;
  const tail = [`추천${q.up || 0}`, ...q.comments.slice(-comments).map((k) => `${who(k.from, k.shown)} "${cut(k.text, 100)}"`)];
  return `${head} (${tail.join(' / ')})`;
}
const commCastLines = (view, board) => {
  const cast = Object.values(view.people).filter((p) => !p.auto && (p.activity ?? 2) > 0);
  return [3, 2, 1].map((a) => [ACTIVITY[a], cast.filter((p) => (p.activity ?? 2) === a).map((p) => `${p.name}${!board.anon && board.nicks[p.id] ? `(닉: ${board.nicks[p.id]})` : ''}${p.tier === 'npc' ? '·조연' : ''}`)]).filter(([, l]) => l.length).map(([k, l]) => `[${k}] ${l.join(', ')}`).join(' / ');
};
const commRules = (board, me) => [
  '- 실제 인터넷 커뮤니티 글처럼: 게시판 말투, 줄임말, 드립, 짧은 댓글, 가끔 싸움·뻘글. 지문·내레이션 금지. 그림·짤은 [짤: 설명]으로.',
  board.anon ? '- 익명 게시판: 모든 표시이름은 "익명". 인물은 정체를 밝히지 않는다(아는 사람만 눈치챌 단서 정도). 군중의 작성자는 "군중".' : '- 닉네임 게시판: 표시이름 = 그 사람의 이 게시판 닉네임(위에 있으면 그대로, 없으면 만들어서 계속 같은 걸). 군중은 작성자에도 닉네임을 쓴다.',
  board.adult ? '- 성인(19+) 게시판: 성인 주제를 다룰 수 있다. 등장하는 모든 사람은 성인이다.' : '',
  `- 인물의 성격·관심사·말투는 카드대로. 주제에 관심 없을 사람은 오지 않는다. 대부분의 글·댓글은 군중이 쓴다. ${me}(폰 주인)의 글·댓글은 쓰지 않는다.`,
].filter(Boolean);
export function buildBoardMessages({ view, phone, board, cards, recentStory, clock, personaName, posts }) {
  const me = phone.me.nick;
  const sys = [
    `너는 ${me}(${personaName || phone.me.name})의 폰 속 커뮤니티 「${board.name}」 게시판을 채운다. ${board.anon ? '익명 게시판' : '닉네임 게시판'}${board.adult ? ' · 성인(19+)' : ''}.`,
    board.topic ? `주제·분위기: ${board.topic}` : '',
    `올 수 있는 아는 사람(활동량 순): ${commCastLines(view, board) || '(없음)'}`,
    !board.anon && board.crowd.length ? `자주 보이는 군중 닉네임: ${board.crowd.slice(-12).map((k) => k.name).join(', ')} — 다시 나와도 되고 새로 만들어도 된다.` : '',
    '새 글 3~6개(대부분 군중, 아는 사람은 주제에 맞을 때만 0~2개). 각 글에 추천 수와 댓글 0~5개.',
    '',
    '출력 형식 — 이 줄들만 쓴다:',
    '[글 -분] 작성자 (표시이름): 제목      (-분 = 몇 분 전에 올렸는지 0~600. 작성자 = 실제 인물 이름, 군중이면 ' + (board.anon ? '"군중"' : '닉네임') + ')',
    '본문(여러 줄 가능)',
    '[추천] 숫자',
    '[댓글] 작성자 (표시이름): 댓글',
    '',
    ...commRules(board, me),
    '- 지금 시각·본편 상황·폰 주인 주변 사람들의 생활이 은근히 비칠 수 있다. 이미 있는 글을 되풀이하지 않는다.',
  ].filter((x) => x !== '').join('\n');
  const ctx = [
    `[지금] ${clock.known ? fmtLabel(clock.min) : '시각 미정'}`,
    cards.length ? `[인물]\n${cards.map((c) => `### ${c.name}\n${c.text}`).join('\n\n')}` : '',
    recentStory ? `[본편 — 세계·줄거리·최근 장면, 참고용]\n${recentStory}` : '',
    `[지금 게시판(최신순)]\n${posts.slice(0, 12).map((q) => commPostLine(board, view, phone, q)).join('\n') || '(아직 없음)'}`,
  ].filter(Boolean).join('\n\n');
  return [{ role: 'system', content: sys }, { role: 'user', content: `${ctx}\n\n새 글만 형식대로 써라.` }];
}
export function buildCommReactMessages({ view, phone, board, cards, recentStory, clock, personaName, post, kind }) {
  const me = phone.me.nick;
  const sys = [
    `너는 커뮤니티 「${board.name}」(${board.anon ? '익명' : '닉네임'}${board.adult ? ', 19+' : ''}) 사람들을 연기한다. 폰 주인은 ${me}(${personaName || phone.me.name}).`,
    kind === 'post'
      ? `폰 주인이 방금 글을 올렸다(표시: ${post.shown || commShown(board, view, phone, 'me', '')}). ${board.anon ? '다른 사람들은 글쓴이가 누군지 모른다. ' : ''}추천 수와 댓글 2~6개를 쓴다.`
      : `폰 주인이 이 글에 댓글을 달았다. 글쓴이나 다른 사람이 답하는 게 자연스러우면 댓글 0~3개. 없으면 "(답 없음)".`,
    `아는 사람(올 만하면): ${commCastLines(view, board) || '(없음)'}`,
    '',
    '출력 형식 — 이 줄들만:',
    ...(kind === 'post' ? ['[추천] 숫자'] : []),
    '[댓글] 작성자 (표시이름): 댓글',
    '',
    ...commRules(board, me),
  ].join('\n');
  const ctx = [
    `[지금] ${clock.known ? fmtLabel(clock.min) : '시각 미정'}`,
    cards.length ? `[인물]\n${cards.map((c) => `### ${c.name}\n${c.text}`).join('\n\n')}` : '',
    recentStory ? `[본편 — 세계·줄거리·최근 장면, 참고용]\n${recentStory}` : '',
    `[글] ${commPostLine(board, view, phone, post, { comments: 0 })}`,
    post.comments.length ? `[댓글 지금까지]\n${post.comments.slice(-15).map((k) => `${k.shown || commShown(board, view, phone, k.from, '')}${board.anon && k.from !== 'crowd' ? `[실제: ${k.from === 'me' ? me : snsName(view, phone, k.from)}]` : ''}: ${k.text}`).join('\n')}` : '',
  ].filter(Boolean).join('\n\n');
  return [{ role: 'system', content: sys }, { role: 'user', content: `${ctx}\n\n형식대로만 써라.` }];
}

// ── 웹(이야기 세계의 인터넷) ──
// searches: 검색 기록과 결과, pages: 열어본 페이지(본문은 모델이 씀, 한 번 쓰면 저장), news: 뉴스 헤드라인
// 본편 블록 "뉴스 언론사: 제목 | 요약"도 뉴스로 읽는다.
const cleanResult = (x) => (x && typeof x.title === 'string' && x.title.trim() ? { title: str(x.title, 120).trim(), site: str(x.site, 80).trim(), desc: str(x.desc, 300).trim() } : null);
export function cleanWeb(r = {}) {
  const x = r && typeof r === 'object' ? r : {};
  const searches = (Array.isArray(x.searches) ? x.searches : []).filter((s) => s && typeof s.q === 'string' && s.q.trim()).map((s) => ({
    id: str(s.id, 40) || rid('w'), q: str(s.q, 100).trim(), results: (Array.isArray(s.results) ? s.results : []).map(cleanResult).filter(Boolean).slice(0, 10),
    at: Number.isFinite(s.at) ? s.at : null, seq: Number.isFinite(s.seq) ? s.seq : 0, ts: Number(s.ts) || 0,
  })).slice(-100);
  const pages = (Array.isArray(x.pages) ? x.pages : []).filter((p) => p && typeof p.title === 'string' && p.title.trim()).map((p) => ({
    id: str(p.id, 40) || rid('p'), key: str(p.key, 200), title: str(p.title, 120).trim(), site: str(p.site, 80).trim(), desc: str(p.desc, 300), q: str(p.q, 100),
    body: str(p.body, 8000), mark: !!p.mark, at: Number.isFinite(p.at) ? p.at : null, seq: Number.isFinite(p.seq) ? p.seq : 0, ts: Number(p.ts) || 0,
  })).slice(-200);
  const news = (Array.isArray(x.news) ? x.news : []).filter((n) => n && typeof n.title === 'string' && n.title.trim()).map((n) => ({
    id: str(n.id, 40) || rid('n'), src: str(n.src, 30).trim(), title: str(n.title, 120).trim(), desc: str(n.desc, 300).trim(),
    at: Number.isFinite(n.at) ? n.at : null, seq: Number.isFinite(n.seq) ? n.seq : 0,
  })).slice(-80);
  return { searches, pages, news, newsAt: Number.isFinite(x.newsAt) ? x.newsAt : null };
}
// 뉴스 보기: 본편 블록 뉴스 + 폰 뉴스, 최신순
export function buildNewsView(phone, fold) {
  const idxOf = makeIdxOf(fold.ids);
  const out = (fold.news || []).map((n) => ({ id: `s:${n.msgId}:${n.line}`, src: n.src, title: n.title, desc: n.desc, at: n.at, from: 'story', pos: n.idx * 1000 + n.line }));
  for (const n of phone.web.news) out.push({ ...n, from: 'phone', pos: n.seq });
  out.sort((a, b) => (a.at != null && b.at != null && a.at !== b.at ? b.at - a.at : b.pos - a.pos));
  return out;
}
// 기록(검색·열어본 페이지), 최신순
export function webHistory(phone) {
  return [
    ...phone.web.searches.map((s) => ({ kind: 'search', id: s.id, q: s.q, at: s.at, seq: s.seq })),
    ...phone.web.pages.map((p) => ({ kind: 'page', id: p.id, title: p.title, site: p.site, desc: p.desc, at: p.at, seq: p.seq })),
  ].sort((a, b) => b.seq - a.seq);
}
// 모델 출력
// 검색: [결과] 제목 | 사이트 | 요약
export function parseResults(text) {
  const out = [];
  for (const raw of String(text || '').replace(/```[a-z]*\n?|```/gi, '').split(/\r?\n/)) {
    const line = raw.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').replace(/^\s*\[\s*결과\s*\]\s*/, '').trim();
    const f = line.split(/\s*\|\s*/);
    if (f.length < 2 || !f[0]) continue;
    const r = cleanResult({ title: f[0].replace(/^\*+|\*+$/g, ''), site: f.length >= 3 ? f[1] : '', desc: f.length >= 3 ? f.slice(2).join(' | ') : f[1] });
    if (r) out.push(r);
  }
  return out.slice(0, 8);
}
// 뉴스: [뉴스 -분] 언론사: 제목 | 요약
const NTAG = /^\s*\[\s*뉴스\s*(?:([-+]?\s*\d{1,4})\s*(분|시간)?)?\s*\]\s*([^:：\n]{1,30}?)\s*[:：]\s*(.+)$/;
export function parseNews(text) {
  const out = [];
  for (const raw of String(text || '').split(/\r?\n/)) {
    const m = raw.match(NTAG);
    if (!m) continue;
    const [title, ...rest] = m[4].split(/\s*\|\s*/);
    if (!title.trim()) continue;
    out.push({ src: m[3].trim(), title: title.trim().slice(0, 120), desc: rest.join(' ').trim().slice(0, 300), ago: m[1] ? Math.min(Math.abs(parseInt(m[1].replace(/\s/g, ''), 10)) * (m[2] === '시간' ? 60 : 1), 60 * 24 * 3) : 0 });
  }
  return out.slice(0, 10);
}
// 페이지: [페이지] 제목 | 사이트, 그 뒤 본문
export function parsePage(text) {
  const lines = String(text || '').replace(/```[a-z]*\n?|```/gi, '').split(/\r?\n/);
  let title = '', site = '';
  const i = lines.findIndex((l) => /^\s*\[\s*페이지\s*\]/.test(l));
  if (i >= 0) {
    const f = lines[i].replace(/^\s*\[\s*페이지\s*\]\s*/, '').split(/\s*\|\s*/);
    title = (f[0] || '').trim(); site = (f[1] || '').trim();
    lines.splice(0, i + 1);
  }
  const body = lines.join('\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, 7000);
  return { title: title.slice(0, 120), site: site.slice(0, 80), body };
}
// 검색어·페이지와 관련된 사람(카드를 넣을 사람)
export function webPeople(view, text) {
  const t = norm(text);
  if (!t) return [];
  return Object.values(view.people).filter((p) => !p.auto && [p.name, p.nick, p.handle].some((n) => n && norm(n).length >= 2 && t.includes(norm(n)))).map((p) => p.id);
}
const webWorldLine = (phone) => `세계: ${phone.cfg.webWorld || phone.cfg.snsWorld || '본편 이야기와 같은 세계·시대(인물 카드와 최근 장면으로 판단)'}`;
const webPublic = (view, phone, sns) => {
  const ppl = Object.values(view.people).filter((p) => !p.auto).map((p) => `${p.name}${p.sns && p.handle ? ` (SNS @${p.handle})` : ''}${p.bio ? ` — ${cut(p.bio, 60)}` : ''}`);
  const posts = (sns || []).filter((p) => p.from !== 'me' && view.people[p.from]).slice(0, 5).map((p) => snsPostLine(view, phone, p, { comments: 0 }));
  return [ppl.length ? `[폰 주인 주변 사람]\n${ppl.join('\n')}` : '', posts.length ? `[그들의 공개 SNS 최근 글]\n${posts.join('\n')}` : ''].filter(Boolean).join('\n\n');
};
const WEB_RULES = [
  '- 이 이야기 세계 안의 인터넷이다. 실존 사이트 이름을 써도 되고, 이 세계에 있을 만한 사이트를 만들어도 된다.',
  '- 폰 주인·주변 인물의 이름을 도시·언론사·회사 이름으로 쓰지 않는다. 비밀 조직·비공개 시설·기밀 사건은 그 세계에 공개된 것이 아니면 나오지 않는다(나와도 소문·음모론 수준).',
  '- 인물에 관한 정보는 그 세계에 공개되어 있을 만한 것만(SNS·기사·공식 소개·남들의 언급). 카드의 비밀·속마음·폰 주인만 아는 일은 나오지 않는다. 대부분의 사람은 검색해도 거의 안 나온다.',
];
export function buildSearchMessages({ view, phone, cards, recentStory, clock, personaName, q, sns }) {
  const me = phone.me.nick;
  const sys = [
    `너는 ${me}(${personaName || phone.me.name})의 폰 속 검색 엔진이다. 검색어 「${q}」의 검색 결과 5~7개를 쓴다.`,
    webWorldLine(phone),
    '여러 종류를 섞는다: 백과·뉴스·블로그 후기·커뮤니티 글·공식 사이트·쇼핑·지도 등 검색어에 맞게.',
    '',
    '출력 형식 — 이 줄들만:',
    '[결과] 페이지 제목 | 사이트 이름(또는 주소) | 검색 결과에 보이는 요약 한두 문장',
    '',
    ...WEB_RULES,
  ].join('\n');
  const ctx = [
    `[지금] ${clock.known ? fmtLabel(clock.min) : '시각 미정'}`,
    cards.length ? `[검색어와 관련 있는 인물 — 공개될 만한 것만 쓴다]\n${cards.map((c) => `### ${c.name}\n${c.text}`).join('\n\n')}` : '',
    webPublic(view, phone, sns),
    recentStory ? `[본편 — 세계·줄거리·최근 장면, 참고용]\n${recentStory}` : '',
  ].filter(Boolean).join('\n\n');
  return [{ role: 'system', content: sys }, { role: 'user', content: `${ctx}\n\n검색어: ${q}\n형식대로만 써라.` }];
}
export function buildPageMessages({ view, phone, cards, recentStory, clock, personaName, target, sns }) {
  const me = phone.me.nick;
  const what = target.kind === 'news' ? `뉴스 기사 「${target.title}」(${target.site || '언론사'})${target.desc ? ` — ${target.desc}` : ''}`
    : target.kind === 'addr' ? `주소창에 친 「${target.q}」의 웹페이지`
      : `검색 결과 「${target.title}」(${target.site || '사이트'})${target.desc ? ` — ${target.desc}` : ''}${target.q ? ` (검색어: ${target.q})` : ''}`;
  const sys = [
    `너는 ${me}(${personaName || phone.me.name})의 폰 속 웹 브라우저다. ${what}을 연다. 그 페이지에 보이는 내용을 쓴다.`,
    webWorldLine(phone),
    '사이트 성격에 맞게: 백과는 개요·항목, 뉴스는 기사(기자 이름·날짜), 블로그는 1인칭 후기와 사진 설명, 쇼핑은 상품·가격·후기, 커뮤니티는 글과 댓글, 공식 사이트는 소개·메뉴. 400~1200자.',
    '',
    '출력 형식:',
    '[페이지] 제목 | 사이트',
    '본문 (## 소제목, - 목록, [사진: 설명] 가능. 다른 꾸밈·코드 블록 없이)',
    '',
    ...WEB_RULES,
  ].join('\n');
  const ctx = [
    `[지금] ${clock.known ? fmtLabel(clock.min) : '시각 미정'}`,
    cards.length ? `[페이지와 관련 있는 인물 — 공개될 만한 것만 쓴다]\n${cards.map((c) => `### ${c.name}\n${c.text}`).join('\n\n')}` : '',
    webPublic(view, phone, sns),
    recentStory ? `[본편 — 세계·줄거리·최근 장면, 참고용]\n${recentStory}` : '',
  ].filter(Boolean).join('\n\n');
  return [{ role: 'system', content: sys }, { role: 'user', content: `${ctx}\n\n형식대로 페이지를 써라.` }];
}
export function buildNewsMessages({ view, phone, recentStory, clock, personaName, news }) {
  const sys = [
    `너는 ${phone.me.nick}(${personaName || phone.me.name})의 폰 포털의 뉴스 헤드라인을 채운다. 새 헤드라인 5~8개.`,
    webWorldLine(phone),
    '사회·연예·IT·경제·스포츠·날씨·지역 등을 섞는다. 본편에서 일어난 일이 세상에 알려질 만하면(사건·공연·출시 등) 넣을 수 있다. 사적인 일·내부 사정은 넣지 않는다.',
    ...WEB_RULES,
    '',
    '출력 형식 — 이 줄들만:',
    '[뉴스 -분] 언론사: 제목 | 요약 한 문장      (-분 = 몇 분 전 기사인지 0~600)',
  ].join('\n');
  const ctx = [
    `[지금] ${clock.known ? fmtLabel(clock.min) : '시각 미정'}`,
    webPublic(view, phone, []),
    recentStory ? `[본편 — 세계·줄거리·최근 장면, 참고용]\n${recentStory}` : '',
    news.length ? `[이미 있는 헤드라인 — 되풀이하지 않는다]\n${news.slice(0, 15).map((n) => `${n.src}: ${n.title}`).join('\n')}` : '',
  ].filter(Boolean).join('\n\n');
  return [{ role: 'system', content: sys }, { role: 'user', content: `${ctx}\n\n형식대로만 써라.` }];
}

// ── 선톡(먼저 연락) ──
// 후보: 활동 1 이상인 사람. 출력은 본편 블록과 같은 줄(DM/문자/채널)이라 parseBlock으로 읽는다.
export function buildProactiveMessages({ view, phone, cards, recentStory, clock, personaName, since }) {
  const cands = Object.values(view.people).filter((p) => !p.auto && (p.activity ?? 2) > 0);
  const me = phone.me.nick;
  const last = cands.map((p) => {
    const keys = Object.keys(view.threads).filter((k) => k.endsWith(`:${p.id}`));
    const msgs = keys.flatMap((k) => view.threads[k].map((m) => ({ ...m, k })));
    const lm = msgs.sort((a, b) => (a.pos ?? 0) - (b.pos ?? 0)).slice(-1)[0];
    return `- ${p.name}(${ACTIVITY[p.activity ?? 2]})${lm ? ` — 마지막: ${lm.at != null ? fmtHM(lm.at) : ''} ${nameOf(view, phone, lm.from)}: ${cut(lm.text, 80)}` : ' — 아직 폰 대화 없음'}`;
  });
  const servers = view.servers.filter((s) => s.members.some((id) => cands.some((p) => p.id === id))).map((s) => `${s.name}(#${s.channels.filter((c) => c.kind === 'text').map((c) => c.name).join(', #')})`);
  const sys = [
    `너는 ${me}(${personaName || phone.me.name})의 폰을 지켜보며, 지금 누가 폰 주인에게 먼저 연락할지 정한다.`,
    `마지막으로 살핀 뒤 이야기 속 시간 ${fmtSpan(since)} 흐름.`,
    '',
    '먼저 연락할 사람이 있으면 아래 형식으로만, 없으면 "(없음)" 한 줄만 쓴다:',
    'DM 이름: 글',
    '문자 이름: 글',
    '채널 서버/#채널 이름: 글',
    '',
    '- 대부분은 연락하지 않는다. 연락할 이유(약속, 궁금함, 장난, 걱정, 일, 공유하고 싶은 것)가 있는 0~2명만. 한 사람이 2~3줄 나눠 보내도 된다.',
    '- 활동량이 "자주"인 사람일수록 먼저 연락하기 쉽다. "드물게"는 웬만하면 안 한다.',
    '- 지금 본편 장면에 폰 주인과 같이 있는 사람은 폰으로 연락하지 않는다. 자는 시간·바쁜 일정이면 안 한다.',
    '- 메신저에 찍히는 글만. 지문·내레이션 금지. 말투·관계는 카드대로. 폰 주인의 말은 쓰지 않는다.',
    '- 메신저답게 짧게: 한 줄은 한두 문장(60자 안팎).',
  ].join('\n');
  const ctx = [
    `[지금] ${clock.known ? fmtLabel(clock.min) : '시각 미정'}${clock.place ? ` · 폰 주인 위치: ${clock.place}` : ''}`,
    `[연락할 수 있는 사람]\n${last.join('\n') || '(없음)'}`,
    servers.length ? `[서버] ${servers.join(' / ')}` : '',
    cards.length ? `[인물]\n${cards.map((c) => `### ${c.name}\n${c.text}`).join('\n\n')}` : '',
    recentStory ? `[본편 — 세계·줄거리·최근 장면. 누가 같이 있는지 보고 판단]\n${recentStory}` : '',
    phone.memory.notes.length ? `[폰 기억]\n${phone.memory.notes.slice(-20).map((n) => `- ${n}`).join('\n')}` : '',
  ].filter(Boolean).join('\n\n');
  return [{ role: 'system', content: sys }, { role: 'user', content: `${ctx}\n\n형식대로만 써라.` }];
}

// ── 답장 생성 ──
export const REPLY_RE = /^\s*(?:\[\s*\+?\s*(\d{1,3})\s*분?\s*\]\s*)?([^:：\n[\]]{1,40}?)\s*[:：]\s*(.+?)\s*$/;
// 모델 출력 → [{from(사람 id), text, add(분)}]. 참가자 이름이 아니면 버린다.
export function parseReply(text, view, partIds) {
  const out = [];
  const pool = { people: Object.fromEntries(partIds.map((id) => [id, view.people[id]]).filter(([, p]) => p)) };
  for (const raw of String(text || '').replace(/```[a-z]*\n?|```/gi, '').split(/\r?\n/)) {
    if (/^\s*\(?\s*답\s*없음\s*\)?\s*$/.test(raw)) continue;
    const rx = raw.match(/^\s*(?:\[[^\]]*\]\s*)?반응\s+([^:：\n]{1,40}?)\s*[:：]\s*(\S{1,12})\s*$/u);
    if (rx) {
      const p = findPerson(pool, rx[1].replace(/^\*+|\*+$/g, ''));
      if (p && okEmoji(rx[2])) out.push({ from: p.id, react: rx[2], text: '', add: 0 });
      continue;
    }
    const m = raw.match(REPLY_RE);
    if (!m) {
      // 이름 없이 이어진 줄은 바로 앞 사람의 다음 메시지로
      const t = raw.trim();
      if (t && out.length && !out[out.length - 1].react && !/^[[(<]/.test(t) && t.length < 600) out.push({ from: out[out.length - 1].from, text: t, add: 0 });
      continue;
    }
    const p = findPerson(pool, m[2].replace(/^\*+|\*+$/g, ''));
    const body = m[3].replace(/^["“]|["”]$/g, '').trim();
    if (!p || !body) continue;
    out.push({ from: p.id, text: body.slice(0, 2000), add: m[1] != null ? clampInt(m[1], 0, 180, 1) : 1 });
  }
  return out.slice(0, 12);
}

export const reactText = (view, phone, react) => Object.entries(react || {}).map(([e, w]) => `${e} ${w.map((id) => nameOf(view, phone, id)).join('·')}`).join(', ');
export function threadLines(view, phone, list, { limit = 40 } = {}) {
  const pick = list.slice(-limit);
  const byId = new Map(list.map((m) => [m.id, m]));
  let day = '';
  const lines = [];
  for (const m of pick) {
    const d = dayKey(m.at);
    if (d && d !== day) { day = d; lines.push(`— ${fmtDay(m.at)} —`); }
    const q = m.re ? byId.get(m.re) : null;
    const quote = q ? `(↪ ${nameOf(view, phone, q.from)}의 "${cut(q.text, 40)}"에 답글) ` : '';
    const rx = m.react ? ` [반응: ${reactText(view, phone, m.react)}]` : '';
    lines.push(`${m.at != null ? `${fmtHM(m.at)} ` : ''}${m.pin ? '📌' : ''}${nameOf(view, phone, m.from)}: ${quote}${cut(m.text, 600)}${rx}`);
  }
  return lines.join('\n');
}

// 답장 요청 메시지
export function buildReplyMessages({ view, phone, key, cards, personaText, recentStory, clock, personaName }) {
  const parts = participants(view, key);
  const t = splitThread(key);
  const title = threadTitle(view, key);
  const where = t.kind === 'ch' ? `디스코드식 메신저 서버 채널 「${title}」 (여러 명이 보는 단체 채널)` : t.kind === 'sms' ? `휴대폰 문자 (${title})` : `디스코드식 메신저 1:1 DM (${title})`;
  const names = parts.map((id) => view.people[id]?.name).filter(Boolean);
  const sys = [
    `너는 메신저 속 인물들을 연기한다. 장소: ${where}.`,
    `답할 수 있는 인물: ${names.join(', ') || '(없음)'}. 상대(폰 주인)는 ${phone.me.nick}(${personaName || phone.me.name})이다. 폰 주인의 말·행동은 절대 쓰지 않는다.`,
    '',
    '출력 형식 — 한 줄에 메시지 하나, 다른 글은 쓰지 않는다:',
    '[+분] 이름: 메시지',
    '- [+분]은 직전 메시지로부터 흐른 분(0~180). 바로 답하면 [+0] 또는 [+1].',
    '- 실제 메신저에 찍히는 글만 쓴다. 지문·행동 묘사·내레이션·따옴표 금지. 이모지, ㅋㅋ, 줄임말, 오타 느낌은 인물에 맞게.',
    '- 메신저답게 짧게: 한 메시지는 보통 한 문장, 길어도 두 문장(60자 안팎). 설명·묘사·속마음을 길게 늘어놓지 않는다. 할 말이 많으면 짧게 끊어 2~4개로 나눈다(합쳐서 최대 6줄).',
    '- 단체 채널이면 대화에 낄 만한 사람만 답한다.',
    '- 바빠서·자서·상황상 답하지 않는 게 자연스러우면 "(답 없음)" 한 줄만 쓴다.',
    '- 인물의 말투·성격·관계를 카드대로 지킨다. 본편에서 이 인물이 모르는 일은 모른다.',
    '- 메시지 속 @이름은 그 사람을 부른 것이다. 불린 사람은 되도록 답한다. 인물도 @이름으로 다른 사람을 부를 수 있다.',
    '- 말 대신(또는 말과 함께) 폰 주인의 마지막 메시지에 이모지 반응을 남길 수 있다: 반응 이름: 👍 (한 줄에 이모지 하나).',
  ].join('\n');
  const pins = (view.threads[key] || []).filter((m) => m.pin);
  const ctx = [
    `[지금] ${clock.known ? fmtLabel(clock.min) : '시각 미정'}${clock.place ? ` · 폰 주인 위치: ${clock.place}` : ''}`,
    cards.length ? `[인물]\n${cards.map((c) => `### ${c.name}\n${c.text}`).join('\n\n')}` : '',
    `[폰 주인] ${phone.me.nick}${phone.me.statusMsg ? ` — 상태 메시지 "${phone.me.statusMsg}"` : ''}${phone.me.bio ? `\n소개: ${phone.me.bio}` : ''}${personaText ? `\n${personaText}` : ''}`,
    recentStory ? `[본편 — 세계·줄거리·최근 장면. 참고용, 이 대화방의 인물이 그 일에 없었으면 모른다]\n${recentStory}` : '',
    phone.memory.notes.length ? `[폰 기억 — 지난 폰 대화 정리]\n${phone.memory.notes.map((n) => `- ${n}`).join('\n')}` : '',
    pins.length ? `[이 대화방에 고정된 메시지]\n${pins.slice(-5).map((m) => `- ${nameOf(view, phone, m.from)}: ${cut(m.text, 200)}`).join('\n')}` : '',
    `[이 대화방 「${title}」 최근 기록]\n${threadLines(view, phone, view.threads[key] || [], { limit: 40 }) || '(아직 없음)'}`,
  ].filter(Boolean).join('\n\n');
  return [
    { role: 'system', content: sys },
    { role: 'user', content: `${ctx}\n\n위 대화에 이어서 답할 메시지만 형식대로 써라.` },
  ];
}

// ── 기억 정리 ──
export function organizeTargets(phone, keep = 8) {
  const pending = phone.msgs.filter((m) => m.seq > phone.memory.upto).sort((a, b) => a.seq - b.seq);
  return pending.length > keep ? pending.slice(0, pending.length - keep) : [];
}
export function buildOrganizeMessages({ view, phone, targets }) {
  const by = {};
  for (const m of targets) (by[m.thread] ||= []).push(m);
  const body = Object.entries(by).map(([k, list]) => `[${threadTitle(view, k)} — 참가: ${['나', ...participants(view, k).map((id) => view.people[id]?.name)].filter(Boolean).join(', ')}]\n${threadLines(view, phone, list, { limit: 400 })}`).join('\n\n');
  return [
    { role: 'system', content: '폰 메신저 대화를 장기 기억으로 정리한다. 한 줄에 하나, "- " 로 시작. 형식: "- [날짜 시각 · 대화방] 내용". 약속·새로 알게 된 사실·관계나 감정의 변화·중요한 농담이나 별명만 남긴다. 인사·잡담은 버린다. 누가 아는 내용인지(그 대화방 참가자) 드러나게 쓴다. 최대 8줄, 각 줄 120자 이내. 다른 말은 쓰지 않는다.' },
    { role: 'user', content: `${phone.me.nick}(폰 주인 = "나")의 폰 대화:\n\n${body}` },
  ];
}
export const parseNotes = (text) => String(text || '').split(/\r?\n/).map((l) => l.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').trim()).filter((l) => l && l.length > 3).slice(0, 12).map((l) => l.slice(0, 300));

// ── 본편에 넣을 글 ──
export function buildInjection({ view, phone, fold, clock, personaName, recentLimit = 30, sns = [], comm = [], news = [] }) {
  const me = personaName || phone.me.name;
  const idxOf = makeIdxOf(fold.ids);
  const lastAssistant = (() => { for (let i = fold.ids.length - 1; i >= 0; i--) if (fold.roles?.[i] === 'assistant') return i; return -1; })();
  // 원문으로 넣을 것: 정리 안 된 폰 메시지(최근 recentLimit통)
  const raw = phone.msgs.filter((m) => m.seq > phone.memory.upto).sort((a, b) => a.seq - b.seq);
  const shown = raw.slice(-recentLimit);
  const by = new Map();
  for (const m of shown) { if (!by.has(m.thread)) by.set(m.thread, []); by.get(m.thread).push(m); }
  const fresh = shown.filter((m) => idxOf(m.after, m.afterIdx) >= lastAssistant).length;
  const lines = [
    '<connect_phone>',
    `[커넥트폰 — ${me}의 폰. 이 채팅과 연결되어 있고, 폰에서 일어난 일은 이 이야기에서 실제로 일어난 일이다]`,
    `지금: ${clock.known ? `${clock.approx ? '약 ' : ''}${fmtFull(clock.min)} (${fmtLabel(clock.min)})` : '미정'}${clock.place ? ` · 장소: ${clock.place}` : ''}${clock.since ? ` · 마지막 장면 뒤 폰에서 ${fmtSpan(clock.since)} 흐름` : ''}`,
  ];
  if (!clock.known) lines.push(clock.raw ? `(마지막 기록 "${clock.raw}"은 날짜·시각으로 읽지 못했다. 이번 블록에 YYYY-MM-DD HH:MM으로 다시 적는다.)` : '(아직 시각이 정해지지 않았다. 장면에 맞는 날짜·시각을 정해 이번 블록에 적는다.)');
  if (phone.memory.notes.length) lines.push('', '폰 기억(지난 폰 대화 정리):', ...phone.memory.notes.slice(-30).map((n) => `- ${n}`));
  if (shown.length) {
    lines.push('', `최근 폰 대화(원문${raw.length > shown.length ? `, 앞의 ${raw.length - shown.length}통 생략` : ''}${fresh ? `, 마지막 장면 뒤 ${fresh}통` : ''}):`);
    for (const [k, list] of by) {
      const who = ['나', ...participants(view, k).map((id) => view.people[id]?.name)].filter(Boolean);
      lines.push(`[${threadTitle(view, k)} — 아는 사람: ${who.join(', ')}]`, threadLines(view, phone, list, { limit: recentLimit }).replace(/^(\d\d:\d\d )?나:/gm, `$1${me}:`));
    }
  }
  // SNS·커뮤니티·웹·뉴스: 원문 대신 줄거리로 정리한 "폰 흐름" + 아직 정리 전인 것 짧게
  if (phone.comm.boards.length) lines.push('', `커뮤니티 게시판: ${phone.comm.boards.map((b) => `${b.name}(${b.anon ? '익명' : '닉네임'}${b.adult ? '·19+' : ''})`).join(', ')}`);
  if (phone.flow.lines.length) lines.push('', `폰 흐름(SNS·커뮤니티·웹·뉴스에서 있었던 일 — SNS·뉴스는 공개, "(나만 앎)"은 ${me}만, 익명 글의 실제 작성자는 본인만 안다):`, ...phone.flow.lines.slice(-10).map((l) => `- ${l}`));
  const brief = flowBrief(view, phone, flowPending(phone, sns, comm, news));
  if (brief.length) lines.push('', '폰 새 소식(아직 정리 전):', ...brief);
  lines.push(
    '',
    '규칙:',
    '- 장면은 위 "지금" 시각·장소에서 이어진다. 폰에서 흐른 시간을 건너뛰지 말고 반영한다.',
    '- 각 폰 대화는 거기 있던 사람만 안다. 없던 인물은 내용을 모른다.',
    '- 폰에서 한 약속은 약속일 뿐, 이미 이행된 것이 아니다.',
    '- 블록에 쓰는 폰 메시지(DM·문자·채널)는 실제 메신저처럼 짧게(한두 문장).',
    '',
    ...(fold.storyGroup ? [
      '기록 — 시간·장소는 스토리그룹 상태 블록(<state_update>)의 시간·장소 줄을 커넥트폰도 함께 읽는다(시계는 하나). 그 줄의 시간은 위 "지금"(폰에서 흐른 시간 포함)에서 이어서, "2026년 3월 14일(토) 23:40"처럼 시:분까지 적는다.',
      '이번 응답에서 폰으로 메시지가 오갔거나, SNS·커뮤니티에 글이나 뉴스가 올라왔거나, 상태가 바뀌었을 때만, 응답 맨 끝에 아래 블록을 따로 붙인다(화면에서는 숨겨진다). 없으면 붙이지 않는다:',
      '<connect>',
      `DM 이름: 글 | DM ${me}→이름: 글 | 문자 이름: 글 | 채널 서버/#채널 이름: 글 | SNS 이름: 글 [사진: 설명] | 커뮤 게시판/작성자(표시이름): 제목 | 본문 | 뉴스 언론사: 제목 | 요약   (한 줄에 하나)`,
      '상태 이름: 온라인|자리비움|방해금지|오프라인 메시지 | 보이스 서버/#채널: 이름, 이름   (바뀌었을 때만)',
      '</connect>',
    ] : [
      '기록 — 응답 맨 끝에 아래 블록을 붙인다(화면에서는 숨겨진다):',
      '<connect>',
      '시간: YYYY-MM-DD HH:MM  ← 이번 응답이 끝나는 시점. 필수',
      `장소: ${me}가 있는 곳`,
      `(이번 응답에서 폰으로 메시지가 오갔거나 SNS·커뮤니티에 글이나 뉴스가 올라왔을 때만, 한 줄에 하나) DM 이름: 글 | DM ${me}→이름: 글 | 문자 이름: 글 | 채널 서버/#채널 이름: 글 | SNS 이름: 글 [사진: 설명] | 커뮤 게시판/작성자(표시이름): 제목 | 본문 | 뉴스 언론사: 제목 | 요약`,
      '(바뀌었을 때만) 상태 이름: 온라인|자리비움|방해금지|오프라인 메시지 | 보이스 서버/#채널: 이름, 이름',
      '</connect>',
    ]),
    '</connect_phone>',
  );
  return lines.join('\n');
}

// 본편 최근 장면(답장 생성 참고용): 블록 지우고 뒤에서 n개
export function recentStoryText(messages, personaName, n = 6, each = 700) {
  return (messages || []).filter((m) => m && (m.role === 'user' || m.role === 'assistant')).slice(-n)
    .map((m) => `${m.role === 'user' ? personaName || '나' : m.name || '본편'}: ${cut(stripBlocks(m.content || '').trim(), each)}`)
    .filter((l) => !/:\s*$/.test(l)).join('\n\n');
}

// 블록 → 화면에 보일 짧은 줄
export function blockSummary(content) {
  const body = [...String(content || '').matchAll(BLOCK_RE)].map((x) => x[1]).join('\n');
  const cmds = parseBlock(body);
  const msgs = cmds.filter((c) => c.k === 'msg');
  const posts = cmds.filter((c) => c.k === 'sns');
  const cposts = cmds.filter((c) => c.k === 'comm');
  const news = cmds.filter((c) => c.k === 'news');
  if (!msgs.length && !posts.length && !cposts.length && news.length) return `📱 뉴스 ${news.length}개 (${news.map((n) => n.title).join(', ').slice(0, 60)})`;
  if (!msgs.length && !posts.length && cposts.length) return `📱 커뮤니티 새 글 ${cposts.length}개 (${[...new Set(cposts.map((c) => c.board))].join(', ')})`;
  const time = cmds.find((c) => c.k === 'time');
  if (!msgs.length && posts.length) return `📱 ${time ? `${time.v.replace(/^.*?(\d{1,2}:\d{2}).*$/, '$1')} · ` : ''}SNS 새 글 ${posts.length}개 (${[...new Set(posts.map((p) => p.from))].join(', ')})`;
  if (!msgs.length) return '';
  const who = [...new Set(msgs.map((m) => (m.kind === 'ch' ? `#${m.channel}` : ME_WORDS.includes(m.from) ? m.to || m.from : m.from)))].join(', ');
  return `📱 ${time ? `${time.v.replace(/^.*?(\d{1,2}:\d{2}).*$/, '$1')} · ` : ''}폰 메시지 ${msgs.length}통 (${who})`;
}
