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
// 스토리그룹이 채팅 메타데이터에 적어 둔 캐릭터 목록(story_group.cast). 스토리가 꺼져 있으면 빈 목록.
export function storyCastOf(chat) {
  const sg = chat?.metadata?.story_group;
  if (!sg || typeof sg !== 'object' || sg.on === false || !Array.isArray(sg.cast)) return [];
  const out = [];
  for (const m of sg.cast) {
    const id = str(m?.id, 80);
    const name = str(m?.name, 40).trim();
    if (!id || !name || out.some((x) => x.id === id)) continue;
    out.push({ id, name, aliases: (Array.isArray(m.aliases) ? m.aliases : []).map((x) => str(x, 40).trim()).filter((x) => x && x !== name).slice(0, 8) });
  }
  return out.slice(0, 40);
}
// ── 드라마투르그(dramaturg) 상태 읽기(0.11) ──
// 드라마투르그가 채팅 메타데이터 dramaturg에 「어디서 읽을지」(read)와 만난 인물(cast)을 적어 둔다.
// 시계·장소는 그 설정대로 메시지에서 매번 다시 읽는다(스와이프·삭제·분기에 맞음).
//   read = { tag, time: { from: 'hud'|'attr', key }, place, cast }
//   hud: 응답 본문(태그 밖)의 표시 기호 뒤 글을 ｜ | 줄 끝까지(기호 여러 개면 이어 붙임) · attr: 기록장 태그의 칸
const okSrc = (v) => v && typeof v === 'object' && (v.from === 'hud' || v.from === 'attr') && typeof v.key === 'string' && v.key.trim() ? { from: v.from, key: v.key.trim().slice(0, 80) } : null;
export function dramaturgOf(chat) {
  const d = chat?.metadata?.dramaturg;
  if (!d || typeof d !== 'object' || !d.read || typeof d.read !== 'object') return null;
  const read = { tag: /^[A-Za-z][\w-]{0,39}$/.test(String(d.read.tag || '')) ? String(d.read.tag) : '', time: okSrc(d.read.time), place: okSrc(d.read.place) };
  const cast = (Array.isArray(d.cast) ? d.cast : []).map((m) => str(m?.name, 40).trim()).filter(Boolean).slice(0, 60);
  if (!read.time && !read.place && !cast.length) return null;
  return { read, cast: [...new Set(cast)] };
}
const stripTags = (t) => String(t || '').replace(/<([A-Za-z][\w-]*)(?:\s[^>]*)?>[\s\S]*?<\/\1\s*>/g, '').replace(/<[^>]*>/g, '');
function dmtHud(text, key) {
  const body = stripTags(text);
  const parts = [];
  for (const mark of key.split(/\s+/).filter(Boolean)) {
    const at = body.indexOf(mark);
    if (at < 0) continue;
    const v = body.slice(at + mark.length).split(/[｜|\r\n]/)[0].replace(/\s+/g, ' ').trim();
    if (v) parts.push(v);
  }
  return parts.length ? parts.join(' ') : undefined;
}
function dmtAttr(text, tag, key) {
  if (!tag) return undefined;
  const opens = [...String(text || '').matchAll(new RegExp(`<${tag}(?![\\w-])((?:"[^"]*"|[^">])*)>`, 'gi'))];
  if (!opens.length) return undefined;
  const attrs = opens[opens.length - 1][1];
  const m = new RegExp(`(?:^|[\\s"])${key}\\s*=\\s*"([^"]*)"`).exec(attrs);
  return m ? m[1] : undefined;
}
// 응답 하나에서 시간·장소. 못 찾으면 undefined.
export function readDramaturg(text, read) {
  const out = {};
  for (const k of ['time', 'place']) {
    const src = read?.[k];
    if (!src) continue;
    const v = src.from === 'hud' ? dmtHud(text, src.key) : dmtAttr(text, read.tag, src.key);
    if (v !== undefined && v.trim()) out[k] = v.trim().slice(0, 200);
  }
  return out;
}

