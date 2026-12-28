// herdr 연결 모듈.
// 읽기 요청 세 가지:
//   1) CLI  `herdr session list --json`  : 세션의 소켓 경로와 실행 여부 확인
//   2) 소켓 `session.snapshot`           : 작업 공간·탭·칸·에이전트 상태 한 번에 읽기
//   3) 소켓 `pane.read`                  : 칸의 최근 출력 읽기
// 쓰기 요청은 두 곳뿐이다.
//   - sendPrompt()     : `agent.prompt` (채팅 입력창 전용)
//   - openAgentPane()  : `workspace.create` 또는 `tab.create`, 그리고 `agent.start` ('새 대화' 버튼 전용)
// 칸을 닫거나 비우거나 설정을 바꾸는 요청은 이 파일에 없다.

const net = require('net');
const { execFile } = require('child_process');

const HERDR_BIN = process.env.HERDR_BIN || 'herdr';

// herdr 상태값 → 기획서의 세 가지 상태
const STATUS_KO = {
  working: '일하는 중',
  blocked: '막힘',
  idle: '쉬는 중',
  done: '쉬는 중', // 일을 마치고 다음 지시를 기다리는 상태
  unknown: '알 수 없음',
};

function runCli(args) {
  return new Promise((resolve, reject) => {
    execFile(HERDR_BIN, args, { windowsHide: true, timeout: 5000 }, (err, stdout, stderr) => {
      if (err) return reject(new Error((stderr || err.message).trim()));
      resolve(stdout);
    });
  });
}

// 세션 이름으로 소켓 경로와 실행 여부를 찾는다.
async function findSession(name) {
  // 시험용: 소켓 경로를 직접 지정하면 CLI를 거치지 않는다.
  if (process.env.HERDR_SOCKET) return { name, running: true, socket_path: process.env.HERDR_SOCKET };
  const out = await runCli(['session', 'list', '--json']);
  const sessions = JSON.parse(out).sessions || [];
  const s = sessions.find((x) => x.name === name);
  if (!s) throw new Error(`터미널 세션 '${name}'을(를) 찾을 수 없습니다.`);
  return s; // { name, running, socket_path, session_dir, default }
}

// 윈도우에서는 소켓 경로가 이름 있는 파이프(\\.\pipe\<경로>)로 열린다.
function connectTarget(socketPath) {
  return process.platform === 'win32' ? '\\\\.\\pipe\\' + socketPath : socketPath;
}

// 소켓에 요청 한 줄(JSON)을 보내고 응답 한 줄을 받는다.
function request(socketPath, method, params = {}, timeoutMs = 3000) {
  return new Promise((resolve, reject) => {
    const conn = net.connect(connectTarget(socketPath));
    conn.setEncoding('utf8'); // 한글이 나뉘어 도착해도 깨지지 않게
    let buf = '';
    let done = false;
    const finish = (fn, v) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      conn.destroy();
      fn(v);
    };
    const timer = setTimeout(() => finish(reject, new Error('터미널 응답 시간 초과')), timeoutMs);
    conn.on('connect', () => conn.write(JSON.stringify({ id: 'dotnun', method, params }) + '\n'));
    conn.on('data', (d) => {
      buf += d;
      const nl = buf.indexOf('\n');
      if (nl < 0) return;
      try {
        const msg = JSON.parse(buf.slice(0, nl));
        if (msg.error) finish(reject, Object.assign(new Error(`${msg.error.code}: ${msg.error.message}`), { code: msg.error.code, answered: true }));
        else finish(resolve, msg.result);
      } catch (e) {
        finish(reject, e);
      }
    });
    conn.on('error', (e) => finish(reject, e));
    conn.on('close', () => finish(reject, new Error('터미널이 응답 없이 닫혔습니다.')));
  });
}

