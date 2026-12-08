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
export const stripBlocks = (t) => (typeof t === 'string' ? t.replace(BLOCK_RE, '').replace(/<connect>[\s\S]*$/i, '').replace(/<state_update>[\s\S]*?(?:<\/state_update>|$)/gi, '').replace(/\n{3,}/g, '\n\n').trimEnd() : '');

const NAME = '[^:：\\n]{1,40}?';
const LINE_RES = {
  time: /^(?:시간|시각)\s*[:：]\s*(.+)$/,
  place: /^장소\s*[:：]\s*(.+)$/,
  memo: /^메모\s*[:：]\s*(.+)$/,
  dm: new RegExp(`^(DM|디엠|문자)\\s+(${NAME})\\s*[:：]\\s*(.+)$`, 'i'),
  ch: new RegExp(`^채널\\s+(.+?)\\s*\\/\\s*#\\s*(\\S+)\\s+(${NAME})\\s*[:：]\\s*(.+)$`),
  status: new RegExp(`^상태\\s+(${NAME})\\s*[:：]\\s*(${STATUSES.join('|')})\\s*[-—·,]?\\s*(.*)$`),
  voice: /^보이스\s+(.+?)\s*\/\s*#?\s*(\S+)\s*[:：]\s*(.*)$/,
  sns: new RegExp(`^(?:SNS|에스엔에스|피드)\\s+(${NAME})\\s*[:：]\\s*(.+)$`, 'i'),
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
    else if ((m = line.match(LINE_RES.sns))) out.push({ k: 'sns', from: m[1].trim(), ...splitPhoto(m[2]) });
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
  const st = { clockMin: null, approx: false, anchorIdx: -1, anchorId: '', clockRaw: '', clockSrc: '', place: '', placeIdx: -1, memo: '', story: [], sns: [], statuses: {}, voice: {}, blocks: 0, storyGroup: false, ids: [], roles: [] };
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
    }
    items.forEach((c, line) => st.story.push({ ...c, msgId: m.id, idx: i, line, at: st.clockMin }));
  });
  return st;
}

// ── 폰 파일 ──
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
    dm: r.dm !== false,                         // 선톡(먼저 연락)
    dmFreq: clampInt(r.dmFreq, 1, 3, 2),        // 1 드물게 · 2 가끔 · 3 자주
    dmGap: clampInt(r.dmGap, 15, 720, 60),      // 이야기 시간 몇 분마다 한 번 살펴봄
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

