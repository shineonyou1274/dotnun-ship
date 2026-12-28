// 승무원이 지금 어떤 모델로 일하는지 알아낸다. 읽기만 한다.
//   - Claude Code: 그 대화의 기록 파일(~/.claude/projects/…/<대화 id>.jsonl)에서 마지막 답을 쓴 모델
//   - 그 밖의 도구: 칸 맨 아래 상태 줄에 적힌 모델 이름
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'projects');
const EFFORT = /\s+(none|minimal|low|medium|high|xhigh|max)$/i;
const FOOTER = {
  codex: /^\s{1,4}((?:gpt|o\d|codex)[^·]*?)\s+·\s/i,
  agy: /(?:^|\s)[\w-]+ · ([^·]+?) · (?:none|low|medium|high|xhigh|max)\s*$/i,
  opencode: /^\s*┃\s+\S+ · ([^·]+?)(?: · \S+)?\s*$/,
  gemini: /\b(gemini-[\w.-]*\w)/i,
};

function fromScreen(agent, raw) {
  const re = FOOTER[agent];
  if (!re) return null;
  const lines = String(raw).replace(/\x1b\[[0-9;:?<>=]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)?|\x1b./g, '').split('\n').map((l) => l.trimEnd()).filter(Boolean).slice(-10);
  for (const l of lines.reverse()) {
    const m = l.match(re);
    if (m) return m[1].trim().replace(EFFORT, '').slice(0, 40);
  }
  return null;
}

// claude-sonnet-5-6 → Sonnet 5.6
function pretty(id) {
  const m = String(id).match(/^claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?(?=-|\[|$)/);
  return m ? `${m[1][0].toUpperCase()}${m[1].slice(1)} ${m[2]}${m[3] ? '.' + m[3] : ''}` : String(id).slice(0, 40);
}

const files = new Map(); // 대화 id → { file, mtime, model, lookedAt }
function fromClaude(sessionId) {
  if (!/^[\w-]{8,64}$/.test(sessionId || '')) return null;
  const hit = files.get(sessionId) || { file: null, mtime: 0, model: null, lookedAt: 0 };
  files.set(sessionId, hit);
  try {
    if (!hit.file) {
      if (Date.now() - hit.lookedAt < 5000) return null;
      hit.lookedAt = Date.now();
      hit.file = fs.readdirSync(ROOT).map((d) => path.join(ROOT, d, sessionId + '.jsonl')).find((f) => fs.existsSync(f)) || null;
      if (!hit.file) return null;
    }
    const st = fs.statSync(hit.file);
    if (st.mtimeMs === hit.mtime) return hit.model;
    hit.mtime = st.mtimeMs;
    const size = Math.min(st.size, 512 * 1024); // 끝부분만 읽는다
    const buf = Buffer.alloc(size);
    const fd = fs.openSync(hit.file, 'r');
    try { fs.readSync(fd, buf, 0, size, st.size - size); } finally { fs.closeSync(fd); }
    for (const line of buf.toString('utf8').split('\n').reverse()) {
      if (!line.includes('"model"')) continue;
      let j;
      try { j = JSON.parse(line); } catch { continue; }
      if (j.type !== 'assistant' || j.isSidechain || !j.message || !/^claude|^[a-z]/i.test(j.message.model || '')) continue;
      hit.model = pretty(j.message.model);
      break;
    }
  } catch {
    hit.file = null;
  }
  return hit.model;
}

const seen = new Map(); // 칸 id → { agent, model }
function look(paneId, agent, screen) {
  const model = fromScreen(agent, screen);
  if (model) seen.set(paneId, { agent, model });
}
function modelOf(paneId, agent, sessionId) {
  if (agent === 'claude') return fromClaude(sessionId);
  const s = seen.get(paneId);
  return s && s.agent === agent ? s.model : null;
}

module.exports = { look, modelOf, fromScreen, pretty };
