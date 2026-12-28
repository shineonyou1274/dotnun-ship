// herdr 칸을 승무원에게 연결하고, 끝난 일을 화물칸 상자로 쌓는다.
// herdr에는 아무것도 보내지 않는다. 읽어 온 상태만 가지고 계산한다.
//
// 연결 규칙 (crew.config.json):
//   - agents가 있는 승무원: 그 종류의 에이전트가 도는 칸 가운데 먼저 열린 칸 하나
//   - newChat이 true인 승무원: '새 대화' 버튼으로 연 칸 가운데 가장 나중에 연 칸 하나
//     (새 대화를 또 열면 승무원이 새 칸으로 옮겨 가고, 이전 칸은 닫지 않고 '못 태운 칸'에 남는다)
//     (버튼으로 연 칸의 id는 newchat-panes.json에 적어 두어, 서버를 다시 켜도 기억한다)
//   - 짝이 없거나 자리가 찬 칸은 '못 태운 칸'으로 남는다

const fs = require('fs');
const path = require('path');

const CONFIG_PATH = path.join(__dirname, 'crew.config.json');
const MAX_BOXES = 200;

// 설정의 color → 그림 파일 이름 앞부분 (images/cut/<이름>_working.png …)
const SPRITES = { 분홍: 'pink', 초록: 'jini', 파랑: 'blue', 노랑: 'yellow', 연보라: 'jemini', 주황: 'orange', 청록: 'teal', 빨강: 'red' };
const ROOMS = ['topLeft', 'topRight', 'bottomLeft', 'bottomRight', 'bridge'];

let config = { crew: [] };
let configMtime = 0;
let configError = null;

// 메모장이 파일 맨 앞에 붙이는 표시(BOM)는 떼고 읽는다.
const readConfigFile = () => fs.readFileSync(CONFIG_PATH, 'utf8').replace(/^\uFEFF/, '');

// 설정 파일이 바뀌었으면 다시 읽는다. 잘못 고쳐도 서버가 죽지 않게 이전 값을 유지한다.
function loadConfig() {
  try {
    const mtime = fs.statSync(CONFIG_PATH).mtimeMs;
    if (mtime === configMtime) return;
    const parsed = JSON.parse(readConfigFile());
    if (!Array.isArray(parsed.crew)) throw new Error('crew 목록이 없습니다.');
    const ids = new Set();
    for (const c of parsed.crew) {
      if (!c.id || ids.has(c.id)) throw new Error(`id가 없거나 겹칩니다: ${c.id}`);
      ids.add(c.id);
      if (!SPRITES[c.color]) throw new Error(`${c.id}의 color는 ${Object.keys(SPRITES).join('·')} 중 하나여야 합니다.`);
      if (!ROOMS.includes(c.room)) throw new Error(`${c.id}의 room은 ${ROOMS.join('·')} 중 하나여야 합니다.`);
      if (!c.newChat && !c.external && !(Array.isArray(c.agents) && c.agents.length)) throw new Error(`${c.id}에 agents, newChat, external 중 하나가 필요합니다.`);
    }
    if (parsed.newChatAgent != null && !/^[a-z][a-z0-9_-]{0,31}$/.test(parsed.newChatAgent)) throw new Error('newChatAgent는 claude, codex처럼 영문 소문자 이름이어야 합니다.');
    if (parsed.newChatAgents != null && !(Array.isArray(parsed.newChatAgents) && parsed.newChatAgents.every((k) => /^[a-z][a-z0-9_-]{0,31}$/.test(k)))) throw new Error('newChatAgents는 ["claude", "codex"]처럼 영문 소문자 이름 목록이어야 합니다.');
    if (parsed.projects != null) {
      if (!Array.isArray(parsed.projects)) throw new Error('projects는 목록이어야 합니다.');
      for (const p of parsed.projects)
        if (!p || typeof p.name !== 'string' || !p.name || typeof p.path !== 'string' || !p.path) throw new Error('projects의 각 항목에는 name과 path가 필요합니다.');
    }
    config = parsed;
    configMtime = mtime; // 잘 읽었을 때만 기억한다 (저장되는 도중에 읽었으면 다음에 다시 읽는다)
    configError = null;
  } catch (e) {
    configError = `crew.config.json을 읽지 못했습니다: ${e.message}`;
  }
}

const POSE = { working: 'working', blocked: 'blocked', idle: 'resting', done: 'resting' };

