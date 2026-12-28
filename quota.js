// 구독 사용량 게이지: 5시간·주간 한도가 얼마나 남았는지.
// 각 도구가 스스로 알려 주는 명령만 부른다. 로그인 토큰이나 인증 파일은 읽지 않는다.
//   - Antigravity: agy usage --json
//   - Codex: codex app-server 의 account/rateLimits/read
//   - Claude Code: 따로 부르지 않는다. '한도 확인' 버튼으로 읽은 마지막 값을 보여 준다
//   - 그 밖의 도구: 물어볼 방법이 없어 게이지를 그리지 않는다
const { spawn } = require('child_process');

const WIN = process.platform === 'win32';
const KEEP_MS = 5 * 60 * 1000;
const TIMEOUT_MS = 30000;

// 정해진 명령만 실행한다(화면에서 온 글자는 들어가지 않는다). talk: 나온 줄마다 불려, 답을 찾으면 done(값)을 부른다.
function run(command, args, { talk, first } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { windowsHide: true, shell: WIN, stdio: ['pipe', 'pipe', 'ignore'] });
    let out = '';
    let over = false;
    const end = (fn, v) => {
      if (over) return;
      over = true;
      clearTimeout(timer);
      child.stdin.end();
      fn(v);
    };
    const timer = setTimeout(() => {
      if (WIN && child.pid) spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }).on('error', () => {});
      else child.kill();
      end(reject, new Error('시간 초과'));
    }, TIMEOUT_MS);
    child.on('error', (e) => end(reject, e));
    child.stdin.on('error', () => {});
    child.stdout.setEncoding('utf8');
    let line = '';
    child.stdout.on('data', (d) => {
      if (!talk) { out += d; return; }
      line += d;
      for (let i; (i = line.indexOf('\n')) >= 0; line = line.slice(i + 1)) talk(line.slice(0, i), (m) => child.stdin.write(JSON.stringify(m) + '\n'), (v) => end(resolve, v));
    });
    child.on('close', () => (talk ? end(reject, new Error('답이 없습니다.')) : end(resolve, out)));
    if (first) child.stdin.write(JSON.stringify(first) + '\n');
    else child.stdin.end();
  });
}

const clamp = (n) => Math.max(0, Math.min(100, Math.round(n)));
const ORDER = { '5시간': 0, 주간: 1 };
const windowName = (mins) => (mins === 300 ? '5시간' : mins === 10080 ? '주간' : mins >= 1440 ? `${Math.round(mins / 1440)}일` : `${Math.round(mins / 60)}시간`);
const tidy = (groups) => {
  const good = groups.map((g) => ({ name: g.name, windows: g.windows.filter((w) => Number.isFinite(w.left)).sort((a, b) => (ORDER[a.name] ?? 9) - (ORDER[b.name] ?? 9)) })).filter((g) => g.windows.length);
  if (!good.length) throw new Error('숫자를 읽지 못했습니다.');
  return good;
};

function parseAgy(text) {
  const data = JSON.parse(text.slice(text.indexOf('{'))).command.data;
  return tidy(data.groups.map((g) => ({
    name: g.name,
    windows: g.buckets.map((b) => ({ name: b.window === '5h' ? '5시간' : b.window === 'weekly' ? '주간' : b.window, left: typeof b.remaining_fraction === 'number' ? clamp(b.remaining_fraction * 100) : NaN, resetAt: Date.parse(b.reset_time) || null })),
  })));
}
function parseCodex(limits) {
  return tidy([{ name: '', windows: [limits.primary, limits.secondary].filter(Boolean).map((w) => ({ name: windowName(w.windowDurationMins), left: typeof w.usedPercent === 'number' ? clamp(100 - w.usedPercent) : NaN, resetAt: w.resetsAt ? w.resetsAt * 1000 : null })) }]);
}
const ASK = {
  agy: async () => parseAgy(await run('agy', ['usage', '--json'])),
  codex: () => run('codex', ['app-server'], {
    first: { id: 1, method: 'initialize', params: { clientInfo: { name: 'dotnun-ship', version: '0.1' } } },
    talk: (line, say, done) => {
      let m;
      try { m = JSON.parse(line); } catch { return; }
      if (m.id === 1) { say({ method: 'initialized' }); say({ id: 2, method: 'account/rateLimits/read', params: null }); }
      if (m.id === 2) done(m.result ? m.result.rateLimits : null);
    },
  }).then(parseCodex),
};

const known = new Map(); // 도구 → { at, ok, groups }
const asking = new Set();
// 연결된 승무원이 쓰는 도구만, 5분에 한 번 묻는다. 새 값이 오면 changed()를 부른다.
function refresh(agents, changed) {
  for (const agent of new Set(agents)) {
    const last = known.get(agent);
    if (!ASK[agent] || asking.has(agent) || (last && Date.now() - last.at < KEEP_MS)) continue;
    asking.add(agent);
    ASK[agent]().then((groups) => known.set(agent, { at: Date.now(), ok: true, groups }), (e) => {
      console.log(`${agent} 사용량을 확인하지 못했습니다: ${e.message}`);
      known.set(agent, { at: Date.now(), ok: false, groups: [] });
    }).finally(() => { asking.delete(agent); changed(); });
  }
}

// Claude Code: '한도 확인' 버튼으로 읽은 화면(usage.parseLimits의 결과)을 같은 모양으로 바꾼다.
function fromScreen(result) {
  if (!result) return { state: 'ask' };
  const find = (re, name) => {
    const i = result.items.find((x) => re.test(x.label));
    return i && { name, left: clamp(i.kind === 'left' ? i.percent : 100 - i.percent), resetAt: null, resetText: ((i.detail.match(/resets?\s+([^·]+)/i) || [])[1] || '').trim() };
  };
  const windows = [find(/session|5.?h/i, '5시간'), find(/week.*all|week(?!.*\()/i, '주간')].filter(Boolean);
  return windows.length ? { state: 'ok', at: result.at, windows } : { state: 'unknown' };
}

// 승무원 한 명에게 보여 줄 게이지. null이면 그리지 않는다.
function gauge(agent, model, screen) {
  if (agent === 'claude') return fromScreen(screen);
  if (!ASK[agent]) return null;
  const k = known.get(agent);
  if (!k) return { state: 'wait' };
  if (!k.ok) return { state: 'unknown' };
  // Antigravity는 Gemini와 그 밖의 모델이 한도를 따로 쓴다. 지금 쓰는 모델의 것을 고른다.
  const other = model && !/gemini/i.test(model) && k.groups.find((g) => /claude|gpt/i.test(g.name));
  return { state: 'ok', at: k.at, windows: (other || k.groups[0]).windows };
}

module.exports = { refresh, gauge, parseAgy, parseCodex, fromScreen };
