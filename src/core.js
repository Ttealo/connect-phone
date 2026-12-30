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
