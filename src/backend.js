import {
  cleanPhone, cleanMe, cleanPerson, cleanServer, foldChat, buildView, clockNow, logAdd, logSet, threadKey, splitThread, participants,
  parseReply, buildReplyMessages, buildInjection, organizeTargets, buildOrganizeMessages, parseNotes, recentStoryText, stripBlocks,
  hasBlock, blockSummary, parseStoryTime, fmtFull, fmtLabel, fmtSpan, clampInt, str, rid, colorOf, findPerson, threadTitle, storyCastOf, storyMet, metBy, dramaturgOf,
  cleanTheme, buildSnsView, parseFeed, parseReactions, buildFeedMessages, buildReactMessages, snsAuthor, cleanPost,
  cleanCfg, updateCrowd, buildProactiveMessages, parseBlock, isMeName, findServer, snsCast,
  cleanBoard, boardEvery, cleanCPost, buildCommView, parseBoard, parseCommReactions, buildBoardMessages, buildCommReactMessages, commAuthor, commName, BOARD_PRESETS,
  buildStoryReactMessages, parseStoryReactions, isFanName, postSig,
  buildNewsView, parseResults, parseNews, parsePage, webPeople, buildSearchMessages, buildPageMessages, buildNewsMessages,
  hasLog, stripLog, addLog, renderLog, logLines, okEmoji, cleanNotif, snsName, fmtHM,
  PROMPTS, PROMPT_INFO, cleanPrompts,
  overusedOf, KINDS, KIND_IDS, cleanKinds, cleanPresetPicks, usableBlock, presetText, systemExtras, addSystem, isCnModel, personCard,
  FLOW_AUTO, flowPending, flowInput, buildFlowMessages, storyTargets, buildStoryMessages, parseStory, storyContext, cleanStory,
  cleanWorld, parseWorldGuide, worldBlock, buildWorldMessages, cleanPack, parsePack, packNote, buildPackMessages, worldSourceText, PACK_ROLES, PACK_BOARD,
} from './core.js';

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