// 본편에서 사용자와 이미 만난 인물: 스토리그룹 상태 블록의 「관계:」「핵심인물:」 줄에 나온 이름(정규화)
export function storyMet(msgs) {
  const out = new Set();
  for (const m of msgs || []) {
    if (m?.role !== 'assistant' || !hasSgBlock(m.content)) continue;
    for (const b of String(m.content).matchAll(SG_RE)) {
      for (const raw of b[1].split(/\r?\n/)) {
        const r = raw.trim().replace(/^[-*]\s+/, '').replace(/\*\*/g, '');
        let x = r.match(/^관계\s*[:：]\s*([^;；\n]+)/);
        if (x) { out.add(norm(x[1])); continue; }
        x = r.match(/^(?:핵심인물|장면인물)\s*[:：]\s*(.+)$/);
        if (x) for (const n of x[1].split(/[,，、]/)) if (norm(n) && !/^\(?없음\)?$/.test(n.trim())) out.add(norm(n));
      }
    }
  }
  return out;
}
export const metBy = (met, m) => [m.name, ...(m.aliases || [])].some((n) => met.has(norm(n)));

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
export function foldChat(messages, dmt = null) {
  const st = { clockMin: null, approx: false, anchorIdx: -1, anchorId: '', clockRaw: '', clockSrc: '', place: '', placeIdx: -1, memo: '', story: [], sns: [], comm: [], news: [], statuses: {}, voice: {}, blocks: 0, storyGroup: false, dramaturg: false, ids: [], roles: [] };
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
    // 드라마투르그 상태 읽기(메타데이터의 read대로): 시간·장소
    const dm = dmt?.read ? readDramaturg(content, dmt.read) : {};
    if (dm.time || dm.place) st.dramaturg = true;
    // 같은 응답에 여럿 있으면 커넥트폰 블록 → 스토리그룹 → 드라마투르그 순
    if (cTime) setTime(cTime.v, i, m.id, 'connect');
    else if (sg.time) setTime(sg.time, i, m.id, 'story_group');
    else if (dm.time) setTime(dm.time, i, m.id, 'dramaturg');
    if (cPlace || sg.place || dm.place) { st.place = (cPlace?.v || sg.place || dm.place); st.placeIdx = i; }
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
    rare: str(p.rare, 200), // 아껴 쓸 말버릇(0.10.3)
    // 주연/조연: 사용자가 정한 것(role)이 먼저, 없으면 카드 있는 사람(c:) = 주연, 나머지 = 조연·NPC.
    // 조연은 폰 프롬프트에 카드를 짧게 넣는다(말투·예시는 두고 나머지를 줄임).
    role: ['main', 'npc'].includes(p.role) ? p.role : '',
    tier: ['main', 'npc'].includes(p.role) ? p.role : String(p.id || '').startsWith('c:') ? 'main' : 'npc',
    // 활동량: 0 안 함 · 1 드물게 · 2 가끔 · 3 자주 (SNS 글·선톡에 쓰임)
    activity: clampInt(p.activity, 0, 3, String(p.id || '').startsWith('c:') ? 3 : 2),
    sns: p.sns !== false,
    snsNick: str(p.snsNick, 40).trim(), // SNS에서만 쓰는 이름(비면 메신저 닉네임)
    handle: str(p.handle, 32).replace(/[^\w.가-힣-]/g, ''),
    bio: str(p.bio, 300),
    avatar: cleanImg(p.avatar),
    banner: hexOr(p.banner),
    // 스토리그룹 캐릭터 목록에서 온 사람: 별칭으로도 찾고, 활동량은 사용자가 고치기 전까지 만남 여부로 정한다
    aliases: (Array.isArray(p.aliases) ? p.aliases : []).map((x) => str(x, 40).trim()).filter(Boolean).slice(0, 8),
    story: p.story === true,
    actAuto: p.story === true && p.actAuto !== false,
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
    snsReal: r.snsReal !== false,               // SNS 닉네임 옆에 원래 이름 보기(화면에만)
    storyReact: r.storyReact !== false,         // 본편에서 새 글이 오면 반응 달기(그 응답마다 모델 1회)
    commEvery: clampInt(r.commEvery, 1, 24, 3), // 커뮤니티 자동 갱신 공통 주기(이야기 시간 몇 시간마다). 게시판 every가 0이면 이것을 따름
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
export const STYLES = ['glossy', 'flat', 'cartoon', 'fantasy', 'diesel', 'scifi', 'eastern'];
export const WORLD_STYLES = { 판타지: 'fantasy', 디젤펑크: 'diesel', SF: 'scifi', 동양: 'eastern' };
export const FRAMES = ['silver', 'black', 'white', 'pink', 'gold'];
const HEX = /^#[0-9a-f]{6}$/i;
export function cleanTheme(t = {}) {
  const r = t && typeof t === 'object' ? t : {};
  return {
    style: STYLES.includes(r.style) ? r.style : 'glossy',
    palette: /^[a-z]{2,16}$/.test(r.palette || '') ? r.palette : 'lavender',
    frame: FRAMES.includes(r.frame) ? r.frame : 'silver',
    user: r.user === true, // 0.12.0: 사용자가 꾸미기에서 직접 고른 적이 있음(세계관 보정이 스타일을 바꾸지 않음)
    custom: { w1: HEX.test(r.custom?.w1 || '') ? r.custom.w1 : '#7a7ea6', w2: HEX.test(r.custom?.w2 || '') ? r.custom.w2 : '#6c6a9c', acc: HEX.test(r.custom?.acc || '') ? r.custom.acc : '#5865f2' },
  };
}
// 본편에서 온 글의 id: s:응답id:줄:글지문. 응답을 다시 뽑거나 고쳐 다른 글이 되면 지문이 달라져 예전 반응이 붙지 않는다.
// 0.13까지의 기록은 지문 없는 id(s:응답id:줄)라, 새 id에 없을 때만 그쪽을 읽는다.
export const postSig = (...xs) => { let h = 5381; for (const ch of xs.join('\n')) h = (Math.imul(h, 33) ^ ch.codePointAt(0)) >>> 0; return h.toString(36); };
const storyIds = (x, ...parts) => { const oldId = `s:${x.msgId}:${x.line}`; return { id: `${oldId}:${postSig(...parts)}`, oldId }; };
// ── SNS ──
const cleanComment = (c) => (c && typeof c.text === 'string' && c.text.trim() ? { id: str(c.id, 40) || rid('k'), from: str(c.from, 80) || 'me', text: str(c.text, 1000).trim(), at: Number.isFinite(c.at) ? c.at : null } : null);
const cleanMeta = (m = {}) => ({
  likes: clampInt(m.likes, 0, 9999999, 0), liked: !!m.liked, ...(m.seeded ? { seeded: true } : {}),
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
// 본편에서 온 글을 폰에서 고친 것(본편 원문은 그대로, 폰에 보이는 것만 바뀜)
const cleanEdit = (e) => (e && typeof e.title === 'string' && e.title.trim() ? { title: str(e.title, 120).trim(), text: str(e.text, 6000).trim() } : null);
const cleanCMeta = (m = {}) => ({ up: clampInt(m.up, 0, 9999999, 0), upped: !!m.upped, ...(m.seeded ? { seeded: true } : {}), ...(cleanEdit(m.edit) ? { edit: cleanEdit(m.edit) } : {}), views: clampInt(m.views, 0, 99999999, 0), comments: (Array.isArray(m.comments) ? m.comments : []).map(cleanCComment).filter(Boolean).slice(-300) });
export function cleanBoard(b = {}) {
  const name = str(b.name, 30).trim();
  if (!name) return null;
  const nicks = {};
  for (const [k, v] of Object.entries(b.nicks || {}).slice(-200)) if (typeof v === 'string' && v.trim()) nicks[str(k, 80)] = str(v, 30).trim();
  return {
    id: str(b.id, 40) || rid('b'), name, role: PACK_ROLES.includes(b.role) ? b.role : '', anon: !!b.anon, adult: !!b.adult, topic: str(b.topic, 600), myNick: str(b.myNick, 30).trim(),
    reveal: !!b.reveal, auto: b.auto !== false, every: clampInt(b.every, 0, 24, 0), color: /^#[0-9a-f]{6}$/i.test(b.color || '') ? b.color : colorOf(name),
    nicks, at: Number.isFinite(b.at) ? b.at : null, count: clampInt(b.count, 0, 1e9, 0),
    crowd: (Array.isArray(b.crowd) ? b.crowd : []).filter((k) => k && typeof k.name === 'string' && k.name.trim()).map((k) => ({ name: str(k.name, 30).trim(), last: clampInt(k.last, 0, 1e9, 0), n: clampInt(k.n, 0, 1e9, 1) })).slice(-40),
  };
}
// 이 게시판의 갱신 주기(시간): 따로 정한 것이 없으면 공통
export const boardEvery = (b, cfg) => b.every || cfg.commEvery;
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
    world: cleanWorld(r.world),
    pack: cleanPack(r.pack),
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
// ── 지침(프롬프트): 영문 기본값. 설정(prompts)에서 바꿀 수 있다. {{이름}} 자리에 값이 들어가고, 그 자리만 있는 줄은 값이 비면 빠진다 ──
// 출력 형식 표시([글 -N], [댓글], DM 이름:, [세계] …)는 읽는 쪽이 그대로 찾으므로 바꾸면 안 된다.
// 폰 안에서 여럿이 보는 글(게시판·SNS·뉴스·웹)이 시트와 본편 서술의 비밀을 쓰지 않게 한다
const PUBLIC_ONLY_EN = `- Writers here know only what was public: broadcasts, clips, what a bystander could see, what was said openly. The cards, plot and scenes also hold secrets; those are for your reference only. Hidden identities, real names behind aliases, weaknesses, how a power works or what it costs, and private scenes never appear, not even as a hint, a joke or a lucky guess. People from the cards write only from what they themselves know, and give away nothing they would keep secret.`;
const WEB_RULES_EN = `- This is the internet inside the story's world. Real site names are fine, and so are sites that would exist in this world.
- Don't use the names of the owner or the people around them as names of cities, media or companies. Secret organizations, closed facilities and classified events don't appear unless they are public in that world (if at all, only as rumor or conspiracy theory).
- About people, only what would be public in that world (SNS, articles, official bios, what others say). No card secrets, inner thoughts, or things only the owner knows. Most people barely show up in search.
${PUBLIC_ONLY_EN}`;
export const PROMPTS = {
  reply: `You play the people inside a phone messenger. Place: {{where}}.
Who can reply: {{names}}. The other side is the phone's owner, {{owner}}. Never write the owner's words or actions.

Output format — one message per line, nothing else:
[+N] Name: message
- N = minutes since the previous message (0-180). Use [+0] or [+1] for an immediate reply.
- Write only what actually shows up in a messenger. No narration, action descriptions or quotation marks. Emoji, ㅋㅋ, abbreviations and casual typos as fits each person.
- Keep it short like a real messenger: usually one sentence per message, two at most (about 60 Korean characters). No long explanations, descriptions or inner thoughts. If there is a lot to say, split it into 2-4 short messages (6 lines at most in total).
- In a group channel, only people who would join the conversation reply.
- If not replying is natural (busy, asleep, the situation), write only "(답 없음)".
- Keep each person's voice, personality and relationships as in their card. They don't know story events they weren't part of.
- @Name in a message calls that person; the called person should usually answer. People may @call others too.
- Instead of (or along with) words, a person may react to the owner's last message with an emoji: 반응 Name: 👍 (one emoji per line).
- Write the messages in Korean.`,
  proactive: `You watch {{owner}}'s phone and decide who, if anyone, contacts the owner first right now.
Story time since the last check: {{since}}.

If someone reaches out, write only in this format; otherwise write only "(없음)":
DM Name: message
문자 Name: message
채널 Server/#channel Name: message

- Most people don't reach out. Only 0-2 people with a reason (a promise, curiosity, teasing, worry, work, something to share). One person may send 2-3 lines.
- The more active a person ("자주" = often), the more likely they reach out first. "드물게" (rarely) almost never does.
- Nobody who is in the current story scene with the owner contacts them by phone. Nobody reaches out while asleep or busy.
- Only text that appears in the messenger. No narration. Voice and relationships as in the card. Never write the owner's words.
- Short like a messenger: one or two sentences per line (about 60 Korean characters).
- Write the messages in Korean.`,
  feed: `You fill the SNS feed on {{owner}}'s phone with new posts from people the owner follows.
{{snsWorld}}
Who can post (by activity — more active people post more often): {{cast}}
{{crowd}}
Write {{count}} new posts this time. Fewer if it's a time when nobody would post.

Output format — only these lines:
[글 -N] Name: text      (N = how many minutes ago it was posted, 0-600)
[사진] photo description      (one line, only if there is a photo)
[좋아요] number
[댓글] Name: comment      (0-3)

- Only what would really be posted on SNS (like Instagram or X). No narration or action descriptions. Hashtags, emoji and abbreviations as fits the person.
- Keep each person's voice, personality and relationships as in their card. It's a public feed: secrets told only in DMs don't get posted.
- Never write the owner's posts or comments.
${PUBLIC_ONLY_EN}
- Fit the current time, each person's life and the story's situation. Don't repeat posts already in the feed.
- Supporting people have no card: keep them light, true to their name and note. Crowd accounts stay consistent (same name = same person).
- Write the posts in Korean.`,
  snsReact: `You play the people on SNS. The phone's owner is {{owner}}.
{{task}}

Output format — only these lines:
{{likesLine}}
[댓글] Name: comment

- Only what would really appear on SNS. No narration or action descriptions. Hashtags, emoji and abbreviations as fits the person.
- Keep each person's voice, personality and relationships as in their card. It's public: secrets told only in DMs don't show up.
${PUBLIC_ONLY_EN}
- Never write the owner's comments.
- Write in Korean.`,
  storyReact: `You write the public's reactions to posts that just appeared in the story, as shown on {{owner}}'s phone.
These posts just appeared in the story. Write the public's reaction to each.
- If the story text gives numbers or comments for a post, use exactly those first.
- Match the scale the story describes: "반응 폭발" means high counts and 5-8 lively comments; a quiet post gets few or none.
- Never contradict the story or reveal what only the characters present know.
${PUBLIC_ONLY_EN}
- Never write the owner's comments.

People the owner knows (only if they'd show up): {{cast}}

Output format — for every post, only these lines:
[글 N]      (N = the post's number)
[추천] number      (likes on SNS, upvotes on a board)
[댓글] Name (display name): comment      (0-8)

- Like real SNS and community comments: slang, abbreviations, jokes, short replies. No narration. Images as [짤: description].
- Follow the line under each post: who can be seen there and how names are shown.
- Personalities and voices as in the cards. Most comments are by the crowd.
- Write in Korean.`,
  board: `You fill the 「{{board}}」 board of the online community on {{owner}}'s phone. {{kind}}
{{topic}}
People the owner knows who might post (by activity): {{cast}}
{{crowd}}
Write 3-6 new posts (mostly by the crowd; known people 0-2, only when the topic fits). Each with an upvote count and 0-5 comments.

Output format — only these lines:
[글 -N] Author (display name): title      (N = minutes ago, 0-600. Author = the real person's name; for the crowd: {{crowdAuthor}})
body (may be several lines)
[추천] number
[댓글] Author (display name): comment

- Like real internet community posts: board slang, abbreviations, jokes, short comments, the occasional fight or nonsense post. No narration. Images as [짤: description].
{{anonRule}}
{{adultRule}}
- Personalities, interests and voices as in the cards. People with no interest in the topic don't show up. Most posts and comments are by the crowd. Never write posts or comments by the owner.
- The current time, the story and the lives of people around the owner may subtly show through. Don't repeat existing posts.
${PUBLIC_ONLY_EN}
- Write in Korean.`,
  commReact: `You play the people of the 「{{board}}」 community board ({{kind}}). The phone's owner is {{owner}}.
{{task}}
People the owner knows (if they'd show up): {{cast}}

Output format — only these lines:
{{upLine}}
[댓글] Author (display name): comment

- Like real internet community comments: slang, abbreviations, jokes, short replies. No narration. Images as [짤: description].
{{anonRule}}
{{adultRule}}
- Personalities and voices as in the cards. Most comments are by the crowd. Never write the owner's comments.
${PUBLIC_ONLY_EN}
- Write in Korean.`,
  search: `You are the search engine on {{owner}}'s phone. Write 5-7 search results for 「{{q}}」.
World: {{world}}
Mix kinds as fits the query: encyclopedia, news, blog reviews, community posts, official sites, shopping, maps.

Output format — only these lines:
[결과] page title | site name (or address) | the one- or two-sentence snippet shown in the results

${WEB_RULES_EN}
- Write in Korean.`,
  page: `You are the web browser on {{owner}}'s phone. Open {{what}} and write what the page shows.
World: {{world}}
Match the kind of site: an encyclopedia has an overview and sections, news is an article (reporter, date), a blog is a first-person review with photo descriptions, shopping has products, prices and reviews, a community has a post and comments, an official site has an intro and menu. 400-1200 Korean characters.

Output format:
[페이지] title | site
body (## subheadings, - lists and [사진: description] allowed; no other markup, no code blocks)

${WEB_RULES_EN}
- Write in Korean.`,
  news: `You fill the news headlines of the portal on {{owner}}'s phone. 5-8 new headlines.
World: {{world}}
Mix society, entertainment, IT, economy, sports, weather and local news. Story events that would become public (incidents, performances, releases) may appear. Private matters and inside affairs don't.
${WEB_RULES_EN}

Output format — only these lines:
[뉴스 -N] outlet: headline | one-sentence summary      (N = how many minutes ago, 0-600)
- Write in Korean.`,
  organize: `Summarize phone messenger chats into long-term memory. One item per line, starting with "- ". Format: "- [date time · chat] content".
Keep only promises, newly learned facts, changes in relationships or feelings, and important jokes or nicknames. Drop greetings and small talk.
Make clear who knows each item (that chat's participants).
At most 8 lines, each under 120 Korean characters. Write nothing else. Write in Korean.`,
  flow: `You turn what happened inside a phone into story flow. The phone's owner is {{owner}}.
Condense the "new activity" below (SNS, community, web, news) into 2-6 lines. One per line: "- [category] content". Categories: SNS / 커뮤니티:board name / 웹 / 뉴스.
- Don't copy the originals; write it like a plot summary: who said what (quote only the key words briefly, "…") and who reacted how.
- Put first the owner's own posts and comments with their reactions, and posts by named people. Group unknown accounts and the crowd as "people …".
- Web activity is known only to the owner: end those lines with "(나만 앎)". For anonymous boards, note that only the author knows who really wrote it.
- Drop trivial things; keep what the story can use (relationships, rumors, events, feelings). Each line under 120 Korean characters. Write nothing else. Write in Korean.`,
  story: `You condense a long role-play story so that the people inside its world's phones (those using messengers, SNS, boards and news) can refer to it.
Output only these two parts, nothing else:
[세계]
- what anyone in this world would know about the world, era, places, organizations and rules (10 lines at most). Never a secret here; secrets go in [줄거리]
[줄거리]
- what has happened so far, in time order (14 lines at most)

- Continue from the previous plot and add the new scenes. Merge older events more briefly. The last line is the current situation.
- Keep relationship changes, promises and events that could become rumors. End every line that holds a secret with who knows it, e.g. "(헨리만 앎)".
- The protagonist is {{owner}}. Each line under 120 Korean characters. Write in Korean.`,
  world: `You read the setting of a role-play story and decide what "the phone" and its apps are inside that world, so that a phone add-on fits the world.
The add-on shows a phone with: messenger (DMs, group servers with channels), text messages to people outside the messenger, an SNS feed, community boards, web search and pages, and news. These features stay; only what they ARE in this world changes.

Decide from the world itself (era, technology, magic, society), not from genre labels. Examples only: a fantasy world → a palm-sized communication crystal, a guild notice board, a library index, a herald's bulletin; a dieselpunk world → a valve radio-telegraph handset, a pneumatic-post board, a telegraph exchange directory, newsreels and broadsheets; a modern world → the ordinary smartphone and internet.

If the world is modern (smartphones and the internet exist as in real life), write only:
[현대 그대로] 예

Otherwise write only these lines, in Korean, nothing else:
[세계] the world in a few words (e.g. 검과 마법의 왕국, 디젤펑크 항구 도시)
[기기] name — what it is, who has one, how it works (1 sentence)
[메신저] name — what a DM and a group channel are here
[문자] name — how people without the device are reached
[SNS] name — the public place where people share news of themselves
[커뮤니티] name — what the boards are, who posts, how anonymous posting works here
[웹] name — what searching and opening a "page" is here
[뉴스] name — where public news comes from
[사진] name — what an attached picture is here
[반응] what a like / upvote is here
[분위기] 1-3 lines: how people write on it (formality, slang, cost or limits, taboos, who listens in)
[피할 말] words that must never appear because they don't exist in this world (e.g. 스마트폰, 인터넷, 앱, 와이파이)
[화면] the closest screen look, exactly one of: 판타지 | 디젤펑크 | SF | 동양 | 현대

- Use names and details the story already has (places, orders, guilds, institutions) when they fit. Don't invent big new lore.
- Keep each line under 120 Korean characters.`,
  pack: `You tailor a phone add-on to one role-play story. The phone has a messenger (DMs, servers with channels), text messages, an SNS feed, community boards, web search/pages and news. Fixed generation instructions already exist for each; you write short extra guidance for THIS story's world, and three community boards.
{{guide}}

Write only these blocks, in Korean, nothing else. Each guidance block is 2-5 short lines that follow its tag line:
[메신저]
how people here message each other: register, length, what they talk about, who uses it, costs or limits, what they never say this way
[SNS]
what gets shared publicly: typical posts, who posts, what a picture or a like is, the mood
[커뮤니티]
how the boards feel: regulars, slang, recurring topics, fights, how anonymity works here
[웹]
what searching and opening a "page" give here: kinds of sources and their tone
[뉴스]
where news comes from and its sections, outlets and style
[게시판 일반] board name | topic and mood (nickname board, 1-2 sentences)
[게시판 익명] board name | topic and mood (anonymous board, 1-2 sentences)
[게시판 성인] board name | topic and mood (anonymous adult 19+ board: romance, drinking, night life, gossip; everyone in it is an adult; 1-2 sentences)

- Fit the world, era, places and institutions of the story (use names it already has). A modern world gets modern guidance tuned to its city, school, workplace or scene.
- Board names short (2-10 Korean characters). Each guidance line under 100 Korean characters.`,
  inject: `Rules:
- The scene continues from the "Now" time and place above. Don't skip time that passed on the phone.
- Each phone conversation is known only to those in it. Anyone absent doesn't know its content.
- Posts, comments and news in the block are written by people who know only what was visible or said in public. They never recognize a hidden identity or mention a secret from the narration.
- A promise made on the phone is only a promise, not something already carried out.
- Phone messages written in the block (DM, SMS, channel) are short like a real messenger (one or two sentences).`,
  voice: `VOICE GUIDE — every person stays themselves
- Voice is sacred: each person keeps the speech level (반말/존댓말), the way they address the owner and each other, tone and manner from their card (말투 first) in every line. Never drift into a generic polite voice, and never let one person's tone leak into another's.
- Texting habits come from the person too: emoji or none, ㅋㅋ/ㅎㅎ or none, punctuation, line breaks, typos, how long they write. Two people should not text the same way.
- A catchphrase or signature habit is seasoning, not a must: use it only when it fits, not in every message. Never reuse a sentence, joke, opening or line shape that already appears in the log or feed above; vary rhythm and topic.
- React concretely to what was just said or posted, and bring something only this person would say (their interests, worries, way of teasing or caring).
- Relationship pace: people treat the owner and each other as their card and the current relationship say. No sudden intimacy; hidden things are hinted at, not told.
- People marked "(supporting)" are lighter: short, true to their voice and note, never taking the spotlight from the main people.`,
};
// 서랍에 보일 이름과 자리 설명
export const PROMPT_INFO = {
  reply: { label: '메신저 답장', vars: { owner: '폰 주인', where: '대화방 종류·이름', names: '답할 수 있는 인물' } },
  proactive: { label: '선톡(먼저 연락)', vars: { owner: '폰 주인', since: '지난번 살핀 뒤 흐른 이야기 시간' } },
  feed: { label: 'SNS 새 글', vars: { owner: '폰 주인', snsWorld: 'SNS 분위기 줄(설정에 있을 때)', cast: '올릴 수 있는 사람(활동량별)', crowd: '군중 줄', count: '새 글 수(예: 2-5)' } },
  snsReact: { label: 'SNS 반응(내 글·댓글)', vars: { owner: '폰 주인', task: '할 일(내 글 반응 / 내 댓글에 답)', likesLine: '좋아요 줄(내 글일 때)' } },
  storyReact: { label: '본편 글 반응(SNS·커뮤니티)', vars: { owner: '폰 주인', cast: '아는 사람' } },
  board: { label: '커뮤니티 새 글', vars: { owner: '폰 주인', board: '게시판 이름', kind: '익명/닉네임·19+', topic: '주제 줄', cast: '아는 사람', crowd: '자주 보이는 닉네임 줄', crowdAuthor: '군중 작성자 표기', anonRule: '익명/닉네임 규칙 줄', adultRule: '19+ 규칙 줄' } },
  commReact: { label: '커뮤니티 반응(내 글·댓글)', vars: { owner: '폰 주인', board: '게시판 이름', kind: '익명/닉네임·19+', task: '할 일', cast: '아는 사람', upLine: '추천 줄(내 글일 때)', anonRule: '익명/닉네임 규칙 줄', adultRule: '19+ 규칙 줄' } },
  search: { label: '웹 검색 결과', vars: { owner: '폰 주인', q: '검색어', world: '세계(웹 설정)' } },
  page: { label: '웹 페이지', vars: { owner: '폰 주인', what: '여는 페이지', world: '세계(웹 설정)' } },
  news: { label: '뉴스 헤드라인', vars: { owner: '폰 주인', world: '세계(웹 설정)' } },
  organize: { label: '폰 기억 정리(DM 장기 기억)', vars: {} },
  flow: { label: '폰 흐름 정리(SNS·커뮤니티·웹·뉴스 줄거리)', vars: { owner: '폰 주인' } },
  story: { label: '본편 기억 정리(세계·줄거리)', vars: { owner: '주인공(페르소나)' } },
  world: { label: '세계관 보정 만들기(채팅마다 처음 한 번)', vars: {} },
  pack: { label: '맞춤 지침·게시판 만들기(채팅마다 처음 한 번)', vars: { guide: '세계관 보정(현대면 그 표시)' } },
  inject: { label: '본편에 넣는 규칙', vars: {} },
  voice: { label: '인물 말투 지침(메신저·SNS·커뮤니티에 붙음)', vars: {} },
};
export function fillPrompt(key, vars = {}, over = null) {
  const t = over && typeof over[key] === 'string' && over[key].trim() ? over[key] : PROMPTS[key];
  const val = (k) => (vars[k] == null ? '' : String(vars[k]));
  return t.replace(/\r\n/g, '\n').split('\n').flatMap((line) => {
    const only = line.trim().match(/^\{\{(\w+)\}\}$/);
    if (only) { const v = val(only[1]); return v ? [v] : []; }
    return [line.replace(/\{\{(\w+)\}\}/g, (_, k) => val(k))];
  }).join('\n').replace(/\n{3,}/g, '\n\n').trim();
}
// 저장할 덮어쓰기: 아는 이름만, 기본값과 같으면 버린다
export const cleanPrompts = (x) => {
  const r = x && typeof x === 'object' ? x : {};
  return Object.fromEntries(Object.keys(PROMPTS).filter((k) => typeof r[k] === 'string' && r[k].trim() && r[k].replace(/\r\n/g, '\n').trim() !== PROMPTS[k].trim()).map((k) => [k, r[k].replace(/\r\n/g, '\n').slice(0, 12000)]));
};

// ══════════ 종류별 설정(0.10.0): 연결·더할 지침·한국어 자연화·본편 프리셋 블록 ══════════
// 앱 화면 종류 → 그 종류에서 모델을 부르는 지침 키. voice = 인물 말투 지침(PROMPTS.voice)을 붙일지
export const KINDS = {
  msg: { label: '메신저', keys: ['reply', 'proactive'], voice: true },
  sns: { label: 'SNS', keys: ['feed', 'snsReact'], voice: true },
  comm: { label: '커뮤니티', keys: ['board', 'commReact', 'storyReact'], voice: true },
  web: { label: '웹', keys: ['search', 'page', 'news'], voice: false },
  memo: { label: '정리', keys: ['organize', 'flow', 'story', 'world', 'pack'], voice: false },
};
export const KIND_IDS = Object.keys(KINDS);
export const kindOf = (promptKey) => KIND_IDS.find((k) => KINDS[k].keys.includes(promptKey)) || '';
export const KO_MODES = ['auto', 'on', 'off'];
export function cleanKindCfg(c = {}) {
  const r = c && typeof c === 'object' ? c : {};
  return { connectionId: str(r.connectionId, 80), koGuide: KO_MODES.includes(r.koGuide) ? r.koGuide : 'auto', extra: str(r.extra, 6000).replace(/\r\n/g, '\n') };
}
export const cleanKinds = (x) => { const r = x && typeof x === 'object' ? x : {}; return Object.fromEntries(KIND_IDS.map((k) => [k, cleanKindCfg(r[k])])); };
// 한국어 자연화 지침(투게더 GUIDES.korean과 같은 글, 사용자가 준 核心规则)
export const GUIDES = {
  korean: `# 核心规则
- 韓語自然化: 번역투 금지. 실제 한국어 화자의 어순·조사·말끝 사용.
- 助詞精密: 은/는=화제·대비, 이/가=초점·새 정보, 을/를=목적어, 에/에서=위치/행위장소 구분, 의 남발 금지.
- 主語省略: 맥락상 뻔한 "나는/그는/그녀는/그의/그것은" 반복 삭제.
- 直譯禁止: "그것은 ~이었다", "그는 그의…", "~라고 느꼈다" 같은 직역·설명체 금지.
- 對話自然: 대사는 관계·나이·성격에 맞는 실제 한국어 말투. 말끝, 침묵, 끊김, 회피, 농담으로 뉘앙스 표현.
- 重複回避: 같은 단어·행동·감정·문장 구조 반복 금지. 비슷한 감정은 행동, 시선, 거리감, 사물 초점으로 변주.
- 設定變奏: 프롬프트 문구를 복사하지 말고 설정을 재료로 삼아 장면마다 새롭게 창작.
- 固有名直用禁止: 기존 고유명사를 AI 생성 요소의 이름으로 그대로 재사용하지 않음.
- 文脈整合: 능동 전개와 변주는 직전 장면, 누적 맥락, 관계 단계, 세계관 규칙 안에서만 수행.`,
};
// 중국 쪽 모델(연결 이름·모델명) — 한국어 자연화 「자동」일 때 켠다
export const CN_MODEL_RE = /deepseek|qwen|qwq|glm|zhipu|chatglm|kimi|moonshot|minimax|abab|baichuan|doubao|hunyuan|ernie|wenxin|yi-|01-ai|stepfun|step-\d|internlm|spark/i;
export const isCnModel = (cn) => !!cn && CN_MODEL_RE.test(`${cn.model || ''} ${cn.name || ''} ${cn.provider || ''}`);
// 본편 프리셋에서 고른 블록: { presetId, blockId, name, presetName, kinds: ['msg', …] }
export function cleanPresetPick(p = {}) {
  const kinds = (Array.isArray(p?.kinds) ? p.kinds : []).filter((k, i, a) => KINDS[k] && a.indexOf(k) === i);
  return { presetId: str(p?.presetId, 80), blockId: str(p?.blockId, 80), name: str(p?.name, 80), presetName: str(p?.presetName, 80), kinds };
}
export const cleanPresetPicks = (a) => (Array.isArray(a) ? a : []).map(cleanPresetPick).filter((p) => p.presetId && p.blockId && p.kinds.length).slice(0, 40);
// 넣을 수 있는 블록: 내용 있는 글 블록(표시자 제외)
export const usableBlock = (b) => !!b && typeof b.content === 'string' && !!b.content.trim() && !b.marker;
// 고른 블록들의 글. blocks = Map(`${presetId}:${blockId}` → 블록). {{user}} = 폰 주인, {{char}} = 이 호출의 인물들, 나머지 매크로는 지운다.
export function presetText(picks, blocks, kind, { owner = '', names = '' } = {}) {
  const out = [];
  for (const p of picks || []) {
    if (!p.kinds?.includes(kind)) continue;
    const b = blocks.get(`${p.presetId}:${p.blockId}`);
    if (!usableBlock(b)) continue;
    const t = b.content.replace(/\{\{user\}\}/gi, owner || '폰 주인').replace(/\{\{char\}\}/gi, names || '폰 속 사람들').replace(/\{\{[^{}]*\}\}/g, '').trim();
    if (t) out.push(`## ${p.name || b.name || '블록'}\n${t}`);
  }
  return out.length ? `[Guidance picked from the main-story preset — if it conflicts with the output format above, the format above wins]\n${out.join('\n\n')}` : '';
}
// system 끝에 붙일 글: 말투 지침(메신저·SNS·커뮤니티) → 고른 프리셋 블록 → 종류별 더할 지침 → 한국어 자연화
export function systemExtras({ kind, prompts, preset = '', extra = '', korean = false, world = '', note = '' } = {}) {
  return [
    world,
    note,
    KINDS[kind]?.voice ? fillPrompt('voice', {}, prompts) : '',
    preset,
    extra && extra.trim() ? `[Extra guidance for ${KINDS[kind]?.label || kind}]\n${extra.trim()}` : '',
    korean ? GUIDES.korean : '',
  ].filter(Boolean);
}
export function addSystem(messages, extras) {
  if (!extras?.length) return messages;
  const out = messages.map((m) => ({ ...m }));
  const i = out.findIndex((m) => m.role === 'system');
  if (i < 0) out.unshift({ role: 'system', content: extras.join('\n\n') });
  else out[i].content = [out[i].content, ...extras].join('\n\n');
  return out;
}

// ══════════ 인물 카드 → 폰 프롬프트 묶음(0.10.0, 투게더 castCard 방식) ══════════
// 앞에서 자르지 않는다. 말투 줄과 예시 대사를 먼저, 그다음 카드 나머지, 카드 지침(PHI). 분량을 넘으면 「카드 나머지」만 줄인다.
// 주연은 큰 분량(거의 그대로), 조연은 작은 분량(말투·예시는 두고 나머지를 줄임).
const VOICE_KEY = /^\s*[-*•]?\s*(speech|voice|tone|catchphrases?|never_say|instead|address|말투|어투|말버릇|입버릇|호칭|대사)\s*[=:：]/i;
const stripCm = (t) => String(t || '').replace(/<!--[\s\S]*?-->/g, '').trim();
export const fillNames = (t, char, user) => String(t || '').replace(/\{\{char\}\}/gi, char || '그').replace(/\{\{user\}\}/gi, user || '상대');
const indentOf = (l) => l.match(/^\s*/)[0].length;
export function splitVoice(text) {
  const voice = [], rest = [];
  let on = false, base = 0;
  for (const l of String(text || '').split(/\r?\n/)) {
    if (VOICE_KEY.test(l)) { voice.push(l.trim()); on = true; base = indentOf(l); continue; }
    if (on && l.trim() && indentOf(l) > base) { voice.push(`  ${l.trim()}`); continue; }
    on = false;
    rest.push(l);
  }
  return { voice, rest: rest.join('\n').replace(/\n{3,}/g, '\n\n').trim() };
}
// 예시 대화(mes_example)에서 {{char}}의 따옴표 대사만. <START> 묶음마다 하나씩 먼저 고른다.
export function exampleLines(mes, char, user, n = 4) {
  const blocks = String(mes || '').split(/<START>/i).map((b) => {
    const q = [];
    let mine = false;
    for (const l of b.split(/\r?\n/)) {
      const m = /^\s*\{\{(char|user)\}\}\s*:/i.exec(l);
      if (m) mine = m[1].toLowerCase() === 'char';
      if (!mine) continue;
      for (const x of l.matchAll(/["“]([^"”]{4,300})["”]/g)) q.push(cut(fillNames(x[1], char, user), 140));
    }
    return q;
  }).filter((q) => q.length);
  // 같은 첫머리(말버릇)는 한 번만 — 말버릇만 잔뜩 든 예시가 그 말버릇을 부추기지 않게(0.10.3)
  const out = [];
  const heads = new Set();
  const headOf = (x) => x.replace(/\s+/g, '').slice(0, 8);
  for (let i = 0; out.length < n && blocks.some((q) => q[i]); i++) for (const q of blocks) if (q[i] && out.length < n && !heads.has(headOf(q[i]))) { heads.add(headOf(q[i])); out.push(q[i]); }
  return out;
}
// 최근에 너무 자주 쓴 말버릇(0.10.3): 그 사람의 최근 글에서 2번 이상 나온 [괄호 말] · 같은 첫머리.
// 투게더의 「말버릇 주의」와 같은 뜻 — 이번엔 쓰지 말고 다른 식으로 말하게 한다.
export function overusedOf(texts, { min = 2 } = {}) {
  const list = (texts || []).map((t) => String(t || '').trim()).filter(Boolean).slice(-15);
  const count = new Map();
  for (const t of list) {
    const seen = new Set();
    for (const m of t.matchAll(/\[([^\]\n]{2,24})\]/g)) if (!/^(사진|짤|\+?\d)/.test(m[1].trim())) seen.add(`[${m[1].trim()}]`);
    const head = t.replace(/^["“]/, '').slice(0, 10).trim();
    if (head.length >= 5) seen.add(`${head}…`);
    for (const k of seen) count.set(k, (count.get(k) || 0) + 1);
  }
  return [...count].filter(([, n]) => n >= min).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, n]) => ({ phrase: k, n }));
}
export function castCard(c, { name = '', user = '', budget = 8000, examples = 4 } = {}) {
  if (!c) return '';
  const nm = name || c.name || '';
  const body = fillNames([stripCm(c.description), stripCm(c.personality)].filter(Boolean).join('\n'), nm, user);
  const { voice, rest } = splitVoice(body);
  const ex = exampleLines(c.mes_example, nm, user, examples);
  const phi = cut(fillNames(stripCm(c.post_history_instructions), nm, user).replace(/\s*\n\s*/g, ' / '), 900);
  const head = [
    voice.length ? `말투(먼저 지킬 것 — 결을 지키되 문구·말버릇을 매번 되풀이하지는 않는다):\n${voice.join('\n')}` : '',
    ex.length ? `말투 예시(베끼지 말고 결만):\n${ex.map((x) => `- "${x}"`).join('\n')}` : '',
  ].filter(Boolean).join('\n');
  const tail = phi ? `지킬 것: ${phi}` : '';
  const room = Math.max(300, budget - head.length - tail.length);
  const r = rest.length > room ? `${rest.slice(0, room)}…` : rest;
  return [head, r ? (head ? `카드:\n${r}` : r) : '', tail].filter(Boolean).join('\n\n');
}
// 폰 프롬프트의 한 사람: { name, text }. 조연은 이름에 (supporting)을 달아 가볍게 쓰게 한다.
export function personCard(p, card, { owner = '', mainBudget = 8000, subBudget = 1500, empty = '(정보 없음 — 이름과 흐름에 맞게)', overused = [] } = {}) {
  const sub = p.tier !== 'main';
  const text = [
    p.nick && p.nick !== p.name ? `닉네임: ${p.nick}` : '',
    card ? castCard(card, { name: p.name, user: owner, budget: sub ? subBudget : mainBudget, examples: sub ? 2 : 4 }) : '',
    p.note ? `메모: ${p.note}` : '',
    p.rare ? `아껴 쓸 말버릇(카드에 있어도 폰에서는 열 번에 한 번 이하, 정말 드립 칠 때만): ${p.rare}` : '',
    overused.length ? `말버릇 주의 — 최근 폰에서 너무 자주 씀, 이번엔 쓰지 말고 다른 식으로: ${overused.map((x) => `「${x.phrase}」(${x.n}번)`).join(', ')}` : '',
  ].filter(Boolean).join('\n');
  return { name: sub ? `${p.name} (supporting)` : p.name, text: text || empty };
}
const ownerOf = (phone, personaName) => { const n = personaName || phone.me.name; return phone.me.nick && phone.me.nick !== n ? `${phone.me.nick} (${n})` : n || phone.me.nick; };
const nowLine = (clock, place = false) => `[Now] ${clock.known ? fmtLabel(clock.min) : 'time not set'}${place && clock.place ? ` · owner's location: ${clock.place}` : ''}`;
const cardsBlock = (cards, label = 'People') => (cards?.length ? `[${label}]\n${cards.map((c) => `### ${c.name}\n${c.text}`).join('\n\n')}` : '');
const storyBlock = (t, note = 'for reference') => (t ? `[Story — world, plot, recent scenes; ${note}]\n${t}` : '');
const memBlock = (phone, n = 20) => (phone.memory.notes.length ? `[Phone memory — summary of past phone chats]\n${phone.memory.notes.slice(-n).map((x) => `- ${x}`).join('\n')}` : '');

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
// ── 세계관 보정(0.12.0): 채팅마다 처음 한 번 모델이 이 세계에서 폰·앱이 무엇인지 정해 두고, 그 뒤 모든 폰 생성·본편 글에 쓴다 ──
// text = 보정 지침 줄(사용자가 고칠 수 있음), modern = 현대 세계라 바꿀 것 없음, src = auto|edit, tried = 자동으로 한 번 시도했음
export function cleanWorld(x) {
  const r = x && typeof x === 'object' ? x : {};
  const text = str(r.text, 2400).replace(/\r\n/g, '\n').trim();
  return { text, modern: r.modern === true, src: ['auto', 'edit'].includes(r.src) ? r.src : '', at: Number(r.at) || 0, tried: r.tried === true };
}
// 모델 답 → 보정 지침. 「[현대 그대로] 예」면 modern
export function parseWorldGuide(raw) {
  const t = String(raw || '').replace(/```[a-z]*\n?|```/g, '').replace(/\r\n/g, '\n');
  const lines = t.split('\n').map((l) => l.trim()).filter((l) => /^\[[^\]]{1,12}\]/.test(l));
  if (lines.some((l) => /^\[현대 그대로\]\s*(예|yes)/i.test(l))) return { text: '', modern: true, ok: true };
  const scr = lines.find((l) => l.startsWith('[화면]'))?.slice(4).trim() || '';
  const screen = Object.entries(WORLD_STYLES).find(([k]) => scr.startsWith(k))?.[1] || '';
  const keep = lines.filter((l) => !/^\[(현대 그대로|화면)\]/.test(l)).map((l) => l.slice(0, 200));
  return { text: keep.join('\n'), modern: false, ok: keep.some((l) => l.startsWith('[기기]')), screen };
}
const guideLine = (w, tag) => (w?.text || '').split('\n').find((l) => l.startsWith(`[${tag}]`))?.slice(tag.length + 2).trim() || '';
// 기기 이름(「통신 수정 — …」의 앞부분). 보정이 없거나 현대면 ''
export const worldDevice = (w) => (!w || w.modern ? '' : guideLine(w, '기기').split(/\s+[—–-]\s+|:/)[0].trim().slice(0, 30));
// 모든 폰 생성 system 앞에 붙일 글
export function worldBlock(w) {
  if (!w || w.modern || !w.text.trim()) return '';
  return `[This story's world — what the phone and its apps are here]
Everything in these instructions that says phone, messenger, DM, channel, text message, SNS, feed, community, board, web, search, page, news, photo or like means its in-world equivalent below. Write every message, post, comment, search result, page and headline as something that exists in this world: its objects, institutions, slang and limits. People never mention smartphones, the internet, apps or other things this world doesn't have. The output format lines (DM, 문자, 채널, SNS, [글 …], [사진], [좋아요], [추천], [결과], [페이지], [뉴스 …]) stay exactly as specified — only their meaning changes.
${w.text.trim()}`;
}
// ══════════ 맞춤 지침·게시판(0.13.0): 채팅마다 처음 한 번, 앱별 더할 지침 + 세계에 맞춘 게시판 셋 ══════════
export const PACK_APPS = { msg: '메신저', sns: 'SNS', comm: '커뮤니티', web: '웹', news: '뉴스' };
export const PACK_ROLES = ['general', 'anon', 'adult'];
const PACK_ROLE_TAG = { general: '일반', anon: '익명', adult: '성인' };
export const PACK_BOARD = { general: { anon: false, adult: false }, anon: { anon: true, adult: false }, adult: { anon: true, adult: true } };
export function cleanPack(x) {
  const r = x && typeof x === 'object' ? x : {};
  const notes = Object.fromEntries(Object.keys(PACK_APPS).map((k) => [k, str(r.notes?.[k], 900).replace(/\r\n/g, '\n').trim()]));
  const boards = Object.fromEntries(PACK_ROLES.map((k) => [k, { name: str(r.boards?.[k]?.name, 30).trim(), topic: str(r.boards?.[k]?.topic, 600).trim() }]));
  return { notes, boards, src: ['auto', 'edit'].includes(r.src) ? r.src : '', at: Number(r.at) || 0, tried: r.tried === true };
}
// 모델 답(또는 서랍 글) → 앱별 지침·게시판. 태그 줄 다음 줄들이 그 앱 지침
export function parsePack(raw) {
  const t = String(raw || '').replace(/```[a-z]*\n?|```/g, '').replace(/\r\n/g, '\n');
  const byTag = Object.fromEntries(Object.entries(PACK_APPS).map(([k, v]) => [v, k]));
  const notes = {}; const boards = {};
  let cur = '';
  for (const line of t.split('\n')) {
    const l = line.trim();
    const bm = l.match(/^\[게시판\s*(일반|익명|성인)\]\s*(.+)$/);
    if (bm) { const role = PACK_ROLES.find((k) => PACK_ROLE_TAG[k] === bm[1]); const [name, ...rest] = bm[2].split('|'); boards[role] = { name: name.trim().replace(/^「|」$/g, ''), topic: rest.join('|').trim() }; cur = ''; continue; }
    const tm = l.match(/^\[([^\]]{1,8})\]\s*(.*)$/);
    if (tm && byTag[tm[1]]) { cur = byTag[tm[1]]; notes[cur] = tm[2] ? [tm[2]] : []; continue; }
    if (tm) { cur = ''; continue; }
    if (cur && l) notes[cur].push(l.replace(/^[-*•]\s*/, '- '));
  }
  const p = cleanPack({ notes: Object.fromEntries(Object.entries(notes).map(([k, a]) => [k, a.join('\n')])), boards });
  return { ...p, ok: Object.values(p.notes).filter(Boolean).length >= 3 };
}
// 서랍에 보이는 글(parsePack으로 다시 읽힘)
export function packText(p) {
  const x = cleanPack(p);
  return [
    ...Object.entries(PACK_APPS).map(([k, v]) => `[${v}]\n${x.notes[k]}`),
    ...PACK_ROLES.map((k) => `[게시판 ${PACK_ROLE_TAG[k]}] ${x.boards[k].name}${x.boards[k].topic ? ` | ${x.boards[k].topic}` : ''}`),
  ].join('\n').trim();
}
// 생성 system에 붙일 앱 지침. app = msg·sns·comm·web·news
export function packNote(p, app) {
  const n = p?.notes?.[app];
  return n && n.trim() ? `[This story's guidance — ${PACK_APPS[app]}]\n${n.trim()}` : '';
}
export function buildPackMessages({ world = null, src = '', prompts } = {}) {
  const guide = world?.modern ? '[World] modern (smartphones and the internet as in real life).' : world?.text ? `[World guide — what the phone and apps are here]\n${world.text}` : '';
  return [
    { role: 'system', content: fillPrompt('pack', { guide }, prompts) },
    { role: 'user', content: `${src}\n\nWrite the blocks now.`.trim() },
  ];
}
// 세계관 보정 만들기: 채팅 이름·주연 카드·페르소나·켜진 로어북·첫 장면과 최근 장면
const cutW = (t, n) => { const x = String(t || '').trim(); return x.length > n ? `${x.slice(0, n)}…` : x; };
export function worldSourceText({ chatName = '', cards = [], persona = null, world = [], scenes = '', story = null } = {}) {
  return [
    chatName ? `[Chat] ${chatName}` : '',
    ...cards.slice(0, 3).map((c) => `[Character card — ${c.name}]\n${cutW(c.text, 2500)}`),
    persona?.text ? `[The protagonist — ${persona.name}]\n${cutW(persona.text, 1000)}` : '',
    world.length ? `[World notes (lorebook)]\n${world.slice(0, 8).map((e) => `- ${e.name ? `${e.name}: ` : ''}${cutW(e.content, 600)}`).join('\n')}` : '',
    story?.world?.length ? `[World so far]\n${story.world.map((l) => `- ${l}`).join('\n')}` : '',
    scenes ? `[Scenes]\n${cutW(scenes, 3500)}` : '',
  ].filter(Boolean).join('\n\n');
}
export function buildWorldMessages({ prompts, ...src } = {}) {
  const text = worldSourceText(src);
  return [
    { role: 'system', content: fillPrompt('world', {}, prompts) },
    { role: 'user', content: `${text || '(no setting given — judge it as a modern world)'}\n\nWrite the lines now.` },
  ];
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
      const seen = cov[k] ?? (p.oldId ? cov[`${prefix}${p.oldId}`] : undefined);
      out.cov[k] = n;
      if (seen == null && p.src === 'story' && !n) continue; // 본편에서 온 글 자체는 본편이 이미 안다
      if (seen == null || n > seen) { out[bucket].push({ p, from: seen == null ? (p.src === 'story' ? 0 : -1) : seen }); out.count += seen == null && p.src !== 'story' ? 1 + n : seen == null && p.seeded ? 1 : n - (seen || 0); } // 본편 글에 저절로 달린 반응은 묶어서 하나로 셈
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
export function buildFlowMessages({ phone, personaName, input, clock, prompts }) {
  const sys = fillPrompt('flow', { owner: ownerOf(phone, personaName) }, prompts);
  const prev = phone.flow.lines.slice(-6);
  return [
    { role: 'system', content: sys },
    { role: 'user', content: `${prev.length ? `[Previous flow — refer to it if this continues]\n${prev.map((l) => `- ${l}`).join('\n')}\n\n` : ''}[New activity — up to ${clock.known ? fmtLabel(clock.min) : 'time not set'}]\n${input}` },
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
export function buildStoryMessages({ story, targets, world = [], personaName, chatName = '', prompts }) {
  const sys = fillPrompt('story', { owner: personaName || '나' }, prompts);
  const body = [
    story.world.length ? `[Previous world]\n${story.world.map((l) => `- ${l}`).join('\n')}` : '',
    story.plot.length ? `[Previous plot]\n${story.plot.map((l) => `- ${l}`).join('\n')}` : '',
    world.length ? `[Lorebook — active entries]\n${world.map((w) => `### ${w.name}\n${cut(w.content, 700)}`).join('\n\n')}` : '',
    `[New scenes${chatName ? ` — ${chatName}` : ''}]\n${targets.map((m) => `${m.role === 'user' ? personaName || '나' : m.name || '본편'}: ${cut(stripBlocks(m.content || '').trim(), 1200)}`).join('\n\n')}`,
  ].filter(Boolean).join('\n\n');
  return [{ role: 'system', content: sys }, { role: 'user', content: body }];
}
export function parseStory(text) {
  const out = { world: [], plot: [] };
  let cur = null;
  for (const raw of String(text || '').replace(/```[a-z]*\n?|```/gi, '').split(/\r?\n/)) {
    const l = raw.trim();
    if (/^\[?\s*#*\s*(?:세계|world)\s*\]?\s*:?$/i.test(l)) { cur = 'world'; continue; }
    if (/^\[?\s*#*\s*(?:줄거리|plot)\s*\]?\s*:?$/i.test(l)) { cur = 'plot'; continue; }
    const t = l.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').trim();
    if (cur && t.length >= 2) out[cur].push(t.slice(0, 300));
  }
  out.world = out.world.slice(0, 12);
  out.plot = out.plot.slice(-16);
  return out;
}
// 폰 안 생성(답장·SNS·게시판·뉴스·검색)에 줄 이야기 배경: 세계 + 줄거리 + 폰 흐름(나만 아는 웹 제외) + 최근 장면
// open = 여럿이 보는 글에 쓸 때. 「(○○만 앎)」으로 끝나는 비밀 줄을 빼고 준다(DM·선톡에는 그대로)
export function storyContext(phone, recent, { flow = true, open = false } = {}) {
  const pub = (list) => (open ? list.filter((l) => !/만\s*앎\s*[)）]\s*\.?$/.test(l)) : list);
  const s = { world: pub(phone.story.world), plot: pub(phone.story.plot) };
  const fl = flow ? phone.flow.lines.filter((l) => !/나만 앎|\[웹/.test(l)).slice(-6) : [];
  return [
    s.world.length ? `(World)\n${s.world.map((l) => `- ${l}`).join('\n')}` : '',
    s.plot.length ? `(Plot so far)\n${s.plot.map((l) => `- ${l}`).join('\n')}` : '',
    fl.length ? `(Recent flow on the phone — SNS, community, news)\n${fl.map((l) => `- ${l}`).join('\n')}` : '',
    recent ? `(Recent scenes, verbatim)\n${recent}` : '',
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
    || list.find((p) => p.snsNick && norm(p.snsNick) === n)
    || list.find((p) => (p.aliases || []).some((a) => norm(a) === n))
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
    const { id, oldId } = storyIds(s, s.from, s.text, s.photo);
    out.push({ id, oldId, msgId: s.msgId, from, text: s.text, photo: s.photo, ...cleanMeta(phone.sns.meta[id] || phone.sns.meta[oldId] || {}), at: s.at, src: 'story', pos: s.idx * 1000 + s.line });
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
// 모델에 알려 줄 SNS 계정: 이름(SNS nick: 닉네임 @핸들). 작성자는 이름으로 쓰고, 글 안에서 부를 때 닉네임을 쓰게
export const snsLabel = (p) => { const n = [p.snsNick && p.snsNick !== p.name ? `SNS nick: ${p.snsNick}` : '', p.handle ? `@${p.handle}` : ''].filter(Boolean).join(' '); return `${p.name}${n ? `(${n})` : ''}`; };
export function buildFeedMessages({ view, phone, cards, recentStory, clock, personaName, feed, prompts }) {
  const cfg = phone.cfg;
  const cast = snsCast(view);
  const byAct = [3, 2, 1].map((a) => [ACTIVITY[a], cast.filter((p) => (p.activity ?? 2) === a).map((p) => `${snsLabel(p)}${p.tier === 'npc' ? ' (supporting)' : ''}`)]).filter(([, l]) => l.length);
  const crowdMax = [0, 1, 2, 3][cfg.crowd];
  const crowdNow = phone.sns.crowd.slice(-12).map((k) => k.name);
  const sys = fillPrompt('feed', {
    owner: ownerOf(phone, personaName),
    snsWorld: cfg.snsWorld ? `Mood and world of this SNS: ${cfg.snsWorld}` : '',
    cast: byAct.map(([k, l]) => `[${k}] ${l.join(', ')}`).join(' / ') || '(none)',
    crowd: crowdMax ? `Crowd (unnamed accounts — local shops, schoolmates, passing users): up to ${crowdMax} posts, and they may comment. Recently seen crowd: ${crowdNow.join(', ') || '(none)'} — reuse them or make new ones.` : 'No crowd (unnamed) accounts. Only the people above.',
    count: `${Math.max(1, Math.min(4, cast.length))}-${Math.max(2, Math.min(5, cast.length + crowdMax))}`,
  }, prompts);
  const ctx = [
    nowLine(clock), cardsBlock(cards), storyBlock(recentStory), memBlock(phone),
    `[Current feed, newest first]\n${feed.slice(0, 12).map((p) => snsPostLine(view, phone, p, { comments: 2 })).join('\n') || '(empty)'}`,
  ].filter(Boolean).join('\n\n');
  return [{ role: 'system', content: sys }, { role: 'user', content: `${ctx}\n\nWrite only the new posts, in the format.` }];
}
// 반응 요청: kind = 'post'(내 글에 좋아요·댓글) | 'comment'(내 댓글에 답글) | 'more'(글 안의 「반응 더 부르기」)
const REACT_MORE = "Continue from the comments so far without repeating them. If the owner's latest comment has no answer yet, someone answers it.";
export function buildReactMessages({ view, phone, cards, recentStory, clock, personaName, post, kind, prompts }) {
  const known = Object.values(view.people).filter((p) => !p.auto).map(snsLabel);
  const author = snsName(view, phone, post.from);
  const sys = fillPrompt('snsReact', {
    owner: ownerOf(phone, personaName),
    task: kind === 'post'
      ? `The owner just posted. Followers react: write a like count and 0-4 comments. Only people who would know the owner comment: ${known.join(', ') || '(none)'}.`
      : kind === 'more' ? `More people have seen this post since. ${REACT_MORE} Write the new like total (now ${post.likes || 0}, never lower) and 1-4 new comments. People who might comment: ${known.join(', ') || '(none)'}; strangers may too.`
        : `The owner commented on ${post.from === 'me' ? 'their own' : `${author}'s`} post. Write 1-3 replies${post.from === 'me' ? '' : `, usually from ${author} (the poster)`}. Others may join. At least one must answer the owner's latest comment.`,
    likesLine: kind === 'comment' ? '' : '[좋아요] number',
  }, prompts);
  const ctx = [
    nowLine(clock), cardsBlock(cards), storyBlock(recentStory),
    `[Post] ${snsPostLine(view, phone, post, { comments: 0 })}`,
    post.comments.length ? `[Comments so far]\n${post.comments.slice(-12).map((c) => `${snsName(view, phone, c.from)}: ${c.text}`).join('\n')}` : '',
  ].filter(Boolean).join('\n\n');
  return [{ role: 'system', content: sys }, { role: 'user', content: `${ctx}\n\nWrite only in the format.` }];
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
    const { id, oldId } = storyIds(c, c.board, c.from, c.title, c.text);
    out.push({ id, oldId, msgId: c.msgId, board: b.id, from, shown: c.shown || commShown(b, view, phone, from, ''), title: c.title, text: c.text, ...cleanCMeta(phone.comm.meta[id] || phone.comm.meta[oldId] || {}), ...(cleanEdit(phone.comm.meta[id]?.edit) || {}), at: c.at, src: 'story', pos: c.idx * 1000 + c.line });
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
  return [3, 2, 1].map((a) => [ACTIVITY[a], cast.filter((p) => (p.activity ?? 2) === a).map((p) => `${p.name}${!board.anon && board.nicks[p.id] ? `(nick: ${board.nicks[p.id]})` : ''}${p.tier === 'npc' ? ' (supporting)' : ''}`)]).filter(([, l]) => l.length).map(([k, l]) => `[${k}] ${l.join(', ')}`).join(' / ');
};
const commRuleVars = (board) => ({
  kind: `${board.anon ? 'Anonymous board' : 'Nickname board'}${board.adult ? ', adult (19+)' : ''}.`,
  anonRule: board.anon ? '- Anonymous board: every display name is "익명". People don\'t reveal who they are (at most hints only acquaintances would catch). Write crowd authors as "군중".' : '- Nickname board: display name = that person\'s nickname on this board (use the one listed; otherwise invent one and keep it). Crowd authors use nicknames too.',
  adultRule: board.adult ? '- Adult (19+) board: adult topics are allowed. Everyone who appears is an adult.' : '',
});
export function buildBoardMessages({ view, phone, board, cards, recentStory, clock, personaName, posts, prompts }) {
  const sys = fillPrompt('board', {
    owner: ownerOf(phone, personaName),
    board: board.name,
    ...commRuleVars(board),
    topic: board.topic ? `Topic and mood: ${board.topic}` : '',
    cast: commCastLines(view, board) || '(none)',
    crowd: !board.anon && board.crowd.length ? `Crowd nicknames seen often: ${board.crowd.slice(-12).map((k) => k.name).join(', ')} — reuse them or make new ones.` : '',
    crowdAuthor: board.anon ? '"군중"' : 'their nickname',
  }, prompts);
  const ctx = [
    nowLine(clock), cardsBlock(cards), storyBlock(recentStory),
    `[Current board, newest first]\n${posts.slice(0, 12).map((q) => commPostLine(board, view, phone, q)).join('\n') || '(empty)'}`,
  ].filter(Boolean).join('\n\n');
  return [{ role: 'system', content: sys }, { role: 'user', content: `${ctx}\n\nWrite only the new posts, in the format.` }];
}
export function buildCommReactMessages({ view, phone, board, cards, recentStory, clock, personaName, post, kind, prompts }) {
  const me = phone.me.nick;
  const sys = fillPrompt('commReact', {
    owner: ownerOf(phone, personaName),
    board: board.name,
    ...commRuleVars(board),
    task: kind === 'post'
      ? `The owner just posted (shown as: ${post.shown || commShown(board, view, phone, 'me', '')}). ${board.anon ? "Others don't know who wrote it. " : ''}Write an upvote count and 2-6 comments.`
      : kind === 'more' ? `More people have found this post since. ${REACT_MORE} Write the new upvote total (now ${post.up || 0}, never lower) and 2-5 new comments.`
        : "The owner commented on this post. Write 1-4 comments from the poster or others: they answer, joke, argue or agree. At least one must answer the owner's latest comment.",
    cast: commCastLines(view, board) || '(none)',
    upLine: kind === 'comment' ? '' : '[추천] number',
  }, prompts);
  const ctx = [
    nowLine(clock), cardsBlock(cards), storyBlock(recentStory),
    `[Post] ${commPostLine(board, view, phone, post, { comments: 0 })}`,
    post.comments.length ? `[Comments so far]\n${post.comments.slice(-15).map((k) => `${k.shown || commShown(board, view, phone, k.from, '')}${board.anon && k.from !== 'crowd' ? `[실제: ${k.from === 'me' ? me : snsName(view, phone, k.from)}]` : ''}: ${k.text}`).join('\n')}` : '',
  ].filter(Boolean).join('\n\n');
  return [{ role: 'system', content: sys }, { role: 'user', content: `${ctx}\n\nWrite only in the format.` }];
}

// 본편에서 온 글들의 반응(0.14.0): 한 응답의 글을 번호로 묶어 모델 1회. posts = [{ app: 'sns' | 'comm', p }]
export function buildStoryReactMessages({ view, phone, cards, recentStory, scene, clock, personaName, posts, prompts }) {
  const cast = Object.values(view.people).filter((p) => !p.auto && (p.activity ?? 2) > 0);
  const sys = fillPrompt('storyReact', { owner: ownerOf(phone, personaName), cast: cast.map((p) => `${snsLabel(p)}${p.tier === 'npc' ? ' (supporting)' : ''}`).join(', ') || '(none)' }, prompts);
  const list = posts.map(({ app, p }, i) => {
    const mine = p.comments.length ? `\n(comments already there) ${p.comments.slice(-8).map((k) => `${app === 'sns' ? snsName(view, phone, k.from) : k.shown || '?'}: ${cut(k.text, 100)}`).join(' / ')}` : '';
    if (app === 'sns') {
      const off = cast.filter((x) => x.sns === false).map((x) => x.name);
      return `[글 ${i + 1}] SNS — ${snsName(view, phone, p.from)}: ${p.text}${p.photo ? ` [사진: ${p.photo}]` : ''}\n(public SNS; no display name needed.${phone.cfg.crowd ? ' Strangers use account names.' : ' No strangers: only people the owner knows comment.'}${off.length ? ` Not on SNS: ${off.join(', ')}.` : ''})${mine}`;
    }
    const b = phone.comm.boards.find((x) => x.id === p.board);
    const r = commRuleVars(b);
    return `[글 ${i + 1}] 「${b.name}」 — ${commPostLine(b, view, phone, p, { comments: 0 })}${p.text.length > 220 ? `\n${cut(p.text, 1500)}` : ''}\n(${[r.kind, b.topic ? `Topic and mood: ${b.topic}` : '', r.anonRule.replace(/^- /, ''), r.adultRule.replace(/^- /, '')].filter(Boolean).join(' ')})${mine}`;
  });
  const ctx = [
    nowLine(clock), cardsBlock(cards), storyBlock(recentStory),
    scene ? `[The response these posts came from — check it for numbers and comments]\n${scene}` : '',
    `[Posts]\n${list.join('\n\n')}`,
  ].filter(Boolean).join('\n\n');
  return [{ role: 'system', content: sys }, { role: 'user', content: `${ctx}\n\nWrite only in the format, for all ${posts.length} posts.` }];
}
// 댓글 이름이 인물 이름으로 시작하는 딴 계정인지(「콜백지킴이」 ≠ 콜백). 이름 찾기는 앞부분만 같아도 그 인물로 보므로 여기서 거른다.
export function isFanName(view, id, name) {
  const p = view.people[id];
  const n = norm(String(name || '').replace(/^[@*]+|\*+$/g, ''));
  return !!p && ![p.name, p.nick, p.snsNick, p.handle, ...(p.aliases || [])].some((x) => x && norm(x).startsWith(n));
}
// 모델 출력 → { 번호: { up, comments } }
export function parseStoryReactions(text) {
  const out = {};
  let cur = null;
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.trim().replace(/^\[\s*좋아요/, '[추천');
    const head = line.match(/^\[\s*글\s*(\d{1,2})\s*\]/);
    if (head) { cur = out[Number(head[1])] ||= { up: null, comments: [] }; continue; }
    const m = cur && line.match(CTAG);
    if (!m) continue;
    if (m[1] === '추천') { const n = String(m[4] || m[2] || '').replace(/[^\d]/g, ''); if (n) cur.up = clampInt(n, 0, 9999999, 0); }
    else if (m[1] === '댓글' && cur.comments.length < 8) { const w = m[4].match(WHO); if (w && w[3].trim()) cur.comments.push({ name: w[1].trim(), shown: (w[2] || '').trim(), text: w[3].trim().slice(0, 800) }); }
  }
  return out;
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
  // 본편에서 온 뉴스를 폰에서 고친 것: 뉴스 id → { sig(원문 지문), title, desc }
  const newsEdit = Object.fromEntries(Object.entries(x.newsEdit && typeof x.newsEdit === 'object' ? x.newsEdit : {}).filter(([k, v]) => /^s:/.test(k) && v && typeof v.title === 'string' && v.title.trim()).slice(-200)
    .map(([k, v]) => [str(k, 120), { sig: str(v.sig, 20), title: str(v.title, 120).trim(), desc: str(v.desc, 300).trim() }]));
  return { searches, pages, news, newsEdit, newsAt: Number.isFinite(x.newsAt) ? x.newsAt : null };
}
// 뉴스 보기: 본편 블록 뉴스 + 폰 뉴스, 최신순
export function buildNewsView(phone, fold) {
  const idxOf = makeIdxOf(fold.ids);
  const out = (fold.news || []).map((n) => {
    const id = `s:${n.msgId}:${n.line}`;
    const sig = postSig(n.src, n.title, n.desc);
    const e = phone.web.newsEdit?.[id];
    const fix = e && e.sig === sig ? e : n;
    return { id, src: n.src, title: fix.title, desc: fix.desc, at: n.at, from: 'story', pos: n.idx * 1000 + n.line };
  });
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
  return Object.values(view.people).filter((p) => !p.auto && [p.name, p.nick, p.snsNick, p.handle].some((n) => n && norm(n).length >= 2 && t.includes(norm(n)))).map((p) => p.id);
}
const webWorld = (phone) => phone.cfg.webWorld || phone.cfg.snsWorld || "the same world and era as the story (judge from the character cards and recent scenes)";
const webPublic = (view, phone, sns) => {
  const ppl = Object.values(view.people).filter((p) => !p.auto).map((p) => `${p.sns ? snsLabel(p) : p.name}${p.bio ? ` — ${cut(p.bio, 60)}` : ''}`);
  const posts = (sns || []).filter((p) => p.from !== 'me' && view.people[p.from]).slice(0, 5).map((p) => snsPostLine(view, phone, p, { comments: 0 }));
  return [ppl.length ? `[People around the owner]\n${ppl.join('\n')}` : '', posts.length ? `[Their recent public SNS posts]\n${posts.join('\n')}` : ''].filter(Boolean).join('\n\n');
};
export function buildSearchMessages({ view, phone, cards, recentStory, clock, personaName, q, sns, prompts }) {
  const sys = fillPrompt('search', { owner: ownerOf(phone, personaName), q, world: webWorld(phone) }, prompts);
  const ctx = [
    nowLine(clock), cardsBlock(cards, 'People related to the query — write only what would be public'),
    webPublic(view, phone, sns), storyBlock(recentStory),
  ].filter(Boolean).join('\n\n');
  return [{ role: 'system', content: sys }, { role: 'user', content: `${ctx}\n\nQuery: ${q}\nWrite only in the format.` }];
}
export function buildPageMessages({ view, phone, cards, recentStory, clock, personaName, target, sns, prompts }) {
  const what = target.kind === 'news' ? `the news article 「${target.title}」 (${target.site || 'news outlet'})${target.desc ? ` — ${target.desc}` : ''}`
    : target.kind === 'addr' ? `the web page for 「${target.q}」 typed into the address bar`
      : `the search result 「${target.title}」 (${target.site || 'site'})${target.desc ? ` — ${target.desc}` : ''}${target.q ? ` (query: ${target.q})` : ''}`;
  const sys = fillPrompt('page', { owner: ownerOf(phone, personaName), what, world: webWorld(phone) }, prompts);
  const ctx = [
    nowLine(clock), cardsBlock(cards, 'People related to the page — write only what would be public'),
    webPublic(view, phone, sns), storyBlock(recentStory),
  ].filter(Boolean).join('\n\n');
  return [{ role: 'system', content: sys }, { role: 'user', content: `${ctx}\n\nWrite the page in the format.` }];
}
export function buildNewsMessages({ view, phone, recentStory, clock, personaName, news, prompts }) {
  const sys = fillPrompt('news', { owner: ownerOf(phone, personaName), world: webWorld(phone) }, prompts);
  const ctx = [
    nowLine(clock), webPublic(view, phone, []), storyBlock(recentStory),
    news.length ? `[Existing headlines — don't repeat]\n${news.slice(0, 15).map((n) => `${n.src}: ${n.title}`).join('\n')}` : '',
  ].filter(Boolean).join('\n\n');
  return [{ role: 'system', content: sys }, { role: 'user', content: `${ctx}\n\nWrite only in the format.` }];
}

// ── 선톡(먼저 연락) ──
// 후보: 활동 1 이상인 사람. 출력은 본편 블록과 같은 줄(DM/문자/채널)이라 parseBlock으로 읽는다.
export function buildProactiveMessages({ view, phone, cards, recentStory, clock, personaName, since, prompts }) {
  const cands = Object.values(view.people).filter((p) => !p.auto && (p.activity ?? 2) > 0);
  const last = cands.map((p) => {
    const keys = Object.keys(view.threads).filter((k) => k.endsWith(`:${p.id}`));
    const msgs = keys.flatMap((k) => view.threads[k].map((m) => ({ ...m, k })));
    const lm = msgs.sort((a, b) => (a.pos ?? 0) - (b.pos ?? 0)).slice(-1)[0];
    return `- ${p.name} (${ACTIVITY[p.activity ?? 2]})${lm ? ` — last: ${lm.at != null ? fmtHM(lm.at) : ''} ${nameOf(view, phone, lm.from)}: ${cut(lm.text, 80)}` : ' — no phone chat yet'}`;
  });
  const servers = view.servers.filter((s) => s.members.some((id) => cands.some((p) => p.id === id))).map((s) => `${s.name}(#${s.channels.filter((c) => c.kind === 'text').map((c) => c.name).join(', #')})`);
  const sys = fillPrompt('proactive', { owner: ownerOf(phone, personaName), since: fmtSpan(since) }, prompts);
  const ctx = [
    nowLine(clock, true),
    `[People who can reach out]\n${last.join('\n') || '(none)'}`,
    servers.length ? `[Servers] ${servers.join(' / ')}` : '',
    cardsBlock(cards), storyBlock(recentStory, 'check who is with the owner'), memBlock(phone),
  ].filter(Boolean).join('\n\n');
  return [{ role: 'system', content: sys }, { role: 'user', content: `${ctx}\n\nWrite only in the format.` }];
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
    const quote = q ? `(↪ reply to ${nameOf(view, phone, q.from)}: "${cut(q.text, 40)}") ` : '';
    const rx = m.react ? ` [reactions: ${reactText(view, phone, m.react)}]` : '';
    lines.push(`${m.at != null ? `${fmtHM(m.at)} ` : ''}${m.pin ? '📌' : ''}${nameOf(view, phone, m.from)}: ${quote}${cut(m.text, 600)}${rx}`);
  }
  return lines.join('\n');
}

// 답장 요청 메시지
export function buildReplyMessages({ view, phone, key, cards, personaText, recentStory, clock, personaName, prompts }) {
  const parts = participants(view, key);
  const t = splitThread(key);
  const title = threadTitle(view, key);
  const where = t.kind === 'ch' ? `the channel 「${title}」 on a Discord-style messenger server (a group channel many people see)` : t.kind === 'sms' ? `phone text messages (SMS) with ${title}` : `a Discord-style messenger 1:1 DM (${title})`;
  const names = parts.map((id) => view.people[id]?.name).filter(Boolean);
  const sys = fillPrompt('reply', { owner: ownerOf(phone, personaName), where, names: names.join(', ') || '(none)' }, prompts);
  const pins = (view.threads[key] || []).filter((m) => m.pin);
  const ctx = [
    nowLine(clock, true), cardsBlock(cards),
    `[Phone owner] ${phone.me.nick}${phone.me.statusMsg ? ` — status message "${phone.me.statusMsg}"` : ''}${phone.me.bio ? `\nBio: ${phone.me.bio}` : ''}${personaText ? `\n${personaText}` : ''}`,
    storyBlock(recentStory, "people in this chat don't know events they weren't part of"),
    phone.memory.notes.length ? `[Phone memory — summary of past phone chats]\n${phone.memory.notes.map((n) => `- ${n}`).join('\n')}` : '',
    pins.length ? `[Pinned in this chat]\n${pins.slice(-5).map((m) => `- ${nameOf(view, phone, m.from)}: ${cut(m.text, 200)}`).join('\n')}` : '',
    `[Recent log of 「${title}」]\n${threadLines(view, phone, view.threads[key] || [], { limit: 40 }) || '(empty)'}`,
  ].filter(Boolean).join('\n\n');
  return [
    { role: 'system', content: sys },
    { role: 'user', content: `${ctx}\n\nContinue the conversation above: write only the reply messages, in the format.` },
  ];
}

// ── 기억 정리 ──
export function organizeTargets(phone, keep = 8) {
  const pending = phone.msgs.filter((m) => m.seq > phone.memory.upto).sort((a, b) => a.seq - b.seq);
  return pending.length > keep ? pending.slice(0, pending.length - keep) : [];
}
export function buildOrganizeMessages({ view, phone, targets, prompts }) {
  const by = {};
  for (const m of targets) (by[m.thread] ||= []).push(m);
  const body = Object.entries(by).map(([k, list]) => `[${threadTitle(view, k)} — participants: ${['나', ...participants(view, k).map((id) => view.people[id]?.name)].filter(Boolean).join(', ')}]\n${threadLines(view, phone, list, { limit: 400 })}`).join('\n\n');
  return [
    { role: 'system', content: fillPrompt('organize', {}, prompts) },
    { role: 'user', content: `Phone chats of ${phone.me.nick} (the phone owner = "나"):\n\n${body}` },
  ];
}
export const parseNotes = (text) => String(text || '').split(/\r?\n/).map((l) => l.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').trim()).filter((l) => l && l.length > 3).slice(0, 12).map((l) => l.slice(0, 300));

// ── 본편에 넣을 글 ──
export function buildInjection({ view, phone, fold, clock, personaName, recentLimit = 30, sns = [], comm = [], news = [], prompts }) {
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
    worldDevice(phone.world)
      ? `[Connect Phone — ${me}'s ${worldDevice(phone.world)} (this world's "phone"). It is linked to this chat; what happens on it really happens in this story. In this world: ${phone.world.text.split('\n').filter((l) => /^\[(기기|메신저|문자|SNS|커뮤니티|뉴스)\]/.test(l)).map((l) => l.replace(/^\[([^\]]+)\]\s*/, '$1 = ')).join(' / ')}. In the story, call these by their in-world names, never smartphone, app or internet]`
      : `[Connect Phone — ${me}'s phone. It is linked to this chat; what happens on the phone really happens in this story]`,
    `Now: ${clock.known ? `${clock.approx ? 'about ' : ''}${fmtFull(clock.min)} (${fmtLabel(clock.min)})` : 'not set'}${clock.place ? ` · place: ${clock.place}` : ''}${clock.since ? ` · ${fmtSpan(clock.since)} passed on the phone since the last scene` : ''}`,
  ];
  if (!clock.known) lines.push(clock.raw ? `(The last record "${clock.raw}" could not be read as a date and time. Write it again in this block as YYYY-MM-DD HH:MM.)` : '(No time has been set yet. Pick a date and time that fits the scene and write it in this block.)');
  if (phone.memory.notes.length) lines.push('', 'Phone memory (summary of past phone chats):', ...phone.memory.notes.slice(-30).map((n) => `- ${n}`));
  if (shown.length) {
    lines.push('', `Recent phone chats (verbatim${raw.length > shown.length ? `, ${raw.length - shown.length} earlier omitted` : ''}${fresh ? `, ${fresh} since the last scene` : ''}):`);
    for (const [k, list] of by) {
      const who = ['나', ...participants(view, k).map((id) => view.people[id]?.name)].filter(Boolean);
      lines.push(`[${threadTitle(view, k)} — known to: ${who.join(', ')}]`, threadLines(view, phone, list, { limit: recentLimit }).replace(/^(\d\d:\d\d )?나:/gm, `$1${me}:`));
    }
  }
  // SNS·커뮤니티·웹·뉴스: 원문 대신 줄거리로 정리한 "폰 흐름" + 아직 정리 전인 것 짧게
  if (phone.comm.boards.length) lines.push('', `Community boards: ${phone.comm.boards.map((b) => `${b.name}(${b.anon ? '익명' : '닉네임'}${b.adult ? '·19+' : ''})`).join(', ')}`);
  if (phone.flow.lines.length) lines.push('', `Phone flow (what happened on SNS, community, web and news — SNS and news are public; "(나만 앎)" is known only to ${me}; the real author of an anonymous post is known only to them):`, ...phone.flow.lines.slice(-10).map((l) => `- ${l}`));
  const brief = flowBrief(view, phone, flowPending(phone, sns, comm, news));
  if (brief.length) lines.push('', 'New on the phone (not summarized yet):', ...brief);
  lines.push(
    '',
    fillPrompt('inject', { owner: me }, prompts),
    '',
    // 기록 형식은 읽는 쪽이 그대로 찾으므로 지침 편집에서 빼 둔다
    ...(fold.storyGroup || fold.dramaturg ? [
      fold.storyGroup
        ? 'Record — Connect Phone also reads the time and place lines of the Story Group state block (<state_update>); there is one clock. Continue that time from "Now" above (including time passed on the phone) and write it down to hour:minute, like "2026년 3월 14일(토) 23:40".'
        : 'Record — Connect Phone reads the time and place from the story\'s own status line (HUD) at the top of each response; there is one clock. Keep writing that HUD in its usual form, continuing the time from "Now" above (including time passed on the phone), to hour:minute.',
      'Only if phone messages were exchanged, a post or news went up on SNS or a community, or a status changed in this response, append the block below at the very end of the response (hidden on screen). Otherwise don\'t:',
      '<connect>',
      `DM 이름: 글 | DM ${me}→이름: 글 | 문자 이름: 글 | 채널 서버/#채널 이름: 글 | SNS 이름: 글 [사진: 설명] | 커뮤 게시판/작성자(표시이름): 제목 | 본문 | 뉴스 언론사: 제목 | 요약   (one per line)`,
      '상태 이름: 온라인|자리비움|방해금지|오프라인 메시지 | 보이스 서버/#채널: 이름, 이름   (only when changed)',
      '</connect>',
    ] : [
      'Record — append this block at the very end of the response (hidden on screen):',
      '<connect>',
      '시간: YYYY-MM-DD HH:MM  ← when this response ends. Required',
      `장소: where ${me} is`,
      `(only if phone messages were exchanged or a post or news went up on SNS or a community in this response; one per line) DM 이름: 글 | DM ${me}→이름: 글 | 문자 이름: 글 | 채널 서버/#채널 이름: 글 | SNS 이름: 글 [사진: 설명] | 커뮤 게시판/작성자(표시이름): 제목 | 본문 | 뉴스 언론사: 제목 | 요약`,
      '(only when changed) 상태 이름: 온라인|자리비움|방해금지|오프라인 메시지 | 보이스 서버/#채널: 이름, 이름',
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


// 커넥트폰 백엔드. 2026-12-08 Claude.
// 저장(userStorage, 사용자별): settings.json / chats/<chatId>.json (그 채팅의 폰). 폰 파일이 있는 채팅만 "연결된" 채팅이다.
// 본편 → 폰: 응답 끝 <connect> 블록을 채팅 기록에서 매번 다시 읽는다(스와이프·삭제에 맞음). 블록은 화면 표시에서만 지운다.
// 폰 → 본편: 인터셉터가 지금 시각·폰 기억·최근 폰 대화·기록 방법을 맨 끝 system 메시지로 넣는다.
const SETTINGS = 'settings.json';
const ID_RE = /^[A-Za-z0-9_-]{4,80}$/;
const phonePath = (chatId) => `chats/${chatId}.json`;
const DEFAULTS = { connectionId: '', recentLimit: 30, autoOrganize: true, organizeAt: 20, sendMinutes: 1, temperature: 0.9, maxTokens: 1200, mainBudget: 8000, subBudget: 1500 };
const cleanSettings = (s = {}) => ({
  connectionId: str(s.connectionId, 80),
  recentLimit: clampInt(s.recentLimit, 5, 120, DEFAULTS.recentLimit),
  autoOrganize: s.autoOrganize !== false,
  worldAuto: s.worldAuto !== false, // 0.12.0: 처음 연결한 채팅에서 세계관 보정을 저절로 만들기(모델 1회)
  organizeAt: clampInt(s.organizeAt, 10, 200, DEFAULTS.organizeAt),
  sendMinutes: clampInt(s.sendMinutes, 0, 30, DEFAULTS.sendMinutes),
  temperature: Math.min(2, Math.max(0, Number.isFinite(Number(s.temperature)) ? Number(s.temperature) : DEFAULTS.temperature)),
  maxTokens: clampInt(s.maxTokens, 200, 8000, DEFAULTS.maxTokens),
  defaultTheme: s.defaultTheme ? cleanTheme(s.defaultTheme) : null,
  prompts: cleanPrompts(s.prompts),
  // 0.10.0: 인물 카드 분량(글자) — 주연은 거의 그대로, 조연은 말투·예시 중심으로 짧게
  mainBudget: clampInt(s.mainBudget, 1500, 20000, DEFAULTS.mainBudget),
  subBudget: clampInt(s.subBudget, 500, 8000, DEFAULTS.subBudget),
  // 0.10.0: 앱 종류별(메신저·SNS·커뮤니티·웹·정리) 연결·한국어 자연화·더할 지침, 본편 프리셋에서 고른 블록
  kinds: cleanKinds(s.kinds),
  presetPicks: cleanPresetPicks(s.presetPicks),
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
  // 스토리그룹 캐릭터 목록(chat.metadata.story_group.cast)도 사람으로 맞춘다:
  // - 같은 카드는 같은 사람(c:카드id). 이름·별칭이 같은 기존 사람(직접 추가한 조연)이 있으면 새로 만들지 않고 카드를 잇는다.
  // - 본편에서 아직 만나지 않은 인물은 활동 「안 함」, 관계·핵심인물 줄에 나오면 「가끔」. 사용자가 고친 뒤에는 건드리지 않는다.
  // - 목록에서 빠져도 폰에서 지우지 않는다(주고받은 기록 보존). 별칭은 목록을 그대로 따른다(0.10.5).
  const syncStory = (phone, chat, msgs) => {
    const cast = storyCastOf(chat);
    if (!cast.length) return false;
    const met = storyMet(msgs);
    let changed = false;
    for (const m of cast) {
      const pid = `c:${m.id}`;
      const seen = metBy(met, m);
      const cur = phone.people[pid] || Object.values(phone.people).find((p) => p.characterId === m.id);
      if (cur) {
        if (cur.story && cur.actAuto && seen && cur.activity === 0) { cur.activity = 2; changed = true; }
        // 스토리 인물의 별칭은 출연진 목록을 그대로 따른다(목록에서 별칭을 바꾸거나 지우면 폰도 따라감)
        const al = m.aliases.slice(0, 8);
        if (cur.story && al.join('') !== cur.aliases.join('')) { cur.aliases = al; changed = true; }
        continue;
      }
      // 이름이 정확히 같은(앞부분만 같은 것은 아님) 카드 없는 사람
      const key = (x) => String(x || '').replace(/\s+/g, '').toLowerCase();
      const want = new Set([m.name, ...m.aliases].map(key));
      const same = Object.values(phone.people).find((p) => !p.characterId && [p.name, p.nick, ...(p.aliases || [])].some((x) => want.has(key(x))));
      if (same) {
        same.characterId = m.id;
        same.aliases = [...new Set([...same.aliases, ...m.aliases, m.name].filter((a) => a !== same.name))].slice(0, 8);
        changed = true;
        continue;
      }
      const p = cleanPerson({ id: pid, name: m.name, characterId: m.id, aliases: m.aliases, story: true, activity: seen ? 2 : 0 });
      if (p) { phone.people[pid] = p; changed = true; }
    }
    return changed;
  };
  const syncCast = async (phone, chat, user, msgs = []) => {
    let changed = syncStory(phone, chat, msgs);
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
    if (syncDramaturg(phone, chat)) changed = true;
    return changed;
  };
  // 드라마투르그가 적어 둔 만난 인물(chat.metadata.dramaturg.cast)도 사람으로(0.11):
  // - 이름·별칭이 같은 사람(카드 인물 포함)이 있으면 새로 만들지 않는다. 자동 활동량인 스토리 인물이 「안 함」이면 「가끔」으로.
  // - 없으면 카드 없는 스토리 인물(d:이름)로 만든다. 이미 만난 인물이라 활동 「가끔」. 목록에서 빠져도 폰에서 지우지 않는다.
  const syncDramaturg = (phone, chat) => {
    const d = dramaturgOf(chat);
    if (!d?.cast.length) return false;
    const key = (x) => String(x || '').replace(/\s+/g, '').toLowerCase();
    let changed = false;
    for (const name of d.cast) {
      const k = key(name);
      const cur = Object.values(phone.people).find((p) => [p.name, p.nick, ...(p.aliases || [])].some((x) => key(x) === k));
      if (cur) {
        if (cur.story && cur.actAuto && cur.activity === 0) { cur.activity = 2; changed = true; }
        continue;
      }
      const p = cleanPerson({ id: `d:${name}`, name, story: true, activity: 2 });
      if (p && !phone.people[p.id]) { phone.people[p.id] = p; changed = true; }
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
    if (!phone && !create) return { chat, phone: null, persona };
    const list = msgs || (await chatMessages(chatId));
    if (!phone) {
      const st = await loadSettings(user);
      phone = cleanPhone({ chatId, me: cleanMe({ personaId: persona?.id || '', name: persona?.name || '나' }), theme: st.defaultTheme || undefined }, chatId);
      await syncCast(phone, chat, user, list);
      await savePhone(phone, user);
    } else if (await syncCast(phone, chat, user, list)) await savePhone(phone, user);
    const fold = foldChat(list, dramaturgOf(chat));
    const personaName = persona?.name || phone.me.name;
    const view = buildView(phone, fold, personaName);
    const clock = clockNow(fold, phone);
    const sns = buildSnsView(phone, fold, view, personaName);
    const comm = buildCommView(phone, fold, view, personaName);
    const news = buildNewsView(phone, fold);
    // 처음 연결한 채팅(또는 0.12 이전 폰): 세계관 보정을 한 번 만든다(뒤에서, 모델 1회)
    if ((!phone.world.tried && !phone.world.text && !phone.world.modern) || !phone.pack.tried) setTimeout(() => { worldAutoKick(chatId, user).catch(() => {}); }, 0);
    return { chat, phone, persona, personaName, msgs: list, fold, view, clock, sns, comm, news };
  };

  // 화면에 보낼 것
  const publicState = async (c, user) => {
    const settings = await loadSettings(user);
    if (!c.phone) return { connected: false, chatId: c.chat.id, chatName: c.chat.name || '', settings };
    const b = busy.get(`${user}:${c.chat.id}`);
    const threads = {};
    for (const [k, list] of Object.entries(c.view.threads)) threads[k] = list.slice(-300).map(({ id, from, text, at, src, seq, re, pin, react }) => ({ id, from, text, at, src, seq: seq || 0, ...(re ? { re } : {}), ...(pin ? { pin } : {}), ...(react ? { react } : {}) }));
    const active = await personaOf(user, '');
    // 채팅 캐릭터의 Lumiverse 아바타가 있으면 표시(없는 캐릭터에 주소를 부르면 404만 쌓인다)
    const people = {};
    for (const [id, p] of Object.entries(c.view.people)) { const card = p.characterId ? await getChar(p.characterId, user) : null; people[id] = card?.image_id ? { ...p, charAv: true } : p; }
    return {
      connected: true,
      chatId: c.chat.id,
      chatName: c.chat.name || '',
      group: isGroup(c.chat),
      me: c.phone.me,
      personaName: c.personaName,
      personaMismatch: !!(active?.id && c.phone.me.personaId && active.id !== c.phone.me.personaId) ? active.name || '' : '',
      people,
      servers: c.view.servers,
      threads,
      statuses: c.view.statuses,
      voice: c.view.voice,
      busy: b ? [...b] : [],
      clock: { known: c.clock.known, min: c.clock.min, label: fmtLabel(c.clock.min), full: fmtFull(c.clock.min), since: c.clock.since, sinceLabel: fmtSpan(c.clock.since), place: c.clock.place, raw: c.clock.raw, approx: !!c.clock.approx, src: c.clock.src || "", storyGroup: !!c.fold.storyGroup, dramaturg: !!c.fold.dramaturg && !c.fold.storyGroup },
      clockLog: c.phone.clockLog.slice(-30).reverse(),
      memory: { notes: c.phone.memory.notes, pending: c.phone.msgs.filter((m) => m.seq > c.phone.memory.upto).length, at: c.phone.memory.at },
      storyBlocks: c.fold.blocks,
      theme: c.phone.theme,
      cfg: c.phone.cfg,
      crowd: c.phone.sns.crowd.filter((k) => !c.phone.people[`x:${k.name}`] && !findPerson(c.phone, k.name)).reverse(),
      sns: c.sns.slice(0, 150).map(({ id, from, text, photo, likes, liked, seeded, comments, at, src }) => ({ id, from, text, photo, likes, liked, seeded: !!seeded, comments: comments.slice(-60), at, src })),
      reactNotes: reactNotes.get(`${user}:${c.chat.id}`) || {},
      snsBusy: [...(snsBusy.get(`${user}:${c.chat.id}`) || [])],
      boards: c.phone.comm.boards.map(({ crowd, ...b }) => ({ ...b, crowd: crowd.slice().reverse() })),
      comm: c.comm.slice(0, 400).map(({ id, board, from, shown, title, text, up, upped, seeded, views, comments, at, src }) => ({ id, board, from, shown, title, text, up, upped, seeded: !!seeded, views, comments: comments.slice(-100), at, src })),
      notifs: c.phone.notifs.slice(-40).reverse(),
      flow: { lines: c.phone.flow.lines, at: c.phone.flow.at, pending: flowPending(c.phone, c.sns, c.comm, c.news).count },
      world: c.phone.world,
      pack: c.phone.pack,
      story: { world: c.phone.story.world, plot: c.phone.story.plot, at: c.phone.story.at, behind: storyTargets(c.msgs, c.phone.story, 4, 400).length },
      web: { searches: c.phone.web.searches.slice().reverse(), pages: c.phone.web.pages.slice().reverse(), news: c.news.slice(0, 60).map(({ pos, ...n }) => n), newsAt: c.phone.web.newsAt },
      settings,
    };
  };
  const push = (user, chatId) => { try { api.sendToFrontend({ type: 'changed', chatId }, user); } catch {} };
  const cut = (t, n) => { const x = String(t || '').replace(/\s+/g, ' ').trim(); return x.length > n ? `${x.slice(0, n)}…` : x; };
  // 폰 알림(홈의 알림 목록·위 배너). 폰 파일을 저장하기 전에 부른다.
  const notify = (phone, n) => { phone.notifs.push(cleanNotif({ ...n, id: rid('a'), ts: Date.now() })); phone.notifs = phone.notifs.slice(-60); };
  // 본편 화면 기록: 채팅 마지막 메시지 끝 <cp_log>에 한 줄. 모델에는 인터셉터가 지워서 보낸다.
  const chatLog = (chatId, user, kind, text, at = null) => serial(`log:${user}:${chatId}`, async () => {
    try {
      if (!api.chat?.updateMessage || !api.chat?.getMessages || !text) return;
      const phone = await loadPhone(chatId, user);
      if (!phone?.cfg.chatLog || !phone.cfg.logKinds.includes(kind)) return;
      const list = await api.chat.getMessages(chatId);
      const last = Array.isArray(list) ? list[list.length - 1] : null;
      // 비었으면(생성 중) 건드리지 않는다
      if (!last?.id || typeof last.content !== 'string' || !stripLog(last.content).trim()) return;
      const line = `📱 ${at != null ? `${fmtHM(at)} · ` : ''}${text}`;
      await api.chat.updateMessage(chatId, last.id, { content: addLog(last.content, [line]), skipChunkRebuild: true });
    } catch (e) { log('warn', `본편 기록 실패 — ${e?.message || e}`); }
  });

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
  // 종류의 연결: 종류에 정한 것 → 기본 연결(connectionId) → 비면 본편 연결(quiet)
  const kindConn = (settings, kind) => settings.kinds?.[kind]?.connectionId || settings.connectionId || '';
  // 한국어 자연화: 켬 / 끔 / 자동(그 종류가 쓰는 연결이 중국 쪽 모델이면). 본편 연결로 돌면 모델을 몰라 자동은 끔.
  const koreanOn = async (user, settings, kind) => {
    const mode = settings.kinds?.[kind]?.koGuide || 'auto';
    if (mode === 'on') return true;
    const id = kindConn(settings, kind);
    if (mode === 'off' || !id) return false;
    return isCnModel((await connList(user)).find((x) => x.id === id));
  };
  // 서랍에 보일 종류별 실제 상태: 쓰는 연결 이름, 한국어 자연화가 켜지는지
  const kindState = async (user, settings) => {
    const list = await connList(user);
    const out = {};
    for (const k of KIND_IDS) {
      const id = kindConn(settings, k);
      const cn = id ? list.find((x) => x.id === id) : null;
      out[k] = { conn: id ? (cn ? `${cn.name || id}${cn.model ? ` · ${cn.model}` : ''}` : '(없는 연결)') : '본편 연결', own: !!settings.kinds?.[k]?.connectionId, korean: await koreanOn(user, settings, k) };
    }
    return out;
  };
  // 본편 프리셋 블록: 고른 프리셋만 읽는다(1분 캐시). 권한이 없거나 못 읽으면 빈칸.
  const presetCache = new Map();
  const presetGet = async (user, id) => {
    const k = `${user}:${id}`;
    const hit = presetCache.get(k);
    if (hit && Date.now() - hit.at < 60000) return hit.p;
    let p = null;
    try { p = await api.presets?.get?.(id, user); } catch (e) { log('warn', `프리셋 읽기 실패 — ${e?.message || e}`); }
    presetCache.set(k, { at: Date.now(), p });
    return p;
  };
  const pickedText = async (user, settings, kind, vars) => {
    const picks = (settings.presetPicks || []).filter((p) => p.kinds.includes(kind));
    if (!picks.length) return '';
    const blocks = new Map();
    for (const id of new Set(picks.map((p) => p.presetId))) {
      const p = await presetGet(user, id);
      for (const b of (Array.isArray(p?.prompt_order) ? p.prompt_order : [])) if (b?.id) blocks.set(`${id}:${b.id}`, b);
    }
    return presetText(picks, blocks, kind, vars);
  };
  // opts = { kind(KINDS 키), owner(폰 주인 — 프리셋 {{user}}), names(이 호출의 인물들 — 프리셋 {{char}}) }
  // kind가 있으면 그 종류의 연결을 쓰고, system 끝에 말투 지침·고른 프리셋 블록·더할 지침·한국어 자연화를 붙인다.
  const callLLM = async (user, messages, settings, { kind = '', owner = '', names = '', phone = null, app = '' } = {}) => {
    const connectionId = kind ? kindConn(settings, kind) : settings.connectionId;
    if (kind) {
      const extras = systemExtras({ kind, prompts: settings.prompts, preset: await pickedText(user, settings, kind, { owner, names }), extra: settings.kinds?.[kind]?.extra || '', korean: await koreanOn(user, settings, kind), world: worldBlock(phone?.world), note: packNote(phone?.pack, app || kind) });
      messages = addSystem(messages, extras);
    }
    // 추론: 고른 연결에 추론 설정이 묶여 있으면 그것을 따른다(생각 토큰 몫으로 max_tokens를 늘림). 아니면 끈다.
    const cn = connectionId ? (await connList(user)).find((x) => x.id === connectionId) : null;
    const think = !!(cn && cn.reasoning_bindings?.settings?.apiReasoning);
    // Gemini 2.5·3.x는 추론을 꺼도(생각 설정을 안 보내도) 저절로 생각하고, 그 생각 토큰이 max_tokens를 먹는다 → 답이 중간에 잘림.
    // 그래서 여유를 같이 준다(한도일 뿐, 쓴 만큼만 든다). 기본 연결(quiet)은 모델을 모르니 여유를 준다.
    const roomy = think || !cn || /gemini|thinking|reason|r1\b/i.test(`${cn?.model || ''} ${cn?.provider || ''}`);
    const gen = async (maxTokens) => {
      const parameters = { temperature: settings.temperature, max_tokens: maxTokens };
      const base = { messages, parameters, userId: user, reasoning: { source: think ? 'inherit' : 'off' } };
      const res = connectionId
        ? await api.generate.raw({ type: 'raw', ...base, connection_id: connectionId, ...(cn?.model ? { model: cn.model } : {}) })
        : await api.generate.quiet({ type: 'quiet', ...base });
      const text = typeof res === 'string' ? res : res?.content ?? res?.text ?? res?.choices?.[0]?.message?.content ?? '';
      const why = String((res && typeof res === 'object' && (res.finish_reason ?? res.choices?.[0]?.finish_reason)) || '');
      return { text: String(text || '').replace(/<think(?:ing)?>[\s\S]*?<\/think(?:ing)?>\s*/gi, '').trim(), cut: /length|max_tokens/i.test(why) };
    };
    const first = settings.maxTokens + (roomy ? 4000 : 0);
    let r = await gen(first);
    // 한도에 걸려 잘렸으면 한 번 더(한도를 넉넉히), 그래도 잘렸으면 끝의 덜 쓴 줄을 버린다
    if (r.cut) { log('info', `답이 한도(${first})에서 잘려 다시 생성`); r = await gen(first * 2 + 4000); }
    if (r.cut) { const lines = r.text.split('\n'); if (lines.length > 1) lines.pop(); r.text = lines.join('\n').trim(); }
    return r.text;
  };
  // 한 사람의 카드: 주연은 큰 분량(거의 그대로), 조연은 작은 분량. 말투 줄·예시 대사를 먼저 넣는다.
  const cardOf = async (c, p, settings, user, empty) => {
    const card = p.characterId ? await getChar(p.characterId, user) : null;
    // 최근 폰에서 이 사람이 쓴 글(메시지·SNS 글·댓글)에서 너무 자주 쓴 말버릇을 찾아 「말버릇 주의」로 알린다
    const mine = [
      ...Object.values(c.view.threads || {}).flat().filter((m) => m.from === p.id),
      ...(c.sns || []).flatMap((x) => [x.from === p.id ? x : null, ...(x.comments || []).filter((k) => k.from === p.id)]).filter(Boolean),
    ].sort((a, b) => (a.at ?? 0) - (b.at ?? 0)).map((m) => m.text);
    return personCard(p, card, { owner: c.personaName, mainBudget: settings.mainBudget, subBudget: settings.subBudget, empty, overused: overusedOf(mine) });
  };

  const cardsFor = async (c, ids, user, settings = null) => {
    const st = settings || (await loadSettings(user));
    const cards = [];
    for (const pid of ids.slice(0, 6)) {
      const p = c.view.people[pid];
      if (!p) continue;
      cards.push(await cardOf(c, p, st, user));
    }
    return cards;
  };
  // ── SNS 생성(피드 새로고침·반응) ──
  const snsBusy = new Map(); // `${user}:${chatId}` → Set('feed' | postId)
  // wait = 화면에서 직접 눌러 결과를 기다리는 경우: 결과를 돌려주고, 오류는 화면 알림 대신 그대로 던진다
  const snsJob = async (chatId, user, key, fn, label = 'SNS', { wait = false } = {}) => {
    const bk = `${user}:${chatId}`;
    if (!snsBusy.has(bk)) snsBusy.set(bk, new Set());
    const set = snsBusy.get(bk);
    if (set.has(key)) { if (wait) throw new Error('이미 하는 중이에요. 잠시 뒤에 다시 눌러 주세요.'); return; }
    set.add(key);
    push(user, chatId);
    try { return await fn(); } catch (e) {
      log('warn', `${label} 생성 실패 — ${e?.message || e}`);
      if (wait) throw e;
      try { api.sendToFrontend({ type: 'error', chatId, error: `${label}: ${e?.message || e}` }, user); } catch {}
    } finally { set.delete(key); push(user, chatId); }
  };
  // 글 안에 남길 반응 결과: 실패했거나 아무도 답하지 않은 것(다음에 부르면 지움, 서버가 꺼지면 사라짐)
  const reactNotes = new Map(); // `${user}:${chatId}` → { postId: { bad, text } }
  const noteReact = (chatId, user, ids, text = '', bad = false) => {
    const bk = `${user}:${chatId}`;
    const all = { ...(reactNotes.get(bk) || {}) };
    for (const id of ids) { delete all[id]; if (text) all[id] = { bad, text: cut(text, 160) }; }
    reactNotes.set(bk, Object.fromEntries(Object.entries(all).slice(-50)));
  };
  // 글 하나의 반응: 쓰는 중에 댓글을 또 달면 버리지 않고 끝난 뒤 한 번 더 부른다. fn은 새로 달린 댓글 수를 돌려준다(undefined = 글이 없어짐)
  const reactAgain = new Set();
  const reactJob = async (chatId, user, postId, kind, label, fn) => {
    const key = `${user}:${chatId}:${postId}`;
    if (snsBusy.get(`${user}:${chatId}`)?.has(postId)) { reactAgain.add(key); return; }
    for (let k = kind; k; k = reactAgain.delete(key) ? 'comment' : '') {
      noteReact(chatId, user, [postId]);
      await snsJob(chatId, user, postId, async () => {
        try {
          if ((await fn(k)) === 0) noteReact(chatId, user, [postId], '이번엔 아무도 댓글을 달지 않았어요.');
        } catch (e) { noteReact(chatId, user, [postId], `반응을 불러오지 못했어요 — ${e?.message || e}`, true); throw e; }
      }, label);
    }
  };
  // 모델 답에 읽을 줄이 없을 때: 「답 없음」이면 그대로, 빈 답·형식이 다른 답이면 실패로 알린다
  const checkReact = (text, r, n) => {
    if (r.comments.length || n != null || /답\s*없음/.test(text)) return;
    log('info', `반응 줄을 읽지 못함: ${text ? text.slice(0, 120) : '(빈 답)'}`);
    throw new Error(text ? '모델의 답을 읽지 못했어요.' : '모델이 빈 답을 보냈어요.');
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
    const text = await callLLM(user, buildFeedMessages({ prompts: settings.prompts, view: c.view, phone: c.phone, cards, recentStory: storyContext(c.phone, recentStoryText(c.msgs, c.personaName), { open: true }), clock: c.clock, personaName: c.personaName, feed: c.sns }), settings, { phone: c.phone, kind: 'sns', owner: c.personaName, names: cards.map((x) => x.name).join(', ') });
    const posts = parseFeed(text);
    if (!posts.length) { log('info', `피드 줄을 읽지 못함: ${text.slice(0, 120)}`); throw new Error('새 글을 읽지 못했습니다. 다시 눌러 주세요.'); }
    await serial(user, async () => {
      const cc = await ctxOf(chatId, user);
      const phone = cc.phone;
      const now = cc.clock.min;
      const pos = { after: cc.fold.ids[cc.fold.ids.length - 1] || '', afterIdx: cc.fold.ids.length - 1 };
      const ok = (id, name) => id && id !== 'me' && !phone.cfg.hidden.includes(name) && (phone.cfg.crowd > 0 || !id.startsWith('x:') || phone.people[id]);
      const seen = [];
      const added = [];
      for (const p of posts.sort((a, b) => b.ago - a.ago)) {
        const from = snsAuthor(cc.view, phone, p.name, cc.personaName);
        if (!ok(from, p.name)) continue;
        if (from.startsWith('x:') && !phone.people[from]) seen.push(p.name);
        const at = now != null ? now - p.ago : null;
        const comments = p.comments.map((k, i) => ({ name: k.name, from: snsAuthor(cc.view, phone, k.name, cc.personaName), text: k.text, at: at != null ? Math.min(now, at + 3 * (i + 1)) : null })).filter((k) => ok(k.from, k.name));
        for (const k of comments) if (k.from.startsWith('x:') && !phone.people[k.from]) seen.push(k.name);
        phone.seq += 1;
        const post = cleanPost({ from, text: p.text, photo: p.photo, likes: p.likes ?? Math.max(comments.length, Math.round(Math.random() * 30)), comments, at, ...pos, seq: phone.seq, ts: Date.now() });
        if (post) { phone.sns.posts.push(post); added.push(snsName(cc.view, phone, from)); }
      }
      updateCrowd(phone, [...new Set(seen)]);
      phone.sns.refreshedAt = Date.now();
      const who = [...new Set(added)].slice(0, 4).join(', ');
      if (added.length) notify(phone, { kind: 'sns', icon: '📸', title: 'SNS', text: `새 글 ${added.length}개 — ${who}`, go: { screen: 'sns', view: 'feed' }, at: now });
      await savePhone(phone, user);
      if (added.length) chatLog(chatId, user, 'sns', `SNS 새 글 ${added.length}개 (${who})`, now);
    });
  });
  const snsReact = (chatId, user, postId, want) => reactJob(chatId, user, postId, want, 'SNS 반응', async (kind) => {
    const settings = await loadSettings(user);
    const c = await ctxOf(chatId, user);
    const post = c.sns.find((x) => x.id === postId);
    if (!post) return;
    const ids = [...new Set([post.from, ...post.comments.map((k) => k.from), ...castIds(c)].filter((x) => x && x !== 'me' && c.view.people[x]))];
    const cards = await cardsFor(c, ids, user);
    const text = await callLLM(user, buildReactMessages({ prompts: settings.prompts, view: c.view, phone: c.phone, cards, recentStory: storyContext(c.phone, recentStoryText(c.msgs, c.personaName, 4), { open: true }), clock: c.clock, personaName: c.personaName, post, kind }), settings, { phone: c.phone, kind: 'sns', owner: c.personaName, names: cards.map((x) => x.name).join(', ') });
    const r = parseReactions(text);
    checkReact(text, r, r.likes);
    return serial(user, async () => {
      const cc = await ctxOf(chatId, user);
      const target = postId.startsWith('s:') ? snsTarget(cc, postId) : cc.phone.sns.posts.find((x) => x.id === postId);
      if (!target) return;
      if (kind === 'post' && r.likes != null) target.likes = Math.max(target.likes || 0, r.likes) + (target.liked ? 1 : 0);
      if (kind === 'more' && r.likes != null) target.likes = Math.max(target.likes || 0, r.likes);
      const got = [];
      for (const k of r.comments) {
        const from = snsAuthor(cc.view, cc.phone, k.name, cc.personaName);
        if (!from || from === 'me') continue;
        target.comments.push({ id: rid('k'), from, text: k.text, at: cc.clock.min });
        got.push({ name: snsName(cc.view, cc.phone, from), text: k.text });
      }
      const now = cc.clock.min;
      const names = [...new Set(got.map((g) => g.name))].slice(0, 3).join(', ');
      const mineLast = [...target.comments].reverse().find((k) => k.from === 'me');
      if (kind === 'post' && post.from === 'me') {
        if (got.length) notify(cc.phone, { kind: 'sns', icon: '📸', title: '내 SNS 글', text: `${names}: ${cut(got[0].text, 60)}${got.length > 1 ? ` 외 댓글 ${got.length - 1}개` : ''}`, go: { screen: 'sns', view: 'post', id: postId }, at: now });
        chatLog(chatId, user, 'sns', `SNS에 올림 "${cut(post.text || post.photo, 40)}" → 좋아요 ${target.likes || 0}${got.length ? ` · 댓글 ${got.length} (${names})` : ''}`, now);
      } else if (kind === 'comment') {
        if (got.length) notify(cc.phone, { kind: 'sns', icon: '💬', title: 'SNS 답글', text: `${names}: ${cut(got[0].text, 60)}`, go: { screen: 'sns', view: 'post', id: postId }, at: now });
        chatLog(chatId, user, 'sns', `${snsName(cc.view, cc.phone, post.from)}의 SNS 글에 댓글 "${cut(mineLast?.text, 40)}"${got.length ? ` → ${names} 답글 ${got.length}` : ''}`, now);
      }
      await savePhone(cc.phone, user);
      return got.length;
    });
  });
  // ── 커뮤니티 ──
  const commTarget = (c, postId) => {
    if (String(postId).startsWith('s:')) {
      const v = c.comm.find((x) => x.id === postId);
      if (!v) return null;
      return (c.phone.comm.meta[postId] ||= { up: v.up, upped: v.upped, seeded: v.seeded, views: v.views, comments: [...v.comments] });
    }
    return c.phone.comm.posts.find((x) => x.id === postId) || null;
  };
  // 작성자 정리: 나·숨김 이름은 버림, 익명 게시판의 모르는 이름은 그냥 군중
  const commWho = (cc, board, name) => {
    const phone = cc.phone;
    if (phone.cfg.hidden.includes(name)) return '';
    let from = commAuthor(cc.view, phone, name, cc.personaName);
    if (from === 'me' || !from) return '';
    if (from.startsWith('x:') && !phone.people[from] && board.anon) from = 'crowd';
    return from;
  };
  const boardCrowd = (board, names) => {
    board.count += 1;
    for (const name of names) { const hit = board.crowd.find((k) => k.name === name); if (hit) { hit.last = board.count; hit.n += 1; } else board.crowd.push({ name, last: board.count, n: 1 }); }
    board.crowd = board.crowd.filter((k) => board.count - k.last <= 8).slice(-40);
  };
  const commRefresh = (chatId, user, boardId) => snsJob(chatId, user, `b:${boardId}`, async () => {
    const settings = await loadSettings(user);
    const c = await ctxOf(chatId, user);
    const board = c.phone?.comm.boards.find((b) => b.id === boardId);
    if (!board) throw new Error('게시판을 찾지 못했습니다.');
    const ids = Object.values(c.view.people).filter((x) => !x.auto && (x.activity ?? 2) > 0 && (x.characterId || x.note)).map((x) => x.id);
    const cards = await cardsFor(c, ids, user);
    const text = await callLLM(user, buildBoardMessages({ prompts: settings.prompts, view: c.view, phone: c.phone, board, cards, recentStory: storyContext(c.phone, recentStoryText(c.msgs, c.personaName, 4), { open: true }), clock: c.clock, personaName: c.personaName, posts: c.comm.filter((q) => q.board === boardId) }), { ...settings, maxTokens: Math.max(settings.maxTokens, 2000) }, { phone: c.phone, kind: 'comm', owner: c.personaName, names: cards.map((x) => x.name).join(', ') });
    const posts = parseBoard(text);
    if (!posts.length) { log('info', `게시판 줄을 읽지 못함: ${text.slice(0, 120)}`); throw new Error('새 글을 읽지 못했습니다. 다시 눌러 주세요.'); }
    await serial(user, async () => {
      const cc = await ctxOf(chatId, user);
      const phone = cc.phone;
      const b = phone.comm.boards.find((x) => x.id === boardId);
      if (!b) return;
      const now = cc.clock.min;
      const pos = { after: cc.fold.ids[cc.fold.ids.length - 1] || '', afterIdx: cc.fold.ids.length - 1 };
      const seen = [];
      const added = [];
      for (const q of posts.sort((a, z) => z.ago - a.ago)) {
        const from = commWho(cc, b, q.name);
        if (!from) continue;
        const at = now != null ? now - q.ago : null;
        const comments = q.comments.map((k, i) => { const f = commWho(cc, b, k.name); return f ? { from: f, shown: commName(b, cc.view, phone, f, k.shown), text: k.text, at: at != null ? Math.min(now, at + 2 * (i + 1)) : null } : null; }).filter(Boolean);
        for (const x of [{ from }, ...comments]) if (!b.anon && x.from.startsWith('x:') && !phone.people[x.from]) seen.push(x.from.slice(2));
        phone.seq += 1;
        const up = q.up ?? Math.round(Math.random() * 15);
        const post = cleanCPost({ board: b.id, from, shown: commName(b, cc.view, phone, from, q.shown), title: q.title, text: q.text, up, views: up * (8 + Math.round(Math.random() * 20)) + comments.length * 5, comments, at, ...pos, seq: phone.seq, ts: Date.now() });
        if (post) { phone.comm.posts.push(post); added.push(post.title); }
      }
      if (!b.anon) boardCrowd(b, [...new Set(seen)]);
      if (now != null) b.at = now;
      const titles = added.slice(-3).map((x) => `「${cut(x, 24)}」`).join(', ');
      if (added.length) notify(phone, { kind: 'comm', icon: '🗂', title: b.name, text: `새 글 ${added.length}개 — ${titles}`, go: { screen: 'board', view: 'board', board: b.id }, at: now });
      await savePhone(phone, user);
      if (added.length) chatLog(chatId, user, 'comm', `${b.name} 새 글 ${added.length}개: ${titles}`, now);
    });
    return true;
  });
  // 모든 게시판을 차례로 하나씩(게시판마다 모델 1회). 하나가 실패해도 이어 가고, 연달아 3번 실패하면 멈춘다
  const commRefreshAll = (chatId, user) => snsJob(chatId, user, 'commAll', async () => {
    const c = await ctxOf(chatId, user);
    const ids = (c.phone?.comm.boards || []).map((b) => b.id);
    const set = snsBusy.get(`${user}:${chatId}`);
    let bad = 0;
    for (const [i, id] of ids.entries()) {
      const mark = `ca:${i + 1}/${ids.length}`;
      set.add(mark);
      try { bad = (await commRefresh(chatId, user, id)) ? 0 : bad + 1; } finally { set.delete(mark); }
      if (bad >= 3) throw new Error('연달아 실패해서 멈췄어요. 잠시 뒤에 다시 눌러 주세요.');
    }
  }, '커뮤니티 전체 갱신');
  const commReact = (chatId, user, postId, want) => reactJob(chatId, user, postId, want, '커뮤니티 반응', async (kind) => {
    const settings = await loadSettings(user);
    const c = await ctxOf(chatId, user);
    const post = c.comm.find((x) => x.id === postId);
    const board = post && c.phone.comm.boards.find((b) => b.id === post.board);
    if (!post || !board) return;
    const ids = [...new Set([post.from, ...post.comments.map((k) => k.from)].filter((x) => x && x !== 'me' && c.view.people[x] && !c.view.people[x].auto))];
    const more = Object.values(c.view.people).filter((x) => !x.auto && (x.activity ?? 2) > 0 && (x.characterId || x.note)).map((x) => x.id);
    const cards = await cardsFor(c, [...new Set([...ids, ...more])], user);
    const text = await callLLM(user, buildCommReactMessages({ prompts: settings.prompts, view: c.view, phone: c.phone, board, cards, recentStory: storyContext(c.phone, recentStoryText(c.msgs, c.personaName, 4), { open: true }), clock: c.clock, personaName: c.personaName, post, kind }), settings, { phone: c.phone, kind: 'comm', owner: c.personaName, names: cards.map((x) => x.name).join(', ') });
    const r = parseCommReactions(text);
    checkReact(text, r, r.up);
    return serial(user, async () => {
      const cc = await ctxOf(chatId, user);
      const b = cc.phone.comm.boards.find((x) => x.id === board.id);
      const t = commTarget(cc, postId);
      if (!t || !b) return;
      if (kind === 'post' && r.up != null) { t.up = Math.max(t.up || 0, r.up) + (t.upped ? 1 : 0); t.views = Math.max(t.views || 0, t.up * 9 + 20); }
      if (kind === 'more') { t.up = Math.max(t.up || 0, r.up || 0); t.views = Math.max((t.views || 0) + r.comments.length * 5, t.up * 9 + 20); }
      const got = [];
      for (const k of r.comments) {
        const from = commWho(cc, b, k.name);
        if (!from) continue;
        const shown = commName(b, cc.view, cc.phone, from, k.shown);
        t.comments.push({ id: rid('k'), from, shown, text: k.text, at: cc.clock.min });
        got.push({ shown, text: k.text });
      }
      const now = cc.clock.min;
      const go = { screen: 'board', view: 'post', board: b.id, id: postId };
      const mineLast = [...t.comments].reverse().find((k) => k.from === 'me');
      if (kind === 'post' && post.from === 'me') {
        if (got.length) notify(cc.phone, { kind: 'comm', icon: '🗂', title: `${b.name} · 내 글`, text: `${got[0].shown}: ${cut(got[0].text, 60)}${got.length > 1 ? ` 외 댓글 ${got.length - 1}개` : ''}`, go, at: now });
        chatLog(chatId, user, 'comm', `${b.name}에 글 「${cut(post.title, 30)}」 → 추천 ${t.up || 0}${got.length ? ` · 댓글 ${got.length}` : ''}`, now);
      } else if (kind === 'comment') {
        if (got.length) notify(cc.phone, { kind: 'comm', icon: '💬', title: `${b.name} · 답글`, text: `${got[0].shown}: ${cut(got[0].text, 60)}`, go, at: now });
        chatLog(chatId, user, 'comm', `${b.name} 「${cut(post.title, 24)}」에 댓글 "${cut(mineLast?.text, 40)}"${got.length ? ` → 답글 ${got.length}` : ''}`, now);
      }
      await savePhone(cc.phone, user);
      return got.length;
    });
  });

  // ── 본편에서 온 글의 반응(0.14.0) ── 한 응답의 새 글을 묶어 모델 1회. postId를 주면 그 글만(「반응 불러오기」)
  const storyPosts = (c, msgId, postId = '') => [
    ...c.sns.map((p) => ({ app: 'sns', p })), ...c.comm.map((p) => ({ app: 'comm', p })),
  ].filter(({ p }) => p.src === 'story' && !p.seeded && p.msgId === msgId && (!postId || p.id === postId)).slice(0, 8);
  const storyReact = async (chatId, user, msgId, postId = '') => {
    const first = await ctxOf(chatId, user);
    if (!first.phone || (!postId && !first.phone.cfg.storyReact) || !storyPosts(first, msgId, postId).length) return;
    const noteIds = storyPosts(first, msgId, postId).map(({ p }) => p.id);
    return snsJob(chatId, user, `r:${msgId}`, async () => { try {
      noteReact(chatId, user, noteIds);
      const settings = await loadSettings(user);
      const c = await ctxOf(chatId, user);
      const posts = storyPosts(c, msgId, postId);
      if (!posts.length) return;
      const i = c.msgs.findIndex((m) => m.id === msgId);
      const ids = [...new Set([...posts.map(({ p }) => p.from), ...Object.values(c.view.people).filter((x) => !x.auto && (x.activity ?? 2) > 0 && (x.characterId || x.note)).map((x) => x.id)])].filter((x) => c.view.people[x] && !c.view.people[x].auto);
      const cards = await cardsFor(c, ids, user);
      const text = await callLLM(user, buildStoryReactMessages({
        prompts: settings.prompts, view: c.view, phone: c.phone, cards, posts, clock: c.clock, personaName: c.personaName,
        recentStory: storyContext(c.phone, recentStoryText(c.msgs.slice(0, Math.max(0, i)), c.personaName, 2), { open: true }),
        scene: stripBlocks(c.msgs[i]?.content || '').trim().slice(0, 12000),
      }), { ...settings, maxTokens: Math.max(settings.maxTokens, 2000) }, { phone: c.phone, kind: posts.some((x) => x.app === 'comm') ? 'comm' : 'sns', owner: c.personaName, names: cards.map((x) => x.name).join(', ') });
      const got = parseStoryReactions(text);
      if (!Object.keys(got).length) { log('info', `본편 글 반응 줄을 읽지 못함: ${text.slice(0, 120)}`); throw new Error('모델의 답을 읽지 못했어요.'); }
      await serial(user, async () => {
        const cc = await ctxOf(chatId, user);
        const phone = cc.phone;
        const now = cc.clock.min;
        posts.forEach(({ app, p }, n) => {
          const r = got[n + 1];
          const live = (app === 'sns' ? cc.sns : cc.comm).find((x) => x.id === p.id); // 그사이 다시 뽑거나 지웠으면 없다
          if (!r || !live || live.seeded) return;
          const b = app === 'comm' ? phone.comm.boards.find((x) => x.id === p.board) : null;
          const t = app === 'sns' ? snsTarget(cc, p.id) : commTarget(cc, p.id);
          const add = r.comments.map((k) => {
            let from = app === 'sns' ? snsAuthor(cc.view, phone, k.name, cc.personaName) : commWho(cc, b, k.name);
            if (isFanName(cc.view, from, k.name)) from = b?.anon ? 'crowd' : `x:${str(k.name, 40)}`;
            if (!from || from === 'me' || phone.cfg.hidden.includes(k.name)) return null;
            if (app === 'sns' && !phone.cfg.crowd && from.startsWith('x:') && !phone.people[from]) return null;
            return { id: rid('k'), from, ...(app === 'comm' ? { shown: commName(b, cc.view, phone, from, k.shown) } : {}), text: k.text, at: now };
          }).filter(Boolean);
          t.seeded = true;
          // 본편에 적힌 댓글이 앞, 내가 먼저 단 댓글은 그대로 뒤에
          t.comments = [...add, ...t.comments];
          if (app === 'sns') t.likes = Math.max(t.likes || 0, (r.up ?? add.length) + (t.liked ? 1 : 0));
          else { t.up = Math.max(t.up || 0, (r.up ?? add.length) + (t.upped ? 1 : 0)); t.views = Math.max(t.views || 0, t.up * 9 + t.comments.length * 5 + 20); }
          if (p.from === 'me' && add.length) notify(phone, { kind: app, icon: app === 'sns' ? '📸' : '🗂', title: app === 'sns' ? '내 SNS 글' : `${b.name} · 내 글`, text: `댓글 ${add.length}개 · ${cut(add[0].text, 60)}`, go: app === 'sns' ? { screen: 'sns', view: 'post', id: p.id } : { screen: 'board', view: 'post', board: b.id, id: p.id }, at: now });
        });
        await savePhone(phone, user);
      });
    } catch (e) { noteReact(chatId, user, noteIds, `반응을 불러오지 못했어요 — ${e?.message || e}`, true); throw e; } }, '본편 글 반응');
  };

  // ── 웹: 검색·페이지·뉴스 (모델 1회씩) ──
  const webCards = (c, text, user) => cardsFor(c, webPeople(c.view, text).filter((id) => c.phone.people[id]?.characterId || c.phone.people[id]?.note), user);
  const webSearch = (chatId, user, searchId) => snsJob(chatId, user, `w:${searchId}`, async () => {
    const settings = await loadSettings(user);
    const c = await ctxOf(chatId, user);
    const srch = c.phone?.web.searches.find((x) => x.id === searchId);
    if (!srch) return;
    const cards = await webCards(c, srch.q, user);
    const text = await callLLM(user, buildSearchMessages({ prompts: settings.prompts, view: c.view, phone: c.phone, cards, recentStory: storyContext(c.phone, recentStoryText(c.msgs, c.personaName, 4), { open: true }), clock: c.clock, personaName: c.personaName, q: srch.q, sns: c.sns }), settings, { phone: c.phone, kind: 'web', owner: c.personaName, names: cards.map((x) => x.name).join(', ') });
    const results = parseResults(text);
    if (!results.length) { log('info', `검색 결과를 읽지 못함: ${text.slice(0, 120)}`); throw new Error('검색 결과를 읽지 못했습니다. 다시 검색해 주세요.'); }
    await serial(user, async () => {
      const cc = await ctxOf(chatId, user);
      const t = cc.phone.web.searches.find((x) => x.id === searchId);
      if (!t) return;
      t.results = results;
      await savePhone(cc.phone, user);
      chatLog(chatId, user, 'web', `"${cut(t.q, 40)}" 검색 — ${results.slice(0, 2).map((x) => cut(x.title, 24)).join(', ')}`, cc.clock.min);
    });
  });
  const webPage = (chatId, user, pageId) => snsJob(chatId, user, `w:${pageId}`, async () => {
    const settings = await loadSettings(user);
    const c = await ctxOf(chatId, user);
    const pg = c.phone?.web.pages.find((x) => x.id === pageId);
    if (!pg) return;
    const kind = pg.key.startsWith('n:') ? 'news' : pg.key.startsWith('a:') ? 'addr' : 'search';
    const cards = await webCards(c, `${pg.title} ${pg.desc} ${pg.q}`, user);
    const text = await callLLM(user, buildPageMessages({ prompts: settings.prompts, view: c.view, phone: c.phone, cards, recentStory: storyContext(c.phone, recentStoryText(c.msgs, c.personaName, 4), { open: true }), clock: c.clock, personaName: c.personaName, target: { kind, title: pg.title, site: pg.site, desc: pg.desc, q: pg.q }, sns: c.sns }), { ...settings, maxTokens: Math.max(settings.maxTokens, 2000) }, { phone: c.phone, kind: 'web', owner: c.personaName, names: cards.map((x) => x.name).join(', ') });
    const r = parsePage(text);
    if (!r.body) { log('info', `페이지를 읽지 못함: ${text.slice(0, 120)}`); throw new Error('페이지를 읽지 못했습니다. 다시 불러와 주세요.'); }
    await serial(user, async () => {
      const cc = await ctxOf(chatId, user);
      const t = cc.phone.web.pages.find((x) => x.id === pageId);
      if (!t) return;
      t.body = r.body;
      if (kind === 'addr' && r.title) { t.title = r.title; t.site = r.site || t.site; }
      if (!t.site && r.site) t.site = r.site;
      await savePhone(cc.phone, user);
      chatLog(chatId, user, 'web', `「${cut(t.title, 40)}」${t.site ? ` (${cut(t.site, 20)})` : ''} 읽음`, cc.clock.min);
    });
  });
  const newsRefresh = (chatId, user) => snsJob(chatId, user, 'news', async () => {
    const settings = await loadSettings(user);
    const c = await ctxOf(chatId, user);
    if (!c.phone) throw new Error('폰이 없습니다.');
    const text = await callLLM(user, buildNewsMessages({ prompts: settings.prompts, view: c.view, phone: c.phone, recentStory: storyContext(c.phone, recentStoryText(c.msgs, c.personaName, 4), { open: true }), clock: c.clock, personaName: c.personaName, news: c.news }), settings, { phone: c.phone, kind: 'web', app: 'news', owner: c.personaName });
    const list = parseNews(text);
    if (!list.length) { log('info', `뉴스를 읽지 못함: ${text.slice(0, 120)}`); throw new Error('뉴스를 읽지 못했습니다. 다시 눌러 주세요.'); }
    await serial(user, async () => {
      const cc = await ctxOf(chatId, user);
      const web = cc.phone.web;
      const now = cc.clock.min;
      for (const n of list.sort((a, z) => z.ago - a.ago)) { cc.phone.seq += 1; web.news.push({ id: rid('n'), src: n.src, title: n.title, desc: n.desc, at: now != null ? now - n.ago : null, seq: cc.phone.seq }); }
      web.news = web.news.slice(-80);
      web.newsAt = now ?? web.newsAt ?? 0;
      const heads = list.slice(0, 2).map((n) => cut(n.title, 30)).join(' / ');
      notify(cc.phone, { kind: 'news', icon: '📰', title: '뉴스', text: `${list.length}건 — ${heads}`, go: { screen: 'web', view: 'home' }, at: now });
      await savePhone(cc.phone, user);
      chatLog(chatId, user, 'web', `뉴스 ${list.length}건: ${heads}`, now);
    });
  });

  // ── 폰 흐름: SNS·커뮤니티·웹·뉴스를 줄거리로 압축(폰을 끌 때 1회, 많이 쌓이면 저절로) ──
  const flowRecap = (chatId, user, min = 1, opts = {}) => snsJob(chatId, user, 'flow', async () => {
    const settings = await loadSettings(user);
    const c = await ctxOf(chatId, user);
    if (!c.phone) return { none: true };
    const pend = flowPending(c.phone, c.sns, c.comm, c.news);
    if (pend.count < min) return { none: true, pending: pend.count };
    const text = await callLLM(user, buildFlowMessages({ prompts: settings.prompts, phone: c.phone, personaName: c.personaName, input: flowInput(c.view, c.phone, pend), clock: c.clock }), { ...settings, temperature: 0.4 }, { phone: c.phone, kind: 'memo', owner: c.personaName });
    const lines = parseNotes(text);
    if (!lines.length) { log('info', `흐름을 읽지 못함: ${text.slice(0, 120)}`); throw new Error('폰 흐름을 정리하지 못했습니다.'); }
    await serial(user, async () => {
      const phone = await loadPhone(chatId, user);
      if (!phone) return;
      const stamp = c.clock.known ? `${fmtLabel(c.clock.min)} · ` : '';
      phone.flow.lines = [...phone.flow.lines, ...lines.map((l) => stamp + l)].slice(-40);
      phone.flow.cov = { ...phone.flow.cov, ...pend.cov };
      phone.flow.webSeq = Math.max(phone.flow.webSeq, pend.webSeq);
      phone.flow.at = Date.now();
      await savePhone(phone, user);
    });
    return { lines: lines.length, from: pend.count };
  }, '폰 흐름', opts);
  // ── 본편 기억: 세계(로어북 켜진 항목)·줄거리를 압축해 폰 안 생성에 쓴다(본편 메시지 storyEvery개마다) ──
  const worldInfo = async (chatId, user) => {
    try {
      const act = await api.world_books?.getActivated?.(chatId, user);
      if (!Array.isArray(act)) return [];
      const out = [];
      for (const e of act) {
        if (out.length >= 12) break;
        const full = await api.world_books.entries.get(e.id, user).catch(() => null);
        // 루미북스 코덱스의 비밀 기록(누가 무엇을 모르는지)은 폰의 세계·줄거리에 넣지 않는다
        if (full?.extensions?.lumibooks_codex?.file === 'knowledge') continue;
        const content = stripBlocks(str(full?.content, 1500)).trim();
        if (content) out.push({ name: str(e.comment || full?.comment || (e.keys || [])[0] || '', 60), content });
      }
      return out;
    } catch (e) { log('info', `로어북을 읽지 못함(권한 world_books?) — ${e?.message || e}`); return []; }
  };
  const storyRefresh = (chatId, user, force = false, opts = {}) => snsJob(chatId, user, 'story', async () => {
    const settings = await loadSettings(user);
    const c = await ctxOf(chatId, user);
    if (!c.phone) return;
    // 직접 누르면 최근 장면까지 전부, 저절로면 최근 4개는 원문으로 따로 보므로 빼고
    const targets = storyTargets(c.msgs, c.phone.story, force ? 0 : 4, 40);
    if (force && !targets.length) return { none: true }; // 이미 최신(정리 뒤 새 본편 없음)
    if (!targets.length || (!force && targets.length < (c.phone.cfg.storyEvery || Infinity))) return;
    const world = await worldInfo(chatId, user);
    const text = await callLLM(user, buildStoryMessages({ prompts: settings.prompts, story: c.phone.story, targets, world, personaName: c.personaName, chatName: c.chat.name || '' }), { ...settings, temperature: 0.3, maxTokens: Math.max(settings.maxTokens, 2000) }, { phone: c.phone, kind: 'memo', owner: c.personaName });
    const r = parseStory(text);
    if (!r.plot.length) { log('info', `본편 기억을 읽지 못함: ${text.slice(0, 120)}`); throw new Error('본편 기억을 정리하지 못했습니다.'); }
    const last = targets[targets.length - 1];
    const idx = c.msgs.filter((m) => m.role === 'user' || m.role === 'assistant').findIndex((m) => m.id === last.id);
    await serial(user, async () => {
      const phone = await loadPhone(chatId, user);
      if (!phone) return;
      phone.story = cleanStory({ world: r.world.length ? r.world : phone.story.world, plot: r.plot, upto: last.id, uptoIdx: idx, at: Date.now() });
      await savePhone(phone, user);
    });
    return { world: r.world.length, plot: r.plot.length, from: targets.length };
  }, '본편 기억', opts);
  // 세계 읽을거리: 주연 카드(최대 3)·페르소나·켜진 로어북·첫 장면과 최근 장면·본편 기억
  const worldSrc = async (c, chatId, user) => {
    const ppl = Object.values(c.phone.people).filter((p) => p.characterId).sort((a, b) => (a.tier === 'main' ? 0 : 1) - (b.tier === 'main' ? 0 : 1));
    const cards = [];
    for (const p of ppl.slice(0, 3)) {
      const card = await getChar(p.characterId, user);
      const text = [card?.description, card?.personality, card?.scenario].map((x) => stripBlocks(str(x, 4000)).trim()).filter(Boolean).join('\n');
      if (text) cards.push({ name: card?.name || p.name, text });
    }
    const persona = c.persona ? { name: c.persona.name || c.personaName, text: stripBlocks(str(c.persona.description, 2000)).trim() } : null;
    const world = await worldInfo(chatId, user);
    const greet = c.msgs.find((m) => m.role === 'assistant');
    const scenes = [greet ? `${greet.name || '본편'}: ${stripBlocks(greet.content || '').trim().slice(0, 1500)}` : '', recentStoryText(c.msgs.filter((m) => m !== greet), c.personaName, 4)].filter(Boolean).join('\n\n');
    return { chatName: c.chat.name || '', cards, persona, world, scenes, story: c.phone.story };
  };
  // ── 세계관 보정(0.12.0): 채팅마다 처음 한 번, 이 세계에서 폰·앱이 무엇인지 정해 phone.world에 둔다. 그 뒤엔 저장된 것만 쓴다 ──
  const worldMake = (chatId, user, force = false, opts = {}) => snsJob(chatId, user, 'world', async () => {
    const settings = await loadSettings(user);
    const c = await ctxOf(chatId, user);
    if (!c.phone) return;
    if (!force && c.phone.world.tried) return;
    // 먼저 「시도함」을 저장해 실패해도 저절로 다시 부르지 않는다(다시 만들기는 서랍에서)
    await serial(user, async () => { const ph = await loadPhone(chatId, user); if (ph) { ph.world.tried = true; await savePhone(ph, user); } });
    const src = await worldSrc(c, chatId, user);
    const text = await callLLM(user, buildWorldMessages({ prompts: settings.prompts, ...src }), { ...settings, temperature: 0.3, maxTokens: Math.max(settings.maxTokens, 1500) }, { kind: 'memo', owner: c.personaName });
    const r = parseWorldGuide(text);
    if (!r.ok) { log('info', `세계관 보정을 읽지 못함: ${text.slice(0, 160)}`); throw new Error('세계관 보정을 읽지 못했습니다. 서랍에서 다시 만들어 주세요.'); }
    await serial(user, async () => {
      const phone = await loadPhone(chatId, user);
      if (!phone) return;
      phone.world = cleanWorld({ text: r.text, modern: r.modern, src: 'auto', at: Date.now(), tried: true });
      // 꾸미기를 직접 고른 적 없는 폰이면 이 세계에 가까운 화면 스타일로(뒤에 꾸미기에서 바꿀 수 있음)
      if (r.screen && !phone.theme.user) phone.theme = cleanTheme({ ...phone.theme, style: r.screen });
      await savePhone(phone, user);
    });
    log('info', `세계관 보정: ${r.modern ? '현대(바꿀 것 없음)' : r.text.split('\n')[0]}`);
    return { modern: r.modern, lines: r.text ? r.text.split('\n').length : 0, screen: r.screen || '' };
  }, '세계관 보정', opts);
  // ── 맞춤 지침·게시판(0.13.0): 보정 다음에 채팅마다 처음 한 번. 앱별 더할 지침 + 세계에 맞춘 게시판 셋(일반·익명·성인 익명) ──
  const packMake = (chatId, user, force = false, opts = {}) => snsJob(chatId, user, 'pack', async () => {
    const settings = await loadSettings(user);
    const c = await ctxOf(chatId, user);
    if (!c.phone) return;
    if (!force && c.phone.pack.tried) return;
    await serial(user, async () => { const ph = await loadPhone(chatId, user); if (ph) { ph.pack.tried = true; await savePhone(ph, user); } });
    const src = worldSourceText(await worldSrc(c, chatId, user));
    const text = await callLLM(user, buildPackMessages({ prompts: settings.prompts, world: c.phone.world, src }), { ...settings, temperature: 0.5, maxTokens: Math.max(settings.maxTokens, 2000) }, { kind: 'memo' });
    const r = parsePack(text);
    if (!r.ok) { log('info', `맞춤 지침을 읽지 못함: ${text.slice(0, 160)}`); throw new Error('맞춤 지침을 읽지 못했습니다. 서랍에서 다시 만들어 주세요.'); }
    let made = 0;
    await serial(user, async () => {
      const phone = await loadPhone(chatId, user);
      if (!phone) return;
      phone.pack = cleanPack({ ...r, src: 'auto', at: Date.now(), tried: true });
      made = applyPackBoards(phone, c.clock?.min ?? null);
      await savePhone(phone, user);
    });
    log('info', `맞춤 지침·게시판: 지침 ${Object.values(r.notes).filter(Boolean).length}개, 게시판 ${made}개 새로`);
    return { notes: Object.values(r.notes).filter(Boolean).length, boards: made };
  }, '맞춤 지침', opts);
  // 맞춤 게시판 셋을 폰에 맞춘다: 같은 역할 게시판이 있으면 이름·주제만 바꾸고(글은 그대로), 없으면 새로 만든다. 사용자가 만든 게시판은 건드리지 않음
  const applyPackBoards = (phone, at) => {
    let made = 0;
    for (const role of PACK_ROLES) {
      const pb = phone.pack.boards[role];
      if (!pb?.name) continue;
      const topic = role === 'adult' && !/성인/.test(pb.topic) ? `${pb.topic} 등장하는 사람은 모두 성인.`.trim() : pb.topic;
      const list = phone.comm.boards;
      const i = list.findIndex((b) => b.role === role);
      if (i >= 0) { list[i] = cleanBoard({ ...list[i], name: pb.name, topic, ...PACK_BOARD[role] }); continue; }
      if (list.length >= 20) continue;
      const b = cleanBoard({ name: pb.name, topic, role, ...PACK_BOARD[role], at });
      if (b) { list.push(b); made++; }
    }
    return made;
  };
  // 저절로 만들기: 설정이 켜져 있을 때, 이 서버가 켜진 뒤 채팅마다 한 번만 살펴본다(ctxOf가 자주 불려도 되풀이하지 않게)
  const worldKicked = new Set();
  const worldAutoKick = async (chatId, user) => {
    const k = `${user}:${chatId}`;
    if (worldKicked.has(k)) return;
    worldKicked.add(k);
    if (!(await loadSettings(user)).worldAuto) return;
    await worldMake(chatId, user).catch(() => {});
    await packMake(chatId, user); // 보정을 만든 뒤(또는 이미 있으면 바로) 맞춤 지침·게시판도 한 번
  };

  // ── 선톡: 누가 먼저 연락할지 모델에게 묻고, 연락이 오면 폰 메시지로 넣는다(시계는 그대로) ──
  const proactive = (chatId, user, since, opts = {}) => snsJob(chatId, user, 'dm', async () => {
    const settings = await loadSettings(user);
    const c = await ctxOf(chatId, user);
    if (!c.phone) return { sent: [] };
    const ids = Object.values(c.view.people).filter((p) => !p.auto && (p.activity ?? 2) > 0).sort((a, b) => b.activity - a.activity).map((p) => p.id);
    if (!ids.length) return { sent: [], noOne: true };
    const cards = await cardsFor(c, ids, user);
    const text = await callLLM(user, buildProactiveMessages({ prompts: settings.prompts, view: c.view, phone: c.phone, cards, recentStory: storyContext(c.phone, recentStoryText(c.msgs, c.personaName, 4)), clock: c.clock, personaName: c.personaName, since }), settings, { phone: c.phone, kind: 'msg', owner: c.personaName, names: cards.map((x) => x.name).join(', ') });
    if (/^\s*\(?\s*없음\s*\)?\s*$/.test(text.trim())) return { sent: [], asked: ids.length };
    const lines = parseBlock(text).filter((x) => x.k === 'msg');
    const sent = [];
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
        notify(phone, { kind: 'msg', icon: '💬', title: who.nick || who.name, text: cut(l.text, 80), who: who.id, go: { screen: 'chat', thread }, at: cc.clock.min });
        if (n < 3) chatLog(chatId, user, 'msg', `${threadTitle(cc.view, thread)} — ${who.nick || who.name}: "${cut(l.text, 50)}"`, cc.clock.min);
        sent.push({ who: who.nick || who.name, where: threadTitle(cc.view, thread), text: cut(l.text, 60), thread });
        n++;
      }
      if (n) await savePhone(phone, user);
    });
    return { sent, asked: ids.length };
  }, '선톡', opts);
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
      // 게시판: 자동 켠 것 중 가장 오래된 하나만(한 번에 모델 1회)
      for (const b of c.phone.comm.boards) if (b.auto && (b.at == null || now < b.at)) { b.at = now; changed = true; }
      const stale = c.phone.comm.boards.filter((b) => b.auto && b.at != null && now - b.at >= boardEvery(b, cfg) * 60).sort((a, z) => a.at - z.at)[0];
      if (stale) { stale.at = now; due.board = stale.id; changed = true; }
      // 뉴스: 한 번이라도 불러온 뒤부터
      const web = c.phone.web;
      if (web.newsAt != null && now < web.newsAt) { web.newsAt = now; changed = true; }
      else if (web.newsAt != null && cfg.newsAuto && now - web.newsAt >= cfg.newsEvery * 60) { web.newsAt = now; due.news = true; changed = true; }
      if (auto.dmAt == null || now < auto.dmAt) { auto.dmAt = now; changed = true; }
      else if (cfg.dm && now - auto.dmAt >= cfg.dmGap) { due.dm = now - auto.dmAt; auto.dmAt = now; changed = true; if (Math.random() >= DM_CHANCE[cfg.dmFreq]) due.dm = 0; }
      if (cfg.storyEvery && storyTargets(c.msgs, c.phone.story, 4, 40).length >= cfg.storyEvery) due.story = true;
      if (flowPending(c.phone, c.sns, c.comm, c.news).count >= FLOW_AUTO) due.flow = true;
      if (changed) await savePhone(c.phone, user);
    }); } finally { ticking.delete(k); }
    if (due.sns) snsRefresh(chatId, user);
    if (due.board) commRefresh(chatId, user, due.board);
    if (due.news) newsRefresh(chatId, user);
    if (due.dm) proactive(chatId, user, due.dm);
    if (due.story) storyRefresh(chatId, user);
    if (due.flow) flowRecap(chatId, user, FLOW_AUTO);
    return due;
  };

  // 글 찾기: 폰 글이면 그 글, 본편 글이면 meta(없으면 만듦)
  const snsTarget = (c, postId) => {
    if (String(postId).startsWith('s:')) {
      const v = c.sns.find((x) => x.id === postId);
      if (!v) return null;
      return (c.phone.sns.meta[postId] ||= { likes: v.likes, liked: v.liked, seeded: v.seeded, comments: [...v.comments] });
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
        cards.push(await cardOf(c, p, settings, user, '(정보 없음 — 이름과 대화 흐름에 맞게)'));
      }
      const personaText = c.persona?.description ? `페르소나: ${str(c.persona.description, 800)}` : '';
      const messages = buildReplyMessages({ prompts: settings.prompts, view: c.view, phone: c.phone, key, cards, personaText, recentStory: storyContext(c.phone, recentStoryText(c.msgs, c.personaName)), clock: c.clock, personaName: c.personaName });
      const text = await callLLM(user, messages, settings, { phone: c.phone, kind: 'msg', owner: c.personaName, names: cards.map((x) => x.name).join(', ') });
      const lines = parseReply(text, c.view, parts);
      if (!lines.length && !/답\s*없음/.test(text)) log('info', `답장 줄을 읽지 못함: ${text.slice(0, 120)}`);
      await serial(user, async () => {
        const cc = await ctxOf(chatId, user);
        const phone = cc.phone;
        let at = cc.clock.min;
        const mine = (cc.view.threads[key] || []).filter((m) => m.from === 'me').pop();
        const reacts = [];
        for (const l of lines) {
          if (l.react) {
            if (!mine) continue;
            const mk = (phone.marks[mine.id] ||= { react: {} });
            mk.react ||= {};
            const w = (mk.react[l.react] ||= []);
            if (!w.includes(l.from)) { w.push(l.from); reacts.push(`${l.react}`); }
            continue;
          }
          if (l.add) { logAdd(phone, cc.fold, l.add, '답장'); if (at != null) at += l.add; }
          phone.seq += 1;
          const pos = { after: cc.fold.ids[cc.fold.ids.length - 1] || '', afterIdx: cc.fold.ids.length - 1 };
          phone.msgs.push({ id: rid('m'), thread: key, from: l.from, text: l.text, at, ...pos, seq: phone.seq, ts: Date.now() });
          // 처음 보는 임시 사람이 답했다면(본편에서만 나온 사람) 정식으로 저장
          if (l.from.startsWith('x:') && cc.view.people[l.from] && !phone.people[l.from]) phone.people[l.from] = cleanPerson({ ...cc.view.people[l.from] });
        }
        const said = lines.filter((l) => !l.react);
        const nm = (id) => cc.view.people[id]?.nick || cc.view.people[id]?.name || phone.people[id]?.name || '?';
        if (said.length) notify(phone, { kind: 'msg', icon: '💬', title: nm(said[0].from), text: cut(said[said.length - 1].text, 80), who: said[0].from, go: { screen: 'chat', thread: key }, at });
        await savePhone(phone, user);
        const head = `${threadTitle(cc.view, key)}${mine ? ` · 나: "${cut(mine.text, 30)}"` : ''}`;
        const tail = said.length ? `${nm(said[0].from)}: "${cut(said[0].text, 40)}"${said.length > 1 ? ` 외 ${said.length - 1}통` : ''}` : '답 없음';
        chatLog(chatId, user, 'msg', `${head} → ${tail}${reacts.length ? ` · 반응 ${reacts.join('')}` : ''}`, at);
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
      const text = await callLLM(user, buildOrganizeMessages({ prompts: settings.prompts, view: c.view, phone: c.phone, targets }), { ...settings, temperature: 0.3 }, { phone: c.phone, kind: 'memo', owner: c.personaName });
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
        const p = cleanPerson({ ...prev, ...person, id, ...(person && 'activity' in person ? { actAuto: false } : {}) });
        if (!p) throw new Error('이름을 적어 주세요.');
        c.phone.people[p.id] = p;
        await savePhone(c.phone, user);
        return { ...(await publicState(await ctxOf(chatId, user), user)), personId: p.id };
      });
    },
    // SNS 닉네임·핸들 한꺼번에(활동량 등 다른 것은 그대로)
    async saveSnsNames({ chatId, names }, user) {
      return serial(user, async () => {
        const c = await ctxOf(chatId, user);
        if (!c.phone) throw new Error('폰이 없습니다.');
        for (const n of Array.isArray(names) ? names : []) {
          const prev = c.phone.people[n?.id];
          if (!prev) continue;
          c.phone.people[prev.id] = cleanPerson({ ...prev, ...Object.fromEntries(['snsNick', 'handle', 'bio'].filter((k) => typeof n[k] === 'string').map((k) => [k, n[k]])) });
        }
        await savePhone(c.phone, user);
        return publicState(await ctxOf(chatId, user), user);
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
    async send({ chatId, thread, text, re }, user) {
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
        c.phone.msgs.push({ id: rid('m'), thread, from: 'me', text: body, at, after: c.fold.ids[c.fold.ids.length - 1] || '', afterIdx: c.fold.ids.length - 1, seq: c.phone.seq, ts: Date.now(), ...(re && (c.view.threads[thread] || []).some((m) => m.id === re) ? { re: str(re, 120) } : {}) });
        // 본편에만 나온 임시 사람에게 DM을 보내면 사람으로 저장
        const t = splitThread(thread);
        if (t.kind !== 'ch' && t.person.startsWith('x:') && !c.phone.people[t.person] && c.view.people[t.person]) c.phone.people[t.person] = cleanPerson({ ...c.view.people[t.person] });
        await savePhone(c.phone, user);
        return publicState(await ctxOf(chatId, user), user);
      });
    },
    // 반응(내 것만 켜고 끔)·고정: 본편에서 온 메시지에도 붙는다
    async react({ chatId, messageId, emoji }, user) {
      if (!okEmoji(emoji)) throw new Error('이모지가 잘못되었습니다.');
      return serial(user, async () => {
        const c = await ctxOf(chatId, user);
        if (!c.phone) throw new Error('폰이 없습니다.');
        const id = str(messageId, 120);
        const mk = (c.phone.marks[id] ||= { react: {} });
        mk.react ||= {};
        const w = mk.react[emoji] || [];
        mk.react[emoji] = w.includes('me') ? w.filter((x) => x !== 'me') : [...w, 'me'];
        if (!mk.react[emoji].length) delete mk.react[emoji];
        await savePhone(c.phone, user);
        return publicState(await ctxOf(chatId, user), user);
      });
    },
    async pin({ chatId, messageId }, user) {
      return serial(user, async () => {
        const c = await ctxOf(chatId, user);
        if (!c.phone) throw new Error('폰이 없습니다.');
        const id = str(messageId, 120);
        const mk = (c.phone.marks[id] ||= { react: {} });
        mk.pin = !mk.pin;
        mk.pinTs = Date.now();
        await savePhone(c.phone, user);
        return publicState(await ctxOf(chatId, user), user);
      });
    },
    // 폰을 끌 때: 쌓인 폰 흐름을 한 번 정리(기다리지 않음)
    // wait: 버튼으로 눌렀을 때 결과를 기다려 돌려준다(폰을 닫을 때의 정리는 기다리지 않음)
    async recap({ chatId, wait = false }, user) {
      if (!validChat(chatId)) return { started: false };
      if (!wait) { flowRecap(chatId, user, 1); return { started: true }; }
      const result = await flowRecap(chatId, user, 1, { wait: true });
      return { result, state: await publicState(await ctxOf(chatId, user), user) };
    },
    async storyRefresh({ chatId }, user) {
      const result = await storyRefresh(chatId, user, true, { wait: true });
      return { result, state: await publicState(await ctxOf(chatId, user), user) };
    },
    // 세계관 보정: 다시 만들기(모델 1회) · 고쳐 저장 · 현대로(끔)
    async worldMake({ chatId }, user) {
      const result = await worldMake(chatId, user, true, { wait: true });
      return { result, state: await publicState(await ctxOf(chatId, user), user) };
    },
    // 맞춤 지침·게시판: 다시 만들기(모델 1회) · 고쳐 저장(게시판 이름·주제도 맞춤)
    async packMake({ chatId }, user) {
      const result = await packMake(chatId, user, true, { wait: true });
      return { result, state: await publicState(await ctxOf(chatId, user), user) };
    },
    async savePack({ chatId, text }, user) {
      return serial(user, async () => {
        const c = await ctxOf(chatId, user);
        if (!c.phone) throw new Error('폰이 없습니다.');
        const r = parsePack(text);
        c.phone.pack = cleanPack({ ...r, src: 'edit', at: Date.now(), tried: true });
        applyPackBoards(c.phone, c.clock?.min ?? null);
        await savePhone(c.phone, user);
        return publicState(await ctxOf(chatId, user), user);
      });
    },
    async saveWorld({ chatId, text, modern }, user) {
      return serial(user, async () => {
        const c = await ctxOf(chatId, user);
        if (!c.phone) throw new Error('폰이 없습니다.');
        const t = String(text || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean).join('\n');
        c.phone.world = cleanWorld({ text: modern ? '' : t, modern: !!modern || !t, src: 'edit', at: Date.now(), tried: true });
        await savePhone(c.phone, user);
        return publicState(await ctxOf(chatId, user), user);
      });
    },
    // 서랍에서 고치기: 본편 기억(세계·줄거리)·폰 흐름
    async saveDigest({ chatId, world, plot, flow }, user) {
      const lines = (t) => String(t || '').split(/\r?\n/).map((l) => l.replace(/^\s*[-*•]\s*/, '').trim()).filter(Boolean);
      return serial(user, async () => {
        const c = await ctxOf(chatId, user);
        if (!c.phone) throw new Error('폰이 없습니다.');
        if (world != null) c.phone.story.world = lines(world).slice(-14);
        if (plot != null) c.phone.story.plot = lines(plot).slice(-20);
        if (flow != null) c.phone.flow.lines = lines(flow).slice(-40);
        await savePhone(c.phone, user);
        return publicState(await ctxOf(chatId, user), user);
      });
    },
    async clearNotifs({ chatId }, user) {
      return serial(user, async () => {
        const c = await ctxOf(chatId, user);
        if (!c.phone) throw new Error('폰이 없습니다.');
        c.phone.notifs = [];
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
        delete c.phone.marks[messageId];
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
        const r = await publicState(await ctxOf(chatId, user), user);
        chatLog(chatId, user, 'clock', `폰에서 시간 ${fmtSpan(m)} 흐름`, r.clock.min);
        return r;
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
        const r = await publicState(await ctxOf(chatId, user), user);
        if (patch.min != null || patch.place != null) chatLog(chatId, user, 'clock', `시계 맞춤${patch.min != null ? ` ${r.clock.label}` : ''}${patch.place != null ? ` 📍${patch.place}` : ''}`, null);
        return r;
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
        // 다 지우고 저장하면 「정리됨」 표시도 되돌려, [지금 정리하기]가 처음부터 다시 정리한다
        if (!c.phone.memory.notes.length) { c.phone.memory.upto = 0; c.phone.memory.at = 0; }
        await savePhone(c.phone, user);
        return publicState(await ctxOf(chatId, user), user);
      });
    },
    async preview({ chatId }, user) {
      const settings = await loadSettings(user);
      const c = await ctxOf(chatId, user);
      if (!c.phone) return { text: '' };
      return { text: buildInjection({ prompts: settings.prompts, view: c.view, phone: c.phone, fold: c.fold, clock: c.clock, personaName: c.personaName, recentLimit: settings.recentLimit, sns: c.sns, comm: c.comm, news: c.news }) };
    },
    async saveTheme({ chatId, theme, asDefault }, user) {
      return serial(user, async () => {
        const c = await ctxOf(chatId, user);
        if (!c.phone) throw new Error('폰이 없습니다.');
        c.phone.theme = cleanTheme({ ...c.phone.theme, ...theme, user: true });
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
      const result = await proactive(chatId, user, Math.max(0, c.clock.min != null && c.phone.auto.dmAt != null ? c.clock.min - c.phone.auto.dmAt : 0), { wait: true });
      return { result, state: await publicState(await ctxOf(chatId, user), user) };
    },
    async saveBoard({ chatId, board, preset }, user) {
      return serial(user, async () => {
        const c = await ctxOf(chatId, user);
        if (!c.phone) throw new Error('폰이 없습니다.');
        const list = c.phone.comm.boards;
        const i = list.findIndex((b) => b.id === board?.id);
        const base = preset && BOARD_PRESETS[preset] ? BOARD_PRESETS[preset] : {};
        const b = cleanBoard({ ...(i >= 0 ? list[i] : { at: c.clock.min }), ...base, ...board, id: i >= 0 ? list[i].id : undefined });
        if (!b) throw new Error('게시판 이름을 적어 주세요.');
        if (i >= 0 && b.auto && !list[i].auto) b.at = c.clock.min; // 다시 켠 때부터 센다
        if (i >= 0) list[i] = b; else { if (list.length >= 20) throw new Error('게시판은 20개까지예요.'); list.push(b); }
        await savePhone(c.phone, user);
        return { ...(await publicState(await ctxOf(chatId, user), user)), boardId: b.id };
      });
    },
    // 자동 갱신을 한꺼번에 또는 게시판 하나만. boardId가 없으면 모든 게시판
    async saveBoardAuto({ chatId, boardId, auto, every, commEvery }, user) {
      return serial(user, async () => {
        const c = await ctxOf(chatId, user);
        if (!c.phone) throw new Error('폰이 없습니다.');
        if (boardId && !c.phone.comm.boards.some((b) => b.id === boardId)) throw new Error('게시판을 찾지 못했습니다.');
        if (commEvery != null) c.phone.cfg = cleanCfg({ ...c.phone.cfg, commEvery });
        if (auto != null || every != null) c.phone.comm.boards = c.phone.comm.boards.map((b) => {
          if (boardId && b.id !== boardId) return b;
          const n = cleanBoard({ ...b, ...(auto != null ? { auto: !!auto } : {}), ...(every != null ? { every } : {}) });
          if (n.auto && !b.auto) n.at = c.clock.min; // 다시 켠 때부터 센다(켜자마자 몰려 갱신되지 않게)
          return n;
        });
        await savePhone(c.phone, user);
        return publicState(await ctxOf(chatId, user), user);
      });
    },
    async deleteBoard({ chatId, boardId }, user) {
      return serial(user, async () => {
        const c = await ctxOf(chatId, user);
        c.phone.comm.boards = c.phone.comm.boards.filter((b) => b.id !== boardId);
        c.phone.comm.posts = c.phone.comm.posts.filter((q) => q.board !== boardId);
        await savePhone(c.phone, user);
        return publicState(await ctxOf(chatId, user), user);
      });
    },
    // 본편 글 하나의 반응 불러오기(모델 1회, 뒤에서 — 화면 요청은 30초에 끊긴다)
    async storyReact({ chatId, postId }, user) {
      const c = await ctxOf(chatId, user);
      const p = [...c.sns, ...c.comm].find((x) => x.id === postId && x.src === 'story');
      if (!p) throw new Error('글을 찾지 못했습니다.');
      if (!p.seeded) storyReact(chatId, user, p.msgId, p.id).catch((e) => log('warn', `본편 글 반응 실패 — ${e?.message || e}`));
      return { started: true };
    },
    // 글 안의 「반응 더 부르기」(모델 1회, 뒤에서): 본편 글의 첫 반응 / 답이 없는 내 댓글 / 내 글의 첫 반응 / 이어지는 반응
    async reactMore({ chatId, app, postId }, user) {
      const c = await ctxOf(chatId, user);
      const p = (app === 'sns' ? c.sns : c.comm).find((x) => x.id === postId);
      if (!p) throw new Error('글을 찾지 못했습니다.');
      if (snsBusy.get(`${user}:${chatId}`)?.has(postId)) return { started: false };
      const mine = p.comments.at(-1)?.from === 'me';
      if (p.src === 'story' && !p.seeded && !mine) { storyReact(chatId, user, p.msgId, p.id).catch((e) => log('warn', `본편 글 반응 실패 — ${e?.message || e}`)); return { started: true }; }
      (app === 'sns' ? snsReact : commReact)(chatId, user, postId, mine ? 'comment' : p.from === 'me' && !p.comments.length ? 'post' : 'more');
      return { started: true };
    },
    // 커뮤니티 글 고치기(누가 쓴 글이든). 본편에서 온 글은 폰에 보이는 것만 바뀐다
    async commEdit({ chatId, postId, title, text }, user) {
      const t = str(title, 120).trim();
      if (!t) throw new Error('제목을 적어 주세요.');
      return serial(user, async () => {
        const c = await ctxOf(chatId, user);
        const p = commTarget(c, postId);
        if (!p) throw new Error('글을 찾지 못했습니다.');
        const next = { title: t, text: str(text, 6000).trim() };
        if (String(postId).startsWith('s:')) p.edit = next; else Object.assign(p, next);
        await savePhone(c.phone, user);
        return publicState(await ctxOf(chatId, user), user);
      });
    },
    // 뉴스 고치기: 헤드라인·요약, 열어 본 기사면 본문도. 목록에서 밀려난 기사는 페이지만 고친다
    async newsEdit({ chatId, newsId, title, desc, body }, user) {
      const t = str(title, 120).trim();
      if (!t) throw new Error('제목을 적어 주세요.');
      return serial(user, async () => {
        const c = await ctxOf(chatId, user);
        const web = c.phone?.web;
        const n = c.news.find((x) => x.id === newsId);
        const pg = web?.pages.find((x) => x.key === `n:${newsId}`);
        if (!n && !pg) throw new Error('뉴스를 찾지 못했습니다.');
        const next = { title: t, desc: str(desc, 300).trim() };
        const raw = c.fold.news.find((x) => `s:${x.msgId}:${x.line}` === newsId);
        if (n?.from === 'story') web.newsEdit[newsId] = { sig: postSig(raw.src, raw.title, raw.desc), ...next };
        else if (n) Object.assign(web.news.find((x) => x.id === newsId), next);
        if (pg) Object.assign(pg, next, typeof body === 'string' && body.trim() ? { body: str(body, 8000).trim() } : {});
        await savePhone(c.phone, user);
        return publicState(await ctxOf(chatId, user), user);
      });
    },
    async commRefresh({ chatId, boardId }, user) {
      commRefresh(chatId, user, boardId);
      return { started: true };
    },
    async commRefreshAll({ chatId }, user) {
      commRefreshAll(chatId, user);
      return { started: true };
    },
    async commPost({ chatId, boardId, title, text }, user) {
      const t = str(title, 120).trim();
      if (!t) throw new Error('제목을 적어 주세요.');
      const id = await serial(user, async () => {
        const settings = await loadSettings(user);
        const c = await ctxOf(chatId, user);
        const b = c.phone?.comm.boards.find((x) => x.id === boardId);
        if (!b) throw new Error('게시판을 찾지 못했습니다.');
        if (settings.sendMinutes) logAdd(c.phone, c.fold, settings.sendMinutes, '커뮤니티');
        c.phone.seq += 1;
        const post = cleanCPost({ board: b.id, from: 'me', shown: commName(b, c.view, c.phone, 'me', ''), title: t, text: str(text, 6000), at: c.clock.known ? c.clock.min + settings.sendMinutes : null, after: c.fold.ids[c.fold.ids.length - 1] || '', afterIdx: c.fold.ids.length - 1, seq: c.phone.seq, ts: Date.now() });
        c.phone.comm.posts.push(post);
        await savePhone(c.phone, user);
        return post.id;
      });
      commReact(chatId, user, id, 'post');
      return { ...(await publicState(await ctxOf(chatId, user), user)), postId: id };
    },
    async commUp({ chatId, postId }, user) {
      return serial(user, async () => {
        const c = await ctxOf(chatId, user);
        const t = commTarget(c, postId);
        if (!t) throw new Error('글을 찾지 못했습니다.');
        t.upped = !t.upped;
        t.up = Math.max(0, (t.up || 0) + (t.upped ? 1 : -1));
        await savePhone(c.phone, user);
        return publicState(await ctxOf(chatId, user), user);
      });
    },
    async commComment({ chatId, postId, text }, user) {
      const body = str(text, 1500).trim();
      if (!body) throw new Error('댓글이 비었습니다.');
      const r = await serial(user, async () => {
        const settings = await loadSettings(user);
        const c = await ctxOf(chatId, user);
        const t = commTarget(c, postId);
        const q = c.comm.find((x) => x.id === postId);
        const b = q && c.phone.comm.boards.find((x) => x.id === q.board);
        if (!t || !b) throw new Error('글을 찾지 못했습니다.');
        if (settings.sendMinutes) logAdd(c.phone, c.fold, settings.sendMinutes, '커뮤니티 댓글');
        t.comments.push({ id: rid('k'), from: 'me', shown: commName(b, c.view, c.phone, 'me', ''), text: body, at: c.clock.known ? c.clock.min + settings.sendMinutes : null });
        await savePhone(c.phone, user);
        return publicState(await ctxOf(chatId, user), user);
      });
      commReact(chatId, user, postId, 'comment');
      return r;
    },
    async commDelete({ chatId, postId, commentId }, user) {
      return serial(user, async () => {
        const c = await ctxOf(chatId, user);
        if (commentId) { const t = commTarget(c, postId); if (t) t.comments = t.comments.filter((k) => k.id !== commentId); }
        else c.phone.comm.posts = c.phone.comm.posts.filter((x) => x.id !== postId);
        await savePhone(c.phone, user);
        return publicState(await ctxOf(chatId, user), user);
      });
    },
    // ── 웹 ──
    async webSearch({ chatId, q }, user) {
      const query = str(q, 100).trim();
      if (!query) throw new Error('검색어를 적어 주세요.');
      const id = await serial(user, async () => {
        const c = await ctxOf(chatId, user);
        if (!c.phone) throw new Error('폰이 없습니다.');
        c.phone.seq += 1;
        const srch = { id: rid('w'), q: query, results: [], at: c.clock.min, seq: c.phone.seq, ts: Date.now() };
        c.phone.web.searches.push(srch);
        c.phone.web.searches = c.phone.web.searches.slice(-100);
        await savePhone(c.phone, user);
        return srch.id;
      });
      webSearch(chatId, user, id);
      return { ...(await publicState(await ctxOf(chatId, user), user)), searchId: id };
    },
    async webRetry({ chatId, searchId, pageId }, user) {
      if (searchId) webSearch(chatId, user, searchId);
      if (pageId) webPage(chatId, user, pageId);
      return { started: true };
    },
    // 열기: 검색 결과(searchId+idx) / 뉴스(newsId) / 주소(addr). 이미 연 페이지면 그것을 돌려준다
    async webOpen({ chatId, searchId, idx, newsId, addr }, user) {
      const r = await serial(user, async () => {
        const c = await ctxOf(chatId, user);
        if (!c.phone) throw new Error('폰이 없습니다.');
        const web = c.phone.web;
        let key, base;
        if (newsId) {
          const n = c.news.find((x) => x.id === newsId);
          if (!n) throw new Error('뉴스를 찾지 못했습니다.');
          key = `n:${newsId}`; base = { title: n.title, site: n.src, desc: n.desc, q: '' };
        } else if (searchId) {
          const sr = web.searches.find((x) => x.id === searchId);
          const it = sr?.results[clampInt(idx, 0, 9, 0)];
          if (!it) throw new Error('검색 결과를 찾지 못했습니다.');
          key = `r:${it.site}|${it.title}`; base = { title: it.title, site: it.site, desc: it.desc, q: sr.q };
        } else {
          const a = str(addr, 100).trim();
          if (!a) throw new Error('주소를 적어 주세요.');
          key = `a:${a.toLowerCase()}`; base = { title: a, site: a.replace(/^https?:\/\//, '').split('/')[0], desc: '', q: a };
        }
        const old = web.pages.find((x) => x.key === key);
        c.phone.seq += 1;
        if (old) { old.seq = c.phone.seq; old.at = c.clock.min; web.pages = [...web.pages.filter((x) => x !== old), old]; await savePhone(c.phone, user); return { id: old.id, need: !old.body }; }
        const pg = { id: rid('p'), key, ...base, body: '', mark: false, at: c.clock.min, seq: c.phone.seq, ts: Date.now() };
        web.pages.push(pg);
        web.pages = web.pages.filter((x, i, l) => x.mark || i >= l.length - 200);
        await savePhone(c.phone, user);
        return { id: pg.id, need: true };
      });
      if (r.need) webPage(chatId, user, r.id);
      return { ...(await publicState(await ctxOf(chatId, user), user)), pageId: r.id };
    },
    async webMark({ chatId, pageId }, user) {
      return serial(user, async () => {
        const c = await ctxOf(chatId, user);
        const pg = c.phone?.web.pages.find((x) => x.id === pageId);
        if (pg) { pg.mark = !pg.mark; await savePhone(c.phone, user); }
        return publicState(await ctxOf(chatId, user), user);
      });
    },
    // 기록 지우기: 검색 하나 / 페이지 하나 / 전부(즐겨찾기는 남김)
    async webDelete({ chatId, searchId, pageId, all }, user) {
      return serial(user, async () => {
        const c = await ctxOf(chatId, user);
        const web = c.phone.web;
        if (all) { web.searches = []; web.pages = web.pages.filter((x) => x.mark); }
        if (searchId) web.searches = web.searches.filter((x) => x.id !== searchId);
        if (pageId) web.pages = web.pages.filter((x) => x.id !== pageId);
        await savePhone(c.phone, user);
        return publicState(await ctxOf(chatId, user), user);
      });
    },
    async newsRefresh({ chatId }, user) {
      newsRefresh(chatId, user);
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
      connCache.delete(user); // 새로 만든 연결도 보이게
      const settings = await loadSettings(user);
      return { settings, connections: (await connList(user)).map((x) => ({ id: x.id, name: x.name, model: x.model || '' })), kindState: await kindState(user, settings) };
    },
    // 본편 프리셋 목록·블록(서랍에서 블록별·종류별로 고르기). 권한 「presets」 필요
    async presets(_p, user) {
      try {
        const r = await api.presets.list({ limit: 200, userId: user });
        return { presets: (r?.data || []).map((p) => ({ id: p.id, name: p.name || p.id })) };
      } catch (e) { throw new Error(`프리셋을 못 읽었어요(확장 권한 「presets」 확인) — ${e?.message || e}`); }
    },
    async presetBlocks({ presetId }, user) {
      presetCache.delete(`${user}:${presetId}`);
      const p = await presetGet(user, str(presetId, 80));
      if (!p) throw new Error('프리셋을 찾지 못했어요.');
      const cut = (t, n) => (t.length > n ? `${t.slice(0, n)}…` : t);
      return { preset: { id: p.id, name: p.name }, blocks: (Array.isArray(p.prompt_order) ? p.prompt_order : []).filter(usableBlock).map((b) => ({ id: b.id, name: b.name || '(이름 없음)', enabled: b.enabled !== false, size: b.content.length, preview: cut(b.content, 300) })) };
    },
    // 지침: 기본값·설명·지금 덮어쓴 것
    async prompts(_p, user) {
      return { defaults: PROMPTS, info: PROMPT_INFO, current: (await loadSettings(user)).prompts };
    },
    async savePrompt({ key, text }, user) {
      if (!PROMPTS[key]) throw new Error('unknown prompt');
      const cur = await loadSettings(user);
      const prompts = { ...cur.prompts, [key]: text == null ? '' : String(text) };
      const s = cleanSettings({ ...cur, prompts });
      await writeJson(SETTINGS, s, user);
      return { current: s.prompts };
    },
    async saveSettings({ settings }, user) {
      const s = cleanSettings({ ...(await loadSettings(user)), ...settings });
      await writeJson(SETTINGS, s, user);
      connCache.delete(user);
      return { settings: s, kindState: await kindState(user, s) };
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
  const unlog = (list) => (Array.isArray(list) ? list.map((m) => {
    if (!m) return m;
    if (typeof m.content === 'string') return hasLog(m.content) ? { ...m, content: stripLog(m.content) } : m;
    if (Array.isArray(m.content) && m.content.some((x) => x?.type === 'text' && hasLog(x.text))) return { ...m, content: m.content.map((x) => (x?.type === 'text' && hasLog(x.text) ? { ...x, text: stripLog(x.text) } : x)) };
    return m;
  }) : list);
  const intercept = async (messages, context) => {
    messages = unlog(messages);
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
      const text = buildInjection({ prompts: settings.prompts, view: c.view, phone: c.phone, fold: c.fold, clock: c.clock, personaName: persona?.name || c.personaName, recentLimit: settings.recentLimit, sns: c.sns, comm: c.comm, news: c.news });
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
      if (ctx?.origin !== 'render' || typeof ctx.content !== 'string' || (!hasBlock(ctx.content) && !hasLog(ctx.content))) return undefined;
      const lines = logLines(ctx.content);
      let body = stripLog(ctx.content);
      if (hasBlock(body)) { const note = blockSummary(body); body = `${stripBlocks(body)}${note ? `\n\n*${note}*` : ''}`; }
      return { content: lines.length ? renderLog(addLog(body, lines)) : body };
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
          api.userStorage.exists(phonePath(chatId), userId).then((has) => { if (has) return Promise.all([autoTick(chatId, userId), storyReact(chatId, userId, payload.messageId)]); }).catch((e) => log('warn', `자동 처리 실패 — ${e?.message || e}`));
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
