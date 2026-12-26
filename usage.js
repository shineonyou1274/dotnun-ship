// 사용량 확인
//  1) 오늘 쓴 토큰: 각 AI 도구가 이 PC에 남기는 기록 파일을 읽기만 한다. herdr와는 상관없다.
//     (herdr 칸뿐 아니라 이 PC에서 그 도구를 쓴 모든 대화가 합쳐진다)
//  2) 한도: 칸에 보여 달라는 명령(Claude Code의 /usage)을 보내고 나온 화면을 읽는다.
//     칸에 글을 보내는 일이라 server.js의 '한도 확인' 버튼에서만 부른다. 여기서는 읽은 글을 풀어내기만 한다.

const fs = require('fs');
const os = require('os');
const path = require('path');

const HOME = os.homedir();
const midnight = () => new Date(new Date().setHours(0, 0, 0, 0)).getTime();

// ---------- Claude Code: ~/.claude/projects/ 아래의 *.jsonl ----------
// 심부름꾼(서브 에이전트)의 기록은 대화별 폴더 안쪽(<대화>/subagents/…)에 따로 남으므로 하위 폴더까지 찾는다.
function jsonlUnder(dir) {
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return []; }
  return entries.flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? jsonlUnder(p) : e.name.endsWith('.jsonl') ? [p] : [];
  });
}
const claudeFiles = new Map(); // 파일 → { mtime, size, rows:[{at, id, tokens, cacheRead}] }
function readClaude(since) {
  const root = path.join(HOME, '.claude', 'projects');
  const seen = new Set();
  let tokens = 0, cacheRead = 0, messages = 0;
  for (const dir of fs.readdirSync(root)) {
    for (const file of jsonlUnder(path.join(root, dir))) {
      let st;
      try { st = fs.statSync(file); } catch { continue; }
      if (st.mtimeMs < since) continue;
      let hit = claudeFiles.get(file);
      if (!hit || hit.mtime !== st.mtimeMs || hit.size !== st.size) {
        const rows = [];
        for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
          if (!line.includes('"usage"')) continue;
          let j;
          try { j = JSON.parse(line); } catch { continue; }
          const u = j.message && j.message.usage;
          if (!u || j.type !== 'assistant') continue;
          rows.push({ at: Date.parse(j.timestamp) || 0, id: (j.message.id || '') + ':' + (j.requestId || ''),
            tokens: (u.input_tokens || 0) + (u.output_tokens || 0) + (u.cache_creation_input_tokens || 0), cacheRead: u.cache_read_input_tokens || 0 });
        }
        hit = { mtime: st.mtimeMs, size: st.size, rows };
        claudeFiles.set(file, hit);
      }
      for (const r of hit.rows) {
        if (r.at < since || seen.has(r.id)) continue; // 같은 답이 여러 줄로 적혀 있어 한 번만 센다
        seen.add(r.id);
        tokens += r.tokens; cacheRead += r.cacheRead; messages++;
      }
    }
  }
  return { tokens, note: `답 ${messages}번 · 다시 읽은 캐시 ${cacheRead.toLocaleString('ko-KR')}` };
}

// ---------- Codex, opencode: 각 도구의 기록 DB(SQLite)를 읽기 전용으로 연다 ----------
function query(file, sql, ...args) {
  const { DatabaseSync } = require('node:sqlite'); // Node 22.5 이상
  const db = new DatabaseSync(file, { readOnly: true });
  try { return db.prepare(sql).all(...args); } finally { db.close(); }
}
function readCodex(since) {
  const file = path.join(HOME, '.codex', 'state_5.sqlite');
  if (!fs.existsSync(file)) throw new Error('기록 파일이 없습니다.');
  const rows = query(file, 'SELECT updated_at, tokens_used FROM threads WHERE tokens_used > 0');
  // updated_at이 초 단위인지 밀리초 단위인지에 상관없이 비교한다.
  const today = rows.filter((r) => (r.updated_at < 1e11 ? r.updated_at * 1000 : r.updated_at) >= since);
  return { tokens: today.reduce((a, r) => a + r.tokens_used, 0), note: `오늘 이어 간 대화 ${today.length}개의 누적 (어제부터 이어진 대화는 어제 몫도 포함)` };
}
function readOpencode(since) {
  const file = path.join(HOME, '.local', 'share', 'opencode', 'opencode.db');
  if (!fs.existsSync(file)) throw new Error('기록 파일이 없습니다.');
  const rows = query(file, 'SELECT time_updated, tokens_input, tokens_output FROM session_v2');
  const today = rows.filter((r) => (r.time_updated < 1e11 ? r.time_updated * 1000 : r.time_updated) >= since);
  return { tokens: today.reduce((a, r) => a + r.tokens_input + r.tokens_output, 0), note: `오늘 이어 간 대화 ${today.length}개의 누적 (어제부터 이어진 대화는 어제 몫도 포함)` };
}