const assigned = new Map(); // 칸 id → 승무원 id (칸이 닫히거나 짝이 안 맞게 될 때까지 유지)
const reserved = new Set(); // '새 대화'로 방금 연 칸: 에이전트가 감지되기 전에도 연결을 유지한다
const lastStatus = new Map(); // 칸 id → 직전 상태
const boxes = []; // 화물칸 상자 (서버를 끄면 비워진다)
let boxSeq = 0;

// '새 대화' 버튼으로 연 칸 id 목록. herdr가 아니라 이 폴더의 파일에만 적는다.
const NEWCHAT_PATH = path.join(__dirname, 'newchat-panes.json');
// 시연 모드의 가짜 칸 때문에 진짜 목록이 지워지지 않게, 시연에서는 이 파일을 읽지도 쓰지도 않는다.
const DEMO = process.argv.includes('--demo');
let newChatPanes = new Set();
if (!DEMO) try {
  newChatPanes = new Set(JSON.parse(fs.readFileSync(NEWCHAT_PATH, 'utf8')));
} catch {
  // 파일이 없으면 빈 목록으로 시작한다.
}
function saveNewChatPanes() {
  if (DEMO) return;
  fs.writeFileSync(NEWCHAT_PATH, JSON.stringify([...newChatPanes]));
}

const isNewChatPane = (z) => newChatPanes.has(z.id);

// 이 칸이 이 승무원의 짝인가 (external 승무원은 칸을 맡지 않는다)
function matches(member, z) {
  if (member.external) return false;
  if (member.newChat) return isNewChatPane(z);
  return !isNewChatPane(z) && member.agents.includes(z.agent);
}

function update(state) {
  loadConfig();
  for (const z of state.zones) if (z.agent) reserved.delete(z.id);
  for (const id of reserved) if (!state.zones.some((z) => z.id === id)) reserved.delete(id);
  if (state.herdr.running) {
    // 닫힌 칸은 목록에서 지운다.
    const gone = [...newChatPanes].filter((id) => !reserved.has(id) && !state.zones.some((z) => z.id === id));
    if (gone.length) {
      for (const id of gone) newChatPanes.delete(id);
      saveNewChatPanes();
    }
  }

  // 에이전트가 있는 칸(과 방금 연 칸)을 먼저 열린 순서로 본다. 터미널 id가 열린 순서대로 커진다.
  const agentZones = state.zones
    .filter((z) => z.agent || reserved.has(z.id))
    .sort((a, b) => String(a.terminalId).length - String(b.terminalId).length || (String(a.terminalId) < String(b.terminalId) ? -1 : 1));
  const zoneById = new Map(agentZones.map((z) => [z.id, z]));
  const memberById = new Map(config.crew.map((c) => [c.id, c]));

  // 닫힌 칸, 짝이 안 맞게 된 연결을 푼다.
  for (const [paneId, crewId] of assigned) {
    const z = zoneById.get(paneId);
    const member = memberById.get(crewId);
    if (!z || !member || !matches(member, z)) assigned.delete(paneId);
  }
  for (const paneId of lastStatus.keys()) if (!zoneById.has(paneId)) lastStatus.delete(paneId);

  // '새 대화'를 맡은 승무원은 버튼으로 연 칸 가운데 가장 나중에 연 칸으로 옮긴다.
  const newChatOwner = config.crew.find((c) => c.newChat);
  const openNewChat = [...newChatPanes].filter((id) => zoneById.has(id));
  if (newChatOwner && openNewChat.length) {
    const newest = openNewChat[openNewChat.length - 1];
    for (const [paneId, crewId] of assigned) if (crewId === newChatOwner.id && paneId !== newest) assigned.delete(paneId);
    assigned.set(newest, newChatOwner.id);
  }

  // 빈 승무원에게 짝이 맞는 칸 가운데 먼저 열린 칸을 붙인다.
  for (const member of config.crew) {
    if ([...assigned.values()].includes(member.id)) continue;
    const z = agentZones.find((x) => !assigned.has(x.id) && matches(member, x));
    if (z) assigned.set(z.id, member.id);
  }
  const waiting = agentZones.filter((z) => !assigned.has(z.id)).map((z) => `${z.id} (${z.agent})`);

  // 일하던 칸이 쉬는 상태로 바뀌면 일이 끝난 것으로 보고 상자를 하나 쌓는다.
  const byCrew = new Map();
  for (const z of agentZones) {
    const member = memberById.get(assigned.get(z.id));
    const before = lastStatus.get(z.id);
    if (member && before === 'working' && (z.status === 'idle' || z.status === 'done')) {
      boxes.push({ n: ++boxSeq, crewId: member.id, crewName: member.name, sprite: SPRITES[member.color], paneId: z.id, at: Date.now() });
      if (boxes.length > MAX_BOXES) boxes.shift();
    }
    lastStatus.set(z.id, z.status);
    if (member) byCrew.set(member.id, z);
  }

  const crew = config.crew.map((c) => {
    const z = byCrew.get(c.id);
    if (c.external) {
      const x = externals.get(c.id);
      return {
        id: c.id, name: c.name, room: c.room, sprite: SPRITES[c.color], agentLabel: c.agentLabel || '외부 연결',
        newChat: false, external: true, paneId: null, agent: null,
        status: x ? x.state : null,
        statusKo: x ? EXTERNAL_KO[x.state] : '소식 없음',
        pose: x ? POSE[x.state] : 'base',
        cwd: null,
        message: x ? x.message : '', task: x ? x.task : '', updatedAt: x ? x.updatedAt : null,
      };
    }
    return {
      id: c.id,
      name: c.name,
      room: c.room,
      sprite: SPRITES[c.color],
      // '새 대화' 칸은 어떤 AI로 열었는지에 따라 이름표가 달라진다.
      agentLabel: c.newChat && z && z.agent ? `${(c.agentLabel || '새 대화').split(' · ')[0]} · ${KIND_LABEL[z.agent] || z.agent}` : c.agentLabel || (c.agents || []).join('/') || '새 대화',
      newChat: !!c.newChat,
      paneId: z ? z.id : null,
      agent: z ? z.agent || 'claude' : null,
      status: z ? z.status : null,
      statusKo: !z ? '연결된 칸 없음' : z.agent ? z.statusKo : '여는 중',
      pose: z && z.agent ? POSE[z.status] || 'base' : 'base',
      cwd: z ? z.cwd : null,
    };
  });

  // '새 대화'에서 고를 수 있는 폴더: 설정의 projects + 지금 열려 있는 칸들의 작업 폴더
  projects = (config.projects || []).map((p) => ({ name: p.name, path: p.path }));
  for (const z of state.zones) {
    if (!z.cwd || projects.some((p) => samePath(p.path, z.cwd))) continue;
    projects.push({ name: path.win32.basename(z.cwd) || z.cwd, path: z.cwd });
  }

  return { crew, waiting, cargo: { total: boxSeq, boxes: boxes.slice(-24) }, configError, projects, newChatAgents: newChatAgents() };
}

