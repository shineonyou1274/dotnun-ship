// 시연 모드: herdr 없이 가짜 칸 상태를 만들어 화면을 확인한다.  node server.js --demo
// herdr에는 전혀 접속하지 않는다.
const { STATUS_KO } = require('./herdr');

const AGENTS = ['claude', 'codex', 'opencode', 'agy', 'claude', 'codex'];
const CYCLE = ['working', 'working', 'working', 'blocked', 'working', 'idle', 'idle', 'working', 'done', 'done'];
const STEP_MS = 2500;
const start = Date.now();
const MODELS = { claude: 'Opus 5.6', codex: 'GPT-6.2 Sol', opencode: 'Sonnet 5.6', agy: 'Gemini Neon' };
const at = (h) => start + h * 3600000;
const QUOTA = {
  claude: { state: 'ok', at: start, windows: [{ name: '5시간', left: 64, resetAt: at(2.4) }, { name: '주간', left: 41, resetAt: at(61) }] },
  codex: { state: 'ok', at: start, windows: [{ name: '5시간', left: 88, resetAt: at(4.1) }, { name: '주간', left: 73, resetAt: at(100) }] },
  agy: { state: 'unknown' },
};

async function readState() {
  const tick = Math.floor((Date.now() - start) / STEP_MS);
  const zones = AGENTS.map((agent, i) => {
    const status = CYCLE[(tick + i * 3) % CYCLE.length];
    return {
      id: `w1:p${i + 1}`, terminalId: `term_${i}`, workspaceId: 'w1', workspaceLabel: '시연', tabId: 'w1:t1', tabLabel: '1',
      label: null, agent, agentName: null, status, statusKo: STATUS_KO[status],
      cwd: 'C:\\Projects\\demo', title: null, focused: i === 0, model: MODELS[agent], quota: QUOTA[agent] || null,
    };
  });
  const counts = { working: 0, blocked: 0, resting: 0, other: 0 };
  for (const z of zones) counts[z.status === 'working' ? 'working' : z.status === 'blocked' ? 'blocked' : 'resting']++;
  return { herdr: { session: '시연(가짜 자료)', running: true, version: 'demo', error: null }, zones, counts };
}

const sent = new Map(); // 칸 id → 보낸 글
async function readPane(_session, paneId) {
  const mine = (sent.get(paneId) || []).map((t) => `❯ ${t}\n\n  (시연) "${t}" 잘 받았습니다.\n`).join('\n');
  return `❯ 3화 대본 초안 정리해 줘\n\n  초안을 정리했습니다. 장면은 모두 5개입니다.\n  다음으로 무엇을 할까요?\n\n${mine}`;
}
async function sendPrompt(_session, paneId, text) {
  sent.set(paneId, [...(sent.get(paneId) || []), text]);
}

async function sendKeys() {}

async function openAgentPane() {
  throw new Error('시연 모드에서는 새 대화를 열 수 없습니다.');
}

// 가짜 결재와 결과물. 진짜 명령이나 파일과는 상관없다.
const ASKS = [
  { paneId: 'w1:p1', tool: 'Bash', input: { command: 'git push origin main' }, reason: '3화 대본을 저장소에 올립니다.', target: 'github.com/demo/story · 브랜치 main' },
  { paneId: 'w1:p2', tool: 'Bash', input: { command: 'git push --force origin draft' }, reason: '정리한 기록으로 덮어씁니다.', target: 'github.com/demo/story · 브랜치 draft' },
];
let asked = 0;
let quietSince = 0;
let adding = false;
async function demoTick(approvals, results, crew) {
  if (adding) return;
  if (!results.summary('w1:p1')) crew.filter((c) => c.paneId).forEach((c) => results.put(c.paneId, sampleResult(results)));
  if (approvals.list().pending.length) { quietSince = 0; return; }
  quietSince = quietSince || Date.now();
  if (asked && Date.now() - quietSince < 60000) return; // 모두 답하면 1분 뒤에 다시 올라온다
  adding = true;
  for (const a of ASKS) {
    const item = await approvals.add({ ...a, key: `demo${++asked}`, cwd: '' });
    const who = crew.find((c) => c.paneId === a.paneId);
    Object.assign(item, { target: a.target, crewId: who && who.id, crewName: who && who.name });
  }
  quietSince = 0;
  adding = false;
}
function sampleResult(results) {
  const f = (text, secret = false) => ({ size: Buffer.byteLength(text), mtime: Math.random(), text: secret ? null : text, secret });
  const before = new Map([['대본/3화.md', f('# 3화 대본\n\n- 장면 1: 우주 정거장\n- 장면 2: 회의\n')], ['화면/style.css', f('body {\n  color: black;\n}\n')], ['.env', f('', true)]]);
  const after = new Map([
    ['대본/3화.md', f('# 3화 대본\n\n- 장면 1: 우주 정거장\n- 장면 2: **함장실** 회의\n- 장면 3: 별똥별\n\n> 다음 화에서 이어집니다.\n')],
    ['화면/style.css', f('body {\n  color: midnightblue;\n  font-size: 18px;\n}\n')],
    ['화면/소개.html', f('<!doctype html><meta charset="utf-8"><body style="font-family:sans-serif;background:#1f2a6b;color:#fff;text-align:center;padding:40px"><h1>별빛 우주선</h1><p>시연용 페이지입니다.</p></body>')],
    ['화면/별.svg', f('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="#1f2a6b"/><path d="M50 12l11 25 27 3-20 18 6 27-24-14-24 14 6-27-20-18 27-3z" fill="#ffe45c"/></svg>')],
    ['.env', f('', true)],
  ]);
  const r = results.compare('', before, after, { late: false, shared: false });
  const star = r.files.find((x) => x.path.endsWith('.svg'));
  star.data = { type: 'image/svg+xml', body: Buffer.from(star.text) };
  return r;
}

module.exports = { demoTick, readState, readPane, sendPrompt, sendKeys, openAgentPane };