const SOURCES = [
  { agent: 'claude', label: 'Claude Code', read: readClaude },
  { agent: 'codex', label: 'Codex', read: readCodex },
  { agent: 'opencode', label: 'opencode', read: readOpencode },
];

let cache = null;
// 오늘(자정 이후) 쓴 토큰. 파일을 자주 읽지 않게 30초 동안은 같은 답을 준다.
function tokensToday() {
  if (cache && Date.now() - cache.at < 30000) return cache;
  const since = midnight();
  const rows = SOURCES.map((s) => {
    try {
      return { agent: s.agent, label: s.label, ...s.read(since) };
    } catch (e) {
      return { agent: s.agent, label: s.label, tokens: null, note: `읽지 못했습니다: ${e.code === 'ERR_UNKNOWN_BUILTIN_MODULE' ? 'Node 22.5 이상이 필요합니다.' : e.message}` };
    }
  });
  cache = { at: Date.now(), rows };
  return cache;
}

// ---------- 한도 화면 풀어내기 ----------
// 한도를 물어볼 수 있는 에이전트와 보낼 명령. dialog: 화면을 덮는 창이 떠서 Esc로 닫아야 하는가.
// label: 창을 내려 가며 읽을 때 위가 잘린 항목을 버리려고, 온전한 항목 제목이 어떻게 시작하는지 적어 둔다.
// Codex는 /status 창 안에서 한 번 더 눌러야 사용량이 나오는데 그 화면을 읽어 내지 못해 넣지 않았다.
const LIMIT_COMMANDS = { claude: { command: '/usage', dialog: true, label: /^Current /i } };

// "31% used", "12% left" 같은 줄을 찾아 { label, percent, kind, detail }로 만든다.
function parseLimits(text, labelPattern) {
  const items = [];
  let block = []; // 빈 줄 뒤부터 이어진 설명 줄들 (제목이 두 줄로 꺾여 있을 수 있다)
  for (const raw of text.split('\n')) {
    if (!raw.trim()) { block = []; continue; }
    const line = raw.replace(/[█▉▊▋▌▍▎▏░▒▓■□▁-▇┃│↓↑\[\]]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (!line) continue; // 막대만 있는 줄
    const m = line.match(/(\d{1,3})\s*%\s*(used|left|remaining)?/i);
    if (!m) { block.push(line); continue; }
    const before = line.slice(0, m.index).replace(/[:·\-–\s]+$/, '').trim();
    const head = block.join(' ');
    const name = (before || head).replace(/\s*·.*$/, '').replace(/[:\s]+$/, '').trim();
    const reset = ((head.match(/resets?[^·]*?\)|resets?[^·]*/i) || line.match(/resets?[^·]*?\)|resets?[^·]*/i) || [''])[0]).trim();
    block = [];
    if (!name || items.some((i) => i.label === name) || (labelPattern && !labelPattern.test(name))) continue;
    const rest = line.slice(m.index).trim();
    items.push({ label: name, percent: Number(m[1]), kind: /left|remaining/i.test(m[2] || '') ? 'left' : 'used', detail: [rest, rest.includes(reset) ? '' : reset].filter(Boolean).join(' · ') });
  }
  return items;
}

module.exports = { tokensToday, parseLimits, LIMIT_COMMANDS };