// 승무원에게 지금 연결된 칸 id (없으면 null)
function paneOf(crewId) {
  for (const [paneId, id] of assigned) if (id === crewId) return paneId;
  return null;
}

// 외부(webhook) 승무원: 터미널 칸 없이, 바깥에서 알려 준 상태만 보여 준다. 서버를 끄면 비워진다.
const EXTERNAL_KO = { working: '일하는 중', idle: '쉬는 중', done: '끝남' };
const externals = new Map(); // 승무원 id → { state, message, task, updatedAt }
const externalLog = new Map(); // 승무원 id → 최근 소식 목록
function externalMember(crewId) {
  loadConfig();
  return config.crew.find((c) => c.id === crewId && c.external) || null;
}
function getExternal(crewId) {
  if (!externalMember(crewId)) return null;
  return externals.get(crewId) || { state: null, message: '', task: '', updatedAt: null };
}
function setExternal(crewId, { state, message, task }) {
  const member = externalMember(crewId);
  if (!member) return null;
  const before = externals.get(crewId);
  const now = { state, message, task, updatedAt: new Date().toISOString() };
  externals.set(crewId, now);
  const log = externalLog.get(crewId) || [];
  log.push(now);
  if (log.length > 50) log.shift();
  externalLog.set(crewId, log);
  // 일하다가 끝나면 화물칸에 상자를 하나 쌓는다.
  if (before && before.state === 'working' && state !== 'working') {
    boxes.push({ n: ++boxSeq, crewId: member.id, crewName: member.name, sprite: SPRITES[member.color], paneId: '외부', at: Date.now() });
    if (boxes.length > MAX_BOXES) boxes.shift();
  }
  return now;
}
function externalHistory(crewId) {
  return externalMember(crewId) ? externalLog.get(crewId) || [] : null;
}

