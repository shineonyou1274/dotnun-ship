// '한 번 멈춤': Claude Code가 명령을 실행하기 직전에 부르는 확인 장치(PreToolUse 훅).
// 밖으로 나가거나 되돌리기 어려운 명령이면 우주선 결재함에 올리고, 함장이 답할 때까지 기다린다.
//   - 해당하지 않는 명령: 아무 말 없이 끝난다 (평소대로 진행)
//   - [이번만 허용]: 그 명령 하나만 진행 / [거절]: 실행하지 않고 AI에게 알린다
//   - 우주선이 꺼져 있으면: 터미널에서 직접 묻게 한다
//   - 30분 동안 답이 없으면: 실행하지 않는다
//
// '새 대화' 버튼으로 연 Claude Code에는 저절로 붙는다(AI 설정 파일은 건드리지 않는다).
// 터미널에서 직접 켜는 Claude Code에도 쓰려면:
//   node guard.js --on      사용자 설정(~/.claude/settings.json)에 이 장치를 더한다 (원래 파일은 .bak으로 남긴다)
//   node guard.js --off     뺀다
//   node guard.js --status  지금 붙어 있는지 본다
// 직접 켜서 쓰더라도 herdr 칸 안에서만 동작한다.

const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { assess } = require('./risk');

const WAIT_MS = Number(process.env.GUARD_WAIT_MS || 30 * 60 * 1000);
const LOST_MS = Number(process.env.GUARD_LOST_MS || 15000);
const argOf = (name) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : null; };

// Claude Code 설정에 넣을 훅. 멈춤 장치가 고장 나면 명령을 막는다(onFailure).
function hookEntry(port) {
  return { matcher: 'Bash|PowerShell|mcp__.*', hooks: [{ type: 'command', command: process.execPath, args: [__filename, '--port', String(port)], timeout: WAIT_MS / 1000 + 120, onFailure: 'block' }] };
}

function answer(decision, reason) {
  process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: decision, permissionDecisionReason: reason } }));
}

function call(port, method, url, body) {
  return new Promise((resolve, reject) => {
    const data = body ? Buffer.from(JSON.stringify(body)) : null;
    const req = http.request({ host: '127.0.0.1', port, method, path: url, timeout: 5000,
      headers: { Origin: `http://127.0.0.1:${port}`, Host: `127.0.0.1:${port}`, ...(data ? { 'Content-Type': 'application/json', 'Content-Length': data.length } : {}) } }, (res) => {
      let text = '';
      res.setEncoding('utf8');
      res.on('data', (d) => { text += d; });
      res.on('end', () => { try { resolve({ code: res.statusCode, body: JSON.parse(text) }); } catch (e) { reject(e); } });
    });
    req.on('timeout', () => req.destroy(new Error('시간 초과')));
    req.on('error', reject);
    req.end(data);
  });
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function hook() {
  let raw = '';
  process.stdin.setEncoding('utf8');
  for await (const d of process.stdin) raw += d;
  if (!process.env.HERDR_PANE_ID) return; // 우주선이 보고 있는 칸이 아니다
  const ev = JSON.parse(raw);
  const input = ev.tool_input || {};
  const command = String(input.command || '');
  if (/api\/approvals/.test(command) && /\b(curl|wget|irm|iwr|invoke-\w+|fetch|http)\b/i.test(command)) return answer('deny', '결재함은 함장만 누를 수 있습니다.');
  const risk = assess(ev.tool_name, input);
  if (!risk) return;

  const port = Number(argOf('--port')) || 4317;
  const ask = { key: ev.tool_use_id, tool: ev.tool_name, input, cwd: ev.cwd, paneId: process.env.HERDR_PANE_ID, reason: input.description || '' };
  const until = Date.now() + WAIT_MS;
  let id = null;
  let lostAt = 0;
  while (Date.now() < until) {
    try {
      if (!id) {
        const r = await call(port, 'POST', '/api/approvals', ask);
        if (r.code !== 200) throw new Error(r.body.error);
        id = r.body.id;
      }
      const r = await call(port, 'GET', `/api/approvals/wait?id=${id}`);
      lostAt = 0;
      if (r.code === 404) id = null; // 우주선이 껐다 켜졌다. 다시 올린다
      else if (r.body.state === 'allowed') return answer('allow', '함장이 이번 한 번만 허용했습니다.');
      else if (r.body.state === 'denied') return answer('deny', '함장이 거절했습니다. 같은 일을 다른 방법으로 시도하지 말고, 무엇을 하려 했는지 설명하고 함장의 말을 기다리세요.');
    } catch {
      lostAt = lostAt || Date.now();
      if (!id || Date.now() - lostAt > LOST_MS) return answer('ask', `${risk.title}: 우주선 결재함에 연결하지 못해 여기서 묻습니다.`);
    }
    await sleep(700);
  }
  answer('deny', '함장이 답하지 않아 실행하지 않았습니다. 무엇을 하려 했는지 알리고 기다리세요.');
}

// ---------- 사용자 설정에 더하고 빼기 ----------
const SETTINGS = path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'settings.json');
const isMine = (h) => [h.command, ...(h.args || [])].some((x) => path.basename(String(x)) === 'guard.js');
function manage(action) {
  const had = fs.existsSync(SETTINGS);
  const raw = had ? fs.readFileSync(SETTINGS, 'utf8').replace(/^\uFEFF/, '') : '{}';
  const conf = JSON.parse(raw); // 읽지 못하면 고치지 않고 여기서 멈춘다
  const before = (conf.hooks && conf.hooks.PreToolUse) || [];
  const on = before.some((e) => (e.hooks || []).some(isMine));
  if (action === '--status') return console.log(on ? `켜져 있습니다: ${SETTINGS}` : "꺼져 있습니다. ('새 대화' 버튼으로 연 Claude Code에는 이것과 상관없이 붙습니다)");
  const others = before.map((e) => ({ ...e, hooks: (e.hooks || []).filter((h) => !isMine(h)) })).filter((e) => e.hooks.length);
  const next = action === '--on' ? [...others, hookEntry(Number(argOf('--port')) || Number(process.env.PORT) || 4317)] : others;
  if (action === '--off' && !on) return console.log('이미 꺼져 있습니다.');
  conf.hooks = { ...conf.hooks, PreToolUse: next };
  if (!next.length) delete conf.hooks.PreToolUse;
  if (!Object.keys(conf.hooks).length) delete conf.hooks;
  if (had) fs.copyFileSync(SETTINGS, SETTINGS + '.bak');
  else fs.mkdirSync(path.dirname(SETTINGS), { recursive: true });
  fs.writeFileSync(SETTINGS, JSON.stringify(conf, null, 2) + '\n');
  console.log(action === '--on' ? `켰습니다. 새로 켜는 Claude Code부터 적용됩니다: ${SETTINGS}` : '껐습니다.');
}

// '새 대화'로 여는 Claude Code에만 붙일 설정 파일을 이 폴더에 만들고 경로를 돌려준다.
function sessionSettings(port) {
  const file = path.join(__dirname, 'guard-settings.json');
  fs.writeFileSync(file, JSON.stringify({ hooks: { PreToolUse: [hookEntry(port)] } }, null, 2) + '\n');
  return file;
}

module.exports = { sessionSettings };

if (require.main === module) {
  const action = ['--on', '--off', '--status'].find((a) => process.argv.includes(a));
  if (action) manage(action);
  else hook().catch((e) => { process.stderr.write(`한 번 멈춤 장치 오류: ${e.message}`); process.exitCode = 2; });
}
