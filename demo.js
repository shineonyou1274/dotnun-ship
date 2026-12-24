// 시연 모드: herdr 없이 가짜 칸 상태를 만들어 화면을 확인한다.  node server.js --demo
// herdr에는 전혀 접속하지 않는다.
const { STATUS_KO } = require('./herdr');

const AGENTS = ['claude', 'codex', 'opencode', 'agy', 'claude', 'codex'];
const CYCLE = ['working', 'working', 'working', 'blocked', 'working', 'idle', 'idle', 'working', 'done', 'done'];
const STEP_MS = 2500;
const start = Date.now();

async function readState() {
  const tick = Math.floor((Date.now() - start) / STEP_MS);
  const zones = AGENTS.map((agent, i) => {
    const status = CYCLE[(tick + i * 3) % CYCLE.length];
    return {
      id: `w1:p${i + 1}`, terminalId: `term_${i}`, workspaceId: 'w1', workspaceLabel: '시연', tabId: 'w1:t1', tabLabel: '1',
      label: null, agent, agentName: null, status, statusKo: STATUS_KO[status],
      cwd: 'C:\\Projects\\demo', title: null, focused: i === 0,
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

module.exports = { readState, readPane, sendPrompt, sendKeys, openAgentPane };