// herdr 스냅숏을 우주선 화면이 쓰기 쉬운 모양으로 정리한다.
function normalize(snapshot) {
  const wsById = Object.fromEntries(snapshot.workspaces.map((w) => [w.workspace_id, w]));
  const tabById = Object.fromEntries(snapshot.tabs.map((t) => [t.tab_id, t]));
  const agentByPane = Object.fromEntries(snapshot.agents.map((a) => [a.pane_id, a]));

  const zones = snapshot.panes.map((p) => {
    const a = agentByPane[p.pane_id];
    const agent = p.agent || (a && a.agent) || null;
    const status = p.agent_status;
    return {
      id: p.pane_id,
      workspaceId: p.workspace_id,
      workspaceLabel: (wsById[p.workspace_id] || {}).label || p.workspace_id,
      terminalId: p.terminal_id, // 열린 순서대로 커지는 값
      tabId: p.tab_id,
      tabLabel: (tabById[p.tab_id] || {}).label || p.tab_id,
      label: p.label || null,
      agent, // 에이전트 종류 (claude, codex …). 없으면 그냥 터미널 칸
      agentName: (a && a.name) || null, // herdr에서 붙인 에이전트 이름
      status, // idle | working | blocked | done | unknown
      statusKo: agent ? STATUS_KO[status] || status : '에이전트 없음',
      cwd: p.cwd || null,
      title: p.terminal_title_stripped || p.title || null,
      focused: !!p.focused,
      sessionId: ((p.agent_session || (a && a.agent_session) || {}).value) || null, // 대화 id (모델 이름을 찾을 때 쓴다)
    };
  });

  const counts = { working: 0, blocked: 0, resting: 0, other: 0 };
  for (const z of zones) {
    if (!z.agent) counts.other++;
    else if (z.status === 'working') counts.working++;
    else if (z.status === 'blocked') counts.blocked++;
    else if (z.status === 'idle' || z.status === 'done') counts.resting++;
    else counts.other++;
  }
  return { zones, counts };
}

// 한 번 읽기: 항상 값을 돌려주고, 실패 이유는 herdr.error에 담는다.
async function readState(sessionName) {
  const base = { session: sessionName, running: false, version: null, error: null };
  try {
    const result = await ask(sessionName, 'session.snapshot');
    const snap = result.snapshot;
    return { herdr: { ...base, running: true, version: snap.version }, ...normalize(snap) };
  } catch (e) {
    return { herdr: { ...base, error: e.message }, zones: [], counts: null };
  }
}

// 소켓 경로는 잠깐 기억해 둔다. 요청할 때마다 CLI를 새로 띄우면 한 번 읽는 데 1초 가까이 걸린다.
// 연결이 안 되면(서버가 꺼졌거나 다시 켜져 경로가 바뀜) 기억을 지우고 다음에 다시 찾는다.
const SOCKET_KEEP_MS = 30000;
let known = null; // { name, socket, at }
async function runningSocket(sessionName) {
  if (known && known.name === sessionName && Date.now() - known.at < SOCKET_KEEP_MS) return known.socket;
  known = null;
  const session = await findSession(sessionName);
  if (!session.running) throw new Error('터미널 서버가 꺼져 있습니다.');
  known = { name: sessionName, socket: session.socket_path, at: Date.now() };
  return known.socket;
}
async function ask(sessionName, method, params, timeoutMs) {
  const socket = await runningSocket(sessionName);
  try {
    return await request(socket, method, params, timeoutMs);
  } catch (e) {
    if (!e.answered) known = null; // 응답 자체를 못 받았을 때만
    throw e;
  }
}

// 읽기: 칸의 최근 출력. format: 'text'(글자만, 기본) 또는 'ansi'(색 정보 포함. bubbles.js가 누가 한 말인지 가릴 때 쓴다)
// source: 'recent_unwrapped'(최근 출력, 기본) 또는 'visible'(지금 화면에 보이는 것만)
async function readPane(sessionName, paneId, lines = 200, source = 'recent_unwrapped', format = 'text') {
  const result = await ask(sessionName, 'pane.read', { pane_id: paneId, source, lines, format });
  return result.read.text;
}

// 쓰기: 칸의 에이전트에게 글을 보내고 엔터를 누른다. (채팅 입력창, '한도 확인' 버튼)
async function sendPrompt(sessionName, paneId, text) {
  await ask(sessionName, 'agent.prompt', { target: paneId, text }, 10000);
}

// 쓰기('한도 확인' 버튼 전용): 칸의 에이전트에게 키를 보낸다 (예: 사용량 창을 닫는 esc).
async function sendKeys(sessionName, paneId, keys) {
  await ask(sessionName, 'agent.send_keys', { target: paneId, keys }, 10000);
}

// 쓰기('새 대화' 버튼 전용): 새 칸을 하나 열고 그 칸에서 에이전트(kind, 기본 claude)를 실행한다.
// 기존 칸을 쪼개지 않도록, '점눈 우주선' 작업 공간의 새 탭으로 연다(없으면 그 작업 공간을 만든다).
// herdr 화면의 초점은 옮기지 않는다.
const SHIP_WORKSPACE = '점눈 우주선';