// '새 대화' 버튼이 맡길 승무원 (설정에서 newChat이 true인 첫 승무원, 없으면 null)
function newChatMember() {
  loadConfig();
  return config.crew.find((c) => c.newChat) || null;
}

// '새 대화'로 연 칸을 승무원에게 미리 붙여 둔다. 그 승무원의 이전 연결은 푼다(칸은 그대로 둔다).
function reserve(paneId, crewId) {
  for (const [p, c] of assigned) if (c === crewId) assigned.delete(p);
  assigned.set(paneId, crewId);
  reserved.add(paneId);
  newChatPanes.add(paneId);
  saveNewChatPanes();
}

// 새 대화를 열 작업 폴더 (설정 파일의 newChatCwd, 비어 있으면 사용자 홈 폴더)
function newChatCwd() {
  loadConfig();
  return config.newChatCwd || require('os').homedir();
}

// 화면에서 승무원 이름을 바꾼다. crew.config.json의 name만 고친다(다른 줄의 모양은 그대로 둔다).
function rename(crewId, name) {
  const raw = readConfigFile();
  const parsed = JSON.parse(raw);
  const member = (parsed.crew || []).find((c) => c.id === crewId);
  if (!member) throw new Error('그런 승무원이 없습니다.');
  member.name = name;
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`("id"\\s*:\\s*${esc(JSON.stringify(crewId))}\\s*,\\s*"name"\\s*:\\s*)"(?:[^"\\\\]|\\\\.)*"`);
  let out = raw.replace(re, (_m, head) => head + JSON.stringify(name));
  let ok = false;
  try {
    ok = JSON.parse(out).crew.find((c) => c.id === crewId).name === name;
  } catch {
    ok = false;
  }
  if (!ok) out = JSON.stringify(parsed, null, 2) + '\n'; // 줄 모양이 달라 못 찾았으면 파일 전체를 다시 쓴다
  fs.writeFileSync(CONFIG_PATH, out);
}

// 화면이 보낸 폴더가 고를 수 있는 목록에 있는 것인지 확인하고, 목록에 적힌 경로를 돌려준다(없으면 null).
// 화면에서 아무 경로나 보내 칸을 열지 못하게 하려는 것이다.
let projects = [];
const samePath = (a, b) => String(a).replace(/[\\/]+$/, '').toLowerCase() === String(b).replace(/[\\/]+$/, '').toLowerCase();
function projectPath(asked) {
  const hit = projects.find((p) => samePath(p.path, asked));
  return hit ? hit.path : null;
}

// '새 대화' 버튼이 실행할 에이전트 종류 (설정 파일의 newChatAgent, 비어 있으면 claude)
function newChatAgent() {
  loadConfig();
  return config.newChatAgent || 'claude';
}

// '새 대화'를 열 때 고를 수 있는 AI 목록: 설정의 newChatAgents, 없으면 기본 AI + 승무원들이 맡는 종류.
// 화면이 보낸 종류는 이 목록에 있을 때만 쓴다.
const KIND_LABEL = { claude: 'Claude Code', codex: 'Codex', gemini: 'Gemini', agy: 'Antigravity', opencode: 'opencode' };
function newChatAgents() {
  let kinds = Array.isArray(config.newChatAgents) && config.newChatAgents.length
    ? config.newChatAgents
    : [config.newChatAgent || 'claude', ...config.crew.flatMap((c) => c.agents || [])];
  // 기본 AI(newChatAgent)가 목록에 있으면 맨 앞에 둔다. 화면은 맨 앞의 것을 먼저 고른다.
  const main = config.newChatAgent || 'claude';
  if (kinds.includes(main)) kinds = [main, ...kinds];
  return [...new Set(kinds)].map((kind) => ({ kind, label: KIND_LABEL[kind] || kind }));
}
function newChatKind(asked) {
  loadConfig();
  return newChatAgents().some((a) => a.kind === asked) ? asked : null;
}

// external 승무원 id 목록 (전용 입구가 어느 자리를 받을지 정할 때 쓴다)
function externalIds() {
  loadConfig();
  return config.crew.filter((c) => c.external).map((c) => c.id);
}

module.exports = { update, paneOf, newChatMember, reserve, newChatCwd, newChatAgent, projectPath, rename, getExternal, setExternal, externalHistory, externalIds, newChatKind };
