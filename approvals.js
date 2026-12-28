// 결재함: '한 번 멈춤'(guard.js)이 붙잡아 둔 작업을 모아 두고, 함장이 누른 답을 돌려준다.
// herdr에는 아무것도 보내지 않는다. 물어본 쪽(guard.js)이 답을 받아 가서 스스로 계속하거나 멈춘다.
// 허락은 그 한 번에만 쓰인다. '앞으로 계속 허용'은 두지 않는다.

const path = require('path');
const { execFile } = require('child_process');
const { assess, mask } = require('./risk');

const GONE_MS = 12000; // 물어본 쪽이 이만큼 소식이 없으면 그만둔 것으로 보고 뺀다
const items = new Map(); // id → 결재 한 건
const past = []; // 최근에 답한 것
let seq = Date.now();

const git = (dir, args) => new Promise((resolve) => {
  execFile('git', ['-C', dir, ...args], { windowsHide: true, timeout: 3000, encoding: 'utf8' }, (err, out) => resolve(err ? '' : out.trim()));
});
// Git Bash 식 경로(/c/Projects)를 윈도우 경로로 바꾼다.
const winPath = (p) => (process.platform === 'win32' ? String(p).replace(/^\/([a-zA-Z])(?=\/|$)/, '$1:') : String(p));

// git push가 어느 저장소의 어느 브랜치로 가는지 읽기만 해서 알아낸다.
async function pushTarget(cwd, g) {
  const dir = g.dir ? path.resolve(cwd || '.', winPath(g.dir)) : cwd;
  if (!dir) return [g.remote, ...g.refs].filter(Boolean).join(' ') || '알 수 없음';
  const branch = await git(dir, ['rev-parse', '--abbrev-ref', 'HEAD']);
  const remote = g.remote || (branch && (await git(dir, ['config', `branch.${branch}.remote`]))) || 'origin';
  const url = /[/:\\]/.test(remote) ? remote : await git(dir, ['remote', 'get-url', '--push', remote]);
  const repo = url.replace(/^[a-z+]+:\/\/([^/@]*@)?/i, '').replace(/^git@/, '').replace(/\.git$/, '') || remote;
  const refs = g.refs.length ? g.refs.map((r) => r.replace(/^HEAD$/, branch || 'HEAD')).join(', ') : g.all ? '모든 브랜치·태그' : branch || '알 수 없음';
  return `${repo} · 브랜치 ${refs}`;
}

// 물어본 것 하나를 올린다. 같은 작업(key)이 다시 오면 새로 만들지 않는다.
async function add({ key, tool, input, cwd, paneId, reason }) {
  const known = [...items.values()].find((x) => key && x.key === key);
  if (known) { await known.ready; known.seen = Date.now(); return known; }
  const risk = assess(tool, input);
  if (!risk) return null;
  const item = {
    id: String(++seq), key, at: Date.now(), seen: Date.now(), state: 'making', paneId: paneId || null, cwd: cwd || '', tool,
    kind: risk.kind, title: risk.title, why: risk.why, force: risk.force, more: risk.more, target: mask(risk.target || ''),
    command: mask(/^(Bash|PowerShell)$/.test(tool) ? input.command : JSON.stringify(input, null, 1)).slice(0, 4000),
    reason: mask(reason || '').slice(0, 300),
  };
  items.set(item.id, item);
  // 어디로 올라가는지까지 알아낸 뒤에 화면에 보인다.
  item.ready = (async () => {
    if (risk.git) item.target = mask(await pushTarget(cwd, risk.git));
    item.seen = Date.now();
    item.state = 'pending';
  })();
  await item.ready;
  return item;
}

function finish(item, state) {
  item.state = state;
  item.doneAt = Date.now();
  past.unshift(item);
  if (past.length > 20) past.pop();
}
// 물어본 쪽이 답을 보러 왔다.
function check(id) {
  const item = items.get(id);
  if (!item) return null;
  item.seen = Date.now();
  return item.state;
}
function decide(id, allow) {
  const item = items.get(id);
  if (!item || item.state !== 'pending') return null;
  finish(item, allow ? 'allowed' : 'denied');
  return item;
}
const get = (id) => items.get(id) || null;

// 물어본 쪽이 사라진 것(AI를 끄거나 작업을 취소함)을 뺀다. 바뀐 것이 있으면 true.
function sweep(keep) {
  let changed = false;
  for (const item of items.values()) {
    if (item.state === 'making') continue;
    // 답한 것도 잠시 둔다. 같은 작업을 두 곳에서 물어봤으면 둘 다 답을 받아 가야 한다.
    if (item.state !== 'pending') { if (Date.now() - item.doneAt > 60000) items.delete(item.id); continue; }
    if (keep || Date.now() - item.seen < GONE_MS) continue;
    finish(item, 'gone');
    changed = true;
  }
  return changed;
}

const show = (x) => ({ id: x.id, at: x.at, doneAt: x.doneAt || null, state: x.state, paneId: x.paneId, crewId: x.crewId || null, crewName: x.crewName || null, kind: x.kind, title: x.title, why: x.why, force: x.force, more: x.more, target: x.target, command: x.command, reason: x.reason, cwd: x.cwd });
const list = () => ({ pending: [...items.values()].filter((x) => x.state === 'pending').map(show), past: past.slice(0, 8).map(show) });

module.exports = { add, check, decide, get, sweep, list };