// 처음 켠 AI가 띄우는 설정·로그인·폴더 신뢰 화면. 사람이 직접 답해야 한다.
const SETUP_SCREEN = /Let's get started|Choose the text style|Select login method|Sign in with|Not logged in|Login expired|Do you trust|trust (this|the) (folder|files|contents|directory)/i;

// 시작 명령은 AI가 준비되기 전에 돌아오기도 한다. 글을 받을 수 있을 때까지 기다린다(읽기만 한다).
// 돌려주는 값: 준비됐으면 null, 아니면 화면에 보여 줄 이유
async function waitUntilReady(socket, paneId, kind, timeoutMs = 30000) {
  const where = `터미널 창의 '${SHIP_WORKSPACE}' 작업 공간에서 그 칸(${paneId})을 열어`;
  const until = Date.now() + timeoutMs;
  let last = null;
  while (Date.now() < until) {
    await new Promise((r) => setTimeout(r, 700));
    const snap = (await request(socket, 'session.snapshot')).snapshot;
    const pane = snap.panes.find((p) => p.pane_id === paneId);
    if (!pane) return '새로 연 칸이 닫혔습니다.';
    const text = (await request(socket, 'pane.read', { pane_id: paneId, source: 'visible', lines: 200 })).read.text;
    const still = text === last;
    last = text;
    if (!still) continue; // 화면이 아직 그려지는 중
    if (SETUP_SCREEN.test(text) || pane.agent_status === 'blocked') return `${kind}가 처음 설정이나 로그인, 폴더 확인을 기다리고 있습니다. ${where} 직접 답해 주세요.`;
    if (pane.agent && ['idle', 'done'].includes(pane.agent_status)) return null;
  }
  return `${kind}가 아직 준비되지 않았습니다. ${where} 확인해 주세요.`;
}
async function openAgentPane(sessionName, { cwd, label, name, kind = 'claude', args = [] }) {
  const socket = await runningSocket(sessionName);
  const snap = (await request(socket, 'session.snapshot')).snapshot;
  const home = snap.workspaces.find((w) => w.label === SHIP_WORKSPACE);
  const created = home
    ? await request(socket, 'tab.create', { workspace_id: home.workspace_id, cwd, label, focus: false })
    : await request(socket, 'workspace.create', { label: SHIP_WORKSPACE, cwd, focus: false });
  const paneId = created.root_pane.pane_id;
  try {
    await request(socket, 'agent.start', { name, kind, pane_id: paneId, timeout_ms: 30000, ...(args.length ? { args } : {}) }, 40000);
    const problem = await waitUntilReady(socket, paneId, kind);
    return problem ? { paneId, ready: false, problem } : { paneId, ready: true };
  } catch (e) {
    // 칸은 이미 열렸다. 닫지 않고 그대로 두며, 무슨 일이 있었는지만 알린다.
    return { paneId, ready: false, problem: e.code === 'agent_not_ready'
      ? `${kind}가 시작 화면(폴더 신뢰 확인 등)에서 기다리고 있습니다. 터미널에서 그 칸을 열어 답해 주세요.`
      : `칸은 열었지만 ${kind}를 시작하지 못했습니다: ${e.message}` };
  }
}

module.exports = { readState, readPane, sendPrompt, sendKeys, openAgentPane, STATUS_KO, SETUP_SCREEN, SHIP_WORKSPACE };

// 직접 실행하면 한 번 읽어서 글자로 찍는다:  node herdr.js [세션이름]
if (require.main === module) {
  readState(process.argv[2] || process.env.HERDR_SESSION || 'default').then((s) => {
    console.log(`herdr 세션: ${s.herdr.session} / 실행 중: ${s.herdr.running ? '예' : '아니요'}`);
    if (s.herdr.error) console.log(`읽지 못한 이유: ${s.herdr.error}`);
    for (const z of s.zones) {
      console.log(`  ${z.id}  [${z.statusKo}]  ${z.agent || '-'}  ${z.workspaceLabel}/${z.tabLabel}  ${z.cwd || ''}`);
    }
    if (s.counts) console.log(`합계: 일하는 중 ${s.counts.working}, 막힘 ${s.counts.blocked}, 쉬는 중 ${s.counts.resting}, 그 밖 ${s.counts.other}`);
  });
}