export function cleanPhone(raw, chatId = '') {
  const r = raw && typeof raw === 'object' ? raw : {};
  const people = {};
  for (const p of Object.values(r.people || {})) { const c = cleanPerson(p); if (c) people[c.id] = c; }
  const msgs = (Array.isArray(r.msgs) ? r.msgs : []).filter((m) => m && typeof m.text === 'string' && typeof m.thread === 'string').map((m) => ({
    id: str(m.id, 40) || rid('m'), thread: str(m.thread, 120), from: str(m.from, 80) || 'me', text: str(m.text, 4000),
    at: Number.isFinite(m.at) ? m.at : null, after: str(m.after, 80), afterIdx: Number.isFinite(m.afterIdx) ? m.afterIdx : -1,
    seq: Number.isFinite(m.seq) ? m.seq : 0, ts: Number.isFinite(m.ts) ? m.ts : 0,
  }));
  const seq = Math.max(Number(r.seq) || 0, ...msgs.map((m) => m.seq), ...(Array.isArray(r.sns?.posts) ? r.sns.posts.map((x) => Number(x?.seq) || 0) : []), 0);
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
    auto: cleanAuto(r.auto),
    sns: cleanSns(r.sns),
    memory: { notes: (Array.isArray(r.memory?.notes) ? r.memory.notes : []).map((n) => str(n, 400).trim()).filter(Boolean).slice(-80), upto: Number(r.memory?.upto) || 0, at: Number(r.memory?.at) || 0 },
    seq,
  };
}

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
    recentStory ? `[본편 최근 장면 — 참고용]\n${recentStory}` : '',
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
    recentStory ? `[본편 최근 장면 — 참고용]\n${recentStory}` : '',
    `[글] ${snsPostLine(view, phone, post, { comments: 0 })}`,
    post.comments.length ? `[댓글 지금까지]\n${post.comments.slice(-12).map((c) => `${snsName(view, phone, c.from)}: ${c.text}`).join('\n')}` : '',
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
  ].join('\n');
  const ctx = [
    `[지금] ${clock.known ? fmtLabel(clock.min) : '시각 미정'}${clock.place ? ` · 폰 주인 위치: ${clock.place}` : ''}`,
    `[연락할 수 있는 사람]\n${last.join('\n') || '(없음)'}`,
    servers.length ? `[서버] ${servers.join(' / ')}` : '',
    cards.length ? `[인물]\n${cards.map((c) => `### ${c.name}\n${c.text}`).join('\n\n')}` : '',
    recentStory ? `[본편 최근 장면 — 누가 같이 있는지 보고 판단]\n${recentStory}` : '',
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
    const m = raw.match(REPLY_RE);
    if (!m) {
      // 이름 없이 이어진 줄은 바로 앞 사람의 다음 메시지로
      const t = raw.trim();
      if (t && out.length && !/^[[(<]/.test(t) && t.length < 600) out.push({ from: out[out.length - 1].from, text: t, add: 0 });
      continue;
    }
    const p = findPerson(pool, m[2].replace(/^\*+|\*+$/g, ''));
    const body = m[3].replace(/^["“]|["”]$/g, '').trim();
    if (!p || !body) continue;
    out.push({ from: p.id, text: body.slice(0, 2000), add: m[1] != null ? clampInt(m[1], 0, 180, 1) : 1 });
  }
  return out.slice(0, 12);
}

export function threadLines(view, phone, list, { limit = 40 } = {}) {
  const pick = list.slice(-limit);
  let day = '';
  const lines = [];
  for (const m of pick) {
    const d = dayKey(m.at);
    if (d && d !== day) { day = d; lines.push(`— ${fmtDay(m.at)} —`); }
    lines.push(`${m.at != null ? `${fmtHM(m.at)} ` : ''}${nameOf(view, phone, m.from)}: ${cut(m.text, 600)}`);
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
    '- 한 사람이 짧게 여러 번 나눠 보내도 된다(합쳐서 최대 8줄). 단체 채널이면 대화에 낄 만한 사람만 답한다.',
    '- 바빠서·자서·상황상 답하지 않는 게 자연스러우면 "(답 없음)" 한 줄만 쓴다.',
    '- 인물의 말투·성격·관계를 카드대로 지킨다. 본편에서 이 인물이 모르는 일은 모른다.',
  ].join('\n');
  const ctx = [
    `[지금] ${clock.known ? fmtLabel(clock.min) : '시각 미정'}${clock.place ? ` · 폰 주인 위치: ${clock.place}` : ''}`,
    cards.length ? `[인물]\n${cards.map((c) => `### ${c.name}\n${c.text}`).join('\n\n')}` : '',
    `[폰 주인] ${phone.me.nick}${phone.me.statusMsg ? ` — 상태 메시지 "${phone.me.statusMsg}"` : ''}${phone.me.bio ? `\n소개: ${phone.me.bio}` : ''}${personaText ? `\n${personaText}` : ''}`,
    recentStory ? `[본편 최근 장면 — 참고용, 이 대화방의 인물이 그 장면에 없었으면 모른다]\n${recentStory}` : '',
    phone.memory.notes.length ? `[폰 기억 — 지난 폰 대화 정리]\n${phone.memory.notes.map((n) => `- ${n}`).join('\n')}` : '',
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
export function buildInjection({ view, phone, fold, clock, personaName, recentLimit = 30, sns = [] }) {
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
  const snsShown = sns.filter((p) => p.src === 'phone' || p.comments.length || p.liked).slice(0, 6);
  if (snsShown.length) {
    lines.push('', 'SNS(최근, 공개 피드 — 팔로우하는 사람은 봤을 수 있다):', ...snsShown.map((p) => snsPostLine(view, phone, p).replace(/^((?:\d\d:\d\d )?)나:/, `$1${me}:`)));
  }
  lines.push(
    '',
    '규칙:',
    '- 장면은 위 "지금" 시각·장소에서 이어진다. 폰에서 흐른 시간을 건너뛰지 말고 반영한다.',
    '- 각 폰 대화는 거기 있던 사람만 안다. 없던 인물은 내용을 모른다.',
    '- 폰에서 한 약속은 약속일 뿐, 이미 이행된 것이 아니다.',
    '',
    ...(fold.storyGroup ? [
      '기록 — 시간·장소는 스토리그룹 상태 블록(<state_update>)의 시간·장소 줄을 커넥트폰도 함께 읽는다(시계는 하나). 그 줄의 시간은 위 "지금"(폰에서 흐른 시간 포함)에서 이어서, "2026년 3월 14일(토) 23:40"처럼 시:분까지 적는다.',
      '이번 응답에서 폰으로 메시지가 오갔거나 상태가 바뀌었을 때만, 응답 맨 끝에 아래 블록을 따로 붙인다(화면에서는 숨겨진다). 없으면 붙이지 않는다:',
      '<connect>',
      `DM 이름: 글 | DM ${me}→이름: 글 | 문자 이름: 글 | 채널 서버/#채널 이름: 글 | SNS 이름: 글 [사진: 설명]   (한 줄에 하나)`,
      '상태 이름: 온라인|자리비움|방해금지|오프라인 메시지 | 보이스 서버/#채널: 이름, 이름   (바뀌었을 때만)',
      '</connect>',
    ] : [
      '기록 — 응답 맨 끝에 아래 블록을 붙인다(화면에서는 숨겨진다):',
      '<connect>',
      '시간: YYYY-MM-DD HH:MM  ← 이번 응답이 끝나는 시점. 필수',
      `장소: ${me}가 있는 곳`,
      `(이번 응답에서 폰으로 메시지가 오갔거나 SNS에 글이 올라왔을 때만, 한 줄에 하나) DM 이름: 글 | DM ${me}→이름: 글 | 문자 이름: 글 | 채널 서버/#채널 이름: 글 | SNS 이름: 글 [사진: 설명]`,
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
  const time = cmds.find((c) => c.k === 'time');
  if (!msgs.length && posts.length) return `📱 ${time ? `${time.v.replace(/^.*?(\d{1,2}:\d{2}).*$/, '$1')} · ` : ''}SNS 새 글 ${posts.length}개 (${[...new Set(posts.map((p) => p.from))].join(', ')})`;
  if (!msgs.length) return '';
  const who = [...new Set(msgs.map((m) => (m.kind === 'ch' ? `#${m.channel}` : ME_WORDS.includes(m.from) ? m.to || m.from : m.from)))].join(', ');
  return `📱 ${time ? `${time.v.replace(/^.*?(\d{1,2}:\d{2}).*$/, '$1')} · ` : ''}폰 메시지 ${msgs.length}통 (${who})`;
}


// 커넥트폰 백엔드. 2026-12-08 Claude.
// 저장(userStorage, 사용자별): settings.json / chats/<chatId>.json (그 채팅의 폰). 폰 파일이 있는 채팅만 "연결된" 채팅이다.
// 본편 → 폰: 응답 끝 <connect> 블록을 채팅 기록에서 매번 다시 읽는다(스와이프·삭제에 맞음). 블록은 화면 표시에서만 지운다.
// 폰 → 본편: 인터셉터가 지금 시각·폰 기억·최근 폰 대화·기록 방법을 맨 끝 system 메시지로 넣는다.
const SETTINGS = 'settings.json';
const ID_RE = /^[A-Za-z0-9_-]{4,80}$/;
const phonePath = (chatId) => `chats/${chatId}.json`;
const DEFAULTS = { connectionId: '', recentLimit: 30, autoOrganize: true, organizeAt: 20, sendMinutes: 1, temperature: 0.9, maxTokens: 1200 };
const cleanSettings = (s = {}) => ({
  connectionId: str(s.connectionId, 80),
  recentLimit: clampInt(s.recentLimit, 5, 120, DEFAULTS.recentLimit),
  autoOrganize: s.autoOrganize !== false,
  organizeAt: clampInt(s.organizeAt, 10, 200, DEFAULTS.organizeAt),
  sendMinutes: clampInt(s.sendMinutes, 0, 30, DEFAULTS.sendMinutes),
  temperature: Math.min(2, Math.max(0, Number.isFinite(Number(s.temperature)) ? Number(s.temperature) : DEFAULTS.temperature)),
  maxTokens: clampInt(s.maxTokens, 200, 8000, DEFAULTS.maxTokens),
  defaultTheme: s.defaultTheme ? cleanTheme(s.defaultTheme) : null,
});

export function start(api) {
  const log = (lvl, msg) => { try { api.log?.[lvl]?.(`[커넥트폰] ${msg}`); } catch {} };
  const queues = new Map();
  const serial = (key, fn) => {
    const next = (queues.get(key) || Promise.resolve()).catch(() => {}).then(fn);
    queues.set(key, next);
    return next;
  };
  const busy = new Map(); // `${user}:${chatId}` → Set(threadKey) 답장 생성 중

  // ── 저장소 ──
  const readJson = async (path, user, fallback) => {
    try {
      if (!(await api.userStorage.exists(path, user))) return fallback;
      return await api.userStorage.getJson(path, { userId: user, fallback });
    } catch { return fallback; }
  };
  const writeJson = (path, value, user) => api.userStorage.setJson(path, value, { userId: user, indent: 2 });
  const loadSettings = async (user) => cleanSettings(await readJson(SETTINGS, user, {}));
  const validChat = (id) => typeof id === 'string' && ID_RE.test(id);

  const chatMessages = async (chatId) => {
    if (!api.chat?.getMessages) return [];
    try {
      const list = await api.chat.getMessages(chatId);
      return Array.isArray(list) ? list.map((m) => ({ id: m.id, role: m.role, name: m.name || '', content: typeof m.content === 'string' ? m.content : '' })) : [];
    } catch (e) { log('warn', `채팅 기록을 읽지 못함 — ${e?.message || e}`); return []; }
  };
  const isGroup = (chat) => Array.isArray(chat?.metadata?.character_ids) && chat.metadata.character_ids.length > 0;
  const memberIds = (chat) => (isGroup(chat) ? chat.metadata.character_ids : chat?.character_id ? [chat.character_id] : []).filter((x) => typeof x === 'string' && x);
  const charCache = new Map();
  const getChar = async (id, user) => {
    const k = `${user}:${id}`;
    const hit = charCache.get(k);
    if (hit && Date.now() - hit.at < 5 * 60000) return hit.c;
    let c = null;
    try { c = await api.characters.get(id, user); } catch {}
    charCache.set(k, { at: Date.now(), c });
    return c;
  };
  const personaOf = async (user, personaId) => {
    try {
      if (personaId) { const p = await api.personas.get(personaId, user); if (p) return p; }
      return await api.personas.getActive(user);
    } catch { return null; }
  };

  // 폰 만들기·맞추기: 채팅의 캐릭터를 사람으로, 그룹채팅이면 서버 하나를 둔다(이미 있으면 건드리지 않음)
  const syncCast = async (phone, chat, user) => {
    let changed = false;
    const ids = memberIds(chat);
    for (const cid of ids) {
      const pid = `c:${cid}`;
      if (phone.people[pid]) continue;
      const c = await getChar(cid, user);
      if (!c?.name) continue;
      phone.people[pid] = cleanPerson({ id: pid, name: c.name, characterId: cid });
      changed = true;
    }
    if (isGroup(chat) && !phone.servers.some((s) => s.id === 'group')) {
      phone.servers.unshift(cleanServer({ id: 'group', name: str(chat.name, 40) || '그룹', channels: [{ id: 'general', name: '일반' }, { id: 'voice', name: '수다방', kind: 'voice' }], members: ids.map((x) => `c:${x}`), auto: true }));
      changed = true;
    } else if (isGroup(chat)) {
      const s = phone.servers.find((x) => x.id === 'group');
      for (const x of ids) if (!s.members.includes(`c:${x}`) && phone.people[`c:${x}`]) { s.members.push(`c:${x}`); changed = true; }
    }
    return changed;
  };
  const loadPhone = async (chatId, user) => {
    const raw = await readJson(phonePath(chatId), user, null);
    return raw ? cleanPhone(raw, chatId) : null;
  };
  const savePhone = (phone, user) => writeJson(phonePath(phone.chatId), phone, user);

  // 채팅 하나의 전체 상태
  const ctxOf = async (chatId, user, { create = false, msgs = null } = {}) => {
    if (!validChat(chatId)) throw new Error('채팅을 찾지 못했습니다.');
    const chat = await api.chats.get(chatId, user);
    if (!chat) throw new Error('채팅을 찾지 못했습니다.');
    let phone = await loadPhone(chatId, user);
    const persona = await personaOf(user, phone?.me.personaId);
    if (!phone) {
      if (!create) return { chat, phone: null, persona };
      const st = await loadSettings(user);
      phone = cleanPhone({ chatId, me: cleanMe({ personaId: persona?.id || '', name: persona?.name || '나' }), theme: st.defaultTheme || undefined }, chatId);
      await syncCast(phone, chat, user);
      await savePhone(phone, user);
    } else if (await syncCast(phone, chat, user)) await savePhone(phone, user);
    const list = msgs || (await chatMessages(chatId));
    const fold = foldChat(list);
    const personaName = persona?.name || phone.me.name;
    const view = buildView(phone, fold, personaName);
    const clock = clockNow(fold, phone);
    const sns = buildSnsView(phone, fold, view, personaName);
    return { chat, phone, persona, personaName, msgs: list, fold, view, clock, sns };
  };

  // 화면에 보낼 것
  const publicState = async (c, user) => {
    const settings = await loadSettings(user);
    if (!c.phone) return { connected: false, chatId: c.chat.id, chatName: c.chat.name || '', settings };
    const b = busy.get(`${user}:${c.chat.id}`);
    const threads = {};
    for (const [k, list] of Object.entries(c.view.threads)) threads[k] = list.slice(-300).map(({ id, from, text, at, src, seq }) => ({ id, from, text, at, src, seq: seq || 0 }));
    const active = await personaOf(user, '');
    return {
      connected: true,
      chatId: c.chat.id,
      chatName: c.chat.name || '',
      group: isGroup(c.chat),
      me: c.phone.me,
      personaName: c.personaName,
      personaMismatch: !!(active?.id && c.phone.me.personaId && active.id !== c.phone.me.personaId) ? active.name || '' : '',
      people: c.view.people,
      servers: c.view.servers,
      threads,
      statuses: c.view.statuses,
      voice: c.view.voice,
      busy: b ? [...b] : [],
      clock: { known: c.clock.known, min: c.clock.min, label: fmtLabel(c.clock.min), full: fmtFull(c.clock.min), since: c.clock.since, sinceLabel: fmtSpan(c.clock.since), place: c.clock.place, raw: c.clock.raw, approx: !!c.clock.approx, src: c.clock.src || "", storyGroup: !!c.fold.storyGroup },
      clockLog: c.phone.clockLog.slice(-30).reverse(),
      memory: { notes: c.phone.memory.notes, pending: c.phone.msgs.filter((m) => m.seq > c.phone.memory.upto).length, at: c.phone.memory.at },
      storyBlocks: c.fold.blocks,
      theme: c.phone.theme,
      cfg: c.phone.cfg,
      crowd: c.phone.sns.crowd.filter((k) => !c.phone.people[`x:${k.name}`] && !findPerson(c.phone, k.name)).reverse(),
      sns: c.sns.slice(0, 150).map(({ id, from, text, photo, likes, liked, comments, at, src }) => ({ id, from, text, photo, likes, liked, comments: comments.slice(-60), at, src })),
      snsBusy: [...(snsBusy.get(`${user}:${c.chat.id}`) || [])],
      settings,
    };
  };
  const push = (user, chatId) => { try { api.sendToFrontend({ type: 'changed', chatId }, user); } catch {} };

  // ── 생성 ──
  let connCache = new Map();
  const connList = async (user) => {
    const hit = connCache.get(user);
    if (hit && Date.now() - hit.at < 5 * 60000) return hit.list;
    let list = [];
    try { list = (await api.connections?.list?.(user)) || []; } catch {}
    connCache.set(user, { at: Date.now(), list });
    return list;
  };
  const callLLM = async (user, messages, settings) => {
    const parameters = { temperature: settings.temperature, max_tokens: settings.maxTokens };
    const base = { messages, parameters, userId: user, reasoning: { source: 'off' } };
    let res;
    if (settings.connectionId) {
      const cn = (await connList(user)).find((x) => x.id === settings.connectionId);
      res = await api.generate.raw({ type: 'raw', ...base, connection_id: settings.connectionId, ...(cn?.model ? { model: cn.model } : {}) });
    } else res = await api.generate.quiet({ type: 'quiet', ...base });
    const text = typeof res === 'string' ? res : res?.content ?? res?.text ?? res?.choices?.[0]?.message?.content ?? '';
    return String(text || '');
  };
  const cardText = (c) => {
    const parts = [c?.description, c?.personality].map((x) => stripBlocks(str(x, 6000)).replace(/<!--[\s\S]*?-->/g, '').trim()).filter(Boolean);
    const t = parts.join('\n');
    return t.length > 1800 ? `${t.slice(0, 1800)}…` : t;
  };

  const cardsFor = async (c, ids, user) => {
    const cards = [];
    for (const pid of ids.slice(0, 6)) {
      const p = c.view.people[pid];
      if (!p) continue;
      const card = p.characterId ? await getChar(p.characterId, user) : null;
      cards.push({ name: p.name, text: [p.nick !== p.name ? `닉네임: ${p.nick}` : '', card ? cardText(card) : '', p.note ? `메모: ${p.note}` : ''].filter(Boolean).join('\n') || '(정보 없음 — 이름과 흐름에 맞게)' });
    }
    return cards;
  };
  // ── SNS 생성(피드 새로고침·반응) ──
  const snsBusy = new Map(); // `${user}:${chatId}` → Set('feed' | postId)
  const snsJob = async (chatId, user, key, fn) => {
    const bk = `${user}:${chatId}`;
    if (!snsBusy.has(bk)) snsBusy.set(bk, new Set());
    const set = snsBusy.get(bk);
    if (set.has(key)) return;
    set.add(key);
    push(user, chatId);
    try { await fn(); } catch (e) {
      log('warn', `SNS 생성 실패 — ${e?.message || e}`);
      try { api.sendToFrontend({ type: 'error', chatId, error: `SNS: ${e?.message || e}` }, user); } catch {}
    } finally { set.delete(key); push(user, chatId); }
  };
  const castIds = (c) => {
    const ids = Object.keys(c.phone.people);
    return [...ids.filter((x) => x.startsWith('c:')), ...ids.filter((x) => !x.startsWith('c:'))];
  };
  const snsRefresh = (chatId, user) => snsJob(chatId, user, 'feed', async () => {
    const settings = await loadSettings(user);
    const c = await ctxOf(chatId, user);
    if (!c.phone) throw new Error('폰이 없습니다.');
    const cards = await cardsFor(c, snsCast(c.view).map((x) => x.id).filter((id) => c.phone.people[id]?.characterId || c.phone.people[id]?.note), user);
    const text = await callLLM(user, buildFeedMessages({ view: c.view, phone: c.phone, cards, recentStory: recentStoryText(c.msgs, c.personaName), clock: c.clock, personaName: c.personaName, feed: c.sns }), settings);
    const posts = parseFeed(text);
    if (!posts.length) { log('info', `피드 줄을 읽지 못함: ${text.slice(0, 120)}`); throw new Error('새 글을 읽지 못했습니다. 다시 눌러 주세요.'); }
    await serial(user, async () => {
      const cc = await ctxOf(chatId, user);
      const phone = cc.phone;
      const now = cc.clock.min;
      const pos = { after: cc.fold.ids[cc.fold.ids.length - 1] || '', afterIdx: cc.fold.ids.length - 1 };
      const ok = (id, name) => id && id !== 'me' && !phone.cfg.hidden.includes(name) && (phone.cfg.crowd > 0 || !id.startsWith('x:') || phone.people[id]);
      const seen = [];
      for (const p of posts.sort((a, b) => b.ago - a.ago)) {
        const from = snsAuthor(cc.view, phone, p.name, cc.personaName);
        if (!ok(from, p.name)) continue;
        if (from.startsWith('x:') && !phone.people[from]) seen.push(p.name);
        const at = now != null ? now - p.ago : null;
        const comments = p.comments.map((k, i) => ({ name: k.name, from: snsAuthor(cc.view, phone, k.name, cc.personaName), text: k.text, at: at != null ? Math.min(now, at + 3 * (i + 1)) : null })).filter((k) => ok(k.from, k.name));
        for (const k of comments) if (k.from.startsWith('x:') && !phone.people[k.from]) seen.push(k.name);
        phone.seq += 1;
        const post = cleanPost({ from, text: p.text, photo: p.photo, likes: p.likes ?? Math.max(comments.length, Math.round(Math.random() * 30)), comments, at, ...pos, seq: phone.seq, ts: Date.now() });
        if (post) phone.sns.posts.push(post);
      }
      updateCrowd(phone, [...new Set(seen)]);
      phone.sns.refreshedAt = Date.now();
      await savePhone(phone, user);
    });
  });
  const snsReact = (chatId, user, postId, kind) => snsJob(chatId, user, postId, async () => {
    const settings = await loadSettings(user);
    const c = await ctxOf(chatId, user);
    const post = c.sns.find((x) => x.id === postId);
    if (!post) return;
    const ids = [...new Set([post.from, ...post.comments.map((k) => k.from), ...castIds(c)].filter((x) => x && x !== 'me' && c.view.people[x]))];
    const cards = await cardsFor(c, ids, user);
    const text = await callLLM(user, buildReactMessages({ view: c.view, phone: c.phone, cards, recentStory: recentStoryText(c.msgs, c.personaName, 4), clock: c.clock, personaName: c.personaName, post, kind }), settings);
    const r = parseReactions(text);
    await serial(user, async () => {
      const cc = await ctxOf(chatId, user);
      const target = postId.startsWith('s:') ? (cc.phone.sns.meta[postId] ||= { likes: post.likes, liked: post.liked, comments: [] }) : cc.phone.sns.posts.find((x) => x.id === postId);
      if (!target) return;
      if (kind === 'post' && r.likes != null) target.likes = Math.max(target.likes || 0, r.likes) + (target.liked ? 1 : 0);
      for (const k of r.comments) {
        const from = snsAuthor(cc.view, cc.phone, k.name, cc.personaName);
        if (!from || from === 'me') continue;
        target.comments.push({ id: rid('k'), from, text: k.text, at: cc.clock.min });
      }
      await savePhone(cc.phone, user);
    });
  });
  // ── 선톡: 누가 먼저 연락할지 모델에게 묻고, 연락이 오면 폰 메시지로 넣는다(시계는 그대로) ──
  const proactive = (chatId, user, since) => snsJob(chatId, user, 'dm', async () => {
    const settings = await loadSettings(user);
    const c = await ctxOf(chatId, user);
    if (!c.phone) return;
    const ids = Object.values(c.view.people).filter((p) => !p.auto && (p.activity ?? 2) > 0).sort((a, b) => b.activity - a.activity).map((p) => p.id);
    if (!ids.length) return;
    const cards = await cardsFor(c, ids, user);
    const text = await callLLM(user, buildProactiveMessages({ view: c.view, phone: c.phone, cards, recentStory: recentStoryText(c.msgs, c.personaName, 4), clock: c.clock, personaName: c.personaName, since }), settings);
    if (/^\s*\(?\s*없음\s*\)?\s*$/.test(text.trim())) return;
    const lines = parseBlock(text).filter((x) => x.k === 'msg');
    await serial(user, async () => {
      const cc = await ctxOf(chatId, user);
      const phone = cc.phone;
      const pool = { people: Object.fromEntries(ids.map((id) => [id, cc.view.people[id]]).filter(([, x]) => x)) };
      const pos = { after: cc.fold.ids[cc.fold.ids.length - 1] || '', afterIdx: cc.fold.ids.length - 1 };
      let n = 0;
      for (const l of lines.slice(0, 6)) {
        if (isMeName(phone, l.from, cc.personaName) || (l.to && !isMeName(phone, l.to, cc.personaName))) continue;
        const who = findPerson(pool, l.from);
        if (!who) continue;
        let thread;
        if (l.kind === 'ch') {
          const sv = findServer(phone, l.server);
          const ch = sv?.channels.find((x) => x.kind === 'text' && x.name === l.channel.replace(/\s+/g, '-'));
          if (!sv || !ch || !sv.members.includes(who.id)) continue;
          thread = threadKey.ch(sv.id, ch.id);
        } else thread = l.kind === 'sms' ? threadKey.sms(who.id) : threadKey.dm(who.id);
        phone.seq += 1;
        phone.msgs.push({ id: rid('m'), thread, from: who.id, text: l.text.slice(0, 2000), at: cc.clock.min, ...pos, seq: phone.seq, ts: Date.now() });
        n++;
      }
      if (n) await savePhone(phone, user);
    });
  });
  // 자동: 이야기 시간이 설정만큼 흐르면 피드 갱신·선톡 살피기(본편 응답이 끝날 때, 시간 굴리기·맞추기 뒤)
  const DM_CHANCE = [0, 0.35, 0.6, 0.9];
  const ticking = new Map();
  const autoTick = async (chatId, user) => {
    const k = `${user}:${chatId}`;
    if (ticking.has(k)) return { skipped: true }; // 이미 살피는 중
    ticking.set(k, true);
    let due = { sns: false, dm: 0 };
    try { await serial(user, async () => {
      const c = await ctxOf(chatId, user);
      if (!c.phone || !c.clock.known) return;
      const { cfg, auto } = c.phone;
      const now = c.clock.min;
      let changed = false;
      // 처음이거나 시간이 되돌아갔으면(스와이프 등) 기준만 새로 잡는다
      if (auto.snsAt == null || now < auto.snsAt) { auto.snsAt = now; changed = true; }
      else if (cfg.snsAuto && now - auto.snsAt >= cfg.snsEvery * 60) { auto.snsAt = now; due.sns = true; changed = true; }
      if (auto.dmAt == null || now < auto.dmAt) { auto.dmAt = now; changed = true; }
      else if (cfg.dm && now - auto.dmAt >= cfg.dmGap) { due.dm = now - auto.dmAt; auto.dmAt = now; changed = true; if (Math.random() >= DM_CHANCE[cfg.dmFreq]) due.dm = 0; }
      if (changed) await savePhone(c.phone, user);
    }); } finally { ticking.delete(k); }
    if (due.sns) snsRefresh(chatId, user);
    if (due.dm) proactive(chatId, user, due.dm);
    return due;
  };

  // 글 찾기: 폰 글이면 그 글, 본편 글이면 meta(없으면 만듦)
  const snsTarget = (c, postId) => {
    if (String(postId).startsWith('s:')) {
      const v = c.sns.find((x) => x.id === postId);
      if (!v) return null;
      return (c.phone.sns.meta[postId] ||= { likes: v.likes, liked: v.liked, comments: [...v.comments] });
    }
    return c.phone.sns.posts.find((x) => x.id === postId) || null;
  };

  const doReply = async (chatId, key, user) => {
    const bk = `${user}:${chatId}`;
    if (!busy.has(bk)) busy.set(bk, new Set());
    const set = busy.get(bk);
    if (set.has(key)) return { started: false };
    set.add(key);
    push(user, chatId);
    try {
      const settings = await loadSettings(user);
      const c = await ctxOf(chatId, user);
      if (!c.phone) throw new Error('이 채팅에 연결된 폰이 없습니다.');
      const parts = participants(c.view, key);
      if (!parts.length) throw new Error('답할 사람이 없습니다. 서버 멤버를 넣어 주세요.');
      const cards = [];
      for (const pid of parts.slice(0, 6)) {
        const p = c.view.people[pid];
        if (!p) continue;
        const card = p.characterId ? await getChar(p.characterId, user) : null;
        cards.push({ name: p.name, text: [p.nick !== p.name ? `닉네임: ${p.nick}` : '', card ? cardText(card) : '', p.note ? `메모: ${p.note}` : ''].filter(Boolean).join('\n') || '(정보 없음 — 이름과 대화 흐름에 맞게)' });
      }
      const personaText = c.persona?.description ? `페르소나: ${str(c.persona.description, 800)}` : '';
      const messages = buildReplyMessages({ view: c.view, phone: c.phone, key, cards, personaText, recentStory: recentStoryText(c.msgs, c.personaName), clock: c.clock, personaName: c.personaName });
      const text = await callLLM(user, messages, settings);
      const lines = parseReply(text, c.view, parts);
      if (!lines.length && !/답\s*없음/.test(text)) log('info', `답장 줄을 읽지 못함: ${text.slice(0, 120)}`);
      await serial(user, async () => {
        const cc = await ctxOf(chatId, user);
        const phone = cc.phone;
        let at = cc.clock.min;
        for (const l of lines) {
          if (l.add) { logAdd(phone, cc.fold, l.add, '답장'); if (at != null) at += l.add; }
          phone.seq += 1;
          const pos = { after: cc.fold.ids[cc.fold.ids.length - 1] || '', afterIdx: cc.fold.ids.length - 1 };
          phone.msgs.push({ id: rid('m'), thread: key, from: l.from, text: l.text, at, ...pos, seq: phone.seq, ts: Date.now() });
          // 처음 보는 임시 사람이 답했다면(본편에서만 나온 사람) 정식으로 저장
          if (l.from.startsWith('x:') && cc.view.people[l.from] && !phone.people[l.from]) phone.people[l.from] = cleanPerson({ ...cc.view.people[l.from] });
        }
        await savePhone(phone, user);
      });
      if (settings.autoOrganize) maybeOrganize(chatId, user, settings).catch((e) => log('warn', `기억 정리 실패 — ${e?.message || e}`));
      return { started: true, count: lines.length, silent: !lines.length };
    } finally {
      set.delete(key);
      push(user, chatId);
    }
  };

  const organizing = new Set();
  const maybeOrganize = async (chatId, user, settings, force = false) => {
    const k = `${user}:${chatId}`;
    if (organizing.has(k)) return { skipped: true };
    organizing.add(k);
    try {
      const c = await ctxOf(chatId, user);
      if (!c.phone) return { skipped: true };
      const pending = c.phone.msgs.filter((m) => m.seq > c.phone.memory.upto).length;
      if (!force && pending < settings.organizeAt) return { skipped: true };
      const targets = organizeTargets(c.phone, force ? 0 : 8);
      if (!targets.length) return { skipped: true };
      const text = await callLLM(user, buildOrganizeMessages({ view: c.view, phone: c.phone, targets }), { ...settings, temperature: 0.3 });
      const notes = parseNotes(text);
      const upto = targets[targets.length - 1].seq;
      await serial(user, async () => {
        const phone = await loadPhone(chatId, user);
        phone.memory.notes = [...phone.memory.notes, ...notes].slice(-80);
        phone.memory.upto = Math.max(phone.memory.upto, upto);
        phone.memory.at = Date.now();
        await savePhone(phone, user);
      });
      push(user, chatId);
      return { added: notes.length, covered: targets.length };
    } finally { organizing.delete(k); }
  };

  // ── 요청 ──
  const handlers = {
    async state({ chatId, create }, user) {
      const id = chatId || (await api.chats.getActive(user))?.id;
      if (!id) return { connected: false, chatId: '', settings: await loadSettings(user) };
      return publicState(await ctxOf(id, user, { create: !!create }), user);
    },
    async saveMe({ chatId, me }, user) {
      return serial(user, async () => {
        const c = await ctxOf(chatId, user);
        if (!c.phone) throw new Error('폰이 없습니다.');
        c.phone.me = cleanMe({ ...c.phone.me, ...me, personaId: c.phone.me.personaId });
        await savePhone(c.phone, user);
        return publicState(await ctxOf(chatId, user), user);
      });
    },
    async adoptPersona({ chatId }, user) {
      return serial(user, async () => {
        const c = await ctxOf(chatId, user);
        const p = await personaOf(user, '');
        if (!c.phone || !p) throw new Error('페르소나를 찾지 못했습니다.');
        c.phone.me = cleanMe({ ...c.phone.me, personaId: p.id, name: p.name, nick: p.name });
        await savePhone(c.phone, user);
        return publicState(await ctxOf(chatId, user), user);
      });
    },
    async savePerson({ chatId, person }, user) {
      return serial(user, async () => {
        const c = await ctxOf(chatId, user);
        // 이미 있는 사람이거나 본편에서 나온 임시 사람(x:)이면 같은 id로, 아니면 새 사람
        const id = person?.id && (c.phone.people[person.id] || String(person.id).startsWith('x:')) ? person.id : `n:${rid()}`;
        const prev = c.phone.people[id] || c.view.people[id] || {};
        const p = cleanPerson({ ...prev, ...person, id });
        if (!p) throw new Error('이름을 적어 주세요.');
        c.phone.people[p.id] = p;
        await savePhone(c.phone, user);
        return { ...(await publicState(await ctxOf(chatId, user), user)), personId: p.id };
      });
    },
    async deletePerson({ chatId, personId }, user) {
      return serial(user, async () => {
        const c = await ctxOf(chatId, user);
        if (String(personId).startsWith('c:')) throw new Error('채팅의 캐릭터는 지울 수 없습니다.');
        delete c.phone.people[personId];
        for (const s of c.phone.servers) s.members = s.members.filter((x) => x !== personId);
        await savePhone(c.phone, user);
        return publicState(await ctxOf(chatId, user), user);
      });
    },
    async saveServer({ chatId, server }, user) {
      return serial(user, async () => {
        const c = await ctxOf(chatId, user);
        // 새 멤버 이름(쉼표)은 사람으로 만든다
        const members = [...(server.members || [])];
        for (const name of String(server.newMembers || '').split(/[,，、\n]/).map((x) => x.trim()).filter(Boolean)) {
          const hit = findPerson(c.phone, name);
          if (hit) members.push(hit.id);
          else { const p = cleanPerson({ name }); c.phone.people[p.id] = p; members.push(p.id); }
        }
        const prevIdx = c.phone.servers.findIndex((s) => s.id === server.id);
        const channels = typeof server.channelText === 'string'
          ? server.channelText.split(/[,，\n]/).map((x) => x.trim()).filter(Boolean).map((x) => {
            const voice = /^(🔊|보이스|음성)\s*/.test(x);
            const name = x.replace(/^(🔊|보이스|음성)\s*/, '').replace(/^#/, '');
            const old = prevIdx >= 0 ? c.phone.servers[prevIdx].channels.find((ch) => ch.name === name.replace(/\s+/g, '-') && ch.kind === (voice ? 'voice' : 'text')) : null;
            return { id: old?.id || rid('c'), name, kind: voice ? 'voice' : 'text' };
          })
          : server.channels;
        const s = cleanServer({ ...(prevIdx >= 0 ? c.phone.servers[prevIdx] : {}), ...server, id: prevIdx >= 0 ? c.phone.servers[prevIdx].id : server.id || undefined, channels, members, auto: false });
        if (!s) throw new Error('서버 이름을 적어 주세요.');
        if (prevIdx >= 0) c.phone.servers[prevIdx] = s; else c.phone.servers.push(s);
        await savePhone(c.phone, user);
        return { ...(await publicState(await ctxOf(chatId, user), user)), serverId: s.id };
      });
    },
    async deleteServer({ chatId, serverId }, user) {
      return serial(user, async () => {
        const c = await ctxOf(chatId, user);
        c.phone.servers = c.phone.servers.filter((s) => s.id !== serverId);
        c.phone.msgs = c.phone.msgs.filter((m) => !m.thread.startsWith(`ch:${serverId}:`));
        await savePhone(c.phone, user);
        return publicState(await ctxOf(chatId, user), user);
      });
    },
    async send({ chatId, thread, text }, user) {
      const body = str(text, 4000).trim();
      if (!body) throw new Error('보낼 글이 없습니다.');
      if (!splitThread(thread)) throw new Error('대화방이 잘못되었습니다.');
      return serial(user, async () => {
        const settings = await loadSettings(user);
        const c = await ctxOf(chatId, user);
        if (!c.phone) throw new Error('폰이 없습니다.');
        if (settings.sendMinutes) logAdd(c.phone, c.fold, settings.sendMinutes, '보냄');
        const at = c.clock.known ? c.clock.min + settings.sendMinutes : null;
        c.phone.seq += 1;
        c.phone.msgs.push({ id: rid('m'), thread, from: 'me', text: body, at, after: c.fold.ids[c.fold.ids.length - 1] || '', afterIdx: c.fold.ids.length - 1, seq: c.phone.seq, ts: Date.now() });
        // 본편에만 나온 임시 사람에게 DM을 보내면 사람으로 저장
        const t = splitThread(thread);
        if (t.kind !== 'ch' && t.person.startsWith('x:') && !c.phone.people[t.person] && c.view.people[t.person]) c.phone.people[t.person] = cleanPerson({ ...c.view.people[t.person] });
        await savePhone(c.phone, user);
        return publicState(await ctxOf(chatId, user), user);
      });
    },
    async reply({ chatId, thread }, user) {
      // 오래 걸릴 수 있어 기다리지 않고 시작만 알린다. 끝나면 changed를 보낸다.
      doReply(chatId, thread, user).catch((e) => {
        log('warn', `답장 실패 — ${e?.message || e}`);
        try { api.sendToFrontend({ type: 'error', chatId, thread, error: e?.message || String(e) }, user); } catch {}
      });
      return { started: true };
    },
    async deleteMessage({ chatId, messageId }, user) {
      return serial(user, async () => {
        const c = await ctxOf(chatId, user);
        c.phone.msgs = c.phone.msgs.filter((m) => m.id !== messageId);
        await savePhone(c.phone, user);
        return publicState(await ctxOf(chatId, user), user);
      });
    },
    async skip({ chatId, minutes }, user) {
      const m = clampInt(minutes, 1, 60 * 24 * 365, 0);
      if (!m) throw new Error('흐를 시간을 적어 주세요.');
      return serial(user, async () => {
        const c = await ctxOf(chatId, user);
        if (!c.clock.known) throw new Error('먼저 지금 시각을 정해 주세요.');
        logAdd(c.phone, c.fold, m, '시간 굴리기');
        await savePhone(c.phone, user);
        return publicState(await ctxOf(chatId, user), user);
      }).then((r) => { autoTick(chatId, user).catch(() => {}); return r; });
    },
    async setClock({ chatId, time, place }, user) {
      return serial(user, async () => {
        const c = await ctxOf(chatId, user);
        const patch = {};
        if (typeof time === 'string' && time.trim()) {
          const t = parseStoryTime(time, c.clock.min);
          if (t == null) throw new Error('시각을 읽지 못했습니다. 예: 2026-03-14 23:40');
          patch.min = t;
        }
        if (typeof place === 'string' && place.trim() !== (c.clock.place || '')) patch.place = place.trim();
        logSet(c.phone, c.fold, patch);
        await savePhone(c.phone, user);
        return publicState(await ctxOf(chatId, user), user);
      }).then((r) => { autoTick(chatId, user).catch(() => {}); return r; });
    },
    async organize({ chatId }, user) {
      const settings = await loadSettings(user);
      const r = await maybeOrganize(chatId, user, settings, true);
      return { ...(await publicState(await ctxOf(chatId, user), user)), organized: r };
    },
    async saveMemory({ chatId, notes }, user) {
      return serial(user, async () => {
        const c = await ctxOf(chatId, user);
        c.phone.memory.notes = String(notes || '').split(/\r?\n/).map((x) => x.replace(/^\s*[-*•]\s*/, '').trim()).filter(Boolean).slice(0, 80);
        await savePhone(c.phone, user);
        return publicState(await ctxOf(chatId, user), user);
      });
    },
    async preview({ chatId }, user) {
      const settings = await loadSettings(user);
      const c = await ctxOf(chatId, user);
      if (!c.phone) return { text: '' };
      return { text: buildInjection({ view: c.view, phone: c.phone, fold: c.fold, clock: c.clock, personaName: c.personaName, recentLimit: settings.recentLimit, sns: c.sns }) };
    },
    async saveTheme({ chatId, theme, asDefault }, user) {
      return serial(user, async () => {
        const c = await ctxOf(chatId, user);
        if (!c.phone) throw new Error('폰이 없습니다.');
        c.phone.theme = cleanTheme({ ...c.phone.theme, ...theme });
        await savePhone(c.phone, user);
        if (asDefault) await writeJson(SETTINGS, cleanSettings({ ...(await loadSettings(user)), defaultTheme: c.phone.theme }), user);
        return publicState(await ctxOf(chatId, user), user);
      });
    },
    async snsPost({ chatId, text, photo }, user) {
      const body = str(text, 3000).trim();
      const ph = str(photo, 200).trim();
      if (!body && !ph) throw new Error('올릴 글이 없습니다.');
      const id = await serial(user, async () => {
        const settings = await loadSettings(user);
        const c = await ctxOf(chatId, user);
        if (!c.phone) throw new Error('폰이 없습니다.');
        if (settings.sendMinutes) logAdd(c.phone, c.fold, settings.sendMinutes, 'SNS');
        c.phone.seq += 1;
        const post = cleanPost({ from: 'me', text: body, photo: ph, at: c.clock.known ? c.clock.min + settings.sendMinutes : null, after: c.fold.ids[c.fold.ids.length - 1] || '', afterIdx: c.fold.ids.length - 1, seq: c.phone.seq, ts: Date.now() });
        c.phone.sns.posts.push(post);
        await savePhone(c.phone, user);
        return post.id;
      });
      snsReact(chatId, user, id, 'post');
      return { ...(await publicState(await ctxOf(chatId, user), user)), postId: id };
    },
    async snsLike({ chatId, postId }, user) {
      return serial(user, async () => {
        const c = await ctxOf(chatId, user);
        const t = snsTarget(c, postId);
        if (!t) throw new Error('글을 찾지 못했습니다.');
        t.liked = !t.liked;
        t.likes = Math.max(0, (t.likes || 0) + (t.liked ? 1 : -1));
        await savePhone(c.phone, user);
        return publicState(await ctxOf(chatId, user), user);
      });
    },
    async snsComment({ chatId, postId, text }, user) {
      const body = str(text, 1000).trim();
      if (!body) throw new Error('댓글이 비었습니다.');
      const r = await serial(user, async () => {
        const settings = await loadSettings(user);
        const c = await ctxOf(chatId, user);
        const t = snsTarget(c, postId);
        if (!t) throw new Error('글을 찾지 못했습니다.');
        if (settings.sendMinutes) logAdd(c.phone, c.fold, settings.sendMinutes, 'SNS 댓글');
        t.comments.push({ id: rid('k'), from: 'me', text: body, at: c.clock.known ? c.clock.min + settings.sendMinutes : null });
        await savePhone(c.phone, user);
        return publicState(await ctxOf(chatId, user), user);
      });
      snsReact(chatId, user, postId, 'comment');
      return r;
    },
    async saveCfg({ chatId, cfg }, user) {
      return serial(user, async () => {
        const c = await ctxOf(chatId, user);
        if (!c.phone) throw new Error('폰이 없습니다.');
        c.phone.cfg = cleanCfg({ ...c.phone.cfg, ...cfg });
        await savePhone(c.phone, user);
        return publicState(await ctxOf(chatId, user), user);
      });
    },
    async hideCrowd({ chatId, name, unhide }, user) {
      return serial(user, async () => {
        const c = await ctxOf(chatId, user);
        const n = str(name, 40).trim();
        c.phone.cfg.hidden = unhide ? c.phone.cfg.hidden.filter((x) => x !== n) : [...c.phone.cfg.hidden, n];
        c.phone.cfg = cleanCfg(c.phone.cfg);
        c.phone.sns.crowd = c.phone.sns.crowd.filter((k) => k.name !== n);
        if (!unhide) c.phone.sns.posts = c.phone.sns.posts.filter((p) => p.from !== `x:${n}`);
        await savePhone(c.phone, user);
        return publicState(await ctxOf(chatId, user), user);
      });
    },
    async nudge({ chatId }, user) {
      const c = await ctxOf(chatId, user);
      if (!c.phone) throw new Error('폰이 없습니다.');
      proactive(chatId, user, Math.max(0, c.clock.min != null && c.phone.auto.dmAt != null ? c.clock.min - c.phone.auto.dmAt : 0));
      return { started: true };
    },
    async snsRefresh({ chatId }, user) {
      snsRefresh(chatId, user);
      return { started: true };
    },
    async snsDelete({ chatId, postId, commentId }, user) {
      return serial(user, async () => {
        const c = await ctxOf(chatId, user);
        if (commentId) { const t = snsTarget(c, postId); if (t) t.comments = t.comments.filter((k) => k.id !== commentId); }
        else c.phone.sns.posts = c.phone.sns.posts.filter((x) => x.id !== postId);
        await savePhone(c.phone, user);
        return publicState(await ctxOf(chatId, user), user);
      });
    },
    async settings(_p, user) {
      return { settings: await loadSettings(user), connections: (await connList(user)).map((x) => ({ id: x.id, name: x.name, model: x.model || '' })) };
    },
    async saveSettings({ settings }, user) {
      const s = cleanSettings({ ...(await loadSettings(user)), ...settings });
      await writeJson(SETTINGS, s, user);
      return { settings: s };
    },
    async disconnect({ chatId }, user) {
      return serial(user, async () => {
        if (!validChat(chatId)) throw new Error('채팅이 잘못되었습니다.');
        if (await api.userStorage.exists(phonePath(chatId), user)) await api.userStorage.delete(phonePath(chatId), user);
        return { connected: false, chatId };
      });
    },
  };

  // ── 인터셉터: 연결된 채팅이면 맨 끝에 커넥트폰 블록을 넣는다 ──
  const cutToPrompt = (all, messages, gen) => {
    const hist = (messages || []).filter((m) => m && m.__isChatHistory === true);
    const sid = hist[hist.length - 1]?.sourceMessageId;
    if (sid) { const i = all.findIndex((m) => m.id === sid); if (i >= 0) return all.slice(0, i + 1); }
    const list = all.slice();
    while (list.length && list[list.length - 1].role === 'assistant' && !list[list.length - 1].content.trim()) list.pop();
    if ((gen === 'swipe' || gen === 'regenerate') && list.length && list[list.length - 1].role === 'assistant') list.pop();
    return list;
  };
  const intercept = async (messages, context) => {
    try {
      const chatId = context?.chatId;
      const user = context?.userId;
      if (!validChat(chatId) || !user || context.generationType === 'quiet') return messages;
      if (!(await api.userStorage.exists(phonePath(chatId), user))) return messages;
      const settings = await loadSettings(user);
      const all = await chatMessages(chatId);
      const c = await ctxOf(chatId, user, { msgs: cutToPrompt(all, messages, context.generationType) });
      if (!c.phone) return messages;
      const persona = context.personaId ? await personaOf(user, context.personaId) : null;
      const text = buildInjection({ view: c.view, phone: c.phone, fold: c.fold, clock: c.clock, personaName: persona?.name || c.personaName, recentLimit: settings.recentLimit, sns: c.sns });
      return [...messages, { role: 'system', content: text }];
    } catch (e) {
      if (e?.name === 'AbortError') throw e;
      log('warn', `본편에 넣지 못함 — ${e?.message || e}`);
      return messages;
    }
  };
  const offInterceptor = api.registerInterceptor(intercept, { priority: 90, required: false });

  // 화면 표시: 블록을 지우고, 폰 메시지가 있었으면 한 줄로 알림
  try {
    api.registerMessageContentProcessor?.(async (ctx) => {
      if (ctx?.origin !== 'render' || typeof ctx.content !== 'string' || !hasBlock(ctx.content)) return undefined;
      const note = blockSummary(ctx.content);
      return { content: `${stripBlocks(ctx.content)}${note ? `\n\n*${note}*` : ''}` };
    }, 70);
  } catch (e) { log('warn', `표시 처리 등록 실패 — ${e?.message || e}`); }

  const offMsg = api.onFrontendMessage(async (payload, userId, frontendSessionId) => {
    if (typeof userId !== 'string' || !userId || !payload || typeof payload.requestId !== 'string') return;
    let reply;
    try {
      const h = handlers[payload.type];
      if (!h) throw new Error(`모르는 요청: ${payload.type}`);
      reply = { ok: true, ...(await h(payload, userId)) };
    } catch (e) {
      reply = { ok: false, error: e?.message || String(e) };
    }
    api.sendToFrontend({ ...reply, requestId: payload.requestId }, userId, frontendSessionId ? { frontendSessionId } : undefined);
  });

  // 본편이 바뀌면 화면 새로 고침(블록에서 온 메시지·시각)
  const offs = [];
  for (const ev of ['GENERATION_ENDED', 'MESSAGE_EDITED', 'MESSAGE_DELETED', 'MESSAGE_SWIPED']) {
    try {
      offs.push(api.on(ev, (payload, userId) => {
        const chatId = payload?.chatId || payload?.chat_id || payload?.message?.chat_id;
        if (userId && chatId) push(userId, chatId);
        // 본편 응답이 끝났을 때만(오류·대리 입력 제외). 우리 생성(quiet·raw)은 chatId가 없어 여기 오지 않는다.
        if (ev === 'GENERATION_ENDED' && userId && validChat(chatId) && payload?.messageId && !payload?.error && !['impersonate', 'quiet'].includes(payload?.generationType)) {
          api.userStorage.exists(phonePath(chatId), userId).then((has) => { if (has) return autoTick(chatId, userId); }).catch((e) => log('warn', `자동 처리 실패 — ${e?.message || e}`));
        }
      }));
    } catch {}
  }
  try {
    offs.push(api.on('CHAT_DELETED', async (payload, userId) => {
      const id = payload?.id || payload?.chatId;
      const user = typeof userId === 'string' && userId ? userId : payload?.userId;
      if (validChat(id) && user) { try { if (await api.userStorage.exists(phonePath(id), user)) await api.userStorage.delete(phonePath(id), user); } catch {} }
    }));
  } catch {}

  log('info', '준비됨');
  return () => { offMsg?.(); offInterceptor?.(); for (const o of offs) { try { o?.(); } catch {} } };
}
if (typeof spindle !== 'undefined') start(spindle);
